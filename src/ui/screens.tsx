/** The screens around the ride: home, sensors, the list of pages and the page editor, past rides, and settings. */
import { Sky, WeatherTile, sceneOf, sceneWords } from './Weather';
import { homeLine } from '../engine/homeLine';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText, field, looksFor } from '../engine/fields';
import { sunTimes } from '../engine/sun';
import type { Live, RideRecord } from '../engine/recorder';
import { hub } from '../hub';
import { LAYOUTS, TEMPLATES, applyLayout, layoutEffect, layoutOf, newId, starterPages, type Block, type Finish, type Layout, type Page, type Size, type Theme, type Units } from '../settings';
import { listRides, listRoutes } from '../store/db';
import type { Route } from '../engine/route';
import type { Workout } from '../cycling/engine/types';
import { workoutSeconds } from '../cycling/engine/workout';
import { suggestToday, type SuggestCard } from '../engine/suggest';
import { Header, Logo, NumberField, dateText } from './bits';
import { FieldChooser } from './FieldChooser';
import { rowWeight, rowsOf } from './layout';
import { PageView } from './PageView';
import { FolderCard, WorkoutBars } from './Workouts';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

// ── Home ────────────────────────────────────────────────────────────────────

export type Go = (to: 'ride' | 'routes' | 'workouts' | 'sensors' | 'pages' | 'profiles' | 'history' | 'settings' | 'help' | 'menu' | 'weather') => void;

const clock12 = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The picture at the top of the opening page: hills, a road, and the sun where it is in the sky now. */
export interface Look { workout: Workout; basis: 'power' | 'hr'; plannedId?: string; when: string }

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
      {reason ? <small>{reason}</small> : null}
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
  if (open.length) {
    todayTile = <Swiper colour="#FFB877">{open.map((c, i) => <TodayCard cap={`Today · from Antogo${open.length > 1 ? ` · ${i + 1} of ${open.length}` : ''}`} title={c.workout.name} w={c.workout} by={by(c.basis)} onOpen={() => look({ workout: c.workout, basis: c.basis, plannedId: c.id, when: 'planned for today in Antogo' })} />)}</Swiper>;
  } else if (planned.length) {
    todayTile = <div class="today-done">Today’s ride is done: {planned[0].workout.name}.</div>;
  } else if (s.suggest !== false) {
    const cards = suggestToday({ day, rides, near: sh?.near ?? [], dayReads: sh?.dayReads ?? [], onPhone: [...(sh?.sent ?? []), ...(sh?.coming ?? []).filter((c) => c.date > day)], ftp: s.ftp, hasFolder: !!s.folder });
    const colour = (c: SuggestCard) => (c.words ? '#C77DFF' : c.who === 'antogo' ? '#6fd6ef' : c.who === 'phone' ? '#2EE6A6' : '#FFC53D');
    const capOf = (c: SuggestCard) => (c.who === 'phone' ? 'On your phone · fits today' : `Suggested today · by ${c.who === 'antogo' ? 'Antogo' : 'Cockpit'}${c.asOf ? ` · as of ${new Date(`${c.asOf}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })}` : ''}`);
    shownReason = cards[0]?.reason;
    if (cards.length) todayTile = <Swiper colour={colour(cards[0])}>{cards.map((c) => <TodayCard cap={capOf(c)} title={c.title} w={c.words ? undefined : c.workout} by={by(c.basis)} reason={c.reason} onOpen={c.workout && !c.words ? () => look({ workout: c.workout!, basis: c.basis, when: c.who === 'phone' ? 'on your phone' : `suggested by ${c.who === 'antogo' ? 'Antogo' : 'Cockpit'}` }) : undefined} />)}</Swiper>;
  }

  // The line under the greeting: Antogo's read of today, the plan, the forecast, then your own rides (homeLine).
  const message = homeLine({ day, now: now.getTime(), dayReads: sh?.dayReads ?? [], planned: open[0] ? { name: open[0].workout.name, minutes: Math.round(workoutSeconds(open[0].workout.blocks) / 60) || undefined } : undefined, weather: hub.weather, rideStarts: rides.map((r) => r.start), suggestionReason: shownReason });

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
      <div class="home-top"><Logo height={28} /><div class="product">COCKPIT</div><div class="home-date">{now.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}</div></div>
      {recovered ? (
        <div class="card warn">
          <div class="cap"><span>An unfinished ride was found</span></div>
          <p>{dateText(recovered.start)}, {clockText(recovered.summary.movSecs)} ridden. The app closed before it was ended.</p>
          <div class="pair"><button class="btn go" onClick={() => onRecovered(true)}>Save it</button><button class="btn" onClick={() => onRecovered(false)}>Discard</button></div>
        </div>
      ) : null}
      <div class="hero-card scene">
        <Sky period={scene.period} sky={scene.sky} sunShare={scene.sunShare} nightShare={scene.nightShare} moon={scene.moon} south={(l.lat ?? hub.weather?.lat ?? 1) < 0} windMs={scene.windMs} windDeg={scene.windDeg} />
        <div class={`hero-words ${scene.period}${scene.sky !== 'clear' && scene.sky !== 'partly' ? ' grey' : ''}`}><h1>{greeting}</h1><p>{message}</p></div>
      </div>
      {todayTile}
      <div class="home-tiles">
        <button class="home-tile" onClick={() => go('routes')}>{routes[0] ? <RouteLine r={routes[0]} /> : ic('M5 19c3-6 6 2 9-4s4-6 5-9', '#FF9636', 40)}<b>Routes</b><small>{routes.length ? `${routes.length} on this phone` : 'Add a route file'}</small></button>
        <button class="home-tile" onClick={() => go('workouts')}>{firstWk ? <div class="tile-art"><WorkoutBars workout={firstWk} height={40} /></div> : ic('M4 18V9M9 18V5M14 18v-7M19 18V8', '#FFC53D', 40)}<b>Workouts</b><small>{onPhone ? `${onPhone} on this phone` : s.folder ? 'None planned' : 'From Antogo'}</small></button>
        <button class="home-tile" onClick={() => go('history')}>{ic('M3 12h4l3-7 4 14 3-7h4', '#2EE6A6', 40)}<b>Activities</b><small>{last ? `${dateText(last.start).split(',')[0]} · ${(u ? last.summary.dist / 1609.344 : last.summary.dist / 1000).toFixed(1)} ${u ? 'mi' : 'km'} · ${clockText(last.summary.movSecs)}` : 'Your rides appear here'}</small></button>
        <WeatherTile open={() => go('weather')} fallback={light} words={sceneWords(hub.weather, scene, u, light)} />
        <button class="home-tile" onClick={() => go('menu')}>{ic('M4 7h16M4 12h16M4 17h16', '#c9d6ee', 34)}<b>Menu</b></button>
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

export type MenuTo = 'settings' | 'profile' | 'sensors' | 'lights' | 'sound' | 'screen' | 'profiles' | 'help' | 'practice';
export function Menu({ back, go }: { back: () => void; go: (to: MenuTo) => void }) {
  useHub();
  const s = hub.settings;
  const row = (to: MenuTo, colour: string, d: string, name: string, sub: string) => (
    <button class="menu-row" onClick={() => go(to)}>
      <span class="menu-icon" style={{ background: `${colour}22` }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={colour} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg></span>
      <span class="grow"><b>{name}</b><small>{sub}</small></span><span class="mute">›</span>
    </button>
  );
  const lights = s.sensors.filter((k) => (k.modes?.length ?? 0) > 0 || k.lightKind).length;
  return (
    <div class="screen scroll">
      <Header title="Menu" onBack={back} />
      {row('settings', '#c9d6ee', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2', 'Settings', `${s.units === 'imperial' ? 'Miles' : 'Kilometres'} · auto-pause · rides kept · Antogo folder`)}
      {row('profile', '#FF9636', 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c1-4 4.5-6 8-6s7 2 8 6', 'My profile', `FTP ${s.ftp} W · heart rates · zones · weight${s.numbers === 'cycling' ? ' · from Antogo' : ''}`)}
      {row('sensors', '#19C6E8', 'M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13', 'Sensors', 'Power · heart rate · speed · cadence · radar')}
      {row('lights', '#FFC53D', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', 'Lights', lights ? `${lights} ${lights === 1 ? 'light' : 'lights'} · light sets` : 'Your lights and light sets')}
      {row('sound', '#C77DFF', 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6', 'Sound', 'Workout, radar and route: tones and voice')}
      {row('screen', '#3B8FFF', 'M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3zM10 18h4', 'Screen', 'Brightness · colours · stay awake · battery saver · climbs')}
      {row('profiles', '#2EE6A6', 'M4 4h7v16H4zM13 4h7v7h-7zM13 13h7v7h-7z', 'Ride profiles', `${(s.profiles.length || 1)} saved · their pages and fields`)}
      {row('help', '#93a7cc', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01', 'Help and About', 'How everything works')}
      {row('practice', '#FF5A5F', 'M5 3l14 9-14 9z', 'Practice ride', hub.route ? `Pretend sensors and radar, riding “${hub.route.name}” from just off its start` : 'Pretend sensors, radar and road: see every screen working')}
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
  lapP: 238, lapNp: 244, lapPMax: 480, lastLapP: 221, balance: 49, hr: 152, hrAvg: 141, hrMax: 171, hrPct: 84, hrZone: 4, lapHr: 149, spd: 8.67, spdAvg: 8.1, spdMax: 17.2, lapSpd: 8.4,
  cad: 91, cadAvg: 88, cadMax: 118, lapCad: 90, dist: 37980, lapDist: 4020, movSecs: 4448, elapsed: 4710, lapSecs: 492, lapN: 4, alt: 138, asc: 378, desc: 351, grade: 2.4, vam: 520, heading: 315, kcal: 946, gpsAcc: 5,
};
const sampleLive = (): Live => {
  const l = hub.live;
  const has = l.state !== 'idle' || l.power != null || l.hr != null;
  if (has) return l;
  const { ftp, maxHr } = hub.settings;
  // The sample follows the rider's own settings, so the zone colours shown are the ones they will see.
  return { ...SAMPLE, power: ftp * 0.93, p3: ftp * 0.94, p5: ftp * 0.94, p10: ftp * 0.92, p30: ftp * 0.9, pAvg: ftp * 0.78, np: ftp * 0.86, lapP: ftp * 0.9, lapNp: ftp * 0.92, lastLapP: ftp * 0.84, pMax: ftp * 2.4, hr: maxHr * 0.84, hrAvg: maxHr * 0.78, hrMax: maxHr * 0.95, lapHr: maxHr * 0.83 };
};
const sampleRecent = () => {
  const r = hub.rec.recent;
  if (r.pw.some((v) => !Number.isNaN(v)) || r.hr.some((v) => !Number.isNaN(v))) return r;
  const { ftp, maxHr } = hub.settings;
  const wave = (base: number, amp: number, k: number) => Array.from({ length: 300 }, (_, i) => base + amp * Math.sin(i / k) + amp * 0.4 * Math.sin(i / 7));
  return { pw: wave(ftp * 0.85, ftp * 0.12, 40), hr: wave(maxHr * 0.8, maxHr * 0.04, 60), spd: wave(8.2, 1.2, 50), cad: wave(88, 5, 30), alt: wave(130, 14, 80) };
};

/** A small picture of a page's layout: its rows and blocks, with the map in the brand blue. */
function Thumb({ blocks, empty }: { blocks: Block[]; empty?: boolean }) {
  return (
    <div class={`thumb${empty ? ' blank' : ''}`} aria-hidden="true">
      {rowsOf(blocks).map((row) => <div style={{ flex: `${rowWeight(row)} 1 0` }}>{row.map((b) => <i class={b.kind === 'map' ? 'm' : b.kind === 'chart' ? 'c' : b.look && b.look !== 'number' ? 'g' : ''} style={{ flex: b.kind !== 'field' ? 6 : b.size === 'S' ? 2 : b.size === 'M' ? 3 : 6 }} />)}</div>)}
    </div>
  );
}

export function Pages({ back, profiles, edit }: { back: () => void; profiles: () => void; edit: (id: string) => void }) {
  useHub();
  const pages = hub.settings.pages;
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const [choosing, setChoosing] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const i = Math.min(sel, pages.length - 1);
  const page = pages[i];
  const set = (next: Page[]) => hub.update({ pages: next });
  const show = (n: number, smooth = true) => { setSel(n); const el = rail.current?.children[n] as HTMLElement | undefined; el?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', inline: 'center', block: 'nearest' }); };
  const onScroll = () => {
    const el = rail.current; if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, gap = Infinity;
    Array.from(el.children).forEach((c, n) => { const h = c as HTMLElement; const d = Math.abs(h.offsetLeft + h.offsetWidth / 2 - mid); if (d < gap) { gap = d; best = n; } });
    if (best !== sel && best < pages.length) setSel(best);
  };
  const move = (by: number) => { const j = i + by; if (j < 0 || j >= pages.length) return; const next = [...pages]; [next[i], next[j]] = [next[j], next[i]]; set(next); window.setTimeout(() => show(j), 30); };
  const add = (name: string, blocks: Block[], thenEdit = false) => { const id = newId(); set([...pages.slice(0, i + 1), { id, name, blocks }, ...pages.slice(i + 1)]); setAdding(false); if (thenEdit) edit(id); else window.setTimeout(() => show(i + 1), 30); };
  const copy = () => { set([...pages.slice(0, i + 1), { ...page, id: newId(), name: `${page.name} copy`.slice(0, 24), blocks: page.blocks.map((b) => ({ ...b, id: newId() })) }, ...pages.slice(i + 1)]); window.setTimeout(() => show(i + 1), 30); };
  const remove = () => { if (pages.length > 1) { set(pages.filter((p) => p.id !== page.id)); setConfirming(false); window.setTimeout(() => show(Math.max(0, i - 1)), 30); } };
  const visible = pages.filter((p) => !p.hidden).length;
  // The previews are the real page, drawn at phone size and scaled to leave room for the controls beneath.
  const k = Math.max(0.3, Math.min(0.56, (window.innerHeight * 0.4 - 56) / 640));
  const left = pages[i - 1], right = pages[i + 1];
  const where = left && right ? `Between ${left.name} and ${right.name}` : left ? `Last, after ${left.name}` : right ? `First, before ${right.name}` : 'Your only page';
  const { profiles: all, profileId } = hub.settings;
  const profile = all.find((p) => p.id === profileId);
  // The profile ridden with is chosen on Home's Ride bar. Editing another one here shows it while it is edited, and the
  // one ridden with is put back on leaving.
  if (!editing.ridden) editing.ridden = profileId;
  const [picking, setPicking] = useState(false);
  const leave = () => { const r = editing.ridden; editing.ridden = undefined; if (r && r !== hub.settings.profileId && hub.settings.profiles.some((p) => p.id === r)) hub.useProfile(r); back(); };
  const ridden = all.find((p) => p.id === editing.ridden);
  return (
    <div class="screen pages">
      <Header title="Ride profiles" onBack={leave} right={all.length > 1 ? <button class="btn small" onClick={() => setPicking(true)}>Select Profile</button> : <button class="btn small" onClick={profiles}>Profiles</button>} />
      <button class="editing-banner" onClick={() => setPicking(true)}>
        <span><span class="eb-cap">Editing</span> <b>{profile?.name || 'Unnamed'}</b></span>
        <small>{profile?.id === editing.ridden ? 'The profile you ride with' : `You ride with ${ridden?.name ?? 'another'}`}</small>
      </button>
      {picking ? (
        <div class="sheet-back" onClick={() => setPicking(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Select a profile to edit</h2>
          <div class="pick-list">{all.map((p) => (
            <button class={`pick-row${p.id === profileId ? ' on' : ''}`} onClick={() => { hub.useProfile(p.id); setPicking(false); window.setTimeout(() => show(0, false), 30); }}>
              <span class="grow"><b>{p.name || 'Unnamed'}</b><small>{p.pages.filter((x) => !x.hidden).length} pages{p.pages.some((x) => x.hidden) ? ` · ${p.pages.filter((x) => x.hidden).length} hidden` : ''}{p.id === editing.ridden ? ' · ridden with' : ''}</small></span>
              {p.id === profileId ? <span class="chip on">Editing</span> : null}
            </button>
          ))}</div>
          <button class="btn" onClick={() => { setPicking(false); profiles(); }}>New, copy, rename or delete profiles ›</button>
        </div></div>
      ) : null}
      <div class="card order">
        <div class="cap"><span>Pages in riding order</span><span>{visible} shown{visible < pages.length ? ` · ${pages.length - visible} hidden` : ''}</span></div>
        <div class="order-strip">
          {pages.map((p, n) => (
            <button class={`order-item${n === i ? ' on' : ''}${p.hidden ? ' hidden' : ''}`} onClick={() => show(n)} aria-label={`Page ${n + 1}, ${p.name}`}>
              <Thumb blocks={p.blocks} /><span>{n + 1} · {p.name}</span>{p.hidden ? <em class="hidden-tag">Hidden</em> : null}
            </button>
          ))}
          <button class="order-item add" onClick={() => setAdding(true)} aria-label="Add a page"><div class="thumb plus">+</div><span>Add</span></button>
        </div>
      </div>
      <div class="rail" ref={rail} onScroll={onScroll} style={{ padding: `0 calc(50% - ${(366 * k) / 2}px)` }}>
        {pages.map((p, n) => (
          <div class={`rail-card${n === i ? ' on' : ''}${p.hidden ? ' hidden' : ''}`} key={p.id} style={{ width: `${366 * k}px`, height: `${640 * k}px` }} onClick={() => { if (n !== i) show(n); }}>
            <div class="rail-in" style={{ transform: `scale(${k})` }}><PageView page={p} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onHold={n === i ? (b) => { if (p.blocks.find((x) => x.id === b)?.kind === 'field') setChoosing(b); } : undefined} /></div>
          </div>
        ))}
      </div>
      <div class="rail-foot">
        {naming ? <input class="rename" value={page.name} maxLength={24} aria-label="Page name" autofocus onInput={(e) => set(pages.map((p) => (p.id === page.id ? { ...p, name: (e.target as HTMLInputElement).value } : p)))} onBlur={() => setNaming(false)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(false); }} /> : <b>{i + 1} · {page.name}{page.hidden ? ' · hidden' : ''}</b>}
        <span class="cap"><span>{where}</span></span>
        <span class="mute">Press and hold a field to change it</span>
      </div>
      <div class="trio-btn"><button class="btn" disabled={i === 0} onClick={() => move(-1)}>‹ Move left</button><button class="btn go" onClick={() => edit(page.id)}>Edit</button><button class="btn" disabled={i === pages.length - 1} onClick={() => move(1)}>Move right ›</button></div>
      <div class="quad">
        <button class="btn" onClick={() => setNaming(true)}>Rename</button>
        <button class="btn" disabled={!page.hidden && visible <= 1} onClick={() => set(pages.map((p) => (p.id === page.id ? { ...p, hidden: !p.hidden } : p)))}>{page.hidden ? 'Show in rides' : 'Hide in rides'}</button>
        <button class="btn" onClick={copy}>Copy</button>
        <button class="btn danger" disabled={pages.length <= 1} onClick={() => setConfirming(true)}>Delete</button>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} /> : null}
      {confirming ? (
        <div class="sheet-back" onClick={() => setConfirming(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{page.name}”?</h2><p>The page and its layout are removed from this profile. Hide keeps it for later.</p>
          <button class="btn danger-fill" onClick={remove}>Delete it</button><button class="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </div></div>
      ) : null}
      {adding ? (
        <div class="sheet-back" onClick={() => setAdding(false)}><div class="sheet tall" onClick={(e) => e.stopPropagation()}>
          <div class="ch-head"><h2>Add a page after “{page.name}”</h2><button class="btn small" onClick={() => setAdding(false)}>Cancel</button></div>
          <div><div class="strong">Ready-made</div><div class="mute">Fields already chosen. Change any of them afterwards.</div></div>
          <div class="templates three">
            {TEMPLATES.map((t) => { const blocks = t.make(); return <button class="card tap tpl" onClick={() => add(t.name, blocks)}><Thumb blocks={blocks} /><div class="strong">{t.name}</div><div class="mute">{t.hint}</div></button>; })}
          </div>
          <div><div class="strong">Empty layouts</div><div class="mute">Pick a shape, then tap each place to choose its field.</div></div>
          <div class="templates three">
            {LAYOUTS.map((l) => { const blank = applyLayout({ id: '', name: '', blocks: [] }, l, () => ['number'], true); return <button class="card tap tpl" onClick={() => add('New page', blank.blocks, true)}><Thumb blocks={blank.blocks} empty /><div class="strong">{l.name}</div><div class="mute">{l.places.filter(([k]) => k === 'field').length} places</div></button>; })}
          </div>
        </div></div>
      ) : null}
    </div>
  );
}

/** Which profile is ridden with, kept while another is being edited (the editing screens come and go). */
const editing: { ridden?: string } = {};

// ── Editing one page ────────────────────────────────────────────────────────

const looksOf = (id: string | undefined, size: Size) => looksFor(field(id), size);

export function EditPage({ id, back }: { id: string; back: () => void }) {
  useHub();
  const pages = hub.settings.pages;
  const page = pages.find((p) => p.id === id);
  const [choosing, setChoosing] = useState<string | undefined>();
  const [picking, setPicking] = useState(false);
  if (!page) return <div class="screen"><Header title="Page" onBack={back} /></div>;
  const save = (next: Page) => hub.update({ pages: pages.map((p) => (p.id === id ? next : p)) });
  const current = layoutOf(page);
  const effect = (l: Layout) => { const e = layoutEffect(page, l); return l.id === current?.id ? 'In use' : [`Keeps ${e.keeps}`, e.drops ? `drops ${e.drops}` : '', e.adds ? `adds ${e.adds}` : ''].filter(Boolean).join(' · '); };
  const k = Math.max(0.5, Math.min(1, (window.innerHeight - 250) / 640));
  return (
    <div class="screen editing">
      <Header title="Edit page" onBack={back} right={<button class="btn small go" onClick={back}>Done</button>} />
      <div class="pair">
        <button class="card tap edit-top" onClick={() => setPicking(true)}><Thumb blocks={page.blocks} /><span><span class="cap"><span>Layout</span></span><b>{current?.name ?? 'Your own'} ›</b></span></button>
        <label class="card edit-top"><span class="grow"><span class="cap"><span>Name</span></span><input class="bare" value={page.name} maxLength={24} aria-label="Page name" onInput={(e) => save({ ...page, name: (e.target as HTMLInputElement).value })} /></span></label>
      </div>
      <p class="hint centre">Press and hold any field to change it</p>
      <div class="edit-stage" style={{ width: `${366 * k}px`, height: `${640 * k}px` }}>
        <div class="rail-in" style={{ transform: `scale(${k})` }}><PageView page={page} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onHold={(b) => { if (page.blocks.find((x) => x.id === b)?.kind === 'field') setChoosing(b); }} /></div>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} /> : null}
      {picking ? (
        <div class="sheet-back" onClick={() => setPicking(false)}><div class="sheet tall" onClick={(e) => e.stopPropagation()}>
          <div class="ch-head"><h2>Pick a layout for “{page.name}”</h2><button class="btn small" onClick={() => setPicking(false)}>Cancel</button></div>
          <p>Your fields move into the new layout in the order they are in now. Empty places are filled for you, and dropped fields come back if you change back.</p>
          <div class="templates three">
            {LAYOUTS.map((l) => <button class={`card tap tpl${l.id === current?.id ? ' on' : ''}`} onClick={() => { save(applyLayout(page, l, looksOf)); setPicking(false); }}><Thumb blocks={applyLayout({ id: '', name: '', blocks: [] }, l, () => ['number'], true).blocks} empty /><div class="strong">{l.name}</div><div class="mute">{effect(l)}</div></button>)}
          </div>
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
          <div class={`card line profile${on ? ' on' : ''}`}>
            <div class="grow">
              {naming === p.id ? <input class="rename" value={p.name} maxLength={20} aria-label="Profile name" autofocus onInput={(e) => rename(p.id, (e.target as HTMLInputElement).value)} onBlur={() => setNaming(undefined)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(undefined); }} /> : <div class="strong">{p.name || 'Unnamed'}</div>}
              <div class="mute">{shown.length} pages · {shown.slice(0, 3).map((x) => x.name).join(', ')}{shown.length > 3 ? '…' : ''}</div>
              <div class="profile-acts"><button class="link" onClick={() => setNaming(p.id)}>Rename</button><button class="link danger" disabled={profiles.length <= 1} onClick={() => setRemoving(p.id)}>Delete</button></div>
            </div>
            {on ? <span class="chip on">Editing</span> : <button class="btn small" onClick={() => hub.useProfile(p.id)}>Edit</button>}
          </div>
        );
      })}
      <div class="pair">
        <button class="btn go" onClick={() => fresh('New profile', starterPages())}>New profile</button>
        <button class="btn" onClick={() => current && fresh(`${current.name} copy`.slice(0, 20), clone(current.pages))}>Copy “{current?.name}”</button>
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

const THEMES: Array<[Theme | 'auto', string, string]> = [['auto', 'Auto', 'Daylight by day, Night after dark'], ['night', 'Antogo Night', 'Bright blue'], ['day', 'Daylight', 'White, for direct sun'], ['black', 'Black', 'Deepest contrast'], ['red', 'Red night', 'For real darkness; kind to night vision']];

const FINISHES: Array<[Finish, string, string]> = [['flat', 'Flat', 'Plain lines'], ['glow', 'Glow', 'The live part lit'], ['depth', 'Depth', 'Bevelled, with shadow']];
const DIMS: Array<[0 | 15 | 30 | 60, string]> = [[0, 'Never'], [15, '15 s'], [30, '30 s'], [60, '1 min']];

export type Part = 'settings' | 'profile' | 'screen' | 'sound';
const PART_TITLE: Record<Part, string> = { settings: 'Settings', profile: 'My profile', screen: 'Screen', sound: 'Sound' };

/** The Menu's pages: Settings, My profile, Screen and Sound, each its own part of the rider's settings. */
export function SettingsScreen({ back, setup, part = 'settings' }: { back: () => void; setup: () => void; part?: Part }) {
  useHub();
  const s = hub.settings;
  const num = (label: string, value: number, unit: string, set: (v: number) => void, min: number, max: number, help?: string) => <NumberField label={label} value={value} unit={unit} set={set} min={min} max={max} help={help} />;
  const lb = s.units === 'imperial';
  const two = (on: boolean, set: (v: boolean) => void, yes: string, no: string, yesHint?: string, noHint?: string) => <div class="choice">{[true, false].map((v) => <button class={on === v ? 'on' : ''} onClick={() => set(v)}><b>{v ? yes : no}</b>{(v ? yesHint : noHint) ? <small>{v ? yesHint : noHint}</small> : null}</button>)}</div>;
  return (
    <div class="screen scroll">
      <Header title={PART_TITLE[part]} onBack={back} />
      {part === 'profile' ? <>
        {s.folder ? <div class="seg">{(['cycling', 'hand'] as const).map((v) => <button class={s.numbers === v ? 'on' : ''} onClick={() => hub.useNumbers(v)}>{v === 'cycling' ? 'From Antogo' : 'Set here'}</button>)}</div> : null}
        {s.numbers === 'cycling' ? <div class="card"><div class="cap"><span>From Antogo</span></div><div class="mute">FTP {s.ftp} W · maximum heart rate {s.maxHr} bpm · weight {(lb ? s.weightKg * 2.20462 : s.weightKg).toFixed(1)} {lb ? 'lb' : 'kg'}{s.age ? ` · age ${s.age}` : ''}. Your zones are the ones Antogo uses. Change them in the Antogo app, or choose "Set here" to use numbers of your own on this phone.</div></div> : <>
          {num('FTP', s.ftp, 'W', (v) => hub.update({ ftp: Math.round(v) }), 50, 600, 'Sets your power zones and their colours.')}
          {num('Maximum heart rate', s.maxHr, 'bpm', (v) => hub.update({ maxHr: Math.round(v) }), 100, 230, 'Sets your heart-rate zones.')}
          {num('Threshold heart rate', s.lthr, 'bpm', (v) => hub.update({ lthr: Math.round(v) }), 80, 220, 'Sets your seven heart-rate zones. If you do not know it, nine tenths of your maximum is a fair start.')}
          {num('Weight', Math.round((lb ? s.weightKg * 2.20462 : s.weightKg) * 10) / 10, lb ? 'lb' : 'kg', (v) => hub.update({ weightKg: lb ? v / 2.20462 : v }), lb ? 66 : 30, lb ? 660 : 300, 'For watts per kilo.')}
          {num('Age', s.age ?? 40, 'years', (v) => hub.update({ age: Math.round(v) }), 12, 99)}
        </>}
      </> : null}
      {part === 'settings' ? <>
        <div class="cap pad"><span>Units</span></div>
        <div class="choice">{(['imperial', 'metric'] as Units[]).map((u) => <button class={s.units === u ? 'on' : ''} disabled={s.numbers === 'cycling'} onClick={() => hub.update({ units: u })}>{u === 'imperial' ? 'Miles and feet' : 'Kilometres and metres'}</button>)}</div>
        {s.numbers === 'cycling' ? <p class="hint">Units come from Antogo while your numbers do.</p> : null}
        <div class="cap pad"><span>Riding</span></div>
        {two(s.autoPause, (v) => hub.update({ autoPause: v }), 'Stop the timer when I stop', 'Timer runs until I pause')}
        {num('Wheel circumference', s.wheelMm, 'mm', (v) => hub.update({ wheelMm: Math.round(v) }), 1000, 2600, 'Only used with a wheel speed sensor. A 700 × 25c road tyre is about 2105 mm.')}
        <div class="cap pad"><span>Workouts</span></div>
        <label class="field"><span>How steps start</span><div class="seg">{([['clock', 'On the clock'], ['hard', 'Hard steps wait'], ['every', 'Every step waits']] as const).map(([v, name]) => <button class={s.stepStart === v ? 'on' : ''} onClick={() => hub.update({ stepStart: v })}>{name}</button>)}</div></label>
        <label class="field"><span>A loaded workout begins</span><div class="seg">{([['start', 'At Start'], ['lap', 'At my first Lap']] as const).map(([v, name]) => <button class={(s.workoutAt ?? 'start') === v ? 'on' : ''} onClick={() => hub.update({ workoutAt: v })}>{name}</button>)}</div><small>"At my first Lap" lets you ride out of town before the intervals begin.</small></label>
        <label class="field"><span>Today’s suggestion on Home</span>{two(s.suggest !== false, (v) => hub.update({ suggest: v }), 'Show it', 'Leave it off', 'When nothing is planned today')}</label>
        <div class="cap pad"><span>Rides kept on this phone</span></div>
        <label class="field"><span>Second-by-second detail</span><div class="seg">{([[3, '3 months'], [12, '1 year'], [0, 'Always']] as const).map(([v, name]) => <button class={(s.detailMonths ?? 12) === v ? 'on' : ''} onClick={() => hub.update({ detailMonths: v })}>{name}</button>)}</div><small>A summary of every ride is kept for good. The detail (map, chart, every second) of an older ride is cleared from the phone only once the ride is safely in your Antogo folder; never without a folder.</small></label>
        <div class="cap pad"><span>Antogo</span></div>
        <FolderCard />
        {s.folder ? (
          <div class="card">
            <div class="strong">Your setup</div>
            <div class="mute">Pages, ride profiles, light sets, sounds, screen choices and Di2 buttons are saved in your Antogo folder{hub.setupSavedAt ? `, last on ${new Date(hub.setupSavedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at ${new Date(hub.setupSavedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}` : ''}, so a new phone can take them. Your numbers come from Antogo or are set by hand, and sensors are added on each phone.</div>
            {hub.otherSetups.map((f) => <button class="btn" onClick={() => { if (confirm(`Replace this phone's pages, profiles and choices with those saved by ${f.deviceName}?`)) hub.restoreSetup(f); }}>Use the setup from {f.deviceName}{f.savedAt ? ` (${new Date(f.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})` : ''}</button>)}
          </div>
        ) : null}
        <button class="btn" onClick={setup}>Show the welcome and setup again</button>
        <p class="hint">Antogo Cockpit · test build · {__BUILD__.slice(0, 10)}</p>
      </> : null}
      {part === 'screen' ? <>
        <div class="cap pad"><span>Brightness while riding</span></div>
        {two(s.brightness == null, (v) => hub.update({ brightness: v ? undefined : 0.8 }), 'Auto', 'Hold it at a level', 'Left to the iPhone', s.brightness != null ? `${Math.round(s.brightness * 100)}%` : undefined)}
        {s.brightness != null ? <label class="bright"><span class="sun small" /><input type="range" min="0.05" max="1" step="0.01" aria-label="Screen brightness" value={s.brightness} onInput={(e) => hub.update({ brightness: Number((e.target as HTMLInputElement).value) })} /><span class="sun" /></label> : null}
        <div class="cap pad"><span>Colours</span></div>
        <div class="choice">{THEMES.map(([t, name, hint]) => <button class={(t === 'auto' ? s.autoLook : !s.autoLook && s.theme === t) ? 'on' : ''} onClick={() => hub.chooseLook(t)}><b>{name}</b><small>{hint}</small></button>)}</div>
        <div class="cap pad"><span>Dials and gauges</span></div>
        <div class="choice three">{FINISHES.map(([f, name, hint]) => <button class={s.finish === f ? 'on' : ''} onClick={() => hub.update({ finish: f })}><b>{name}</b><small>{hint}</small></button>)}</div>
        <div class="cap pad"><span>Staying awake</span></div>
        {two(s.keepAwake, (v) => hub.update({ keepAwake: v }), 'Keep the screen on', 'Let the iPhone lock', 'For the whole ride', 'The ride still records')}
        <label class="field"><span>Dim when not touched for</span><div class="seg">{DIMS.map(([v, name]) => <button class={s.dimAfter === v ? 'on' : ''} onClick={() => hub.update({ dimAfter: v })}>{name}</button>)}</div><small>A touch anywhere brightens it again.</small></label>
        <label class="field"><span>Battery saver</span><div class="seg">{(['off', 'on', 'auto'] as const).map((v) => <button class={s.saver === v ? 'on' : ''} onClick={() => hub.update({ saver: v })}>{v === 'off' ? 'Off' : v === 'on' ? 'On' : 'Below 30%'}</button>)}</div><small>Black colours, the screen dimmed after 15 seconds, and the map moved less often. Recording and sensors are unchanged.</small></label>
        <div class="cap pad"><span>Climbs</span></div>
        <label class="field"><span>Which climbs count</span><div class="seg">{([['all', 'All'], ['medium', 'Medium and up'], ['big', 'Big only']] as const).map(([v, name]) => <button class={(s.climbCount ?? 'medium') === v ? 'on' : ''} onClick={() => hub.update({ climbCount: v })}>{name}</button>)}</div><small>On rolling roads, All can mean a climb every few minutes. Medium is about half a mile at 5%, or steeper and shorter; Big about a mile at 5%.</small></label>
        <label class="field"><span>When a climb comes</span><div class="seg">{([['drawer', 'Show the drawer'], ['page', 'Open the Climb page'], ['off', 'Nothing']] as const).map(([v, name]) => <button class={(s.climbShow ?? 'drawer') === v ? 'on' : ''} onClick={() => hub.update({ climbShow: v })}>{name}</button>)}</div><small>The drawer comes over the page you are on. The Climb page comes forward and goes back at the top; it needs a Climb page in the profile. Neither interrupts radar, a turn being called, or a workout's hard step.</small></label>
      </> : null}
      {part === 'sound' ? <>
        <div class="cap pad"><span>Workout</span></div>
        {two(s.workoutSound !== false, (v) => hub.update({ workoutSound: v }), 'Tones on', 'Tones off', 'Three ticks before a step ends; a note as the next begins')}
        <div class="cap pad"><span>Route</span></div>
        {two(s.routeVoice !== false, (v) => hub.update({ routeVoice: v }), 'Voice on', 'Voice off', 'Turns as they come (“In 600 feet, right onto Snickersville Turnpike”), the way to the start, off and back on the route')}
        {two(s.routeTones !== false, (v) => hub.update({ routeTones: v }), 'Tones on', 'Tones off', 'A tone before each turn, and two at the turn')}
        {two(s.climbAlert !== false, (v) => hub.update({ climbAlert: v }), 'Climbs called', 'Climbs not called', 'Before each named climb: its length and gradient')}
        <div class="cap pad"><span>Weather</span></div>
        {two(s.rainAlert !== false, (v) => hub.update({ rainAlert: v }), 'Rain called', 'Rain not called', 'Once, when rain is first expected within 15 minutes: a tone, the words, and the alert strip')}
        <div class="cap pad"><span>Radar</span></div>
        {two(s.radarSound, (v) => hub.update({ radarSound: v }), 'Tones on', 'Tones off', 'A soft tone when a vehicle is spotted, a firmer one as it closes, a rising one when the road is clear')}
        {two(!!s.radarVoice, (v) => hub.update({ radarVoice: v }), 'Voice on', 'Voice off', 'As a vehicle closes: “Car behind, six seconds”')}
        <div class="cap pad"><span>How radar shows</span></div>
        {two(s.radarLook !== 'color', (v) => hub.update({ radarLook: v ? 'fuse' : 'color' }), 'The countdown and the fuse', 'Color only', 'The page warms; the top line shows the seconds and a fuse burning down toward now', 'The page warms and the tones sound; the top line stays as it is')}
        <p class="hint">The radar field and the radar page are still there to add to any profile, as extras.</p>
      </> : null}
    </div>
  );
}

// ── Help ────────────────────────────────────────────────────────────────────

const HELP: Array<[string, string[]]> = [
  ['Before your first ride', [
    'The setup on first open asks for your FTP and maximum heart rate. They set your zones, and the zones set the colours you see while riding. Change them at any time in Settings, where the setup can also be run again.',
    'Open Sensors, wake your sensors (turn the cranks, put the strap on) and press Search. Add each one once; after that they connect by themselves.',
    'A ride works with no sensors at all: the phone gives speed, distance, climbing and the map.',
  ]],
  ['Home', [
    'The orange Ride bar at the foot of Home takes you into the ride screens of the profile it names, ready to start. Swipe the bar sideways to choose another profile; the dots show how many you have.',
    'Under the scene is today: the ride Antogo has planned for today, or, with nothing planned, a suggestion. A suggestion comes from Antogo\'s own read of the day when the folder has one; otherwise from Cockpit\'s, which looks at the week either side on the calendar and your recent rides. Its reason is always shown. Swipe it sideways for a workout on your phone that fits. A suggestion is never put on Antogo\'s calendar. It can be turned off under Menu, Settings.',
    'Routes, Workouts and Activities open your lists. Menu holds Settings, My profile, Sensors, Lights, Sound, Screen, Ride profiles, and Help.',
  ]],
  ['Following a route', [
    'Choose a route (Routes on Home, or Route in the swipe-down menu) and ride. Antogo Cockpit calls each turn about 200 metres (600 feet) ahead and again at the turn, naming the road when the route file does, and calls each named climb before it begins.',
    'Starting away from the route: an arrow and distance point to the start as the crow flies, on every page, and a dashed line on the map. Tap the arrow for road directions in Apple Maps; the ride keeps recording. When you reach the start, or ride onto the route anywhere along it, Cockpit says so and follows from there.',
    'Leaving the route: "Off route", and an arrow back to the nearest point of it, then "Back on route" when you rejoin.',
    'Voice, tones and climb calls can each be turned off under Menu, Sound.',
  ]],
  ['Practice ride', [
    'Menu, Practice ride (or the link under Start): pretend power, heart rate, cadence, speed and radar, so every page and the radar can be seen working. Nothing from it is saved.',
    'With a route chosen, the practice rider starts about 600 metres from its start, rides to it, and follows the route, so the guidance can be seen and heard too.',
  ]],
  ['Music', [
    'Apple Music only. Add the Music page to a ride profile (Ride profiles, a profile, Add a page, Music). It is a page like any other: swipe to it during a ride.',
    'It shows the song playing in the Music app in large type, with back, play or pause, forward, and a wide volume bar: slide along it.',
    'Apple tells other apps only the song playing. Choose a playlist in Antogo Cockpit and the next songs show as well.',
  ]],
  ['Di2 buttons (trial)', [
    'Shimano 12-speed Di2, and 11-speed Di2 with the EW-WU111 wireless unit. Only buttons set to a D-Fly channel in Shimano\'s E-Tube app reach the phone; shifting is never touched.',
    'Set up: in E-Tube Project Cyclist, Customize, Switch function settings, give spare buttons D-Fly channels, save, then close E-Tube. Press a shifter button to wake the bike, and add it under Menu, Sensors.',
    'Each channel can do one job for a press, a hold, and a double press: next or previous page, play or pause, next or previous song, or lap. Under Menu, Sensors, the Di2 card shows each press as the phone hears it.',
  ]],
  ['Weather', [
    'The scene on Home follows the time of day and the weather where you are, with tonight\'s moon in its phase on a clear night. The colors stay bright at every hour and in every weather, and the scene is always quietly alive: clouds move with the real wind, and the sun and moon sit where they are in the sky. Reduce Motion, in the iPhone\'s settings, stills it. The line under the greeting is Antogo\'s read of your day when Antogo has one; otherwise today\'s planned ride, a word from the forecast, or your own week of rides. What the sky is doing now is at the top of the Weather tile.',
    'The Weather tile shows the next hours; swipe it for the next days. Tap it for the weather page: now, hour by hour with the chance of rain and the wind, and day by day.',
    'The forecast comes from Apple\'s weather service, asked a few times an hour at most (every 10 minutes during a ride). With no connection, the last forecast is shown with its time.',
    'Weather fields: choose them under Weather when you press and hold a field, or add the ready-made Weather page.',
    'Wind: the white pointer in the middle is you, always riding up the screen; the arrow is the wind blowing at you. It says Headwind, Crosswind or Tailwind, and the color agrees: orange, yellow, green. It needs you moving to know which way you face, and holds the last direction while you stop.',
    'The wind is the forecast for the area, hour by hour. It does not know about trees, hills or buildings sheltering you, so the wind you feel can be less, or gustier.',
    'Weather ahead: rain or storms coming. Where Apple offers a minute-by-minute forecast (the US, the UK, Ireland, Australia and Japan when this was written) it says "Rain in 12 min"; elsewhere it uses the hourly forecast ("Rain likely this hour"). Storms are only ever from the hourly forecast.',
    'On a route it also checks the forecast at the points you should reach in about 15 and 35 minutes, and adds how far ahead the rain is.',
    'When rain is first expected within 15 minutes, a tone sounds, the words are spoken once and the alert strip shows it. Turn it off in Settings, Sound.',
  ]],
  ['Climbs', [
    'The Climb page: add it to a profile from the ready-made pages (Climb). It draws the climb you are on, colored by steepness: green under 3%, yellow 3 to 6, orange 6 to 9, red 9 to 12 and purple 12 and up. The part you have ridden turns grey, you are the white dot, the steepest stretch still to come is marked with its gradient, and the flag is the top. Below are the distance to the top, the climbing left, the gradient now and just ahead, and your effort.',
    'On a route, every number comes from the route\'s own heights, so the gradient now always agrees with the colors. Before a climb, the page shows the next one and how far it is.',
    'With no route, Cockpit notices a climb once the road has risen about 25 feet over 200 yards, so a bridge or an overpass does not count. The page then shows the road so far, how much you have climbed and for how long. Without a route the top is not known, so there is no flag.',
    'The drawer: about 250 yards before a climb, with the spoken call, a drawer comes up over the page you are on, showing the climb and its steepest point. After ten seconds it shrinks to a small one with the distance to the top and the gradient now. A tap or a swipe puts it away for that climb; swipe across to the Climb page if you want it. Radar, a turn being called and a workout\'s own page come first.',
    'At the top, what the climb took shows for 20 seconds: the time, your average power and how fast you climbed. Each climb\'s result is kept with the ride and listed on its page.',
    'Which climbs count, and whether the drawer shows, the Climb page comes forward or nothing happens, are under Menu, Screen. Colors in Red night are steps of brightness; the numbers say it all.',
    'A route\'s own page lists its climbs before you ride, numbered on its profile.',
  ]],
  ['Alerts during a ride', [
    'One strip, under the top line, for everything worth a glance: a sensor lost, a sensor battery low, weak GPS, and rain coming. Amber means look when you can.',
    'When several are waiting, the strip shows the most important and counts the rest. Tap it to see them all, and tap one to clear it. They also clear themselves when the cause is gone.',
    'A car behind takes the whole page as before, and the strip steps aside until the road is clear. Off route keeps its own band, with the arrow back to the route.',
  ]],
  ['Looks', [
    'Auto: Daylight from sunrise to sunset, Antogo Night after dark, from where you are. Choosing a look yourself turns Auto off. It never changes while a car is behind.',
    'Antogo Night is a bright blue, Daylight white for direct sun, Black the deepest contrast.',
    'Red night is deep red on black, for riding in real darkness: red light spares your night vision. Nothing on it is white or blue. Zones are told by their number, since every zone is a red, and a car behind shows as a red band (filled when it is closing) and a pulsing edge round the screen.',
  ]],
  ['Starting a ride', [
    'Tap Ride on Home. Your ride pages appear with live numbers; nothing is recorded until you press Start. Leave goes back to Home.',
    'Before Start, swipe down for Status (GPS, each sensor, lights, the Antogo folder and the battery, each green, yellow or red), and for Workout and Route, to choose or clear either.',
    'A workout can begin at Start, or at your first Lap, so you can ride out of town before the intervals begin.',
  ]],
  ['During a ride', [
    'Swipe sideways to change page. The dots beneath show where you are.',
    'The top line shows the ride\'s time and the clock. There are no buttons on the ride pages: everything is a swipe begun in the middle of the screen.',
    'Swipe down from the middle (or tap the thin line at the top) for Status, Quick (brightness, battery saver, touch lock, sound, look, battery), Profile (hide or show pages, or edit the profile you ride with, while the ride records on), Workout and Route.',
    'Swipe up from the middle (or tap the thin line at the foot) for Lap, Pause, touch lock, rest the screen, and End ride.',
    'A map follows you as you ride. Tap Explore to drag and zoom it; it follows you again after 20 seconds untouched, or at once with Follow.',
    'Press and hold any field to change what it shows and how it looks. The ride carries on behind.',
    'A swipe that starts at the very top or bottom edge of the glass belongs to the iPhone. Start on the page itself.',
    'Antogo: if you use the Antogo app with a folder that keeps your devices in step, choose the same folder in Settings under You. Your FTP, zones, heart rates, weight and units then come from Antogo each time Cockpit opens, and your planned bike rides appear under Workout on the opening screen. "Set here" goes back to numbers of your own on this phone; nothing is ever written back to Antogo\'s numbers.',
    'Workouts sent from Antogo: on a ride workout\'s page in the Antogo app, "Send to Antogo Cockpit" puts it on Cockpit\'s list with no date. It appears under Workout, in "Sent from Antogo", until you take it off the list in either app.',
    'In the Antogo app\'s list of devices this phone is shown by the name you give it under Settings, You.',
    'Rides go to Antogo by themselves: when you end and save a ride, it is kept on this phone and its file is put in your Antogo folder, once, as soon as the folder can be reached. Every copy of Antogo then takes it in, and matches it to the session planned for that day. A ride\'s page says "In Antogo" once it is there. Rides saved before this version can be sent from their page with "Send this ride to Antogo".',
    'Deleting a ride that is in Antogo deletes it in Antogo too, on all your devices; and a ride deleted in Antogo is deleted here too. If more than five go at once, Cockpit asks first. A practice ride never goes to Antogo.',
    'Workouts: open Workouts from Home. It lists the rides on your Antogo calendar, the workouts sent from Antogo, and workout files you added (.zwo, .erg, .mrc or .fit). Search, or use the chips to show one kind. Tap a workout for its shape, its riding time and load, and every step with its target and length; choose power or heart rate, set the intensity, add a route to follow if you like, and tap Ride. Swipe a workout left to take it off the list (a sent one goes off the list in Antogo too) or to delete a file; a calendar workout is changed in Antogo.',
    'While riding a workout, its own page comes first. It shows the step and the time left in it, your power or heart rate against the target, what comes next, the whole workout with a marker for where you are, and six fields you choose by pressing and holding one. The page goes green when you are on target, yellow when you are on target but near its edge, and red when you are off it. Press and hold the gauge to show the target as a bar or a dial. On your other pages a slim strip carries the same colours.',
    'On the road a step does not always suit the moment. "Hold step" stops the step\'s clock while the ride keeps recording; it starts again at a tap, or by itself once you hold its target for three seconds. "Step again" begins it afresh and "Skip" moves on. In Settings you can choose whether steps start on the clock, or wait for you. Three ticks sound five seconds before a step ends.',
    'Routes: open Routes from Home and tap "Add a file" for a GPX or TCX file. You can also choose "Open in Antogo Cockpit" from another app (Files, Mail, Safari, Ride with GPS and the like), or put route files in a folder named "routes" inside your Antogo folder: Antogo Cockpit takes each one in once. Tap a route to look it over, then tap Ride. Swipe one left to delete it. The map then shows the route in orange, the next turn and how far it is, and warns when you have left the route. Route readings can be placed on any page: press and hold a field and choose Route. Two ready-made pages, Route and Climb ahead, are in Pages under Add a page.',
    'The map is Antogo\'s own drawing, with cycle paths picked out in green. The button below the zoom buttons chooses whether the way you are heading is up, or north is up.',
    'With a rear radar in use, a car behind is told in four moments. Spotted: the page warms amber, with one soft tone. Closing: the page turns red and the count runs down, with a firmer tone (sharper for a fast car), and if you turn it on a voice: "Car behind, six seconds". Passing: a bright pulse, "Passing, now". Clear behind: a green sweep and a rising tone.',
    'While a car is behind, the top line shows "Car behind", how far and how many, the seconds until the first reaches you, and the fuse: a line from now to 20 seconds that burns down as it closes. Your fields never move. Under Menu, Sound you can turn the tones and the voice on or off, or choose "Color only" for no fuse. Radar readings can also be placed on any page: press and hold a field and choose Radar.',
    'Devices shows only the devices you have added, each under its own name. Tap a device to rename it, mark it Front or Rear, record a device log, or forget it. "Add a device" searches for sensors, radars and lights the app can use.',
    'Lights: each light shows its own modes as buttons. A light set (Day, Night, Off, or one of your own) holds your choice of mode for each light; one tap sends every connected light its own. Choose the modes under Devices, Edit. While riding, open the Quick panel and tap Devices for large controls on a black screen.',
    'Touch lock ignores every touch, for rain and sweat. Press and hold its bar to unlock.',
    'Lap marks a lap. Pause stops recording; End ride appears once you have paused. Ending a ride offers Save or Discard.',
    'At the very top and bottom edges the iPhone asks for a second swipe during a ride, so a stray swipe does not leave the app.',
    'When you stop at a junction the timer waits by itself and starts again when you move. This can be turned off in Settings.',
    'The screen stays awake while a ride is on. You can lock the phone or take a call: the ride carries on recording.',
  ]],
  ['Pages, blocks and looks', [
    'A page is made of blocks. A block is a data field, the map, or the chart of the ride so far.',
    'Pages are in Settings. Swipe through them, move one left or right, hide it, copy it or delete it. The strip at the top shows every page in riding order.',
    'Edit opens a page full size. Press and hold a field to change it, or change the page\'s layout: your fields move into the new shape in order, and any with no place come back if you change back.',
    'Add a page offers ready-made pages, and empty layouts to fill yourself.',
    'Press and hold a field to change it. Measures are in groups: Power, Heart rate, Speed, Cadence, Distance and time, Climbing, Laps and Other. Lap averages are listed with their own measure as well as under Laps.',
    'Each field also has a look: a number, colour fill, ring, dial, zone dial, speedometer, sliding tape, zone bar, bars, trend line, compass, clock or tilt gauge. A field offers only the looks that suit it.',
    'Dials and gauges come in three finishes: Flat, Glow and Depth. Choose one for the app in Settings, or a different one for a single field.',
    'A profile is a set of pages, such as Road or Climbing day. Choosing a profile brings all its pages back as you left them.',
  ]],
  ['After a ride', [
    'The ride is kept on this phone, under Activities. A ride recorded on another device can be added there as a .fit file, or opened in Antogo Cockpit from another app. Swipe a ride left to delete it; one that is in Antogo is deleted there too, and you are asked first.',
    'Share the ride file sends a .fit file, which Intervals.icu, Strava, Garmin Connect and TrainingPeaks all read.',
  ]],
  ['The names we use', [
    'Some bike computers and training apps use the terms Normalized Power®, Intensity Factor® and Training Stress Score®, which are registered trademarks of TrainingPeaks. Antogo uses its own terms for those concepts: Weighted power (WP for short, where a field is small), Intensity, and Load.',
  ]],
];

export function Help({ back }: { back: () => void }) {
  return (
    <div class="screen scroll">
      <Header title="Help" onBack={back} />
      {HELP.map(([title, lines]) => (
        <div class="card">
          <div class="strong">{title}</div>
          {lines.map((l) => <p class="help-line">{l}</p>)}
        </div>
      ))}
    </div>
  );
}
