"use client"

import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/contexts/auth-context"
import { logError } from "@/lib/sentry"
import type { MeraStatus } from "@/types/mera-order"

type MeraStatusOption = Pick<MeraStatus, "id" | "name" | "color" | "order">

// The statuses configured in Mera, in Mera's own order. `statuses` stays null until the list
// has loaded (or if it fails), so callers can fall back to their built-in list.
export function useMeraStatuses(options?: { enabled?: boolean }) {
  const enabled = options?.enabled ?? true
  const [statuses, setStatuses] = useState<MeraStatusOption[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { user, getToken } = useAuth()

  const fetchStatuses = useCallback(async () => {
    const token = getToken()
    if (!user || !token) return

    try {
      setLoading(true)
      setError(null)

      const res = await fetch("/api/mera/statuses", {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      })

      if (!res.ok) {
        const result = await res.json().catch(() => ({}))
        throw new Error(result.error || `HTTP ${res.status}`)
      }

      const data = await res.json()
      const list: MeraStatusOption[] = Array.isArray(data.statuses) ? data.statuses : []
      // An empty answer is treated as "unknown" so the picker never ends up with no options.
      setStatuses(list.length > 0 ? list : null)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load statuses"
      setError(message)
      logError(err as Error, { context: "useMeraStatuses" })
    } finally {
      setLoading(false)
    }
  }, [user, getToken])

  useEffect(() => {
    if (enabled && user) fetchStatuses()
  }, [fetchStatuses, user, enabled])

  return { statuses, loading, error, refetch: fetchStatuses }
}
