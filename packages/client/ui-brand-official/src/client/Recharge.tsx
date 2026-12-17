/** Server-quoted credits and explicit order confirmation. */
import { useEffect, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Member } from './platform.ts'
import panel from './AccountSettings.module.css'
import css from './Brand.module.css'

type Order = { stage: 'ready' | 'quoting' | 'failed' | 'unknown' }
  | { stage: 'quoted' | 'ordering'; price: string }
  | { stage: 'payment'; link: string }

/**
 * @param props - Verified platform account and localized controls.
 * @returns Credit selector with the platform's minimum and a hosted payment link.
 */
export function Recharge({ member, t, settings = false }: { member: Member; settings?: boolean } & Pick<PropsLocale<'dianzi'>, 't'>) {
  const [plans, setPlans] = useState<Awaited<ReturnType<Member['plans']>> | null>(null)
  const [amount, setAmount] = useState('')
  const [order, setOrder] = useState<Order>({ stage: 'ready' })
  const checkout = useRef<AbortController | null>(null)
  useEffect(() => {
    const load = new AbortController()
    void member.plans(load.signal).then((value) => {
      if (!load.signal.aborted) setPlans(value)
    }, () => { if (!load.signal.aborted) setPlans(undefined) })
    return () => { load.abort() }
  }, [member])
  useEffect(() => () => { checkout.current?.abort() }, [])
  if (plans === null) return <progress />
  if (!plans) return <span role="alert">{t('failed')}</span>
  const choose = (value: string) => {
    setAmount(value)
    setOrder({ stage: 'ready' })
  }
  const valid = /^\d+$/.test(amount) && Number.isSafeInteger(Number(amount)) && Number(amount) >= plans.min
  const locked = order.stage !== 'ready' && order.stage !== 'quoted' && order.stage !== 'failed'
  const submit = async () => {
    if (!valid || locked || checkout.current) return
    const controller = new AbortController()
    checkout.current = controller
    const pay = order.stage === 'quoted'
    setOrder(pay ? { stage: 'ordering', price: order.price } : { stage: 'quoting' })
    const value = await member.checkout(Number(amount), pay ? 'pay' : 'amount', controller.signal).catch(() => undefined)
    checkout.current = null
    if (controller.signal.aborted) return
    if (!value) setOrder({ stage: pay ? 'unknown' : 'failed' })
    else setOrder(pay ? { stage: 'payment', link: value } : { stage: 'quoted', price: value })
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
      <div className={settings ? panel.fields : undefined}>
        <label>{settings ? t(member.dollars ? 'usdAmount' : 'custom') : t('custom') + ' ≥ ' + plans.min}
          <input className={settings ? undefined : css.option} placeholder={'≥ ' + plans.min} disabled={locked} inputMode="numeric" value={amount}
            onChange={(event) => { choose(event.target.value) }} />
        </label>
        {settings && <label>{t('method')}<output>{t('airwallex')}</output></label>}
      </div>
      {settings && <small>{t('minimum')} {plans.min}</small>}
      {'price' in order && <strong>{t('currency')} {order.price}</strong>}
      {order.stage === 'failed' && <span role="alert">{t('failed')}</span>}
      {order.stage === 'unknown' && <span role="alert">{t('unknown')}</span>}
      {order.stage === 'payment' && <a className={settings ? panel.submit : css.primary} href={order.link} target="_blank" rel="noopener noreferrer">{t('continue')}</a>}
      {locked ? (order.stage === 'ordering' || order.stage === 'quoting') && <progress /> : (
        <button className={settings ? panel.submit : css.primary} disabled={!valid} onClick={() => { void submit() }}>
          {order.stage === 'quoted' ? t('pay') : t('quote')}
        </button>
      )}
    </div>
  )
}
