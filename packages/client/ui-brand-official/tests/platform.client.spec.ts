/** Keyless account and payment protocol cases. */
import { afterEach, expect, it, vi } from 'vitest'
import { platform, restore, type AccountCache } from '../src/client/platform.ts'

afterEach(() => { vi.unstubAllGlobals() })

function response(data: unknown) {
  return Response.json({ success: true, data })
}

async function signedIn(cache?: AccountCache) {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(response({ access_token: 'test-access', session: { sid: 'test-session' } }))
    .mockResolvedValueOnce(response({ id: 1, username: 'Example', quota: 10000 }))
    .mockResolvedValueOnce(response({ quota_per_unit: 500000 }))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  const member = await restore(signal, cache)
  if (typeof member === 'string') throw new Error(member)
  return { member, fetch, signal }
}

it('reads the New API balance and public conversion rate from one gateway', async () => {
  const { member, fetch } = await signedIn()
  expect(member.balance).toBe('0.02')
  expect(fetch.mock.calls[1]?.[1]?.headers).toEqual({ Authorization: 'Bearer test-access' })
  expect(fetch.mock.calls[1]?.[0]).toBe(platform + '/api/user/self')
  expect(fetch.mock.calls[2]?.[1]?.headers).toBeUndefined()
})

it('stops at an expired cookie or malformed session', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(response({}))
  vi.stubGlobal('fetch', fetch)
  expect(await restore(new AbortController().signal)).toBe('anonymous')
  expect(await restore(new AbortController().signal)).toBe('unavailable')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('lists enabled channels, hides disabled airwallex, caches plans, and routes quotes by channel', async () => {
  const cache: AccountCache = {}
  const { member, fetch, signal } = await signedIn(cache)
  const info = {
    payment_compliance_confirmed: true,
    enable_airwallex_topup: true,
    airwallex_enabled: false,
    airwallex_min_topup: 5,
    waffo_pancake_min_topup: 10,
    amount_options: [5, 10, 10.5, 20],
    pay_methods: [
      { name: 'Airwallex', type: 'airwallex', min_topup: '5' },
      { name: 'Waffo Pancake', type: 'waffo_pancake', min_topup: '10' },
    ],
  }
  fetch.mockResolvedValueOnce(response(info))
  const plans = {
    min: 10,
    amounts: [10, 20],
    methods: [{ type: 'waffo_pancake', name: 'Waffo Pancake', min: 10 }],
  }
  expect(await member.plans()).toEqual(plans)
  expect(member.loadedPlans).toEqual(plans)
  expect(await member.plans()).toEqual(plans)
  expect(fetch).toHaveBeenCalledTimes(4)
  fetch
    .mockResolvedValueOnce(response({ access_token: 'test-access', session: { sid: 'test-session' } }))
    .mockResolvedValueOnce(response({ id: 1, username: 'Example', quota: 10000 }))
    .mockResolvedValueOnce(response({ quota_per_unit: 500000 }))
  const refreshed = await restore(signal, cache)
  if (typeof refreshed === 'string') throw new Error(refreshed)
  expect(refreshed.loadedPlans).toEqual(plans)
  expect(await refreshed.plans()).toEqual(plans)
  expect(fetch).toHaveBeenCalledTimes(7)
  fetch.mockResolvedValueOnce(response('9.90'))
  expect(await member.checkout(10, 'amount', 'waffo_pancake', signal)).toBe('9.90')
  expect(fetch.mock.lastCall?.[0]).toBe(platform + '/api/user/waffo-pancake/amount')
  expect(fetch.mock.lastCall?.[1]?.body).toBe('{"amount":10}')
})

it('routes airwallex payments with its payment_method field', async () => {
  const { member, fetch, signal } = await signedIn()
  const info = {
    payment_compliance_confirmed: true,
    enable_airwallex_topup: true,
    airwallex_min_topup: 5,
    amount_options: [1, 5, 10],
    pay_methods: [{ name: 'Airwallex', type: 'airwallex', min_topup: '5' }],
  }
  fetch.mockResolvedValueOnce(response(info))
  expect(await member.plans()).toEqual({
    min: 5,
    amounts: [5, 10],
    methods: [{ type: 'airwallex', name: 'Airwallex', min: 5 }],
  })
  fetch.mockResolvedValueOnce(response('4.90')).mockResolvedValueOnce(response({ pay_link: 'https://checkout.example/pay' }))
  expect(await member.checkout(5, 'amount', 'airwallex', signal)).toBe('4.90')
  expect(await member.checkout(5, 'pay', 'airwallex', signal)).toBe('https://checkout.example/pay')
  expect(fetch.mock.lastCall?.[0]).toBe(platform + '/api/user/airwallex/pay')
  expect(fetch.mock.lastCall?.[1]?.body).toBe('{"amount":5,"payment_method":"airwallex"}')
})

it('discards an insecure checkout link', async () => {
  const { member, fetch, signal } = await signedIn()
  fetch.mockResolvedValueOnce(response({ pay_link: 'http://example.test' }))
  expect(await member.checkout(5, 'pay', 'airwallex', signal)).toBeUndefined()
  expect(fetch.mock.lastCall?.[0]).toBe(platform + '/api/user/airwallex/pay')
})

it('uses scoped desktop commands for balance, recent usage and checkout without a renderer token', async () => {
  const dianziAccount = vi.fn()
    .mockResolvedValueOnce({ id: 9, username: 'fixture', quota: 1200000 })
    .mockResolvedValueOnce(500000)
    .mockResolvedValueOnce([{ model_name: 'example', created_at: 1750000000, quota: 125 }])
    .mockResolvedValueOnce('9.90')
    .mockResolvedValueOnce({ pay_link: 'https://checkout.example/pay' })
  vi.stubGlobal('window', { dianziAccount })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  const member = await restore(signal)
  if (typeof member === 'string') throw new Error(member)
  expect(member.balance).toBe('2.40')
  expect(await member.usage(signal)).toMatchObject([{ model: 'example', cost: '0.00025' }])
  expect(await member.checkout(10, 'amount', 'waffo_pancake', signal)).toBe('9.90')
  expect(await member.checkout(10, 'pay', 'waffo_pancake', signal)).toBe('https://checkout.example/pay')
  expect(dianziAccount.mock.calls.map(([action, amount, method]) => [action, amount, method])).toEqual([
    ['overview', undefined, undefined],
    ['unit', undefined, undefined],
    ['usage', undefined, undefined],
    ['amount', 10, 'waffo_pancake'],
    ['pay', 10, 'waffo_pancake'],
  ])
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects checkout for a channel outside the desktop allowlist', async () => {
  const dianziAccount = vi.fn()
    .mockResolvedValueOnce({ id: 9, username: 'fixture', quota: 1200000 })
    .mockResolvedValueOnce(500000)
  vi.stubGlobal('window', { dianziAccount })
  const signal = new AbortController().signal
  const member = await restore(signal)
  if (typeof member === 'string') throw new Error(member)
  expect(await member.checkout(10, 'pay', 'stripe' as never, signal)).toBeUndefined()
  expect(dianziAccount).toHaveBeenCalledTimes(2)
})

it.each(['USD', 'TOKENS'])('formats the balance using the %s gateway policy', async (quota_display_type) => {
  const dianziAccount = vi.fn()
    .mockResolvedValueOnce({ id: 7, username: 'fixture', quota: 1200000 })
    .mockResolvedValueOnce({ quota_per_unit: 500000, quota_display_type })
    .mockResolvedValueOnce([{ trade_no: 'test', money: 10, currency: 'USD', status: 'pending', create_time: 1700000000 }])
  vi.stubGlobal('window', { dianziAccount })
  const signal = new AbortController().signal
  const member = await restore(signal)
  if (typeof member === 'string') throw new Error(member)
  expect(member.dollars).toBe(quota_display_type === 'USD' ? '$2.40' : undefined)
  expect(member.quota).toBe(1200000)
  expect(await member.orders(signal)).toMatchObject([{ id: 'test', price: 'USD 10.00', status: 'pending' }])
})
