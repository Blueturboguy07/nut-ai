import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeApp, dropPhone, failNextStatement, newPhone } from './fake-phone.fixture'

/**
 * Two saves at the same moment share one connection on the phone. Both must be
 * kept; a failed one leaves nothing behind and takes nothing else with it.
 */

vi.mock('expo-sqlite', () => import('./fake-phone.fixture'))
vi.mock('expo-sqlite/kv-store', async () => ({ default: (await import('./fake-phone.fixture')).kvStore }))
vi.mock('../inference/credentials', () => ({ clearCredential: async () => undefined }))
vi.mock('../inference/publik', () => ({ forgetPublikNow: async () => undefined }))

async function launch() {
  vi.resetModules()
  return import('../data/repo')
}

type Db = Awaited<ReturnType<Awaited<ReturnType<typeof launch>>['db']>>

/** A save of two rows that have to land together. `secondValue` null cannot be stored. */
function savePair(h: Db, name: string, secondValue: string | null = 'two'): Promise<void> {
  return h.transaction(async (tx) => {
    await tx.run('INSERT INTO settings (key, value) VALUES (?, ?)', [`${name}.first`, 'one'])
    await tx.run('INSERT INTO settings (key, value) VALUES (?, ?)', [`${name}.second`, secondValue])
  })
}

/** What is on disk after the app was closed and opened again. */
async function keptKeys(): Promise<string[]> {
  closeApp()
  const repo = await launch()
  const h = await repo.db()
  const rows = await h.all<{ key: string }>("SELECT key FROM settings WHERE key LIKE 'save%' ORDER BY key")
  return rows.map((r) => r.key)
}

beforeEach(() => newPhone())
afterEach(() => dropPhone())

describe('two saves that start at the same moment', () => {
  it('are both kept', async () => {
    const h = await (await launch()).db()
    await Promise.all([savePair(h, 'saveA'), savePair(h, 'saveB')])
    expect(await keptKeys()).toEqual(['saveA.first', 'saveA.second', 'saveB.first', 'saveB.second'])
  })

  it('keep the second when the first fails, with nothing of the first left', async () => {
    const h = await (await launch()).db()
    const [a, b] = await Promise.allSettled([savePair(h, 'saveA', null), savePair(h, 'saveB')])
    expect(a.status).toBe('rejected')
    expect(b.status).toBe('fulfilled')
    expect(await keptKeys()).toEqual(['saveB.first', 'saveB.second'])
  })

  it('keep the first when the second fails, with nothing of the second left', async () => {
    const h = await (await launch()).db()
    const [a, b] = await Promise.allSettled([savePair(h, 'saveA'), savePair(h, 'saveB', null)])
    expect(a.status).toBe('fulfilled')
    expect(b.status).toBe('rejected')
    expect(await keptKeys()).toEqual(['saveA.first', 'saveA.second'])
  })

  it('can go on saving after one failed', async () => {
    const h = await (await launch()).db()
    await expect(savePair(h, 'saveA', null)).rejects.toThrow()
    await savePair(h, 'saveB')
    expect(await keptKeys()).toEqual(['saveB.first', 'saveB.second'])
  })

  it('keep a single-row save made while another save is failing', async () => {
    const repo = await launch()
    const h = await repo.db()
    let single: Promise<void> | undefined
    const failing = h.transaction(async (tx) => {
      await tx.run('INSERT INTO settings (key, value) VALUES (?, ?)', ['saveA.first', 'one'])
      // The person changes a setting now. Not awaited in here: a fix may make
      // it wait for this transaction to end.
      single = repo.putSetting('saveB.single', 'yes')
      await new Promise((resolve) => setTimeout(resolve, 20))
      await tx.run('INSERT INTO settings (key, value) VALUES (?, ?)', ['saveA.second', null])
    })
    await expect(failing).rejects.toThrow()
    await single
    expect(await keptKeys()).toEqual(['saveB.single'])
  })

  it('keep both presses of the set-up button pressed twice, when the first fails', async () => {
    const repo = await launch()
    const { persistOnboarding } = await import('../onboarding/persist')
    const { getAnswers } = await import('../onboarding/store')
    const press = () =>
      persistOnboarding(
        getAnswers(),
        {
          bmr: 1420,
          tdee: 1953,
          dailyDelta: 0,
          targetRaw: 1953,
          target: 1953,
          floor: 1200,
          floorApplied: false,
          floorExplanation: null,
          warnings: [],
        },
        { protein_g: 126, fat_g: 57, carbs_g: 172, carbsFloored: false },
      )
    const h = await repo.db()
    failNextStatement(/INSERT INTO goals/)

    const [one, two] = await Promise.allSettled([press(), press()])

    expect(one.status).toBe('rejected')
    expect(two.status).toBe('fulfilled')
    await expect(h.all('SELECT target_kcal FROM goals')).resolves.toEqual([{ target_kcal: 1953 }])
    await expect(h.all('SELECT id FROM user_profile')).resolves.toEqual([{ id: 1 }])
  })
})
