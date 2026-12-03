/**
 * Exercise energy — deterministic MET arithmetic, not a model guess.
 *
 * kcal = MET x 3.5 x kg / 200 x minutes (the standard ACSM formula). MET
 * values are from the Compendium of Physical Activities, matched to three
 * common intensity anchors (low, medium, high). D16 applies to
 * exercise exactly as it does to food: Run and Weight lifting never touch a
 * model — only the free-text Describe path does, and it is labeled as such.
 */

export type ExerciseKind = 'run' | 'weights'
export type Intensity = 'low' | 'medium' | 'high'

export interface IntensityAnchor {
  level: Intensity
  title: string
  desc: string
  met: number
}

export const INTENSITY_ANCHORS: Record<ExerciseKind, readonly IntensityAnchor[]> = {
  // App Store 1.4.1 (Dec 2026): each row is one activity of the 2024 Adult
  // Compendium (pacompendium.com), with its code, words and MET. The earlier
  // rows (a 14 mph "sprint" at 12.5, lifting at 4.5 and 3.0) matched no entry.
  run: [
    { level: 'high', title: 'High', desc: 'Running — 8.6 mph (7 minute miles)', met: 12.5 }, // 12100
    { level: 'medium', title: 'Medium', desc: 'Running — 6 mph (10 minute miles)', met: 9.3 }, // 12050
    { level: 'low', title: 'Low', desc: 'Walking — 3 mph (20 minute miles)', met: 3.8 }, // 17190
  ],
  weights: [
    { level: 'high', title: 'High', desc: 'Power lifting or body building, vigorous effort', met: 6.0 }, // 02050
    { level: 'medium', title: 'Medium', desc: 'Squats or deadlifts, slow or explosive effort', met: 5.0 }, // 02052
    { level: 'low', title: 'Low', desc: 'Several exercises, 8 to 15 reps, varied weight', met: 3.5 }, // 02054
  ],
}

export function metFor(kind: ExerciseKind, level: Intensity): number {
  return INTENSITY_ANCHORS[kind].find((a) => a.level === level)!.met
}

/** Standard formula; weight matters — 30 hard minutes differ ~40% between 60 and 100 kg. */
export function exerciseKcal(kind: ExerciseKind, level: Intensity, weightKg: number, minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(weightKg) || weightKg <= 0) return 0
  return Math.round((metFor(kind, level) * 3.5 * weightKg * minutes) / 200)
}
