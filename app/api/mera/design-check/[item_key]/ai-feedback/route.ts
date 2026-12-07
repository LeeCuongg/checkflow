import { type NextRequest, NextResponse } from "next/server"
import { authenticateRequest, unauthorizedResponse } from "@/lib/auth"
import { meraClient } from "@/lib/mera-client"
import { logServerError } from "@/lib/server-sentry"
import type { DesignCheckAIRating } from "@/types/design-check"

const RATINGS: DesignCheckAIRating[] = ["correct", "wrong", "missed", "note"]

// POST /api/mera/design-check/[item_key]/ai-feedback — người dùng đánh giá AI check (proxy sang
// fulfill BE, lưu vào design_check_reports.ai_feedback để sau này cải thiện prompt).
// Body: { report_id?, issue: number (-1 = chung), rating, comment? }.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ item_key: string }> }
) {
  try {
    const appUser = await authenticateRequest(request)
    const actor = { id: appUser.sub, email: appUser.email }
    const { item_key } = await params

    const body = (await request.json().catch(() => null)) as {
      report_id?: unknown
      issue?: unknown
      rating?: unknown
      comment?: unknown
    } | null
    if (
      !body ||
      typeof body.issue !== "number" ||
      !Number.isInteger(body.issue) ||
      !RATINGS.includes(body.rating as DesignCheckAIRating)
    ) {
      return NextResponse.json({ error: "invalid body (cần issue, rating)" }, { status: 400 })
    }

    const res = await meraClient.postDesignCheckAIFeedback(actor, item_key, {
      report_id: typeof body.report_id === "string" ? body.report_id : undefined,
      issue: body.issue,
      rating: body.rating as DesignCheckAIRating,
      comment: typeof body.comment === "string" ? body.comment : undefined,
    })
    return NextResponse.json(res)
  } catch (err) {
    if ((err as Error).message?.includes("Missing") || (err as Error).message?.includes("Invalid")) {
      return unauthorizedResponse((err as Error).message)
    }
    logServerError(err as Error, { route: "POST /api/mera/design-check/[item_key]/ai-feedback" })
    const meraErr = err as { status?: number; detail?: unknown }
    const status = meraErr.status && meraErr.status >= 400 ? meraErr.status : 500
    return NextResponse.json({ error: (err as Error).message, detail: meraErr.detail }, { status })
  }
}
