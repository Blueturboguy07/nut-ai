import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { PROVIDER_MODELS, cheapestModel, normalizeModelId } from './index.js'

const RETIRED_GOOGLE_MODELS = [
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
] as const

const PROVIDERS = ['google', 'openai', 'anthropic'] as const

const offeredIds = (provider: (typeof PROVIDERS)[number]): string[] =>
  PROVIDER_MODELS[provider].map((m) => m.id)

describe('Google offered models', () => {
  it('offers at least one Google model and none of the retired models', () => {
    const googleIds = offeredIds('google')
    expect(googleIds.length).toBeGreaterThan(0)
    for (const retired of RETIRED_GOOGLE_MODELS) {
      expect(googleIds).not.toContain(retired)
    }
  })

  it('cheapestModel for Google is a currently offered non-retired model', () => {
    const cheapest = cheapestModel('google').id
    expect(offeredIds('google')).toContain(cheapest)
    expect(RETIRED_GOOGLE_MODELS).not.toContain(cheapest)
  })
})

describe('normalizeModelId', () => {
  it('replaces every retired Google model id with a currently offered Google model', () => {
    const googleIds = offeredIds('google')
    for (const retired of RETIRED_GOOGLE_MODELS) {
      const normalized = normalizeModelId('google', retired)
      expect(googleIds, `retired model ${retired}`).toContain(normalized)
      expect(RETIRED_GOOGLE_MODELS).not.toContain(normalized)
    }
  })

  it('keeps currently offered and other non-retired model ids unchanged', () => {
    for (const provider of PROVIDERS) {
      for (const id of offeredIds(provider)) {
        expect(normalizeModelId(provider, id)).toBe(id)
      }
    }
    expect(normalizeModelId('openai', 'gpt-4o-mini')).toBe('gpt-4o-mini')
    expect(normalizeModelId('anthropic', 'claude-haiku-4-5-20251001')).toBe('claude-haiku-4-5-20251001')
  })

  it('sends an unknown saved id to the provider default', () => {
    expect(normalizeModelId('google', 'gemini-3-flash-lite')).toBe(cheapestModel('google').id)
    expect(normalizeModelId('google', 'gemini-custom-preview')).toBe(cheapestModel('google').id)
    expect(normalizeModelId('openai', 'publik-fast')).toBe(cheapestModel('openai').id)
  })

  // Dec 2026: Pro has no free tier, so a free key answers 429 on every scan.
  it('sends a saved Pro id that is not offered to Flash, never to Pro', () => {
    for (const id of ['gemini-2.5-pro', 'gemini-3.1-pro-preview', 'gemini-3-pro-preview']) {
      expect(normalizeModelId('google', id), id).toBe('gemini-flash-latest')
    }
  })

  it('returns the provider cheapest model for null, undefined, empty, or blank input', () => {
    const emptyInputs: Array<string | null | undefined> = [null, undefined, '', ' ', '   ', '\t\n  ']
    for (const provider of PROVIDERS) {
      const expected = cheapestModel(provider).id
      for (const saved of emptyInputs) {
        expect(normalizeModelId(provider, saved), `${provider} with ${JSON.stringify(saved)}`).toBe(expected)
      }
    }
  })

  it('is idempotent and always produces a non-blank, non-retired id (property)', () => {
    const allOffered = PROVIDERS.flatMap((p) => offeredIds(p))
    const providerArb = fc.constantFrom(...PROVIDERS)
    const offeredArb: fc.Arbitrary<string | null | undefined> =
      allOffered.length > 0
        ? fc.integer({ min: 0, max: allOffered.length - 1 }).map((i) => allOffered[i])
        : fc.constant<string | null | undefined>(undefined)
    const savedArb: fc.Arbitrary<string | null | undefined> = fc.oneof(
      fc.constant<string | null | undefined>(null),
      fc.constant<string | null | undefined>(undefined),
      fc.constant<string | null | undefined>(''),
      fc.constantFrom(' ', '   ', '\t', '\n ', ' \r\n\t '),
      fc.constantFrom(...RETIRED_GOOGLE_MODELS),
      offeredArb,
      fc.string(),
    )

    fc.assert(
      fc.property(providerArb, savedArb, (provider, saved) => {
        const once = normalizeModelId(provider, saved)
        const twice = normalizeModelId(provider, once)
        expect(twice).toBe(once)
        expect(once.trim().length).toBeGreaterThan(0)
        if (provider === 'google') {
          expect(RETIRED_GOOGLE_MODELS).not.toContain(once)
        }
      }),
      { seed: 20260401, numRuns: 200 },
    )
  })
})
