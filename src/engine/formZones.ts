import { fixedNumbers } from './metrics';

/**
 * Form, in named zones. One set of edges, in the family that leads (engine/metrics FIXED), used by Insights, the Lab, the
 * fitness chart's bands, Help and the glossary (Build 1, 22 Dec 2026; until then Insights and the Lab began "Too much" at
 * −25 and the chart at −30). The readiness score's own lines are in the same table.
 */
export type FormZone = 'much' | 'building' | 'balanced' | 'fresh';
export const formEdges = () => { const { much, building, fresh } = fixedNumbers().form; return { much, building, fresh }; };
export const FORM_ZONES: Array<{ id: FormZone; name: string; says: string }> = [
  { id: 'much', name: 'Too much', says: 'you are carrying more fatigue than training usually needs' },
  { id: 'building', name: 'Building', says: 'you are carrying the fatigue that building fitness brings' },
  { id: 'balanced', name: 'Balanced', says: 'your training and your recovery are in balance' },
  { id: 'fresh', name: 'Fresh', says: 'you are rested' },
];
export function formZone(tsb: number): (typeof FORM_ZONES)[number] {
  const e = formEdges();
  return tsb <= e.much ? FORM_ZONES[0] : tsb < e.building ? FORM_ZONES[1] : tsb <= e.fresh ? FORM_ZONES[2] : FORM_ZONES[3];
}
