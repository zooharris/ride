/**
 * The sample map for the watch's pictures mode (brief of 10 Dec, late night, section 1): a saved piece of real
 * OpenStreetMap road data, from the same tiles and the same code the phone uses to send roads to the watch
 * (src/watch/roads.ts), for a dense suburb with cul-de-sacs, parking lots, a highway and a trail (Reston, Virginia, by
 * the W&OD trail and the Dulles Toll Road), with a route through it found along its roads. Map data © OpenStreetMap
 * contributors, via OpenFreeMap; credited in Cockpit's notices as the rest of the map data is.
 * Run where the tiles can be reached:  npx vite-node scripts/watchSampleMap.ts <out.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { ROADS, areasNear, metresBetween, pack, roadsMessage, tilesAround, waysOfTile, type Area, type LatLon, type NamedWay, type Way } from '../src/watch/roads';

const PLACE = { name: 'Reston, Virginia (W&OD trail, Dulles Toll Road)', at: [38.9516, -77.3445] as LatLon };
const out = process.argv[2] ?? 'PictureMap.json';

const tj = await (await fetch(ROADS.tileJson)).json() as { tiles: string[] };
const ways: Way[] = [], names: NamedWay[] = [], areas: Area[] = [];
for (const [x, y] of tilesAround(PLACE.at[0], PLACE.at[1], ROADS.zoom, 3400)) {
  const r = await fetch(tj.tiles[0].replace('{z}', String(ROADS.zoom)).replace('{x}', String(x)).replace('{y}', String(y)));
  const w = waysOfTile(new Uint8Array(await r.arrayBuffer()), x, y, ROADS.zoom);
  ways.push(...w.ways); names.push(...w.names); areas.push(...w.areas);
}
console.log('ways by kind', [0, 1, 2, 3, 4].map((k) => ways.filter((w) => w.k === k).length));

// A route along the roads: the shortest way by ridden distance, preferring bigger roads and the trail.
const key = (p: LatLon) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
const nodes = new Map<string, LatLon>(), edges = new Map<string, Array<[string, number]>>();
const cost = [1, 1, 1.5, 6, 1.1];
for (const w of ways) {
  if (w.k === 3) continue;
  for (let i = 1; i < w.p.length; i++) {
    const a = key(w.p[i - 1]), b = key(w.p[i]), d = metresBetween(w.p[i - 1], w.p[i]) * cost[w.k];
    nodes.set(a, w.p[i - 1]); nodes.set(b, w.p[i]);
    (edges.get(a) ?? edges.set(a, []).get(a)!).push([b, d]);
    (edges.get(b) ?? edges.set(b, []).get(b)!).push([a, d]);
  }
}
const nearest = (p: LatLon) => { let best = '', bd = Infinity; for (const [k, q] of nodes) { const d = metresBetween(p, q); if (d < bd && (edges.get(k)?.length ?? 0) > 1) { bd = d; best = k; } } return best; };
const off = (p: LatLon, north: number, east: number): LatLon => [p[0] + north / 110540, p[1] + east / (111320 * Math.cos((p[0] * Math.PI) / 180))];
const from = nearest(off(PLACE.at, -1300, -1500)), to = nearest(off(PLACE.at, 1500, 1400));
const dist = new Map<string, number>([[from, 0]]), prev = new Map<string, string>(), done = new Set<string>();
const queue: Array<[number, string]> = [[0, from]];
while (queue.length) {
  queue.sort((a, b) => a[0] - b[0]);
  const [d, u] = queue.shift()!;
  if (done.has(u)) continue; done.add(u);
  if (u === to) break;
  for (const [v, w] of edges.get(u) ?? []) if (d + w < (dist.get(v) ?? Infinity)) { dist.set(v, d + w); prev.set(v, u); queue.push([d + w, v]); }
}
const path: LatLon[] = [];
for (let u: string | undefined = to; u; u = prev.get(u)) path.unshift(nodes.get(u)!);
if (path.length < 2) throw new Error('no route found');
const along: number[] = [0];
for (let i = 1; i < path.length; i++) along.push(along[i - 1] + metresBetween(path[i - 1], path[i]));
const bearing = (a: LatLon, b: LatLon) => { const y = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), x = b[0] - a[0]; return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360; };
const at = (m: number): { p: LatLon; i: number } => { let i = 1; while (i < path.length - 1 && along[i] < m) i++; const f = (m - along[i - 1]) / Math.max(1e-6, along[i] - along[i - 1]); return { p: [path[i - 1][0] + f * (path[i][0] - path[i - 1][0]), path[i - 1][1] + f * (path[i][1] - path[i - 1][1])], i }; };
const headingAt = (m: number) => bearing(at(Math.max(0, m - 15)).p, at(Math.min(along[along.length - 1], m + 15)).p);
// The turns: where the way bends by more than 40 degrees over 40 metres either side.
const turns: Array<{ m: number; kind: string }> = [];
for (let m = 200; m < along[along.length - 1] - 200; m += 10) {
  const d = ((bearing(at(m).p, at(m + 40).p) - bearing(at(m - 40).p, at(m).p) + 540) % 360) - 180;
  if (Math.abs(d) > 40 && (!turns.length || m - turns[turns.length - 1].m > 150)) turns.push({ m, kind: Math.abs(d) > 120 ? (d > 0 ? 'sharp-right' : 'sharp-left') : d > 0 ? 'right' : 'left' });
}
const roadAt = (p: LatLon) => { let best: string | undefined, bd = 40; for (const n of names) for (const q of n.p) { const d = metresBetween(p, q); if (d < bd) { bd = d; best = n.n; } } return best; };
const turn = turns.find((t) => t.m > 1400 && roadAt(at(t.m + 80).p)) ?? turns.find((t) => t.m > 1400) ?? turns[turns.length - 1];
if (!turn) throw new Error('no turn on the route');
const road = roadAt(at(turn.m + 80).p);
const scene = (before: number) => { const m = Math.max(0, turn.m - before), p = at(m).p; return { pos: [p[0], p[1], Math.round(headingAt(m))], inM: Math.round(before), along: Math.round(m) }; };
const middle = scene(650), near = scene(170);
const centre = at(middle.along).p;
const msg = { ...roadsMessage(ways, names, centre), ...areasNear(areas, centre) };
// The scenes added 11 Dec (afternoon): the rider on a named main street, a side street and in a dense neighborhood, each
// with its own route and turn (scripts/watchPictureScenes.json, found along this same road data). The phone sends street
// names round wherever the rider is, so each scene gets the names the phone would send there too.
const extra = JSON.parse(readFileSync(new URL('./watchPictureScenes.json', import.meta.url), 'utf8')) as { scenes: Record<string, { pos: number[] }> };
const seenNames = new Set(msg.n.map((x) => `${x[1]}|${x[2][0]}`));
const seenLines = new Set(msg.l.map((l) => `${l[0]}|${l[l.length - 1]}`));
for (const sc of Object.values(extra.scenes)) {
  const there = roadsMessage(ways, names, [sc.pos[0], sc.pos[1]]);
  there.l.forEach((l, i) => { const key = `${l[0]}|${l[l.length - 1]}`; if (!seenLines.has(key)) { seenLines.add(key); msg.l.push(l); msg.k.push(there.k[i]); } });
  for (const x of there.n) {
    const key = `${x[1]}|${x[2][0]}`;
    if (!seenNames.has(key)) { seenNames.add(key); msg.n.push(x); }
  }
}
const thin5 = (ps: LatLon[]) => ps.map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);
const trailTo = (m: number) => thin5(path.slice(0, at(m).i).concat([at(m).p]));
const sample = {
  place: PLACE.name, credit: 'Map data © OpenStreetMap contributors (via OpenFreeMap)',
  roads: pack(msg), route: thin5(path), turn: { kind: turn.kind, road: road ?? null },
  scenes: { middle: { ...middle, trail: trailTo(middle.along) }, near: { ...near, trail: trailTo(near.along) }, noroute: { pos: middle.pos, trail: trailTo(middle.along) } },
};
Object.assign(sample.scenes, extra.scenes);
writeFileSync(out, JSON.stringify(sample));
const bytes = JSON.stringify(pack(msg)).length;
const areaBytes = JSON.stringify(pack(msg).pa).length + JSON.stringify(msg.an).length;
console.log(`areas: ${msg.a.length} shapes, ${msg.a.reduce((a, x) => a + x[1].length, 0)} points, ${areaBytes} bytes, names ${msg.an.map((x) => x[1]).join(', ')}`);
const trailNames = msg.n.filter((x) => x[0] === 4);
console.log(`trail names: ${trailNames.length} lines (${[...new Set(trailNames.map((x) => x[1]))].join(', ')}), ${JSON.stringify(pack({ ...msg, n: trailNames, l: [], k: [] }).pn).length} bytes of ${bytes}`);
console.log(`route ${Math.round(along[along.length - 1])} m, ${turns.length} turns, next turn ${turn.kind} onto ${road}; roads message ${bytes} bytes, ${msg.l.length} lines, ${msg.l.reduce((a, l) => a + l.length, 0)} points, ${msg.n.length} named; by kind ${[0, 1, 2, 3, 4].map((k) => msg.k.filter((x) => x === k).length)}`);
