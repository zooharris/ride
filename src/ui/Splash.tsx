/**
 * The moment of welcome each time the app opens: the Antogo logo over a night road, an instrument ring sweeping round,
 * and the app's promise. It lasts about three seconds, then gives way to the opening screen; a tap ends it sooner.
 * It is always drawn on the night ground, whatever theme the rider uses, so the opening is the same for everyone.
 */
import { useEffect, useState } from 'preact/hooks';
import { Logo } from './bits';

export function Splash({ done }: { done: () => void }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const a = window.setTimeout(() => setLeaving(true), still ? 1300 : 2700);
    const b = window.setTimeout(done, still ? 1500 : 3200);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, []);
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Welcome back' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div class={`splash${leaving ? ' leaving' : ''}`} onPointerDown={() => { setLeaving(true); window.setTimeout(done, 260); }} role="img" aria-label="Antogo Cockpit">
      <svg class="splash-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="sp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030812" /><stop offset=".55" stop-color="#0a1c3c" /><stop offset=".82" stop-color="#16407a" /><stop offset="1" stop-color="#FF9636" stop-opacity=".55" /></linearGradient>
          <radialGradient id="sp-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#19C6E8" stop-opacity=".34" /><stop offset=".6" stop-color="#19C6E8" stop-opacity=".07" /><stop offset="1" stop-color="#19C6E8" stop-opacity="0" /></radialGradient>
          <radialGradient id="sp-dawn" cx=".5" cy="1" r=".7"><stop offset="0" stop-color="#FFC53D" stop-opacity=".55" /><stop offset=".5" stop-color="#FF9636" stop-opacity=".16" /><stop offset="1" stop-color="#FF9636" stop-opacity="0" /></radialGradient>
          <linearGradient id="sp-ring" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#3B8FFF" /><stop offset=".45" stop-color="#19C6E8" /><stop offset=".75" stop-color="#2EE6A6" /><stop offset="1" stop-color="#FF9636" /></linearGradient>
          <linearGradient id="sp-road" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF9636" /><stop offset="1" stop-color="#FFC53D" stop-opacity=".2" /></linearGradient>
          <filter id="sp-glow" filterUnits="userSpaceOnUse" x="-40" y="140" width="470" height="470"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        <rect width="390" height="620" fill="url(#sp-sky)" />
        <g class="sp-stars" fill="#dfe8ff">
          {[[42, 70, 1.2], [96, 132, 0.9], [318, 58, 1.3], [352, 148, 0.8], [228, 96, 1], [150, 44, 0.8], [64, 214, 0.9], [300, 232, 1.1], [20, 300, 0.8], [372, 318, 0.9], [186, 168, 0.7], [262, 24, 0.9]].map(([x, y, r]) => <circle cx={x} cy={y} r={r} />)}
        </g>
        <ellipse class="sp-dawn" cx="195" cy="620" rx="330" ry="210" fill="url(#sp-dawn)" />
        <path d="M0 560 L58 500 L104 532 L170 462 L232 520 L286 478 L346 526 L390 496 V844 H0Z" fill="#0f305c" />
        <path d="M0 610 Q70 556 150 590 T300 566 T390 584 V844 H0Z" fill="#0a2244" />
        <path d="M0 668 Q110 618 210 648 T390 632 V844 H0Z" fill="#061630" />
        <path d="M0 730 Q120 690 240 712 T390 700 V844 H0Z" fill="#040d1e" />
        <path class="sp-road" pathLength="1" d="M118 748 C150 730 236 736 232 706 C228 680 166 676 176 646 C184 622 226 618 236 598" fill="none" stroke="url(#sp-road)" stroke-width="4" stroke-linecap="round" />
        <circle class="sp-halo" cx="195" cy="372" r="230" fill="url(#sp-halo)" />
        <g transform="rotate(135 195 372)">
          <circle cx="195" cy="372" r="150" fill="none" stroke="#1e3358" stroke-width="3" pathLength="1" stroke-dasharray=".75 1" stroke-linecap="round" />
          <circle class="sp-sweep" cx="195" cy="372" r="150" fill="none" stroke="url(#sp-ring)" stroke-width="12" pathLength="1" stroke-linecap="round" filter="url(#sp-glow)" opacity=".7" />
          <circle class="sp-sweep" cx="195" cy="372" r="150" fill="none" stroke="url(#sp-ring)" stroke-width="5" pathLength="1" stroke-linecap="round" />
        </g>
        <g class="sp-ticks" stroke="#9fb2d4" stroke-width="1.5" stroke-linecap="round">
          {Array.from({ length: 31 }, (_, i) => { const a = ((135 + i * 9) * Math.PI) / 180, r1 = i % 5 === 0 ? 126 : 132, r2 = 138; return <line x1={195 + r1 * Math.cos(a)} y1={372 + r1 * Math.sin(a)} x2={195 + r2 * Math.cos(a)} y2={372 + r2 * Math.sin(a)} opacity={i % 5 === 0 ? 0.7 : 0.3} />; })}
        </g>
      </svg>
      <div class="splash-mid">
        <div class="splash-greet">{greeting}</div>
        <div class="splash-logo"><Logo height={46} onDark /></div>
        <div class="splash-ride">COCKPIT</div>
      </div>
      <div class="splash-foot"><span>Leave the bike computer at home.</span><i /></div>
    </div>
  );
}
