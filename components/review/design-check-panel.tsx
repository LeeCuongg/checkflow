"use client"

// Design check (Mera/_workspace/design-check/plan.md §4): engine đọc lại layer đã cấu hình trong
// PSD sau khi designer làm và so với fill report. Panel này hiện kết quả cho Support — tham khảo,
// KHÔNG chặn thao tác duyệt: pass vẫn phải xem ảnh, fail chỉ là chỗ cần nhìn kỹ.

import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Loader2, XCircle } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import type { DesignCheckField, DesignCheckReport, DesignCheckVerdict } from "@/types/design-check"

const VERDICT_LABEL: Record<DesignCheckVerdict, string> = {
  match: "Khớp",
  case_diff: "Khác hoa thường",
  designer_fixed: "Designer đã sửa theo Personalization",
  mismatch: "Sai lệch",
  layer_missing: "Mất layer",
  unchecked: "Không đọc được",
  fill_incomplete: "Engine chưa điền được",
}

const FAIL_VERDICTS: DesignCheckVerdict[] = ["mismatch", "layer_missing"]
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

function FieldRow({ field }: { field: DesignCheckField }) {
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
                  {field.actual !== undefined ? field.actual || "(trống)" : "(không đọc được)"}
                </span>
              </p>
            </>
          ) : (
            <p className={tone === "fail" ? "text-red-600 font-medium" : "text-gray-700"}>
              Cần {vis!.expected} — {vis!.actual}
            </p>
          )}
          {field.note && <p className="text-[10px] text-gray-500 italic">{field.note}</p>}
        </div>
      )}
    </div>
  )
}

export function DesignCheckPanel({ itemKey }: { itemKey: string }) {
  const { getToken } = useAuth()
  const [report, setReport] = useState<DesignCheckReport | null>(null)
  const [state, setState] = useState<"loading" | "none" | "ready" | "error">("loading")
  const [showMatches, setShowMatches] = useState(false)

  useEffect(() => {
    let cancelled = false
    setReport(null)
    setState("loading")
    setShowMatches(false)
    const token = getToken()
    if (!token || !itemKey) {
      setState("none")
      return
    }
    fetch(`/api/mera/design-check/${encodeURIComponent(itemKey)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404) {
          setState("none")
          return
        }
        if (!res.ok) {
          setState("error")
          return
        }
        setReport((await res.json()) as DesignCheckReport)
        setState("ready")
      })
      .catch(() => {
        if (!cancelled) setState("error")
      })
    return () => {
      cancelled = true
    }
  }, [itemKey, getToken])

  const { problems, matches } = useMemo(() => {
    const fields = report?.fields || []
    return {
      problems: fields.filter((f) => verdictTone(f.verdict) !== "ok"),
      matches: fields.filter((f) => verdictTone(f.verdict) === "ok"),
    }
  }, [report])

  // Item chưa có báo cáo (engine không điền / chưa export từ khi bật tính năng): không chiếm chỗ.
  if (state === "none" || state === "error") return null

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
  const tone =
    report?.status !== "done"
      ? "neutral"
      : summary === "fail"
        ? "fail"
        : summary === "attention"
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
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-xs font-semibold text-gray-900">AI Design Check</h3>
        {badge}
      </div>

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
                <FieldRow key={`${f.file}-${f.field_number}-${i}`} field={f} />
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
                <FieldRow key={`${f.file}-${f.field_number}-m${i}`} field={f} />
              ))}
            </div>
          )}
          <p className="text-[10px] text-gray-400 italic">
            {report?.manual
              ? "Đơn làm tay — so PSD với note của khách (AI phân tích). Chỉ để tham khảo, vẫn cần xem ảnh."
              : "So sánh PSD với dữ liệu đã điền — chỉ để tham khảo, vẫn cần xem ảnh."}
          </p>
        </div>
      )}
    </div>
  )
}
