import { type NextRequest, NextResponse } from "next/server"
import sharp from "sharp"
import { verifyImageToken } from "@/lib/image-token"
import { getDriveAccessToken, invalidateDriveAccessToken, DriveAuthError } from "@/lib/google-drive-server"
import { logServerError } from "@/lib/server-sentry"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,}$/
const IMMUTABLE_CACHE = "private, max-age=31536000, immutable"
// Enough for the image header, even with an ICC profile / EXIF block in front of it.
const HEADER_BYTES = 512 * 1024

interface Size {
  width: number
  height: number
}

async function sizeFromHeader(header: Buffer): Promise<Size | null> {
  // PNG: always at a fixed offset. Photoshop can put megabytes of metadata before the pixels,
  // which makes a truncated file unreadable for sharp.
  if (header.length >= 24 && header.toString("latin1", 1, 4) === "PNG") {
    return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
  }

  const meta = await sharp(header, { limitInputPixels: false, failOn: "none" })
    .metadata()
    .catch(() => null)
  if (!meta?.width || !meta.height) return null

  // EXIF orientations 5-8 are displayed rotated by 90°.
  const rotated = (meta.orientation ?? 1) >= 5
  return { width: rotated ? meta.height : meta.width, height: rotated ? meta.width : meta.height }
}

async function sizeFromDrive(fileId: string, accessToken: string): Promise<Size | null> {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=imageMediaMetadata(width,height)&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  )
  if (!response.ok) return null
  const { width, height } = (await response.json()).imageMediaMetadata ?? {}
  return width && height ? { width, height } : null
}

// GET /api/drive-image/:fileId/info?k=<image token> → { width, height } of the ORIGINAL file.
// The viewer shows downscaled renders, so their pixel size says nothing about the print file.
export async function GET(request: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params
  const token = request.nextUrl.searchParams.get("k")

  if (!FILE_ID_PATTERN.test(fileId)) return NextResponse.json({ error: "Invalid file id" }, { status: 400 })
  if (!token) return NextResponse.json({ error: "Missing image token" }, { status: 401 })

  let userId: string
  try {
    userId = await verifyImageToken(token)
  } catch {
    return NextResponse.json({ error: "Invalid or expired image token" }, { status: 401 })
  }

  // The file header comes first: Drive may leave its own imageMediaMetadata empty for the
  // files it cannot process — exactly the huge ones people need to check.
  const readHeader = async () =>
    fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`, {
      headers: { Authorization: `Bearer ${await getDriveAccessToken(userId)}`, Range: `bytes=0-${HEADER_BYTES - 1}` },
      cache: "no-store",
    })

  try {
    let upstream = await readHeader()
    if (upstream.status === 401) {
      invalidateDriveAccessToken(userId)
      upstream = await readHeader()
    }
    if (!upstream.ok) {
      return NextResponse.json({ error: "Failed to read file from Drive" }, { status: upstream.status })
    }

    const header = Buffer.from(await upstream.arrayBuffer())
    const size = (await sizeFromHeader(header)) ?? (await sizeFromDrive(fileId, await getDriveAccessToken(userId)))
    if (!size) return NextResponse.json({ error: "Not a readable image" }, { status: 422 })

    return NextResponse.json(size, { headers: { "Cache-Control": IMMUTABLE_CACHE } })
  } catch (error) {
    if (error instanceof DriveAuthError) return NextResponse.json({ error: error.message }, { status: 401 })
    logServerError(error as Error, { context: "GET /api/drive-image/[fileId]/info", userId, fileId })
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
  }
}
