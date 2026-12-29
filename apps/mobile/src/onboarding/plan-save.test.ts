import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import { dropPhone, failNextOpen, failNextStatement, newPhone, withFile } from '../db/fake-phone.fixture'

/**
 * The last button of set-up. The repo has no component renderer, so the plan
 * screen is called as a plain function, its button is found in the elements it
 * returns and pressed, and everything under it is the real code on a fake phone.
 * Not covered: that React Native draws the button and the alert on a device.
 */

const screen = vi.hoisted(() => ({ replace: vi.fn(), alert: vi.fn(), stepSeen: true }))

vi.mock('expo-sqlite', () => import('../db/fake-phone.fixture'))
vi.mock('expo-sqlite/kv-store', async () => ({ default: (await import('../db/fake-phone.fixture')).kvStore }))
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useMemo: (make: () => unknown) => make(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('react-native', () => ({
  Alert: { alert: screen.alert },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  Text: 'Text',
  View: 'View',
  Platform: { OS: 'ios' },
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }))
vi.mock('expo-router', () => ({ router: { replace: screen.replace } }))
vi.mock('../components/Icon', () => ({ Icon: () => null }))
vi.mock('../components/onboarding/Charts', () => ({ ProgressChart: () => null }))
vi.mock('../components/StatusBarScrim', () => ({ StatusBarScrim: () => null }))
vi.mock('../publik-report', () => ({ BugButton: () => null, noteError: () => undefined, feedbackStepSeen: async () => screen.stepSeen }))
vi.mock('../theme/ThemeProvider', () => ({ useTheme: () => new Proxy({}, { get: () => '#000' }) }))
vi.mock('../inference/publik-copy', () => ({ APP_NAME: 'Nut AI' }))
vi.mock('../inference/credentials', () => ({ clearCredential: async () => undefined }))
vi.mock('../inference/publik', () => ({ forgetPublikNow: async () => undefined }))

const FAILED = 'Your plan could not be saved. Please try again.'
const HOME = '/(tabs)'

type Element = ReactElement<Record<string, unknown>>

function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const el = node as Element
  return [el, ...elements(el.props['children'])]
}

async function openPlanScreen() {
  vi.resetModules()
  const { setAnswer } = await import('./store')
  setAnswer('sex', 'female')
  setAnswer('birthYear', 1994)
  setAnswer('heightCm', 168)
  setAnswer('weightKg', 70)
  setAnswer('desiredWeightKg', 64)
  const { default: PlanScreen } = await import('../../app/onboarding/plan')
  const all = elements(PlanScreen())
  const press = all.find((e) => (e.type as unknown) === 'Pressable')!.props['onPress'] as () => void
  const shownTarget = all.find((e) => e.props['label'] === 'Your daily target')!.props['value'] as string
  return { press, shownTarget }
}

const settled = () => vi.waitFor(() => expect(screen.replace.mock.calls.length + screen.alert.mock.calls.length).toBeGreaterThan(0))

const savedTargets = () =>
  withFile('user.db', (sqlite) => sqlite.prepare('SELECT target_kcal FROM goals').all().map((r) => Math.round(Number(r['target_kcal']))))

const rowCount = (table: string) =>
  withFile('user.db', (sqlite) => Number(sqlite.prepare(`SELECT COUNT(*) c FROM ${table}`).get()!['c']))

beforeEach(() => {
  newPhone()
  screen.replace.mockClear()
  screen.alert.mockClear()
  screen.stepSeen = true
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  dropPhone()
})

it('a new install: the step about bug reports comes after the plan, before Home', async () => {
  screen.stepSeen = false
  const { press } = await openPlanScreen()
  press()
  await settled()
  expect(screen.replace).toHaveBeenCalledWith('/onboarding/feedback')
})

async function failsThenSucceeds(breakTheSave: () => void) {
  const { press, shownTarget } = await openPlanScreen()
  breakTheSave()

  press()
  await settled()

  expect(screen.replace).not.toHaveBeenCalled()
  expect(screen.alert).toHaveBeenCalledTimes(1)
  expect(screen.alert.mock.calls[0]).toContain(FAILED)

  screen.alert.mockClear()
  press()
  await settled()

  expect(screen.alert).not.toHaveBeenCalled()
  expect(screen.replace).toHaveBeenCalledWith(HOME)
  expect(savedTargets().map((kcal) => `${kcal} kcal`)).toEqual([shownTarget])
}

describe('pressing the last button of set-up', () => {
  it('saves the plan shown on the screen and takes the person on', async () => {
    const { press, shownTarget } = await openPlanScreen()
    press()
    await settled()
    expect(screen.alert).not.toHaveBeenCalled()
    expect(screen.replace).toHaveBeenCalledWith(HOME)
    expect(savedTargets().map((kcal) => `${kcal} kcal`)).toEqual([shownTarget])
  })

  it('says so when a write fails, stays, and works on the second press', async () => {
    await failsThenSucceeds(() => failNextStatement(/INSERT INTO goals/))
    expect(rowCount('user_profile')).toBe(1)
  })

  it('says so when the database cannot be opened, stays, and works on the second press', async () => {
    await failsThenSucceeds(() => failNextOpen())
  })

  it('leaves nothing half-written when the save fails part way', async () => {
    const { press } = await openPlanScreen()
    failNextStatement(/INSERT OR REPLACE INTO weight_entries/)
    press()
    await settled()
    expect(screen.alert.mock.calls[0]).toContain(FAILED)
    expect(screen.replace).not.toHaveBeenCalled()
    for (const table of ['user_profile', 'goals', 'weight_entries']) {
      expect(rowCount(table), table).toBe(0)
    }
    expect(rowCount("settings WHERE key IN ('diet.style', 'provider', 'age.years')")).toBe(0)
  })
})
