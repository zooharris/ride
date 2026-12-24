/**
 * The watch's field captions (11 Dec): text on the watch is never cut with dots. Each field's caption has a full form
 * ("WEIGHTED POWER · W") and a short form ("WTD POWER") made by rule; the watch shows the first that fits its place,
 * and with the short form the unit moves beside the number. The short form of every field fits the narrowest place
 * (a cell of the four-field page) on the smallest watch; src/watch/captions.test.ts measures each with the watch's own
 * font.
 */
import type { FieldDef } from '../engine/fields';
import type { Settings } from '../settings';

/** Whole captions where shortening word by word is not enough. */
const OWN: Record<string, string> = {
  balance: 'Left / right', load: 'Load', lapLoad: 'Lap load', pctFtp: '% of FTP', hrPct: '% of max HR', wkg: 'W per kg', vam: 'Climb rate',
  ep: 'Eff. power', ei: 'Eff. int.', el: 'Eff. load', lapEp: 'Lap eff. pwr', lapEi: 'Lap eff. int.', lapEl: 'Lap eff. load',
  lastLapEp: 'Last lap eff.', lastLapNp: 'Last lap wtd',
  lapNp: 'Lap wtd pwr', lapPMax: 'Lap max pwr', lastLapP: 'Last lap pwr', lastLapHr: 'Last lap HR', lastLapSpd: 'Last lap spd',
  lastLapCad: 'Last lap cad', wkAvg: 'Step avg', wkLeft: 'Step left', wkTotalLeft: 'Workout left',
  rtLeft: 'Route left', rtEta: 'Arrival', rtTimeLeft: 'Route time', rtAscLeft: 'Route climb', rtTurnIn: 'Next turn',
  rtGrade: 'Grade ahead', clIn: 'Next climb', clLeft: 'Climb left', clGainLeft: 'Climb to go', clClimbed: 'Climbed',
  clSecs: 'Climb time', clAvg: 'Climb grade', rdEta: 'Car in', rdCount: 'Cars behind', rdDist: 'Car distance',
  rdClosing: 'Closing speed', wxFeels: 'Feels like', wxRain: 'Rain chance', hrZone: 'HR zone', lapCad: 'Lap cadence',
};
const WORDS: Array<[RegExp, string]> = [
  [/\bAverage\b/i, 'Avg'], [/\bMaximum\b/i, 'Max'], [/\bWeighted\b/i, 'Wtd'], [/\bHeart rate\b/i, 'HR'],
  [/\bDistance\b/i, 'Dist'], [/\bTemperature\b/i, 'Temp'], [/\bCadence\b/i, 'Cad'],
];

/** The short form of a field's caption, without its unit. */
export function shortCaption(f: Pick<FieldDef, 'id' | 'label'>): string {
  if (OWN[f.id]) return OWN[f.id];
  let s = f.label;
  for (const [re, w] of WORDS) s = s.replace(re, w);
  return s;
}

/** The full caption, with the unit where there is one. */
export function fullCaption(f: Pick<FieldDef, 'label' | 'unit'>, s: Settings): string {
  const u = f.unit(s);
  return u && u !== '%' ? `${f.label} · ${u}` : f.label;
}
