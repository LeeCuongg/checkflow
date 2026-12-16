import { after } from "next/server"
import sharp from "sharp"
import { createServerClient } from "@/lib/supabase"
import { logServerError } from "@/lib/server-sentry"

// Server-side previews for Drive images Google has no thumbnail for — in practice the huge
// all-over-print files (28686 x 13745 px). The PNG is only ~8 MB, but a browser needs ~1.6 GB
// of RAM to show it, so the original bytes must never be sent in place of a thumbnail.
//
// Each file is downscaled once and kept in Supabase Storage for everybody. The object path
// contains the content hash, so a file replaced on Drive gets fresh previews.

const BUCKET = "drive-previews"
const PREVIEW_SIZES = [400, 1600, 4096] as const
type PreviewSize = (typeof PREVIEW_SIZES)[number]
type PreviewSet = Record<PreviewSize, Buffer>

const MAX_SOURCE_BYTES = 200 * 1024 * 1024
const MAX_SOURCE_PIXELS = 800_000_000
// An interlaced PNG cannot be decoded row by row: the whole bitmap has to fit in memory.
const MAX_INTERLACED_PIXELS = 100_000_000

const MAX_CACHED_SETS = 20

// One big image at a time, one thread, no libvips cache: ~370 MB peak for a 394 MP PNG.
sharp.cache(false)
sharp.concurrency(1)

export interface DrivePreviewSource {
  fileId: string
  md5Checksum?: string
  modifiedTime?: string
  /** Bytes, as a string (Drive API int64). */
  size?: string
}

/** The file can never be previewed (too large / not a readable image) — retrying won't help. */
class UnpreviewableError extends Error {}

/** Drive refused the download; carries the upstream response so the caller can handle it. */
class DriveDownloadError extends Error {
  constructor(readonly response: Response) {
    super(`Drive download failed: HTTP ${response.status}`)
  }
}

const recentSets = new Map<string, PreviewSet>()
const inFlight = new Map<string, Promise<PreviewSet>>()
let renderQueue: Promise<unknown> = Promise.resolve()

function runExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = renderQueue.then(task, task)
  renderQueue = run.catch(() => undefined)
  return run
}

function remember(key: string, set: PreviewSet) {
  recentSets.set(key, set)
  if (recentSets.size > MAX_CACHED_SETS) recentSets.delete(recentSets.keys().next().value!)
}

export async function renderPreviews(source: Buffer): Promise<PreviewSet> {
  const options = { limitInputPixels: MAX_SOURCE_PIXELS, sequentialRead: true }

  let largest: Buffer
  try {
    const meta = await sharp(source, options).metadata()
    const pixels = (meta.width ?? 0) * (meta.height ?? 0)
    if (meta.format === "png" && meta.isProgressive && pixels > MAX_INTERLACED_PIXELS) {
      throw new Error(`Interlaced PNG too large: ${meta.width}x${meta.height}`)
    }
    largest = await downscale(sharp(source, options).rotate(), 4096)
  } catch (error) {
    throw new UnpreviewableError((error as Error).message)
  }

  // The smaller sizes come from the 4096 render, so the source is decoded only once.
  const [small, medium] = await Promise.all([downscale(sharp(largest), 400), downscale(sharp(largest), 1600)])
  return { 400: small, 1600: medium, 4096: largest }
}

function downscale(image: sharp.Sharp, size: PreviewSize): Promise<Buffer> {
  return image
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90, smartSubsample: true, effort: 2 })
    .toBuffer()
}

async function downloadOriginal(source: DrivePreviewSource, accessToken: string): Promise<Buffer> {
  if (Number(source.size ?? 0) > MAX_SOURCE_BYTES) {
    throw new UnpreviewableError(`File too large: ${source.size} bytes`)
  }
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${source.fileId}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  )
  if (!response.ok) throw new DriveDownloadError(response)
  return Buffer.from(await response.arrayBuffer())
}

const objectPath = (key: string, size: PreviewSize) => `${key}/${size}.webp`

async function readStored(key: string, size: PreviewSize): Promise<Buffer | null> {
  try {
    const { data, error } = await createServerClient().storage.from(BUCKET).download(objectPath(key, size))
    // Any error is a miss: the preview is rendered again, and a failing upload gets logged.
    if (error || !data) return null
    return Buffer.from(await data.arrayBuffer())
  } catch {
    return null
  }
}

async function store(key: string, set: PreviewSet) {
  const bucket = createServerClient().storage.from(BUCKET)
  await Promise.all(
    PREVIEW_SIZES.map(async (size) => {
      const { error } = await bucket.upload(objectPath(key, size), set[size], {
        contentType: "image/webp",
        upsert: true,
      })
      if (error) throw error
    }),
  )
}

function createPreviews(key: string, source: DrivePreviewSource, accessToken: string): Promise<PreviewSet> {
  const pending = inFlight.get(key)
  if (pending) return pending

  // The download is inside the queue too, so waiting requests do not each hold an original.
  const promise = runExclusive(async () => {
    const set = await renderPreviews(await downloadOriginal(source, accessToken))
    remember(key, set)
    // Keep the function alive for the upload without making the viewer wait for it.
    after(() =>
      store(key, set).catch((error) =>
        logServerError(error as Error, { context: "drive-preview: store", fileId: source.fileId }),
      ),
    )
    return set
  }).finally(() => inFlight.delete(key))

  inFlight.set(key, promise)
  return promise
}

// Shown inside the viewer in place of the image. <img> renders it despite the error status.
function unpreviewableResponse(): Response {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#f3f4f6"/><text x="400" y="215" text-anchor="middle" font-family="sans-serif" font-size="32" font-weight="600" fill="#374151">Không tạo được ảnh xem trước</text><text x="400" y="262" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#6b7280">File quá lớn hoặc không đọc được — hãy mở trên Drive</text></svg>`
  return new Response(svg, {
    status: 422,
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" },
  })
}

/**
 * Preview of a file without a Drive thumbnail. The caller must have read the file's metadata
 * with the user's own token first: that is the access check for the shared stored copies.
 */
export async function drivePreviewResponse(
  source: DrivePreviewSource,
  requestedSize: number,
  accessToken: string,
): Promise<Response> {
  const size = PREVIEW_SIZES.find((s) => s >= requestedSize) ?? 4096
  const version = source.md5Checksum ?? source.modifiedTime?.replace(/\W/g, "") ?? "unversioned"
  const key = `${source.fileId}/${version}`

  try {
    const bytes =
      recentSets.get(key)?.[size] ??
      (await readStored(key, size)) ??
      (await createPreviews(key, source, accessToken))[size]

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: { "Content-Type": "image/webp", "Content-Length": String(bytes.length) },
    })
  } catch (error) {
    if (error instanceof DriveDownloadError) {
      // Several requests can share this failure, and a body can only be read once.
      return new Response(error.message, { status: error.response.status })
    }
    if (error instanceof UnpreviewableError) {
      logServerError(error, { context: "drive-preview: render", fileId: source.fileId, size: source.size })
      return unpreviewableResponse()
    }
    throw error
  }
}
