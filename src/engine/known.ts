import type { Equipment, Profile, UnsureNumber } from './types';
import { pounds } from './units';
import { hasRidePower } from './metrics';

/**
 * Which of a rider's numbers are really theirs (13 Nov 2026). The first-run setup
 * no longer fills in made-up numbers: a number the rider doesn't know is left
 * unknown, or is the app's estimate, marked as one. An unknown number still has
 * a stand-in in storage, for devices on older versions, but nothing reads it: every
 * reader gets the profile through onlyKnown, where an unknown number is 0.
 */

export const NUMBER_WORDS: Record<UnsureNumber, string> = { ftp: 'FTP', lthr: 'threshold heart rate', maxHr: 'max heart rate', weightKg: 'weight' };

/** Not known at all: the stored figure is a stand-in. */
export const isUnknown = (p: Pick<Profile, 'unsure'> | null | undefined, k: UnsureNumber): boolean => !!p?.unsure?.[k] && !p.unsure[k]!.estimate;
/** The app's estimate, and what it was estimated from ("from your age"); undefined when the number is the rider's own or unknown. */
export const estimateOf = (p: Pick<Profile, 'unsure'> | null | undefined, k: UnsureNumber): string | undefined => p?.unsure?.[k]?.estimate;

/** The FTP when it can be shown and targets built on it; undefined when unknown. */
export const knownFtp = (p: Profile): number | undefined => (isUnknown(p, 'ftp') || !(p.ftp > 0) ? undefined : p.ftp);
/** The threshold heart rate when it can be shown and targets built on it; undefined when unknown. */
export const knownLthr = (p: Profile): number | undefined => (isUnknown(p, 'lthr') || !(p.lthr > 0) ? undefined : p.lthr);
export const knownMaxHr = (p: Profile): number | undefined => (isUnknown(p, 'maxHr') || !(p.maxHr > 0) ? undefined : p.maxHr);
export const knownWeight = (p: Profile): number | undefined => (isUnknown(p, 'weightKg') || !(p.weightKg > 0) ? undefined : p.weightKg);

/** The resting heart rate every new rider was given until 24 Dec 2026, whatever theirs was. */
const FILLED_RESTING = 55;
/**
 * A resting heart rate nobody gave: 0 for a rider set up since 24 Dec 2026; before that, the 55 setup filled in, which
 * is told from a rider's own 55 by its time being that of the profile's first save (a record from before numbers
 * carried times can't be told, and keeps its number).
 */
function restingGiven(p: Profile): boolean {
  if (!(p.restingHr > 0)) return false;
  return p.restingHr !== FILLED_RESTING || !sinceSetup(p, 'restingHr');
}
/** Whether a number still stands as the profile's first save put it there. */
function sinceSetup(p: Profile, k: string): boolean {
  if (!p.changed?.[k]) return false;
  return p.changed[k] === Object.entries(p.changed).filter(([x, t]) => x !== '*' && t).map(([, t]) => t).sort()[0];
}
/** The riding days filled in for every new rider until 24 Dec 2026, without asking, and not touched since. */
const filledDays = (p: Profile): boolean => JSON.stringify(p.rideDays) === '[0,2,4,6]' && sinceSetup(p, 'rideDays');
export const knownRestingHr = (p: Profile): number | undefined => (restingGiven(p) ? p.restingHr : undefined);

/**
 * The profile as every screen and every calculation gets it (24 Dec 2026): a number the rider does not know is 0, never
 * the stand-in kept in storage. A stand-in used to be read here as if it were the rider's (their FTP on the ride
 * screen, their rides' load, their heart-rate zones). The stand-in stays in storage only so that a device on an older
 * version, and a merge with it, find what they expect; saveProfile puts it back under a profile that has none.
 */
export function onlyKnown<T extends Profile>(p: T): T {
  const zero = (Object.keys(p.unsure ?? {}) as UnsureNumber[]).filter((k) => isUnknown(p, k) && p[k] !== 0);
  const resting = !!p.restingHr && !restingGiven(p), days = filledDays(p);
  if (!zero.length && !resting && !days) return p;
  const out = { ...p };
  for (const k of zero) out[k] = 0;
  if (resting) out.restingHr = 0;
  if (days) out.rideDays = [];
  return out;
}

/** Whether a ride's targets can be given in watts, in heart rate, both or neither. */
export function targetsAvailable(p: Profile): { watts: boolean; bpm: boolean } {
  return { watts: !!knownFtp(p), bpm: !!knownLthr(p) };
}

/** What a new rider's targets start on, said at the end of setup. With neither number known there are none, and it says so. */
export function targetsStart(p: Profile): string {
  const { watts, bpm } = targetsAvailable(p);
  if (!watts && !bpm) return 'Your rides start without targets in watts or beats per minute, as neither your FTP nor your threshold heart rate is known yet. You ride by feel: each step names its zone, and its page says how the effort should feel. Targets begin once a test, or a number you type in Settings, gives one of the two.';
  if (p.basis === 'power') return 'Targets start on power. You can change this in Settings.';
  return `Targets start on heart rate${!watts && p.hasPower ? ', and change to power once your FTP is known' : ''}. You can change this in Settings.`;
}

/** Whether targets are on heart rate only until the FTP is known (basisFollows, below, then changes them). */
export const powerOnceKnown = (p: Profile): boolean => !knownFtp(p) && p.basis === 'hr' && p.hasPower === true && !p.preferBreath && sinceSetup(p, 'basis');
/** What targets are in now, in one sentence, as true of this rider (the plan's form; 24 Dec 2026). */
export function targetsNow(p: Profile): string {
  const then = powerOnceKnown(p);
  if (p.basis === 'power') return knownFtp(p) ? 'Targets in power (change in Settings).' : 'No targets yet: they will be in power once your FTP is known.';
  if (!knownLthr(p) && !knownFtp(p) && !p.hasPower && !p.hasHr) return 'No targets yet: rides go by feel until your FTP or your threshold heart rate is known.';
  if (knownLthr(p)) return then ? 'Targets in heart rate, and in power once your FTP is known (change in Settings).' : 'Targets in heart rate (change in Settings).';
  return then ? 'No targets yet: they will be in power once your FTP is known.' : 'No targets yet: they will be in heart rate once your threshold heart rate is known.';
}

/**
 * What finds the numbers a ride's targets wait for, as true of what this rider rides with (25 Dec 2026): "a test finds each
 * number" was said to riders with nothing to take one with.
 */
export function whatFinds(p: Profile): string {
  const ftp = !knownFtp(p), lthr = !knownLthr(p), power = p.hasPower === true, hr = p.hasHr === true, then = 'and the targets then appear here.';
  if (ftp && lthr) return power && hr ? `A test finds each number, ${then}` : power ? `The Ramp Test in the Library finds your FTP, ${then}` : hr ? `The threshold heart-rate test in the Library finds your threshold heart rate, ${then}`
    : 'Finding either one takes a heart-rate sensor or a power meter. If you already know one, type it in Settings, and the targets then appear here.';
  if (ftp) return p.hasPower ?? !p.hasHr ? `A test finds it, ${then}` : 'Finding it takes a trainer or a power meter.';
  return p.hasHr ?? p.hasPower ? `A test finds it, ${then}` : 'Finding it takes a heart-rate sensor.';
}
/** For a rider with no power meter or trainer, on a ride whose steps give a cadence: how to ride it without a sensor for it (25 Dec 2026). */
export const CADENCE_BY_FEEL = 'Cadence is how fast you pedal, in turns of the pedals a minute (rpm). If you have no cadence sensor, count how often one knee comes up in 15 seconds and multiply by four. A lower cadence should feel slower and heavier than your usual pedaling, and a higher one quicker and lighter.';

/** The player's own line for a step that gives a cadence. With nothing that reads cadence, it says how to count it: "Target 90 rpm" stood beside an empty figure (26 Dec 2026). */
export const holdCadence = (rpm: number, read: boolean): string => (read ? `Hold about ${rpm} rpm.` : `Hold about ${rpm} rpm: one knee comes up about ${Math.round(rpm / 4)} times in 15 seconds.`);

/** The profile with a number set back to not known (24 Dec 2026): the rider says so by emptying its box. */
export function forget<T extends Profile>(p: T, k: UnsureNumber): T {
  const next = { ...p, [k]: 0, unsure: { ...p.unsure, [k]: {} } };
  if (k === 'maxHr') delete next.maxHrLearned;
  return next;
}

/**
 * Setup starts a rider with power on heart rate only because their FTP is not known (setupProfile). When it becomes
 * known, targets go to power, unless the rider has chosen heart rate since (24 Dec 2026: Send, and the ride player,
 * stayed on heart rate for a rider who had said they ride with power).
 */
export const basisFollows = (before: Profile, settled: UnsureNumber[], after: Profile): boolean =>
  settled.includes('ftp') && after.basis === 'hr' && before.basis === 'hr' && after.hasPower === true && !after.preferBreath && sinceSetup(before, 'basis');

/** Max heart rate from age (Tanaka: 208 − 0.7 × age), rounded. */
export const maxHrFromAge = (birthYear: number, todayIso: string): number => Math.round(208 - 0.7 * (Number(todayIso.slice(0, 4)) - birthYear));

/**
 * Stand-ins for numbers not known, kept in storage only for devices on older versions: never read here (onlyKnown), never shown, never sent.
 * Built from what is known where possible, otherwise from broad population figures.
 */
export function standIns(p: Pick<Profile, 'ftp' | 'lthr' | 'maxHr' | 'weightKg' | 'unsure'>): Pick<Profile, 'ftp' | 'lthr' | 'maxHr' | 'weightKg'> {
  const weightKg = isUnknown(p, 'weightKg') ? 75 : p.weightKg;
  const maxHr = isUnknown(p, 'maxHr') ? (isUnknown(p, 'lthr') ? 180 : Math.round(p.lthr / 0.9)) : p.maxHr;
  const lthr = isUnknown(p, 'lthr') ? Math.round(maxHr * 0.9) : p.lthr;
  const ftp = isUnknown(p, 'ftp') ? Math.round((weightKg * 2.5) / 5) * 5 : p.ftp;
  return { ftp, lthr, maxHr, weightKg };
}

/**
 * After a change to the profile, the marks that no longer apply: a number that changed (the rider typed it, a test
 * set it, Intervals.icu supplied it) is the rider's own now, unless the change came with its own new mark (a new
 * estimate). Returns the profile to store and the numbers that just became the rider's own, for one plain notice.
 */
export function settleUnsure(before: Profile | undefined, after: Profile): { profile: Profile; settled: UnsureNumber[] } {
  if (!before?.unsure) return { profile: after, settled: [] };
  const unsure = { ...(after.unsure ?? {}) };
  for (const k of Object.keys(unsure) as UnsureNumber[]) {
    const changed = Math.round(before[k] ?? 0) !== Math.round(after[k] ?? 0);
    const sameMark = JSON.stringify(before.unsure[k]) === JSON.stringify(unsure[k]);
    if (changed && sameMark) delete unsure[k];
  }
  // Settled: marked before, not now (changed here, or the mark taken off by whoever made the change).
  const settled = (Object.keys(before.unsure) as UnsureNumber[]).filter((k) => !unsure[k]);
  const next: Profile = { ...after, unsure: Object.keys(unsure).length ? unsure : undefined };
  if (!next.unsure) delete next.unsure;
  return { profile: next, settled };
}

/** The profile without the marks on these numbers: they have come from somewhere that makes them the rider's own. */
export function markMine(p: Profile, ks: UnsureNumber[]): Profile {
  if (!p.unsure || !ks.some((k) => p.unsure![k])) return p;
  const unsure = { ...p.unsure };
  for (const k of ks) delete unsure[k];
  const next: Profile = { ...p, unsure: Object.keys(unsure).length ? unsure : undefined };
  if (!next.unsure) delete next.unsure;
  return next;
}

/** "Your FTP is now 231 W. Later sessions use it." */
export function settledText(p: Profile, settled: UnsureNumber[]): string | undefined {
  if (!settled.length) return undefined;
  const one = (k: UnsureNumber) => `${k === 'ftp' ? 'FTP' : NUMBER_WORDS[k]} is now ${k === 'weightKg' ? (pounds(p) ? `${Math.round(p.weightKg * 2.2046)} lb` : `${Math.round(p.weightKg)} kg`) : `${Math.round(p[k])} ${k === 'ftp' ? 'W' : 'bpm'}`}`;
  return `Your ${settled.map(one).join(', and your ')}. Sessions from now on use ${settled.length > 1 ? 'them' : 'it'}.`;
}

/** How each power zone feels, 1 to 7, for a rider with no number to ride to. All out is only for the seconds of a sprint. */
export const ZONE_FEEL = ['very easy', 'you can talk in full sentences', 'you can speak in short sentences', 'you can say only a few words', 'too hard to talk', 'very hard, for a minute or two', 'a sprint'] as const;
/** The zones and how they feel, in one line for a ride's page. */
export const FEEL_WORDS = `zone 1 is very easy; in zone 2 ${ZONE_FEEL[1]}; in zone 3 ${ZONE_FEEL[2]}; in zone 4 ${ZONE_FEEL[3]}; zone 5 and above is ${ZONE_FEEL[4]}`;

/** Shown where a figure would be, while the number it rests on is not known. */
export const NOT_KNOWN = 'not known yet';
/** The FTP a ride's figures rest on: its own day's; for a ride from before each kept its own, the rider's now; 0 where the FTP of its day is not known. */
export const rideFtp = (r: { ftpAtRide?: number; scoreByDay?: boolean }, p: { ftp?: number } | undefined | null): number => r.ftpAtRide || (r.scoreByDay ? 0 : p?.ftp || 0);
/** Whether a ride recorded with power has no figures from it because the rider's FTP on its date is not known, though it is now. */
export const ftpNotKnownForDay = (r: { ftpAtRide?: number; scoreByDay?: boolean; sport?: string; notTraining?: string } & Parameters<typeof hasRidePower>[0], p: { ftp?: number } | undefined | null): boolean =>
  !!r.scoreByDay && r.sport === 'ride' && !r.notTraining && hasRidePower(r) && !r.ftpAtRide && !!p?.ftp;
/** What such a ride says, and what puts it right. */
export const FTP_NOT_KNOWN_THEN = 'Your FTP on this date is not known: the ride is from before your FTP history begins, and its file does not say what your FTP was. Say what it was in Settings, Thresholds and zones, under Your FTP history, or for this ride alone under Correct this activity';
/** Why an activity has no load yet, and what gives it one (`tssBasis: 'waiting'`). */
export const loadWaits = (o: { power: boolean }): string => (o.power
  ? 'A load is worked out from your FTP, or from your threshold heart rate, and neither is known yet. Once a test or Settings gives one, this activity gets its load from it'
  : 'A load is worked out from your threshold heart rate, which is not known yet. Once a test or Settings gives it, this activity gets its load from it');

/**
 * Whether the rider can ride the Ramp Test, which needs something that reads power: what they said they ride with, or,
 * for a profile from before that was asked, a trainer among their equipment.
 */
export const canRideRamp = (p: Pick<Profile, 'hasPower'>, equipment: Equipment[] = []): boolean => p.hasPower ?? equipment.includes('trainer');

/**
 * What a new plan does when the number its targets rest on is not known (24 Dec 2026). The first riding day is the test
 * that finds it (`test`): the Ramp Test for a rider with power and no FTP, the threshold heart-rate test for one who goes
 * by heart rate and has no threshold. With nothing to measure either, there is no test, and `none` says what would find
 * the number. Undefined when the number is known: the plan is then as it always was. `feel`: nothing gives a ride a
 * target yet, so the rides around the test are easy and go by feel.
 */
export function numbersToFind(p: Profile, equipment: Equipment[] = []): { test: 'ramp' | 'lthr'; why: string; feel: boolean } | { none: string } | undefined {
  const ftp = !knownFtp(p), lthr = !knownLthr(p);
  if (ftp && canRideRamp(p, equipment)) return { test: 'ramp', feel: lthr, why: `your FTP is not known yet${lthr && p.hasHr !== false ? ' (nor your threshold heart rate, which the same test finds if you wear a heart-rate sensor)' : ''}, and this test finds it` };
  if (!lthr || (!ftp && (p.basis === 'power' || canRideRamp(p, equipment)))) return undefined;
  if (p.hasHr) return { test: 'lthr', feel: true, why: 'your threshold heart rate is not known yet, and this test finds it' };
  return { none: 'No test is in this plan. Neither your FTP nor your threshold heart rate can be measured without a trainer, a power meter or a heart-rate sensor. Every ride is an easy one, ridden by feel, until one of them is known.' };
}
