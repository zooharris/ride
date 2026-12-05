import { addDays } from './load';
import type { SessionType } from './generate';
import type { Stance } from '../coach/judge';

/**
 * The day's read (5 Dec 2026): Antogo's judgment of a day, written into this device's file in the rider's folder so
 * the bike computer (Antogo Cockpit) can show it, and suggest a ride on a day with nothing planned. The bike computer
 * holds no load history, so it cannot judge the day itself; it builds the suggested workout from `session` with the
 * platform's own session generator.
 *
 * Pure: the same inputs give the same read, so every case is tested without a device.
 */
export interface DayRead {
  date: string;
  /** When this read was written. Of several devices' reads for one date, the latest stands. */
  at: string;
  /** The day as judged: 'as planned', 'lighter', 'easy' or 'rest'. */
  stance: Stance;
  /** The readiness band of the judgment's score: 'go', 'ease', 'easy' or 'rest'. */
  band?: string;
  /** Short plain sentences a rider can read. */
  reasons: string[];
  /** The plan's phase on this date (base, build, peak, taper, recovery), when a plan covers it. */
  phase?: string;
  /** A ride for a day with no ride planned; null when none is suggested (a rest day, or one already ridden or planned). */
  session: { type: SessionType; minutes: number; progression: number; reason: string } | null;
}

/** General rules, the same for every rider (none of them is a rider's number). */
export const DAY_READ = {
  /** Days of reads kept in the file: today and the six before. */
  keepDays: 7,
  /** Recorded rides looked at for the rider's usual length. */
  recentDays: 14,
  /** A suggested ride's length is the rider's usual, kept between these (minutes). */
  minMinutes: 45, maxMinutes: 120,
  /** With no recent rides to go on. */
  defaultMinutes: 60,
  /** A lighter day: this share of the usual length. */
  lighterShare: 0.75,
  /** An easy day: a recovery spin of this share of the usual, between these minutes. */
  easyShare: 0.6, easyMin: 30, easyMax: 60,
  /** A ride at or above this intensity factor counts as hard. */
  hardIntensity: 0.85,
  /** With no plan: a quality ride is suggested only when the last hard ride was at least this many days ago. */
  daysSinceHard: 3,
  /** A quality ride with no plan is kept to this length (minutes). */
  qualityMax: 90,
  /** Where in a block a session sits when no plan says (0 its start, 1 its end). */
  progression: 0.5,
};

/** The families of ride that count as hard on a plan. */
const QUALITY = new Set(['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test']);

export interface DayReadInput {
  date: string;
  at: string;
  stance: Stance;
  band?: string;
  /** The judgment's reasons, as the day judge words them (lower case, no full stop). */
  reasons: string[];
  /** The plan's phase on the date, and where in that phase's run of weeks the date falls (0..1). */
  phase?: string;
  progression?: number;
  /** Whether a plan covers the date. */
  inPlan: boolean;
  /** Planned sessions on the date (any kind) and the next day, with ride families. */
  plannedRideToday: boolean;
  rodeToday: boolean;
  qualityTomorrow: boolean;
  /** Recorded rides of the last weeks: date, moving seconds, intensity factor. */
  recentRides: Array<{ date: string; seconds: number; intensityFactor?: number }>;
  /** Hours the plan allows on the date's weekday, if it says. */
  hoursToday?: number;
}

const sentence = (s: string) => { const t = s.trim().replace(/[.;]+$/, ''); return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : ''; };
const median = (xs: number[]) => { if (!xs.length) return undefined; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** The read of one day. */
export function dayReadOf(i: DayReadInput): DayRead {
  const reasons = i.reasons.map(sentence).filter(Boolean);
  const base = { date: i.date, at: i.at, stance: i.stance, ...(i.band ? { band: i.band } : {}), reasons, ...(i.phase ? { phase: i.phase } : {}) };
  // A planned day is not a suggestion: the bike computer shows the planned ride. A day already ridden needs none.
  if (i.plannedRideToday || i.rodeToday || i.stance === 'rest') return { ...base, session: null };

  const from = addDays(i.date, -DAY_READ.recentDays);
  const recent = i.recentRides.filter((r) => r.date >= from && r.date < i.date && r.seconds > 0);
  const cap = i.hoursToday != null && i.hoursToday > 0 ? i.hoursToday * 60 : Infinity;
  const usual = Math.min(cap, clamp(Math.round(median(recent.map((r) => r.seconds / 60)) ?? DAY_READ.defaultMinutes), DAY_READ.minMinutes, DAY_READ.maxMinutes));
  const progression = i.progression ?? DAY_READ.progression;
  const make = (type: SessionType, minutes: number, reason: string) => ({ ...base, session: { type, minutes: Math.max(1, Math.round(minutes)), progression, reason } });

  if (i.stance === 'easy') {
    return make('recovery', Math.min(cap, clamp(usual * DAY_READ.easyShare, DAY_READ.easyMin, DAY_READ.easyMax)), 'Keep today easy: if you ride, a short recovery spin.');
  }
  if (i.stance === 'lighter') {
    return make('endurance', usual * DAY_READ.lighterShare, 'A lighter day: steady endurance, shorter than usual.');
  }
  // As planned, with nothing planned for a ride.
  if (!recent.length) return make('endurance', Math.min(cap, DAY_READ.defaultMinutes), 'Little recent riding to go on: a steady endurance ride.');
  const hard = (r: { intensityFactor?: number }) => (r.intensityFactor ?? 0) >= DAY_READ.hardIntensity;
  if (i.inPlan) {
    // The plan left today free. An extra ride is kept steady, so it takes nothing from the plan's hard days.
    if (i.qualityTomorrow) return make('endurance', usual * DAY_READ.lighterShare, 'Nothing on your plan today, and a hard session tomorrow: if you ride, keep it steady and short.');
    return make('endurance', usual, 'Nothing on your plan today: if you ride, keep it steady so it takes nothing from the plan\'s hard days.');
  }
  const lastHard = recent.filter(hard).map((r) => r.date).sort().pop();
  const yesterdayHard = recent.some((r) => r.date === addDays(i.date, -1) && hard(r));
  const longEnough = !lastHard || lastHard <= addDays(i.date, -DAY_READ.daysSinceHard);
  if (!yesterdayHard && longEnough) {
    const days = lastHard ? Math.round((Date.parse(i.date) - Date.parse(lastHard)) / 864e5) : undefined;
    return make('sweetspot', Math.min(usual, DAY_READ.qualityMax), `You are ready, and ${days ? `your last hard ride was ${days} days ago` : 'you have had no hard ride in two weeks'}: a sweet-spot session.`);
  }
  return make('endurance', usual, yesterdayHard ? 'Yesterday was hard: steady endurance today.' : 'A hard ride in the last few days: steady endurance today.');
}

/** Today's read put into the kept list: replaced only when what it says has changed, and old days dropped. */
export function withRead(list: DayRead[], read: DayRead, today: string): { list: DayRead[]; changed: boolean } {
  const oldest = addDays(today, -(DAY_READ.keepDays - 1));
  const kept = list.filter((r) => r && typeof r.date === 'string' && r.date >= oldest && r.date <= addDays(today, 1));
  const was = kept.find((r) => r.date === read.date);
  const same = was && JSON.stringify({ ...was, at: '' }) === JSON.stringify({ ...read, at: '' });
  const next = same ? kept : [...kept.filter((r) => r.date !== read.date), read].sort((a, b) => a.date.localeCompare(b.date));
  return { list: next, changed: !same || next.length !== list.length };
}

/** The plan's phase on a date, and where in that phase's run of weeks it falls. */
export function phaseOn(weeks: Array<{ start: string; phase: string }> | undefined, date: string): { phase?: string; progression?: number } {
  if (!weeks?.length) return {};
  const sorted = [...weeks].sort((a, b) => a.start.localeCompare(b.start));
  const i = sorted.findIndex((w) => w.start <= date && date < addDays(w.start, 7));
  if (i < 0) return {};
  const phase = sorted[i].phase;
  let a = i, b = i;
  while (a > 0 && sorted[a - 1].phase === phase) a--;
  while (b < sorted.length - 1 && sorted[b + 1].phase === phase) b++;
  return { phase, progression: b > a ? (i - a) / (b - a) : DAY_READ.progression };
}

export const isQualityFamily = (f: string | undefined) => !!f && QUALITY.has(f);
