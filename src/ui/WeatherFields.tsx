/**
 * The two weather fields that are pictures, not plain numbers (4 Dec, night; boards 126 to 130 and 137 to 140).
 * Wind: the rider is a plain pointer riding up the dial; the arrow is the wind blowing at the rider. Weather ahead: rain or
 * storms coming, in words. Both are readable without color: the arrow's direction, the word and the number carry them.
 * Colors come from the look (--wx-head, --wx-cross, --wx-tail, --wx-edge); Daylight puts the word in a filled label.
 */
import type { Live } from '../engine/recorder';
import type { Settings } from '../settings';
import { hub } from '../hub';
import { windKind, windSide, type WindKind } from '../engine/wxRide';

const WORD: Record<WindKind, string> = { head: 'Headwind', cross: 'Crosswind', tail: 'Tailwind' };

/** The dial: the rider as a pointer up the middle, the wind as an arrow coming in from where it blows. */
export function WindDial({ rel, speed, kind }: { rel?: number; speed?: number; kind?: WindKind }) {
  const c = 50, R = 44;
  const ticks = Array.from({ length: 12 }, (_, i) => i * 30).map((a) => {
    const r1 = R - (a % 90 === 0 ? 7 : 4), x = Math.sin((a * Math.PI) / 180), y = -Math.cos((a * Math.PI) / 180);
    return <line x1={c + x * r1} y1={c + y * r1} x2={c + x * R} y2={c + y * R} class="wx-tick" stroke-width={a % 90 === 0 ? 2 : 1} />;
  });
  let arrow = null;
  if (rel != null && kind) {
    const a = (rel * Math.PI) / 180, ux = Math.sin(a), uy = -Math.cos(a), px = -uy, py = ux;
    const w = 5 + 4 * Math.min(1, (speed ?? 0) / 13);
    const x0 = c + ux * R * 0.97, y0 = c + uy * R * 0.97, x1 = c + ux * R * 0.36, y1 = c + uy * R * 0.36;
    const tip = `${x1},${y1} ${x1 + ux * w * 1.9 + px * w * 1.5},${y1 + uy * w * 1.9 + py * w * 1.5} ${x1 + ux * w * 1.9 - px * w * 1.5},${y1 + uy * w * 1.9 - py * w * 1.5}`;
    const ex = x1 + ux * w * 1.6, ey = y1 + uy * w * 1.6;
    arrow = (
      <g class={`wx-arrow ${kind}`}>
        <line x1={x0} y1={y0} x2={ex} y2={ey} class="wx-edge" stroke-width={w + 4} stroke-linecap="round" />
        <polygon points={tip} class="wx-edge" stroke-width="4" stroke-linejoin="round" />
        <line x1={x0} y1={y0} x2={ex} y2={ey} class="wx-shaft" stroke-width={w} stroke-linecap="round" />
        <polygon points={tip} class="wx-head" />
      </g>
    );
  }
  return (
    <svg class="wx-dial" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx={c} cy={c} r={R} class="wx-face" />
      {ticks}
      <path d="M50 38 L58 59 L50 54.5 L42 59Z" class="wx-me" stroke-width="1.5" stroke-linejoin="round" />
      {arrow}
    </svg>
  );
}

export function WindField({ live, settings, compact, picture }: { live: Live; settings: Settings; compact: boolean; picture: boolean }) {
  const k = settings.units === 'imperial' ? 2.236936 : 3.6, unit = settings.units === 'imperial' ? 'mph' : 'km/h';
  const sp = live.wxWindMs, rel = live.wxRel, kind = rel != null ? windKind(rel) : undefined;
  const n = sp == null ? '–' : String(Math.round(sp * k));
  const gust = live.wxGustMs != null && sp != null && live.wxGustMs > sp * 1.15 ? Math.round(live.wxGustMs * k) : undefined;
  // Where the field is short of width, the word gives up "wind", which its caption says already (styles.css).
  const word = kind ? <>{WORD[kind].replace('wind', '').toUpperCase()}<i>WIND</i></> : sp == null ? '' : compact ? '' : 'MOVE TO SEE';
  return (
    <div class={`tile wind-field${compact ? ' compact' : ''}${picture ? '' : ' plain'}`} role="img" aria-label={sp == null ? 'Wind: no forecast yet' : `${WORD[kind ?? 'cross']} ${n} ${unit}`}>
      <div class="tl"><span class="wf-cap">Wind</span><span class="tu">{unit}</span></div>
      <div class="wf-body">
        {picture ? <WindDial rel={rel} speed={sp} kind={kind} /> : null}
        <div class="wf-side">
          <span class="num wf-n" style={{ '--ch': Math.max(2, n.length) }}>{n}</span>
          {word ? <span class={`wf-word ${kind ?? ''}`}>{word}</span> : null}
          {!compact && rel != null ? <span class="wf-sub">{windSide(rel)}{gust ? ` · gusts ${gust}` : ''}</span> : !compact && gust ? <span class="wf-sub">gusts {gust}</span> : null}
        </div>
      </div>
    </div>
  );
}

const ICON: Record<string, string> = {
  rain: 'M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 8 4 4 0 0 1 18 15.9H7zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
  raining: 'M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 8 4 4 0 0 1 18 15.9H7zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
  storm: 'M7 14a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 7 4 4 0 0 1 18 14.9H7zM12 15l-2 4h3l-2 4',
  dry: 'M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  none: 'M7 17a4.5 4.5 0 1 1 1-8.9A6 6 0 0 1 19.5 10 3.6 3.6 0 0 1 18 17z',
};

export function WeatherAhead({ compact }: { compact: boolean }) {
  const a = hub.wxAhead ?? { kind: 'none' as const, line: 'No forecast yet', sub: '' };
  return (
    <div class={`tile wx-ahead ${a.kind}${compact ? ' compact' : ''}`} role="status">
      <div class="tl"><span>{compact ? 'Weather' : 'Weather ahead'}</span><span class="tu" /></div>
      <div class="wa-body">
        <svg class="wa-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[a.kind]} /></svg>
        <div class="wa-words"><b>{a.line}</b>{a.sub && !compact ? <span>{a.sub}</span> : null}</div>
      </div>
    </div>
  );
}
