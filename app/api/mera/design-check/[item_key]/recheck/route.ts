import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { logServerError } from "@/lib/server-sentry"

// POST /api/mera/design-check/[item_key]/recheck — nút "Kiểm lại" (proxy sang fulfill BE, ghi
// design_check_requests; admin BE nhận trong ~10s rồi xếp verify, report mới thay report cũ).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ item_key: string }> }
) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const { item_key } = await params
    const res = await meraClient.recheckDesignCheck(actor, item_key)
    return NextResponse.json(res)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "POST /api/mera/design-check/[item_key]/recheck" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}
