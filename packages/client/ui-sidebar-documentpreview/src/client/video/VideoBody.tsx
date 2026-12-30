/** Builtin sidebar video preview streaming workspace videos over the authenticated Range endpoint. */
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DocumentPreviewProps } from '../document/contract.ts'
import { hostFileOf } from '../rpc.ts'
import type {} from './locales.ts'
import css from './VideoBody.module.css'

/** Authenticated Host route that serves media files with HTTP Range support. */
const MEDIA_FILE_ROUTE = '/api/media/file'

/** Props supplied to the builtin video preview body. */
export type VideoBodyProps = DocumentPreviewProps & PropsLocale<'sidebarVideo'>

function buildVideoStreamUrl(sessionId: string, path: string): string {
  const params = new URLSearchParams({ sessionId, path })
  const relative = `${MEDIA_FILE_ROUTE}?${params.toString()}`
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(relative, document.baseURI).toString()
  }
  return relative
}

function baseNameOf(path: string): string {
  const normalized = path.replaceAll('\\', '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

/**
 * Render a workspace video file with native HTML5 playback controls.
 * @param props - document preview identity and localized copy.
 * @returns centered video player or localized failure message.
 */
export function VideoBody({ resourceAddress, t }: VideoBodyProps): ReactNode {
  const file = useMemo(() => hostFileOf(resourceAddress), [resourceAddress])
  const src = useMemo(() => buildVideoStreamUrl(file.sessionId, file.path), [file.sessionId, file.path])
  const [failedSrc, setFailedSrc] = useState<string | undefined>()
  const handleError = useCallback(() => { setFailedSrc(src) }, [src])
  const fileName = useMemo(() => baseNameOf(file.path), [file.path])

  return (
    <div className={css.viewport}>
      {failedSrc === src
        ? <p className={css.error} role="alert">{t('failed')}</p>
        : (
          <video
            key={src}
            className={css.player}
            controls
            preload="metadata"
            src={src}
            aria-label={t('preview', { name: fileName })}
            onError={handleError}
          />
        )}
    </div>
  )
}
