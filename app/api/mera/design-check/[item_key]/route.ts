import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { logServerError } from "@/lib/server-sentry"

// GET /api/mera/design-check/[item_key] — báo cáo design check mới nhất của item (proxy sang
// fulfill BE). 404 {error:"not_found"} khi item chưa có báo cáo — UI coi là "không có check",
// không phải lỗi.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ item_key: string }> }
) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const { item_key } = await params

    const report = await meraClient.getDesignCheck(actor, item_key)
    if (!report) {
      return NextResponse.json({ error: "not_found", item_key }, { status: 404 })
    }
    return NextResponse.json(report)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "GET /api/mera/design-check/[item_key]" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}
