"use client"

import { useCallback, useRef, useState } from "react"
import { useAuth } from "@/contexts/auth-context"
import { mapMeraStatus } from "@/lib/mera-adapter"
import type { Order } from "@/types/order"
import type { MeraItemLatestResponse, MeraOrder, MeraOrderItem } from "@/types/mera-order"
import type { ExternalStatusChange, StatusOverwriteRequest } from "@/types/order-review"

export type MeraReviewOrder = Order & { _mera?: MeraOrder }

export interface LatestItemCheck {
  item: MeraOrderItem
  status: string
  /** Set when somebody else changed the status since this user last knew it. */
  change: ExternalStatusChange | null
  /** The status did change, but this same user did it (another tab, or Mera itself). */
  isSelf: boolean
}

/** What this user last knew about an item: the opened list, then their own changes. */
interface KnownItem {
  status: string
  version: number
  changedByMe: boolean
}

export function findMeraItem(order: MeraReviewOrder): MeraOrderItem | undefined {
  return order._mera?.items?.find((i) => i.item_key === order.itemId)
}

/**
 * Sequential review works on a copy of the list taken at Start, so a colleague can finish an
 * order long before this user reaches it. This hook remembers the status each order had in that
 * copy, asks Mera for the current one, and holds the "overwrite?" questions waiting for an answer.
 */
export function useMeraStatusGuard() {
  const { getToken } = useAuth()
  const knownRef = useRef(new Map<string, KnownItem>())
  const [overwriteQueue, setOverwriteQueue] = useState<StatusOverwriteRequest[]>([])

  const startSession = useCallback((orders: MeraReviewOrder[]) => {
    knownRef.current = new Map(
      orders.map((o) => [
        o.itemId,
        { status: o.status, version: findMeraItem(o)?.version ?? 0, changedByMe: false },
      ]),
    )
  }, [])

  const getKnown = useCallback((itemId: string) => knownRef.current.get(itemId), [])

  const recordOwnChange = useCallback((itemId: string, status: string, version: number) => {
    knownRef.current.set(itemId, { status, version, changedByMe: true })
  }, [])

  /** null = could not be checked. Never blocks the review: the version check on save still runs. */
  const checkLatest = useCallback(
    async (order: MeraReviewOrder): Promise<LatestItemCheck | null> => {
      const token = getToken()
      const orderId = order._mera?.order_id
      if (!token || !orderId || !findMeraItem(order)) return null

      try {
        const sp = new URLSearchParams({
          order_id: orderId,
          known_status: knownRef.current.get(order.itemId)?.status ?? order.status,
        })
        const res = await fetch(`/api/mera/order-items/${encodeURIComponent(order.itemId)}?${sp}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        })
        if (!res.ok) return null
        const { item, status_change }: MeraItemLatestResponse = await res.json()
        const status = mapMeraStatus(item.status)

        // Read again: this user's own save may have finished while the request was running, and
        // then the answer is older than what is already known.
        const known = knownRef.current.get(order.itemId)
        const from = known?.status ?? order.status
        if (status === from || (known && item.version < known.version)) {
          return { item, status, change: null, isSelf: false }
        }
        if (status_change?.is_self) {
          recordOwnChange(order.itemId, status, item.version)
          return { item, status, change: null, isSelf: true }
        }
        return {
          item,
          status,
          change: {
            itemId: order.itemId,
            from,
            to: status,
            by: status_change?.by ?? null,
            at: status_change?.at ?? null,
          },
          isSelf: false,
        }
      } catch {
        return null
      }
    },
    [getToken, recordOwnChange],
  )

  /** Resolves true when the user chooses to overwrite. Questions are shown one at a time. */
  const askOverwrite = useCallback(
    (change: ExternalStatusChange, newStatus: string) =>
      new Promise<boolean>((resolve) => {
        const request: StatusOverwriteRequest = {
          change,
          newStatus,
          answer: (overwrite) => {
            setOverwriteQueue((queue) => queue.filter((r) => r !== request))
            resolve(overwrite)
          },
        }
        setOverwriteQueue((queue) => [...queue, request])
      }),
    [],
  )

  return {
    startSession,
    getKnown,
    recordOwnChange,
    checkLatest,
    askOverwrite,
    overwriteRequest: overwriteQueue[0] ?? null,
  }
}
