// @vitest-environment jsdom
/** Client unit tests for MediaSettingsSection and inline image/video tool cards. */
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply as settingsApply, inject as settingsInject } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  TestRemote,
  allowAllAccess,
  contextMenuHook,
  responsiveHooks,
  themeHooks,
} from '@deepseek-ai/dsh-client-test-runtime'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  MediaSettingsSection,
  VideoToolCard,
  apply,
  inject,
  snapshotFromMediaConfig,
  type MediaSettingsSnapshot,
  type MediaToolCardProps,
} from '../src/client/index.ts'
import { MEDIA_SETTINGS_NS } from '../src/types.ts'
import { zh, type MediaClientLocaleKey } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
})

const t = (key: string): string => (key in zh ? zh[key as MediaClientLocaleKey] : key)
const unusedHook = (): never => { throw new Error('unused slot hook') }
const standardProps = () => ({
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
})

describe('MediaSettingsSection', () => {
  it('lists image and video models and persists default model selection', async () => {
    const snapshot: MediaSettingsSnapshot = snapshotFromMediaConfig({
      defaultImageModel: 'gpt-image-1',
      defaultVideoModel: 'sora-2',
      models: [
        {
          id: 'gpt-image-1',
          name: 'GPT Image 1',
          mediaType: 'image',
          protocol: 'openai-image',
          capabilities: ['generate', 'edit'],
          priceBadge: { text: '$0.04', tone: 'neutral' },
        },
        {
          id: 'gemini-2.5-flash-image-preview',
          name: 'Gemini 2.5 Flash Image',
          mediaType: 'image',
          protocol: 'google-gemini-image',
          capabilities: ['generate', 'edit'],
          priceBadge: { text: { en: 'Free', zh: '免费' }, tone: 'success' },
        },
        {
          id: 'sora-2',
          name: 'Sora 2',
          mediaType: 'video',
          protocol: 'openai-video',
          capabilities: ['generate', 'image_to_video'],
        },
        {
          id: 'kling-v2-1',
          name: 'Kling v2.1',
          mediaType: 'video',
          protocol: 'openai-video',
          capabilities: ['generate', 'image_to_video'],
          priceBadge: { text: '$0.50', tone: 'neutral' },
        },
      ],
    }, true)

    const setDefaultModel = vi.fn(async () => true)

    render(
      <MediaSettingsSection
        {...standardProps()}
        close={() => undefined}
        t={t}
        useMedia={selector => selector(snapshot)}
        setDefaultModel={setDefaultModel}
        currentLocale={() => 'zh'}
      />,
    )

    const imageSelect = screen.getByLabelText(zh['settings.imageModelLabel']) as HTMLSelectElement
    const videoSelect = screen.getByLabelText(zh['settings.videoModelLabel']) as HTMLSelectElement

    expect(imageSelect.value).toBe('gpt-image-1')
    expect(videoSelect.value).toBe('sora-2')
    expect(imageSelect.options).toHaveLength(2)
    expect(videoSelect.options).toHaveLength(2)
    expect(imageSelect.options[0]?.textContent).toBe('GPT Image 1 (gpt-image-1) · $0.04')
    expect(imageSelect.options[1]?.textContent).toBe('Gemini 2.5 Flash Image (gemini-2.5-flash-image-preview) · 免费')
    expect(videoSelect.options[0]?.textContent).toBe('Sora 2 (sora-2)')
    expect(videoSelect.options[1]?.textContent).toBe('Kling v2.1 (kling-v2-1) · $0.50')

    fireEvent.change(imageSelect, { target: { value: 'gemini-2.5-flash-image-preview' } })
    await waitFor(() => {
      expect(setDefaultModel).toHaveBeenCalledWith('defaultImageModel', 'gemini-2.5-flash-image-preview')
    })

    fireEvent.change(videoSelect, { target: { value: 'kling-v2-1' } })
    await waitFor(() => {
      expect(setDefaultModel).toHaveBeenCalledWith('defaultVideoModel', 'kling-v2-1')
    })
  })

  it('registers media settings in settings.agentPreset.top rather than a standalone settings.section', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SlotRegistry).await()
      const slots = ctx.get('slots') as SlotRegistry
      slots.register({
        name: 'root',
        children: {
          'settings.section': { kind: 'list', scope: 'root' },
          'settings.agentPreset.top': { kind: 'list', scope: 'root' },
          'tool.call.toolview': { kind: 'keyed', scope: 'session' },
        },
      } as never, () => null)
      const locale = new LocaleRuntime(ctx)
      locale.setLocale('zh')
      ctx.provide('locale', locale)
      const remote = new TestRemote(ctx, {
        settings: {
          describe: () => Promise.resolve({
            ok: true as const,
            value: {
              writable: true,
              hasDocument: true,
              namespaces: [{
                ns: MEDIA_SETTINGS_NS,
                schema: { type: 'object', dict: {} },
                value: { defaultImageModel: '', defaultVideoModel: '', models: [] },
                autoGenerate: false,
                applies: 'live',
                secrets: [],
                revision: 0,
              }],
            },
          }),
        },
      })
      ctx.provide('remote.workspaceFiles', { readBytes: vi.fn() } as never)
      Object.assign(remote, { workspaceFiles: { readBytes: vi.fn() } })
      await ctx.plugin({ inject: [...settingsInject], apply: settingsApply }).await()
      await ctx.plugin({ inject: [...inject], apply }).await()

      await waitFor(() => {
        expect(slots.entries('settings.agentPreset.top')).toHaveLength(1)
      })
      expect(slots.entries('settings.section')).toHaveLength(0)
      expect(slots.entries('settings.agentPreset.top')[0]?.component).toBe(MediaSettingsSection)
      expect(slots.entries('settings.agentPreset.top')[0]?.options).toMatchObject({ id: 'media', order: 0 })
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

describe('VideoToolCard', () => {
  it('renders an inline HTML5 video player pointing at the authenticated Range route', () => {
    const openFile = vi.fn()
    const cardProps = {
      ...standardProps(),
      phase: 'result' as const,
      callId: 'call_1',
      toolName: 'generate_video',
      sessionId: 'sess_1' as SessionId,
      readFileBytes: async () => ({ ok: false as const }),
      openFile,
      loadImage: async () => '',
      useDisclosure: () => ({ expanded: true, setExpanded: () => {}, toggle: () => {} }),
      t,
      block: {
        kind: 'tool-result' as const,
        seq: 1,
        time: 0,
        callTime: 0,
        callId: 'call_1',
        name: 'generate_video',
        args: {} as never,
        isError: false as const,
        content: [{ type: 'text' as const, text: 'Generated video' }],
        meta: {
          mediaType: 'video',
          model: 'sora-2',
          prompt: 'calm ocean waves',
          kind: 'completed',
          taskId: 'vid_1',
          file: { path: '/tmp/work/.dianzi/generated/clip.mp4', mimeType: 'video/mp4', bytes: 2048 },
        },
        call: { name: 'generate_video', argsRaw: '{"prompt":"calm ocean waves"}' },
        subCalls: [],
      },
    } as MediaToolCardProps
    render(<VideoToolCard {...cardProps} />)

    const videoEl = document.querySelector('video')
    expect(videoEl).not.toBeNull()
    expect(videoEl?.getAttribute('src')).toContain('/api/media/file?sessionId=sess_1&path=%2Ftmp%2Fwork%2F.dianzi%2Fgenerated%2Fclip.mp4')

    fireEvent.click(screen.getByText(zh['card.video.openInSidebar']))
    expect(openFile).toHaveBeenCalledWith('/tmp/work/.dianzi/generated/clip.mp4')
  })
})
