/** Settings section allowing users to choose default image and video generation models. */
import { useCallback, useId, useState, type ChangeEvent } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MediaModelEntry, MediaPluginConfig } from '../types.ts'
import css from './MediaSettingsSection.module.css'

/** Reactive state projected from the Host `tool-media` settings namespace. */
export interface MediaSettingsSnapshot {
  readonly writable: boolean
  readonly models: readonly MediaModelEntry[]
  readonly defaultImageModel: string
  readonly defaultVideoModel: string
}

/** Host actions and reactive snapshot injected into {@link MediaSettingsSection}. */
export interface MediaSettingsInjected {
  readonly hooks: {
    readonly media: ObservableSnapshot<MediaSettingsSnapshot>
  }
  readonly setDefaultModel: (field: 'defaultImageModel' | 'defaultVideoModel', modelId: string) => Promise<boolean>
  readonly currentLocale: () => string
}

/** Props for the Media generation settings group rendered inside Agent presets. */
export type MediaSettingsSectionProps =
  PropsRuntime<'settings.agentPreset.top'>
  & PropsLocale<'toolMedia'>
  & InjectFace<MediaSettingsInjected>

function formatOptionLabel(entry: MediaModelEntry, locale: string): string {
  const trimmedName = entry.name?.trim()
  const baseName = trimmedName && trimmedName !== entry.id ? `${trimmedName} (${entry.id})` : entry.id
  const badgeText = entry.priceBadge
    ? typeof entry.priceBadge.text === 'string'
      ? entry.priceBadge.text
      : locale.startsWith('zh') ? entry.priceBadge.text.zh : entry.priceBadge.text.en
    : ''
  return badgeText ? `${baseName} · ${badgeText}` : baseName
}

/**
 * Derive a UI snapshot from a raw Host `tool-media` configuration value.
 * @param value - resolved Host `tool-media` configuration value.
 * @param writable - whether Host settings currently accept writes.
 * @returns normalized snapshot for the Media settings page.
 */
export function snapshotFromMediaConfig(
  value: Partial<MediaPluginConfig> | undefined,
  writable: boolean,
): MediaSettingsSnapshot {
  const models = Array.isArray(value?.models) ? value.models : []
  const imageModels = models.filter(item => item.mediaType === 'image')
  const videoModels = models.filter(item => item.mediaType === 'video')
  const configuredImage = typeof value?.defaultImageModel === 'string' ? value.defaultImageModel : ''
  const configuredVideo = typeof value?.defaultVideoModel === 'string' ? value.defaultVideoModel : ''
  const defaultImageModel = imageModels.some(item => item.id === configuredImage)
    ? configuredImage
    : (imageModels[0]?.id ?? '')
  const defaultVideoModel = videoModels.some(item => item.id === configuredVideo)
    ? configuredVideo
    : (videoModels[0]?.id ?? '')

  return { writable, models, defaultImageModel, defaultVideoModel }
}

/**
 * Render the Media generation settings section with default image and video model selectors.
 * @param props - settings snapshot, localized copy, and persistence callbacks.
 * @returns the Media settings section view.
 */
export function MediaSettingsSection({ useMedia, setDefaultModel, currentLocale, t }: MediaSettingsSectionProps) {
  const state = useMedia(snapshot => snapshot)
  const [savingField, setSavingField] = useState<'defaultImageModel' | 'defaultVideoModel' | null>(null)
  const [saveError, setSaveError] = useState(false)
  const imageSelectId = useId()
  const videoSelectId = useId()
  const locale = currentLocale()

  const imageModels = state.models.filter(item => item.mediaType === 'image')
  const videoModels = state.models.filter(item => item.mediaType === 'video')

  const handleSelect = useCallback(async (
    field: 'defaultImageModel' | 'defaultVideoModel',
    event: ChangeEvent<HTMLSelectElement>,
  ) => {
    const nextValue = event.target.value
    setSaveError(false)
    setSavingField(field)
    try {
      const ok = await setDefaultModel(field, nextValue)
      if (!ok) setSaveError(true)
    } catch (_writeErr) {
      setSaveError(true)
    } finally {
      setSavingField(null)
    }
  }, [setDefaultModel])

  const handleImageChange = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    void handleSelect('defaultImageModel', event)
  }, [handleSelect])

  const handleVideoChange = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    void handleSelect('defaultVideoModel', event)
  }, [handleSelect])

  return (
    <section className={css.group}>
      <h3 className={css.groupTitle}>{t('settings.title')}</h3>
      <div className={css.card}>
        <div className={css.row}>
          <div className={css.rowText}>
            <label htmlFor={imageSelectId} className={css.rowLabel}>{t('settings.imageModelLabel')}</label>
            <span className={css.rowHint}>{t('settings.imageModelHint')}</span>
          </div>
          <div className={css.control}>
            <select
              id={imageSelectId}
              className={css.select}
              value={state.defaultImageModel}
              disabled={!state.writable || imageModels.length === 0 || savingField !== null}
              onChange={handleImageChange}
            >
              {imageModels.length === 0
                ? <option value="">{t('settings.emptyModels')}</option>
                : imageModels.map(item => (
                  <option key={item.id} value={item.id}>
                    {formatOptionLabel(item, locale)}
                  </option>
                ))}
            </select>
            {savingField === 'defaultImageModel' && <span className={css.statusText}>{t('settings.saving')}</span>}
          </div>
        </div>

        <div className={css.row}>
          <div className={css.rowText}>
            <label htmlFor={videoSelectId} className={css.rowLabel}>{t('settings.videoModelLabel')}</label>
            <span className={css.rowHint}>{t('settings.videoModelHint')}</span>
          </div>
          <div className={css.control}>
            <select
              id={videoSelectId}
              className={css.select}
              value={state.defaultVideoModel}
              disabled={!state.writable || videoModels.length === 0 || savingField !== null}
              onChange={handleVideoChange}
            >
              {videoModels.length === 0
                ? <option value="">{t('settings.emptyModels')}</option>
                : videoModels.map(item => (
                  <option key={item.id} value={item.id}>
                    {formatOptionLabel(item, locale)}
                  </option>
                ))}
            </select>
            {savingField === 'defaultVideoModel' && <span className={css.statusText}>{t('settings.saving')}</span>}
          </div>
        </div>
      </div>
      {saveError && <p className={css.errorText} role="alert">{t('settings.saveFailed')}</p>}
    </section>
  )
}
