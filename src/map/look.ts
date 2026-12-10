/**
 * Antogo's maps (9 Dec 2026): every map is drawn with MapLibre from OpenFreeMap's vector tiles, in Antogo Cockpit's
 * vibrant style, copied from Cockpit (src/cockpit/map/style.ts; scripts/drift.mjs keeps the copy honest). This file holds
 * what is Antogo's own: which of Cockpit's looks each of Antogo's looks takes, the credit, and where the tiles come from.
 *
 * Antogo's day look takes Cockpit's Day map and its night look Cockpit's Night map. Black and Red night are for riding
 * and are not used here, nor is 3D. The activity page draws the page map (names, landmarks, full-strength streets); the
 * small pictures draw the quiet thumbnail (no names, fainter streets).
 */
import type { MapTheme } from '../cockpit/map/style';

export type { MapTheme };

/** Cockpit's map look for one of Antogo's looks. */
export const mapLook = (theme: 'dark' | 'light'): MapTheme => (theme === 'light' ? 'day' : 'night');

/** The one host the maps are fetched from: tiles, lettering and the tiles' description. Nothing else is asked for. */
export const MAP_HOST = 'tiles.openfreemap.org';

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
