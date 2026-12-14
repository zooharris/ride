/**
 * The moment of welcome each time the app opens: the Antogo logo over a road through the hills, an instrument ring
 * sweeping round, and the app's promise. It lasts about six seconds (14 Dec: twice as long as before), then gives way to the opening screen; a tap ends it sooner.
 * The sky follows the time of day where the rider is (dawn, day, dusk, night with tonight's moon) and, when the kept
 * forecast is fresh, the weather: rain or heavy cloud gives a wet sky by day or after dark. Colors are in splashLook.ts.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { hub } from '../hub';
import { sunTimes } from '../engine/sun';
import { moonPath } from '../weather';
import { sceneOf } from './Weather';
import { RAINING, SPLASH_LOOKS, SPLASH_MOTION, splashKind } from './splashLook';

const STARS: [number, number, number][] = [[42, 70, 1.2], [96, 132, 0.9], [318, 58, 1.3], [352, 148, 0.8], [228, 96, 1], [150, 44, 0.8], [64, 214, 0.9], [300, 232, 1.1], [20, 300, 0.8], [372, 318, 0.9], [186, 168, 0.7], [262, 24, 0.9], [120, 250, 0.7], [340, 280, 0.8], [80, 30, 0.9], [210, 20, 0.7]];

function Sun({ cx, cy, r, core, glow, rays }: { cx: number; cy: number; r: number; core: string; glow: string; rays?: boolean }) {
  const pt = (a: number) => `${cx + 600 * Math.cos((a * Math.PI) / 180)} ${cy + 600 * Math.sin((a * Math.PI) / 180)}`;
  return (
    <g class="sp-orb">
      {rays ? Array.from({ length: 11 }, (_, i) => 190 + i * 16).map((a) => <path d={`M${cx} ${cy} L${pt(a - 2)} L${pt(a + 2)}Z`} fill={`rgba(${glow},.07)`} />) : null}
      <circle cx={cx} cy={cy} r={r * 4} fill={`rgba(${glow},.12)`} />
      <circle cx={cx} cy={cy} r={r * 2.2} fill={`rgba(${glow},.25)`} />
      <circle cx={cx} cy={cy} r={r} fill={core} />
    </g>
  );
}

function Cloud({ x, y, s, c }: { x: number; y: number; s: number; c: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={c}>
      <ellipse cx="0" cy="0" rx="34" ry="14" /><ellipse cx="-16" cy="-8" rx="18" ry="14" /><ellipse cx="10" cy="-14" rx="22" ry="18" /><ellipse cx="30" cy="-4" rx="16" ry="11" />
    </g>
  );
}

/** How long the splash holds before it gives way (14 Dec: about twice the 3.2 seconds before). A tap skips it. */
export const SPLASH_HOLD_MS = 6400;
/** Where the slogan's middle sits in the picture's own height (844): under the ring (its outer edge at 538) and clearly
 *  above where the orange road line ends (598), so it looks composed on every iPhone. */
export const SLOGAN_AT = 566;
/** The slogan's place on a screen of this size, in points from the top: the picture covers the screen, so it is scaled
 *  to the larger of the two fits and centred. */
export function sloganTop(w: number, h: number): number {
  const k = Math.max(w / 390, h / 844);
  return (h - 844 * k) / 2 + SLOGAN_AT * k;
}

export function Splash({ done }: { done: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [size, setSize] = useState(() => [window.innerWidth, window.innerHeight]);
  useEffect(() => { const r = () => setSize([window.innerWidth, window.innerHeight]); window.addEventListener('resize', r); return () => window.removeEventListener('resize', r); }, []);
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const a = window.setTimeout(() => setLeaving(true), still ? 1300 : SPLASH_HOLD_MS - 500);
    const b = window.setTimeout(done, still ? 1500 : SPLASH_HOLD_MS);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, []);
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? 'Welcome back' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  // Where the rider is: the phone's position if it is already known, otherwise where the kept forecast was for.
  const { kind, sky, moon } = useMemo(() => {
    const lat = hub.live.lat ?? hub.weather?.lat, lon = hub.live.lon ?? hub.weather?.lon;
    const sun = lat != null && lon != null ? sunTimes(lat, lon, now) : undefined;
    const scene = sceneOf(hub.weather, sun?.rise.getTime(), sun?.set.getTime(), now.getTime());
    return { kind: splashKind(scene.period, scene.sky, scene.fresh), sky: scene.sky, moon: scene.moon };
  }, []);
  const L = SPLASH_LOOKS[kind];
  const shooting = useMemo(() => kind === 'night' && Math.random() < SPLASH_MOTION.shootingStarChance, []);
  const wet = kind === 'wet' || kind === 'wetNight';
  const raining = wet && RAINING.includes(sky);
  const edge = L.lightLogo ? '0 0 2px rgba(255,255,255,.95), 0 0 10px rgba(255,255,255,.8)' : '0 1px 2px rgba(0,0,0,.8), 0 2px 12px rgba(0,0,0,.6)';
  const logoEdge = L.lightLogo ? 'drop-shadow(0 0 1.5px rgba(255,255,255,.95)) drop-shadow(0 0 10px rgba(255,255,255,.75))' : 'drop-shadow(0 1px 1.5px rgba(0,0,0,.7)) drop-shadow(0 2px 12px rgba(0,0,0,.55))';
  const cloudCol = kind === 'wetNight' ? ['rgba(70,82,104,.7)', 'rgba(60,72,94,.75)', 'rgba(52,62,82,.6)'] : ['rgba(230,236,245,.55)', 'rgba(215,224,236,.6)', 'rgba(200,210,226,.5)'];
  return (
    <div class={`splash spk-${kind}${leaving ? ' leaving' : ''}`} style={{ background: L.hills[3] }} onPointerDown={() => { setLeaving(true); window.setTimeout(done, 260); }} role="img" aria-label="Antogo Cockpit">
      <svg class="splash-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="sp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={L.sky[0]} /><stop offset=".45" stop-color={L.sky[1]} /><stop offset=".78" stop-color={L.sky[2]} /><stop offset="1" stop-color={L.sky[3]} /></linearGradient>
          <radialGradient id="sp-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color={`rgb(${L.halo})`} stop-opacity=".34" /><stop offset=".6" stop-color={`rgb(${L.halo})`} stop-opacity=".07" /><stop offset="1" stop-color={`rgb(${L.halo})`} stop-opacity="0" /></radialGradient>
          <radialGradient id="sp-dawn" cx=".5" cy="1" r=".7"><stop offset="0" stop-color={`rgb(${L.glow[0]})`} stop-opacity={L.glow[1]} /><stop offset=".55" stop-color={`rgb(${L.glow[0]})`} stop-opacity={L.glow[1] * 0.25} /><stop offset="1" stop-color={`rgb(${L.glow[0]})`} stop-opacity="0" /></radialGradient>
          <linearGradient id="sp-ring" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#3B8FFF" /><stop offset=".45" stop-color="#19C6E8" /><stop offset=".75" stop-color="#2EE6A6" /><stop offset="1" stop-color="#FF9636" /></linearGradient>
          <linearGradient id="sp-road" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF9636" /><stop offset="1" stop-color="#FFC53D" stop-opacity=".2" /></linearGradient>
          <linearGradient id="sp-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0" /><stop offset="1" stop-color="#000" stop-opacity=".45" /></linearGradient>
          <filter id="sp-glow" filterUnits="userSpaceOnUse" x="-40" y="140" width="470" height="470"><feGaussianBlur stdDeviation="7" /></filter>
          <filter id="sp-glow2" filterUnits="userSpaceOnUse" x="-60" y="120" width="510" height="510"><feGaussianBlur stdDeviation="16" /></filter>
        </defs>
        <rect width="390" height="620" fill="url(#sp-sky)" />
        {L.stars ? <g class="sp-stars" fill="#dfe8ff" opacity={L.stars}>{STARS.map(([x, y, r]) => <circle cx={x} cy={y} r={r} />)}</g> : null}
        {kind === 'dawn' ? <Sun cx={286} cy={520} r={22} core="#ffe2b0" glow="255,190,120" rays /> : null}
        {kind === 'day' ? <><Sun cx={318} cy={96} r={24} core="#fff3c4" glow="255,220,140" /><g class="sp-drift"><Cloud x={78} y={150} s={1.1} c="rgba(255,255,255,.85)" /><Cloud x={300} y={210} s={0.7} c="rgba(255,255,255,.7)" /></g></> : null}
        {kind === 'dusk' ? <g class="sp-sink"><Sun cx={110} cy={548} r={24} core="#ffc27a" glow="255,140,70" rays /></g> : null}
        {kind === 'night' ? (
          <g class="sp-orb">
            <circle cx="300" cy="120" r="60" fill="rgba(220,230,255,.07)" />
            <circle cx="300" cy="120" r="20" fill="rgba(200,210,235,.10)" />
            <path d={moonPath(moon, 300, 120, 20)} fill="#f4efd8" />
          </g>
        ) : null}
        {shooting ? <line class="sp-shoot" x1="80" y1="60" x2="150" y2="96" stroke="#fff" stroke-width="2" stroke-linecap="round" pathLength="1" /> : null}
        {wet ? (
          <g class="sp-drift">
            <Cloud x={70} y={110} s={1.8} c={cloudCol[0]} /><Cloud x={300} y={80} s={2} c={cloudCol[1]} /><Cloud x={200} y={190} s={1.5} c={cloudCol[2]} />
          </g>
        ) : null}
        {raining ? (
          <g class="sp-rain" stroke={kind === 'wetNight' ? 'rgba(180,200,235,.35)' : 'rgba(230,240,255,.45)'} stroke-width="1.4" stroke-linecap="round">
            {Array.from({ length: 30 }, (_, i) => 8 + i * 13).map((x) => { const y = (x * 37) % 560; return <line x1={x} y1={y} x2={x - 7} y2={y + 22} />; })}
          </g>
        ) : null}
        <ellipse class="sp-dawn" cx="195" cy="620" rx="330" ry="210" fill="url(#sp-dawn)" />
        <path d="M0 560 L58 500 L104 532 L170 462 L232 520 L286 478 L346 526 L390 496 V844 H0Z" fill={L.hills[0]} class="sp-hill" style={{ animationDelay: '0.00s' }} />
        <path d="M0 610 Q70 556 150 590 T300 566 T390 584 V844 H0Z" fill={L.hills[1]} class="sp-hill" style={{ animationDelay: '0.12s' }} />
        <path d="M0 668 Q110 618 210 648 T390 632 V844 H0Z" fill={L.hills[2]} class="sp-hill" style={{ animationDelay: '0.24s' }} />
        <path d="M0 730 Q120 690 240 712 T390 700 V844 H0Z" fill={L.hills[3]} class="sp-hill" style={{ animationDelay: '0.36s' }} />
        <rect y="700" width="390" height="144" fill="url(#sp-shade)" />
        <g class="sp-hill" style={{ animationDelay: '0.36s' }}><path class="sp-road" pathLength="1" d="M118 748 C150 730 236 736 232 706 C228 680 166 676 176 646 C184 622 226 618 236 598" fill="none" stroke="url(#sp-road)" stroke-width="4" stroke-linecap="round" /></g>
        <circle class="sp-halo" cx="195" cy="372" r="230" fill="url(#sp-halo)" />
        <g class="sp-ticks">
          <circle cx="195" cy="372" r="166" fill="none" stroke={L.ticks} stroke-opacity=".28" stroke-width="1.2" />
          <circle cx="195" cy="372" r="161" fill="none" stroke={L.ticks} stroke-opacity=".12" stroke-width="5" />
        </g>
        <g transform="rotate(135 195 372)">
          <circle cx="195" cy="372" r="150" fill="none" stroke={L.track} stroke-width="3" pathLength="1" stroke-dasharray=".75 1" stroke-linecap="round" />
          <circle class="sp-sweep sp-aura" cx="195" cy="372" r="150" fill="none" stroke="url(#sp-ring)" stroke-width="26" pathLength="1" stroke-linecap="round" filter="url(#sp-glow2)" />
          <circle class="sp-sweep sp-glowring" cx="195" cy="372" r="150" fill="none" stroke="url(#sp-ring)" stroke-width="12" pathLength="1" stroke-linecap="round" filter="url(#sp-glow)" />
          <circle class="sp-sweep" cx="195" cy="372" r="150" fill="none" stroke="url(#sp-ring)" stroke-width="5" pathLength="1" stroke-linecap="round" />
          <circle class="sp-glint" cx="195" cy="372" r="150" fill="none" stroke="#fff" stroke-width="4" pathLength="1" stroke-linecap="round" filter="url(#sp-glow)" />
          <circle class="sp-glint" cx="195" cy="372" r="150" fill="none" stroke="#fff" stroke-width="2.5" pathLength="1" stroke-linecap="round" />
        </g>
        <g class="sp-ticks" stroke={L.ticks} stroke-width="1.5" stroke-linecap="round">
          {Array.from({ length: 31 }, (_, i) => { const a = ((135 + i * 9) * Math.PI) / 180, r1 = i % 5 === 0 ? 126 : 132, r2 = 138; return <line x1={195 + r1 * Math.cos(a)} y1={372 + r1 * Math.sin(a)} x2={195 + r2 * Math.cos(a)} y2={372 + r2 * Math.sin(a)} opacity={i % 5 === 0 ? 0.7 : 0.3} />; })}
        </g>
      </svg>
      <div class="splash-mid">
        <div class="splash-greet" style={{ color: L.greet, textShadow: edge }}>{greeting}</div>
        <div class="splash-logo" style={{ filter: logoEdge }}><img class="logo" src={L.lightLogo ? './logo-light.svg' : './logo-dark.svg'} alt="Antogo" style={{ height: '46px', width: `${Math.round(46 * 4.37)}px` }} /></div>
        <div class="splash-ride" style={{ color: L.word, textShadow: edge }}>COCKPIT</div>
      </div>
      <div class="splash-line" style={{ top: `${sloganTop(size[0], size[1])}px` }}>Engineered to elevate your ride.</div>
      <div class="splash-foot"><i /></div>
    </div>
  );
}
