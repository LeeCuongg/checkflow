"use client"

// Tóm tắt design check cho danh sách đơn /review (badge ✅/🟡/🔴 trên từng dòng).
// Nguồn: POST /api/mera/design-check/batch — chỉ đơn Mera; đơn chưa có báo cáo thì không badge.
//
// Cache mức module (chung mọi dòng, sống qua đổi trang), mỗi item 5 phút; các item chưa biết
// được gom thành MỘT request batch mỗi lần danh sách đổi. Lỗi chỉ log — badge là tham khảo,
// không bao giờ chặn gì.

import { useCallback, useEffect, useSyncExternalStore } from "react"
import { useAuth } from "@/contexts/auth-context"
import { logError } from "@/lib/sentry"
import { isMeraOrder } from "@/hooks/use-no-need-design-product-types"
import type { Order } from "@/types/order"
import type { DesignCheckBatchResponse, DesignCheckSummaryRow } from "@/types/design-check"

const CACHE_TTL_MS = 5 * 60 * 1000
const BATCH_MAX = 400 // dưới trần 500 của fulfill BE

interface CacheEntry {
  row: DesignCheckSummaryRow | null // null = đã hỏi, item không có báo cáo
  at: number
}

let cache: ReadonlyMap<string, CacheEntry> = new Map()
let inflight: Set<string> = new Set()
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return cache
}

async function fetchBatch(token: string, keys: string[]) {
  const res = await fetch("/api/mera/design-check/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ item_keys: keys }),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((payload as { error?: string }).error || `HTTP ${res.status}`)
  return (payload as DesignCheckBatchResponse).reports || {}
}

function ensureLoaded(getToken: () => string | null, itemKeys: string[]) {
  const now = Date.now()
  const missing = itemKeys.filter((k) => {
    if (!k || inflight.has(k)) return false
    const entry = cache.get(k)
    return !entry || now - entry.at > CACHE_TTL_MS
  })
  if (missing.length === 0) return
  const token = getToken()
  if (!token) return

  const batch = missing.slice(0, BATCH_MAX)
  batch.forEach((k) => inflight.add(k))
  fetchBatch(token, batch)
    .then((reports) => {
      const next = new Map(cache)
      const at = Date.now()
      for (const k of batch) {
        next.set(k, { row: reports[k] ?? null, at })
      }
      cache = next
      notify()
    })
    .catch((err) => {
      console.error("[useDesignCheckSummaries] batch failed:", err)
      logError(err as Error, { context: "useDesignCheckSummaries.batch" })
      // Không cache lỗi: lần render sau thử lại (inflight đã nhả).
    })
    .finally(() => {
      batch.forEach((k) => inflight.delete(k))
    })
}

export function useDesignCheckSummaries(orders: Order[]) {
  const { user, getToken } = useAuth()
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const meraKeys = orders.filter((o) => isMeraOrder(o)).map((o) => o.itemId)
  const keysSignature = meraKeys.join("\n")

  useEffect(() => {
    if (!user || meraKeys.length === 0) return
    ensureLoaded(getToken, meraKeys)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, getToken, keysSignature])

  // Tóm tắt của một đơn: undefined = chưa biết/đang tải, null = không có báo cáo.
  const lookup = useCallback(
    (order: Order | null | undefined): DesignCheckSummaryRow | null | undefined => {
      if (!order || !isMeraOrder(order)) return null
      const entry = snapshot.get(order.itemId)
      return entry === undefined ? undefined : entry.row
    },
    [snapshot]
  )

  return { lookup }
}
