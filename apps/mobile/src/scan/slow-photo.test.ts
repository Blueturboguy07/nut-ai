import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NUTRITION_FTS_SCHEMA, NUTRITION_SCHEMA } from '@nutai/db-adapter'
import { openMemoryDb } from '@nutai/db-adapter/node'

/**
 * Mail of Jan 2 2027, a person with a free Google key: "it still takes forever
 * and oftentimes stuck when identifying an image". Repeated with a made-up
 * Google: no answer was a wait of 240 s with no "Try again" after it, and the
 * photo of before replaced the result of the next one.
 */
const phone = vi.hoisted(() => ({ metered: false, sizes: [] as unknown[], stuck: false }))

vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const image = { width: 3024, height: 4032, saveAsync: async () => ({ base64: 'AAAA' }) }
      const ctx = {
        resize: (size: unknown) => { phone.sizes.push(size); return ctx },
        renderAsync: () => (phone.stuck ? new Promise(() => undefined) : Promise.resolve(image)),
      }
      return ctx
    },
  },
}))
vi.mock('../db/expo-adapter', () => ({
  openNutritionDb: async () => {
    const db = openMemoryDb()
    await db.exec(NUTRITION_SCHEMA)
    await db.exec(NUTRITION_FTS_SCHEMA)
    return db
  },
}))
vi.mock('../eats-in', () => ({ whereYouEat: async () => 'Indonesia' }))
vi.mock('../inference/publik', () => ({ connectPublik: async () => ({ ok: false }), notePublikWallet: async () => undefined, publikAvailable: () => true }))
vi.mock('../inference/resolve', () => ({
  baseUrlOf: () => (phone.metered ? { baseUrl: 'https://publikhq.com/api/v1' } : {}),
  lookupOptionsOf: () => ({}),
  resolveInference: async () => ({
    ok: true,
    value: {
      dialect: phone.metered ? 'openai' : 'google',
      selected: phone.metered ? 'publik' : 'google',
      model: 'm',
      textModel: 'm',
      credential: { kind: 'api_key', value: 'test-key' },
      metered: phone.metered,
      webSearch: false,
    },
  }),
}))

const { getPhase, reset, setPhase } = await import('./store')
const { leaveScan, retryScan, startLabelScan, startScan, stopScan } = await import('./orchestrator')

const MEAL = JSON.stringify({
  schema_version: '1.0.0',
  is_food: true,
  refusal_reason: null,
  items: [{
    name: 'Nasi goreng', canonical_food_key: 'rice, fried', brand: null, food_form: 'piled', qualitative_size: 'medium', weight_basis: 'as_served',
    model_gram_estimate: 300, identification_confidence: 0.8, portion_confidence: 0.5, uncertainty_reason: 'none', visible_reference_objects: [],
    container: null, cooking_method_cues: [], is_beverage: false, beverage_category: null, legible_label_text: null, stated_assumptions: [],
    clarifying_questions: [], fallback_macros_at_estimate: { calories_kcal: 510, protein_g: 14, carbs_g: 62, fat_g: 22, fiber_g: null, sodium_mg: null },
  }],
  meal_overall: { identification_confidence: 0.8, portion_confidence: 0.5, assumptions: [], clarifying_questions: [] },
})

/** One answer of the made-up Google, after some seconds. `null`: never. */
type Answer = { after?: number; status?: number; text?: string } | null
const NEVER: Answer = null
const GOOD: Answer = { text: MEAL }
let asked: Array<{ text: string; photos: number; signal: AbortSignal }> = []

function google(...answers: Answer[]) {
  vi.stubGlobal('fetch', (_url: string, init: { body: string; signal: AbortSignal }) => {
    const parts = (JSON.parse(init.body).contents?.[0]?.parts ?? []) as Array<{ text?: string; inline_data?: unknown }>
    asked.push({ text: parts.map((p) => p.text ?? '').join(''), photos: parts.filter((p) => p.inline_data).length, signal: init.signal })
    const a = answers.length > 1 ? answers.shift()! : answers[0]!
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('canceled')))
      if (!a) return
      const { after = 0, status = 200, text = '{}' } = a
      setTimeout(() => resolve(new Response(status === 200 ? JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) : text, { status })), after * 1000)
    })
  })
}
const seconds = (s: number) => vi.advanceTimersByTimeAsync(s * 1000)

beforeEach(() => {
  vi.useFakeTimers()
  asked = []
  Object.assign(phone, { metered: false, sizes: [], stuck: false })
})
afterEach(() => {
  leaveScan()
  reset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a photo that gets no answer', () => {
  it('ends after 120 s with the own key, names Google, and sends the same photo again', async () => {
    google(NEVER, GOOD)
    void startScan('a.jpg')
    await seconds(119)
    expect(getPhase()).toMatchObject({ kind: 'analyzing', waiting: { company: 'Google', limitS: 120 } })
    await seconds(2)
    expect(getPhase()).toMatchObject({ kind: 'failed', failureKind: 'timeout-ambiguous', canRetry: true, ownKey: true })
    expect(getPhase()).toHaveProperty('message', expect.stringContaining('Google did not answer in 120 seconds'))
    expect(asked).toHaveLength(1)

    void retryScan()
    await seconds(1)
    expect(getPhase()).toMatchObject({ kind: 'ready', photoUri: 'a.jpg' })
    expect(asked[1]!.photos).toBe(1)
    expect(asked[1]!.text).toBe(asked[0]!.text)
  })

  it('publik keeps its 240 s: an earlier end would count with no answer', async () => {
    phone.metered = true
    google(NEVER)
    void startScan('a.jpg')
    await seconds(239)
    expect(getPhase()).toMatchObject({ kind: 'analyzing', waiting: { company: 'publik', limitS: 240 } })
    await seconds(2)
    expect(getPhase()).toMatchObject({ kind: 'failed', canRetry: true, message: expect.stringContaining('probably still counted toward your plan') })
    expect(asked).toHaveLength(1)
  })

  it('the automatic second try shares the one limit', async () => {
    google({ after: 50, text: 'no JSON' }, NEVER)
    void startScan('a.jpg')
    await seconds(51)
    expect(asked).toHaveLength(2)
    await seconds(70)
    expect(getPhase()).toMatchObject({ kind: 'failed', failureKind: 'timeout-ambiguous' })
  })

  it('a first answer that took 70 s leaves no time for a second try', async () => {
    google({ after: 70, text: 'no JSON' })
    void startScan('a.jpg')
    await seconds(71)
    expect(asked).toHaveLength(1)
    expect(getPhase()).toMatchObject({ kind: 'failed', failureKind: 'schema-violation', canRetry: true })
  })

  it('a phone that cannot read the photo says so after 45 s', async () => {
    phone.stuck = true
    void startScan('a.jpg')
    await seconds(46)
    expect(getPhase()).toMatchObject({ kind: 'failed', message: 'Could not read the photo. Try taking it again.' })
  })
})

describe('the way out', () => {
  it('Stop ends the call and keeps the photo', async () => {
    google(NEVER, GOOD)
    void startScan('a.jpg')
    await seconds(25)
    stopScan()
    await seconds(0)
    expect(asked[0]!.signal.aborted).toBe(true)
    expect(getPhase()).toMatchObject({ kind: 'failed', failureKind: 'stopped', canRetry: true, message: 'You stopped the wait. Your photo is still here.' })
    void retryScan()
    await seconds(1)
    expect(getPhase()).toMatchObject({ kind: 'ready', photoUri: 'a.jpg' })
  })

  it('on publik Stop says that the scan may count, and lets the call run to its end', async () => {
    phone.metered = true
    google(NEVER)
    void startScan('a.jpg')
    await seconds(25)
    stopScan()
    await seconds(0)
    expect(asked[0]!.signal.aborted).toBe(false)
    expect(getPhase()).toHaveProperty('message', 'You stopped the wait. Your photo is still here. The scan may still count toward your plan.')
    await seconds(240)
    expect(getPhase()).toMatchObject({ failureKind: 'stopped' })
  })

  it('the photo of before does not replace the result of the next photo', async () => {
    google({ after: 30, status: 503 }, GOOD)
    void startScan('a.jpg')
    await seconds(10)
    leaveScan()
    expect(getPhase()).toEqual({ kind: 'idle' })
    setPhase({ kind: 'captured', photoUri: 'b.jpg' })
    void startScan('b.jpg')
    await seconds(1)
    expect(getPhase()).toMatchObject({ kind: 'ready', photoUri: 'b.jpg' })
    await seconds(60)
    expect(getPhase()).toMatchObject({ kind: 'ready', photoUri: 'b.jpg' })
  })
})

it('a free key that has to wait: the time of the next try', async () => {
  const body = { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '15' }] }, { retryDelay: '36.5s' }] } }
  google({ status: 429, text: JSON.stringify(body) })
  const start = Date.now()
  void startScan('a.jpg')
  await seconds(1)
  expect(getPhase()).toMatchObject({ kind: 'failed', canRetry: true, retryAt: start + 37_000 })
})

it('"Try again" after a label reads the label again, not a meal', async () => {
  google({ status: 503 })
  void startLabelScan('label.jpg')
  await seconds(1)
  expect(getPhase()).toMatchObject({ kind: 'failed', canRetry: true })
  void retryScan()
  await seconds(1)
  expect(asked).toHaveLength(2)
  expect(asked[1]!.text).toBe(asked[0]!.text)
  expect(asked[1]!.text).toContain('nutrition facts label')
})

it('sends a meal as 768 x 1024 and a label as 1024 x 1365, with the place for a meal only', async () => {
  google({ status: 503 })
  void startScan('a.jpg')
  await seconds(1)
  void startLabelScan('label.jpg')
  await seconds(1)
  expect(phone.sizes).toEqual([{ width: 768, height: 1024 }, { width: 1024, height: 1365 }])
  expect(asked[0]!.text).toContain('Where this user eats: "Indonesia"')
  expect(asked[1]!.text).not.toContain('Indonesia')
})
