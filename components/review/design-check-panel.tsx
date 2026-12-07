"use client"

// Design check (Mera/_workspace/design-check/plan.md §4): engine đọc lại layer đã cấu hình trong
// PSD sau khi designer làm và so với fill report. Panel này hiện kết quả cho Support — tham khảo,
// KHÔNG chặn thao tác duyệt: pass vẫn phải xem ảnh, fail chỉ là chỗ cần nhìn kỹ.

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  MessageSquare,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import type {
  DesignCheckAI,
  DesignCheckAIFeedback,
  DesignCheckAIRating,
  DesignCheckField,
  DesignCheckReport,
  DesignCheckVerdict,
} from "@/types/design-check"

const VERDICT_LABEL: Record<DesignCheckVerdict, string> = {
  match: "Khớp",
  case_diff: "Khác hoa thường",
  designer_fixed: "Designer đã sửa theo Personalization",
  mismatch: "Sai lệch",
  missing_content: "Thiếu nội dung",
  layer_missing: "Mất layer",
  unchecked: "Chưa kiểm tra",
  fill_incomplete: "Engine chưa điền được",
}

const FAIL_VERDICTS: DesignCheckVerdict[] = ["mismatch", "missing_content", "layer_missing"]
const ATTENTION_VERDICTS: DesignCheckVerdict[] = ["case_diff", "designer_fixed", "unchecked", "fill_incomplete"]

function verdictTone(verdict: DesignCheckVerdict): "fail" | "attention" | "ok" {
  if (FAIL_VERDICTS.includes(verdict)) return "fail"
  if (ATTENTION_VERDICTS.includes(verdict)) return "attention"
  return "ok"
}

function VerdictIcon({ verdict }: { verdict: DesignCheckVerdict }) {
  const tone = verdictTone(verdict)
  if (tone === "fail") return <XCircle className="h-3 w-3 text-red-600 shrink-0" />
  if (tone === "attention") return <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
  return <CheckCircle2 className="h-3 w-3 text-green-600 shrink-0" />
}

function visibilityText(field: DesignCheckField): { expected: string; actual: string } {
  if (field.layer_type === "visibility") {
    const visibleChildren = (field.children || []).filter((c) => c.visible).map((c) => c.name)
    return {
      expected: field.expected_child ? `hiện "${field.expected_child}"` : "(không layer con nào khớp)",
      actual: visibleChildren.length > 0 ? `đang hiện "${visibleChildren.join('", "')}"` : "không layer con nào hiện",
    }
  }
  const vn = (v?: boolean) => (v === undefined ? "?" : v ? "hiện" : "ẩn")
  return { expected: vn(field.expected_visible), actual: vn(field.visible) }
}

// Tên PSD gọn: bỏ mã item ở đầu ("DAC-…-front.psd" → "front.psd") — để biết field nằm ở file nào
// (cùng một field như Title có thể ở front lẫn label).
function shortFile(file: string, itemKey?: string) {
  let base = file.split(/[\\/]/).pop() || file
  if (itemKey && base.toLowerCase().startsWith(itemKey.toLowerCase())) {
    base = base.slice(itemKey.length).replace(/^[-_ ]+/, "") || base
  }
  return base
}

function FieldRow({ field, itemKey }: { field: DesignCheckField; itemKey?: string }) {
  const tone = verdictTone(field.verdict)
  const isText = field.layer_type === "text"
  const vis = !isText ? visibilityText(field) : null
  // Field khớp: mặc định gọn, bấm vào thì xổ chi tiết Cần / Trên PSD để đối chiếu.
  const [open, setOpen] = useState(false)
  const showDetail = tone !== "ok" || open
  return (
    <div
      onClick={tone === "ok" ? () => setOpen((v) => !v) : undefined}
      className={`rounded border px-2 py-1 text-xs ${
        tone === "fail"
          ? "border-red-200 bg-red-50"
          : tone === "attention"
            ? "border-amber-200 bg-amber-50"
            : "border-gray-200 bg-white cursor-pointer hover:bg-gray-50"
      }`}
    >
      <div className="flex items-center gap-1">
        <VerdictIcon verdict={field.verdict} />
        <span className="font-medium truncate" title={`${field.file} · ${field.layer_name}`}>
          {field.label}
        </span>
        {field.file && (
          <span
            className="shrink-0 rounded bg-gray-100 px-1 text-[10px] text-gray-600"
            title={`${field.file} · ${field.layer_name}`}
          >
            {shortFile(field.file, itemKey)}
          </span>
        )}
        <span
          className={`ml-auto text-[10px] whitespace-nowrap ${
            tone === "fail" ? "text-red-600 font-semibold" : "text-gray-500"
          }`}
        >
          {VERDICT_LABEL[field.verdict]}
        </span>
      </div>
      {showDetail && (
        <div className="mt-1 space-y-0.5">
          {isText ? (
            <>
              {field.verdict !== "fill_incomplete" && (
                <p className="text-gray-600">
                  <span className="text-[10px] uppercase text-gray-400 mr-1">Cần</span>
                  <span className="whitespace-pre-wrap break-words">{field.expected || "(trống)"}</span>
                </p>
              )}
              <p className={tone === "fail" ? "text-red-600" : "text-gray-900"}>
                <span className="text-[10px] uppercase text-gray-400 mr-1">Trên PSD</span>
                <span className={`whitespace-pre-wrap break-words ${tone === "fail" ? "font-medium" : ""}`}>
                  {field.actual !== undefined ? field.actual || "(trống)" : "(chưa kiểm tra)"}
                </span>
              </p>
            </>
          ) : (
            <p className={tone === "fail" ? "text-red-600 font-medium" : "text-gray-700"}>
              Cần {vis!.expected} — {vis!.actual}
            </p>
          )}
          {tone !== "ok" && (
            <p className={tone === "fail" ? "text-red-700" : "text-amber-800"}>
              <span className="text-[10px] uppercase text-gray-400 mr-1">Nhận xét</span>
              {VERDICT_LABEL[field.verdict]}
            </p>
          )}
          {field.note && <p className="text-[10px] text-gray-500 italic">{field.note}</p>}
        </div>
      )}
    </div>
  )
}

// AI check image: Claude so nội dung các layer engine đọc (text, option bật/tắt) với personalization +
// note của khách — hiểu được note sửa câu, "bỏ 2025"…; config có insert_image thì xem thêm ảnh _gen
// cạnh ảnh khách. Tham khảo; logic khớp mà AI thấy lỗi thì badge thành CHÚ Ý.
const AI_RATING_LABEL: Record<DesignCheckAIRating, string> = {
  correct: "Đúng",
  wrong: "Sai",
  missed: "AI bỏ sót lỗi",
  note: "Nhận xét",
}

function feedbackWho(by?: string) {
  return by ? by.split("@")[0] : "?"
}

function FeedbackLine({ fb, general }: { fb: DesignCheckAIFeedback; general?: boolean }) {
  const good = fb.rating === "correct"
  const bad = fb.rating === "wrong" || fb.rating === "missed"
  return (
    <p className="text-[10px] text-gray-600 flex items-start gap-1">
      {good ? (
        <ThumbsUp className="h-2.5 w-2.5 text-green-600 shrink-0 mt-0.5" />
      ) : bad ? (
        <ThumbsDown className="h-2.5 w-2.5 text-red-600 shrink-0 mt-0.5" />
      ) : (
        <MessageSquare className="h-2.5 w-2.5 text-gray-500 shrink-0 mt-0.5" />
      )}
      <span className="min-w-0 break-words">
        <span className={`font-medium ${good ? "text-green-700" : bad ? "text-red-700" : "text-gray-700"}`}>
          {general && fb.rating === "correct" ? "AI đúng" : AI_RATING_LABEL[fb.rating]}
        </span>
        <span className="text-gray-400"> · {feedbackWho(fb.by)}</span>
        {fb.comment && <span className="text-gray-700">: {fb.comment}</span>}
      </span>
    </p>
  )
}

type AIRate = (issue: number, rating: DesignCheckAIRating, comment: string) => Promise<void>

// Ô nhập nhận xét kèm một đánh giá; Lưu mới gửi. missed/note bắt buộc ghi rõ.
function FeedbackForm({
  rating,
  general,
  onSave,
  onCancel,
}: {
  rating: DesignCheckAIRating
  general?: boolean
  onSave: (comment: string) => Promise<void>
  onCancel: () => void
}) {
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")
  const required = rating === "missed" || rating === "note"
  const placeholder =
    rating === "missed"
      ? "AI bỏ sót lỗi gì? (vd: thiếu năm 2026 ở dòng 2)"
      : rating === "note"
        ? "Nhận xét cho AI…"
        : rating === "wrong"
          ? "Vì sao sai? (không bắt buộc)"
          : "Ghi chú (không bắt buộc)"
  const save = async () => {
    if (required && !text.trim()) {
      setErr("Cần ghi nội dung")
      return
    }
    setSaving(true)
    setErr("")
    try {
      await onSave(text.trim())
    } catch (e) {
      setErr((e as Error).message || "Lưu không được")
      setSaving(false)
    }
  }
  return (
    <div className="mt-1 space-y-1">
      <p className="text-[10px] text-gray-500">
        {general && rating === "correct" ? "AI đúng" : AI_RATING_LABEL[rating]}
      </p>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save()
          if (e.key === "Escape") onCancel()
        }}
        maxLength={2000}
        rows={2}
        placeholder={placeholder}
        className="w-full rounded border border-gray-300 px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400"
      />
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded bg-violet-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {saving ? "Đang lưu…" : "Lưu"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded px-2 py-0.5 text-[10px] text-gray-600 hover:bg-gray-100"
        >
          Hủy
        </button>
        {err && <span className="text-[10px] text-red-600">{err}</span>}
      </div>
    </div>
  )
}

function RateButton({
  onClick,
  active,
  tone,
  children,
}: {
  onClick: () => void
  active?: boolean
  tone: "good" | "bad" | "neutral"
  children: ReactNode
}) {
  const color =
    tone === "good"
      ? active
        ? "border-green-400 bg-green-50 text-green-700"
        : "hover:border-green-300 hover:text-green-700"
      : tone === "bad"
        ? active
          ? "border-red-400 bg-red-50 text-red-700"
          : "hover:border-red-300 hover:text-red-700"
        : active
          ? "border-violet-400 bg-violet-50 text-violet-700"
          : "hover:border-violet-300 hover:text-violet-700"
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-0.5 rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] text-gray-600 ${color}`}
    >
      {children}
    </button>
  )
}

function AIReview({
  ai,
  feedback,
  onRate,
  itemKey,
}: {
  ai: DesignCheckAI
  feedback: DesignCheckAIFeedback[]
  onRate?: AIRate
  itemKey?: string
}) {
  // Giữ chỉ số gốc trong ai.issues — feedback trỏ theo chỉ số đó, còn hiển thị thì lỗi trước lưu ý sau.
  const indexed = ai.issues.map((is, idx) => ({ is, idx }))
  const errors = indexed.filter((x) => x.is.severity === "error")
  const warnings = indexed.filter((x) => x.is.severity !== "error")
  const [editing, setEditing] = useState<{ issue: number; rating: DesignCheckAIRating } | null>(null)
  const latestFor = (issue: number) => {
    for (let i = feedback.length - 1; i >= 0; i--) if (feedback[i].issue === issue) return feedback[i]
    return undefined
  }
  const general = feedback.filter((f) => f.issue < 0)
  const save = (issue: number, rating: DesignCheckAIRating) => async (comment: string) => {
    await onRate!(issue, rating, comment)
    setEditing(null)
  }
  return (
    <div
      className={`mt-2 rounded border px-2 py-1.5 ${
        errors.length > 0 ? "border-red-300 bg-white" : warnings.length > 0 ? "border-amber-200 bg-white" : "border-green-200 bg-white"
      }`}
    >
      <div className="flex items-center gap-1 mb-1">
        <Sparkles className="h-3 w-3 text-violet-600 shrink-0" />
        <span className="text-[11px] font-semibold text-gray-900">AI check image</span>
        <span
          className={`ml-auto text-[10px] font-semibold ${
            errors.length > 0 ? "text-red-600" : warnings.length > 0 ? "text-amber-600" : "text-green-600"
          }`}
        >
          {errors.length > 0
            ? `${errors.length} lỗi${warnings.length ? ` · ${warnings.length} lưu ý` : ""}`
            : warnings.length > 0
              ? `${warnings.length} lưu ý`
              : "Không thấy lỗi"}
        </span>
      </div>
      {ai.issues.length > 0 && (
        <div className="space-y-1">
          {[...errors, ...warnings].map(({ is, idx }) => {
            const last = latestFor(idx)
            const edit = editing?.issue === idx ? editing : null
            return (
              <div
                key={idx}
                className={`rounded px-1.5 py-1 text-xs ${is.severity === "error" ? "bg-red-50" : "bg-amber-50"}`}
              >
                <div className="flex items-start gap-1">
                  {is.severity === "error" ? (
                    <XCircle className="h-3 w-3 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-medium truncate" title={is.file || undefined}>
                        {is.where}
                      </span>
                      {is.file && (
                        <span className="shrink-0 rounded bg-gray-100 px-1 text-[10px] text-gray-600" title={is.file}>
                          {shortFile(is.file, itemKey)}
                        </span>
                      )}
                    </div>
                    {is.expected && (
                      <p className="text-gray-600">
                        <span className="text-[10px] uppercase text-gray-400 mr-1">Cần</span>
                        <span className="whitespace-pre-wrap break-words">{is.expected}</span>
                      </p>
                    )}
                    {is.actual !== undefined && is.actual !== "" && (
                      <p className={is.severity === "error" ? "text-red-600" : "text-gray-900"}>
                        <span className="text-[10px] uppercase text-gray-400 mr-1">Trên PSD</span>
                        <span
                          className={`whitespace-pre-wrap break-words ${is.severity === "error" ? "font-medium" : ""}`}
                        >
                          {is.actual}
                        </span>
                      </p>
                    )}
                    <p className={is.severity === "error" ? "text-red-700" : "text-amber-800"}>
                      <span className="text-[10px] uppercase text-gray-400 mr-1">Nhận xét</span>
                      {is.problem}
                    </p>
                    {onRate && !edit && (
                      <div className="mt-0.5 flex items-center gap-1">
                        <RateButton
                          tone="good"
                          active={last?.rating === "correct"}
                          onClick={() => setEditing({ issue: idx, rating: "correct" })}
                        >
                          <ThumbsUp className="h-2.5 w-2.5" /> Đúng
                        </RateButton>
                        <RateButton
                          tone="bad"
                          active={last?.rating === "wrong"}
                          onClick={() => setEditing({ issue: idx, rating: "wrong" })}
                        >
                          <ThumbsDown className="h-2.5 w-2.5" /> Sai
                        </RateButton>
                      </div>
                    )}
                    {edit && (
                      <FeedbackForm
                        key={edit.rating}
                        rating={edit.rating}
                        onSave={save(idx, edit.rating)}
                        onCancel={() => setEditing(null)}
                      />
                    )}
                    {last && !edit && <FeedbackLine fb={last} />}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-1 text-[10px] text-gray-400 italic">
        AI so nội dung layer với đơn của khách{ai.gen_image ? ` + ảnh gen (${ai.gen_image})` : ""} — chỉ để tham khảo, có thể nhầm.
      </p>
      {onRate && (
        <div className="mt-1 border-t border-gray-100 pt-1">
          {editing && editing.issue < 0 ? (
            <FeedbackForm
              key={editing.rating}
              rating={editing.rating}
              general
              onSave={save(-1, editing.rating)}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-gray-500 mr-0.5">Đánh giá AI:</span>
              <RateButton tone="good" onClick={() => setEditing({ issue: -1, rating: "correct" })}>
                <ThumbsUp className="h-2.5 w-2.5" /> AI đúng
              </RateButton>
              <RateButton tone="bad" onClick={() => setEditing({ issue: -1, rating: "missed" })}>
                <ThumbsDown className="h-2.5 w-2.5" /> AI bỏ sót lỗi
              </RateButton>
              <RateButton tone="neutral" onClick={() => setEditing({ issue: -1, rating: "note" })}>
                <MessageSquare className="h-2.5 w-2.5" /> Nhận xét
              </RateButton>
            </div>
          )}
          {general.length > 0 && (
            <div className="mt-1 space-y-0.5">
              {general.map((fb, i) => (
                <FeedbackLine key={i} fb={fb} general />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Đang "Kiểm lại": hỏi lại report mỗi chừng này — verify nằm cuối hàng đợi máy designer, vài phút.
const RECHECK_POLL_MS = 10_000
// Tự kiểm item chưa có report: chờ tối đa chừng này rồi thôi (product type chưa cấu hình design
// check thì không bao giờ có report — admin BE bỏ qua im lặng).
const AUTO_CHECK_GIVE_UP_MS = 10 * 60_000

export function DesignCheckPanel({ itemKey }: { itemKey: string }) {
  const { getToken } = useAuth()
  const [report, setReport] = useState<DesignCheckReport | null>(null)
  const [state, setState] = useState<"loading" | "none" | "ready" | "error">("loading")
  const [showMatches, setShowMatches] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [recheckErr, setRecheckErr] = useState("")
  // Tự kiểm khi chưa có report: autoAt = lúc đã gửi yêu cầu (null = chưa/bỏ cuộc).
  const autoFor = useRef<string | null>(null)
  const [autoAt, setAutoAt] = useState<number | null>(null)
  const [autoTick, setAutoTick] = useState(0)

  // Report mới nhất: DesignCheckReport | null (item chưa có) | "error".
  const fetchReport = useCallback(async (): Promise<DesignCheckReport | null | "error"> => {
    const token = getToken()
    if (!token || !itemKey) return null
    try {
      const res = await fetch(`/api/mera/design-check/${encodeURIComponent(itemKey)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 404) return null
      if (!res.ok) return "error"
      return (await res.json()) as DesignCheckReport
    } catch {
      return "error"
    }
  }, [itemKey, getToken])

  useEffect(() => {
    let cancelled = false
    setReport(null)
    setState("loading")
    setShowMatches(false)
    setRecheckErr("")
    setAutoAt(null)
    fetchReport().then((r) => {
      if (cancelled) return
      if (r === "error") setState("error")
      else if (r === null) setState("none")
      else {
        setReport(r)
        setState("ready")
      }
    })
    return () => {
      cancelled = true
    }
  }, [fetchReport])

  // Đang kiểm lại: hỏi lại định kỳ tới khi report mới về (fulfill BE thôi trả recheck_requested_at).
  const recheckPending = !!report?.recheck_requested_at
  useEffect(() => {
    if (!recheckPending) return
    let cancelled = false
    const timer = setTimeout(() => {
      fetchReport().then((r) => {
        if (cancelled || !r || r === "error") {
          // Lỗi mạng tạm: thử lại vòng sau (đổi object để effect chạy lại).
          if (!cancelled) setReport((cur) => (cur ? { ...cur } : cur))
          return
        }
        setReport(r)
      })
    }, RECHECK_POLL_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [report, recheckPending, fetchReport])

  // Item chưa có report nào (verify bị mất khi admin BE restart đúng lúc export, item export
  // trước khi bật tính năng…): tự gửi yêu cầu kiểm như nút "Kiểm lại" (user 2026-12-07) rồi chờ.
  // Product type chưa cấu hình design check: fulfill BE trả 409 ngay (không tạo request) →
  // autoAt không set, panel ẩn luôn. AUTO_CHECK_GIVE_UP_MS chỉ còn là lưới an toàn khi report
  // mãi không về (máy worker nghỉ dài…).
  useEffect(() => {
    if (state !== "none" || autoFor.current === itemKey) return
    autoFor.current = itemKey
    const token = getToken()
    if (!token) return
    fetch(`/api/mera/design-check/${encodeURIComponent(itemKey)}/recheck`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (res.ok) setAutoAt(Date.now())
      })
      .catch(() => {})
  }, [state, itemKey, getToken])

  useEffect(() => {
    if (state !== "none" || autoAt === null) return
    if (Date.now() - autoAt > AUTO_CHECK_GIVE_UP_MS) {
      setAutoAt(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      fetchReport().then((r) => {
        if (cancelled) return
        if (r && r !== "error") {
          setReport(r)
          setState("ready")
        } else {
          setAutoTick((t) => t + 1) // chưa có / lỗi mạng tạm: chờ vòng sau
        }
      })
    }, RECHECK_POLL_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [state, autoAt, autoTick, fetchReport])

  // Nút "Kiểm lại": admin BE đọc lại PSD hiện có trên Drive (designer vừa sửa…) và ra report mới.
  const recheck = async () => {
    const token = getToken()
    if (!token) return
    setRequesting(true)
    setRecheckErr("")
    try {
      const res = await fetch(`/api/mera/design-check/${encodeURIComponent(itemKey)}/recheck`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = (await res.json().catch(() => ({}))) as { requested_at?: string; error?: string }
      if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`)
      const at = data.requested_at || new Date().toISOString()
      setReport((r) => (r ? { ...r, recheck_requested_at: at } : r))
    } catch (e) {
      setRecheckErr((e as Error).message || "Không gửi được yêu cầu kiểm lại")
    } finally {
      setRequesting(false)
    }
  }

  const { problems, matches } = useMemo(() => {
    const fields = report?.fields || []
    return {
      problems: fields.filter((f) => verdictTone(f.verdict) !== "ok"),
      matches: fields.filter((f) => verdictTone(f.verdict) === "ok"),
    }
  }, [report])

  // Đánh giá AI check → fulfill BE ghi vào report.ai_feedback; cập nhật tại chỗ từ danh sách trả về.
  const rateAI: AIRate = async (issue, rating, comment) => {
    const token = getToken()
    if (!token || !report) throw new Error("Chưa đăng nhập")
    const res = await fetch(`/api/mera/design-check/${encodeURIComponent(itemKey)}/ai-feedback`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ report_id: report.id, issue, rating, comment }),
    })
    const data = (await res.json().catch(() => ({}))) as { ai_feedback?: DesignCheckAIFeedback[]; error?: string }
    if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`)
    setReport((r) => (r && r.item_key === report.item_key ? { ...r, ai_feedback: data.ai_feedback || [] } : r))
  }

  if (state === "error") return null

  // Chưa có báo cáo: đã tự yêu cầu kiểm thì hiện "đang kiểm…" trong lúc chờ; hết kiên nhẫn
  // (product type chưa cấu hình) hoặc gửi không được thì không chiếm chỗ như trước.
  if (state === "none") {
    if (autoAt === null) return null
    return (
      <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Loader2 className="h-3 w-3 animate-spin" />
          Chưa có kết quả design check — đã tự yêu cầu kiểm, đang chờ máy designer đọc PSD…
        </div>
      </div>
    )
  }

  if (state === "loading") {
    return (
      <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Loader2 className="h-3 w-3 animate-spin" />
          Đang tải design check…
        </div>
      </div>
    )
  }

  const summary = report?.summary
  // Logic khớp nhưng AI check image thấy lỗi → không để xanh, kẻo người duyệt lướt qua.
  const aiErrors = (report?.ai?.issues || []).filter((i) => i.severity === "error").length
  const tone =
    report?.status !== "done"
      ? "neutral"
      : summary === "fail"
        ? "fail"
        : summary === "attention" || aiErrors > 0
          ? "attention"
          : "pass"
  const wrap =
    tone === "fail"
      ? "bg-red-50 border-red-200"
      : tone === "attention"
        ? "bg-amber-50 border-amber-200"
        : tone === "pass"
          ? "bg-green-50 border-green-200"
          : "bg-gray-50 border-gray-200"
  const badge =
    tone === "fail" ? (
      <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <XCircle className="h-3 w-3" /> SAI LỆCH
      </span>
    ) : tone === "attention" ? (
      <span className="inline-flex items-center gap-1 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <AlertTriangle className="h-3 w-3" /> CHÚ Ý
      </span>
    ) : tone === "pass" ? (
      <span className="inline-flex items-center gap-1 rounded bg-green-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <CheckCircle2 className="h-3 w-3" /> KHỚP
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded bg-gray-400 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        {report?.status === "pending" ? "ĐANG KIỂM" : "LỖI KIỂM"}
      </span>
    )

  // Dòng kết luận to, màu rõ — người duyệt liếc một phát là biết trạng thái, không phải
  // dò cái badge nhỏ. problems đã gồm cả fail lẫn attention.
  const failCount = problems.filter((f) => verdictTone(f.verdict) === "fail").length
  const warnCount = problems.length - failCount
  const totalCount = (report?.fields || []).length
  const statusLine =
    report?.status === "done" ? (
      tone === "fail" ? (
        <div className="flex items-center gap-2 mb-2">
          <XCircle className="h-6 w-6 text-red-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-red-700 leading-tight">
              {failCount} field sai lệch so với {report?.manual ? "note của khách" : "dữ liệu điền"}
            </p>
            <p className="text-[11px] text-gray-600">
              {warnCount > 0 ? `${warnCount} field cần xem thêm · ` : ""}
              {matches.length}/{totalCount} field khớp
            </p>
          </div>
        </div>
      ) : tone === "attention" && warnCount === 0 ? (
        <div className="flex items-center gap-2 mb-2">
          <AlertTriangle className="h-6 w-6 text-amber-500 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-amber-700 leading-tight">
              Khớp {report?.manual ? "note" : "dữ liệu điền"} — AI thấy {aiErrors} lỗi so với đơn khách
            </p>
            <p className="text-[11px] text-gray-600">
              {matches.length}/{totalCount} field khớp · xem khung AI check image bên dưới
            </p>
          </div>
        </div>
      ) : tone === "attention" ? (
        <div className="flex items-center gap-2 mb-2">
          <AlertTriangle className="h-6 w-6 text-amber-500 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-amber-700 leading-tight">
              {warnCount} field cần xem lại
            </p>
            <p className="text-[11px] text-gray-600">
              {matches.length}/{totalCount} field khớp
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle2 className="h-6 w-6 text-green-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-green-700 leading-tight">
              {report?.manual ? "Thiết kế khớp note của khách" : "Thiết kế khớp dữ liệu điền"}
            </p>
            <p className="text-[11px] text-gray-600">
              {matches.length}/{totalCount} field khớp
            </p>
          </div>
        </div>
      )
    ) : null

  return (
    <div className={`rounded-lg p-3 border ${wrap}`}>
      <div className="flex items-center gap-2 mb-1">
        <h3 className="text-xs font-semibold text-gray-900">AI Design Check</h3>
        <button
          type="button"
          onClick={recheck}
          disabled={requesting || recheckPending}
          title="Đọc lại PSD hiện có trên Drive và kiểm lại (vd. designer vừa sửa)"
          className="ml-auto inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {requesting || recheckPending ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          {recheckPending ? "Đang kiểm lại…" : "Kiểm lại"}
        </button>
        {badge}
      </div>
      {recheckPending && (
        <p className="mb-1 text-[10px] text-blue-700">
          Đang chờ máy designer đọc lại PSD (có thể vài phút) — kết quả dưới đây là lần kiểm trước.
        </p>
      )}
      {recheckErr && <p className="mb-1 text-[10px] text-red-600">{recheckErr}</p>}

      {report?.status === "error" && (
        <p className="text-xs text-gray-600">{report.reason || "Không kiểm được thiết kế."}</p>
      )}
      {report?.status === "pending" && (
        <p className="text-xs text-gray-600">Đang chờ máy designer đọc lại PSD…</p>
      )}

      {report?.status === "done" && (
        <div className="space-y-1">
          {statusLine}
          {problems.length > 0 && (
            <div className="space-y-1">
              {problems.map((f, i) => (
                <FieldRow key={`${f.file}-${f.field_number}-${i}`} field={f} itemKey={report?.item_key} />
              ))}
            </div>
          )}
          {matches.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMatches((v) => !v)}
              className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700"
            >
              {showMatches ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              {matches.length} field khớp với {report?.manual ? "note" : "lần điền"}
            </button>
          )}
          {showMatches && (
            <div className="space-y-1">
              {matches.map((f, i) => (
                <FieldRow key={`${f.file}-${f.field_number}-m${i}`} field={f} itemKey={report?.item_key} />
              ))}
            </div>
          )}
          <p className="text-[10px] text-gray-400 italic">
            {report?.manual
              ? "AI không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh"
              : "So sánh PSD với dữ liệu đã điền — chỉ để tham khảo, vẫn cần xem ảnh."}
          </p>
        </div>
      )}
      {report?.ai && (
        <AIReview ai={report.ai} feedback={report.ai_feedback || []} onRate={rateAI} itemKey={report.item_key} />
      )}
    </div>
  )
}
