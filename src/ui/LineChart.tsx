import { FORM_ZONES, type FormZone } from '../engine/formZones';
import { fixedNumbers } from '../engine/metrics';
import { SOURCE_MARK } from '../engine/sourceMarks';
import { useRef, useState } from 'preact/hooks';
import { useWidth } from './useWidth';
import { fitAxisLabels } from './axisLabels';
import { clearSpot, wordsBox, type Box, type Seg } from './refLabel';
import { asText } from './textColor';

/**
 * A series; null leaves a gap (a projection that starts where the history ends, say).
 * `scale: 'own'` draws it on its own scale, fitted to the chart's height and kept out of
 * the shared axis, ticks and bands (a line in other units, read through the readout);
 * `ownFloor` pins the bottom of that scale (0 for sleep, so a steady night does not fill
 * the chart). `kind: 'bars'` draws a bar per day from the bottom of the plot, on its own
 * scale; bars from index `projectedFrom` on are dotted outlines (planned, not done).
 * `unit` and `format` shape its number in the readout; series sharing a `group` show
 * once there (the history and its projection meet at today).
 */
export interface ChartSeries {
  name: string; color: string; values: Array<number | null>; dash?: string; width?: number; explain?: string; dots?: boolean;
  scale?: 'shared' | 'own'; ownFloor?: number; kind?: 'line' | 'bars'; projectedFrom?: number;
  /** Own-scale series: the range is at least this wide, centred on the values (weight: a stable rider is a gentle line, not a jagged one). */
  ownMinSpan?: number;
  unit?: string; format?: (v: number) => string; group?: string; connectGaps?: boolean; opacity?: number; hideInLegend?: boolean;
  /** Own-scale series with the same key share one scale (a metric's daily dots and its 7-day line). */
  scaleKey?: string;
  /** Own-scale series: a fixed scale instead of one fitted to the values (readiness, 0 to 100). */
  ownRange?: [number, number];
  /** Bands shaded on this series' own scale (readiness's Ready / Ease off / Keep it easy / Rest). */
  ownBands?: ChartBand[];
}
/**
 * `quiet` (15 Dec 2026): a thin dotted upright line with no words on the chart, its `label` said on hover and to a screen
 * reader: where a reading's source changed, as Today's lines mark it. `index` may fall between two days.
 */
export interface ChartMarker { index: number; label: string; color?: string; quiet?: boolean }
/** `clear`: the words stand only where no line and no other label is (ui/refLabel); with no such place on the chart, they go under it with the names of the lines. */
export interface ChartRefLine { value: number; label: string; color?: string; clear?: boolean }
export interface ChartBand { from: number; to: number; label: string; color: string; explain?: string }

/**
 * A labelled line chart over evenly spaced x positions (dates, usually), with
 * axis ticks, a y-axis title, reference lines, vertical markers and a hover
 * readout naming every series. Small on purpose: everything in the app that
 * draws a line over time uses it so the charts read the same way.
 */
export function LineChart({ series, xLabels, xTick, yTitle, refLines = [], markers = [], bands = [], height = 170, readout, suffix, fmtX, yMin, yMax, onPick, pickLabel, onHover }: {
  series: ChartSeries[];
  xLabels: string[];                 // one per x position (dates as YYYY-MM-DD)
  xTick?: (label: string, i: number) => string | null;   // what to print under the axis; null for nothing
  yTitle: string;
  refLines?: ChartRefLine[];
  markers?: ChartMarker[];
  bands?: ChartBand[];           // shaded horizontal bands with a label at the right edge
  height?: number;
  readout?: (i: number) => string;   // the hover text; defaults to every series' value with its unit
  suffix?: (i: number) => string;    // appended to the default readout (the day's session, say)
  fmtX?: (label: string) => string;  // how the default readout names the day
  yMin?: number;
  yMax?: number;
  /** A point that stands for something (a ride, a week, a test) opens it: a click, or a second tap on a touch screen. */
  onPick?: (i: number) => void;
  /** The words for what a pick opens, shown in the reading ("open the ride"). */
  pickLabel?: (i: number) => string | null;
  /** Told the point under the pointer (null when it leaves), for a reading shown outside the chart. */
  onHover?: (i: number | null) => void;
}) {
  const [hover, setHover0] = useState<number | null>(null);
  const setHover = (v: number | null) => { setHover0(v); onHover?.(v); };
  const touched = useRef(0);   // a click that follows a tap is the tap's, not a pick
  const [box, W] = useWidth(480);
  const n = xLabels.length;
  if (n < 2) return <div class="empty small">Not enough data to draw.</div>;
  const H = height, padR = 10, padT = 12, padB = 22;
  let padL = 40;
  const shared = series.filter((s) => (s.scale ?? 'shared') === 'shared' && s.kind !== 'bars');
  const all = shared.flatMap((s) => s.values.filter((v): v is number => v != null)).concat(refLines.map((r) => r.value));
  if (!all.length) all.push(0, 1);
  const lo0 = yMin ?? Math.min(0, ...all);
  const hi00 = yMax ?? Math.max(...all);
  // Room below the lowest value too, so a line never runs along the bottom edge under a label.
  const lo = yMin ?? (lo0 < 0 ? lo0 - (hi00 - lo0) * 0.08 : lo0);
  const hi0 = yMax ?? Math.max(...all);
  const hi = hi0 === lo ? lo + 1 : hi0 + (hi0 - lo) * 0.08;
  const x = (i: number) => padL + (i / (n - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  // A series on its own scale: its own range over the values it has, 8% headroom each way.
  const yOf = (s: ChartSeries): ((v: number) => number) => {
    if ((s.scale ?? 'shared') === 'shared' && s.kind !== 'bars') return y;
    const vs = (s.scaleKey ? series.filter((o) => o.scaleKey === s.scaleKey) : [s]).flatMap((o) => o.values.filter((v): v is number => v != null));
    if (s.kind === 'bars') { const mx = Math.max(1, ...vs); const base = H - padB, top = (H - padT - padB) * 0.35; return (v: number) => base - (v / mx) * top; }
    if (s.ownRange) { const [a, b] = s.ownRange; return (v: number) => padT + (1 - (v - a) / (b - a)) * (H - padT - padB); }
    let a = s.ownFloor ?? Math.min(...vs), b = Math.max(...vs);
    if (!isFinite(a) || !isFinite(b)) { a = 0; b = 1; }
    if (b === a) { a -= 1; b += 1; }
    if (s.ownMinSpan && b - a < s.ownMinSpan) { const mid = (a + b) / 2; a = mid - s.ownMinSpan / 2; b = mid + s.ownMinSpan / 2; }
    const pad = (b - a) * 0.08; a = s.ownFloor ?? a - pad; b += pad;
    return (v: number) => padT + (1 - (v - a) / (b - a)) * (H - padT - padB);
  };
  const path = (vals: Array<number | null>, yy = y, connect = false) => { let pen = false; return vals.map((v, i) => { if (v == null) { if (!connect) pen = false; return ''; } const c = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${yy(v).toFixed(1)}`; pen = true; return c; }).join(' '); };
  const barW = Math.max(1.5, Math.min(5, ((W - padL - padR) / Math.max(1, n - 1)) * 0.7));
  // y ticks: 4 round steps (2 on a short chart, so the labels never sit on each other)
  const step = niceStep((hi - lo) / (H < 100 ? 2 : 4));
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 1000) / 1000);
  padL = Math.max(40, 24 + Math.max(...ticks.map((t) => fmtStep(t, step).length)) * 6);
  const xTicks0 = xLabels.map((l, i) => [i, xTick ? xTick(l, i) : (i % Math.ceil(n / 6) === 0 ? l : null)] as const).filter(([, t]) => t != null);
  // Drop tick labels that would sit on top of the one before (or the last one), whatever the caller asked for.
  const xTicks: typeof xTicks0 = [];
  for (const t of xTicks0) { const prev = xTicks[xTicks.length - 1]; if (prev && x(t[0]) - x(prev[0]) < 46) { if (t[0] === n - 1) xTicks[xTicks.length - 1] = t; continue; } xTicks.push(t); }
  const h = hover;
  const markerWords = (m: ChartMarker) => { const far = x(m.index) + 6 + m.label.length * 6 > x(Math.max(1, n - 1)); return { x: x(m.index) + (far ? -3 : 3), y: padT + 2, anchor: far ? 'end' as const : 'start' as const }; };
  // Where a reference line's words go when they must stand clear: undefined when the chart has no room for them.
  const clearAt = (r: ChartRefLine) => {
    const lines: Seg[] = [], boxes: Box[] = [];
    for (const s of series) {
      if (s.kind === 'bars') continue;
      const yy = yOf(s);
      let prev: [number, number] | undefined;
      s.values.forEach((v, i) => { if (v == null) { if (!s.connectGaps) prev = undefined; return; } const p: [number, number] = [x(i), yy(v)]; lines.push([...(prev ?? p), ...p]); prev = p; });
    }
    for (const m of markers) { lines.push([x(m.index), padT, x(m.index), H - padB]); if (!m.quiet) { const w = markerWords(m); boxes.push(wordsBox(m.label, w.x, w.y, w.anchor)); } }
    for (const o of refLines) lines.push([padL, y(o.value), W - padR, y(o.value)]);
    for (const b of bands) { const top = y(Math.min(hi, b.to)), bot = y(Math.max(lo, b.from)); if (bot - top > 11) boxes.push(wordsBox(b.label, W - padR - 3, bot - 3, 'end')); }
    const plot = { left: padL, right: W - padR, top: 0, bottom: H - padB };
    // Clear of the faint lines across the chart too, where there is such a place.
    const grid = ticks.map((t): Seg => [padL, y(t), W - padR, y(t)]);
    return clearSpot(r.label, y(r.value), plot, [...lines, ...grid], boxes) ?? clearSpot(r.label, y(r.value), plot, lines, boxes);
  };
  const refs = refLines.map((r) => ({ r, at: r.clear ? clearAt(r) : undefined }));
  const under = refs.filter(({ r, at }) => r.clear && !at).map(({ r }) => r);
  return (
    <div class="chart" style="position:relative" ref={box}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={[yTitle, ...markers.filter((m) => m.quiet).map((m) => m.label)].filter(Boolean).join('; ')}
        style={`display:block;width:100%;touch-action:pan-y${onPick ? ';cursor:pointer' : ''}`}
        onPointerMove={(e) => { if (e.pointerType !== 'mouse') return; const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; const i = Math.round(((px - padL) / (W - padL - padR)) * (n - 1)); setHover(Math.max(0, Math.min(n - 1, i))); }}
        onPointerDown={(e) => { if (e.pointerType === 'mouse') return; touched.current = Date.now(); const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; const i = Math.max(0, Math.min(n - 1, Math.round(((px - padL) / (W - padL - padR)) * (n - 1)))); if (onPick && hover === i && (!pickLabel || pickLabel(i))) onPick(i); else setHover(i); }}
        onClick={(e) => { if (!onPick || Date.now() - touched.current < 800) return; const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; const i = Math.max(0, Math.min(n - 1, Math.round(((px - padL) / (W - padL - padR)) * (n - 1)))); if (!pickLabel || pickLabel(i)) onPick(i); }}
        onMouseLeave={() => setHover(null)}>
        {bands.map((b) => { const top = y(Math.min(hi, b.to)), bot = y(Math.max(lo, b.from)); if (bot <= top) return null; return <g key={b.label}><rect x={padL} y={top} width={W - padL - padR} height={bot - top} fill={b.color} fill-opacity="0.09"><title>{b.explain ?? b.label}</title></rect></g>; })}
        {series.filter((s) => s.ownBands?.length).slice(0, 1).flatMap((s) => { const yy = yOf(s); return s.ownBands!.map((b) => { const top = yy(b.to), bot = yy(b.from); if (bot <= top) return null; return <g key={`own-${b.label}`}><rect x={padL} y={top} width={W - padL - padR} height={bot - top} fill={b.color} fill-opacity="0.08"><title>{b.explain ?? b.label}</title></rect></g>; }); })}
        {ticks.map((t) => <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--grid)" stroke-dasharray="2 4" /><text x={padL - 5} y={y(t) + 3} fill="var(--ink-3)" font-size="10" text-anchor="end">{fmtStep(t, step)}</text></g>)}
        {fitAxisLabels(xTicks.map(([i, t]) => ({ x: x(i), text: String(t), anchor: i === 0 ? 'start' as const : i === n - 1 ? 'end' as const : 'middle' as const })), { min: 0, max: W, charW: 6.2 }).map((l) => <text key={xTicks[l.i][0]} x={l.x} y={H - 6} fill="var(--ink-3)" font-size="10" text-anchor={l.anchor}>{l.text}</text>)}
        <text transform={`translate(9 ${(H - padB) / 2 + padT}) rotate(-90)`} fill="var(--ink-3)" font-size="10" text-anchor="middle">{yTitle}</text>
        {refs.map(({ r, at }) => <g key={r.label}><line x1={padL} x2={W - padR} y1={y(r.value)} y2={y(r.value)} stroke={r.color ?? 'var(--accent)'} stroke-dasharray="4 4" />{(at || !r.clear) && <text x={at?.x ?? W - padR - 2} y={at?.y ?? (y(r.value) < padT + 12 ? y(r.value) + 11 : y(r.value) - 3)} fill={asText(r.color ?? 'var(--accent)')} font-size="10" text-anchor="end">{r.label}</text>}</g>)}
        {markers.filter((m) => m.quiet).map((m) => <line key={m.label} class="lv-source" x1={x(m.index)} x2={x(m.index)} y1={padT} y2={H - padB} stroke={SOURCE_MARK.stroke} stroke-width={SOURCE_MARK.width} stroke-dasharray={SOURCE_MARK.dash}><title>{m.label}</title></line>)}
        {markers.filter((m) => !m.quiet).map((m) => <g key={m.label}><line x1={x(m.index)} x2={x(m.index)} y1={padT} y2={H - padB} stroke={m.color ?? 'var(--line-2)'} stroke-dasharray="2 3" />{(() => { const w = markerWords(m); return <text x={w.x} y={w.y} text-anchor={w.anchor} fill={m.color ?? 'var(--ink-3)'} font-size="10">{m.label}</text>; })()}</g>)}
        {series.map((s) => { const yy = yOf(s); return s.kind === 'bars'
          ? <g key={s.name}>{s.values.map((v, i) => { if (v == null || v <= 0) return null; const top = yy(v), proj = s.projectedFrom != null && i >= s.projectedFrom; return <rect key={i} x={x(i) - barW / 2} y={top} width={barW} height={Math.max(0.5, H - padB - top)} rx="1" fill={proj ? 'none' : s.color} fill-opacity={proj ? undefined : 0.16} stroke={proj ? s.color : undefined} stroke-opacity={proj ? 0.4 : undefined} stroke-dasharray={proj ? '2 2' : undefined} />; })}</g>
          : s.dots
          ? <g key={s.name}>{s.values.map((v, i) => v == null ? null : <circle key={i} cx={x(i)} cy={yy(v)} r="2.2" fill={s.color} fill-opacity={s.opacity ?? 0.55} />)}</g>
          : <path key={s.name} d={path(s.values, yy, s.connectGaps)} fill="none" stroke={s.color} stroke-width={s.width ?? 1.8} stroke-dasharray={s.dash} stroke-opacity={s.opacity} />; })}
        {/* The bands' names, over the lines and not under them (24 Dec 2026: the lines struck "Fresh" and "Building" through). */}
        {[...bands.map((b) => ({ b, top: y(Math.min(hi, b.to)), bot: y(Math.max(lo, b.from)) })), ...series.filter((s) => s.ownBands?.length).slice(0, 1).flatMap((s) => { const yy = yOf(s); return s.ownBands!.map((b) => ({ b, top: yy(b.to), bot: yy(b.from) })); })]
          .filter(({ top, bot }) => bot - top > 11).map(({ b, bot }) => <text key={`name-${b.label}`} class="band-name" x={W - padR - 3} y={bot - 3} fill={asText(b.color)} font-size="10" text-anchor="end" stroke="var(--bg-2)" stroke-width="3" paint-order="stroke" stroke-linejoin="round" style="pointer-events:none">{b.label}</text>)}
        {h != null && <line x1={x(h)} x2={x(h)} y1={padT} y2={H - padB} stroke="var(--accent)" />}
        {h != null && series.map((s) => s.values[h] == null || s.kind === 'bars' ? null : <circle key={s.name} cx={x(h)} cy={yOf(s)(s.values[h] as number)} r="3" fill={s.color} />)}
      </svg>
      {(under.length > 0 || series.some((s) => !s.hideInLegend)) && <div class="row wrap faint small chart-legend" style="gap:4px 14px;margin-top:4px">
        {series.filter((s) => !s.hideInLegend).map((s) => <span key={s.name} title={s.explain}>{s.kind === 'bars'
          ? <span style={`display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color};opacity:.35;vertical-align:middle;margin-right:5px`} />
          : s.dots
          ? <span style={`color:${s.color}`}>•</span>
          : <svg width="22" height="8" style="display:inline-block;vertical-align:middle;margin-right:5px" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke={s.color} stroke-width={Math.max(1.6, s.width ?? 1.8)} stroke-dasharray={s.dash} /></svg>}{s.name}</span>)}
        {under.map((r) => <span key={r.label}><svg width="22" height="8" style="display:inline-block;vertical-align:middle;margin-right:5px" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke={r.color ?? 'var(--accent)'} stroke-width="1.6" stroke-dasharray="4 4" /></svg>{r.label}</span>)}
      </div>}
      {h != null && (
        <div class="panel small" style="position:absolute;top:6px;right:6px;padding:6px 10px;pointer-events:none;max-width:70%">
          {readout ? readout(h) : <><b>{fmtX ? fmtX(xLabels[h]) : xLabels[h]}</b>{readoutParts(series, h).map((t) => ` · ${t}`)}{suffix ? suffix(h) : ''}</>}
          {onPick && pickLabel?.(h) && <span class="faint"> · {pickLabel(h)} ›</span>}
        </div>
      )}
    </div>
  );
}

/** Every series' value at one position, named and with its unit; a group (history and its projection) shows once. */
export function readoutParts(series: ChartSeries[], i: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of series) {
    const v = s.values[i];
    if (v == null) continue;
    const key = s.group ?? s.name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`${s.group ?? s.name} ${s.format ? s.format(v) : fmtTick(v)}${s.unit ? ` ${s.unit}` : ''}`);
  }
  return out;
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
}
function fmtTick(v: number): string { return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(0) : (Math.round(v * 10) / 10).toString(); }

/** The bands behind form, by the app's own names for them (engine/formZones). */
export const formBands = (): ChartBand[] => { const name = (id: FormZone) => FORM_ZONES.find((z) => z.id === id)!.name; const { bottom, much, building, fresh, top } = fixedNumbers().form; return [
  { from: fresh, to: top, label: name('fresh'), color: 'var(--good)', explain: `${name('fresh')} is form from +${fresh} to +${top}. This is where to be on the day of an event. Staying here for long means that your fitness is falling.` },
  { from: building, to: fresh, label: name('balanced'), color: 'var(--ink-3)', explain: `${name('balanced')} is form from −${-building} to +${fresh}. Recovery weeks and easy stretches of training fall here.` },
  { from: much, to: building, label: name('building'), color: 'var(--info)', explain: `${name('building')} is form between −${-much} and −${-building}. Fitness rises only while fatigue is above it, so this is where training makes you fitter.` },
  { from: bottom, to: much, label: name('much'), color: 'var(--bad)', explain: `${name('much')} is form of −${-much} or lower. You are doing more than you can absorb. A few days here at the end of a hard block do no harm, but an easier week is due.` },
]; };

/** A tick label with as many decimals as the step needs (0.05 steps show two). */
function fmtStep(v: number, step: number): string { const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2; return v.toFixed(d); }
