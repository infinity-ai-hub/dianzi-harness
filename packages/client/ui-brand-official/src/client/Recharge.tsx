/** Gateway payment channels with an automatic quote and direct checkout. */
import { useEffect, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Member, PaymentMethod, RechargePlans } from './platform.ts'
import panel from './AccountSettings.module.css'
import css from './Brand.module.css'

type Order = { stage: 'ready' | 'paying' | 'unknown' | 'opened' }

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
      {settings && <small>{t('minimum')} {plans.min}</small>}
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
    </div>
  )
}
