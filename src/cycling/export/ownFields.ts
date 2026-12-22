/**
 * Antogo's own added fields in a ride file (Build 1, Stage 2, 22 Dec 2026). A .fit file's standard places always hold the
 * conventional figures (34 Weighted power, 35 Training load, 36 Intensity, 45 FTP), whichever family leads in the app, so
 * every other app reads what it expects. Antogo's metrics travel beside them under Antogo's own identity, on the session
 * and on each lap. Antogo Cockpit is to use the same identity, names and numbers.
 */
/** "antogo.effective" as sixteen bytes: Antogo's identity as the maker of these fields. Never change it. */
export const ANTOGO_APP_ID = '616e746f676f2e656666656374697665';
export const EFFECTIVE_FIELDS = [
  { num: 0, name: 'effective_power', units: 'watts', key: 'power' },
  { num: 1, name: 'effective_intensity', units: '', key: 'intensity' },
  { num: 2, name: 'effective_load', units: '', key: 'load' },
] as const;
export interface EffectiveFigures { power?: number; intensity?: number; load?: number }
/** The figures in the order the fields are defined in, for a writer. */
export const effectiveValues = (e: EffectiveFigures | undefined): Array<number | undefined> => EFFECTIVE_FIELDS.map((f) => e?.[f.key]);
/** A message's definition with Antogo's fields added; `index` is Antogo's place among the file's added-field makers. */
export const withEffective = <T extends object>(d: T, index: number): T & { dev: Array<{ num: number; size: number; index: number }> } => ({ ...d, dev: EFFECTIVE_FIELDS.map((f) => ({ num: f.num, size: 4, index })) });
