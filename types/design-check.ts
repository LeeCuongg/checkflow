// Design check (Mera/_workspace/design-check/plan.md): sau khi Export DESIGNED, admin BE đọc lại
// các layer đã cấu hình trong PSD và so với fill report → design_check_reports (Mongo chung).
// CheckFlow đọc qua fulfill BE: GET /api/v2/design-check/:item_key, POST /api/v2/design-check/batch.

export type DesignCheckVerdict =
  | "match" // đúng y như lần điền
  | "case_diff" // chỉ khác hoa thường
  | "designer_fixed" // khác lần điền nhưng khớp Personalization (designer sửa lỗi tách)
  | "mismatch" // khác và không có trong note → khả năng sai thiết kế
  | "missing_content" // trên PSD chỉ có MỘT PHẦN giá trị cần (engine đã thử ghép layer tách mà vẫn thiếu)
  | "layer_missing" // layer cấu hình không còn trong PSD
  | "unchecked" // không đọc được (smart object không mở, không phải text layer…)
  | "fill_incomplete" // lần điền đã cảnh báo field này (engine không điền được)

export type DesignCheckSummary = "pass" | "attention" | "fail"
export type DesignCheckStatus = "done" | "error" | "pending"

export interface DesignCheckChild {
  name: string
  visible: boolean
}

export interface DesignCheckField {
  file: string
  template?: string
  field_number: number
  label: string
  layer_type: "text" | "visibility" | "visibility_flat" | "show_if" | string
  layer_name: string
  verdict: DesignCheckVerdict
  expected?: string
  actual?: string
  expected_child?: string
  children?: DesignCheckChild[]
  expected_visible?: boolean
  visible?: boolean
  note?: string
}

export interface DesignCheckFile {
  template?: string
  file: string
  drive_id: string
  md5_fill?: string
  md5_now?: string
  designer_touched: boolean
}

export interface DesignCheckFeedback {
  // miss = check pass mà Support trả sửa vì sai chữ; false_alarm = check fail mà Support confirm;
  // out_of_scope = trả sửa vì ảnh/bố cục/màu — ngoài phạm vi check text, input cho P5.
  kind: "miss" | "false_alarm" | "out_of_scope"
  change_type?: string
  note?: string
  by?: string
  at: string
}

export interface DesignCheckReport {
  id?: string
  project_id: string
  item_key: string
  order_id?: string
  product_type?: string
  variant?: string
  status: DesignCheckStatus
  summary?: DesignCheckSummary
  reason?: string
  job_id?: string
  /** Đơn làm tay (không fill máy): chuẩn so là note của khách, không phải lần điền. */
  manual?: boolean
  fill_run_id?: string
  fill_finished_at?: string
  config_version?: number
  config_version_now?: number
  files?: DesignCheckFile[]
  fields?: DesignCheckField[]
  counts?: Partial<Record<DesignCheckVerdict, number>>
  warnings?: string[]
  feedback?: DesignCheckFeedback[]
  /** AI check: Claude so layer đọc từ PSD (+ ảnh gen) với đơn khách — không có khi AI tắt/hết quota. */
  ai?: DesignCheckAI
  ai_error?: string
  /** Người dùng đánh giá AI check (đúng/sai từng lỗi, bỏ sót, nhận xét) — dữ liệu để cải thiện prompt. */
  ai_feedback?: DesignCheckAIFeedback[]
  /** Có người bấm "Kiểm lại" sau report này và report mới chưa có (đang chờ máy designer đọc lại). */
  recheck_requested_at?: string
  created_at: string
  finished_at?: string
}

export interface DesignCheckAIIssue {
  severity: "error" | "warning"
  where: string
  /** File PSD chứa layer ("" khi lỗi chỉ thấy trên ảnh). */
  file?: string
  /** Nhận xét ngắn: "Thừa dấu .", "Thiếu từ …". */
  problem: string
  /** Trên PSD: chữ đang nằm trên design ("" khi không phải lỗi chữ). */
  actual?: string
  expected: string
}

export interface DesignCheckAI {
  verdict: "ok" | "issues"
  issues: DesignCheckAIIssue[]
  model?: string
  layers?: number
  images?: number
  /** File ảnh gen đã xem (config có insert_image). */
  gen_image?: string
  at?: string
}

/**
 * issue ≥ 0: đánh giá lỗi thứ issue trong ai.issues (correct = AI bắt đúng, wrong = báo nhầm).
 * issue = -1: đánh giá chung (correct = AI đúng, missed = AI bỏ sót lỗi, note = nhận xét) —
 * missed/note bắt buộc có comment.
 */
export type DesignCheckAIRating = "correct" | "wrong" | "missed" | "note"

export interface DesignCheckAIFeedback {
  issue: number
  rating: DesignCheckAIRating
  comment?: string
  issue_where?: string
  issue_problem?: string
  issue_severity?: string
  model?: string
  by?: string
  at: string
}

export interface DesignCheckSummaryRow {
  item_key: string
  status: DesignCheckStatus
  summary?: DesignCheckSummary
  counts?: Partial<Record<DesignCheckVerdict, number>>
  created_at: string
}

export interface DesignCheckBatchResponse {
  reports: Record<string, DesignCheckSummaryRow>
}
