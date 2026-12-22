/** The screens around the ride: home, sensors, the list of pages and the page editor, past rides, and settings. */
import { Sky, WeatherTile, sceneOf, sceneWords } from './Weather';
import { homeLine } from '../engine/homeLine';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText, field, looksFor } from '../engine/fields';
import { metricsOf } from '../engine/figures';
import { sunTimes } from '../engine/sun';
import type { Live, RideRecord } from '../engine/recorder';
import { hub } from '../hub';
import { ADD_PAGE, BUILDER_MAX_FIELDS, TEMPLATES, WORKOUT_FIELDS, arrangements, layoutFor, applyLayout, newId, starterPages, type Block, type Page, type Size, type Theme, type Units } from '../settings';
import { listRides, listRoutes } from '../store/db';
import type { Route } from '../engine/route';
import type { Workout } from '../cycling/engine/types';
import { workoutSeconds } from '../cycling/engine/workout';
import { suggestToday, type SuggestCard } from '../engine/suggest';
import { DI2_DEFAULT } from '../sources/di2';
import { Header, Logo, NumberField, dateText } from './bits';
import { FieldChooser } from './FieldChooser';
import { rowWeight, rowsOf } from './layout';
import { PageView } from './PageView';
import { tinyLabel } from './Tile';
import { FolderCard, WorkoutBars } from './Workouts';
import { SAVER_LINE } from './RideMenus';
import { THRESHOLDS } from '../engine/thresholds';
import { MAP_SOURCES } from '../map/style';
import { sensorsNow } from './Devices';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

// ── Home ────────────────────────────────────────────────────────────────────

export type Go = (to: 'ride' | 'routes' | 'workouts' | 'sensors' | 'pages' | 'profiles' | 'history' | 'settings' | 'help' | 'menu' | 'weather') => void;

const clock12 = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The picture at the top of the opening page: hills, a road, and the sun where it is in the sky now. */
export interface Look { workout: Workout; basis: 'power' | 'hr'; plannedId?: string; when: string; /** A suggestion: its reason is one line, as on its card. */ brief?: boolean }

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const lenText = (w: Workout) => { const m = Math.round(workoutSeconds(w.blocks) / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

/** A row of cards that swipe sideways, with dots: today's rides, or a suggestion and its alternatives. */
function Swiper({ children, colour }: { children: preact.ComponentChildren[]; colour: string }) {
  const [at, setAt] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div class="swiper" style={{ '--tc': colour }}>
      <div class="swiper-row" ref={ref} onScroll={() => { const el = ref.current; if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth)); }}>{children}</div>
      {children.length > 1 ? <div class="swiper-dots">{children.map((_, i) => <i class={i === at ? 'on' : ''} />)}</div> : null}
    </div>
  );
}

/** One card of Home's Today tile. */
function TodayCard({ cap, title, w, by, reason, onOpen }: { cap: string; title: string; w?: Workout; by?: string; reason?: string; onOpen?: () => void }) {
  return (
    <button class="today-card" onClick={onOpen} disabled={!onOpen}>
      <span class="today-cap">{cap}</span>
      <span class="today-line"><b>{title}</b>{w ? <span class="today-len"><span class="mid">{lenText(w)}</span> {by}</span> : null}</span>
      {w ? <WorkoutBars workout={w} height={24} /> : null}
      {/* One line, always there (empty or not), so every card is the same height. */}
      <small class="today-why">{reason ?? ''}</small>
    </button>
  );
}

/** A small drawing of a route's line, for the Routes tile. */
function RouteLine({ r }: { r: Route }) {
  const n = r.lat.length, step = Math.max(1, Math.floor(n / 80));
  const la = r.lat.filter((_, i) => i % step === 0), lo = r.lon.filter((_, i) => i % step === 0);
  const [a, b, c, d] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const k = Math.cos(((a + b) / 2) * Math.PI / 180), w = (d - c) * k || 1e-6, h = b - a || 1e-6, s = Math.min(88 / w, 40 / h);
  const pts = la.map((y, i) => `${(4 + (lo[i] - c) * k * s + (88 - w * s) / 2).toFixed(1)},${(4 + (b - y) * s + (40 - h * s) / 2).toFixed(1)}`).join(' ');
  return <svg class="tile-art" viewBox="0 0 96 48" aria-hidden="true"><polyline points={pts} fill="none" stroke="#04101f" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" /><polyline points={pts} fill="none" stroke="#FF9636" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" /></svg>;
}

export function Home({ go, look, recovered, onRecovered }: { go: Go; look: (l: Look) => void; recovered?: RideRecord; onRecovered: (keep: boolean) => void }) {
  useHub();
  const l = hub.live, s = hub.settings;
  const [rides, setRides] = useState<RideRecord[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  useEffect(() => { void listRides().then(setRides).catch(() => undefined); void listRoutes().then(setRoutes).catch(() => undefined); }, []);
  const u = s.units === 'imperial';
  const now = new Date(), day = today();
  const hour = now.getHours();
  const greeting = hour < 5 ? 'Good night.' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  // Sunrise and sunset are worked out from where the phone is, until the forecast brings Apple's own.
  const sun = l.lat != null && l.lon != null ? sunTimes(l.lat, l.lon, now) : undefined;
  // The scene: the time of day, the weather now and tonight's moon, from Apple's weather service when there is a forecast.
  const scene = sceneOf(hub.weather, sun?.rise.getTime(), sun?.set.getTime(), now.getTime());
  const left = sun ? (sun.set.getTime() - now.getTime()) / 60000 : undefined;
  const light = sun ? (left! > 0 && now > sun.rise ? `Light for ${Math.floor(left! / 60)} h ${String(Math.round(left! % 60)).padStart(2, '0')} · sunset ${clock12(sun.set)}` : now < sun.rise ? `Sunrise ${clock12(sun.rise)}` : `The sun set at ${clock12(sun.set)}`) : 'Ready when you are.';

  // Today: the rides on Antogo's calendar for today; one done; or, with nothing planned, a suggestion.
  const sh = hub.shared;
  const planned = (sh?.coming ?? []).filter((c) => c.date === day);
  const open = planned.filter((c) => c.status !== 'completed');
  const by = (b: 'power' | 'hr') => (b === 'power' ? 'by power' : 'by heart rate');
  let todayTile: preact.ComponentChildren = null;
  let shownReason: string | undefined;
  let cockpitCall: string | undefined;
  if (open.length) {
    todayTile = <Swiper colour="#FFB877">{open.map((c, i) => <TodayCard cap={`Today${open.length > 1 ? ` · ${i + 1} of ${open.length}` : ''}`} title={c.workout.name} w={c.workout} by={by(c.basis)} onOpen={() => look({ workout: c.workout, basis: c.basis, plannedId: c.id, when: 'planned for today' })} />)}</Swiper>;
  } else if (planned.length) {
    // The same card as any other, so the tile keeps its size (7 Dec).
    todayTile = <Swiper colour="#2EE6A6">{[<TodayCard cap="Today · done" title={planned[0].workout.name} w={planned[0].workout} by="✓" reason="Today’s ride is done." />]}</Swiper>;
  } else {
    const cards = suggestToday({ day, rides, near: sh?.near ?? [], dayReads: sh?.dayReads ?? [], onPhone: [...(sh?.sent ?? []), ...(sh?.coming ?? []).filter((c) => c.date > day)], ftp: s.ftp, hasFolder: !!s.folder, metrics: metricsOf(s) });
    const colour = (c: SuggestCard) => (c.ifRide ? '#C77DFF' : c.who === 'antogo' ? '#6fd6ef' : c.who === 'phone' ? '#2EE6A6' : '#FFC53D');
    // Captions say what the card is, never which app it came from (Todd, 9 Dec).
    const capOf = (c: SuggestCard) => (c.who === 'phone' ? 'Also fits today' : c.ifRide ? 'If you ride today' : `Suggested today${c.asOf ? ` · as of ${new Date(`${c.asOf}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })}` : ''}`);
    shownReason = cards[0]?.reason;
    cockpitCall = cards[0]?.call;
    // The Today tile is what to ride (7 Dec): always a workout card, one fixed size, with one line of reason at most.
    if (cards.length) todayTile = <Swiper colour={colour(cards[0])}>{cards.map((c) => <TodayCard cap={capOf(c)} title={c.title} w={c.workout} by={by(c.basis)} reason={c.reason} onOpen={c.workout ? () => look({ workout: c.workout!, basis: c.basis, brief: c.who !== 'phone', when: c.who === 'phone' ? 'fits today' : 'suggested for today' }) : undefined} />)}</Swiper>;
  }

  // The line under the greeting: Antogo's read of today, the plan, the forecast, then your own rides (homeLine).
  const message = homeLine({ day, now: now.getTime(), dayReads: sh?.dayReads ?? [], planned: open[0] ? { name: open[0].workout.name, minutes: Math.round(workoutSeconds(open[0].workout.blocks) / 60) || undefined } : undefined, weather: hub.weather, rideStarts: rides.map((r) => r.start), suggestionReason: shownReason, cockpitCall });

  // The tiles, each with its own drawing.
  const onPhone = (sh?.sent?.length ?? 0) + (sh?.coming?.filter((c) => c.status !== 'completed').length ?? 0);
  const firstWk = sh?.coming?.find((c) => c.status !== 'completed')?.workout ?? sh?.sent?.[0]?.workout;
  const last = rides[0];
  const profiles = s.profiles.length ? s.profiles : [{ id: '', name: 'Road' }];
  const pi = Math.max(0, profiles.findIndex((p) => p.id === s.profileId));
  const ic = (d: string, c = 'currentColor', size = 30) => <svg class="tile-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
  // The Ride bar: one control. A sideways swipe changes the profile; a tap goes to the ride screens, ready to start.
  const sw = useRef<{ x: number; dx: number } | undefined>();
  const swiped = useRef(false);
  const turn = (by: number) => { if (profiles.length > 1) hub.useProfile(profiles[(pi + by + profiles.length) % profiles.length].id); };
  return (
    <div class="screen scroll home">
      <div class="home-top"><Logo height={28} /><div class="product">COCKPIT</div><button class="home-menu-btn" onClick={() => go('menu')}><svg viewBox="0 0 20 16" width="18" height="15" aria-hidden="true"><path d="M1 2h18M1 8h18M1 14h18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>Menu</button></div>
      {recovered ? (
        <div class="card warn">
          <div class="cap"><span>An unfinished ride was found</span></div>
          <p>{dateText(recovered.start)}, {clockText(recovered.summary.movSecs)} ridden. The app closed before it was ended.</p>
          <div class="pair"><button class="btn go" onClick={() => onRecovered(true)}>Save it</button><button class="btn" onClick={() => onRecovered(false)}>Discard</button></div>
        </div>
      ) : null}
      <div class="hero-card scene">
        <Sky period={scene.period} sky={scene.sky} sunShare={scene.sunShare} nightShare={scene.nightShare} moon={scene.moon} south={(l.lat ?? hub.weather?.lat ?? 1) < 0} windMs={scene.windMs} windDeg={scene.windDeg} />
        <div class="scene-shade" />
        <div class={`hero-words ${scene.period}${scene.sky !== 'clear' && scene.sky !== 'partly' ? ' grey' : ''}`}><div class="scene-date">{now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}</div><h1>{greeting}</h1><p>{message}</p></div>
      </div>
      {todayTile}
      <WeatherTile open={() => go('weather')} fallback={light} words={sceneWords(hub.weather, scene, u, light)} />
      <div class="home-tiles">
        <button class="home-tile" onClick={() => go('routes')}>{routes[0] ? <RouteLine r={routes[0]} /> : ic('M5 19c3-6 6 2 9-4s4-6 5-9', '#FF9636', 40)}<b>Routes</b><small>{routes.length ? `${routes.length} on this phone` : 'Add a route file'}</small></button>
        <button class="home-tile" onClick={() => go('workouts')}>{firstWk ? <div class="tile-art"><WorkoutBars workout={firstWk} height={40} /></div> : ic('M4 18V9M9 18V5M14 18v-7M19 18V8', '#FFC53D', 40)}<b>Workouts</b><small>{onPhone ? `${onPhone} on this phone` : s.folder ? 'None planned' : 'Add a workout file'}</small></button>
        <button class="home-tile" onClick={() => go('history')}>{ic('M3 12h4l3-7 4 14 3-7h4', '#2EE6A6', 40)}<b>Activities</b><small>{last ? `${dateText(last.start).split(',')[0]} · ${(u ? last.summary.dist / 1609.344 : last.summary.dist / 1000).toFixed(1)} ${u ? 'mi' : 'km'} · ${clockText(last.summary.movSecs)}` : 'Your rides appear here'}</small></button>
      </div>
      <div class="ride-bar-space" />
      <div class="ride-bar-dock">
        <button class="ride-bar" aria-label={`Ride with the ${profiles[pi].name} profile`}
          onTouchStart={(e) => { sw.current = { x: e.touches[0].clientX, dx: 0 }; swiped.current = false; }}
          onTouchMove={(e) => { const t = sw.current; if (t) t.dx = e.touches[0].clientX - t.x; }}
          onTouchEnd={() => { const t = sw.current; sw.current = undefined; if (t && Math.abs(t.dx) > 40) { swiped.current = true; turn(t.dx < 0 ? 1 : -1); } }}
          onClick={() => { if (swiped.current) { swiped.current = false; return; } go('ride'); }}>
          <span class="rb-arrow" onClick={(e) => { e.stopPropagation(); turn(-1); }}>‹</span>
          <span class="rb-mid"><span class="rb-words"><b>Ride</b><span>{profiles[pi].name}</span></span>{profiles.length > 1 ? <span class="rb-dots">{profiles.map((_, i) => <i class={i === pi ? 'on' : ''} />)}</span> : null}</span>
          <span class="rb-arrow" onClick={(e) => { e.stopPropagation(); turn(1); }}>›</span>
        </button>
      </div>
    </div>
  );
}

// ── Menu ────────────────────────────────────────────────────────────────────

export type MenuTo = 'settings' | 'profile' | 'sensors' | 'lights' | 'di2' | 'profiles' | 'help' | 'practice' | 'watch';
/** The Menu (boards 153 and 223): six tiles, then Practice ride and Help. Nothing here scrolls. */
export function Menu({ back, go }: { back: () => void; go: (to: MenuTo) => void }) {
  useHub();
  const s = hub.settings, all = hub.sensors();
  // Exactly the cards on the Sensors tab (15 Dec): a radar with a light counts as a sensor and as a light, and the Apple
  // Watch counts while it is connected, like any device.
  const connected = sensorsNow().length;
  const lights = all.filter((d) => d.kinds.includes('light')).length;
  const di2 = Object.values({ ...DI2_DEFAULT, ...(s.di2Jobs ?? {}) }).filter((j) => j !== 'none').length;
  const tile = (to: MenuTo, colour: string, name: string, sub: string) => (
    <button class="mn-tile" onClick={() => go(to)}><i style={{ background: colour }} /><b>{name}</b><small>{sub}</small></button>
  );
  const row = (to: MenuTo, name: string, sub: string) => <button class="mn-row" onClick={() => go(to)}><span><b>{name}</b><small>{sub}</small></span><em aria-hidden="true">›</em></button>;
  const prof = s.profiles.find((p) => p.id === s.profileId);
  return (
    <div class="screen still">
      <Header title="Menu" onBack={back} />
      <div class="mn-grid">
        {tile('profile', '#FF9636', 'My profile', `FTP ${s.ftp} W · zones`)}
        {tile('profiles', '#2EE6A6', 'Ride profiles', `${prof?.name ?? 'Road'} · ${s.pages.filter((p) => !p.hidden && p.id !== WORKOUT_FIELDS).length} pages`)}
        {tile('sensors', '#19C6E8', 'Sensors', connected ? `${connected} connected` : 'None connected now')}
        {tile('lights', '#FFC53D', 'Lights', lights ? `${lights} ${lights === 1 ? 'light' : 'lights'} · sets` : 'Light sets')}
        {tile('di2', '#5AA0FF', 'Di2 buttons', di2 ? `${di2} jobs set` : 'Not set up')}
        {tile('settings', '#c9d6ee', 'Settings', 'Units · colors · sound')}
      </div>
      {/* Only with Cockpit's watch app installed (10 Dec). */}
      {hub.watch.present ? row('watch', 'Watch', `${prof?.name ?? 'Road'} · ${hub.watchPages().filter((p) => !p.hidden).length} pages on the Apple Watch`) : null}
      {row('practice', 'Simulated ride', 'Pretend sensors, radar and road')}
      {row('help', 'Help and About', 'How everything works')}
    </div>
  );
}

// ── Sensors ─────────────────────────────────────────────────────────────────

export { Devices as Sensors } from './Devices';

// ── Pages ───────────────────────────────────────────────────────────────────

/** A sample ride for the chart block's preview: a road that rises and falls, and power that follows it. */
const sampleChart = () => ({ alt: Array.from({ length: 120 }, (_, i) => 120 + 40 * Math.sin(i / 19) + 14 * Math.sin(i / 6)), pw: Array.from({ length: 120 }, (_, i) => hub.settings.ftp * (0.78 + 0.2 * Math.cos(i / 19) + 0.06 * Math.sin(i / 3))) });
/** Sample readings so a page being edited shows what it will look like, whether or not sensors are connected. */
const SAMPLE: Live = {
  state: 'recording', moving: true, power: 246, p3: 248, p5: 247, p10: 244, p30: 239, pAvg: 214, pMax: 612, np: 231, intensity: 0.88, pctFtp: 94, pZone: 4, wkg: 3.3, kj: 946, load: 96,
  ep: 214, eIntensity: 0.81, eLoad: 82, lapEp: 232, lapEIntensity: 0.88, lapELoad: 11, lastLapEp: 219, lapIntensity: 0.92, lapLoad: 12, lastLapNp: 230,
  lapP: 238, lapNp: 244, lapPMax: 480, lastLapP: 221, balance: 49, hr: 152, hrAvg: 141, hrMax: 171, hrPct: 84, hrZone: 4, lapHr: 149, spd: 8.67, spdAvg: 8.1, spdMax: 17.2, lapSpd: 8.4,
  cad: 91, cadAvg: 88, cadMax: 118, lapCad: 90, dist: 37980, lapDist: 4020, movSecs: 4448, elapsed: 4710, lapSecs: 492, lapN: 4, alt: 138, asc: 378, desc: 351, grade: 2.4, vam: 520, heading: 315, kcal: 946, gpsAcc: 5,
};
const sampleLive = (): Live => {
  const l = hub.live;
  const has = l.state !== 'idle' || l.power != null || l.hr != null;
  if (has) return l;
  const { ftp, maxHr } = hub.settings;
  // The sample follows the rider's own settings, so the zone colours shown are the ones they will see.
  return { ...SAMPLE, power: ftp * 0.93, p3: ftp * 0.94, p5: ftp * 0.94, p10: ftp * 0.92, p30: ftp * 0.9, pAvg: ftp * 0.78, np: ftp * 0.86, ep: ftp * 0.81, lapEp: ftp * 0.88, lastLapEp: ftp * 0.83, lastLapNp: ftp * 0.87, lapP: ftp * 0.9, lapNp: ftp * 0.92, lastLapP: ftp * 0.84, pMax: ftp * 2.4, hr: maxHr * 0.84, hrAvg: maxHr * 0.78, hrMax: maxHr * 0.95, lapHr: maxHr * 0.83 };
};
const sampleRecent = () => {
  const r = hub.rec.recent;
  if (r.pw.some((v) => !Number.isNaN(v)) || r.hr.some((v) => !Number.isNaN(v))) return r;
  const { ftp, maxHr } = hub.settings;
  const wave = (base: number, amp: number, k: number) => Array.from({ length: 300 }, (_, i) => base + amp * Math.sin(i / k) + amp * 0.4 * Math.sin(i / 7));
  return { pw: wave(ftp * 0.85, ftp * 0.12, 40), hr: wave(maxHr * 0.8, maxHr * 0.04, 60), spd: wave(8.2, 1.2, 50), cad: wave(88, 5, 30), alt: wave(130, 14, 80) };
};

/** A small picture of a page's layout: its rows and blocks, with the map in the brand blue. */

/** A page's picture with its fields named (board 194): rows as on the page, each place showing what it holds. */
/** How wide a word is at the pictures' own size (15 points, weight 800), so a word that would be cut off is left out. */
let measureCtx: CanvasRenderingContext2D | null | undefined;
function wordWidth(w: string): number {
  if (measureCtx === undefined) { try { measureCtx = document.createElement('canvas').getContext('2d'); } catch { measureCtx = null; } }
  if (!measureCtx) return w.length * 9.5;
  measureCtx.font = '800 15px Inter, system-ui, sans-serif';
  return measureCtx.measureText(w).width;
}
const THUMB_GAP = 4, THUMB_WORD_H = 19, THUMB_WORD_PAD = 6;

/**
 * A page's picture (board 194), naming its fields. A row's names appear only where every one of them fits whole at 15
 * points; otherwise the row shows plain blocks, never a cut-off word and never some named and some not.
 */
function NamedThumb({ blocks }: { blocks: Block[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);
  const name = (b: Block) => (b.kind === 'map' ? 'Map' : b.kind === 'chart' ? 'Chart' : b.kind === 'music' ? 'Music' : b.field && b.field !== 'none' ? tinyLabel(b.field) : '+');
  const rows = rowsOf(blocks);
  const totalWeight = rows.reduce((t, r) => t + rowWeight(r), 0) || 1;
  const rowsH = box.h - THUMB_GAP * (rows.length - 1);
  return (
    <div class="nthumb" ref={ref} aria-hidden="true">
      {rows.map((row) => {
        const h = (rowsH * rowWeight(row)) / totalWeight;
        const flexes = row.map((b) => (b.kind !== 'field' ? 6 : SPAN_OF[b.size]));
        const sum = flexes.reduce((t, f) => t + f, 0);
        const rowW = box.w - THUMB_GAP * (row.length - 1);
        return (
          <div style={{ flex: `${rowWeight(row)} 1 0` }}>
            {(() => {
              // A row names all its fields or none (Fable, stage 4): never some named and some blank.
              const fits = box.w > 0 && h >= THUMB_WORD_H && row.every((b, i) => wordWidth(name(b)) + THUMB_WORD_PAD <= (rowW * flexes[i]) / sum);
              return row.map((b, i) => <i class={b.kind !== 'field' ? 'v' : b.field === 'none' ? 'e' : ''} style={{ flex: flexes[i] }}>{fits ? name(b) : ''}</i>);
            })()}
          </div>
        );
      })}
    </div>
  );
}
const SPAN_OF: Record<Size, number> = { S: 2, M: 3, L: 6, XL: 6, FULL: 6 };

/**
 * The profile's pages (board 194): each a picture naming its fields, in riding order, and "+ Add a page". A tap opens
 * the page itself (board 195). Three across: twelve pages fit with no scrolling; a profile with more scrolls.
 */
const PAGES_FIT = 12;
export function Pages({ back, profiles, edit }: { back: () => void; profiles: () => void; edit: (id: string) => void }) {
  useHub();
  const [adding, setAdding] = useState(false);
  const { profiles: all, profileId } = hub.settings;
  const pages = hub.settings.pages.filter((p) => p.id !== WORKOUT_FIELDS);
  const profile = all.find((p) => p.id === profileId);
  if (!editing.ridden) editing.ridden = profileId;
  const leave = () => { const r = editing.ridden; editing.ridden = undefined; if (r && r !== hub.settings.profileId && hub.settings.profiles.some((p) => p.id === r)) hub.useProfile(r); back(); };
  if (adding) return <AddPage back={() => setAdding(false)} done={(id) => { setAdding(false); if (id) edit(id); }} />;
  return (
    <div class={`screen still pg-screen${pages.length > PAGES_FIT ? ' scroll many' : ''}`}>
      <Header title={`${profile?.name || 'Road'} pages`} onBack={leave} right={<button class="btn small" onClick={profiles}>Profiles</button>} />
      <div class="pg-grid">
        {pages.map((p, n) => (
          <button class={`pg-card${p.hidden ? ' hidden' : ''}`} onClick={() => edit(p.id)} aria-label={`Page ${n + 1}, ${p.name}`}>
            <NamedThumb blocks={p.blocks} />
            <b>{n + 1} · {p.name}</b>{p.hidden ? <small>Hidden on rides</small> : null}
          </button>
        ))}
      </div>
      <button class="btn big go pg-add" onClick={() => setAdding(true)}>+ Add a page</button>
    </div>
  );
}

/** Add a page (board 235): eleven ready-made pages and Blank, three across. One tap adds the page to the profile. */
function AddPage({ back, done }: { back: () => void; done: (openId?: string) => void }) {
  const [building, setBuilding] = useState(false);
  const add = (name: string, blocks: Block[], open = false) => { const id = newId(); hub.update({ pages: [...hub.settings.pages, { id, name, blocks }] }); done(open ? id : undefined); };
  if (building) return <Builder back={() => setBuilding(false)} make={(blocks) => add('New page', blocks, true)} />;
  const kind = (b: Block) => (b.kind === 'map' ? 'm' : b.kind === 'chart' ? 'c' : b.kind === 'music' ? 'u' : b.look && b.look !== 'number' && b.look !== 'fill' ? 'd' : b.field === 'climb' ? 'c' : b.field === 'wind' ? 'w' : '');
  return (
    <div class="screen still">
      <Header title="Add a page" onBack={back} />
      <div class="ap-grid">
        {ADD_PAGE.map((name) => { const t = TEMPLATES.find((x) => x.name === name)!, blocks = t.make(metricsOf(hub.settings)); return (
          <button class="ap-card" onClick={() => add(name, blocks)} aria-label={`${name}: ${t.hint}`}>
            <div class="ap-pic">{rowsOf(blocks).map((row) => <div style={{ flex: `${rowWeight(row)} 1 0` }}>{row.map((b) => <i class={kind(b)} style={{ flex: b.kind !== 'field' ? 6 : SPAN_OF[b.size] }} />)}</div>)}</div>
            <b>{name}</b>
          </button>
        ); })}
        <button class="ap-card" onClick={() => setBuilding(true)}><div class="ap-pic blank">+</div><b>Blank</b></button>
      </div>
      <div class="ap-key"><span><i class="d" />dial</span><span><i class="m" />map</span><span><i class="c" />chart</span><span><i />number</span></div>
      <p class="mute">Tap one and it is added to this ride profile. Every field on it can be changed afterward.</p>
    </div>
  );
}

/**
 * The page builder (boards 238 and 239): how many fields (1 to 12), arranged how (the arrangements that fit), and a map
 * or the ride chart on top. Used for a blank page, and by Layout on a page (which keeps the fields already chosen).
 */
function Builder({ back, make, from }: { back: () => void; make: (blocks: Block[]) => void; from?: Page }) {
  const startTop = from?.blocks.find((b) => b.kind === 'map' || b.kind === 'chart')?.kind as 'map' | 'chart' | undefined;
  const startN = from ? Math.max(1, from.blocks.filter((b) => b.kind === 'field').length) : 4;
  const [top, setTop] = useState<'map' | 'chart' | undefined>(startTop);
  const [n, setN] = useState(Math.min(BUILDER_MAX_FIELDS, startN));
  const [pick, setPick] = useState(0);
  const ways = arrangements(n, top);
  const choose = (k: number) => { setN(k); setPick(0); };
  const go = () => {
    const a = ways[Math.min(pick, ways.length - 1)];
    if (!a) return;
    make(applyLayout(from ?? { id: '', name: '', blocks: [] }, layoutFor(a, top), looksOf, true).blocks);
  };
  return (
    <div class="screen still">
      <Header title={from ? 'Layout' : 'New page'} onBack={back} />
      <div class="bd-cap">How many fields?</div>
      <div class="bd-nums">{Array.from({ length: BUILDER_MAX_FIELDS }, (_, i) => i + 1).map((k) => <button class={k === n ? 'on' : ''} disabled={!arrangements(k, top).length} onClick={() => choose(k)}>{k}</button>)}</div>
      <div class="bd-cap">Arranged how? {ways.length} {ways.length === 1 ? 'way' : 'ways'} for {n} {n === 1 ? 'field' : 'fields'}</div>
      <div class="bd-ways">{ways.map((a, i) => (
        <button class={`bd-way${i === pick ? ' on' : ''}`} onClick={() => setPick(i)} aria-label={`Arrangement ${i + 1}`}>
          {top ? <div class="bd-row" style={{ flex: '1.6 1 0' }}><i class="m" /></div> : null}
          {a.map((r) => <div class="bd-row" style={{ flex: `${r[0] === 'XL' ? 2 : r[0] === 'L' ? 1.2 : 1} 1 0` }}>{r.map(() => <i />)}</div>)}
        </button>
      ))}</div>
      <div class="bd-cap">Put on top</div>
      <div class="seg2">{([[undefined, 'Nothing'], ['map', 'A map'], ['chart', 'Ride chart']] as const).map(([v, w]) => <button class={top === v ? 'on' : ''} onClick={() => { setTop(v); setPick(0); if (!arrangements(n, v).length) setN(Math.min(n, 8)); }}>{w}</button>)}</div>
      <div class="grow" />
      {from && from.blocks.filter((b) => b.kind === 'field' && b.field !== 'none').length > n ? <p class="mute">Fields that do not fit are kept aside, and come back if you choose more places.</p> : null}
      <button class="btn go big" onClick={go}>{from ? 'Use this layout' : 'Make this page'}</button>
    </div>
  );
}

/** Which profile is ridden with, kept while another is being edited (the editing screens come and go). */
const editing: { ridden?: string } = {};

// ── Editing one page ────────────────────────────────────────────────────────

const looksOf = (id: string | undefined, size: Size) => looksFor(field(id), size);

/**
 * The page itself (board 195), at nearly full size: tap a field to choose what it shows (board 196). Layout, Rename,
 * Move and Delete along the bottom. Delete offers to hide the page on rides instead.
 */
export function EditPage({ id, back }: { id: string; back: () => void }) {
  useHub();
  const all = hub.settings.pages;
  const pages = all.filter((p) => p.id !== WORKOUT_FIELDS);
  const page = all.find((p) => p.id === id);
  const [choosing, setChoosing] = useState<string | undefined>();
  const [sheet, setSheet] = useState<'none' | 'rename' | 'move' | 'delete' | 'layout'>('none');
  if (!page) return <div class="screen"><Header title="Page" onBack={back} /></div>;
  const save = (next: Page) => hub.update({ pages: hub.settings.pages.map((p) => (p.id === id ? next : p)) });
  const n = pages.findIndex((p) => p.id === id);
  const move = (by: number) => { const j = n + by; if (j < 0 || j >= pages.length) return; const order = [...pages]; [order[n], order[j]] = [order[j], order[n]]; hub.update({ pages: [...order, ...all.filter((p) => p.id === WORKOUT_FIELDS)] }); };
  if (sheet === 'layout') return <Builder back={() => setSheet('none')} from={page} make={(blocks) => { save({ ...page, blocks, spare: undefined }); setSheet('none'); }} />;
  const pick = (b: string) => { if (page.blocks.find((x) => x.id === b)?.kind === 'field') setChoosing(b); };
  return (
    <div class="screen still editing2">
      <Header title={`${n + 1} · ${page.name}`} onBack={back} right={<button class="btn small go" onClick={back}>Done</button>} />
      {page.hidden ? <button class="ep-hidden" onClick={() => save({ ...page, hidden: false })}>Hidden on rides · tap to show it again</button> : null}
      {/* The page at its own size in the room there is, as it lays itself out on a smaller screen: never shrunk as a
          picture, so every word stays at least 15 points (Fable, stage 3). */}
      <div class="ep-stage">
        <div class="rail-in ep-live"><PageView page={page} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onTap={pick} onHold={pick} /></div>
      </div>
      <div class="ep-acts">
        <button onClick={() => setSheet('layout')}>Layout</button>
        <button onClick={() => setSheet('rename')}>Rename</button>
        <button onClick={() => setSheet('move')}>Move</button>
        <button class="danger" disabled={pages.length <= 1} onClick={() => setSheet('delete')}>Delete</button>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} /> : null}
      {sheet === 'rename' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Name this page</h2>
          <input class="field big" value={page.name} maxLength={24} aria-label="Page name" autofocus onInput={(e) => save({ ...page, name: (e.target as HTMLInputElement).value })} onKeyDown={(e) => { if (e.key === 'Enter') setSheet('none'); }} />
          <button class="btn go" onClick={() => setSheet('none')}>Done</button>
        </div></div>
      ) : null}
      {sheet === 'move' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Move “{page.name}”</h2><p>It is page {n + 1} of {pages.length} in riding order.</p>
          <div class="pair"><button class="btn big" disabled={n === 0} onClick={() => move(-1)}>‹ Earlier</button><button class="btn big" disabled={n === pages.length - 1} onClick={() => move(1)}>Later ›</button></div>
          <button class="btn" onClick={() => setSheet('none')}>Done</button>
        </div></div>
      ) : null}
      {sheet === 'delete' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{page.name}”?</h2><p>The page is removed from this profile. Hiding it keeps it here, off your rides.</p>
          <button class="btn danger-fill" onClick={() => { hub.update({ pages: hub.settings.pages.filter((p) => p.id !== id) }); back(); }}>Delete it</button>
          {page.hidden ? null : <button class="btn" onClick={() => { save({ ...page, hidden: true }); setSheet('none'); }}>Hide it on rides instead</button>}
          <button class="btn" onClick={() => setSheet('none')}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

// ── Profiles ────────────────────────────────────────────────────────────────

export function Profiles({ back }: { back: () => void }) {
  useHub();
  const { profiles, profileId } = hub.settings;
  const [naming, setNaming] = useState<string | undefined>();
  const [removing, setRemoving] = useState<string | undefined>();
  const fresh = (name: string, pages: Page[]) => { const id = newId(); hub.update({ profiles: [...profiles, { id, name, pages }] }); hub.useProfile(id); setNaming(id); };
  const clone = (pages: Page[]) => pages.map((p) => ({ ...p, id: newId(), blocks: p.blocks.map((b) => ({ ...b, id: newId() })) }));
  const current = profiles.find((p) => p.id === profileId);
  const rename = (id: string, name: string) => hub.update({ profiles: profiles.map((p) => (p.id === id ? { ...p, name } : p)) });
  const remove = (id: string) => {
    if (profiles.length <= 1) return;
    if (id === profileId) hub.useProfile(profiles.find((p) => p.id !== id)!.id);
    hub.update({ profiles: hub.settings.profiles.filter((p) => p.id !== id) });
    setRemoving(undefined);
  };
  return (
    <div class="screen scroll">
      <Header title="Profiles" onBack={back} />
      <p class="hint top">A profile is a set of pages. Pick one and all its pages are back exactly as you left them.</p>
      {profiles.map((p) => {
        const on = p.id === profileId;
        const shown = p.pages.filter((x) => !x.hidden);
        return (
          <div class={`card profile2${on ? ' on' : ''}`}>
            <div class="pf-head">{naming === p.id ? <input class="rename" value={p.name} maxLength={20} aria-label="Profile name" autofocus onInput={(e) => rename(p.id, (e.target as HTMLInputElement).value)} onBlur={() => setNaming(undefined)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(undefined); }} /> : <div class="strong">{p.name || 'Unnamed'}</div>}{on ? <span class="pf-tag">Editing</span> : null}</div>
            <div class="pf-pages">{shown.length} pages · {shown.map((x) => x.name).join(', ')}</div>
            <div class="pf-acts">
              <button class="btn pf-edit" onClick={() => { hub.useProfile(p.id); back(); }}>Edit pages</button>
              <button class="btn" onClick={() => setNaming(p.id)}>Rename</button>
              <button class="btn pf-del" disabled={profiles.length <= 1} onClick={() => setRemoving(p.id)}>Delete</button>
            </div>
          </div>
        );
      })}
      <div class="pair pf-new">
        <button class="btn go" onClick={() => fresh('New profile', starterPages())}>New profile</button>
        <button class="btn pf-copy" onClick={() => current && fresh(`${current.name} copy`.slice(0, 20), clone(current.pages))}>Copy “{current?.name}”</button>
      </div>
      <p class="hint">The profile you ride with is chosen on Home: swipe the Ride bar. Here you choose which one to edit.</p>
      {removing ? (
        <div class="sheet-back" onClick={() => setRemoving(undefined)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{profiles.find((p) => p.id === removing)?.name}”?</h2><p>Its pages are removed with it. This cannot be undone.</p>
          <button class="btn danger-fill" onClick={() => remove(removing)}>Delete it</button><button class="btn" onClick={() => setRemoving(undefined)}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

// ── Settings ────────────────────────────────────────────────────────────────

const LOOKS5: Array<[Theme | 'auto', string]> = [['auto', 'Auto'], ['night', 'Night'], ['day', 'Day'], ['black', 'Black'], ['red', 'Red']];
/** A switch row: its name, a line of what it does, and the switch. */
function Switch({ name, sub, on, set }: { name: string; sub?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button class="st-row sw-row" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span class="grow"><b>{name}</b>{sub ? <small>{sub}</small> : null}</span><i class={`sw2${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

export type Part = 'settings' | 'profile' | 'sound' | 'antogo' | 'notices';
const PART_TITLE: Record<Part, string> = { settings: 'Settings', profile: 'My profile', sound: 'Sound', antogo: 'Antogo', notices: 'Open-source notices' };

/** What the "Save rides to Apple Health" switch says it does (Settings and Help). */
export const HEALTH_LINE = 'Each ride you save, as a cycling workout. Nothing is read.';

/**
 * Open-source notices (brief of 9 Dec, part 2): the license of every open-source part shipped in the app, the map engine
 * included, and the map's credits. The text is made at each build from what that build ships (scripts/noticesPlugin.ts)
 * and packed in with the app, so reading it fetches nothing. Reached from Help and Settings; it scrolls.
 */
function Notices() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      try { const r = await fetch('./notices.txt'); setText(r.ok ? await r.text() : ''); } catch { setText(''); }
    })();
  }, []);
  return <>
    <p class="help-p">Antogo Cockpit is built with open-source software, each part under its own license. These are the notices and licenses that come with them, and the credits for the map.</p>
    <pre class="notices-text">{text == null ? 'Reading…' : text || 'The notices are made when the app is built, and this copy has none.'}</pre>
  </>;
}

/**
 * Settings (board 191): one screen, no tabs; it scrolls only where the phone is too short for it. Units, pause when I stop, the look, the 3D map (7 Dec),
 * Sound, the Lap and Pause buttons, Antogo, and the wheel (only with a wheel sensor connected). Everything decided once (5 Dec) is gone.
 * My profile, Sound (board 156) and Antogo are their own screens, one tap away.
 */
export function SettingsScreen({ back, setup, part = 'settings' }: { back: () => void; setup: () => void; part?: Part }) {
  useHub();
  const [sub, setSub] = useState<Part | undefined>();
  const s = hub.settings;
  const shown = sub ?? part;
  const num = (label: string, value: number, unit: string, set: (v: number) => void, min: number, max: number, help?: string) => <NumberField label={label} value={value} unit={unit} set={set} min={min} max={max} help={help} />;
  const lb = s.units === 'imperial';
  const leave = sub && part === 'settings' ? () => setSub(undefined) : back;
  const wheel = hub.sensors().some((d) => d.connected && d.found.includes('speed'));
  const lookOn = (t: Theme | 'auto') => (t === 'auto' ? s.autoLook : !s.autoLook && s.theme === t);
  // Apple Health (9 Dec): the switch asks Apple's permission as it is turned on; a refusal leaves it off, with one line.
  const [healthSaid, setHealthSaid] = useState<string | undefined>();
  const [healthAsking, setHealthAsking] = useState(false);
  const setHealth = (on: boolean) => { if (healthAsking) return; setHealthAsking(true); setHealthSaid(undefined); void hub.setHealth(on).then((said) => setHealthSaid(said)).finally(() => setHealthAsking(false)); };
  if (shown === 'settings') {
    // The list scrolls inside its screen when it is taller than the phone (9 Dec: the Battery saver row made it so on
    // most phones), so every row keeps its full height rather than being squeezed.
    return (
      <div class="screen scroll still">
        <Header title="Settings" onBack={back} />
        <div class="st-row"><b class="grow">Units</b><div class="seg2">{(['imperial', 'metric'] as Units[]).map((u) => <button class={s.units === u ? 'on' : ''} disabled={s.numbers === 'cycling'} onClick={() => hub.update({ units: u })}>{u === 'imperial' ? 'Miles' : 'Km'}</button>)}</div></div>
        <Switch name="Pause when I stop" sub="The timer stops at a stop and starts as you ride off" on={s.autoPause} set={(v) => hub.update({ autoPause: v })} />
        <div class="st-row col"><b>Colors</b><div class="seg2 five">{LOOKS5.map(([t, name]) => <button class={lookOn(t) ? 'on' : ''} onClick={() => hub.chooseLook(t)}>{name}</button>)}</div></div>
        <div class="st-row col"><b>Metrics</b><div class="seg2">{([['effective', "Antogo's"], ['conventional', 'Conventional']] as const).map(([v, name]) => <button class={metricsOf(s) === v ? 'on' : ''} aria-pressed={metricsOf(s) === v} onClick={() => hub.update({ metrics: v })}>{name}</button>)}</div>
          <small><b class="st-lead">Antogo's metrics</b>: Effective Power, Effective Intensity and Effective Load come first.</small>
          <small><b class="st-lead">Conventional metrics</b>: Weighted power, Intensity and Load come first.</small></div>
        <Switch name="3D map" sub="Tilts the map toward the road ahead while you ride" on={!!s.map3d} set={(v) => hub.update({ map3d: v })} />
        <Switch name="Lap and Pause buttons" sub="On every ride page, beside the page dots" on={s.lapPauseButtons !== false} set={(v) => hub.update({ lapPauseButtons: v })} />
        <Switch name="Battery saver" sub={SAVER_LINE} on={s.saver === 'on'} set={(v) => hub.setSaver(v)} />
        <Switch name="Save rides to Apple Health" sub={HEALTH_LINE} on={!!s.healthSave} set={setHealth} />
        {healthSaid ? <p class="note warn st-note" role="status">{healthSaid}</p> : null}
        <button class="st-row" onClick={() => setSub('sound')}><b class="grow">Sound</b><span class="st-val">{s.soundOff ? 'All off' : 'Voice and tones'} ›</span></button>
        <button class="st-row" onClick={() => setSub('antogo')}><b class="grow">Antogo</b><span class="st-val">{s.folder ? 'Folder connected' : 'Not connected'} ›</span></button>
        {wheel ? <div class="st-row col"><b>Wheel</b>{num('Wheel circumference', s.wheelMm, 'mm', (v) => hub.update({ wheelMm: Math.round(v) }), 1000, 2600, 'A 700 × 25c road tire is about 2105 mm; 700 × 28c about 2136.')}</div> : null}
        {s.numbers === 'cycling' ? <p class="mute">Units come from Antogo while your numbers do.</p> : null}
        <button class="st-row" onClick={() => setSub('notices')}><b class="grow">Open-source notices</b><span class="st-val">›</span></button>
      </div>
    );
  }
  return (
    <div class={`screen ${shown === 'sound' ? 'still' : 'scroll still'}`}>
      <Header title={PART_TITLE[shown]} onBack={leave} />
      {shown === 'profile' ? <>
        {s.folder ? <div class="seg">{(['cycling', 'hand'] as const).map((v) => <button class={s.numbers === v ? 'on' : ''} onClick={() => hub.useNumbers(v)}>{v === 'cycling' ? 'From Antogo' : 'Set here'}</button>)}</div> : null}
        {s.numbers === 'cycling' ? <div class="card"><div class="mute">FTP {s.ftp} W · maximum heart rate {s.maxHr} bpm · weight {(lb ? s.weightKg * 2.20462 : s.weightKg).toFixed(1)} {lb ? 'lb' : 'kg'}{s.age ? ` · age ${s.age}` : ''}. Your zones are the ones Antogo uses. Change them in the Antogo app, or choose "Set here" to use numbers of your own on this phone.</div></div> : <>
          {num('FTP', s.ftp, 'W', (v) => hub.update({ ftp: Math.round(v) }), 50, 600, 'Sets your power zones and their colors.')}
          {num('Maximum heart rate', s.maxHr, 'bpm', (v) => hub.update({ maxHr: Math.round(v) }), 100, 230, 'Sets your heart-rate zones.')}
          {num('Threshold heart rate', s.lthr, 'bpm', (v) => hub.update({ lthr: Math.round(v) }), 80, 220, 'Sets your seven heart-rate zones. If you do not know it, nine tenths of your maximum is a fair start.')}
          {num('Weight', Math.round((lb ? s.weightKg * 2.20462 : s.weightKg) * 10) / 10, lb ? 'lb' : 'kg', (v) => hub.update({ weightKg: lb ? v / 2.20462 : v }), lb ? 66 : 30, lb ? 660 : 300, 'For watts per kilo.')}
          {num('Age', s.age ?? 40, 'years', (v) => hub.update({ age: Math.round(v) }), 12, 99)}
        </>}
      </> : null}
      {shown === 'sound' ? <>
        <Switch name="All sound" sub="Every tone and voice on a ride" on={!s.soundOff} set={(v) => hub.update({ soundOff: !v })} />
        <Switch name="Workout tones" sub="Ticks before a step ends; a note as the next begins" on={s.workoutSound !== false} set={(v) => hub.update({ workoutSound: v })} />
        <Switch name="Route voice" sub="Turns, the way to the start, off and back on" on={s.routeVoice !== false} set={(v) => hub.update({ routeVoice: v })} />
        <Switch name="Route tones" sub="A tone before each turn" on={s.routeTones !== false} set={(v) => hub.update({ routeTones: v })} />
        <Switch name="Climbs called" sub="Before each climb: its length and grade" on={s.climbAlert !== false} set={(v) => hub.update({ climbAlert: v })} />
        <Switch name="Radar tones" sub="As a car comes, closes and passes" on={s.radarSound} set={(v) => hub.update({ radarSound: v })} />
        <Switch name="Radar voice" sub={'"Car behind, six seconds"'} on={!!s.radarVoice} set={(v) => hub.update({ radarVoice: v })} />
        <Switch name="Rain called" sub="Once, when rain is near" on={s.rainAlert !== false} set={(v) => hub.update({ rainAlert: v })} />
      </> : null}
      {shown === 'notices' ? <Notices /> : null}
      {shown === 'antogo' ? <>
        <FolderCard />
        {s.folder ? (
          <div class="card">
            <div class="strong">Your setup</div>
            <div class="mute">Pages, ride profiles, light sets, sounds and Di2 buttons are saved in your Antogo folder{hub.setupSavedAt ? `, last on ${new Date(hub.setupSavedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}. A new phone with the same folder can take them in one tap.</div>
            {hub.otherSetups.map((f) => <button class="btn" onClick={() => { if (confirm(`Replace this phone's pages, profiles and choices with those saved by ${f.deviceName}?`)) hub.restoreSetup(f); }}>Use the setup from {f.deviceName}</button>)}
          </div>
        ) : null}
        <div class="card">
          <div class="strong">Rides kept on this phone</div>
          <div class="seg2">{([[3, '3 months'], [12, '1 year'], [0, 'Always']] as const).map(([v, name]) => <button class={(s.detailMonths ?? 12) === v ? 'on' : ''} onClick={() => hub.update({ detailMonths: v })}>{name}</button>)}</div>
          <div class="mute">How long each ride's second-by-second detail is kept. A summary of every ride is kept for good.</div>
        </div>
        <button class="btn" onClick={setup}>Show the welcome and setup again</button>
        <p class="mute">Antogo Cockpit · test build · {__BUILD__.slice(0, 10)}</p>
      </> : null}
    </div>
  );
}

// ── Help ────────────────────────────────────────────────────────────────────

/**
 * Help (5 Dec, rewritten): organized for a rider who has never seen the app, in plain English. A list of topics; each
 * opens on its own page. Both may scroll.
 */
/** Lines that speak of Antogo as if it were connected, and what a rider standing alone reads instead (6 Dec). */
const ALONE: Record<string, string> = {
  'At the top is a picture of the day where you are: the sky, the weather and the time of day, with a line about today. When Antogo has judged the day, the line gives its call (ride as planned, lighter, easy, or rest); Antogo\'s coach explains it in Antogo itself.': 'At the top is a picture of the day where you are: the sky, the weather and the time of day, with a line about today.',
  'Below it is today\'s ride: what Antogo has planned for you today, or, if nothing is planned, a suggestion with a short reason. On a day for rest or an easy ride, it offers a recovery spin, if you ride. Swipe it for another choice, and tap it to see the workout and start it.': 'Below it is today\'s ride: a suggestion with a short reason. Swipe it for another choice, and tap it to see the workout and start it.',
  'Workouts come from Antogo (planned for a day, or sent to the phone), or from a workout file. Open Workouts on Home to see them, and tap one to ride it.': 'Workouts come from workout files: open one on your phone and choose Antogo Cockpit, or tap Add in Workouts. Tap one to ride it.',
  'Activities on Home lists your rides. Tap one for its map, numbers and laps, to share the file, or to send it to Antogo.': 'Activities on Home lists your rides. Tap one for its map, numbers and laps, or to share the file.',
};
const helpFor = (linked: boolean): Array<[string, string, string[]]> => (linked ? HELP : HELP.map(([a, b, lines]) => [a, b, lines.map((x) => ALONE[x] ?? x)]));
const HELP: Array<[string, string, string[]]> = [
  ['Getting started', 'What Cockpit is, and the first few minutes', [
    'Antogo Cockpit turns your iPhone into a bike computer. Mount the phone on your handlebars, and it shows your speed, distance, time and climbing from the phone itself, and your power, heart rate and cadence from any Bluetooth sensors you add.',
    'The first time you open it, Cockpit asks for your FTP (the power you can hold for about an hour) and your maximum heart rate. These set your training zones, and the zones set the colors you see. If you do not know them, the starting values are fine; change them any time in Menu, then My profile.',
    'To add a sensor, open Menu, then Sensors, then "Add a device" at the foot of the list. Wake the sensor first: switch it on, or move it a little. Tap Add. Once added, a sensor connects by itself whenever it is switched on and near.',
    'Two devices that send the same measure are never mixed. While two that send the same measure are connected, Sensors shows a choice for it: tap the one to use; the other stands by and takes over if the first is lost, and a strip says so while you ride.',
    'You can ride with no sensors at all. The phone alone gives speed, distance, time, climbing and the map.',
    'To try everything without going outside, open Menu, then Simulated ride. It uses pretend sensors, a pretend radar and pretend lights, and nothing is saved. Pause it and the pretend rider stops; resume and it rides on.',
  ]],
  ['Home', 'The first screen you see', [
    'At the top is a picture of the day where you are: the sky, the weather and the time of day, with a line about today. When Antogo has judged the day, the line gives its call (ride as planned, lighter, easy, or rest); Antogo\'s coach explains it in Antogo itself.',
    'Below it is today\'s ride: what Antogo has planned for you today, or, if nothing is planned, a suggestion with a short reason. On a day for rest or an easy ride, it offers a recovery spin, if you ride. Swipe it for another choice, and tap it to see the workout and start it.',
    'The weather card shows the next hours. Tap it for the full forecast.',
    'Routes, Workouts and Activities open your lists.',
    'The orange Ride bar takes you to your ride pages, ready to start. It names the ride profile you will ride with; swipe the bar sideways to choose another. Menu, under the Ride bar, holds everything else.',
  ]],
  ['Starting a ride', 'From the Ride bar to the first pedal stroke', [
    'Tap the Ride bar. Your ride pages appear with live readings, but nothing is recorded yet.',
    'Swipe up for More, to choose a workout or a route or to check your sensors before you go.',
    'Tap Start when you are ready. The timer starts and the ride is recorded from then on.',
    'If you chose a workout, its page comes first and it begins as the ride starts.',
  ]],
  ['Your ride pages', 'Swiping, and what each page shows', [
    'A ride profile is a set of pages. Swipe left and right to move between them; the dots at the bottom show which page you are on.',
    'Across the top are the ride\'s time (time moving) and the time of day. They stay there on every page.',
    'Each box on a page is a field: its name and units at the top, the number below. A power field shows your zone in color down its left edge, and a full-width one shows the zone\'s name and the last minute of power.',
    'Every dial and bar starts at zero and reaches a little past your own best. If you go past the top, the scale grows at once, so a needle never sticks at the end.',
  ]],
  ['Lap and Pause', 'The two buttons, and the two double-taps', [
    'At the bottom of every ride page are LAP (left) and PAUSE (right). Tap them once. A finger that slides is a swipe, not a tap, so you will not press one by mistake while swiping.',
    'You can also use your fingers anywhere on the page: double-tap with one finger to pause or resume, and double-tap with two fingers to mark a lap. An easy way to remember it: one finger pauses, two fingers lap. Double-taps do not count on the map or the music buttons.',
    'When you mark a lap, a strip shows the lap\'s time, power and distance for a few seconds, with Undo in case it was a mistake.',
    'When paused, a yellow PAUSED strip appears, the timer turns amber, and the buttons become HOLD TO END and RESUME. The ride starts again by itself as soon as you ride off, so a pause by mistake costs nothing.',
    'Press and hold on a field still changes what it shows, paused or not.',
  ]],
  ['The two menus', 'Swipe down and swipe up', [
    'Swipe down from the middle of the screen for the things about your phone and bike. Brightness is always at the top. Under it are up to three tabs: Screen, Lights and Camera. The menu opens on Screen every time; tap Lights or Camera to change to it.',
    'Screen: the look (Auto, Night, Day, Black, Red), the Sound switch (every sound on or off at once), the Battery saver switch, and Lock screen (so rain or a glove cannot press anything; hold to unlock).',
    'Lights: your light sets, with "All off" first, and "Each light", which opens Devices on its Lights tab. Camera: Record clip and Photo, the recording mode, and "All camera settings", which opens Devices on its Camera tab.',
    'A tab is there only when there is something to control: Lights with a light connected, Camera with a camera connected. With neither, there are no tabs, and the Screen controls sit just under brightness.',
    'Yellow means on, or chosen: the look in use, the light set in use, a light\'s mode, a switch that is on. Red means stop, as Stop clip while a clip is being kept. The tab you are on is white, with a white mark on top, and joined to the panel beneath it.',
    'Brightness: drag the slider, or tap a sun at either end to move it one step. Auto hands brightness back to your iPhone. The brightness you choose holds while Cockpit is open; leaving Cockpit gives your iPhone its own back.',
    'The same pull-down opens from the middle of Home and Menu, with Help in place of Lock screen.',
    'The pages go round in a circle: swipe on from the last page to come to the first, or back from the first to come to the last.',
    'Swipe up from the middle of the screen for the ride itself: End ride (hold it for a second and a half) and More. During a workout, Easier, Skip step and Harder are there too.',
    'More holds what needs a moment\'s attention: Pages, Workout, Route, Sensors and Settings. These are best used when stopped.',
    'Swipes begin in the middle of the screen, so the edges stay the iPhone\'s own.',
  ]],
  ['Changing a page', 'Fields, pages, and building your own', [
    'On a ride, press and hold any field to choose what it shows. Pick a group across the top (Power, Heart, Speed and so on), then tap a measure. "Show as" lets some fields show as a dial or bar instead of a number.',
    'To change whole pages, open Menu, then Ride profiles. You see each page with its fields named. Tap one to open it: tap any field to change it, and use Layout, Rename, Move and Delete along the bottom.',
    '"+ Add a page" offers eleven ready-made pages. Tap one to add it; every field on it can be changed afterward.',
    'Blank lets you build your own: choose how many fields (1 to 12), then how they are arranged, and whether a map or the ride chart goes on top. Then tap each empty place to choose its field.',
    'More fields mean smaller numbers. Up to six stay large; at ten to twelve they are about half the size.',
    'A ride profile is a set of pages for one kind of ride (road, gravel, indoors). Make, copy and rename profiles with the Profiles button.',
  ]],
  ['Workouts', 'Following a workout on the road', [
    'Workouts come from Antogo (planned for a day, or sent to the phone), or from a workout file. Open Workouts on Home to see them, and tap one to ride it.',
    'During the workout its page comes first. At the top is the step and its time left, with a ring that empties.',
    'The big number is your power now (smoothed over 3 seconds). The target is written beside "Target". Below, the bar shows the target range in white, your power now as a thin mark, and "Step so far" as a solid marker.',
    '"Step so far" is your average for the step\'s first 30 seconds, and then your Effective Power for the step, which follows your power the way your body does, a little behind. It starts from that 30-second average, so the few seconds you take to come up to the target do not hold it down. Only the step itself counts, not what you rode before it. With conventional metrics chosen in Settings, it is your weighted power instead.',
    'The tile\'s color says how the step is going, judged by the step so far, not by the moment: green inside the range; light green just outside; then amber, orange and red as it drifts further away.',
    'Swipe up for Easier and Harder (the whole workout, 1% at a time) and Skip step.',
    'On your other pages, a one-line strip shows the step, its target and its time left.',
    'With a route as well, the workout page keeps its own fields at their usual sizes and shows no map. When a turn comes within 400 m (a quarter mile), or you leave the route, the turn sign shows across the page; once you are past the turn or back on the route, it clears.',
    'If you do not want to finish a workout, end the ride and start a free one.',
  ]],
  ['Antogo\'s metrics and conventional metrics', 'Two sets of power figures, and which comes first', [
    'Your body does not feel each change in power at once: your breathing and heart rate follow about a minute behind. Effective Power follows your power with that same delay, so a short surge counts for less and a long effort for all it is.',
    'Effective Intensity is Effective Power as a share of your FTP. Effective Load puts intensity and time together: an hour at your FTP is 100.',
    'The conventional figures are Weighted power, Intensity and Load. Weighted power averages your power over 30 seconds and counts hard surges heavily, so on an uneven ride it is usually the higher of the two. On a steady ride they are nearly the same.',
    'Choose which come first in Settings, under Metrics. The choice sets the figures on a ride\'s summary and in Activities, a workout\'s load, "Step so far" on the workout page, the ready-made pages you add from then on, and the watch\'s four fields until you change its pages. Pages you already have stay as they are.',
    'Whichever you choose, the fields of both are always there: press and hold a field on a ride page, tap Power or Laps, and pick. You can put Weighted power and Effective Power side by side.',
    'In the smallest boxes the names are shortened: EP is Effective Power, WP is Weighted power, and "Int." is Intensity.',
    'The ride file holds both sets, so other apps find the conventional figures where they expect them.',
  ]],
  ['Climbs', 'The climb drawer and the climb page', [
    'Cockpit knows a climb when it sees one: about half a mile at 5%, or steeper and shorter. With a route, it knows the climbs ahead of time.',
    'As a climb comes, a drawer rises from the bottom of the page with the climb\'s shape, colored by how steep each part is, and its length and grade. Tap or swipe it away.',
    'The Climb page (add it from Add a page) shows the climb in full, with you on it, the distance and climbing left, and the grade now.',
  ]],
  ['Routes and turns', 'Following a route', [
    'Add a route from a GPX, TCX or FIT file (from Strava, Ride with GPS, Komoot, Garmin and others): open the file on your phone and choose Antogo Cockpit, or tap Add in Routes.',
    'Choose a route before you start. Cockpit points the way to the start, then calls each turn with a tone and, if you like, a voice. Turns, workout tones and car-behind warnings keep sounding with the phone locked or in a pocket, through your headphones if they are connected, and music turns down while Cockpit speaks. With Sound all off in Settings, nothing plays.',
    'On a page with no map, a band above the buttons shows the next turn, how far, and which road.',
    'Where the route file does not name the street at a turn, Cockpit takes the name from its map: the road the route follows after the turn. The voice, the turn band, the map\'s turn sign and the watch then say it ("Turn left onto Glade Drive"). If no one road clearly carries the route there, the turn is called without a name; a name is never guessed. A name in the route file always comes first.',
    'If you leave the route, Cockpit points the way back. For road directions to the start or back to the route, tap the band and choose Apple Maps.',
  ]],
  ['Radar', 'Cars behind you', [
    'With a Garmin Varia radar added, the page warms to red as a car comes up behind you, and a band under the timer counts down 3, 2, 1 with a fuse burning toward "Now". Your fields stay where they are.',
    '"Now" comes two seconds before the car is expected to reach you, so you have time to hold your line as it goes by. It has a tone of its own, a short bright falling pair, and no spoken word. A car that turns off or drops back before then never gets "Now".',
    'A tone sounds as a car is seen and as it closes. Radar voice ("Car behind, six seconds") can be turned on in Settings, then Sound.',
    'The first time a Garmin unit connects, the iPhone asks to pair with it: tap Pair. If a unit later forgets your phone (this can happen after a firmware update or a reset), Cockpit says so once, in Sensors, with the steps to pair it again.',
    'The radar\'s warnings keep working whatever its light or camera is doing: if the radar\'s fuller detail does not start, Cockpit uses its plain warnings without asking.',
  ]],
  ['Lights and light sets', 'Controlling your Bluetooth lights', [
    'Cockpit can switch Garmin Varia lights, the light on a RearVue 820 radar, and Trek lights.',
    'Any Bluetooth light Cockpit recognizes is listed under its own name. Where Cockpit can command it, its modes are buttons. Where it cannot, the card says "Change its mode on the light itself", and shows the mode in use when the light reports it. Such a light is not in light sets, and All off leaves it as it is. Settings a light has beyond its modes are switches under Extras. Where a light\'s Off is not yet known, the first tap of Off tries the values it might be, and its own page lets you say if Off does not turn it off.',
    'Devices, on its Lights tab, lists every light connected now, each with all of its modes as buttons, three to a row (four modes two by two), the mode in use in yellow. Open it from Menu, then Lights, or on a ride from the swipe-down menu\'s Lights tab, then "Each light". A radar with a tail light is listed twice: as a radar on the Sensors tab and as a light on the Lights tab. Tap a light\'s name for its own page: its name, where it is mounted, its battery, its device log and Forget.',
    'If a light stops answering, it shows "Can\'t be controlled right now" and Cockpit keeps trying quietly; everything else carries on.',
    'Off is always the last button on a light.',
    'Brake light: a rear light that can change how its brake light shows (such as the RearVue 820) has a Brake light row on its card: Solid, Flashing or Off.',
  ]],
  ['Camera', 'A camera light, such as the Varia Vue', [
    'A camera does two things. Recording is the camera filming to its own loop, by itself; its recording mode says when: Off, Continuous, or On radar activity. A clip is footage that is kept: Record clip starts keeping, Stop clip ends it. Photo takes a snapshot.',
    'Swipe down on any screen: with a camera connected, the menu has a Camera tab. It holds Record clip and Photo, and the recording mode: Off, Continuous, or On radar (short for On radar activity). Record clip turns red and reads Stop clip while a clip is being kept. While the camera is recording, a red dot sits beside the word Camera on the tab, and "Recording" shows on the panel.',
    '"All camera settings", at the foot of that tab, opens Devices on its Camera tab, with what your camera has: recording mode, video quality, Stabilize (stabilize video), Audio (record audio), incident recording, and what is shown on the video (GPS, your speed, the date and time). Each shows what the camera reports. The Camera tab is there whenever a camera is connected or has been added.',
    'On radar activity: Cockpit tells the camera when your radar sees a vehicle behind and when the road is clear, so it records around each one. Any connected radar works. With no radar connected, the camera records continuously, by its own rule.',
    'The speed unit and the date and time formats on the video follow Cockpit\'s units and your iPhone\'s region; Cockpit sets them on the camera.',
    'Di2 buttons can take a photo, switch recording on or off (between Continuous and the mode you had before), and start or stop a clip. Cockpit never starts or stops the camera by itself.',
    'A light set is your choice of mode for every light at once, such as Day, Night or Group ride. Swipe down, choose the Lights tab and tap a set: every light changes together. "All off" is always first.',
    'Tap "Each light" to set any one light on its own: each of its modes is a button.',
    'Make and change your sets in Devices, on the Lights tab, then Edit light sets.',
  ]],
  ['Sensors', 'Adding, connecting and forgetting devices', [
    'Devices is one screen with three tabs: Sensors, Lights and Camera (Camera only when a camera is connected or has been added). The title and the tabs stay put; the list beneath scrolls when it is long. It opens from Menu, then Sensors or Lights, and on a ride from the swipe-up menu, then More, then Sensors.',
    'The Sensors tab lists each device connected now under its own name: the name you gave it, or else the name the device reports. Beneath the name is what Cockpit has found the device gives since it connected, such as Power · Cadence, Heart rate, Radar or Camera, then its battery when it reports one. Cockpit does not guess what a device is: a measure is listed only once the device is found to give it. Its live reading is at the right: a number, or for a radar Clear or the cars behind, for a camera Ready or Recording.',
    'The Apple Watch is listed the same way while it is connected, under the watch\'s own name, with only what it is sending or has said it can send.',
    'Only when two connected devices give the same measure does a choice appear above the cards: tap the one to use. Then, on those two cards only, that measure says "in use" or "standing by". A device that is the only one giving its measure says neither. A device that dropped out on this ride is listed as not connected, with Reconnect.',
    'A device that announces a name cut short is shown by the whole name it gives once connected, and Cockpit remembers it.',
    'Under each list, "Nearby, used before" shows devices you have added that are in reach but not connected: one tap connects.',
    '"Add a device", at the foot of the Sensors tab, looks for what is near; the list scrolls when many are near. A device you have used before says Connect; a new one says Add. Once it connects you are taken back to your list.',
    'At the start of a ride, Cockpit connects the devices you used last time with that profile, if they are in reach. It says nothing about a device that is not there.',
    'If one of your devices is switched on during a ride, a small strip asks "Found: (its name). Connect?" with Connect and Not now. It waits while a car is behind or a turn is called, and goes by itself after ten seconds. Each device is asked about once a ride.',
    'A device counts as in use once it has stayed connected for 30 seconds on a ride. If a device in use drops out, a yellow strip says so once; tap it to clear it. Devices you did not bring, or that were only near as you set off, are never mentioned.',
    'To remove a device for good, open "Add a device", then "Forget a device".',
    'If a device is misbehaving, tap it in Sensors, then "Record a device log", use it for a minute, and share the log.',
  ]],
  ['Di2 buttons', 'Using your Shimano shifter buttons', [
    'Spare buttons on Shimano Di2 shifters can work Cockpit: turn pages, mark a lap, pause, dismiss an alert, change your lights, play, skip and change the volume of your music, or, with a camera connected, take a photo, switch recording on or off, and start or stop a clip.',
    'First, in Shimano\'s E-Tube Project app, give the spare buttons a D-Fly channel (1 to 4). Close E-Tube, wake the bike, and add it in Sensors.',
    'Open Menu, then Di2 buttons. Each button has three jobs: press, hold and press twice. Tap a box to choose its job, and tap a button\'s name to call it what you know it as, such as "Left hood". The last press heard shows at the top.',
    'A button does the same job on every screen.',
  ]],
  ['Colors and looks', 'Night, Day, Black and Red night', [
    'Night is deep blue, Day is white for bright sun, Black is the plainest and saves battery on most iPhones, and Red night keeps your eyes used to the dark.',
    'Auto chooses Day from sunrise to sunset and Night after dark. Choose in Settings, then Colors.',
    '3D map in Settings tilts the map you ride with toward the road ahead and stands the buildings up. Red night stays flat, and route and ride pages always show a flat map.',
    'Battery saver is yours to turn on or off, in Settings or with its switch on the swipe-down menu\'s Screen tab. It dims the screen when you are not touching it (a touch brightens it) and redraws the map less often. It never changes your colors or the 3D map, and a small battery beside the clock shows while it is on.',
    `Cockpit never turns battery saver on by itself. If your iPhone drops under ${Math.round(THRESHOLDS.saverBelow * 100)}% while unplugged on a ride, a strip offers it once; tap "Turn on battery saver", or ✕ to carry on as you were.`,
  ]],
  ['Music', 'Steering Apple Music while you ride', [
    'Add the Music page from Add a page. It shows the song playing, three large buttons, a volume bar and "Choose a playlist".',
    'The volume follows your phone\'s and your headphones\' volume.',
  ]],
  ['Ending a ride', 'Saving, and your activities', [
    'Swipe up and hold End ride, or pause and hold "Hold to end". Then choose Save the ride; press and hold Hold to discard to throw it away (a discarded ride cannot be brought back); or Keep riding.',
    'If you ended a ride by mistake, you can delete it from the summary.',
    'Activities on Home lists your rides. Tap one for its map, numbers and laps, to share the file, or to send it to Antogo.',
    'If the app closed during a ride, Home offers to save what was recorded.',
  ]],
  ['Apple Health', 'Saving your rides to Health', [
    'Cockpit can save each ride you save to Apple Health, as a cycling workout. It is off until you turn on "Save rides to Apple Health" in Settings; the iPhone then asks your permission.',
    'What is saved: the ride\'s start and end, its pauses, distance, heart rate, energy when you rode with power, and the route when the phone had GPS. Cockpit reads nothing from Health.',
    'A simulated ride and a discarded ride are never saved to Health, and a ride is saved there once. If a ride could not be added, its page says so and offers to try again.',
    'Turn it off in Settings at any time. Rides already in Health stay there; remove them in the Health app if you want them gone.',
    'If you did not allow it when asked: in the iPhone\'s Settings, open Health (under Apps on recent versions of iOS), then Data Access & Devices, then Antogo Cockpit, and turn on Workouts. Then turn the switch on again.',
  ]],
  ['Working with Antogo', 'Your plan, your numbers, your rides', [
    'Antogo is the training app that goes with Cockpit. Both can share one folder in iCloud Drive or another cloud drive.',
    'With the folder chosen (Settings, then Antogo), your FTP, zones and weight come from Antogo, your planned rides appear on Home, and each ride you finish goes back to Antogo by itself.',
    'Cockpit works fully on its own without Antogo. Using Cockpit never uses Antogo\'s AI.',
  ]],
  ['Map data', 'Where the maps come from', [
    'The maps are made from OpenStreetMap, the map of the world built by its contributors. Map data © OpenStreetMap contributors, available under the Open Database License: openstreetmap.org/copyright',
    'The map tiles follow the OpenMapTiles schema, © OpenMapTiles (openmaptiles.org), and are served by OpenFreeMap (openfreemap.org).',
    'Every map shows a short credit in its corner. The small map pictures in the lists are credited here.',
    'The route map on the Apple Watch draws the roads near you from the same OpenStreetMap data; it is credited here, so the watch\'s screen stays clear.',
    'The licenses of the open-source software in Cockpit are in Open-source notices, at the foot of Help and of Settings.',
  ]],
  ['Apple Watch', 'Cockpit on your wrist', [
    'If you have an Apple Watch, Cockpit puts a companion app on it. Your iPhone records the ride, as always: its position, your sensors, your laps and your ride file. The watch shows the ride and works the buttons, so the phone can stay in a pocket or on the handlebars.',
    'Start a ride from either. On the phone, tap Start as usual and the watch app opens by itself. On the watch, open Cockpit and press Start. Cockpit must be open on your iPhone (it may be behind a locked screen); if it has been closed, the watch asks you to open it.',
    'On the watch, turn the Digital Crown or swipe up and down to go round the ride pages: your key numbers, the workout step when a workout is running, and the next turn when you follow a route. Swipe right for the Remote: Pause, Lap, your lights, End (while paused, by pressing and holding it), and two arrows that turn the page on the phone. Pressing and holding the top of the Remote opens the button check. Swipe left for Music: the music Cockpit plays on your iPhone, with buttons for the track and the volume.',
    'Buttons: on Apple Watch Ultra, set Settings, Action Button, to Workout, then Cockpit. The Action button then starts a ride, and each later press pauses or resumes it. On watches with double tap, tapping your finger and thumb together twice starts, pauses and resumes. Lap is on the screen. End ride appears when the ride is paused, and asks once.',
    'The watch\'s pages belong to the ride profile, like the phone\'s. A new rider starts with key numbers, the workout step (while a workout runs), the next turn (on a route), a route map and four fields. To change them, open Menu, then Watch (shown once the watch app is installed). At the top is a picture of the watch showing the page you chose, drawn exactly as the watch draws it, with sample numbers. Tap a field on the picture, then Change, to choose what it shows. Below the picture, the pages are in the order the Digital Crown turns through them: tap one to see it, then Move, Hide or Delete it; the last one adds a page. On the watch, press and hold a field, turn the Digital Crown to another (one field for each click) and tap it. Both change the same pages.',
    'Watch look, at the foot of the Watch page: Follow the phone (the watch\'s map takes the phone\'s look), Day, Night, Black or Red night. The map takes the look you choose; the other pages stay black. Red night turns every screen of the watch red for riding in the dark: zones and cars behind are told by their words and shapes, not by color. The watch-face tile keeps the watch face\'s own colors.',
    'The route map is a line drawing: the route ahead in bold, the road you have ridden in a second color (dotted in Red night), and you facing up, low on the screen. Roads are drawn by their importance: main roads wide, connecting roads thinner, neighborhood streets faint, and trails dashed; the main streets are named, and the street of your next turn always is. The map zooms by itself to keep the next turn in view, closer as the turn nears. To zoom it yourself, tap the map and turn the Digital Crown (a scale shows the width); tap the map twice to let it zoom by itself again. With no route it shows the way back to where you started. The workout page has no map: when a turn comes within 400 m (a quarter mile), or you leave the route, a turn band shows across it, then clears. When a ride ends, the watch shows its time, distance, climb and averages, and tells you it is saved on your iPhone.',
    'The faint roads on the watch\'s map come from OpenStreetMap, the same map data as Cockpit\'s own maps. Map data © OpenStreetMap contributors; see Map data in Help.',
    'The watch-face tile: long-press your watch face, tap Edit, choose a place, and pick Antogo Cockpit. Before a ride it shows today\'s workout and its length (or Ready to ride); during a ride, the ride time and distance. Tap it to open Cockpit.',
    'The watch taps your wrist: two quick taps when a workout step changes, one long tap when a turn is ahead and another at the turn, a firm double tap for each car behind, three taps when you leave the route, and one tap when the ride pauses or resumes.',
    'If your iPhone is locked or in a pocket, the watch still shows your ride time, distance, speed, heart rate, power and cars behind. The workout step and the next turn come from the phone\'s screens, so they show grey until the phone wakes. If the watch and phone lose each other, the watch keeps the ride time running and says "Waiting for iPhone"; your ride is still recording on the phone, and they find each other again by themselves.',
    'Heart rate: the watch can send your heart rate to Cockpit. While the watch is connected, it is listed on the Sensors tab under its own name like any device, with what it sends and its reading. If another connected device gives heart rate too, both are listed by name in a choice above the cards; tap the one to use. The other stands by.',
    'Apple Health: the watch app asks for Apple\'s permission to read your heart rate during a ride, and Apple asks it to request permission for workouts too. Cockpit on the watch never saves anything to Health. Your ride goes to Health only from your iPhone, and only if you turn on Save rides to Apple Health in Settings. Do not start Apple\'s own Workout app as well: that would put the ride in Health twice.',
  ]],
  ['About', 'This app', [
    'Antogo Cockpit, the bike computer. Better science. Better cycling.',
    'Cockpit reads your sensors directly over Bluetooth. Nothing you ride leaves your phone unless you send it or choose an Antogo folder.',
  ]],
];

/** A topic whose name is too long for the top of its own page. */
const HEAD: Record<string, string> = { 'Antogo\'s metrics and conventional metrics': 'Two sets of metrics' };

/** The map's sources, written as plain addresses in Help, open in the browser. */
const LINKS: Record<string, string> = { 'openstreetmap.org/copyright': MAP_SOURCES.osmCopyright, 'openmaptiles.org': MAP_SOURCES.openMapTiles, 'openfreemap.org': MAP_SOURCES.openFreeMap };
const linked = (line: string) => line.split(/(openstreetmap\.org\/copyright|openmaptiles\.org|openfreemap\.org)/).map((part) => (LINKS[part] ? <a href={LINKS[part]} target="_blank" rel="noopener">{part}</a> : part));

export function Help({ back }: { back: () => void }) {
  const [open, setOpen] = useState<number | undefined>();
  const [notices, setNotices] = useState(false);
  const HELP = helpFor(!!hub.settings.folder);
  const t = open != null ? HELP[open] : undefined;
  if (notices) {
    return (
      <div class="screen scroll still">
        <Header title="Open-source notices" onBack={() => setNotices(false)} />
        <Notices />
      </div>
    );
  }
  if (t) {
    return (
      <div class="screen scroll still">
        <Header title={HEAD[t[0]] ?? t[0]} onBack={() => setOpen(undefined)} />
        {t[2].map((l) => <p class="help-p">{linked(l)}</p>)}
        {open! + 1 < HELP.length ? <button class="mn-row" onClick={() => setOpen(open! + 1)}><span><b>Next: {HELP[open! + 1][0]}</b><small>{HELP[open! + 1][1]}</small></span><em aria-hidden="true">›</em></button> : null}
      </div>
    );
  }
  return (
    <div class="screen scroll still">
      <Header title="Help" onBack={back} />
      {HELP.map(([title, sub], i) => <button class="mn-row" onClick={() => setOpen(i)}><span><b>{title}</b><small>{sub}</small></span><em aria-hidden="true">›</em></button>)}
      <button class="mn-row" onClick={() => setNotices(true)}><span><b>Open-source notices</b><small>The licenses of the software in Cockpit</small></span><em aria-hidden="true">›</em></button>
    </div>
  );
}
