/** Keyless real-profile checks for the default Dianzi home and native input isolation. */
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspaceZh, ZH_BROWSER_LOCALE } from './support.ts'

const artifacts = fileURLToPath(new URL('../../../.artifacts/dianzi-home/', import.meta.url))

describe('Dianzi home in the default web profile', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let consoleState: ReturnType<typeof watchConsole>
  let captureDir: string

  beforeAll(async () => {
    await mkdir(artifacts, { recursive: true })
    captureDir = await mkdtemp(join(artifacts, 'run-'))
    scaffold = await launchWebScaffold({})
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: ZH_BROWSER_LOCALE })
    consoleState = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl)
    await page.locator('[data-dianzi-home]').waitFor()
    await page.locator('[data-composer-input]').waitFor()
  }, 120_000)

  afterAll(async () => {
    try {
      await browser?.close()
    } finally {
      await scaffold?.close()
    }
  })

  it('opens the local wallet from the balance menu without changing the draft', async () => {
    await page.route('https://platform.dianzikaigong.com/**', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
    await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
    const input = page.locator('[data-composer-input]')
    await input.fill('保留这个试用草稿')
    const account = page.getByRole('button', { name: /算力余额/ })
    await account.hover()
    const menu = page.getByRole('menu')
    await menu.waitFor()
    expect(await menu.getByRole('menuitem').allTextContents()).toMatchInlineSnapshot(`
      [
        "登录",
        "注册",
        "算力充值",
        "使用明细",
      ]
    `)
    await menu.getByRole('menuitem', { name: '算力充值' }).click()
    const dialog = page.getByRole('dialog', { name: '算力充值' })
    expect(await dialog.locator('iframe').count()).toBe(0)
    await dialog.getByRole('button', { name: '登录' }).waitFor()
    await dialog.getByRole('button', { name: '注册' }).waitFor()
    await dialog.getByRole('button', { name: '关闭' }).click()
    expect(await input.innerText()).toBe('保留这个试用草稿')
    await input.fill('')
  })

  it('uses Dianzi palette colors for the composer primary button and its hover state in both themes', async () => {
    const settings = scaffold.ctx.get('settings')!
    const input = page.locator('[data-composer-input]')
    const send = page.getByRole('button', { name: '发送消息' })
    await input.fill('测试按钮配色')
    await expect.poll(() => send.isDisabled()).toBe(false)
    try {
      await settings.update('ui-theme', { preference: 'light' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
      await page.mouse.move(0, 0)
      await expect.poll(() => send.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(216, 60, 0)')
      await send.hover()
      await expect.poll(() => send.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 69, 0)')
      await settings.update('ui-theme', { preference: 'dark' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBe('')
      await page.mouse.move(0, 0)
      await expect.poll(() => send.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 130, 84)')
      await send.hover()
      await expect.poll(() => send.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 117, 67)')
    } finally {
      await page.mouse.move(0, 0)
      await input.fill('')
      await settings.update('ui-theme', { preference: 'light' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
    }
  })

  it('resumes the wallet after desktop sign-in and requests payment only after confirmation', async () => {
    await page.addInitScript(() => {
      let active = false
      let attempts = 0
      Object.assign(window, {
        dianziAccount: async (action: string, amount?: number) => {
          if (action === 'login') return (active = true)
          if (!active) return null
          if (action === 'overview') return { id: 1, username: '示例用户', quota: 125000 }
          if (action === 'models') return ++attempts === 1 ? false : 91
          if (action === 'unit') return { quota_per_unit: 500000, quota_display_type: 'USD' }
          if (action === 'orders') return [{ trade_no: 'demo-01', currency: 'USD', money: 10, status: 'success', create_time: 1700000000 }]
          if (action === 'logout') { active = false; return true }
          if (action === 'plans') return {
            payment_compliance_confirmed: true, enable_airwallex_topup: true,
            amount_options: [5, 10, 20, 50], airwallex_min_topup: 5,
          }
          if (action === 'amount' && amount === 10) return '9.90'
          if (action === 'pay' && amount === 10) return { pay_link: 'https://checkout.example/fixture' }
          throw new Error('Unexpected gateway command')
        },
      })
    })
    await page.reload()
    await page.locator('[data-dianzi-home]').waitFor()
    expect(await page.getByRole('button', { name: /算力余额/ }).count()).toBe(0)
    await page.getByRole('button', { name: '设置', exact: true }).click({ timeout: 5000 })
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('heading', { name: '账号与余额' }).waitFor({ timeout: 5000 })
    await dialog.getByRole('button', { name: '登录' }).click()
    await dialog.getByText('$0.25').waitFor({ timeout: 5000 })
    const success = dialog.getByRole('status').filter({ hasText: '已成功同步 91 个模型' })
    await dialog.getByRole('button', { name: '模型未同步，点击重试' }).waitFor()
    expect(await success.count()).toBe(0)
    await dialog.getByRole('button', { name: '模型未同步，点击重试' }).click()
    await success.waitFor({ timeout: 5000 })
    await dialog.getByRole('button', { name: '同步模型', exact: true }).waitFor()
    await dialog.getByRole('button', { name: '刷新余额' }).click()
    await dialog.getByRole('button', { name: '最近五笔订单' }).click()
    await dialog.getByText('demo-01').waitFor()
    await dialog.getByRole('button', { name: '最近五笔订单' }).click()
    await page.mouse.move(0, 0)
    await page.screenshot({ path: captureDir + '/account.png', animations: 'disabled' })
    const settings = scaffold.ctx.get('settings')!
    try {
      await settings.update('ui-theme', { preference: 'dark' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBe('')
      await page.setViewportSize({ width: 640, height: 800 })
      await success.scrollIntoViewIfNeeded()
      await page.screenshot({ path: captureDir + '/sync-dark.png', animations: 'disabled' })
      expect(await success.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    } finally {
      await page.setViewportSize({ width: 1440, height: 960 })
      await settings.update('ui-theme', { preference: 'light' })
    }
    await dialog.getByRole('button', { name: '$10', exact: true }).click()
    await dialog.getByRole('button', { name: '获取报价' }).click()
    await dialog.getByText('USD 9.90').waitFor()
    expect(await dialog.getByText('前往支付').count()).toBe(0)
    await page.screenshot({ path: captureDir + '/wallet.png', animations: 'disabled' })
    await dialog.getByRole('button', { name: '确认下单' }).click()
    expect(await dialog.getByRole('link', { name: '前往支付' }).getAttribute('href')).toBe('https://checkout.example/fixture')
    await dialog.getByRole('button', { name: '使用自己的 API' }).click()
    await dialog.getByRole('button', { name: '添加模型提供商' }).waitFor({ timeout: 5000 })
    expect(await dialog.innerText()).not.toMatch(/deepseek/i)
    await dialog.getByRole('button', { name: '账号与余额' }).click()
    await success.waitFor({ timeout: 5000 })
    await dialog.getByRole('button', { name: '退出并断开模型' }).click()
    expect(await success.count()).toBe(0)
    await dialog.getByRole('button', { name: '登录' }).waitFor()
    await page.keyboard.press('Escape')
  })

  it('paints the decoration between the Conversation background and the home content', async () => {
    const order = await page.locator('[data-dianzi-home]').evaluate((node) => {
      // The decoration's negative z-index resolves in the nearest ancestor that establishes a stacking context. Walk up to
      // the document root and report the first one, which must be the home Conversation root that paints the background.
      const stacking = (element: Element): boolean => {
        const style = getComputedStyle(element)
        return style.isolation === 'isolate' || (style.zIndex !== 'auto' && style.position !== 'static')
          || style.transform !== 'none' || style.opacity !== '1' || style.filter !== 'none'
      }
      let context: Element | null = node.parentElement
      while (context !== null && context !== document.documentElement && !stacking(context)) context = context.parentElement
      if (context === null || context === document.documentElement) return { found: false }
      return {
        found: true,
        layerZIndex: getComputedStyle(node).zIndex,
        conversationPhase: context.getAttribute('data-phase'),
        isolation: getComputedStyle(context).isolation,
        paintsBackground: getComputedStyle(context).backgroundColor !== 'rgba(0, 0, 0, 0)',
      }
    })
    expect(order).toEqual({
      found: true, layerZIndex: '-1', conversationPhase: 'hero', isolation: 'isolate', paintsBackground: true,
    })
  })

  it('loads from the default composition without a separately enabled bundle', async () => {
    await page.reload()
    await page.locator('[data-dianzi-home]').waitFor()
    const facts = await page.locator('[data-dianzi-home]').evaluate(node => ({
      count: document.querySelectorAll('[data-dianzi-home]').length,
      hiddenFromAssistiveTech: node.getAttribute('aria-hidden'),
      pointerEvents: getComputedStyle(node).pointerEvents,
      nativeComposer: document.querySelectorAll('[data-composer-seat]').length,
      scrollInChildrenOutlet: node.parentElement?.querySelector(
        ':scope > [data-slot-children="conversation.hero.frame"] > [data-conversation-scroll]',
      ) != null,
    }))
    expect(facts).toMatchInlineSnapshot(`
      {
        "count": 1,
        "hiddenFromAssistiveTech": "true",
        "nativeComposer": 1,
        "pointerEvents": "none",
        "scrollInChildrenOutlet": true,
      }
    `)
    expect(consoleState.pageErrors).toEqual([])
    expect(consoleState.warnings).toEqual([])
  })

  it('keeps the home tint visible in both themes and fits a narrow home', async () => {
    const settings = scaffold.ctx.get('settings')!
    const layer = page.locator('[data-dianzi-home]')
    await settings.update('ui-theme', { preference: 'light' })
    await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
    const lightInk = await layer.evaluate(node => getComputedStyle(node).backgroundImage)
    expect(lightInk).toContain('radial-gradient')
    try {
      await settings.update('ui-theme', { preference: 'dark' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBe('')
      await expect.poll(() => layer.evaluate(node => getComputedStyle(node).backgroundImage)).not.toBe(lightInk)
      await page.screenshot({ path: `${captureDir}/dark.png` })
      await page.setViewportSize({ width: 390, height: 844 })
      const box = (await layer.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    } finally {
      await page.setViewportSize({ width: 1440, height: 960 })
      await settings.update('ui-theme', { preference: 'light' })
    }
  })
})
