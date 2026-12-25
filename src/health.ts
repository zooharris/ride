/**
 * Apple Health in Antogo (11 Dec 2026, brief sections 3 and 6), the pages' side. The iPhone and iPad app's own side
 * (ios/App/App/SceneDelegate.swift, AntogoHealth) does the asking; this side decides what is kept and how.
 *
 * Reading: off for everyone until the rider turns it on. Apple's prompt appears only then, and asks to read only what
 * Antogo uses. Apple never says whether a rider allowed a reading, so Antogo never says "you declined": it says what
 * it found, and where a reading is missing, how to check. It reads when Antogo opens and on "Fetch now", only the days
 * since the last read (and the two before, for a night's sleep that arrives late). A locked phone cannot be read; that
 * is said plainly. Each reading keeps the name of the app or device that wrote it, as its source (data/sources).
 *
 * One ride, one record: a workout Antogo Cockpit wrote (it carries the ride's file name in the folder) is the folder's
 * ride; one Antogo's own player wrote is the player's; any other is matched by when it happened and how long it lasted,
 * never by name, and a match adds only what the activity here lacks. A workout that is new is brought in as a file
 * Antogo makes from it, through the same door as "Add files"; it is marked as read from Apple Health, so it never
 * leaves this device in anything an older copy of Antogo reads (the folder's rides, a backup's activities).
 *
 * Saving: off for everyone until the rider turns it on; then each session ridden in Antogo's player is written once,
 * when it is saved, marked as Cockpit marks its rides so no app counts it twice. Never a discarded or simulated one.
 */
import { db, getSetting, setSetting, riderProfile } from './data/db';
import { healthSource, takeReadings } from './data/sources';
import type { Ride, Wellness } from './engine/types';
import type { Recording } from './player/types';
import { appHealth } from './shell';
import { encodeFitActivity, type ActivityStreams } from './export/activityFiles';
import { sameActivity } from './import/same';
import { looksFilled, withoutFill } from './data/healthFill';
import { HEALTH_REMOVED, HEALTH_REMOVED_APPLIED, removedAt } from './data/healthRemoved';
import { dropRideHere } from './data/marks';

export type HealthAllowed = 'allowed' | 'denied' | 'notAsked' | 'unavailable';
export interface HealthStanding { available: boolean; read: 'notAsked' | 'asked'; save: HealthAllowed }
/** One day's readings from one writer, in Antogo's own fields (sleepSeconds, restingHr, hrv, respiration, spO2, weightKg, bodyFatPct). */
export interface HealthDay { date: string; writer: string; values: Record<string, number> }
export interface HealthWorkoutSummary {
  uuid: string; start: number; end: number; seconds: number;
  /** 'cycling', 'running', 'walking', 'hiking', 'strength', 'yoga', 'flexibility' or 'other'. */
  kind: string; indoor?: boolean; distanceM?: number; energyKcal?: number; avgHr?: number;
  writer: string;
  /** Antogo's marks, where Antogo Cockpit or Antogo's player wrote it. */
  file?: string; rideId?: string; recordedBy?: string;
}
export interface HealthReadReply { locked?: boolean; days: HealthDay[]; workouts: HealthWorkoutSummary[] }
/** A workout's recording, times in ms since 1970. */
export interface HealthWorkoutDetail {
  found: boolean;
  hr?: Array<[number, number]>; power?: Array<[number, number]>; cadence?: Array<[number, number]>; speed?: Array<[number, number]>;
  route?: Array<[number, number, number, number | null]>; pauses?: Array<[number, number]>;
}
/** What the iPhone's own side offers. */
export interface HealthPort {
  healthState(): Promise<HealthStanding>;
  healthAllowRead(): Promise<{ asked: boolean; available?: boolean }>;
  healthRead(o: { from: number; to: number }): Promise<HealthReadReply>;
  healthWorkout(o: { uuid: string }): Promise<HealthWorkoutDetail>;
  healthAllowSave(): Promise<{ allowed: HealthAllowed }>;
  healthSave(o: { ride: string }): Promise<{ saved: boolean; already?: boolean; uuid?: string; why?: string }>;
}

/** The two switches and what reading has done: this device's own (Apple allows Health phone by phone). */
export const HEALTH_READ = 'healthRead';
export const HEALTH_SAVE = 'healthSave';
export const HEALTH_PROGRESS = 'healthProgress';
export interface HealthProgress {
  /** The last read, and the last day it covered. */
  last?: string; lastDay?: string;
  /** The last read found the phone locked. */
  locked?: string;
  /** Workouts dealt with, by Apple's id. */
  seen: string[];
  added: number; matched: number;
  /** Activities filled in from Apple Health before each kept a mark of it have been given theirs (24 Dec 2026). */
  fillsMarked?: boolean;
}
const NO_PROGRESS: HealthProgress = { seen: [], added: 0, matched: 0 };
/** How far back the first read goes. */
export const FIRST_READ_DAYS = 730;
/** What Antogo's player writes as "AntogoRecordedBy"; Antogo Cockpit writes "Antogo Cockpit". */
export const RECORDED_BY = 'Antogo';

/** Whether this copy of Antogo can reach Apple Health at all (the iPhone and iPad app). */
export const healthHere = (port: HealthPort | undefined = appHealth()): boolean => !!port;
export const healthProgress = async (): Promise<HealthProgress> => ({ ...NO_PROGRESS, ...((await getSetting<HealthProgress | null>(HEALTH_PROGRESS, null)) ?? {}) });

export const HEALTH_WORDS = {
  unavailable: 'Apple Health is not available on this device.',
  noApp: 'Apple Health is in the iPhone and iPad app.',
  locked: 'Nothing new came from Apple Health because the iPhone was locked: Apple keeps Health closed while it is. Unlock it and open Antogo, or press Fetch now.',
  missing: 'Not seeing a reading you expect? Apple does not tell apps which readings you allowed. On the iPhone, open Settings, then Health (under Apps on recent versions of iOS), then Data Access & Devices, then Antogo, and turn on the readings you want Antogo to read.',
  saveDenied: 'Apple Health did not allow it. To allow it later: on the iPhone, open Settings, then Health (under Apps on recent versions of iOS), then Data Access & Devices, then Antogo, and turn on Workouts. Then turn this on again.',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// Reading

/** The rider turned "Read from Apple Health" on: Apple's prompt (the first time only), then the first read. */
export async function turnReadOn(port: HealthPort | undefined = appHealth()): Promise<{ on: boolean; said?: string }> {
  if (!port) return { on: false, said: HEALTH_WORDS.noApp };
  try {
    const r = await port.healthAllowRead();
    if (r.available === false) return { on: false, said: HEALTH_WORDS.unavailable };
  } catch { return { on: false, said: HEALTH_WORDS.unavailable }; }
  await applyHealthRemoval();   // one made on another device, not yet carried out here, comes before what is read now
  await setSetting(HEALTH_READ, true);
  void readHealth(port).catch(() => undefined);
  return { on: true };
}
/** Off: reading stops. What was read stays, and can be taken away (removeHealthReadings). */
export async function turnReadOff(): Promise<void> { await setSetting(HEALTH_READ, false); }

const dayOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const localIso = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${dayOf(ms)}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const back = (day: string, n: number) => { const t = new Date(`${day}T12:00:00`); t.setDate(t.getDate() - n); return t.getTime(); };

/** A writer's name as Antogo shows it: Apple's own devices by kind, never by the name the rider gave theirs. */
export function writerName(w: string | undefined): string {
  const s = (w ?? '').trim();
  if (!s) return 'Health app';
  if (/apple watch/i.test(s)) return 'Apple Watch';
  return s.slice(0, 40);
}

let reading: Promise<HealthReadResult> | null = null;
export interface HealthReadResult { ran: boolean; locked?: boolean; days: number; added: number; matched: number; error?: string }
/** One read: the days since the last, and the workouts among them. One at a time; a second call joins the one under way. */
export function readHealth(port: HealthPort | undefined = appHealth(), now = Date.now()): Promise<HealthReadResult> {
  if (!reading) reading = read(port, now).finally(() => { reading = null; });
  return reading;
}
async function read(port: HealthPort | undefined, now: number): Promise<HealthReadResult> {
  await applyHealthRemoval();
  if (!port || !(await getSetting<boolean>(HEALTH_READ, false))) return { ran: false, days: 0, added: 0, matched: 0 };
  await markOldFills();
  const prog = await healthProgress();
  const from = prog.lastDay ? back(prog.lastDay, 2) : back(dayOf(now), FIRST_READ_DAYS);
  let reply: HealthReadReply;
  try { reply = await port.healthRead({ from, to: now }); }
  catch (e) { return { ran: true, days: 0, added: 0, matched: 0, error: (e as Error)?.message || 'Apple Health could not be read.' }; }
  if (reply.locked && !reply.days?.length && !reply.workouts?.length) {
    await setSetting(HEALTH_PROGRESS, { ...prog, locked: new Date(now).toISOString() });
    return { ran: true, locked: true, days: 0, added: 0, matched: 0 };
  }
  const days = await takeHealthDays(reply.days ?? []);
  const w = await takeWorkouts(reply.workouts ?? [], port, prog);
  const next: HealthProgress = { ...prog, seen: w.seen, added: prog.added + w.added, matched: prog.matched + w.matched, fillsMarked: true, last: new Date(now).toISOString(), lastDay: dayOf(now), locked: undefined };
  await setSetting(HEALTH_PROGRESS, next);
  return { ran: true, days, added: w.added, matched: w.matched };
}

/**
 * Once on a device that matched workouts before 24 Dec 2026: an average heart rate that can only have come from the
 * match is marked as Apple Health's, so the coach's gate and the rider's removal see it. Whether or not reading is on.
 */
export async function markOldFills(): Promise<number> {
  const prog = await healthProgress();
  if (prog.fillsMarked) return 0;
  let n = 0;
  if (prog.matched > 0) for (const r of await db.rides.filter(looksFilled).toArray()) { await db.rides.update(r.id, { healthFill: { averageHr: r.averageHr } }); n++; }
  if (prog.last || prog.matched) await setSetting(HEALTH_PROGRESS, { ...prog, fillsMarked: true });
  return n;
}

/** The days' readings, each kept as its writer's. */
export async function takeHealthDays(days: HealthDay[]): Promise<number> {
  const by = new Map<string, Array<Partial<Wellness> & { date: string }>>();
  for (const d of days) {
    if (!d || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !d.values) continue;
    const w = writerName(d.writer);
    by.set(w, [...(by.get(w) ?? []), { ...(d.values as Partial<Wellness>), date: d.date }]);
  }
  let n = 0;
  for (const [w, rows] of by) n += await takeReadings(healthSource(w), rows);
  return n;
}

/** What Antogo calls a workout's kind, or undefined for one it does not keep. */
export function kindOf(w: Pick<HealthWorkoutSummary, 'kind' | 'indoor'>): Pick<Ride, 'sport' | 'type'> | undefined {
  switch (w.kind) {
    case 'cycling': return { sport: 'ride', type: w.indoor ? 'VirtualRide' : 'Ride' };
    case 'running': return { sport: 'run', type: w.indoor ? 'VirtualRun' : 'Run' };
    case 'walking': return { sport: 'walk', type: 'Walk' };
    case 'hiking': return { sport: 'walk', type: 'Hike' };
    case 'strength': return { sport: 'strength', type: 'WeightTraining' };
    case 'yoga': return { sport: 'mobility', type: 'Yoga' };
    case 'flexibility': return { sport: 'mobility', type: 'Workout' };
    default: return undefined;
  }
}

/** A workout as the duplicate rule sees it. */
const likeRide = (w: HealthWorkoutSummary, k: Pick<Ride, 'sport'>) => ({ sport: k.sport, startTime: localIso(w.start), startUtc: new Date(w.start).toISOString(), seconds: Math.round(w.seconds), elapsedSeconds: Math.round((w.end - w.start) / 1000), distanceM: w.distanceM });

/** Whether a workout is one Antogo already has by another route: Cockpit's (the folder brings it) or the player's own. */
export function antogoMade(w: HealthWorkoutSummary): boolean {
  return w.recordedBy === RECORDED_BY || (!!w.recordedBy && /^Antogo/.test(w.recordedBy)) || !!w.file;
}

async function takeWorkouts(list: HealthWorkoutSummary[], port: HealthPort, prog: HealthProgress): Promise<{ seen: string[]; added: number; matched: number }> {
  const seen = new Set(prog.seen);
  let added = 0, matched = 0;
  const profile = (await riderProfile()) ?? undefined;
  for (const w of list) {
    if (!w?.uuid || seen.has(w.uuid)) continue;
    const k = kindOf(w);
    if (!k || antogoMade(w) || !(w.end > w.start)) { seen.add(w.uuid); continue; }
    // Matched by when it happened and how long it lasted, never by name: the activity here is the fuller record.
    const like = likeRide(w, k);
    const day = like.startTime.slice(0, 10);
    const near = await db.rides.where('date').between(dayOf(back(day, 1)), dayOf(back(day, -1)), true, true).toArray();
    const twin = near.find((r) => sameActivity(r, like));
    if (twin) {
      const patch: Partial<Ride> = {};
      if (twin.calories == null && w.energyKcal) patch.calories = Math.round(w.energyKcal);
      if (twin.averageHr == null && w.avgHr) patch.averageHr = Math.round(w.avgHr);
      if (Object.keys(patch).length) await db.rides.update(twin.id, { ...patch, healthFill: { ...twin.healthFill, ...(patch as Ride['healthFill']) } });
      seen.add(w.uuid); matched++; continue;
    }
    let detail: HealthWorkoutDetail;
    try { detail = await port.healthWorkout({ uuid: w.uuid }); } catch { continue; }       // tried again at the next read
    const bytes = fitFromHealth(w, detail);
    if (!bytes) { seen.add(w.uuid); continue; }
    const r = await bringIn(bytes, writerName(w.writer), profile);
    if (r === 'already') matched++; else if (r) added++;
    seen.add(w.uuid);
  }
  return { seen: [...seen].slice(-5000), added, matched };
}

/** A file made from a Health workout, brought in as "Add files" brings one, and marked as read from Apple Health. */
export async function bringIn(bytes: Uint8Array, writer: string, profile?: import('./engine/types').Profile, fromFolder = false): Promise<Ride | 'already' | undefined> {
  const { readActivityFile, NOT_ACTIVITY } = await import('./import/readers');
  const { addActivity, pairAdded } = await import('./import/importer');
  const parsed = await readActivityFile('health.fit', bytes);
  if (!parsed || parsed === NOT_ACTIVITY) return undefined;
  const out = await addActivity(parsed, bytes, profile, { fromFolder, fromHealth: true });
  if (out === 'already') return out;
  await db.rides.update(out.id, { health: writer, device: writer });
  await db.files.update(out.id, { health: writer });
  await pairAdded([out.id]).catch(() => undefined);
  return { ...out, health: writer, device: writer };
}

/** The value at each second from samples [ms, value], each held up to `hold` seconds. */
function perSecond(start: number, n: number, pts: Array<[number, number]> | undefined, hold: number): number[] | undefined {
  if (!pts?.length) return undefined;
  const out: number[] = new Array(n).fill(NaN);
  const s = [...pts].filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = start + i * 1000;
    while (j + 1 < s.length && s[j + 1][0] <= t) j++;
    if (s[j][0] <= t && t - s[j][0] <= hold * 1000) out[i] = s[j][1];
  }
  return out.some((v) => Number.isFinite(v)) ? out : undefined;
}

/** A FIT file made from a Health workout: its totals, and a point a second from what Health recorded. */
export function fitFromHealth(w: HealthWorkoutSummary, d: HealthWorkoutDetail): Uint8Array | undefined {
  const k = kindOf(w);
  if (!k) return undefined;
  const n = Math.max(1, Math.min(24 * 3600, Math.round((w.end - w.start) / 1000)));
  const time = Array.from({ length: n }, (_, i) => i);
  const route = (d.route ?? []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]));
  const lat = perSecond(w.start, n, route.map((p) => [p[0], p[1]]), 10);
  const lng = perSecond(w.start, n, route.map((p) => [p[0], p[2]]), 10);
  const altitude = perSecond(w.start, n, route.filter((p) => p[3] != null).map((p) => [p[0], p[3]!]), 10);
  const velocity = perSecond(w.start, n, d.speed, 10);
  const s: ActivityStreams = { time, heartrate: perSecond(w.start, n, d.hr, 15), watts: perSecond(w.start, n, d.power, 5), cadence: perSecond(w.start, n, d.cadence, 10), velocity, lat, lng, altitude };
  if (velocity) {
    let dist = 0;
    s.distance = velocity.map((v) => { if (Number.isFinite(v)) dist += v; return dist; });
    if (w.distanceM && dist > 0) { const f = w.distanceM / dist; s.distance = s.distance.map((x) => x * f); }
  }
  const paused = (d.pauses ?? []).reduce((a, [x, y]) => a + Math.max(0, y - x), 0) / 1000;
  const r = {
    id: `health-${w.uuid}`, date: dayOf(w.start), startTime: localIso(w.start), startUtc: new Date(w.start).toISOString(), name: '', ...k,
    seconds: Math.round(w.seconds || n - paused), movingSeconds: Math.round(w.seconds || n - paused), elapsedSeconds: n,
    distanceM: w.distanceM, calories: w.energyKcal != null ? Math.round(w.energyKcal) : undefined, averageHr: w.avgHr != null ? Math.round(w.avgHr) : undefined,
  } as Ride;
  return encodeFitActivity(r, s);
}

/**
 * Everything read from Apple Health taken away (the rider's choice): the readings, the activities read from it and the
 * figures filled into other activities, here at once and on the rider's other devices as each next opens. Reading is
 * turned off, so the next opening does not read it all again. Returns how many of each went from this device.
 */
export async function removeHealthReadings(): Promise<{ days: number; activities: number }> {
  if (reading) await reading.catch(() => undefined);
  await setSetting(HEALTH_REMOVED, { at: new Date().toISOString() });
  return (await applyHealthRemoval()) ?? { days: 0, activities: 0 };
}

/** A removal made here or on another of the rider's devices, carried out on this one, once. */
export async function applyHealthRemoval(): Promise<{ days: number; activities: number } | undefined> {
  const at = await removedAt();
  if (!at || ((await getSetting<string | null>(HEALTH_REMOVED_APPLIED, null)) ?? '') >= at) return undefined;
  await setSetting(HEALTH_READ, false);
  const { CHOICES, dropReadings, isHealth, resolveAll } = await import('./data/sources');
  // A choice of Apple Health as a reading's source would leave the reading blank: the choice before it stands again.
  const choices = await getSetting<import('./data/sources').SourceChoices | null>(CHOICES, null);
  const left = (choices?.changes ?? []).filter((c) => !(isHealth(c.to) && c.at <= at));
  const unchosen = left.length !== (choices?.changes ?? []).length;
  if (unchosen) await setSetting(CHOICES, { changes: left });
  const rs = await db.readings.filter((r) => isHealth(r.source)).toArray();
  const bySource = new Map<string, Array<{ date: string; keys: string[] }>>();
  for (const r of rs) bySource.set(r.source, [...(bySource.get(r.source) ?? []), { date: r.date, keys: Object.keys(r.values) }]);
  for (const [s, items] of bySource) await dropReadings(s, items);
  if (unchosen) await resolveAll();
  const rides = await db.rides.filter((r) => !!r.health).toArray();
  for (const r of rides) await dropRideHere(r.id);
  await markOldFills();
  for (const r of await db.rides.filter((x) => !!x.healthFill).toArray()) { await db.rides.put(withoutFill(r)); await db.reads.delete(r.id); }
  await setSetting(HEALTH_PROGRESS, { ...NO_PROGRESS, fillsMarked: true });
  // What came through the folder is forgotten too, so the same workout read again later is taken in again.
  await setSetting('folderHealth', null);
  await setSetting(HEALTH_REMOVED_APPLIED, at);
  return { days: new Set(rs.map((r) => r.date)).size, activities: rides.length };
}

// ---------------------------------------------------------------------------------------------------------------------
// Saving sessions ridden in Antogo's player

/** The rider turned "Save to Apple Health" on: Apple's prompt (the first time only), asking to write only. */
export async function turnSaveOn(port: HealthPort | undefined = appHealth()): Promise<{ on: boolean; said?: string }> {
  if (!port) return { on: false, said: HEALTH_WORDS.noApp };
  let allowed: HealthAllowed;
  try { allowed = (await port.healthAllowSave()).allowed; } catch { allowed = 'unavailable'; }
  if (allowed !== 'allowed') return { on: false, said: allowed === 'unavailable' ? HEALTH_WORDS.unavailable : HEALTH_WORDS.saveDenied };
  await setSetting(HEALTH_SAVE, true);
  return { on: true };
}
export async function turnSaveOff(): Promise<void> { await setSetting(HEALTH_SAVE, false); }

/** One session as the iPhone's side writes it. Times in ms since 1970. */
export interface HealthSession {
  id: string; start: number; end: number; kind: 'cycling'; indoor: true; distanceM: number; energyKcal?: number;
  hr: Array<[number, number]>; power: Array<[number, number]>; cadence: Array<[number, number]>; speed: Array<[number, number]>;
  pauses: Array<[number, number]>; recordedBy: typeof RECORDED_BY;
}

/** Whether a session is to be written now: saved, not discarded, not simulated, not written before. */
export function sessionDue(r: Recording | undefined, on: boolean): boolean {
  if (!r || !on || r.simulated || r.health?.ok) return false;
  if (r.status !== 'saved' && r.status !== 'uploaded' && r.status !== 'finished') return false;
  if (!r.localId && !r.activityId) return false;
  const n = r.samples?.length ?? 0;
  return n > 1 && r.samples[n - 1].t > 0;
}

const fin = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
/** The session in Health's shape: start and end, pauses, and heart rate, power, cadence and speed where recorded. */
export function healthSession(r: Recording): HealthSession {
  const at = (t: number) => r.startMs + t * 1000;
  const s = r.samples;
  const end = at(s[s.length - 1].t);
  const every = (pick: (x: Recording['samples'][number]) => number | undefined, gap: number, scale = 1): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    let last = -Infinity;
    for (const x of s) { const v = pick(x); if (fin(v) && v > 0 && x.t - last >= gap) { out.push([at(x.t), Math.round(v * scale * 10) / 10]); last = x.t; } }
    return out;
  };
  const pauses: Array<[number, number]> = [];
  let pausedAt: number | undefined;
  for (const e of r.events) {
    if (e.type === 'pause' && pausedAt == null) pausedAt = e.t;
    else if (e.type === 'resume' && pausedAt != null) { if (e.t - pausedAt >= 5) pauses.push([at(pausedAt), at(e.t)]); pausedAt = undefined; }
  }
  // Work in kilojoules is taken as the food energy spent in kilocalories, by long custom (as Cockpit does).
  const kj = s.reduce((a, x, i) => a + (fin(x.w) && i > 0 ? x.w * Math.max(0, Math.min(5, x.t - s[i - 1].t)) : 0), 0) / 1000;
  return {
    id: r.id, start: r.startMs, end, kind: 'cycling', indoor: true, distanceM: Math.round(r.distanceM || 0), ...(kj > 0 ? { energyKcal: Math.round(kj) } : {}),
    hr: every((x) => x.hr, 5), power: every((x) => x.w, 1), cadence: every((x) => x.cad, 5), speed: every((x) => x.spd, 5, 1 / 3.6),
    pauses, recordedBy: RECORDED_BY,
  };
}

const busy = new Set<string>();
/** A session was saved (or the rider asked to try again): written to Health once, if it is due. */
export async function saveSession(id: string, port: HealthPort | undefined = appHealth()): Promise<'saved' | 'failed' | 'skipped'> {
  if (!port || busy.has(id)) return 'skipped';
  busy.add(id);
  try {
    const r = await db.recordings.get(id);
    if (!sessionDue(r, await getSetting<boolean>(HEALTH_SAVE, false))) return 'skipped';
    let mark: NonNullable<Recording['health']>;
    try {
      const out = await port.healthSave({ ride: JSON.stringify(healthSession(r!)) });
      mark = out.saved ? { ok: true, at: Date.now() } : { ok: false, at: Date.now(), why: out.why ?? 'not saved' };
    } catch (e) { mark = { ok: false, at: Date.now(), why: (e as Error)?.message || 'not saved' }; }
    await db.recordings.update(id, { health: mark });
    return mark.ok ? 'saved' : 'failed';
  } finally { busy.delete(id); }
}
