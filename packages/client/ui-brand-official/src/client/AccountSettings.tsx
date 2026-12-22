/** Desktop account state survives settings navigation and starts model sync at launch. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import {
  Button, IconCheckOutlineRegular, IconCopyOutlineRegular, IconRefreshOutlineRegular, IconSettingsOutlineRegular,
  IconUserOutlineRegular, Modal, useClipboardCopy,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ComposerBarOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SettingsLauncherOwnerProps, SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { restore, type AccountCache, type Member } from './platform.ts'
import { BrandMark } from './Brand.tsx'
import { Recharge } from './Recharge.tsx'
import css from './AccountSettings.module.css'

type Copy = Pick<PropsLocale<'dianzi'>, 't'>
type State = {
  initialized: boolean
  member?: Member | undefined
  busy: boolean
  refreshing: boolean
  refreshed: boolean
  authPending: 'login' | 'register' | undefined
  failed: boolean
  model: 'sync' | 'syncing' | 'syncFailed' | number
}

/**
 * @param bridge Main-frame account commands.
 * @returns A root-scoped account store and its lifetime hooks.
 */
export function desktopAccount(bridge: NonNullable<Window['dianziAccount']>) {
  const refreshIntervalMs = 60_000
  let state: State = {
    initialized: false, busy: false, refreshing: false, refreshed: false,
    authPending: undefined, failed: false, model: 'sync',
  }
  const cache: AccountCache = {}
  const listeners = new Set<() => void>()
  const controller = new AbortController()
  const { signal } = controller
  let lastLoadedAt = 0
  let refreshing = false
  let refreshedTimer: ReturnType<typeof setTimeout> | undefined
  let openSettingsRef: ((sectionId?: string) => void) | undefined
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
  async function load(reportFailure: boolean, manual = false) {
    if (refreshing || state.busy || signal.aborted) return
    refreshing = true
    lastLoadedAt = Date.now()
    if (manual) {
      if (refreshedTimer !== undefined) {
        clearTimeout(refreshedTimer)
        refreshedTimer = undefined
      }
      update({ refreshing: true, refreshed: false })
    }
    try {
      const result = await restore(signal, cache)
      if (signal.aborted) return
      if (result === 'unavailable') {
        update({ initialized: true, ...(reportFailure ? { failed: true } : {}) })
      } else if (result === 'anonymous') {
        update({ initialized: true, member: undefined, model: 'sync', failed: false })
      } else {
        const changed = result.id !== state.member?.id
        update({ initialized: true, member: result, failed: false, ...(manual ? { refreshed: true } : {}) })
        if (manual) {
          refreshedTimer = setTimeout(() => {
            refreshedTimer = undefined
            update({ refreshed: false })
          }, 1800)
        }
        if (changed) {
          update({ model: 'sync' })
          void sync()
        }
      }
    } catch {
      update({ initialized: true, ...(reportFailure ? { failed: true } : {}) })
    } finally {
      refreshing = false
      if (manual) update({ refreshing: false })
    }
  }
  async function run(action: 'login' | 'register' | 'logout') {
    if (state.busy || signal.aborted) return
    update({ busy: true, authPending: action === 'logout' ? undefined : action, failed: false })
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
      if (result === 'unavailable') update({ initialized: true, failed: true })
      else if (result === 'anonymous') update({ initialized: true, member: undefined, model: 'sync' })
      else {
        const changed = result.id !== state.member?.id
        update({ initialized: true, member: result })
        if (changed) {
          update({ model: 'sync' })
          void sync()
        }
      }
    } catch {
      update({ failed: true })
    } finally {
      update({ busy: false, authPending: undefined })
    }
  }
  const cancelAuth = () => {
    if (!state.authPending || signal.aborted) return
    void bridge('cancelAuth').catch(() => false)
  }
  const reopenAuth = () => {
    if (!state.authPending || signal.aborted) return
    void bridge('reopenAuth').catch(() => false)
  }
  const authUrl = async (): Promise<string | undefined> => {
    if (!state.authPending || signal.aborted) return
    const value = await bridge('authUrl').catch(() => undefined)
    return typeof value === 'string' && value ? value : undefined
  }
  const refresh = () => { void load(true, true) }
  const refreshOnFocus = () => {
    if (Date.now() - lastLoadedAt < refreshIntervalMs) return
    void load(false)
  }
  const bindSettings = (open: (sectionId?: string) => void) => {
    openSettingsRef = open
    return () => {
      if (openSettingsRef === open) openSettingsRef = undefined
    }
  }
  const openTopUp = () => {
    openSettingsRef?.('account')
  }
  return {
    run, sync, refresh, cancelAuth, reopenAuth, authUrl, bindSettings, openTopUp,
    read: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start: () => {
      void load(true)
      window.addEventListener('focus', refreshOnFocus, { signal })
      return () => {
        if (refreshedTimer !== undefined) {
          clearTimeout(refreshedTimer)
          refreshedTimer = undefined
        }
        if (state.authPending) void bridge('cancelAuth').catch(() => false)
        controller.abort()
      }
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
  const { busy, failed, member, model, refreshed, refreshing } = useSyncExternalStore(store.subscribe, store.read)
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
            <div className={css.balanceHeader}>
              <span className={css.label}>{t(member.dollars ? 'usdBalance' : 'balance')}</span>
              {refreshed && <span role="status" className={css.syncStatus}>
                <IconCheckOutlineRegular size={14} />
                {t('refreshed')}
              </span>}
            </div>
            <div className={css.value}>{member.dollars ?? member.balance}</div>
          </div>
          <button className={css.refreshBtn} disabled={busy || refreshing} onClick={store.refresh}>
            <IconRefreshOutlineRegular size={14} className={refreshing ? css.spinning : undefined} aria-hidden="true" />
            {t('refresh')}
          </button>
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
  const { authPending, busy, member } = useSyncExternalStore(store.subscribe, store.read)
  const [authLink, setAuthLink] = useState('')
  const { copied, onCopy } = useClipboardCopy(authLink)
  useEffect(() => store.bindSettings(openSettings), [store, openSettings])
  useEffect(() => {
    if (!authPending) {
      setAuthLink('')
      return
    }
    let active = true
    void store.authUrl().then((url) => {
      if (active && url) setAuthLink(url)
    })
    return () => { active = false }
  }, [authPending, store])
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
    <Modal
      open={authPending !== undefined}
      onClose={store.cancelAuth}
      title={t(authPending === 'register' ? 'authWaitingRegisterTitle' : 'authWaitingLoginTitle')}
      closeLabel={t('cancel')}
      description={t('authWaitingDescription')}
      footer={<>
        <Button variant="ghost" onClick={store.cancelAuth}>{t('cancel')}</Button>
        <Button variant="primary" onClick={store.reopenAuth}>{t('reopenBrowser')}</Button>
      </>}
    >
      <div className={css.authWaiting}>
        <div className={css.authStatus} role="status" aria-live="polite">
          <span className={css.authSpinner} aria-hidden="true" />
          <span>{t('authWaitingStatus')}</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!authLink}
          icon={copied ? <IconCheckOutlineRegular size={14} /> : <IconCopyOutlineRegular size={14} />}
          onClick={onCopy}
        >
          {t(copied ? 'authLinkCopied' : 'copyAuthLink')}
        </Button>
      </div>
    </Modal>
  </div>
}

/**
 * Composer replacement shown while the desktop user is signed out or awaiting initial model sync.
 * @param props - Composer variant, locale translator, and shared desktop account store.
 * @returns Card prompting sign-in or reporting model sync progress.
 */
export function DesktopComposerGate(
  { variant, store, t }: Pick<ComposerBarOwnerProps, 'variant'> & Copy & { store: ReturnType<typeof desktopAccount> },
) {
  const { busy, member, model } = useSyncExternalStore(store.subscribe, store.read)
  const onSignIn = useCallback(() => { void store.run('login') }, [store])
  const onRetrySync = useCallback(() => { void store.sync() }, [store])
  const syncing = member !== undefined && (model === 'sync' || model === 'syncing')
  const syncFailed = member !== undefined && model === 'syncFailed'
  const signInLabel = [t('login'), t('register')].join(' / ')
  return <div className={css.composerGate} data-variant={variant}>
    <div className={css.composerGateCard} role={syncing ? 'status' : undefined}>
      <div className={css.composerGateLead}>
        {syncing
          ? <span className={css.authSpinner} aria-hidden="true" />
          : <BrandMark size={32} />}
        <div className={css.composerGateText}>
          <strong>{syncing ? t('syncing') : syncFailed ? t('syncFailed') : t('composerLoginTitle')}</strong>
          {!syncing && !syncFailed && <small>{t('composerLoginDesc')}</small>}
        </div>
      </div>
      {!member && (
        <Button variant="primary" disabled={busy} onClick={onSignIn}>
          {signInLabel}
        </Button>
      )}
      {syncFailed && (
        <Button variant="primary" disabled={busy} onClick={onRetrySync}>
          {t('retry')}
        </Button>
      )}
    </div>
  </div>
}

/**
 * Friendly inline quota-exhausted notice with direct navigation to the account top-up page.
 * @param props - Locale translator and shared desktop account store.
 * @returns Balance warning row and top-up pill button.
 */
export function QuotaErrorCard(
  { store, t }: Copy & { store: ReturnType<typeof desktopAccount> },
) {
  const onTopUp = useCallback(() => { store.openTopUp() }, [store])
  return (
    <div className={css.quotaCard} role="status">
      <div className={css.quotaLead}>
        <svg className={css.quotaAlertIcon} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
          <line x1="12" x2="12" y1="8" y2="12" />
          <line x1="12" x2="12.01" y1="16" y2="16" />
        </svg>
        <span>{t('quotaInsufficient')}</span>
      </div>
      <button type="button" className={css.quotaTopUpBtn} onClick={onTopUp}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path d="M9.3 1.5 3.6 8.8h4.1l-1 5.7 5.7-7.3H8.3l1-5.7Z" />
        </svg>
        <span>{t('topup')}</span>
      </button>
    </div>
  )
}
