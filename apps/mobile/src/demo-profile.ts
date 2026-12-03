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

export async function seedDemoProfileIfAsked(now: number = Date.now()): Promise<boolean> {
  if (!PUBLIK_TEST_HOOKS) return false
  if (launchValue('PUBLIK_DEMO_PROFILE') !== '1') return false
  if ((await Storage.getItem(ONBOARDING_DONE_KEY)) === 'true') return false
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
