/** Account discovery fixtures exercise the private credential and settings operations. */
import { afterEach, expect, it, vi } from 'vitest'
import { dianziModels } from '../src/dianzi-models.ts'

const origin = 'https://gateway.invalid'
const name = 'dianzi-harness'
afterEach(() => { vi.unstubAllGlobals() })

function setup(status?: number, previous?: object) {
  let state = status
  const gateway = vi.fn(async (url: string, init: RequestInit) => {
    const result = (data: object) => Response.json({ success: true, data })
    if (url === origin + '/api/token/search?keyword=' + name) {
      return result({ items: state === undefined ? [] : [{ id: 1, name, status: state }] })
    }
    if (url === origin + '/api/token/' && init.method === 'POST') {
      state = 1
      return result({})
    }
    if (url === origin + '/api/token/1/key') return result({ key: 'sk-fixture' })
    if (url === origin + '/v1/models' && new Headers(init.headers).get('Authorization') === 'Bearer sk-fixture') {
      return Response.json({ data: [
        { id: 'chat' }, { id: 'chat' }, { id: 'image', supported_endpoint_types: ['image-generation'] },
        { id: 'response', supported_endpoint_types: ['openai-response'] },
      ] })
    }
    throw new Error('Unexpected gateway operation')
  })
  vi.stubGlobal('fetch', gateway)
  const invoke = vi.fn(async (_request: { method: string; args: Record<string, unknown> }) => ({
    namespaces: [{ ns: 'llm-pi-ai', revision: 4, value: { providers: { [name]: previous } } }],
  }))
  const host = dianziModels(invoke)
  const sync = (allow: boolean) => host.sync(origin, 'session', async () => allow, () => true)
  return { sync, gateway, invoke }
}

it('creates a token only after consent and writes only compatible unique models', async () => {
  const { sync, gateway, invoke } = setup()
  expect(await sync(false)).toBe(false)
  expect(gateway).toHaveBeenCalledTimes(1)
  expect(await sync(true)).toBe(2)
  expect(gateway).toHaveBeenCalledWith(origin + '/api/token/', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"group":"auto"'),
  }))
  const writes = invoke.mock.calls.map(([request]) => request).filter(request => request.method !== 'describe')
  expect(writes).toMatchObject([
    { method: 'set', args: { ref: 'DSH_DIANZI_HARNESS_API_KEY', value: 'sk-fixture' } },
    { method: 'mutate', args: { expectedRevision: 4, ops: [
      { op: 'set', path: ['providers', name], value: { models: [{ id: 'chat' }, { id: 'response', api: 'openai-responses' }] } },
    ] } },
  ])
  expect(JSON.stringify(writes[1])).not.toContain('sk-fixture')
})

it('leaves a disabled token disabled and preserves an unrelated local profile', async () => {
  const disabled = setup(2)
  expect(await disabled.sync(true)).toBe(false)
  expect(disabled.gateway).toHaveBeenCalledTimes(1)
  expect(disabled.invoke).toHaveBeenCalledTimes(1)
  const custom = setup(1, { apiKeyEnv: 'CUSTOM' })
  expect(await custom.sync(true)).toBe(false)
  expect(custom.gateway).not.toHaveBeenCalled()
  expect(custom.invoke).toHaveBeenCalledTimes(1)
})

it.each(['repair', 'cancel', 'restricted', 'edited', 'empty'] as const)(
  'checks routing, consent and current permissions before updating an empty legacy token (%s)', async (scenario) => {
    const { invoke } = setup()
    const legacy = {
      id: 9, name, status: 1, group: '', unlimited_quota: true, remain_quota: 0, expired_time: -1,
      model_limits_enabled: scenario === 'restricted', model_limits: '', cross_group_retry: false,
      allow_ips: null, auto_groups: null,
    }
    let updated = false
    const gateway = vi.fn(async (url: string, init: RequestInit) => {
      const reply = (data: object) => Response.json({ success: true, data })
      if (url.endsWith('search?keyword=' + name)) return reply({ items: [legacy] })
      if (url.endsWith('/9/key')) return reply({ key: 'fixture' })
      if (url.endsWith('/v1/models')) return reply(updated ? [{ id: 'chat' }] : [])
      if (url.endsWith('/api/user/models?group=auto')) return reply(scenario === 'empty' ? [] : ['chat'])
      if (url.endsWith('/api/token/9')) return reply(scenario === 'edited' ? { ...legacy, allow_ips: '127.0.0.1' } : legacy)
      if (url.endsWith('/api/token/') && init.method === 'PUT') {
        updated = true
        return reply({})
      }
      throw new Error('Unexpected request')
    })
    vi.stubGlobal('fetch', gateway)
    const consent = vi.fn(async () => scenario !== 'cancel')
    expect(await dianziModels(invoke).sync(origin, 'session', consent, () => true)).toBe(scenario === 'repair' ? 1 : false)
    expect(updated).toBe(scenario === 'repair')
    if (updated) {
      expect(consent).toHaveBeenCalledWith('repair')
      expect(gateway).toHaveBeenCalledWith(origin + '/api/token/', expect.objectContaining({
        method: 'PUT', body: expect.stringContaining('"group":"auto"'),
      }))
      expect(gateway.mock.calls.filter(([url]) => url.endsWith('/v1/models'))).toHaveLength(2)
    } else expect(invoke).toHaveBeenCalledTimes(1)
  },
)

it('does not report a synced count when local settings reject the catalog', async () => {
  const { sync, invoke } = setup(1)
  const local = invoke.getMockImplementation()!
  invoke.mockImplementation(async (request) => {
    if (request.method === 'mutate') throw new Error('Settings conflict')
    return local(request)
  })
  expect(await sync(true)).toBe(false)
  expect(invoke.mock.calls.map(([request]) => request.method)).toEqual(['describe', 'set', 'mutate', 'unset'])
})
