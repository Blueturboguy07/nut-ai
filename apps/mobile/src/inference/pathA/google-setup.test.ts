import { describe, expect, it, vi } from 'vitest'
import { validateCredential } from './validate'

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown }

function scripted(responses: Array<{ status: number; body?: string }>) {
  const calls: Call[] = []
  const impl = vi.fn(async (url: unknown, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(
        Object.entries(init?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
      ),
      body: init?.body ? JSON.parse(init.body) : undefined,
    })
    const r = responses[Math.min(calls.length - 1, responses.length - 1)]!
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(),
      text: async () => r.body ?? '{}',
    } as Response
  })
  return { calls, impl: impl as unknown as typeof fetch }
}

type ListedModel = {
  name: string
  supportedGenerationMethods?: string[]
  description?: string
}

const modelList = (models: ListedModel[]) => JSON.stringify({ models })

const GOOGLE_BAD_KEY_400 = JSON.stringify({
  error: {
    code: 400,
    message: 'API key not valid. Please pass a valid API key.',
    status: 'INVALID_ARGUMENT',
    details: [{ reason: 'API_KEY_INVALID' }],
  },
})

describe('validateCredential for Google', () => {
  it('succeeds immediately without listing models when the chosen model answers 200', async () => {
    const { calls, impl } = scripted([{ status: 200 }])
    const res = await validateCredential('google', 'gemini-3-flash-lite', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toContain('generativelanguage.googleapis.com')
    expect(calls[0]!.headers['x-goog-api-key']).toBe('g-key')
  })

  it('on 404, lists models, prefers Flash-Lite over Flash and other Gemini models, checks it, and returns modelId', async () => {
    const { calls, impl } = scripted([
      { status: 404, body: '{"error":{"code":404,"message":"Not found"}}' },
      {
        status: 200,
        body: modelList([
          { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-lite', supportedGenerationMethods: ['generateContent'] },
        ]),
      },
      { status: 200, body: '{}' },
    ])

    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.modelId).toBe('gemini-3-flash-lite')
    }
    expect(calls).toHaveLength(3)
    expect(calls[0]!.url).toContain('gemini-2.0-flash')
    expect(calls[1]!.url).toMatch(/generativelanguage\.googleapis\.com\/v1(beta)?\/models(\?|$)/)
    expect(calls[1]!.headers['x-goog-api-key']).toBe('g-key')
    expect(calls[2]!.url).toContain('gemini-3-flash-lite')
    expect(calls[2]!.headers['x-goog-api-key']).toBe('g-key')
  })

  it('prefers a Flash model over other Gemini models when no Flash-Lite model is available', async () => {
    const { calls, impl } = scripted([
      { status: 404 },
      {
        status: 200,
        body: modelList([
          { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
        ]),
      },
      { status: 200 },
    ])

    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.modelId).toBe('gemini-3-flash')
    expect(calls).toHaveLength(3)
    expect(calls[2]!.url).toContain('gemini-3-flash')
  })

  it('falls back to any Gemini model supporting generateContent when no Flash-Lite or Flash model is available', async () => {
    const { calls, impl } = scripted([
      { status: 404 },
      {
        status: 200,
        body: modelList([
          { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] },
        ]),
      },
      { status: 200 },
    ])

    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.modelId).toBe('gemini-3-pro')
    expect(calls).toHaveLength(3)
    expect(calls[2]!.url).toContain('gemini-3-pro')
  })

  it('skips models without generateContent and skips embedding, speech, live, image, and audio models', async () => {
    const { calls, impl } = scripted([
      { status: 404 },
      {
        status: 200,
        body: modelList([
          { name: 'models/gemini-3-flash-lite', supportedGenerationMethods: ['countTokens'] },
          { name: 'models/gemini-3-flash-lite-embedding', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-lite-speech', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-lite-live', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-lite-image', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-lite-audio', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] },
        ]),
      },
      { status: 200 },
    ])

    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.modelId).toBe('gemini-3-pro')
    expect(calls).toHaveLength(3)
    expect(calls[2]!.url).toContain('gemini-3-pro')
  })

  it('returns the 404 model-unavailable result when the model list cannot be read or has no usable model', async () => {
    const failureLists: Array<{ label: string; response: { status: number; body: string } }> = [
      { label: 'list returns 500', response: { status: 500, body: '{"error":"server error"}' } },
      { label: 'list returns invalid json', response: { status: 200, body: 'not valid json {' } },
      { label: 'list is empty', response: { status: 200, body: modelList([]) } },
      {
        label: 'list has only excluded or non-generateContent models',
        response: {
          status: 200,
          body: modelList([
            { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-3-flash-image', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3-flash-audio', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3-flash-live', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3-flash-speech', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3-flash-lite', supportedGenerationMethods: ['countTokens'] },
          ]),
        },
      },
    ]

    for (const c of failureLists) {
      const { calls, impl } = scripted([{ status: 404, body: '{"error":"not found"}' }, c.response])
      const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)
      expect(res.ok, c.label).toBe(false)
      if (!res.ok) {
        expect(res.error.kind, c.label).toBe('model-unavailable')
      }
      expect(calls, c.label).toHaveLength(2)
    }
  })

  it('treats 400 with API_KEY_INVALID as key-invalid and does not ask for the model list', async () => {
    const { calls, impl } = scripted([{ status: 400, body: GOOGLE_BAD_KEY_400 }])
    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'bad' }, impl)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.kind).toBe('key-invalid')
    }
    expect(calls).toHaveLength(1)
  })

  it('reads a model list longer than 400 characters in full', async () => {
    const paddingModels: ListedModel[] = Array.from({ length: 12 }, (_, i) => ({
      name: `models/gemini-embedding-${i}`,
      description: `Padding model description ${'x'.repeat(80)}`,
      supportedGenerationMethods: ['embedContent'],
    }))
    const body = modelList([
      ...paddingModels,
      {
        name: 'models/gemini-3-flash-lite',
        description: 'Usable model appearing well past the 400-character mark',
        supportedGenerationMethods: ['generateContent'],
      },
    ])
    expect(body.length).toBeGreaterThan(1500)

    const { calls, impl } = scripted([
      { status: 404 },
      { status: 200, body },
      { status: 200 },
    ])

    const res = await validateCredential('google', 'gemini-2.0-flash', { kind: 'api_key', value: 'g-key' }, impl)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.modelId).toBe('gemini-3-flash-lite')
    expect(calls).toHaveLength(3)
    expect(calls[2]!.url).toContain('gemini-3-flash-lite')
  })
})
