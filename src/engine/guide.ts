/**
 * Guidance along a route (4 Dec, build 6): getting to the start, joining, each turn, leaving the route and coming back.
 * It works on the phone alone, with no routing service. Before the route is joined, it points the way to the start as
 * the crow flies (with the road directions left to Apple Maps, one tap away); once joined, it calls each turn as it
 * comes, and when the rider leaves the route it points back to the nearest point of it.
 * Pure: the same positions give the same guidance, so it is tested without a phone. Every distance is in GUIDE.
 */
import { bearing, type Ahead, type Climb, type Cue, type Route } from './route';
import { roadName } from './roadName';

export const GUIDE = {
  /** Within this of the route's start, the rider is at the start. */
  atStartM: 40,
  /** Within this of any point of the route, a rider not yet on it joins it there (riding onto it midway is joining it). */
  joinM: 35,
  /** Farther than this from the route, once on it, is off the route; nearer than backM again is back on it. */
  offM: 50, backM: 30,
  /** A turn is called this far ahead, and again at the turn itself. */
  turnSoonM: 200, turnNowM: 35,
  /** A climb is called this far before it begins. */
  climbSoonM: 250,
} as const;

export type Phase = 'toStart' | 'onRoute' | 'off';
export interface GuideState { phase: Phase; /** What has been said, so nothing is said twice. */ said: string[] }
export const startGuide = (): GuideState => ({ phase: 'toStart', said: [] });

/** What the rider should be told now, in words (for the voice) and as a kind (for the tone and the screen). */
export interface Say { key: string; kind: 'start' | 'atStart' | 'joined' | 'turnSoon' | 'turnNow' | 'off' | 'back' | 'climb'; words: string }

/** Where the guidance points: the start (before joining) or the nearest point of the route (off it). */
export interface Pointer { lat: number; lon: number; dist: number; /** Compass bearing from the rider, degrees. */ bearing: number }

export interface GuideNow { state: GuideState; say: Say[]; pointer?: Pointer }

const R = 6371000, rad = Math.PI / 180;
export function metres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const POINT = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (deg: number) => POINT[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** A distance as it is said: "600 feet", "0.4 miles", "300 meters", "1.2 kilometers". */
export function farWords(m: number, imperial: boolean): string {
  if (imperial) { const ft = m * 3.28084; if (ft < 1000) return `${Math.max(50, Math.round(ft / 50) * 50)} feet`; const mi = m / 1609.344; return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} miles`; }
  if (m < 1000) return `${Math.max(50, Math.round(m / 50) * 50)} meters`;
  return `${(m / 1000).toFixed(1)} kilometers`;
}

const TURN_WORD: Record<Cue['kind'], string> = { left: 'turn left', right: 'turn right', 'sharp-left': 'turn sharp left', 'sharp-right': 'turn sharp right', 'slight-left': 'bear left', 'slight-right': 'bear right', 'u-turn': 'make a U-turn', straight: 'go straight on', note: '' };
/** The turn in words, with the file's own wording where it names a road ("Left onto Snickersville Turnpike"). */
export function turnWords(c: Cue): string {
  const t = (c.text ?? '').trim();
  // The file names no street here: the street from the map, where one road clearly carries the route after the turn.
  if (c.mapRoad && c.kind !== 'note' && !roadName(t)) return `${c.kind === 'straight' ? 'continue' : TURN_WORD[c.kind]} onto ${c.mapRoad}`;
  if (t && t.length <= 60 && !/^(left|right|straight|continue|turn)$/i.test(t)) return /\b(left|right|straight|continue|onto|turn|bear|keep|u-turn)\b/i.test(t) ? t : `${TURN_WORD[c.kind]} onto ${t}`;
  return TURN_WORD[c.kind] || 'turn';
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One step of guidance, for one position. `near` is where the rider is on the route (from `nearest`) and `ahead` what
 * lies ahead from there; both are as the hub already works them out.
 */
export function stepGuide(st: GuideState, r: Route, lat: number, lon: number, near: { along: number; off: number }, a: Ahead, imperial: boolean): GuideNow {
  const said = new Set(st.said);
  const say: Say[] = [];
  const once = (s: Say) => { if (!said.has(s.key)) { said.add(s.key); say.push(s); } };
  let phase = st.phase;
  let pointer: Pointer | undefined;

  if (phase === 'toStart') {
    const toStart = metres(lat, lon, r.lat[0], r.lon[0]);
    if (toStart <= GUIDE.atStartM) {
      phase = 'onRoute';
      once({ key: 'atStart', kind: 'atStart', words: 'You are at the start of the route.' });
    } else if (near.off <= GUIDE.joinM) {
      phase = 'onRoute';
      once({ key: 'joined', kind: 'joined', words: near.along < 200 ? 'You are on the route.' : `You have joined the route, ${farWords(near.along, imperial)} in.` });
    } else {
      const b = bearing(lat, lon, r.lat[0], r.lon[0]);
      pointer = { lat: r.lat[0], lon: r.lon[0], dist: toStart, bearing: b };
      once({ key: 'start', kind: 'start', words: `The route starts ${farWords(toStart, imperial)} to the ${compass(b)}.` });
    }
  }

  if (phase === 'onRoute' && near.off > GUIDE.offM) {
    phase = 'off';
    said.delete('back');
    once({ key: `off@${Math.round(near.along / 100)}`, kind: 'off', words: 'Off route.' });
  } else if (phase === 'off' && near.off <= GUIDE.backM) {
    phase = 'onRoute';
    once({ key: `back@${Math.round(near.along / 100)}`, kind: 'back', words: 'Back on route.' });
  }
  if (phase === 'off') {
    // Back to the nearest point of the route, where the rider left it or ahead of there.
    const i = indexNear(r, near.along);
    pointer = { lat: r.lat[i], lon: r.lon[i], dist: near.off, bearing: bearing(lat, lon, r.lat[i], r.lon[i]) };
  }

  if (phase === 'onRoute') {
    const c = a.cue, d = a.cueIn;
    if (c && d != null) {
      if (d <= GUIDE.turnNowM) once({ key: `now@${Math.round(c.at)}`, kind: 'turnNow', words: `${cap(turnWords(c))} now.` });
      else if (d <= GUIDE.turnSoonM) once({ key: `soon@${Math.round(c.at)}`, kind: 'turnSoon', words: `In ${farWords(d, imperial)}, ${turnWords(c)}.` });
    }
    const cl: Climb | undefined = a.climb;
    if (cl && a.climbIn != null && a.climbIn <= GUIDE.climbSoonM && a.climbIn > 0) {
      const len = cl.to - cl.from, pct = Math.round(cl.grade * 10) / 10;
      once({ key: `climb@${Math.round(cl.from)}`, kind: 'climb', words: `Climb ahead: ${farWords(len, imperial)} at ${pct} percent.` });
    }
  }
  return { state: { phase, said: [...said].slice(-200) }, say, pointer };
}

function indexNear(r: Route, along: number): number {
  let lo = 0, hi = r.dist.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (r.dist[m] < along) lo = m + 1; else hi = m; }
  return lo;
}

/** Where the pointer lies against the way the rider is heading: "ahead", "to your left", "behind you". */
export function sideWords(pointerBearing: number, heading?: number): string {
  if (heading == null) return `to the ${compass(pointerBearing)}`;
  const d = ((pointerBearing - heading + 540) % 360) - 180;
  if (Math.abs(d) <= 25) return 'ahead';
  if (Math.abs(d) >= 150) return 'behind you';
  return d < 0 ? (d < -75 ? 'to your left' : 'ahead on your left') : d > 75 ? 'to your right' : 'ahead on your right';
}
