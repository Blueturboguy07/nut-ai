import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeCalorieTarget, updateAdaptiveTdee } from '@nutai/goals'
import { planGoalLine } from './onboarding/goal-copy'
import { fromKg, paceText, toKg, weightRange, weightText } from './units'

describe('pounds and kilograms', () => {
  it('a weight goes to the screen and back with no change', () => {
    for (const units of ['imperial', 'metric'] as const)
      for (const kg of [30, 63.7, 70, 88.4, 226.8]) expect(toKg(fromKg(kg, units), units)).toBeCloseTo(kg, 9)
    expect(fromKg(70, 'metric')).toBe(70)
    expect(fromKg(70, 'imperial')).toBeCloseTo(154.32, 2)
  })

  it('has the unit beside each number', () => {
    expect([weightText(70, 'metric'), weightText(70, 'imperial')]).toEqual(['70.0 kg', '154.3 lbs'])
    expect([paceText(-1, 'metric'), paceText(-1, 'imperial')]).toEqual(['-0.45 kg', '-1.00 lb'])
  })

  it('the pickers reach the same weights in both units', () => {
    const lb = weightRange('imperial')
    const kg = weightRange('metric')
    expect(Math.abs(toKg(lb.min, 'imperial') - kg.min)).toBeLessThan(3)
    expect(Math.abs(toKg(lb.max, 'imperial') - kg.max)).toBeLessThan(1)
  })

  it('the sentences of the plan and of the adaptive target follow the units, the arithmetic does not', () => {
    expect([planGoalLine('lose', 13.2, 'metric'), planGoalLine('lose', 13.2)]).toEqual(['Goal: lose 6 kg', 'Goal: lose 13 lbs'])
    const plan = (metric: boolean) =>
      computeCalorieTarget({ sex: 'female', weightKg: 40, heightCm: 150, ageYears: 30, activity: 'light', goal: 'lose', rateLbPerWeek: 1, metric })
    expect(plan(true)).toEqual({ ...plan(false), warnings: ['That is faster than 1% of your bodyweight per week (0.4 kg).'] })
    expect(plan(false).warnings).toEqual(['That is faster than 1% of your bodyweight per week (0.9 lb).'])
    const adapt = (metric: boolean) =>
      updateAdaptiveTdee({ currentTdee: 2500, avgDailyIntakeKcal: 2000, trendSlopeLbPerWeek: -1.5, updateCount: 0, metric })
    expect(adapt(true).explanation).toContain('losing at about 0.68 kg/week')
    expect(adapt(false).explanation).toContain('losing at about 1.50 lb/week')
    expect(adapt(true).newTdee).toBe(adapt(false).newTdee)
  })
})

describe('a new set-up starts with the units of the phone', () => {
  afterEach(() => vi.doUnmock('../modules/publik-launch'))

  it.each([
    [true, 'metric'],
    [false, 'imperial'],
    [null, 'imperial'],
  ])('uses metric: %s', async (phone, units) => {
    vi.resetModules()
    vi.doMock('../modules/publik-launch', () => ({ usesMetric: () => phone }))
    const [{ deviceUnits }, { getAnswers, setAnswer, startWithUnits }] = await Promise.all([import('./device-units'), import('./onboarding/store')])
    startWithUnits(deviceUnits())
    expect(getAnswers().units).toBe(units)
    // The person's own choice counts from then on.
    setAnswer('units', 'imperial')
    expect(getAnswers().units).toBe('imperial')
  })
})
