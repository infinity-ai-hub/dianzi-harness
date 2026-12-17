/** Keyless account and payment protocol cases. */
import { afterEach, expect, it, vi } from 'vitest'
import { platform, restore } from '../src/client/platform.ts'

afterEach(() => { vi.unstubAllGlobals() })

function response(data: unknown) {
  return Response.json({ success: true, data })
}

async function signedIn() {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(response({ access_token: 'test-access', session: { sid: 'test-session' } }))
    .mockResolvedValueOnce(response({ id: 1, username: 'Example', quota: 10000 }))
    .mockResolvedValueOnce(response({ quota_per_unit: 500000 }))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  const member = await restore(signal)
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

it('filters plans and quotes without submitting orders', async () => {
  const { member, fetch, signal } = await signedIn()
  const plans = { enable_airwallex_topup: true, min_topup: 1, airwallex_min_topup: 5, amount_options: [1, 5, 10, 10.5] }
  fetch.mockResolvedValueOnce(response(plans)).mockResolvedValueOnce(response({ ...plans, payment_compliance_confirmed: true }))
  expect(await member.plans(signal)).toBeUndefined()
  expect(await member.plans(signal)).toEqual({ min: 5, amounts: [5, 10] })
  fetch.mockResolvedValueOnce(response('4.90'))
  expect(await member.checkout(5, 'amount', signal)).toBe('4.90')
  expect(fetch.mock.lastCall?.[0]).toBe(platform + '/api/user/airwallex/amount')
  expect(fetch.mock.lastCall?.[1]?.body).toBe('{"amount":5}')
})

it('discards an insecure checkout link and never repeats the order', async () => {
  const { member, fetch, signal } = await signedIn()
  fetch.mockResolvedValueOnce(response({ pay_link: 'http://example.test' }))
  expect(await member.checkout(5, 'pay', signal)).toBeUndefined()
  expect(fetch.mock.lastCall?.[0]).toBe(platform + '/api/user/airwallex/pay')
  expect(fetch).toHaveBeenCalledTimes(4)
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
  expect(await member.checkout(10, 'amount', signal)).toBe('9.90')
  expect(await member.checkout(10, 'pay', signal)).toBe('https://checkout.example/pay')
  expect(dianziAccount.mock.calls.map(([action]) => action)).toEqual(['overview', 'unit', 'usage', 'amount', 'pay'])
  expect(fetch).not.toHaveBeenCalled()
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
