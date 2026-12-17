/** Dianzi New API sessions. The desktop renderer receives only account data. */
export const platform = 'https://platform.dianzikaigong.com'

type Command = 'login' | 'register' | 'overview' | 'unit' | 'orders' | 'usage' | 'plans' | 'amount' | 'pay' | 'logout'
type Gateway = (command: Command | 'models', amount?: number) => Promise<unknown>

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
  orders(cancel: AbortSignal): Promise<{ id: string; price: string; date: string; status: string }[] | undefined>
  usage(cancel: AbortSignal): Promise<{ model: string; date: string; cost: string }[] | undefined>
  logout(cancel: AbortSignal): Promise<boolean>
  plans(cancel: AbortSignal): Promise<{ amounts: number[]; min: number } | undefined>
  checkout(amount: number, action: 'amount' | 'pay', cancel: AbortSignal): Promise<string | undefined>
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {}
}

async function request(path: string, init: RequestInit, signal: AbortSignal) {
  const response = await fetch(platform + '/api/' + path, {
    ...init, credentials: 'include', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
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
  return async (action: Command, cancel: AbortSignal, amount?: number) => {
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
      case 'pay':
        return request('user/airwallex/' + action, {
          method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(action === 'pay' ? { amount, payment_method: 'airwallex' } : { amount }),
        }, cancel)
      case 'login':
      case 'register': throw new Error('Interactive sign-in required')
    }
  }
}

/**
 * Read account and credit conversion from the same gateway.
 * @param signal - Cancel a superseded refresh.
 * @returns An account with its wallet actions, anonymous or unavailable.
 */
export async function restore(signal: AbortSignal): Promise<Member | 'anonymous' | 'unavailable'> {
  const bridge = globalThis.window?.dianziAccount
  const call = bridge ? (action: Command, cancel: AbortSignal, amount?: number) => {
    cancel.throwIfAborted()
    return bridge(action, amount)
  } : await browserSession(signal)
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
  return {
    id: user.id,
    name: typeof user.display_name === 'string' && user.display_name ? user.display_name : user.username,
    email: typeof user.email === 'string' ? user.email : '',
    balance: credits(user.quota),
    quota: user.quota,
    dollars: fields(policy).quota_display_type === 'USD'
      ? (user.quota / unit).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : undefined,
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
    async plans(cancel) {
      const info = fields(await call('plans', cancel))
      const minimum = info.airwallex_min_topup ?? info.min_topup
      if (info.enable_airwallex_topup !== true || info.payment_compliance_confirmed !== true
        || !Array.isArray(info.amount_options) || typeof minimum !== 'number' || !Number.isSafeInteger(minimum)) return
      const min = Math.max(1, minimum)
      const amounts = info.amount_options.filter((item): item is number => Number.isSafeInteger(item) && item >= min)
      return { amounts, min }
    },
    async checkout(amount, action, cancel) {
      if (!Number.isSafeInteger(amount) || amount < 1) return
      const data = await call(action, cancel, amount)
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
