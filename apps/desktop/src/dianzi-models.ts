/** Gateway model discovery and private Host writes for the desktop account. */
import { isDeepStrictEqual } from 'node:util'

const tokenName = 'dianzi-harness'
const ref = 'DSH_DIANZI_HARNESS_API_KEY'
const ns = 'llm-pi-ai'
const mediaNs = 'tool-media'

type SupportedProtocol = 'openai-completions' | 'openai-responses' | 'anthropic-messages' | 'google-generative-ai'
type SupportedMediaProtocol = 'openai-image' | 'google-gemini-image' | 'openai-video'

const ROUTES: Record<SupportedProtocol, { readonly key: string; readonly baseURL: (origin: string) => string }> = {
  'openai-completions': { key: 'dianzi-harness', baseURL: origin => origin + '/v1' },
  'openai-responses': { key: 'dianzi-harness-responses', baseURL: origin => origin + '/v1' },
  'anthropic-messages': { key: 'dianzi-harness-anthropic', baseURL: origin => origin },
  'google-generative-ai': { key: 'dianzi-harness-gemini', baseURL: origin => origin + '/v1beta' },
}

const ALL_ROUTE_KEYS = Object.values(ROUTES).map(route => route.key)
const REASONING_LEVELS = new Set(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const GEMINI_REASONING_LEVELS = new Set(['minimal', 'low', 'medium', 'high', 'xhigh'])

type Invoke = (request: { namespace: string; method: string; args: Record<string, unknown> }, signal: AbortSignal) => Promise<unknown>
type SetDefaultModel = (selection: { readonly provider: string; readonly model: string }) => Promise<boolean>

interface ModelBadge {
  readonly text: string | { readonly en: string; readonly zh: string }
  readonly tone: 'neutral' | 'success'
}

interface ModelProfile {
  readonly id: string
  readonly name?: string
  readonly input: readonly ('text' | 'image')[]
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly reasoningEfforts?: Record<string, string>
  readonly badge?: ModelBadge
}

interface MediaModelProfile {
  readonly id: string
  readonly name?: string
  readonly mediaType: 'image' | 'video'
  readonly protocol: SupportedMediaProtocol
  readonly capabilities: readonly string[]
  readonly priceBadge?: ModelBadge
}

interface MediaCatalogDiscovery {
  readonly models: readonly MediaModelProfile[]
  readonly defaultImageModel: string
  readonly defaultVideoModel: string
}

function isSupportedMediaProtocol(value: unknown): value is SupportedMediaProtocol {
  return value === 'openai-image' || value === 'google-gemini-image' || value === 'openai-video'
}

function parseMediaCatalog(raw: unknown): MediaCatalogDiscovery | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const data = raw as Record<string, unknown>
  if (!Array.isArray(data.models)) return undefined

  const seen = new Set<string>()
  const models: MediaModelProfile[] = []
  for (const rawEntry of data.models) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue
    const entry = rawEntry as Record<string, unknown>
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    if (!id || seen.has(id)) continue
    const mediaType = entry.media_type === 'image' || entry.media_type === 'video' ? entry.media_type : undefined
    const protocol = isSupportedMediaProtocol(entry.protocol) ? entry.protocol : undefined
    if (!mediaType || !protocol) continue

    seen.add(id)
    const name = typeof entry.name === 'string' && entry.name.trim() && entry.name.trim() !== id
      ? entry.name.trim() : undefined
    const capabilities = Array.isArray(entry.capabilities)
      ? entry.capabilities.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
    const priceBadge = parsePriceBadge(entry.price_badge)
    models.push({
      id,
      ...(name === undefined ? {} : { name }),
      mediaType,
      protocol,
      capabilities,
      ...(priceBadge === undefined ? {} : { priceBadge }),
    })
  }

  const defaultImageRaw = typeof data.default_image_model === 'string' ? data.default_image_model.trim() : ''
  const defaultVideoRaw = typeof data.default_video_model === 'string' ? data.default_video_model.trim() : ''
  const imageIds = new Set(models.filter(item => item.mediaType === 'image').map(item => item.id))
  const videoIds = new Set(models.filter(item => item.mediaType === 'video').map(item => item.id))
  const defaultImageModel = imageIds.has(defaultImageRaw)
    ? defaultImageRaw
    : (models.find(item => item.mediaType === 'image')?.id ?? '')
  const defaultVideoModel = videoIds.has(defaultVideoRaw)
    ? defaultVideoRaw
    : (models.find(item => item.mediaType === 'video')?.id ?? '')

  return { models, defaultImageModel, defaultVideoModel }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid model service reply')
  return value as Record<string, unknown>
}

function isSupportedProtocol(value: unknown): value is SupportedProtocol {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROUTES, value)
}

function parseReasoningEfforts(raw: unknown, protocol: SupportedProtocol): Record<string, string> | undefined {
  if (!Array.isArray(raw)) return undefined
  const allowed = protocol === 'google-generative-ai' ? GEMINI_REASONING_LEVELS : REASONING_LEVELS
  const efforts: Record<string, string> = {}
  let count = 0
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item) || Object.prototype.hasOwnProperty.call(efforts, item)) continue
    efforts[item] = item
    count++
  }
  return count > 0 ? efforts : undefined
}

function parsePriceBadge(raw: unknown): ModelBadge | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const badge = raw as Record<string, unknown>
  const type = typeof badge.type === 'string' ? badge.type.trim() : ''
  const label = typeof badge.label === 'string' ? badge.label.trim() : ''
  if (type === 'free') {
    return { text: { en: 'Free', zh: '免费' }, tone: 'success' }
  }
  if ((type === 'multiplier' || type === 'per_call') && label.length > 0) {
    return { text: label, tone: 'neutral' }
  }
  return undefined
}

function legacyToken(item: Record<string, unknown>) {
  return item.name === tokenName && item.status === 1 && item.group === '' && item.auto_groups === null
    && item.unlimited_quota === true && item.expired_time === -1 && item.remain_quota === 0
    && item.model_limits_enabled === false && item.model_limits === '' && (item.allow_ips === '' || item.allow_ips === null)
    && item.cross_group_retry === false
}

async function discover(origin: string, token: string, active: () => boolean) {
  async function request(route: string, body?: object, bearer = token, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + route, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new Error('Gateway request failed')
    const result = object(await response.json())
    if (result.success !== true) throw new Error('Gateway rejected request')
    return result.data
  }
  async function find() {
    const { items } = object(await request('/api/token/search?keyword=' + tokenName))
    if (!Array.isArray(items)) throw new Error('Missing token list')
    const matches = items.map(object).filter(item => item.name === tokenName)
    if (matches.length > 1) throw new Error('Ambiguous model token')
    return matches[0]
  }
  let item = await find()
  if (!item) {
    if (!active()) return
    await request('/api/token/', { name: tokenName, group: 'auto', expired_time: -1, unlimited_quota: true })
    item = await find()
  }
  if (item?.status !== 1 || typeof item.id !== 'number' || !Number.isSafeInteger(item.id) || item.id <= 0) {
    throw new Error('Unavailable model token')
  }
  const { key } = object(await request(`/api/token/${String(item.id)}/key`, {}))
  if (typeof key !== 'string' || !/^[!-~]+$/.test(key)) throw new Error('Invalid model token')
  const secret = key.startsWith('sk-') ? key : 'sk-' + key

  let catalogData = object(await request('/v1/harness/models', undefined, secret))
  let entries = catalogData.models
  if (Array.isArray(entries) && !entries.length && legacyToken(item)) {
    const available = await request('/api/user/models?group=auto')
    if (Array.isArray(available) && available.length) {
      if (!active()) return
      const current = object(await request(`/api/token/${String(item.id)}`))
      if (current.id !== item.id || !legacyToken(current) || !active()) return
      await request('/api/token/', {
        id: item.id, name: tokenName, group: 'auto', expired_time: -1, unlimited_quota: true,
        allow_ips: current.allow_ips, model_limits_enabled: false, model_limits: '', cross_group_retry: false,
      }, token, 'PUT')
      catalogData = object(await request('/v1/harness/models', undefined, secret))
      entries = catalogData.models
    }
  }
  if (!Array.isArray(entries)) throw new Error('Invalid model list')

  const seen = new Set<string>()
  const byProtocol = new Map<SupportedProtocol, ModelProfile[]>()
  const routeByModelId = new Map<string, string>()
  let firstSelection: { provider: string; model: string } | undefined

  for (const rawEntry of entries) {
    const entry = object(rawEntry)
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    if (!id || seen.has(id)) continue
    const protocol: SupportedProtocol = entry.protocol === undefined
      ? 'openai-completions'
      : isSupportedProtocol(entry.protocol) ? entry.protocol : 'openai-completions'
    if (entry.protocol !== undefined && !isSupportedProtocol(entry.protocol)) continue

    seen.add(id)
    const input: readonly ('text' | 'image')[] = Array.isArray(entry.input) && entry.input.includes('image')
      ? ['text', 'image']
      : ['text']
    const name = typeof entry.name === 'string' && entry.name.trim() && entry.name.trim() !== id
      ? entry.name.trim() : undefined
    const contextWindow = typeof entry.context_window === 'number' && Number.isSafeInteger(entry.context_window) && entry.context_window > 0
      ? entry.context_window : undefined
    const maxTokens = typeof entry.max_tokens === 'number' && Number.isSafeInteger(entry.max_tokens) && entry.max_tokens > 0
      ? entry.max_tokens : undefined
    const reasoningEfforts = parseReasoningEfforts(entry.reasoning_efforts, protocol)
    const badge = parsePriceBadge(entry.price_badge)

    const profile: ModelProfile = {
      id,
      ...(name === undefined ? {} : { name }),
      input,
      ...(contextWindow === undefined ? {} : { contextWindow }),
      ...(maxTokens === undefined ? {} : { maxTokens }),
      ...(reasoningEfforts === undefined ? {} : { reasoningEfforts }),
      ...(badge === undefined ? {} : { badge }),
    }
    const list = byProtocol.get(protocol) ?? []
    list.push(profile)
    byProtocol.set(protocol, list)

    const routeKey = ROUTES[protocol].key
    routeByModelId.set(id, routeKey)
    firstSelection ??= { provider: routeKey, model: id }
  }

  if (seen.size === 0) {
    console.warn('Dianzi: no compatible models returned for the current token group')
    return
  }

  const preferredId = typeof catalogData.default_model === 'string' ? catalogData.default_model.trim() : ''
  const preferredRoute = preferredId ? routeByModelId.get(preferredId) : undefined
  const defaultSelection = preferredRoute !== undefined
    ? { provider: preferredRoute, model: preferredId }
    : firstSelection

  let rawMedia: unknown
  try {
    rawMedia = await request('/v1/harness/media-models', undefined, secret)
  } catch (_mediaDiscoverError) {
    // Gracefully degrade when connecting to an older gateway without /v1/harness/media-models.
  }
  const mediaCatalog = parseMediaCatalog(rawMedia)

  return { secret, byProtocol, count: seen.size, routeByModelId, defaultSelection, mediaCatalog }
}

/**
 * Serialize credential and provider writes, including sign-out behind in-flight discovery.
 * @param invoke - Authenticated local Host RPC.
 * @param setDefaultModel - Optional Host IPC writer for persisting the deployment default model.
 * @returns Sync returns the saved model count or false. Clear returns whether cleanup succeeded.
 */
export function dianziModels(invoke: Invoke, setDefaultModel?: SetDefaultModel) {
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
    const all = namespaces.map(object)
    const section = all.find(item => item.ns === ns)
    if (!section || !Number.isSafeInteger(section.revision)) throw new Error('Missing adapter')
    const providers = object(object(section.value).providers ?? {})
    const mediaSection = all.find(item => item.ns === mediaNs)
    const media = mediaSection && Number.isSafeInteger(mediaSection.revision)
      ? { value: object(mediaSection.value ?? {}), expectedRevision: mediaSection.revision as number }
      : undefined
    return { providers, expectedRevision: section.revision, media }
  }
  const unset = () => rpc('credentials', 'unset', { ref })
  return {
    sync: (origin: string, token: string, active: () => boolean) => run(async () => {
      const { providers: existingProviders, expectedRevision, media: existingMedia } = await read()
      for (const [protocol, route] of Object.entries(ROUTES) as [SupportedProtocol, typeof ROUTES[SupportedProtocol]][]) {
        const previous = existingProviders[route.key]
        if (previous !== undefined) {
          const prevObj = object(previous)
          if (prevObj.apiKeyEnv !== ref || prevObj.baseURL !== route.baseURL(origin) || prevObj.api !== protocol) {
            return false
          }
        }
      }
      if (!active()) return false
      const catalog = await discover(origin, token, active)
      if (!catalog || !active()) return false

      const nextProfiles = new Map<string, Record<string, unknown>>()
      for (const [protocol, models] of catalog.byProtocol) {
        const route = ROUTES[protocol]
        nextProfiles.set(route.key, {
          displayName: '点子开工',
          apiKeyEnv: ref,
          api: protocol,
          baseURL: route.baseURL(origin),
          models,
        })
      }

      const ops: Record<string, unknown>[] = []
      const hadAnyPrevious = ALL_ROUTE_KEYS.some(key => existingProviders[key] !== undefined)
      for (const key of ALL_ROUTE_KEYS) {
        const previous = existingProviders[key]
        const next = nextProfiles.get(key)
        if (next !== undefined) {
          if (!isDeepStrictEqual(previous, next)) {
            ops.push({ op: 'set', path: ['providers', key], value: next })
          }
        } else if (previous !== undefined) {
          ops.push({ op: 'unset', path: ['providers', key] })
        }
      }

      await rpc('credentials', 'set', { ref, value: catalog.secret })
      if (ops.length > 0) {
        try {
          await rpc('settings', 'mutate', { ns, expectedRevision, ops })
        } catch (error) {
          if (!hadAnyPrevious) await unset()
          throw error
        }
      }

      if (existingMedia && catalog.mediaCatalog) {
        const mediaOps: Record<string, unknown>[] = []
        const nextModels = catalog.mediaCatalog.models
        if (!isDeepStrictEqual(existingMedia.value.models, nextModels)) {
          mediaOps.push({ op: 'set', path: ['models'], value: nextModels })
        }
        const imageIds = new Set(nextModels.filter(item => item.mediaType === 'image').map(item => item.id))
        const videoIds = new Set(nextModels.filter(item => item.mediaType === 'video').map(item => item.id))
        const currentDefaultImage = typeof existingMedia.value.defaultImageModel === 'string'
          ? existingMedia.value.defaultImageModel.trim() : ''
        const nextDefaultImage = currentDefaultImage && imageIds.has(currentDefaultImage)
          ? currentDefaultImage
          : catalog.mediaCatalog.defaultImageModel
        if (existingMedia.value.defaultImageModel !== nextDefaultImage) {
          mediaOps.push({ op: 'set', path: ['defaultImageModel'], value: nextDefaultImage })
        }
        const currentDefaultVideo = typeof existingMedia.value.defaultVideoModel === 'string'
          ? existingMedia.value.defaultVideoModel.trim() : ''
        const nextDefaultVideo = currentDefaultVideo && videoIds.has(currentDefaultVideo)
          ? currentDefaultVideo
          : catalog.mediaCatalog.defaultVideoModel
        if (existingMedia.value.defaultVideoModel !== nextDefaultVideo) {
          mediaOps.push({ op: 'set', path: ['defaultVideoModel'], value: nextDefaultVideo })
        }
        if (mediaOps.length > 0) {
          await rpc('settings', 'mutate', {
            ns: mediaNs,
            expectedRevision: existingMedia.expectedRevision,
            ops: mediaOps,
          })
        }
      }

      if (setDefaultModel && catalog.defaultSelection) {
        let currentCatalog: unknown
        try {
          currentCatalog = await rpc('models', 'catalog', {})
        } catch (_catalogReadError) {
          // If reading the current catalog fails, fall back to setting the synced default model.
        }
        let shouldUpdateDefault = true
        if (currentCatalog && typeof currentCatalog === 'object' && !Array.isArray(currentCatalog)) {
          const currentDefault = (currentCatalog as Record<string, unknown>).default
          if (currentDefault && typeof currentDefault === 'object' && !Array.isArray(currentDefault)) {
            const def = currentDefault as Record<string, unknown>
            if (typeof def.provider === 'string' && typeof def.model === 'string'
              && catalog.routeByModelId.get(def.model) === def.provider) {
              shouldUpdateDefault = false
            }
          }
        }
        if (shouldUpdateDefault) {
          await setDefaultModel(catalog.defaultSelection)
        }
      }

      return catalog.count
    }),
    clear: () => run(async () => {
      const { providers: existingProviders, expectedRevision, media: existingMedia } = await read()
      const ops: Record<string, unknown>[] = []
      for (const key of ALL_ROUTE_KEYS) {
        const previous = existingProviders[key]
        if (previous !== undefined && object(previous).apiKeyEnv === ref) {
          ops.push({ op: 'unset', path: ['providers', key] })
        }
      }
      await unset()
      if (ops.length > 0) {
        await rpc('settings', 'mutate', { ns, expectedRevision, ops })
      }
      if (existingMedia) {
        const mediaOps: Record<string, unknown>[] = []
        if (!isDeepStrictEqual(existingMedia.value.models, [])) {
          mediaOps.push({ op: 'set', path: ['models'], value: [] })
        }
        if (existingMedia.value.defaultImageModel !== '') {
          mediaOps.push({ op: 'set', path: ['defaultImageModel'], value: '' })
        }
        if (existingMedia.value.defaultVideoModel !== '') {
          mediaOps.push({ op: 'set', path: ['defaultVideoModel'], value: '' })
        }
        if (mediaOps.length > 0) {
          await rpc('settings', 'mutate', {
            ns: mediaNs,
            expectedRevision: existingMedia.expectedRevision,
            ops: mediaOps,
          })
        }
      }
      return true
    }),
  }
}
