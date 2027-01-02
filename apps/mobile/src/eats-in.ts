import { regionName } from '../modules/publik-launch'
import { putSetting, setting } from './data/repo'

/**
 * "Where you eat" (Profile): the place whose food the AI thinks of first.
 *
 * A person in Indonesia wrote that the AI does not know the food there (mail
 * of Jan 2 2027). The start value is the country of the phone's region
 * setting, with no location permission. The person can write something else,
 * or empty the line: then nothing is sent. It goes only to the AI that the
 * person uses, with a photo or a meal description (orchestrator.ts), and the
 * AI question names it (inference/ai-consent.ts).
 */
const KEY = 'eats.in'

/** What the line shows and what the AI gets. '' = nothing is sent. */
export async function whereYouEat(): Promise<string> {
  return setting(KEY, regionName() ?? '')
}

export async function putWhereYouEat(text: string): Promise<void> {
  await putSetting(KEY, text)
}
