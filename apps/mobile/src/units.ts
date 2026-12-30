/**
 * Pounds or kilograms.
 *
 * Every weight in the app and in user.db is in kg, and every pace in the goals
 * math is in lb a week. Only the words on the screen change: this file is the
 * one place that turns a stored number into what a person reads, and what a
 * person types into the stored number. A change of the units writes no weight.
 *
 * The choice is `user_profile.units` (src/data/repo.ts, unitSystem). A new
 * set-up starts with the units of the phone (src/device-units.ts).
 *
 * Pure: no React Native imports, so units.test.ts runs it in node.
 */
export type UnitSystem = 'imperial' | 'metric'

export const LB_PER_KG = 2.20462

export const lbToKg = (lb: number): number => lb / LB_PER_KG
export const kgToLb = (kg: number): number => kg * LB_PER_KG

/** The two choices, as the switches on the weight pages show them. */
export const WEIGHT_UNITS = [
  { value: 'imperial', label: 'lbs' },
  { value: 'metric', label: 'kg' },
] as const

export const weightUnit = (units: UnitSystem): string => (units === 'metric' ? 'kg' : 'lbs')

/** A stored weight as the number that the person reads, and back. */
export const fromKg = (kg: number, units: UnitSystem): number => (units === 'metric' ? kg : kgToLb(kg))
export const toKg = (shown: number, units: UnitSystem): number => (units === 'metric' ? shown : lbToKg(shown))

/** The limits of the weight pickers, in the units that they show. */
export const weightRange = (units: UnitSystem): { min: number; max: number } =>
  units === 'metric' ? { min: 30, max: 227 } : { min: 60, max: 500 }

/** "70.0 kg", "154.3 lbs" */
export const weightText = (kg: number, units: UnitSystem): string => `${fromKg(kg, units).toFixed(1)} ${weightUnit(units)}`

/** A pace, which the goals math counts in lb a week: "0.45 kg", "1.00 lb". */
export const paceText = (lbPerWeek: number, units: UnitSystem): string =>
  units === 'metric' ? `${lbToKg(lbPerWeek).toFixed(2)} kg` : `${lbPerWeek.toFixed(2)} lb`
