/** External R2 release-manifest update check for unsigned Dianzi Desktop builds. */
import { gt, valid } from 'semver'

/** Default Cloudflare R2 public origin serving Dianzi Desktop releases. */
export const DEFAULT_DIANZI_UPDATE_ORIGIN = 'https://harness-desktop.dzfile.com'

const MANIFEST_PATH = '/releases/latest.json'
const DEFAULT_TIMEOUT_MS = 15_000

/** Parsed release entry when a newer version with a download URL is available. */
export interface DianziReleaseInfo {
  readonly version: string
  readonly downloadUrl: string
  readonly notes: string
}

/** Result of checking the R2 release manifest against the installed version. */
export type DianziUpdateCheckResult =
  | { readonly kind: 'current'; readonly latestVersion: string }
  | { readonly kind: 'available'; readonly release: DianziReleaseInfo }

/** Options for {@link checkDianziUpdate}. */
export interface DianziUpdateCheckOptions {
  readonly currentVersion: string
  readonly platform?: NodeJS.Platform
  readonly arch?: string
  readonly origin?: string
  readonly timeoutMs?: number
  readonly fetchImpl?: typeof fetch
}

/**
 * Resolve and validate the release manifest origin.
 * @param rawOrigin - Optional override (defaults to {@link DEFAULT_DIANZI_UPDATE_ORIGIN}).
 * @returns Normalized origin without trailing slash.
 */
export function resolveDianziUpdateOrigin(rawOrigin = process.env.DSH_DIANZI_UPDATE_ORIGIN): string {
  const value = rawOrigin?.trim()
  const candidate = value === undefined || value === '' ? DEFAULT_DIANZI_UPDATE_ORIGIN : value
  const parsed = new URL(candidate)
  const isLoopback = parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  if (parsed.protocol !== 'https:' && !isLoopback) {
    throw new Error(`dianzi update: origin must use https: (${candidate})`)
  }
  return parsed.origin
}

function resolveDownloadUrl(rawUrl: unknown, origin: string): string | undefined {
  if (typeof rawUrl !== 'string') return undefined
  const trimmed = rawUrl.trim()
  if (trimmed === '') return undefined
  const resolved = new URL(trimmed, `${origin}/`)
  const isLoopback = resolved.protocol === 'http:' && (resolved.hostname === '127.0.0.1' || resolved.hostname === 'localhost')
  if (resolved.protocol !== 'https:' && !isLoopback) {
    throw new Error(`dianzi update: download URL must use https: (${trimmed})`)
  }
  return resolved.href
}

/**
 * Check the R2 `releases/latest.json` manifest for a newer Dianzi Desktop release.
 * @param options - Current app version, target platform/arch, and optional origin/fetch overrides.
 * @returns Whether the app is current or a newer downloadable release is available.
 */
export async function checkDianziUpdate(options: DianziUpdateCheckOptions): Promise<DianziUpdateCheckResult> {
  const origin = resolveDianziUpdateOrigin(options.origin)
  const manifestUrl = `${origin}${MANIFEST_PATH}`
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const fetchImpl = options.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetchImpl(manifestUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    throw new Error(`dianzi update: manifest request failed (${String(response.status)} ${response.statusText})`)
  }

  const data: unknown = await response.json()
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('dianzi update: manifest must be a JSON object')
  }
  const record = data as Record<string, unknown>
  const version = typeof record.version === 'string' ? record.version.trim() : ''
  if (valid(version) === null) {
    throw new Error(`dianzi update: manifest version is invalid (${JSON.stringify(record.version)})`)
  }
  const current = valid(options.currentVersion)
  if (current !== null && !gt(version, current)) {
    return { kind: 'current', latestVersion: version }
  }

  const targetKey = `${platform}-${arch}`
  const downloads = typeof record.downloads === 'object' && record.downloads !== null && !Array.isArray(record.downloads)
    ? record.downloads as Record<string, unknown>
    : undefined
  const rawDownload = downloads?.[targetKey] ?? downloads?.default ?? record.downloadUrl
  const downloadUrl = resolveDownloadUrl(rawDownload, origin)
  if (downloadUrl === undefined) {
    return { kind: 'current', latestVersion: version }
  }

  const notes = typeof record.notes === 'string' ? record.notes.trim() : ''
  return {
    kind: 'available',
    release: { version, downloadUrl, notes },
  }
}
