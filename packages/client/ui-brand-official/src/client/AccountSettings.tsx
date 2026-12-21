/** Desktop account state survives settings navigation and starts model sync at launch. */
import { useSyncExternalStore } from 'react'
import { IconCheckOutlineRegular, IconSettingsOutlineRegular, IconUserOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsLauncherOwnerProps, SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { restore, type AccountCache, type Member } from './platform.ts'
import { BrandMark } from './Brand.tsx'
import { Recharge } from './Recharge.tsx'
import css from './AccountSettings.module.css'

type Copy = Pick<PropsLocale<'dianzi'>, 't'>
type State = {
  member?: Member | undefined
  busy: boolean
  failed: boolean
  model: 'sync' | 'syncing' | 'syncFailed' | number
}

/**
 * @param bridge Main-frame account commands.
 * @returns A root-scoped account store and its lifetime hooks.
 */
export function desktopAccount(bridge: NonNullable<Window['dianziAccount']>) {
  const refreshIntervalMs = 60_000
  let state: State = { busy: false, failed: false, model: 'sync' }
  const cache: AccountCache = {}
  const listeners = new Set<() => void>()
  const controller = new AbortController()
  const { signal } = controller
  let lastLoadedAt = 0
  let refreshing = false
  function update(change: Partial<State>) {
    if (signal.aborted) return
    state = { ...state, ...change }
    for (const notify of listeners) notify()
  }
  async function sync() {
    const id = state.member?.id
    if (id === undefined || state.model === 'syncing') return
    update({ model: 'syncing' })
    const count = await bridge('models').catch(() => false)
    if (state.member?.id === id) {
      update({ model: typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 'syncFailed' })
    }
  }
  async function load(reportFailure: boolean) {
    if (refreshing || state.busy || signal.aborted) return
    refreshing = true
    lastLoadedAt = Date.now()
    try {
      const result = await restore(signal, cache)
      if (signal.aborted) return
      if (result === 'unavailable') {
        if (reportFailure) update({ failed: true })
      } else if (result === 'anonymous') {
        update({ member: undefined, model: 'sync', failed: false })
      } else {
        const changed = result.id !== state.member?.id
        update({ member: result, failed: false })
        if (changed) {
          update({ model: 'sync' })
          void sync()
        }
      }
    } catch {
      if (reportFailure) update({ failed: true })
    } finally {
      refreshing = false
    }
  }
  async function run(action: 'login' | 'register' | 'logout') {
    if (state.busy || signal.aborted) return
    update({ busy: true, failed: false })
    try {
      if (action === 'logout') {
        if (await state.member?.logout(signal)) {
          cache.userId = undefined
          cache.plans = undefined
          cache.plansRequest = undefined
          update({ member: undefined, model: 'sync' })
        } else update({ failed: true })
        return
      }
      if (!await bridge(action)) return
      const result = await restore(signal, cache)
      if (signal.aborted) return
      if (result === 'unavailable') update({ failed: true })
      else if (result === 'anonymous') update({ member: undefined, model: 'sync' })
      else {
        const changed = result.id !== state.member?.id
        update({ member: result })
        if (changed) {
          update({ model: 'sync' })
          void sync()
        }
      }
    } catch {
      update({ failed: true })
    } finally {
      update({ busy: false })
    }
  }
  const refresh = () => { void load(true) }
  const refreshOnFocus = () => {
    if (Date.now() - lastLoadedAt < refreshIntervalMs) return
    void load(false)
  }
  return {
    run, sync, refresh,
    read: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start: () => {
      refresh()
      window.addEventListener('focus', refreshOnFocus, { signal })
      return () => { controller.abort() }
    },
  }
}

/**
 * @param props Desktop operations, navigation and localized controls.
 * @returns Account overview, checkout and model access.
 */
export function AccountSettings(
  { store, t }: SettingsSectionOwnerProps & Copy & { store: ReturnType<typeof desktopAccount> },
) {
  const { busy, failed, member, model } = useSyncExternalStore(store.subscribe, store.read)
  return <section className={css.section}>
    <h2>{t('account')}</h2>
    {failed && <div role="alert">{t('failed')} <button onClick={store.refresh}>{t('retry')}</button></div>}
    {member ? <>
      <div className={css.card}>
        <div className={css.row}>
          <div className={css.identity}>
            <span className={css.initial}>{Array.from(member.name)[0]?.toUpperCase()}</span>
            <div><strong>{member.name}</strong>{member.email && <small>{member.email}</small>}</div>
          </div>
          <button className={css.link} disabled={busy} onClick={() => { void store.run('logout') }}>{t('logout')}</button>
        </div>
        <div className={css.row}>
          <div>
            <span className={css.label}>{t(member.dollars ? 'usdBalance' : 'balance')}</span>
            <div className={css.value}>{member.dollars ?? member.balance}</div>
          </div>
          <button disabled={busy} onClick={store.refresh}>{t('refresh')}</button>
        </div>
      </div>
      <div className={css.card}>
        <div className={css.row}>
          <strong>{t('topup')}</strong>
        </div>
        <Recharge key={member.id} member={member} t={t} settings />
      </div>
      <div className={css.card}>
        <div className={css.row}>
          <div className={css.modelTitle}>
            <strong>{t('models')}</strong>
            <span role="status" aria-atomic="true" className={css.syncStatus}>
              {typeof model === 'number' && <>
                <IconCheckOutlineRegular size={16} />
                {t('synced').replace('{count}', model.toLocaleString())}
              </>}
            </span>
          </div>
          <button disabled={busy || model === 'syncing'} onClick={() => { void store.sync() }}>
            {t(typeof model === 'number' ? 'sync' : model)}
          </button>
        </div>
        <small>{t('modelHint')}</small>
      </div>
    </> : <div className={css.card}>
      <div className={css.identity}><BrandMark size={36} /><div><strong>{t('name')}</strong><small>{t('access')}</small></div></div>
      <div className={css.identity}>{(['login', 'register'] as const).map(action =>
        <button key={action} disabled={busy} onClick={() => { void store.run(action) }}>{t(action)}</button>)}</div>
    </div>}
  </section>
}

/**
 * Sidebar-bottom account and settings launcher for Dianzi Desktop.
 * @param props - Launcher geometry, settings opener, locale translator, and shared desktop account store.
 * @returns Compact account status trigger with direct settings access.
 */
export function DesktopLauncher(
  { wide, settingsOpen, openSettings, store, t }: SettingsLauncherOwnerProps & Copy & { store: ReturnType<typeof desktopAccount> },
) {
  const { busy, member } = useSyncExternalStore(store.subscribe, store.read)
  const label = member?.name ?? [t('login'), t('register')].join(' / ')
  const subtitle = member ? (member.dollars ?? `${t('balance')} ${member.balance}`) : t('account')
  return <div className={css.launcher} data-wide={wide}>
    <button
      type="button"
      className={css.launcherBtn}
      disabled={busy}
      aria-label={member ? `${label} · ${subtitle}` : label}
      onClick={() => {
        if (member) openSettings('account')
        else void store.run('login')
      }}
    >
      <span className={css.launcherAvatar}>
        {member ? Array.from(member.name)[0]?.toUpperCase() : <IconUserOutlineRegular size={16} />}
      </span>
      {wide && <span className={css.launcherInfo}>
        <strong>{label}</strong>
        <span className={css.launcherBalance}>{subtitle}</span>
      </span>}
    </button>
    {wide && <button
      type="button"
      className={css.launcherGear}
      aria-label={t('account')}
      aria-expanded={settingsOpen}
      onClick={() => { openSettings() }}
    >
      <IconSettingsOutlineRegular size={16} />
    </button>}
  </div>
}
