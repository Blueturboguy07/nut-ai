import { usesMetric } from '../modules/publik-launch'
import type { UnitSystem } from './units'

/** The units of the phone's own settings: its region, or the measurement system that the person chose there. */
export const deviceUnits = (): UnitSystem => (usesMetric() ? 'metric' : 'imperial')
