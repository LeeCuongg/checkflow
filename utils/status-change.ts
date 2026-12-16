import type { ExternalStatusChange } from "@/types/order-review"

/** "bởi Nguyễn A lúc 10:32 (10 phút trước)"; leaves out whatever is unknown. */
export function describeChangeAuthor(change: ExternalStatusChange, now: Date = new Date()): string {
  const who = change.by ? `bởi ${change.by}` : "không rõ người đổi"
  const at = change.at ? new Date(change.at) : null
  if (!at || Number.isNaN(at.getTime())) return who

  const time = at.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
  const isToday = at.toDateString() === now.toDateString()
  const when = isToday ? time : `${time} ${at.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}`

  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000))
  const ago =
    minutes < 1
      ? "vừa xong"
      : minutes < 60
        ? `${minutes} phút trước`
        : minutes < 1440
          ? `${Math.floor(minutes / 60)} giờ trước`
          : `${Math.floor(minutes / 1440)} ngày trước`
  return `${who} lúc ${when} (${ago})`
}
