import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { cachedRecording, corrected, keepThumb, onThumbKept, thumbHasPicture } from '../sync/ownService';
import { db, STREAMS_VERSION } from '../data/db';
import { buildThumb, THUMB_VERSION, type Thumb } from '../data/thumbs';
import type { Profile, Ride, Workout } from '../engine/types';
import { rideHrZones, ridePowerZones, zoneAt } from '../engine/zones';
import { credentials } from '../sync/syncService';
import { fetchThumbStreams } from '../sync/intervals';
import { ZONE_VAR } from './Profile';
import { KindDot } from './screens/Plan';
import { INK, ROUTE_INK } from '../cockpit/map/style';
import { boundsOf, pictureSizeFor, placeIn } from '../map/frame';
import { MAP_CREDIT } from '../map/look';
import { askPicture, fingerprint, holdPicturesWhile, shownPicture, type Picture } from '../map/pictures';
import { useMapLook } from './useMapLook';

/* ---------- getting an activity's picture: from this device (its recording or its own file), else once from Intervals.icu ---------- */

const pictured = (r: Ride) => !r.notTraining && !r.log && r.sport !== 'strength' && r.sport !== 'mobility';
const memo = new Map<string, Thumb | null>();
const waiting = new Map<string, Set<(t: Thumb | null) => void>>();
/** Every box on screen, by activity: told when a picture is kept for it later (a file arriving while the list is open). */
const showing = new Map<string, Set<(t: Thumb | null) => void>>();
const failed = new Set<string>();
const queue: string[] = [];
let running = 0;
const PARALLEL = 2;

function settle(id: string, t: Thumb | null) {
  memo.set(id, t);
  waiting.get(id)?.forEach((fn) => fn(t));
  waiting.delete(id);
}

// A picture kept from a file as it came in (any route) replaces whatever the box had.
onThumbKept((t) => { failed.delete(t.id); memo.set(t.id, t); showing.get(t.id)?.forEach((fn) => fn(t)); });

/**
 * In order (15 Dec 2026): a picture already kept; the recording cached on this device; the activity's own file kept on
 * this device (a ride that came as a file, by any route, has nothing at Intervals.icu); and only then, once, Intervals.icu.
 * A kept picture with nothing in it (Intervals.icu passed the activity on without its detail) is tried again from the
 * file, never from Intervals.icu again.
 */
async function load(id: string): Promise<Thumb | null> {
  const kept = await db.thumbs.get(id);
  const current = kept && kept.v === THUMB_VERSION ? kept : undefined;
  if (current && thumbHasPicture(current)) return current;
  // A recording already opened on this device has everything needed.
  const st = await cachedRecording(id);
  let empty = current;
  if (st && (st.v ?? 0) >= 2 && (st.v ?? 0) <= STREAMS_VERSION) {
    const t = buildThumb(id, st);
    if (thumbHasPicture(t)) { await db.thumbs.put(t); return t; }
    empty = t;
  }
  const fromFile = await keepThumb(id);
  if (fromFile) return fromFile;
  // Known to have nothing to draw: kept as such, and Intervals.icu is not asked again.
  if (empty) { if (empty !== current) await db.thumbs.put(empty); return empty; }
  const c = await credentials();
  if (!c) return null;
  const t = buildThumb(id, await corrected(id, await fetchThumbStreams(c, id)));
  await db.thumbs.put(t);
  return t;
}

// The map pictures wait while the rides' details are still coming, so a month's boxes fill first (9 Dec 2026).
holdPicturesWhile(() => running > 0 || queue.length > 0);

function pump() {
  while (running < PARALLEL && queue.length) {
    const id = queue.shift()!;
    running++;
    load(id).then((t) => settle(id, t)).catch(() => { failed.add(id); settle(id, null); }).finally(() => { running--; pump(); });
  }
}

/** The picture for a done activity; undefined while it is being fetched, null when there is none to be had. */
export function useThumb(r: Ride | undefined): Thumb | null | undefined {
  const id = r && pictured(r) ? r.id : undefined;
  const [t, setT] = useState<Thumb | null | undefined>(id ? memo.get(id) : null);
  useEffect(() => {
    if (!id) { setT(null); return; }
    let alive = true;
    const fn = (x: Thumb | null) => { if (alive) setT(x); };
    if (!showing.has(id)) showing.set(id, new Set());
    showing.get(id)!.add(fn);
    const done = () => { alive = false; waiting.get(id)?.delete(fn); showing.get(id)?.delete(fn); if (!showing.get(id)?.size) showing.delete(id); };
    if (memo.has(id)) { setT(memo.get(id)); return done; }
    if (failed.has(id)) { setT(null); return done; }
    setT(undefined);
    if (!waiting.has(id)) { waiting.set(id, new Set()); queue.push(id); pump(); }
    waiting.get(id)!.add(fn);
    return done;
  }, [id]);
  return t;
}

/* ---------- the pictures ---------- */

/** A box's size in points, kept current as it changes (a month cell is narrower on a phone, and shorter by its CSS). */
function useBox<T extends HTMLElement>(w0: number, h0: number): [preact.RefObject<T>, number, number] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<[number, number]>([w0, h0]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const r = el.getBoundingClientRect(); const w = Math.round(r.width), h = Math.round(r.height); if (w > 0 && h > 0) setSize((o) => (o[0] === w && o[1] === h ? o : [w, h])); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size[0], size[1]];
}

/** Whether a box is on screen (or nearly), so its picture is drawn before those further down. */
function useOnScreen(ref: preact.RefObject<HTMLElement>): preact.RefObject<boolean> {
  const seen = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { seen.current = true; return; }
    const io = new IntersectionObserver((es) => { seen.current = es.some((e) => e.isIntersecting); }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return seen;
}

/**
 * The ride's route on its small map (9 Dec 2026): the quiet map (no names, faint streets) as a picture drawn once and
 * kept on this device (src/map/pictures.ts), with the ride's line drawn over it. Until the picture is ready, and
 * wherever it cannot be had, the line shows on a plain ground; it is never an empty box.
 */
export function RouteThumb({ thumb, height, width }: { thumb: Thumb & { route: Array<[number, number]> }; height: number; width?: number }) {
  const [ref, measuredW, measuredH] = useBox<HTMLDivElement>(width ?? 160, height);
  const W = width ?? measuredW, H = measuredH || height;
  const route = thumb.route;
  const look = useMapLook();
  const size = pictureSizeFor(H);
  const fp = useMemo(() => fingerprint(route), [route]);
  const b = useMemo(() => boundsOf(route), [route]);
  const onScreen = useOnScreen(ref);
  const [pic, setPic] = useState<Picture | undefined>(() => shownPicture(thumb.id, look, size, route));
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    setPic(shownPicture(thumb.id, look, size, route));
    return askPicture(thumb.id, look, size, route, () => !!onScreen.current, (p, drawn) => { setPic(p); setFresh(drawn); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thumb.id, look, size, fp]);
  const at = placeIn(pic?.frame ?? { lng: 0, lat: 0, zoom: 0, w: 0, h: 0 }, b, route, W, H);
  const pts = at.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [sx, sy] = at.points[0];
  const ink = ROUTE_INK[look];
  const big = size === 'large';
  return (
    <div class={`route-thumb${pic ? ' has-map' : ''}`} ref={ref} style={`height:${height}px${width ? `;width:${width}px` : ''}${pic ? `;background:${INK[look].ground}` : ''}`} aria-hidden="true" data-map-picture={pic ? 'ready' : 'line'}>
      {pic && <img class={`rt-map${fresh ? ' fresh' : ''}`} src={pic.url} alt="" decoding="async" style={`left:${at.left.toFixed(1)}px;top:${at.top.toFixed(1)}px;width:${at.width.toFixed(1)}px;height:${at.height.toFixed(1)}px`} />}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <polyline points={pts} fill="none" stroke={pic ? ink.edge : 'var(--rt-halo)'} stroke-width={big ? 6 : 4.4} stroke-linejoin="round" stroke-linecap="round" />
        <polyline points={pts} fill="none" stroke={pic ? ink.route : 'var(--rt-line)'} stroke-width={big ? 3.4 : 2.4} stroke-linejoin="round" stroke-linecap="round" />
        <circle cx={sx.toFixed(1)} cy={sy.toFixed(1)} r={big ? 4 : 2.9} fill="var(--good)" stroke={pic ? ink.edge : 'var(--rt-halo)'} stroke-width="1.2" />
      </svg>
      {/* The map data's license asks for its credit wherever the map shows: a short one where there is room (9 Dec 2026). A
          picture too small to carry one (a phone's month cell) is covered by Help's Map data page, as thumbnails may be. */}
      {pic && W >= 64 && H >= 40 && <span class="rt-credit" title={MAP_CREDIT}>{W >= 300 && H >= 100 ? '© OpenStreetMap © OpenMapTiles' : W >= 120 && H >= 48 ? '© OpenStreetMap' : '© OSM'}</span>}
    </div>
  );
}

/** The effort through a ride without a route: power (or heart rate) in even slices of time, each coloured by its zone, in the style of the ride diagrams. */
export function EffortThumb({ thumb, profile, height }: { thumb: NonNullable<Thumb['profile']>; profile: Profile; height: number }) {
  const v = thumb.values, N = v.length;
  const threshold = thumb.basis === 'power' ? profile.ftp : profile.lthr;
  if (!v.some((x) => x > 0)) return null;
  // With no threshold known the ride is in no zone: the same shape against its own highest value, in one plain color, with no line for a threshold (24 Dec 2026).
  const zones = !threshold ? undefined : thumb.basis === 'power' ? ridePowerZones(profile) : rideHrZones(profile);
  const top = Math.max(threshold * (thumb.basis === 'power' ? 1.25 : 1.08), ...v);
  const floor = thumb.basis !== 'hr' ? 0 : threshold ? threshold * 0.55 : Math.min(...v.filter((x) => x > 0)) * 0.75;   // heart rate never falls to zero: start the scale where easy riding sits
  return (
    <div class="profile effort-thumb" aria-hidden="true">
      <svg viewBox={`0 0 ${N} ${height}`} preserveAspectRatio="none" style={`height:${height}px`}>
        {zones && <line x1="0" x2={N} y1={height - ((threshold - floor) / (top - floor)) * height} y2={height - ((threshold - floor) / (top - floor)) * height} stroke="var(--line-2)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" />}
        {v.map((x, i) => {
          if (!x) return null;
          const h = Math.max(1.5, ((x - floor) / (top - floor)) * height);
          const zone = zones ? zoneAt(x, threshold, zones) : 1;
          return <rect key={i} x={i} y={height - h} width={1.04} height={h} fill={ZONE_VAR[zone - 1]} />;
        })}
      </svg>
    </div>
  );
}

/**
 * The small picture of a done activity, by one rule (first match wins): its
 * route on a map; for a ride without GPS, its effort shape; for anything else
 * (strength, mobility, a walk or run without GPS), the kind's tile. `width`
 * fixes the size (list rows); without it the picture fills its box (month
 * cells), where the kind's tile is left out because the item already shows the
 * kind's icon beside its name. Exercise pictures appear only where they are
 * big enough to read (Today's main card, the session and workout pages,
 * Library, the done record), never here.
 */
export function ActivityPicture({ ride, profile, height, width }: { ride: Ride; w?: Workout; profile: Profile; height: number; width?: number }) {
  const t = useThumb(ride);
  const kind = ride.sport === 'other' ? 'ride' : ride.sport;
  const tile = width ? <span class="act-pic" style={`width:${width}px;height:${height}px`}><KindDot kind={kind} big /></span> : null;
  if (ride.sport === 'strength' || ride.sport === 'mobility') return tile;
  if (t === undefined) return <span class="act-pic skeleton" style={`height:${height}px${width ? `;width:${width}px` : ''}`} />;
  if (t?.route) return <span class="act-pic" style={width ? `width:${width}px` : ''}><RouteThumb thumb={t as Thumb & { route: Array<[number, number]> }} height={height} width={width} /></span>;
  if (kind === 'ride' && t?.profile) return <span class="act-pic eff" style={`height:${height}px${width ? `;width:${width}px` : ''}`}><EffortThumb thumb={t.profile} profile={profile} height={height - 6} /></span>;
  return tile;
}

/** The small tag beside a workout's family on a trainer-only workout (the Ramp Test). */
export function TrainerOnlyTag() {
  return <span class="tag" style="--c:var(--ink-2);white-space:nowrap" title="Ridden on the trainer in the ride player; not sent to your devices">Trainer only</span>;
}
