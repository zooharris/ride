import { getSetting, setSetting } from '../data/db';
import { knownFtp, knownLthr, knownMaxHr, knownRestingHr, knownWeight } from '../engine/known';
import type { Profile } from '../engine/types';
import { ladderPcts, ladderTops, footHrZones, footLthr as footThreshold, rideHrZones, ridePowerZones } from '../engine/zones';
import { applyAthleteNumbers, sentTops, type AthleteNumbers } from './intervals';

/**
 * The rider's numbers as Intervals.icu holds them, against Antogo's (24 Dec 2026). They used to replace the rider's own
 * at every sync, without a word; Antogo always asks before changing a rider's number. A sync now only notes what
 * Intervals.icu holds. Where something differs the rider is asked (ui/serviceNumbers), once for each new figure: one
 * they turned down, or one that was the same here before they changed theirs, is not offered until Intervals.icu holds
 * another.
 */
export type NumberKey = Exclude<keyof AthleteNumbers, 'name'>;
/** What Intervals.icu held at the last sync here (this device's own note), and the figures of its already settled with the rider (all their devices'). */
export const SERVICE_NUMBERS = 'serviceNumbers';
export const SERVICE_SETTLED = 'serviceNumbersSettled';

export interface NumberDiff { key: NumberKey; name: string; /** What Antogo has, or undefined when it has none. */ here?: string; there: string }

const KG = 1, BEATS = 3;
/** Weight and resting heart rate move a little from day to day; a difference smaller than these is left as it is, and nothing is asked. */
const near = (a: number, b: number, by: number) => Math.abs(a - b) < by;
const sameTops = (x: number[] | undefined, y: number[]) => !!x && x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 1);

/** The figures that differ, in the order Settings has them. `inPounds`: how the rider reads weight. */
export function numberDiffs(p: Profile, a: AthleteNumbers, inPounds = false): NumberDiff[] {
  const out: NumberDiff[] = [];
  const w = (v: number) => `${Math.round(v)} W`, bpm = (v: number) => `${Math.round(v)} bpm`, kg = (v: number) => (inPounds ? `${Math.round(v * 2.20462)} lb` : `${Math.round(v * 10) / 10} kg`);
  const add = (key: NumberKey, name: string, here: number | undefined, there: number | undefined, words: (v: number) => string, close = 0) => {
    if (!there || (here && (Math.round(here) === Math.round(there) || near(here, there, close)))) return;
    out.push({ key, name, ...(here ? { here: words(here) } : {}), there: words(there) });
  };
  add('ftp', 'FTP', knownFtp(p), a.ftp, w);
  add('lthr', 'threshold heart rate on the bike', knownLthr(p), a.lthr, bpm);
  // A threshold on foot the rider has not set is worked out from the one on the bike.
  if (p.footLthr || !knownLthr(p) || !a.footLthr || Math.round(footThreshold(p)) !== Math.round(a.footLthr)) add('footLthr', 'threshold heart rate on foot', p.footLthr, a.footLthr, bpm);
  add('maxHr', 'maximum heart rate', knownMaxHr(p), a.maxHr, bpm);
  add('restingHr', 'resting heart rate', knownRestingHr(p), a.restingHr, bpm, BEATS);
  add('weight', 'weight', knownWeight(p), a.weight, kg, KG);
  // A table that only follows a different threshold is not a difference of its own: the same at either is the same.
  const at: Profile = { ...p, ftp: a.ftp ?? p.ftp, lthr: a.lthr ?? p.lthr, footLthr: a.footLthr ?? p.footLthr };
  const list = (t: number[], unit: string) => `${t.join(', ')}${unit}`;
  // Nor is Antogo's own table as it was sent there, with no top past the max heart rate (sentTops).
  const table = (key: NumberKey, name: string, of: (q: Profile) => number[], there: number[] | undefined, unit: string, sent?: (q: Profile) => number[] | undefined) => { if (there && !sameTops(there, of(at)) && !sameTops(there, of(p)) && !sameTops(sent?.(p), there)) out.push({ key, name, here: list(of(p), unit), there: list(there, unit) }); };
  table('powerZonePcts', 'tops of power zones 1 to 6', (q) => ladderPcts(ridePowerZones(q)), a.powerZonePcts, '% of FTP');
  if (at.lthr) table('hrZoneTops', 'tops of heart-rate zones 1 to 6 on the bike', (q) => ladderTops(rideHrZones(q), q.lthr), a.hrZoneTops, ' bpm', (q) => (q.lthr ? sentTops(rideHrZones(q), q.lthr, q.maxHr) : undefined));
  if (at.lthr) table('footHrZoneTops', 'tops of heart-rate zones 1 to 6 on foot', (q) => ladderTops(footHrZones(q), footThreshold(q)), a.footHrZoneTops, ' bpm', (q) => (footThreshold(q) ? sentTops(footHrZones(q), footThreshold(q), q.maxHr) : undefined));
  return out;
}

/** Only the named figures of Intervals.icu's laid over the profile. */
export function takeNumbers(p: Profile, a: AthleteNumbers, keys: NumberKey[]): Profile {
  return applyAthleteNumbers(p, { name: a.name, ...Object.fromEntries(keys.map((k) => [k, a[k]])) }, true);
}

/** The figures the rider has none of at all, which connecting may fill in: the page where they connect says so. */
export const numbersMissing = (p: Profile, a: AthleteNumbers): NumberKey[] => {
  const missing = numberDiffs(p, a).filter((d) => d.here === undefined).map((d) => d.key);
  const own = (k: 'powerZoneMode' | 'hrZoneMode' | 'footHrZoneMode', of: NumberKey, threshold: NumberKey) => (p[k] === undefined && a[of] && missing.includes(threshold) ? [of] : []);
  return [...missing, ...own('powerZoneMode', 'powerZonePcts', 'ftp'), ...own('hrZoneMode', 'hrZoneTops', 'lthr'), ...own('footHrZoneMode', 'footHrZoneTops', 'lthr')];
};

/** Note what Intervals.icu holds, for the question. A figure that is the same here is settled: if the rider then changes theirs, the old one is not offered back. */
export async function noteServiceNumbers(a: AthleteNumbers, p: Profile | undefined): Promise<void> {
  await setSetting(SERVICE_NUMBERS, a);
  const differ = new Set<string>(p ? numberDiffs(p, a).map((d) => d.key) : Object.keys(a));
  await settleNumbers(a, (Object.keys(a) as Array<keyof AthleteNumbers>).filter((k): k is NumberKey => k !== 'name' && a[k] != null && !differ.has(k)));
}

/** What to ask about now: the figures that differ and have not been settled. */
export async function numbersToOffer(p: Profile, inPounds = false): Promise<{ numbers: AthleteNumbers; diffs: NumberDiff[] } | undefined> {
  const numbers = await getSetting<AthleteNumbers | null>(SERVICE_NUMBERS, null);
  if (!numbers) return undefined;
  const settled = await getSetting<Partial<Record<NumberKey, unknown>>>(SERVICE_SETTLED, {});
  const diffs = numberDiffs(p, numbers, inPounds).filter((d) => JSON.stringify(settled[d.key] ?? null) !== JSON.stringify(numbers[d.key]));
  return diffs.length ? { numbers, diffs } : undefined;
}
/** The rider has answered for these figures (turned down, or the same here): not offered again while Intervals.icu holds them. */
export async function settleNumbers(a: AthleteNumbers, keys: NumberKey[]): Promise<void> {
  const cur = await getSetting<Record<string, unknown>>(SERVICE_SETTLED, {}), next = { ...cur, ...Object.fromEntries(keys.map((k) => [k, a[k]])) };
  if (JSON.stringify(next) !== JSON.stringify(cur)) await setSetting(SERVICE_SETTLED, next);
}
