/**
 * Antogo's maps (9 Dec 2026): every map is drawn with MapLibre from OpenFreeMap's vector tiles, in Antogo Cockpit's
 * vibrant style, copied from Cockpit (src/cockpit/map/style.ts; scripts/drift.mjs keeps the copy honest). This file holds
 * what is Antogo's own: which of Cockpit's looks each of Antogo's looks takes, the credit, and where the tiles come from.
 *
 * Antogo's day look takes Cockpit's Day map and its night look Cockpit's Night map. Black and Red night are for riding
 * and are not used here, nor is 3D. The activity page draws the page map (names, landmarks, full-strength streets); the
 * small pictures draw the quiet thumbnail (no names, fainter streets).
 */
import { mapStyle, type MapTheme } from '../cockpit/map/style';

export type { MapTheme };

/** Cockpit's map look for one of Antogo's looks. */
export const mapLook = (theme: 'dark' | 'light'): MapTheme => (theme === 'light' ? 'day' : 'night');

/** The one host the maps are fetched from: tiles, lettering and the tiles' description. Nothing else is asked for. */
export const MAP_HOST = 'tiles.openfreemap.org';

/**
 * Where the maps are fetched from: OpenFreeMap, in every build a rider gets. The one exception is the journeys' own build
 * of the site (playwright.config.ts builds it into dist-journeys, apart from the published dist), which sets
 * VITE_MAP_ORIGIN to the map stand-in's server on the test machine; there, and only there, a journey hands its page the
 * token of its own map service on that server (journeysMap). In any other build VITE_MAP_ORIGIN is absent, the choice
 * below is made when the site is built, and the code for the journeys is left out of it: nothing a rider or a page does
 * can change where the maps come from (scripts/mapOrigin.mjs checks the published build after every build).
 */
const OPENFREEMAP = `https://${MAP_HOST}`;
export const MAP_ORIGIN: string = import.meta.env.VITE_MAP_ORIGIN ? journeysMap(import.meta.env.VITE_MAP_ORIGIN) : OPENFREEMAP;

/** Only in the journeys' own build: the stand-in's server, under the journey's token when it has given one. */
function journeysMap(server: string): string {
  try { const t = localStorage.getItem('antogo-journeys-map'); return t && /^[\w-]{4,40}$/.test(t) ? `${server}/t/${t}` : server; } catch { return server; }
}

/** Cockpit's map style (shared, unchanged), with its addresses taken from MAP_ORIGIN: the tiles' description, through it
 *  the tiles, and the lettering. In a build for riders it is Cockpit's style as it is. */
export function antogoStyle(look: MapTheme, opts?: Parameters<typeof mapStyle>[1]): ReturnType<typeof mapStyle> {
  const s = mapStyle(look, opts);
  return MAP_ORIGIN === OPENFREEMAP ? s : JSON.parse(JSON.stringify(s).split(OPENFREEMAP).join(MAP_ORIGIN));
}

/** The credit, in words, for the small pictures' tooltips and Help. The live map's own credit comes from OpenFreeMap. */
export const MAP_CREDIT = 'Map data © OpenStreetMap contributors, © OpenMapTiles, map tiles by OpenFreeMap';

/** Links for the "Map data" page in Help, and About and legal. */
export const MAP_LINKS = {
  osmCopyright: 'https://www.openstreetmap.org/copyright',
  odbl: 'https://opendatacommons.org/licenses/odbl/',
  openMapTiles: 'https://openmaptiles.org/',
  openFreeMap: 'https://openfreemap.org/',
} as const;

/** `.at()` on lists, which the map engine uses and the oldest iPhones and iPads Antogo supports (iOS 15.0 to 15.3) lack:
 *  added there only, in the page and in the engine's own workers. */
const AT = `(function(){function at(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;return n<0||n>=this.length?undefined:this[n];}
[Array,String,Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array].forEach(function(C){if(C&&!C.prototype.at)Object.defineProperty(C.prototype,'at',{value:at,writable:true,configurable:true});});})();`;

/** The map engine, loaded only when a map is first drawn, so pages without a map never wait for it. */
let engine: Promise<typeof import('maplibre-gl')> | undefined;
export function mapEngine(): Promise<typeof import('maplibre-gl')> {
  engine ??= Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]).then(async ([m]) => {
    const ml = (m as unknown as { default?: typeof import('maplibre-gl') }).default ?? m;
    if (!(Array.prototype as { at?: unknown }).at) {
      new Function(AT)();
      await ml.importScriptInWorkers(URL.createObjectURL(new Blob([AT], { type: 'text/javascript' }))).catch(() => undefined);
    }
    return ml;
  });
  // A failed load (the app opened offline before the engine was ever kept) may be tried again later.
  engine.catch(() => { engine = undefined; });
  return engine;
}

/** Whether this device can draw a map at all (it needs WebGL). Asked once. */
let gl: boolean | undefined;
export function canDrawMaps(): boolean {
  if (gl != null) return gl;
  try {
    const c = document.createElement('canvas');
    // Asked as the map engine asks (it needs depth and stencil), so a device that says yes can draw.
    const want = { alpha: true, depth: true, stencil: true, premultipliedAlpha: true };
    const ctx = (c.getContext('webgl2', want) ?? c.getContext('webgl', want)) as WebGLRenderingContext | null;
    gl = !!ctx;
    // Hand the context straight back: a page may hold only a few at once.
    ctx?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { gl = false; }
  return gl;
}
