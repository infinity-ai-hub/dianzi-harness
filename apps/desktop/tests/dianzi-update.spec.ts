import { describe, expect, it } from 'vitest'
import { checkDianziUpdate, DEFAULT_DIANZI_UPDATE_ORIGIN, resolveDianziUpdateOrigin } from '../src/dianzi-update.ts'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText: status === 200 ? 'OK' : 'Not Found',
    headers: { 'content-type': 'application/json' },
  })
}

describe('dianzi-update', () => {
  it('defaults to the configured Cloudflare R2 public origin', () => {
    expect(resolveDianziUpdateOrigin('')).toBe(DEFAULT_DIANZI_UPDATE_ORIGIN)
    expect(resolveDianziUpdateOrigin('https://harness-desktop.dzfile.com/')).toBe('https://harness-desktop.dzfile.com')
    expect(() => resolveDianziUpdateOrigin('http://example.com')).toThrow('https:')
  })

  it('returns available when R2 manifest has a newer version and matching platform download', async () => {
    let requestedUrl = ''
    const result = await checkDianziUpdate({
      currentVersion: '0.3.0-rc.3',
      platform: 'darwin',
      arch: 'arm64',
      fetchImpl: async (input) => {
        requestedUrl = String(input)
        return jsonResponse({
          version: '0.3.1',
          notes: '修复若干问题',
          downloads: {
            'darwin-arm64': '/releases/0.3.1/dianzi-0.3.1-arm64.dmg',
            'win32-x64': 'https://harness-desktop.dzfile.com/releases/0.3.1/dianzi-0.3.1-x64.exe',
          },
        })
      },
    })
    expect(requestedUrl).toBe('https://harness-desktop.dzfile.com/releases/latest.json')
    expect(result).toEqual({
      kind: 'available',
      release: {
        version: '0.3.1',
        downloadUrl: 'https://harness-desktop.dzfile.com/releases/0.3.1/dianzi-0.3.1-arm64.dmg',
        notes: '修复若干问题',
      },
    })
  })

  it('returns current when installed version is already up to date', async () => {
    const result = await checkDianziUpdate({
      currentVersion: '0.3.1',
      platform: 'win32',
      arch: 'x64',
      fetchImpl: async () => jsonResponse({
        version: '0.3.1',
        downloads: { 'win32-x64': 'https://harness-desktop.dzfile.com/releases/0.3.1/dianzi-0.3.1-x64.exe' },
      }),
    })
    expect(result).toEqual({ kind: 'current', latestVersion: '0.3.1' })
  })

  it('throws on non-OK HTTP status or invalid manifest version', async () => {
    await expect(checkDianziUpdate({
      currentVersion: '0.3.0',
      fetchImpl: async () => jsonResponse({ error: 'missing' }, 404),
    })).rejects.toThrow('404')

    await expect(checkDianziUpdate({
      currentVersion: '0.3.0',
      fetchImpl: async () => jsonResponse({ version: 'not-a-semver' }),
    })).rejects.toThrow('invalid')
  })
})
