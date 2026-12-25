import { encodeFitActivity } from '../src/export/activityFiles';
import { NOT_ACTIVITY, readActivityFile } from '../src/import/readers';
import type { Page, Route } from '@playwright/test';
import { mapStandIn, rideRoute, type MapLedger } from './mapStandin';

/**
 * A stand-in for Intervals.icu (13 Nov 2026), so journeys run with no real account and no network: every request to
 * intervals.icu is answered here from a made-up rider, and every other request off this machine is refused. Nothing
 * here is shaped on any real rider.
 */

export type RiderKind = 'new' | 'hr' | 'power';

/** A day by the rider's own clock, which is what the service dates activities by (24 Dec 2026; by UTC, "yesterday" was today every evening in New York). */
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return dayOf(d); };

/**
 * When an uploaded ride began and how long it was, read from its own file as the real service reads it (24 Dec 2026).
 * It was the moment of the upload by the machine's clock, in UTC, whatever the page's clock said: a ride ridden at
 * midday came back dated the next day whenever the journeys ran in the evening. Where the browser does not hand over
 * the file, the page's own clock says when.
 */
async function uploaded(page: Page, body: Buffer | null): Promise<{ start: string; moving: number; elapsed: number }> {
  const at = body ? body.indexOf('.FIT', 0, 'latin1') - 8 : -1;
  if (body && at >= 0) {
    const end = body.lastIndexOf('\r\n--', body.length - 5, 'latin1');
    const p = await readActivityFile('ride.fit', new Uint8Array(body.subarray(at, end > at ? end : undefined)));
    if (p && p !== NOT_ACTIVITY) return { start: p.startLocal, moving: Math.round(p.movingS ?? p.elapsedS), elapsed: Math.round(p.elapsedS) };
  }
  const start = await page.evaluate(() => { const d = new Date(Date.now() - 600_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19); });
  return { start, moving: 600, elapsed: 600 };
}

/** A made-up history: `days` back, `perWeek` rides, power or not. */
function activities(days: number, withPower: boolean): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  let n = 0;
  for (let i = days; i >= 1; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const dow = d.getDay();
    if (![0, 2, 4, 6].includes(dow)) continue;
    n++;
    const long = dow === 0;
    const secs = long ? 2.5 * 3600 : dow === 4 ? 3600 : 5400;
    const hard = dow === 4;
    out.push({
      id: `i${1000 + n}`, start_date_local: `${dayOf(d)}T08:00:00`, name: long ? 'Long ride' : hard ? 'Intervals' : 'Endurance', type: 'Ride',
      moving_time: secs, elapsed_time: secs + 300, distance: secs * 8, total_elevation_gain: 400, icu_training_load: long ? 140 : hard ? 85 : 70,
      average_heartrate: hard ? 152 : 132, max_heartrate: hard ? 178 : 158, average_cadence: 88, average_speed: 8,
      // Time in zones (27 Nov 2026, for the Lab): mostly endurance, the interval day with time at threshold and above. A little different each week.
      icu_hr_zone_times: hard ? [600, 1200, 600, 780 + (n % 5) * 30, 420 - (n % 5) * 30] : [secs * 0.2, secs * (0.62 + (n % 4) * 0.02), secs * (0.18 - (n % 4) * 0.02), 0, 0].map(Math.round),
      ...(withPower ? { icu_average_watts: hard ? 215 : 165, icu_weighted_avg_watts: hard ? 238 : 172, icu_ftp: 255, icu_intensity: hard ? 93 : 67, icu_eftp: hard ? 250 + (n % 6) : undefined,
        icu_zone_times: (hard ? [900, 900, 300, 900 + (n % 5) * 40, 480 - (n % 5) * 40, 120, 0] : [secs * 0.15, secs * (0.63 + (n % 4) * 0.02), secs * (0.17 - (n % 4) * 0.02), secs * 0.05, 0, 0, 0].map(Math.round)).map((s, z) => ({ id: `Z${z + 1}`, secs: s })) } : {}),
    });
  }
  // The last two weeks also have a walk and a strength session, so an activity of each kind is on record.
  for (const [back, type, name, secs] of [[3, 'Walk', 'Evening walk', 2700], [5, 'WeightTraining', 'Strength', 2400], [10, 'Walk', 'Lunch walk', 1800]] as const) {
    const d = new Date(); d.setDate(d.getDate() - back);
    out.push({ id: `i${9000 + back}`, start_date_local: `${dayOf(d)}T18:00:00`, name, type, moving_time: secs, elapsed_time: secs + 60, distance: type === 'Walk' ? secs * 1.4 : 0, total_elevation_gain: type === 'Walk' ? 30 : 0, icu_training_load: type === 'Walk' ? 15 : 25, average_heartrate: type === 'Walk' ? 98 : 112, max_heartrate: type === 'Walk' ? 112 : 141, calories: type === 'Walk' ? 210 : 260, average_speed: type === 'Walk' ? 1.4 : 0 });
  }
  return out;
}

function wellness(days: number): Array<Record<string, unknown>> {
  return Array.from({ length: days }, (_, i) => ({ id: day(-days + i + 1), hrv: 55 + ((i * 7) % 11), restingHR: 50 + (i % 4), sleepSecs: 7 * 3600 + (i % 5) * 600, weight: 74 }));
}

interface Rider { athlete: Record<string, unknown>; connections: Record<string, boolean>; activities: Array<Record<string, unknown>>; wellness: Array<Record<string, unknown>>; /** Rides recorded with GPS, through the made-up town of the map stand-in (9 Dec 2026). */ gps?: boolean }

export function rider(kind: Exclude<RiderKind, 'new'>): Rider {
  if (kind === 'hr') {
    return {
      athlete: { id: 'i900001', name: 'Hana Example', icu_weight: 68, icu_resting_hr: 52,
        sportSettings: [{ id: 1, types: ['Ride', 'VirtualRide'], lthr: 162, max_hr: 184 }, { id: 2, types: ['Run'], lthr: 168, max_hr: 184 }],
        icu_garmin_upload_workouts: false, wahoo_upload_workouts: true },
      connections: { wahoo_connected: true },
      activities: activities(90, false), wellness: wellness(90),
    };
  }
  return {
    athlete: { id: 'i900002', name: 'Pat Example', icu_weight: 81, icu_resting_hr: 48,
      sportSettings: [{ id: 1, types: ['Ride', 'VirtualRide'], ftp: 255, lthr: 166, max_hr: 186, power_zones: [55, 75, 90, 105, 120, 150, 999], hr_zones: [134, 149, 156, 166, 170, 175, 186] }],
      icu_garmin_upload_workouts: true, icu_garmin_last_upload: new Date(Date.now() - 3600_000).toISOString(), wahoo_upload_workouts: true, coros_upload_workouts: false },
    connections: { garmin_training_connected: true, garmin_health_connected: true, wahoo_connected: true, coros_connected: true },
    activities: activities(365, true), wellness: wellness(365),
  };
}

/** A made-up recording for an activity: power (when it has power), heart rate, cadence, distance and elevation. */
function streamsOf(a: Record<string, unknown>): Array<{ type: string; data: number[] }> {
  const secs = Math.max(60, Number(a.moving_time ?? 600));
  const t = Array.from({ length: secs }, (_, i) => i);
  const hard = a.name === 'Intervals';
  const base = Number(a.icu_average_watts ?? 0);
  // Easy rides are ridden in 20-minute blocks at different efforts, and differ from one ride to the next, so the rider
  // has steady riding across a range of power, as real riders do.
  const vary = 0.8 + (String(a.id).split('').reduce((x, ch) => x + ch.charCodeAt(0), 0) % 5) * 0.1;
  const level = (i: number) => (hard ? (Math.floor(i / 300) % 2 === 1 ? 1.4 : 0.9) : vary * [0.8, 0.95, 1.1, 0.9][Math.floor(i / 1200) % 4]);
  const watts = base ? t.map((i) => Math.round(base * level(i) + 6 * Math.sin(i / 17))) : null;
  // With power, the heart follows the legs as a real one does (29 Nov 2026): it closes on the rate that power asks for
  // over about a minute, and drifts up a little through a long ride. A flat made-up trace could not show a lagging heart.
  let hr = 100;
  const heart = watts ? watts.map((w, i) => { hr += (95 + w * 0.27 + Math.min(8, i / 900) - hr) / 45; return Math.round(hr); })
    : t.map((i) => Math.round(118 + Math.min(30, i / 90) + (hard && Math.floor(i / 300) % 2 === 1 ? 18 : 0)));
  const out: Array<{ type: string; data: number[] }> = [
    { type: 'time', data: t },
    { type: 'heartrate', data: heart },
    { type: 'cadence', data: t.map((i) => 84 + (i % 7)) },
    { type: 'distance', data: t.map((i) => i * 8) },
    { type: 'altitude', data: t.map((i) => Math.round((100 + 25 * Math.sin(i / 400)) * 10) / 10) },
  ];
  if (watts) out.push({ type: 'watts', data: watts });
  return out;
}
function lapsOf(a: Record<string, unknown>): Array<Record<string, unknown>> {
  const secs = Math.max(60, Number(a.moving_time ?? 600));
  const out: Array<Record<string, unknown>> = [];
  for (let s = 0, n = 1; s < secs; s += 600, n++) out.push({ type: 'WORK', label: `Lap ${n}`, start_time: s, end_time: Math.min(secs, s + 600) });
  return out;
}

/** A FIT file for a walk, made by the app's own writer. */
function walkFile(a: Record<string, unknown>): Uint8Array {
  const secs = Number(a.moving_time ?? 600);
  const t = Array.from({ length: secs }, (_, i) => i);
  return encodeFitActivity({ id: String(a.id), date: String(a.start_date_local).slice(0, 10), startTime: String(a.start_date_local), name: String(a.name), type: 'Walk', sport: 'walk', seconds: secs } as never,
    { time: t, heartrate: t.map((i) => 95 + (i % 20)), distance: t.map((i) => i * 1.4), altitude: t.map((i) => 100 + (i % 50) / 5) });
}

/** What the stand-in has been sent, for checks. */
export interface Ledger { events: Array<Record<string, unknown>>; requests: string[]; /** Activities a journey adds to what the stand-in answers with (an entry that arrives with no detail). */ extra?: Array<Record<string, unknown>>; /** What the map stand-in served, when it was asked for. */ maps?: MapLedger }

/** A made-up history handed in whole, in place of the stand-in's own (22 Dec 2026; Help's pictures use one, shots/season.ts). */
export interface MadeUpHistory {
  activities: Array<Record<string, unknown>>;
  wellness: Array<Record<string, unknown>>;
  streams(a: Record<string, unknown>): Array<{ type: string; data: number[] }> | undefined;
  laps(a: Record<string, unknown>): Array<Record<string, unknown>> | undefined;
  powerCurve: { secs: number[]; watts: number[] };
  lastUpload: string;
}

/** Choices for a journey's stand-in (9 Dec 2026). `gps`: the rides are recorded with GPS. `maps`: the map service answers
 *  (from the made-up town); without it every map request is refused, as with no connection. */
export interface StandInOptions { gps?: boolean; maps?: boolean; /** A ride done this morning too, so Today shows a done ride. */ rideToday?: boolean; /** The rider's year, handed in whole. */ history?: MadeUpHistory;
  /** The account holds rides and nothing about the rider: no FTP, no heart rates, no weight, no zones, and no load on any activity (24 Dec 2026). */ noNumbers?: boolean }

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Answer Intervals.icu from the rider; refuse everything else that leaves this machine. */
/** `shared`: the same Intervals.icu account as another of the rider's devices (its calendar, with Antogo's saved copy). */
export async function standIn(page: Page, kind: RiderKind, shared?: Ledger, opts: StandInOptions = {}): Promise<Ledger> {
  const ledger: Ledger = shared ?? { events: [], requests: [] };
  const r = kind === 'new' ? undefined : { ...rider(kind), gps: !!opts.gps };
  const own = opts.history;
  if (r && own) { r.activities = [...own.activities]; r.wellness = own.wellness; r.athlete.icu_garmin_last_upload = own.lastUpload; }
  if (r && opts.noNumbers) {
    r.athlete = { id: r.athlete.id, name: r.athlete.name, sportSettings: [{ id: 1, types: ['Ride', 'VirtualRide'] }, { id: 2, types: ['Run'] }] };
    for (const a of r.activities) for (const k of Object.keys(a)) if (/^icu_(ftp|eftp|intensity|training_load|zone_times|hr_zone_times)$/.test(k)) delete a[k];
    r.wellness = r.wellness.map(({ id, hrv, sleepSecs }) => ({ id, hrv, sleepSecs }));
  }
  if (r && opts.rideToday) r.activities.push({ ...r.activities.find((a) => a.name === 'Endurance'), id: 'i999', start_date_local: `${day(0)}T07:00:00`, name: 'Morning ride' });
  let nextId = 5000 + ledger.events.length * 100 + Math.floor(Math.random() * 90);
  // Registered first, so matched last: anything not served locally and not Intervals.icu is refused.
  // (The installed app serves its own pages from inside itself, at app://.)
  await page.route((url) => url.protocol !== 'app:' && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname), (route) => route.abort('blockedbyclient'));
  await page.route('https://intervals.icu/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = req.method();
    ledger.requests.push(`${method} ${path}`);
    if (!r) return json(route, { error: 'Unauthorized' }, 401);
    if (/^\/athlete\/[^/]+$/.test(path)) return method === 'GET' ? json(route, r.athlete) : json(route, r.athlete);
    if (/\/connections$/.test(path)) return json(route, { id: r.athlete.id, ...r.connections });
    if (/\/activities$/.test(path) && method === 'POST') {
      // A ride file from the ride player: take it, and keep a summary so the next sync finds it.
      const id = `iUP${nextId++}`;
      const name = url.searchParams.get('name') ?? 'Ride';
      const ride = await uploaded(page, req.postDataBuffer());
      r.activities.push({ id, start_date_local: ride.start, name, type: 'VirtualRide', moving_time: ride.moving, elapsed_time: ride.elapsed, external_id: url.searchParams.get('external_id') });
      ledger.requests.push(`uploaded ${name}`);
      return json(route, { id, activities: [{ id }] });
    }
    if (/\/activities$/.test(path) && method === 'GET') {
      const oldest = url.searchParams.get('oldest') ?? '0000', newest = url.searchParams.get('newest') ?? '9999';
      return json(route, [...r.activities, ...(ledger.extra ?? [])].filter((a) => { const d = String(a.start_date_local).slice(0, 10); return d >= oldest && d <= newest; }));
    }
    if (/\/wellness$/.test(path)) {
      const oldest = url.searchParams.get('oldest') ?? '0000', newest = url.searchParams.get('newest') ?? '9999';
      return json(route, r.wellness.filter((w) => String(w.id) >= oldest && String(w.id) <= newest));
    }
    if (/\/events\/bulk/.test(path)) return json(route, []);
    if (/\/events$/.test(path)) {
      if (method === 'POST') { const body = JSON.parse(req.postData() ?? '{}'); const e = { ...body, id: nextId++ }; ledger.events.push(e); return json(route, e); }
      return json(route, ledger.events.filter((e) => !String(e.name ?? '').startsWith('Antogo backup')));
    }
    const ev = path.match(/\/events\/(\d+)$/);
    if (ev) {
      const id = Number(ev[1]);
      if (method === 'DELETE') { ledger.events = ledger.events.filter((e) => e.id !== id); return json(route, {}); }
      if (method === 'PUT') { const body = JSON.parse(req.postData() ?? '{}'); const i = ledger.events.findIndex((e) => e.id === id); if (i >= 0) ledger.events[i] = { ...ledger.events[i], ...body }; return json(route, ledger.events[i] ?? {}); }
      return json(route, { ...(ledger.events.find((e) => e.id === id) ?? { id }), push_errors: null });
    }
    // An activity's recording (22 Nov 2026): second by second, made up from its summary, with laps every ten minutes.
    const act = (p: string) => r.activities.find((a) => p.includes(`/activity/${String(a.id)}/`));
    // A ride the player uploaded is read from its recording on this machine, as when Intervals.icu can't give its streams.
    if (/streams/.test(path)) {
      const a = act(path);
      if (a && String(a.id).startsWith('iUP')) return json(route, { error: 'not yet processed' }, 404);
      // Stage 0 (22 Nov 2026): two activities come back with no detail, as Garmin's are expected to.
      if (a && (a.name === 'Lunch walk' || a.name === 'Evening walk')) return json(route, []);
      if (a && r.gps && a.type === 'Ride') { const ll = rideRoute(String(a.id), Math.max(60, Number(a.moving_time ?? 600))); return json(route, [...streamsOf(a), { type: 'latlng', data: ll.lat, data2: ll.lng }]); }
      return json(route, a ? own?.streams(a) ?? streamsOf(a) : []);
    }
    if (/\/intervals$/.test(path)) { const a = act(path); return json(route, { icu_intervals: a ? own?.laps(a) ?? lapsOf(a) : [] }); }
    if (/power-curves/.test(path)) return json(route, { list: own ? [own.powerCurve] : [] });
    if (/\/activity\/[^/]+$/.test(path)) return json(route, r.activities.find((a) => path.endsWith(String(a.id))) ?? {});
    // The original file: one activity has one (the evening walk); the rest have none.
    if (/\/file$/.test(path)) {
      const a = act(path);
      if (a?.name === 'Evening walk') return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from(walkFile(a)) });
      return route.fulfill({ status: 404, body: '' });
    }
    if (method !== 'GET') return json(route, {});
    return json(route, []);
  });
  if (opts.maps) ledger.maps = await mapStandIn(page);
  return ledger;
}

/** Problems a rider would see: errors on the page, and requests that tried to leave the machine. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  // Apple's engine reports a request cut short by leaving the page (a reload, a restore) as "… due to access control
  // checks", where Chrome says "Failed to load resource" (let through below). Neither is a fault in the page: a request
  // the stand-in truly refused would fail the journey's own expectations.
  // Apple's engine also reports, now and then, that a size change it was watching will be delivered on the next frame
  // ("ResizeObserver loop completed with undelivered notifications"): a notice about timing, which Chrome keeps to itself.
  page.on('pageerror', (e) => { if (!/due to access control checks\.?$|^ResizeObserver loop completed with undelivered notifications/.test(e.message)) problems.push(`Page error: ${e.message}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_BLOCKED|blockedbyclient|ERR_FAILED/.test(m.text())) problems.push(`Console error: ${m.text()}`); });
  return problems;
}
