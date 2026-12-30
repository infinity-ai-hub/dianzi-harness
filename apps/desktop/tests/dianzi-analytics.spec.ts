/** GA4 Measurement Protocol analytics unit tests for Dianzi Desktop. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_GA4_API_SECRET,
  DEFAULT_GA4_MEASUREMENT_ID,
  createDianziAnalytics,
  installDianziAnalyticsIpc,
} from '../src/dianzi-analytics.ts'

const ipcState = vi.hoisted(() => ({
  on: vi.fn(),
}))

vi.mock('electron', () => ({
  ipcMain: { on: ipcState.on },
}))

interface CapturedEvent {
  url: string
  client_id: string
  user_id?: string
  events: { name: string; params: Record<string, string | number> }[]
}

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dianzi-analytics-test-'))
  tempDirs.push(dir)
  return dir
}

function createFetchRecorder(ok = true) {
  const sent: CapturedEvent[] = []
  const fetchMock: typeof fetch = async (input, init) => {
    const body = JSON.parse(String(init?.body)) as Omit<CapturedEvent, 'url'>
    sent.push({ url: String(input), ...body })
    return new Response(null, { status: ok ? 204 : 500 })
  }
  return { sent, fetchMock }
}

afterEach(() => {
  vi.clearAllMocks()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('createDianziAnalytics', () => {
  it('sends desktop_first_open once on fresh install and desktop_launch on every cold start', async () => {
    const userDataDir = makeTempDir()
    const { sent, fetchMock } = createFetchRecorder()

    const firstRun = createDianziAnalytics({
      userDataDir,
      appVersion: '0.2.0',
      isPackaged: true,
      platform: 'darwin',
      osVersion: '24.1.0',
      env: {},
      fetchImpl: fetchMock,
      now: () => 1_700_000_000_000,
    })
    await firstRun.trackStartup()
    await firstRun.trackStartup()

    expect(sent.map(item => item.events[0]!.name)).toEqual(['desktop_first_open', 'desktop_launch'])
    const expectedUrl = `https://www.google-analytics.com/mp/collect?measurement_id=${DEFAULT_GA4_MEASUREMENT_ID}&api_secret=${DEFAULT_GA4_API_SECRET}`
    expect(sent[0]!.url).toBe(expectedUrl)
    expect(sent[0]!.user_id).toBeUndefined()
    expect(sent[0]!.events[0]!.params).toMatchObject({
      client_type: 'desktop',
      os_type: 'macos',
      os_version: '24.1.0',
      client_version: '0.2.0',
      is_login: 'no',
      session_id: 1_700_000_000,
      engagement_time_msec: 100,
    })

    const clientId = sent[0]!.client_id
    expect(clientId).toBeTruthy()
    expect(sent[1]!.client_id).toBe(clientId)

    sent.length = 0
    const secondRun = createDianziAnalytics({
      userDataDir,
      appVersion: '0.2.0',
      isPackaged: true,
      platform: 'darwin',
      osVersion: '24.1.0',
      env: {},
      fetchImpl: fetchMock,
      now: () => 1_700_000_500_000,
    })
    await secondRun.trackStartup()

    expect(sent.map(item => item.events[0]!.name)).toEqual(['desktop_launch'])
    expect(sent[0]!.client_id).toBe(clientId)
  })

  it('tracks desktop_update once when upgrading to a higher semver version', async () => {
    const userDataDir = makeTempDir()
    const { sent, fetchMock } = createFetchRecorder()

    const v1 = createDianziAnalytics({
      userDataDir, appVersion: '0.2.0', isPackaged: true, platform: 'win32', osVersion: '10.0.22631', env: {}, fetchImpl: fetchMock,
    })
    await v1.trackStartup()
    sent.length = 0

    const v2 = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: true, platform: 'win32', osVersion: '10.0.22631', env: {}, fetchImpl: fetchMock,
    })
    await v2.trackStartup()

    expect(sent.map(item => item.events[0]!.name)).toEqual(['desktop_update', 'desktop_launch'])
    expect(sent[0]!.events[0]!.params).toMatchObject({
      os_type: 'windows',
      previous_version: '0.2.0',
      client_version: '0.3.0',
    })

    sent.length = 0
    const v2Again = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: true, platform: 'win32', osVersion: '10.0.22631', env: {}, fetchImpl: fetchMock,
    })
    await v2Again.trackStartup()
    expect(sent.map(item => item.events[0]!.name)).toEqual(['desktop_launch'])
  })

  it('does not count an existing pre-analytics install as desktop_first_open or desktop_first_login', async () => {
    const userDataDir = makeTempDir()
    writeFileSync(join(userDataDir, 'dianzi-account-session.json'), '{}')
    const { sent, fetchMock } = createFetchRecorder()

    const tracker = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: true, env: {}, fetchImpl: fetchMock,
    })
    await tracker.trackStartup()
    await tracker.trackLogin('browser_pkce', '42')

    expect(sent.map(item => item.events[0]!.name)).toEqual(['desktop_launch', 'login'])
  })

  it('tracks login on every interactive login, desktop_first_login once, and rotates session on sign-out', async () => {
    const userDataDir = makeTempDir()
    const { sent, fetchMock } = createFetchRecorder()
    let clock = 1_700_000_000_000

    const tracker = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: true, env: {}, fetchImpl: fetchMock, now: () => clock,
    })
    await tracker.trackLogin('browser_pkce', '101')

    expect(sent.map(item => item.events[0]!.name)).toEqual(['login', 'desktop_first_login'])
    expect(sent[0]!.user_id).toBe('101')
    expect(sent[0]!.events[0]!.params).toMatchObject({ is_login: 'yes', method: 'browser_pkce' })
    const firstSessionId = sent[0]!.events[0]!.params.session_id

    sent.length = 0
    clock += 10_000
    tracker.setUserId(undefined)
    await tracker.trackModelSelect('deepseek', 'deepseek-chat')
    expect(sent[0]!.user_id).toBeUndefined()
    expect(sent[0]!.events[0]!.params).toMatchObject({
      is_login: 'no',
      mode: 'agent',
      platform: 'deepseek',
      model_key: 'deepseek-chat',
    })
    expect(sent[0]!.events[0]!.params.session_id).not.toBe(firstSessionId)

    sent.length = 0
    await tracker.trackLogin('register', '202')
    expect(sent.map(item => item.events[0]!.name)).toEqual(['login'])
    expect(sent[0]!.user_id).toBe('202')
    expect(sent[0]!.events[0]!.params.method).toBe('register')
  })

  it('stays disabled when unpackaged unless explicitly enabled and retries first_open after network failure', async () => {
    const userDataDir = makeTempDir()
    const devRecorder = createFetchRecorder()
    const devTracker = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: false, env: {}, fetchImpl: devRecorder.fetchMock,
    })
    expect(devTracker.enabled).toBe(false)
    await devTracker.trackStartup()
    expect(devRecorder.sent).toHaveLength(0)

    const betaRecorder = createFetchRecorder()
    const betaTracker = createDianziAnalytics({
      userDataDir: makeTempDir(),
      appVersion: '0.3.0',
      isPackaged: true,
      isBeta: true,
      env: {},
      fetchImpl: betaRecorder.fetchMock,
    })
    expect(betaTracker.enabled).toBe(false)
    await betaTracker.trackStartup()
    expect(betaRecorder.sent).toHaveLength(0)

    const prereleaseRecorder = createFetchRecorder()
    const prereleaseTracker = createDianziAnalytics({
      userDataDir: makeTempDir(),
      appVersion: '0.3.0-beta.1',
      isPackaged: true,
      env: {},
      fetchImpl: prereleaseRecorder.fetchMock,
    })
    expect(prereleaseTracker.enabled).toBe(false)
    await prereleaseTracker.trackStartup()
    expect(prereleaseRecorder.sent).toHaveLength(0)

    const failRecorder = createFetchRecorder(false)
    const retry1 = createDianziAnalytics({
      userDataDir,
      appVersion: '0.3.0',
      isPackaged: false,
      env: { DSH_DIANZI_GA4_ENABLED: '1' },
      fetchImpl: failRecorder.fetchMock,
    })
    await retry1.trackStartup()
    expect(failRecorder.sent.map(item => item.events[0]!.name)).toEqual(['desktop_first_open', 'desktop_launch'])

    const okRecorder = createFetchRecorder(true)
    const retry2 = createDianziAnalytics({
      userDataDir,
      appVersion: '0.3.0',
      isPackaged: false,
      env: { DSH_DIANZI_GA4_ENABLED: '1' },
      fetchImpl: okRecorder.fetchMock,
    })
    await retry2.trackStartup()
    expect(okRecorder.sent.map(item => item.events[0]!.name)).toEqual(['desktop_first_open', 'desktop_launch'])
  })

  it('only accepts whitelisted model_select IPC events from authorized frames', async () => {
    const userDataDir = makeTempDir()
    const { sent, fetchMock } = createFetchRecorder()
    const tracker = createDianziAnalytics({
      userDataDir, appVersion: '0.3.0', isPackaged: true, env: {}, fetchImpl: fetchMock,
    })
    const authorizedEvent = { authorized: true }
    installDianziAnalyticsIpc(event => Object.is(event, authorizedEvent), tracker)
    const listener = ipcState.on.mock.calls[0]![1] as (event: object, name: unknown, payload: unknown) => void

    listener({ authorized: false }, 'model_select', { platform: 'openai', model_key: 'gpt-5' })
    listener(authorizedEvent, 'desktop_first_open', {})
    listener(authorizedEvent, 'model_select', { platform: '', model_key: 'gpt-5' })
    listener(authorizedEvent, 'model_select', { platform: 'openai', model_key: 'gpt-5' })

    await vi.waitFor(() => { expect(sent).toHaveLength(1) })
    expect(sent[0]!.events[0]!.name).toBe('model_select')
    expect(sent[0]!.events[0]!.params).toMatchObject({
      mode: 'agent',
      platform: 'openai',
      model_key: 'gpt-5',
    })
  })
})
