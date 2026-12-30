/** Binary decoding, magic-byte MIME detection, safe output naming, and error sanitization. */
import { randomBytes } from 'node:crypto'
import { extname } from 'node:path'
import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable error codes produced by the media generation tools. */
export type MediaErrorCode =
  | 'MEDIA_NOT_CONFIGURED'
  | 'MEDIA_MODEL_NOT_FOUND'
  | 'MEDIA_REQUEST_FAILED'
  | 'MEDIA_INVALID_RESPONSE'
  | 'MEDIA_WRITE_FAILED'

/** Typed failure surfaced by image and video generation tools. */
export class MediaToolError extends HarnessError {
  override readonly code: MediaErrorCode

  /**
   * Create a typed media tool failure.
   * @param message - safe human-readable explanation (must never carry raw base64 payloads).
   * @param code - stable programmatic error code.
   */
  constructor(message: string, code: MediaErrorCode) {
    super(message, code)
    this.name = 'MediaToolError'
    this.code = code
  }
}

/** Detected image format and canonical file extension. */
export interface DetectedMediaFormat {
  readonly mimeType: string
  readonly extension: string
}

const DATA_URI_BASE64_RE = /^data:([^;,]+);base64,/i
const LONG_BASE64_TOKEN_RE = /[A-Za-z0-9+/=]{120,}/g
const MAX_ERROR_MESSAGE_CHARS = 400

/**
 * Strip data URI headers and raw base64 blobs from error text so sensitive or
 * multi-megabyte payloads never enter model context or session transcripts.
 * @param raw - untrusted error text or response snippet.
 * @returns a bounded, base64-free diagnostic message.
 */
export function sanitizeMediaErrorText(raw: string): string {
  const withoutDataUri = raw.replace(/data:[^;\s]+;base64,[a-z0-9+/=]+/gi, '[omitted-base64-data-uri]')
  const withoutLongBase64 = withoutDataUri.replace(LONG_BASE64_TOKEN_RE, '[omitted-base64]')
  const collapsed = withoutLongBase64.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= MAX_ERROR_MESSAGE_CHARS) return collapsed
  return `${collapsed.slice(0, MAX_ERROR_MESSAGE_CHARS)}...`
}

/**
 * Extract a concise, safe error message from a gateway error JSON or text response.
 * @param status - HTTP status code returned by the gateway.
 * @param bodyText - raw response body text.
 * @returns safe error message suitable for {@link MediaToolError}.
 */
export function formatGatewayError(status: number, bodyText: string): string {
  let detail = ''
  let parsed: unknown
  try {
    parsed = JSON.parse(bodyText)
  } catch (_jsonParseError) {
    // Non-JSON error bodies fall back to sanitized raw text below.
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>
    const errObj = record.error
    if (errObj && typeof errObj === 'object' && !Array.isArray(errObj)) {
      const msg = (errObj as Record<string, unknown>).message
      if (typeof msg === 'string' && msg.trim()) {
        detail = msg
      }
    } else if (typeof record.message === 'string' && record.message.trim()) {
      detail = record.message
    }
  }
  const safe = sanitizeMediaErrorText(detail || bodyText)
  return safe ? `Gateway request failed (HTTP ${status}): ${safe}` : `Gateway request failed (HTTP ${status})`
}

/**
 * Decode a raw base64 string or `data:<mime>;base64,...` URI into bytes.
 * @param encoded - base64 image payload returned by OpenAI or Gemini image APIs.
 * @returns decoded bytes and optional MIME type declared in a data URI prefix.
 */
export function decodeBase64Payload(encoded: string): { readonly bytes: Uint8Array; readonly declaredMime?: string } {
  const trimmed = encoded.trim()
  if (!trimmed) {
    throw new MediaToolError('Gateway returned an empty base64 image payload', 'MEDIA_INVALID_RESPONSE')
  }
  let declaredMime: string | undefined
  let body = trimmed
  const match = DATA_URI_BASE64_RE.exec(trimmed)
  if (match) {
    declaredMime = match[1]?.toLowerCase()
    body = trimmed.slice(match[0].length)
  }
  const normalized = body.replace(/\s+/g, '')
  const buffer = Buffer.from(normalized, 'base64')
  if (buffer.byteLength === 0) {
    throw new MediaToolError('Gateway returned an unreadable base64 image payload', 'MEDIA_INVALID_RESPONSE')
  }
  return { bytes: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength), ...(declaredMime ? { declaredMime } : {}) }
}

/**
 * Inspect magic bytes (with optional MIME fallback) to identify image format.
 * @param bytes - decoded image bytes.
 * @param fallbackMime - optional MIME type from HTTP header or API payload.
 * @returns canonical MIME type and file extension without a leading dot.
 */
export function detectImageFormat(bytes: Uint8Array, fallbackMime?: string): DetectedMediaFormat {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mimeType: 'image/png', extension: 'png' }
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' }
  }
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mimeType: 'image/webp', extension: 'webp' }
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { mimeType: 'image/gif', extension: 'gif' }
  }
  const normalized = fallbackMime?.split(';')[0]?.trim().toLowerCase()
  switch (normalized) {
    case 'image/jpeg':
    case 'image/jpg':
      return { mimeType: 'image/jpeg', extension: 'jpg' }
    case 'image/webp':
      return { mimeType: 'image/webp', extension: 'webp' }
    case 'image/gif':
      return { mimeType: 'image/gif', extension: 'gif' }
    default:
      return { mimeType: 'image/png', extension: 'png' }
  }
}

/**
 * Map a video MIME type or file path to a canonical video format.
 * @param contentType - optional HTTP `Content-Type` header value.
 * @returns canonical MIME type and extension without a leading dot.
 */
export function detectVideoFormat(contentType?: string | null): DetectedMediaFormat {
  const normalized = contentType?.split(';')[0]?.trim().toLowerCase()
  switch (normalized) {
    case 'video/webm':
      return { mimeType: 'video/webm', extension: 'webm' }
    case 'video/quicktime':
      return { mimeType: 'video/quicktime', extension: 'mov' }
    case 'video/x-m4v':
      return { mimeType: 'video/x-m4v', extension: 'm4v' }
    default:
      return { mimeType: 'video/mp4', extension: 'mp4' }
  }
}

/**
 * Infer a MIME type from a local file path for uploading reference images.
 * @param filePath - path to a local image file.
 * @returns MIME type string.
 */
export function mimeTypeFromPath(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.mp4':
      return 'video/mp4'
    case '.webm':
      return 'video/webm'
    case '.mov':
      return 'video/quicktime'
    case '.m4v':
      return 'video/x-m4v'
    default:
      return 'image/png'
  }
}

/**
 * Generate a collision-free filename for a generated media asset.
 * @param prefix - short prefix such as `img` or `vid`.
 * @param extension - file extension without leading dot.
 * @param index - optional 1-based index when saving multiple outputs in one call.
 * @returns a safe filename.
 */
export function generateMediaFileName(prefix: 'img' | 'vid', extension: string, index?: number): string {
  const now = new Date()
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('')
  const rand = randomBytes(3).toString('hex')
  const suffix = index === undefined ? '' : `-${String(index)}`
  return `${prefix}-${stamp}-${rand}${suffix}.${extension}`
}
