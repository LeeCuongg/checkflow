"use client"

import { useEffect, useState } from "react"
import { type DriveImageSize, getDriveImageSize } from "@/lib/drive-image"
import { useImageEpoch } from "@/hooks/use-image-refresh"

// Pixel size of the ORIGINAL Drive file ("28686 × 13745 px"). What is on screen is a smaller
// render, so this is how a checker verifies the print file. Renders nothing until known.
export function OriginalSize({
  url,
  label,
  className,
}: {
  url: string | null | undefined
  /** Which image the size belongs to, where that is not already written next to it. */
  label?: string
  className?: string
}) {
  const epoch = useImageEpoch()
  const [size, setSize] = useState<DriveImageSize | null>(null)

  useEffect(() => {
    let cancelled = false
    setSize(null)
    getDriveImageSize(url).then((result) => {
      if (!cancelled) setSize(result)
    })
    return () => {
      cancelled = true
    }
  }, [url, epoch])

  if (!size) return null

  return (
    <span className={className} title="Kích thước file gốc trên Drive (ảnh đang xem là bản thu nhỏ)">
      {label && `${label}: `}
      {size.width} × {size.height} px
    </span>
  )
}
