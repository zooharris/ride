/**
 * Weather while riding (4 Dec, night): the wind as the rider feels it, and the weather ahead in plain words.
 * Pure: given the kept forecast (and, on a route, the forecast at points ahead on it), it says what the fields show.
 * Every threshold is in WXR.
 */
import type { Weather, WxHour } from '../weather';
import { skyOf } from '../weather';

export const WXR = {
  /** Wind within this many degrees of straight ahead is a headwind; beyond 180 minus it, a tailwind; between, a crosswind. */
  headDeg: 45,
  /** A minute or an hour counts as wet from this chance of rain. */
  wetChance: 0.5,
  /** Rain heavier than these, in millimetres an hour, is called moderate, then heavy. */
  moderateMmH: 2.5, heavyMmH: 7.6,
  /** The alert strip and the voice say so once, when rain is first expected within this many minutes. */
  alertWithinMin: 15,
  /** On a route, the forecast is also asked for at the points the rider should reach in these many minutes. */
  aheadAtMin: [15, 35] as readonly number[],
  /** Below this speed (metres a second) the direction of travel is not trusted; the last one is held. */
  headingMinMs: 1.5,
  /** How far ahead the hourly forecast is searched for later rain or storms (hours). */
  laterHours: 12,
} as const;

export type WindKind = 'head' | 'cross' | 'tail';
export interface WindNow {
  /** Speed and gusts, metres a second. */
  speedMs: number; gustMs?: number;
  /** Where the wind comes from, degrees from north, and the same measured against the way the rider faces (0 = straight ahead, negative = from the left). */
  fromDeg: number; rel?: number;
  kind?: WindKind;
  /** How much of the wind is against the rider, metres a second (negative when it helps). */
  headMs?: number;
}

/** The forecast hour that holds this moment, if the forecast reaches it. */
export function hourAt(w: Weather, t: number): WxHour | undefined {
  return w.hours.find((h) => t >= h.t && t < h.t + 3600e3);
}

/** The wind now, from the hour's forecast where there is one (it is the freshest Apple gives), else the current reading. */
export function windNow(w: Weather | undefined, heading: number | undefined, now = Date.now()): WindNow | undefined {
  if (!w) return undefined;
  const h = hourAt(w, now);
  const speedMs = h?.windMs ?? w.now.windMs, fromDeg = h?.windDeg ?? w.now.windDeg, gustMs = h?.gustMs ?? w.now.gustMs;
  if (heading == null) return { speedMs, gustMs, fromDeg };
  const rel = ((fromDeg - heading + 540) % 360) - 180;
  return { speedMs, gustMs, fromDeg, rel, kind: windKind(rel), headMs: speedMs * Math.cos((rel * Math.PI) / 180) };
}

/** Head, cross or tail, from where the wind comes against the way the rider faces. */
export function windKind(rel: number): WindKind {
  const a = Math.abs(rel);
  return a <= WXR.headDeg ? 'head' : a >= 180 - WXR.headDeg ? 'tail' : 'cross';
}

/** "from the left", "nearly in your face", "behind you". */
export function windSide(rel: number): string {
  const a = Math.abs(rel), side = rel < 0 ? 'left' : 'right';
  if (a <= 20) return 'in your face';
  if (a <= WXR.headDeg) return `ahead, from the ${side}`;
  if (a < 180 - WXR.headDeg) return `from your ${side}`;
  if (a < 160) return `behind, from the ${side}`;
  return 'behind you';
}

export type AheadKind = 'raining' | 'rain' | 'storm' | 'dry' | 'none';
export interface AheadNow {
  kind: AheadKind;
  /** The big line: "Rain in 12 min", "Raining now", "Storms likely this hour", "Dry for the next hour". */
  line: string;
  /** The small line under it. */
  sub: string;
  /** Minutes until rain, when rain is coming. */
  inMin?: number;
}
/** A point ahead on the route, the minutes until the rider should reach it, how far it is, and its forecast. */
export interface Spot { inMin: number; distM: number; w: Weather }

const strength = (mmh?: number) => (mmh == null ? '' : mmh >= WXR.heavyMmH ? 'heavy' : mmh >= WXR.moderateMmH ? 'moderate' : 'light');
const clockWords = (t: number) => { const d = new Date(t); const h = d.getHours() % 12 || 12; return `${h} ${d.getHours() < 12 ? 'am' : 'pm'}`; };
const isStorm = (h: WxHour) => skyOf(h.cond) === 'storm';
const isWet = (cond: string) => { const s = skyOf(cond); return s === 'rain' || s === 'storm' || s === 'snow'; };

/** When rain starts at this place, in minutes from now: from the minute-by-minute forecast where there is one, else the hourly. */
function rainStarts(w: Weather, now: number, within: number): { inMin: number; mmh?: number; fine: boolean } | undefined {
  const mins = w.minutes?.filter((m) => m.t >= now - 60e3);
  if (mins?.length) {
    const i = mins.findIndex((m) => m.chance >= WXR.wetChance && m.mmh > 0);
    if (i >= 0 && i <= within) return { inMin: Math.max(0, Math.round((mins[i].t - now) / 60e3)), mmh: mins[i].mmh, fine: true };
    if (mins.length >= 50) return undefined; // the minute forecast covers the hour and says dry
  }
  const h = w.hours.find((x) => x.t + 3600e3 > now && x.t <= now + within * 60e3 && x.rain >= WXR.wetChance);
  return h ? { inMin: Math.max(0, Math.round((h.t - now) / 60e3)), fine: false } : undefined;
}

/** What the "Weather ahead" field says. Off a route: minutes only. On a route: the road ahead is checked too, and the miles added. */
export function aheadNow(w: Weather | undefined, spots: Spot[], imperial: boolean, now = Date.now()): AheadNow {
  if (!w) return { kind: 'none', line: 'No forecast yet', sub: 'it comes once the phone knows where you are' };
  const mins = w.minutes?.filter((m) => m.t >= now - 60e3) ?? [];
  const wetNow = mins.length ? mins[0].chance >= WXR.wetChance && mins[0].mmh > 0 : isWet(w.now.cond);
  const nextHours = w.hours.filter((h) => h.t + 3600e3 > now && h.t <= now + 3600e3);
  if (nextHours.some(isStorm)) return { kind: 'storm', line: 'Storms likely this hour', sub: 'from the hourly forecast' };
  if (wetNow) {
    const dryAt = mins.length ? mins.findIndex((m) => m.chance < WXR.wetChance || m.mmh <= 0) : -1;
    const sub = dryAt > 0 ? `easing in about ${Math.round((mins[dryAt].t - now) / 60e3)} min` : mins.length ? 'for the next hour' : (() => { const dry = w.hours.find((h) => h.t > now && h.rain < WXR.wetChance); return dry ? `dry from ${clockWords(dry.t)}` : 'all day'; })();
    return { kind: 'raining', line: 'Raining now', sub: `${strength(mins[0]?.mmh) ? `${strength(mins[0]?.mmh)} · ` : ''}${sub}` };
  }
  const here = rainStarts(w, now, 60);
  // On a route: the first point ahead where rain is due by the time the rider gets there.
  let road: { inMin: number; distM: number; mmh?: number } | undefined;
  for (const s of spots) {
    const r = rainStarts(s.w, now, Math.max(60, s.inMin + 5));
    if (r && r.inMin <= s.inMin + 5) { road = { inMin: Math.max(r.inMin, Math.min(s.inMin, 60)), distM: s.distM, mmh: r.mmh }; break; }
  }
  const pick = road && (!here || road.inMin < here.inMin) ? road : here;
  if (pick) {
    const st = strength(pick.mmh);
    const where = pick === road && road ? `on your route, about ${Math.max(1, Math.round(road.distM / (imperial ? 1609.344 : 1000)))} ${imperial ? 'mi' : 'km'} ahead` : 'where you are now';
    const line = here && pick === here && !here.fine ? 'Rain likely this hour' : pick.inMin <= 1 ? 'Rain any minute' : `Rain in ${pick.inMin} min`;
    return { kind: 'rain', line, sub: `${st ? `${st} · ` : ''}${where}`, inMin: pick.inMin };
  }
  const later = w.hours.find((h) => h.t > now + 3600e3 && h.t <= now + WXR.laterHours * 3600e3 && (h.rain >= WXR.wetChance || isStorm(h)));
  return { kind: 'dry', line: 'Dry for the next hour', sub: later ? `${isStorm(later) ? 'storms' : 'rain'} likely after ${clockWords(later.t)}` : `no rain in the next ${WXR.laterHours} hours` };
}

/** Whether the rain alert should be given now: rain first expected within the alert's reach, said once until it passes. */
export function rainAlertDue(a: AheadNow, saidFor: number | undefined, now = Date.now()): boolean {
  if (a.kind !== 'rain' || a.inMin == null || a.inMin > WXR.alertWithinMin) return false;
  return saidFor == null || now - saidFor > 60 * 60e3;
}
