import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dropPhone, newPhone, withFile } from './db/fake-phone.fixture'

/**
 * Bug report of Dec 30 2026: "Why no kg?" A person who chose kg in the set-up
 * read pounds on Progress, on Log weight and in the plan, and no page after
 * the set-up had a choice.
 *
 * The real pages, on the fake phone. The repo has no component renderer, so
 * this file has a small one: a page is called as a function, its state stays
 * between two calls, and its effects run one time. Not covered: how React
 * Native draws the pages.
 */

const hooks = vi.hoisted(() => ({ cells: [] as unknown[], at: 0 }))
const cell = vi.hoisted(() => (make: () => unknown): [unknown, (v: unknown) => void] => {
  const k = hooks.at++
  if (!(k in hooks.cells)) hooks.cells[k] = make()
  const { cells } = hooks
  return [cells[k], (v) => { cells[k] = typeof v === 'function' ? (v as (old: unknown) => unknown)(cells[k]) : v }]
})
const once = vi.hoisted(() => (run: () => unknown) => { cell(() => { run(); return true }) })

vi.mock('expo-sqlite', () => import('./db/fake-phone.fixture'))
vi.mock('expo-sqlite/kv-store', async () => ({ default: (await import('./db/fake-phone.fixture')).kvStore }))
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (init: unknown) => cell(() => (typeof init === 'function' ? (init as () => unknown)() : init)),
  useRef: (v: unknown) => ({ current: v }),
  useMemo: (make: () => unknown) => make(),
  useCallback: (f: unknown) => f,
  useEffect: once,
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('react-native', () => ({
  Alert: { alert: () => undefined },
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  Linking: {},
  Modal: 'Modal',
  Platform: { OS: 'ios' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  Switch: 'Switch',
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}))
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Defs: 'Defs', Line: 'Line', Path: 'Path', Pattern: 'Pattern', Rect: 'Rect', Text: 'SvgText' }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }))
vi.mock('expo-router', () => ({ router: { push: () => undefined, replace: () => undefined, back: () => undefined }, useFocusEffect: once, useLocalSearchParams: () => ({}) }))
vi.mock('expo-web-browser', () => ({}))
vi.mock('expo-haptics', () => ({ selectionAsync: async () => undefined }))
vi.mock('expo-constants', () => ({ default: {} }))
vi.mock('./components/Icon', () => ({ Icon: () => null }))
vi.mock('./components/onboarding/Charts', () => ({ ProgressChart: 'ProgressChart' }))
vi.mock('./components/onboarding/Chrome', () => ({ OnboardingScreen: 'OnboardingScreen' }))
vi.mock('./components/StatusBarScrim', () => ({ StatusBarScrim: () => null }))
vi.mock('./components/SourcesLink', () => ({ SourcesLink: () => null }))
vi.mock('./components/CredentialForm', () => ({ PROVIDER_NAME: {} }))
vi.mock('./components/PublikDisclosure', () => ({ PlanUseBar: () => null }))
vi.mock('./publik-report', () => ({ BugButton: () => null, noteError: () => undefined, feedbackStepSeen: async () => true }))
vi.mock('./publik-update', () => ({ UpdateCard: () => null, UpdateSwitch: () => null, useUpdates: () => ({ offered: false }) }))
vi.mock('./theme/ThemeProvider', () => ({ useTheme: () => new Proxy({}, { get: () => '#000' }) }))
vi.mock('./data/backup', () => ({}))
vi.mock('../modules/publik-launch', () => ({ regionName: () => 'Indonesia' }))
vi.mock('./health/build', () => ({ HEALTHKIT_IN_BUILD: false }))
vi.mock('./health/healthkit', () => ({}))
vi.mock('./inference/credentials', () => ({ clearCredential: async () => undefined, loadCredential: async () => null, maskCredential: () => '' }))
vi.mock('./inference/publik', () => ({
  countAppUse: async () => true,
  forgetPublikNow: async () => undefined,
  onPublikWallet: () => () => undefined,
  publikConnected: async () => false,
  loadPublikInstall: async () => null,
  loadPublikWallet: async () => null,
  publikSignedIn: async () => false,
}))

type Element = ReactElement<Record<string, unknown>>
type Page = { default: () => unknown }

/** Every element of a page, with the app's own small components drawn. The two pickers stay as they are. */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const el = node as Element
  const make = el.type as unknown as { name: string } & ((p: unknown) => unknown)
  if (typeof make === 'function' && !/^(EditableValue|RulerPicker)$/.test(make.name)) return elements(make(el.props))
  return [el, ...elements(el.props['children'])]
}

const words = (node: unknown): string =>
  Array.isArray(node) ? node.map(words).join('') : typeof node === 'string' || typeof node === 'number' ? String(node) : ''

/** The page after its data came. */
async function open(load: () => Promise<Page>) {
  const { default: Page } = await load()
  hooks.cells = []
  const cells = hooks.cells
  const draw = () => {
    hooks.cells = cells
    hooks.at = 0
    return elements(Page())
  }
  const look = () => {
    const all = draw()
    return {
      all,
      text: all.map((e) => words(e.props['children'])).filter(Boolean).join(' | '),
      picker: all.find((e) => (e.type as unknown as { name?: string }).name === 'EditableValue')?.props,
      press: (label: string) =>
        (all.find((e) => (e.type as unknown) === 'Pressable' && words(elements(e.props['children']).map((c) => c.props['children'])) === label)!.props['onPress'] as () => void)(),
    }
  }
  draw()
  await new Promise((r) => setTimeout(r, 60))
  return look
}

const POUNDS = /\blbs?\b/
const POUNDS_EACH = /\d lbs?\b/g
const KILOGRAMS = /\bkg\b/

const progress = () => import('../app/(tabs)/progress') as Promise<Page>
const profile = () => import('../app/(tabs)/profile') as Promise<Page>
const logWeight = () => import('../app/log-weight') as Promise<Page>
const desired = () => import('../app/onboarding/desired-weight') as Promise<Page>
const weight = () => import('../app/onboarding/weight') as Promise<Page>
const plan = () => import('../app/onboarding/plan') as Promise<Page>
const sources = () => import('../app/sources') as Promise<Page>

/** The set-up, from the answers to the button of the plan. */
async function setUp(units: 'imperial' | 'metric') {
  const { setAnswer } = await import('./onboarding/store')
  setAnswer('sex', 'female')
  setAnswer('birthYear', 1994)
  setAnswer('heightCm', 168)
  setAnswer('weightKg', 70)
  setAnswer('desiredWeightKg', 64)
  setAnswer('units', units)
  ;(await open(plan))().press("Let's get started!")
  await vi.waitFor(() => expect(stored('SELECT COUNT(*) n FROM user_profile')).toEqual([{ n: 1 }]))
}

const stored = (sql: string) => withFile('user.db', (sqlite) => sqlite.prepare(sql).all().map((r) => ({ ...r })))

beforeEach(() => {
  newPhone()
  vi.resetModules()
})
afterEach(dropPhone)

describe('a person who chose kg in the set-up reads kg on every page', () => {
  beforeEach(() => setUp('metric'))

  it('the weight, the goal weight and the plan', async () => {
    expect((await open(weight))().picker).toMatchObject({ unit: 'kg', value: 70 })
    const goal = (await open(desired))()
    expect(goal.picker).toMatchObject({ unit: 'kg', value: 64 })
    expect(goal.text).toContain('6.0 kg to lose')
    expect(goal.text).not.toMatch(POUNDS)
    const p = (await open(plan))()
    expect(p.text).toContain('Goal: lose 6 kg')
    expect(p.text).toContain('70.0 kg')
    expect(p.text).toMatch(/− 0\.45 kg\/week/)
    expect(p.text).not.toMatch(POUNDS)
    expect(p.all.find((e) => (e.type as unknown) === 'ProgressChart')!.props['targetLabel']).toBe('64.0 kg')
  })

  it('Progress', async () => {
    const { text } = (await open(progress))()
    expect(text).toContain('70.0 kg')
    expect(text).toContain('Goal: 64.0 kg')
    expect(text).not.toMatch(POUNDS)
  })

  it('Log weight', async () => {
    expect((await open(logWeight))().picker).toMatchObject({ unit: 'kg', value: 70 })
  })

  it('Sources', async () => {
    const { text } = (await open(sources))()
    expect(text).toContain('500 kcal a day is about 0.45 kg a week')
    expect(text).toContain('at least 0.11 and at most 0.45 kg a week')
    // What the NHLBI and the CDC say stays beside it, and the rule of 3,500 kcal.
    expect(text.match(POUNDS_EACH)).toHaveLength(4)
  })
})

it('Sources in the set-up, before the choice is on the phone', async () => {
  const { setAnswer } = await import('./onboarding/store')
  expect((await open(sources))().text).toContain('at most 1 lb a week')
  setAnswer('units', 'metric')
  expect((await open(sources))().text).toContain('at most 0.45 kg a week')
})

describe('the choice after the set-up', () => {
  beforeEach(() => setUp('imperial'))
  const weights = () => stored('SELECT local_date, weight_kg FROM weight_entries')

  it.each([
    ['Profile', profile, 'kg, cm', 'lbs, ft'],
    ['Log weight', logWeight, 'kg', 'lbs'],
  ] as const)('%s changes the units of every page, and writes no weight', async (_name, page, kg, lbs) => {
    const before = weights()
    expect((await open(progress))().text).toContain('154.3 lbs')

    ;(await open(page))().press(kg)
    await vi.waitFor(() => expect(stored('SELECT units FROM user_profile')).toEqual([{ units: 'metric' }]))
    expect((await open(progress))().text).not.toMatch(POUNDS)
    expect((await open(logWeight))().picker).toMatchObject({ unit: 'kg', value: 70 })

    ;(await open(page))().press(lbs)
    await vi.waitFor(() => expect(stored('SELECT units FROM user_profile')).toEqual([{ units: 'imperial' }]))
    const back = (await open(progress))().text
    expect(back).toContain('154.3 lbs')
    expect(back).not.toMatch(KILOGRAMS)
    expect(weights()).toEqual(before)
  })
})
