import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { logServerError } from "@/lib/server-sentry"

// The status list configured in Mera (same one its Orders dropdown uses). It rarely changes,
// so one answer is shared for a minute — short enough that a status added in Mera shows up
// here almost right away.
interface StatusesCache { data: unknown; expiresAt: number }
let cache: StatusesCache | null = null
const CACHE_TTL_MS = 60 * 1000

export async function GET(request: NextRequest) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }

    const now = Date.now()
    if (cache && cache.expiresAt > now) {
      return NextResponse.json(cache.data)
    }

    const statuses = await meraClient.listStatuses(actor)
    const response = {
      statuses: statuses.map((s) => ({ id: s.id, name: s.name, color: s.color, order: s.order })),
    }
    cache = { data: response, expiresAt: now + CACHE_TTL_MS }

    return NextResponse.json(response)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "GET /api/mera/statuses" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}
