/** Host unit tests for image/video adapters, base64 isolation, error sanitization, and Range parsing. */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FileSystem, FsTarget } from '@deepseek-ai/dsh-fs'
import {
  MediaToolError,
  decodeBase64Payload,
  detectImageFormat,
  executeImageGeneration,
  executeVideoGeneration,
  formatGatewayError,
  parseSingleByteRange,
  sanitizeMediaErrorText,
} from '../src/index.ts'

// Minimal valid 1x1 PNG bytes.
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])
const PNG_B64 = Buffer.from(PNG_BYTES).toString('base64')

function createMockFs(rootDir: string): FileSystem {
  const fsStub = {
    resolve: async (path: string, opts?: { cwd?: string }) => {
      const resolved = isAbsolute(path) ? path : resolve(opts?.cwd ?? rootDir, path)
      return resolved as never as FsTarget
    },
    processPath: (target: FsTarget) => String(target),
    readBytes: async (target: FsTarget) => {
      const buf = await readFile(String(target))
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    },
  }
  return fsStub as never as FileSystem
}

const tempDirs: string[] = []
afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

describe('media-bytes helpers', () => {
  it('decodes data-URI base64 and detects PNG magic bytes', () => {
    const decoded = decodeBase64Payload(`data:image/png;base64,${PNG_B64}`)
    expect(decoded.declaredMime).toBe('image/png')
    expect(decoded.bytes).toEqual(PNG_BYTES)
    expect(detectImageFormat(decoded.bytes)).toEqual({ mimeType: 'image/png', extension: 'png' })
  })

  it('strips raw base64 payloads from error diagnostics', () => {
    const hugeBase64 = 'A'.repeat(240)
    const sanitized = sanitizeMediaErrorText(`Upstream failed with data:image/png;base64,${hugeBase64} and ${hugeBase64}`)
    expect(sanitized).not.toContain(hugeBase64)
    expect(sanitized).toContain('[omitted-base64-data-uri]')
    expect(sanitized).toContain('[omitted-base64]')

    const gwErr = formatGatewayError(502, JSON.stringify({ error: { message: `Bad image: ${hugeBase64}` } }))
    expect(gwErr).toContain('HTTP 502')
    expect(gwErr).not.toContain(hugeBase64)
  })
})

describe('executeImageGeneration', () => {
  it('decodes openai-image b64_json directly to disk without leaking base64 in the result', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-media-img-'))
    tempDirs.push(dir)

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      expect(String(input)).toBe('https://gw.invalid/v1/images/generations')
      return Response.json({
        data: [{ b64_json: PNG_B64, revised_prompt: 'A bright sunset over mountains' }],
      })
    })

    const result = await executeImageGeneration({
      baseURL: 'https://gw.invalid',
      apiKey: 'sk-test',
      model: 'gpt-image-1',
      protocol: 'openai-image',
      prompt: 'sunset over mountains',
      size: '1024x1024',
      outputDir: '.dianzi/generated',
      cwd: dir,
      fs: createMockFs(dir),
      signal: new AbortController().signal,
      fetchImpl: fetchMock as typeof fetch,
    })

    expect(result.files).toHaveLength(1)
    expect(result.files[0]?.mimeType).toBe('image/png')
    expect(result.files[0]?.bytes).toBe(PNG_BYTES.byteLength)
    expect(result.revisedPrompt).toBe('A bright sunset over mountains')

    // Ensure the serialized tool result carries zero base64 payload.
    expect(JSON.stringify(result)).not.toContain(PNG_B64)

    const savedBytes = new Uint8Array(await readFile(result.files[0]!.path))
    expect(savedBytes).toEqual(PNG_BYTES)
  })

  it('invokes Gemini generateContent for google-gemini-image and saves inlineData to disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-media-gemini-'))
    tempDirs.push(dir)

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('https://gw.invalid/v1beta/models/gemini-2.5-flash-image-preview:generateContent')
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      expect(body.generationConfig).toEqual({
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '16:9' },
      })
      return Response.json({
        candidates: [{
          content: {
            parts: [
              { text: 'Rendered watercolor scene.' },
              { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
            ],
          },
        }],
      })
    })

    const result = await executeImageGeneration({
      baseURL: 'https://gw.invalid',
      apiKey: 'sk-test',
      model: 'gemini-2.5-flash-image-preview',
      protocol: 'google-gemini-image',
      prompt: 'watercolor harbor',
      aspectRatio: '16:9',
      outputDir: '.dianzi/generated',
      cwd: dir,
      fs: createMockFs(dir),
      signal: new AbortController().signal,
      fetchImpl: fetchMock as typeof fetch,
    })

    expect(result.files).toHaveLength(1)
    expect(result.files[0]?.path.endsWith('.png')).toBe(true)
    expect(result.revisedPrompt).toBe('Rendered watercolor scene.')
    expect(JSON.stringify(result)).not.toContain(PNG_B64)
    expect(new Uint8Array(await readFile(result.files[0]!.path))).toEqual(PNG_BYTES)
  })

  it('sanitizes gateway error bodies that embed base64 strings', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-media-err-'))
    tempDirs.push(dir)
    const secretBlob = 'B'.repeat(200)

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      error: { message: `bad payload data:image/png;base64,${secretBlob}` },
    }), { status: 400 }))

    let caught: unknown
    try {
      await executeImageGeneration({
        baseURL: 'https://gw.invalid',
        apiKey: 'sk-test',
        model: 'gpt-image-1',
        protocol: 'openai-image',
        prompt: 'test',
        outputDir: '.dianzi/generated',
        cwd: dir,
        fs: createMockFs(dir),
        signal: new AbortController().signal,
        fetchImpl: fetchMock as typeof fetch,
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(MediaToolError)
    expect((caught as MediaToolError).code).toBe('MEDIA_REQUEST_FAILED')
    expect((caught as MediaToolError).message).not.toContain(secretBlob)
  })
})

describe('executeVideoGeneration', () => {
  it('submits, polls to completion, and streams video content to disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-media-vid-'))
    tempDirs.push(dir)

    const fakeMp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32])
    let pollCount = 0
    const progressLog: string[] = []

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url === 'https://gw.invalid/v1/videos' && init?.method === 'POST') {
        return Response.json({ id: 'vid_task_123', status: 'queued' })
      }
      if (url === 'https://gw.invalid/v1/videos/vid_task_123') {
        pollCount++
        if (pollCount === 1) {
          return Response.json({ id: 'vid_task_123', status: 'in_progress', progress: 45 })
        }
        return Response.json({ id: 'vid_task_123', status: 'completed', progress: 100 })
      }
      if (url === 'https://gw.invalid/v1/videos/vid_task_123/content') {
        return new Response(fakeMp4, {
          status: 200,
          headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(fakeMp4.byteLength) },
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const result = await executeVideoGeneration({
      baseURL: 'https://gw.invalid',
      apiKey: 'sk-test',
      model: 'sora-2',
      prompt: 'a paper boat drifting on a calm river',
      duration: 5,
      aspectRatio: '16:9',
      outputDir: '.dianzi/generated',
      cwd: dir,
      fs: createMockFs(dir),
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      onProgress: line => progressLog.push(line),
      fetchImpl: fetchMock as typeof fetch,
    })

    expect(result.taskId).toBe('vid_task_123')
    expect(result.file.mimeType).toBe('video/mp4')
    expect(result.file.bytes).toBe(fakeMp4.byteLength)
    expect(result.file.path.endsWith('.mp4')).toBe(true)
    expect(new Uint8Array(await readFile(result.file.path))).toEqual(fakeMp4)
    expect(progressLog.some(line => line.includes('in_progress (45%)'))).toBe(true)
    expect(progressLog.some(line => line.includes('completed (100%)'))).toBe(true)
  })
})

describe('parseSingleByteRange', () => {
  it('handles open, closed, suffix, and unsatisfiable byte ranges', () => {
    expect(parseSingleByteRange(undefined, 1000)).toBeUndefined()
    expect(parseSingleByteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 })
    expect(parseSingleByteRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 })
    expect(parseSingleByteRange('bytes=-200', 1000)).toEqual({ start: 800, end: 999 })
    expect(parseSingleByteRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseSingleByteRange('bytes=1000-1001', 1000)).toBe('unsatisfiable')
    expect(parseSingleByteRange('bytes=500-200', 1000)).toBe('unsatisfiable')
  })
})
