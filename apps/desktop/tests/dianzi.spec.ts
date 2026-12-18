/** Gateway system-browser PKCE login, loopback callback, refresh, and IPC tests. */
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { installDianzi } from '../src/dianzi.ts'

const state = vi.hoisted(() => ({
  handle: vi.fn(),
  openExternal: vi.fn(),
  userDataDir: '',
}))

vi.mock('electron', () => ({
  app: { getPath: () => state.userDataDir },
  ipcMain: { handle: state.handle },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8'),
  },
  shell: { openExternal: state.openExternal },
}))

const originalFetch = globalThis.fetch

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  if (state.userDataDir) {
    rmSync(state.userDataDir, { recursive: true, force: true })
    state.userDataDir = ''
  }
})

it.each(['login', 'register'])('opens system browser for %s, verifies PKCE exchange, and persists refresh session', async (action) => {
  state.userDataDir = mkdtempSync(join(tmpdir(), 'dianzi-test-'))
  const owner = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isMinimized: () => false,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
  })
  const models = { sync: vi.fn(async () => 2), clear: vi.fn(async () => true) }
  installDianzi(() => owner as never, () => models)
  const invoke = state.handle.mock.calls[0]![1] as (event: object, command: string, amount?: number, method?: string) => Promise<unknown>

  let openedUrl = ''
  state.openExternal.mockImplementation(async (url: string) => {
    openedUrl = url
    const authUrl = new URL(url)
    const redirectUri = authUrl.searchParams.get('redirect_uri')!
    const authState = authUrl.searchParams.get('state')!
    const callback = new URL(redirectUri)
    callback.searchParams.set('code', 'one-time-code')
    callback.searchParams.set('state', authState)
    const res = await originalFetch(callback)
    expect(res.status).toBe(200)
  })

  const fetchMock = vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/api/user/topup/self?page=1&page_size=5')) {
      return Response.json({ success: true, data: { items: Array.from({ length: 6 }, (_, index) => ({
        trade_no: String(index), money: 10, currency: 'USD', status: 'success', create_time: 1700000000, user_id: 1,
      })) } })
    }
    if (url === 'https://platform.dianzikaigong.com/api/user/auth/desktop/exchange') {
      const parsedBody = JSON.parse(String(init?.body)) as { code: string; code_verifier: string; redirect_uri: string }
      const authUrl = new URL(openedUrl)
      expect(parsedBody.code).toBe('one-time-code')
      expect(parsedBody.redirect_uri).toBe(authUrl.searchParams.get('redirect_uri'))
      const expectedChallenge = createHash('sha256').update(parsedBody.code_verifier).digest('base64url')
      expect(expectedChallenge).toBe(authUrl.searchParams.get('code_challenge'))
      return Response.json({
        success: true,
        data: {
          access_token: 'fixture-access',
          refresh_token: 'sid-1.refresh-1',
          access_expires_at: Math.floor(Date.now() / 1000) + 600,
          session: { sid: 'sid-1' },
        },
      })
    }
    return Response.json({
      success: true,
      data: { id: 1, username: 'fixture', quota: 25, private: 'excluded' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)

  expect(await invoke({}, 'overview')).toBeNull()
  expect(await invoke({}, 'models')).toBeNull()
  expect(await invoke({}, action)).toBe(true)
  expect(await invoke({}, 'models')).toBe(2)
  expect(models.sync).toHaveBeenCalledWith('https://platform.dianzikaigong.com', 'fixture-access', expect.any(Function))
  expect(new URL(openedUrl).origin).toBe('https://platform.dianzikaigong.com')
  expect(new URL(openedUrl).pathname).toBe('/desktop-auth')

  await invoke({}, 'pay', -1, 'airwallex')
  await invoke({}, 'pay', 5, 'stripe')
  await invoke({}, 'https://unrelated.example')
  expect(fetchMock).toHaveBeenCalledTimes(1)

  expect(await invoke({}, 'overview')).toEqual({ id: 1, username: 'fixture', quota: 25 })
  expect(fetchMock).toHaveBeenCalledWith('https://platform.dianzikaigong.com/api/user/self',
    expect.objectContaining({ headers: { Authorization: 'Bearer fixture-access' }, redirect: 'error' }))

  expect(await invoke({}, 'orders')).toEqual(Array.from({ length: 5 }, (_, index) => ({
    trade_no: String(index), money: 10, currency: 'USD', status: 'success', create_time: 1700000000,
  })))
  await invoke({}, 'pay', 5, 'airwallex')
  expect(fetchMock).toHaveBeenLastCalledWith('https://platform.dianzikaigong.com/api/user/airwallex/pay',
    expect.objectContaining({ body: '{"amount":5,"payment_method":"airwallex"}' }))
  await invoke({}, 'pay', 5, 'waffo_pancake')
  expect(fetchMock).toHaveBeenLastCalledWith('https://platform.dianzikaigong.com/api/user/waffo-pancake/pay',
    expect.objectContaining({ body: '{"amount":5}' }))

  expect(await invoke({}, 'logout')).toBe(true)
  expect(models.clear).toHaveBeenCalledOnce()
  expect(await invoke({}, 'models')).toBeNull()
  expect(models.sync).toHaveBeenCalledOnce()
  expect(await invoke({}, 'overview')).toBeNull()
})

it('restores a persisted desktop session via refresh endpoint and rotates the stored token', async () => {
  state.userDataDir = mkdtempSync(join(tmpdir(), 'dianzi-restore-'))
  const owner = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  installDianzi(() => owner as never)
  const invoke = state.handle.mock.calls[0]![1] as (event: object, command: string) => Promise<unknown>

  state.openExternal.mockImplementation(async (url: string) => {
    const authUrl = new URL(url)
    const callback = new URL(authUrl.searchParams.get('redirect_uri')!)
    callback.searchParams.set('code', 'c1')
    callback.searchParams.set('state', authUrl.searchParams.get('state')!)
    await originalFetch(callback)
  })

  const fetchMock = vi.fn().mockImplementation(async (input: string | URL) => {
    const url = String(input)
    if (url.endsWith('/api/user/auth/desktop/exchange')) {
      return Response.json({
        success: true,
        data: {
          access_token: 'short-lived',
          refresh_token: 'sid-r.refresh-1',
          access_expires_at: Math.floor(Date.now() / 1000) + 10,
          session: { sid: 'sid-r' },
        },
      })
    }
    if (url.endsWith('/api/user/auth/desktop/refresh')) {
      return Response.json({
        success: true,
        data: {
          access_token: 'rotated-access',
          refresh_token: 'sid-r.refresh-2',
          access_expires_at: Math.floor(Date.now() / 1000) + 600,
          session: { sid: 'sid-r' },
        },
      })
    }
    return Response.json({
      success: true,
      data: { id: 2, username: 'restored', quota: 50 },
    })
  })
  vi.stubGlobal('fetch', fetchMock)

  expect(await invoke({}, 'login')).toBe(true)
  // Because access_expires_at is within 30s, overview triggers desktop refresh.
  expect(await invoke({}, 'overview')).toEqual({ id: 2, username: 'restored', quota: 50 })
  expect(fetchMock).toHaveBeenCalledWith(
    'https://platform.dianzikaigong.com/api/user/auth/desktop/refresh',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ refresh_token: 'sid-r.refresh-1', sid: 'sid-r' }),
    }),
  )
})
