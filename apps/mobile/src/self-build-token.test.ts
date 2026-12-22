import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'

const plugin = createRequire(__filename)('../plugins/withPublikTokenCheck.js') as {
  PHASE_NAME: string
  SCRIPT: string
  GROOVY: string
  KOTLIN: string
}

const BUILD_KEYS = [
  'PUBLIK_APP_TOKEN',
  'PUBLIK_SELF_BUILD',
  'PUBLIK_TEST_HOOKS',
  'EXPO_PUBLIC_PUBLIK_TEST_HOOKS',
  'EXPO_PUBLIC_APP_STORE_BUILD',
  'EXPO_PUBLIC_PUBLIK_GATE_MODE',
  'CONFIGURATION',
] as const

type BuildEnv = Partial<Record<(typeof BUILD_KEYS)[number], string>>

function phase(env: BuildEnv): { status: number; out: string } {
  const base: Record<string, string | undefined> = { ...process.env }
  for (const k of BUILD_KEYS) delete base[k]
  try {
    const out = execFileSync('/bin/sh', ['-c', plugin.SCRIPT], {
      env: { ...base, ...env } as NodeJS.ProcessEnv,
      stdio: 'pipe',
    })
    return { status: 0, out: String(out) }
  } catch (e) {
    const err = e as { status?: number; stdout?: Buffer; stderr?: Buffer }
    return {
      status: err.status ?? 1,
      out: `${String(err.stdout ?? '')}${String(err.stderr ?? '')}`,
    }
  }
}

describe('self-build release check (PUBLIK_SELF_BUILD)', () => {
  it('allows a Release build without a publik token when PUBLIK_SELF_BUILD=1', () => {
    expect(phase({ CONFIGURATION: 'Release', PUBLIK_SELF_BUILD: '1' }).status).toBe(0)
    expect(phase({ CONFIGURATION: 'Release', PUBLIK_SELF_BUILD: '1', PUBLIK_APP_TOKEN: '' }).status).toBe(0)
    expect(
      phase({ CONFIGURATION: 'Release', EXPO_PUBLIC_APP_STORE_BUILD: '0', PUBLIK_SELF_BUILD: '1' }).status,
    ).toBe(0)
  })

  it('still stops a Release build without a publik token when PUBLIK_SELF_BUILD is missing or any value other than 1', () => {
    expect(phase({ CONFIGURATION: 'Release' }).status).not.toBe(0)
    expect(phase({ CONFIGURATION: 'Release', EXPO_PUBLIC_APP_STORE_BUILD: '0' }).status).not.toBe(0)

    for (const val of ['', '0', 'true', 'TRUE', 'yes', '2', ' 1', '1 ', '10']) {
      expect(
        phase({ CONFIGURATION: 'Release', PUBLIK_SELF_BUILD: val }).status,
        `PUBLIK_SELF_BUILD=${JSON.stringify(val)}`,
      ).not.toBe(0)
      expect(
        phase({ CONFIGURATION: 'Release', EXPO_PUBLIC_APP_STORE_BUILD: '0', PUBLIK_SELF_BUILD: val }).status,
        `non-store PUBLIK_SELF_BUILD=${JSON.stringify(val)}`,
      ).not.toBe(0)
    }
  })

  it('never accepts any value other than exact "1" for PUBLIK_SELF_BUILD (property)', () => {
    const otherValueArb = fc.string({ maxLength: 16 }).filter((s) => s !== '1' && !s.includes('\0'))

    fc.assert(
      fc.property(otherValueArb, (val) => {
        const res = phase({
          CONFIGURATION: 'Release',
          EXPO_PUBLIC_APP_STORE_BUILD: '0',
          PUBLIK_SELF_BUILD: val,
        })
        expect(res.status).not.toBe(0)
      }),
      { seed: 20260405, numRuns: 30 },
    )
  })

  it('still refuses an App Store build with the optional gate even when PUBLIK_SELF_BUILD=1', () => {
    const defaultStore = phase({
      CONFIGURATION: 'Release',
      PUBLIK_SELF_BUILD: '1',
      EXPO_PUBLIC_PUBLIK_GATE_MODE: 'optional',
    })
    expect(defaultStore.status).not.toBe(0)
    expect(defaultStore.out).not.toContain('has no publik app token')
    expect(defaultStore.out).toContain('always has the required gate')

    const explicitStore = phase({
      CONFIGURATION: 'Release',
      EXPO_PUBLIC_APP_STORE_BUILD: '1',
      PUBLIK_SELF_BUILD: '1',
      EXPO_PUBLIC_PUBLIK_GATE_MODE: 'optional',
    })
    expect(explicitStore.status).not.toBe(0)
    expect(explicitStore.out).not.toContain('has no publik app token')
    expect(explicitStore.out).toContain('always has the required gate')

    // An App Store build with the required gate passes with PUBLIK_SELF_BUILD=1.
    expect(
      phase({
        CONFIGURATION: 'Release',
        PUBLIK_SELF_BUILD: '1',
        EXPO_PUBLIC_PUBLIK_GATE_MODE: 'required',
      }).status,
    ).toBe(0)

    // A non-App-Store self-build with the optional gate is allowed.
    expect(
      phase({
        CONFIGURATION: 'Release',
        EXPO_PUBLIC_APP_STORE_BUILD: '0',
        PUBLIK_SELF_BUILD: '1',
        EXPO_PUBLIC_PUBLIK_GATE_MODE: 'optional',
      }).status,
    ).toBe(0)
  })

  it('wires PUBLIK_SELF_BUILD into the Android Groovy and Kotlin release checks as well', () => {
    for (const src of [plugin.GROOVY, plugin.KOTLIN]) {
      expect(src).toContain('PUBLIK_SELF_BUILD')
    }
  })
})
