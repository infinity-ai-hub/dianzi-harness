/** Inline conversation tool cards for `generate_image` and `generate_video`. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DisclosureRow,
  IconPlayOutlineRegular,
  IconSparkleRegular,
  InspectButton,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  buildMediaFileUrl,
  type GeneratedMediaFile,
  type ImageToolPresentationMeta,
  type VideoToolPresentationMeta,
} from '../types.ts'
import css from './MediaToolCards.module.css'

/** Host-bound file loader injected into the media tool cards. */
export interface MediaToolCardInjected {
  readonly sessionId: SessionId
  readonly readFileBytes: (
    path: string,
    signal: AbortSignal,
  ) => Promise<{ readonly ok: true; readonly data: Uint8Array<ArrayBuffer> } | { readonly ok: false }>
}

/** Props supplied to the `generate_image` and `generate_video` tool views. */
export type MediaToolCardProps = ToolCallViewProps & PropsLocale<'toolMedia'> & InjectFace<MediaToolCardInjected>

const noop = (): void => undefined

function parseArgsSummary(raw: string | undefined): { readonly prompt: string; readonly model?: string } {
  if (!raw) return { prompt: '' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (_partialJsonError) {
    // Arguments may be incomplete while the call streams.
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>
    const prompt = typeof record.prompt === 'string' ? record.prompt.trim() : ''
    const model = typeof record.model === 'string' && record.model.trim() ? record.model.trim() : undefined
    return { prompt, ...(model ? { model } : {}) }
  }
  return { prompt: '' }
}

function parseGeneratedFiles(raw: unknown): GeneratedMediaFile[] {
  if (!Array.isArray(raw)) return []
  const files: GeneratedMediaFile[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    if (typeof rec.path === 'string' && typeof rec.mimeType === 'string' && typeof rec.bytes === 'number') {
      files.push({ path: rec.path, mimeType: rec.mimeType, bytes: rec.bytes })
    }
  }
  return files
}

function parseImageMeta(meta: unknown): ImageToolPresentationMeta | undefined {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined
  const rec = meta as Record<string, unknown>
  if (rec.mediaType !== 'image' || typeof rec.model !== 'string' || typeof rec.prompt !== 'string') return undefined
  const files = parseGeneratedFiles(rec.files)
  if (files.length === 0) return undefined
  return {
    mediaType: 'image',
    model: rec.model,
    protocol: rec.protocol === 'google-gemini-image' ? 'google-gemini-image' : 'openai-image',
    prompt: rec.prompt,
    files,
    ...(typeof rec.revisedPrompt === 'string' ? { revisedPrompt: rec.revisedPrompt } : {}),
  }
}

function parseVideoMeta(meta: unknown): VideoToolPresentationMeta | undefined {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined
  const rec = meta as Record<string, unknown>
  if (rec.mediaType !== 'video' || typeof rec.model !== 'string' || typeof rec.prompt !== 'string') return undefined
  const fileRaw = rec.file
  let file: GeneratedMediaFile | undefined
  if (fileRaw && typeof fileRaw === 'object' && !Array.isArray(fileRaw)) {
    const f = fileRaw as Record<string, unknown>
    if (typeof f.path === 'string' && typeof f.mimeType === 'string' && typeof f.bytes === 'number') {
      file = { path: f.path, mimeType: f.mimeType, bytes: f.bytes }
    }
  }
  return {
    mediaType: 'video',
    model: rec.model,
    prompt: rec.prompt,
    kind: rec.kind === 'background' ? 'background' : 'completed',
    ...(typeof rec.taskId === 'string' ? { taskId: rec.taskId } : {}),
    ...(typeof rec.jobId === 'string' ? { jobId: rec.jobId } : {}),
    ...(typeof rec.outputPath === 'string' ? { outputPath: rec.outputPath } : {}),
    ...(file ? { file } : {}),
  }
}

function fileBaseName(filePath: string): string {
  const normalized = filePath.replaceAll('\\', '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

function ImageThumbnail({
  file,
  readFileBytes,
  onOpen,
  openLabel,
  loadErrorLabel,
}: {
  readonly file: GeneratedMediaFile
  readonly readFileBytes: MediaToolCardInjected['readFileBytes']
  readonly onOpen: (path: string) => void
  readonly openLabel: string
  readonly loadErrorLabel: string
}) {
  const [state, setState] = useState<{ readonly status: 'loading' | 'ready' | 'error'; readonly url?: string }>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined
    void readFileBytes(file.path, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      if (!result.ok) {
        setState({ status: 'error' })
        return
      }
      const blob = new Blob([result.data], { type: file.mimeType || 'image/png' })
      objectUrl = URL.createObjectURL(blob)
      setState({ status: 'ready', url: objectUrl })
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: 'error' })
    })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [file.path, file.mimeType, readFileBytes])

  const handleOpen = useCallback(() => { onOpen(file.path) }, [file.path, onOpen])

  return (
    <div className={css.imageCard}>
      <button type="button" className={css.imageButton} onClick={handleOpen} title={file.path}>
        {state.status === 'ready' && state.url
          ? <img className={css.imagePreview} src={state.url} alt={fileBaseName(file.path)} />
          : <div className={css.imageFallback}>{state.status === 'error' ? loadErrorLabel : fileBaseName(file.path)}</div>}
      </button>
      <div className={css.fileMeta}>
        <span>{fileBaseName(file.path)}</span>
        <button type="button" className={css.fileLink} onClick={handleOpen}>{openLabel}</button>
      </div>
    </div>
  )
}

/**
 * Render an inline `generate_image` tool card with lazy local thumbnail previews.
 * @param props - tool call state, locale reader, and Host file reader.
 * @returns the image generation tool card.
 */
export function ImageToolCard(props: MediaToolCardProps) {
  if (props.phase === 'preparing') {
    return (
      <div data-tool="generate_image" data-state="preparing" aria-label={props.t('card.image.preparing')}>
        <DisclosureRow
          title={props.t('card.image.title')}
          icon={<IconSparkleRegular size={14} />}
          open={false}
          expandable={false}
          onToggle={noop}
          running
        />
      </div>
    )
  }

  return <StartedImageToolCard {...props} />
}

function StartedImageToolCard({
  block,
  inspect,
  openFile,
  readFileBytes,
  t,
}: Exclude<MediaToolCardProps, { readonly phase: 'preparing' }>) {
  const settled = 'kind' in block
  const state = !settled ? 'running' : block.error?.code === 'interrupted' ? 'stopped' : block.isError ? 'error' : 'ok'
  const rawArgs = settled ? block.call?.argsRaw : block.argsRaw
  const argsSummary = useMemo(() => parseArgsSummary(rawArgs), [rawArgs])
  const meta = useMemo(() => settled ? parseImageMeta(block.meta) : undefined, [settled, block])
  const errorText = settled && block.isError
    ? block.content.map(item => item.type === 'text' ? item.text : '').filter(Boolean).join('\n') || block.error?.code || ''
    : ''

  const hasBody = (meta !== undefined && meta.files.length > 0) || errorText !== ''
  const [expanded, setExpanded] = useState(true)
  const toggleExpanded = useCallback((): void => { setExpanded(prev => !prev) }, [])
  const handleOpenFile = useCallback((path: string): void => { openFile(path) }, [openFile])
  const modelLabel = meta?.model ?? argsSummary.model
  const promptText = meta?.prompt ?? argsSummary.prompt

  return (
    <div data-tool="generate_image" data-state={state} data-inspect-scope>
      <DisclosureRow
        title={t('card.image.title')}
        icon={<IconSparkleRegular size={14} />}
        open={expanded && hasBody}
        expandable={hasBody}
        expandOnRowClick
        keepContentWhenOpen
        running={state === 'running'}
        onToggle={toggleExpanded}
        collapsedContent={(
          <span className={css.summary}>
            <span>{t(`card.image.${state}`)}</span>
            {modelLabel && <span className={css.modelTag}>{modelLabel}</span>}
            {promptText && <span className={css.prompt}>{promptText}</span>}
          </span>
        )}
      >
        <div className={css.body}>
          {meta && (
            <div className={css.gallery}>
              {meta.files.map(file => (
                <ImageThumbnail
                  key={file.path}
                  file={file}
                  readFileBytes={readFileBytes}
                  onOpen={handleOpenFile}
                  openLabel={t('card.image.openInSidebar')}
                  loadErrorLabel={t('card.image.loadError')}
                />
              ))}
            </div>
          )}
          {meta?.revisedPrompt && <p className={css.note}>{meta.revisedPrompt}</p>}
          {errorText && <pre className={css.errorBox}>{errorText}</pre>}
          {inspect && <InspectButton label={t('card.inspect')} onClick={inspect} />}
        </div>
      </DisclosureRow>
    </div>
  )
}

/**
 * Render an inline `generate_video` tool card with authenticated HTTP Range `<video>` playback.
 * @param props - tool call state, locale reader, and session identity.
 * @returns the video generation tool card.
 */
export function VideoToolCard(props: MediaToolCardProps) {
  if (props.phase === 'preparing') {
    return (
      <div data-tool="generate_video" data-state="preparing" aria-label={props.t('card.video.preparing')}>
        <DisclosureRow
          title={props.t('card.video.title')}
          icon={<IconPlayOutlineRegular size={14} />}
          open={false}
          expandable={false}
          onToggle={noop}
          running
        />
      </div>
    )
  }

  return <StartedVideoToolCard {...props} />
}

function StartedVideoToolCard({
  block,
  inspect,
  openFile,
  sessionId,
  t,
}: Exclude<MediaToolCardProps, { readonly phase: 'preparing' }>) {
  const settled = 'kind' in block
  const state = !settled ? 'running' : block.error?.code === 'interrupted' ? 'stopped' : block.isError ? 'error' : 'ok'
  const rawArgs = settled ? block.call?.argsRaw : block.argsRaw
  const argsSummary = useMemo(() => parseArgsSummary(rawArgs), [rawArgs])
  const meta = useMemo(() => settled ? parseVideoMeta(block.meta) : undefined, [settled, block])
  const errorText = settled && block.isError
    ? block.content.map(item => item.type === 'text' ? item.text : '').filter(Boolean).join('\n') || block.error?.code || ''
    : ''

  const videoFile = meta?.kind === 'completed' ? meta.file : undefined
  const videoUrl = useMemo(() => {
    if (!videoFile) return undefined
    const baseUri = typeof document === 'undefined' ? undefined : document.baseURI
    return buildMediaFileUrl(sessionId, videoFile.path, baseUri)
  }, [sessionId, videoFile])

  const hasBody = videoUrl !== undefined || meta?.kind === 'background' || errorText !== ''
  const [expanded, setExpanded] = useState(true)
  const toggleExpanded = useCallback((): void => { setExpanded(prev => !prev) }, [])
  const handleOpenVideo = useCallback((): void => {
    if (videoFile) openFile(videoFile.path)
  }, [openFile, videoFile])

  const statusLabel = meta?.kind === 'background'
    ? t('card.video.background')
    : t(`card.video.${state}`)
  const modelLabel = meta?.model ?? argsSummary.model
  const promptText = meta?.prompt ?? argsSummary.prompt

  return (
    <div data-tool="generate_video" data-state={state} data-inspect-scope>
      <DisclosureRow
        title={t('card.video.title')}
        icon={<IconPlayOutlineRegular size={14} />}
        open={expanded && hasBody}
        expandable={hasBody}
        expandOnRowClick
        keepContentWhenOpen
        running={state === 'running'}
        onToggle={toggleExpanded}
        collapsedContent={(
          <span className={css.summary}>
            <span>{statusLabel}</span>
            {modelLabel && <span className={css.modelTag}>{modelLabel}</span>}
            {promptText && <span className={css.prompt}>{promptText}</span>}
          </span>
        )}
      >
        <div className={css.body}>
          {videoUrl && videoFile && (
            <div className={css.videoWrap}>
              <video className={css.videoPlayer} controls preload="metadata" src={videoUrl} />
              <div className={css.fileMeta}>
                <span>{fileBaseName(videoFile.path)}</span>
                <button type="button" className={css.fileLink} onClick={handleOpenVideo}>
                  {t('card.video.openInSidebar')}
                </button>
              </div>
            </div>
          )}
          {meta?.kind === 'background' && (
            <p className={css.note}>
              {meta.jobId ? `${meta.jobId} · ` : ''}{meta.outputPath ?? ''}
            </p>
          )}
          {errorText && <pre className={css.errorBox}>{errorText}</pre>}
          {inspect && <InspectButton label={t('card.inspect')} onClick={inspect} />}
        </div>
      </DisclosureRow>
    </div>
  )
}
