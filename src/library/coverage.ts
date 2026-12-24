/**
 * Whether the Library holds enough for every rider (Build 2, Stage C, 24 Dec 2026). A plan chooses no ride that would use
 * more than three quarters of a rider's STC (engine/stcRule), so for a rider with a small one the Library must hold
 * other rides that do each day's job. This lists every kind of day a plan can ask for, as the planner itself asks
 * (engine/shop), and counts the rides each rider could be given for it. library/coverage.test holds it to three.
 */
import type { Basis, Workout } from '../engine/types';
import { doesJob, easyRides, hardRides, longRides, type Day } from '../engine/shop';
import { QUALITY_ABILITIES } from '../engine/contribution';
import { fastShare, REST_SHARE } from '../engine/stc';
import { withinStc, type RiderStc } from '../engine/stcRule';

/** The least choice a rider should have for any kind of day. */
export const LEAST_CHOICE = 3;

export interface Rider extends RiderStc { name: string }
const FTPS = [120, 160, 200, 250, 300, 350], STCS = [5, 8, 12, 16, 20, 25, 32], BACK = [0.3, 0.45, 0.6, 0.75];
/**
 * The riders looked at: every FTP with every STC, but for pairs no rider has. What a pair means shows in the power it
 * gives for five minutes, FTP + STC ÷ 300 s: under 107% of FTP there would be next to nothing above FTP, and over 145%
 * the FTP would be far too low.
 */
export const realPair = (ftp: number, joules: number): boolean => { const five = 1 + joules / 300 / ftp; return five >= 1.07 && five <= 1.45; };
export const riderOf = (ftp: number, kj: number, back: number): Rider =>
  ({ name: `${ftp} W, ${kj} kJ, ${Math.round(back * 100)}% back`, ftp, stc: { joules: kj * 1000, fast: fastShare(back, ftp * REST_SHARE, ftp) } });
export const PAIRS = FTPS.flatMap((ftp) => STCS.map((kj) => ({ ftp, kj, real: realPair(ftp, kj * 1000) })));
export const RIDERS: Rider[] = PAIRS.filter((p) => p.real).flatMap((p) => BACK.map((b) => riderOf(p.ftp, p.kj, b)));

export interface Need { name: string; rides: Workout[] }
const WHERE: Array<[string, boolean]> = [['trainer', false], ['outdoors', true]];
/** A hard ride needs a day of 45 minutes or more; a longer day can take any shorter ride too. */
const HARD_DAYS = [45, 60, 75, 90, 120];
const EASY_DAYS = [30, 45, 60, 75, 90, 120];
const LONG_DAYS = [90, 120, 150, 180, 210, 240, 300];

/** Every kind of day a plan asks a ride for, with the rides it would choose from. Tests and openers are
 * one set ride each, not a choice; and tempo late in a long ride is something the planner prefers, never something it needs. */
export function planNeedsOf(library: Workout[]): Need[] {
  const out: Need[] = [];
  const rides = library.filter((w) => w.kind === 'ride');
  for (const basis of ['power', 'hr'] as Basis[]) for (const [where, outdoor] of WHERE) {
    const day = (minutes: number): Day => ({ minutes, outdoor }), add = (what: string, minutes: number, list: Workout[]) => out.push({ name: `${what}, ${minutes} min, ${where}, by ${basis === 'hr' ? 'heart rate' : 'power'}`, rides: list });
    for (const want of QUALITY_ABILITIES) for (const m of HARD_DAYS) add(want, m, hardRides(rides, day(m), basis).filter((w) => doesJob(w, want)));
    for (const m of EASY_DAYS) add('easy', m, easyRides(rides, day(m), basis, false));
    add('recovery after a long ride', 50, easyRides(rides, day(50), basis, true));
    for (const m of LONG_DAYS) {
      add('long', m, longRides(rides, day(m), basis, m, false));
      if (m <= 120) add('long in a recovery or taper week', m, longRides(rides, day(m), basis, m, true));
    }
  }
  return out;
}

export interface Gap { need: string; rider: string; has: number }
export const gaps = (needs: Need[], riders: Rider[], least = LEAST_CHOICE): Gap[] =>
  needs.flatMap((n) => riders.map((r) => ({ need: n.name, rider: r.name, has: n.rides.filter((w) => withinStc(w, r)).length })).filter((g) => g.has < least));
