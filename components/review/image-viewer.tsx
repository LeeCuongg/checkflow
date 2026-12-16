"use client"

import type React from "react"
import { useRef, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { LazyImage } from "@/components/ui/lazy-image"
import { RotateCw, Camera, ExternalLink, ChevronLeft, ChevronRight, LayoutGrid, GalleryVertical, ZoomIn, ZoomOut, Maximize2 } from "lucide-react"
import type { Order } from "@/types/order"
import type { ViewMode, ActiveTab } from "@/types/order-review"
import { getImageUrl } from "@/utils/image-utils"
import { FloatingImage } from "./floating-image"
import { OriginalSize } from "./original-size"

const GRID_MODE_KEY = "orderReviewGridMode"

// Checkerboard behind designs so transparent / light artwork stays visible.
const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: "#f9fafb",
  backgroundImage:
    "linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)",
  backgroundSize: "20px 20px",
  backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
}

type MultiLayout = "single" | "grid" | "scroll"

const TILE_MIN_ZOOM = 1
const TILE_MAX_ZOOM = 8

interface GridTileProps {
  src: string | null
  originalUrl: string
  label: string
  selected: boolean
  checkerboard: boolean
  className?: string
  /** "always": the wheel zooms the tile. "ctrl": only Ctrl+wheel zooms, a plain wheel scrolls the list. */
  wheelZoom?: "always" | "ctrl"
  /** Mouse pressed on the image (not on its toolbar). */
  onActivate?: () => void
  /** Pointer left the tile while not panning. */
  onDeactivate?: () => void
  onExpand: () => void
}

// One cell of the grid view. Each tile keeps its own zoom / pan / rotation so the images
// can be inspected independently of one another.
function GridTile({
  src,
  originalUrl,
  label,
  selected,
  checkerboard,
  className = "",
  wheelZoom = "always",
  onActivate,
  onDeactivate,
  onExpand,
}: GridTileProps) {
  const tileRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [rotation, setRotation] = useState(0)
  const [isPanning, setIsPanning] = useState(false)
  const panStartRef = useRef({ x: 0, y: 0 })

  const applyZoom = (next: number) => {
    const clamped = Math.max(TILE_MIN_ZOOM, Math.min(TILE_MAX_ZOOM, next))
    setZoom(clamped)
    if (clamped === TILE_MIN_ZOOM) setPan({ x: 0, y: 0 })
  }

  const reset = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setRotation(0)
  }

  // Native listener: must be non-passive to stop the page scrolling, and must stop the event
  // before it reaches the viewer-wide wheel handler on the parent container.
  useEffect(() => {
    const tile = tileRef.current
    if (!tile) return
    const handleWheel = (e: WheelEvent) => {
      e.stopPropagation()
      // Plain wheel in a scrolling list: let the browser scroll.
      if (wheelZoom === "ctrl" && !e.ctrlKey) return
      e.preventDefault()
      setZoom((prev) => {
        const next = Math.max(TILE_MIN_ZOOM, Math.min(TILE_MAX_ZOOM, prev * (e.deltaY > 0 ? 0.9 : 1.1)))
        if (next === TILE_MIN_ZOOM) setPan({ x: 0, y: 0 })
        return next
      })
    }
    tile.addEventListener("wheel", handleWheel, { passive: false })
    return () => tile.removeEventListener("wheel", handleWheel)
  }, [wheelZoom])

  useEffect(() => {
    if (!isPanning) return
    const handleMove = (e: MouseEvent) => {
      setPan({ x: e.clientX - panStartRef.current.x, y: e.clientY - panStartRef.current.y })
    }
    const handleUp = () => setIsPanning(false)
    window.addEventListener("mousemove", handleMove)
    window.addEventListener("mouseup", handleUp)
    return () => {
      window.removeEventListener("mousemove", handleMove)
      window.removeEventListener("mouseup", handleUp)
    }
  }, [isPanning])

  const handleMouseDown = (e: React.MouseEvent) => {
    // Keep the viewer-wide pan handler on the parent container out of it.
    e.stopPropagation()
    onActivate?.()
    if (zoom <= 1) return
    e.preventDefault()
    panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y }
    setIsPanning(true)
  }

  const toolButtonClass =
    "p-1.5 bg-white/95 rounded-md shadow border border-gray-200 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed"

  return (
    <div
      ref={tileRef}
      onMouseDown={handleMouseDown}
      onDoubleClick={reset}
      onMouseLeave={() => {
        if (!isPanning) onDeactivate?.()
      }}
      className={`relative min-w-0 min-h-0 rounded-lg overflow-hidden border-2 ${
        selected ? "border-blue-500" : "border-gray-200"
      } ${className}`}
      style={{
        ...(checkerboard ? CHECKERBOARD_STYLE : { backgroundColor: "#ffffff" }),
        cursor: zoom > 1 ? (isPanning ? "grabbing" : "grab") : "default",
      }}
    >
      {src ? (
        <div
          className="w-full h-full"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            transition: isPanning ? "none" : "transform 0.1s ease-out",
          }}
        >
          <LazyImage
            src={src}
            alt={label}
            eager
            className="w-full h-full select-none"
            fit="contain"
            fallbackSrc="/placeholder.svg?height=600&width=800&text=Image"
            draggable={false}
          />
        </div>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-sm text-gray-500">No image</div>
      )}

      <span className="absolute top-2 left-2 bg-black/75 text-white text-xs font-medium px-2 py-0.5 rounded select-none">
        {label}
        <OriginalSize url={originalUrl} className="ml-1.5 font-normal tabular-nums" />
        {zoom > 1 && ` · ${Math.round(zoom * 100)}%`}
      </span>

      <div
        className="absolute top-2 right-2 flex gap-1"
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button onClick={() => applyZoom(zoom / 1.25)} disabled={zoom <= 1} className={toolButtonClass} title="Zoom out">
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => applyZoom(zoom * 1.25)}
          disabled={zoom >= TILE_MAX_ZOOM}
          className={toolButtonClass}
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button onClick={() => setRotation((r) => r + 90)} className={toolButtonClass} title="Rotate clockwise">
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button onClick={onExpand} className={toolButtonClass} title="View this image on its own">
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => window.open(originalUrl, "_blank")}
          className={toolButtonClass}
          title="Open in new tab"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

interface ImageViewerProps {
  order: Order
  viewMode: ViewMode
  activeTab: ActiveTab
  setActiveTab: (tab: ActiveTab) => void
  zoom: number
  setZoom: React.Dispatch<React.SetStateAction<number>>
  rotation: number
  setRotation: (rotation: number) => void
  panX: number
  setPanX: (x: number) => void
  panY: number
  setPanY: (y: number) => void
  isDragging: boolean
  setIsDragging: (dragging: boolean) => void
  dragStart: { x: number; y: number }
  setDragStart: (start: { x: number; y: number }) => void
  dragStartPan: { x: number; y: number }
  setDragStartPan: (start: { x: number; y: number }) => void
  screenshotTaken: boolean
  setScreenshotTaken: (taken: boolean) => void
  getCachedImageUrl: (url: string | null | undefined) => string | null
  onScreenshot?: () => void
  designUrls: string[]
  designIndex: number
  setDesignIndex: (index: number) => void
  mockupUrls: string[]
  mockupIndex: number
  setMockupIndex: (index: number) => void
}

export function ImageViewer({
  order,
  viewMode,
  activeTab,
  setActiveTab,
  zoom,
  setZoom,
  rotation,
  setRotation,
  panX,
  setPanX,
  panY,
  setPanY,
  isDragging,
  setIsDragging,
  dragStart,
  setDragStart,
  dragStartPan,
  setDragStartPan,
  screenshotTaken,
  setScreenshotTaken,
  getCachedImageUrl,
  onScreenshot,
  designUrls,
  designIndex,
  setDesignIndex,
  mockupUrls,
  mockupIndex,
  setMockupIndex,
}: ImageViewerProps) {
  const imageContainerRef = useRef<HTMLDivElement>(null)

  const safeDesignIndex = designUrls.length > 0 ? Math.min(designIndex, designUrls.length - 1) : 0
  const currentDesignUrl = designUrls[safeDesignIndex] ?? order.designLink ?? null

  const goToPreviousDesign = () =>
    setDesignIndex((safeDesignIndex - 1 + designUrls.length) % designUrls.length)
  const goToNextDesign = () => setDesignIndex((safeDesignIndex + 1) % designUrls.length)

  const safeMockupIndex = mockupUrls.length > 0 ? Math.min(mockupIndex, mockupUrls.length - 1) : 0
  const currentMockupUrl = mockupUrls[safeMockupIndex] ?? order.mockup ?? null

  const goToPreviousMockup = () =>
    setMockupIndex((safeMockupIndex - 1 + mockupUrls.length) % mockupUrls.length)
  const goToNextMockup = () => setMockupIndex((safeMockupIndex + 1) % mockupUrls.length)

  // Bottom-center pager shown inside the image area
  const renderBottomNav = (label: string, index: number, count: number, onPrev: () => void, onNext: () => void) =>
    count > 1 ? (
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/75 text-white rounded-full px-2 py-1 z-10">
        <button
          onClick={onPrev}
          className="p-1 hover:bg-white/20 rounded-full transition-colors"
          title={`Previous ${label}`}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-medium tabular-nums">
          {index + 1} / {count}
        </span>
        <button
          onClick={onNext}
          className="p-1 hover:bg-white/20 rounded-full transition-colors"
          title={`Next ${label}`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    ) : null

  // Grid mode: show every mockup / design of the active tab at once (an order has at most 4 of each).
  // "scroll" stacks them vertically instead: one image per screen, scroll down for the next.
  const [multiLayout, setMultiLayout] = useState<MultiLayout>("single")
  useEffect(() => {
    try {
      const saved = localStorage.getItem(GRID_MODE_KEY)
      // "true" is the value written before the scroll layout existed.
      if (saved === "grid" || saved === "true") setMultiLayout("grid")
      else if (saved === "scroll") setMultiLayout("scroll")
    } catch {}
  }, [])
  const changeMultiLayout = (next: MultiLayout) => {
    setMultiLayout(next)
    try {
      localStorage.setItem(GRID_MODE_KEY, next)
    } catch {}
  }
  const toggleGridMode = (next: boolean) => changeMultiLayout(next ? "grid" : "single")

  // The image the user clicked in the scroll layout: the wheel zooms it instead of scrolling.
  const [activeTile, setActiveTile] = useState<number | null>(null)
  useEffect(() => {
    setActiveTile(null)
  }, [activeTab, order.itemId, multiLayout])

  const gridUrls = activeTab === "mockup" ? mockupUrls : activeTab === "design" ? designUrls : []
  const canGrid = gridUrls.length > 1
  const showGrid = multiLayout !== "single" && canGrid

  // In scroll layout the wheel must scroll the list, so keep it away from the viewer-wide
  // wheel-zoom handler on the parent container (which calls preventDefault).
  const scrollListRef = useRef<HTMLDivElement>(null)
  const isScrollLayout = showGrid && multiLayout === "scroll"
  useEffect(() => {
    const list = scrollListRef.current
    if (!isScrollLayout || !list) return
    const stopWheel = (e: WheelEvent) => e.stopPropagation()
    list.addEventListener("wheel", stopWheel)
    return () => list.removeEventListener("wheel", stopWheel)
  }, [isScrollLayout, activeTab, order.itemId])

  const renderGridToggle = () => {
    if (!canGrid) return null
    const layoutButton = (layout: MultiLayout, icon: React.ReactNode, title: string) => (
      <Button
        size="sm"
        variant="outline"
        onClick={() => changeMultiLayout(multiLayout === layout ? "single" : layout)}
        className={`backdrop-blur-sm shadow-md border-gray-200 ${
          multiLayout === layout ? "bg-blue-100 hover:bg-blue-200 text-blue-700" : "bg-white/95 hover:bg-white"
        }`}
        title={multiLayout === layout ? "Show one image at a time" : title}
      >
        {icon}
      </Button>
    )
    return (
      <>
        {layoutButton("grid", <LayoutGrid className="h-4 w-4" />, `Show all ${gridUrls.length} images in a grid`)}
        {layoutButton(
          "scroll",
          <GalleryVertical className="h-4 w-4" />,
          `Show all ${gridUrls.length} images in a scrolling list`,
        )}
      </>
    )
  }

  const renderGrid = () => {
    const isDesign = activeTab === "design"
    const label = isDesign ? "Design" : "Mockup"
    const selectedIndex = isDesign ? safeDesignIndex : safeMockupIndex
    const selectIndex = isDesign ? setDesignIndex : setMockupIndex
    const isScroll = multiLayout === "scroll"

    return (
      <div className="relative w-full h-full">
        <div
          ref={isScroll ? scrollListRef : undefined}
          className={
            isScroll
              ? "absolute inset-0 p-2 flex flex-col gap-2 overflow-y-auto"
              : "absolute inset-0 p-2 grid grid-cols-2 gap-2"
          }
          style={isScroll ? undefined : { gridTemplateRows: gridUrls.length > 2 ? "1fr 1fr" : "1fr" }}
        >
          {gridUrls.map((url, i) => {
            const src = getCachedImageUrl(url)
            return (
              <GridTile
                key={`${order.itemId}-${activeTab}-grid-${i}`}
                src={src}
                originalUrl={url}
                label={`${label} ${i + 1}/${gridUrls.length}`}
                selected={isScroll ? i === activeTile : i === selectedIndex}
                checkerboard={isDesign}
                onActivate={() => {
                  setActiveTile(i)
                  if (i !== selectedIndex) selectIndex(i)
                }}
                onDeactivate={() => setActiveTile((current) => (current === i ? null : current))}
                // Scroll layout: each image fills the visible area, minus a strip that lets the next one peek in.
                className={isScroll ? "shrink-0 h-[calc(100%-2.5rem)]" : undefined}
                // Scroll layout: the wheel scrolls the list until an image is clicked, then it zooms that image.
                wheelZoom={isScroll && i !== activeTile ? "ctrl" : "always"}
                onExpand={() => {
                  selectIndex(i)
                  toggleGridMode(false)
                }}
              />
            )
          })}
        </div>
      </div>
    )
  }

  // Compact pager for the top-right toolbar
  const renderToolbarNav = (
    label: string,
    shortLabel: string,
    index: number,
    count: number,
    onPrev: () => void,
    onNext: () => void,
  ) => (
    <div className="flex items-center gap-0.5 bg-white/95 backdrop-blur-sm shadow-md border border-gray-200 rounded-md px-1">
      <Button
        size="sm"
        variant="ghost"
        onClick={onPrev}
        className="h-8 w-8 p-0 hover:bg-gray-100"
        title={`Previous ${label}`}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="text-xs font-medium text-gray-700 tabular-nums px-0.5 select-none">
        {shortLabel} {index + 1}/{count}
      </span>
      <Button
        size="sm"
        variant="ghost"
        onClick={onNext}
        className="h-8 w-8 p-0 hover:bg-gray-100"
        title={`Next ${label}`}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )

  useEffect(() => {
    const container = imageContainerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const delta = e.deltaY > 0 ? -10 : 10
      setZoom((prev) => Math.max(25, Math.min(800, prev + delta))) // Increased maximum zoom from 300% to 800% for better detail inspection
    }

    container.addEventListener("wheel", handleWheel, { passive: false })

    return () => {
      container.removeEventListener("wheel", handleWheel)
    }
  }, [setZoom])

  const handleImageMouseDown = (e: React.MouseEvent) => {
    if (zoom > 100) {
      setIsDragging(true)
      setDragStart({ x: e.clientX, y: e.clientY })
      setDragStartPan({ x: panX, y: panY })
      e.preventDefault()
    }
  }

  const handleImageMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 100) {
      const deltaX = e.clientX - dragStart.x
      const deltaY = e.clientY - dragStart.y
      setPanX(dragStartPan.x + deltaX)
      setPanY(dragStartPan.y + deltaY)
    }
  }

  const handleImageMouseUp = () => {
    setIsDragging(false)
  }

  const handleScreenshot = async () => {
    if (onScreenshot) {
      onScreenshot()
      return
    }

    if (!imageContainerRef.current) return

    try {
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")
      if (!ctx) return

      const container = imageContainerRef.current
      const containerRect = container.getBoundingClientRect()

      // Find the image element (skipping the loading placeholder LazyImage may still show)
      const imgElement = container.querySelector<HTMLImageElement>("img:not([alt='Loading...'])")
      if (!imgElement) return

      // Get the actual rendered image dimensions and position
      const imgRect = imgElement.getBoundingClientRect()

      const visibleLeft = Math.max(containerRect.left, imgRect.left)
      const visibleTop = Math.max(containerRect.top, imgRect.top)
      const visibleRight = Math.min(containerRect.right, imgRect.right)
      const visibleBottom = Math.min(containerRect.bottom, imgRect.bottom)

      const visibleWidth = Math.max(0, visibleRight - visibleLeft)
      const visibleHeight = Math.max(0, visibleBottom - visibleTop)

      // Set canvas size to match only the visible area
      canvas.width = visibleWidth
      canvas.height = visibleHeight

      // Create a new image to draw on canvas
      const img = new Image()
      // Drive images come through our own origin now, so requesting CORS would only
      // force a second download into a different cache partition.
      if (new URL(imgElement.src, window.location.href).origin !== window.location.origin) {
        img.crossOrigin = "anonymous"
      }

      img.onload = () => {
        const scaleX = img.naturalWidth / imgRect.width
        const scaleY = img.naturalHeight / imgRect.height

        const sourceX = (visibleLeft - imgRect.left) * scaleX
        const sourceY = (visibleTop - imgRect.top) * scaleY
        const sourceWidth = visibleWidth * scaleX
        const sourceHeight = visibleHeight * scaleY

        // Draw only the visible portion of the image
        ctx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight, // Source rectangle
          0,
          0,
          visibleWidth,
          visibleHeight, // Destination rectangle
        )

        // Convert canvas to blob and copy to clipboard
        canvas.toBlob(async (blob) => {
          if (blob) {
            try {
              await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])

              // Show animation
              setScreenshotTaken(true)
              setTimeout(() => setScreenshotTaken(false), 1000)
            } catch (error) {
              console.error("Failed to copy screenshot to clipboard:", error)
            }
          }
        }, "image/png")
      }

      img.src = imgElement.src
    } catch (error) {
      console.error("Failed to take screenshot:", error)
    }
  }

  const renderImageTabs = () => {
    const images = [
      {
        key: "product" as ActiveTab,
        label: "Product",
        src: getImageUrl(order.productImage, "other"),
        available: !!order.productImage,
      },
      {
        key: "mockup" as ActiveTab,
        label: "Mockup",
        src: getCachedImageUrl(currentMockupUrl),
        available: mockupUrls.length > 0 || !!order.mockup,
      },
      {
        key: "design" as ActiveTab,
        label: "Design",
        src: getCachedImageUrl(currentDesignUrl),
        available: designUrls.length > 0 || !!order.designLink,
      },
      {
        key: "customer" as ActiveTab,
        label: "Customer",
        src: getImageUrl(order.customerImage, "other"),
        available: !!order.customerImage,
      },
    ]

    return (
      <div className="space-y-1 h-full flex flex-col">
        {/* Tab Navigation — the layout toggle sits at its right end so no extra row is needed */}
        <div className="flex gap-2 items-center border-b border-gray-200 flex-shrink-0">
          {images.map((img) => (
            <button
              key={img.key}
              onClick={() => setActiveTab(img.key)}
              disabled={!img.available}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === img.key
                  ? "border-blue-500 text-blue-600"
                  : img.available
                    ? "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                    : "border-transparent text-gray-300 cursor-not-allowed"
              }`}
            >
              {img.label}
              {!img.available && " (N/A)"}
            </button>
          ))}
          <div className="ml-auto flex gap-1 pb-1">{renderGridToggle()}</div>
        </div>

        <div
          ref={imageContainerRef}
          className="relative bg-gray-50 rounded-lg flex-1 flex items-center justify-center min-h-0 overflow-hidden"
          onMouseDown={handleImageMouseDown}
          onMouseMove={handleImageMouseMove}
          onMouseUp={handleImageMouseUp}
          onMouseLeave={handleImageMouseUp}
          style={{ cursor: zoom > 100 ? (isDragging ? "grabbing" : "grab") : "default" }}
        >
          {(() => {
            const activeImage = images.find((img) => img.key === activeTab)
            if (!activeImage?.available || !activeImage.src) {
              return (
                <div className="text-center text-gray-500">
                  <div className="text-4xl mb-2">📷</div>
                  <p>No {activeImage?.label.toLowerCase()} image available</p>
                </div>
              )
            }

            if (showGrid) return renderGrid()

            return (
              <div className="relative w-full h-full flex items-center justify-center p-2">
                <div
                  className="relative max-w-full max-h-full flex items-center justify-center"
                  style={{
                    transform: `scale(${zoom / 100}) rotate(${rotation}deg) translate(${panX}px, ${panY}px)`,
                    transition: isDragging ? "none" : "transform 0.3s ease",
                  }}
                >
                  <LazyImage
                    key={`${order.itemId}-${activeImage.key}${activeImage.key === "design" ? `-${safeDesignIndex}` : activeImage.key === "mockup" ? `-${safeMockupIndex}` : ""}`}
                    src={activeImage.src}
                    alt={activeImage.label}
                    eager
                    className="max-w-none max-h-none w-auto h-auto rounded-lg shadow-lg select-none"
                    style={{
                      maxWidth: "90vw",
                      maxHeight: "80vh",
                      objectFit: "contain",
                    }}
                    fallbackSrc={`/placeholder.svg?height=600&width=800&text=${activeImage.label}`}
                    draggable={false}
                  />
                </div>

                <div className="absolute top-4 right-4 flex gap-2 z-10">
                  {activeTab === "mockup" &&
                    mockupUrls.length > 1 &&
                    renderToolbarNav("mockup", "M", safeMockupIndex, mockupUrls.length, goToPreviousMockup, goToNextMockup)}
                  {designUrls.length > 1 &&
                    renderToolbarNav("design", "D", safeDesignIndex, designUrls.length, goToPreviousDesign, goToNextDesign)}
                  {activeTab === "mockup" && currentMockupUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(currentMockupUrl, "_blank")}
                      className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                      title="Open mockup in new tab"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  )}
                  {activeTab === "design" && currentDesignUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(currentDesignUrl, "_blank")}
                      className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                      title="Open design in new tab"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRotation(rotation + 90)}
                    className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                    title="Rotate image clockwise (R)"
                  >
                    <RotateCw className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleScreenshot}
                    className={`bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200 transition-all duration-300 ${
                      screenshotTaken ? "bg-green-100 border-green-300 scale-110" : ""
                    }`}
                    title="Copy screenshot to clipboard"
                  >
                    <Camera
                      className={`h-4 w-4 transition-colors duration-300 ${screenshotTaken ? "text-green-600" : ""}`}
                    />
                  </Button>
                </div>

                {activeTab === "design" &&
                  renderBottomNav("design", safeDesignIndex, designUrls.length, goToPreviousDesign, goToNextDesign)}
                {activeTab === "mockup" &&
                  renderBottomNav("mockup", safeMockupIndex, mockupUrls.length, goToPreviousMockup, goToNextMockup)}

                {(activeTab === "mockup" || activeTab === "design") && (
                  <OriginalSize
                    url={activeTab === "mockup" ? currentMockupUrl : currentDesignUrl}
                    label={activeTab === "mockup" ? "Mockup" : "Design"}
                    className="absolute bottom-4 right-4 z-10 bg-black/75 text-white text-xs px-2 py-1 rounded tabular-nums select-none"
                  />
                )}

                {zoom > 100 && (
                  <div className="absolute bottom-4 left-4 bg-black/75 text-white text-xs px-2 py-1 rounded">
                    Drag to pan • Scroll to zoom
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      </div>
    )
  }

  const renderImageFloat = () => {
    const images = [
      {
        key: "product" as ActiveTab,
        label: "Product",
        src: getImageUrl(order.productImage, "other"),
        available: !!order.productImage,
      },
      {
        key: "mockup" as ActiveTab,
        label: "Mockup",
        src: getCachedImageUrl(currentMockupUrl),
        available: mockupUrls.length > 0 || !!order.mockup,
      },
      {
        key: "design" as ActiveTab,
        label: "Design",
        src: getCachedImageUrl(currentDesignUrl),
        available: designUrls.length > 0 || !!order.designLink,
      },
      {
        key: "customer" as ActiveTab,
        label: "Customer",
        src: getImageUrl(order.customerImage, "other"),
        available: !!order.customerImage,
      },
    ]

    return (
      <div className="space-y-1 h-full flex flex-col">
        {/* Tab Navigation — the layout toggle sits at its right end so no extra row is needed */}
        <div className="flex gap-2 items-center border-b border-gray-200 flex-shrink-0">
          {images.map((img) => (
            <button
              key={img.key}
              onClick={() => setActiveTab(img.key)}
              disabled={!img.available}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === img.key
                  ? "border-blue-500 text-blue-600"
                  : img.available
                    ? "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                    : "border-transparent text-gray-300 cursor-not-allowed"
              }`}
            >
              {img.label}
              {!img.available && " (N/A)"}
            </button>
          ))}
          <div className="ml-auto flex gap-1 pb-1">{renderGridToggle()}</div>
        </div>

        <div
          ref={imageContainerRef}
          className="relative bg-gray-50 rounded-lg flex-1 flex items-center justify-center min-h-0 overflow-hidden"
          onMouseDown={handleImageMouseDown}
          onMouseMove={handleImageMouseMove}
          onMouseUp={handleImageMouseUp}
          onMouseLeave={handleImageMouseUp}
          style={{ cursor: zoom > 100 ? (isDragging ? "grabbing" : "grab") : "default" }}
        >
          {(() => {
            const activeImage = images.find((img) => img.key === activeTab)
            if (!activeImage?.available || !activeImage.src) {
              return (
                <div className="text-center text-gray-500">
                  <div className="text-4xl mb-2">📷</div>
                  <p>No {activeImage?.label.toLowerCase()} image available</p>
                </div>
              )
            }

            if (showGrid) return renderGrid()

            return (
              <div className="relative w-full h-full flex items-center justify-center p-2">
                <div
                  className="relative max-w-full max-h-full flex items-center justify-center"
                  style={{
                    transform: `scale(${zoom / 100}) rotate(${rotation}deg) translate(${panX}px, ${panY}px)`,
                    transition: isDragging ? "none" : "transform 0.3s ease",
                  }}
                >
                  <LazyImage
                    key={`${order.itemId}-${activeImage.key}${activeImage.key === "design" ? `-${safeDesignIndex}` : activeImage.key === "mockup" ? `-${safeMockupIndex}` : ""}`}
                    src={activeImage.src}
                    alt={activeImage.label}
                    eager
                    className="max-w-none max-h-none w-auto h-auto rounded-lg shadow-lg select-none"
                    style={{
                      maxWidth: "90vw",
                      maxHeight: "80vh",
                      objectFit: "contain",
                    }}
                    fallbackSrc={`/placeholder.svg?height=600&width=800&text=${activeImage.label}`}
                    draggable={false}
                  />
                </div>

                <div className="absolute top-4 right-4 flex gap-2 z-10">
                  {activeTab === "mockup" &&
                    mockupUrls.length > 1 &&
                    renderToolbarNav("mockup", "M", safeMockupIndex, mockupUrls.length, goToPreviousMockup, goToNextMockup)}
                  {designUrls.length > 1 &&
                    renderToolbarNav("design", "D", safeDesignIndex, designUrls.length, goToPreviousDesign, goToNextDesign)}
                  {activeTab === "mockup" && currentMockupUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(currentMockupUrl, "_blank")}
                      className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                      title="Open mockup in new tab"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  )}
                  {activeTab === "design" && currentDesignUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(currentDesignUrl, "_blank")}
                      className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                      title="Open design in new tab"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRotation(rotation + 90)}
                    className="bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                    title="Rotate image clockwise (R)"
                  >
                    <RotateCw className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleScreenshot}
                    className={`bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200 transition-all duration-300 ${
                      screenshotTaken ? "bg-green-100 border-green-300 scale-110" : ""
                    }`}
                    title="Copy screenshot to clipboard"
                  >
                    <Camera
                      className={`h-4 w-4 transition-colors duration-300 ${screenshotTaken ? "text-green-600" : ""}`}
                    />
                  </Button>
                </div>

                {activeTab === "design" &&
                  renderBottomNav("design", safeDesignIndex, designUrls.length, goToPreviousDesign, goToNextDesign)}
                {activeTab === "mockup" &&
                  renderBottomNav("mockup", safeMockupIndex, mockupUrls.length, goToPreviousMockup, goToNextMockup)}

                {(activeTab === "mockup" || activeTab === "design") && (
                  <OriginalSize
                    url={activeTab === "mockup" ? currentMockupUrl : currentDesignUrl}
                    label={activeTab === "mockup" ? "Mockup" : "Design"}
                    className="absolute bottom-4 right-4 z-10 bg-black/75 text-white text-xs px-2 py-1 rounded tabular-nums select-none"
                  />
                )}

                {zoom > 100 && (
                  <div className="absolute bottom-4 left-4 bg-black/75 text-white text-xs px-2 py-1 rounded">
                    Drag to pan • Scroll to zoom
                  </div>
                )}
              </div>
            )
          })()}
        </div>

        {(designUrls.length > 0 || order.designLink) && (
          <FloatingImage
            order={order}
            activeTab="design"
            getCachedImageUrl={getCachedImageUrl}
            designUrls={designUrls}
            designIndex={safeDesignIndex}
            setDesignIndex={setDesignIndex}
            mockupUrls={mockupUrls}
            mockupIndex={safeMockupIndex}
          />
        )}
      </div>
    )
  }

  const renderImageStack = () => {
    const images = [
      {
        label: "Product Image",
        src: getImageUrl(order.productImage, "other"),
        originalSrc: order.productImage,
      },
      ...(mockupUrls.length > 0
        ? mockupUrls.map((url, i) => ({
            label: mockupUrls.length > 1 ? `Mockup Image ${i + 1}` : "Mockup Image",
            src: getCachedImageUrl(url),
            originalSrc: url,
          }))
        : [
            {
              label: "Mockup Image",
              src: getCachedImageUrl(getImageUrl(order.mockup, "mockup")),
              originalSrc: order.mockup,
            },
          ]),
      ...(designUrls.length > 0
        ? designUrls.map((url, i) => ({
            label: designUrls.length > 1 ? `Design Image ${i + 1}` : "Design Image",
            src: getCachedImageUrl(url),
            originalSrc: url,
          }))
        : [
            {
              label: "Design Image",
              src: getImageUrl(order.designLink, "design"),
              originalSrc: order.designLink,
            },
          ]),
      {
        label: "Customer Image",
        src: getImageUrl(order.customerImage, "other"),
        originalSrc: order.customerImage,
      },
    ]

    return (
      <div className="space-y-6 h-full">
        {images.map((img, index) => (
          <div key={index} className="space-y-2">
            <h4 className="text-sm font-medium text-gray-700">
              {img.label}
              <OriginalSize url={img.originalSrc} className="ml-2 text-xs font-normal text-gray-500 tabular-nums" />
            </h4>
            <div
              className="relative bg-gray-50 rounded-lg flex items-center justify-center overflow-hidden"
              style={{ minHeight: "300px" }}
            >
              {img.src ? (
                <div className="relative w-full h-full flex items-center justify-center p-4">
                  <LazyImage
                    key={`${order.itemId}-${img.label}`}
                    src={img.src}
                    alt={img.label}
                    className="max-w-full max-h-full object-contain rounded-lg shadow-sm"
                    fit="contain"
                    style={{ maxHeight: "500px" }}
                    fallbackSrc={`/placeholder.svg?height=400&width=600&text=${img.label}`}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => img.originalSrc && window.open(img.originalSrc, "_blank")}
                    className="absolute top-2 right-2 bg-white/95 backdrop-blur-sm shadow-md hover:bg-white border-gray-200"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="text-center text-gray-500">
                  <div className="text-4xl mb-2">📷</div>
                  <p>No {img.label.toLowerCase()} available</p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    )
  }

  return viewMode === "tabs" ? renderImageTabs() : viewMode === "float" ? renderImageFloat() : renderImageStack()
}
