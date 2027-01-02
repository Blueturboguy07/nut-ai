import type { ProviderId } from '@nutai/prompt'

/**
 * What the app says when a call with the person's OWN key does not work. Each
 * sentence names the company, so that the person knows whose side it is on,
 * and says what to do next ("Not sure if this is from your side or from my
 * side (using free key)", mail of Jan 2 2027). The publik sentences are in
 * publik-copy.ts.
 */
export const COMPANY: Record<ProviderId, string> = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' }

const OTHER_MODEL = 'choose another model in Profile → AI provider'

export const NO_CREDIT_MESSAGE =
  'Your provider account has no credit or billing for this model. Check billing with your provider, or pick a different model.'

export const ownKeyTimeoutMessage = (company: string, seconds: number): string =>
  `${company} did not answer in ${seconds} seconds, so the app stopped waiting.${company === 'Google' ? ' Google can be slow with a free key.' : ''} Try again, or ${OTHER_MODEL}. ${company} may still count this request.`

export const ownKeyDroppedMessage = (company: string): string =>
  `No answer came back from ${company}. Check the internet connection of this phone, then try again.`

export const companyFaultMessage = (company: string, status: number): string =>
  status === 503 || status === 529
    ? `${company} has too many requests from everybody right now. It is not your phone and not your key. Wait a moment, then try again.`
    : `${company} had a fault on its side (${status}). It is not your phone and not your key. Wait a moment, then try again.`

/** "37 seconds", "2 minutes", "8 hours" */
export const waitText = (seconds: number): string =>
  seconds < 100 ? `${seconds} second${seconds === 1 ? '' : 's'}` : seconds <= 5400 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds / 3600)} hours`

const yourKey = (company: string, free: boolean): string => `Your ${free ? 'free ' : ''}${company} key`

export function waitMessage(company: string, seconds: number | null, free: boolean): string {
  const wait = seconds == null ? 'a minute' : waitText(seconds)
  return `${yourKey(company, free)} has to wait ${wait}. ${company} allows only some requests a minute.`
}

/** Longer than this is not the limit of a minute, and nobody waits for it in front of the phone. */
export const LONG_WAIT_S = 600
export const longWaitMessage = (company: string, seconds: number): string =>
  `Your ${company} key has to wait ${waitText(seconds)} for this model. Until then, ${OTHER_MODEL}.`

/** Google starts the count of a day at midnight Pacific time. The limit is for each model. */
export function dayLimitMessage(company: string, free: boolean): string {
  const again = company === 'Google' ? ' Google starts again at midnight in California.' : ''
  return `${yourKey(company, free)} used all its requests of today for this model.${again} Until then, ${OTHER_MODEL}.`
}

export const freeKeyNotForModelMessage = (company: string): string =>
  `${company} does not give this model to a free key. Please ${OTHER_MODEL}.`

/** The person pressed Stop. `publik`: the gateway runs the call to its end, so it can count. */
export const stoppedMessage = (publik: boolean, photo: boolean): string =>
  ['You stopped the wait.', photo ? 'Your photo is still here.' : '', publik ? 'The scan may still count toward your plan.' : ''].filter(Boolean).join(' ')
