/** Gateway model discovery and private Host writes for the desktop account. */
import { isDeepStrictEqual } from 'node:util'

const provider = 'dianzi-harness'
const ref = 'DSH_DIANZI_HARNESS_API_KEY'
const ns = 'llm-pi-ai'
const path = ['providers', provider]

type Invoke = (request: { namespace: string; method: string; args: Record<string, unknown> }, signal: AbortSignal) => Promise<unknown>

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid model service reply')
  return value as Record<string, unknown>
}

type Consent = (operation: 'create' | 'repair') => Promise<boolean>

function legacyToken(item: Record<string, unknown>) {
  return item.name === provider && item.status === 1 && item.group === '' && item.auto_groups === null
    && item.unlimited_quota === true && item.expired_time === -1 && item.remain_quota === 0
    && item.model_limits_enabled === false && item.model_limits === '' && (item.allow_ips === '' || item.allow_ips === null)
    && item.cross_group_retry === false
}

async function discover(origin: string, token: string, consent: Consent, active: () => boolean) {
  async function request(route: string, body?: object, bearer = token, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + route, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new Error('Gateway request failed')
    const result = object(await response.json())
    if (route.startsWith('/api/') && result.success !== true) throw new Error('Gateway rejected request')
    return result.data
  }
  async function find() {
    const { items } = object(await request('/api/token/search?keyword=' + provider))
    if (!Array.isArray(items)) throw new Error('Missing token list')
    const matches = items.map(object).filter(item => item.name === provider)
    if (matches.length > 1) throw new Error('Ambiguous model token')
    return matches[0]
  }
  let item = await find()
  if (!item) {
    if (!active() || !await consent('create') || !active()) return
    await request('/api/token/', { name: provider, group: 'auto', expired_time: -1, unlimited_quota: true })
    item = await find()
  }
  if (item?.status !== 1 || typeof item.id !== 'number' || !Number.isSafeInteger(item.id) || item.id <= 0) {
    throw new Error('Unavailable model token')
  }
  const { key } = object(await request('/api/token/' + item.id + '/key', {}))
  if (typeof key !== 'string' || !/^[!-~]+$/.test(key)) throw new Error('Invalid model token')
  const secret = key.startsWith('sk-') ? key : 'sk-' + key
  let entries = await request('/v1/models', undefined, secret)
  if (Array.isArray(entries) && !entries.length && legacyToken(item)) {
    const available = await request('/api/user/models?group=auto')
    if (Array.isArray(available) && available.length) {
      if (!active() || !await consent('repair') || !active()) return
      // The gateway replaces all editable fields on PUT. Recheck the token after the prompt.
      const current = object(await request('/api/token/' + item.id))
      if (current.id !== item.id || !legacyToken(current) || !active()) return
      await request('/api/token/', {
        id: item.id, name: provider, group: 'auto', expired_time: -1, unlimited_quota: true,
        allow_ips: current.allow_ips, model_limits_enabled: false, model_limits: '', cross_group_retry: false,
      }, token, 'PUT')
      entries = await request('/v1/models', undefined, secret)
    }
  }
  if (!Array.isArray(entries)) throw new Error('Invalid model list')
  const seen = new Set<string>()
  const models = []
  for (const entry of entries) {
    const { id, supported_endpoint_types: types } = object(entry)
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) continue
    if (types != null && !Array.isArray(types)) throw new Error('Invalid model endpoints')
    const chat = !types?.length || types.includes('openai')
    if (!chat && !types.includes('openai-response')) continue
    seen.add(id)
    models.push(chat ? { id } : { id, api: 'openai-responses' })
  }
  if (!models.length) {
    console.warn('Dianzi: no compatible models returned for the current token group')
    return
  }
  return { secret, models }
}

/**
 * Serialize credential and provider writes, including sign-out behind in-flight discovery.
 * @param invoke Authenticated local Host RPC.
 * @returns Sync returns the saved model count or false. Clear returns whether cleanup succeeded.
 */
export function dianziModels(invoke: Invoke) {
  let queue = Promise.resolve()
  function run<T>(task: () => Promise<T>) {
    const result = queue.then(task).catch(() => false as const)
    queue = result.then(() => undefined)
    return result
  }
  function rpc(namespace: string, method: string, args: Record<string, unknown>) {
    return invoke({ namespace, method, args }, AbortSignal.timeout(15000))
  }
  async function read() {
    const { namespaces } = object(await rpc('settings', 'describe', {}))
    if (!Array.isArray(namespaces)) throw new Error('Missing model settings')
    const section = namespaces.map(object).find(item => item.ns === ns)
    if (!section || !Number.isSafeInteger(section.revision)) throw new Error('Missing adapter')
    const previous = object(object(section.value).providers ?? {})[provider]
    return { previous, expectedRevision: section.revision }
  }
  const unset = () => rpc('credentials', 'unset', { ref })
  return {
    sync: (origin: string, token: string, consent: Consent, active: () => boolean) => run(async () => {
      const { previous, expectedRevision } = await read()
      if (previous !== undefined && (object(previous).apiKeyEnv !== ref || object(previous).baseURL !== origin + '/v1')) return false
      if (!active()) return false
      const catalog = await discover(origin, token, consent, active)
      if (!catalog || !active()) return false
      const value = {
        displayName: '点子开工', apiKeyEnv: ref, api: 'openai-completions',
        baseURL: origin + '/v1', models: catalog.models,
      }
      await rpc('credentials', 'set', { ref, value: catalog.secret })
      if (!isDeepStrictEqual(previous, value)) {
        try {
          await rpc('settings', 'mutate', { ns, expectedRevision, ops: [{ op: 'set', path, value }] })
        } catch (error) {
          if (previous === undefined) await unset()
          throw error
        }
      }
      return catalog.models.length
    }),
    clear: () => run(async () => {
      const { previous, expectedRevision } = await read()
      if (previous !== undefined && object(previous).apiKeyEnv !== ref) return true
      await unset()
      if (previous !== undefined) {
        await rpc('settings', 'mutate', { ns, expectedRevision, ops: [{ op: 'unset', path }] })
      }
      return true
    }),
  }
}
