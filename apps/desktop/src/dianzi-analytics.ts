/** Direct GA4 Measurement Protocol analytics for Dianzi Desktop. */
import { ipcMain, type IpcMainEvent } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { release as osRelease } from 'node:os'
import { join } from 'node:path'
import { gt, prerelease, valid } from 'semver'

/** Default GA4 Measurement ID for the Dianzi Desktop stream (`dianzikg-desktop`). */
export const DEFAULT_GA4_MEASUREMENT_ID = 'G-HGNV0KEJJ3'

/** Default GA4 Measurement Protocol API secret for the Dianzi Desktop stream. */
export const DEFAULT_GA4_API_SECRET = 'BgXuYMeWTrO28sbUkJTqyA'

const COLLECT_ENDPOINT = 'https://www.google-analytics.com/mp/collect'
const DEBUG_COLLECT_ENDPOINT = 'https://www.google-analytics.com/debug/mp/collect'
const REQUEST_TIMEOUT_MS = 10_000
const DEFAULT_ENGAGEMENT_TIME_MSEC = 100
const MAX_PARAM_LENGTH = 128

interface PersistedAnalyticsState {
  v: 1
  clientId: string
  firstOpenReported: boolean
  firstLoginReported: boolean
  lastVersion?: string
}

/** Options for {@link createDianziAnalytics}. */
export interface DianziAnalyticsOptions {
  /** Writable Electron userData directory for persisting analytics state. */
  readonly userDataDir: string
  /** Running desktop application version. */
  readonly appVersion: string
  /** Whether the desktop app is running as a packaged build. */
  readonly isPackaged: boolean
  /** Whether the desktop app is a beta/test channel build (disables default GA reporting). */
  readonly isBeta?: boolean
  /** Optional platform override (defaults to `process.platform`). */
  readonly platform?: NodeJS.Platform
  /** Optional OS version override (defaults to `os.release()`). */
  readonly osVersion?: string
  /** Optional environment map override (defaults to `process.env`). */
  readonly env?: NodeJS.ProcessEnv
  /** Optional fetch implementation override for testing. */
  readonly fetchImpl?: typeof fetch
  /** Optional clock override in milliseconds for testing. */
  readonly now?: () => number
}

/** Analytics tracker bound to a single Dianzi Desktop process lifetime. */
export interface DianziAnalytics {
  /** Whether GA4 reporting is active in the current environment. */
  readonly enabled: boolean
  /** Update the current authenticated user identifier (pass `undefined` on sign-out). */
  setUserId(userId: string | undefined): void
  /** Track cold startup events (`desktop_first_open`, `desktop_update`, `desktop_launch`). */
  trackStartup(): Promise<void>
  /** Track an explicit interactive login (`login` and, once per install, `desktop_first_login`). */
  trackLogin(method: string, userId?: string): Promise<void>
  /** Track a user-confirmed model selection (`model_select`). */
  trackModelSelect(platform: string, modelKey: string): Promise<void>
}

function parseBoolFlag(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined
  const normalized = raw.trim().toLowerCase()
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') return true
  if (normalized === '0' || normalized === 'false' || normalized === 'no') return false
  return undefined
}

function normalizeOsType(platform: NodeJS.Platform): string {
  if (platform === 'darwin') return 'macos'
  if (platform === 'win32') return 'windows'
  return platform
}

function sanitizeParam(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed === '' || trimmed.length > MAX_PARAM_LENGTH) return undefined
  return trimmed
}

function loadState(statePath: string, legacySessionPath: string): PersistedAnalyticsState {
  let raw: string | undefined
  try {
    raw = readFileSync(statePath, 'utf8')
  } catch (error) {
    // Missing state file initializes a new installation record below.
    void error
  }
  if (raw !== undefined) {
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedAnalyticsState>
      if (parsed.v === 1 && typeof parsed.clientId === 'string' && parsed.clientId !== '') {
        return {
          v: 1,
          clientId: parsed.clientId,
          firstOpenReported: parsed.firstOpenReported === true,
          firstLoginReported: parsed.firstLoginReported === true,
          ...(typeof parsed.lastVersion === 'string' && parsed.lastVersion !== ''
            ? { lastVersion: parsed.lastVersion }
            : {}),
        }
      }
    } catch (error) {
      // Corrupted state file falls back to a fresh record.
      void error
    }
  }
  const hasExistingSession = existsSync(legacySessionPath)
  return {
    v: 1,
    clientId: randomUUID(),
    firstOpenReported: hasExistingSession,
    firstLoginReported: hasExistingSession,
  }
}

function saveState(userDataDir: string, statePath: string, state: PersistedAnalyticsState): void {
  try {
    mkdirSync(userDataDir, { recursive: true })
    writeFileSync(statePath, JSON.stringify(state), { mode: 0o600 })
  } catch (error) {
    // Best-effort persistence must never interrupt desktop startup or sign-in.
    void error
  }
}

/**
 * Create a GA4 Measurement Protocol tracker for the Dianzi Desktop main process.
 * @param options - Runtime paths, version, environment, and test overrides.
 * @returns Stateful tracker for startup, login, update, and model selection events.
 */
export function createDianziAnalytics(options: DianziAnalyticsOptions): DianziAnalytics {
  const env = options.env ?? process.env
  const enabledFlag = parseBoolFlag(env.DSH_DIANZI_GA4_ENABLED)
  const measurementId = env.DSH_DIANZI_GA4_MEASUREMENT_ID?.trim() || DEFAULT_GA4_MEASUREMENT_ID
  const apiSecret = env.DSH_DIANZI_GA4_API_SECRET?.trim() || DEFAULT_GA4_API_SECRET
  const isPrerelease = prerelease(options.appVersion.trim()) !== null
  const isTestBuild = options.isBeta === true || isPrerelease
  const enabled = (enabledFlag ?? (options.isPackaged && !isTestBuild)) && measurementId !== '' && apiSecret !== ''
  const debug = parseBoolFlag(env.DSH_DIANZI_GA4_DEBUG) === true
  const osType = normalizeOsType(options.platform ?? process.platform)
  const osVersion = options.osVersion ?? osRelease()
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? (() => Date.now())

  const statePath = join(options.userDataDir, 'dianzi-analytics.json')
  const legacySessionPath = join(options.userDataDir, 'dianzi-account-session.json')
  const state = loadState(statePath, legacySessionPath)
  let userId: string | undefined
  let sessionId = Math.max(1, Math.floor(now() / 1000))
  let startupTracked = false
  let firstOpenInFlight = false
  let firstLoginInFlight = false

  const endpoint = `${debug ? DEBUG_COLLECT_ENDPOINT : COLLECT_ENDPOINT}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`

  async function sendEvent(
    name: string,
    extraParams: Record<string, string | number>,
  ): Promise<boolean> {
    if (!enabled) return false
    const payload: Record<string, unknown> = {
      client_id: state.clientId,
      ...(userId !== undefined ? { user_id: userId } : {}),
      events: [
        {
          name,
          params: {
            client_type: 'desktop',
            os_type: osType,
            os_version: osVersion,
            client_version: options.appVersion,
            is_login: userId !== undefined ? 'yes' : 'no',
            session_id: sessionId,
            engagement_time_msec: DEFAULT_ENGAGEMENT_TIME_MSEC,
            ...extraParams,
          },
        },
      ],
    }
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (debug) {
        const text = await response.text().catch(() => '')
        console.info(`[dianzi-analytics] debug ${name} (${String(response.status)}): ${text}`)
      }
      return response.ok
    } catch (error) {
      // Analytics failures are silent and never block user flows.
      void error
      return false
    }
  }

  return {
    enabled,

    setUserId(nextUserId: string | undefined): void {
      const normalized = sanitizeParam(nextUserId)
      if (normalized !== userId && (userId !== undefined || normalized !== undefined)) {
        if (userId !== undefined) sessionId = Math.max(sessionId + 1, Math.floor(now() / 1000))
        userId = normalized
      }
    },

    async trackStartup(): Promise<void> {
      if (startupTracked) return
      startupTracked = true

      const previousVersion = state.lastVersion
      const currentVersion = options.appVersion.trim()
      const currentValid = valid(currentVersion)
      const previousValid = previousVersion !== undefined ? valid(previousVersion) : null
      const upgraded = previousValid !== null && currentValid !== null && gt(currentValid, previousValid)

      if (currentVersion !== '' && previousVersion !== currentVersion) {
        state.lastVersion = currentVersion
      }
      saveState(options.userDataDir, statePath, state)

      if (!enabled) return

      const tasks: Promise<void>[] = []

      if (!state.firstOpenReported && !firstOpenInFlight) {
        firstOpenInFlight = true
        tasks.push(
          sendEvent('desktop_first_open', {}).then((ok) => {
            firstOpenInFlight = false
            if (ok) {
              state.firstOpenReported = true
              saveState(options.userDataDir, statePath, state)
            }
          }),
        )
      }

      if (upgraded && previousVersion !== undefined) {
        tasks.push(sendEvent('desktop_update', { previous_version: previousVersion }).then(() => undefined))
      }

      tasks.push(sendEvent('desktop_launch', {}).then(() => undefined))

      await Promise.all(tasks)
    },

    async trackLogin(method: string, nextUserId?: string): Promise<void> {
      if (nextUserId !== undefined) this.setUserId(nextUserId)
      if (!enabled) return

      const normalizedMethod = sanitizeParam(method) ?? 'browser_pkce'
      const tasks: Promise<void>[] = [
        sendEvent('login', { method: normalizedMethod }).then(() => undefined),
      ]

      if (!state.firstLoginReported && !firstLoginInFlight) {
        firstLoginInFlight = true
        tasks.push(
          sendEvent('desktop_first_login', { method: normalizedMethod }).then((ok) => {
            firstLoginInFlight = false
            if (ok) {
              state.firstLoginReported = true
              saveState(options.userDataDir, statePath, state)
            }
          }),
        )
      }

      await Promise.all(tasks)
    },

    async trackModelSelect(platform: string, modelKey: string): Promise<void> {
      if (!enabled) return
      const normalizedPlatform = sanitizeParam(platform)
      const normalizedModel = sanitizeParam(modelKey)
      if (normalizedPlatform === undefined || normalizedModel === undefined) return
      await sendEvent('model_select', {
        mode: 'agent',
        model_key: normalizedModel,
        platform: normalizedPlatform,
      })
    },
  }
}

/**
 * Register the main-process IPC listener that accepts whitelisted renderer analytics events.
 * @param isAuthorized - Predicate verifying the IPC sender is the main product frame.
 * @param analytics - Active Dianzi Desktop analytics tracker.
 */
export function installDianziAnalyticsIpc(
  isAuthorized: (event: IpcMainEvent) => boolean,
  analytics: DianziAnalytics,
): void {
  ipcMain.on('dianzi:analytics', (event, name: unknown, payload: unknown) => {
    if (!isAuthorized(event)) return
    if (name !== 'model_select' || typeof payload !== 'object' || payload === null) return
    const record = payload as Record<string, unknown>
    const platform = sanitizeParam(record.platform)
    const modelKey = sanitizeParam(record.model_key)
    if (platform === undefined || modelKey === undefined) return
    void analytics.trackModelSelect(platform, modelKey)
  })
}
