import type { ProviderId } from '@nutai/prompt'
import { consentGiven, recordConsent } from '../data/repo'

/**
 * Consent before anything goes to an AI provider (App Store 5.1.2(i): name
 * the third-party AI and get explicit permission first).
 *
 * One consent per destination: publik, Anthropic, OpenAI, Google. The
 * resolver (resolve.ts) asks for it before EVERY AI call, so a meal photo, a
 * food description or an earlier photo sent again never goes to a provider
 * the person did not agree to. The first time, the app shows the question
 * (app/_layout.tsx registers the prompter); "Not now" sends nothing.
 */

export type AiDestination = ProviderId | 'publik'

/**
 * '2' (0.1.16): the question also names where the person eats (src/eats-in.ts).
 * A person who agreed to '1' agreed to photos and typed words only, so the app
 * asks that person one more time.
 */
export const AI_CONSENT_VERSION = '2'
const keyOf = (d: AiDestination) => `ai.share.${d}`

const NAME: Record<AiDestination, string> = { publik: 'publik', anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' }

/** "A", "A or B", "A, B or C". */
function orList(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/**
 * App Store 5.1.2(i): name the companies that get the data. On the publik
 * path they are publik's own list, GET /api/v1/wallet `ai_providers` (read
 * each time the question shows, publik.ts publikAiProviders; never
 * hard-coded). Without that list: the same sentence with no company names.
 */
export function publikProvidersSentence(providers: readonly string[] | null | undefined): string {
  return providers && providers.length
    ? `publik sends them to the AI provider that answers: ${orList(providers).replace(/\.+$/, '')}.`
    : 'publik sends them to the AI provider that answers.'
}

/** The question, naming where the data goes. `publikProviders`: the publik path's `ai_providers`. */
export function aiConsentCopy(
  d: AiDestination,
  appName: string,
  publikProviders: readonly string[] | null = null,
): { title: string; body: string; agree: string; decline: string } {
  const name = NAME[d]
  // Each `where` ends its own sentence (the publik path is two sentences).
  const where =
    d === 'publik'
      ? `publik (publikhq.com). ${publikProvidersSentence(publikProviders)}`
      : `${name}, with your own key.`
  return {
    title: `Send meal photos to ${name}?`,
    body: `To estimate calories, ${appName} sends your meal photos, the food and workout descriptions you type, and the place where you eat (the region of your phone, or what you write in Profile) to ${where} Your food log stays on this phone. Nothing goes to ${name} until you agree. You can change the AI provider in Profile → AI provider.`,
    agree: 'I agree',
    decline: 'Not now',
  }
}

type Prompter = (d: AiDestination) => Promise<boolean>
let prompter: Prompter | null = null
const pending = new Map<AiDestination, Promise<boolean>>()

export function setAiConsentPrompter(p: Prompter | null): void {
  prompter = p
}

export async function hasAiConsent(d: AiDestination): Promise<boolean> {
  try {
    return await consentGiven(keyOf(d), AI_CONSENT_VERSION)
  } catch {
    return false
  }
}

export async function recordAiConsent(d: AiDestination): Promise<void> {
  await recordConsent(keyOf(d), AI_CONSENT_VERSION)
}

/** True when the person agreed (now or before). One question at a time per destination. */
export function ensureAiConsent(d: AiDestination): Promise<boolean> {
  const open = pending.get(d)
  if (open) return open
  const run = (async () => {
    if (await hasAiConsent(d)) return true
    if (!prompter) return false
    const yes = await prompter(d).catch(() => false)
    if (yes) await recordAiConsent(d).catch(() => undefined)
    return yes
  })().finally(() => pending.delete(d))
  pending.set(d, run)
  return run
}
