import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useContext, useRef, useState } from 'preact/hooks';
import { useWidth } from '../useWidth';
import { fitAxisLabels } from '../axisLabels';
import { deliver } from '../../export/deliver';
import { safeName } from '../../export/names';
import { asText, onBand, onWash } from '../textColor';

/**
 * The Lab's plotting surface (27 Nov 2026), in the look of a measuring instrument: a ruled plot with tick marks and
 * units on both scales, fine lines, the raw signal faint behind the smoothed one, and a crosshair that reads out
 * the point under the finger. Every designed chart is drawn with it, so they all behave the same way.
 */
/**
 * A pressed point stays (Todd, 1 Dec 2026): the reading beside a chart used to follow the pointer and clear the moment
 * the pointer left, so it could never be read. Now a press holds the point; the pointer still reads others while it is
 * over a chart, and on leaving, the held point comes back. Charts on one page that share a span share the held point,
 * and the page remembers which chart was pressed last so its reading returns after the pointer has crossed another.
 * Pressing the held point again lets it go.
 */
export interface Pins { held: Map<string, number>; last?: { key: string; restore: () => void } }
export const PinCtx = createContext<Pins | null>(null);

export interface Series {
  name: string;
  kind: 'line' | 'raw' | 'bars' | 'dots' | 'step';
  pts: Array<[number, number]>;
  color: string;
  /** A dash pattern, so two lines are told apart without colour. */
  dash?: string;
  /** 1 puts it on the right-hand scale. */
  axis?: 0 | 1;
  width?: number;
  /** Bar width in x units. */
  barW?: number;
  /** Dots drawn hollow (a second way to tell two sets of points apart). */
  hollow?: boolean;
  /** A line drawn as a curve through its points. */
  smooth?: boolean;
  /** A line filled beneath, at this strength, fading to nothing at the foot of the plot. */
  area?: number;
  /** A soft glow behind a line. */
  glow?: boolean;
  /** A line (and its fill) coloured along its length: x positions and the colour at each. */
  stops?: Array<[number, string]>;
  /** The colour of each stretch of a line, each bar or each dot, from its value. */
  colorAt?: (y: number, x: number) => string;
  /** The size of each dot. */
  sizeAt?: (y: number, x: number) => number;
  opacity?: number;
}
/** A shaded stretch between a lower and an upper line (a normal range). */
export interface Ribbon { pts: Array<[number, number, number]>; color: string; opacity?: number; axis?: 0 | 1 }
/** A labelled, coloured strip along the top of a plot (the kinds of effort on the power curve). */
export interface StripPart { x0: number; x1: number; label: string; color: string; /** Written when the label does not fit. */ short?: string }
export interface Stack { xs: number[]; barW: number; parts: Array<{ name: string; color: string; vals: number[] }> }
/** `labelAt`: which end of the band its name sits at (the right unless a line runs through it there). */
export interface Band { y0: number; y1: number; label?: string; color: string; axis?: 0 | 1; opacity?: number; labelAt?: 'left' | 'right' }
/** `title`: said on hover and to a screen reader, for an upright rule with no label (a change of source, 15 Dec 2026). */
export interface Rule { y?: number; x?: number; label?: string; dash?: string; color?: string; axis?: 0 | 1; title?: string; cls?: string }

export interface ScopeProps {
  x0: number; x1: number;
  xTicks: Array<[number, string]>;
  /** Draw x on a log scale (effort length on the power curve). */
  xLog?: boolean;
  series?: Series[];
  stack?: Stack;
  bands?: Band[];
  rules?: Rule[];
  yUnit?: string; y2Unit?: string;
  yMin?: number; yMax?: number; y2Min?: number; y2Max?: number;
  yFmt?: (v: number) => string; y2Fmt?: (v: number) => string;
  height?: number;
  /** The x positions the crosshair snaps to. */
  snap?: number[];
  at?: number | null;
  onAt?: (x: number | null) => void;
  /** Pressing a point (a day opened, a week chosen). */
  onPick?: (x: number) => void;
  label: string;
  /** A span of x picked out (the weeks chosen on the time-in-zones chart). */
  mark?: [number, number];
  /** Stretches of x shaded and named (the efforts within a ride). */
  marks?: Array<{ x0: number; x1: number; label?: string }>;
  ribbons?: Ribbon[];
  strip?: StripPart[];
  /** The lane's name, written inside its top-left corner. */
  title?: string;
  /** Draw y on a log scale. */
  yLog?: boolean;
  /** Labels set on the plot: a point, its words and its colour. */
  notes?: Array<{ x: number; y: number; text: string; color?: string; axis?: 0 | 1 }>;
}

let scopeN = 0;
/** A curve through points, eased so it never doubles back. */
export function curve(pts: Array<[number, number]>): string {
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    // The handles never reach past the two points they join (1 Dec 2026): with points unevenly spaced, a neighbor
    // months away pulled a handle beyond the next point and the line doubled back on itself in a loop.
    const c1x = Math.min(p2[0], Math.max(p1[0], p1[0] + (p2[0] - p0[0]) / 6)), c2x = Math.max(p1[0], Math.min(p2[0], p2[0] - (p3[0] - p1[0]) / 6));
    const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]);
    const c1y = Math.max(lo, Math.min(hi, p1[1] + (p2[1] - p0[1]) / 6)), c2y = Math.max(lo, Math.min(hi, p2[1] - (p3[1] - p1[1]) / 6));
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Round tick steps: 1, 2, 2.5, 5 times a power of ten. */
export function niceTicks(lo: number, hi: number, n = 4): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 2.25 ? 2 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v / step) * step);
  return out;
}
const plain = (v0: number) => { const v = Math.abs(v0) < 0.005 ? 0 : v0; return (Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v).toLocaleString() : Math.abs(v) >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/0$/, '').replace(/\.0$/, '')).replace(/^-/, '−'); };

export function Scope(p: ScopeProps) {
  const [ref, W] = useWidth<HTMLDivElement>(720);
  const idRef = useRef(0);
  if (!idRef.current) idRef.current = ++scopeN;
  const gid = `sc${idRef.current}`;
  // On a tall screen (an iPad, a desktop window) a chart is given more height, so it does not sit small in an empty panel.
  const roomy = typeof window !== 'undefined' && window.innerHeight >= 1000 && W >= 560 ? 1.35 : 1;
  const H = Math.round((p.height ?? Math.max(190, Math.min(300, Math.round(W / 3.4)))) * roomy);
  const series = p.series ?? [];
  const right = series.some((s) => s.axis === 1);
  const padL = 46, padR = right ? 46 : 12, padT = p.strip ? 34 : p.title ? 30 : 16, padB = 26;
  const pw = Math.max(10, W - padL - padR), ph = H - padT - padB;
  const lx = (v: number) => (p.xLog ? Math.log(Math.max(v, 1e-9)) : v);
  const X = (v: number) => padL + (lx(v) - lx(p.x0)) / (lx(p.x1) - lx(p.x0) || 1) * pw;
  // Each scale covers what is drawn on it, opened out to round figures.
  const scale = (axis: 0 | 1) => {
    let lo = Infinity, hi = -Infinity;
    for (const s of series) if ((s.axis ?? 0) === axis) for (const [x, y] of s.pts) { if (x < p.x0 || x > p.x1) continue; if (y < lo) lo = y; if (y > hi) hi = y; }
    if (axis === 0 && p.stack) { lo = Math.min(lo, 0); p.stack.xs.forEach((_, k) => { const t = p.stack!.parts.reduce((a, q) => a + (q.vals[k] ?? 0), 0); if (t > hi) hi = t; }); }
    if (series.some((s) => (s.axis ?? 0) === axis && s.kind === 'bars')) lo = Math.min(lo, 0);
    for (const b of p.bands ?? []) if ((b.axis ?? 0) === axis) { lo = Math.min(lo, b.y0); hi = Math.max(hi, b.y1); }
    for (const r of p.rules ?? []) if (r.y != null && (r.axis ?? 0) === axis) { lo = Math.min(lo, r.y); hi = Math.max(hi, r.y); }
    const min = axis ? p.y2Min : p.yMin, max = axis ? p.y2Max : p.yMax;
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi === lo) { hi += Math.abs(hi) * 0.1 || 1; lo -= Math.abs(lo) * 0.1 || 0; }
    const padY = (hi - lo) * 0.06;
    let a = min ?? (lo >= 0 && lo - padY < 0 ? 0 : lo - padY), b = max ?? hi + padY;
    const ticks = niceTicks(a, b, Math.max(2, Math.round(ph / 48)));
    if (min == null && ticks.length && ticks[0] - (ticks[1] - ticks[0] || 0) <= a && a < ticks[0] && a >= 0) a = Math.max(0, ticks[0] - (ticks[1] - ticks[0]));
    if (p.yLog && axis === 0 && a > 0) return { a, b, ticks: [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 50, 75, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500].filter((v) => v >= a && v <= b) };
    return { a, b, ticks: niceTicks(a, b, Math.max(2, Math.round(ph / 48))) };
  };
  const s0 = scale(0), s1 = right ? scale(1) : s0;
  const ylog = !!p.yLog && s0.a > 0;
  const Y = (v: number, axis: 0 | 1 = 0) => { const s = axis ? s1 : s0; if (ylog && !axis) return padT + ph - (Math.log(Math.max(v, s.a)) - Math.log(s.a)) / (Math.log(s.b) - Math.log(s.a) || 1) * ph; return padT + ph - (v - s.a) / (s.b - s.a || 1) * ph; };
  const fmt0 = p.yFmt ?? plain, fmt1 = p.y2Fmt ?? plain;
  const path = (pts: Array<[number, number]>, axis: 0 | 1, step?: boolean) => {
    let d = '', prev: [number, number] | null = null;
    for (const [x, y] of pts) {
      if (x < p.x0 || x > p.x1) { continue; }
      const px = X(x).toFixed(1), py = Y(y, axis).toFixed(1);
      d += prev ? (step ? `H${px}V${py}` : `L${px},${py}`) : `M${px},${py}`;
      prev = [x, y];
    }
    return d;
  };
  const move = (e: PointerEvent) => {
    if (!p.onAt) return;
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width * W;
    const f = Math.max(0, Math.min(1, (px - padL) / pw));
    const xv = p.xLog ? Math.exp(lx(p.x0) + f * (lx(p.x1) - lx(p.x0))) : p.x0 + f * (p.x1 - p.x0);
    if (!p.snap?.length) { p.onAt(xv); return; }
    let best = p.snap[0], bd = Infinity;
    for (const sx of p.snap) { const dd = Math.abs(lx(sx) - lx(xv)); if (dd < bd) { bd = dd; best = sx; } }
    p.onAt(best);
  };
  const at = p.at != null && p.at >= p.x0 && p.at <= p.x1 ? p.at : null;
  const shared = useContext(PinCtx), own = useRef<Pins>({ held: new Map() }), pins = shared ?? own.current;
  const pinKey = `${p.xLog ? 'log' : 'lin'}:${p.x0}:${p.x1}`;
  const press = () => {
    if (at == null || !p.onAt) return;
    if (pins.held.get(pinKey) === at) { pins.held.delete(pinKey); if (pins.last?.key === pinKey) pins.last = undefined; }
    else { pins.held.set(pinKey, at); const onAt = p.onAt, v = at; pins.last = { key: pinKey, restore: () => onAt(v) }; }
    p.onPick?.(at);
  };
  const leave = () => {
    const held = pins.held.get(pinKey);
    if (held != null) { p.onAt?.(held); return; }
    p.onAt?.(null);
    if (pins.last && pins.last.key !== pinKey) pins.last.restore();
  };
  return (
    <div class="sc" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={p.label} style="touch-action:pan-y"
        onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType !== 'touch') leave(); }} onClick={press}>
        <defs>
          <filter id={`${gid}-glow`} filterUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}><feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          {series.map((s, k) => s.stops && s.stops.length > 1
            ? <linearGradient key={`s${k}`} id={`${gid}-s${k}`} gradientUnits="userSpaceOnUse" x1={X(s.stops[0][0])} x2={X(s.stops[s.stops.length - 1][0])} y1="0" y2="0">{s.stops.map(([sx, col], j) => <stop key={j} offset={(X(sx) - X(s.stops![0][0])) / (X(s.stops![s.stops!.length - 1][0]) - X(s.stops![0][0]) || 1)} style={`stop-color:${col}`} />)}</linearGradient>
            : s.area ? <linearGradient key={`a${k}`} id={`${gid}-a${k}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={padT} y2={padT + ph}><stop offset="0" style={`stop-color:${s.color};stop-opacity:${s.area}`} /><stop offset="1" style={`stop-color:${s.color};stop-opacity:0`} /></linearGradient> : null)}
        </defs>
        {/* the ruled plot */}
        {s0.ticks.map((v) => <g key={`y${v}`}><line class="sc-grid" x1={padL} x2={padL + pw} y1={Y(v)} y2={Y(v)} /><line class="sc-tick" x1={padL - 4} x2={padL} y1={Y(v)} y2={Y(v)} /><text class="sc-num" x={padL - 7} y={Y(v) + 3.5} text-anchor="end">{fmt0(v)}</text></g>)}
        {right && s1.ticks.map((v) => <g key={`r${v}`}><line class="sc-tick" x1={padL + pw} x2={padL + pw + 4} y1={Y(v, 1)} y2={Y(v, 1)} /><text class="sc-num" x={padL + pw + 7} y={Y(v, 1) + 3.5}>{fmt1(v)}</text></g>)}
        {/* Whatever ticks a chart is given, a date label near either end is held inside the chart, and one that would print
            over the one before it is left out; every tick mark stays where it belongs (axisLabels.ts, 10 Dec 2026). */}
        {(() => { const ticks = p.xTicks.filter(([x]) => x >= p.x0 && x <= p.x1); const shown = new Map(fitAxisLabels(ticks.map(([x, l]) => ({ x: X(x), text: String(l) })), { min: 0, max: W, charW: 6.4, gap: 6 }).map((l) => [l.i, l])); return ticks.map(([x], k) => { const l = shown.get(k); return <g key={`x${x}`}><line class="sc-tick" x1={X(x)} x2={X(x)} y1={padT + ph} y2={padT + ph + 5} />{l && <text class="sc-num" x={l.x} y={H - 6} text-anchor={l.anchor}>{l.text}</text>}</g>; }); })()}
        <rect class="sc-frame" x={padL} y={padT} width={pw} height={ph} />
        {p.yUnit && <text class="sc-unit" x={padL - 7} y={p.title ? padT - 8 : 10} text-anchor="end">{p.yUnit}</text>}
        {right && p.y2Unit && <text class="sc-unit" x={padL + pw + 7} y={p.title ? padT - 8 : 10}>{p.y2Unit}</text>}
        {(p.marks ?? []).map((m, k) => <g key={`mk${k}`}><rect x={X(m.x0)} width={Math.max(1, X(m.x1) - X(m.x0))} y={padT} height={ph} fill="var(--lc-gold)" opacity="0.09" />{m.label && X(m.x1) - X(m.x0) > 14 && <text class="sc-lab" x={(X(m.x0) + X(m.x1)) / 2} y={padT + ph - 5} text-anchor="middle" style="fill:var(--lc-gold-t);font-weight:600">{m.label}</text>}</g>)}
        {p.mark && <rect class="sc-mark" x={X(p.mark[0])} width={Math.max(2, X(p.mark[1]) - X(p.mark[0]))} y={padT} height={ph} />}
        {(p.bands ?? []).map((b, k) => <g key={`b${k}`}><rect x={padL} width={pw} y={Y(b.y1, b.axis)} height={Math.max(0, Y(b.y0, b.axis) - Y(b.y1, b.axis))} fill={b.color} opacity={b.opacity ?? 0.1} />{b.label && Y(b.y0, b.axis) - Y(b.y1, b.axis) > 13 && <text class="sc-lab sc-bandl" x={b.labelAt === 'left' ? padL + 6 : padL + pw - 6} y={Y(b.y1, b.axis) + 12} text-anchor={b.labelAt === 'left' ? 'start' : 'end'} style={`fill:${asText(b.color)}`}>{b.label}</text>}</g>)}
        {(p.ribbons ?? []).map((r, k) => { const pts = r.pts.filter(([x]) => x >= p.x0 && x <= p.x1); if (pts.length < 2) return null; const d = pts.map(([x, , hi], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(hi, r.axis).toFixed(1)}`).join('') + [...pts].reverse().map(([x, lo]) => `L${X(x).toFixed(1)},${Y(lo, r.axis).toFixed(1)}`).join('') + 'Z'; return <path key={`rb${k}`} d={d} fill={r.color} opacity={r.opacity ?? 0.12} />; })}
        {(p.strip ?? []).map((q, k) => { const a = X(Math.max(p.x0, q.x0)), b = X(Math.min(p.x1, q.x1)); return b - a > 4 ? <g key={`st${k}`}><rect x={a + 1} width={b - a - 2} y={6} height={18} rx="4" fill={q.color} opacity="0.2" /><rect x={a + 1} width={b - a - 2} y={22} height={2} fill={q.color} />{(b - a > q.label.length * 5.6 || (q.short && b - a > q.short.length * 5.6)) && <text class="sc-strip" x={(a + b) / 2} y={18.5} text-anchor="middle" style={`fill:${onBand(q.color)}`}>{b - a > q.label.length * 5.6 ? q.label : q.short}</text>}</g> : null; })}
        {p.stack && p.stack.xs.map((x, k) => {
          let base = 0;
          const bw = Math.max(1.5, X(p.x0 + p.stack!.barW) - X(p.x0));
          return <g key={`s${x}`}>{p.stack!.parts.map((q, j) => { const v = q.vals[k] ?? 0; if (!(v > 0)) return null; const y1 = Y(base + v), y0 = Y(base); base += v; // A bar that reaches past either end of the axes (a week begun before the period) is cut at the axis, never drawn outside it (30 Nov 2026).
            const xa = Math.max(padL, X(x) - bw / 2), xb = Math.min(padL + pw, X(x) + bw / 2); if (xb - xa < 0.5) return null;
            return <rect key={j} x={xa} width={xb - xa} y={y1} height={Math.max(0.5, y0 - y1 - 0.6)} fill={q.color} opacity="0.86" />; })}</g>;
        })}
        {series.map((s, k) => {
          const ax = s.axis ?? 0;
          if (s.kind === 'bars') { const bw = Math.max(1.2, X(p.x0 + (s.barW ?? 1)) - X(p.x0)); return <g key={k}>{s.pts.filter(([x]) => x >= p.x0 && x <= p.x1).map(([x, y]) => <rect key={x} x={Math.max(padL, X(x) - bw / 2)} width={Math.max(0.5, Math.min(padL + pw, X(x) + bw / 2) - Math.max(padL, X(x) - bw / 2))} y={Math.min(Y(y, ax), Y(0, ax))} height={Math.max(0.5, Math.abs(Y(0, ax) - Y(y, ax)))} rx={bw > 5 ? 1.5 : 0} fill={s.colorAt ? s.colorAt(y, x) : s.color} opacity={s.opacity ?? 0.8} />)}</g>; }
          if (s.kind === 'dots') return <g key={k}>{s.pts.filter(([x]) => x >= p.x0 && x <= p.x1).map(([x, y], j) => { const col = s.colorAt ? s.colorAt(y, x) : s.color; return <circle key={j} cx={X(x)} cy={Y(y, ax)} r={s.sizeAt ? s.sizeAt(y, x) : s.width ?? 2.6} fill={s.hollow ? 'var(--bg-2)' : col} stroke={col} stroke-width={s.hollow ? 1.3 : 0} opacity={s.hollow ? 1 : s.opacity ?? 0.9} />; })}</g>;
          const inx = s.pts.filter(([x]) => x >= p.x0 && x <= p.x1);
          if (!inx.length) return null;
          const px = inx.map(([x, y]) => [X(x), Y(y, ax)] as [number, number]);
          const d = s.smooth ? curve(px) : path(s.pts, ax, s.kind === 'step');
          const sw = s.kind === 'raw' ? 0.8 : s.width ?? 1.5;
          const stroke = s.stops ? `url(#${gid}-s${k})` : s.color;
          return <g key={k}>
            {s.area && px.length > 1 && <path d={`${d}L${px[px.length - 1][0].toFixed(1)},${padT + ph}L${px[0][0].toFixed(1)},${padT + ph}Z`} fill={s.stops ? stroke : `url(#${gid}-a${k})`} opacity={s.stops ? s.area : 1} />}
            {s.colorAt && !s.smooth
              ? inx.slice(1).map(([x, y], j) => <line key={j} x1={px[j][0]} y1={px[j][1]} x2={X(x)} y2={Y(y, ax)} stroke={s.colorAt!((y + inx[j][1]) / 2, x)} stroke-width={sw} stroke-linecap="round" />)
              : <path d={d} fill="none" stroke={stroke} stroke-width={sw} stroke-dasharray={s.dash} opacity={s.opacity ?? (s.kind === 'raw' ? 0.45 : 1)} stroke-linejoin="round" stroke-linecap="round" filter={s.glow ? `url(#${gid}-glow)` : undefined} />}
          </g>;
        })}
        {(p.rules ?? []).map((r, k) => r.y != null
          ? <g key={`r${k}`}><line x1={padL} x2={padL + pw} y1={Y(r.y, r.axis)} y2={Y(r.y, r.axis)} stroke={r.color ?? 'var(--ink-2)'} stroke-width="1" stroke-dasharray={r.dash ?? '5 4'} />{r.label && <text class="sc-lab" x={padL + pw - 5} y={Y(r.y, r.axis) - 4} text-anchor="end">{r.label}</text>}</g>
          : r.x != null && r.x >= p.x0 && r.x <= p.x1 ? <g key={`r${k}`}><line class={r.cls} x1={X(r.x)} x2={X(r.x)} y1={padT} y2={padT + ph} stroke={r.color ?? 'var(--ink-2)'} stroke-width="1" stroke-dasharray={r.dash ?? '2 3'}>{r.title && <title>{r.title}</title>}</line>{r.label && <text class="sc-lab" x={X(r.x) + (X(r.x) > padL + pw - 90 ? -4 : 4)} y={padT + 11} text-anchor={X(r.x) > padL + pw - 90 ? 'end' : 'start'}>{r.label}</text>}</g> : null)}
        {/* A title too long for a narrow chart keeps as many of its parts as fit (29 Nov 2026: titles ran off a phone's chart); the first part alone is squeezed if it must be. */}
        {p.title && (() => { const room = pw - (p.yUnit ? 4 : 0) - 4, wide = (t: string) => t.length * 8.4; const parts = p.title!.split(' · '); while (parts.length > 1 && wide(parts.join(' · ')) > room) parts.pop(); let t = parts.join(' · '); if (wide(t) * 0.8 > room && t.includes(', ')) t = t.split(', ')[0];   // squeezed past reading on the smallest iPhones: its first words, whole (the rest is read out)
         
          return <text class="sc-title" x={padL + (p.yUnit ? 4 : 0)} y={padT - 8} {...(wide(t) > room ? { textLength: room, lengthAdjust: 'spacingAndGlyphs' } : {})}><title>{p.title}</title>{t}</text>; })()}
        {(p.notes ?? []).filter((n) => n.x >= p.x0 && n.x <= p.x1).map((n, k) => { const nx = X(n.x), ny = Y(n.y, n.axis), left = nx > padL + pw * 0.6; return <g key={`n${k}`}><circle cx={nx} cy={ny} r="5" fill="none" stroke={n.color ?? 'var(--ink)'} stroke-width="1.5" /><line x1={nx} y1={ny + 6} x2={nx} y2={ny + 22} stroke={n.color ?? 'var(--ink)'} stroke-width="1" /><text class="sc-lab" x={nx + (left ? 4 : -4)} y={ny + 34} text-anchor={left ? 'end' : 'start'} style={`fill:${n.color ?? 'var(--ink)'}`}>{n.text}</text></g>; })}
        {at != null && <line class="sc-cross" x1={X(at)} x2={X(at)} y1={padT} y2={padT + ph} />}
        {at != null && series.filter((s) => s.kind !== 'raw' && s.kind !== 'bars').map((s, k) => { const pt = s.pts.find(([x]) => x === at); return pt ? <circle key={k} cx={X(at)} cy={Y(pt[1], s.axis ?? 0)} r="4" fill="var(--ink)" stroke="var(--bg-2)" stroke-width="1.6" /> : null; })}
      </svg>
    </div>
  );
}

/** A swatch for a legend or a readout: a line in its own dash, a block for bars, a ring for hollow dots. */
export function Key({ color, dash, kind = 'line' }: { color: string; dash?: string; kind?: 'line' | 'block' | 'dot' | 'ring' }) {
  if (kind === 'block') return <i class="sc-key" style={`background:${color}`} />;
  if (kind === 'dot' || kind === 'ring') return <i class="sc-key dot" style={kind === 'dot' ? `background:${color}` : `box-shadow:inset 0 0 0 1.5px ${color}`} />;
  return <svg class="sc-key line" width="20" height="8" aria-hidden="true"><line x1="0" x2="20" y1="4" y2="4" stroke={color} stroke-width="2" stroke-dasharray={dash} /></svg>;
}

export function Legend({ items }: { items: Array<{ name: string; color: string; dash?: string; kind?: 'line' | 'block' | 'dot' | 'ring' }> }) {
  return <div class="sc-legend">{items.map((i) => <span key={i.name}><Key {...i} />{i.name}</span>)}</div>;
}

/**
 * The frame every designed chart sits in: a sentence that leads, the plot with its readout beside it, how to read
 * it, what it says in plain words, the figures as a table that can be downloaded, and the way back up to the
 * question it bears on.
 */
export function ChartShell({ lead, context, tiles, children, readout, legend, how, plain: words, table, question, extra }: {
  lead: ComponentChildren; children: ComponentChildren; readout?: ComponentChildren; legend?: ComponentChildren;
  /** A short grey line above the headline: what is being looked at. */
  context?: ComponentChildren;
  /** Headline figures beneath the plot, each with its own colour. */
  tiles?: Array<{ name: string; value: ComponentChildren; note?: ComponentChildren; color: string; /** The last of an uneven number: it takes the whole row where a phone sets them in twos. */ last?: boolean }>;
  how: ComponentChildren; plain: ComponentChildren;
  table?: { name: string; head: string[]; rows: Array<Array<string | number>> };
  question?: { id: string; ask: string };
  extra?: ComponentChildren;
}) {
  const pins = useRef<Pins>({ held: new Map() });
  return (
    <PinCtx.Provider value={pins.current}>
    <div class="lc">
      <div class="lc-deep">
        {context && <p class="lc-ctx">{context}</p>}
        <p class="lc-lead">{lead}</p>
        <How>{how}</How>
        <div class={`lc-body${readout ? '' : ' wide'}`}>
          <div class="lc-plot">{children}{legend}</div>
          {readout && <aside class="lc-read" aria-live="polite">{readout}<hr /><p class="lc-words"><b>In plain words:</b> {words}</p></aside>}
        </div>
        {!readout && <div class="lc-how"><b>In plain words</b><span>{words}</span></div>}
        {tiles && tiles.length > 0 && <div class="lc-tiles">{tiles.map((t) => <div key={t.name} class={`lc-tile${t.last && tiles.length % 2 ? ' lc-last' : ''}`} style={`border-top-color:${t.color}`}><span>{t.name}</span><b>{t.value}</b>{t.note && <small>{t.note}</small>}</div>)}</div>}
      </div>
      {extra}
      {table && <Figures {...table} />}
      {question && <div class="lc-up"><a class="lb-jump" href={`#/insights/${question.id}`}>What does this mean? {question.ask}</a></div>}
    </div>
    </PinCtx.Provider>
  );
}

/**
 * "How to read this", closed until asked for (Todd, 30 Nov 2026): open, it stood between the page's sentence and its
 * chart, and on an iPhone pushed the chart off the screen on every Lab page.
 */
export function How({ children }: { children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="lc-howto">
      <button class="lnk" aria-expanded={open} onClick={() => setOpen(!open)}>How to read this {open ? '‹' : '›'}</button>
      {open && <div class="lc-how"><span>{children}</span></div>}
    </div>
  );
}

const csvCell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** A chart's figures as a table, folded away until asked for, with a download. */
export function Figures({ name, head, rows }: { name: string; head: string[]; rows: Array<Array<string | number>> }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 24);
  const download = () => void deliver([{ name: safeName(name, 'csv'), data: [head, ...rows].map((r) => r.map((c) => csvCell(String(c))).join(',')).join('\r\n') + '\r\n', mime: 'text/csv' }]);
  return (
    <div class="lc-figs">
      <div class="lc-figs-h">
        <button class="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the figures' : `The figures (${rows.length} row${rows.length === 1 ? '' : 's'})`}</button>
        <button class="btn sm" onClick={download} disabled={!rows.length}>Download the figures</button>
      </div>
      {open && (
        <div class="lc-tw">
          <table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{shown.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
          {rows.length > shown.length && <button class="btn sm" style="margin:8px" onClick={() => setAll(true)}>Show all {rows.length} rows</button>}
        </div>
      )}
    </div>
  );
}

/** A readout's rows: a swatch, a name and its figure. */
export function Kv({ rows }: { rows: Array<{ name: ComponentChildren; value: ComponentChildren; color?: string; dash?: string; kind?: 'line' | 'block' | 'dot' | 'ring' }> }) {
  return <div class="lc-kv">{rows.map((r, k) => <div key={k}><span>{r.color && <Key color={r.color} dash={r.dash} kind={r.kind} />}{r.name}</span><b>{r.value}</b></div>)}</div>;
}

/** The coloured pill at the head of a readout: one word and its colour. */
export function Pill({ color, children }: { color: string; children: ComponentChildren }) {
  return <span class="lc-pill" style={`color:${onWash(color)};background:color-mix(in srgb, ${color} 16%, transparent);border-color:color-mix(in srgb, ${color} 45%, transparent)`}>{children}</span>;
}
