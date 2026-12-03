import { planStatus, type PublikWallet } from './inference/publik-core'

/**
 * Profile → publik account → "Cancel plan" (App Store review, Dec 2026: a
 * person with a publik plan finds how to cancel it in the app).
 *
 * The row opens publik's "Plan and billing" page (publikhq.com/settings/billing)
 * in the in-app browser sheet. For a person with a plan, that page shows the
 * plan and its "Cancel plan" button (Stripe asks to confirm), plus "Change
 * plan" and "Manage billing". It is a manage-and-cancel page, not a purchase
 * call to action: the app never opens it for a person with no plan, because
 * there the page offers "See plans" (App Store 3.1.1). A person with no plan,
 * or only a prepaid balance (it does not renew), gets a plain message instead.
 *
 * Pure (no React Native), so cancel-plan.test.ts runs it in node.
 */
export const CANCEL_PLAN_URL = 'https://publikhq.com/settings/billing'

export const NO_PLAN_TITLE = 'No plan to cancel'
export const NO_PLAN_BODY =
  'This publik account has no plan, so nothing renews and there is nothing to cancel.'

/** The line under the row. No price, no plan names, no purchase words. */
export const CANCEL_PLAN_NOTE =
  'Opens Plan and billing on publikhq.com. Tap Cancel plan there, then confirm. Sign in with your publik account if it asks.'

type CancelPlanWallet = Parameters<typeof planStatus>[0] & Pick<PublikWallet, 'claimState'>

/**
 * What a tap on "Cancel plan" does:
 *   open-billing  the wallet says there is a plan (or a trial), or the wallet
 *                 could not be read (never block a person who wants to cancel)
 *   no-plan       the wallet says there is no plan: show NO_PLAN_TITLE/BODY
 */
export function cancelPlanStep(w: CancelPlanWallet | null): 'open-billing' | 'no-plan' {
  if (!w) return 'open-billing'
  if (w.claimState !== 'claimed') return 'no-plan'
  return planStatus(w).kind === 'plan' ? 'open-billing' : 'no-plan'
}
