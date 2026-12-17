// @vitest-environment jsdom
/** Quote changes and order confirmation use an isolated payment fixture. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Recharge } from '../src/client/Recharge.tsx'
import type { Member } from '../src/client/platform.ts'

afterEach(cleanup)

function setup() {
  const checkout = vi.fn<Member['checkout']>().mockResolvedValueOnce('4.90')
  const member: Member = {
    quota: 10000, dollars: undefined, orders: async () => [],
    id: 1, name: 'Example', email: '', balance: '0.02', checkout,
    usage: async () => [],
    logout: async () => false,
    plans: async () => ({ min: 5, amounts: [5, 10] }),
  }
  render(<Recharge member={member} t={(key: string) => key === 'currency' ? 'USD' : key} />)
  return checkout
}

it('requires a fresh quote after changing the amount and rejects fractions', async () => {
  const checkout = setup()
  fireEvent.click(await screen.findByText('5'))
  fireEvent.click(screen.getByText('quote'))
  await screen.findByText('USD 4.90')
  expect(checkout).toHaveBeenCalledOnce()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '5.5' } })
  expect(screen.queryByText('pay')).toBeNull()
  expect(screen.getByText('quote').hasAttribute('disabled')).toBe(true)
})

it('submits once after confirmation and directs an uncertain outcome to the wallet', async () => {
  const checkout = setup().mockRejectedValueOnce(new TypeError('offline'))
  fireEvent.click(await screen.findByText('5'))
  fireEvent.click(screen.getByText('quote'))
  fireEvent.click(await screen.findByText('pay'))
  expect((await screen.findByRole('alert')).textContent).toBe('unknown')
  expect(screen.queryByText('pay')).toBeNull()
  expect(checkout.mock.calls.map(([amount, action]) => [amount, action])).toEqual([[5, 'amount'], [5, 'pay']])
})
