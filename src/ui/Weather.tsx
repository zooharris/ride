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

const SKY: Record<Period, Record<'fair' | 'grey', [string, string]>> = {
  dawn: { fair: ['#2c3f7a', '#f0a070'], grey: ['#4a4f63', '#9a8a86'] },
  day: { fair: ['#2f6fd0', '#a8d0f2'], grey: ['#5c6879', '#9aa4b2'] },
  dusk: { fair: ['#1d2a63', '#ef8a4c'], grey: ['#3a3c52', '#7d6c70'] },
  night: { fair: ['#040a1a', '#0e2048'], grey: ['#0f141f', '#1e2533'] },
};
const HILLS: Record<Period, [string, string, string]> = {
  dawn: ['#3a5a4c', '#2c4a3e', '#1f3a30'], day: ['#3f7d4a', '#336b3e', '#265a31'], dusk: ['#2e3f45', '#233338', '#18262b'], night: ['#123a6b', '#0a2548', '#061630'],
};

function Cloud({ x, y, s, fill, opacity = 1 }: { x: number; y: number; s: number; fill: string; opacity?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}><ellipse cx="0" cy="8" rx="30" ry="11" fill={fill} /><circle cx="-11" cy="2" r="12" fill={fill} /><circle cx="6" cy="-3" r="15" fill={fill} /><circle cx="20" cy="4" r="10" fill={fill} /></g>;
}

/**
 * Home's scene: the sky of the time of day and the weather now, the sun along its arc by day, and at night under a
 * clear or partly cloudy sky the stars and tonight's moon in its phase. With no weather yet, the time of day alone.
 */
export function Sky({ period, sky, sunShare, moon, south }: { period: Period; sky: SkyKind; sunShare?: number; moon?: number; south?: boolean }) {
  const grey = sky === 'overcast' || sky === 'rain' || sky === 'snow' || sky === 'storm' || sky === 'fog';
  const [top, bottom] = SKY[period][grey ? 'grey' : 'fair'];
  const night = period === 'night';
  const hills = grey && !night ? HILLS[period].map((c) => `color-mix(in srgb, ${c} 70%, #59606b)`) : HILLS[period];
  const sh = Math.max(0, Math.min(1, sunShare ?? (period === 'dawn' ? 0.06 : period === 'dusk' ? 0.94 : 0.5)));
  const sx = 30 + 302 * sh, sy = 118 - 70 * Math.sin(Math.PI * sh);
  const cloudFill = night ? '#3a4766' : grey ? '#c9ced8' : '#ffffff';
  const stars = [[24, 20], [64, 54], [98, 14], [140, 40], [176, 18], [214, 60], [248, 26], [300, 16], [330, 46], [352, 22], [120, 72], [196, 84]];
  return (
    <svg class="sky" viewBox="0 0 362 236" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={top} /><stop offset="1" stop-color={bottom} /></linearGradient>
        <radialGradient id="sun-g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF4D6" /><stop offset=".4" stop-color="#FFE38A" stop-opacity=".9" /><stop offset="1" stop-color="#FFE38A" stop-opacity="0" /></radialGradient>
        <radialGradient id="moon-glow" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#cfdcff" stop-opacity=".25" /><stop offset="1" stop-color="#cfdcff" stop-opacity="0" /></radialGradient>
      </defs>
      <rect width="362" height="180" fill="url(#sky-g)" />
      {night && !grey ? <g class="sky-stars">{stars.map(([x, y], i) => <circle cx={x} cy={y} r={i % 3 ? 1 : 1.6} fill="#fff" opacity={i % 2 ? 0.55 : 0.85} />)}</g> : null}
      {!night && !grey ? <g><circle class="sky-sunglow" cx={sx} cy={sy} r="34" fill="url(#sun-g)" style={{ transformOrigin: `${sx}px ${sy}px` }} /><circle cx={sx} cy={sy} r="13" fill="#FFF1C4" /></g> : null}
      {!night && grey && sky !== 'fog' ? <circle cx={sx} cy={sy} r="13" fill="#fff" opacity=".18" /> : null}
      {night && !grey && moon != null ? (
        <g transform={south ? 'translate(572 0) scale(-1 1)' : undefined}>
          <circle cx="286" cy="48" r="26" fill="url(#moon-glow)" />
          <circle cx="286" cy="48" r="14" fill="#1b2744" />
          <path d={moonPath(moon, 286, 48, 14)} fill="#e8eeff" />
        </g>
      ) : null}
      {sky === 'partly' ? <g class="sky-drift">{[<Cloud x={212} y={82} s={1} fill={cloudFill} opacity={night ? 0.8 : 0.95} />, <Cloud x={322} y={98} s={0.7} fill={cloudFill} opacity={night ? 0.7 : 0.9} />]}</g> : null}
      {sky === 'overcast' || sky === 'rain' || sky === 'snow' || sky === 'storm' ? <g class="sky-drift">{[<Cloud x={110} y={24} s={0.9} fill={cloudFill} opacity={0.45} />, <Cloud x={236} y={70} s={1.3} fill={cloudFill} opacity={0.85} />, <Cloud x={328} y={52} s={1.5} fill={cloudFill} opacity={0.9} />]}</g> : null}
      {sky === 'rain' || sky === 'storm' ? <g class="sky-rain" stroke={night ? '#8fa6d6' : '#e6edf7'} stroke-width="2" stroke-linecap="round" opacity=".75">{Array.from({ length: 22 }, (_, i) => { const x = 10 + i * 16.5, y = 88 + (i % 3) * 12; return <line x1={x} y1={y} x2={x - 6} y2={y + 18} />; })}</g> : null}
      {sky === 'storm' ? <path d="M200 66 L188 96 H200 L192 122 L216 86 H204 L212 66Z" fill="#FFE38A" /> : null}
      {sky === 'snow' ? <g class="sky-snow" fill="#fff" opacity=".9">{Array.from({ length: 26 }, (_, i) => <circle cx={8 + i * 14} cy={86 + ((i * 37) % 56)} r={i % 3 ? 2 : 2.8} />)}</g> : null}
      <path d="M0 132 Q60 96 120 122 T240 108 T362 124 V236 H0Z" fill={hills[0]} />
      <path d="M0 150 Q80 118 170 142 T362 132 V236 H0Z" fill={hills[1]} />
      <path d="M0 172 Q100 146 200 164 T362 156 V236 H0Z" fill={hills[2]} />
      {sky === 'fog' ? <g fill="#fff">{[96, 122, 148, 174].map((y, i) => <rect x={-20 + (i % 2) * 30} y={y} width="400" height="14" rx="7" opacity={0.18 + i * 0.05} />)}</g> : null}
      <path d="M150 236 Q176 190 214 172 Q250 156 300 150" fill="none" stroke={night ? '#FF9636' : '#f4d6a8'} stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9" />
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
  return { period, sky, sunShare, moon: moonAge(now), rise: r, set: s, fresh: !!fresh };
}

/** The line under the greeting: "Clear and 54° in Purcellville", or at night "Partly cloudy, 41° · waning crescent". */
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
export function WeatherTile({ open, fallback }: { open: () => void; fallback: string }) {
  const w = hub.weather, imperial = hub.settings.units === 'imperial';
  const [pane, setPane] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  if (!w) {
    return (
      <button class="home-tile wide wx" onClick={open}>
        <span class="today-cap" style={{ color: '#6fd6ef' }}>Weather</span>
        <b>{fallback}</b>
        <small>{hub.weatherFault ? 'The forecast could not be had just now. It is asked for again shortly.' : 'The forecast comes when the phone has a connection and knows where it is.'}</small>
      </button>
    );
  }
  const now = Date.now(), old = now - w.at > WX.staleHours * 3600e3;
  const hours = w.hours.filter((h) => h.t >= now - 3600e3 + 1).slice(0, 7);
  const days = w.days.slice(0, 7);
  return (
    <div class="home-tile wide wx" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }}>
      <div class="wx-head"><span class="today-cap" style={{ color: '#6fd6ef' }}>Weather · {pane === 0 ? 'hour by hour' : 'day by day'}{old ? ` · as of ${clock(w.at)}` : ''}</span><span class="swiper-dots wx-dots"><i class={pane === 0 ? 'on' : ''} /><i class={pane === 1 ? 'on' : ''} /></span></div>
      <div class="wx-panes" ref={row} onScroll={() => { const el = row.current; if (el && el.clientWidth) setPane(Math.round(el.scrollLeft / el.clientWidth)); }}>
        <div class="wx-pane">{hours.map((h, i) => <div class="wx-col"><span>{i === 0 ? 'Now' : hourText(h.t)}</span><WxIcon cond={h.cond} day={h.day} /><b>{degText(i === 0 ? w.now.tempC : h.tempC, imperial)}</b></div>)}</div>
        <div class="wx-pane">{days.map((d, i) => <div class="wx-col"><span>{i === 0 ? 'Today' : new Date(d.t).toLocaleDateString('en-US', { weekday: 'short' })}</span><WxIcon cond={d.cond} /><b>{degText(d.hiC, imperial)}</b><em>{degText(d.loC, imperial)}</em></div>)}</div>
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
