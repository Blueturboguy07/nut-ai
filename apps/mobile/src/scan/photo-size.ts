/**
 * How many pixels of a photo go to the AI.
 *
 * What the companies use (their documents, 2026): OpenAI makes each photo
 * 768 pixels on the short side and at most 2,048 on the long side, and throws
 * the rest away. Claude makes it about 1.15 megapixels, at most 1,568 on the
 * long side. Gemini gives each photo a fixed number of tokens. So an upright
 * 3:4 photo goes out as 768 x 1024, the size that a photo on its side always
 * had. Before, it was 1024 x 1365: 1.7 times the bytes, and a long screenshot
 * had no limit at all.
 *
 * The small print of a label or a receipt keeps 1,024 on the short side.
 */
export const MEAL_SHORT_SIDE = 768
export const PRINT_SHORT_SIDE = 1024
export const MAX_LONG_SIDE = 2048

/** The new size, or null when the photo is small enough: it is never made larger. */
export function sizeToSend(width: number, height: number, shortSide: number): { width: number; height: number } | null {
  const scale = Math.min(shortSide / Math.min(width, height), MAX_LONG_SIDE / Math.max(width, height))
  if (!(scale < 1)) return null
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}
