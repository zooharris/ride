/**
 * Today's suggestion (4 Dec 2026): what Cockpit offers on Home when nothing is on Antogo's calendar for today.
 *
 * Antogo's own read of the day comes first, when the folder has one for today: Antogo holds the rider's whole history of
 * load and recovery, which Cockpit does not. Failing that, Cockpit reads what it can see itself (the calendar a week
 * either side, its own rides of the last fortnight, the rider's numbers) by a short list of plain rules, first match
 * deciding. Every number the rules use is in SUGGEST, below, and nowhere else.
 *
 * A suggestion is offered, never written anywhere: not to Antogo's calendar, not to the phone's list of workouts.
 */
import { generateSession, type SessionType } from '../cycling/engine/generate';
import type { Workout } from '../cycling/engine/types';
import { workoutSeconds } from '../cycling/engine/workout';
import type { DayRead, NearRide, SentWorkout, ComingRide } from '../link';
import type { RideRecord } from './recorder';
import { figuresOf, type MetricFamily } from './figures';
import { FIXED } from '../cycling/engine/metrics';

/** Every number the suggestion uses. */
export const SUGGEST = {
  /** Kinds of work counted as hard. */
  hard: ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test'],
  /** A recorded ride counts as hard at this intensity or above, in the family that leads (the number is Antogo's own)… */
  hardIntensity: { conventional: FIXED.conventional.intensity.hard, effective: FIXED.effective.intensity.hard },
  /** …or with this much more load than the middle of the rider's recent rides. */
  hardLoadOver: 1.3,
  /** Days back counted as "riding three days running". */
  runningDays: 3,
  /** Days without a ride after which endurance is suggested. */
  restedDays: 3,
  /** Days since the last hard session before another is suggested. */
  sinceHard: 3,
  /** Recorded rides looked at. */
  recentDays: 14,
  /** Length: the middle of recent rides, kept between these (minutes). */
  minMinutes: 45, maxMinutes: 120,
  /** An easy day before a hard one: this share of the usual length, not under minMinutes. */
  shortShare: 0.7,
  /** With nothing to go on. */
  defaultMinutes: 60,
  /** A workout on the phone fits when its length is within this share of the suggestion's. */
  fitWithin: 0.25,
  /** Where in a block a generated session sits (0 start, 1 end): the middle. */
  progression: 0.5,
};

export type Who = 'antogo' | 'cockpit' | 'phone';
export interface SuggestCard {
  who: Who;
  /** The day a read is from, when it is not today ("as of Tuesday"). */
  asOf?: string;
  title: string;
  /** One short line at most (7 Dec): the session's own reason. Never the day's reasons from Antogo, which may be the
   *  coach's whole note: that stays in Antogo. */
  reason?: string;
  /** On a day for rest or riding easy: the card is only what to ride if the rider rides ("If you ride today"). */
  ifRide?: boolean;
  /** Cockpit's own call for rest or easy, as one line for Home's top tile (the Today tile carries no advice). */
  call?: string;
  workout?: Workout;
  basis: 'power' | 'hr';
}

export interface SuggestInput {
  day: string;
  rides: RideRecord[];
  near: NearRide[];
  dayReads: DayRead[];
  onPhone: Array<SentWorkout | ComingRide>;
  ftp: number;
  hasFolder: boolean;
  /** Which family rides are judged in. */
  metrics: MetricFamily;
}

const dayOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shift = (day: string, n: number) => { const t = new Date(`${day}T12:00:00`); t.setDate(t.getDate() + n); return dayOf(t.getTime()); };
const median = (xs: number[]) => { if (!xs.length) return undefined; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
const KNOWN: SessionType[] = ['endurance', 'long', 'tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'recovery', 'openers', 'test'];

/** The workout for a kind of session and a length, made by Antogo's own generator. */
export function makeSession(type: SessionType, minutes: number, reason: string): Workout {
  return generateSession({ type, minutes: Math.round(minutes), progression: SUGGEST.progression, outdoor: true, reason });
}

/** The cards for today, the first being the suggestion and the rest its alternatives. Empty when nothing is offered. */
export function suggestToday(inp: SuggestInput): SuggestCard[] {
  const basis: 'power' | 'hr' = inp.ftp > 0 ? 'power' : 'hr';
  const { day } = inp;
  const yesterday = shift(day, -1), tomorrow = shift(day, 1);
  const recent = inp.rides.filter((r) => r.start >= new Date(`${shift(day, -SUGGEST.recentDays)}T00:00:00`).getTime() && dayOf(r.start) < day);
  const loads = recent.map((r) => figuresOf(r, inp.metrics).load ?? 0).filter((x) => x > 0);
  const usualLoad = median(loads);
  const usual = clamp(Math.round(median([...recent.map((r) => r.summary.movSecs / 60), ...inp.near.filter((n) => n.status === 'completed').map((n) => n.minutes)]) ?? SUGGEST.defaultMinutes), SUGGEST.minMinutes, SUGGEST.maxMinutes);
  const isHard = (f: string) => SUGGEST.hard.includes(f);
  const recordedHard = (r: RideRecord) => { const x = figuresOf(r, inp.metrics); return (x.intensity ?? 0) >= SUGGEST.hardIntensity[inp.metrics] || (usualLoad != null && (x.load ?? 0) >= usualLoad * SUGGEST.hardLoadOver); };
  const rodeOn = (d: string) => recent.some((r) => dayOf(r.start) === d) || inp.near.some((n) => n.date === d && n.status === 'completed');
  const hardOn = (d: string) => recent.some((r) => dayOf(r.start) === d && recordedHard(r)) || inp.near.some((n) => n.date === d && n.status === 'completed' && isHard(n.family));
  const fits = (type: string, minutes: number) => inp.onPhone.filter((x) => x.workout.family === type && Math.abs(workoutSeconds(x.workout.blocks) / 60 - minutes) <= minutes * SUGGEST.fitWithin);

  const cards = (who: Who, type: SessionType, minutes: number, title: string | undefined, reason: string | undefined, asOf?: string, extra: Partial<SuggestCard> = {}): SuggestCard[] => {
    const made = makeSession(type, minutes, reason ?? '');
    const named = type === 'endurance' || type === 'long' ? 'Endurance ride' : type === 'recovery' ? 'Recovery spin' : made.name;
    const first: SuggestCard = { who, asOf, title: title ?? named, reason, workout: { ...made, name: title ?? named }, basis, ...extra };
    const phone = fits(made.family, minutes)[0];
    const alt: SuggestCard[] = phone ? [{ who: 'phone', title: phone.workout.name, reason: `On your phone, and the same kind of work: ${made.family === 'endurance' ? 'steady riding' : made.family}.`, workout: phone.workout, basis: 'basis' in phone ? phone.basis : basis }] : [];
    return [first, ...alt];
  };

  // 1. Antogo's own read, when there is one for today.
  const read = inp.dayReads.find((r) => r.date === day);
  // Only the session's own reason is used. The day's reasons may be the AI coach's whole note, which stays in Antogo
  // (Todd, 7 Dec); Home's top line shows Antogo's verdict instead.
  if (read) {
    const t = read.session?.type as SessionType | undefined;
    const own = read.session?.reason?.trim() || undefined;
    const restful = !!read.stance && /rest|off|easy/i.test(read.stance);
    // On a day Antogo calls for rest or easy, any ride it offers is only "if you ride".
    if (t && KNOWN.includes(t) && read.session!.minutes > 0) return cards('antogo', t, read.session!.minutes, undefined, own, undefined, restful ? { ifRide: true } : {});
    if (restful) return cards('antogo', 'recovery', SUGGEST.minMinutes, 'Recovery spin', undefined, undefined, { ifRide: true });
    // "Lighter" with no session (for example, the planned ride was taken off the calendar after Antogo judged the day):
    // Cockpit's ride keeps to Antogo's call, steady and shorter than usual, never hard work.
    if (read.stance === 'lighter') return cards('cockpit', 'endurance', Math.max(SUGGEST.minMinutes, Math.round(usual * SUGGEST.shortShare)), undefined, 'Lighter today: steady and shorter than usual.');
  }

  // 2. Cockpit's own read. Nothing to go on: a plain hour of endurance, said as much.
  if (!recent.length && !inp.near.length) {
    const asOf = inp.dayReads.filter((r) => r.date < day && r.phase).sort((a, b) => b.date.localeCompare(a.date))[0];
    return cards('cockpit', 'endurance', SUGGEST.defaultMinutes, 'Endurance, one hour', asOf?.phase ? `Few rides to go on yet. As of ${weekday(asOf.date)}, you were in a ${asOf.phase} phase.` : 'Few rides to go on yet.', asOf?.phase ? asOf.date : undefined);
  }
  // Antogo's read of today, where it has one, is the judgment of the day: Cockpit's own call for rest gives way to it.
  const antogoJudged = !!read?.stance;
  const hardTomorrow = inp.near.some((n) => n.date === tomorrow && n.status !== 'completed' && isHard(n.family));
  if (hardTomorrow) {
    const m = Math.max(SUGGEST.minMinutes, Math.round(usual * SUGGEST.shortShare));
    return cards('cockpit', 'endurance', m, undefined, 'A hard session is planned tomorrow: keep today easy and short.');
  }
  const running = Array.from({ length: SUGGEST.runningDays }, (_, i) => shift(day, -1 - i)).every(rodeOn);
  if (!antogoJudged && (hardOn(yesterday) || running)) {
    const call = hardOn(yesterday) ? 'Yesterday was hard. Rest, or ride easy.' : `${SUGGEST.runningDays} days running. Rest, or ride easy.`;
    return cards('cockpit', 'recovery', SUGGEST.minMinutes, 'Recovery spin', undefined, undefined, { ifRide: true, call });
  }
  const rested = Array.from({ length: SUGGEST.restedDays }, (_, i) => shift(day, -1 - i)).every((d) => !rodeOn(d));
  if (rested) return cards('cockpit', 'endurance', usual, undefined, `No ride in ${SUGGEST.restedDays} days: steady endurance to get going again.`);
  const lastHard = Array.from({ length: SUGGEST.recentDays }, (_, i) => shift(day, -1 - i)).find(hardOn);
  const longAgo = !lastHard || lastHard <= shift(day, -SUGGEST.sinceHard);
  if (!hardOn(yesterday) && longAgo) {
    const kinds = inp.near.filter((n) => n.date < day && isHard(n.family) && n.family !== 'test').sort((a, b) => b.date.localeCompare(a.date));
    const kind = (kinds[0]?.family ?? 'sweetspot') as SessionType;
    return cards('cockpit', kind, usual, undefined, `${lastHard ? `Last hard ride ${weekday(lastHard)}` : 'No hard ride lately'}, an easy day behind you and nothing hard tomorrow: a good day for ${kind === 'sweetspot' ? 'sweet spot' : kind === 'vo2max' ? 'VO2max work' : kind}.`);
  }
  return cards('cockpit', 'endurance', usual, undefined, 'A hard ride lately and nothing hard tomorrow: steady endurance keeps the week moving.');
}
