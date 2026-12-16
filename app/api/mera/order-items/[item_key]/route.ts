import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { createServerClient } from "@/lib/supabase"
import { logServerError } from "@/lib/server-sentry"
import { logMeraStatusHistory } from "@/lib/mera-history"
import { postNeedRepairComment } from "@/lib/post-need-repair-comment"
import { mapMeraStatus } from "@/lib/mera-adapter"
import type {
  MeraActor,
  MeraItemLatestResponse,
  MeraOrderItem,
  MeraPatchItemBody,
  MeraStatusChangeInfo,
} from "@/types/mera-order"

type ExtendedBody = MeraPatchItemBody & {
  change_type?: "design_error" | "customer_change" | null
  // Phạm vi của một DESIGN ERROR (design-check P4): "content" = sai chữ/nội dung,
  // "image" = ảnh/bố cục/màu (ngoài phạm vi check text). Chỉ CheckFlow dùng — không gửi sang Mera.
  repair_scope?: "content" | "image" | null
  order_note?: string | null
}

// Who moved the item to its current status, and when. Best-effort: the caller still has to learn
// that the status changed even when the name cannot be found.
async function findStatusChange(actor: MeraActor, item: MeraOrderItem): Promise<MeraStatusChangeInfo | null> {
  try {
    const events = await meraClient.getItemStatusHistory(actor, item.item_key)
    const event = events.find(
      (e) =>
        e.entity_type === "order_item" && e.changes?.some((c) => c.path === "status" && c.to === item.status)
    )
    if (!event) return null

    if (event.actor?.type === "system") return { by: "hệ thống", is_self: false, at: event.at }
    const email = event.actor?.email
    if (!email) return { by: null, is_self: false, at: event.at }

    const { data: user } = await createServerClient().from("users").select("name").eq("email", email).maybeSingle()
    return {
      by: user?.name || email,
      is_self: email.toLowerCase() === actor.email.toLowerCase(),
      at: event.at,
    }
  } catch (err) {
    logServerError(err as Error, { route: "GET /api/mera/order-items/[item_key] (status history)" })
    return null
  }
}

// The item as Mera has it now. Query: order_id (required), known_status = the status the caller
// is showing; who/when is only looked up when the two differ.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ item_key: string }> }
) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const { item_key } = await params
    const orderId = request.nextUrl.searchParams.get("order_id")
    const knownStatus = request.nextUrl.searchParams.get("known_status")
    if (!orderId) return NextResponse.json({ error: "order_id is required" }, { status: 400 })

    const item = (await meraClient.getOrderItems(actor, orderId)).find((i) => i.item_key === item_key)
    if (!item) return NextResponse.json({ error: "item not found" }, { status: 404 })

    const changed = knownStatus !== null && mapMeraStatus(item.status) !== mapMeraStatus(knownStatus)
    const body: MeraItemLatestResponse = {
      item,
      status_change: changed ? await findStatusChange(actor, item) : null,
    }
    return NextResponse.json(body)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "GET /api/mera/order-items/[item_key]" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ item_key: string }> }
) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const { item_key } = await params
    const { change_type, repair_scope, order_note, ...meraBody } = (await request.json()) as ExtendedBody

    if (meraBody.status === "NEED REPAIR" && !change_type) {
      return NextResponse.json(
        { error: "change_type required when status is NEED REPAIR" },
        { status: 400 }
      )
    }
    if (change_type && !["design_error", "customer_change"].includes(change_type)) {
      return NextResponse.json({ error: "Invalid change_type" }, { status: 400 })
    }
    if (repair_scope && !["content", "image"].includes(repair_scope)) {
      return NextResponse.json({ error: "Invalid repair_scope" }, { status: 400 })
    }

    const data = await meraClient.patchItem(actor, item_key, meraBody)

    if (meraBody.status) {
      const supabase = createServerClient()
      await logMeraStatusHistory(supabase, {
        item: data,
        status: meraBody.status,
        changeType: change_type ?? null,
        orderNote: order_note ?? null,
        createdBy: appUser.sub,
      })
      if (meraBody.status === "NEED REPAIR") {
        // Marker only: order_note is support's note on the order, not the reason for this repair.
        await postNeedRepairComment(supabase, {
          itemKey: data.item_key,
          actor: { id: appUser.sub, email: appUser.email, name: appUser.name },
          changeType: change_type,
        })
      }
      // Design check P4 "rút kinh nghiệm" (Mera/_workspace/design-check/plan.md §6): đối chiếu
      // quyết định của Support với báo cáo design check. Phạm vi lỗi tách NGAY TẠI NGUỒN
      // (repair_scope, hỏi lúc bấm DESIGN ERROR):
      //   - "content" (sai chữ) + report pass → miss THẬT của check text;
      //   - "image" (ảnh/bố cục/màu) → ngoài phạm vi check text: ghi "out_of_scope" (input cho
      //     P5 check mức render), KHÔNG tính miss — metrics sạch, không phải lọc tay mỗi tuần;
      //   - không có repair_scope (đường cũ / đổi trạng thái ngoài modal) → vẫn tính miss như
      //     trước, phân loại tay sau.
      // AI fail mà Support CONFIRM = false alarm. Best-effort: lỗi ở đây không được ảnh hưởng
      // tới việc đổi trạng thái đã xong.
      try {
        const isDesignErrorRepair = meraBody.status === "NEED REPAIR" && change_type === "design_error"
        const wantMiss = isDesignErrorRepair && repair_scope !== "image"
        const wantOutOfScope = isDesignErrorRepair && repair_scope === "image"
        const wantFalseAlarm = meraBody.status === "CONFIRMED"
        if (wantMiss || wantOutOfScope || wantFalseAlarm) {
          const report = await meraClient.getDesignCheck(actor, item_key)
          if (report?.status === "done") {
            if (wantMiss && report.summary === "pass") {
              await meraClient.postDesignCheckFeedback(actor, item_key, {
                kind: "miss",
                change_type: repair_scope ? `design_error_${repair_scope}` : change_type,
                note: order_note || undefined,
              })
            } else if (wantOutOfScope) {
              // Ghi cả khi report không pass: lỗi ảnh độc lập với kết quả check text.
              await meraClient.postDesignCheckFeedback(actor, item_key, {
                kind: "out_of_scope",
                change_type: "design_error_image",
                note: order_note || undefined,
              })
            } else if (wantFalseAlarm && report.summary === "fail") {
              await meraClient.postDesignCheckFeedback(actor, item_key, { kind: "false_alarm" })
            }
          }
        }
      } catch (fbErr) {
        logServerError(fbErr as Error, { route: "PATCH /api/mera/order-items/[item_key] (design-check feedback)" })
      }
    }

    return NextResponse.json(data)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "PATCH /api/mera/order-items/[item_key]" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json(
      status === 409 ? meraErr.detail : { error: (err as Error).message, detail: meraErr.detail },
      { status }
    )
  }
}
