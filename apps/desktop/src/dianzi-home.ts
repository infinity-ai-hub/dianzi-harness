/** Isolated Harness home directory and URL protocol identity for Dianzi Desktop. */

import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Resolved per-channel identity separating Dianzi Desktop from DeepSeek Harness. */
export interface DianziIdentity {
  readonly isBeta: boolean
  readonly appId: 'com.dianzikaigong.harness' | 'com.dianzikaigong.harness.beta'
  readonly homeDir: string
  readonly protocolScheme: 'dianzi' | 'dianzi-beta'
}

/** Options for resolving the Dianzi Desktop home directory and URL scheme. */
export interface ResolveDianziIdentityOptions {
  /** Electron application name (`dianzi-harness` or `dianzi-harness-beta`). */
  readonly appName: string
  /** Environment mapping used to read `DIANZI_HOME`. */
  readonly env?: NodeJS.ProcessEnv
  /** Operating-system home directory; defaults to `os.homedir()`. */
  readonly userHome?: string
}

/**
 * Resolve the isolated Harness home and custom URL protocol scheme for Dianzi Desktop.
 *
 * Packaged Dianzi builds read `DIANZI_HOME` when set and otherwise default to `~/.dianzi`
 * (or `~/.dianzi-beta` for beta builds), intentionally ignoring ambient `DSH_HOME` so
 * DeepSeek Harness installations cannot collide with Dianzi user data.
 * @param options - Application name, environment, and optional home directory override.
 * @returns Immutable Dianzi channel identity.
 */
export function resolveDianziIdentity(options: ResolveDianziIdentityOptions): DianziIdentity {
  const env = options.env ?? process.env
  const isBeta = options.appName.endsWith('-beta')
  const baseHome = options.userHome ?? homedir()
  const customHome = env.DIANZI_HOME?.trim()
  let homeDir: string
  if (customHome) {
    if (customHome === '~') homeDir = resolve(baseHome)
    else if (customHome.startsWith('~/') || customHome.startsWith('~\\')) homeDir = resolve(join(baseHome, customHome.slice(2)))
    else homeDir = resolve(customHome)
  } else {
    homeDir = resolve(join(baseHome, isBeta ? '.dianzi-beta' : '.dianzi'))
  }
  return {
    isBeta,
    appId: isBeta ? 'com.dianzikaigong.harness.beta' : 'com.dianzikaigong.harness',
    homeDir,
    protocolScheme: isBeta ? 'dianzi-beta' : 'dianzi',
  }
}
