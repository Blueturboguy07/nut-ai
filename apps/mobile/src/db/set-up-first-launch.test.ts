import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeApp, dropPhone, dumpFile, newPhone, withFile } from './fake-phone.fixture'

/**
 * A new user answered every set-up question, pressed the last button, and
 * nothing happened, for ever: Home had asked for the database four times at
 * once on first launch and the phone was left with a version number and no
 * tables. These run the app's own database and set-up code on a fake phone
 * (fake-phone.fixture.ts).
 */

vi.mock('expo-sqlite', () => import('./fake-phone.fixture'))
vi.mock('expo-sqlite/kv-store', async () => ({ default: (await import('./fake-phone.fixture')).kvStore }))
vi.mock('../inference/credentials', () => ({ clearCredential: async () => undefined }))
vi.mock('../inference/publik', () => ({ forgetPublikNow: async () => undefined }))

const DONE_KEY = 'onboarding.completed.v1'

/** The app process: fresh modules, the same phone. */
async function launch() {
  vi.resetModules()
  const repo = await import('../data/repo')
  const { persistOnboarding } = await import('../onboarding/persist')
  const { getAnswers, setAnswer } = await import('../onboarding/store')
  const { default: kv } = await import('expo-sqlite/kv-store')
  setAnswer('sex', 'female')
  setAnswer('birthYear', 1994)
  setAnswer('heightCm', 168)
  setAnswer('weightKg', 70)
  const finishSetUp = () =>
    persistOnboarding(
      getAnswers(),
      {
        bmr: 1420,
        tdee: 1953,
        dailyDelta: -250,
        targetRaw: 1703,
        target: 1703,
        floor: 1200,
        floorApplied: false,
        floorExplanation: null,
        warnings: [],
      },
      { protein_g: 126, fat_g: 57, carbs_g: 172, carbsFloored: false },
    )
  const done = () => kv.getItem(DONE_KEY)
  return { repo, finishSetUp, done }
}

const THE_PLAN = { targetKcal: 1703, protein_g: 126, fat_g: 57, carbs_g: 172, bmr: 1420, tdee: 1953 }

/** A phone in the state the old versions left: version 1 recorded, no tables. */
function leaveBroken(): void {
  withFile('user.db', (sqlite) => {
    sqlite.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)')
    sqlite.exec('INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1750000000000)')
  })
}

beforeEach(() => newPhone())
afterEach(() => dropPhone())

describe('first launch on a brand new phone', () => {
  it('gives all four callers that ask at the same moment a database that works', async () => {
    const { repo } = await launch()
    const handles = await Promise.all([repo.db(), repo.db(), repo.db(), repo.db()])
    for (const h of handles) {
      await expect(h.all('SELECT * FROM user_profile')).resolves.toEqual([])
      await expect(h.all('SELECT * FROM goals')).resolves.toEqual([])
    }
  })

  it('finishes set-up after Home asked for four things at once, and keeps the plan', async () => {
    const first = await launch()
    await expect(
      Promise.all([
        first.repo.currentGoal(),
        first.repo.setting('provider', 'none'),
        first.repo.consentGiven('anything'),
        first.repo.db(),
      ]),
    ).resolves.toBeDefined()

    await first.finishSetUp()

    expect(await first.done()).toBe('true')
    expect(await first.repo.currentGoal()).toMatchObject(THE_PLAN)

    closeApp()
    const again = await launch()
    expect(await again.done()).toBe('true')
    expect(await again.repo.currentGoal()).toMatchObject(THE_PLAN)
    expect(await again.repo.birthYearOnFile()).toBe(1994)
  })
})

describe('a phone that already has the broken state', () => {
  it('repairs itself when the app opens, and set-up can then be finished', async () => {
    leaveBroken()
    const first = await launch()
    expect(await first.repo.currentGoal()).toBeNull()

    await first.finishSetUp()
    expect(await first.done()).toBe('true')

    closeApp()
    const again = await launch()
    expect(await again.repo.currentGoal()).toMatchObject(THE_PLAN)
    expect(await again.repo.birthYearOnFile()).toBe(1994)
  })

  it('repairs itself when four callers open it at the same moment', async () => {
    leaveBroken()
    const app = await launch()
    await Promise.all([app.repo.currentGoal(), app.repo.currentGoal(), app.repo.setting('a'), app.repo.db()])
    await app.finishSetUp()
    expect(await app.repo.currentGoal()).toMatchObject(THE_PLAN)
  })

  it('leaves a healthy phone exactly as it was when the app opens again', async () => {
    const first = await launch()
    await first.finishSetUp()
    await first.repo.putSetting('diet.style', 'mediterranean')
    closeApp()

    // One open so that once-only upkeep has run, then compare two openings.
    await (await launch()).repo.db()
    closeApp()
    const before = dumpFile('user.db')
    await (await launch()).repo.db()
    closeApp()

    expect(dumpFile('user.db')).toBe(before)
    expect(before).toContain('mediterranean')
  })
})
