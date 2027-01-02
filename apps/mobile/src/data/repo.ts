import { migrate, type DbAdapter } from '@nutai/db-adapter'
import {
  computeMacros,
  computeTrend,
  isDayCompleteEnough,
  adaptiveTargetWithFloor,
  sexOf,
  trendSlopeLbPerWeek,
  updateAdaptiveTdee,
  type Goal,
  type MacroTargets,
  type WeightPoint,
} from '@nutai/goals'
import Storage from 'expo-sqlite/kv-store'
import { ONBOARDING_DONE_KEY } from '../onboarding/done-key'
import { EXPORT_TABLES, WIPE_ONLY_TABLES } from './backup-core'
import { dayEntries as entriesOf, deleteEntry, setEntryGrams, type DayEntry } from './day-entries'
import { fixScaledSearchSnapshots } from './manual-food'
import { localDate, slotFor } from './date-utils'
import { clearCredential } from '../inference/credentials'
import { forgetPublikNow } from '../inference/publik'
import { openUserDb } from '../db/expo-adapter'
import type { UnitSystem } from '../units'

export { localDate, slotFor }

/**
 * The read/write layer over `user.db`.
 *
 * Every screen goes through here rather than holding its own SQL, so the
 * invariants live in one place: goals are append-only, day totals are always
 * derived from log_items rather than stored, and the adaptive loop can never run
 * on days it should not admit.
 */

let opening: Promise<DbAdapter> | null = null

/**
 * The one handle on user.db, opened and migrated once per run.
 *
 * The PROMISE is kept, not the finished handle. Home asks four times at once on
 * its first load, expo-sqlite gives every open the same connection, and four
 * migrations on one connection undid each other: the version was recorded, the
 * tables were not, and set-up could never be saved (0.1.11 and earlier).
 */
export function db(): Promise<DbAdapter> {
  opening ??= openAndMigrate().catch((e: unknown) => {
    // The next call tries again.
    opening = null
    throw e
  })
  return opening
}

async function openAndMigrate(): Promise<DbAdapter> {
  const handle = await openUserDb()
  await migrate(handle, Date.now())
  // Once per phone: the Food Database rows of versions up to 0.1.8 (manual-food.ts).
  await fixScaledSearchSnapshots(handle).catch(() => 0)
  return handle
}


/**
 * Wipe every local trace and send the app back to the first onboarding screen.
 *
 * Deletes user data, drops the stored API credentials out of the Keychain,
 * disconnects publik API (revoking this phone's key on the server, best
 * effort), and clears the completion flag. The bundled nutrition corpus is left alone — it is
 * a read-only build artifact, not user data, and re-importing 4.7 MB to prove a
 * point would just make this slow.
 */
export async function resetEverything(): Promise<void> {
  const h = await db()
  // ONE source of truth for "what counts as user data": the backup lists.
  // Children before parents, so foreign keys never block the wipe.
  const tables: string[] = [...([...EXPORT_TABLES] as string[]).reverse(), ...WIPE_ONLY_TABLES]
  await h.transaction(async (tx) => {
    for (const t of tables) {
      // A missing table is not an error here — an interrupted migration should
      // still be resettable, which is exactly when someone reaches for this.
      try {
        await tx.run(`DELETE FROM ${t}`)
      } catch {
        /* table absent */
      }
    }
  })

  for (const p of ['anthropic', 'openai', 'google'] as const) {
    await clearCredential(p)
  }
  // Sign out of publik on this phone now; the revoke goes in the background.
  const revoke = await forgetPublikNow()
  void revoke()

  await Storage.removeItem(ONBOARDING_DONE_KEY)
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export interface CurrentGoal {
  goalType: Goal
  targetKcal: number
  targetRawKcal: number
  floorApplied: boolean
  protein_g: number
  fat_g: number
  carbs_g: number
  bmr: number
  tdee: number
  adaptive: boolean
  effectiveFrom: number
}

/**
 * The goal in force right now.
 *
 * `goals` is append-only, so "current" means the newest row — and a historical
 * day can still be read against whichever row was in force that day. Recomputing
 * March against August's target would silently rewrite whether someone hit their
 * goal three months ago.
 */
export async function currentGoal(): Promise<CurrentGoal | null> {
  const h = await db()
  const row = await h.get<{
    goal_type: string
    target_kcal: number
    target_raw_kcal: number
    floor_applied: number
    protein_g: number
    fat_g: number
    carbs_g: number
    bmr: number
    tdee: number
    adaptive: number
    effective_from: number
  }>('SELECT * FROM goals ORDER BY effective_from DESC, id DESC LIMIT 1')

  if (!row) return null
  return {
    goalType: row.goal_type as Goal,
    targetKcal: row.target_kcal,
    targetRawKcal: row.target_raw_kcal,
    floorApplied: row.floor_applied === 1,
    protein_g: row.protein_g,
    fat_g: row.fat_g,
    carbs_g: row.carbs_g,
    bmr: row.bmr,
    tdee: row.tdee,
    adaptive: row.adaptive === 1,
    effectiveFrom: row.effective_from,
  }
}

export async function setting(key: string, fallback = ''): Promise<string> {
  const h = await db()
  const row = await h.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key])
  return row?.value ?? fallback
}

export async function putSetting(key: string, value: string): Promise<void> {
  const h = await db()
  await h.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', [key, value])
}

/** Pounds or kilograms, as the person chose in the set-up, on Profile or on Log weight. `before`: the answer while the set-up is not finished. */
export async function unitSystem(before: UnitSystem = 'imperial'): Promise<UnitSystem> {
  const h = await db()
  const row = await h.get<{ units: string }>('SELECT units FROM user_profile WHERE id = 1')
  return row ? (row.units === 'metric' ? 'metric' : 'imperial') : before
}

/** Only the words change: every stored weight stays in kg. */
export async function putUnitSystem(units: UnitSystem): Promise<void> {
  const h = await db()
  await h.run('UPDATE user_profile SET units = ? WHERE id = 1', [units])
}

/** A consent the user gave, with when and to which version of the text. */
export async function recordConsent(key: string, detail: string): Promise<void> {
  const h = await db()
  await h.run('INSERT OR REPLACE INTO consents (key, granted, granted_at, detail) VALUES (?, 1, ?, ?)', [key, Date.now(), detail])
}

/** True when the user gave this consent. `version`: to this text, not to another one. */
export async function consentGiven(key: string, version?: string): Promise<boolean> {
  const h = await db()
  const row = await h.get<{ granted: number; detail: string | null }>('SELECT granted, detail FROM consents WHERE key = ?', [key])
  return row?.granted === 1 && (version == null || row.detail === version)
}

/** The birth year from onboarding, or null (not asked yet, or no profile). */
export async function birthYearOnFile(): Promise<number | null> {
  try {
    const h = await db()
    const row = await h.get<{ birth_year: number | null }>('SELECT birth_year FROM user_profile WHERE id = 1')
    return typeof row?.birth_year === 'number' ? row.birth_year : null
  } catch {
    return null
  }
}

/** Manual target override from the plan screen's pencil icons. */
export async function overrideTargets(
  next: { targetKcal: number; macros: MacroTargets },
  base: CurrentGoal,
  now: number,
): Promise<void> {
  const h = await db()
  await h.run(
    `INSERT INTO goals
       (effective_from, goal_type, rate_lb_per_week, target_kcal, target_raw_kcal,
        floor_applied, protein_g, fat_g, carbs_g, bmr, tdee, adaptive)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      now,
      base.goalType,
      null,
      next.targetKcal,
      next.targetKcal,
      0,
      next.macros.protein_g,
      next.macros.fat_g,
      next.macros.carbs_g,
      base.bmr,
      base.tdee,
      // A hand-set target turns the adaptive loop OFF. Silently overwriting a
      // number the user deliberately chose is the fastest way to lose their
      // trust in every other number.
      0,
    ],
  )
}

// ---------------------------------------------------------------------------
// Day totals
// ---------------------------------------------------------------------------

export interface DayTotals {
  kcal: number
  protein_g: number
  fat_g: number
  carbs_g: number
  mealCount: number
  distinctSlots: number
  pendingCount: number
}

/**
 * Derived from log_items on every read, never stored.
 *
 * `day_summaries` exists as a cache for the widget, but it is droppable and
 * rebuildable — this query is the source of truth.
 */
export async function dayTotals(date: string): Promise<DayTotals> {
  const h = await db()

  const row = await h.get<{
    kcal: number | null
    p: number | null
    f: number | null
    c: number | null
    meals: number | null
    slots: number | null
  }>(
    `SELECT
       SUM(li.snap_energy_kcal * li.grams / 100.0 * m.portion_eaten_fraction) AS kcal,
       SUM(li.snap_protein_g   * li.grams / 100.0 * m.portion_eaten_fraction) AS p,
       SUM(li.snap_fat_g       * li.grams / 100.0 * m.portion_eaten_fraction) AS f,
       SUM(li.snap_carb_g      * li.grams / 100.0 * m.portion_eaten_fraction) AS c,
       COUNT(DISTINCT m.id)        AS meals,
       COUNT(DISTINCT m.meal_slot) AS slots
     FROM meals m
     JOIN log_items li ON li.meal_id = m.id
     WHERE m.local_date = ? AND m.analysis_status IN ('complete','manual')`,
    [date],
  )

  const pending = await h.get<{ c: number }>(
    `SELECT COUNT(*) c FROM meals
     WHERE local_date = ? AND analysis_status IN ('captured','queued','analyzing')`,
    [date],
  )

  return {
    kcal: row?.kcal ?? 0,
    protein_g: row?.p ?? 0,
    fat_g: row?.f ?? 0,
    carbs_g: row?.c ?? 0,
    mealCount: row?.meals ?? 0,
    distinctSlots: row?.slots ?? 0,
    // Pending scans contribute ZERO calories. A number that silently grows later
    // is worse than a number that is visibly incomplete.
    pendingCount: pending?.c ?? 0,
  }
}

// ---------------------------------------------------------------------------
// The day's entries (Home list: name, amount, kcal; change the amount, delete)
// ---------------------------------------------------------------------------

export type { DayEntry }

export async function dayEntries(date: string): Promise<DayEntry[]> {
  return entriesOf(await db(), date)
}

export async function changeEntryGrams(itemId: number, grams: number): Promise<void> {
  await setEntryGrams(await db(), itemId, grams)
}

export async function removeEntry(itemId: number): Promise<void> {
  await deleteEntry(await db(), itemId)
}

// ---------------------------------------------------------------------------
// Exercise
// ---------------------------------------------------------------------------

export interface ExerciseEntry {
  id: number
  name: string
  kcal: number
  /** 'manual' (typed in Log exercise) or the Health import's provenance. */
  provenance: string
}

/**
 * The workouts logged on one day, oldest first. Blind test round 1, Nov 14
 * 2026 (B10): a logged workout showed nowhere; Home now lists them. They do
 * not change the daily target (dayTotals counts food only).
 */
export async function exerciseOn(date: string): Promise<ExerciseEntry[]> {
  const h = await db()
  return h.all<ExerciseEntry>(
    `SELECT id, name, kcal, provenance FROM exercise_entries
     WHERE local_date = ? ORDER BY logged_at, id`,
    [date],
  )
}

/** Remove one workout the person typed in (a Health import is not removed here). */
export async function deleteExercise(id: number): Promise<void> {
  const h = await db()
  await h.run(`DELETE FROM exercise_entries WHERE id = ? AND provenance = 'manual'`, [id])
}

// ---------------------------------------------------------------------------
// Meals
// ---------------------------------------------------------------------------

/**
 * Persist a reviewed scan. One transaction: the meal row, every ingredient with
 * its per-100 g snapshot copied in (never re-looked-up live), and the cost
 * ledger entry with REAL token counts. analysis_status lands as 'complete',
 * which is what dayTotals reads — logging is what makes the Today ring move.
 */
export async function logMeal(
  result: import('@nutai/pipeline').ScanResult,
  meta: {
    provider: string
    model: string
    inputTokens: number
    outputTokens: number
    costUsd: number
  } | null,
  photoUri: string | null,
  now: number,
): Promise<number> {
  const h = await db()
  const date = localDate(now)

  return h.transaction(async (tx) => {
    const meal = await tx.run(
      `INSERT INTO meals (logged_at, local_date, meal_slot, photo_uri, portion_eaten_fraction,
                          analysis_status, engine_id, prompt_version, schema_version,
                          clamp_flags_json, created_at)
       VALUES (?,?,?,?,?,'complete',?,?,?,?,?)`,
      [
        now,
        date,
        slotFor(now),
        photoUri,
        result.meal.portionEatenFraction,
        result.meal.engineId,
        result.meal.promptVersion,
        result.meal.schemaVersion,
        JSON.stringify(result.clampFlags ?? []),
        now,
      ],
    )
    const mealId = Number(meal.lastInsertRowId)

    let sort = 0
    for (const row of result.meal.ingredients) {
      const foodId = row.sourceFoodId == null ? null : Number(row.sourceFoodId)
      await tx.run(
        `INSERT INTO log_items (meal_id, matched_food_id, matched_food_source, raw_model_label,
                                display_name, grams, gram_pathway, portion_source,
                                snap_energy_kcal, snap_protein_g, snap_fat_g, snap_carb_g,
                                snap_fiber_g, snap_sugar_g, snap_sodium_mg,
                                is_estimate, macros_user_edited, band_half_pct,
                                assumptions_json, sort_order, logged_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          mealId,
          Number.isFinite(foodId as number) ? foodId : null,
          row.origin === 'web_lookup' ? 'web' : row.sourceFoodId != null ? 'corpus' : 'estimate',
          row.sourceUrl ?? null,
          row.displayName,
          row.grams,
          row.gramPathway,
          row.origin,
          row.nutrientSnapshot.kcal,
          row.nutrientSnapshot.protein_g,
          row.nutrientSnapshot.fat_g,
          row.nutrientSnapshot.carbs_g,
          row.nutrientSnapshot.fiber_g ?? null,
          row.nutrientSnapshot.sugar_g ?? null,
          row.nutrientSnapshot.sodium_mg ?? null,
          row.isEstimate ? 1 : 0,
          row.macrosUserEdited ? 1 : 0,
          row.bandHalfPct,
          JSON.stringify(row.assumptions ?? []),
          sort++,
          now,
        ],
      )
    }

    if (meta) {
      await tx.run(
        `INSERT INTO scan_cost_ledger (meal_id, provider, model, input_tokens, output_tokens,
                                       cost_usd, local_month, created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        [mealId, meta.provider, meta.model, meta.inputTokens, meta.outputTokens, meta.costUsd, date.slice(0, 7), now],
      )
    }

    return mealId
  })
}

// ---------------------------------------------------------------------------
// Weight
// ---------------------------------------------------------------------------

export async function logWeight(kg: number, now: number): Promise<void> {
  const h = await db()
  await h.run(
    'INSERT OR REPLACE INTO weight_entries (local_date, weight_kg, logged_at) VALUES (?,?,?)',
    [localDate(now), kg, now],
  )
}

export async function weightHistory(): Promise<WeightPoint[]> {
  const h = await db()
  const rows = await h.all<{ local_date: string; weight_kg: number }>(
    'SELECT local_date, weight_kg FROM weight_entries ORDER BY local_date ASC',
  )
  return rows.map((r) => ({
    day: Math.floor(Date.parse(`${r.local_date}T00:00:00Z`) / 86_400_000),
    weightKg: r.weight_kg,
  }))
}

// ---------------------------------------------------------------------------
// The adaptive loop
// ---------------------------------------------------------------------------

export interface AdaptiveOutcome {
  ran: boolean
  reason: string
  previousKcal?: number
  newKcal?: number
  surfaced?: boolean
  explanation?: string
}

/**
 * Run the adaptive-TDEE estimator and, if it moved enough to matter, write a new
 * goals row.
 *
 * Three gates before it is allowed to change anything, each guarding a real
 * failure:
 *
 *   1. ENOUGH WEIGH-INS. A slope from two points is noise wearing a trend's
 *      clothes.
 *   2. ONLY COMPLETE DAYS feed the intake average. Admitting half-logged days
 *      biases intake downward, which inflates observed TDEE, which RAISES the
 *      target — a silent feedback loop that rewards under-logging.
 *   3. A >= 75 kcal MOVE before anything is surfaced. A target that shifts daily
 *      teaches people to ignore it.
 */
export async function runAdaptive(now: number): Promise<AdaptiveOutcome> {
  const goal = await currentGoal()
  if (!goal) return { ran: false, reason: 'No goal set yet.' }
  if (!goal.adaptive) return { ran: false, reason: 'Adaptive targets are off — you set this target by hand.' }

  const points = await weightHistory()
  if (points.length < 5) {
    return { ran: false, reason: `Needs about ${5 - points.length} more weigh-ins before the trend means anything.` }
  }

  const trend = computeTrend(points)
  const slope = trendSlopeLbPerWeek(trend)
  if (slope == null) return { ran: false, reason: 'Not enough spread in your weigh-ins yet.' }

  const h = await db()
  const days = await h.all<{ local_date: string }>(
    'SELECT DISTINCT local_date FROM meals ORDER BY local_date DESC LIMIT 21',
  )

  let sum = 0
  let admitted = 0
  for (const d of days) {
    const t = await dayTotals(d.local_date)
    const complete = isDayCompleteEnough({
      mealCount: t.mealCount,
      distinctSlotCount: t.distinctSlots,
      hasQueuedEntries: t.pendingCount > 0,
    })
    if (!complete) continue
    sum += t.kcal
    admitted++
  }

  if (admitted < 5) {
    return { ran: false, reason: `Needs about ${5 - admitted} more fully-logged days before adjusting your target.` }
  }

  const updateCount = Number(await setting('adaptive.updateCount', '0'))
  const result = updateAdaptiveTdee({
    currentTdee: goal.targetKcal,
    avgDailyIntakeKcal: sum / admitted,
    trendSlopeLbPerWeek: slope,
    updateCount,
    metric: (await unitSystem()) === 'metric',
  })

  await putSetting('adaptive.updateCount', String(updateCount + 1))
  await putSetting('adaptive.lastRunAt', String(now))

  if (!result.shouldSurface) {
    return {
      ran: true,
      reason: 'Your target is still right — no change worth showing.',
      previousKcal: goal.targetKcal,
      newKcal: result.newTdee,
      surfaced: false,
    }
  }

  // The same lowest target as the plan (packages/goals safeFloor: 1,200 kcal,
  // 1,500 for men, and never under 1.2 x the calories at rest). App Store
  // 1.4.1 (Dec 2026): onboarding says Nut AI never sets a target below it,
  // so the adaptive loop may not either.
  const profile = await h.get<{ sex: string | null }>('SELECT sex FROM user_profile WHERE id = 1')
  const target = adaptiveTargetWithFloor(result.newTdee, sexOf(profile?.sex), goal.bmr)

  // Macros re-derive from the new target so protein tracks the body, not the
  // budget, and carbs stay the single derived remainder.
  const latestKg = points[points.length - 1]?.weightKg ?? 80
  const macros = computeMacros(target.target, latestKg, goal.goalType)

  await h.run(
    `INSERT INTO goals
       (effective_from, goal_type, rate_lb_per_week, target_kcal, target_raw_kcal,
        floor_applied, protein_g, fat_g, carbs_g, bmr, tdee, adaptive)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`,
    [
      now,
      goal.goalType,
      null,
      target.target,
      result.newTdee,
      target.floorApplied ? 1 : 0,
      macros.protein_g,
      macros.fat_g,
      macros.carbs_g,
      goal.bmr,
      result.observedTdee,
    ],
  )
  return {
    ran: true,
    reason: 'Target updated.',
    previousKcal: goal.targetKcal,
    newKcal: target.target,
    surfaced: true,
    explanation: result.explanation,
  }
}
