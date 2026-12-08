/**
 * The height chart of the activity and route pages, one design for both (brief of 7 Dec, 2.3; grew from the route
 * page's chart). The ground is filled in the colors of how steep it climbs, level and downhill in the lowest band's
 * color; heights at the low and high points on the left, round distance marks along the bottom, and the route or ride
 * summed up in a line above. A finger on the chart puts the readout in that line's place (distance, height and
 * gradient; on a ride, also its speed, power and heart rate there) and the same place on the map above.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import { THRESHOLDS as T } from '../engine/thresholds';
import { HEIGHT_CHART } from './layout';
import { heightAt, type Climb } from '../engine/route';
import { gradeAt, profileOf, type HeightLine } from '../engine/routeFacts';
import { bandWords, chartBand, chartColours, distanceMarks } from '../engine/heightChart';
import type { Settings } from '../settings';
import { farText } from './MapBlock';

const W = 1000, H = 300;
const MI = 1609.344, FT = 3.28084;

export function HeightChart({ line, lineId, settings, climbs = [], onPoint, readout, showKey = true }: {
  line: HeightLine; /** Names the line, so its drawing is worked out once. */ lineId: string; settings: Settings;
  /** A route's climbs, numbered on the chart. */ climbs?: Climb[];
  /** The distance along under the finger, or none when it lifts. */ onPoint?: (along: number | undefined) => void;
  /** A ride's own readings at a point, for the right of the readout. */ readout?: (along: number) => string | undefined;
  showKey?: boolean;
}) {
  const imperial = settings.units === 'imperial';
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | undefined>();
  const len = Math.max(1, line.length);
  const height = (m: number) => (imperial ? `${Math.round(m * FT).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`);
  // Worked out once per line, look and units, not on every move of a finger.
  const d = useMemo(() => {
    const p = profileOf(line, imperial), N = T.routeChartPoints;
    // Room is kept above the heights for a route's climb numbers.
    const pad = climbs.length ? HEIGHT_CHART.badgeRoom : 0;
    const X = (x: number) => (x / len) * W, Y = (v: number) => pad * H + (1 - (v - p.bottom) / (p.top - p.bottom)) * H * (1 - pad);
    const pts = Array.from({ length: N + 1 }, (_, i) => { const x = (len * i) / N; return { xy: `${X(x).toFixed(1)},${Y(heightAt(line, x)).toFixed(1)}`, x: X(x).toFixed(1), band: chartBand(gradeAt(line, x)) }; });
    // The whole ground in the lowest band's color, and each stretch that climbs more steeply laid over it in its own.
    const runs: Array<{ band: number; from: number; to: number }> = [];
    for (let i = 1; i <= N; i++) {
      const last = runs[runs.length - 1];
      if (last && last.band === pts[i].band) last.to = i;
      else runs.push({ band: pts[i].band, from: i - 1, to: i });
    }
    const shape = (a: number, b: number) => `M${pts[a].x},${H} L${pts.slice(a, b + 1).map((q) => q.xy).join(' L')} L${pts[b].x},${H}Z`;
    const ground = shape(0, N);
    const steeper = runs.filter((r) => r.band > 0).map((r) => ({ band: r.band, d: shape(r.from, r.to) }));
    return { p, X, Y, ground, steeper };
  }, [lineId, settings.theme, imperial, climbs.length]);
  const { p, X, Y, ground, steeper } = d;
  const col = chartColours(settings.theme);
  const headline = climbs.length ? `${climbs.length} ${climbs.length === 1 ? 'climb' : 'climbs'}` : p.words;
  const ticks = distanceMarks(len, imperial), unit = imperial ? MI : 1000;
  const yHi = (Y(p.hi) / H) * 100, yLo = (Y(p.lo) / H) * 100;
  const gradeNow = at != null ? Math.round(gradeAt(line, at)) : 0;
  const right = at != null && readout ? readout(at) : undefined;
  // On a narrower phone the readout's separators are tighter and its right side a little smaller, so both sides fit whole.
  const compact = typeof window !== 'undefined' && window.innerWidth < HEIGHT_CHART.readoutCompactBelowPx;
  const sep = <span class="rp-sep"> · </span>;
  const parts = (bits: Array<string | number>) => bits.flatMap((b, i) => (i ? [sep, b] : [b]));

  const pointAt = (e: PointerEvent) => {
    const r = box.current?.getBoundingClientRect(); if (!r || !r.width) return;
    const x = Math.max(0, Math.min(len, ((e.clientX - r.left) / r.width) * len));
    setAt(x); onPoint?.(x);
  };
  const lift = () => { setAt(undefined); onPoint?.(undefined); };

  return (
    <div class="card rp">
      {at == null
        ? <h3 class="rp-head"><span>{headline} <em>· steepest {Math.round(p.steepest)}% · high point {height(p.hi)}</em></span></h3>
        // While a finger is on the chart, the readout takes the summary line's place (no bubble over the chart).
        : <h3 class={`rp-head rp-read${compact ? ' compact' : ''}`} role="status"><span>{parts([farText(at, imperial), height(heightAt(line, at)), `${gradeNow > 0 ? '+' : gradeNow < 0 ? '−' : ''}${Math.abs(gradeNow)}%`])}</span>{right ? <em>{parts(right.split(' · '))}</em> : null}</h3>}
      <div class="rp-body">
        <div class="rp-y">
          <span style={{ top: `${yHi}%` }}>{height(p.hi)}</span>
          {yLo - yHi > HEIGHT_CHART.labelGapPct ? <span style={{ top: `${yLo}%` }}>{height(p.lo)}</span> : null}
        </div>
        <div class="rp-chart" ref={box} onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); pointAt(e); }} onPointerMove={(e) => { if (at != null) pointAt(e); }} onPointerUp={lift} onPointerCancel={lift}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2={W} y1={Y(p.hi)} y2={Y(p.hi)} class="rp-grid" vector-effect="non-scaling-stroke" />
            <line x1="0" x2={W} y1={Y(p.lo)} y2={Y(p.lo)} class="rp-grid" vector-effect="non-scaling-stroke" />
            <path d={ground} fill={col[0]} />
            {steeper.map((r) => <path d={r.d} fill={col[r.band]} />)}
            {at != null ? <line x1={X(at)} x2={X(at)} y1="0" y2={H} class="rp-at" vector-effect="non-scaling-stroke" /> : null}
          </svg>
          {climbs.map((c, i) => <span class="rc-n" style={{ left: `${(X((c.from + c.to) / 2) / W) * 100}%`, top: `${(Y(heightAt(line, c.to)) / H) * 100}%` }}>{i + 1}</span>)}
          {at != null ? <i class="rp-dot" style={{ left: `${(X(at) / W) * 100}%`, top: `${(Y(heightAt(line, at)) / H) * 100}%` }} /> : null}
          <div class="rp-x">{ticks.map((v, i) => { const pc = Math.min(100, ((v * unit) / len) * 100); return <span class={i === 0 ? 'first' : pc > HEIGHT_CHART.endMarkPct ? 'end' : ''} style={{ left: `${pc}%` }}>{i === ticks.length - 1 && i > 0 ? `${v} ${imperial ? 'mi' : 'km'}` : v}</span>; })}</div>
        </div>
      </div>
      {showKey ? <div class="rp-key">{col.map((c, b) => <span><b style={{ background: c }} />{bandWords(b)}</span>)}</div> : null}
    </div>
  );
}
