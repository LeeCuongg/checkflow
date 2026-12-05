import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { logServerError } from "@/lib/server-sentry"

// POST /api/mera/design-check/batch {item_keys: string[]} — tóm tắt design check của nhiều item
// (badge trên danh sách đơn). Item chưa có báo cáo thì vắng mặt trong `reports`.
export async function POST(request: NextRequest) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const body = (await request.json()) as { item_keys?: string[] }
    const itemKeys = (body.item_keys || []).filter((k) => typeof k === "string" && k.trim() !== "")
    if (itemKeys.length === 0) {
      return NextResponse.json({ error: "item_keys required" }, { status: 400 })
    }

    const data = await meraClient.batchDesignCheck(actor, itemKeys)
    return NextResponse.json(data)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "POST /api/mera/design-check/batch" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}
