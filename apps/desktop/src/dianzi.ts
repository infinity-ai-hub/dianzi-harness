/** Desktop account commands. Only the isolated platform window handles interactive authentication. */
import { BrowserWindow, ipcMain, session as electronSession, type IpcMainInvokeEvent } from 'electron'
import { fileURLToPath } from 'node:url'

const platform = 'https://platform.dianzikaigong.com'
type Session = { token: string; sid: string; expires: number; owner: BrowserWindow }

/**
 * Install the fixed account operations for the main application.
 * @param authorize - Validate the current product frame.
 */
export function installDianzi(authorize: (event: IpcMainInvokeEvent) => BrowserWindow) {
  let session: Session | undefined
  let popup: BrowserWindow | undefined
  let restoring: Promise<boolean> | undefined
  async function authenticate(owner: BrowserWindow, path: '/sign-in' | '/sign-up' | '/api/status') {
    const silent = path === '/api/status'
    if (popup) {
      if (popup.isVisible()) popup.focus()
      return false
    }
    const win = new BrowserWindow({
      show: !silent, parent: owner, width: 560, height: 730, autoHideMenuBar: true,
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'persist:dianzi-account',
        preload: fileURLToPath(new URL('./preload-dianzi.cjs', import.meta.url)),
      },
    })
    popup = win
    const web = win.webContents
    web.setWindowOpenHandler(() => ({ action: 'deny' }))
    web.session.setPermissionRequestHandler((_contents, _permission, callback) => { callback(false) })
    web.on('will-navigate', (event, url) => { if (new URL(url).origin !== platform) event.preventDefault() })
    return new Promise<boolean>((resolve) => {
      let verifying = false
      const verify = () => {
        const url = new URL(web.getURL())
        if (verifying || url.origin !== platform || !['/profile', '/dashboard', '/api/status'].includes(url.pathname)) return
        verifying = true
        web.send('dianzi:verify')
      }
      web.on('did-finish-load', verify)
      web.on('did-navigate-in-page', (_event, _url, main) => { if (main) verify() })
      web.ipc.on('dianzi:verified', (event, token: unknown, sid: unknown, expires: unknown) => {
        if (!verifying || event.senderFrame !== web.mainFrame || new URL(web.getURL()).origin !== platform) return
        if (typeof token === 'string' && token && typeof sid === 'string' && sid
          && typeof expires === 'number' && expires * 1000 > Date.now() && !owner.isDestroyed()) {
          session = { token, sid, expires, owner }
          resolve(true)
        }
        win.destroy()
      })
      const close = () => { if (!win.isDestroyed()) win.destroy() }
      const timeout = setTimeout(close, silent ? 20000 : 600000)
      owner.once('closed', close)
      win.once('closed', () => {
        clearTimeout(timeout)
        owner.off('closed', close)
        popup = undefined
        resolve(false)
      })
      void win.loadURL(platform + path + (silent ? '' : '?redirect=%2Fprofile')).catch(close)
    })
  }

  ipcMain.handle('dianzi:account', async (event, action: unknown, amount: unknown) => {
    const owner = authorize(event)
    if (action === 'login' || action === 'register') return authenticate(owner, action === 'login' ? '/sign-in' : '/sign-up')
    if (action === 'unit') {
      const response = await fetch(platform + '/api/status', { redirect: 'error', signal: AbortSignal.timeout(15000) })
      return response.ok ? (await response.json())?.data?.quota_per_unit : undefined
    }
    if (action === 'overview' && (!session || session.owner !== owner || session.expires * 1000 <= Date.now() + 30000)) {
      const hints = await electronSession.fromPartition('persist:dianzi-account').cookies.get({
        url: platform, name: 'new_api_has_session',
      })
      if (!hints.length) return null
      if (owner.isDestroyed()) return
      restoring ??= authenticate(owner, '/api/status').finally(() => { restoring = undefined })
      if (!await restoring) return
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
      return null
    }
    if (!res.ok) return
    const body = await res.json()
    if (body?.success !== true || session !== current) return
    if (action === 'logout') {
      session = undefined
      await electronSession.fromPartition('persist:dianzi-account').clearStorageData()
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
