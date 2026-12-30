/** Authenticated HTTP Range endpoint serving workspace media files for inline video/image playback. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MEDIA_FILE_ROUTE } from './types.ts'

const STREAM_CHUNK_BYTES = 1024 * 1024

const ALLOWED_MEDIA_MIME: Readonly<Record<string, string>> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

interface ParsedByteRange {
  readonly start: number
  readonly end: number
}

/**
 * Parse a single HTTP `Range: bytes=start-end` header against a known file size.
 * @param header - raw HTTP Range header string.
 * @param totalBytes - total byte size of the target file.
 * @returns parsed inclusive byte range, `'unsatisfiable'` for out-of-bounds ranges, or `undefined` when absent/ignored.
 */
export function parseSingleByteRange(header: string | undefined, totalBytes: number): ParsedByteRange | 'unsatisfiable' | undefined {
  if (!header) return undefined
  const trimmed = header.trim()
  if (!trimmed.toLowerCase().startsWith('bytes=')) return undefined
  const spec = trimmed.slice(6).split(',')[0]?.trim()
  if (!spec) return 'unsatisfiable'
  const dash = spec.indexOf('-')
  if (dash < 0) return 'unsatisfiable'
  const startRaw = spec.slice(0, dash).trim()
  const endRaw = spec.slice(dash + 1).trim()
  if (!startRaw && !endRaw) return 'unsatisfiable'

  if (!startRaw) {
    const suffixLength = Number(endRaw)
    if (!Number.isInteger(suffixLength) || suffixLength <= 0 || totalBytes <= 0) return 'unsatisfiable'
    const start = Math.max(0, totalBytes - suffixLength)
    return { start, end: totalBytes - 1 }
  }

  const start = Number(startRaw)
  if (!Number.isInteger(start) || start < 0 || start >= totalBytes) return 'unsatisfiable'
  if (!endRaw) {
    return { start, end: totalBytes - 1 }
  }
  const end = Number(endRaw)
  if (!Number.isInteger(end) || end < start) return 'unsatisfiable'
  return { start, end: Math.min(end, totalBytes - 1) }
}

async function resolveWorkspaceRoot(
  ctx: Context,
  sessionId: SessionId,
  signal: AbortSignal,
): Promise<string | undefined> {
  const live = ctx.get('sessions')?.get(sessionId)
  if (live !== undefined) {
    return ctx.get('sandboxPolicy')?.resolve({ session: live }).workspaceRoot
  }
  const stored = await ctx.get('sessionPersistence')?.stat(sessionId, { signal })
  if (stored === undefined) return undefined
  const cached = ctx.get('sessionProjections')?.getProjectionsFromCache(stored.header, ['workingDirectory'])?.values.workingDirectory
  return cached ?? stored.header.cwd ?? ctx.get('sandboxPolicy')?.workspaceRoot
}

function sendPlainError(res: ServerResponse, status: number, message: string): void {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(message)
}

/**
 * Register the authenticated `/api/media/file` Range endpoint when `ctx.webServer` is present.
 * @param ctx - plugin context carrying `fs` and optionally `webServer`.
 */
export function mountMediaHttpRoute(ctx: Context): void {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MEDIA_FILE_ROUTE,
      auth: 'required',
      handler: async (req: IncomingMessage, res: ServerResponse) => {
        const method = req.method?.toUpperCase() ?? 'GET'
        if (method !== 'GET' && method !== 'HEAD') {
          res.setHeader('Allow', 'GET, HEAD')
          sendPlainError(res, 405, 'Method Not Allowed')
          return
        }

        const controller = new AbortController()
        const onClose = (): void => { controller.abort() }
        req.on('close', onClose)

        try {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const sessionIdRaw = url.searchParams.get('sessionId')?.trim() ?? ''
          const filePath = url.searchParams.get('path')?.trim() ?? ''
          if (!sessionIdRaw || !filePath) {
            sendPlainError(res, 400, 'Missing sessionId or path')
            return
          }

          const ext = extname(filePath).toLowerCase()
          const contentType = ALLOWED_MEDIA_MIME[ext]
          if (!contentType) {
            sendPlainError(res, 403, 'Unsupported media file type')
            return
          }

          const cwd = await resolveWorkspaceRoot(webCtx, sessionIdRaw as SessionId, controller.signal)
          if (cwd === undefined) {
            sendPlainError(res, 404, 'Session not found')
            return
          }

          const target = await webCtx.fs.resolve(filePath, { cwd, signal: controller.signal })
          const info = await webCtx.fs.stat(target, controller.signal)
          if (!info || info.type !== 'file') {
            sendPlainError(res, 404, 'Media file not found')
            return
          }
          const totalBytes = info.size ?? 0
          const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined
          const parsedRange = parseSingleByteRange(rangeHeader, totalBytes)

          if (parsedRange === 'unsatisfiable') {
            res.statusCode = 416
            res.setHeader('Content-Range', `bytes */${String(totalBytes)}`)
            res.end()
            return
          }

          const start = parsedRange ? parsedRange.start : 0
          const end = parsedRange ? parsedRange.end : Math.max(0, totalBytes - 1)
          const contentLength = totalBytes === 0 ? 0 : end - start + 1

          res.statusCode = parsedRange ? 206 : 200
          res.setHeader('Content-Type', contentType)
          res.setHeader('Accept-Ranges', 'bytes')
          res.setHeader('Content-Length', String(contentLength))
          res.setHeader('Cache-Control', 'private, max-age=60')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          if (parsedRange) {
            res.setHeader('Content-Range', `bytes ${String(start)}-${String(end)}/${String(totalBytes)}`)
          }

          if (method === 'HEAD' || contentLength === 0) {
            res.end()
            return
          }

          let offset = start
          while (offset <= end) {
            if (controller.signal.aborted || res.destroyed) return
            const length = Math.min(STREAM_CHUNK_BYTES, end - offset + 1)
            const chunk = await webCtx.fs.readByteRange(target, { offset, length }, controller.signal)
            if (chunk.byteLength === 0) break
            const canContinue = res.write(chunk)
            offset += chunk.byteLength
            if (!canContinue && !res.destroyed) {
              await new Promise<void>((resolve) => { res.once('drain', resolve) })
            }
          }
          if (!res.writableEnded) {
            res.end()
          }
        } catch (error) {
          if (controller.signal.aborted || res.destroyed) return
          const status = error instanceof Error && error.name === 'FsError' ? 404 : 500
          sendPlainError(res, status, status === 404 ? 'Media file not found' : 'Failed to read media file')
        } finally {
          req.off('close', onClose)
        }
      },
    }), 'tool-media: http range route')
  })
}
