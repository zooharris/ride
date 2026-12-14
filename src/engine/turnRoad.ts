/**
 * The street a turn leads onto, from the map data Cockpit already holds (brief of 14 Dec, part 3), for a route whose
 * file names no street at its turns. The road is the one the route itself follows after the turn: points along the
 * route just past the turn are matched against the named roads of the map, and a name is given only when one road
 * clearly carries the route there. Otherwise nothing: a name is never guessed. A name in the route file always wins.
 */
import type { Cue, Route } from './route';
import type { NamedWay, LatLon } from '../watch/roads';
import { roadName } from './roadName';

export const TURN_ROAD = {
  /** The route is looked at from this far past the turn to this far (metres), a point every stepM. */
  fromM: 25, toM: 160, stepM: 15,
  /** A point lies on a road when it is this near the road's line (metres). */
  nearM: 14,
  /** The road must carry at least this share of the points, and no other road as many. */
  share: 0.6,
  /** Names are looked for when the turn is this near (metres), so the first call of it can say the street. */
  lookAheadM: 1500,
  /** How far round the turn the map's names are read (metres). */
  radiusM: 350,
} as const;

const R = 6371000;
/** Metres east and north of `o`. */
const flat = (o: LatLon, p: LatLon): [number, number] => [((p[1] - o[1]) * Math.PI / 180) * R * Math.cos((o[0] * Math.PI) / 180), ((p[0] - o[0]) * Math.PI / 180) * R];
function toLine(p: LatLon, line: LatLon[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = flat(p, line[i]), [bx, by] = flat(p, line[i + 1]);
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  if (line.length === 1) { const [x, y] = flat(p, line[0]); best = Math.hypot(x, y); }
  return best;
}

/** The route's position at a distance along it. */
export function pointAt(r: Route, along: number): LatLon {
  const d = r.dist;
  if (along <= 0) return [r.lat[0], r.lon[0]];
  let i = d.findIndex((x) => x >= along);
  if (i < 0) return [r.lat[r.lat.length - 1], r.lon[r.lon.length - 1]];
  if (i === 0) return [r.lat[0], r.lon[0]];
  const s = d[i] > d[i - 1] ? (along - d[i - 1]) / (d[i] - d[i - 1]) : 0;
  return [r.lat[i - 1] + s * (r.lat[i] - r.lat[i - 1]), r.lon[i - 1] + s * (r.lon[i] - r.lon[i - 1])];
}

/** The road the route follows after a turn, by the map's names; undefined when no one road clearly carries it. */
export function roadAfterTurn(r: Route, cue: Cue, names: NamedWay[]): string | undefined {
  const pts: LatLon[] = [];
  for (let m = TURN_ROAD.fromM; m <= TURN_ROAD.toM && cue.at + m <= r.length; m += TURN_ROAD.stepM) pts.push(pointAt(r, cue.at + m));
  if (pts.length < 3) return undefined;
  const hits = new Map<string, number>();
  for (const p of pts) {
    const on = new Set<string>();
    for (const w of names) if (!on.has(w.n) && toLine(p, w.p) <= TURN_ROAD.nearM) on.add(w.n);
    for (const n of on) hits.set(n, (hits.get(n) ?? 0) + 1);
  }
  const ranked = [...hits.entries()].sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  if (!first || first[1] < pts.length * TURN_ROAD.share) return undefined;
  if (second && second[1] >= first[1]) return undefined;
  return first[0];
}

/** The street a turn leads onto: the route file's own, else the map's, else none. */
export const cueRoad = (c: Cue): string | undefined => roadName(c.text) ?? c.mapRoad;
