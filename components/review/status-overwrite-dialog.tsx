"use client"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { AlertTriangle } from "lucide-react"
import { describeChangeAuthor } from "@/utils/status-change"
import type { StatusOverwriteRequest } from "@/types/order-review"

/**
 * Somebody else changed this order's status first. Cancel has the focus on open, so a shortcut
 * key (Space / Enter) pressed at that moment keeps the colleague's result.
 */
export function StatusOverwriteDialog({ request }: { request: StatusOverwriteRequest }) {
  const { change, newStatus, answer } = request
  return (
    <AlertDialog open onOpenChange={(open) => !open && answer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-start gap-2">
            <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
            <span>Đơn này đã có người đổi trạng thái. Vẫn ghi đè?</span>
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-gray-600">
              <p>
                Đơn: <span className="font-mono font-semibold text-gray-900">#{change.itemId}</span>
              </p>
              <p>
                Hiện tại: <span className="font-semibold text-gray-900">{change.to}</span> —{" "}
                {describeChangeAuthor(change)}
              </p>
              <p>
                Bạn đang đổi thành: <span className="font-semibold text-gray-900">{newStatus}</span>
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => answer(false)}>Giữ {change.to}</AlertDialogCancel>
          <AlertDialogAction className="bg-red-600 hover:bg-red-700 text-white" onClick={() => answer(true)}>
            Ghi đè thành {newStatus}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
