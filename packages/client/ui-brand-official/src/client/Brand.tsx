/** Dianzi artwork and account surfaces. Passwords stay on the platform origin. */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { IconUserOutlineRegular, Menu, MenuItemButton, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HeroFrameOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ModelLabelOwner } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { SidebarBrandMarkOwnerProps, SidebarFooterActionOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import logo from './assets/dianzi.svg'
import css from './Brand.module.css'
import { platform, restore, type Member } from './platform.ts'
import { Recharge } from './Recharge.tsx'
import bolt from './assets/bolt.svg'

type Copy = PropsLocale<'dianzi'>

/**
 * @param props - Size supplied by the sidebar or home.
 * @returns Decorative logo.
 */
export function BrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <img src={logo} width={size} height={size} alt="" />
}

/**
 * @param props - Brand dictionary.
 * @returns Sidebar wordmark.
 */
export function BrandName({ t }: Copy) {
  return <strong className={css.name}>{t('name')}</strong>
}

/**
 * @param props - Brand dictionary.
 * @returns New conversation heading.
 */
export function HomeHeading({ t }: Copy) {
  return <span>{t('heading')}</span>
}

/**
 * Render catalog price badges only inside the selectable model list, keeping
 * the composer trigger and root-menu current value compact.
 * @param props - Model label owner props plus the active locale text resolver.
 * @returns Model name with an optional trailing price badge in list options.
 */
export function ModelLabel({
  model,
  placement,
  resolveText,
}: ModelLabelOwner & { resolveText: (text: NonNullable<ModelLabelOwner['model']['badge']>['text']) => string }) {
  if (placement !== 'option' || model.badge === undefined) {
    return <>{model.name}</>
  }
  return (
    <span className={css.modelLabel}>
      <span className={css.modelLabelText}>{model.name}</span>
      {' '}
      <Tag className={css.modelBadge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag>
    </span>
  )
}

/**
 * @param props - Current home visibility and conversation content.
 * @returns Subtle tint behind the blank draft only.
 */
export function HomeFrame({ hero, children }: HeroFrameOwnerProps & { children: ReactNode }) {
  return <>{hero && <div className={css.wash} data-dianzi-home="" aria-hidden="true" />}{children}</>
}

const pages = {
  login: platform + '/sign-in',
  register: platform + '/sign-up',
  wallet: platform + '/wallet',
  profile: platform + '/profile',
  usage: platform + '/usage-logs',
}

type Page = keyof typeof pages

/**
 * @param props - Sidebar geometry and localized controls.
 * @returns Account summary, hover menu and the selected account page.
 */
export function Account({ wide, t }: SidebarFooterActionOwnerProps & Copy) {
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState<Page>()
  const [open, setOpen] = useState<'hover' | 'click'>()
  const [account, setAccount] = useState<Awaited<ReturnType<typeof restore>>>('anonymous')
  const [revision, refresh] = useState(0)
  const [loggingOut, setLoggingOut] = useState<Member>()
  const [logoutFailed, setLogoutFailed] = useState(false)
  const member = typeof account === 'object' ? account : undefined
  const reviewing = !!member && page !== undefined
  useEffect(() => {
    if (!window.dianziAccount && (location.protocol !== 'https:' || !location.hostname.endsWith('.dianzikaigong.com'))) return
    if (busy || reviewing) return
    const controller = new AbortController()
    const { signal } = controller
    if (loggingOut) {
      const finish = (ok: boolean) => {
        if (signal.aborted) return
        if (ok) setAccount('anonymous')
        setLogoutFailed(!ok)
        setLoggingOut(undefined)
      }
      void loggingOut.logout(signal).then(finish, () => { finish(false) })
    } else {
      void restore(signal).then((value) => {
        if (!signal.aborted) setAccount(value)
      }, () => { if (!signal.aborted) setAccount('unavailable') })
      window.addEventListener('focus', () => { refresh(value => value + 1) }, { signal })
    }
    return () => { controller.abort() }
  }, [revision, page, loggingOut, busy, reviewing])

  const authenticate = async (action: 'login' | 'register') => {
    if (!window.dianziAccount) {
      window.open(pages[action], '_blank', 'noopener,noreferrer')
      return
    }
    setBusy(true)
    try {
      if (await window.dianziAccount(action)) {
        if (page === 'login' || page === 'register') setPage(undefined)
        refresh(value => value + 1)
      }
    } catch {
      setAccount('unavailable')
    } finally {
      setBusy(false)
    }
  }
  const closeMenu = useCallback(() => { setOpen(undefined) }, [])
  const closePage = useCallback(() => { setPage(undefined) }, [])
  const retry = useCallback(() => { refresh(value => value + 1) }, [])
  const logout = useCallback(() => {
    closeMenu()
    setLoggingOut(member)
  }, [member, closeMenu])
  const actions = useMemo(() => {
    const select = (next: Page) => () => {
      closeMenu()
      setPage(next)
    }
    return {
      login: select('login'), register: select('register'), profile: select('profile'),
      wallet: select('wallet'), usage: select('usage'),
    }
  }, [closeMenu])
  const label = member?.name ?? [t('login'), t('register')].join(' / ')
  const entry = (id: Page, icon: string | undefined) => (
    <MenuItemButton icon={<span className={icon} />} onSelect={actions[id]}>{t(id)}</MenuItemButton>
  )
  return (
    <>
      <Menu open={open !== undefined} portal side="right" align="end" closeOnPointerLeave={open === 'hover'}
        autoFocus={open === 'click'} className={css.anchor ?? ''} listClassName={css.popup ?? ''} onClose={closeMenu}
        anchor={(
          <button className={css.account} data-wide={wide} aria-label={label + ' · ' + t('balance')}
            aria-haspopup="menu" aria-expanded={open !== undefined} disabled={loggingOut !== undefined}
            onPointerEnter={(event) => { if (event.pointerType === 'mouse' && !page && !open) setOpen('hover') }}
            onClick={() => { setOpen(open === 'click' ? undefined : 'click') }}>
            <span className={css.identity}>
              <span className={css.avatar}><IconUserOutlineRegular size={18} /></span>
              {wide && <span className={css.caption}><strong>{label}</strong><span className={css.amount}>{t('balance')} <img src={bolt} width={12} alt="" />{member?.balance ?? '—'}</span></span>}
            </span>
            {wide && logoutFailed && <span role="alert">{t('failed')}</span>}
          </button>
        )}>
        {member ? entry('profile', css.profile) : <>{entry('login', css.login)}{entry('register', css.profile)}</>}
        <div className={css.rule} />
        {entry('wallet', css.recharge)}
        {entry('usage', css.details)}
        {member && <MenuItemButton icon={<span className={css.logout} />} onSelect={logout}>{t('logout')}</MenuItemButton>}
        {account === 'unavailable' && <MenuItemButton onSelect={retry}>{t('retry')}</MenuItemButton>}
      </Menu>
      {page && (
        <Modal open title={t(page)} closeLabel={t('close')} onClose={closePage}
          className={css.dialog ?? ''} contentClassName={css.content ?? ''}
          footer={<a className={css.external} href={pages[page]} target="_blank" rel="noopener noreferrer">{t('browser')}</a>}>
          {member ? (
            page === 'wallet' ? <Recharge member={member} t={t} />
              : page === 'usage' ? <Usage member={member} t={t} />
                : <div className={css.intro}><img src={logo} width={40} alt="" />
                  <strong>{member.name}</strong><span>{member.email}</span>
                  <span>{t('balance')} · {member.balance}</span>
                </div>
          ) : (
            <div className={css.intro}>
              <img src={logo} width={44} alt="" />
              <strong>{t('name')}</strong>
              <span>{t('access')}</span>
              {account === 'unavailable' && <span role="alert">{t('failed')}</span>}
              <div className={css.actions}>
                {(['login', 'register'] as const).map(action => (
                  <button key={action} disabled={busy} className={action === (page === 'register' ? 'register' : 'login') ? css.primary : css.option}
                    onClick={() => { void authenticate(action) }}>{t(action)}</button>
                ))}
              </div>
              {busy && <progress />}
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

/**
 * @param props - Current account and locale.
 * @returns Recent charges in the account view.
 */
export function Usage({ member, t }: { member: Member } & Pick<Copy, 't'>) {
  const [rows, setRows] = useState<Awaited<ReturnType<Member['usage']>> | null>(null)
  useEffect(() => {
    const load = new AbortController()
    void member.usage(load.signal).then((value) => {
      if (!load.signal.aborted) setRows(value)
    }, () => { if (!load.signal.aborted) setRows(undefined) })
    return () => { load.abort() }
  }, [member])
  if (rows === null) return <progress />
  if (!rows) return <span role="alert">{t('failed')}</span>
  if (!rows.length) return <span>{t('empty')}</span>
  return <div>{rows.map(({ model, date, cost }, index) => (
    <div className={css.record} key={index}><span>{model}<small>{date}</small></span><strong>−{cost}</strong></div>
  ))}</div>
}
