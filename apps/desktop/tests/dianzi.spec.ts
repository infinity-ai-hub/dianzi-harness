/** Gateway window and IPC tests with a simulated first-party session. */
import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { installDianzi } from '../src/dianzi.ts'

const state = vi.hoisted(() => ({
  handle: vi.fn(), clearStorageData: vi.fn(), open: vi.fn(),
}))
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    ipcMain: { handle: state.handle },
    session: { fromPartition: () => ({ clearStorageData: state.clearStorageData, cookies: { get: async () => [] } }) },
    BrowserWindow: class extends EventEmitter {
      webContents = Object.assign(new EventEmitter(), {
        mainFrame: {}, ipc: new EventEmitter(), setWindowOpenHandler: vi.fn(),
        session: { setPermissionRequestHandler: vi.fn() },
        getURL: () => 'https://platform.dianzikaigong.com/profile',
        send: vi.fn(),
      })
      async loadURL(url: string) {
        state.open(url)
        const web = this.webContents
        web.emit('did-finish-load')
        expect(web.send).toHaveBeenCalledWith('dianzi:verify')
        web.ipc.emit('dianzi:verified', { senderFrame: web.mainFrame }, 'fixture', 'sid', Date.now() / 1000 + 600)
      }
      destroy() { this.emit('closed') }
    },
  }
})

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it.each(['login', 'register'])('isolates %s and calls only fixed authenticated gateway endpoints', async (action) => {
  const owner = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  installDianzi(() => owner as never)
  const invoke = state.handle.mock.calls[0]![1] as (event: object, command: string, amount?: number) => Promise<unknown>
  const fetch = vi.fn().mockImplementation(async () => Response.json({
    success: true, data: { id: 1, username: 'fixture', quota: 25, private: 'excluded' },
  }))
  vi.stubGlobal('fetch', fetch)
  expect(await invoke({}, 'overview')).toBeNull()
  expect(await invoke({}, action)).toBe(true)
  expect(state.open).toHaveBeenCalledWith('https://platform.dianzikaigong.com/' +
    (action === 'login' ? 'sign-in' : 'sign-up') + '?redirect=%2Fprofile')
  await invoke({}, 'pay', -1)
  await invoke({}, 'https://unrelated.example')
  expect(fetch).not.toHaveBeenCalled()
  expect(await invoke({}, 'overview')).toEqual({ id: 1, username: 'fixture', quota: 25 })
  expect(fetch).toHaveBeenCalledWith('https://platform.dianzikaigong.com/api/user/self',
    expect.objectContaining({ headers: { Authorization: 'Bearer fixture' }, redirect: 'error' }))
  await invoke({}, 'pay', 5)
  expect(fetch).toHaveBeenLastCalledWith('https://platform.dianzikaigong.com/api/user/airwallex/pay',
    expect.objectContaining({ body: '{"amount":5,"payment_method":"airwallex"}' }))
  expect(await invoke({}, 'logout')).toBe(true)
  expect(state.clearStorageData).toHaveBeenCalledOnce()
  expect(await invoke({}, 'overview')).toBeNull()
})
