import Storage from 'expo-sqlite/kv-store'
import { computeCalorieTarget, computeMacros } from '@nutai/goals'
import { launchValue } from '../modules/publik-launch'
import { PUBLIK_TEST_HOOKS } from './build-flags'
import { logWeight } from './data/repo'
import { ONBOARDING_DONE_KEY } from './onboarding/done-key'
import { persistOnboarding } from './onboarding/persist'
import { activityFor, ageFrom, inferredGoal, type OnboardingAnswers } from './onboarding/store'

/**
 * A demo profile for the UI proof run on a CI simulator (.github/workflows/
 * ui-proof.yml, App Store 1.4.1, Dec 2026): with the launch value
 * PUBLIK_DEMO_PROFILE=1, a fresh install skips onboarding with fixed answers
 * and three weigh-ins, so the screenshots start on Home with real targets.
 *
 * CI TEST-HOOKS BUILDS ONLY: launchValue() returns null unless the build has
 * the test hooks (PUBLIK_TEST_HOOKS), and an App Store build never has them
 * (plugins/withPublikTokenCheck.js). It does nothing once onboarding is done.
 */
export const DEMO_ANSWERS: OnboardingAnswers = {
  sex: 'female',
  workoutsPerWeek: '3-5',
  birthYear: 1994,
  birthMonth: 6,
  birthDay: 15,
  heightCm: 165,
  weightKg: 70,
  units: 'imperial',
  worksWithProfessional: false,
  goal: null,
  desiredWeightKg: 64,
  blocker: 'consistency',
  dietStyle: 'balanced',
  accomplish: 'healthier',
  rolloverCalories: false,
  healthConnected: false,
  provider: 'publik',
  providerModel: null,
}

let seeding: Promise<boolean> | null = null

/**
 * Once per app start. The onboarding check in app/_layout.tsx runs again when
 * the route segments change, so two calls can overlap: both wait for the same
 * seed (UI proof run 1, Dec 3 2026: two overlapping seeds, and onboarding
 * opened).
 */
export function seedDemoProfileIfAsked(now: number = Date.now()): Promise<boolean> {
  if (!PUBLIK_TEST_HOOKS) return Promise.resolve(false)
  seeding ??= seed(now).then(
    (seeded) => {
      proofLog(`demo profile: ${seeded ? 'seeded' : 'not asked or already done'}`)
      return seeded
    },
    (e: unknown) => {
      proofLog(`demo profile: failed: ${e instanceof Error ? e.message : String(e)}`)
      return false
    },
  )
  return seeding
}

/**
 * A log line for the UI proof run (app-console.log), with the time. CI
 * test-hooks builds only; an App Store build logs nothing.
 */
export function proofLog(message: string): void {
  if (PUBLIK_TEST_HOOKS) console.log(`${new Date().toISOString()} ${message}`)
}

/**
 * The UI proof run on the iPad (mobile-build.yml, job ui-proof): Maestro
 * cannot read the screen of an iPhone app in its iPad window, so each
 * screenshot starts the app on one screen. PUBLIK_PROOF_ROUTE is the screen
 * (for example /sources?for=home); PUBLIK_PROOF_OPEN_SOURCE is a source id
 * that the Sources page opens. CI test-hooks builds only: null otherwise.
 */
export function proofLaunchValue(name: 'PUBLIK_PROOF_ROUTE' | 'PUBLIK_PROOF_OPEN_SOURCE'): string | null {
  if (!PUBLIK_TEST_HOOKS) return null
  const v = launchValue(name)
  return v ? v : null
}

async function seed(now: number): Promise<boolean> {
  if (launchValue('PUBLIK_DEMO_PROFILE') !== '1') return false
  if ((await Storage.getItem(ONBOARDING_DONE_KEY)) === 'true') return false
  proofLog('demo profile: start')
  const a = DEMO_ANSWERS
  const goal = inferredGoal(a)
  const target = computeCalorieTarget({
    sex: a.sex ?? 'unspecified',
    weightKg: a.weightKg ?? 70,
    heightCm: a.heightCm ?? 165,
    ageYears: ageFrom(a, now),
    activity: activityFor(a.workoutsPerWeek),
    goal,
    rateLbPerWeek: 1,
  })
  const macros = computeMacros(target.target, a.weightKg ?? 70, goal)
  await persistOnboarding(a, target, macros)
  // Two earlier weigh-ins, so Progress has a trend line and a BMI.
  const day = 86_400_000
  await logWeight(70.6, now - 6 * day)
  await logWeight(70.3, now - 3 * day)
  return true
}
