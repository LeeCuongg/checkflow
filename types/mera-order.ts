export interface MeraDesigner {
  id: string
  name: string
}

export interface MeraCustomer {
  name: string
  email: string
}

export interface MeraShipping {
  name: string
  street: string
  city: string
  state: string
  zip_code: string
  country: string
  /** Shipping method the source declared (e.g. "Standard Shipping"); absent when unknown */
  method?: string
}

export interface MeraPricing {
  currency: string
  subtotal: string
  discount: string
  total: string
}

export interface MeraTracking {
  code: string
  carrier: string
  url: string
}

export interface MeraOrder {
  id?: string
  order_id: string
  channel: string
  shop_id: string
  etsy_account: string
  store: string
  project_id: string
  status: string
  note: string
  provider: string
  material: string
  designer: MeraDesigner
  customer: MeraCustomer
  shipping: MeraShipping
  pricing: MeraPricing
  source_link: string
  vat_ioss: string
  export_count: number
  mockup_link: string
  fulfillment_cost: string
  tracking: MeraTracking
  ff_name_by_day: string
  is_split_items: boolean
  is_deleted: boolean
  deleted_at: string | null
  deleted_by: string
  last_changed_fields: string[]
  last_updated_source: string
  version: number
  created_at: string
  updated_at: string
  updated_by: string
  items_count?: number
  total_quantity?: number
  items?: MeraOrderItem[]
}

export interface MeraOrderItem {
  id?: string
  item_key: string
  order_id: string
  etsy_line_item_id: string
  status: string
  note: string
  provider: string
  material: string
  image_link: string
  source_cost: string
  quantity: number
  product_name: string
  personalization: string
  product_type: string
  design_link: string
  customer_image: string
  mockup_link: string
  source_link?: string
  /** Shipping address lives per item in Mera (copied from the order at creation) */
  shipping?: Partial<MeraShipping>
  tracking: MeraTracking
  designer?: MeraDesigner
  version: number
  created_at: string
  updated_at: string
}

export interface MeraProject {
  id: string
  name: string
  team_member_ids: string[]
}

/** One row of Mera's `statuses` collection (GET /api/v1/statuses), already sorted by `order`. */
export interface MeraStatus {
  id: string
  name: string
  description?: string
  /** Hex colour configured in Mera, e.g. "#22C55E". */
  color: string
  order: number
  visible_roles?: string[]
}

export interface MeraListOrdersParams {
  page?: number
  page_size?: number
  channel?: string
  status?: string
  statuses?: string[]
  store?: string
  provider?: string
  designer?: string
  project_id?: string
  q?: string
  include_items?: boolean
  /** Format YYYY-MM-DD */
  date_from?: string
  /** Format YYYY-MM-DD */
  date_to?: string
  /** Multi-value filters applied by Mera across ALL pages, keyed by column id (MeraFacetField). */
  column_filters?: Record<string, MeraColumnFilter>
}

/** One column's selection: the values ticked, plus whether blank counts as a match. */
export interface MeraColumnFilter {
  values: string[]
  include_empty: boolean
}

/** Columns whose filter options Order Review asks Mera for (POST /api/v2/orders/facet-values). */
export const MERA_FACET_FIELDS = ["designer", "product_type", "store", "shipping_method"] as const
export type MeraFacetField = (typeof MERA_FACET_FIELDS)[number]

/** The filters a facet list is computed under — the same ones the order list is using. */
export interface MeraFacetFilters {
  project_id?: string
  q?: string
  statuses?: string[]
  column_filters?: Record<string, MeraColumnFilter>
}

/** Distinct values of one column under the current filters (its own selection is ignored). */
export interface MeraFacetResult {
  field: string
  values: string[]
  has_empty: boolean
  /** Mera caps a list at 1000 values */
  truncated: boolean
  /** Items per value, across every page. Missing when the Mera backend is too old to count. */
  counts?: Record<string, number>
  /** Items whose value is blank */
  empty_count?: number
}

export type MeraFacets = Partial<Record<MeraFacetField, MeraFacetResult>>

export interface MeraListOrdersResponse {
  orders: MeraOrder[]
  total: number
  page: number
  page_size: number
  total_pages: number
  status_counts?: Record<string, number>
}

/** One audit event of Mera (GET /api/v2/order-items/:item_key/history), newest first. */
export interface MeraAuditEvent {
  entity_type: string
  changes: Array<{ path: string; from: unknown; to: unknown }> | null
  actor: { type: string; id: string; email?: string }
  at: string
}

/** Who moved an item to its current status. */
export interface MeraStatusChangeInfo {
  /** null = the account is unknown */
  by: string | null
  /** The signed-in user made the change */
  is_self: boolean
  at: string
}

/** GET /api/mera/order-items/[item_key] — the item as Mera has it right now. */
export interface MeraItemLatestResponse {
  item: MeraOrderItem
  /** Only looked up when the status differs from `known_status`; null when not found. */
  status_change: MeraStatusChangeInfo | null
}

export interface MeraPatchOrderBody {
  version: number
  note?: string
  provider?: string
  material?: string
  customer?: Partial<MeraCustomer>
  shipping?: Partial<MeraShipping>
  pricing?: Partial<MeraPricing>
  tracking?: Partial<MeraTracking>
  channel?: string
  store?: string
  source_link?: string
  vat_ioss?: string
  etsy_account?: string
  mockup_link?: string
  fulfillment_cost?: string
  export_count?: number
  ff_name_by_day?: string
  is_split_items?: boolean
  is_deleted?: boolean
  personalization?: string
}

export interface MeraPatchItemBody {
  version: number
  status?: string
  provider?: string
  material?: string
  product_name?: string
  quantity?: number
  image_link?: string
  source_cost?: string
  product_type?: string
  design_link?: string
  customer_image?: string
  mockup_link?: string
  tracking?: Partial<MeraTracking>
  personalization?: string
  designer?: Partial<MeraDesigner>
}

export interface MeraBulkPatchItemsBody {
  item_keys: string[]
  fields: Omit<MeraPatchItemBody, "version">
}

export interface MeraActor {
  id: string
  email: string
}

export interface MeraApiError extends Error {
  status: number
  detail?: unknown
}
