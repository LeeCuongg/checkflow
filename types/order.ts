export type { OrderStatus } from "@/constants/statuses"

export interface Order {
  itemId: string
  sheetId: string
  status: string
  orderNote?: string
  designer?: string
  designLink?: string
  mockup?: string
  mockupLink?: string // Legacy field kept for backward compatibility with older sheet data
  customerImage?: string
  personalization?: string
  date?: string
  store?: string
  productImage?: string
  productType?: string
  productName?: string
  country?: string
  shippingMethod?: string // Mera only: shipping.method (e.g. "Standard Shipping")
  channel?: string // Mera only: etsy | shopify | amazon | manual
  shopId?: string // Mera only: myshopify subdomain for Shopify orders
  sourceLink?: string // Mera only: free text, holds the listing URL for Amazon orders
  material?: string // Mera only: item Material — the SKU on Amazon orders
  rowPosition?: number // 1-based row number in the Google Sheet
  _changes?: Record<string, { old: string; new: string }> | null
  _itemIdChanged?: string // Stores the expected itemId before sync detected a different order
}

export interface OrderFilters {
  status?: string[]
  designer?: string[]
  productType?: string[]
  store?: string[]
  shippingMethod?: string[] // Mera only
  dateRange?: {
    from: string
    to: string
  }
  searchQuery?: string
}

export interface OrderListState {
  orders: Order[]
  filteredOrders: Order[]
  filters: OrderFilters
  selectedSheet: string | null
  loading: boolean
  error: string | null
  totalCount: number
  lastSync?: string
}
