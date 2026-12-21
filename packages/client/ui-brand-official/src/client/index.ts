/** Dianzi sidebar, account and home contributions. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Account, BrandMark, BrandName, HomeFrame, HomeHeading } from './Brand.tsx'
import { AccountSettings, DesktopLauncher, desktopAccount } from './AccountSettings.tsx'
import { dictionaries } from './locales.ts'

/** Client services used by the brand contributions. */
export const inject = ['slots', 'locale']

/**
 * Register each contribution for the lifetime of its declaring surface.
 * @param ctx - Client root context.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('dianzi', dictionaries), 'Dianzi dictionaries')
  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({ name: 'sidebar.brand.mark' }, BrandMark))
  ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({ name: 'sidebar.brand.name', locale: 'dianzi' }, BrandName))
  if (window.dianziAccount) {
    const store = desktopAccount(window.dianziAccount)
    const t = ctx.locale.bind('dianzi')
    ctx.effect(store.start, 'Dianzi desktop session')
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: 'account', order: -10, label: () => t('account'),
      locale: 'dianzi', inject: () => ({ store }),
    }, AccountSettings))
    ctx.slots.inject('settings.launcher', () => ctx.slots.register({
      name: 'settings.launcher', locale: 'dianzi', inject: () => ({ store }),
    }, DesktopLauncher))
  } else ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'dianzi-account', locale: 'dianzi',
  }, Account))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark' }, BrandMark))
  ctx.slots.inject('conversation.hero.headline', () => ctx.slots.register({
    name: 'conversation.hero.headline', id: 'dianzi-heading', locale: 'dianzi',
  }, HomeHeading))
  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
    name: 'conversation.hero.frame', id: 'dianzi-home',
  }, HomeFrame))
}
