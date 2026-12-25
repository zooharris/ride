import type { Basis, PlannedWorkout, Ride, Workout } from '../engine/types';
import { rideVersion, WHERE_NAME, type Where } from '../engine/ranges';
import { forTrainerOnly } from '../engine/workout';
import { tagsOf } from './tags';

export type { Where };

/**
 * The trainer version or the road version, for one day and one ride (Build 2, 23 Dec 2026; engine/ranges says what the
 * two are). Every ride but a trainer-only one has both. Two questions are answered here:
 *  - which version a day SHOWS and is scored by: the version it was sent in; else the plan's word for that weekday,
 *    indoors or outdoors; else the trainer's, or the road's for a ride written for outdoors;
 *  - which version a SEND or a file starts on: what the rider chose last time for that kind of day; else the plan's
 *    word for the weekday; else the road, since that is where a bike computer goes. A ride that is best indoors starts
 *    on the trainer's. A trainer-app file starts on the trainer's.
 */

/** The little a plan has to say here: its dates, and which weekdays it marks as outdoor days (0 = Sunday). */
export interface PlanDays { id: string; start: string; goalDate: string; availability: { outdoor: boolean[] } }

/** Whether this ride has two versions, so the choice means anything. */
export const hasTwoVersions = (w: Workout | undefined): boolean => !!w && w.kind === 'ride' && !forTrainerOnly(w);
/** The version a ride with only one goes in: the trainer's, for a ride that must not be ridden on a road (24 Dec 2026). */
const onlyWhere = (w: Workout): Where | undefined => (w.kind === 'ride' && !w.trainerOnly && forTrainerOnly(w) ? 'trainer' : undefined);

const weekday = (date: string) => new Date(date + 'T00:00:00').getDay();
type Day = Pick<PlannedWorkout, 'date' | 'planId'>;

/** What the plan says of an entry's weekday: outdoors, on the trainer, or nothing (no plan holds that day). */
export function planSays(entry: Day | undefined, plans: PlanDays[]): Where | undefined {
  if (!entry) return undefined;
  const plan = (entry.planId && plans.find((p) => p.id === entry.planId)) || plans.find((p) => p.start <= entry.date && entry.date <= p.goalDate);
  const out = plan?.availability?.outdoor?.[weekday(entry.date)];
  return out == null ? undefined : out ? 'outdoor' : 'trainer';
}

/** What the rider chose last time: for a day the plan marks outdoors, for one it marks indoors, for any other day, and for a trainer-app file. */
export type Remembered = Partial<Record<Where | 'any' | 'file', Where>>;
/** The setting it is kept in, which goes to the rider's other devices with the rest. */
export const REMEMBERED = 'rideVersions';
let remembered: Remembered = {};
let planDays: PlanDays[] = [];
/** Kept in step with what is stored each time the app reads its data (ui/store loadAppData). */
export const setRemembered = (r: Remembered | undefined): void => { remembered = r ?? {}; };
export const rememberedNow = (): Remembered => remembered;
export const setPlanDays = (p: PlanDays[]): void => { planDays = p.filter((x) => x.availability?.outdoor); };

/** The plans' outdoor days, as last read. */
export const plansNow = (): PlanDays[] => planDays;

/** The version a send or a bike-computer file starts on. */
export function defaultWhere(entry: Day | undefined, w: Pick<Workout, 'setting'> & Partial<Workout>, plans: PlanDays[]): Where {
  if (forTrainerOnly(w)) return 'trainer';
  const says = planSays(entry, plans), chose = remembered[says ?? 'any'];
  if (chose || says) return chose ?? says!;
  return w.setting === 'indoor' || (w.kind === 'ride' && !!w.id && tagsOf(w as Workout).outdoor === 'indoor') ? 'trainer' : 'outdoor';
}
/** The version a trainer-app file (.zwo, .mrc, .erg) starts on. */
export const fileWhere = (): Where => remembered.file ?? 'trainer';
/** What is remembered once the rider has chosen `where` for this entry. */
export const remembering = (entry: Day | undefined, plans: PlanDays[], where: Where): Remembered => ({ ...remembered, [planSays(entry, plans) ?? 'any']: where });

/** The version a day shows and is scored by. */
export function whereFor(entry: (Day & Pick<PlannedWorkout, 'where'>) | undefined, w: Pick<Workout, 'setting'> & Partial<Workout>, plans: PlanDays[] = planDays): Where {
  if (forTrainerOnly(w)) return 'trainer';
  return entry?.where ?? planSays(entry, plans) ?? (w.setting === 'outdoor' ? 'outdoor' : 'trainer');
}

/**
 * The version a finished ride is judged against: the one the device was sent; else the trainer's for a ride on the
 * trainer, and the road's for one ridden outdoors (as Cockpit shows it).
 */
export function riddenWhere(ride: Partial<Pick<Ride, 'type' | 'distanceM'>>, entry?: Pick<PlannedWorkout, 'sentWhere'>, inPlayer = false): Where {
  if (inPlayer) return 'trainer';
  if (entry?.sentWhere) return entry.sentWhere;
  return !ride.type || /virtual|indoor/i.test(ride.type) || !ride.distanceM ? 'trainer' : 'outdoor';
}

/** The ride in one version, in this rider's numbers. */
export const versionFor = (w: Workout, where: Where, ftp?: number): Workout => rideVersion(w, where, ftp);
/** The ride as its day shows it. */
export const rideOn = (entry: (Day & Pick<PlannedWorkout, 'where'>) | undefined, w: Workout, ftp?: number): Workout => rideVersion(w, whereFor(entry, w), ftp);

/**
 * How a ride goes to the Garmin is chosen when it is sent (10 Nov 2026 evening brief): targets (power or heart rate)
 * and the trainer or the road version. Nothing about it is set on the calendar.
 */
export interface SendChoice { basis: SendBasis; where?: Where }

/**
 * Step 6 (11 Nov 2026): a ride can also go "by breathing": power targets from the watts the rider's breathing zones
 * match (learned riding by breathing on the trainer). The Garmin itself gets power.
 */
export type SendBasis = Basis | 'breath';

/** The targets a ride can take, given the rider's preference: theirs when the ride works that way, else the one it has. */
export const basisFor = (w: Pick<Workout, 'bases'>, preferred: Basis): Basis => (w.bases.includes(preferred) ? preferred : w.bases[0]);

/** What is said of a ride that must not be ridden on a road (24 Dec 2026): why, what its day and its devices make of that. `outdoorDay`: the plan has the rider outdoors on the day it is on. */
export const trainerOnlyWords = (w: Pick<Workout, 'indoorWhy'>, outdoorDay = false): string =>
  `${w.indoorWhy} ${outdoorDay ? 'Your plan has you outdoors on this day, so ride this one on the trainer, or replace it with another ride.' : 'It has no road version, so your devices are sent the trainer version.'}`;

/** What the main Send button sends: the rider's default targets, and the plan's version for that day. */
export function sendDefault(entry: Pick<PlannedWorkout, 'date' | 'planId'>, w: Workout, preferred: Basis, plans: PlanDays[], byBreath = false): SendChoice {
  return { basis: byBreath ? 'breath' : basisFor(w, preferred), where: hasTwoVersions(w) ? defaultWhere(entry, w, plans) : onlyWhere(w) };
}

/**
 * What the Garmin has for a sent entry. An entry sent before these records were kept falls back to its own setting and
 * to what its page would then have shown.
 */
export function onGarmin(entry: PlannedWorkout, w: Workout, plans: PlanDays[]): SendChoice {
  return { basis: entry.sentBreath ? 'breath' : entry.sentBasis ?? entry.basis, where: hasTwoVersions(w) ? (entry.sentWhere ?? whereFor(entry, w, plans)) : onlyWhere(w) && (entry.sentWhere ?? onlyWhere(w)) };
}

/** "by power", "by heart rate, road version", "by power, trainer version": the words every send uses. */
export function sendWords(c: SendChoice): string {
  const by = c.basis === 'breath' ? 'by breathing' : c.basis === 'hr' ? 'by heart rate' : 'by power';
  return c.where ? `${by}, ${WHERE_NAME[c.where].toLowerCase()} version` : by;
}
