/**
 * Client half of `@deepseek-ai/dsh-tool-media`: registers inline tool cards for
 * `generate_image` and `generate_video`, plus the Media generation settings
 * group at the top of the Agent presets settings section.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MEDIA_SETTINGS_NS, type MediaPluginConfig } from '../types.ts'
import {
  MediaSettingsSection,
  snapshotFromMediaConfig,
  type MediaSettingsInjected,
  type MediaSettingsSnapshot,
} from './MediaSettingsSection.tsx'
import { ImageToolCard, VideoToolCard, type MediaToolCardInjected } from './MediaToolCards.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type MediaClientLocaleKey } from './locales.ts'

export { ImageToolCard, VideoToolCard, type MediaToolCardInjected, type MediaToolCardProps } from './MediaToolCards.tsx'
export {
  MediaSettingsSection,
  snapshotFromMediaConfig,
  type MediaSettingsInjected,
  type MediaSettingsSectionProps,
  type MediaSettingsSnapshot,
} from './MediaSettingsSection.tsx'
export type { MediaClientLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Media generation tool cards and settings page copy. */
    toolMedia: MediaClientLocaleKey
  }
}

/** Dictionary namespace owned by this client plugin. */
export const NS = 'toolMedia'

/** Required client services injected by Cordis. */
export const inject = ['slots', 'locale', 'remote', 'remote.workspaceFiles', 'configForms']

/**
 * Mount the media generation tool cards and default-model settings section.
 * @param ctx - Cordis browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'tool-media: dictionaries')

  const makeCardInject = (sessionId: SessionId): MediaToolCardInjected => ({
    sessionId,
    readFileBytes: async (path, signal) => {
      const result = await ctx.remote.workspaceFiles.readBytes(sessionId, path, {}, signal)
      if (!result.ok) return { ok: false }
      return { ok: true, data: result.value.data }
    },
  })

  ctx.effect(() => ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview',
    key: 'generate_image',
    locale: NS,
    inject: makeCardInject,
  }, ImageToolCard)), 'tool-media: image tool card')

  ctx.effect(() => ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview',
    key: 'generate_video',
    locale: NS,
    inject: makeCardInject,
  }, VideoToolCard)), 'tool-media: video tool card')

  const form = ctx.configForms.get<Partial<MediaPluginConfig>>(MEDIA_SETTINGS_NS)
  let lastRaw = form.getSnapshot()
  let cachedSnapshot: MediaSettingsSnapshot = snapshotFromMediaConfig(lastRaw.value, lastRaw.writable)
  const readMediaSnapshot = (): MediaSettingsSnapshot => {
    const raw = form.getSnapshot()
    if (raw !== lastRaw) {
      lastRaw = raw
      cachedSnapshot = snapshotFromMediaConfig(raw.value, raw.writable)
    }
    return cachedSnapshot
  }
  const mediaSnapshot: ObservableSnapshot<MediaSettingsSnapshot> = {
    getSnapshot: readMediaSnapshot,
    subscribe: listener => form.subscribe(() => {
      readMediaSnapshot()
      listener()
    }),
  }

  ctx.effect(() => ctx.configForms.whileServed([MEDIA_SETTINGS_NS], () => ctx.slots.inject('settings.agentPreset.top', () => ctx.slots.register({
    name: 'settings.agentPreset.top',
    id: 'media',
    order: 0,
    locale: NS,
    inject: (): MediaSettingsInjected => ({
      hooks: { media: mediaSnapshot },
      setDefaultModel: (field, modelId) => form.set(field, modelId),
      currentLocale: () => ctx.locale.getSnapshot().active,
    }),
  }, MediaSettingsSection))), 'tool-media: settings group')
}
