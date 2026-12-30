// @vitest-environment jsdom
/** Client unit tests for the builtin sidebar video preview renderer. */
import { allowAllAccess, contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { VideoBody, type VideoBodyProps } from '../src/client/video/VideoBody.tsx'
import { VIDEO_BODY_ID, VIDEO_EXTENSIONS, videoBodyDefinition } from '../src/client/video/index.ts'
import { zh, type VideoPreviewKey } from '../src/client/video/locales.ts'

afterEach(() => {
  cleanup()
})

const t = (key: string, params?: Record<string, unknown>): string => {
  let text: string = key in zh ? zh[key as VideoPreviewKey] : key
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{${k}}`, String(v))
    }
  }
  return text
}

describe('sidebar video preview', () => {
  it('registers builtin metadata for common video suffixes using renderer-owned loading', () => {
    const def = videoBodyDefinition(() => 'Video')
    expect(def.id).toBe(VIDEO_BODY_ID)
    expect(def.extensions).toEqual(VIDEO_EXTENSIONS)
    expect(def.binaryExtensions).toEqual(VIDEO_EXTENSIONS)
    expect(def.priority).toBe('builtin')
    expect(def.loading).toBe('renderer')
  })

  it('renders a native video element bound to the authenticated media Range endpoint', () => {
    const unusedHook = (): never => { throw new Error('unused slot hook') }
    const props = {
      resourceAddress: 'dsh-resource://file/session/s-42/.dianzi/generated/clip.mp4',
      content: { kind: 'renderer', revision: 1, loaded: () => {}, failed: () => {}, reload: () => {} },
      addResource: () => {},
      setResources: () => {},
      wrap: false,
      scrollportRef: () => {},
      usePanelInfo: unusedHook,
      useSessions: unusedHook,
      useSessionStatus: unusedHook,
      useSessionRetainInfo: unusedHook,
      useWorkspaces: unusedHook,
      useResource: unusedHook,
      ...allowAllAccess,
      useContextMenu: contextMenuHook(),
      ...responsiveHooks(),
      ...themeHooks(),
      t,
      useTabInfo: () => ({ tab: { id: 'tab-1', signal: new AbortController().signal } } as never),
    } as VideoBodyProps
    render(<VideoBody {...props} />)

    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.hasAttribute('controls')).toBe(true)
    expect(video?.getAttribute('src')).toContain('/api/media/file?sessionId=s-42&path=.dianzi%2Fgenerated%2Fclip.mp4')
  })
})
