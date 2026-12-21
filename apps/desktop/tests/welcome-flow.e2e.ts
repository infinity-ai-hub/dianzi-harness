/** Built Desktop Host acceptance; run after the repository build, without provider credentials. */

import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DesktopHostProcess } from '../src/host-process.ts'
import { connectDesktopWelcome, type DesktopWelcomeBackend } from '../src/welcome-backend.ts'
import { builtHost, prepareDesktopHome } from './harness.ts'

afterEach(() => { vi.unstubAllEnvs() })

async function mockPlatform() {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/token/search?keyword=dianzi-harness') {
      res.end(JSON.stringify({ success: true, data: { items: [{ name: 'dianzi-harness', id: 7, status: 1 }] } }))
      return
    }
    if (req.url === '/api/token/7/key' && req.method === 'POST') {
      res.end(JSON.stringify({ success: true, data: { key: 'fixture' } }))
      return
    }
    if (req.url === '/v1/harness/models' && req.headers.authorization === 'Bearer sk-fixture') {
      res.end(JSON.stringify({
        success: true,
        data: {
          default_model: 'claude-sonnet-4-6',
          models: [
            {
              id: 'claude-sonnet-4-6',
              name: 'Claude Sonnet 4.6',
              protocol: 'anthropic-messages',
              input: ['text', 'image'],
              context_window: 200000,
              max_tokens: 64000,
              reasoning_efforts: ['low', 'medium', 'high'],
            },
            { id: 'example-chat', protocol: 'openai-completions', input: ['text'] },
            { id: 'example-response', protocol: 'openai-responses', input: ['text', 'image'] },
          ],
        },
      }))
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('missing mock listener')
  const origin = `http://127.0.0.1:${String(address.port)}`
  return {
    origin,
    close: () => new Promise<void>((resolve) => { server.close(() => { resolve() }); server.closeAllConnections() }),
  }
}

describe.skipIf(!existsSync(builtHost))('built Desktop Dianzi flow', () => {
  it('syncs Dianzi models with multi-protocol & default model persistence across Host restarts', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-desktop-welcome-'))
    let host: DesktopHostProcess | undefined
    const platform = await mockPlatform()
    try {
      const { home, project, paths } = await prepareDesktopHome(root)
      const nodeBin = join(root, 'runtime/primary-runtime/dependencies/node/bin')
      mkdirSync(nodeBin, { recursive: true })
      cpSync(process.execPath, join(nodeBin, process.platform === 'win32' ? 'node.exe' : 'node'))
      writeFileSync(join(paths.profile, 'cordis.patch.yml'), '- id: webserver\n  config:\n    host: 127.0.0.1\n    port: 0\n')
      let backend: DesktopWelcomeBackend
      const restart = async (): Promise<void> => {
        await host?.stop()
        host = new DesktopHostProcess(process.execPath, project, paths.profile, {
          primaryRuntime: join(root, 'runtime', 'primary-runtime'),
        })
        const { url, authenticationCookie } = await host.start()
        backend = connectDesktopWelcome(url, authenticationCookie, fetch, selection => host!.setDefaultModel(selection))
      }
      const status = async () => backend.read()
      const fingerprint = (): string => createHash('sha256')
        .update(readFileSync(join(home, '.credentials.yaml'))).digest('hex')
      await restart()
      expect(await status()).toMatchObject({ loggedIn: false, hasApiKey: false, localePreference: null })
      expect(await backend!.models.sync(platform.origin, 'fixture-session', () => true)).toBe(3)
      await expect.poll(async () => (await status()).hasApiKey).toBe(true)
      await restart()
      expect((await status()).hasApiKey).toBe(true)
      expect(await backend!.models.clear()).toBe(true)
      await expect.poll(async () => (await status()).hasApiKey).toBe(false)
      const before = fingerprint()
      await host!.stop()
      writeFileSync(join(paths.profile, 'cordis.patch.yml'),
        readFileSync(join(paths.profile, 'cordis.patch.yml'), 'utf8') + '- id: locale\n  config:\n    preference: zh\n')
      await restart()
      expect(await status()).toMatchObject({ hasApiKey: false, localePreference: 'zh' })
      expect(fingerprint()).toBe(before)
      // A handle left open after acknowledged teardown must not fail the update handoff.
      vi.stubEnv('NODE_OPTIONS', `--import=data:text/javascript,${encodeURIComponent(
        "process.on('message', message => { if (message?.type === 'shutdown') setInterval(() => {}, 1000) })")}`)
      await restart()
      await host!.stop(true)
    } finally {
      await host?.stop()
      await platform.close()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
