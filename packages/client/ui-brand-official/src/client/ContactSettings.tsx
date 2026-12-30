/** Contact settings section displaying official Dianzi contact channels. */
import {
  Button,
  IconCheckOutlineRegular,
  IconCopyOutlineRegular,
  IconMailReadOutlineMedium,
  useClipboardCopy,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsSectionIconOwnerProps, SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './ContactSettings.module.css'

/** Official Dianzi support and inquiry email address. */
export const CONTACT_EMAIL = 'contact@dianzikaigong.com'

/**
 * Navigation icon for the Contact us settings section.
 * @param props - Requested icon edge length in pixels.
 * @returns Envelope outline icon sized to the settings nav row.
 */
export function ContactSectionIcon({ size }: SettingsSectionIconOwnerProps) {
  return <IconMailReadOutlineMedium size={size} />
}

/**
 * Render the Contact us settings page with copyable contact email.
 * @param props - Settings section props and localized brand dictionary accessor.
 * @returns Contact settings section view.
 */
export function ContactSettings({ t }: SettingsSectionOwnerProps & Pick<PropsLocale<'dianzi'>, 't'>) {
  const { copied, onCopy } = useClipboardCopy(CONTACT_EMAIL)

  return (
    <section className={css.section}>
      <div className={css.header}>
        <h2 className={css.title}>{t('contactUs')}</h2>
        <p className={css.intro}>{t('contactIntro')}</p>
      </div>
      <div className={css.card}>
        <div className={css.row}>
          <div className={css.rowText}>
            <span className={css.label}>{t('contactEmail')}</span>
            <a className={css.email} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </div>
          <Button variant="outline" className={css.copyButton} onClick={onCopy}>
            {copied
              ? <IconCheckOutlineRegular size={14} aria-hidden="true" />
              : <IconCopyOutlineRegular size={14} aria-hidden="true" />}
            <span>{t(copied ? 'emailCopied' : 'copyEmail')}</span>
          </Button>
        </div>
      </div>
    </section>
  )
}
