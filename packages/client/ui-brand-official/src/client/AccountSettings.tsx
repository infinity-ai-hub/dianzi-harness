/** Desktop account state survives settings navigation and starts model sync at launch. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { platform, restore, type Member } from './platform.ts'
import { BrandMark, Usage } from './Brand.tsx'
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
  let state: State = { busy: false, failed: false, model: 'sync' }
  const listeners = new Set<() => void>()
  const controller = new AbortController()
  const { signal } = controller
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
  async function run(action: 'login' | 'register' | 'logout' | 'refresh') {
    if (state.busy || signal.aborted) return
    update({ busy: true, failed: false })
    try {
      if (action === 'logout') {
        if (await state.member?.logout(signal)) update({ member: undefined, model: 'sync' })
        else update({ failed: true })
        return
      }
      if (action !== 'refresh' && !await bridge(action)) return
      const result = await restore(signal)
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
  const refresh = () => { void run('refresh') }
  return {
    run, sync, refresh,
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start() {
      refresh()
      window.addEventListener('focus', refresh, { signal })
      return () => { controller.abort() }
    },
  }
}

function Orders({ member, t }: { member: Member } & Copy) {
  const [rows, setRows] = useState<Awaited<ReturnType<Member['orders']>> | null>(null)
  useEffect(() => {
    const load = new AbortController()
    void member.orders(load.signal).catch(() => undefined).then((value) => {
      if (!load.signal.aborted) setRows(value)
    })
    return () => { load.abort() }
  }, [member])
  if (rows === null) return <progress />
  if (!rows) return <span role="alert">{t('failed')}</span>
  if (!rows.length) return <small>{t('noOrders')}</small>
  return <div>{rows.map(row => <div key={row.id} className={css.row}>
    <div>{row.id}<small>{row.date}</small></div>
    <span>{row.price} · {row.status === 'success' || row.status === 'pending' || row.status === 'failed'
      ? t(row.status === 'failed' ? 'paymentFailed' : row.status) : row.status}</span>
  </div>)}</div>
}

/**
 * @param props Desktop operations, navigation and localized controls.
 * @returns Account overview, checkout, history and model access.
 */
export function AccountSettings(
  { store, selectSection, t }: SettingsSectionOwnerProps & Copy & { store: ReturnType<typeof desktopAccount> },
) {
  const { busy, failed, member, model } = useSyncExternalStore(store.subscribe, store.read)
  const [history, setHistory] = useState<'orders' | 'usage'>()
  return <section className={css.section}>
    <h2>{t('account')}</h2>
    {failed && <div role="alert">{t('failed')} <button onClick={store.refresh}>{t('retry')}</button></div>}
    {member ? <>
      <div className={css.card}>
        <div className={css.row}>
          <div className={css.identity}>
            <span className={css.initial}>{Array.from(member.name)[0]?.toUpperCase()}</span>
            <div><strong>{member.name}</strong><small>{platform}</small></div>
          </div>
          <button className={css.link} disabled={busy} onClick={() => { setHistory(undefined); void store.run('logout') }}>{t('disconnect')}</button>
        </div>
        <div className={css.row}>
          <div>
            <span className={css.label}>{t(member.dollars ? 'usdBalance' : 'balance')}</span>
            <div className={css.value}>{member.dollars ?? member.balance}</div>
            <small>{t('credits')} {member.quota.toLocaleString()}</small>
          </div>
          <button disabled={busy} onClick={store.refresh}>{t('refresh')}</button>
        </div>
      </div>
      <div className={css.card}>
        <div className={css.row}>
          <strong>{t('topup')}</strong>
          <button className={css.link} aria-expanded={history === 'orders'}
            onClick={() => { setHistory(history === 'orders' ? undefined : 'orders') }}>{t('orders')}</button>
        </div>
        {history === 'orders' && <Orders member={member} t={t} />}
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
      {history === 'usage' && <div className={css.card}><Usage member={member} t={t} /></div>}
    </> : <div className={css.card}>
      <div className={css.identity}><BrandMark size={36} /><div><strong>{t('name')}</strong><small>{t('access')}</small></div></div>
      <div className={css.identity}>{(['login', 'register'] as const).map(action =>
        <button key={action} disabled={busy} onClick={() => { void store.run(action) }}>{t(action)}</button>)}</div>
    </div>}
    <div className={css.row}>
      {member && <button className={css.link} aria-expanded={history === 'usage'}
        onClick={() => { setHistory(history === 'usage' ? undefined : 'usage') }}>{t('usage')}</button>}
      {selectSection && <button className={css.link} onClick={() => { selectSection('models') }}>{t('ownApi')}</button>}
    </div>
  </section>
}
