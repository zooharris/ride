/**
 * The faint nearby roads on the watch's route map (board 9). They come from the same map data Cockpit's own map uses
 * (OpenFreeMap's tiles of OpenStreetMap data, credited in Cockpit's notices), read here as plain lines: the roads and
 * paths within a short distance of the rider, thinned, so the watch draws them as a line drawing, not a street map.
 */
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

export const ROADS = {
  /** The tiles' zoom, and how far round the rider roads are kept (metres). */
  zoom: 14, radiusM: 1200,
  /** New roads are fetched once the rider is this far from where they were last fetched (metres). */
  refetchM: 400,
  /** Points closer than this to the one before are dropped (metres), and at most this many points are sent. */
  minStepM: 8, maxPoints: 2500,
  /** The kinds of way drawn: roads of every size, tracks and paths (a trail is often what a rider rides). */
  classes: ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'path'],
  /** OpenFreeMap's description of its tiles, which names where they are. */
  tileJson: 'https://tiles.openfreemap.org/planet',
} as const;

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

/** The ways of one tile's roads layer, as latitude and longitude. */
export function waysOfTile(bytes: Uint8Array, x: number, y: number, z: number): LatLon[][] {
  const tile = new VectorTile(new Pbf(bytes));
  const layer = tile.layers.transportation;
  if (!layer) return [];
  const ways: LatLon[][] = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 2 || !(ROADS.classes as readonly string[]).includes(String(f.properties.class))) continue;
    for (const ring of f.loadGeometry()) ways.push(ring.map((pt) => tilePoint(x, y, z, pt.x, pt.y, layer.extent)));
  }
  return ways;
}

/** Fetches and keeps the roads round the rider; `get` fetches bytes (the network, or a test's own). */
export class RoadsNear {
  private url?: string;
  private cache = new Map<string, LatLon[][]>();
  private busy = false;
  last?: LatLon;
  constructor(private get: (url: string) => Promise<ArrayBuffer | string>) {}

  /** Whether the rider has moved far enough for new roads. */
  due(at: LatLon): boolean { return !this.busy && (!this.last || metresBetween(this.last, at) >= ROADS.refetchM); }

  async around(at: LatLon): Promise<LatLon[][] | undefined> {
    if (this.busy) return undefined;
    this.busy = true;
    try {
      if (!this.url) {
        const tj = await this.get(ROADS.tileJson);
        const tiles = (JSON.parse(typeof tj === 'string' ? tj : new TextDecoder().decode(tj)) as { tiles?: string[] }).tiles;
        if (!tiles?.[0]) return undefined;
        this.url = tiles[0];
      }
      const ways: LatLon[][] = [];
      for (const [x, y] of tilesAround(at[0], at[1], ROADS.zoom, ROADS.radiusM)) {
        const key = `${x}/${y}`;
        let w = this.cache.get(key);
        if (!w) {
          const b = await this.get(this.url.replace('{z}', String(ROADS.zoom)).replace('{x}', String(x)).replace('{y}', String(y)));
          w = typeof b === 'string' ? [] : waysOfTile(new Uint8Array(b), x, y, ROADS.zoom);
          this.cache.set(key, w);
          if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value as string);
        }
        ways.push(...w);
      }
      this.last = at;
      return nearbyLines(ways, at);
    } catch { return undefined; } finally { this.busy = false; }
  }
}
