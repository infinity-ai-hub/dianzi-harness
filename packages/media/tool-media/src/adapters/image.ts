/** Gateway adapters for `openai-image` and `google-gemini-image` generation/editing. */
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import {
  MediaToolError,
  decodeBase64Payload,
  detectImageFormat,
  formatGatewayError,
  generateMediaFileName,
  mimeTypeFromPath,
} from '../media-bytes.ts'
import type { GeneratedMediaFile } from '../types.ts'

const MAX_REMOTE_IMAGE_BYTES = 50 * 1024 * 1024
const MAX_REFERENCE_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_REVISED_PROMPT_CHARS = 1000

/** Input options for executing an image generation or edit call. */
export interface ImageGenerationRequest {
  readonly baseURL: string
  readonly apiKey: string
  readonly model: string
  readonly protocol: 'openai-image' | 'google-gemini-image'
  readonly prompt: string
  readonly size?: string
  readonly aspectRatio?: string
  readonly count?: number
  readonly referenceImages?: readonly string[]
  readonly outputPath?: string
  readonly outputDir: string
  readonly cwd: string
  readonly fs: FileSystem
  readonly signal: AbortSignal
  readonly fetchImpl?: typeof fetch
}

/** Normalized outcome returned after saving all generated image files to disk. */
export interface ImageGenerationResult {
  readonly files: readonly GeneratedMediaFile[]
  readonly revisedPrompt?: string
}

interface RawImageCandidate {
  readonly bytes: Uint8Array
  readonly mimeType: string
  readonly extension: string
  readonly revisedPrompt?: string
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

function truncateText(text: string | undefined): string | undefined {
  if (!text) return undefined
  const trimmed = text.trim()
  if (!trimmed) return undefined
  return trimmed.length <= MAX_REVISED_PROMPT_CHARS ? trimmed : `${trimmed.slice(0, MAX_REVISED_PROMPT_CHARS)}...`
}

async function downloadRemoteImage(url: string, signal: AbortSignal, fetchFn: typeof fetch): Promise<RawImageCandidate> {
  const response = await fetchFn(url, { method: 'GET', signal })
  if (!response.ok) {
    throw new MediaToolError(`Failed to download generated image (HTTP ${response.status})`, 'MEDIA_REQUEST_FAILED')
  }
  const contentLength = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_IMAGE_BYTES) {
    throw new MediaToolError('Generated image exceeds the 50 MB size limit', 'MEDIA_INVALID_RESPONSE')
  }
  const arrayBuffer = await response.arrayBuffer()
  if (arrayBuffer.byteLength === 0) {
    throw new MediaToolError('Downloaded generated image was empty', 'MEDIA_INVALID_RESPONSE')
  }
  if (arrayBuffer.byteLength > MAX_REMOTE_IMAGE_BYTES) {
    throw new MediaToolError('Generated image exceeds the 50 MB size limit', 'MEDIA_INVALID_RESPONSE')
  }
  const bytes = new Uint8Array(arrayBuffer)
  const format = detectImageFormat(bytes, response.headers.get('content-type') ?? undefined)
  return { bytes, mimeType: format.mimeType, extension: format.extension }
}

async function callOpenAIImage(req: ImageGenerationRequest, fetchFn: typeof fetch): Promise<RawImageCandidate[]> {
  const origin = trimTrailingSlash(req.baseURL)
  const hasReferences = (req.referenceImages?.length ?? 0) > 0
  let response: Response

  if (hasReferences && req.referenceImages) {
    const form = new FormData()
    form.set('model', req.model)
    form.set('prompt', req.prompt)
    if (req.size) form.set('size', req.size)
    if (req.count !== undefined) form.set('n', String(req.count))
    for (const refPath of req.referenceImages) {
      const target = await req.fs.resolve(refPath, { cwd: req.cwd, signal: req.signal })
      const rawBytes = await req.fs.readBytes(target, req.signal, MAX_REFERENCE_IMAGE_BYTES)
      const mimeType = mimeTypeFromPath(req.fs.processPath(target))
      const copy = new Uint8Array(rawBytes.byteLength)
      copy.set(rawBytes)
      const blob = new Blob([copy], { type: mimeType })
      const fieldName = req.referenceImages.length > 1 ? 'image[]' : 'image'
      form.append(fieldName, blob, basename(req.fs.processPath(target)))
    }
    response = await fetchFn(`${origin}/v1/images/edits`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${req.apiKey}` },
      body: form,
      signal: req.signal,
    })
  } else {
    const payload: Record<string, unknown> = {
      model: req.model,
      prompt: req.prompt,
      ...(req.size ? { size: req.size } : {}),
      ...(req.count !== undefined ? { n: req.count } : {}),
    }
    response = await fetchFn(`${origin}/v1/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${req.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: req.signal,
    })
  }

  const bodyText = await response.text()
  if (!response.ok) {
    throw new MediaToolError(formatGatewayError(response.status, bodyText), 'MEDIA_REQUEST_FAILED')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(bodyText)
  } catch (_parseErr) {
    throw new MediaToolError('Gateway returned non-JSON image response', 'MEDIA_INVALID_RESPONSE')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MediaToolError('Gateway returned unexpected image response structure', 'MEDIA_INVALID_RESPONSE')
  }
  const data = (parsed as Record<string, unknown>).data
  if (!Array.isArray(data) || data.length === 0) {
    throw new MediaToolError('Gateway returned no images', 'MEDIA_INVALID_RESPONSE')
  }

  const candidates: RawImageCandidate[] = []
  for (const item of data) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const entry = item as Record<string, unknown>
    const revisedPrompt = typeof entry.revised_prompt === 'string' ? truncateText(entry.revised_prompt) : undefined
    if (typeof entry.b64_json === 'string' && entry.b64_json.trim()) {
      const decoded = decodeBase64Payload(entry.b64_json)
      const format = detectImageFormat(decoded.bytes, decoded.declaredMime)
      candidates.push({
        bytes: decoded.bytes,
        mimeType: format.mimeType,
        extension: format.extension,
        ...(revisedPrompt ? { revisedPrompt } : {}),
      })
      continue
    }
    if (typeof entry.url === 'string' && entry.url.trim()) {
      const downloaded = await downloadRemoteImage(entry.url.trim(), req.signal, fetchFn)
      candidates.push({
        ...downloaded,
        ...(revisedPrompt ? { revisedPrompt } : {}),
      })
    }
  }

  if (candidates.length === 0) {
    throw new MediaToolError('Gateway image response contained neither b64_json nor url', 'MEDIA_INVALID_RESPONSE')
  }
  return candidates
}

async function callGeminiImage(req: ImageGenerationRequest, fetchFn: typeof fetch): Promise<RawImageCandidate[]> {
  const origin = trimTrailingSlash(req.baseURL)
  const parts: Array<Record<string, unknown>> = []

  if (req.referenceImages) {
    for (const refPath of req.referenceImages) {
      const target = await req.fs.resolve(refPath, { cwd: req.cwd, signal: req.signal })
      const rawBytes = await req.fs.readBytes(target, req.signal, MAX_REFERENCE_IMAGE_BYTES)
      const mimeType = mimeTypeFromPath(req.fs.processPath(target))
      parts.push({
        inlineData: {
          mimeType,
          data: Buffer.from(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength).toString('base64'),
        },
      })
    }
  }
  parts.push({ text: req.prompt })

  const generationConfig: Record<string, unknown> = {
    responseModalities: ['TEXT', 'IMAGE'],
    ...(req.aspectRatio ? { imageConfig: { aspectRatio: req.aspectRatio } } : {}),
  }

  const endpoint = `${origin}/v1beta/models/${encodeURIComponent(req.model)}:generateContent`
  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${req.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig,
    }),
    signal: req.signal,
  })

  const bodyText = await response.text()
  if (!response.ok) {
    throw new MediaToolError(formatGatewayError(response.status, bodyText), 'MEDIA_REQUEST_FAILED')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(bodyText)
  } catch (_parseErr) {
    throw new MediaToolError('Gateway returned non-JSON Gemini image response', 'MEDIA_INVALID_RESPONSE')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MediaToolError('Gateway returned unexpected Gemini image response structure', 'MEDIA_INVALID_RESPONSE')
  }
  const candidatesRaw = (parsed as Record<string, unknown>).candidates
  if (!Array.isArray(candidatesRaw) || candidatesRaw.length === 0) {
    throw new MediaToolError('Gemini image response contained no candidates', 'MEDIA_INVALID_RESPONSE')
  }

  const results: RawImageCandidate[] = []
  let textNote: string | undefined

  for (const cand of candidatesRaw) {
    if (!cand || typeof cand !== 'object' || Array.isArray(cand)) continue
    const content = (cand as Record<string, unknown>).content
    if (!content || typeof content !== 'object' || Array.isArray(content)) continue
    const respParts = (content as Record<string, unknown>).parts
    if (!Array.isArray(respParts)) continue
    for (const part of respParts) {
      if (!part || typeof part !== 'object' || Array.isArray(part)) continue
      const p = part as Record<string, unknown>
      if (typeof p.text === 'string' && p.text.trim() && textNote === undefined) {
        textNote = truncateText(p.text)
      }
      const inline = (p.inlineData ?? p.inline_data) as Record<string, unknown> | undefined
      if (inline && typeof inline === 'object' && typeof inline.data === 'string' && inline.data.trim()) {
        const mimeHint = typeof inline.mimeType === 'string'
          ? inline.mimeType
          : typeof inline.mime_type === 'string' ? inline.mime_type : undefined
        const decoded = decodeBase64Payload(inline.data)
        const format = detectImageFormat(decoded.bytes, mimeHint ?? decoded.declaredMime)
        results.push({
          bytes: decoded.bytes,
          mimeType: format.mimeType,
          extension: format.extension,
          ...(textNote ? { revisedPrompt: textNote } : {}),
        })
      }
    }
  }

  if (results.length === 0) {
    throw new MediaToolError('Gemini image response contained no inline image data', 'MEDIA_INVALID_RESPONSE')
  }
  return results
}

function buildTargetPath(
  outputPath: string | undefined,
  outputDir: string,
  extension: string,
  index: number,
  total: number,
): string {
  if (!outputPath) {
    return join(outputDir, generateMediaFileName('img', extension, total > 1 ? index + 1 : undefined))
  }
  const trimmed = outputPath.trim()
  if (total === 1) {
    return extname(trimmed) ? trimmed : `${trimmed}.${extension}`
  }
  const existingExt = extname(trimmed)
  const stem = existingExt ? trimmed.slice(0, -existingExt.length) : trimmed
  return `${stem}-${String(index + 1)}.${existingExt ? existingExt.slice(1) : extension}`
}

/**
 * Invoke the selected gateway image protocol and immediately persist all binary
 * results to disk so base64 payloads never leave this Host execution boundary.
 * @param req - image generation request parameters and dependencies.
 * @returns saved local file metadata and optional revised prompt text.
 */
export async function executeImageGeneration(req: ImageGenerationRequest): Promise<ImageGenerationResult> {
  const fetchFn = req.fetchImpl ?? fetch
  const candidates = req.protocol === 'google-gemini-image'
    ? await callGeminiImage(req, fetchFn)
    : await callOpenAIImage(req, fetchFn)

  const files: GeneratedMediaFile[] = []
  let revisedPrompt: string | undefined

  for (const [i, candidate] of candidates.entries()) {
    if (revisedPrompt === undefined && candidate.revisedPrompt) {
      revisedPrompt = candidate.revisedPrompt
    }
    const requestedPath = buildTargetPath(req.outputPath, req.outputDir, candidate.extension, i, candidates.length)
    const target = await req.fs.resolve(requestedPath, { cwd: req.cwd, signal: req.signal })
    const hostPath = req.fs.processPath(target)
    try {
      await mkdir(dirname(hostPath), { recursive: true })
      await writeFile(hostPath, candidate.bytes)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new MediaToolError(`Failed to save generated image to ${hostPath}: ${detail}`, 'MEDIA_WRITE_FAILED')
    }
    files.push({
      path: hostPath,
      mimeType: candidate.mimeType,
      bytes: candidate.bytes.byteLength,
    })
  }

  return { files, ...(revisedPrompt ? { revisedPrompt } : {}) }
}
