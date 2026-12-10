import { createServer, type Server } from 'node:http';
import { emptyGlyphs, townTile } from './mapStandin';
import { MAP_STANDIN_ORIGIN, MAP_STANDIN_PORT } from './standinOrigin';

/**
 * The map stand-in's own web server (10 Dec 2026), started once for the whole run (playwright.config.ts, globalSetup).
 * It is the whole map service for the journeys' own build of the site: the tiles' description, the tiles and the
 * lettering. It is reached by ordinary requests, from the page and from the map engine's workers alike, so a journey
 * needs no page.route for its maps (in Playwright's Apple engine, a worker's request in a page with any route at all
 * gets no answer).
 *
 * Each journey has its own service under /t/<token>/ (the journeys' build asks there once the journey has given its page
 * the token; journeys/mapStandin.ts), and the server counts what each journey was served:
 *
 *   /t/<token>/planet                         the tiles' description, naming that journey's tiles
 *   /t/<token>/planet/standin/<z>/<x>/<y>.pbf a tile of the made-up town
 *   /t/<token>/fonts/<stack>/<range>.pbf      the lettering (drawn in a browser by the journeys and handed in here;
 *                                             a range nobody handed in is answered with no letters)
 *   /planet, /fonts/...                       refused (503): without a token there is no map service
 *   /__glyphs/<stack>/<range>                 PUT: the lettering for a range, drawn by a journey
 *   /__probe/<token>                          "ok", counted: a request from a worker, for the journeys' probe
 *   /__blank                                  an empty page here, for the probe in a page with no routes at all
 *   /__ledger/<token>                         what was served for a journey: { described, tiles, glyphs, probes, gone }
 *   /__gone/<token>                           the journey's map service goes away: everything under /t/<token>/ is refused
 *   anything else                             404, noted under /__ledger/other
 *
 * Every answer carries Access-Control-Allow-Origin: *, as OpenFreeMap's do: the site is served from another port.
 */
interface Entry { described: number; tiles: number; glyphs: number; probes: number; gone: boolean }
const book = new Map<string, Entry>();
const entry = (t: string) => { let e = book.get(t); if (!e) { e = { described: 0, tiles: 0, glyphs: 0, probes: 0, gone: false }; book.set(t, e); } return e; };
const other: string[] = [];
const lettering = new Map<string, Buffer>();

const description = (token: string) => JSON.stringify({
  tilejson: '3.0.0', name: 'Stand-in for OpenFreeMap', minzoom: 0, maxzoom: 14, bounds: [-180, -85, 180, 85],
  attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
  tiles: [`${MAP_STANDIN_ORIGIN}/t/${token}/planet/standin/{z}/{x}/{y}.pbf`],
  vector_layers: ['transportation', 'transportation_name', 'building', 'landuse', 'landcover', 'park', 'water', 'waterway', 'water_name', 'poi', 'place'].map((id) => ({ id, fields: {} })),
});

function serve(): Server {
  const delay = Number(process.env.MAP_STANDIN_DELAY_MS ?? 0);
  return createServer(async (req, res) => {
    const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'cache-control': 'no-store' };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...head, 'access-control-allow-methods': 'GET, HEAD, PUT, OPTIONS' }); res.end(); return; }
    const path = decodeURIComponent(new URL(req.url ?? '/', MAP_STANDIN_ORIGIN).pathname);
    const send = (status: number, type: string, body: string | Uint8Array) => { res.writeHead(status, { ...head, 'content-type': type }); res.end(body); };
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/__glyphs\/([^/]+)\/(\d+-\d+)$/)) && req.method === 'PUT') {
      const parts: Buffer[] = [];
      for await (const c of req) parts.push(c as Buffer);
      lettering.set(`${m[1]}|${m[2]}`, Buffer.concat(parts));
      return send(200, 'text/plain', 'kept');
    }
    if ((m = path.match(/^\/t\/([\w-]+)(\/.*)$/))) {
      const e = entry(m[1]), rest = m[2];
      if (delay) await new Promise((r) => setTimeout(r, delay));
      if (e.gone) return send(503, 'text/plain', 'gone');
      if (rest === '/planet') { e.described++; return send(200, 'application/json', description(m[1])); }
      let t: RegExpMatchArray | null;
      if ((t = rest.match(/^\/planet\/standin\/(\d+)\/(\d+)\/(\d+)\.pbf$/))) { e.tiles++; return send(200, 'application/x-protobuf', townTile(+t[1], +t[2], +t[3])); }
      if ((t = rest.match(/^\/fonts\/([^/]+)\/(\d+-\d+)\.pbf$/))) { e.glyphs++; return send(200, 'application/x-protobuf', lettering.get(`${t[1]}|${t[2]}`) ?? emptyGlyphs(t[1], t[2])); }
      other.push(path);
      return send(404, 'text/plain', 'not here');
    }
    if ((m = path.match(/^\/__probe\/([\w-]+)$/))) { entry(m[1]).probes++; return send(200, 'text/plain', 'ok'); }
    if ((m = path.match(/^\/__ledger\/([\w-]+)$/))) return send(200, 'application/json', JSON.stringify(m[1] === 'other' ? other : entry(m[1])));
    if ((m = path.match(/^\/__gone\/([\w-]+)$/))) { entry(m[1]).gone = true; return send(200, 'text/plain', 'gone'); }
    if (path === '/__blank') return send(200, 'text/html', '<!doctype html><title>blank</title>');
    if (path === '/planet' || path.startsWith('/fonts/')) return send(503, 'text/plain', 'no map service here');
    other.push(path);
    return send(404, 'text/plain', 'not here');
  });
}

export default async function startMapServer(): Promise<() => Promise<void>> {
  const server = serve();
  await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(MAP_STANDIN_PORT, () => ok()); });
  return () => new Promise<void>((ok) => server.close(() => ok()));
}
