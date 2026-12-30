/**
 * Host plugin for image and video generation tools (`generate_image`, `generate_video`),
 * approval gating for high-cost video jobs, system prompt model directory injection,
 * and authenticated HTTP Range streaming for local media files.
 * @module @deepseek-ai/dsh-tool-media
 */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import { credentialRef, isCredentialRefName } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-fs'
import type { JobHandle, JobId } from '@deepseek-ai/dsh-jobs/types'
import type {} from '@deepseek-ai/dsh-jobs'
import type {} from '@deepseek-ai/dsh-system-prompt'
import {
  ToolArgsError,
  ToolContextUnavailableError,
  defineTool,
  type ToolExecution,
} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-working-directory'
import { executeImageGeneration } from './adapters/image.ts'
import { executeVideoGeneration, resolveVideoTargetPath } from './adapters/video.ts'
import { MediaToolError, sanitizeMediaErrorText } from './media-bytes.ts'
import { mountMediaHttpRoute } from './media-http.ts'
import {
  MEDIA_SETTINGS_NS,
  type GeneratedMediaFile,
  type ImageToolPresentationMeta,
  type MediaModelEntry,
  type MediaPluginConfig,
  type VideoToolPresentationMeta,
} from './types.ts'

export {
  MEDIA_FILE_ROUTE,
  MEDIA_SETTINGS_NS,
  buildMediaFileUrl,
  type GeneratedMediaFile,
  type ImageToolPresentationMeta,
  type MediaModelEntry,
  type MediaModelProtocol,
  type MediaModelType,
  type MediaPluginConfig,
  type MediaPriceBadge,
  type VideoToolPresentationMeta,
} from './types.ts'
export {
  MediaToolError,
  decodeBase64Payload,
  detectImageFormat,
  detectVideoFormat,
  formatGatewayError,
  sanitizeMediaErrorText,
  type MediaErrorCode,
} from './media-bytes.ts'
export { executeImageGeneration, type ImageGenerationRequest, type ImageGenerationResult } from './adapters/image.ts'
export { executeVideoGeneration, resolveVideoTargetPath, type VideoGenerationRequest, type VideoGenerationResult } from './adapters/video.ts'
export { parseSingleByteRange, mountMediaHttpRoute } from './media-http.ts'

declare module '@deepseek-ai/dsh-jobs' {
  interface JobKindMap {
    /** Asynchronous video generation task managed via `/v1/videos`. */
    'media-video': 'media-video'
  }
}

/** Stable Cordis plugin name and settings namespace. */
export const name = MEDIA_SETTINGS_NS

/** Required Host services for media generation tools. */
export const inject = ['tools', 'fs', 'workingDirectory', 'credentials', 'systemPrompt', 'agents', 'jobs']

const DEFAULT_OUTPUT_DIR = '.dianzi/generated'
const DEFAULT_IMAGE_TIMEOUT_MS = 120_000
const DEFAULT_VIDEO_TIMEOUT_MS = 600_000
const DEFAULT_VIDEO_POLL_INTERVAL_MS = 3_000

const priceBadgeSchema = z.object({
  text: z.union([
    z.string(),
    z.object({ en: z.string(), zh: z.string() }),
  ]),
  tone: z.union([z.const('neutral'), z.const('success')]),
})

const mediaModelEntrySchema = z.object({
  id: z.string().required(),
  name: z.string(),
  mediaType: z.union([z.const('image'), z.const('video')]).required(),
  protocol: z.union([
    z.const('openai-image'),
    z.const('google-gemini-image'),
    z.const('openai-video'),
  ]).required(),
  capabilities: z.array(z.string()).default([]),
  priceBadge: z.union([priceBadgeSchema]),
})

/** Runtime Config shape where live-editable fields arrive as Cordis {@link Volatile} refs. */
export interface MediaPluginRuntimeConfig {
  baseURL: string
  apiKeyEnv: string
  models: MediaModelEntry[] | Volatile<MediaModelEntry[]>
  defaultImageModel: string | Volatile<string>
  defaultVideoModel: string | Volatile<string>
  outputDir: string
  confirmVideoGeneration: boolean | Volatile<boolean>
  imageTimeoutMs: number
  videoTimeoutMs: number
  videoPollIntervalMs: number
}

/** Validated configuration schema for `tool-media` with live volatile fields exposed to Settings. */
export const Config = z.object({
  baseURL: z.string().default(''),
  apiKeyEnv: z.string().default(''),
  models: z.array(mediaModelEntrySchema).default([]).volatile(),
  defaultImageModel: z.string().default('').volatile(),
  defaultVideoModel: z.string().default('').volatile(),
  outputDir: z.string().default(DEFAULT_OUTPUT_DIR),
  confirmVideoGeneration: z.boolean().default(true).volatile(),
  imageTimeoutMs: z.number().default(DEFAULT_IMAGE_TIMEOUT_MS),
  videoTimeoutMs: z.number().default(DEFAULT_VIDEO_TIMEOUT_MS),
  videoPollIntervalMs: z.number().default(DEFAULT_VIDEO_POLL_INTERVAL_MS),
})

function isVolatileRef<T>(value: T | Volatile<T>): value is Volatile<T> {
  return typeof value === 'object' && value !== null && 'get' in value && typeof value.get === 'function'
}

function readConfigSnapshot(config: MediaPluginRuntimeConfig): MediaPluginConfig {
  const models: MediaModelEntry[] = isVolatileRef(config.models)
    ? config.models.get().map(item => ({
      id: item.id,
      ...(item.name === undefined ? {} : { name: item.name }),
      mediaType: item.mediaType,
      protocol: item.protocol,
      capabilities: [...item.capabilities],
      ...(item.priceBadge === undefined ? {} : {
        priceBadge: {
          text: typeof item.priceBadge.text === 'string'
            ? item.priceBadge.text
            : { en: item.priceBadge.text.en, zh: item.priceBadge.text.zh },
          tone: item.priceBadge.tone,
        },
      }),
    }))
    : config.models
  const defaultImageModel = isVolatileRef(config.defaultImageModel) ? config.defaultImageModel.get() : config.defaultImageModel
  const defaultVideoModel = isVolatileRef(config.defaultVideoModel) ? config.defaultVideoModel.get() : config.defaultVideoModel
  const confirmVideoGeneration = isVolatileRef(config.confirmVideoGeneration)
    ? config.confirmVideoGeneration.get()
    : config.confirmVideoGeneration
  return {
    baseURL: config.baseURL,
    apiKeyEnv: config.apiKeyEnv,
    models,
    defaultImageModel,
    defaultVideoModel,
    outputDir: config.outputDir,
    confirmVideoGeneration,
    imageTimeoutMs: config.imageTimeoutMs,
    videoTimeoutMs: config.videoTimeoutMs,
    videoPollIntervalMs: config.videoPollIntervalMs,
  }
}

function formatBadgeText(entry: MediaModelEntry, locale: 'en' | 'zh'): string {
  if (!entry.priceBadge) return ''
  return typeof entry.priceBadge.text === 'string'
    ? entry.priceBadge.text
    : entry.priceBadge.text[locale]
}

function resolveModelSelection(
  models: readonly MediaModelEntry[],
  mediaType: 'image' | 'video',
  requestedId: string | undefined,
  configuredDefault: string,
): MediaModelEntry {
  const candidates = models.filter(item => item.mediaType === mediaType)
  const first = candidates[0]
  if (first === undefined) {
    throw new MediaToolError(
      `No ${mediaType} generation models are currently available for this account.`,
      'MEDIA_NOT_CONFIGURED',
    )
  }
  const requested = requestedId?.trim()
  if (requested) {
    const exact = candidates.find(item => item.id === requested)
    if (!exact) {
      const available = candidates.map(item => item.id).join(', ')
      throw new MediaToolError(
        `Unknown ${mediaType} model "${requested}". Available models: ${available}`,
        'MEDIA_MODEL_NOT_FOUND',
      )
    }
    return exact
  }
  const def = configuredDefault.trim()
  if (def) {
    const match = candidates.find(item => item.id === def)
    if (match) return match
  }
  return first
}

async function resolveGatewayCredentials(
  ctx: Context,
  config: MediaPluginConfig,
): Promise<{ readonly baseURL: string; readonly apiKey: string }> {
  const baseURL = config.baseURL.trim()
  if (!baseURL) {
    throw new MediaToolError('Media gateway baseURL is not configured.', 'MEDIA_NOT_CONFIGURED')
  }
  const envName = config.apiKeyEnv.trim()
  if (!envName || !isCredentialRefName(envName)) {
    throw new MediaToolError('Media gateway apiKeyEnv credential reference is not configured.', 'MEDIA_NOT_CONFIGURED')
  }
  const resolved = await ctx.credentials.resolve(credentialRef(envName))
  const apiKey = resolved?.value.trim()
  if (!apiKey) {
    throw new MediaToolError(`Media gateway credential "${envName}" is missing. Sign in and retry.`, 'MEDIA_NOT_CONFIGURED')
  }
  return { baseURL, apiKey }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function buildSystemPromptGuidance(config: MediaPluginConfig): string {
  const imageModels = config.models.filter(item => item.mediaType === 'image')
  const videoModels = config.models.filter(item => item.mediaType === 'video')
  if (imageModels.length === 0 && videoModels.length === 0) return ''

  const lines: string[] = ['Media generation tools are available via the configured gateway:']
  if (imageModels.length > 0) {
    const defaultImg = resolveModelSelection(config.models, 'image', undefined, config.defaultImageModel).id
    const summary = imageModels.map((item) => {
      const badge = formatBadgeText(item, 'en')
      const caps = item.capabilities.length > 0 ? item.capabilities.join('/') : 'generate'
      return `${item.id} (${caps}${badge ? `, ${badge}` : ''})`
    }).join('; ')
    lines.push(`- generate_image (default: ${defaultImg}): ${summary}`)
    lines.push('  Omit `model` unless the user specifies one. Generated images are saved directly to local files; pass reference image paths in `reference_images` to edit an existing image.')
  }
  if (videoModels.length > 0) {
    const defaultVid = resolveModelSelection(config.models, 'video', undefined, config.defaultVideoModel).id
    const summary = videoModels.map((item) => {
      const badge = formatBadgeText(item, 'en')
      return `${item.id}${badge ? ` (${badge})` : ''}`
    }).join('; ')
    lines.push(`- generate_video (default: ${defaultVid}): ${summary}`)
    lines.push('  Omit `model` unless the user specifies one. Video generation can take 1–5 minutes; pass `run_in_background: true` when the user wants to continue chatting while it renders.')
  }
  return lines.join('\n')
}

function buildVideoApprovalPrompt(
  args: Record<string, unknown>,
  config: MediaPluginConfig,
): { readonly reason: string; readonly displayReason: { readonly en: string; readonly zh: string } } {
  const requestedModel = typeof args.model === 'string' ? args.model : undefined
  const selected = resolveModelSelection(config.models, 'video', requestedModel, config.defaultVideoModel)
  const enBadge = formatBadgeText(selected, 'en')
  const zhBadge = formatBadgeText(selected, 'zh')
  const promptText = typeof args.prompt === 'string' ? sanitizeMediaErrorText(args.prompt).slice(0, 120) : ''
  const duration = typeof args.duration === 'number' ? args.duration : undefined
  const aspectRatio = typeof args.aspect_ratio === 'string' ? args.aspect_ratio.trim() : ''

  const enDetails = [
    selected.name || selected.id,
    ...(enBadge ? [enBadge] : []),
    ...(duration !== undefined ? [`${String(duration)}s`] : []),
    ...(aspectRatio ? [aspectRatio] : []),
  ].join(' · ')
  const zhDetails = [
    selected.name || selected.id,
    ...(zhBadge ? [zhBadge] : []),
    ...(duration !== undefined ? [`${String(duration)}秒`] : []),
    ...(aspectRatio ? [aspectRatio] : []),
  ].join(' · ')

  const en = `Confirm video generation (${enDetails})?${promptText ? ` Prompt: "${promptText}"` : ''}`
  const zh = `确认生成视频（${zhDetails}）？${promptText ? ` 提示词：“${promptText}”` : ''}`
  return { reason: en, displayReason: { en, zh } }
}

/**
 * Register the media generation tools, approval gate, system prompt guidance,
 * and authenticated HTTP Range route.
 * @param ctx - Cordis Host context.
 * @param config - resolved plugin configuration.
 */
export function apply(ctx: Context, rawConfig: MediaPluginRuntimeConfig): void {
  mountMediaHttpRoute(ctx)

  const currentConfig = (): MediaPluginConfig => readConfigSnapshot(rawConfig)

  let disposeImageTool: (() => void) | undefined
  let disposeVideoTool: (() => void) | undefined

  const registerImageTool = (): (() => void) => ctx.tools.register(defineTool({
    name: 'generate_image',
    host: 'independent',
    description: 'Generate or edit images using the configured gateway image models and save them directly to local files. Never returns raw base64 data.',
    timeoutMs: rawConfig.imageTimeoutMs,
    parameters: {
      prompt: { type: 'string', required: true, description: 'Detailed text description of the image to generate or edit.' },
      model: { type: 'string', description: 'Optional image model id from the available media models list. Omit to use the default image model.' },
      size: { type: 'string', description: 'Optional pixel size such as "1024x1024" or "1536x1024" (used by OpenAI-compatible image models).' },
      aspect_ratio: { type: 'string', description: 'Optional aspect ratio such as "1:1", "16:9", or "9:16" (used by Gemini image models).' },
      n: { type: 'integer', description: 'Number of images to generate (1 to 4, defaults to 1).' },
      reference_images: {
        type: 'array',
        description: 'Optional local image file paths used as visual references or edit inputs.',
        items: { type: 'string' },
      },
      output_path: { type: 'string', description: 'Optional output file path. Relative paths resolve against the Session working directory.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          model: { type: 'string', required: true },
          protocol: { type: 'string', required: true },
          files: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                mimeType: { type: 'string', required: true },
                bytes: { type: 'integer', required: true },
              },
            },
          },
          revisedPrompt: { type: 'string' },
        },
      },
      render: (_args, value) => {
        const lines = value.files.map(file => `- ${file.path} (${file.mimeType}, ${formatBytes(file.bytes)})`)
        const header = `Generated ${String(value.files.length)} image(s) with ${value.model}:`
        const note = value.revisedPrompt ? `\nNote: ${value.revisedPrompt}` : ''
        return [{ type: 'text', text: `${header}\n${lines.join('\n')}${note}` }]
      },
      presentationMeta: (args, value) => {
        const meta: ImageToolPresentationMeta = {
          mediaType: 'image',
          model: value.model,
          protocol: value.protocol === 'google-gemini-image' ? 'google-gemini-image' : 'openai-image',
          prompt: args.prompt,
          files: value.files,
          ...(value.revisedPrompt ? { revisedPrompt: value.revisedPrompt } : {}),
        }
        return {
          mediaType: meta.mediaType,
          model: meta.model,
          protocol: meta.protocol,
          prompt: meta.prompt,
          files: meta.files.map(file => ({ path: file.path, mimeType: file.mimeType, bytes: file.bytes })),
          ...(meta.revisedPrompt ? { revisedPrompt: meta.revisedPrompt } : {}),
        }
      },
    },
    async execute(args, exec) {
      if (exec.agent === undefined) {
        throw new ToolContextUnavailableError('generate_image requires an agent Session')
      }
      const prompt = args.prompt.trim()
      if (!prompt) {
        throw new ToolArgsError(['generate_image requires a non-empty prompt'])
      }
      if (args.n !== undefined && (!Number.isInteger(args.n) || args.n < 1 || args.n > 4)) {
        throw new ToolArgsError(['generate_image parameter n must be an integer between 1 and 4'])
      }
      const config = currentConfig()
      const selected = resolveModelSelection(config.models, 'image', args.model, config.defaultImageModel)
      const protocol = selected.protocol === 'google-gemini-image' ? 'google-gemini-image' : 'openai-image'
      const { baseURL, apiKey } = await resolveGatewayCredentials(ctx, config)
      const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal)

      const result = await executeImageGeneration({
        baseURL,
        apiKey,
        model: selected.id,
        protocol,
        prompt,
        ...(args.size ? { size: args.size } : {}),
        ...(args.aspect_ratio ? { aspectRatio: args.aspect_ratio } : {}),
        ...(args.n !== undefined ? { count: args.n } : {}),
        ...(args.reference_images ? { referenceImages: args.reference_images } : {}),
        ...(args.output_path ? { outputPath: args.output_path } : {}),
        outputDir: config.outputDir || DEFAULT_OUTPUT_DIR,
        cwd,
        fs: ctx.fs,
        signal: exec.signal,
      })

      return {
        model: selected.id,
        protocol,
        files: result.files.map(file => ({ path: file.path, mimeType: file.mimeType, bytes: file.bytes })),
        ...(result.revisedPrompt ? { revisedPrompt: result.revisedPrompt } : {}),
      }
    },
  }))

  const registerVideoTool = (): (() => void) => ctx.tools.register(defineTool({
    name: 'generate_video',
    host: 'independent',
    description: 'Generate a video using the configured gateway video models (/v1/videos) and save the rendered file locally. Supports optional background execution for long-running renders.',
    timeoutMs: rawConfig.videoTimeoutMs,
    parameters: {
      prompt: { type: 'string', required: true, description: 'Detailed text description of the video scene, motion, and style.' },
      model: { type: 'string', description: 'Optional video model id from the available media models list. Omit to use the default video model.' },
      image_path: { type: 'string', description: 'Optional local image file path to use as the starting frame / visual reference.' },
      duration: { type: 'integer', description: 'Optional target video duration in seconds (for example 5 or 10).' },
      aspect_ratio: { type: 'string', description: 'Optional aspect ratio or resolution string supported by the video model (for example "16:9", "9:16", or "1280x720").' },
      output_path: { type: 'string', description: 'Optional output file path. Relative paths resolve against the Session working directory.' },
      run_in_background: { type: 'boolean', description: 'When true, starts a background job and returns its jobId immediately so you can check progress later.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', required: true },
          model: { type: 'string', required: true },
          taskId: { type: 'string' },
          jobId: { type: 'string' },
          outputPath: { type: 'string' },
          file: {
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string', required: true },
              mimeType: { type: 'string', required: true },
              bytes: { type: 'integer', required: true },
            },
          },
        },
      },
      render: (_args, value) => {
        if (value.kind === 'background') {
          return [{
            type: 'text',
            text: `Started background video generation job ${value.jobId ?? ''} with ${value.model}. Target path: ${value.outputPath ?? ''}`,
          }]
        }
        const fileDesc = value.file
          ? `${value.file.path} (${value.file.mimeType}, ${formatBytes(value.file.bytes)})`
          : 'saved'
        return [{
          type: 'text',
          text: `Generated video with ${value.model} (task ${value.taskId ?? ''}): ${fileDesc}`,
        }]
      },
      presentationMeta: (args, value) => {
        const meta: VideoToolPresentationMeta = {
          mediaType: 'video',
          model: value.model,
          prompt: args.prompt,
          kind: value.kind === 'background' ? 'background' : 'completed',
          ...(value.taskId ? { taskId: value.taskId } : {}),
          ...(value.jobId ? { jobId: value.jobId } : {}),
          ...(value.outputPath ? { outputPath: value.outputPath } : {}),
          ...(value.file ? { file: value.file } : {}),
        }
        return {
          mediaType: meta.mediaType,
          model: meta.model,
          prompt: meta.prompt,
          kind: meta.kind,
          ...(meta.taskId ? { taskId: meta.taskId } : {}),
          ...(meta.jobId ? { jobId: meta.jobId } : {}),
          ...(meta.outputPath ? { outputPath: meta.outputPath } : {}),
          ...(meta.file ? { file: { path: meta.file.path, mimeType: meta.file.mimeType, bytes: meta.file.bytes } } : {}),
        }
      },
    },
    async execute(args, exec) {
      if (exec.agent === undefined) {
        throw new ToolContextUnavailableError('generate_video requires an agent Session')
      }
      const prompt = args.prompt.trim()
      if (!prompt) {
        throw new ToolArgsError(['generate_video requires a non-empty prompt'])
      }
      if (args.duration !== undefined && (!Number.isInteger(args.duration) || args.duration < 1 || args.duration > 60)) {
        throw new ToolArgsError(['generate_video parameter duration must be an integer between 1 and 60 seconds'])
      }
      const config = currentConfig()
      const selected = resolveModelSelection(config.models, 'video', args.model, config.defaultVideoModel)
      const { baseURL, apiKey } = await resolveGatewayCredentials(ctx, config)
      const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal)
      const outputDir = config.outputDir || DEFAULT_OUTPUT_DIR
      const pollIntervalMs = Number.isInteger(config.videoPollIntervalMs) && config.videoPollIntervalMs >= 500
        ? config.videoPollIntervalMs
        : DEFAULT_VIDEO_POLL_INTERVAL_MS

      if (args.run_in_background === true) {
        exec.signal.throwIfAborted()
        const plannedPath = await resolveVideoTargetPath({
          ...(args.output_path ? { outputPath: args.output_path } : {}),
          outputDir,
          cwd,
          fs: ctx.fs,
          signal: exec.signal,
        })
        const jobId: JobId = ctx.jobs.start({
          kind: 'media-video',
          label: `Generate video (${selected.id})`,
          owner: exec.agent.session.id,
          toolCall: { callId: exec.callId, rootCallId: exec.callId },
          run: (handle: JobHandle) => {
            const jobAbort = new AbortController()
            const done = executeVideoGeneration({
              baseURL,
              apiKey,
              model: selected.id,
              prompt,
              ...(args.image_path ? { imagePath: args.image_path } : {}),
              ...(args.duration !== undefined ? { duration: args.duration } : {}),
              ...(args.aspect_ratio ? { aspectRatio: args.aspect_ratio } : {}),
              outputPath: plannedPath,
              outputDir,
              cwd,
              fs: ctx.fs,
              pollIntervalMs,
              signal: jobAbort.signal,
              onProgress: (line) => {
                handle.updateProgress(line)
                handle.append(`${line}\n`)
              },
            }).then(
              result => ({
                status: 'completed' as const,
                detail: `Saved to ${result.file.path}`,
                result: JSON.stringify({
                  model: selected.id,
                  taskId: result.taskId,
                  file: result.file,
                }),
              }),
              (error: unknown) => {
                if (jobAbort.signal.aborted) {
                  return { status: 'killed' as const, detail: 'Video generation cancelled' }
                }
                const detail = error instanceof Error ? sanitizeMediaErrorText(error.message) : 'Video generation failed'
                return { status: 'failed' as const, detail }
              },
            )
            return {
              cancel: () => { jobAbort.abort() },
              done,
            }
          },
        })

        return {
          kind: 'background',
          model: selected.id,
          jobId,
          outputPath: plannedPath,
        }
      }

      const result = await executeVideoGeneration({
        baseURL,
        apiKey,
        model: selected.id,
        prompt,
        ...(args.image_path ? { imagePath: args.image_path } : {}),
        ...(args.duration !== undefined ? { duration: args.duration } : {}),
        ...(args.aspect_ratio ? { aspectRatio: args.aspect_ratio } : {}),
        ...(args.output_path ? { outputPath: args.output_path } : {}),
        outputDir,
        cwd,
        fs: ctx.fs,
        pollIntervalMs,
        signal: exec.signal,
      })

      const file: GeneratedMediaFile = {
        path: result.file.path,
        mimeType: result.file.mimeType,
        bytes: result.file.bytes,
      }
      return {
        kind: 'completed',
        model: selected.id,
        taskId: result.taskId,
        file,
      }
    },
  }))

  const syncToolRegistrations = (): void => {
    const config = currentConfig()
    const hasImages = config.models.some(item => item.mediaType === 'image')
    const hasVideos = config.models.some(item => item.mediaType === 'video')

    if (hasImages && disposeImageTool === undefined) {
      disposeImageTool = registerImageTool()
    } else if (!hasImages && disposeImageTool !== undefined) {
      disposeImageTool()
      disposeImageTool = undefined
    }

    if (hasVideos && disposeVideoTool === undefined) {
      disposeVideoTool = registerVideoTool()
    } else if (!hasVideos && disposeVideoTool !== undefined) {
      disposeVideoTool()
      disposeVideoTool = undefined
    }
  }

  syncToolRegistrations()
  ctx.on('loader/volatile-update', syncToolRegistrations)
  ctx.effect(() => () => {
    disposeImageTool?.()
    disposeImageTool = undefined
    disposeVideoTool?.()
    disposeVideoTool = undefined
  }, 'tool-media: dynamic tool cleanup')

  ctx.on('tools/pre-execute', async (exec: ToolExecution, next) => {
    const config = currentConfig()
    if (!config.confirmVideoGeneration || exec.name !== 'generate_video') return next()
    const rawArgs = exec.arguments && typeof exec.arguments === 'object' && !Array.isArray(exec.arguments)
      ? exec.arguments as Record<string, unknown>
      : {}
    try {
      const approval = buildVideoApprovalPrompt(rawArgs, config)
      return {
        kind: 'ask',
        reason: approval.reason,
        displayReason: approval.displayReason,
      }
    } catch (_resolveErr) {
      // If model resolution fails (e.g. invalid requested model), let execute() surface the typed error.
      return next()
    }
  })

  ctx.systemPrompt.section({
    name: 'tool:media',
    order: ctx.systemPrompt.getSectionOrder('TOOL_WEB_FETCH') + 1,
    text: () => buildSystemPromptGuidance(currentConfig()),
    retirement: 'Media generation tools are no longer available.',
  })
}
