import type { Equipment } from '../engine/types';
import { ROUND2_EQUIPMENT, ROUND2_GYM, ROUND2_HOME, ROUND2_ON } from './strengthR2';

/**
 * The strength equipment a rider can say they have, and where it is found (strength round 1, 24 Dec 2026). One list,
 * shown the same way on the plan form and in the strength builder: what riders keep at home, and what is in a gym.
 */
export const HOME_EQUIPMENT: Array<[Equipment, string]> = [
  ['dumbbells', 'Dumbbells'], ['kettlebell', 'Kettlebell'], ['bench', 'Bench'], ['band', 'Bands'],
  ['stability-ball', 'Stability ball'], ['suspension-straps', 'Suspension straps'],
  ...(ROUND2_ON ? ROUND2_HOME : []),
];
export const GYM_EQUIPMENT: Array<[Equipment, string]> = [
  ['barbell', 'Barbell'], ['pullup-bar', 'Pull-up bar'], ['dip-bars', 'Dip bars'],
  ['cable', 'Cable machine'], ['leg-press', 'Leg press'], ['leg-curl', 'Leg curl machine'], ['leg-extension', 'Leg extension machine'],
  ['smith', 'Smith machine'], ['roman-bench', 'Roman bench (back extension)'], ['lat-pulldown', 'Lat pulldown machine'], ['seated-row', 'Seated row machine'],
  ...(ROUND2_ON ? ROUND2_GYM : []),
];

/** The ten choices added in strength round 1. A rider who ticks none of them is offered exactly what they were before. */
export const ROUND1_EQUIPMENT: Equipment[] = ['stability-ball', 'suspension-straps', 'cable', 'leg-press', 'leg-curl', 'leg-extension', 'smith', 'roman-bench', 'lat-pulldown', 'seated-row'];

/** Everything a strength session can need, and the ways to walk: what "Everything, gym included" shows. */
export const ALL_EQUIPMENT: Equipment[] = ['bodyweight', 'dumbbells', 'bench', 'kettlebell', 'band', 'barbell', 'pullup-bar', 'dip-bars', ...ROUND1_EQUIPMENT, ...(ROUND2_ON ? ROUND2_EQUIPMENT : []), 'treadmill', 'outdoor-walk'];

const GYM_IDS = GYM_EQUIPMENT.map(([q]) => q);
/** Whether every gym item is ticked: when "A full gym" shows as chosen. */
export const hasFullGym = (have: Equipment[]): boolean => GYM_IDS.every((q) => have.includes(q));
/** "A full gym" ticks every gym item and nothing else; chosen again, it takes them all off. What a rider has at home is left as it is. */
export const toggleFullGym = (have: Equipment[]): Equipment[] =>
  (hasFullGym(have) ? have.filter((q) => !GYM_IDS.includes(q)) : [...have, ...GYM_IDS.filter((q) => !have.includes(q))]);

/** Whether a rider can do an exercise: one of the things it can be done with, and everything it needs besides. */
export const canDo = (e: { equipment: Equipment[]; also?: Equipment[] }, have: Equipment[]): boolean =>
  e.equipment.some((q) => have.includes(q)) && (e.also ?? []).every((q) => have.includes(q));
