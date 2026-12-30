// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { AccountSettings, desktopAccount } from '../src/client/AccountSettings.tsx'
import { CONTACT_EMAIL, ContactSettings } from '../src/client/ContactSettings.tsx'
import { dictionaries } from '../src/client/locales.ts'
import { BrandMark, ModelLabel } from '../src/client/Brand.tsx'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const HOLES = [
  'sidebar.brand.mark',
  'sidebar.brand.name',
  'conversation.hero.frame',
  'conversation.hero.headline',
  'conversation.hero.brand.mark',
  'sidebar.footer.action',
] as const

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  ctx.provide('locale', { register: () => () => {} } as never)
  const slots = ctx.get('slots') as SlotRegistry
  const kinds = new Map([
    ['conversation.hero.frame', 'hoc'],
    ['conversation.hero.headline', 'hoc'],
    ['sidebar.footer.action', 'list'],
  ])
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries(HOLES.map(name => [name, {
      kind: kinds.get(name) ?? 'single',
      scope: 'root',
    }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles }
}

describe('official browser-brand plugin', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('fills declarations before or after apply and removes every occupant on teardown', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    before.disposeHoles?.()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    await fiber.dispose()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(1)
  })

  it('sizes the logo for the home and the sidebar', () => {
    const mark = render(<BrandMark size={64} />)
    expect(mark.container.querySelector('img')?.width).toBe(64)
    mark.rerender(<BrandMark size={24} />)
    expect(mark.container.querySelector('img')?.width).toBe(24)
  })

  it('renders model price badges only in selectable option rows, never in trigger or root menu', () => {
    const provider = { id: 'dianzi-harness', name: '点子开工' }
    const model = {
      id: 'deepseek-chat',
      name: 'DeepSeek Chat',
      badge: { text: { en: 'Free', zh: '免费' }, tone: 'success' as const },
    }
    const resolveText = (text: string | { readonly en: string; readonly [locale: string]: string }) =>
      typeof text === 'string' ? text : text.zh ?? text.en

    const view = render(<ModelLabel provider={provider} model={model} placement="option" selected={false} resolveText={resolveText} />)
    expect(view.container.textContent).toContain('DeepSeek Chat')
    expect(view.container.textContent).toContain('免费')

    view.rerender(<ModelLabel provider={provider} model={model} placement="trigger" selected resolveText={resolveText} />)
    expect(view.container.textContent).toBe('DeepSeek Chat')

    view.rerender(<ModelLabel provider={provider} model={model} placement="menu" selected resolveText={resolveText} />)
    expect(view.container.textContent).toBe('DeepSeek Chat')
  })

  it('registers desktop account section and sidebar launcher when window.dianziAccount is present', async () => {
    vi.stubGlobal('dianziAccount', vi.fn(async () => null))
    const ctx = new Context()
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', { register: () => () => {}, bind: () => (key: string) => key } as never)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'sidebar.brand.mark': { kind: 'single', scope: 'root' },
        'sidebar.brand.name': { kind: 'single', scope: 'root' },
        'conversation.hero.frame': { kind: 'hoc', scope: 'root' },
        'conversation.hero.headline': { kind: 'hoc', scope: 'root' },
        'conversation.hero.brand.mark': { kind: 'single', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.section.icon': { kind: 'list', scope: 'root', inline: true },
        'settings.launcher': { kind: 'single', scope: 'root' },
        'settings.action': { kind: 'list', scope: 'root' },
        'conversation.composer.bar': { kind: 'single', scope: 'session-maybe' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(slots.entries('settings.section').map(entry => entry.options.id)).toEqual(['account', 'contact'])
    expect(slots.entries('settings.section.icon').map(entry => entry.options.id)).toEqual(['contact'])
    expect(slots.entries('settings.launcher')).toHaveLength(1)
    expect(slots.entries('settings.action')).toHaveLength(1)
    await vi.waitFor(() => expect(slots.entries('conversation.composer.bar')).toHaveLength(1))
    await fiber.dispose()
  })

  it('renders the Contact us settings section with contact email and clipboard copy', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const t = (key: string) => (key in dictionaries.zh ? dictionaries.zh[key as keyof typeof dictionaries.zh] : key)
    render(<ContactSettings t={t} close={() => {}} />)

    expect(screen.getByRole('heading', { name: '联系我们' })).toBeTruthy()
    const emailLink = screen.getByRole<HTMLAnchorElement>('link', { name: CONTACT_EMAIL })
    expect(emailLink.getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`)
    fireEvent.click(screen.getByRole('button', { name: '复制邮箱' }))
    await vi.waitFor(() => { expect(writeText).toHaveBeenCalledWith(CONTACT_EMAIL) })
    expect(await screen.findByRole('button', { name: '已复制' })).toBeTruthy()
  })

  it('shows user email, USD balance without credits, and sign-out without orders or usage in AccountSettings', async () => {
    const bridge = vi.fn(async (command: string) => {
      switch (command) {
        case 'overview':
          return { id: 1, display_name: 'Root User', username: 'root', email: 'root@dianzikaigong.com', quota: 24643702 }
        case 'unit':
          return { quota_per_unit: 500000, quota_display_type: 'USD' }
        case 'plans':
          return {
            payment_compliance_confirmed: true, enable_airwallex_topup: true, airwallex_enabled: false,
            airwallex_min_topup: 5, waffo_pancake_min_topup: 5, amount_options: [5, 10],
            pay_methods: [
              { name: 'Airwallex', type: 'airwallex', min_topup: '5' },
              { name: 'Waffo Pancake', type: 'waffo_pancake', min_topup: '5' },
            ],
          }
        case 'models':
          return 3
        case 'logout':
          return true
        default:
          return undefined
      }
    })
    vi.stubGlobal('dianziAccount', bridge)
    const store = desktopAccount(bridge)
    const stop = store.start()
    const t = (key: string) => (key in dictionaries.zh ? dictionaries.zh[key as keyof typeof dictionaries.zh] : key)
    const view = render(<AccountSettings store={store} t={t} close={() => {}} />)

    expect(await screen.findByText('Root User')).toBeTruthy()
    expect(screen.getByText('root@dianzikaigong.com')).toBeTruthy()
    expect(screen.getByText('$49.29')).toBeTruthy()
    expect(screen.getByText('额度充值')).toBeTruthy()
    expect(screen.getByText('退出登录')).toBeTruthy()
    expect(await screen.findByText('Waffo Pancake 立即支付')).toBeTruthy()

    const text = view.container.textContent ?? ''
    expect(text).not.toContain('https://platform.dianzikaigong.com')
    expect(text).not.toContain('积分')
    expect(text).not.toContain('退出并断开模型')
    expect(text).not.toContain('最近五笔订单')
    expect(text).not.toContain('使用明细')
    expect(text).not.toContain('获取报价')
    expect(text).toContain('额度有效期为 1 年')
    expect(text).toContain('支持支付方式')
    expect(text).toContain('购买即同意平台 服务条款')

    view.unmount()
    const reopened = render(<AccountSettings store={store} t={t} close={() => {}} />)
    expect(await screen.findByText('Waffo Pancake 立即支付')).toBeTruthy()
    expect(bridge.mock.calls.filter(([command]) => command === 'plans')).toHaveLength(1)

    fireEvent.click(screen.getByText('刷新余额'))
    await vi.waitFor(() => expect(bridge.mock.calls.filter(([command]) => command === 'unit')).toHaveLength(2))
    await vi.waitFor(() => expect(screen.getByText('刷新余额').hasAttribute('disabled')).toBe(false))
    expect(screen.getByText('已刷新')).toBeTruthy()
    expect(reopened.container.querySelector('progress')).toBeNull()
    expect(bridge.mock.calls.filter(([command]) => command === 'plans')).toHaveLength(1)

    fireEvent.click(screen.getByText('退出登录'))
    expect(await screen.findByText('登录')).toBeTruthy()
    expect(bridge).toHaveBeenCalledWith('logout', undefined, undefined)
    expect(reopened).toBeTruthy()
    stop()
  })

  it('throttles focus refreshes and keeps account controls enabled while refreshing', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    let release: (() => void) | undefined
    let overviewCalls = 0
    const bridge = vi.fn(async (command: string) => {
      switch (command) {
        case 'overview':
          overviewCalls++
          if (overviewCalls > 1) await new Promise<void>((resolve) => { release = resolve })
          return { id: 1, display_name: 'Root User', username: 'root', email: '', quota: 24643702 }
        case 'unit':
          return { quota_per_unit: 500000, quota_display_type: 'USD' }
        case 'plans':
          return {
            payment_compliance_confirmed: true, enable_airwallex_topup: true, airwallex_enabled: false,
            airwallex_min_topup: 5, amount_options: [5],
            pay_methods: [{ name: 'Waffo Pancake', type: 'waffo_pancake', min_topup: '5' }],
          }
        case 'models':
          return 3
        default:
          return undefined
      }
    })
    vi.stubGlobal('dianziAccount', bridge)
    const store = desktopAccount(bridge)
    const stop = store.start()
    const t = (key: string) => (key in dictionaries.zh ? dictionaries.zh[key as keyof typeof dictionaries.zh] : key)
    render(<AccountSettings store={store} t={t} close={() => {}} />)
    expect(await screen.findByText('Root User')).toBeTruthy()
    await vi.waitFor(() => expect(bridge.mock.calls.filter(([command]) => command === 'unit')).toHaveLength(1))

    window.dispatchEvent(new Event('focus'))
    await Promise.resolve()
    expect(bridge.mock.calls.filter(([command]) => command === 'overview')).toHaveLength(1)

    now += 61_000
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(bridge.mock.calls.filter(([command]) => command === 'overview')).toHaveLength(2))
    expect(store.read().busy).toBe(false)
    expect(screen.getByText('刷新余额').hasAttribute('disabled')).toBe(false)
    release?.()
    await vi.waitFor(() => expect(bridge.mock.calls.filter(([command]) => command === 'unit')).toHaveLength(2))
    expect(screen.getByText('刷新余额').hasAttribute('disabled')).toBe(false)
    stop()
  })
})
