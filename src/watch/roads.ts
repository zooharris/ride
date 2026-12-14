/**
 * The roads round the rider for the watch's route map (board 9; made legible 10 Dec, late night). They come from the same map data Cockpit's own map uses
 * (OpenFreeMap's tiles of OpenStreetMap data, credited in Cockpit's notices), read here as plain lines: the roads and
 * paths within a short distance of the rider, thinned, so the watch draws them as a line drawing, not a street map.
 */
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

export const ROADS = {
  /** The tiles' zoom, and how far round the rider roads are kept (metres). */
  zoom: 14, radiusM: 3000,
  /** New roads are fetched once the rider is this far from where they were last fetched (metres). */
  refetchM: 600,
  /** Points closer than this to the one before are dropped (metres), and at most this many points are sent. */
  minStepM: 8, maxPoints: 7000,
  /** The kinds of way drawn: roads of every size, tracks and paths (a trail is often what a rider rides). */
  classes: ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'path'],
  /** OpenFreeMap's description of its tiles, which names where they are. */
  tileJson: 'https://tiles.openfreemap.org/planet',
} as const;

/**
 * The watch draws roads by their importance (brief of 10 Dec, late night): 0 main roads (motorway, trunk, primary),
 * 1 connecting roads (secondary, tertiary, and slip roads), 2 residential streets, 3 driveways, parking aisles and
 * service roads, 4 trails and bike paths. Footways, sidewalks and steps are left out: they are not ridden, and they are
 * most of the tangle in a suburb. Each kind is sent only as far out as the watch's widest view that draws it.
 */
export type RoadKind = 0 | 1 | 2 | 3 | 4;
export const KIND_NAMES = ['main', 'connecting', 'residential', 'service', 'trail'] as const;
/** How far from the rider each kind is sent (metres): the Far view (about 2 miles across) draws only main and
 *  connecting roads; residential streets and trails from Middle (about 0.6 mile); service roads only at Near. */
export const KIND_RADIUS_M: Record<RoadKind, number> = { 0: 3000, 1: 3000, 2: 1300, 3: 450, 4: 1300 };
/** Points closer than this are dropped, by kind (metres): the long roads seen from far need fewer points. */
export const KIND_STEP_M: Record<RoadKind, number> = { 0: 25, 1: 20, 2: 11, 3: 8, 4: 11 };
/** Names are sent for main and connecting roads, for residential streets near the rider (for the Near view), and for
 *  trails and bike paths as far out as they are drawn (11 Dec, afternoon: a rider on the W&OD sees its name). */
export const NAME_RADIUS_M: Record<RoadKind, number> = { 0: 3000, 1: 3000, 2: 1000, 3: 0, 4: 1300 };

export function kindOf(cls: string, subclass?: string, ramp?: boolean): RoadKind | undefined {
  if (cls === 'motorway' || cls === 'trunk' || cls === 'primary') return ramp ? 1 : 0;
  if (cls === 'secondary' || cls === 'tertiary') return 1;
  if (cls === 'minor') return 2;
  if (cls === 'service') return 3;
  if (cls === 'track') return 4;
  if (cls === 'path') return subclass === 'cycleway' || subclass === 'path' || subclass === 'bridleway' ? 4 : undefined;
  return undefined;
}

/** A road as the tiles give it: its kind, and its points. */
export interface Way { k: RoadKind; p: LatLon[] }
/** A named road, for the street names: its kind, its name, and its line. */
export interface NamedWay { k: RoadKind; n: string; p: LatLon[] }
/** Parkland and water (11 Dec): flat areas drawn under the roads. 0 parks and woods, 1 water. */
export type AreaKind = 0 | 1;
export interface Area { k: AreaKind; p: LatLon[]; n?: string }
export const AREAS = {
  /** How far from the rider areas are sent (metres): the Middle view and a little more. */
  radiusM: 1600,
  /** Shapes are simplified to within this many metres, and areas smaller than this (square metres) are left out. */
  simplifyM: 12, minAreaM2: 1500,
  /** At most this many points of areas in a message. */
  maxPoints: 1800,
  /** Names for areas at least this large (square metres). */
  nameAreaM2: 40000,
} as const;

/** What the watch is sent: where from, the lines, each line's kind, the named lines, and the areas (with the larger
 *  ones' names). */
export interface RoadsMessage { c: LatLon; l: LatLon[][]; k: RoadKind[]; n: Array<[RoadKind, string, LatLon[]]>; a?: Array<[AreaKind, LatLon[]]>; an?: Array<[AreaKind, string, LatLon]> }
/** The same, packed for the trip to the watch: each line a flat list of whole steps of 0.00001 degree (about a
 *  metre), the first from the centre and each after from the point before. About a third of the size. */
export interface PackedRoads { c: LatLon; pl: number[][]; k: RoadKind[]; pn: Array<[RoadKind, string, number[]]>; pa?: Array<[AreaKind, number[]]>; an?: Array<[AreaKind, string, LatLon]> }

export function pack(m: RoadsMessage): PackedRoads {
  const q = (v: number) => Math.round(v * 1e5);
  const line = (pts: LatLon[]) => {
    const out: number[] = [];
    let la = q(m.c[0]), lo = q(m.c[1]);
    for (const p of pts) { const a = q(p[0]), b = q(p[1]); out.push(a - la, b - lo); la = a; lo = b; }
    return out;
  };
  return { c: m.c, pl: m.l.map(line), k: m.k, pn: m.n.map(([k, n, p]) => [k, n, line(p)]), pa: (m.a ?? []).map(([k, p]) => [k, line(p)]), an: m.an ?? [] };
}
export function unpack(p: PackedRoads): RoadsMessage {
  const line = (d: number[]) => {
    const out: LatLon[] = [];
    let la = Math.round(p.c[0] * 1e5), lo = Math.round(p.c[1] * 1e5);
    for (let i = 0; i + 1 < d.length; i += 2) { la += d[i]; lo += d[i + 1]; out.push([la / 1e5, lo / 1e5]); }
    return out;
  };
  return { c: p.c, l: p.pl.map(line), k: p.k, n: p.pn.map(([k, n, d]) => [k, n, line(d)]), a: (p.pa ?? []).map(([k, d]) => [k, line(d)]), an: p.an ?? [] };
}

/** Metres east and north of `o`, for shape arithmetic. */
const flat = (o: LatLon, p: LatLon): [number, number] => [(p[1] - o[1]) * 111320 * Math.cos((o[0] * Math.PI) / 180), (p[0] - o[0]) * 110540];
/** A ring's area in square metres. */
export function ringArea(p: LatLon[]): number {
  if (p.length < 3) return 0;
  const q = p.map((x) => flat(p[0], x));
  let a = 0;
  for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}
/** A ring simplified to within `tol` metres (Douglas-Peucker), its shape kept. */
export function simplify(p: LatLon[], tol: number): LatLon[] {
  if (p.length < 5) return p;
  const q = p.map((x) => flat(p[0], x));
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = q[a], [bx, by] = q[b], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let far = -1, fd = tol;
    for (let i = a + 1; i < b; i++) { const d = len > 1e-6 ? Math.abs(dy * (q[i][0] - ax) - dx * (q[i][1] - ay)) / len : Math.hypot(q[i][0] - ax, q[i][1] - ay); if (d > fd) { fd = d; far = i; } }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out = p.filter((_, i) => keep[i]);
  return out.length >= 3 ? out : p.slice(0, 3);
}
/** The middle of a ring (its points' average), for its name. */
const middle = (p: LatLon[]): LatLon => [p.reduce((a, x) => a + x[0], 0) / p.length, p.reduce((a, x) => a + x[1], 0) / p.length];

/** The areas near the rider, simplified rather than dropped, largest first within the point budget; and the names of
 *  the larger ones. */
export function areasNear(areas: Area[], at: LatLon): { a: Array<[AreaKind, LatLon[]]>; an: Array<[AreaKind, string, LatLon]> } {
  // Name points (a lake's name) name the water area whose bounds hold them.
  const points = areas.filter((x) => x.p.length === 1 && x.n);
  const named = areas.filter((x) => x.p.length > 2).map((x) => {
    if (x.n || x.k !== 1) return x;
    const la = x.p.map((p) => p[0]), lo = x.p.map((p) => p[1]);
    const hit = points.find((q) => q.p[0][0] >= Math.min(...la) && q.p[0][0] <= Math.max(...la) && q.p[0][1] >= Math.min(...lo) && q.p[0][1] <= Math.max(...lo));
    return hit ? { ...x, n: hit.n } : x;
  });
  const near = named
    .filter((x) => x.p.some((p) => metresBetween(p, at) <= AREAS.radiusM))
    .map((x) => ({ ...x, area: ringArea(x.p) }))
    .filter((x) => x.area >= AREAS.minAreaM2)
    .sort((a, b) => b.area - a.area);
  const a: Array<[AreaKind, LatLon[]]> = [], an: Array<[AreaKind, string, LatLon]> = [];
  let budget: number = AREAS.maxPoints;
  for (const x of near) {
    let p = simplify(x.p, AREAS.simplifyM);
    // Over budget: simplify harder before leaving a shape out.
    for (let tol: number = AREAS.simplifyM * 2; p.length > budget && tol <= 200; tol *= 2) p = simplify(x.p, tol);
    if (p.length > budget) continue;
    a.push([x.k, p.map((q) => [Math.round(q[0] * 1e5) / 1e5, Math.round(q[1] * 1e5) / 1e5] as LatLon)]);
    budget -= p.length;
    if (x.n && x.area >= AREAS.nameAreaM2 && !an.some((y) => y[1] === x.n)) { const m = middle(x.p); an.push([x.k, x.n, [Math.round(m[0] * 1e5) / 1e5, Math.round(m[1] * 1e5) / 1e5]]); }
  }
  return { a, an };
}

export type LatLon = [number, number];

const R = 6371000;
export function metresBetween(a: LatLon, b: LatLon): number {
  const p1 = (a[0] * Math.PI) / 180, p2 = (b[0] * Math.PI) / 180, dp = p2 - p1, dl = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** The tile (at `z`) a place is in, and the tiles round it within `radiusM`. */
export function tilesAround(lat: number, lon: number, z: number, radiusM: number): Array<[number, number]> {
  const n = 2 ** z;
  const tx = (lo: number) => Math.floor(((lo + 180) / 360) * n);
  const ty = (la: number) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
  const dLat = (radiusM / R) * (180 / Math.PI), dLon = dLat / Math.cos((lat * Math.PI) / 180);
  const out: Array<[number, number]> = [];
  for (let x = tx(lon - dLon); x <= tx(lon + dLon); x++) for (let y = ty(lat + dLat); y <= ty(lat - dLat); y++) out.push([x, y]);
  return out;
}

/** A tile's point (in its own units, 0 to `extent`) as latitude and longitude. */
export function tilePoint(x: number, y: number, z: number, px: number, py: number, extent: number): LatLon {
  const n = 2 ** z;
  const lon = ((x + px / extent) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / extent)) / n))) * 180) / Math.PI;
  return [lat, lon];
}

/** From ways (each a list of points), the parts within `radiusM` of the rider, thinned; at most `maxPoints` in all. */
export function nearbyLines(ways: LatLon[][], at: LatLon, o: { radiusM?: number; minStepM?: number; maxPoints?: number } = {}): LatLon[][] {
  const radius = o.radiusM ?? ROADS.radiusM, step = o.minStepM ?? ROADS.minStepM, max = o.maxPoints ?? ROADS.maxPoints;
  const out: LatLon[][] = [];
  let count = 0;
  for (const way of ways) {
    let run: LatLon[] = [];
    const close = () => { if (run.length > 1 && count + run.length <= max) { out.push(run); count += run.length; } run = []; };
    for (const p of way) {
      if (metresBetween(p, at) > radius) { close(); continue; }
      const last = run[run.length - 1];
      if (!last || metresBetween(last, p) >= step) run.push([Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);
    }
    close();
  }
  return out;
}

/** The ways of one tile's roads layer, with their kinds, and its named roads, as latitude and longitude. */
export function waysOfTile(bytes: Uint8Array, x: number, y: number, z: number): { ways: Way[]; names: NamedWay[]; areas: Area[] } {
  const tile = new VectorTile(new Pbf(bytes));
  const ways: Way[] = [], names: NamedWay[] = [], areas: Area[] = [];
  // Parkland, woods and water (11 Dec): the park layer, wooded land cover, and water.
  const rings = (layerName: string, k: AreaKind, ok: (props: Record<string, unknown>) => boolean) => {
    const l = tile.layers[layerName];
    if (!l) return;
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i);
      if (f.type !== 3 || !ok(f.properties)) continue;
      const n = String(f.properties['name:latin'] ?? f.properties.name ?? '').trim() || undefined;
      for (const ring of f.loadGeometry()) {
        const p = ring.map((pt) => tilePoint(x, y, z, pt.x, pt.y, l.extent));
        // Outer rings only (holes, such as an island in a lake, run the other way round and are left to the drawing).
        let s2 = 0;
        for (let j = 0; j < ring.length; j++) { const a = ring[j], b = ring[(j + 1) % ring.length]; s2 += a.x * b.y - b.x * a.y; }
        if (s2 < 0) continue;
        areas.push({ k, p, n });
      }
    }
  };
  rings('park', 0, () => true);
  rings('landcover', 0, (p) => p.class === 'wood' || p.subclass === 'park' || p.subclass === 'nature_reserve');
  rings('water', 1, (p) => p.class !== 'swimming_pool');
  // Lakes' names come as points of their own: given to the water area they fall in.
  const wn = tile.layers.water_name;
  if (wn) for (let i = 0; i < wn.length; i++) {
    const f = wn.feature(i);
    const n = String(f.properties['name:latin'] ?? f.properties.name ?? '').trim();
    if (f.type !== 1 || !n) continue;
    const pt = f.loadGeometry()[0]?.[0];
    if (pt) areas.push({ k: 1, p: [tilePoint(x, y, z, pt.x, pt.y, wn.extent)], n });
  }
  const layer = tile.layers.transportation;
  if (layer) for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 2) continue;
    const k = kindOf(String(f.properties.class), f.properties.subclass as string | undefined, f.properties.ramp === 1 || f.properties.ramp === true);
    if (k == null) continue;
    for (const ring of f.loadGeometry()) ways.push({ k, p: ring.map((pt) => tilePoint(x, y, z, pt.x, pt.y, layer.extent)) });
  }
  const nl = tile.layers.transportation_name;
  if (nl) for (let i = 0; i < nl.length; i++) {
    const f = nl.feature(i);
    const n = String(f.properties['name:latin'] ?? f.properties.name ?? f.properties.name_en ?? '').trim();
    const k = kindOf(String(f.properties.class), f.properties.subclass as string | undefined, false);
    if (f.type !== 2 || !n || k == null || k === 3) continue;
    for (const ring of f.loadGeometry()) names.push({ k, n, p: ring.map((pt) => tilePoint(x, y, z, pt.x, pt.y, nl.extent)) });
  }
  return { ways, names, areas };
}

/** What the watch is sent from the ways round the rider: each kind as far out as it is drawn, thinned; the named roads
 *  likewise. Main roads first, so that if the limit is reached it is the small roads far out that are left out. */
export function roadsMessage(ways: Way[], names: NamedWay[], at: LatLon, o: { maxPoints?: number } = {}): RoadsMessage {
  const max = o.maxPoints ?? ROADS.maxPoints;
  const msg: RoadsMessage = { c: [Math.round(at[0] * 1e5) / 1e5, Math.round(at[1] * 1e5) / 1e5], l: [], k: [], n: [] };
  let budget = max;
  for (const k of [0, 1, 4, 2, 3] as RoadKind[]) {
    const lines = nearbyLines(ways.filter((w) => w.k === k).map((w) => w.p), at, { radiusM: KIND_RADIUS_M[k], minStepM: KIND_STEP_M[k], maxPoints: budget });
    for (const l of lines) { msg.l.push(l); msg.k.push(k); budget -= l.length; }
  }
  const seen = new Set<string>();
  for (const k of [0, 1, 2, 4] as RoadKind[]) {
    if (!NAME_RADIUS_M[k]) continue;
    for (const w of names.filter((x) => x.k === k)) {
      for (const l of nearbyLines([w.p], at, { radiusM: NAME_RADIUS_M[k], minStepM: 25, maxPoints: 400 })) {
        const key = `${w.n}|${l[0]}`;
        if (l.length < 2 || seen.has(key)) continue;
        seen.add(key);
        msg.n.push([k, w.n, l]);
      }
    }
  }
  return msg;
}

/** Fetches and keeps the roads round the rider; `get` fetches bytes (the network, or a test's own). */
export class RoadsNear {
  private url?: string;
  private cache = new Map<string, { ways: Way[]; names: NamedWay[]; areas: Area[] }>();
  private busy = false;
  last?: LatLon;
  constructor(private get: (url: string) => Promise<ArrayBuffer | string>) {}

  /** Whether the rider has moved far enough for new roads. */
  due(at: LatLon): boolean { return !this.busy && (!this.last || metresBetween(this.last, at) >= ROADS.refetchM); }

  /** The tiles' address, read once from OpenFreeMap's description of them. */
  private async tileUrl(): Promise<string | undefined> {
    if (!this.url) {
      const tj = await this.get(ROADS.tileJson);
      const tiles = (JSON.parse(typeof tj === 'string' ? tj : new TextDecoder().decode(tj)) as { tiles?: string[] }).tiles;
      if (!tiles?.[0]) return undefined;
      this.url = tiles[0];
    }
    return this.url;
  }
  private async tile(x: number, y: number): Promise<{ ways: Way[]; names: NamedWay[]; areas: Area[] }> {
    const key = `${x}/${y}`;
    let w = this.cache.get(key);
    if (!w) {
      const b = await this.get(this.url!.replace('{z}', String(ROADS.zoom)).replace('{x}', String(x)).replace('{y}', String(y)));
      w = typeof b === 'string' ? { ways: [], names: [], areas: [] } : waysOfTile(new Uint8Array(b), x, y, ROADS.zoom);
      this.cache.set(key, w);
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value as string);
    }
    return w;
  }
  /** The named roads round a place (for naming a turn's street, 14 Dec), from the same tiles; nothing if they cannot be had. */
  async named(at: LatLon, radiusM: number): Promise<NamedWay[] | undefined> {
    try {
      if (!(await this.tileUrl())) return undefined;
      const out: NamedWay[] = [];
      for (const [x, y] of tilesAround(at[0], at[1], ROADS.zoom, radiusM)) out.push(...(await this.tile(x, y)).names);
      return out;
    } catch { return undefined; }
  }

  async around(at: LatLon): Promise<PackedRoads | undefined> {
    if (this.busy) return undefined;
    this.busy = true;
    try {
      if (!(await this.tileUrl())) return undefined;
      const ways: Way[] = [], names: NamedWay[] = [], areas: Area[] = [];
      for (const [x, y] of tilesAround(at[0], at[1], ROADS.zoom, ROADS.radiusM)) {
        const w = await this.tile(x, y);
        ways.push(...w.ways); names.push(...w.names); areas.push(...w.areas);
      }
      this.last = at;
      return pack({ ...roadsMessage(ways, names, at), ...areasNear(areas, at) });
    } catch { return undefined; } finally { this.busy = false; }
  }
}
