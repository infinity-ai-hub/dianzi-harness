/** Dianzi sidebar, account and home contributions. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { Account, BrandMark, BrandName, HomeFrame, HomeHeading, ModelLabel } from './Brand.tsx'
import { AccountSettings, DesktopComposerGate, DesktopLauncher, QuotaErrorCard, desktopAccount } from './AccountSettings.tsx'
import { ContactSectionIcon, ContactSettings } from './ContactSettings.tsx'
import { dictionaries } from './locales.ts'

/** Client services used by the brand contributions. */
export const inject = ['slots', 'locale']

const HideSettingsDocument = () => null

/**
 * Register each contribution for the lifetime of its declaring surface.
 * @param ctx - Client root context.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('dianzi', dictionaries), 'Dianzi dictionaries')
  ctx.slots.inject('settings.action', () => ctx.slots.register({
    name: 'settings.action', id: 'open-document', order: 0, priority: -10,
  }, HideSettingsDocument))
  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({ name: 'sidebar.brand.mark' }, BrandMark))
  ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({ name: 'sidebar.brand.name', locale: 'dianzi' }, BrandName))
  if (window.dianziAccount) {
    const store = desktopAccount(window.dianziAccount)
    const t = ctx.locale.bind('dianzi')
    ctx.effect(store.start, 'Dianzi desktop session')
    ctx.slots.inject('conversation.composer.bar', () => {
      let unregister: (() => void) | undefined
      const syncGate = () => {
        const state = store.read()
        const gated = state.initialized && (!state.member || typeof state.model !== 'number')
        if (gated) {
          unregister ??= ctx.slots.register({
            name: 'conversation.composer.bar',
            priority: -10,
            locale: 'dianzi',
            inject: () => ({ store }),
          }, DesktopComposerGate)
        } else {
          unregister?.()
          unregister = undefined
        }
      }
      syncGate()
      const unsubscribe = store.subscribe(syncGate)
      return () => {
        unsubscribe()
        unregister?.()
        unregister = undefined
      }
    })
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: 'account', order: -10, label: () => t('account'),
      locale: 'dianzi', inject: () => ({ store }),
    }, AccountSettings))
    ctx.slots.inject('settings.launcher', () => ctx.slots.register({
      name: 'settings.launcher', locale: 'dianzi', inject: () => ({ store }),
    }, DesktopLauncher))
    ctx.slots.inject('conversation.chat.quota-error', () => ctx.slots.register({
      name: 'conversation.chat.quota-error', locale: 'dianzi', inject: () => ({ store }),
    }, QuotaErrorCard))
  } else ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'dianzi-account', locale: 'dianzi',
  }, Account))
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'contact',
    order: 100,
    label: () => ctx.locale.bind('dianzi')('contactUs'),
    locale: 'dianzi',
  }, ContactSettings))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: 'contact',
  }, ContactSectionIcon))
  ctx.slots.inject('conversation.input.model.label', () => ctx.slots.register(
    { name: 'conversation.input.model.label' },
    props => ModelLabel({ ...props, resolveText: text => ctx.locale.resolveText(text) }),
  ))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark' }, BrandMark))
  ctx.slots.inject('conversation.hero.headline', () => ctx.slots.register({
    name: 'conversation.hero.headline', id: 'dianzi-heading', locale: 'dianzi',
  }, HomeHeading))
  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
    name: 'conversation.hero.frame', id: 'dianzi-home',
  }, HomeFrame))
}
