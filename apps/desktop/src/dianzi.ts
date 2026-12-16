/** Desktop account commands using system-browser PKCE sign-in and a loopback callback. */
import { app, ipcMain, safeStorage, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'

const platform = 'https://platform.dianzikaigong.com'
const authTimeoutMs = 600_000

interface Session {
  token: string
  refreshToken: string
  sid: string
  expires: number
  owner: BrowserWindow
}

interface StoredSession {
  refreshToken: string
  sid: string
}

interface PersistedEnvelope {
  v: 1
  enc: boolean
  data: string
}

function sessionStorePath(): string {
  return join(app.getPath('userData'), 'dianzi-account-session.json')
}

function loadStoredSession(): StoredSession | undefined {
  let raw: string
  try {
    raw = readFileSync(sessionStorePath(), 'utf8')
  } catch (error) {
    // Missing or unreadable session file means no persisted desktop login.
    void error
    return undefined
  }
  try {
    const envelope = JSON.parse(raw) as Partial<PersistedEnvelope>
    if (envelope.v !== 1 || typeof envelope.data !== 'string' || typeof envelope.enc !== 'boolean') return undefined
    const plaintext = envelope.enc
      ? (safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(envelope.data, 'base64')) : '')
      : envelope.data
    if (!plaintext) return undefined
    const parsed = JSON.parse(plaintext) as Partial<StoredSession>
    if (typeof parsed.refreshToken !== 'string' || !parsed.refreshToken || typeof parsed.sid !== 'string' || !parsed.sid) {
      return undefined
    }
    return { refreshToken: parsed.refreshToken, sid: parsed.sid }
  } catch (error) {
    // Corrupted or undecryptable stored session falls back to signed-out state.
    void error
    return undefined
  }
}

function saveStoredSession(stored: StoredSession): void {
  const path = sessionStorePath()
  mkdirSync(app.getPath('userData'), { recursive: true })
  const plaintext = JSON.stringify(stored)
  const enc = safeStorage.isEncryptionAvailable()
  const envelope: PersistedEnvelope = {
    v: 1,
    enc,
    data: enc ? safeStorage.encryptString(plaintext).toString('base64') : plaintext,
  }
  writeFileSync(path, JSON.stringify(envelope), { mode: 0o600 })
}

function clearStoredSession(): void {
  try {
    rmSync(sessionStorePath(), { force: true })
  } catch (error) {
    // Best-effort cleanup when the stored session file is already absent.
    void error
  }
}

function parseSessionBundle(owner: BrowserWindow, body: unknown): Session | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const record = body as { success?: unknown; data?: Record<string, unknown> }
  if (record.success !== true || typeof record.data !== 'object' || record.data === null) return undefined
  const data = record.data
  const token = data.access_token
  const refreshToken = data.refresh_token
  const expires = data.access_expires_at
  const sessionObj = data.session as Record<string, unknown> | undefined
  const sid = sessionObj?.sid
  if (typeof token !== 'string' || !token
    || typeof refreshToken !== 'string' || !refreshToken
    || typeof sid !== 'string' || !sid
    || typeof expires !== 'number' || expires * 1000 <= Date.now()) {
    return undefined
  }
  return { token, refreshToken, sid, expires, owner }
}

function callbackHtml(title: string, message: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>`
    + '<style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;}'
    + '.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:28px 32px;max-width:420px;text-align:center;box-shadow:0 8px 24px rgba(15,23,42,.06);}'
    + 'h1{font-size:18px;margin:0 0 8px;}p{font-size:14px;color:#475569;margin:0;line-height:1.6;}</style></head>'
    + `<body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`
}

/**
 * Install the fixed account operations for the main application.
 * @param authorize - Validate the current product frame.
 */
export function installDianzi(authorize: (event: IpcMainInvokeEvent) => BrowserWindow) {
  let session: Session | undefined
  let restoring: Promise<boolean> | undefined
  let cancelPendingAuth: (() => void) | undefined

  async function restoreFromRefresh(owner: BrowserWindow): Promise<boolean> {
    const stored = loadStoredSession()
    if (!stored) return false
    try {
      const response = await fetch(platform + '/api/user/auth/desktop/refresh', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', 'X-Auth-Session': stored.sid },
        body: JSON.stringify({ refresh_token: stored.refreshToken, sid: stored.sid }),
      })
      if (response.status === 401 || response.status === 403) {
        clearStoredSession()
        return false
      }
      if (!response.ok || owner.isDestroyed()) return false
      const refreshed = parseSessionBundle(owner, await response.json())
      if (!refreshed) return false
      session = refreshed
      saveStoredSession({ refreshToken: refreshed.refreshToken, sid: refreshed.sid })
      return true
    } catch (error) {
      // Transient network errors preserve the stored refresh token for a later retry.
      void error
      return false
    }
  }

  async function authenticate(owner: BrowserWindow, mode: 'login' | 'register'): Promise<boolean> {
    cancelPendingAuth?.()
    const verifier = randomBytes(48).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const state = randomBytes(24).toString('base64url')

    return new Promise<boolean>((resolve) => {
      let settled = false
      let server: Server | undefined
      let timeout: ReturnType<typeof setTimeout> | undefined

      const finish = (ok: boolean) => {
        if (settled) return
        settled = true
        if (timeout) clearTimeout(timeout)
        owner.off('closed', onOwnerClosed)
        if (cancelPendingAuth === cancel) cancelPendingAuth = undefined
        if (server) {
          server.close()
          server = undefined
        }
        resolve(ok)
      }
      const onOwnerClosed = () => finish(false)
      const cancel = () => finish(false)
      cancelPendingAuth = cancel
      owner.once('closed', onOwnerClosed)

      server = createServer((req, res) => {
        const respondHtml = (status: number, title: string, message: string) => {
          res.writeHead(status, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          })
          res.end(callbackHtml(title, message))
        }

        if (req.method !== 'GET' || !req.url) {
          respondHtml(405, '请求无效', '请返回点子开工桌面端重试。')
          return
        }
        const address = server?.address()
        if (!address || typeof address === 'string') {
          respondHtml(500, '登录失败', '本地回调服务不可用。')
          finish(false)
          return
        }
        const redirectUri = `http://127.0.0.1:${address.port}/callback`
        const parsed = new URL(req.url, redirectUri)
        if (parsed.pathname !== '/callback') {
          respondHtml(404, '页面不存在', '请返回点子开工桌面端。')
          return
        }
        const code = parsed.searchParams.get('code') ?? ''
        const returnedState = parsed.searchParams.get('state') ?? ''
        if (!code || returnedState !== state) {
          respondHtml(400, '授权校验失败', '授权参数无效或已过期，请返回点子开工桌面端重新登录。')
          return
        }

        void (async () => {
          try {
            const response = await fetch(platform + '/api/user/auth/desktop/exchange', {
              method: 'POST',
              redirect: 'error',
              signal: AbortSignal.timeout(20000),
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code, code_verifier: verifier, redirect_uri: redirectUri }),
            })
            if (!response.ok || owner.isDestroyed()) {
              respondHtml(401, '登录失败', '授权码无效或已过期，请返回点子开工桌面端重试。')
              finish(false)
              return
            }
            const nextSession = parseSessionBundle(owner, await response.json())
            if (!nextSession) {
              respondHtml(401, '登录失败', '未能完成会话校验，请返回点子开工桌面端重试。')
              finish(false)
              return
            }
            session = nextSession
            saveStoredSession({ refreshToken: nextSession.refreshToken, sid: nextSession.sid })
            respondHtml(200, '登录成功', '已完成点子开工桌面端授权，您可以关闭此页面并返回应用。')
            if (!owner.isDestroyed()) {
              if (owner.isMinimized?.()) owner.restore?.()
              owner.show?.()
              owner.focus?.()
            }
            finish(true)
          } catch (error) {
            void error
            respondHtml(502, '网络异常', '连接点子开工服务失败，请返回桌面端重试。')
            finish(false)
          }
        })()
      })

      server.once('error', () => finish(false))
      server.listen(0, '127.0.0.1', () => {
        const address = server?.address()
        if (!address || typeof address === 'string' || owner.isDestroyed()) {
          finish(false)
          return
        }
        const redirectUri = `http://127.0.0.1:${address.port}/callback`
        const authUrl = new URL('/desktop-auth', platform)
        authUrl.searchParams.set('redirect_uri', redirectUri)
        authUrl.searchParams.set('code_challenge', challenge)
        authUrl.searchParams.set('state', state)
        if (mode === 'register') authUrl.searchParams.set('intent', 'register')
        timeout = setTimeout(() => finish(false), authTimeoutMs)
        void shell.openExternal(authUrl.toString()).catch(() => finish(false))
      })
    })
  }

  ipcMain.handle('dianzi:account', async (event, action: unknown, amount: unknown) => {
    const owner = authorize(event)
    if (action === 'login' || action === 'register') return authenticate(owner, action)
    if (action === 'unit') {
      const response = await fetch(platform + '/api/status', { redirect: 'error', signal: AbortSignal.timeout(15000) })
      return response.ok ? (await response.json())?.data?.quota_per_unit : undefined
    }
    if (action === 'overview' && (!session || session.owner !== owner || session.expires * 1000 <= Date.now() + 30000)) {
      if (owner.isDestroyed()) return
      restoring ??= restoreFromRefresh(owner).finally(() => { restoring = undefined })
      if (!await restoring) return null
    }
    const current = session
    if (!current || owner !== current.owner) return null
    const headers: Record<string, string> = { Authorization: 'Bearer ' + current.token }
    const init: RequestInit = { redirect: 'error', signal: AbortSignal.timeout(20000), headers }
    let url: string
    switch (action) {
      case 'overview':
        url = platform + '/api/user/self'
        break
      case 'usage':
        url = platform + '/api/log/self?page=1&page_size=10&type=2'
        break
      case 'logout':
        url = platform + '/api/user/sessions/' + encodeURIComponent(current.sid)
        init.method = 'DELETE'
        headers['X-Auth-Session'] = current.sid
        break
      case 'plans':
        url = platform + '/api/user/topup/info'
        break
      case 'amount':
      case 'pay':
        if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1) return
        url = platform + '/api/user/airwallex/' + action
        headers['Content-Type'] = 'application/json'
        init.method = 'POST'
        init.body = JSON.stringify(action === 'pay' ? { amount, payment_method: 'airwallex' } : { amount })
        break
      default: return
    }
    const res = await fetch(url, init)
    if (session !== current) return
    if (res.status === 401) {
      session = undefined
      if (action === 'logout') {
        clearStoredSession()
        return true
      }
      return null
    }
    if (!res.ok) return
    const body = await res.json()
    if (body?.success !== true || session !== current) return
    if (action === 'logout') {
      session = undefined
      clearStoredSession()
      return true
    }
    const data = body.data
    if (action === 'overview') {
      const { id, display_name, username, email, quota } = data
      return { id, display_name, username, email, quota }
    }
    if (action === 'usage') return data.items.map(({ model_name, quota, created_at }: Record<string, unknown>) =>
      ({ model_name, quota, created_at }))
    return data
  })
}
