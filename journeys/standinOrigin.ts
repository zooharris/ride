/**
 * Where the journeys' map stand-in answers (10 Dec 2026): a real web server on this machine (journeys/mapServer.ts,
 * started once for the whole run), so that requests the map engine makes from its workers reach it on every browser
 * engine (Playwright's Apple engine does not show a worker's request to page.route). The journeys' own build of the site
 * takes its maps from here (VITE_MAP_ORIGIN, set by playwright.config.ts); the published build never does.
 */
export const MAP_STANDIN_PORT = Number(process.env.MAP_STANDIN_PORT ?? 4174);
export const MAP_STANDIN_ORIGIN = `http://localhost:${MAP_STANDIN_PORT}`;
/** Where a journey hands its page its own map service's token (localStorage). Read only by the journeys' own build. */
export const MAP_STANDIN_KEY = 'antogo-journeys-map';
