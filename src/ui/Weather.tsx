/**
 * Weather on Home and its own page (4 Dec, build 4; boards 73 to 75): the live scene (time of day, the sky, tonight's
 * moon), the Weather tile (hour by hour, swipe for day by day) and the weather page, with Apple's credit as Apple asks.
 */
import { useRef, useState } from 'preact/hooks';
import { hub } from '../hub';
import { Header } from './bits';
import { condWords, degText, fromText, hourText, moonPath, moonWords, periodOf, skyOf, windLine, windText, WX, type Period, type Sky as SkyKind, type Weather } from '../weather';
import { moonAge } from '../weather';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();

// ── The scene ──────────────────────────────────────────────────────────────

/** Vivid at every hour and in every weather (5 Dec, boards 141 to 146): four-stop skies and three hills for each look. */
type Look = 'dawn' | 'day' | 'rain' | 'dusk' | 'night' | 'wetnight';
const LOOKS: Record<Look, { sky: [string, string, string, string]; hills: [string, string, string]; glow: string }> = {
  dawn: { sky: ['#2d5ce0', '#9a62e0', '#ff6f9c', '#ffc75e'], hills: ['#6a4fd0', '#4f3fb4', '#382f98'], glow: '255,200,120' },
  day: { sky: ['#0066ff', '#2e9bff', '#7fd0ff', '#d6f1ff'], hills: ['#38c86a', '#22a855', '#148a42'], glow: '255,255,220' },
  rain: { sky: ['#2f63d8', '#4f86e8', '#86b2f2', '#bcd6fa'], hills: ['#2fae7a', '#20926a', '#147a58'], glow: '220,235,255' },
  dusk: { sky: ['#2632c4', '#7a34d6', '#ff4f8e', '#ffa244'], hills: ['#4a34b0', '#38279a', '#271c80'], glow: '255,150,80' },
  night: { sky: ['#08217a', '#1440b0', '#2266e0', '#3a86ff'], hills: ['#1c5ad8', '#1448b8', '#0c3696'], glow: '120,180,255' },
  wetnight: { sky: ['#12307e', '#22489e', '#3664c0', '#4a7ad6'], hills: ['#1e5aa8', '#16498e', '#0e3874'], glow: '150,190,255' },
};
/** The scene's own timings and limits, in one place. */
export const SCENE = {
  /** The sun and moon ride an arc kept below the words: highest point and horizon, in the drawing's units. */
  arcTop: 100, arcLow: 152,
  /** Clouds cross the tile in this many seconds in still air, and no faster than the quickest, in a strong wind. */
  cloudCalmSecs: 240, cloudFastSecs: 45, cloudFastMs: 12,
};
/** Which look the scene wears: grey weather keeps its colour, as the rain looks by day and after dark. */
export function lookOf(period: Period, sky: SkyKind): Look {
  const grey = sky === 'overcast' || sky === 'rain' || sky === 'snow' || sky === 'storm' || sky === 'fog';
  if (period === 'night') return grey ? 'wetnight' : 'night';
  if (period === 'day') return grey ? 'rain' : 'day';
  return period;
}

function Cloud({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}><ellipse cx="0" cy="0" rx="34" ry="14" /><ellipse cx="-16" cy="-8" rx="18" ry="14" /><ellipse cx="10" cy="-14" rx="22" ry="18" /><ellipse cx="30" cy="-4" rx="16" ry="11" /></g>;
}

// The road the little rider follows, and points along it for the ride across (worked out once).
const ROAD = 'M-20 214 C60 200 120 206 180 190 S300 168 390 176';
const ROAD_KEYS = (() => {
  const seg = (p: number[][], t: number) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]); };
  const a = [[-20, 214], [60, 200], [120, 206], [180, 190]], b = [[180, 190], [240, 174], [300, 168], [390, 176]];
  const pts: number[][] = [];
  for (let i = 0; i <= 10; i++) pts.push(seg(a, i / 10));
  for (let i = 1; i <= 10; i++) pts.push(seg(b, i / 10));
  const frames = pts.map((q, i) => {
    const n = pts[Math.min(i + 1, pts.length - 1)], pv = pts[Math.max(i - 1, 0)];
    const ang = (Math.atan2(n[1] - pv[1], n[0] - pv[0]) * 180) / Math.PI;
    return `${((i / (pts.length - 1)) * 55).toFixed(2)}% { transform: translate(${q[0].toFixed(1)}px, ${q[1].toFixed(1)}px) rotate(${ang.toFixed(1)}deg); }`;
  });
  const end = pts[pts.length - 1];
  return `@keyframes sky-ride { ${frames.join(' ')} 100% { transform: translate(${end[0]}px, ${end[1]}px); } }`;
})();

// The little rider (board 259, option B): a road bike with drop bars, a rider leaning forward in an orange jersey and a
// white helmet, legs that pedal and wheels that turn. Drawn round the bottom bracket; worked out once.
const RIDER_SCALE = 0.72;
const BB = [-2, -9], HIP = [-6, -29.5], CRANK = 4.6, THIGH = 13.2, SHIN = 13.4;
function legAt(a: number): string {
  const px = BB[0] + CRANK * Math.cos(a), py = BB[1] + CRANK * Math.sin(a);
  const dx = px - HIP[0], dy = py - HIP[1], d = Math.hypot(dx, dy);
  const x = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d), h = Math.sqrt(Math.max(THIGH * THIGH - x * x, 0));
  const ux = dx / d, uy = dy / d;
  const kx = HIP[0] + ux * x + uy * h, ky = HIP[1] + uy * x - ux * h; // the knee forward
  return `M${HIP[0]} ${HIP[1]} L${kx.toFixed(2)} ${ky.toFixed(2)} L${px.toFixed(2)} ${py.toFixed(2)} l2.4 .3`;
}
const turn = (from: number, f: (a: number) => string) => Array.from({ length: 13 }, (_, i) => f(from + (i * 2 * Math.PI) / 12));
const NEAR_LEG = turn(0, legAt), FAR_LEG = turn(Math.PI, legAt);
const CRANK_ARM = turn(0, (a) => `M${BB[0]} ${BB[1]} L${(BB[0] + CRANK * Math.cos(a)).toFixed(2)} ${(BB[1] + CRANK * Math.sin(a)).toFixed(2)}`);
const SPOKES = Array.from({ length: 8 }, (_, k) => [9.2 * Math.cos((k * Math.PI) / 4), 9.2 * Math.sin((k * Math.PI) / 4)]);
const PEDAL_S = '0.9s', WHEEL_S = '0.7s';
const INK = '#0b1530';
// With Reduce Motion on, the rider stands still, as the rest of the scene does.
const STILL = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function Wheel({ cx }: { cx: number }) {
  return (
    <g transform={`translate(${cx} -10)`}>
      <circle r="9.4" fill="none" stroke={INK} stroke-width="1.7" />
      <g stroke={INK} stroke-width=".45" opacity=".75">
        {SPOKES.map(([x, y]) => <line x1="0" y1="0" x2={x.toFixed(2)} y2={y.toFixed(2)} />)}
        {STILL ? null : <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur={WHEEL_S} repeatCount="indefinite" />}
      </g>
    </g>
  );
}

function Rider() {
  return (
    <g class="sky-rider">
      <g transform={`scale(${RIDER_SCALE})`}>
        <path fill="none" stroke={INK} stroke-opacity=".6" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d={FAR_LEG[0]}>
          {STILL ? null : <animate attributeName="d" dur={PEDAL_S} repeatCount="indefinite" values={FAR_LEG.join(';')} />}
        </path>
        <Wheel cx={-15} /><Wheel cx={15} />
        <g fill="none" stroke={INK} stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">
          <path d="M-15 -10 L-2 -9 L-6.6 -25 L10 -25.5 L-2 -9 M-6.2 -23.5 L-15 -10 M10 -25.5 L11.2 -21 L15 -10 M-6.6 -25 L-7.1 -27.4" />
          <path d="M-9.6 -27.6 L-4.6 -27.6" stroke-width="2" />
          <path d="M10 -25.5 L12.6 -27.6 L16 -27.4 C18.2 -26.6 18 -23.2 15.2 -23" />
          <path d={CRANK_ARM[0]} stroke-width="1.3">{STILL ? null : <animate attributeName="d" dur={PEDAL_S} repeatCount="indefinite" values={CRANK_ARM.join(';')} />}</path>
        </g>
        <path fill="none" stroke={INK} stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" d={NEAR_LEG[0]}>
          {STILL ? null : <animate attributeName="d" dur={PEDAL_S} repeatCount="indefinite" values={NEAR_LEG.join(';')} />}
        </path>
        <path d="M-8.2 -28.2 C-6.5 -33.5 2 -39.6 7.2 -40.6 C9.4 -40.8 10 -38.2 8.4 -37 C4 -34.4 -1 -30 -3.4 -26.6 Z" fill="#FF9636" />
        <path d="M7.2 -38.4 L11.4 -32.4 L15.6 -27.6" fill="none" stroke="#FF9636" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="11.6" cy="-42.6" r="2.9" fill="#f2c9a0" />
        <path d="M8.2 -43.2 C8.4 -47.2 14.2 -47.8 15.2 -43.6 L14.6 -42.9 C12.6 -44.2 10.2 -44 8.2 -43.2 Z" fill="#ffffff" />
      </g>
    </g>
  );
}

/**
 * Home's scene: the time of day and the weather now, always in clear, vivid colour. It is always quietly alive: a band
 * of light drifts across, the sky breathes, stars twinkle, and a small rider rides the road now and then. Clouds move
 * with the real wind; the sun and the moon sit where they are in the sky; birds at dawn, mist in fog, and now and then
 * a shooting star on a clear night. Everything stays clear of the words. Reduce Motion stills it.
 */
export function Sky({ period, sky, sunShare, nightShare, moon, south, windMs, windDeg }: { period: Period; sky: SkyKind; sunShare?: number; nightShare?: number; moon?: number; south?: boolean; windMs?: number; windDeg?: number }) {
  const look = lookOf(period, sky), L = LOOKS[look];
  const grey = look === 'rain' || look === 'wetnight' || ((period === 'dawn' || period === 'dusk') && sky !== 'clear' && sky !== 'partly');
  const night = period === 'night';
  const arc = (share: number | undefined, fallback: number) => {
    const sh = Math.max(0, Math.min(1, share ?? fallback));
    const x = 30 + 302 * sh, y = SCENE.arcLow - (SCENE.arcLow - SCENE.arcTop) * Math.sin(Math.PI * sh);
    return south ? [362 - x, y] : [x, y];
  };
  const [sx, sy] = arc(sunShare, period === 'dawn' ? 0.06 : period === 'dusk' ? 0.94 : 0.5);
  const [mx, my] = arc(nightShare, 0.5);
  // Clouds: their colour, how many, and which way and how fast the wind carries them (wind is named for where it comes from).
  const cloudFill = night ? 'rgba(190,210,245,.7)' : 'rgba(255,255,255,.9)';
  const clouds: [number, number, number][] = sky === 'partly' ? [[70, 186, 0.6], [292, 180, 0.5]] : grey && sky !== 'fog' ? [[60, 186, 0.75], [300, 182, 0.8], [190, 190, 0.65]] : sky === 'clear' && !night ? [[300, 182, 0.45]] : [];
  const ms = windMs ?? 2, east = windDeg == null ? 1 : -Math.sin((windDeg * Math.PI) / 180);
  const secs = Math.round(SCENE.cloudCalmSecs - (SCENE.cloudCalmSecs - SCENE.cloudFastSecs) * Math.min(1, ms / SCENE.cloudFastMs));
  const stars: [number, number, number][] = [[32, 26, 1.3], [70, 58, 0.9], [118, 20, 1], [160, 48, 0.8], [206, 30, 1.2], [250, 62, 0.9], [292, 22, 1], [334, 52, 1.3], [354, 18, 0.8], [140, 80, 0.7]];
  const starCount = night && !grey ? 10 : (period === 'dawn' || period === 'dusk') && !grey ? 4 : 0;
  const [a, b, c, d] = L.sky, [h1, h2, h3] = L.hills;
  return (
    <svg class="sky" viewBox="0 0 362 236" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <style>{ROAD_KEYS}{`.sky-clouds { animation-duration: ${secs}s; animation-direction: ${east >= 0 ? 'normal' : 'reverse'}; }`}</style>
      <defs>
        <linearGradient id="sky-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={a} /><stop offset=".45" stop-color={b} /><stop offset=".8" stop-color={c} /><stop offset="1" stop-color={d} /></linearGradient>
        <radialGradient id="sky-glow" cx=".5" cy="1" r=".75"><stop offset="0" stop-color={`rgb(${L.glow})`} stop-opacity=".7" /><stop offset=".6" stop-color={`rgb(${L.glow})`} stop-opacity=".15" /><stop offset="1" stop-color={`rgb(${L.glow})`} stop-opacity="0" /></radialGradient>
        <linearGradient id="sky-shine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0" /><stop offset=".5" stop-color="#fff" stop-opacity=".22" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      </defs>
      <rect width="362" height="236" fill={a} />
      <rect class="sky-breath" width="362" height="236" fill="url(#sky-g)" />
      {starCount ? <g class="sky-stars" fill="#fff">{stars.slice(0, starCount).map(([x, y, r]) => <circle cx={x} cy={y} r={r} opacity={night ? 0.9 : 0.55} />)}</g> : null}
      {night && sky === 'clear' ? <path class="sky-shoot" d="M250 70 L300 92" stroke="#fff" stroke-width="1.6" stroke-linecap="round" /> : null}
      {!night && !grey ? <g><circle class="sky-sunglow" cx={sx} cy={sy} r="46" fill="rgba(255,250,210,.3)" style={{ transformOrigin: `${sx}px ${sy}px` }} /><circle cx={sx} cy={sy} r="17" fill="#fff6c8" /></g> : null}
      {!night && grey && sky !== 'fog' ? <circle cx={sx} cy={sy} r="17" fill="#fff" opacity=".35" /> : null}
      {night && !grey && moon != null ? (
        <g transform={south ? `translate(${2 * mx} 0) scale(-1 1)` : undefined}>
          <circle cx={mx} cy={my} r="40" fill="rgba(220,235,255,.14)" />
          <circle cx={mx} cy={my} r="15" fill={b} />
          <path d={moonPath(moon, mx, my, 15)} fill="#fff6d8" />
        </g>
      ) : null}
      {period === 'dawn' && !grey ? <g class="sky-birds" fill="none" stroke="#2a1d5a" stroke-width="1.4" stroke-linecap="round">{[[180, 96], [196, 88], [206, 100]].map(([x, y]) => <path d={`M${x - 5} ${y - 2} Q${x - 2} ${y - 4} ${x} ${y} Q${x + 2} ${y - 4} ${x + 5} ${y - 2}`} />)}</g> : null}
      {sky === 'rain' || sky === 'storm' ? <g class="sky-rain" stroke={night ? 'rgba(200,220,255,.6)' : 'rgba(255,255,255,.75)'} stroke-width="1.6" stroke-linecap="round">{Array.from({ length: 21 }, (_, i) => { const x = 10 + i * 17, y = ((x * 37) % 60) + 124; return <line x1={x} y1={y} x2={x - 6} y2={y + 18} />; })}</g> : null}
      {sky === 'storm' ? <path d="M200 100 L188 130 H200 L192 156 L216 120 H204 L212 100Z" fill="#FFE38A" /> : null}
      {sky === 'snow' ? <g class="sky-snow" fill="#fff" opacity=".9">{Array.from({ length: 26 }, (_, i) => <circle cx={8 + i * 14} cy={110 + ((i * 37) % 50)} r={i % 3 ? 2 : 2.8} />)}</g> : null}
      <ellipse class="sky-glowband" cx="181" cy="236" rx="300" ry="150" fill="url(#sky-glow)" />
      <path d="M0 170 L50 132 L96 156 L160 116 L214 150 L268 124 L322 152 L362 134 V236 H0Z" fill={h1} />
      {/* Board 261: the clouds drift low, in front of the far hills, so the words above them always read. */}
      {clouds.length ? <g class="sky-clouds">{[0, -362].map((dx) => clouds.map(([x, y, sc]) => <Cloud x={x + dx} y={y} s={sc} fill={cloudFill} />))}</g> : null}
      <path d="M0 196 Q70 158 150 184 T300 168 T362 176 V236 H0Z" fill={h2} />
      <path d="M0 222 Q110 192 210 210 T362 202 V236 H0Z" fill={h3} />
      {sky === 'fog' ? <g class="sky-mist" fill="#fff">{[126, 150, 174, 198].map((y, i) => <rect x={-40 + (i % 2) * 30} y={y} width="440" height="14" rx="7" opacity={0.2 + i * 0.05} />)}</g> : null}
      <path d={ROAD} fill="none" stroke="#FF9636" stroke-width="3.5" stroke-linecap="round" opacity=".95" />
      <Rider />
      <g transform="skewX(-18)"><rect class="sky-glimmer" x="-160" y="-20" width="140" height="276" fill="url(#sky-shine)" /></g>
    </svg>
  );
}

/** What the scene needs, from the weather if there is any and from the sun's times where the phone is. */
export function sceneOf(w: Weather | undefined, rise?: number, set?: number, now = Date.now()) {
  const today = w?.days.find((d) => d.rise != null && Math.abs(d.rise - now) < 18 * 3600e3);
  const r = today?.rise ?? rise, s = today?.set ?? set;
  const period = periodOf(now, r, s);
  const fresh = w && now - w.at < WX.staleHours * 3600e3;
  const sky: SkyKind = fresh ? skyOf(w!.now.cond) : 'clear';
  const sunShare = r != null && s != null ? (now - r) / (s - r) : undefined;
  // How far through the night: from sunset to the next sunrise (a day's sun times, moved by a day either side as needed).
  let nightShare: number | undefined;
  if (r != null && s != null) {
    const [from, to] = now >= s ? [s, r + 86400e3] : [s - 86400e3, r];
    nightShare = (now - from) / (to - from);
  }
  return { period, sky, sunShare, nightShare, moon: moonAge(now), rise: r, set: s, fresh: !!fresh, windMs: fresh ? w!.now.windMs : undefined, windDeg: fresh ? w!.now.windDeg : undefined };
}

/** The sky in words, at the top of the Weather tile: "Clear and 54° in Purcellville", or at night "Partly cloudy, 41° · waning crescent". */
export function sceneWords(w: Weather | undefined, scene: ReturnType<typeof sceneOf>, imperial: boolean, fallback: string): string {
  if (!w || !scene.fresh) return fallback;
  const cond = condWords(w.now.cond), t = degText(w.now.tempC, imperial);
  const windy = w.now.windMs >= 8 ? ' and windy' : '';
  if (scene.period === 'night') return `${cond}, ${t}${windy}${scene.sky === 'clear' || scene.sky === 'partly' ? ` · ${moonWords(scene.moon)}` : ''}`;
  return `${cond} and ${t}${windy}${w.place ? ` in ${w.place}` : ''}`;
}

// ── Small pictures of the weather ──────────────────────────────────────────

export function WxIcon({ cond, day = true, size = 26 }: { cond: string; day?: boolean; size?: number }) {
  const k = skyOf(cond);
  const sun = <g><circle cx="12" cy="12" r="4.6" fill="#FFC53D" />{Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line x1={12 + Math.cos(a) * 7} y1={12 + Math.sin(a) * 7} x2={12 + Math.cos(a) * 9.6} y2={12 + Math.sin(a) * 9.6} stroke="#FFC53D" stroke-width="1.8" stroke-linecap="round" />; })}</g>;
  const moon = <path d="M15.5 4.5a8 8 0 1 0 4 13.6A7 7 0 0 1 15.5 4.5z" fill="#cfdcff" />;
  const cloud = (fill: string, dy = 0) => <path transform={`translate(0 ${dy})`} d="M7 18h10.5a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.3A4 4 0 0 0 7 18z" fill={fill} />;
  let body;
  if (k === 'clear') body = day ? sun : moon;
  else if (k === 'partly') body = <g><g transform="translate(-3 -3) scale(.8)">{day ? sun : moon}</g>{cloud('#dfe6f2', 2)}</g>;
  else if (k === 'overcast') body = cloud('#aab6c8');
  else if (k === 'rain' || k === 'storm') body = <g>{cloud('#aab6c8', -3)}<g stroke="#6fd6ef" stroke-width="1.8" stroke-linecap="round"><line x1="9" y1="18" x2="8" y2="21" /><line x1="13" y1="18" x2="12" y2="21" /><line x1="17" y1="18" x2="16" y2="21" /></g>{k === 'storm' ? <path d="M12 15l-2 4h2l-1 3 3-5h-2l1-2z" fill="#FFC53D" /> : null}</g>;
  else if (k === 'snow') body = <g>{cloud('#aab6c8', -3)}<g fill="#fff"><circle cx="9" cy="19.5" r="1.2" /><circle cx="13" cy="21" r="1.2" /><circle cx="17" cy="19.5" r="1.2" /></g></g>;
  else body = <g stroke="#aab6c8" stroke-width="2" stroke-linecap="round"><line x1="4" y1="9" x2="20" y2="9" /><line x1="6" y1="13" x2="18" y2="13" /><line x1="4" y1="17" x2="20" y2="17" /></g>;
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{body}</svg>;
}

// ── Home's Weather tile ────────────────────────────────────────────────────

/** Hour by hour, swipe for day by day; tap for the weather page. Shows the last forecast with its time when it is old. */
export function WeatherTile({ open, fallback, words }: { open: () => void; fallback: string; words?: string }) {
  const w = hub.weather, imperial = hub.settings.units === 'imperial';
  const [pane, setPane] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  if (!w) {
    return (
      <button class="home-tile wide wx" onClick={open}>
        <span class="today-cap wx-cap">Weather</span>
        <b>{fallback}</b>
        <small>{hub.weatherFault ? 'The forecast could not be had just now. It is asked for again shortly.' : 'The forecast comes when the phone has a connection and knows where it is.'}</small>
      </button>
    );
  }
  const now = Date.now(), old = now - w.at > WX.staleHours * 3600e3;
  const hours = w.hours.filter((h) => h.t >= now - 3600e3 + 1).slice(0, 7);
  // Five days, each with its high and low side by side, so the days pane is no taller than the hours (6 Dec); the weather page has the week.
  const days = w.days.slice(0, 5);
  return (
    <div class="home-tile wide wx" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }}>
      <div class="wx-head"><span class="today-cap" style={{ color: '#6fd6ef' }}>Weather{pane === 1 ? ' · days' : ''}{old ? ` · as of ${clock(w.at)}` : ''}</span><span class="swiper-dots wx-dots"><i class={pane === 0 ? 'on' : ''} /><i class={pane === 1 ? 'on' : ''} /></span></div>
      {words ? <div class="wx-sky">{words}</div> : null}
      <div class="wx-panes" ref={row} onScroll={() => { const el = row.current; if (el && el.clientWidth) setPane(Math.round(el.scrollLeft / el.clientWidth)); }}>
        <div class="wx-pane">{hours.map((h, i) => <div class="wx-col"><span>{i === 0 ? 'Now' : hourText(h.t)}</span><WxIcon cond={h.cond} day={h.day} /><b>{degText(i === 0 ? w.now.tempC : h.tempC, imperial)}</b></div>)}</div>
        <div class="wx-pane">{days.map((d, i) => <div class="wx-col"><span>{i === 0 ? 'Today' : new Date(d.t).toLocaleDateString('en-US', { weekday: 'short' })}</span><WxIcon cond={d.cond} /><span class="wx-hilo"><b>{degText(d.hiC, imperial)}</b><em>{degText(d.loC, imperial)}</em></span></div>)}</div>
      </div>
      <small>{windLine(w, imperial)}</small>
    </div>
  );
}

// ── The weather page ───────────────────────────────────────────────────────

export function WeatherPage({ back }: { back: () => void }) {
  const w = hub.weather, imperial = hub.settings.units === 'imperial', dark = hub.settings.theme !== 'day';
  const [asking, setAsking] = useState(false);
  const again = () => { setAsking(true); void hub.refreshWeather(true).finally(() => setAsking(false)); };
  if (!w) {
    return (
      <div class="screen scroll">
        <Header title="Weather" onBack={back} />
        <div class="card"><div class="strong">No forecast yet</div><div class="mute">{hub.weatherFault ? `It could not be had just now (${hub.weatherFault}).` : 'The forecast comes from Apple’s weather service when the phone has a connection and knows where it is.'}</div></div>
        <button class="btn" disabled={asking} onClick={again}>{asking ? 'Asking…' : 'Try now'}</button>
      </div>
    );
  }
  const now = Date.now(), n = w.now, today = w.days[0];
  const arrow = (deg: number) => <svg class="wind-arrow" width="20" height="20" viewBox="0 0 24 24" style={{ transform: `rotate(${deg + 180}deg)` }} aria-hidden="true"><path d="M12 3l5 9h-3.5v9h-3v-9H7z" fill="currentColor" /></svg>;
  return (
    <div class="screen scroll weather-page">
      <Header title="Weather" onBack={back} />
      <div class="sub">{w.place ? `${w.place} · ` : ''}as of {clock(w.at)}{now - w.at > WX.staleHours * 3600e3 ? ' (old: no connection since)' : ''}</div>
      <div class="card wx-now">
        <WxIcon cond={n.cond} day={n.day} size={64} />
        <div class="grow"><b class="wx-temp">{degText(n.tempC, imperial)}</b><div class="strong">{condWords(n.cond)}</div><div class="mute">Feels like {degText(n.feelsC, imperial)} · humidity {Math.round(n.humidity * 100)}%</div></div>
      </div>
      <div class="wx-facts">
        <div><small>Wind</small><b>{arrow(n.windDeg)}{fromText(n.windDeg)} {windText(n.windMs, imperial)}</b>{n.gustMs ? <em>gusts {windText(n.gustMs, imperial)}</em> : null}</div>
        {today?.rise && today.set ? <div><small>Daylight</small><b>{clock(today.rise)} – {clock(today.set)}</b><em>{today.set > now ? `${Math.max(0, Math.round((today.set - Math.max(now, today.rise)) / 3600e3 * 10) / 10)} h of light left` : 'the sun has set'}</em></div> : null}
      </div>
      <div class="card"><div class="cap"><span>Hour by hour</span></div>
        <div class="wx-hours">{w.hours.filter((h) => h.t >= now - 3600e3 + 1).slice(0, 24).map((h) => (
          <div class="wx-hour"><span>{hourText(h.t)}</span><WxIcon cond={h.cond} day={h.day} size={28} /><b>{degText(h.tempC, imperial)}</b><em class={h.rain >= 0.3 ? 'wet' : ''}>{Math.round(h.rain * 100)}%</em><small>{arrow(h.windDeg)}{windText(h.windMs, imperial).split(' ')[0]}</small></div>
        ))}</div>
        <div class="mute">Each hour: chance of rain or snow, and the wind in {imperial ? 'mph' : 'km/h'}, its arrow showing where it blows to.</div>
      </div>
      <div class="card"><div class="cap"><span>Day by day</span></div>
        {w.days.map((d, i) => (
          <div class="wx-day"><span class="wx-dname">{i === 0 ? 'Today' : new Date(d.t).toLocaleDateString('en-US', { weekday: 'long' })}</span><WxIcon cond={d.cond} size={28} /><em class={d.rain >= 0.3 ? 'wet' : ''}>{d.rain >= 0.1 ? `${Math.round(d.rain * 100)}%` : ''}</em><span class="wx-range"><b>{degText(d.hiC, imperial)}</b> <small>{degText(d.loC, imperial)}</small></span></div>
        ))}
      </div>
      {w.legal ? (
        <a class="wx-credit" href={w.legal} target="_blank" rel="noopener">
          {(dark ? w.markDark : w.markLight) ? <img src={(dark ? w.markDark : w.markLight)!} alt={w.service ?? 'Apple Weather'} height="16" /> : <b>{w.service ?? ' Weather'}</b>}
          <span>Other data sources</span>
        </a>
      ) : null}
      <button class="btn quiet" disabled={asking} onClick={again}>{asking ? 'Asking…' : 'Ask again now'}</button>
    </div>
  );
}
