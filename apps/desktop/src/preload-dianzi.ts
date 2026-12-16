/** Only the isolated platform window can request its own first-party session. */
import { ipcRenderer } from 'electron'

if (process.isMainFrame && location.origin === 'https://platform.dianzikaigong.com') {
  ipcRenderer.on('dianzi:verify', async () => {
    const refresh = async () => {
      const res = await fetch('/api/user/auth/refresh', {
        method: 'POST', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) return
      const body = await res.json()
      if (body?.success === true) return body.data
    }
    try {
      const auth = await refresh()
      if (typeof auth?.access_token !== 'string') throw new Error('Missing session')
      ipcRenderer.send('dianzi:verified', auth.access_token, auth.session?.sid, auth.access_expires_at)
    } catch {
      ipcRenderer.send('dianzi:verified')
    }
  })
}
