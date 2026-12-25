/**
 * What makes a rider's number possible, wherever it is typed (24 Dec 2026): set-up, Settings and the threshold histories
 * all ask here, so none accepts what another refuses. Wide human ranges, never one rider's numbers; and heart rates that
 * fit each other: resting, then threshold, then max. Each returns what is wrong in plain words, or nothing.
 */
export type Check = (v: number) => string | undefined;

/** The rider's other numbers, where they are known; 0 or absent otherwise. */
export interface Known { lthr?: number; footLthr?: number; maxHr?: number; restingHr?: number; vt1Ve?: number; vt2Ve?: number }

export const RANGES = { ftp: [50, 600], lthr: [80, 220], maxHr: [100, 230], restingHr: [25, 120], hours: [0.5, 40], lb: [66, 550], kg: [30, 250] } as const;

const within = ([lo, hi]: readonly [number, number], what: string): Check => (v) => (v < lo || v > hi ? `${what} is usually between ${lo} and ${hi}.` : undefined);
const all = (...cs: Check[]): Check => (v) => { for (const c of cs) { const m = c(v); if (m) return m; } return undefined; };
const below = (n: number | undefined, what: string, unit = ''): Check => (v) => (n && v >= n ? `It must be below your ${what} (${Math.round(n * 10) / 10}${unit}).` : undefined);
const above = (n: number | undefined, what: string, unit = ''): Check => (v) => (n && v <= n ? `It must be above your ${what} (${Math.round(n * 10) / 10}${unit}).` : undefined);

export const numberChecks = (k: Known, todayIso: string) => ({
  ftp: within(RANGES.ftp, 'FTP'),
  lthr: all(within(RANGES.lthr, 'Threshold heart rate'), below(k.maxHr, 'max heart rate'), above(k.restingHr, 'resting heart rate')),
  footLthr: all(within(RANGES.lthr, 'Threshold heart rate on foot'), below(k.maxHr, 'max heart rate'), above(k.restingHr, 'resting heart rate')),
  maxHr: all(within(RANGES.maxHr, 'Max heart rate'), above(k.lthr, 'threshold heart rate'), above(k.footLthr, 'threshold heart rate on foot'), above(k.restingHr, 'resting heart rate')),
  restingHr: all(within(RANGES.restingHr, 'Resting heart rate'), below(k.lthr, 'threshold heart rate'), below(k.maxHr, 'max heart rate')),
  vt1Ve: all(within([5, 250], 'The first threshold'), below(k.vt2Ve, 'second threshold', ' L/min')),
  vt2Ve: all(within([10, 300], 'The second threshold'), above(k.vt1Ve, 'first threshold', ' L/min')),
  hours: within(RANGES.hours, 'Hours a week'),
  weight: (unit: 'lb' | 'kg'): Check => within(RANGES[unit], `Weight in ${unit === 'lb' ? 'pounds' : 'kilograms'}`),
  birthYear: within([1920, Number(todayIso.slice(0, 4)) - 10], 'Birth year'),
});
