import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CANCEL_PLAN_NOTE, CANCEL_PLAN_URL, cancelPlanStep, NO_PLAN_BODY, NO_PLAN_TITLE } from './cancel-plan'
import { isSafePublikLink, walletFromJson } from './inference/publik-core'
import wallets from './inference/fixtures/demo-wallets.json'

const w = (k: keyof typeof wallets) => walletFromJson(wallets[k] as Record<string, unknown>, 'claimed')

describe('Profile → Cancel plan (App Store review, Dec 2026)', () => {
  it('opens publik Plan and billing for a person with a plan', () => {
    expect(cancelPlanStep(w('plan'))).toBe('open-billing')
  })

  it('never opens the page (it offers plans there) for a prepaid balance or no plan', () => {
    expect(cancelPlanStep(w('prepaid'))).toBe('no-plan')
    const none = walletFromJson({ claim_state: 'claimed', plan: { kind: 'none', label: null }, balance_micros: 0 }, 'claimed')
    expect(cancelPlanStep(none)).toBe('no-plan')
    const anonymous = walletFromJson({ claim_state: 'anonymous', plan: { kind: 'none' }, balance_micros: 0 }, 'anonymous')
    expect(cancelPlanStep(anonymous)).toBe('no-plan')
  })

  it('does not block a person who wants to cancel when the wallet cannot be read', () => {
    expect(cancelPlanStep(null)).toBe('open-billing')
  })

  it('the link goes straight to the cancel screen, on publik, so the in-app sheet may open it', () => {
    expect(CANCEL_PLAN_URL).toBe('https://publikhq.com/settings/billing/cancel')
    expect(isSafePublikLink(CANCEL_PLAN_URL)).toBe(true)
  })

  it('the words name no price and no purchase (App Store 3.1)', () => {
    for (const t of [CANCEL_PLAN_NOTE, NO_PLAN_TITLE, NO_PLAN_BODY]) {
      expect(t).not.toMatch(/\$|\bprices?\b|\bbuy\b|\bupgrade\b|get a plan|see plans|pricing|subscribe/i)
    }
  })

  it('Profile has the Cancel plan row and uses this module', () => {
    const profile = readFileSync(join(__dirname, '..', 'app', '(tabs)', 'profile.tsx'), 'utf8')
    expect(profile).toContain('label="Cancel plan"')
    expect(profile).toContain('cancelPlanStep(')
    expect(profile).toContain('CANCEL_PLAN_URL')
  })
})
