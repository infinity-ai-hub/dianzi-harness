import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveDianziIdentity } from '../src/dianzi-home.ts'

describe('resolveDianziIdentity', () => {
  const userHome = resolve('/tmp/dianzi-user-home')

  it('defaults production builds to ~/.dianzi and dianzi:// while ignoring ambient DSH_HOME', () => {
    const identity = resolveDianziIdentity({
      appName: 'dianzi-harness',
      userHome,
      env: { DSH_HOME: '/tmp/upstream-dsh-home' },
    })
    expect(identity).toEqual({
      isBeta: false,
      appId: 'com.dianzikaigong.harness',
      homeDir: join(userHome, '.dianzi'),
      protocolScheme: 'dianzi',
    })
  })

  it('defaults beta builds to ~/.dianzi-beta and dianzi-beta://', () => {
    const identity = resolveDianziIdentity({
      appName: 'dianzi-harness-beta',
      userHome,
      env: { DSH_HOME: '/tmp/upstream-dsh-home' },
    })
    expect(identity).toEqual({
      isBeta: true,
      appId: 'com.dianzikaigong.harness.beta',
      homeDir: join(userHome, '.dianzi-beta'),
      protocolScheme: 'dianzi-beta',
    })
  })

  it('honors DIANZI_HOME override including tilde expansion', () => {
    expect(resolveDianziIdentity({
      appName: 'dianzi-harness',
      userHome,
      env: { DIANZI_HOME: '~/custom-dianzi', DSH_HOME: '/tmp/upstream-dsh-home' },
    }).homeDir).toBe(join(userHome, 'custom-dianzi'))

    expect(resolveDianziIdentity({
      appName: 'dianzi-harness',
      userHome,
      env: { DIANZI_HOME: '  /tmp/explicit-dianzi  ' },
    }).homeDir).toBe(resolve('/tmp/explicit-dianzi'))
  })
})
