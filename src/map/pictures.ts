/**
 * The small map pictures (9 Dec 2026): each ride's quiet map, drawn once per look and kept on this device as a picture,
 * so a month of rides opens as quickly as before and with no connection once its pictures exist.
 *
 * - Drawn through one map kept off screen, one picture after another, the ones on screen first; never one map per
 *   picture (a page may hold only a few live maps). Between pictures the page is given back its time, so it never
 *   freezes. Until a picture is ready, the page shows the ride's line on a plain ground.
 * - Kept in this device's own store ("antogo-map-pictures"), never synced or backed up: it can always be drawn again.
 *   The store is capped (PICTURES_CAP_BYTES): past it, the pictures not looked at for longest go first.
 * - A picture is drawn only when the map came whole: one with missing pieces is not kept, and is tried again later.
 * - Only the areas of rides being shown are asked for, as anyone looking at the map would. Nothing is downloaded ahead
 *   or in bulk (OpenFreeMap's terms).
 * - Pictures of an older drawing of the map (a new MAP_STYLE_VERSION, or a new PICTURES_VERSION here) are cleared the
 *   first time the store is opened after the update, and so is the old map's store of tiles (the "map-tiles" cache of
 *   the web version, before 9 Dec 2026).
 */
import Dexie, { type Table } from 'dexie';
import { MAP_STYLE_VERSION } from '../cockpit/map/style';
import { boundsOf, pictureFrame, PICTURE, type Frame, type PictureSize } from './frame';
import { antogoStyle, canDrawMaps, mapEngine, MAP_ORIGIN, type MapTheme } from './look';

/** Raised when Antogo's own way of drawing the pictures changes. */
export const PICTURES_VERSION = 1;
export const VERSION = `${MAP_STYLE_VERSION}.${PICTURES_VERSION}`;
/** The most the kept pictures may take on this device. A year of rides in both looks takes a few megabytes. */
export const PICTURES_CAP_BYTES = 40 * 1024 * 1024;
/** How long one picture may take to draw before it is left for another time (ms), and how many times it is tried while
 *  the map service answers (a slow moment, a piece of the map that did not come). */
const DRAW_WAIT_MS = 15000;
const TRIES = 3;
/** A pause between pictures, so the page keeps its own time (ms). */
const BREATHER_MS = 16;
/** How often a kept picture's "last looked at" is brought up to date (ms): no write on every look. */
const SEEN_EVERY_MS = 24 * 3600 * 1000;

interface Kept { key: string; v: string; fp: string; frame: Frame; data: ArrayBuffer; type: string }
interface Size { key: string; v: string; bytes: number; seen: number }

class PictureDb extends Dexie {
  pictures!: Table<Kept, string>;
  sizes!: Table<Size, string>;
  constructor() {
    super('antogo-map-pictures');
    this.version(1).stores({ pictures: 'key, v', sizes: 'key, seen, v' });
  }
}
let store: PictureDb | undefined;
let opened: Promise<PictureDb> | undefined;
function pictureDb(): Promise<PictureDb> {
  opened ??= (async () => {
    store = new PictureDb();
    // Once after an update that changes the drawing: the old pictures go, and the old map's kept tiles with them.
    const stale = await store.sizes.where('v').notEqual(VERSION).primaryKeys();
    if (stale.length) await store.transaction('rw', store.pictures, store.sizes, async () => { await store!.pictures.bulkDelete(stale); await store!.sizes.bulkDelete(stale); });
    void clearOldMapTiles();
    return store;
  })();
  return opened;
}

/** The store itself, for tests. */
export const pictureStore = pictureDb;

/** The web version kept the old map's tiles in its own store; they are not used any more. */
export async function clearOldMapTiles(): Promise<void> {
  try { if (typeof caches !== 'undefined') await caches.delete('map-tiles'); } catch { /* not there */ }
}

/** A short fingerprint of a ride's line, so a corrected route is drawn again. */
export function fingerprint(route: ReadonlyArray<readonly [number, number]>): string {
  let h = 2166136261;
  for (const [a, b] of route) for (const v of [Math.round(a * 1e5), Math.round(b * 1e5)]) { h ^= v; h = Math.imul(h, 16777619) >>> 0; }
  return `${route.length}:${h.toString(36)}`;
}

export const pictureKey = (id: string, look: MapTheme, size: PictureSize) => `${id}|${look}|${size}`;

export interface Picture { url: string; frame: Frame }

/* ---------- what is in memory, and what is waiting to be drawn ---------- */

const shown = new Map<string, Picture>();            // key → a picture ready to show (its address in memory)
const SHOWN_MAX = 400;
function remember(key: string, p: Picture) {
  shown.delete(key); shown.set(key, p);
  while (shown.size > SHOWN_MAX) { const [k, old] = shown.entries().next().value as [string, Picture]; shown.delete(k); URL.revokeObjectURL(old.url); }
}

interface Job { key: string; look: MapTheme; route: ReadonlyArray<readonly [number, number]>; fp: string; size: PictureSize; wanted: Set<(p: Picture, justDrawn?: boolean) => void>; visible: () => boolean; tries: number }
const jobs = new Map<string, Job>();
/** Pictures that could not be drawn this time (no connection, or the map came back incomplete); tried again once the
 *  device is back online, or the next time the app is opened. */
const missed = new Set<string>();
if (typeof window !== 'undefined') window.addEventListener('online', () => { missed.clear(); pump(); });

/** Counts, for the journeys and the report: pictures drawn, and pictures taken from the store, since the page opened;
 *  and, when one could not be drawn, why (the last reason), so a journey that fails can say what happened. */
export const pictureCounts: { drawn: number; kept: number; failed: number; why?: string } = { drawn: 0, kept: 0, failed: 0 };
if (typeof window !== 'undefined') (window as unknown as { __antogoMapPictures?: typeof pictureCounts }).__antogoMapPictures = pictureCounts;

/**
 * Ask for a ride's picture. `got` is called with it now or later (at most once); nothing is called when it cannot be
 * had. `visible` says whether the box is on screen now, so those are drawn first. Returns a function to stop asking.
 */
export function askPicture(id: string, look: MapTheme, size: PictureSize, route: ReadonlyArray<readonly [number, number]>, visible: () => boolean, got: (p: Picture, justDrawn: boolean) => void): () => void {
  const key = pictureKey(id, look, size), fp = fingerprint(route);
  const ready = shown.get(key);
  if (ready && (ready as Picture & { fp?: string }).fp === fp) { got(ready, false); return () => {}; }
  let alive = true;
  const once = (p: Picture, justDrawn = false) => { if (alive) { alive = false; got(p, justDrawn); } };
  void (async () => {
    const kept = await fromStore(key, fp).catch(() => undefined);
    // Counted as it is read, whether or not the box that asked is still on the page: it is in memory from now on, and the
    // next box to ask for it takes it from there (24 Dec 2026: a page reloaded in place asks, and may be left at once).
    if (kept) pictureCounts.kept++;
    if (!alive) return;
    if (kept) { once(kept); return; }
    if (missed.has(key)) return;
    if (!canDrawMaps()) { pictureCounts.why = 'this device cannot draw maps (no WebGL)'; return; }
    const j = jobs.get(key);
    if (j) j.wanted.add(once);
    else { jobs.set(key, { key, look, route, fp, size, wanted: new Set([once]), visible, tries: 0 }); pump(); }
  })();
  return () => { alive = false; const j = jobs.get(key); if (j) { j.wanted.delete(once); if (!j.wanted.size) jobs.delete(key); } };
}

/** A picture already in memory, for the first draw of a box (no flash of the plain ground on a page seen before). */
export function shownPicture(id: string, look: MapTheme, size: PictureSize, route: ReadonlyArray<readonly [number, number]>): Picture | undefined {
  const p = shown.get(pictureKey(id, look, size)) as (Picture & { fp?: string }) | undefined;
  return p && p.fp === fingerprint(route) ? p : undefined;
}

async function fromStore(key: string, fp: string): Promise<Picture | undefined> {
  const s = await pictureDb();
  const k = await s.pictures.get(key);
  if (!k || k.v !== VERSION || k.fp !== fp) return undefined;
  const p: Picture & { fp: string } = { url: URL.createObjectURL(new Blob([k.data], { type: k.type })), frame: k.frame, fp };
  remember(key, p);
  const now = Date.now();
  void s.sizes.get(key).then((z) => { if (z && now - z.seen > SEEN_EVERY_MS) void s.sizes.update(key, { seen: now }); }).catch(() => {});
  return p;
}

async function keep(job: Job, frame: Frame, blob: Blob): Promise<Picture> {
  const data = await blob.arrayBuffer();
  const p: Picture & { fp: string } = { url: URL.createObjectURL(blob), frame, fp: job.fp };
  remember(job.key, p);
  try {
    const s = await pictureDb();
    await s.transaction('rw', s.pictures, s.sizes, async () => {
      await s.pictures.put({ key: job.key, v: VERSION, fp: job.fp, frame, data, type: blob.type });
      await s.sizes.put({ key: job.key, v: VERSION, bytes: data.byteLength, seen: Date.now() });
    });
    await trim(s);
  } catch { /* a full or refused store: the picture shows now, and is drawn again another time */ }
  return p;
}

/** Keep the store under its cap: the pictures not looked at for longest go first, down to nine tenths of it. Today's
 *  large picture is shown on the day only, so no more than LARGE_KEPT of those are kept. */
const LARGE_KEPT = 14;
export async function trim(s?: PictureDb, cap = PICTURES_CAP_BYTES): Promise<number> {
  s ??= await pictureDb();
  const all = await s.sizes.orderBy('seen').toArray();
  let total = all.reduce((t, z) => t + z.bytes, 0);
  const large = all.filter((z) => z.key.endsWith('|large'));
  const out: string[] = large.slice(0, Math.max(0, large.length - LARGE_KEPT)).map((z) => z.key);
  total -= large.slice(0, out.length).reduce((t, z) => t + z.bytes, 0);
  if (total > cap) for (const z of all) { if (total <= cap * 0.9) break; if (out.includes(z.key)) continue; out.push(z.key); total -= z.bytes; }
  if (!out.length) return total;
  await s.transaction('rw', s.pictures, s.sizes, async () => { await s!.pictures.bulkDelete(out); await s!.sizes.bulkDelete(out); });
  return total;
}

/** How much the kept pictures take, and how many there are. */
export async function pictureStoreSize(): Promise<{ count: number; bytes: number }> {
  const s = await pictureDb();
  const all = await s.sizes.toArray();
  return { count: all.length, bytes: all.reduce((t, z) => t + z.bytes, 0) };
}

/* ---------- the one map that draws them ---------- */

/** Something the pictures wait for before drawing (the rides' details still being fetched), for at most HOLD_MAX_MS. */
let hold: () => boolean = () => false;
const HOLD_MAX_MS = 4000;
export function holdPicturesWhile(fn: () => boolean): void { hold = fn; }

/** Wait for a moment the page is not using (at most IDLE_WAIT_MS). */
const IDLE_WAIT_MS = 400;
const idle = () => new Promise<void>((r) => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }; if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: IDLE_WAIT_MS }); else setTimeout(r, BREATHER_MS); });

/** How many pictures are drawn at once: a few, each through its own map kept off screen (never one map per picture). */
const AT_ONCE = 2;
const taken = new Set<string>();
function next(): Job | undefined {
  let pick: Job | undefined;
  for (const j of jobs.values()) { if (missed.has(j.key) || taken.has(j.key)) continue; if (j.visible()) return j; pick ??= j; }
  return pick;
}

function pump() {
  if (typeof document === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  while (taken.size < AT_ONCE) {
    const job = next();
    if (!job) return;
    taken.add(job.key);
    void (async () => {
      // Begun when the page has a moment to spare, so opening a page is never slowed by its pictures: after the rides'
      // own details have come (see holdPicturesWhile), and in an idle moment.
      for (let waited = 0; hold() && waited < HOLD_MAX_MS; waited += 100) await new Promise((r) => setTimeout(r, 100));
      await idle();
      try {
        const got = await draw(job);
        if (got.blob && got.frame) {
          pictureCounts.drawn++;
          const p = await keep(job, got.frame, got.blob);
          for (const fn of jobs.get(job.key)?.wanted ?? []) fn(p, true);
          jobs.delete(job.key);
        } else if (got.service && ++job.tries < TRIES && jobs.has(job.key)) {
          // The service answers: try again after the others (moved to the back of the line).
          jobs.delete(job.key); jobs.set(job.key, job);
        } else { pictureCounts.failed++; missed.add(job.key); jobs.delete(job.key); }
      } catch { missed.add(job.key); jobs.delete(job.key); }
      await new Promise((r) => setTimeout(r, BREATHER_MS));
      taken.delete(job.key);
      pump();
    })();
  }
}

type MapLibre = typeof import('maplibre-gl');
interface Drawer { m: import('maplibre-gl').Map; box: HTMLDivElement; look: MapTheme; ratio: number; errors: number; busy: boolean; stale?: boolean; why?: string }

/**
 * The off-screen map's options. The picture is read from the map's canvas after it has drawn, so the canvas must keep
 * what it drew (`preserveDrawingBuffer`). MapLibre 5 takes that among `canvasContextAttributes`; given anywhere else it
 * is ignored, and Apple's engine (unlike Chrome's) then hands back a cleared canvas: an empty picture (10 Dec 2026).
 */
export const DRAWER_OPTIONS = {
  interactive: false, attributionControl: false, fadeDuration: 0, center: [0, 0], zoom: 2, maxPitch: 0, renderWorldCopies: false,
  canvasContextAttributes: { preserveDrawingBuffer: true },
} as const satisfies Partial<import('maplibre-gl').MapOptions>;
const drawers: Drawer[] = [];
let broken = false;
// Back online: the maps start afresh, so one that could not fetch the map's description fetches it again.
if (typeof window !== 'undefined') window.addEventListener('online', () => { for (const d of [...drawers]) { if (d.busy) d.stale = true; else drop(d); } });
function drop(d: Drawer) { try { d.m.remove(); } catch { /* gone */ } d.box.remove(); const k = drawers.indexOf(d); if (k >= 0) drawers.splice(k, 1); }

/** The town and water names that Cockpit's quiet thumbnail keeps are left out of Antogo's small pictures, which carry no
 *  names at all (brief of 9 Dec, 2): in a calendar cell a name is only ever a cut-off word. The shared style itself is
 *  not changed; its layers are hidden here. */
export const UNNAMED = ['place-name', 'water-name', 'water-name-line'];
function nameless(m: import('maplibre-gl').Map) { for (const id of UNNAMED) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none'); }

/** A free map to draw with, in the look asked for: one kept from before, or a new one while there are fewer than AT_ONCE. */
async function aDrawer(ml: MapLibre, look: MapTheme, ratio: number): Promise<Drawer> {
  let d = drawers.find((x) => !x.busy && !x.stale && x.look === look && x.ratio === ratio) ?? drawers.find((x) => !x.busy && !x.stale && x.ratio === ratio);
  if (!d && drawers.length >= AT_ONCE) { const old = drawers.find((x) => !x.busy); if (old) drop(old); }
  if (!d) {
    const box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:fixed;left:-12000px;top:0;width:200px;height:120px;pointer-events:none;visibility:visible;';
    document.body.appendChild(box);
    const m = new ml.Map({ container: box, style: antogoStyle(look, { thumb: true }), ...DRAWER_OPTIONS, pixelRatio: ratio });
    const made: Drawer = { m, box, look, ratio, errors: 0, busy: true };
    drawers.push(made);
    m.on('error', (e: { error?: { message?: string } }) => { made.errors++; made.why ??= e.error?.message; });
    // A lost drawing context (the device took it back): this map is dropped, and another made when next needed.
    m.getCanvas().addEventListener('webglcontextlost', () => drop(made));
    await new Promise<void>((r) => (m.isStyleLoaded() ? r() : m.once('style.load', () => r())));
    nameless(m);
    return made;
  }
  d.busy = true;
  if (d.look !== look) {
    d.look = look;
    const m = d.m;
    await new Promise<void>((r) => { m.once('style.load', () => r()); m.setStyle(antogoStyle(look, { thumb: true }), { diff: false }); });
    nameless(m);
  }
  return d;
}

/** A picture, or why there is none: `service` is true when the map service answered (so trying again may help). */
async function draw(job: Job): Promise<{ frame?: Frame; blob?: Blob; service?: boolean }> {
  if (broken) return {};
  let ml: MapLibre;
  try { ml = await mapEngine(); } catch (e) { pictureCounts.why = `the map engine did not load: ${(e as Error)?.message ?? e}`; return {}; }
  let d: Drawer;
  try { d = await aDrawer(ml, job.look, PICTURE[job.size].pixelRatio); } catch (e) { broken = true; pictureCounts.why = `the map could not be started: ${(e as Error)?.message ?? e}`; return {}; }
  try {
    const frame = pictureFrame(boundsOf(job.route), job.size);
    d.box.style.width = `${frame.w}px`; d.box.style.height = `${frame.h}px`;
    d.m.resize();
    d.errors = 0;
    d.m.jumpTo({ center: [frame.lng, frame.lat], zoom: frame.zoom });
    const done = await new Promise<boolean>((r) => {
      const t = setTimeout(() => { d.m.off('idle', idle); r(false); }, DRAW_WAIT_MS);
      const idle = () => { clearTimeout(t); r(true); };
      d.m.once('idle', idle);
      d.m.triggerRepaint();
    });
    const service = hasTiles(d.m);
    if (!done || d.errors || !d.m.areTilesLoaded() || !service) {
      pictureCounts.why = !service ? 'the map service did not answer' : !done ? 'the map did not finish drawing in time' : d.errors ? `the map came with errors: ${d.why ?? 'unknown'}` : 'pieces of the map were missing';
      return { service };
    }
    // A canvas that kept nothing (no picture at all, where the map's ground is always drawn) is never kept as a picture.
    if (!drewSomething(d.m.getCanvas())) { pictureCounts.why = 'the map canvas came back empty'; return { service }; }
    const blob = await snapshot(d.m.getCanvas());
    if (!blob) pictureCounts.why = 'the map canvas could not be read';
    return blob ? { frame, blob } : { service };
  } finally { d.busy = false; if (d.stale) drop(d); }
}

/** Whether the canvas holds a drawing: its middle pixel is not the cleared, see-through nothing (the map's ground is opaque). */
export function drewSomething(c: HTMLCanvasElement): boolean {
  try {
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;   // not readable here: the picture itself is the test
    const px = new Uint8Array(4);
    gl.readPixels(Math.floor(gl.drawingBufferWidth / 2), Math.floor(gl.drawingBufferHeight / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px[3] > 0;
  } catch { return true; }
}

/** The canvas as a JPEG, read at once: toBlob where it works, else the same picture through toDataURL. */
function snapshot(c: HTMLCanvasElement): Promise<Blob | null> {
  const viaUrl = () => {
    try {
      const url = c.toDataURL('image/jpeg', 0.8);
      const bin = atob(url.slice(url.indexOf(',') + 1));
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out.length > 0 ? new Blob([out], { type: 'image/jpeg' }) : null;
    } catch { return null; }
  };
  return new Promise<Blob | null>((r) => {
    try { c.toBlob((b) => r(b && b.size > 0 ? b : viaUrl()), 'image/jpeg', 0.8); } catch { r(viaUrl()); }
  });
}

/** Whether the map's source actually loaded (its description came from the map service): a plain ground is no picture. */
function hasTiles(m: import('maplibre-gl').Map): boolean {
  const src = m.getSource('osm') as unknown as { tiles?: string[] } | undefined;
  return !!src && Array.isArray(src.tiles) && src.tiles.some((t) => t.startsWith(`${MAP_ORIGIN}/`));
}

/** The sizes there are, for tests. */
export const PICTURE_SIZES: PictureSize[] = ['small', 'large'];
