/** Gateway adapter for `openai-video` asynchronous creation, polling, and streaming download. */
import { createWriteStream } from 'node:fs'
import { mkdir, stat, unlink } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import {
  MediaToolError,
  detectVideoFormat,
  formatGatewayError,
  generateMediaFileName,
  mimeTypeFromPath,
  sanitizeMediaErrorText,
} from '../media-bytes.ts'
import type { GeneratedMediaFile } from '../types.ts'

const MAX_REFERENCE_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_VIDEO_BYTES = 512 * 1024 * 1024

/** Input options for creating and collecting a generated video via `/v1/videos`. */
export interface VideoGenerationRequest {
  readonly baseURL: string
  readonly apiKey: string
  readonly model: string
  readonly prompt: string
  readonly imagePath?: string
  readonly duration?: number
  readonly aspectRatio?: string
  readonly outputPath?: string
  readonly outputDir: string
  readonly cwd: string
  readonly fs: FileSystem
  readonly pollIntervalMs: number
  readonly signal: AbortSignal
  readonly onProgress?: (line: string) => void
  readonly fetchImpl?: typeof fetch
}

/** Result returned when video generation completes and its file is saved to disk. */
export interface VideoGenerationResult {
  readonly taskId: string
  readonly file: GeneratedMediaFile
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError')
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort(): void {
      clearTimeout(timer)
      reject(signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function extractTaskId(record: Record<string, unknown>): string {
  for (const key of ['id', 'task_id']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  throw new MediaToolError('Gateway video creation response did not contain a task id', 'MEDIA_INVALID_RESPONSE')
}

function normalizeVideoStatus(raw: unknown): 'queued' | 'in_progress' | 'completed' | 'failed' {
  if (typeof raw !== 'string') return 'in_progress'
  switch (raw.trim().toLowerCase()) {
    case 'queued':
    case 'pending':
    case 'submitted':
    case 'not_start':
      return 'queued'
    case 'completed':
    case 'succeeded':
    case 'success':
      return 'completed'
    case 'failed':
    case 'failure':
    case 'error':
    case 'cancelled':
    case 'canceled':
      return 'failed'
    default:
      return 'in_progress'
  }
}

function extractFailureDetail(record: Record<string, unknown>): string {
  const errField = record.error
  if (typeof errField === 'string' && errField.trim()) {
    return sanitizeMediaErrorText(errField)
  }
  if (errField && typeof errField === 'object' && !Array.isArray(errField)) {
    const msg = (errField as Record<string, unknown>).message
    if (typeof msg === 'string' && msg.trim()) {
      return sanitizeMediaErrorText(msg)
    }
  }
  const failReason = record.fail_reason
  if (typeof failReason === 'string' && failReason.trim()) {
    return sanitizeMediaErrorText(failReason)
  }
  return 'Video generation failed on upstream provider'
}

/**
 * Resolve the target host path where the generated video will be written.
 * @param req - video generation request containing optional `outputPath`, `outputDir`, and `cwd`.
 * @param extension - canonical file extension without leading dot.
 * @returns resolved host path.
 */
export async function resolveVideoTargetPath(
  req: Pick<VideoGenerationRequest, 'outputPath' | 'outputDir' | 'cwd' | 'fs' | 'signal'>,
  extension = 'mp4',
): Promise<string> {
  const requested = req.outputPath?.trim()
    ? (extname(req.outputPath.trim()) ? req.outputPath.trim() : `${req.outputPath.trim()}.${extension}`)
    : join(req.outputDir, generateMediaFileName('vid', extension))
  const target = await req.fs.resolve(requested, { cwd: req.cwd, signal: req.signal })
  return req.fs.processPath(target)
}

async function submitVideoTask(req: VideoGenerationRequest, fetchFn: typeof fetch): Promise<string> {
  const origin = trimTrailingSlash(req.baseURL)
  let response: Response

  if (req.imagePath) {
    const target = await req.fs.resolve(req.imagePath, { cwd: req.cwd, signal: req.signal })
    const rawBytes = await req.fs.readBytes(target, req.signal, MAX_REFERENCE_IMAGE_BYTES)
    const mimeType = mimeTypeFromPath(req.fs.processPath(target))
    const copy = new Uint8Array(rawBytes.byteLength)
    copy.set(rawBytes)
    const form = new FormData()
    form.set('model', req.model)
    form.set('prompt', req.prompt)
    if (req.duration !== undefined) form.set('seconds', String(req.duration))
    if (req.aspectRatio) form.set('size', req.aspectRatio)
    form.append('input_reference', new Blob([copy], { type: mimeType }), basename(req.fs.processPath(target)))
    response = await fetchFn(`${origin}/v1/videos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${req.apiKey}` },
      body: form,
      signal: req.signal,
    })
  } else {
    const payload: Record<string, unknown> = {
      model: req.model,
      prompt: req.prompt,
      ...(req.duration !== undefined ? { seconds: String(req.duration) } : {}),
      ...(req.aspectRatio ? { size: req.aspectRatio } : {}),
    }
    response = await fetchFn(`${origin}/v1/videos`, {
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
    throw new MediaToolError('Gateway returned non-JSON video submit response', 'MEDIA_INVALID_RESPONSE')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MediaToolError('Gateway returned unexpected video submit response', 'MEDIA_INVALID_RESPONSE')
  }
  return extractTaskId(parsed as Record<string, unknown>)
}

async function pollUntilCompleted(
  req: VideoGenerationRequest,
  taskId: string,
  fetchFn: typeof fetch,
): Promise<void> {
  const origin = trimTrailingSlash(req.baseURL)
  const retrieveUrl = `${origin}/v1/videos/${encodeURIComponent(taskId)}`

  while (true) {
    req.signal.throwIfAborted()
    const response = await fetchFn(retrieveUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${req.apiKey}` },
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
      throw new MediaToolError('Gateway returned non-JSON video status response', 'MEDIA_INVALID_RESPONSE')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new MediaToolError('Gateway returned unexpected video status response', 'MEDIA_INVALID_RESPONSE')
    }
    const record = parsed as Record<string, unknown>
    const status = normalizeVideoStatus(record.status)
    const progress = typeof record.progress === 'number' && Number.isFinite(record.progress)
      ? Math.max(0, Math.min(100, Math.round(record.progress)))
      : undefined

    if (status === 'completed') {
      req.onProgress?.(`Video task ${taskId}: completed (100%)`)
      return
    }
    if (status === 'failed') {
      throw new MediaToolError(extractFailureDetail(record), 'MEDIA_REQUEST_FAILED')
    }

    const progressSuffix = progress === undefined ? '' : ` (${progress}%)`
    req.onProgress?.(`Video task ${taskId}: ${status}${progressSuffix}`)
    await sleepWithAbort(req.pollIntervalMs, req.signal)
  }
}

async function downloadVideoContent(
  req: VideoGenerationRequest,
  taskId: string,
  fetchFn: typeof fetch,
): Promise<GeneratedMediaFile> {
  const origin = trimTrailingSlash(req.baseURL)
  const contentUrl = `${origin}/v1/videos/${encodeURIComponent(taskId)}/content`
  const response = await fetchFn(contentUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${req.apiKey}` },
    signal: req.signal,
  })
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    throw new MediaToolError(formatGatewayError(response.status, bodyText), 'MEDIA_REQUEST_FAILED')
  }
  const contentLength = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(contentLength) && contentLength > MAX_VIDEO_BYTES) {
    throw new MediaToolError('Generated video exceeds the 512 MB size limit', 'MEDIA_INVALID_RESPONSE')
  }

  const format = detectVideoFormat(response.headers.get('content-type'))
  const hostPath = await resolveVideoTargetPath(req, format.extension)
  await mkdir(dirname(hostPath), { recursive: true })

  try {
    if (response.body) {
      let written = 0
      const readable = Readable.fromWeb(response.body as NodeWebReadableStream<Uint8Array>)
      readable.on('data', (chunk: Buffer) => {
        written += chunk.byteLength
        if (written > MAX_VIDEO_BYTES) {
          readable.destroy(new MediaToolError('Generated video exceeds the 512 MB size limit', 'MEDIA_INVALID_RESPONSE'))
        }
      })
      await pipeline(readable, createWriteStream(hostPath), { signal: req.signal })
    } else {
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength > MAX_VIDEO_BYTES) {
        throw new MediaToolError('Generated video exceeds the 512 MB size limit', 'MEDIA_INVALID_RESPONSE')
      }
      const { writeFile } = await import('node:fs/promises')
      await writeFile(hostPath, bytes)
    }
    const info = await stat(hostPath)
    if (info.size === 0) {
      throw new MediaToolError('Downloaded generated video was empty', 'MEDIA_INVALID_RESPONSE')
    }
    return { path: hostPath, mimeType: format.mimeType, bytes: info.size }
  } catch (error) {
    await unlink(hostPath).catch(() => undefined)
    if (error instanceof MediaToolError) throw error
    if (error instanceof Error && error.name === 'AbortError') throw error
    const detail = error instanceof Error ? error.message : String(error)
    throw new MediaToolError(`Failed to save generated video to ${hostPath}: ${detail}`, 'MEDIA_WRITE_FAILED')
  }
}

/**
 * Submit an `openai-video` task, poll until completion, and stream the final
 * video file directly to disk without buffering it in memory or session logs.
 * @param req - video generation request parameters and dependencies.
 * @returns task identifier and saved local video file metadata.
 */
export async function executeVideoGeneration(req: VideoGenerationRequest): Promise<VideoGenerationResult> {
  const fetchFn = req.fetchImpl ?? fetch
  req.onProgress?.(`Submitting video generation request (${req.model})...`)
  const taskId = await submitVideoTask(req, fetchFn)
  req.onProgress?.(`Video task ${taskId}: queued`)
  await pollUntilCompleted(req, taskId, fetchFn)
  req.onProgress?.(`Video task ${taskId}: downloading media...`)
  const file = await downloadVideoContent(req, taskId, fetchFn)
  return { taskId, file }
}
