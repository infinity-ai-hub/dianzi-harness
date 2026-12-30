/** Shared types and constants for the media generation plugin (Host and Client). */

/** Cordis plugin name and persisted settings namespace for media generation. */
export const MEDIA_SETTINGS_NS = 'tool-media'

/** Authenticated Host HTTP route that serves workspace media files with HTTP Range support. */
export const MEDIA_FILE_ROUTE = '/api/media/file'

/** Media category of a discovered media generation model. */
export type MediaModelType = 'image' | 'video'

/** Wire protocol required to invoke a media generation model through the gateway. */
export type MediaModelProtocol = 'openai-image' | 'google-gemini-image' | 'openai-video'

/** Optional price badge synced from the gateway catalog. */
export interface MediaPriceBadge {
  /** Pricing badge display text, either fixed string or localized object. */
  text: string | { en: string; zh: string }
  /** Visual emphasis tone for the badge. */
  tone: 'neutral' | 'success'
}

/** One discovered image or video generation model synced into Host settings. */
export interface MediaModelEntry {
  /** Exact model identifier accepted by the gateway. */
  id: string
  /** Optional human-friendly display name. */
  name?: string | undefined
  /** Whether the model generates images or videos. */
  mediaType: MediaModelType
  /** Wire protocol expected by the gateway for this model. */
  protocol: MediaModelProtocol
  /** Supported operations such as `generate`, `edit`, or `image_to_video`. */
  capabilities: string[]
  /** Optional price badge shown in settings and approval prompts. */
  priceBadge?: MediaPriceBadge | undefined
}

/** Persisted configuration of the `tool-media` plugin. */
export interface MediaPluginConfig {
  /** Gateway origin URL (for example `https://platform.dianzikaigong.com`). */
  baseURL: string
  /** Credential reference name resolved through `ctx.credentials`. */
  apiKeyEnv: string
  /** Available media models synced from `/v1/harness/media-models`. */
  models: MediaModelEntry[]
  /** Default image model id selected by the user or gateway. */
  defaultImageModel: string
  /** Default video model id selected by the user or gateway. */
  defaultVideoModel: string
  /** Workspace-relative directory where generated files are saved by default. */
  outputDir: string
  /** Whether video generation prompts for user confirmation before running. */
  confirmVideoGeneration: boolean
  /** Cooperative timeout budget in milliseconds for image generation calls. */
  imageTimeoutMs: number
  /** Cooperative timeout budget in milliseconds for foreground video generation calls. */
  videoTimeoutMs: number
  /** Interval in milliseconds between video task status polls. */
  videoPollIntervalMs: number
}

/** Metadata of one generated local media file persisted in tool results and presentation metadata. */
export interface GeneratedMediaFile {
  /** Process-accessible path to the saved local file. */
  readonly path: string
  /** Detected MIME type of the saved file. */
  readonly mimeType: string
  /** Size of the saved file in bytes. */
  readonly bytes: number
}

/** Replayable presentation metadata persisted on `generate_image` tool results. */
export interface ImageToolPresentationMeta {
  readonly mediaType: 'image'
  readonly model: string
  readonly protocol: 'openai-image' | 'google-gemini-image'
  readonly prompt: string
  readonly files: readonly GeneratedMediaFile[]
  readonly revisedPrompt?: string
}

/** Replayable presentation metadata persisted on `generate_video` tool results. */
export interface VideoToolPresentationMeta {
  readonly mediaType: 'video'
  readonly model: string
  readonly prompt: string
  readonly kind: 'completed' | 'background'
  readonly taskId?: string
  readonly jobId?: string
  readonly outputPath?: string
  readonly file?: GeneratedMediaFile
}

/**
 * Build the authenticated Host HTTP URL for streaming a workspace media file.
 * @param sessionId - owning Session identifier.
 * @param filePath - absolute or workspace-relative path of the media file.
 * @param baseUri - optional document base URI for resolving relative paths.
 * @returns the request URL pointing at {@link MEDIA_FILE_ROUTE}.
 */
export function buildMediaFileUrl(sessionId: string, filePath: string, baseUri?: string): string {
  const params = new URLSearchParams({ sessionId, path: filePath })
  const relative = `${MEDIA_FILE_ROUTE}?${params.toString()}`
  if (baseUri) {
    return new URL(relative, baseUri).toString()
  }
  return relative
}
