/**
 * The line under Home's greeting (5 Dec, boards 141 to 146): one short line, steady through the day, never guilt, and
 * never the suggestion tile's words again. In order: Antogo's read of today; Cockpit's own call for rest or easy
 * when Antogo has none; the ride planned today; the forecast;
 * a way back in after a break; your own week of rides; and otherwise a plain hello.
 */
import type { DayRead } from '../link';
import type { Weather } from '../weather';
import { skyOf } from '../weather';

/** Every number the line uses, in one place. */
export const HOME_LINE = {
  /** Longest line, in characters; a longer reason from Antogo gives way to its stance. */
  maxChars: 56,
  /** Days without a ride before the line welcomes you back. */
  breakDays: 5,
  /** Hours ahead the forecast is read for rain or a dry window. */
  lookHours: 8,
  /** The chance of rain in an hour that counts as wet, and below which an hour counts as dry. */
  wetChance: 0.5,
  dryChance: 0.3,
  /** The forecast is used only while it is this fresh, in hours. */
  freshHours: 3,
};

/** Antogo's call for the day, as the line says it. No line names the app it came from (Todd, 9 Dec). */
export const STANCE: Record<string, string> = {
  'as planned': 'Ride as planned today.',
  lighter: 'Go a little lighter today.',
  easy: 'Keep it easy today.',
  rest: 'A rest day is the call today.',
};
/** Cockpit's own call, when its words would run past the line's limit. */
export const COCKPIT_CALL_SHORT = 'Rest, or ride easy today.';

export interface HomeLineInput {
  day: string;
  now: number;
  dayReads: DayRead[];
  /** The ride planned for today and not yet done, by name and minutes. */
  planned?: { name: string; minutes?: number };
  weather?: Weather;
  /** Start times of rides saved on this phone, newest first or in any order. */
  rideStarts: number[];
  /** The reason shown on the suggestion tile, so the line never says it twice. */
  suggestionReason?: string;
  /** Cockpit's own call for rest or easy, when Antogo has no read of today (7 Dec: the Today tile carries no advice). */
  cockpitCall?: string;
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/([^.!?])$/, '$1.');
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} hr${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}` : `${min} min`);
const clockHour = (ms: number) => { const h = new Date(ms).getHours(); return `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`; };
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

function fromAntogo(i: HomeLineInput): string | undefined {
  const read = i.dayReads.find((r) => r.date === i.day);
  if (!read) return undefined;
  const first = read.reasons?.find((r) => r && r.trim());
  if (first) {
    // The reason stands as a sentence of its own: "sleep was short" becomes "Sleep was short.".
    const lead = first.trim().charAt(0).toUpperCase() + first.trim().slice(1);
    const line = clean(lead);
    const same = i.suggestionReason && clean(i.suggestionReason).toLowerCase() === clean(first).toLowerCase();
    if (line.length <= HOME_LINE.maxChars && !same) return line;
  }
  return read.stance ? STANCE[read.stance] : undefined;
}

function fromCockpit(i: HomeLineInput): string | undefined {
  if (!i.cockpitCall) return undefined;
  return i.cockpitCall.length <= HOME_LINE.maxChars ? i.cockpitCall : COCKPIT_CALL_SHORT;
}

function fromForecast(i: HomeLineInput): string | undefined {
  const w = i.weather;
  if (!w || i.now - w.at > HOME_LINE.freshHours * 3600e3) return undefined;
  const ahead = w.hours.filter((h) => h.t > i.now && h.t <= i.now + HOME_LINE.lookHours * 3600e3);
  const k = skyOf(w.now.cond);
  if (k === 'rain' || k === 'storm' || k === 'snow') {
    const dry = ahead.find((h) => h.rain < HOME_LINE.dryChance);
    return dry ? `Dry from ${clockHour(dry.t)}. A window for the ride.` : undefined;
  }
  const wet = ahead.find((h) => h.rain >= HOME_LINE.wetChance);
  return wet ? `Rain likely from ${clockHour(wet.t)}. Ride before then.` : undefined;
}

function fromRides(i: HomeLineInput): string | undefined {
  if (!i.rideStarts.length) return undefined;
  const last = Math.max(...i.rideStarts);
  const d = new Date(i.now);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const week = i.rideStarts.filter((t) => t >= monday && t <= i.now).length;
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (last < startOfToday - (HOME_LINE.breakDays - 1) * 86400e3) return 'Welcome back. An easy spin is a good start.';
  if (week >= 1) return `${WORDS[week] ?? String(week)} ${week === 1 ? 'ride' : 'rides'} so far this week.`;
  return undefined;
}

function fromPlan(i: HomeLineInput): string | undefined {
  if (!i.planned) return undefined;
  const lines = [i.planned.minutes ? `${i.planned.name} planned: ${hm(i.planned.minutes)}.` : '', `${i.planned.name} planned today.`, 'A ride is planned for today.'];
  return lines.find((l) => l && l.length <= HOME_LINE.maxChars);
}

/** The line itself. */
export function homeLine(i: HomeLineInput): string {
  return fromAntogo(i)
    ?? fromCockpit(i)
    ?? fromPlan(i)
    ?? fromForecast(i)
    ?? fromRides(i)
    ?? 'Good to see you.';
}
