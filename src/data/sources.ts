import { db, getSetting, setSetting } from './db';
import type { Ride, Wellness } from '../engine/types';

/**
 * Sources (11 Dec 2026): which one Antogo trusts for each kind of reading.
 *
 * The same night's sleep or the same morning's HRV can reach Antogo from more than one place: straight from the maker
 * (Garmin, with the rider's key; an Apple Watch through Apple Health), through a go-between (Intervals.icu, or another
 * maker's app writing into Apple Health), or from a file. Each is kept apart, as a reading of its own source, in the
 * `readings` table. The day the rest of the app reads (`wellness`) is worked out from them here, one kind at a time:
 *
 * - the rider's choice for that kind, as it stood on that day (a change applies from its day on, so the history before
 *   it stays as it was and nothing is mixed);
 * - or Automatic: the copy straight from the maker before one that passed through a go-between, a file between the two,
 *   and a reading whose source was not recorded last of all (Todd's rule of 2 Dec 2026).
 *
 * HRV is measured two ways: Apple Watch gives SDNN, the others a figure built on RMSSD. The two never share a day's
 * value, a chart or a baseline: only sources of one measure fill the HRV line, and readiness keeps a baseline for each
 * source (engine/readiness reads the `from` mark each day carries).
 */

export type WellKind = 'sleep' | 'restingHr' | 'hrv' | 'respiration' | 'spO2' | 'weight';
export type ReadingKind = 'rides' | WellKind;
export const WELL_KINDS: WellKind[] = ['sleep', 'restingHr', 'hrv', 'respiration', 'spO2', 'weight'];
export const READING_KINDS: ReadingKind[] = ['rides', ...WELL_KINDS];

/** The fields of a day each kind covers. A kind's fields are always taken together, from one source. */
export const KIND_FIELDS: Record<WellKind, Array<keyof Wellness>> = {
  sleep: ['sleepSeconds', 'sleepScore', 'avgSleepingHr'],
  restingHr: ['restingHr'],
  hrv: ['hrv'],
  respiration: ['respiration'],
  spO2: ['spO2'],
  weight: ['weightKg', 'bodyFatPct'],
};
/** Fields no kind covers: each is taken from the best source that has it, by Automatic's order. */
export const OTHER_FIELDS: Array<keyof Wellness> = ['steps', 'vo2max', 'deviceReadiness', 'hrvSdnn'];
const ALL_FIELDS = new Set<string>([...Object.values(KIND_FIELDS).flat(), ...OTHER_FIELDS]);

export const KIND_NAME: Record<ReadingKind, string> = {
  rides: 'Rides and activities', sleep: 'Sleep', restingHr: 'Resting heart rate', hrv: 'HRV', respiration: 'Breathing rate', spO2: 'Blood oxygen', weight: 'Weight',
};
/** What each reading is, for the "i" beside its name. */
export const KIND_HELP: Record<ReadingKind, string> = {
  rides: 'Your rides, runs and other activities. When the same one arrives by two routes, Antogo keeps one record and uses the fuller copy. Where Apple Health holds your rides, you can choose to keep its copy instead of a device\'s own file of the same ride.',
  sleep: 'How long you slept, with a sleep score and your heart rate while asleep where the source gives them. Used for readiness each morning.',
  restingHr: 'Your heart rate at rest, measured overnight or first thing. A rise above your normal can be a sign of fatigue or illness.',
  hrv: 'Heart-rate variability overnight, in milliseconds. Brands measure it in different ways, so numbers from two sources are never mixed on one chart or one baseline.',
  respiration: 'Breaths a minute while you sleep. A rise above your normal can be an early sign of strain or illness.',
  spO2: 'The oxygen in your blood overnight, as a percentage.',
  weight: 'Your weight, with body fat where the source gives it. Used for watts per kilogram.',
};

/** A source's id: 'garmin', 'intervals', 'file', 'unrecorded', or 'health:<writer>' for Apple Health, by the app or device that wrote it. */
export type SourceId = string;
export const UNRECORDED = 'unrecorded';
export const HEALTH = 'health:';
export const isHealth = (id: SourceId | undefined): boolean => !!id && id.startsWith(HEALTH);
export const healthSource = (writer: string): SourceId => `${HEALTH}${writer}`;
/** Apple's own devices, whose readings in Apple Health are the maker's own copy. */
const APPLE_OWN = new Set(['Apple Watch', 'iPhone', 'iPad']);

export function sourceName(id: SourceId): string {
  if (isHealth(id)) return `Apple Health: ${id.slice(HEALTH.length)}`;
  return ({ garmin: 'Garmin', intervals: 'Intervals.icu', file: 'Files', [UNRECORDED]: 'Source not recorded' } as Record<string, string>)[id] ?? id;
}

/** Automatic's order: 3 straight from the maker, 2 a file or a reading typed in, 1 through a go-between, 0 not recorded. */
export function rankOf(id: SourceId): number {
  if (id === 'garmin') return 3;
  if (isHealth(id)) { const w = id.slice(HEALTH.length); return APPLE_OWN.has(w) ? 3 : w === 'Health app' ? 2 : 1; }
  if (id === 'file') return 2;
  if (id === 'intervals') return 1;
  return 0;
}
/** How a source measures HRV: Apple Watch's SDNN, or the others' figure built on RMSSD. */
export const hrvMeasure = (id: SourceId): 'sdnn' | 'rmssd' => (isHealth(id) ? 'sdnn' : 'rmssd');

export interface Reading {
  /** `${date}|${source}` */
  id: string;
  date: string;
  source: SourceId;
  values: Partial<Wellness>;
}

/** The rider's choices, as a list of changes, so each day is worked out by the choice that stood on it. */
export interface SourceChoices {
  changes: Array<{ kind: ReadingKind; to: SourceId | 'auto'; on: string; at: string }>;
}
export const CHOICES = 'readingSources';
const NO_CHOICES: SourceChoices = { changes: [] };

/** The choice that stood for a kind on a day ('auto' before any change). */
export function pickOn(c: SourceChoices | null | undefined, kind: ReadingKind, date: string): SourceId | 'auto' {
  let pick: SourceId | 'auto' = 'auto';
  for (const ch of [...(c?.changes ?? [])].sort((a, b) => a.on.localeCompare(b.on) || a.at.localeCompare(b.at))) if (ch.kind === kind && ch.on <= date) pick = ch.to;
  return pick;
}
export const pickNow = (c: SourceChoices | null | undefined, kind: ReadingKind): SourceId | 'auto' => pickOn(c, kind, '9999-12-31');
/** The days a kind's choice changed, for the marks on its charts. */
export const changeDays = (c: SourceChoices | null | undefined, kind: ReadingKind): string[] => [...new Set((c?.changes ?? []).filter((x) => x.kind === kind).map((x) => x.on))].sort();

const hasKind = (r: Reading, kind: WellKind) => KIND_FIELDS[kind].some((f) => typeof r.values[f] === 'number');

/**
 * Automatic's order of sources for each kind, over all the readings: by rank, then by how many of the last 28 days
 * each holds (so the source the rider is wearing now leads), then by name, so the order never wavers.
 */
export function autoOrder(readings: Reading[], today: string): Record<WellKind, SourceId[]> & { other: SourceId[] } {
  const recent = shift(today, -28);
  const out = {} as Record<WellKind, SourceId[]> & { other: SourceId[] };
  for (const kind of WELL_KINDS) {
    const count = new Map<SourceId, number>();
    for (const r of readings) if (hasKind(r, kind)) count.set(r.source, (count.get(r.source) ?? 0) + (r.date >= recent ? 1 : 0));
    out[kind] = [...count.keys()].sort((a, b) => rankOf(b) - rankOf(a) || count.get(b)! - count.get(a)! || a.localeCompare(b));
  }
  out.other = [...new Set(readings.map((r) => r.source))].sort((a, b) => rankOf(b) - rankOf(a) || a.localeCompare(b));
  return out;
}

export interface ResolveOpts {
  /** Sources left out altogether (Apple Health, for anything an older copy of Antogo reads). */
  exclude?: (id: SourceId) => boolean;
  today?: string;
}

/** The source in use now for a kind: the rider's choice, or Automatic's first. */
export function inUse(kind: WellKind, readings: Reading[], choices: SourceChoices | null | undefined, opts: ResolveOpts = {}): SourceId | undefined {
  const pick = pickNow(choices, kind);
  if (pick !== 'auto') return pick;
  const order = autoOrder(readings.filter((r) => !opts.exclude?.(r.source)), opts.today ?? localDay());
  return order[kind][0];
}

/**
 * One day, worked out from its readings. `order` is Automatic's (autoOrder, over all the readings, not this day's
 * alone, so a day never switches source because another happened to be missing).
 */
export function resolveDay(date: string, day: Reading[], choices: SourceChoices | null | undefined, order: ReturnType<typeof autoOrder>, opts: ResolveOpts = {}): Wellness | undefined {
  const here = day.filter((r) => !opts.exclude?.(r.source));
  if (!here.length) return undefined;
  const by = new Map(here.map((r) => [r.source, r]));
  const out: Wellness = { date };
  const from: Record<string, string> = {};
  // HRV: only the measure of the source in use now fills the line, on every day, so two measures never meet on a
  // chart; a day whose source measured the other way has no HRV until the choice goes back.
  const nowPick = pickNow(choices, 'hrv');
  const first = order.hrv.find((s) => !opts.exclude?.(s));
  const nowMeasure = nowPick !== 'auto' && !opts.exclude?.(nowPick) ? hrvMeasure(nowPick) : first ? hrvMeasure(first) : undefined;
  for (const kind of WELL_KINDS) {
    const pick = pickOn(choices, kind, date);
    const measure = kind === 'hrv' ? nowMeasure : undefined;
    let src: Reading | undefined;
    if (pick !== 'auto') src = by.get(pick);
    else {
      for (const s of order[kind]) {
        if (opts.exclude?.(s) || (measure && hrvMeasure(s) !== measure)) continue;
        const r = by.get(s);
        if (r && hasKind(r, kind)) { src = r; break; }
      }
    }
    if (!src || !hasKind(src, kind) || (measure && hrvMeasure(src.source) !== measure)) continue;
    for (const f of KIND_FIELDS[kind]) { const v = src.values[f]; if (typeof v === 'number') (out as unknown as Record<string, unknown>)[f] = v; }
    from[kind] = src.source;
  }
  for (const f of OTHER_FIELDS) {
    for (const s of order.other) {
      const v = by.get(s)?.values[f];
      if (typeof v === 'number') { (out as unknown as Record<string, unknown>)[f] = v; from[f] = s; break; }
    }
  }
  if (Object.keys(out).length === 1) return undefined;
  out.from = from;
  return out;
}

/** The fields a mark in `from` covers: a kind's fields, or the one field named. */
export const fieldsOfMark = (key: string): Array<keyof Wellness> => (key in KIND_FIELDS ? KIND_FIELDS[key as WellKind] : [key as keyof Wellness]);

/** A day with everything Apple Health supplied taken out (for the coach without the rider's yes). */
export function withoutHealth(w: Wellness): Wellness {
  if (!w.from || !Object.values(w.from).some(isHealth)) return w;
  const out = { ...w } as unknown as Record<string, unknown>;
  const from = { ...w.from };
  for (const [k, s] of Object.entries(w.from)) if (isHealth(s)) { for (const f of fieldsOfMark(k)) delete out[f]; delete from[k]; }
  out.from = from;
  return out as unknown as Wellness;
}

/** A day as an older copy of Antogo may see it: without the marks. */
export function bare(w: Wellness): Wellness {
  const { from: _f, ...rest } = w;
  return rest;
}

/** Only the readings' own fields, as numbers. */
export function cleanValues(v: Partial<Wellness> | Record<string, unknown>): Partial<Wellness> {
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v)) if (ALL_FIELDS.has(k) && typeof x === 'number' && Number.isFinite(x)) out[k] = x;
  return out as Partial<Wellness>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Stored readings

const SEEDED = 'readingsSeeded';
let seeding: Promise<void> | null = null;

/**
 * Once on each device: the readings already stored get their source from what is known, so nothing changes on screen.
 * A device that has only ever had Intervals.icu (no Garmin key, no wellness files, no folder) got every one from there;
 * the measures Garmin supplied in the last fortnight are Garmin's; those brought in from files are the files'. The
 * rest say "source not recorded", the lowest in Automatic.
 */
export function ensureReadings(): Promise<void> {
  if (!seeding) seeding = seed().finally(() => { seeding = null; });
  return seeding;
}
async function seed(): Promise<void> {
  if (await getSetting<boolean>(SEEDED, false)) return;
  const [days, garmin, batches, via, viaNote, garminOn] = await Promise.all([
    db.wellness.toArray(),
    getSetting<{ supplied?: Record<string, string[]> } | null>('garminProgress', null),
    db.imports.toArray(),
    getSetting<string | null>('deviceVia', null),
    getSetting<unknown>('folderWellnessWrote', null),
    getSetting<boolean>('garminSource', false),
  ]);
  const fromFiles = new Map<string, Set<string>>();
  for (const b of batches) for (const w of b.wellness ?? []) { const s = fromFiles.get(w.date) ?? new Set(); w.keys.forEach((k) => s.add(k)); fromFiles.set(w.date, s); }
  const supplied = garmin?.supplied ?? {};
  const onlyIntervals = !garminOn && !Object.keys(supplied).length && !batches.some((b) => b.wellness?.length) && via !== 'folder' && !viaNote && !!(await db.settings.get('intervals'))?.value;
  const rest = onlyIntervals ? 'intervals' : UNRECORDED;
  const out: Reading[] = [];
  for (const w of days) {
    const by = new Map<SourceId, Partial<Wellness>>();
    for (const [k, v] of Object.entries(cleanValues(w as unknown as Record<string, unknown>))) {
      const s = supplied[w.date]?.includes(k) ? 'garmin' : fromFiles.get(w.date)?.has(k) ? 'file' : rest;
      by.set(s, { ...(by.get(s) ?? {}), [k]: v });
    }
    for (const [s, values] of by) out.push({ id: `${w.date}|${s}`, date: w.date, source: s, values });
  }
  await db.transaction('rw', db.readings, db.settings, async () => {
    if (await getSetting<boolean>(SEEDED, false)) return;
    if (out.length) await db.readings.bulkPut(out);
    await setSetting(SEEDED, true);
  });
  // Every day carries its marks from now on.
  await resolveAll();
}

export interface TakeOpts {
  /** What is held for the source already is kept; only what it lacks is added (another device's copy). */
  fill?: boolean;
  /** A day from an older copy of Antogo, whose source is not recorded: a value this device already holds from any source is an echo of its own, not a reading of its own. */
  echo?: boolean;
}

/** Readings from one source: kept as that source's, and the days they touch worked out again. Returns how many days changed on screen. */
export async function takeReadings(source: SourceId, rows: Array<Partial<Wellness> & { date: string }>, opts: TakeOpts = {}): Promise<number> {
  await ensureReadings();
  const dates = [...new Set(rows.filter((r) => r?.date).map((r) => r.date))];
  if (!dates.length) return 0;
  const touched = new Set<string>();
  await db.transaction('rw', db.readings, async () => {
    const have = await db.readings.where('date').anyOf(dates).toArray();
    const mine = new Map(have.filter((r) => r.source === source).map((r) => [r.date, r]));
    const others = new Map<string, Reading[]>();
    for (const r of have) if (r.source !== source) others.set(r.date, [...(others.get(r.date) ?? []), r]);
    const put = new Map<string, Reading>();
    for (const row of rows) {
      if (!row?.date) continue;
      let values = cleanValues(row as unknown as Record<string, unknown>);
      if (opts.echo) values = Object.fromEntries(Object.entries(values).filter(([k, v]) => !(others.get(row.date) ?? []).some((o) => (o.values as Record<string, unknown>)[k] === v))) as Partial<Wellness>;
      if (!Object.keys(values).length) continue;
      const cur = put.get(row.date) ?? mine.get(row.date);
      const next = cur ? (opts.fill ? { ...values, ...cur.values } : { ...cur.values, ...values }) : values;
      if (cur && JSON.stringify(next) === JSON.stringify(cur.values)) continue;
      put.set(row.date, { id: `${row.date}|${source}`, date: row.date, source, values: next });
    }
    if (put.size) { await db.readings.bulkPut([...put.values()]); put.forEach((_, d) => touched.add(d)); }
  });
  return touched.size ? resolveDates([...touched]) : 0;
}

/** Another new device's readings, each kept as its own source's: only what this device lacks is added. */
export async function mergeReadings(list: Reading[]): Promise<number> {
  const by = new Map<SourceId, Array<Partial<Wellness> & { date: string }>>();
  for (const r of list) if (r && typeof r.date === 'string' && typeof r.source === 'string' && r.values) by.set(r.source, [...(by.get(r.source) ?? []), { ...r.values, date: r.date }]);
  let n = 0;
  for (const [s, rows] of by) n += await takeReadings(s, rows, { fill: true });
  return n;
}

/** Take readings away again (undoing a bring-in from files): the given fields of one source on the given days. */
export async function dropReadings(source: SourceId, items: Array<{ date: string; keys: string[] }>): Promise<number> {
  await ensureReadings();
  const touched: string[] = [];
  for (const it of items) {
    const r = await db.readings.get(`${it.date}|${source}`);
    if (!r) continue;
    const values = { ...r.values } as Record<string, unknown>;
    for (const k of it.keys) delete values[k];
    if (Object.keys(values).length) await db.readings.put({ ...r, values: values as Partial<Wellness> });
    else await db.readings.delete(r.id);
    touched.push(it.date);
  }
  return touched.length ? resolveDates(touched) : 0;
}

/** Work some days out again from their readings, and store those that changed. */
export async function resolveDates(dates: string[]): Promise<number> {
  const choices = await getSetting<SourceChoices | null>(CHOICES, null);
  const all = await db.readings.toArray();
  const order = autoOrder(all, localDay());
  const want = new Set(dates);
  const byDay = new Map<string, Reading[]>();
  for (const r of all) if (want.has(r.date)) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const now = new Map((await db.wellness.bulkGet([...want])).filter((w): w is Wellness => !!w).map((w) => [w.date, w]));
  const put: Wellness[] = [];
  const gone: string[] = [];
  for (const d of want) {
    const next = resolveDay(d, byDay.get(d) ?? [], choices, order);
    const cur = now.get(d);
    if (!next) { if (cur && !byDay.get(d)?.length) gone.push(d); continue; }
    if (!cur || JSON.stringify(cur) !== JSON.stringify(next)) put.push(next);
  }
  if (put.length) await db.wellness.bulkPut(put);
  if (gone.length) await db.wellness.bulkDelete(gone);
  return put.length + gone.length;
}

/** Every day worked out again (a choice changed, here or on another device). */
export async function resolveAll(): Promise<number> {
  const dates = new Set([...((await db.readings.orderBy('date').keys()) as string[]), ...((await db.wellness.toCollection().primaryKeys()) as string[])]);
  return resolveDates([...dates]);
}

/**
 * The days as an older copy of Antogo may take them (the folder's `days`, a backup's wellness): worked out without
 * anything from Apple Health, which an older copy would not keep from its coach, and without the marks.
 */
export async function plainDays(): Promise<Wellness[]> {
  await ensureReadings();
  const choices = await getSetting<SourceChoices | null>(CHOICES, null);
  const all = await db.readings.toArray();
  if (!all.length) return (await db.wellness.orderBy('date').toArray()).map((w) => bare(withoutHealth(w)));
  const opts: ResolveOpts = { exclude: isHealth };
  const order = autoOrder(all.filter((r) => !isHealth(r.source)), localDay());
  const byDay = new Map<string, Reading[]>();
  for (const r of all) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  // A choice of an Apple Health source counts as Automatic here: the day still has its other sources' readings.
  const plainChoices: SourceChoices = { changes: (choices?.changes ?? []).map((c) => (isHealth(c.to) ? { ...c, to: 'auto' as const } : c)) };
  return [...byDay.keys()].sort().map((d) => resolveDay(d, byDay.get(d)!, plainChoices, order, opts)).filter((w): w is Wellness => !!w).map(bare);
}

/** The rider chooses a source for a kind of reading, from today on. */
export async function chooseSource(kind: ReadingKind, to: SourceId | 'auto', today = localDay()): Promise<void> {
  const cur = (await getSetting<SourceChoices | null>(CHOICES, null)) ?? NO_CHOICES;
  if (pickNow(cur, kind) === to) return;
  // A second change on the same day replaces the first: the day has one source.
  const changes = cur.changes.filter((c) => !(c.kind === kind && c.on === today));
  if (pickOn({ changes }, kind, today) !== to) changes.push({ kind, to, on: today, at: new Date().toISOString() });
  await setSetting(CHOICES, { changes });
  await setSetting(APPLIED, JSON.stringify(changes));
  if (kind !== 'rides') await resolveAll();
}

const APPLIED = 'readingSourcesApplied';
/** After a round with the rider's other devices: a choice made on another device is applied here. */
export async function applyArrivedChoices(): Promise<boolean> {
  const c = await getSetting<SourceChoices | null>(CHOICES, null);
  const sig = JSON.stringify(c?.changes ?? []);
  const before = await getSetting<string | null>(APPLIED, null);
  if (sig === (before ?? '[]')) return false;
  await setSetting(APPLIED, sig);
  await ensureReadings();
  return (await resolveAll()) > 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// What the Sources page shows

/** Where an activity came from, as a source. */
export function rideSource(r: Pick<Ride, 'via' | 'source' | 'health'>): SourceId {
  if (r.health) return healthSource(r.health);
  if (r.via === 'garmin') return 'garmin';
  if (r.source === 'file') return 'file';
  return 'intervals';
}

export interface SourceRow {
  kind: ReadingKind;
  /** The rider's choice now. */
  pick: SourceId | 'auto';
  /** The source the latest reading came from. */
  using?: SourceId;
  /** Every source that holds this reading for the rider, with how many days (or activities) and the latest. */
  available: Array<{ id: SourceId; count: number; last: string }>;
  /** The days the choice changed. */
  changed: string[];
}

/** One row per kind of reading, from what this device holds. */
export async function sourceRows(): Promise<SourceRow[]> {
  await ensureReadings();
  const [choices, readings, rides, days] = await Promise.all([
    getSetting<SourceChoices | null>(CHOICES, null), db.readings.toArray(), db.rides.toArray(), db.wellness.orderBy('date').reverse().limit(400).toArray(),
  ]);
  const rows: SourceRow[] = [];
  const tally = (pairs: Array<{ id: SourceId; date: string }>) => {
    const m = new Map<SourceId, { id: SourceId; count: number; last: string }>();
    for (const p of pairs) { const e = m.get(p.id) ?? { id: p.id, count: 0, last: '' }; e.count++; if (p.date > e.last) e.last = p.date; m.set(p.id, e); }
    return [...m.values()].sort((a, b) => rankOf(b.id) - rankOf(a.id) || b.count - a.count || a.id.localeCompare(b.id));
  };
  const rideAvail = tally(rides.filter((r) => !r.notTraining).map((r) => ({ id: rideSource(r), date: r.date })));
  const pickRides = pickNow(choices, 'rides');
  const latest = [...rides].filter((r) => !r.notTraining).sort((a, b) => b.date.localeCompare(a.date))[0];
  rows.push({ kind: 'rides', pick: pickRides, using: latest ? rideSource(latest) : undefined, available: rideAvail, changed: changeDays(choices, 'rides') });
  for (const kind of WELL_KINDS) {
    const available = tally(readings.filter((r) => hasKind(r, kind)).map((r) => ({ id: r.source, date: r.date })));
    const using = days.find((w) => w.from?.[kind])?.from?.[kind];
    rows.push({ kind, pick: pickNow(choices, kind), using, available, changed: changeDays(choices, kind) });
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------------

function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function shift(day: string, n: number): string {
  const t = new Date(`${day}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
