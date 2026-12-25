/**
 * The Apple Watch app, step one (brief of 10 Dec 2026): what the iPhone tells the watch, once a second, while the watch
 * app is installed. One small "frame" of plain numbers and words, worked out here from what the ride screens already
 * show, so the watch draws the same numbers as the phone and never works anything out a second time.
 *
 * The watch keeps its own ride clock, position and heart rate from the first build. Every watch page draws from
 * whichever source is live: the phone's frame while it keeps coming, the watch's own readings when it stops (Waiting for
 * iPhone, board 14). So the later "Watch only" mode adds a recorder on the watch; it does not change this frame.
 *
 * Pure: the same ride at the same moment always gives the same frame. Every number the watch judges by is in WATCH.
 */
import { onlyCadenceChanges } from '../cycling/player/timeline';
import { BY_FEEL } from '../engine/unknown';
import type { Cue } from '../engine/route';
import type { Live } from '../engine/recorder';
import type { WorkoutNow } from '../engine/workoutRun';
import { countdown, fuseShare } from '../engine/radarMoments';
import { clockText } from '../engine/fields';
import { TURN_BAND_M } from '../engine/turnSign';
import type { WatchPageKind } from './pages';
import { HR_ZONE_NAMES, POWER_ZONE_NAMES, ZONE_COLOURS, hrZoneColourIndex } from '../engine/zones';

export const WATCH = {
  /** How often a frame is sent while a ride is on (milliseconds), and while the phone is on Home (the Ready screen). */
  everyMs: 1000, idleEveryMs: 5000,
  /** A turn this close (metres) is shown inside the car-behind takeover (board 12). Farther, the takeover is board 5. */
  turnCloseM: TURN_BAND_M,
  /** Segments in the car-behind bar (boards 5 and 12). */
  carSegments: 8,
  /** The watch waits this long (milliseconds) without a frame during a ride before showing Waiting for iPhone (board 14).
   *  The same number is in the watch app (WatchConfig.waitMs); the test below holds the two together. */
  waitMs: 5000,
  /** The frame's layout. A watch that reads a higher number asks for Cockpit to be updated. */
  version: 1,
} as const;

export type WatchState = 'idle' | 'recording' | 'paused';

export interface WatchFrame {
  v: number;
  /** When it was made (ms since 1970), and its number, so the watch keeps only the newest. */
  at: number; seq: number;
  st: WatchState;
  /** A simulated ride: the watch shows it like a ride, says "Simulated", and nothing is saved anywhere. */
  pr: boolean;
  /** Miles and feet, else kilometres and metres. */
  im: boolean;
  /** Ride time (moving), elapsed time (seconds), distance (metres). */
  rt: number; el: number; d: number;
  /** Speed (metres a second), power (smoothed, watts), heart rate, cadence. */
  sp?: number; pw?: number; hr?: number; cad?: number;
  /** The zone the page's edge is colored by: power's while there is power, else heart rate's. */
  z?: { by: 'power' | 'hr'; n: number; name: string; col: string };
  /** The workout being followed. */
  /** `i` the step's number from 0 and `n` how many steps (board 3: "THRESHOLD · 3 OF 4"); `next` the next step's name and length. */
  wk?: { i: number; n?: number; dur: number; name: string; step: string; low: number; high: number; unit: 'W' | 'bpm'; left: number; totalLeft: number; standing?: 'on' | 'edge' | 'off'; next?: string; held: boolean; done: boolean; /** What a step with no number to ride to asks for: "all out", "best even effort", "zone 5, by feel", "ride by feel". */ say?: string; /** A test's step that holds one set power (watts): said as that number, as on the phone, and judged in low to high. */ set?: number };
  /** The next turn: its kind, how far (metres), the road it leads onto, the words for it; `near` when it is close enough
   *  to be shown inside the car-behind takeover. */
  tn?: { id: number; kind: Cue['kind']; inM: number; road?: string; words: string; near: boolean };
  /** Off the route being followed. */
  off?: boolean;
  /** Vehicles behind: seconds until the first arrives, how many, and how many of the bar's segments are lit. */
  car?: { eta?: number; n: number; lit: number };
  /** The radar is lost: what is behind is not known. Never the same as no `car`. */
  rdl?: boolean;
  /** Laps marked. */
  lap: number;
  /** The ride profile's name, and what Start would ride (board 1): the workout with its shape, and the route. */
  prof?: string;
  rdy?: { wk?: { name: string; mins: number; shape: Array<[number, number]>; /** Today's workout on the calendar, not loaded on the phone yet. */ notLoaded?: boolean }; rt?: { name: string; m: number } };
  /** On a route: metres left, and the time of arriving (minutes past midnight) (board 4). */
  rl?: number; eta?: number;
  /** Lights connected to the phone, and the light set in use (the Remote's Lights button, board 6). */
  lt?: { set?: string };
  /** The zone tables (watts and beats at the top of zones one to six), so the phone's own side can color the edge
   *  when it speaks for the screens (see `nat`). */
  zt?: { pw: number[]; hr: number[] };
  /** The device in use for each measure, so the phone's own side reads the same ones. */
  ids?: { hr?: string; pw?: string; cad?: string; rd?: string };
  /** Made by the phone's own side while Cockpit's screens are asleep (phone locked or in a pocket): the basics are
   *  live; the workout step and the next turn are the last the screens gave, and the watch shows them greyed. */
  nat?: boolean;
  /** The music playing on the phone, added by the phone's own side to every frame (board 7): title, artist, playing, volume 0 to 1. */
  mu?: { t?: string; a?: string; p: boolean; v: number; ok: boolean };
  /** Moving now: ride time counts on only while moving, as the phone's does (auto-pause). */
  mv?: boolean;
  /** The watch's pages now (item 2): shown pages only, each with its fields; and the fields' readings [name, text, unit]. */
  wp?: Array<{ id: string; kind: WatchPageKind; f: string[] }>;
  fv?: Record<string, [string, string, string, string]>;
  /** The watch's whole field list for its chooser (board 11), sent now and then. */
  fl?: Array<[string, string]>;
  /** Where the rider is and faces (degrees), the route's id (its outline is sent once, apart from the frames), and
   *  the point the map points back to: the route when off it, the ride's start with no route (board 9). */
  pos?: [number, number, number | null];
  rid?: string;
  ptr?: [number, number];
  /** How often the phone's screens were paused during this ride, and the longest pause in seconds (Diagnostics). */
  dg?: { n: number; s: number };
  /** The ride just ended (board 16): saved, discarded or a simulated ride, with what it has numbers for. */
  fin?: RideEnd;
  /** The watch's look (item 5 of 10 Dec): the map's look, and whether every screen is red. */
  lk?: { m: 'day' | 'night' | 'black' | 'red'; red: boolean };
}

/** The end of a ride, for the watch's summary (board 16). A number the ride has no data for is left out. */
export interface RideEnd { at: number; how: 'saved' | 'discarded' | 'practice'; im: boolean; rt: number; d?: number; asc?: number; pw?: number; hr?: number; dg?: { n: number; s: number } }

export interface FrameInput {
  now: number; seq: number;
  live: Live;
  practice: boolean;
  imperial: boolean;
  workout?: WorkoutNow;
  workoutBasis?: 'power' | 'hr';
  /** How many steps the workout has. */
  workoutSteps?: number;
  /** The next turn on the route, and its road name where the route names one. */
  turn?: { cue: Cue; inM: number; road?: string; words: string };
  offRoute: boolean;
  /** Vehicles behind, nearest in time first. */
  vehicles: Array<{ eta?: number }>;
  radarLost?: boolean;
  profile?: string;
  ready?: WatchFrame['rdy'];
  lights?: WatchFrame['lt'];
  zones?: WatchFrame['zt'];
  ids?: WatchFrame['ids'];
  pages?: WatchFrame['wp'];
  values?: WatchFrame['fv'];
  fieldList?: WatchFrame['fl'];
  pos?: WatchFrame['pos'];
  routeId?: string;
  pointer?: [number, number];
  diag?: WatchFrame['dg'];
  end?: RideEnd;
  look?: WatchFrame['lk'];
}

const round = (v: number | undefined, k = 1) => (v == null || !Number.isFinite(v) ? undefined : Math.round(v * k) / k);

/** A step's name as the watch has room for it: a long one is said up to its comma ("Town-line sprint, all out"), rather than drawn too small to read or cut. */
const LONGEST_NAME = 24;
export const watchName = (name: string): string => (name.length > LONGEST_NAME && name.includes(',') ? name.split(',')[0] : name);

/** The step's caption: its cadence, where it asks for one, then its name. */
export const stepSaid = (s: { name: string; cadence?: number }): string => (s.cadence ? `${s.cadence} rpm · ${s.name.split(',')[0]}` : watchName(s.name));

export function watchFrame(i: FrameInput): WatchFrame {
  const l = i.live;
  const pw = round(l.p3 ?? l.power), hr = round(l.hr);
  const zByPower = l.pZone != null && pw != null;
  const z = zByPower ? { by: 'power' as const, n: l.pZone!, name: POWER_ZONE_NAMES[l.pZone! - 1] ?? '', col: ZONE_COLOURS.dark[Math.min(6, l.pZone! - 1)] }
    : l.hrZone != null && hr != null ? { by: 'hr' as const, n: l.hrZone, name: HR_ZONE_NAMES[l.hrZone - 1] ?? '', col: ZONE_COLOURS.dark[hrZoneColourIndex(l.hrZone)] }
      : undefined;
  const w = i.workout;
  const first = i.vehicles[0];
  const f: WatchFrame = {
    v: WATCH.version, at: i.now, seq: i.seq, st: l.state, pr: i.practice, im: i.imperial,
    rt: Math.round(l.movSecs), el: Math.round(l.elapsed), d: Math.round(l.dist),
    sp: round(l.spd, 10), pw, hr, cad: round(l.cad), z, lap: l.lapN,
  };
  if (w) {
    f.wk = {
      // Beside a long name the count of steps goes, so the name can be read.
      i: w.step.index, n: stepSaid(w.step).length > LONGEST_NAME ? undefined : i.workoutSteps, dur: Math.round(w.step.seconds), name: w.name, step: stepSaid(w.step), low: Math.round(w.band.low), high: Math.round(w.band.high), unit: i.workoutBasis === 'hr' ? 'bpm' : 'W',
      left: Math.max(0, Math.round(w.left)), totalLeft: Math.max(0, Math.round(w.totalLeft)), standing: w.standing,
      next: w.next ? `${onlyCadenceChanges(w.step, w.next.step) ? `${w.next.step.cadence} rpm` : watchName(w.next.step.name)} · ${clockText(w.next.step.seconds)}` : undefined, held: w.held, done: w.done, ...(w.band.high > 0 ? {} : { say: w.step.step?.allOut ? 'all out' : w.step.step?.letGo ? 'best even effort' : w.band.text && w.band.text !== BY_FEEL ? w.band.text : 'ride by feel' }), ...(w.step.step?.single && i.workoutBasis !== 'hr' && w.band.high > 0 ? { set: Math.round(w.band.mid) } : {}),
    };
  }
  if (i.turn && i.turn.inM >= 0) f.tn = { id: Math.round(i.turn.cue.at), kind: i.turn.cue.kind, inM: Math.round(i.turn.inM), road: i.turn.road, words: i.turn.words, near: i.turn.inM <= WATCH.turnCloseM };
  if (i.offRoute) f.off = true;
  if (l.rtLeft != null) f.rl = Math.round(l.rtLeft);
  if (l.rtEta != null) f.eta = Math.round(l.rtEta);
  if (i.profile) f.prof = i.profile;
  if (i.ready && (i.ready.wk || i.ready.rt)) f.rdy = i.ready;
  if (i.lights) f.lt = i.lights;
  if (i.zones) f.zt = i.zones;
  if (i.ids && Object.values(i.ids).some(Boolean)) f.ids = i.ids;
  if (l.state !== 'idle') f.mv = l.moving;
  if (i.pages) f.wp = i.pages;
  if (i.values) f.fv = i.values;
  if (i.fieldList) f.fl = i.fieldList;
  if (i.pos) f.pos = i.pos;
  if (i.routeId) f.rid = i.routeId;
  if (i.pointer) f.ptr = i.pointer;
  if (i.diag) f.dg = i.diag;
  if (i.end) f.fin = i.end;
  if (i.look) f.lk = i.look;
  if (i.radarLost) f.rdl = true;
  if (i.vehicles.length) f.car = { eta: countdown(first?.eta) ?? (first?.eta != null ? 1 : undefined), n: i.vehicles.length, lit: Math.max(1, Math.ceil(fuseShare(first?.eta) * WATCH.carSegments)) };
  return f;
}

/** What changed enough to be worth sending before the second is up: the ride's state, a car appearing or leaving. */
export function urgent(prev: WatchFrame | undefined, next: WatchFrame): boolean {
  if (!prev) return true;
  return prev.st !== next.st || !!prev.car !== !!next.car || (prev.car?.n ?? 0) < (next.car?.n ?? 0) || prev.rdl !== next.rdl || prev.off !== next.off || prev.lap !== next.lap || prev.wk?.i !== next.wk?.i || prev.lk?.m !== next.lk?.m || prev.lk?.red !== next.lk?.red;
}

/** A workout's shape for the Ready screen (board 1): at most `bars` bars, each [share of the workout's time, share of
 *  threshold], from the workout's own steps. */
export function workoutShape(steps: Array<{ seconds: number; intensity: number }>, bars = 40): Array<[number, number]> {
  const total = steps.reduce((a, s) => a + s.seconds, 0);
  if (!(total > 0)) return [];
  const per = Math.max(1, Math.ceil(steps.length / bars));
  const out: Array<[number, number]> = [];
  for (let i = 0; i < steps.length; i += per) {
    const g = steps.slice(i, i + per), secs = g.reduce((a, s) => a + s.seconds, 0);
    const level = secs > 0 ? g.reduce((a, s) => a + s.intensity * s.seconds, 0) / secs : 0;
    out.push([Math.round((secs / total) * 1000) / 1000, Math.round(level * 100) / 100]);
  }
  return out;
}

/** What the watch's Ready screen shows (board 1; item 9 of 10 Dec): the workout loaded on the phone; with nothing
 *  loaded, the workout on today's calendar (the one Home's Today tile shows), marked as not loaded yet; else nothing. */
export function readyPick<W>(loaded: W | undefined, today: W | undefined): { pick: W; notLoaded: boolean } | undefined {
  if (loaded) return { pick: loaded, notLoaded: false };
  if (today) return { pick: today, notLoaded: true };
  return undefined;
}

/** What the watch's summary shows (board 16), from the ride record: anything the ride has no data for is left out. */
export function rideEnd(r: { summary?: { secs?: number; movSecs?: number; dist?: number; asc?: number; pAvg?: number; hrAvg?: number } }, o: { at: number; how: RideEnd['how']; imperial: boolean; diag?: RideEnd['dg'] }): RideEnd {
  const sm = r.summary ?? {};
  const pos = (v: number | undefined) => (v != null && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined);
  const end: RideEnd = { at: o.at, how: o.how, im: o.imperial, rt: Math.round(sm.movSecs ?? sm.secs ?? 0) };
  const d = pos(sm.dist), asc = pos(sm.asc), pw = pos(sm.pAvg), hr = pos(sm.hrAvg);
  if (d != null) end.d = d;
  if (asc != null) end.asc = asc;
  if (pw != null) end.pw = pw;
  if (hr != null) end.hr = hr;
  if (o.diag) end.dg = o.diag;
  return end;
}

/** Thins a line to at most `max` points, keeping its ends, for sending to the watch. */
export function thin<T>(pts: T[], max: number): T[] {
  if (pts.length <= max) return pts;
  const out: T[] = [];
  const step = (pts.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(pts[Math.round(i * step)]);
  return out;
}

/** Diagnostics (10 Dec): a gap of more than `gapMs` between ticks while a ride runs counts as the screens paused. */
export const DIAG_GAP_MS = 3000;
export function stepDiag(d: { n: number; s: number }, lastTick: number, now: number, riding: boolean): { n: number; s: number } {
  if (!riding || !lastTick || now - lastTick <= DIAG_GAP_MS) return d;
  return { n: d.n + 1, s: Math.max(d.s, Math.round((now - lastTick) / 1000)) };
}
/** The diagnostics in plain words, for the watch's button check and the phone's activity page. */
export function diagWords(d: { n: number; s: number } | undefined): string {
  if (!d) return 'Not measured on this ride';
  if (!d.n) return 'Cockpit\'s screens were never paused during this ride';
  const len = d.s >= 60 ? `${Math.floor(d.s / 60)} min ${d.s % 60} s` : `${d.s} s`;
  return `Cockpit's screens were paused ${d.n} ${d.n === 1 ? 'time' : 'times'} during this ride; the longest pause was ${len}`;
}
