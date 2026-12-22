import { describe, expect, it, vi } from 'vitest'
import { runScan, runScanWithFallback } from './client'

type Call = { url: string; body: unknown }

function scripted(responses: Array<{ status: number; body: string; headers?: Record<string, string> }>) {
  const calls: Call[] = []
  const impl = vi.fn(async (url: unknown, init?: { body?: string }) => {
    calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined })
    const r = responses[Math.min(calls.length - 1, responses.length - 1)]!
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.headers ?? {}),
      text: async () => r.body,
    } as Response
  })
  return { calls, impl: impl as unknown as typeof fetch }
}

const REQ = (
  provider: 'google' | 'anthropic' | 'openai',
  over: { model?: string; jsonSchema?: unknown } = {},
) => ({
  provider,
  model:
    over.model ??
    (provider === 'google'
      ? 'gemini-2.5-flash-lite'
      : provider === 'openai'
        ? 'gpt-4o-mini'
        : 'claude-haiku-4-5-20251001'),
  credential: { kind: 'api_key' as const, value: 'test-key' },
  imagesBase64: ['AAAA'],
  localSignalsBlock: '',
  jsonSchema: 'jsonSchema' in over ? over.jsonSchema : { type: 'object' },
})

const GOOGLE_BAD_KEY_400 = JSON.stringify({
  error: {
    code: 400,
    message: 'API key not valid. Please pass a valid API key.',
    status: 'INVALID_ARGUMENT',
    details: [{ reason: 'API_KEY_INVALID' }],
  },
})

const GOOGLE_LOCATION_400 = JSON.stringify({
  error: {
    code: 400,
    message: 'User location is not supported for the API use.',
    status: 'FAILED_PRECONDITION',
  },
})

const ANTHROPIC_LOW_CREDIT_400 = JSON.stringify({
  type: 'error',
  error: {
    type: 'invalid_request_error',
    message:
      'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.',
  },
})

const OPENAI_BILLING_400 = JSON.stringify({
  error: {
    message: 'Billing hard limit has been reached. Please check your billing details.',
    type: 'invalid_request_error',
    code: 'billing_hard_limit_reached',
  },
})

const GOOGLE_QUOTA_400 = JSON.stringify({
  error: {
    code: 400,
    message: 'Quota exceeded for the free tier. Enable billing to continue.',
    status: 'FAILED_PRECONDITION',
  },
})

const GOOGLE_OK = JSON.stringify({
  candidates: [{ content: { parts: [{ text: '{"is_food":true}' }] } }],
  usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6 },
})

const ANTHROPIC_OK = JSON.stringify({
  content: [{ type: 'text', text: '{"is_food":true}' }],
  usage: { input_tokens: 12, output_tokens: 6 },
})

describe('HTTP 400 classification', () => {
  it('classifies Google bad-key 400 as key-invalid, not retryable, and does not retry in runScanWithFallback', async () => {
    const direct = await runScan(REQ('google'), scripted([{ status: 400, body: GOOGLE_BAD_KEY_400 }]).impl)
    expect(direct.ok).toBe(false)
    if (!direct.ok) {
      expect(direct.error.kind).toBe('key-invalid')
      expect(direct.error.retryable).toBe(false)
      expect(direct.error.httpStatus).toBe(400)
      expect(direct.error.message.length).toBeGreaterThan(0)
    }

    const { calls, impl } = scripted([{ status: 400, body: GOOGLE_BAD_KEY_400 }])
    const fallback = await runScanWithFallback(REQ('google'), impl)
    expect(fallback.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!fallback.ok) {
      expect(fallback.error.kind).toBe('key-invalid')
      expect(fallback.error.retryable).toBe(false)
      expect(fallback.error.httpStatus).toBe(400)
    }
  })

  it('explains Google region-unsupported 400 (free tier unavailable and what to do), not retryable, no retry', async () => {
    const direct = await runScan(REQ('google'), scripted([{ status: 400, body: GOOGLE_LOCATION_400 }]).impl)
    expect(direct.ok).toBe(false)
    if (!direct.ok) {
      expect(direct.error.retryable).toBe(false)
      expect(direct.error.httpStatus).toBe(400)
      expect(direct.error.message).toMatch(/free[- ]tier/i)
      expect(direct.error.message).toMatch(/region|country|location|area/i)
      expect(direct.error.message).toMatch(
        /billing|paid|pay|plan|publik|provider|switch|upgrade|enable|ai studio|settings|key/i,
      )
    }

    const { calls, impl } = scripted([{ status: 400, body: GOOGLE_LOCATION_400 }])
    const fallback = await runScanWithFallback(REQ('google'), impl)
    expect(fallback.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!fallback.ok) {
      expect(fallback.error.retryable).toBe(false)
      expect(fallback.error.httpStatus).toBe(400)
    }
  })

  it('classifies Anthropic low-credit 400 as quota-exhausted, not retryable, never mentions Google, no retry', async () => {
    const direct = await runScan(
      REQ('anthropic'),
      scripted([{ status: 400, body: ANTHROPIC_LOW_CREDIT_400 }]).impl,
    )
    expect(direct.ok).toBe(false)
    if (!direct.ok) {
      expect(direct.error.kind).toBe('quota-exhausted')
      expect(direct.error.retryable).toBe(false)
      expect(direct.error.httpStatus).toBe(400)
      expect(direct.error.message).toMatch(/anthropic|credit|billing|quota|balance|plan|account/i)
      expect(direct.error.message).not.toMatch(/google|gemini|ai studio/i)
      expect(direct.error.message).not.toMatch(/openai/i)
    }

    const { calls, impl } = scripted([{ status: 400, body: ANTHROPIC_LOW_CREDIT_400 }])
    const fallback = await runScanWithFallback(REQ('anthropic'), impl)
    expect(fallback.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!fallback.ok) {
      expect(fallback.error.kind).toBe('quota-exhausted')
      expect(fallback.error.retryable).toBe(false)
      expect(fallback.error.message).not.toMatch(/google|gemini|ai studio/i)
    }
  })

  it('classifies OpenAI billing/quota 400 as quota-exhausted, not retryable, right provider copy, no retry', async () => {
    const { calls, impl } = scripted([{ status: 400, body: OPENAI_BILLING_400 }])
    const r = await runScanWithFallback(REQ('openai'), impl)
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!r.ok) {
      expect(r.error.kind).toBe('quota-exhausted')
      expect(r.error.retryable).toBe(false)
      expect(r.error.httpStatus).toBe(400)
      expect(r.error.message).toMatch(/openai|credit|billing|quota|balance|plan|account/i)
      expect(r.error.message).not.toMatch(/google|gemini|ai studio|anthropic|claude/i)
    }
  })

  it('classifies Google billing/quota/free-tier 400 as quota-exhausted, not retryable, right provider copy, no retry', async () => {
    const { calls, impl } = scripted([{ status: 400, body: GOOGLE_QUOTA_400 }])
    const r = await runScanWithFallback(REQ('google'), impl)
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!r.ok) {
      expect(r.error.kind).toBe('quota-exhausted')
      expect(r.error.retryable).toBe(false)
      expect(r.error.httpStatus).toBe(400)
      expect(r.error.message).toMatch(/google|gemini|credit|billing|quota|free[- ]tier|plan|account/i)
      expect(r.error.message).not.toMatch(/anthropic|claude|openai/i)
    }
  })
})

describe('runScanWithFallback on other HTTP 400 responses', () => {
  it('retries once without the schema on a structural 400 and returns usedSchemaFallback true on success', async () => {
    const google = scripted([
      { status: 400, body: JSON.stringify({ error: { code: 400, message: 'Invalid JSON schema' } }) },
      { status: 200, body: GOOGLE_OK },
    ])
    const gRes = await runScanWithFallback(REQ('google'), google.impl)
    expect(gRes.ok).toBe(true)
    expect(gRes.usedSchemaFallback).toBe(true)
    expect(google.calls).toHaveLength(2)
    expect(JSON.stringify(google.calls[0]!.body)).toContain('responseSchema')
    expect(JSON.stringify(google.calls[1]!.body)).not.toContain('responseSchema')

    const anthropic = scripted([
      { status: 400, body: JSON.stringify({ error: { message: 'Unsupported output_config schema' } }) },
      { status: 200, body: ANTHROPIC_OK },
    ])
    const aRes = await runScanWithFallback(REQ('anthropic'), anthropic.impl)
    expect(aRes.ok).toBe(true)
    expect(aRes.usedSchemaFallback).toBe(true)
    expect(anthropic.calls).toHaveLength(2)
    expect(JSON.stringify(anthropic.calls[0]!.body)).toContain('output_config')
    expect(JSON.stringify(anthropic.calls[1]!.body)).not.toContain('output_config')
  })

  it('surfaces the second failure (such as 429 rate limiting) rather than the first 400 when the retry fails', async () => {
    const { calls, impl } = scripted([
      { status: 400, body: JSON.stringify({ error: { message: 'Schema rejected' } }) },
      { status: 429, body: JSON.stringify({ error: { message: 'Rate limit exceeded' } }) },
    ])
    const r = await runScanWithFallback(REQ('google'), impl)
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(2)
    if (!r.ok) {
      expect(r.error.kind).toBe('error-retryable')
      expect(r.error.retryable).toBe(true)
      expect(r.error.httpStatus).toBe(429)
    }
  })

  it('surfaces a second failure of another kind (such as 500 or quota 400) and never retries a third time', async () => {
    const on500 = scripted([
      { status: 400, body: JSON.stringify({ error: { message: 'Schema rejected' } }) },
      { status: 500, body: JSON.stringify({ error: { message: 'Internal error' } }) },
    ])
    const r500 = await runScanWithFallback(REQ('anthropic'), on500.impl)
    expect(r500.ok).toBe(false)
    expect(on500.calls).toHaveLength(2)
    if (!r500.ok) {
      expect(r500.error.kind).toBe('error-retryable')
      expect(r500.error.retryable).toBe(true)
      expect(r500.error.httpStatus).toBe(500)
    }

    const onQuota400 = scripted([
      { status: 400, body: JSON.stringify({ error: { message: 'Schema rejected' } }) },
      { status: 400, body: ANTHROPIC_LOW_CREDIT_400 },
    ])
    const rQuota = await runScanWithFallback(REQ('anthropic'), onQuota400.impl)
    expect(rQuota.ok).toBe(false)
    expect(onQuota400.calls).toHaveLength(2)
    if (!rQuota.ok) {
      expect(rQuota.error.kind).toBe('quota-exhausted')
      expect(rQuota.error.retryable).toBe(false)
      expect(rQuota.error.httpStatus).toBe(400)
    }
  })

  it('does not retry a 400 when the request had no JSON schema', async () => {
    const { calls, impl } = scripted([
      { status: 400, body: JSON.stringify({ error: { message: 'Malformed request' } }) },
    ])
    const r = await runScanWithFallback(REQ('google', { jsonSchema: undefined }), impl)
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
})

describe('existing HTTP status mappings remain unchanged', () => {
  const cases: ReadonlyArray<{ status: number; kind: string; retryable: boolean }> = [
    { status: 401, kind: 'key-invalid', retryable: false },
    { status: 402, kind: 'quota-exhausted', retryable: false },
    { status: 404, kind: 'model-unavailable', retryable: false },
    { status: 429, kind: 'error-retryable', retryable: true },
    { status: 500, kind: 'error-retryable', retryable: true },
  ]

  for (const provider of ['google', 'openai', 'anthropic'] as const) {
    it(`${provider}: keeps 401, 402, 404, 429, and 500 meanings and never schema-retries them`, async () => {
      for (const c of cases) {
        const { calls, impl } = scripted([{ status: c.status, body: '{}' }])
        const r = await runScanWithFallback(REQ(provider), impl)
        expect(r.ok, `${provider} ${c.status}`).toBe(false)
        expect(calls, `${provider} ${c.status} call count`).toHaveLength(1)
        if (!r.ok) {
          expect(r.error.kind, `${provider} ${c.status} kind`).toBe(c.kind)
          expect(r.error.retryable, `${provider} ${c.status} retryable`).toBe(c.retryable)
          expect(r.error.httpStatus, `${provider} ${c.status} httpStatus`).toBe(c.status)
        }
      }
    })
  }
})
