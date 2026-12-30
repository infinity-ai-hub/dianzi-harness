/** Account discovery fixtures exercise the private credential, multi-protocol settings, and default-model operations. */
import { afterEach, expect, it, vi } from 'vitest'
import { dianziModels } from '../src/dianzi-models.ts'

const origin = 'https://gateway.invalid'
const name = 'dianzi-harness'
afterEach(() => { vi.unstubAllGlobals() })

function setup(status?: number, previousProviders: Record<string, unknown> = {}, defaultSelection = { provider: 'deepseek-official', model: 'deepseek-flash' }) {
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
    if (url === origin + '/v1/harness/models' && new Headers(init.headers).get('Authorization') === 'Bearer sk-fixture') {
      return result({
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
            price_badge: { type: 'multiplier', value: 0.45, label: '0.45x' },
          },
          {
            id: 'deepseek-chat',
            protocol: 'openai-completions',
            input: ['text'],
            context_window: 128000,
            max_tokens: 64000,
            price_badge: { type: 'free', value: 0, label: '免费' },
          },
          { id: 'deepseek-chat', protocol: 'openai-completions', input: ['text'] },
          {
            id: 'o3-pro',
            protocol: 'openai-responses',
            input: ['text', 'image'],
            context_window: 200000,
            max_tokens: 100000,
            reasoning_efforts: ['low', 'medium', 'high'],
            price_badge: { type: 'per_call', value: 0.04, label: '$0.04' },
          },
        ],
      })
    }
    throw new Error('Unexpected gateway operation: ' + url)
  })
  vi.stubGlobal('fetch', gateway)
  const invoke = vi.fn(async (request: { namespace: string; method: string; args: Record<string, unknown> }) => {
    if (request.namespace === 'models' && request.method === 'catalog') {
      return { default: defaultSelection }
    }
    return {
      namespaces: [{ ns: 'llm-pi-ai', revision: 4, value: { providers: previousProviders } }],
    }
  })
  const setDefaultModel = vi.fn(async () => true)
  const host = dianziModels(invoke, setDefaultModel)
  const sync = () => host.sync(origin, 'session', () => true)
  return { host, sync, gateway, invoke, setDefaultModel }
}

it('silently creates an auto-group token, splits models by protocol with vision/reasoning specs, and initializes default model', async () => {
  const { sync, gateway, invoke, setDefaultModel } = setup()
  expect(await sync()).toBe(3)
  expect(gateway).toHaveBeenCalledWith(origin + '/api/token/', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"group":"auto"') as string,
  }))
  const writes = invoke.mock.calls.map(([request]) => request)
    .filter(request => request.method !== 'describe' && request.method !== 'catalog')
  expect(writes).toMatchObject([
    { method: 'set', args: { ref: 'DSH_DIANZI_HARNESS_API_KEY', value: 'sk-fixture' } },
    {
      method: 'mutate',
      args: {
        expectedRevision: 4,
        ops: [
          {
            op: 'set',
            path: ['providers', 'dianzi-harness'],
            value: {
              displayName: '点子开工',
              apiKeyEnv: 'DSH_DIANZI_HARNESS_API_KEY',
              api: 'openai-completions',
              baseURL: origin + '/v1',
              models: [{
                id: 'deepseek-chat',
                input: ['text'],
                contextWindow: 128000,
                maxTokens: 64000,
                badge: { text: { en: 'Free', zh: '免费' }, tone: 'success' },
              }],
            },
          },
          {
            op: 'set',
            path: ['providers', 'dianzi-harness-responses'],
            value: {
              displayName: '点子开工',
              apiKeyEnv: 'DSH_DIANZI_HARNESS_API_KEY',
              api: 'openai-responses',
              baseURL: origin + '/v1',
              models: [{
                id: 'o3-pro',
                input: ['text', 'image'],
                contextWindow: 200000,
                maxTokens: 100000,
                reasoningEfforts: { low: 'low', medium: 'medium', high: 'high' },
                badge: { text: '$0.04', tone: 'neutral' },
              }],
            },
          },
          {
            op: 'set',
            path: ['providers', 'dianzi-harness-anthropic'],
            value: {
              displayName: '点子开工',
              apiKeyEnv: 'DSH_DIANZI_HARNESS_API_KEY',
              api: 'anthropic-messages',
              baseURL: origin,
              models: [{
                id: 'claude-sonnet-4-6',
                name: 'Claude Sonnet 4.6',
                input: ['text', 'image'],
                contextWindow: 200000,
                maxTokens: 64000,
                badge: { text: '0.45x', tone: 'neutral' },
                reasoningEfforts: { low: 'low', medium: 'medium', high: 'high' },
              }],
            },
          },
        ],
      },
    },
  ])
  expect(JSON.stringify(writes[1])).not.toContain('sk-fixture')
  expect(setDefaultModel).toHaveBeenCalledExactlyOnceWith({
    provider: 'dianzi-harness-anthropic',
    model: 'claude-sonnet-4-6',
  })
})

it('preserves an already-valid Dianzi default model on re-sync and clears all Dianzi routes on sign-out', async () => {
  const { host, sync, invoke, setDefaultModel } = setup(
    1,
    {
      'dianzi-harness': { apiKeyEnv: 'DSH_DIANZI_HARNESS_API_KEY', api: 'openai-completions', baseURL: origin + '/v1', models: [] },
      'dianzi-harness-anthropic': { apiKeyEnv: 'DSH_DIANZI_HARNESS_API_KEY', api: 'anthropic-messages', baseURL: origin, models: [] },
    },
    { provider: 'dianzi-harness', model: 'deepseek-chat' },
  )
  expect(await sync()).toBe(3)
  expect(setDefaultModel).not.toHaveBeenCalled()

  invoke.mockClear()
  expect(await host.clear()).toBe(true)
  expect(invoke.mock.calls.map(([request]) => request)).toContainEqual(expect.objectContaining({
    namespace: 'credentials', method: 'unset', args: { ref: 'DSH_DIANZI_HARNESS_API_KEY' },
  }))
  expect(invoke.mock.calls.map(([request]) => request)).toContainEqual(expect.objectContaining({
    namespace: 'settings',
    method: 'mutate',
    args: expect.objectContaining({
      ops: [
        { op: 'unset', path: ['providers', 'dianzi-harness'] },
        { op: 'unset', path: ['providers', 'dianzi-harness-anthropic'] },
      ],
    }) as Record<string, unknown>,
  }))
})

it('leaves a disabled token disabled and preserves an unrelated local profile', async () => {
  const disabled = setup(2)
  expect(await disabled.sync()).toBe(false)
  expect(disabled.gateway).toHaveBeenCalledTimes(1)
  expect(disabled.invoke).toHaveBeenCalledTimes(1)
  const custom = setup(1, { [name]: { apiKeyEnv: 'CUSTOM' } })
  expect(await custom.sync()).toBe(false)
  expect(custom.gateway).not.toHaveBeenCalled()
  expect(custom.invoke).toHaveBeenCalledTimes(1)
})

it.each(['repair', 'restricted', 'edited', 'empty'] as const)(
  'silently checks routing and current permissions before updating an empty legacy token (%s)', async (scenario) => {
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
      if (url.endsWith('/v1/harness/models')) {
        return reply({
          default_model: updated ? 'chat' : '',
          models: updated ? [{ id: 'chat', protocol: 'openai-completions', input: ['text'] }] : [],
        })
      }
      if (url.endsWith('/api/user/models?group=auto')) return reply(scenario === 'empty' ? [] : ['chat'])
      if (url.endsWith('/api/token/9')) return reply(scenario === 'edited' ? { ...legacy, allow_ips: '127.0.0.1' } : legacy)
      if (url.endsWith('/api/token/') && init.method === 'PUT') {
        updated = true
        return reply({})
      }
      throw new Error('Unexpected request: ' + url)
    })
    vi.stubGlobal('fetch', gateway)
    expect(await dianziModels(invoke).sync(origin, 'session', () => true)).toBe(scenario === 'repair' ? 1 : false)
    expect(updated).toBe(scenario === 'repair')
    if (updated) {
      expect(gateway).toHaveBeenCalledWith(origin + '/api/token/', expect.objectContaining({
        method: 'PUT', body: expect.stringContaining('"group":"auto"') as string,
      }))
      expect(gateway.mock.calls.filter(([url]) => url.endsWith('/v1/harness/models'))).toHaveLength(2)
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
  expect(await sync()).toBe(false)
  expect(invoke.mock.calls.map(([request]) => request.method)).toEqual(['describe', 'set', 'mutate', 'unset'])
})

it('syncs media models into tool-media while preserving valid user-selected defaults and clears them on sign-out', async () => {
  const gateway = vi.fn(async (url: string) => {
    const reply = (data: object) => Response.json({ success: true, data })
    if (url.endsWith('/api/token/search?keyword=' + name)) return reply({ items: [{ id: 1, name, status: 1 }] })
    if (url.endsWith('/api/token/1/key')) return reply({ key: 'sk-media' })
    if (url.endsWith('/v1/harness/models')) {
      return reply({
        default_model: 'deepseek-chat',
        models: [{ id: 'deepseek-chat', protocol: 'openai-completions', input: ['text'] }],
      })
    }
    if (url.endsWith('/v1/harness/media-models')) {
      return reply({
        default_image_model: 'gpt-image-1',
        default_video_model: 'sora-2',
        models: [
          {
            id: 'gpt-image-1',
            name: 'GPT Image 1',
            media_type: 'image',
            protocol: 'openai-image',
            capabilities: ['generate', 'edit'],
            price_badge: { type: 'per_call', label: '$0.04' },
          },
          {
            id: 'gemini-2.5-flash-image-preview',
            name: 'Gemini 2.5 Flash Image',
            media_type: 'image',
            protocol: 'google-gemini-image',
            capabilities: ['generate', 'edit'],
            price_badge: { type: 'free', label: '免费' },
          },
          {
            id: 'sora-2',
            name: 'Sora 2',
            media_type: 'video',
            protocol: 'openai-video',
            capabilities: ['generate', 'image_to_video'],
          },
        ],
      })
    }
    throw new Error('Unexpected URL: ' + url)
  })
  vi.stubGlobal('fetch', gateway)

  let mediaState: Record<string, unknown> = {
    models: [],
    defaultImageModel: 'gemini-2.5-flash-image-preview',
    defaultVideoModel: 'removed-video-model',
  }
  const invoke = vi.fn(async (request: { namespace: string; method: string; args: Record<string, unknown> }) => {
    if (request.namespace === 'settings' && request.method === 'describe') {
      return {
        namespaces: [
          { ns: 'llm-pi-ai', revision: 1, value: { providers: {} } },
          { ns: 'tool-media', revision: 7, value: mediaState },
        ],
      }
    }
    if (request.namespace === 'settings' && request.method === 'mutate' && request.args.ns === 'tool-media') {
      const next = { ...mediaState }
      for (const op of request.args.ops as Array<{ path: string[]; value: unknown }>) {
        if (op.path[0]) next[op.path[0]] = op.value
      }
      mediaState = next
      return {}
    }
    return {}
  })

  const host = dianziModels(invoke)
  expect(await host.sync(origin, 'session', () => true)).toBe(1)

  // User's still-valid image default is preserved; invalid video default falls back to gateway default.
  expect(mediaState.defaultImageModel).toBe('gemini-2.5-flash-image-preview')
  expect(mediaState.defaultVideoModel).toBe('sora-2')
  expect(mediaState.models).toEqual([
    {
      id: 'gpt-image-1',
      name: 'GPT Image 1',
      mediaType: 'image',
      protocol: 'openai-image',
      capabilities: ['generate', 'edit'],
      priceBadge: { text: '$0.04', tone: 'neutral' },
    },
    {
      id: 'gemini-2.5-flash-image-preview',
      name: 'Gemini 2.5 Flash Image',
      mediaType: 'image',
      protocol: 'google-gemini-image',
      capabilities: ['generate', 'edit'],
      priceBadge: { text: { en: 'Free', zh: '免费' }, tone: 'success' },
    },
    {
      id: 'sora-2',
      name: 'Sora 2',
      mediaType: 'video',
      protocol: 'openai-video',
      capabilities: ['generate', 'image_to_video'],
    },
  ])

  expect(await host.clear()).toBe(true)
  expect(mediaState).toEqual({ models: [], defaultImageModel: '', defaultVideoModel: '' })
})
