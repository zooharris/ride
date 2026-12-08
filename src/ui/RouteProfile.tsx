/**
 * A route's height chart (7 Dec, approved board "Route page proposal"): heights on the left, distance along the
 * bottom, the line coloured by steepness as on the climbs page, and the route summed up in a line above it. A finger
 * on the chart shows the distance, height and gradient there, and the same place on the map.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import { THRESHOLDS as T } from '../engine/thresholds';
import { ROUTE_CHART } from './layout';
import { bandColoursFor, bandOf, CLIMB } from '../engine/climb';
import { heightAt, type Climb, type Route } from '../engine/route';
import { gradeAt, profileOf } from '../engine/routeFacts';
import type { Settings } from '../settings';
import { farText } from './MapBlock';

const W = 1000, H = 300;
const MI = 1609.344, FT = 3.28084;

/** Distance marks along the bottom: a round step that gives no more than five. */
function marks(len: number, imperial: boolean): number[] {
  const unit = imperial ? MI : 1000, whole = len / unit;
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => whole / s <= T.routeChartTicksMax) ?? 200;
  const out: number[] = [];
  for (let v = 0; v <= whole + 1e-6; v += step) out.push(Math.round(v * 10) / 10);
  return out;
}

export function RouteProfile({ route, climbs, settings, onPoint }: { route: Route; climbs: Climb[]; settings: Settings; /** The distance along the route under the finger, or none when it lifts. */ onPoint?: (along: number | undefined) => void }) {
  const imperial = settings.units === 'imperial';
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | undefined>();
  if (!route.hasEle) return <div class="card rp"><h3>No heights in this route's file</h3><p class="mute">Its climbs and steepness are not known.</p></div>;

  const len = Math.max(1, route.length), col = bandColoursFor(settings.theme);
  const height = (m: number) => (imperial ? `${Math.round(m * FT).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`);
  // Worked out once per route and look, not on every move of a finger.
  const d = useMemo(() => {
    const p = profileOf(route), N = T.routeChartPoints;
    // Room is kept above the highest point for the climbs' numbers.
    const pad = climbs.length ? ROUTE_CHART.badgeRoom : 0;
    const X = (x: number) => (x / len) * W, Y = (v: number) => pad * H + (1 - (v - p.bottom) / (p.top - p.bottom)) * H * (1 - pad);
    // Climbing in the colours of the climbs page; level and downhill in its colour for not climbing.
    const pts = Array.from({ length: N + 1 }, (_, i) => { const x = (len * i) / N, g = gradeAt(route, x); return { xy: `${X(x).toFixed(1)},${Y(heightAt(route, x)).toFixed(1)}`, band: g < CLIMB.bands[0] ? -1 : bandOf(g) }; });
    const runs: Array<{ band: number; pts: string[] }> = [];
    for (let i = 1; i <= N; i++) {
      const last = runs[runs.length - 1];
      if (last && last.band === pts[i].band) last.pts.push(pts[i].xy);
      else runs.push({ band: pts[i].band, pts: [pts[i - 1].xy, pts[i].xy] });
    }
    const area = `M0,${H} L${pts.map((q) => q.xy).join(' L')} L${W},${H}Z`;
    const used = [...new Set(runs.map((r) => r.band))].sort((x, y) => x - y);
    return { p, X, Y, runs, area, used };
  }, [route.id, settings.theme, climbs.length]);
  const { p, X, Y, runs, area, used } = d;
  const paint = (b: number) => (b < 0 ? col.down : col.bands[b]);
  const keyWords = (b: number) => (b < 0 ? `under ${CLIMB.bands[0]}%` : b < CLIMB.bands.length ? `${CLIMB.bands[b - 1]}–${CLIMB.bands[b]}%` : `${CLIMB.bands[b - 1]}%+`);
  const ticks = marks(len, imperial), unit = imperial ? MI : 1000;
  const yHi = (Y(p.hi) / H) * 100, yLo = (Y(p.lo) / H) * 100;
  const headline = climbs.length ? `${climbs.length} ${climbs.length === 1 ? 'climb' : 'climbs'}` : p.words;
  const gradeNow = at != null ? Math.round(gradeAt(route, at)) : 0;
  const xNow = at != null ? (X(at) / W) * 100 : 0;

  const pointAt = (e: PointerEvent) => {
    const r = box.current?.getBoundingClientRect(); if (!r || !r.width) return;
    const d = Math.max(0, Math.min(len, ((e.clientX - r.left) / r.width) * len));
    setAt(d); onPoint?.(d);
  };
  const lift = () => { setAt(undefined); onPoint?.(undefined); };

  return (
    <div class="card rp">
      <h3>{headline} <em>· steepest {Math.round(p.steepest)}% · high point {height(p.hi)}</em></h3>
      <div class="rp-body">
        <div class="rp-y">
          <span style={{ top: `${yHi}%` }}>{height(p.hi)}</span>
          {yLo - yHi > ROUTE_CHART.labelGapPct ? <span style={{ top: `${yLo}%` }}>{height(p.lo)}</span> : null}
        </div>
        <div class="rp-chart" ref={box} onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pointAt(e); }} onPointerMove={(e) => { if (at != null) pointAt(e); }} onPointerUp={lift} onPointerCancel={lift}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2={W} y1={Y(p.hi)} y2={Y(p.hi)} class="rp-grid" vector-effect="non-scaling-stroke" />
            <line x1="0" x2={W} y1={Y(p.lo)} y2={Y(p.lo)} class="rp-grid" vector-effect="non-scaling-stroke" />
            <path d={area} class="rp-area" />
            {runs.map((r) => <polyline points={r.pts.join(' ')} fill="none" stroke={paint(r.band)} class="rp-line" vector-effect="non-scaling-stroke" />)}
            {at != null ? <line x1={X(at)} x2={X(at)} y1="0" y2={H} class="rp-at" vector-effect="non-scaling-stroke" /> : null}
          </svg>
          {climbs.map((c, i) => <span class="rc-n" style={{ left: `${(X((c.from + c.to) / 2) / W) * 100}%`, top: `${(Y(heightAt(route, c.to)) / H) * 100}%` }}>{i + 1}</span>)}
          {at != null ? <i class="rp-dot" style={{ left: `${(X(at) / W) * 100}%`, top: `${(Y(heightAt(route, at)) / H) * 100}%` }} /> : null}
          {at != null ? (
            // Its anchor slides along it with the finger, so it never leaves the chart at either end.
            <b class="rp-read" style={{ left: `${xNow}%`, transform: `translate(-${xNow}%, -100%)` }}>
              {farText(at, imperial)} · {height(heightAt(route, at))} · {gradeNow > 0 ? '+' : gradeNow < 0 ? '−' : ''}{Math.abs(gradeNow)}%
            </b>
          ) : null}
          <div class="rp-x">{ticks.map((v, i) => { const pc = Math.min(100, ((v * unit) / len) * 100); return <span class={i === 0 ? 'first' : pc > 96 ? 'end' : ''} style={{ left: `${pc}%` }}>{i === ticks.length - 1 && i > 0 ? `${v} ${imperial ? 'mi' : 'km'}` : v}</span>; })}</div>
        </div>
      </div>
      <div class="rp-key">{used.map((b) => <span><b style={{ background: paint(b) }} />{keyWords(b)}</span>)}</div>
    </div>
  );
}
