import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import Pbf from 'pbf';
import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import { MAP_STANDIN_ORIGIN } from './standinOrigin';

/**
 * A stand-in for OpenFreeMap (9 Dec 2026), so the maps are drawn in the journeys with no network: a made-up town and
 * its countryside, served as vector tiles in the OpenMapTiles layout that OpenFreeMap uses, at the stand-in's address
 * (the journeys' own build of the app asks it in OpenFreeMap's place). Streets, a main road and a highway, a creek and a
 * lake, parks and woods, homes and shops, buildings and landmarks, each with a made-up name, so the map's names,
 * buildings and colors are exercised. The lettering is drawn here too, in the browser's own sans-serif.
 *
 * Nothing in it is any real place: the town sits on a round number of degrees on open plains, and its names are made up.
 */
export const TOWN = { lat: 40, lng: -100 };

type Pos = [number, number];   // [lng, lat]
type F = GeoJSON.Feature;
const line = (coords: Pos[], properties: Record<string, unknown>): F => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords } });
const poly = (w: number, s: number, e: number, n: number, properties: Record<string, unknown> = {}): F => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const point = (lng: number, lat: number, properties: Record<string, unknown>): F => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } });

/** The town's street grid: this many degrees apart, across this many degrees each way from its middle. */
export const GRID = { step: 0.0016, halfLat: 0.024, halfLng: 0.032 };
/** The country roads: a wider grid around the town. */
export const COUNTRY = { step: 0.05, half: 0.3 };
const STREETS_NS = ['Elm Street', 'Oak Street', 'Maple Avenue', 'Cedar Street', 'Birch Lane', 'Walnut Street', 'Aspen Way', 'Poplar Street', 'Linden Avenue', 'Spruce Street', 'Hazel Street', 'Juniper Road', 'Laurel Street', 'Willow Avenue', 'Alder Street', 'Rowan Lane', 'Sycamore Street', 'Chestnut Avenue', 'Hawthorn Street', 'Magnolia Way', 'Beech Street'];
const STREETS_EW = ['First Avenue', 'Second Avenue', 'Third Avenue', 'Fourth Avenue', 'Fifth Avenue', 'Sixth Avenue', 'Seventh Avenue', 'Eighth Avenue', 'Ninth Avenue', 'Tenth Avenue', 'Eleventh Avenue', 'Twelfth Avenue', 'Thirteenth Avenue', 'Fourteenth Avenue', 'Fifteenth Avenue', 'Sixteenth Avenue'];

let world: Record<string, GeoJSONVT> | undefined;
function theWorld(): Record<string, GeoJSONVT> {
  if (world) return world;
  const { lat: y0, lng: x0 } = TOWN;
  const L: Record<string, F[]> = { transportation: [], transportation_name: [], building: [], landuse: [], landcover: [], park: [], water: [], waterway: [], water_name: [], poi: [], place: [] };
  const road = (coords: Pos[], cls: string, name?: string, subclass?: string) => {
    L.transportation.push(line(coords, { class: cls, ...(subclass ? { subclass } : {}) }));
    if (name) L.transportation_name.push(line(coords, { class: cls, name, 'name:en': name }));
  };
  const { step, halfLat, halfLng } = GRID;
  // Country roads: county roads every few miles, the main road through town east and west, a highway north and south.
  for (let k = -COUNTRY.half; k <= COUNTRY.half + 1e-9; k += COUNTRY.step) {
    const n = Math.round(k / COUNTRY.step);
    if (n === 0) continue;
    road([[x0 - COUNTRY.half, y0 + k], [x0 + COUNTRY.half, y0 + k]], n % 2 ? 'tertiary' : 'secondary', `County Road ${20 + n}`);
    road([[x0 + k, y0 - COUNTRY.half], [x0 + k, y0 + COUNTRY.half]], n % 2 ? 'tertiary' : 'secondary', `County Road ${60 + n}`);
  }
  road([[x0 - COUNTRY.half, y0], [x0 + COUNTRY.half, y0]], 'primary', 'Main Street');
  road([[x0, y0 - COUNTRY.half], [x0, y0 + COUNTRY.half]], 'trunk', 'Route 9');
  // The town's streets.
  let i = 0;
  for (let x = -halfLng; x <= halfLng + 1e-9; x += step, i++) if (Math.abs(x) > 1e-9) road([[x0 + x, y0 - halfLat], [x0 + x, y0 + halfLat]], 'minor', STREETS_NS[i % STREETS_NS.length]);
  i = 0;
  for (let y = -halfLat; y <= halfLat + 1e-9; y += step, i++) if (Math.abs(y) > 1e-9) road([[x0 - halfLng, y0 + y], [x0 + halfLng, y0 + y]], 'minor', STREETS_EW[i % STREETS_EW.length]);
  // Homes in every block, shops along Main Street, a school and a park, each block with its houses.
  const nx = Math.round((2 * halfLng) / step), ny = Math.round((2 * halfLat) / step);
  for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) {
    const x = -halfLng + ix * step, y = -halfLat + iy * step, inset = step * 0.08;
    const w = x0 + x + inset, s = y0 + y + inset, e = x0 + x + step - inset, n = y0 + y + step - inset;
    const nearMain = iy === ny / 2 - 1 || iy === ny / 2;
    if ((ix === nx / 2 + 5 || ix === nx / 2 + 6) && (iy === ny / 2 + 3 || iy === ny / 2 + 4)) { L.park.push(poly(w, s, e, n, { class: 'park', name: 'Town Park' })); L.landcover.push(poly(w, s, e, n, { class: 'grass' })); if (ix === nx / 2 + 5 && iy === ny / 2 + 3) L.landuse.push(poly(w + step * 0.2, s + step * 0.2, e - step * 0.2, n - step * 0.3, { class: 'pitch' })); continue; }
    const school = ix === nx / 2 - 7 && iy === ny / 2 + 5;
    L.landuse.push(poly(w, s, e, n, { class: nearMain ? 'commercial' : school ? 'school' : 'residential' }));
    // Houses about 12 by 15 yards, eight to a block; bigger buildings on Main Street.
    const cols = nearMain ? 3 : 4, rows = 2, bw = (e - w) / cols, bh = (n - s) / rows;
    for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
      const cx = w + bw * (a + 0.5), cy = s + bh * (b + 0.5), hw = bw * (nearMain ? 0.42 : 0.3), hh = bh * (nearMain ? 0.4 : 0.32);
      L.building.push(poly(cx - hw, cy - hh, cx + hw, cy + hh, { render_height: nearMain ? 10 : 6 }));
    }
  }
  // Woods and fields outside town, the creek with a trail beside it, and a lake.
  for (let k = 0; k < 6; k++) L.landcover.push(poly(x0 + 0.06 + k * 0.03, y0 + 0.05, x0 + 0.08 + k * 0.03, y0 + 0.09, { class: 'wood' }));
  for (let k = 0; k < 6; k++) L.landcover.push(poly(x0 - 0.2 + k * 0.03, y0 - 0.12, x0 - 0.18 + k * 0.03, y0 - 0.06, { class: 'farmland' }));
  const creek: Pos[] = Array.from({ length: 160 }, (_, k) => [x0 - 0.3 + k * 0.0038, y0 - 0.0131 + 0.0025 * Math.sin(k / 6)]);
  L.water.push({ type: 'Feature', properties: { class: 'river' }, geometry: { type: 'Polygon', coordinates: [[...creek.map(([a, b]) => [a, b - 0.00025] as Pos), ...creek.slice().reverse().map(([a, b]) => [a, b + 0.00025] as Pos), [creek[0][0], creek[0][1] - 0.00025]]] } });
  L.waterway.push(line(creek, { class: 'river' }));
  L.water_name.push(line(creek, { class: 'river', name: 'Willow Creek', 'name:en': 'Willow Creek' }));
  road(creek.map(([a, b]) => [a, b + 0.0006] as Pos), 'path', 'Creek Trail', 'cycleway');
  L.water.push(poly(x0 + 0.05, y0 - 0.09, x0 + 0.1, y0 - 0.06, { class: 'lake' }));
  L.water_name.push(point(x0 + 0.075, y0 - 0.075, { class: 'lake', name: 'Lake Ada', 'name:en': 'Lake Ada' }));
  // Landmarks, and the town's name.
  for (const [dx, dy, cls, name] of [[-0.0104, 0.0088, 'school', 'Fairview School'], [0.0096, 0.0064, 'park', 'Town Park'], [0.0008, -0.0008, 'cafe', 'Corner Cafe'], [-0.0024, -0.0008, 'library', 'Town Library'], [0.0024, 0.0008, 'bicycle', 'Spoke Shop'], [-0.0008, 0.0024, 'town_hall', 'Town Hall'], [0.0088, -0.0024, 'grocery', 'Market'], [-0.0088, 0.0072, 'place_of_worship', 'Chapel']] as const) {
    L.poi.push(point(x0 + dx, y0 + dy, { class: cls, name, 'name:en': name }));
  }
  L.place.push(point(x0 + 0.004, y0 + 0.012, { class: 'town', name: 'Fairview', 'name:en': 'Fairview', rank: 10 }));
  L.place.push(point(x0 - 0.15, y0 + 0.15, { class: 'village', name: 'Prairie Hill', 'name:en': 'Prairie Hill', rank: 14 }));
  world = Object.fromEntries(Object.entries(L).map(([k, fs]) => [k, new GeoJSONVT({ type: 'FeatureCollection', features: fs }, { maxZoom: 14, indexMaxZoom: 5, tolerance: 2, buffer: 64, extent: 4096 })]));
  return world;
}

function tile(z: number, x: number, y: number): Uint8Array {
  const w = theWorld();
  const layers: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {};
  for (const [name, idx] of Object.entries(w)) { const t = idx.getTile(z, x, y); if (t && t.features.length) layers[name] = t; }
  return fromGeojsonVt(layers as never, { version: 2, extent: 4096 } as never);
}

/* ---------- the lettering ---------- */

const glyphCache = new Map<string, Buffer>();
let sdfSource: string | undefined;
async function glyphs(page: Page, stack: string, range: string): Promise<Buffer> {
  const key = `${stack}|${range}`;
  const had = glyphCache.get(key);
  if (had) return had;
  const [a, b] = range.split('-').map(Number);
  sdfSource ??= readFileSync(join(process.cwd(), 'node_modules/@mapbox/tiny-sdf/index.js'), 'utf8').replace('export default class TinySDF', 'return class TinySDF');
  // Drawn in a page of its own, in the same browser, with the browser's own sans-serif.
  const helper = await page.context().newPage();
  let drawn: Array<{ id: number; data: number[]; width: number; height: number; left: number; top: number; advance: number }>;
  try {
    drawn = await helper.evaluate(([src, from, to, bold, italic]) => {
      const TinySDF = new Function(src as string)() as new (o: object) => { draw: (c: string) => { data: Uint8ClampedArray; glyphWidth: number; glyphHeight: number; glyphLeft: number; glyphTop: number; glyphAdvance: number } };
      const sdf = new TinySDF({ fontSize: 24, buffer: 3, radius: 8, cutoff: 0.25, fontFamily: 'sans-serif', fontWeight: bold ? 'bold' : 'normal', fontStyle: italic ? 'italic' : 'normal' });
      const out = [];
      for (let id = from as number; id <= (to as number); id++) {
        const g = sdf.draw(String.fromCharCode(id));
        out.push({ id, data: Array.from(g.data), width: g.glyphWidth, height: g.glyphHeight, left: Math.round(g.glyphLeft), top: Math.round(g.glyphTop - 27), advance: Math.round(g.glyphAdvance) });
      }
      return out;
    }, [sdfSource, a, b, /bold/i.test(stack), /italic/i.test(stack)] as const);
  } finally { await helper.close(); }
  const pbf = new Pbf();
  pbf.writeMessage(1, (_: unknown, p: Pbf) => {
    p.writeStringField(1, stack);
    p.writeStringField(2, range);
    for (const g of drawn) {
      p.writeMessage(3, (_g: unknown, q: Pbf) => {
        q.writeVarintField(1, g.id);
        if (g.width && g.height) q.writeBytesField(2, new Uint8Array(g.data));
        q.writeVarintField(3, g.width); q.writeVarintField(4, g.height);
        q.writeSVarintField(5, g.left); q.writeSVarintField(6, g.top); q.writeVarintField(7, g.advance);
      }, null);
    }
  }, null);
  const buf = Buffer.from(pbf.finish());
  glyphCache.set(key, buf);
  return buf;
}

/** What the stand-in served, for checks. The tiles are served by the stand-in's own server (journeys/mapServer.ts), and
 *  counted there under this journey's `token`; ask with tilesServed(). */
export interface MapLedger { token: string; glyphs: number; described: number; old: string[] }

/** What the server holds for one journey: tiles served, worker probes answered, and whether its service is gone. */
export interface ServerLedger { tiles: number; probes: number; gone: boolean }
export async function serverLedger(token: string): Promise<ServerLedger> {
  return (await fetch(`${MAP_STANDIN_ORIGIN}/__ledger/${token}`)).json() as Promise<ServerLedger>;
}
export const tilesServed = async (l: MapLedger) => (await serverLedger(l.token)).tiles;

/**
 * Answer the maps from the made-up town (10 Dec 2026). The app (the journeys' own build) asks MAP_STANDIN_ORIGIN for the
 * tiles' description and the lettering from the page itself: answered here, through page.route, so the lettering can be
 * drawn in the same browser. The description names this journey's own tile address on the stand-in's server, where the
 * map engine's workers fetch the tiles directly, on every engine, and the server counts them for this journey alone.
 * Without this, the server refuses the description and the lettering: the map cannot be reached.
 * Register after standIn(), so it is matched first.
 */
export async function mapStandIn(page: Page): Promise<MapLedger> {
  const ledger: MapLedger = { token: randomUUID().slice(0, 12), glyphs: 0, described: 0, old: [] };
  // The old map servers: any request the page makes, or a worker's request that the engine shows to Playwright, is noted
  // (and refused), and fails the journey's own check. A worker's request that the engine does not show (Apple's) is
  // covered by the check of the build itself (scripts/mapOrigin.mjs: OpenFreeMap's address and no other).
  const OLD = ['tile', 'openstreetmap', 'org'].join('.');
  page.on('request', (r) => { if (new URL(r.url()).hostname.endsWith(OLD)) ledger.old.push(r.url()); });
  // A wait before each answer, as over a real connection (MAP_STANDIN_DELAY_MS; none unless asked for; the server waits too).
  const delay = Number(process.env.MAP_STANDIN_DELAY_MS ?? 0);
  const cors = { 'access-control-allow-origin': '*' };
  await page.route(`${MAP_STANDIN_ORIGIN}/planet`, async (route: Route) => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    ledger.described++;
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
      tilejson: '3.0.0', name: 'Stand-in for OpenFreeMap', minzoom: 0, maxzoom: 14, bounds: [-180, -85, 180, 85],
      attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      tiles: [`${MAP_STANDIN_ORIGIN}/planet/standin/${ledger.token}/{z}/{x}/{y}.pbf`],
      vector_layers: ['transportation', 'transportation_name', 'building', 'landuse', 'landcover', 'park', 'water', 'waterway', 'water_name', 'poi', 'place'].map((id) => ({ id, fields: {} })),
    }) });
  });
  await page.route(`${MAP_STANDIN_ORIGIN}/fonts/**`, async (route: Route) => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const g = new URL(route.request().url()).pathname.match(/^\/fonts\/([^/]+)\/(\d+-\d+)\.pbf$/);
    if (!g) return route.fulfill({ status: 404, headers: cors, body: '' });
    ledger.glyphs++;
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', headers: cors, body: await glyphs(page, decodeURIComponent(g[1]), g[2]) });
  });
  return ledger;
}

/** The map service goes away for this journey: the page's answers stop, and the server refuses its tiles. */
export async function mapServiceGone(page: Page, ledger: MapLedger): Promise<void> {
  await page.unroute(`${MAP_STANDIN_ORIGIN}/planet`);
  await page.unroute(`${MAP_STANDIN_ORIGIN}/fonts/**`);
  await fetch(`${MAP_STANDIN_ORIGIN}/__gone/${ledger.token}`);
}

/** One tile of the made-up town, for the stand-in's server. */
export const townTile = (z: number, x: number, y: number) => tile(z, x, y);

/**
 * A made-up ride's route through the made-up town and its countryside: laps of a rectangle on the town's streets (a
 * short ride) or on the county roads (a long one), placed by the ride's own number, for `secs` seconds at 8 m/s.
 */
export function rideRoute(id: string, secs: number): { lat: number[]; lng: number[] } {
  const n = id.split('').reduce((x, ch) => x * 31 + ch.charCodeAt(0), 7) >>> 0;
  const km = (secs * 8) / 1000;
  const town = km < 35;
  const st = town ? GRID.step : COUNTRY.step;
  const w = (town ? 5 + (n % 8) : 1 + (n % 3)) * st, h = (town ? 4 + ((n >> 3) % 6) : 1 + ((n >> 5) % 2)) * st;
  const ox = ((n >> 7) % (town ? 14 : 4)) * st - (town ? GRID.halfLng * 0.7 : 0.1), oy = ((n >> 11) % (town ? 10 : 3)) * st - (town ? GRID.halfLat * 0.7 : 0.1);
  const corners: Pos[] = [[TOWN.lng + ox, TOWN.lat + oy], [TOWN.lng + ox + w, TOWN.lat + oy], [TOWN.lng + ox + w, TOWN.lat + oy + h], [TOWN.lng + ox, TOWN.lat + oy + h], [TOWN.lng + ox, TOWN.lat + oy]];
  const mPerDeg = 111_000;
  const seg = corners.slice(1).map((c, k) => Math.hypot((c[0] - corners[k][0]) * mPerDeg * Math.cos((TOWN.lat * Math.PI) / 180), (c[1] - corners[k][1]) * mPerDeg));
  const lap = seg.reduce((a, b) => a + b, 0);
  const lat: number[] = [], lng: number[] = [];
  for (let s = 0; s < secs; s++) {
    let d = (s * 8) % lap, k = 0;
    while (k < seg.length - 1 && d > seg[k]) { d -= seg[k]; k++; }
    const f = seg[k] ? d / seg[k] : 0;
    lng.push(+(corners[k][0] + (corners[k + 1][0] - corners[k][0]) * f).toFixed(6));
    lat.push(+(corners[k][1] + (corners[k + 1][1] - corners[k][1]) * f).toFixed(6));
  }
  return { lat, lng };
}
