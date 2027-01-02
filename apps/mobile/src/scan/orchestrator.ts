import * as ImageManipulator from 'expo-image-manipulator'
import { SEEDED_BASELINES, type Band } from '@nutai/confidence'
import {
  LabelPayloadZ,
  ReceiptPayloadZ,
  VISION_WIRE_SCHEMA,
  WebLookupResultZ,
  type IngredientRow,
  type LoggedMeal,
} from '@nutai/core-schema'
import type { PersonalPriors } from '@nutai/gram-engine'
import {
  anthropicWireSchema,
  describedMealBlock,
  eatsInBlock,
  geminiWireSchema,
  openAiWireSchema,
  LABEL_SCAN_PROMPT_VERSION,
  RECEIPT_SCAN_PROMPT_VERSION,
  STRICT_FORMAT_BLOCK,
  type ProviderId,
} from '@nutai/prompt'
import { recomputeAfterEdit, runPipeline, validatePayload, type ScanResult } from '@nutai/pipeline'
import { openNutritionDb } from '../db/expo-adapter'
import { loadFoodDb } from '../db/portions'
import { whereYouEat } from '../eats-in'
import { startDeadline } from '../inference/deadline'
import { COMPANY, stoppedMessage } from '../inference/own-key-copy'
import { runLabelScan, runReceiptScan, runScanWithFallback, runWebLookup, scanTimeoutMs, VISION_TIMEOUT_MS, type ScanFailure } from '../inference/pathA/client'
import { connectPublik, notePublikWallet, publikAvailable } from '../inference/publik'
import { DISCONNECTED_MESSAGE, OWN_KEY_HINT, provisionFailureMessage } from '../inference/publik-copy'
import { baseUrlOf, lookupOptionsOf, resolveInference, type ResolveFailure, type Resolved } from '../inference/resolve'
import { MEAL_SHORT_SIDE, PRINT_SHORT_SIDE, sizeToSend } from './photo-size'
import { afterModelCall, FOOD_DB_FAILED_MESSAGE, foundNoFood, noFoodMessage, unreadableMessage, type MealInput } from './scan-outcome'
import { applyWebOption, getPhase, setPhase, setWebLookup, type ScanPhase } from './store'

/**
 * The scan orchestrator — capture in, ready-to-review meal out.
 *
 * This file is the reason the shutter can navigate IMMEDIATELY: everything
 * here runs behind the result screen's progress states, and every exit is a
 * named phase — never a silent dead end. The sequence:
 *
 *   preparing    resize + EXIF-bake + base64 (local, fast)
 *   identifying  the one model call — the only stage that owns wall-clock time
 *   matching     the deterministic pipeline against the bundled USDA corpus
 *   ready        review screen, editable rows
 *   (background) web-search refinement for items the corpus missed
 *
 * D16 note: the refinement stage transcribes published nutrition facts with a
 * source URL. It replaces AI-estimate rows — the weakest rows on the screen —
 * with cited label data, and never touches a row the database already matched.
 */

const EMPTY_PRIORS: PersonalPriors = { get: () => null, containers: new Map() }

/**
 * The last meal sent to a model, kept for Try again and Fix result: a photo
 * (so a network blip does not re-run image preprocessing), or the words of
 * "Describe a meal" (photoUri '').
 */
type MealSource = { kind: 'photo'; photoUri: string; base64: string } | { kind: 'text'; photoUri: ''; description: string }
let lastCapture: MealSource | null = null

/**
 * One scan at a time owns the result screen. A scan that the person left
 * (Close, back, Stop, a new photo) may still get its answer or its failure
 * minutes later, and that replaced the result of the next photo.
 */
interface Run {
  show: (phase: ScanPhase) => void
  /** Aborted when nobody waits for this scan any more. */
  signal: AbortSignal
  /** The same photo again, for "Try again". Null while there is nothing to send. */
  again: (() => Promise<void>) | null
  /** publik runs and counts a call to its end: the app does not cut it, and says so. */
  metered: boolean
}
let current: { run: Run; controller: AbortController } | null = null

function newRun(): Run {
  current?.controller.abort()
  const controller = new AbortController()
  const run: Run = {
    show: (phase) => {
      if (current?.run === run) setPhase(phase)
    },
    signal: controller.signal,
    again: null,
    metered: false,
  }
  current = { run, controller }
  return run
}

/** The result screen closed. A scan that still runs has no place for its answer. */
export function leaveScan(): void {
  const { kind } = getPhase()
  if (kind !== 'analyzing' && kind !== 'captured') return
  current?.controller.abort()
  current = null
  setPhase({ kind: 'idle' })
}

/** "Stop": no more wait, and the photo stays for "Try again". */
export function stopScan(): void {
  const phase = getPhase()
  if (phase.kind !== 'analyzing' || !current) return
  const { again, metered } = current.run
  const stopped = newRun()
  stopped.again = again
  stopped.show({ kind: 'failed', photoUri: phase.photoUri, message: stoppedMessage(metered, phase.photoUri !== ''), canRetry: again != null, failureKind: 'stopped' })
}

/** The company that the app waits for, and for how long at most. */
function waitFor(r: Resolved, limitMs: number): { company: string; since: number; limitS: number } {
  return { company: r.metered ? 'publik' : COMPANY[r.dialect], since: Date.now(), limitS: Math.round(limitMs / 1000) }
}

/** publik: the call runs to its end, so the plan state after it is still read. */
const stopOf = (run: Run, r: Resolved): { stop?: AbortSignal } => (r.metered ? {} : { stop: run.signal })

/** What a failed call shows. "Try again" is the person's own choice, so it is there after a timeout too. */
function failedPhase(photoUri: string, err: ScanFailure | undefined, message: string, r: Resolved): ScanPhase {
  return {
    kind: 'failed',
    photoUri,
    message,
    // With an own key the limit is for one model: the person can change the model and send the photo again.
    canRetry: err != null && (err.retryable || err.kind === 'timeout-ambiguous' || (!r.metered && err.kind === 'quota-exhausted')),
    ...(err ? { failureKind: err.kind } : {}),
    ...(err?.action ? { action: err.action } : {}),
    ...(err?.retryAfterS ? { retryAt: Date.now() + err.retryAfterS * 1000 } : {}),
    ownKey: !r.metered,
  }
}

function wireSchemaFor(provider: ProviderId): Record<string, unknown> {
  if (provider === 'anthropic') return anthropicWireSchema(VISION_WIRE_SCHEMA)
  if (provider === 'openai') return openAiWireSchema(VISION_WIRE_SCHEMA)
  return geminiWireSchema(VISION_WIRE_SCHEMA)
}

/**
 * Inline base64 stays under 1 MB: publik API asks for it, and no vendor
 * needs more for a meal photo. A 768 x 1024 JPEG at q0.8 is ~50-150 KB;
 * the steps below only run on an unusually busy frame.
 */
const MAX_INLINE_BASE64_BYTES = 1_000_000
const JPEG_QUALITY_STEPS = [0.8, 0.6, 0.45] as const

/** Longer than a slow phone needs for a 50-megapixel photo. After it, the screen says that the photo cannot be read. */
const PREPARE_LIMIT_MS = 45_000

/** A promise of the phone itself (a photo, the food database) that must not wait without an end. */
async function atMost<T>(ms: number, work: Promise<T>): Promise<T> {
  const deadline = startDeadline(ms)
  try {
    return await deadline.within(work)
  } finally {
    deadline.clear()
  }
}

const preprocess = (photoUri: string, shortSide: number): Promise<string> => atMost(PREPARE_LIMIT_MS, smallJpeg(photoUri, shortSide))

async function smallJpeg(photoUri: string, shortSide: number): Promise<string> {
  const ctx = ImageManipulator.ImageManipulator.manipulate(photoUri)
  const full = await ctx.renderAsync()
  const size = sizeToSend(full.width, full.height, shortSide)
  // Resize BEFORE encoding — the order is what bounds memory, not the format.
  const image = size ? await ctx.resize(size).renderAsync() : full
  let base64: string | null = null
  for (const compress of JPEG_QUALITY_STEPS) {
    const saved = await image.saveAsync({
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    })
    if (!saved.base64) throw new Error('preprocess produced no base64')
    base64 = saved.base64
    if (base64.length <= MAX_INLINE_BASE64_BYTES) break
  }
  return base64!
}

/** "Not now" on the AI consent question: nothing was sent. */
const CONSENT_DECLINED_MESSAGE = 'Nothing was sent. Scans need your OK to send the photo to your AI provider; you get the question again with the next scan. Barcode scans and food search work without it.'
const CONSENT_DECLINED_TEXT_MESSAGE = 'Nothing was sent. An estimate from your words needs your OK to send the text to your AI provider; you get the question again next time. Food search works without it.'

/** The copy for "nothing to scan with", per feature. */
function resolveFailureCopy(err: ResolveFailure, feature: 'scan' | 'describe' | 'label' | 'receipt'): { message: string; failureKind: 'no-key' | 'key-invalid' } {
  if (err.kind === 'key-missing') return { message: 'Your saved key is missing. Re-enter it in Profile.', failureKind: 'key-invalid' }
  if (err.kind === 'publik-disconnected') return { message: DISCONNECTED_MESSAGE, failureKind: 'no-key' }
  if (err.kind === 'consent-declined') {
    return { message: feature === 'describe' ? CONSENT_DECLINED_TEXT_MESSAGE : CONSENT_DECLINED_MESSAGE, failureKind: 'no-key' }
  }
  const publikHint = publikAvailable() ? ' Or turn on publik API in Profile — no key needed.' : ''
  const base =
    feature === 'scan'
      ? 'Photo scans need an API key. Add one in Profile — barcode scans and food search work without one.'
      : feature === 'describe'
        ? 'An estimate from your words needs an API key. Add one in Profile — or find each food in the food database, which works without one.'
        : feature === 'label'
        ? 'Reading a label needs an API key. Add one in Profile — or find the product by barcode or search instead.'
        : 'Reading a receipt needs an API key. Add one in Profile.'
  return { message: base + publikHint, failureKind: 'no-key' }
}

/** On publik, every dead end also names the way out (the user's own key). */
function failureMessage(err: ScanFailure, r: Resolved): string {
  if (!r.metered || err.retryable || err.action || /own key/i.test(err.message)) return err.message
  return err.message.replace(/\.?$/, '') + OWN_KEY_HINT
}

/**
 * `401 key_revoked { reprovision: true }` is the idle sweep: the key died of
 * disuse, the 401 arrived before any model ran, and one re-mint against the
 * stored install identity gets the same install back (no second starter).
 * Bounded to one SUCCESSFUL re-mint per app session — this is the one
 * exception to "never auto-retry", and it is not a retry of a billed
 * request. A re-mint that fails does not use the session's one: it does not
 * recurse, so it cannot loop, and the next scan may try again. Its reason
 * (most often publikhq.com's per-network limit, with a wait of up to an
 * hour) replaces "Reconnect it in Profile", which sent the user to a button
 * that hit the same limit.
 */
let reprovisionedThisSession = false
type Reprovision = { again: true } | { again: false; message?: string }
async function maybeReprovision(err: ScanFailure | undefined, r: Resolved): Promise<Reprovision> {
  if (!r.metered || !err?.reprovision || reprovisionedThisSession) return { again: false }
  const re = await connectPublik({ force: true })
  if (!re.ok) return { again: false, message: provisionFailureMessage(re) }
  reprovisionedThisSession = true
  return { again: true }
}

export async function startScan(photoUri: string): Promise<void> {
  const run = newRun()
  run.show({ kind: 'analyzing', photoUri, stage: 'preparing' })

  let base64: string
  try {
    base64 = await preprocess(photoUri, MEAL_SHORT_SIDE)
  } catch {
    run.show({
      kind: 'failed',
      photoUri,
      message: 'Could not read the photo. Try taking it again.',
      canRetry: false,
    })
    return
  }

  if (run.signal.aborted) return
  const source: MealSource = { kind: 'photo', photoUri, base64 }
  lastCapture = source
  await analyze(run, source)
}

/**
 * "Describe a meal": the person's words instead of a photo, through the same
 * model call, pipeline and review screen. Every row is an AI estimate (or a
 * database match the pipeline found for a named food), and can be corrected
 * before it is logged.
 */
export async function startDescribedMeal(description: string): Promise<void> {
  const text = description.trim()
  if (!text) return
  const source: MealSource = { kind: 'text', photoUri: '', description: text }
  lastCapture = source
  await analyze(newRun(), source)
}

/** "Try again": the same photo in the same mode (a meal, a label or a receipt), or the same words. */
export async function retryScan(): Promise<void> {
  await current?.run.again?.()
}

interface AnalyzeOpts {
  /** Prepended context for a Fix Result pass. */
  fixBlock?: string
  /** Prior scan's meta, so the ledger bills one meal for both calls. */
  priorMeta?: { inputTokens: number; outputTokens: number; costUsd: number } | null
  /** Portion fraction to carry across a fix — user answers survive re-analysis. */
  keepFraction?: number
  /** The one automatic retry with the stricter format (scan-outcome.ts). */
  strict?: boolean
  /** When the wait for the AI began: the automatic retry shares the one limit. */
  since?: number
}

async function analyze(run: Run, source: MealSource, opts: AnalyzeOpts = {}): Promise<void> {
  const photoUri = source.photoUri
  run.again = () => analyze(newRun(), source, { ...opts, strict: false, since: undefined })
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying' })
  const input: MealInput = source.kind
  const resolved = await resolveInference()
  if (!resolved.ok) {
    run.show({ kind: 'failed', photoUri, canRetry: false, ...resolveFailureCopy(resolved.error, source.kind === 'text' ? 'describe' : 'scan') })
    return
  }
  const r = resolved.value
  if (run.signal.aborted) return
  run.metered = r.metered

  const limitMs = scanTimeoutMs(r.metered)
  const since = opts.since ?? Date.now()
  const spentMs = Date.now() - since
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying', waiting: { ...waitFor(r, limitMs), since } })
  const context = [
    eatsInBlock(await whereYouEat().catch(() => '')),
    source.kind === 'text' ? describedMealBlock(source.description) : '',
    opts.fixBlock ?? '',
    opts.strict ? STRICT_FORMAT_BLOCK : '',
  ].filter(Boolean).join('\n\n')
  const outcome = await runScanWithFallback({
    provider: r.dialect,
    model: r.model,
    credential: r.credential,
    ...baseUrlOf(r),
    imagesBase64: source.kind === 'photo' ? [source.base64] : [],
    localSignalsBlock: context,
    jsonSchema: wireSchemaFor(r.dialect),
    timeoutMs: limitMs - spentMs,
    ...stopOf(run, r),
  })

  if (outcome.ok && outcome.value.wallet) void notePublikWallet(outcome.value.wallet)
  // Nobody waits for this scan any more: no second call for it.
  if (run.signal.aborted) return
  const payloadValid = outcome.ok && validatePayload(outcome.value.raw) != null
  const next = afterModelCall({
    callOk: outcome.ok,
    failureKind: outcome.ok ? undefined : outcome.error.kind,
    payloadValid,
    // A second call as slow as the first one would pass the limit: then there is no time for it.
    strict: opts.strict === true || (Date.now() - since) * 2 > limitMs,
  })

  if (next === 'retry-strict') {
    // The answer came back and the call counted; its tokens go to the one meal.
    const spent = outcome.ok
      ? {
          inputTokens: outcome.value.inputTokens + (opts.priorMeta?.inputTokens ?? 0),
          outputTokens: outcome.value.outputTokens + (opts.priorMeta?.outputTokens ?? 0),
          costUsd: outcome.value.costUsd + (opts.priorMeta?.costUsd ?? 0),
        }
      : (opts.priorMeta ?? null)
    return analyze(run, source, { ...opts, strict: true, priorMeta: spent, since })
  }
  if (next === 'unreadable') {
    run.show({ kind: 'failed', photoUri, message: unreadableMessage(input), canRetry: true, failureKind: 'schema-violation' })
    return
  }
  if (!outcome.ok) {
    const re = await maybeReprovision(outcome.error, r)
    if (re.again) return analyze(run, source, opts)
    run.show(failedPhase(photoUri, outcome.error, re.message ?? failureMessage(outcome.error, r), r))
    return
  }

  run.show({ kind: 'analyzing', photoUri, stage: 'matching' })

  // The answer is valid here; only the food database can fail now, and that
  // is not the model's fault.
  let result: ScanResult | null = null
  try {
    result = await atMost(MATCH_LIMIT_MS, matchFoods(outcome.value.raw))
  } catch {
    result = null
  }

  if (!result) {
    run.show({ kind: 'failed', photoUri, message: FOOD_DB_FAILED_MESSAGE, canRetry: true })
    return
  }

  if (foundNoFood({ isFood: result.isFood, itemCount: result.items.length })) {
    run.show({ kind: 'failed', photoUri, message: noFoodMessage(input), canRetry: false })
    return
  }

  if (opts.keepFraction != null && opts.keepFraction !== 1) {
    result.meal.portionEatenFraction = opts.keepFraction
    const re = recomputeAfterEdit(result.meal, result.items.map((i) => i.band))
    result = { ...result, totals: re.totals, mealBand: re.mealBand }
  }

  run.show({
    kind: 'ready',
    photoUri: photoUri || null,
    result,
    bands: result.items.map((i) => i.band),
    meta: {
      provider: r.selected,
      model: r.model,
      inputTokens: outcome.value.inputTokens + (opts.priorMeta?.inputTokens ?? 0),
      outputTokens: outcome.value.outputTokens + (opts.priorMeta?.outputTokens ?? 0),
      costUsd: outcome.value.costUsd + (opts.priorMeta?.costUsd ?? 0),
      promptVersion: outcome.value.promptVersion,
    },
    webLookups: {},
  })

  // Fire-and-forget: refinement upgrades rows underneath the review screen.
  if (!run.signal.aborted) void refineMisses(result, outcome.value.raw, r)
}

const MATCH_LIMIT_MS = 30_000

async function matchFoods(raw: unknown): Promise<ScanResult | null> {
  const nutritionDb = await openNutritionDb()
  const foodDb = await loadFoodDb(nutritionDb)
  return runPipeline(
    raw,
    {
      db: nutritionDb,
      priors: EMPTY_PRIORS,
      baselines: SEEDED_BASELINES,
      path: 'cloud',
      now: Date.now(),
    },
    foodDb,
  )
}

/** How many corpus misses we will pay to look up per scan. */
const MAX_LOOKUPS_PER_SCAN = 2

/**
 * Background refinement: every item the corpus missed gets one shot at being
 * upgraded from "AI estimate" to "transcribed from the brand's published
 * nutrition facts". One option auto-applies; several become a question card.
 */
async function refineMisses(result: ScanResult, rawPayload: unknown, r: Resolved): Promise<void> {
  const payload = validatePayload(rawPayload)
  // Two triggers: the corpus missed entirely, or the model saw a BRAND (a logo
  // counts — golden arches on the wrapper). A branded item that matched some
  // generic corpus row still deserves the brand's own published numbers.
  const misses = result.items
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item, index }) =>
        item.resolution === 'miss' || payload?.items[index]?.brand != null,
    )
    .slice(0, MAX_LOOKUPS_PER_SCAN)

  await Promise.all(
    misses.map(async ({ item, index }) => {
      const rowId = item.row.id
      setWebLookup(rowId, { status: 'running' })

      const source = payload?.items[index]
      const lookup = await runWebLookup(
        r.dialect,
        {
          model: r.textModel,
          itemName: source?.name ?? item.row.displayName,
          brand: source?.brand ?? null,
          visualContext: source?.legible_label_text ?? null,
          ...lookupOptionsOf(r),
        },
        r.credential,
      )
      if (lookup.wallet) void notePublikWallet(lookup.wallet)

      if (!lookup.ok) {
        setWebLookup(rowId, { status: 'failed' })
        return
      }
      const parsed = WebLookupResultZ.safeParse(lookup.raw)
      if (!parsed.success || !parsed.data.found || parsed.data.options.length === 0) {
        setWebLookup(rowId, { status: 'failed' })
        return
      }

      setWebLookup(rowId, { status: 'done', result: parsed.data })
      // Unambiguous single match: apply it. The row visibly upgrades from
      // amber AI-estimate to a cited source — that is the payoff moment.
      if (parsed.data.options.length === 1 && !parsed.data.question) {
        applyWebOption(rowId, parsed.data.options[0]!, parsed.data.source_url)
      }
    }),
  )
}

/**
 * Fix Result — free-text correction with a minimal-delta contract.
 *
 * The re-analysis is seeded with the CURRENT ingredient state (including every
 * edit the user already made), and the instruction is explicit that items the
 * correction does not implicate must come back byte-identical. This is what
 * prevents a common failure: re-analysis that deletes the
 * corrections you already made. Cost is merged so the ledger bills one meal.
 */
export async function fixScan(note: string): Promise<void> {
  const phase = getPhase()
  if (phase.kind !== 'ready' || !lastCapture) return

  const rows = phase.result.meal.ingredients
    .map((r) => `- ${r.displayName}: ${Math.round(r.grams)} g`)
    .join('\n')
  const fixBlock = [
    `FIX REQUEST — the user reviewed your previous analysis of this exact ${lastCapture.kind === 'photo' ? 'photo' : 'description'} and asked for a correction.`,
    'The currently accepted analysis:',
    rows,
    `The user's correction: "${note.trim()}"`,
    'Re-emit the FULL JSON payload with ONLY the changes the correction requires.',
    'Every item and gram figure the correction does not implicate must return IDENTICAL to the accepted analysis above — do not re-estimate what the user did not question.',
  ].join('\n')

  const keepFraction = phase.result.meal.portionEatenFraction
  const priorMeta = phase.meta

  await analyze(newRun(), lastCapture, { fixBlock, priorMeta, keepFraction })
}

// ---------------------------------------------------------------------------
// Barcode and label — the zero-and-near-zero-cost paths
// ---------------------------------------------------------------------------

/**
 * Build a ready phase from rows whose numbers came off a package — a barcode
 * row or a transcribed label. No model grams, no repair questions: the printed
 * serving IS the portion, and the only remaining uncertainty is label rounding.
 */
function readyFromRows(
  run: Run,
  rows: IngredientRow[],
  photoUri: string | null,
  engineId: string,
  promptVersion: string | null,
  webLookups: Record<string, import('./store').WebLookupState> = {},
): void {
  const meal: LoggedMeal = {
    id: `meal_${Date.now()}`,
    loggedAt: new Date().toISOString(),
    ingredients: rows,
    portionEatenFraction: 1,
    engineId,
    promptVersion,
    schemaVersion: null,
    clampFlags: [],
  }
  const bands: Band[] = rows.map((r) => ({
    halfPct: r.bandHalfPct,
    tier: 'tight',
    reasons: [
      r.origin === 'label_ocr'
        ? 'Transcribed from the printed nutrition label'
        : r.origin === 'web_lookup'
          ? 'Transcribed from published nutrition facts'
          : 'Matched by barcode to a labeled product',
    ],
  }))
  const { totals, mealBand } = recomputeAfterEdit(meal, bands)
  const result: ScanResult = {
    isFood: true,
    refusalReason: null,
    items: rows.map((row, i) => ({
      row,
      band: bands[i]!,
      resolution: 'barcode',
      gramPathway: row.gramPathway,
    })),
    meal,
    totals,
    mealBand,
    questions: [],
    clampFlags: [],
    zeroHitCount: 0,
  }
  run.show({ kind: 'ready', photoUri, result, bands, meta: null, webLookups })
}

interface BarcodeFoodRow {
  id: number
  name: string
  serving_size_g: number | null
  energy_kcal: number | null
  protein_g: number | null
  fat_g: number | null
  carb_g: number | null
  fiber_g: number | null
  sugar_g: number | null
  sodium_mg: number | null
}

/**
 * Barcode: corpus GTIN hit costs NOTHING — no model call, no network. A miss
 * falls to one web search when a key exists, and to a clear pointer at the
 * label scanner when it does not.
 */
export async function startBarcodeScan(gtin: string): Promise<void> {
  const run = newRun()
  run.show({ kind: 'analyzing', photoUri: '', stage: 'matching' })

  let food: BarcodeFoodRow | null = null
  try {
    const ndb = await openNutritionDb()
    food = await ndb.get<BarcodeFoodRow>(
      `SELECT id, name, serving_size_g, energy_kcal, protein_g, fat_g, carb_g, fiber_g, sugar_g, sodium_mg
       FROM foods WHERE barcode = ? LIMIT 1`,
      [gtin],
    )
  } catch {
    food = null
  }

  if (food && food.energy_kcal != null) {
    const grams = food.serving_size_g ?? 100
    readyFromRows(
      run,
      [
        {
          id: `row_${Date.now()}`,
          displayName: food.name,
          sourceFoodId: String(food.id),
          grams,
          nutrientSnapshot: {
            kcal: food.energy_kcal,
            protein_g: food.protein_g ?? 0,
            fat_g: food.fat_g ?? 0,
            carbs_g: food.carb_g ?? 0,
            fiber_g: food.fiber_g,
            sugar_g: food.sugar_g,
            sodium_mg: food.sodium_mg,
          },
          origin: 'barcode',
          gramPathway: 'packaged_exact',
          bandHalfPct: 0.05,
          isEstimate: false,
          assumptions: [],
        },
      ],
      null,
      'barcode-local',
      null,
    )
    return
  }

  // Not in the corpus. One web search, if we have the means.
  const resolved = await resolveInference()
  if (!resolved.ok) {
    run.show({
      kind: 'failed',
      photoUri: '',
      message: 'This barcode is not in the bundled database. Search the food database by name, or add an AI provider in Profile → AI provider: then the app can look the barcode up or read the printed label.',
      canRetry: false,
    })
    return
  }
  const r = resolved.value

  const lookup = await runWebLookup(
    r.dialect,
    { model: r.textModel, itemName: `the packaged food product with barcode (GTIN/UPC/EAN) ${gtin}`, brand: null, ...lookupOptionsOf(r) },
    r.credential,
  )
  if (lookup.wallet) void notePublikWallet(lookup.wallet)
  const parsed = lookup.ok ? WebLookupResultZ.safeParse(lookup.raw) : null
  const opt = parsed?.success && parsed.data.found ? parsed.data.options[0] : undefined
  if (!opt) {
    run.show({
      kind: 'failed',
      photoUri: '',
      message: 'Could not find this barcode in the database or online. Try the Food label mode — it reads the printed panel directly.',
      canRetry: false,
    })
    return
  }

  const grams = opt.serving_g ?? 100
  const per100 = grams > 0 ? 100 / grams : 0
  readyFromRows(
    run,
    [
      {
        id: `row_${Date.now()}`,
        displayName: opt.label,
        sourceFoodId: null,
        grams,
        nutrientSnapshot: {
          kcal: opt.calories_kcal * per100,
          protein_g: opt.protein_g * per100,
          fat_g: opt.fat_g * per100,
          carbs_g: opt.carbs_g * per100,
          fiber_g: opt.fiber_g == null ? null : opt.fiber_g * per100,
          sugar_g: null,
          sodium_mg: opt.sodium_mg == null ? null : opt.sodium_mg * per100,
        },
        origin: 'web_lookup',
        sourceUrl: parsed!.success ? parsed!.data.source_url : null,
        gramPathway: 'packaged_exact',
        bandHalfPct: 0.1,
        isEstimate: false,
        assumptions: [],
      },
    ],
    null,
    'barcode-web',
    null,
  )
}

/**
 * Label scanner: photograph the printed panel, transcribe it, log it as a
 * packaged_exact row. A label with no printed gram weight fails LOUDLY — a
 * guessed serving weight under a 'packaged_exact' pathway would be a lie in
 * the one place the app promises exactness.
 */
export async function startLabelScan(photoUri: string): Promise<void> {
  const run = newRun()
  run.show({ kind: 'analyzing', photoUri, stage: 'preparing' })

  let base64: string
  try {
    base64 = await preprocess(photoUri, PRINT_SHORT_SIDE)
  } catch {
    run.show({ kind: 'failed', photoUri, message: 'Could not read the photo. Try taking it again.', canRetry: false })
    return
  }
  if (run.signal.aborted) return
  lastCapture = { kind: 'photo', photoUri, base64 }
  await readLabel(run, photoUri, base64)
}

async function readLabel(run: Run, photoUri: string, base64: string): Promise<void> {
  run.again = () => readLabel(newRun(), photoUri, base64)
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying' })
  const resolved = await resolveInference()
  if (!resolved.ok) {
    run.show({ kind: 'failed', photoUri, canRetry: false, ...resolveFailureCopy(resolved.error, 'label') })
    return
  }
  const r = resolved.value
  if (run.signal.aborted) return
  run.metered = r.metered
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying', waiting: waitFor(r, VISION_TIMEOUT_MS) })

  const outcome = await runLabelScan(r.dialect, { model: r.model, imageBase64: base64, ...baseUrlOf(r), ...stopOf(run, r) }, r.credential)
  if (outcome.wallet) void notePublikWallet(outcome.wallet)
  if (run.signal.aborted) return
  if (!outcome.ok) {
    const re = await maybeReprovision(outcome.error, r)
    if (re.again) return readLabel(run, photoUri, base64)
    run.show(failedPhase(photoUri, outcome.error, re.message ?? (outcome.error ? failureMessage(outcome.error, r) : 'The label could not be read.'), r))
    return
  }

  const parsed = LabelPayloadZ.safeParse(outcome.raw)
  if (!parsed.success || parsed.data.per_serving.calories_kcal <= 0) {
    run.show({
      kind: 'failed',
      photoUri,
      message: 'That does not look like a legible nutrition label. Get the whole panel in frame, flat and well lit.',
      canRetry: true,
    })
    return
  }
  if (parsed.data.serving_g == null) {
    run.show({
      kind: 'failed',
      photoUri,
      message: 'The label was read, but it prints no gram weight for the serving — without it the numbers cannot be scaled honestly. Include the serving-size line in the photo if it has one.',
      canRetry: true,
    })
    return
  }

  const label = parsed.data
  const grams = label.serving_g!
  const per100 = 100 / grams
  const p = label.per_serving
  readyFromRows(
    run,
    [
      {
        id: `row_${Date.now()}`,
        displayName: label.product_name ?? 'Labeled item',
        sourceFoodId: null,
        grams,
        nutrientSnapshot: {
          kcal: p.calories_kcal * per100,
          protein_g: p.protein_g * per100,
          fat_g: p.fat_g * per100,
          carbs_g: p.carbs_g * per100,
          fiber_g: p.fiber_g == null ? null : p.fiber_g * per100,
          sugar_g: p.sugar_g == null ? null : p.sugar_g * per100,
          sodium_mg: p.sodium_mg == null ? null : p.sodium_mg * per100,
        },
        origin: 'label_ocr',
        gramPathway: 'packaged_exact',
        bandHalfPct: 0.05,
        isEstimate: false,
        assumptions: [],
      },
    ],
    photoUri,
    'label-scan',
    LABEL_SCAN_PROMPT_VERSION,
  )
}

/**
 * Receipt mode — the meal you didn't photograph.
 *
 * The model transcribes merchant + line items off the paper; every NUMBER then
 * comes from one web lookup per item with the merchant as the brand. Items the
 * lookup cannot resolve are dropped and named in the failure copy rather than
 * logged as zeros — a silent zero-calorie Big Mac is worse than an honest gap.
 */
const MAX_RECEIPT_ITEMS = 8

export async function startReceiptScan(photoUri: string): Promise<void> {
  const run = newRun()
  run.show({ kind: 'analyzing', photoUri, stage: 'preparing' })

  let base64: string
  try {
    base64 = await preprocess(photoUri, PRINT_SHORT_SIDE)
  } catch {
    run.show({ kind: 'failed', photoUri, message: 'Could not read the photo. Try taking it again.', canRetry: false })
    return
  }
  if (run.signal.aborted) return
  lastCapture = { kind: 'photo', photoUri, base64 }
  await readReceipt(run, photoUri, base64)
}

async function readReceipt(run: Run, photoUri: string, base64: string): Promise<void> {
  run.again = () => readReceipt(newRun(), photoUri, base64)
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying' })
  const resolved = await resolveInference()
  if (!resolved.ok) {
    run.show({ kind: 'failed', photoUri, canRetry: false, ...resolveFailureCopy(resolved.error, 'receipt') })
    return
  }
  const r = resolved.value

  if (run.signal.aborted) return
  run.metered = r.metered
  run.show({ kind: 'analyzing', photoUri, stage: 'identifying', waiting: waitFor(r, VISION_TIMEOUT_MS) })
  const outcome = await runReceiptScan(r.dialect, { model: r.model, imageBase64: base64, ...baseUrlOf(r), ...stopOf(run, r) }, r.credential)
  if (outcome.wallet) void notePublikWallet(outcome.wallet)
  if (run.signal.aborted) return
  if (!outcome.ok) {
    const re = await maybeReprovision(outcome.error, r)
    if (re.again) return readReceipt(run, photoUri, base64)
    run.show(failedPhase(photoUri, outcome.error, re.message ?? (outcome.error ? failureMessage(outcome.error, r) : 'The receipt could not be read.'), r))
    return
  }

  const receipt = ReceiptPayloadZ.safeParse(outcome.raw)
  if (!receipt.success || receipt.data.items.length === 0) {
    run.show({
      kind: 'failed',
      photoUri,
      message: 'No food lines found on that receipt. Get the itemized part flat and in focus.',
      canRetry: true,
    })
    return
  }

  run.show({ kind: 'analyzing', photoUri, stage: 'matching' })
  const merchant = receipt.data.merchant
  const items = receipt.data.items.slice(0, MAX_RECEIPT_ITEMS)

  const looked = await Promise.all(
    items.map(async (item) => ({
      item,
      lookup: await runWebLookup(
        r.dialect,
        { model: r.textModel, itemName: item.name, brand: merchant, ...lookupOptionsOf(r) },
        r.credential,
      ),
    })),
  )

  const rows: IngredientRow[] = []
  const webLookups: Record<string, import('./store').WebLookupState> = {}
  const unresolved: string[] = []

  for (const { item, lookup } of looked) {
    if (lookup.wallet) void notePublikWallet(lookup.wallet)
    const parsed = lookup.ok ? WebLookupResultZ.safeParse(lookup.raw) : null
    const data = parsed?.success && parsed.data.found && parsed.data.options.length > 0 ? parsed.data : null
    if (!data) {
      unresolved.push(item.name)
      continue
    }
    const opt = data.options[0]!
    const grams = (opt.serving_g ?? 100) * item.quantity
    const per100 = grams > 0 ? (100 * item.quantity) / grams : 0
    const rowId = `row_${Date.now()}_${rows.length}`
    rows.push({
      id: rowId,
      displayName: item.quantity > 1 ? `${opt.label} × ${item.quantity}` : opt.label,
      sourceFoodId: null,
      grams,
      nutrientSnapshot: {
        kcal: opt.calories_kcal * per100,
        protein_g: opt.protein_g * per100,
        carbs_g: opt.carbs_g * per100,
        fat_g: opt.fat_g * per100,
        fiber_g: opt.fiber_g == null ? null : opt.fiber_g * per100,
        sugar_g: null,
        sodium_mg: opt.sodium_mg == null ? null : opt.sodium_mg * per100,
      },
      origin: 'web_lookup',
      sourceUrl: data.source_url,
      gramPathway: 'packaged_exact',
      bandHalfPct: 0.1,
      isEstimate: false,
      assumptions: [],
    })
    // Several menu variants → the question card renders under the row.
    if (data.options.length > 1) {
      webLookups[rowId] = { status: 'done', result: data }
    }
  }

  if (rows.length === 0) {
    run.show({
      kind: 'failed',
      photoUri,
      message: `Read the receipt but could not find nutrition for: ${unresolved.join(', ')}. Add them by search instead.`,
      canRetry: false,
    })
    return
  }

  readyFromRows(run, rows, photoUri, 'receipt-scan', RECEIPT_SCAN_PROMPT_VERSION, webLookups)
}

/**
 * Free-text "Other" answer on a question card: one more search, seeded with
 * what the user typed.
 */
export async function lookupOther(rowId: string, typed: string): Promise<void> {
  const resolved = await resolveInference()
  if (!resolved.ok) return
  const r = resolved.value

  setWebLookup(rowId, { status: 'running' })
  const lookup = await runWebLookup(r.dialect, { model: r.textModel, itemName: typed, brand: null, ...lookupOptionsOf(r) }, r.credential)
  if (lookup.wallet) void notePublikWallet(lookup.wallet)
  if (!lookup.ok) {
    setWebLookup(rowId, { status: 'failed' })
    return
  }
  const parsed = WebLookupResultZ.safeParse(lookup.raw)
  if (!parsed.success || !parsed.data.found || parsed.data.options.length === 0) {
    setWebLookup(rowId, { status: 'failed' })
    return
  }
  setWebLookup(rowId, { status: 'done', result: parsed.data })
  if (parsed.data.options.length === 1) {
    applyWebOption(rowId, parsed.data.options[0]!, parsed.data.source_url)
  }
}
