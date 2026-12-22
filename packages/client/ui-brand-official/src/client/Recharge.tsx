/** Gateway payment channels with an automatic quote and direct checkout. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { platform, type Member, type PaymentMethod, type RechargePlans } from './platform.ts'
import panel from './AccountSettings.module.css'
import css from './Brand.module.css'

type Order = { stage: 'ready' | 'paying' | 'unknown' | 'opened' }

const TERMS_URL = platform + '/user-agreement.html'

const PAYMENT_BADGES: readonly { id: string; label?: string; icon: ReactNode }[] = [
  {
    id: 'bankCard',
    icon: (
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <rect x="1.5" y="3.2" width="13" height="9.6" rx="1.8" />
        <path d="M1.5 6.4h13M4.2 9.8h2.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'applePay',
    label: 'Apple Pay',
    icon: (
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
        <path d="M10.7 3.9c.5-.6.8-1.4.7-2.2-.7 0-1.6.5-2.1 1.1-.4.5-.8 1.3-.7 2.1.8.1 1.6-.4 2.1-1Zm1.8 7.5c-.3.7-.6 1.3-1.1 1.9-.6.8-1.2 1.6-2.1 1.6-.9 0-1.1-.5-2.2-.5-1 0-1.3.5-2.2.5-.9 0-1.5-.8-2.1-1.6-1.4-2-2.2-5.1-.9-7.2.6-1 1.7-1.6 2.8-1.6.9 0 1.7.6 2.2.6.5 0 1.5-.7 2.6-.6.4 0 1.7.2 2.5 1.3-.1.1-1.5.9-1.5 2.6 0 2 1.8 2.7 1.8 2.8 0 .1-.1.2-.2.2Z" />
      </svg>
    ),
  },
  {
    id: 'googlePay',
    label: 'Google Pay',
    icon: (
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
        <path d="M8.1 7.1v2.1h3.5c-.2 1.1-1.2 2.8-3.5 2.8-2.1 0-3.8-1.7-3.8-3.9s1.7-3.9 3.8-3.9c1.2 0 2 .5 2.5 1l1.6-1.6C11.2 2.6 9.8 2 8.1 2 4.7 2 2 4.7 2 8.1s2.7 6.1 6.1 6.1c3.5 0 5.9-2.5 5.9-6 0-.4 0-.7-.1-1.1H8.1Z" />
      </svg>
    ),
  },
  {
    id: 'alipay',
    label: 'Alipay',
    icon: (
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
        <path d="M3.2 2h9.6A1.2 1.2 0 0 1 14 3.2v9.6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.8V3.2A1.2 1.2 0 0 1 3.2 2Zm4.3 2.3v1.1H4.8v.9h2.7v1H5.2v.8h4.2c-.3.7-.7 1.3-1.2 1.8-.9-.4-1.8-.6-2.5-.6-1 0-1.7.5-1.7 1.3s.7 1.3 1.7 1.3c1 0 2-.5 2.9-1.2 1.1.4 2.4.9 3.6 1.5l.5-1.1c-1.1-.4-2.1-.8-3.2-1.2.6-.7 1.1-1.6 1.4-2.6h.5v-.8H8.6v-1h2.7v-.9H8.6V4.3H7.5Zm-1.8 6.8c-.5 0-.8-.2-.8-.5s.3-.6.9-.6c.6 0 1.2.2 1.8.4-.6.5-1.3.7-1.9.7Z" />
      </svg>
    ),
  },
  {
    id: 'wechatPay',
    label: 'WeChat Pay',
    icon: (
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
        <path d="M6.4 2.6c-2.6 0-4.7 1.7-4.7 3.9 0 1.2.7 2.3 1.8 3l-.4 1.4 1.6-.8c.5.1 1.1.2 1.7.2h.3c-.1-.3-.2-.7-.2-1.1 0-2 1.9-3.5 4.2-3.5h.4C10.7 3.9 8.7 2.6 6.4 2.6ZM4.8 5.2a.65.65 0 1 1 0 1.3.65.65 0 0 1 0-1.3Zm3.1 0a.65.65 0 1 1 0 1.3.65.65 0 0 1 0-1.3Zm2.8 1.4c-2.1 0-3.8 1.4-3.8 3.1s1.7 3.1 3.8 3.1c.5 0 .9-.1 1.4-.2l1.3.7-.3-1.2c.9-.6 1.4-1.4 1.4-2.4 0-1.7-1.7-3.1-3.8-3.1Zm-1.2 2a.55.55 0 1 1 0 1.1.55.55 0 0 1 0-1.1Zm2.5 0a.55.55 0 1 1 0 1.1.55.55 0 0 1 0-1.1Z" />
      </svg>
    ),
  },
]

/**
 * @param props - Verified platform account and localized controls.
 * @returns Amount selector, live payable quote and one pay action per enabled channel.
 */
export function Recharge({ member, t, settings = false }: { member: Member; settings?: boolean } & Pick<PropsLocale<'dianzi'>, 't'>) {
  const [plans, setPlans] = useState<RechargePlans | null | undefined>(() => member.loadedPlans ?? null)
  const [amount, setAmount] = useState('')
  const [order, setOrder] = useState<Order>({ stage: 'ready' })
  const [quote, setQuote] = useState<string | undefined>(undefined)
  const checkout = useRef<AbortController | null>(null)
  const memberRef = useRef(member)
  memberRef.current = member
  const requested = /^\d+$/.test(amount) && Number.isSafeInteger(Number(amount)) ? Number(amount) : 0
  const quoteType = plans?.methods[0]?.type
  const quoteMin = plans?.methods[0]?.min
  useEffect(() => {
    if (member.loadedPlans) {
      setPlans(member.loadedPlans)
      return
    }
    setPlans(null)
    let active = true
    void member.plans().then((value) => {
      if (active) setPlans(value)
    }, () => { if (active) setPlans(undefined) })
    return () => { active = false }
  }, [member])
  useEffect(() => {
    if (quoteType === undefined || quoteMin === undefined || requested < quoteMin) {
      setQuote(undefined)
      return
    }
    const controller = new AbortController()
    let active = true
    setQuote(undefined)
    const timer = setTimeout(() => {
      void memberRef.current.checkout(requested, 'amount', quoteType, controller.signal).then((value) => {
        if (active) setQuote(value)
      }, () => { if (active) setQuote(undefined) })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [quoteType, quoteMin, requested])
  useEffect(() => () => { checkout.current?.abort() }, [])
  if (plans === null) return <progress />
  if (!plans) return <span role="alert">{t('failed')}</span>
  const choose = (value: string) => {
    setAmount(value)
    setOrder({ stage: 'ready' })
  }
  const locked = order.stage === 'paying' || order.stage === 'unknown'
  const submit = async (method: PaymentMethod) => {
    if (requested < 1 || requested < method.min || locked || order.stage === 'opened' || checkout.current) return
    const controller = new AbortController()
    checkout.current = controller
    setOrder({ stage: 'paying' })
    try {
      const link = await member.checkout(requested, 'pay', method.type, controller.signal).catch(() => undefined)
      if (controller.signal.aborted) return
      if (!link) {
        setOrder({ stage: 'unknown' })
        return
      }
      window.open(link, '_blank', 'noopener,noreferrer')
      setOrder({ stage: 'opened' })
    } finally {
      checkout.current = null
    }
  }
  return (
    <div className={settings ? panel.form : css.plans}>
      {!settings && <strong>{t('balance')} · {member.balance}</strong>}
      <div className={settings ? panel.presets : css.options}>
        {plans.amounts.map(value => (
          <button key={value} disabled={locked} className={settings ? undefined : css.option} aria-pressed={String(value) === amount}
            onClick={() => { choose(String(value)) }}>{settings && member.dollars
              ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : value}</button>
        ))}
      </div>
      <div className={settings ? panel.fields : css.fields}>
        <label>{settings ? t(member.dollars ? 'usdAmount' : 'custom') : t('custom') + ' ≥ ' + plans.min}
          <input className={settings ? undefined : css.option} placeholder={'≥ ' + plans.min} disabled={locked} inputMode="numeric" value={amount}
            onChange={(event) => { choose(event.target.value) }} />
        </label>
        <div className={settings ? panel.payable : css.payable}>
          <span>{t('payable')}</span>
          <strong>{quote === undefined ? '—' : t('currency') + ' ' + quote}</strong>
        </div>
      </div>
      {settings && <small>{t('minimum')} {plans.min} · {t('quotaValidity')}</small>}
      {!settings && <small>{t('quotaValidity')}</small>}
      {order.stage === 'unknown' && <span role="alert">{t('unknown')}</span>}
      {order.stage === 'opened' && <span role="status">{t('opened')}</span>}
      {order.stage !== 'unknown' && (
        <div className={settings ? panel.methods : css.methods}>
          {plans.methods.map(method => (
            <button key={method.type} className={settings ? panel.submit : css.primary}
              disabled={locked || order.stage === 'opened' || requested < 1 || requested < method.min}
              onClick={() => { void submit(method) }}>
              {method.type === 'airwallex' ? t('airwallex') : method.name} {t('payNow')}
            </button>
          ))}
        </div>
      )}
      {order.stage === 'paying' && <progress />}
      <div className={panel.paymentSupport}>
        <small>{t('supportedPayments')}</small>
        <div className={panel.paymentBadges}>
          {PAYMENT_BADGES.map(badge => (
            <span key={badge.id} className={panel.paymentBadge}>
              {badge.icon}
              <span>{badge.label ?? t('bankCard')}</span>
            </span>
          ))}
        </div>
      </div>
      <small className={panel.terms}>
        {t('termsNotice').split('{terms}').map((segment, index) => (
          index === 0 ? segment : (
            <span key={index}>
              <a className={panel.termsLink} href={TERMS_URL} target="_blank" rel="noopener noreferrer">
                {t('termsOfService')}
              </a>
              {segment}
            </span>
          )
        ))}
      </small>
    </div>
  )
}
