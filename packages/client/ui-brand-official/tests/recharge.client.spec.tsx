// @vitest-environment jsdom
/** Amount changes load the quote; immediate pay opens the checkout page. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Recharge } from '../src/client/Recharge.tsx'
import type { Member, RechargePlans } from '../src/client/platform.ts'

afterEach(cleanup)
afterEach(() => { vi.unstubAllGlobals() })

const plans: RechargePlans = {
  min: 5,
  amounts: [5, 10],
  methods: [
    { type: 'waffo_pancake', name: 'Waffo Pancake', min: 5 },
    { type: 'airwallex', name: 'Airwallex', min: 10 },
  ],
}

function setup() {
  const checkout = vi.fn<Member['checkout']>(async (_amount, action) =>
    action === 'amount' ? '4.90' : 'https://checkout.example/pay')
  const open = vi.fn()
  vi.stubGlobal('open', open)
  const loadPlans = vi.fn(async () => plans)
  const member: Member = {
    quota: 10000, dollars: undefined, orders: async () => [],
    id: 1, name: 'Example', email: '', balance: '0.02', checkout,
    usage: async () => [],
    logout: async () => false,
    loadedPlans: plans,
    plans: loadPlans,
  }
  render(<Recharge member={member} t={(key: string) => key === 'currency' ? 'USD' : key === 'termsNotice' ? 'agree {terms}' : key} settings />)
  return { checkout, loadPlans, open }
}

it('shows quota validity, supported payment methods, and the terms of service link', () => {
  setup()
  expect(screen.getByText(/quotaValidity/)).toBeTruthy()
  for (const label of ['bankCard', 'Apple Pay', 'Google Pay', 'Alipay', 'WeChat Pay']) {
    expect(screen.getByText(label)).toBeTruthy()
  }
  const link = screen.getByRole('link', { name: 'termsOfService' })
  expect(link.getAttribute('href')).toBe('https://platform.dianzikaigong.com/user-agreement.html')
  expect(link.getAttribute('target')).toBe('_blank')
})

it('loads the quote on amount selection and opens checkout directly on pay', async () => {
  const { checkout, loadPlans, open } = setup()
  expect(screen.queryByText('quote')).toBeNull()
  expect(screen.queryByText('method')).toBeNull()
  expect(screen.queryByText('continue')).toBeNull()
  expect(loadPlans).not.toHaveBeenCalled()
  expect(screen.getByText('Waffo Pancake payNow').hasAttribute('disabled')).toBe(true)

  fireEvent.click(screen.getByText('5'))
  expect(await screen.findByText('USD 4.90')).toBeTruthy()
  expect(checkout.mock.calls.map(([amount, action, method]) => [amount, action, method]))
    .toEqual([[5, 'amount', 'waffo_pancake']])

  fireEvent.click(screen.getByText('Waffo Pancake payNow'))
  expect(await screen.findByText('opened')).toBeTruthy()
  expect(open).toHaveBeenCalledWith('https://checkout.example/pay', '_blank', 'noopener,noreferrer')
  expect(screen.queryByText('continue')).toBeNull()
  expect(checkout.mock.calls.map(([amount, action, method]) => [amount, action, method]))
    .toEqual([[5, 'amount', 'waffo_pancake'], [5, 'pay', 'waffo_pancake']])
})

it('quotes typed amounts and rejects fractions or amounts below a channel minimum', async () => {
  const { checkout } = setup()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '5.5' } })
  expect(screen.getByText('Waffo Pancake payNow').hasAttribute('disabled')).toBe(true)
  expect(screen.getByText('airwallex payNow').hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '10' } })
  expect(await screen.findByText('USD 4.90')).toBeTruthy()
  expect(checkout.mock.lastCall?.slice(0, 3)).toEqual([10, 'amount', 'waffo_pancake'])
  expect(screen.getByText('Waffo Pancake payNow').hasAttribute('disabled')).toBe(false)
  expect(screen.getByText('airwallex payNow').hasAttribute('disabled')).toBe(false)
})

it('directs an uncertain order outcome to the wallet and hides further actions', async () => {
  const { checkout, open } = setup()
  checkout.mockImplementation(async (_amount, action) => {
    if (action === 'amount') return '4.90'
    throw new TypeError('offline')
  })
  fireEvent.click(screen.getByText('5'))
  await screen.findByText('USD 4.90')
  fireEvent.click(screen.getByText('Waffo Pancake payNow'))
  expect((await screen.findByRole('alert')).textContent).toBe('unknown')
  expect(screen.queryByText('Waffo Pancake payNow')).toBeNull()
  expect(open).not.toHaveBeenCalled()
  expect(checkout.mock.calls.map(([amount, action, method]) => [amount, action, method]))
    .toEqual([[5, 'amount', 'waffo_pancake'], [5, 'pay', 'waffo_pancake']])
})
