import type { Profile } from './types';
import { breathZones } from './zones';

/**
 * Every set of breathing thresholds and breathing zones the rider has had, dated (22 Dec 2026). FTP and threshold
 * heart rate have had a history since November; the breathing numbers lived only in the profile, so when a copy
 * without them won, nothing on any device said what they had been. Now each set is kept when it comes into use, or
 * is about to be replaced, and any of them can be put back. Entries are only ever added.
 */
export const BREATH_LOG = 'breathThresholdHistory';
export const BREATH_KEYS = ['vt1Ve', 'vt2Ve', 'breathSetOn', 'breathZoneMode', 'breathZonePcts', 'breathZoneTops'] as const;
export type BreathSet = Pick<Profile, typeof BREATH_KEYS[number]>;
/** How a set came into use. 'start': it was in use when this list began, or came from another device before the list did. */
export type BreathSource = 'settings' | 'test' | 'rides' | 'coach' | 'back' | 'start' | 'practice';
export interface BreathEntry { /** The day and the numbers: the same change heard of on two devices is one entry. */ id: string; day: string; source: BreathSource; at: string; set: BreathSet }
export interface BreathLog { entries: BreathEntry[] }

const full = (v: unknown) => v != null && v !== 0 && !(Array.isArray(v) && !v.length);
/** The breathing numbers of a profile that are there; undefined when it has neither a threshold nor a table. */
export function breathSetOf(p: Partial<Profile> | undefined | null): BreathSet | undefined {
  if (!p || !(['vt1Ve', 'vt2Ve', 'breathZonePcts', 'breathZoneTops'] as const).some((k) => full(p[k]))) return undefined;
  return Object.fromEntries(BREATH_KEYS.filter((k) => full(p[k])).map((k) => [k, p[k]])) as BreathSet;
}
/** The numbers themselves, whatever day they were set. */
const sig = (s: BreathSet | undefined): string => (s ? JSON.stringify(BREATH_KEYS.filter((k) => k !== 'breathSetOn').map((k) => s[k] ?? null)) : '');
export const sameBreath = (a: BreathSet | undefined, b: BreathSet | undefined): boolean => sig(a) === sig(b);

const order = (a: BreathEntry, b: BreathEntry) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);
export function withBreath(log: BreathLog | undefined, set: BreathSet, o: { day: string; source: BreathSource; at: string }): BreathLog {
  const id = `${o.day}|${sig(set)}`;
  const entries = log?.entries ?? [];
  return entries.some((e) => e.id === id) ? { entries } : { entries: [...entries, { id, day: o.day, source: o.source, at: o.at, set }].sort(order) };
}
/** Whether the list already holds these numbers, on any day. */
export const holds = (log: BreathLog | undefined, set: BreathSet): boolean => (log?.entries ?? []).some((e) => sameBreath(e.set, set));

/** A change from one set to another: what is being replaced is kept first (if the list has not got it), then what replaces it. */
export function noteBreathChange(log: BreathLog | undefined, before: BreathSet | undefined, after: BreathSet | undefined, o: { day: string; source: BreathSource; now: string }): BreathLog {
  let out: BreathLog = { entries: log?.entries ?? [] };
  if (sameBreath(before, after)) return out;
  // Dated before the change, so the list reads in order.
  if (before && !holds(out, before)) out = withBreath(out, before, { day: before.breathSetOn ?? o.day, source: 'start', at: earlier(before.breathSetOn, o.now) });
  if (after && (o.source !== 'start' || !holds(out, after))) out = withBreath(out, after, { day: o.source === 'start' ? after.breathSetOn ?? o.day : o.day, source: o.source, at: o.now });
  return out;
}
const earlier = (day: string | undefined, now: string): string => { const t = day ? `${day}T00:00:00.000Z` : ''; return t && t < now ? t : new Date(Date.parse(now) - 1).toISOString(); };

/** Two devices' lists made one: every entry of both. */
export function mergeBreathLogs(a: BreathLog | undefined, b: BreathLog | undefined): BreathLog {
  const by = new Map<string, BreathEntry>();
  for (const e of [...(a?.entries ?? []), ...(b?.entries ?? [])]) { const cur = by.get(e.id); if (!cur || e.at < cur.at) by.set(e.id, e); }
  return { entries: [...by.values()].sort(order) };
}
export const sameLog = (a: BreathLog | undefined, b: BreathLog | undefined): boolean => JSON.stringify([...(a?.entries ?? [])].sort(order)) === JSON.stringify([...(b?.entries ?? [])].sort(order));

/** The list as the rider reads it: newest first, a set that only repeats the one after it left out. */
export function breathNewest(log: BreathLog | undefined): BreathEntry[] {
  const s = [...(log?.entries ?? [])].sort((a, b) => a.day.localeCompare(b.day) || order(a, b));
  return s.filter((e, i) => i === 0 || !sameBreath(s[i - 1].set, e.set)).reverse();
}
export function breathSourceWords(s: BreathSource): string {
  switch (s) {
    case 'test': return 'from your test';
    case 'practice': return 'from a practice ride';
    case 'rides': return 'from your rides with the breathing sensor';
    case 'coach': return 'suggested by your coach';
    case 'back': return 'put back from this list';
    case 'settings': return 'set in Settings';
    default: return 'in use before this list began';
  }
}
/** Where the threshold in use came from, by the latest entry that holds it. */
export function breathEntryFor(log: BreathLog | undefined, which: 'vt1Ve' | 'vt2Ve', value: number | undefined): BreathEntry | undefined {
  if (value == null) return undefined;
  const l = breathNewest(log).filter((e) => e.set[which] === value);
  return l.find((e) => e.source !== 'back' && e.source !== 'start') ?? l[0];
}
/** The zone tops a set gives, in liters a minute; undefined when it holds no second threshold and no table in liters. */
export function breathTops(s: Partial<Profile> | undefined): number[] | undefined {
  const z = s ? breathZones(s) : undefined;
  return z ? z.slice(0, 4).map((x) => x.high) : s?.breathZoneMode === 'abs' && full(s.breathZoneTops) ? s.breathZoneTops : undefined;
}
