import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_MULTIPLIERS,
  adaptiveTargetWithFloor,
  FLAT_FLOOR_KCAL,
  KCAL_PER_LB,
  MACRO_RULES,
  UNDERWEIGHT_BMI,
} from '@nutai/goals'
import { INTENSITY_ANCHORS } from './exercise/met'
import {
  HEALTH_TOPICS,
  isCitedUrl,
  SCREEN_TOPICS,
  sourceScreenOf,
  SOURCES,
  topicById,
  topicsInOrder,
  type SourceId,
  type SourceScreen,
} from './health-sources'
import { LB_PER_KG, lbToKg } from './units'

/**
 * App Store 1.4.1 (rejection of 0.1.9, Dec 1 2026): every health number has
 * a cited source with a link, one tap from the screen that shows it, and the
 * citations name the numbers the code really uses.
 */

const MOBILE = join(__dirname, '..')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

const read = (rel: string) => readFileSync(join(MOBILE, rel), 'utf8')

/** "1,200" and "1200" both count. */
const has = (text: string, n: number) => text.includes(n.toLocaleString('en-US')) || text.includes(String(n))

describe('the sources', () => {
  it('every source has a citation and a stable https link (no placeholder)', () => {
    for (const s of Object.values(SOURCES)) {
      expect(s.citation, s.id).not.toMatch(/TO VERIFY/)
      expect(s.citation.length, s.id).toBeGreaterThan(20)
      expect(s.url, s.id).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//)
      expect(s.url, s.id).not.toMatch(/example\.|localhost|\.invalid/)
      expect(isCitedUrl(s.url)).toBe(true)
    }
  })

  it('every source is cited by a topic, and every topic cites a known source', () => {
    const used = new Set<SourceId>(HEALTH_TOPICS.flatMap((t) => [...t.sources]))
    expect([...used].sort()).toEqual(Object.keys(SOURCES).sort())
    for (const t of HEALTH_TOPICS) {
      expect(t.sources.length, t.id).toBeGreaterThan(0)
      expect(t.statement, t.id).not.toMatch(/TO VERIFY/)
      expect(t.statement.length, t.id).toBeGreaterThan(40)
    }
  })

  it('only the cited links open from the Sources page', () => {
    expect(isCitedUrl('https://evil.example/')).toBe(false)
    expect(isCitedUrl(undefined)).toBe(false)
  })

  it('a screen key puts its topics first, each topic once', () => {
    for (const screen of Object.keys(SCREEN_TOPICS) as SourceScreen[]) {
      expect(SCREEN_TOPICS[screen].length, screen).toBeGreaterThan(0)
      const { first, rest } = topicsInOrder(screen)
      expect(first.map((t) => t.id)).toEqual([...SCREEN_TOPICS[screen]])
      expect(first.length + rest.length).toBe(HEALTH_TOPICS.length)
      expect(new Set([...first, ...rest].map((t) => t.id)).size).toBe(HEALTH_TOPICS.length)
    }
    expect(topicsInOrder(null).first).toEqual([])
    expect(sourceScreenOf('plan')).toBe('plan')
    expect(sourceScreenOf(['home'])).toBe('home')
    expect(sourceScreenOf('constructor')).toBeNull()
    expect(sourceScreenOf(undefined)).toBeNull()
  })
})

describe('the citations name the numbers the code uses', () => {
  it('calories at rest: the Mifflin-St Jeor constants of packages/goals', () => {
    const s = topicById('resting-calories').statement
    for (const k of ['10 ×', '6.25 ×', '5 ×', '+5', '−161', '−78']) expect(s, k).toContain(k)
  })

  it('activity: every multiplier of ACTIVITY_MULTIPLIERS', () => {
    const s = topicById('activity').statement
    for (const v of Object.values(ACTIVITY_MULTIPLIERS)) expect(s, String(v)).toContain(String(v))
  })

  it('calorie target and pace: 3,500 kcal per lb', () => {
    expect(has(topicById('calorie-target').statement, KCAL_PER_LB)).toBe(true)
    expect(has(topicById('pace').statement, 1000)).toBe(true)
  })

  it('for a person who chose kg: the same numbers, and each topic that names lb has them', () => {
    for (const t of HEALTH_TOPICS) expect(Boolean(t.metric), t.id).toBe(/\blb\b/.test(t.statement))
    const kcalPerKg = KCAL_PER_LB * LB_PER_KG
    expect(Math.abs(kcalPerKg - 7700)).toBeLessThan(50)
    expect(topicById('calorie-target').metric).toContain('7,700 kcal')
    expect(lbToKg(1).toFixed(2)).toBe('0.45')
    expect(lbToKg(0.25).toFixed(2)).toBe('0.11')
    expect(lbToKg(2).toFixed(1)).toBe('0.9')
  })

  it('lowest target: the flat floors of FLAT_FLOOR_KCAL', () => {
    const s = topicById('calorie-floor').statement
    expect(has(s, FLAT_FLOOR_KCAL.female)).toBe(true)
    expect(has(s, FLAT_FLOOR_KCAL.male)).toBe(true)
    expect(s).toContain('1.2 ×')
  })

  it('macros: the grams per kg of MACRO_RULES and 4/9/4 kcal per gram', () => {
    const s = topicById('macros').statement
    for (const r of Object.values(MACRO_RULES)) expect(s, String(r.proteinPerKg)).toContain(String(r.proteinPerKg))
    for (const k of ['4 kcal', '9 kcal']) expect(s, k).toContain(k)
  })

  it('BMI: the category limits the app uses', () => {
    const s = topicById('bmi').statement
    for (const k of [String(UNDERWEIGHT_BMI), '25', '30']) expect(s, k).toContain(k)
  })

  it('exercise: every MET value of the Run and Weight lifting choices', () => {
    const s = topicById('exercise').statement
    for (const a of [...INTENSITY_ANCHORS.run, ...INTENSITY_ANCHORS.weights]) {
      expect(s, `${a.desc} ${a.met}`).toContain(String(a.met))
    }
  })
})

describe('every screen with a health number has its Sources link', () => {
  const SCREENS: Array<[string, SourceScreen]> = [
    ['app/onboarding/plan.tsx', 'plan'],
    ['app/(tabs)/index.tsx', 'home'],
    ['app/(tabs)/progress.tsx', 'progress'],
    ['app/(tabs)/profile.tsx', 'profile'],
    ['app/edit-goals.tsx', 'edit-goals'],
    ['app/log-weight.tsx', 'log-weight'],
    ['app/onboarding/desired-weight.tsx', 'desired-weight'],
    ['app/onboarding/potential.tsx', 'onboarding'],
    ['app/onboarding/trend.tsx', 'onboarding'],
    ['app/food-search.tsx', 'food'],
    ['app/log-exercise.tsx', 'exercise'],
  ]
  for (const [file, screen] of SCREENS) {
    it(`${file} → Sources (${screen})`, () => {
      expect(read(file)).toContain(`<SourcesLink screen="${screen}"`)
    })
  }

  it('every AI result has Sources (AiResultLinks), and the result names where values come from', () => {
    expect(read('src/components/AiResultLinks.tsx')).toContain('/sources?for=')
    expect(read('app/result.tsx')).toContain('<AiResultLinks source="result" />')
    expect(read('app/result.tsx')).toContain('RESULT_VALUES_LINE')
  })

  it('Profile lists all sources, and the Sources page is a route', () => {
    expect(read('app/(tabs)/profile.tsx')).toContain('label="Sources"')
    expect(read('app/(tabs)/profile.tsx')).toContain("router.push('/sources' as never)")
    expect(read('app/_layout.tsx')).toContain('<Stack.Screen name="sources"')
  })
})

describe('no health claim without a source', () => {
  // Claims the app made before Dec 2026 that no source supports.
  const UNSOURCED = [/mostly water/i, /overnight swing/i, /worse side effects/i, /Sprinting\s*—\s*14 mph/i, /export function TransitionChart/]
  it('no screen or module has an unsourced claim of an earlier version', () => {
    const offenders: string[] = []
    for (const f of [...walk(join(MOBILE, 'app')), ...walk(join(MOBILE, 'src'))]) {
      if (f.endsWith('health-sources.test.ts')) continue
      const text = readFileSync(f, 'utf8')
      for (const re of UNSOURCED) if (re.test(text)) offenders.push(`${f.slice(MOBILE.length + 1)} ${re}`)
    }
    expect(offenders).toEqual([])
  })
})

describe('the adaptive target keeps the lowest target (the app says it never goes below it)', () => {
  it('raises a low adaptive target to the floor', () => {
    expect(adaptiveTargetWithFloor(1000, 'female', 1100)).toEqual({ target: 1320, floorApplied: true })
    expect(adaptiveTargetWithFloor(1400, 'male', null)).toEqual({ target: 1500, floorApplied: true })
    expect(adaptiveTargetWithFloor(1100, 'unspecified', undefined)).toEqual({ target: 1200, floorApplied: true })
  })
  it('leaves a target above the floor alone', () => {
    expect(adaptiveTargetWithFloor(2100, 'female', 1400)).toEqual({ target: 2100, floorApplied: false })
  })
  it('the adaptive loop uses it', () => {
    expect(read('src/data/repo.ts')).toContain('adaptiveTargetWithFloor(result.newTdee')
  })
})
