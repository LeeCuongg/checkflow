import { MERA_API_URL, MERA_INTERNAL_API_KEY } from "@/lib/env"
import { logServerError } from "@/lib/server-sentry"
import type {
  MeraActor,
  MeraAuditEvent,
  MeraBulkPatchItemsBody,
  MeraFacetField,
  MeraFacetFilters,
  MeraFacetResult,
  MeraListOrdersParams,
  MeraListOrdersResponse,
  MeraOrder,
  MeraOrderItem,
  MeraPatchItemBody,
  MeraPatchOrderBody,
  MeraProject,
  MeraStatus,
} from "@/types/mera-order"
import type {
  DesignCheckAIFeedback,
  DesignCheckAIRating,
  DesignCheckBatchResponse,
  DesignCheckReport,
} from "@/types/design-check"
import type {
  BaseTemplateActionResult,
  BaseTemplateConfirmBody,
  BaseTemplateListParams,
  BaseTemplateListResponse,
  BaseTemplateNeedRepairBody,
  BaseTemplateSettings,
} from "@/types/mera-base-template"
import { BASE_TEMPLATE_MAX_PAGES } from "@/types/mera-base-template"

function buildMeraApiError(message: string, status: number, detail?: unknown): Error & { status: number; detail?: unknown } {
  const err = new Error(message) as Error & { status: number; detail?: unknown }
  err.status = status
  err.detail = detail
  return err
}

class MeraClient {
  private baseUrl: string
  private apiKey: string

  constructor() {
    this.baseUrl = MERA_API_URL
    this.apiKey = MERA_INTERNAL_API_KEY
  }

  private async request<T>(
    method: string,
    path: string,
    options?: { actor?: MeraActor; body?: unknown; params?: Record<string, string> }
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`)

    if (options?.params) {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== "") {
          url.searchParams.set(key, value)
        }
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
      // Mera ghi lịch sử (audit) của thay đổi này là app "checkflow" thay vì "fulfill-web".
      "X-Trigger-Source": "checkflow",
    }

    if (options?.actor) {
      headers["X-Actor-Email"] = options.actor.email
    }

    const res = await fetch(url.toString(), {
      method,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    })

    if (!res.ok) {
      let detail: unknown
      try {
        detail = await res.json()
      } catch {
        detail = await res.text()
      }
      const err = buildMeraApiError(
        `Mera API error ${res.status}: ${path}`,
        res.status,
        detail
      )
      logServerError(err, { path, status: res.status, detail })
      throw err
    }

    return res.json() as Promise<T>
  }

  async listProjects(actor?: MeraActor): Promise<MeraProject[]> {
    const data = await this.request<{ projects: MeraProject[] }>("GET", "/api/v1/projects", { actor })
    return data.projects
  }

  // The statuses configured in Mera (name, colour), in the order Mera shows them.
  async listStatuses(actor?: MeraActor): Promise<MeraStatus[]> {
    const data = await this.request<MeraStatus[] | null>("GET", "/api/v1/statuses", { actor })
    return Array.isArray(data) ? data : []
  }

  async listOrders(actor: MeraActor, params: MeraListOrdersParams): Promise<MeraListOrdersResponse> {
    const queryParams: Record<string, string> = {}

    if (params.page) queryParams.page = String(params.page)
    if (params.page_size) queryParams.page_size = String(params.page_size)
    if (params.channel) queryParams.channel = params.channel
    if (params.status) queryParams.status = params.status
    if (params.store) queryParams.store = params.store
    if (params.provider) queryParams.provider = params.provider
    if (params.designer) queryParams.designer = params.designer
    if (params.project_id) queryParams.project_id = params.project_id
    if (params.q) queryParams.q = params.q
    if (params.include_items) queryParams.include_items = "true"
    if (params.date_from) queryParams.date_from = params.date_from
    if (params.date_to) queryParams.date_to = params.date_to

    const url = new URL(`${this.baseUrl}/api/v2/orders`)
    for (const [key, value] of Object.entries(queryParams)) {
      url.searchParams.set(key, value)
    }
    // statuses is a repeated param
    if (params.statuses?.length) {
      for (const s of params.statuses) {
        url.searchParams.append("statuses", s)
      }
    }
    if (params.column_filters && Object.keys(params.column_filters).length > 0) {
      url.searchParams.set("column_filters", JSON.stringify(params.column_filters))
    }
    // "All projects" = every ACTIVE project (Mera's own empty project_id also lists the ones
    // turned off). A Mera that predates project_ids ignores it and lists every project.
    if (!params.project_id) {
      const active = await this.activeProjectIds(actor)
      if (active) url.searchParams.set("project_ids", [...active].join(","))
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
      "X-Actor-Email": actor.email,
    }

    const res = await fetch(url.toString(), { method: "GET", headers })
    if (!res.ok) {
      let detail: unknown
      try { detail = await res.json() } catch { detail = await res.text() }
      const err = buildMeraApiError(`Mera API error ${res.status}: /api/v2/orders`, res.status, detail)
      logServerError(err, { status: res.status, detail })
      throw err
    }
    return res.json() as Promise<MeraListOrdersResponse>
  }

  // Distinct values of one column across every order matching `filters` (not just one page).
  async getOrderFacetValues(
    actor: MeraActor,
    field: MeraFacetField,
    filters: MeraFacetFilters
  ): Promise<MeraFacetResult> {
    // Same project scope as listOrders: without a project, only the active ones.
    const active = filters.project_id ? null : await this.activeProjectIds(actor)
    return this.request<MeraFacetResult>("POST", "/api/v2/orders/facet-values", {
      actor,
      body: { field, ...filters, ...(active ? { project_ids: [...active] } : {}), with_counts: true },
    })
  }

  async patchOrder(actor: MeraActor, orderId: string, body: MeraPatchOrderBody): Promise<MeraOrder> {
    return this.request<MeraOrder>("PATCH", `/api/v2/orders/${encodeURIComponent(orderId)}`, { actor, body })
  }

  async patchItem(actor: MeraActor, itemKey: string, body: MeraPatchItemBody): Promise<MeraOrderItem> {
    return this.request<MeraOrderItem>("PATCH", `/api/v2/order-items/${encodeURIComponent(itemKey)}`, { actor, body })
  }

  // Mera has no GET for a single item; the items of its order are the closest read.
  async getOrderItems(actor: MeraActor, orderId: string): Promise<MeraOrderItem[]> {
    const data = await this.request<{ items: MeraOrderItem[] | null }>(
      "GET",
      `/api/v2/orders/${encodeURIComponent(orderId)}/items`,
      { actor }
    )
    return data.items ?? []
  }

  // Latest status changes of one item, newest first.
  async getItemStatusHistory(actor: MeraActor, itemKey: string): Promise<MeraAuditEvent[]> {
    const data = await this.request<{ events: MeraAuditEvent[] | null }>(
      "GET",
      `/api/v2/order-items/${encodeURIComponent(itemKey)}/history`,
      { actor, params: { field: "status", entity: "order_item", limit: "10" } }
    )
    return data.events ?? []
  }

  async bulkPatchItems(
    actor: MeraActor,
    orderId: string,
    body: MeraBulkPatchItemsBody
  ): Promise<{ items: MeraOrderItem[] }> {
    return this.request<{ items: MeraOrderItem[] }>(
      "PATCH",
      `/api/v2/orders/${encodeURIComponent(orderId)}/items/bulk`,
      { actor, body }
    )
  }

  // ── Design check (AI/engine kiểm thiết kế sau Export DESIGNED) ──

  /** Báo cáo design check mới nhất của item; null khi item chưa có (engine không điền / chưa export). */
  async getDesignCheck(actor: MeraActor, itemKey: string): Promise<DesignCheckReport | null> {
    try {
      return await this.request<DesignCheckReport>(
        "GET",
        `/api/v2/design-check/${encodeURIComponent(itemKey)}`,
        { actor }
      )
    } catch (err) {
      if ((err as { status?: number }).status === 404) return null
      throw err
    }
  }

  async batchDesignCheck(actor: MeraActor, itemKeys: string[]): Promise<DesignCheckBatchResponse> {
    return this.request<DesignCheckBatchResponse>("POST", "/api/v2/design-check/batch", {
      actor,
      body: { item_keys: itemKeys },
    })
  }

  /** P4 "rút kinh nghiệm": gắn kết quả của Support vào báo cáo (miss / false_alarm). */
  async postDesignCheckFeedback(
    actor: MeraActor,
    itemKey: string,
    body: { kind: "miss" | "false_alarm" | "out_of_scope"; change_type?: string; note?: string }
  ): Promise<void> {
    await this.request("POST", `/api/v2/design-check/${encodeURIComponent(itemKey)}/feedback`, {
      actor,
      body,
    })
  }

  /** Đánh giá AI check: đúng/sai từng lỗi (issue ≥ 0) hoặc chung (issue = -1). Trả lại cả danh sách. */
  async postDesignCheckAIFeedback(
    actor: MeraActor,
    itemKey: string,
    body: { report_id?: string; issue: number; rating: DesignCheckAIRating; comment?: string }
  ): Promise<{ ok: boolean; ai_feedback: DesignCheckAIFeedback[] }> {
    return this.request("POST", `/api/v2/design-check/${encodeURIComponent(itemKey)}/ai-feedback`, {
      actor,
      body,
    })
  }

  /** Nút "Kiểm lại": xin admin BE verify lại item (đọc lại PSD hiện có trên Drive). */
  async recheckDesignCheck(actor: MeraActor, itemKey: string): Promise<{ ok: boolean; requested_at: string }> {
    return this.request("POST", `/api/v2/design-check/${encodeURIComponent(itemKey)}/recheck`, {
      actor,
      body: {},
    })
  }

  // ── Base template review (checkflow /base-templates) ──

  /**
   * Ids of the projects Mera lists, which are only the ACTIVE ones (fulfill asks admin for
   * status=active). Cached 5 minutes. null when unknown (the call failed or came back empty):
   * the caller then keeps every project rather than hide all of them.
   */
  private activeProjectsCache: { ids: Set<string>; expiresAt: number } | null = null
  // The read in flight, shared by the calls that arrive meanwhile (the 4 facet columns at once).
  private activeProjectsLoading: Promise<Set<string> | null> | null = null

  private async activeProjectIds(actor: MeraActor): Promise<Set<string> | null> {
    if (this.activeProjectsCache && this.activeProjectsCache.expiresAt > Date.now()) {
      return this.activeProjectsCache.ids
    }
    if (!this.activeProjectsLoading) {
      this.activeProjectsLoading = this.listProjects(actor)
        .then((projects) => {
          if (!projects?.length) return null
          const ids = new Set(projects.map((p) => p.id))
          this.activeProjectsCache = { ids, expiresAt: Date.now() + 5 * 60 * 1000 }
          return ids
        })
        .catch((err) => {
          logServerError(err as Error, { context: "MeraClient.activeProjectIds" })
          return null
        })
        .finally(() => {
          this.activeProjectsLoading = null
        })
    }
    return this.activeProjectsLoading
  }

  /**
   * Drops the product types of projects turned inactive in Mera: the base-template list holds
   * every project in its DB (IR Shopify, switched off 2026-12, still made 13 of 16 NEED REPAIR
   * and ~780 CONFIRMED cards). `total` shrinks by what was dropped.
   */
  private async withoutInactiveProjects(
    actor: MeraActor,
    data: BaseTemplateListResponse
  ): Promise<BaseTemplateListResponse> {
    const active = await this.activeProjectIds(actor)
    const items = data.items ?? []
    if (!active) return data
    const kept = items.filter((pt) => active.has(pt.project_id))
    const removed = items.length - kept.length
    if (removed === 0) return data
    return { ...data, items: kept, total: Math.max(0, (data.total ?? items.length) - removed) }
  }

  // One page of Mera's list, as Mera answers it (inactive projects included).
  private async fetchBaseTemplatePage(
    actor: MeraActor,
    params: BaseTemplateListParams
  ): Promise<BaseTemplateListResponse> {
    const queryParams: Record<string, string> = {}
    if (params.project_id) queryParams.project_id = params.project_id
    if (params.status) queryParams.status = params.status
    if (params.pending) queryParams.pending = "true"
    if (params.queue) queryParams.queue = "true"
    if (params.waiting) queryParams.waiting = "true"
    if (params.nocache) queryParams.nocache = "true"
    if (params.search) queryParams.search = params.search
    if (params.page) queryParams.page = String(params.page)
    if (params.limit) queryParams.limit = String(params.limit)
    return this.request<BaseTemplateListResponse>("GET", "/api/v1/base-templates", { actor, params: queryParams })
  }

  // One page, without the product types of inactive projects.
  async listBaseTemplates(actor: MeraActor, params: BaseTemplateListParams): Promise<BaseTemplateListResponse> {
    return this.withoutInactiveProjects(actor, await this.fetchBaseTemplatePage(actor, params))
  }

  /**
   * Every page of a base-template list, merged into one response (page 1, total_pages 1).
   * Mera paginates by product type and sorts by latest activity, so one page is not enough
   * once a project holds many templates: IR Shopify's ~1.5k REPAIRED cards (2026-12-10) pushed
   * every template with waiting orders past page 1. Only the first read honours nocache — it
   * rebuilds Mera's 60s cache, the following pages read that same snapshot. Capped at
   * BASE_TEMPLATE_MAX_PAGES; `total` stays Mera's (minus the inactive projects' product types
   * that were read), so a capped read still shows as partial.
   */
  async listAllBaseTemplates(actor: MeraActor, params: BaseTemplateListParams): Promise<BaseTemplateListResponse> {
    const first = await this.fetchBaseTemplatePage(actor, { ...params, page: 1 })
    const items = [...(first.items ?? [])]
    const pages = Math.min(first.total_pages ?? 1, BASE_TEMPLATE_MAX_PAGES)
    for (let page = 2; page <= pages; page++) {
      const next = await this.fetchBaseTemplatePage(actor, { ...params, page, nocache: false })
      items.push(...(next.items ?? []))
    }
    const merged = { items, total: first.total ?? items.length, page: 1, page_size: items.length, total_pages: 1 }
    const kept = await this.withoutInactiveProjects(actor, merged)
    return { ...kept, page_size: kept.items.length }
  }

  async confirmBaseTemplate(
    actor: MeraActor,
    projectId: string,
    body: BaseTemplateConfirmBody
  ): Promise<BaseTemplateActionResult> {
    return this.request<BaseTemplateActionResult>(
      "POST",
      `/api/v1/projects/${encodeURIComponent(projectId)}/base-template/confirm`,
      { actor, body }
    )
  }

  async needRepairBaseTemplate(
    actor: MeraActor,
    projectId: string,
    body: BaseTemplateNeedRepairBody
  ): Promise<BaseTemplateActionResult> {
    return this.request<BaseTemplateActionResult>(
      "POST",
      `/api/v1/projects/${encodeURIComponent(projectId)}/base-template/need-repair`,
      { actor, body }
    )
  }

  async getBaseTemplateSettings(actor: MeraActor): Promise<BaseTemplateSettings> {
    return this.request<BaseTemplateSettings>("GET", "/api/v1/base-template-settings", { actor })
  }
}

export const meraClient = new MeraClient()
