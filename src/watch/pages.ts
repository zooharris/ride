/**
 * The Apple Watch's ride pages (step two, brief of 10 Dec 2026, item 2), kept with each ride profile beside its phone
 * pages. Ready-made pages only, numbers only (plus the workout ring); at most four fields a page and eight pages.
 * Fields come from the phone's own field list (src/engine/fields.ts), with the same names and meanings; the few that
 * cannot be read on a watch are left out of the watch's list (WATCH_LEFT_OUT, with why).
 *
 * The same pure steps serve both ways of choosing (item 3): Cockpit's Watch page on the phone, and press-and-hold on
 * the watch, which sends its choice back as a command; both change the one list kept here, so they stay in step.
 */
import { FIELDS, field, type FieldDef } from '../engine/fields';
import type { Live } from '../engine/recorder';
import { ledField, type Settings } from '../settings';
import { family, type MetricFamily } from '../cycling/engine/metrics';
import { shortCaption } from './captions';

export type WatchPageKind = 'key' | 'four' | 'two' | 'one' | 'workout' | 'turn' | 'map' | 'music';
export interface WatchPage { id: string; kind: WatchPageKind; fields: string[]; hidden?: boolean }

export const WATCH_PAGES = {
  /** At most this many pages (the music page included) and this many fields on a page. */
  maxPages: 8, maxFields: 4,
} as const;

/** Each ready-made page: its name in the phone's list, and how many fields it holds. */
export const WATCH_KINDS: Record<WatchPageKind, { name: string; fields: number; hint: string }> = {
  key: { name: 'Key numbers', fields: 3, hint: 'One large number and two beside it' },
  four: { name: 'Four fields', fields: 4, hint: 'Four numbers' },
  two: { name: 'Two fields', fields: 2, hint: 'Two large numbers' },
  one: { name: 'One huge number', fields: 1, hint: 'One number, as large as the watch allows' },
  workout: { name: 'Workout', fields: 0, hint: 'The step, its countdown ring and the target; shown only while a workout runs' },
  turn: { name: 'Next turn', fields: 0, hint: 'The next turn, how far, the road, and the distance left; shown only on a route' },
  map: { name: 'Route map', fields: 0, hint: 'The route ahead, the road ridden and where you are' },
  music: { name: 'Music', fields: 0, hint: 'The music Cockpit plays on your iPhone; swipe left from the ride pages' },
};
export const WATCH_KIND_ORDER: WatchPageKind[] = ['key', 'four', 'two', 'one', 'workout', 'turn', 'map', 'music'];

/** Fields the watch's list leaves out, and why: each is a picture or a sentence, not a number. */
export const WATCH_LEFT_OUT: Record<string, string> = {
  rtNext: 'the next turn is a picture; the Next turn page shows it',
  climb: 'the climb profile is a picture',
  wxAhead: 'the weather ahead is a sentence, not a number',
};
export const WATCH_FIELDS: FieldDef[] = FIELDS.filter((f) => !(f.id in WATCH_LEFT_OUT));
const watchField = (id: string) => WATCH_FIELDS.some((f) => f.id === id);

/** The starting set for a new rider (boards 2, 3, 4, 9 and 10), who need never open the setup. Its power figure is that of
 *  the family that leads, and follows the choice until the rider changes a page. */
export function startingWatchPages(lead: MetricFamily = family()): WatchPage[] {
  return [
    { id: 'w-key', kind: 'key', fields: ['p3', 'hr', 'spd'] },
    { id: 'w-workout', kind: 'workout', fields: [] },
    { id: 'w-turn', kind: 'turn', fields: [] },
    { id: 'w-map', kind: 'map', fields: [] },
    { id: 'w-four', kind: 'four', fields: [ledField('np', lead), 'hr', 'cad', 'dist'] },
    { id: 'w-music', kind: 'music', fields: [] },
  ];
}

/** A list as it may be used: at most eight pages, each with exactly its kind's fields, every field one the watch can read. */
export function tidyWatchPages(list: WatchPage[] | undefined, lead: MetricFamily = family()): WatchPage[] {
  const src = list && list.length ? list : startingWatchPages(lead);
  const defaults = startingWatchPages(lead);
  return src.slice(0, WATCH_PAGES.maxPages).map((p) => {
    const n = WATCH_KINDS[p.kind]?.fields ?? 0;
    const fill = defaults.find((d) => d.kind === p.kind)?.fields ?? ['p3', 'hr', 'spd', 'dist'];
    const fields = Array.from({ length: n }, (_, i) => (p.fields[i] && watchField(p.fields[i]) ? p.fields[i] : fill[i] ?? 'dist'));
    return { ...p, fields };
  });
}

let counter = 0;
const newPageId = () => `w-${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Adds a ready-made page at the end; refused (the same list back) at eight pages. */
export function addWatchPage(list: WatchPage[], kind: WatchPageKind, id = newPageId()): WatchPage[] {
  if (list.length >= WATCH_PAGES.maxPages) return list;
  return tidyWatchPages([...list, { id, kind, fields: [] }]);
}
export function hideWatchPage(list: WatchPage[], id: string, hidden: boolean): WatchPage[] {
  // The key numbers page can be hidden only while another numbers page shows, so the watch always has numbers.
  const shown = list.filter((p) => !p.hidden && p.id !== id && ['key', 'four', 'two', 'one'].includes(p.kind));
  if (hidden && !shown.length && ['key', 'four', 'two', 'one'].includes(list.find((p) => p.id === id)?.kind ?? '')) return list;
  return list.map((p) => (p.id === id ? { ...p, hidden } : p));
}
export function removeWatchPage(list: WatchPage[], id: string): WatchPage[] {
  const next = list.filter((p) => p.id !== id);
  return next.some((p) => ['key', 'four', 'two', 'one'].includes(p.kind)) ? next : list;
}
export function moveWatchPage(list: WatchPage[], id: string, by: number): WatchPage[] {
  const i = list.findIndex((p) => p.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  const [page] = next.splice(i, 1);
  next.splice(j, 0, page);
  return next;
}
/** One field of one page, from either way of choosing. A field the watch cannot read, or a slot the page lacks, changes nothing. */
export function setWatchField(list: WatchPage[], pageId: string, slot: number, fieldId: string): WatchPage[] {
  if (!watchField(fieldId)) return list;
  return list.map((p) => (p.id === pageId && slot >= 0 && slot < p.fields.length ? { ...p, fields: p.fields.map((f, i) => (i === slot ? fieldId : f)) } : p));
}

/** The pages the watch shows now: not hidden; the workout page only while a workout runs; the next turn only on a route. */
export function watchPagesShown(list: WatchPage[], o: { workout: boolean; route: boolean }): WatchPage[] {
  return list.filter((p) => !p.hidden && (p.kind !== 'workout' || o.workout) && (p.kind !== 'turn' || o.route));
}

/** The fields' readings for the watch, as the phone writes them: name, text and unit, for the fields on its pages. */
export function watchFieldValues(pages: WatchPage[], l: Live, s: Settings): Record<string, [string, string, string, string]> {
  const out: Record<string, [string, string, string, string]> = {};
  for (const p of pages) for (const id of p.fields) {
    if (out[id]) continue;
    const f = field(id), v = f.value(l, s);
    // Name, reading, unit, and the short caption the watch uses where the full one would not fit (captions.ts).
    out[id] = [f.label, v == null || !Number.isFinite(v) ? '–' : f.text(v, s), f.unit(s), shortCaption(f)];
  }
  return out;
}

/** The watch's field list for its chooser (board 11): id and name, in the phone's own order. */
export const watchFieldList = (): Array<[string, string]> => WATCH_FIELDS.map((f) => [f.id, f.label]);
