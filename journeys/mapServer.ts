import { createServer, type Server } from 'node:http';
import { townTile } from './mapStandin';
import { MAP_STANDIN_ORIGIN, MAP_STANDIN_PORT } from './standinOrigin';

/**
 * The map stand-in's own web server (10 Dec 2026), started once for the whole run (playwright.config.ts, globalSetup).
 * It serves the made-up town's tiles to the map engine's workers, which fetch them directly on every browser engine
 * (Playwright's Apple engine does not show a worker's request to page.route, so a stand-in made of routes never saw
 * them). Each journey has its own tile address, /planet/standin/<token>/{z}/{x}/{y}.pbf, named in the description the
 * journey hands its page (journeys/mapStandin.ts), and the server counts that journey's tiles alone.
 *
 *   /planet, /fonts/...                 refused (503): the map service is reached only where a journey answers for it
 *   /planet/standin/<token>/z/x/y.pbf   a tile of the made-up town (refused once the journey's service is gone)
 *   /__probe/<token>                    "ok", counted: a request from a worker, for the journeys' probe
 *   /__blank                            an empty page on this server, for the probe in a page with no routes at all
 *   /__ledger/<token>                   what was served for a journey: { tiles, probes, gone }
 *   /__gone/<token>                     the journey's map service goes away
 *   anything else                       404, and noted under /__ledger/other
 *
 * Every answer carries Access-Control-Allow-Origin: *, as OpenFreeMap's do: the site is served from another port.
 */
interface Entry { tiles: number; probes: number; gone: boolean }
const book = new Map<string, Entry>();
const entry = (t: string) => { let e = book.get(t); if (!e) { e = { tiles: 0, probes: 0, gone: false }; book.set(t, e); } return e; };
const other: string[] = [];

function serve(): Server {
  const delay = Number(process.env.MAP_STANDIN_DELAY_MS ?? 0);
  return createServer(async (req, res) => {
    const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'cache-control': 'no-store' };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...head, 'access-control-allow-methods': 'GET, HEAD, OPTIONS' }); res.end(); return; }
    const path = new URL(req.url ?? '/', MAP_STANDIN_ORIGIN).pathname;
    const send = (status: number, type: string, body: string | Uint8Array) => { res.writeHead(status, { ...head, 'content-type': type }); res.end(body); };
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/planet\/standin\/([\w-]+)\/(\d+)\/(\d+)\/(\d+)\.pbf$/))) {
      const e = entry(m[1]);
      if (delay) await new Promise((r) => setTimeout(r, delay));
      if (e.gone) return send(503, 'text/plain', 'gone');
      e.tiles++;
      return send(200, 'application/x-protobuf', townTile(+m[2], +m[3], +m[4]));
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
