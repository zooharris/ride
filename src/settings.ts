/** The rider's settings and pages, kept on this phone. Defaults suit a new rider and are replaced by what they choose. */
import { SMALLEST_PAGE_PX, pageMinPx } from './ui/layout';
import type { Look } from './engine/fields';
import type { RideRemoval } from './folderRides';
import { family, type MetricFamily } from './cycling/engine/metrics';
import { metricsOf } from './engine/figures';

export type Units = 'imperial' | 'metric';
export type Theme = 'night' | 'day' | 'black' | 'red';
/** S a third of the width, M half, L full width, XL full width and tall. FULL is the map filling the page. */
export type Size = 'S' | 'M' | 'L' | 'XL' | 'FULL';

/** How dials and gauges are drawn: plain lines, the live part lit, or a bevelled rim with a shadowed needle. */
export type Finish = 'flat' | 'glow' | 'depth';
export interface Block { id: string; kind: 'field' | 'map' | 'chart' | 'music'; field?: string; look?: Look; size: Size; /** This field's own finish, when it differs from the app's. */ finish?: Finish }
export interface Page { id: string; name: string; blocks: Block[]; /** Kept in the set but skipped while riding. */ hidden?: boolean; /** Fields a change of layout had no place for, kept so that changing back restores them. */ spare?: Block[] }
/** A named set of pages. The one in use is also held in Settings.pages, where every screen reads it. */
export interface Profile { id: string; name: string; pages: Page[]; /** The Apple Watch's pages for this profile (src/watch/pages.ts); the starting set until changed. */ watchPages?: import('./watch/pages').WatchPage[] }
/** A device the rider has added. What it is (`kinds`) and a light's own modes are remembered from when it was last connected, so it can be shown and its sets edited while it is asleep. */
export interface KnownSensor { id: string; name: string; /** The rider's own name for it. */ label?: string; /** Where the rider says it is mounted; the app never guesses. */ place?: 'front' | 'rear'; kinds?: string[]; modes?: Array<{ mode: number; name: string }>; /** False for a light the app cannot tell its mode. */ lightKind?: 'trek' | 'garmin' | 'camera' | 'tail' | 'settings' | 'unit'; /** Whether a mode sent to this light was confirmed (brief of 17 Dec): remembered, so a light that cannot be set is not tried again. */ modeSet?: 'works' | 'fails'; /** A light's Off found by trial (18 Dec): the value it confirmed, the values ruled out, or none left (no Off button). */ off?: { found?: number; ruledOut?: number[]; none?: boolean }; /** How often each mode has been chosen, so the ones used most are offered first while riding. */ used?: Record<string, number> }
/** A light set: the rider's own choice of mode for each light, sent to all of them with one tap. */
export interface LightSet { id: string; name: string; icon: 'day' | 'night' | 'off' | 'own'; modes: Record<string, number> }

export interface Settings {
  /** The rider's numbers; 0 while not known, never a figure that stands in for one (engine/unknown). */
  ftp: number; maxHr: number; weightKg: number;
  /** Set once this phone no longer holds the numbers every new rider was given before 24 Dec 2026. */
  numbersOwn?: boolean;
  /** Threshold heart rate: what the seven heart-rate zones are set from, as in Antogo. */
  lthr: number;
  /** Which figures lead: Antogo's metrics (unless chosen otherwise) or the conventional ones. Cockpit's own choice, never read from Antogo's folder; read it with metricsOf (engine/figures). */
  metrics?: MetricFamily;
  units: Units; theme: Theme; autoPause: boolean;
  /** Auto look: Daylight from sunrise to sunset, Antogo Night after dark. Choosing a look by hand turns it off. */
  autoLook?: boolean;
  /** The rain alert: shown in the alert strip and said once when rain is first expected within fifteen minutes. On unless turned off. */
  rainAlert?: boolean;
  /** Set once the Auto look has been switched on for a rider who had a look before Auto existed (4 Dec). */
  autoLookSet?: boolean;
  /** Wheel circumference in millimetres, for speed from a wheel sensor. */
  wheelMm: number;
  pages: Page[];
  profiles: Profile[];
  /** Which profile's pages are in Settings.pages. */
  profileId: string;
  finish: Finish;
  /** Seconds without a touch before the screen dims on a ride; 0 never. */
  dimAfter: 0 | 15 | 30 | 60;
  /** Whether the screen is kept on for the whole ride. Off lets the iPhone lock itself as usual; the ride still records. */
  keepAwake: boolean;
  /** Battery saver, the rider's own switch (brief of 9 Dec): it never comes on by itself. A stored 'auto', from before
   *  the rider had the say, reads as off (see readSaver). */
  saver: 'off' | 'on';
  /** The brightness the rider set for riding, 0 to 1. Unset leaves the iPhone's own. */
  brightness?: number;
  /** Which device to use for each measure where two send it (board 267): the rider's tap on Sensors. Unset: the first added. */
  sources?: Partial<Record<'hr' | 'power' | 'cadence' | 'speed' | 'radar', string>>;
  /** The fields last chosen, newest first, offered again at the top of the chooser. */
  recent: string[];
  /** When each workout and route was last ridden ("w:<id>", "r:<id>"), for the watch's Ready cards, most recent first. */
  used?: Record<string, number>;
  /** Tones when a vehicle appears behind and when the road clears. */
  radarSound: boolean;
  /** The spoken warning as a vehicle closes ("Car behind, six seconds"). Off unless the rider turns it on. */
  radarVoice?: boolean;
  /** How radar shows: the page warms with the countdown and the fuse, or the page warms and the tones sound, with no fuse. */
  radarLook?: 'fuse' | 'color';
  /** What each Di2 button does, by channel and press ("1.short"); unset ones keep the defaults. */
  di2Jobs?: Record<string, import('./sources/di2').Di2Job>;
  /** What the rider calls each Di2 channel's button ("Left hood"), by channel. */
  di2Names?: Record<number, string>;
  /** Route guidance: spoken words (turns, the start, off and back on the route), tones, and the call before a climb. All on unless turned off. */
  routeVoice?: boolean; routeTones?: boolean; climbAlert?: boolean;
  /** Climbs (5 Dec): which count (all, medium and up, or big only; medium unless chosen), and what happens when one comes: the
   *  drawer over the page in view (the default), the Climb page brought forward and back at the top, or nothing. */
  climbCount?: 'all' | 'medium' | 'big'; climbShow?: 'drawer' | 'page' | 'off';
  /** How long a ride's second-by-second detail is kept on the phone, in months (0: always). A summary is kept for good. */
  detailMonths?: 3 | 12 | 0;
  /** The two swipes have been shown once, on the first ride. */
  swipeHintSeen?: boolean;
  /** Which way is up on the map while riding. */
  mapUp: 'heading' | 'north';
  /** The live ride map tilted toward the road ahead, with buildings standing up (brief of 7 Dec, 1.7). Off unless turned on;
   *  a setup saved before it existed has none, which reads as off. Red night stays flat. */
  map3d?: boolean;
  /** Save each saved ride to Apple Health (brief of 9 Dec, part 4). Off for every rider until they turn it on, which is when
   *  Apple asks for permission. Kept on this phone only: it is not part of the setup backup, as Apple's permission is
   *  given phone by phone. */
  healthSave?: boolean;
  /** The Apple Watch's look (10 Dec): follow the phone (the starting choice), or Day, Night, Black or Red night. */
  watchLook?: import('./watch/look').WatchLookChoice;
  /** The route chosen for the next ride, if any. */
  routeId?: string;
  sensors: KnownSensor[];
  /** The devices in use on the last ride with each profile, by profile id (14 Dec, 6.4): connected at the next ride's start. */
  profileDevices?: Record<string, string[]>;
  lightSets: LightSet[];
  /** How a workout's steps begin on the road, and which gauge the workout page shows. */
  stepStart: 'clock' | 'hard' | 'every';
  workoutGauge: 'bar' | 'dial';
  /** When a loaded workout begins: as the ride starts, or at the rider's first Lap (to ride out of town first). */
  workoutAt?: 'start' | 'lap';
  /** Tones for a workout's steps. */
  workoutSound?: boolean;
  /** The rider's age, set here or read from Antogo when Antogo holds it. */
  age?: number;
  /** Offer a suggestion on Home when nothing is planned for today. */
  suggest?: boolean;
  /** Where the rider's numbers come from: set here by hand, or read from Antogo through the Antogo folder. */
  numbers: 'hand' | 'cycling';
  /** The rider's own numbers, kept while Cycling's are in use, so that "set here" brings them back. */
  hand?: { ftp: number; maxHr: number; lthr?: number; weightKg: number; units: 'imperial' | 'metric' };
  /** The Antogo folder's name once one is chosen, and this copy's name in it ("Cockpit-x7k2"; a copy made before 3 Dec keeps "Ride-x7k2"). */
  folder?: string; deviceId?: string;
  /** What this phone is called in the Antogo app's list of devices; "Antogo Cockpit on iPhone" until the rider names it. */
  deviceName?: string;
  /** The "sent" entries this phone made (workouts it took off the list), kept for good and written in its own device file. */
  sentMine?: Array<{ id: string; at: string; gone?: boolean }>;
  /** The rides this phone's rider deleted on purpose after they reached the folder ("ridesRemoved"), kept for good and written in its own device file. */
  ridesRemovedMine?: RideRemoval[];
  /** Deletions from Antogo the rider chose not to follow here, by their keys, so they are not asked about again. */
  removalsKept?: string[];
  /** Route files already taken from the routes place in the Antogo folder ("name|size"), so one deleted here is not brought back. */
  routesTaken?: string[];
  /** The set last chosen, until a light is changed by itself. */
  lightSet?: string;
  /** Every sound of the ride off at once (the Sound button on the swipe-down menu). */
  soundOff?: boolean;
  /** Lap and Pause as buttons beside the page dots on every ride page (on unless turned off). */
  lapPauseButtons?: boolean;
  /** Each recent ride's highest readings, newest first: what the tops of the instrument scales are set from (5 Dec). */
  scaleRides?: import('./engine/scales').RideBests[];
  /** Whether the rider has been through the first-run questions. */
  welcomed: boolean;
  /** Whether the rider has finished (or skipped) the welcome and setup shown on first open. */
  setupDone: boolean;
  /** Which set of built-in pages these settings have been offered. */
  version: number;
}

/** Raised when new built-in pages arrive, so a rider who already has pages is given the new ones as well. */
const VERSION = 3;

let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const f = (field: string, size: Size, look: Look = 'number'): Block => ({ id: newId(), kind: 'field', field, look, size });
const map = (size: Size): Block => ({ id: newId(), kind: 'map', size });
const chart = (size: Size): Block => ({ id: newId(), kind: 'chart', size });

/** Each conventional field's counterpart among Antogo's metrics. */
const COUNTERPART: Record<string, string> = { np: 'ep', if: 'ei', load: 'el', lapNp: 'lapEp' };
export const ledField = (id: string, lead: MetricFamily): string => (lead === 'effective' ? COUNTERPART[id] ?? id : id);

/** The ready-made pages, written with the conventional fields; TEMPLATES gives them in the family that leads. */
const READY_MADE: Array<{ name: string; hint: string; make: () => Block[] }> = [
  { name: 'Main', hint: 'Power, heart rate, cadence, speed, distance', make: () => [f('p3', 'XL'), f('hr', 'M'), f('cad', 'M'), f('spd', 'M'), f('dist', 'M')] },
  { name: 'Workout', hint: 'Live power, the step\'s time left and average, heart rate, cadence', make: () => [f('p3', 'XL'), f('wkLeft', 'M'), f('wkAvg', 'M'), f('hr', 'M'), f('cad', 'M')] },
  { name: 'Big three', hint: 'Power, heart rate and speed, large', make: () => [f('p3', 'L'), f('hr', 'L'), f('spd', 'L')] },
  { name: 'Ring', hint: 'A glowing ring of zones, five minutes as bars', make: () => [f('p3', 'XL', 'ring'), f('p3', 'L', 'bars'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('np', 'S'), f('if', 'S'), f('dist', 'S')] },
  { name: 'Flight deck', hint: 'Power and heart rate as sliding tapes', make: () => [f('p3', 'XL', 'tape'), f('hr', 'L', 'tape'), f('spd', 'S'), f('cad', 'S'), f('grade', 'S'), f('np', 'S'), f('if', 'S'), f('dist', 'S')] },
  { name: 'Ride chart', hint: 'The ride so far: the road and your power', make: () => [chart('XL'), f('p3', 'L'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('np', 'S'), f('if', 'S'), f('asc', 'S')] },
  { name: 'Instruments', hint: 'Zone dial, speedometer, compass, clock, tilt', make: () => [f('p3', 'M', 'zonedial'), f('spd', 'M', 'speedo'), f('hr', 'M', 'zonedial'), f('grade', 'M', 'tilt'), f('heading', 'M', 'compass'), f('clock', 'M', 'clock')] },
  { name: 'Simple', hint: '3 fields · speed, distance, time', make: () => [f('spd', 'XL', 'fill'), f('dist', 'L'), f('movTime', 'L')] },
  { name: 'Power', hint: 'Dial, heart rate and the key numbers', make: () => [f('p3', 'XL', 'dial'), f('hr', 'M', 'trend'), f('cad', 'M', 'dial'), f('spd', 'M', 'bar'), f('dist', 'M'), f('np', 'S'), f('if', 'S'), f('movTime', 'S')] },
  { name: 'Power, in full', hint: '10 fields', make: () => [f('p3', 'M', 'fill'), f('pctFtp', 'M'), f('pAvg', 'M'), f('np', 'M'), f('if', 'S'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('dist', 'S'), f('movTime', 'S')] },
  { name: 'Map and four', hint: 'Half map · 4 fields', make: () => [map('XL'), f('p3', 'M', 'fill'), f('spd', 'M'), f('hr', 'M'), f('dist', 'M')] },
  { name: 'Map', hint: 'Full map · 3 fields', make: () => [map('FULL'), f('spd', 'S'), f('dist', 'S'), f('movTime', 'S')] },
  { name: 'Map only', hint: 'The map, the whole screen', make: () => [map('FULL')] },
  { name: 'Route', hint: 'Half map · next turn, arrival, what is left', make: () => [map('XL'), f('rtNext', 'M'), f('rtEta', 'M'), f('rtLeft', 'M'), f('rtTimeLeft', 'M'), f('rtAscLeft', 'M'), f('spd', 'M')] },
  { name: 'Climb', hint: 'The climb colored by steepness, with you on it; to the top, gradient now', make: () => [f('climb', 'XL', 'climbpic'), f('clLeft', 'M'), f('clGainLeft', 'M'), f('grade', 'M'), f('rtGrade', 'M'), f('p3', 'S'), f('hr', 'S'), f('clSecs', 'S')] },
  { name: 'Climbing', hint: 'Gradient, height and effort', make: () => [f('grade', 'XL'), f('asc', 'M'), f('vam', 'M'), f('p3', 'M', 'zonebar'), f('hr', 'M'), f('alt', 'M', 'trend'), f('spd', 'M')] },
  { name: 'Laps', hint: 'This lap against the ride', make: () => [f('lapTime', 'L'), f('lapN', 'M'), f('lapP', 'M'), f('lapNp', 'M'), f('lapHr', 'M'), f('lapSpd', 'M'), f('lastLapP', 'M')] },
  { name: 'Weather', hint: 'The wind as you feel it, weather ahead, temperature', make: () => [f('wind', 'XL', 'windpic'), f('wxAhead', 'L'), f('wxTemp', 'M'), f('wxFeels', 'M')] },
  { name: 'Music', hint: 'Apple Music: the song, the controls, the volume · 2 fields', make: () => [{ id: newId(), kind: 'music', size: 'XL' }, f('clock', 'M'), f('movTime', 'M')] },
  { name: 'Heart rate', hint: 'For rides without a power meter', make: () => [f('hr', 'XL', 'dial'), f('spd', 'M', 'bar'), f('cad', 'M'), f('dist', 'M'), f('movTime', 'M'), f('hrAvg', 'S'), f('hrMax', 'S'), f('asc', 'S')] },
];
/**
 * The layouts a new page can start from. Each is only a starting point: every block can be changed. Its power figures are
 * those of the family that leads when the page is made; a page already made never changes with the choice.
 */
export const TEMPLATES: Array<{ name: string; hint: string; make: (lead?: MetricFamily) => Block[] }> = READY_MADE.map((t) => ({
  ...t, make: (lead = family()) => t.make().map((b) => (b.field ? { ...b, field: ledField(b.field, lead) } : b)),
}));
/** A layout is the shape of a page: its places, top to bottom, each a size. Fields are moved into it, in order. */
export interface Layout { id: string; name: string; places: Array<[Block['kind'], Size]> }
const P = (...sizes: Size[]): Layout['places'] => sizes.map((z) => ['field', z]);
export const LAYOUTS: Layout[] = [
  { id: 'hero7', name: 'Hero and seven', places: P('XL', 'L', 'S', 'S', 'S', 'S', 'S', 'S') },
  { id: 'hero6', name: 'Hero and six', places: P('XL', 'S', 'S', 'S', 'S', 'S', 'S') },
  { id: 'hero4', name: 'Hero and four', places: P('XL', 'M', 'M', 'M', 'M') },
  { id: 'hero3', name: 'Hero and three', places: P('XL', 'S', 'S', 'S') },
  { id: 'six', name: 'Six, even', places: P('M', 'M', 'M', 'M', 'M', 'M') },
  { id: 'eight', name: 'Eight, even', places: P('M', 'M', 'M', 'M', 'M', 'M', 'M', 'M') },
  // Ten in rows of two, two, three and three: five rows of two no longer fit the smallest iPhone with the 5 Dec captions.
  { id: 'ten', name: 'Ten', places: P('M', 'M', 'M', 'M', 'S', 'S', 'S', 'S', 'S', 'S') },
  { id: 'three', name: 'Three, large', places: P('XL', 'L', 'L') },
  { id: 'wide2', name: 'Two wide and three', places: P('L', 'L', 'S', 'S', 'S') },
  { id: 'map4', name: 'Half map and four', places: [['map', 'XL'], ...P('M', 'M', 'M', 'M')] },
  { id: 'map3', name: 'Map and three', places: [['map', 'FULL'], ...P('S', 'S', 'S')] },
  { id: 'chart6', name: 'Ride chart and six', places: [['chart', 'XL'], ...P('L', 'S', 'S', 'S', 'S', 'S')] },
];
const shape = (blocks: Block[]) => blocks.map((b) => `${b.kind[0]}${b.size}`).join(' ');
/** The layout a page is in now, if it is one of the named ones. */
export const layoutOf = (page: Page): Layout | undefined => LAYOUTS.find((l) => shape(l.places.map(([kind, size]) => ({ id: '', kind, size }))) === shape(page.blocks));
/** What a change of layout would do to a page's fields: how many are kept, dropped and added. */
export function layoutEffect(page: Page, layout: Layout): { keeps: number; drops: number; adds: number } {
  const have = page.blocks.filter((b) => b.kind === 'field' && b.field !== 'none').length + (page.spare?.length ?? 0);
  const places = layout.places.filter(([k]) => k === 'field').length;
  return { keeps: Math.min(have, places), drops: Math.max(0, page.blocks.filter((b) => b.kind === 'field' && b.field !== 'none').length - places), adds: Math.max(0, places - have) };
}
/** Fields that fill places a page has nothing for, in the order a rider is most likely to want them. */
const FILLERS = ['spd', 'dist', 'movTime', 'hr', 'p3', 'cad', 'pAvg', 'asc', 'np', 'if', 'grade', 'spdAvg', 'hrAvg', 'kcal'];
/**
 * Move a page into a layout. Its fields go into the new places in their present order, each keeping its look where the
 * new place is large enough for it. Places left over are filled (or left empty, for a page being built from scratch);
 * fields with no place are kept aside, and come back if the rider changes to a layout with room.
 */
export function applyLayout(page: Page, layout: Layout, looks: (field: string | undefined, size: Size) => Look[], blank = false, lead: MetricFamily = family()): Page {
  const fields = [...page.blocks.filter((b) => b.kind === 'field' && b.field !== 'none'), ...(page.spare ?? [])];
  const used = new Set(fields.map((b) => b.field));
  const blocks: Block[] = layout.places.map(([kind, size]) => {
    if (kind !== 'field') return page.blocks.find((b) => b.kind === kind) ? { ...page.blocks.find((b) => b.kind === kind)!, size } : { id: newId(), kind, size };
    const from = fields.shift();
    if (from) return { ...from, kind: 'field', size, look: looks(from.field, size).includes(from.look ?? 'number') ? from.look : 'number' };
    if (blank) return { id: newId(), kind: 'field', field: 'none', look: 'number', size };
    const fill = FILLERS.map((id) => ledField(id, lead)).find((id) => !used.has(id)) ?? 'spd';
    used.add(fill);
    return { id: newId(), kind: 'field', field: fill, look: 'number', size };
  });
  return { ...page, blocks, spare: fields.length ? fields : undefined };
}

const tpl = (name: string, lead?: MetricFamily): Page => ({ id: newId(), name, blocks: TEMPLATES.find((t) => t.name === name)!.make(lead) });

export const defaults = (): Settings => ({
  ftp: 0, maxHr: 0, lthr: 0, weightKg: 0, numbersOwn: true, units: 'imperial', theme: 'night', autoLook: true, autoLookSet: true, autoPause: true, wheelMm: 2105,
  pages: starterPages(), profiles: [], profileId: '', finish: 'depth', dimAfter: 0, keepAwake: true, saver: 'off', recent: [], radarSound: true, mapUp: 'heading',
  sensors: [], numbers: 'hand', stepStart: 'clock', workoutGauge: 'bar', lightSets: [{ id: 'day', name: 'Day', icon: 'day', modes: {} }, { id: 'night', name: 'Night', icon: 'night', modes: {} }, { id: 'off', name: 'Off', icon: 'off', modes: {} }], welcomed: false, setupDone: false, version: VERSION,
});
/** The pages a new rider, or a new profile, starts with. */
export const starterPages = (): Page[] => [tpl('Main'), tpl('Map'), tpl('Climb'), tpl('Music')];
/** The ready-made pages "Add a page" offers (board 235), in order; Blank follows them. Older ready-made pages stay on the
 *  profiles that have them, and can be built again from Blank. */
export const ADD_PAGE = ['Main', 'Workout', 'Big three', 'Flight deck', 'Heart rate', 'Laps', 'Map', 'Route', 'Climb', 'Weather', 'Music'];

/**
 * The page builder (boards 238 to 240): for each number of fields, the arrangements offered. An arrangement is its rows,
 * top to bottom: a row of one field is large (XL) or medium (L); a row of two is M, of three S. Rows run from fewer
 * fields to more, as on the boards; only arrangements that fit the smallest iPhone are offered, at most six.
 */
export type Arrangement = Size[][];
export const BUILDER_MAX_FIELDS = 12;
export const BUILDER_MAX_WAYS = 6;
export function arrangements(n: number, top?: 'map' | 'chart'): Arrangement[] {
  const out: Arrangement[] = [];
  const parts = (left: number, min: number, acc: number[]) => {
    if (left === 0) { out.push(...variants(acc)); return; }
    for (let k = min; k <= Math.min(3, left); k++) parts(left - k, k, [...acc, k]);
  };
  // Singles: all medium, or the first large and the rest medium.
  const variants = (rows: number[]): Arrangement[] => {
    const row = (k: number, big: boolean): Size[] => (k === 1 ? [big ? 'XL' : 'L'] : Array(k).fill(k === 2 ? 'M' : 'S'));
    const plain = rows.map((k) => row(k, false));
    if (!rows.includes(1)) return [plain];
    const first = rows.indexOf(1);
    return [rows.map((k, i) => row(k, i === first)), plain];
  };
  parts(n, 1, []);
  const fits = (a: Arrangement) => {
    const blocks: Block[] = [...(top ? [{ id: 't', kind: top, size: 'XL' } as Block] : []), ...a.flat().map((z, i) => ({ id: `${i}`, kind: 'field' as const, field: 'none', size: z }))];
    return pageMinPx(blocks) <= SMALLEST_PAGE_PX;
  };
  // A map or chart on top is large already: no large field under it.
  const ok = out.filter((a) => fits(a) && !(top && a.some((r) => r[0] === 'XL')));
  const seen = new Set<string>();
  return ok.filter((a) => { const k = JSON.stringify(a); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((x, y) => x.length - y.length).slice(0, BUILDER_MAX_WAYS);
}
/** An arrangement as a layout, with the map or chart on top if chosen. */
export const layoutFor = (a: Arrangement, top?: 'map' | 'chart'): Layout => ({ id: `built-${JSON.stringify(a)}-${top ?? ''}`, name: 'Your own', places: [...(top ? [[top, 'XL'] as [Block['kind'], Size]] : []), ...a.flat().map((z) => ['field', z] as [Block['kind'], Size])] });

/** Every set of settings has at least one profile, and the pages in use are that profile's. The rider's existing pages become "Road". */
/** The six fields beneath the workout on the workout page. A page like any other (so its fields are chosen the same way), kept out of the pages swiped through. */
export const WORKOUT_FIELDS = 'workout-fields';
export const workoutFieldsPage = (): Page => ({ id: WORKOUT_FIELDS, name: 'Workout page fields', hidden: true, blocks: WORKOUT_FIELD_IDS.map((x) => f(x, 'M')) });
/** The workout page's fields to start with (board 225), and the six it began with before 5 Dec. */
/** The workout page's fields (board 263, revised 6 Dec): four, in two rows. */
export const WORKOUT_FIELD_IDS = ['hr', 'cad', 'wkTotalLeft', 'spd'];
/** The two the page had before 6 Dec: a rider still on them gets the four. */
export const TWO_WORKOUT_FIELD_IDS = ['hr', 'cad'];
export const OLD_WORKOUT_FIELD_IDS = ['hr', 'cad', 'spd', 'wkAvg', 'dist', 'clock'];

export function withProfiles(s: Settings): Settings {
  let profiles = Array.isArray(s.profiles) ? s.profiles.filter((p) => p && Array.isArray(p.pages) && p.pages.length) : [];
  let profileId = s.profileId;
  if (!profiles.length) { profileId = newId(); profiles = [{ id: profileId, name: 'Road', pages: s.pages }]; }
  if (!profiles.some((p) => p.id === profileId)) profileId = profiles[0].id;
  // The profile in use always mirrors the pages on screen, so a change to a page is a change to its profile.
  profiles = profiles.map((p) => (p.id === profileId ? { ...p, pages: s.pages } : p));
  return { ...s, profiles, profileId };
}
/** Change to another profile: its pages come back exactly as they were left. */
export function switchProfile(s: Settings, id: string): Settings {
  const kept = withProfiles(s);
  const next = kept.profiles.find((p) => p.id === id);
  return next ? { ...kept, profileId: id, pages: next.pages } : kept;
}

const KEY = 'antogoRideSettings';
/**
 * Until 24 Dec 2026 every new rider began with an FTP of 200 W, a maximum heart rate of 180, a threshold of 162 (nine
 * tenths of it) and 75 kg, and was told to leave a number they were not sure of. Where all three of the first still stand
 * together nobody gave them, so they are not known. A rider who changed any of them keeps every number.
 */
function withoutFilledIn(n: { ftp: number; maxHr: number; lthr?: number; weightKg: number }): Partial<Pick<Settings, 'ftp' | 'maxHr' | 'lthr' | 'weightKg'>> {
  if (n.ftp !== 200 || n.maxHr !== 180 || (n.lthr || 162) !== 162) return {};
  return { ftp: 0, maxHr: 0, lthr: 0, ...(n.weightKg === 75 ? { weightKg: 0 } : {}) };
}
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return withProfiles(defaults());
    const s = { ...defaults(), ...(JSON.parse(raw) as Partial<Settings>) };
    if (!Array.isArray(s.pages) || !s.pages.length) s.pages = defaults().pages;
    s.saver = readSaver(s.saver);
    // Riders from before Auto existed are switched to it once (Todd, 4 Dec); a look they choose afterwards is kept.
    if (!(JSON.parse(raw) as Partial<Settings>).autoLookSet) { s.autoLook = true; s.autoLookSet = true; }
    if (!(JSON.parse(raw) as Partial<Settings>).numbersOwn) {
      Object.assign(s, withoutFilledIn(s));
      if (s.hand) s.hand = { ...s.hand, ...withoutFilledIn(s.hand) };
      s.numbersOwn = true;
    }
    if ((JSON.parse(raw) as Partial<Settings>).version !== VERSION) {
      // The rider's own pages are kept exactly as they are; the new looks arrive as extra pages in front of them.
      const have = new Set(s.pages.map((p) => p.name));
      if (((JSON.parse(raw) as Partial<Settings>).version ?? 0) < 2) s.pages = [...['Ring', 'Flight deck', 'Ride chart'].filter((n) => !have.has(n)).map((n) => tpl(n, metricsOf(s))), ...s.pages];
      // The new instrument looks arrive as one extra page at the end.
      if (!s.pages.some((p) => p.name === 'Instruments')) s.pages = [...s.pages, tpl('Instruments')];
      s.version = VERSION;
    }
    return withProfiles(s);
  } catch { return withProfiles(defaults()); }
}
/** The battery saver as stored: on only when the rider turned it on; anything else, the old 'auto' included, is off. */
export const readSaver = (v: unknown): Settings['saver'] => (v === 'on' ? 'on' : 'off');

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* kept for this session only */ }
}

/**
 * The mode suggested for a light in a set, read from the light's own list of modes. Only a suggestion: the rider
 * confirms or changes it. Day: a daytime flash, else the brightest steady mode. Night: a night flash, else a middling
 * or low steady mode. Off: the light's own off.
 */
export function suggestMode(icon: LightSet['icon'], modes: Array<{ mode: number; name: string }>): number | undefined {
  const find = (...tests: RegExp[]) => { for (const t of tests) { const m = modes.find((x) => t.test(x.name)); if (m) return m.mode; } return undefined; };
  if (icon === 'off') return find(/^off$/i);
  // A light that names its modes only by brightness and flashing (17 Dec): Day takes its brightest flash, Night its low one.
  if (icon === 'day') return find(/^day flash$/i, /day.*flash/i, /^high$/i, /solid$/i, /^high flash$/i, /^high/i);
  if (icon === 'night') return find(/^night flash$/i, /night.*flash/i, /^medium/i, /^low$/i, /solid$/i, /^high$/i, /^low flash$/i, /^low/i);
  return undefined;
}
