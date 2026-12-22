/** Dianzi New API sessions. The desktop renderer receives only account data. */
export const platform = 'https://platform.dianzikaigong.com'

type Command = 'login' | 'register' | 'overview' | 'unit' | 'orders' | 'usage' | 'plans' | 'amount' | 'pay' | 'logout'

const PAYMENT_ROUTES = { airwallex: 'airwallex', waffo_pancake: 'waffo-pancake' } as const

/** Payment channel keyed by the gateway's pay_methods type. */
export type PaymentMethodType = keyof typeof PAYMENT_ROUTES

/** One available top-up channel returned by the gateway. */
export interface PaymentMethod {
  readonly type: PaymentMethodType
  readonly name: string
  readonly min: number
}

/** Top-up presets and the payment channels currently enabled for the account. */
export interface RechargePlans {
  readonly amounts: readonly number[]
  readonly min: number
  readonly methods: readonly PaymentMethod[]
}

/** Account-owned cache reused when the same signed-in account refreshes its balance. */
export interface AccountCache {
  userId?: number | undefined
  plans?: RechargePlans | undefined
  plansRequest?: Promise<RechargePlans | undefined> | undefined
}

type Gateway = (command: Command | 'models' | 'cancelAuth' | 'reopenAuth' | 'authUrl', amount?: number, method?: PaymentMethodType) => Promise<unknown>
type Call = (action: Command, cancel?: AbortSignal, amount?: number, method?: PaymentMethodType) => Promise<unknown>

declare global {
  interface Window {
    /** Isolated desktop bridge with fixed gateway operations. */
    dianziAccount?: Gateway
  }
}

/** Verified summary and operations bound to the same account. */
export interface Member {
  readonly id: number
  readonly name: string
  readonly email: string
  readonly balance: string
  readonly quota: number
  readonly dollars: string | undefined
  /** Plans already loaded for this account, if any. */
  readonly loadedPlans: RechargePlans | undefined
  orders(cancel: AbortSignal): Promise<{ id: string; price: string; date: string; status: string }[] | undefined>
  usage(cancel: AbortSignal): Promise<{ model: string; date: string; cost: string }[] | undefined>
  logout(cancel: AbortSignal): Promise<boolean>
  plans(): Promise<RechargePlans | undefined>
  checkout(amount: number, action: 'amount' | 'pay', method: PaymentMethodType, cancel: AbortSignal): Promise<string | undefined>
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {}
}

function parsePlans(info: Record<string, unknown>): RechargePlans | undefined {
  if (info.payment_compliance_confirmed !== true) return
  const entries = Array.isArray(info.pay_methods) ? info.pay_methods : []
  const methods: PaymentMethod[] = []
  for (const entry of entries) {
    const item = fields(entry)
    const type = item.type
    if (type !== 'airwallex' && type !== 'waffo_pancake') continue
    if (type === 'airwallex' && (info.airwallex_enabled === false || info.enable_airwallex_topup === false)) continue
    if (methods.some(method => method.type === type)) continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name) continue
    const declaredMin = Number(item.min_topup)
    const fallbackMin = type === 'airwallex'
      ? info.airwallex_min_topup ?? info.min_topup
      : info.waffo_pancake_min_topup ?? info.min_topup
    const min = Number.isSafeInteger(declaredMin) && declaredMin >= 1
      ? declaredMin
      : typeof fallbackMin === 'number' && Number.isSafeInteger(fallbackMin) && fallbackMin >= 1 ? fallbackMin : 1
    methods.push({ type, name, min })
  }
  if (methods.length === 0) return
  const min = Math.min(...methods.map(method => method.min))
  const amounts = (Array.isArray(info.amount_options) ? info.amount_options : [])
    .filter((item): item is number => Number.isSafeInteger(item) && item >= min)
  return { amounts, min, methods }
}

async function request(path: string, init: RequestInit, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20000)
  const response = await fetch(platform + '/api/' + path, {
    ...init, credentials: 'include', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (response.status === 401) return null
  if (!response.ok) return
  const envelope = fields(await response.json())
  return envelope.success === true ? envelope.data : undefined
}

async function browserSession(signal: AbortSignal) {
  const auth = await request('user/auth/refresh', { method: 'POST' }, signal)
  if (auth === null) return null
  const token = fields(auth).access_token
  const sid = fields(fields(auth).session).sid
  if (typeof token !== 'string' || !token || typeof sid !== 'string' || !sid) return
  const headers = { Authorization: 'Bearer ' + token }
  const call: Call = async (action, cancel, amount, method) => {
    cancel?.throwIfAborted()
    switch (action) {
      case 'unit': return fields(await request('status', {}, cancel)).quota_per_unit
      case 'overview': return request('user/self', { headers }, cancel)
      case 'orders': return fields(await request('user/topup/self?page=1&page_size=5', { headers }, cancel)).items
      case 'usage': return fields(await request('log/self?page=1&page_size=10&type=2', { headers }, cancel)).items
      case 'logout': return request('user/auth/logout', {
        method: 'POST', headers: { ...headers, 'X-Auth-Session': sid },
      }, cancel)
      case 'plans': return request('user/topup/info', { headers }, cancel)
      case 'amount':
      case 'pay': {
        if (method !== 'airwallex' && method !== 'waffo_pancake') return
        return request('user/' + PAYMENT_ROUTES[method] + '/' + action, {
          method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(action === 'pay' && method === 'airwallex' ? { amount, payment_method: 'airwallex' } : { amount }),
        }, cancel)
      }
      case 'login':
      case 'register': throw new Error('Interactive sign-in required')
    }
  }
  return call
}

/**
 * Read account and credit conversion from the same gateway.
 * @param signal - Cancel a superseded refresh.
 * @param cache - Account-owned cache that preserves loaded plans across refreshes.
 * @returns An account with its wallet actions, anonymous or unavailable.
 */
export async function restore(signal: AbortSignal, cache: AccountCache = {}): Promise<Member | 'anonymous' | 'unavailable'> {
  const bridge = globalThis.window?.dianziAccount
  let call: Call | null | undefined
  if (bridge) {
    call = (action, cancel, amount, method) => {
      cancel?.throwIfAborted()
      return bridge(action, amount, method)
    }
  } else call = await browserSession(signal)
  if (call === null) return 'anonymous'
  if (!call) return 'unavailable'
  const overview = await call('overview', signal)
  if (overview === null) return 'anonymous'
  const user = fields(overview)
  const policy = await call('unit', signal)
  const unit = typeof policy === 'number' ? policy : fields(policy).quota_per_unit
  if (typeof user.id !== 'number' || !Number.isSafeInteger(user.id) || typeof user.username !== 'string' || !user.username
    || typeof user.quota !== 'number' || !Number.isSafeInteger(user.quota)
    || typeof unit !== 'number' || unit <= 0 || !Number.isFinite(unit)) return 'unavailable'
  const credits = (quota: number, precision = 2) => (quota / unit).toLocaleString('zh-CN', {
    minimumFractionDigits: 2, maximumFractionDigits: precision,
  }).replace(/\.00$/, '')
  const accountId = user.id
  if (cache.userId !== accountId) {
    cache.userId = accountId
    cache.plans = undefined
    cache.plansRequest = undefined
  }
  const loadPlans = () => {
    if (cache.plans) return Promise.resolve(cache.plans)
    if (cache.plansRequest) return cache.plansRequest
    const request = (async () => {
      const value = parsePlans(fields(await call('plans')))
      if (value && cache.userId === accountId) cache.plans = value
      return value
    })().finally(() => {
      if (cache.plansRequest === request) cache.plansRequest = undefined
    })
    cache.plansRequest = request
    return request
  }
  return {
    id: user.id,
    name: typeof user.display_name === 'string' && user.display_name ? user.display_name : user.username,
    email: typeof user.email === 'string' ? user.email : '',
    balance: credits(user.quota),
    quota: user.quota,
    dollars: fields(policy).quota_display_type === 'USD'
      ? (user.quota / unit).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : undefined,
    get loadedPlans() { return cache.userId === accountId ? cache.plans : undefined },
    async orders(cancel) {
      const items = await call('orders', cancel)
      if (!Array.isArray(items)) return
      const rows = []
      for (const item of items.slice(0, 5)) {
        const { trade_no, money, currency, status, create_time } = fields(item)
        if (typeof trade_no !== 'string' || typeof money !== 'number' || !Number.isFinite(money)
          || typeof status !== 'string' || typeof create_time !== 'number') return
        const price = [typeof currency === 'string' ? currency : '', money.toFixed(2)].join(' ').trim()
        rows.push({ id: trade_no, price, date: new Date(create_time * 1000).toLocaleString(), status })
      }
      return rows
    },
    async usage(cancel) {
      const items = await call('usage', cancel)
      if (!Array.isArray(items)) return
      const rows = []
      for (const item of items) {
        const { model_name, quota, created_at } = fields(item)
        if (typeof model_name !== 'string' || typeof quota !== 'number' || typeof created_at !== 'number') return
        rows.push({ model: model_name, date: new Date(created_at * 1000).toLocaleString(), cost: credits(quota, 6) })
      }
      return rows
    },
    async logout(cancel) {
      return (await call('logout', cancel)) != null
    },
    plans: loadPlans,
    async checkout(amount, action, method, cancel) {
      if (!Number.isSafeInteger(amount) || amount < 1) return
      if (method !== 'airwallex' && method !== 'waffo_pancake') return
      const data = await call(action, cancel, amount, method)
      if (action === 'amount') {
        if ((typeof data === 'string' || typeof data === 'number') && /^\d+(\.\d+)?$/.test(String(data))
          && Number(data) > 0) return String(data)
        return
      }
      const link = fields(data).pay_link
      if (typeof link !== 'string' || !URL.canParse(link)) return
      const target = new URL(link)
      if (target.protocol === 'https:' && !target.username && !target.password) return target.href
    },
  }
}
