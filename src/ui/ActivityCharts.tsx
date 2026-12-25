import { useMemo, useRef, useState } from 'preact/hooks';
import { breathRatePlateau, brShown } from '../engine/breathThresholds';
import { useWidth } from './useWidth';
import { clearSpots, type Seg } from './refLabel';
import type { StreamSet } from '../data/db';
import { stepAt, stepReadout, type Analysis } from '../engine/analysis';
import type { Profile, SessionKind } from '../engine/types';
import { ZONE_VAR } from './Profile';
import { footHrZones, footLthr, HR_ZONES, powerZone, rideHrZones, ridePowerZones, zoneAt, type Zone } from '../engine/zones';
import { clock } from '../engine/workout';
import { fahrenheit, miles } from '../engine/units';
import { ActivityLarge, type LargeExtras } from './ActivityLarge';
import { createPortal } from 'preact/compat';

/** One evenly spaced sample of the recording, so every chart and the map share an index. */
export interface Sample { t: number; d: number; watts?: number; hr?: number; cad?: number; speed?: number; alt?: number; temp?: number; lat?: number; lng?: number; ve?: number; br?: number; tv?: number }

/** Whether a recording has anything these charts draw for its kind: the same measures as the panels below. */
export function anyChart(samples: Sample[], kind: SessionKind): boolean {
  const ride = kind === 'ride', foot = kind === 'walk' || kind === 'run' || kind === 'other';
  return samples.some((s) => s.hr != null || s.temp != null || (ride && (s.watts != null || s.ve != null || s.cad != null)) || ((ride || foot) && (s.speed != null || s.alt != null)));
}

export function resample(s: StreamSet, points = 600): Sample[] {
  const n = s.time.length;
  if (n < 2) return [];
  const span = s.time[n - 1] || 1;
  const bucket = Math.max(1, span / points);
  const out: Sample[] = [];
  const acc = { watts: [0, 0], hr: [0, 0], cad: [0, 0], speed: [0, 0], alt: [0, 0], temp: [0, 0], ve: [0, 0], br: [0, 0], tv: [0, 0] } as Record<string, [number, number]>;
  // Breathing (Step 3): ventilation as a 30-second average, as the ride screen shows it.
  const ve30 = s.ve ? trailingMean(s.time, s.ve, 30) : undefined;
  const addTo = (k: string, v: number | undefined) => { if (typeof v === 'number' && !Number.isNaN(v)) { acc[k][0] += v; acc[k][1]++; } };
  let b = 0, lastI = 0;
  const flush = (i: number) => {
    const mean = (k: string) => (acc[k][1] ? acc[k][0] / acc[k][1] : undefined);
    out.push({ t: s.time[i], d: s.distance?.[i] ?? 0, watts: mean('watts'), hr: mean('hr'), cad: mean('cad'), speed: mean('speed'), alt: mean('alt'), temp: mean('temp'), lat: s.lat?.[i], lng: s.lng?.[i], ve: mean('ve'), br: mean('br'), tv: mean('tv') });
    for (const k of Object.keys(acc)) acc[k] = [0, 0];
  };
  for (let i = 0; i < n; i++) {
    const k = Math.floor(s.time[i] / bucket);
    if (k !== b) { flush(lastI); b = k; }
    addTo('watts', s.watts?.[i]); addTo('hr', s.heartrate?.[i]); addTo('cad', s.cadence?.[i]); addTo('speed', s.velocity?.[i]); addTo('alt', s.altitude?.[i]); addTo('temp', s.temp?.[i]); addTo('ve', ve30?.[i]); addTo('br', s.br?.[i]); addTo('tv', s.tv?.[i]);
    lastI = i;
  }
  flush(lastI);
  return out;
}

/** The breathing chart's note when the strap froze (2E): "Breathing stopped at 0:24 · the strap's link to the Garmin dropped". */
export function breathStopNote(at: number, garmin: boolean): string {
  return `Breathing stopped at ${clock(Math.round(at))} · the sensor's link${garmin ? ' to the bike computer' : ''} dropped`;
}

/** A trailing mean over `seconds`, skipping gaps (NaN or absent); NaN where the window has nothing. */
export function trailingMean(time: number[], v: number[], seconds: number): number[] {
  const out: number[] = new Array(v.length);
  let sum = 0, n = 0, lo = 0;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (x != null && isFinite(x)) { sum += x; n++; }
    while (time[lo] <= time[i] - seconds) { const y = v[lo]; if (y != null && isFinite(y)) { sum -= y; n--; } lo++; }
    out[i] = n ? sum / n : NaN;
  }
  return out;
}

type Axis = 'time' | 'distance';
/** Whether the last tenth of a line runs above a value, by its average there. */
export function endsAbove(values: number[], v: number): boolean {
  const last = values.slice(-Math.max(1, Math.round(values.length / 10)));
  return last.reduce((a, b) => a + b, 0) / last.length > v;
}

export type PanelDef = { key: string; title: string; unit: string; color: string; get: (p: Sample) => number | undefined; area?: boolean; explain: string; refs?: Array<{ v: number; label: string }>;
  /** A second line on its own axis (breathing rate on the breathing chart). */
  second?: { get: (p: Sample) => number | undefined; color: string; unit: string };
  /** The readout's words for this chart, when not just its value. */
  readout?: (p: Sample) => string | undefined;
  /** A short line beside the title (where a breathing strap's link dropped). */
  note?: string };

/**
 * The recording as stacked charts that share one cursor: power, heart rate,
 * cadence, speed and elevation against time or distance, with labelled axes
 * and a readout of every value under the cursor. The same cursor index drives
 * the route map, so the parent owns it.
 */
export function ActivityCharts({ samples, targets, profile, hover, onHover, kind = 'ride', indoor = false, hasMap = false, breathStop, name = 'This activity', extras }: { /** The page shows the ride's route on a map above the charts. */ hasMap?: boolean; /** The activity's name, for the head of a chart opened large. */ name?: string; /** What the chart opened large adds (22 Nov 2026). */ extras?: LargeExtras; samples: Sample[]; targets?: { watts?: Analysis; hr?: Analysis }; profile: Profile; hover: number | null; onHover: (i: number | null) => void; kind?: SessionKind; indoor?: boolean;
  /** Where the breathing strap froze (2E): the second, and whether the link was to a Garmin. */
  breathStop?: { at: number; garmin: boolean } }) {
  const ride = kind === 'ride';
  const onFoot = kind === 'walk' || kind === 'run' || kind === 'other';
  const run = kind === 'run';
  // By distance suits a ride on the road; walks (often on a treadmill), strength, mobility and indoor rides read by time.
  const timeFirst = kind === 'walk' || kind === 'strength' || kind === 'mobility' || (ride && indoor);
  const [axis, setAxis] = useState<Axis>(() => (!timeFirst && samples.some((s) => s.d > 0) ? 'distance' : 'time'));
  // A chart opened large (13 Nov 2026): the measure clicked, with the recording's other measures to lay over it.
  const [large, setLarge] = useState<string | null>(null);
  // A click places the cursor (13 Nov 2026): it stays there when the mouse leaves, so the map and the other charts
  // keep showing that moment. Only the open-large button opens a chart large.
  const pinned = useRef<number | null>(null);
  const hoverRef = useRef<number | null>(hover);
  hoverRef.current = hover;
  const imperial = miles(profile);
  const degF = fahrenheit(profile);
  const hasDist = samples.some((s) => s.d > 0);
  const xOf = (p: Sample) => (axis === 'distance' && hasDist ? p.d : p.t);
  const xMax = Math.max(1, ...samples.map(xOf));
  const fmtX = (v: number) => (axis === 'distance' && hasDist ? `${(imperial ? v / 1609.344 : v / 1000).toFixed(1)} ${imperial ? 'mi' : 'km'}` : clock(Math.round(v)));
  const h = hover != null ? samples[hover] : null;
  // The planned step under the cursor, against what was ridden in it: power when the chart has it, else heart rate.
  const planLine = (() => {
    if (!h || !targets) return undefined;
    const pw = samples.some((s) => s.watts != null) ? stepAt(targets.watts, h.t) : undefined;
    if (pw) return stepReadout(pw, 'W');
    const hs = stepAt(targets.hr, h.t);
    return hs ? stepReadout(hs, 'bpm') : undefined;
  })();
  const panels = useMemo(() => {
    const list: PanelDef[] = [];
    // The sensor's ceiling, if the ride's breathing-rate readings showed one; read from the ride, never assumed.
    const plateau = breathRatePlateau(samples.map((s) => s.br));
    if (ride && samples.some((s) => s.watts != null)) list.push({ key: 'watts', title: 'Power', unit: 'W', color: 'var(--ink)', get: (p) => p.watts, explain: `Watts at the pedals, smoothed to the chart’s resolution. ${profile.ftp > 0 ? 'The dashed line is your FTP. ' : ''}When the ride was from a plan, its steps are drawn underneath in their zone colors, up to each step’s target.`, refs: profile.ftp > 0 ? [{ v: profile.ftp, label: `FTP ${profile.ftp}` }] : [] });
    if (samples.some((s) => s.hr != null)) list.push({ key: 'hr', title: 'Heart rate', unit: 'bpm', color: 'var(--z5)', get: (p) => p.hr, explain: `Beats per minute.${(ride ? profile.lthr : footLthr(profile)) ? ` The dashed line is your threshold heart rate.${ride ? ' When the ride was from a plan, its steps are drawn underneath, up to the heart rate that matches each step’s target.' : ''}` : ''}`, refs: (ride ? profile.lthr : footLthr(profile)) ? [{ v: ride ? profile.lthr : footLthr(profile), label: `threshold ${ride ? profile.lthr : footLthr(profile)}` }] : [] });
    if (ride && samples.some((s) => s.ve != null)) list.push({ key: 've', title: 'Breathing', unit: 'L/min', color: 'var(--z2)', get: (p) => p.ve, second: { get: (p) => p.br, color: 'var(--ink-3)', unit: 'breaths a minute' },
      explain: 'From your breathing sensor. The line is ventilation, the liters of air you breathe a minute, as a 30-second average; the thinner line is breaths a minute, on its own scale at the right.',
      readout: (p) => [p.ve != null ? `ventilation ${plateau != null && p.br != null && p.br >= plateau - 0.05 ? 'at least ' : ''}${Math.round(p.ve)} L/min` : '', p.br != null ? `${brShown(p.br, plateau)} breaths a minute` : '', p.tv != null ? `breath size ${p.tv.toFixed(1)} L` : ''].filter(Boolean).join(' · ') || undefined,
      note: breathStop ? breathStopNote(breathStop.at, breathStop.garmin) : undefined });
    if (ride && samples.some((s) => s.cad != null)) list.push({ key: 'cad', title: 'Cadence', unit: 'rpm', color: 'var(--z3)', get: (p) => p.cad, explain: 'Pedal revolutions per minute; gaps are coasting.' });
    // A run reads as pace, minutes per mile or km (standing still has no pace, so it is a gap).
    if (run && samples.some((s) => s.speed != null)) list.push({ key: 'pace', title: 'Pace', unit: imperial ? 'min/mi' : 'min/km', color: 'var(--run)', get: (p) => (p.speed == null || p.speed < 1 ? undefined : (imperial ? 1609.344 : 1000) / p.speed / 60), explain: 'Minutes per ' + (imperial ? 'mile' : 'kilometer') + '; lower is faster. Pace drifts on hills and in heat at the same heart rate, which is why runs are set by heart rate.' });
    else if ((ride || onFoot) && samples.some((s) => s.speed != null)) list.push({ key: 'speed', title: ride ? 'Speed' : 'Walking speed', unit: imperial ? 'mph' : 'km/h', color: 'var(--z4)', get: (p) => (p.speed == null ? undefined : imperial ? p.speed * 2.23694 : p.speed * 3.6), explain: ride ? 'Ground speed from GPS or the wheel sensor.' : 'Ground speed from GPS or the watch.' });
    if ((ride || onFoot) && samples.some((s) => s.alt != null)) list.push({ key: 'alt', title: 'Elevation', unit: imperial ? 'ft' : 'm', color: 'var(--ink-3)', get: (p) => (p.alt == null ? undefined : imperial ? p.alt * 3.28084 : p.alt), area: true, explain: 'Height above sea level along the route.' });
    if (samples.some((s) => s.temp != null)) list.push({ key: 'temp', title: 'Temperature', unit: degF ? '°F' : '°C', color: 'var(--z1)', get: (p) => (p.temp == null ? undefined : degF ? p.temp * 1.8 + 32 : p.temp), explain: 'As measured by the head unit; it lags the air by a few minutes.' });
    return list;
  }, [samples, profile.ftp, profile.lthr, profile.footLthr, imperial, kind, breathStop?.at]);

  if (samples.length < 2) return <div class="empty small">No recording to draw.</div>;
  // Every chart keeps the same width of plot, so the cursor lines up down the stack; room at the right for a second scale when one has it.
  const padR = panels.some((p) => p.second) ? 30 : 6;

  return (
    <div>
      <div class="row between wrap" style="gap:8px;margin-bottom:8px">
        <div class="seg">
          <button class={axis === 'time' ? 'on' : ''} onClick={() => setAxis('time')}>By time</button>
          <button class={axis === 'distance' ? 'on' : ''} onClick={() => setAxis('distance')} disabled={!hasDist} title={hasDist ? '' : 'No distance in this recording'}>By distance</button>
        </div>
      </div>
      <div class="rec-readout panel small" aria-live="off">
        {h ? <>
          <b class="num">{fmtX(xOf(h))}</b>
          {planLine && <span><span class="faint">Plan</span> <b>{planLine}</b></span>}
          {panels.map((p) => { const v = p.get(h); if (p.readout) { const words = p.readout(h); return words ? <span key={p.key}><span class="faint">{p.title}</span> <b class="num">{words}</b></span> : null; } return v == null ? null : <span key={p.key}><span class="faint">{p.title}</span> <b class="num">{p.key === 'speed' ? v.toFixed(1) : Math.round(v)}</b> <span class="faint">{p.unit}</span></span>; })}
        </> : <span class="faint">Move the mouse, or a finger, across any chart to read every value at that point{hasMap ? '; the map follows' : ''}.</span>}
      </div>
      <div class="stack" style="gap:4px">
        {panels.map((p, idx) => (
          <Panel key={p.key} samples={samples} panel={p} xOf={xOf} xMax={xMax} fmtX={fmtX} hover={hover} onHover={onHover} analysis={p.key === 'watts' ? targets?.watts : p.key === 'hr' ? targets?.hr : undefined} padR={padR} ftp={profile.ftp} lthr={ride ? profile.lthr : footLthr(profile)} hrZones={ride ? rideHrZones(profile) : footHrZones(profile)} powerZones={ridePowerZones(profile)} basis={p.key === 'watts' ? 'power' : 'hr'} showXAxis={idx === panels.length - 1} onLarge={() => setLarge(p.key)} onPin={() => { pinned.current = hoverRef.current; }} onLeave={() => onHover(pinned.current)} />
        ))}
      </div>
      {/* Drawn at the top of the page, so it sits over the map, the readout and the navigation. */}
      {large && createPortal(<ActivityLarge name={name} samples={samples} panels={panels} open={large} xOf={xOf} fmtX={fmtX} byDistance={axis === 'distance' && hasDist} onClose={() => setLarge(null)} extras={extras} />, document.body)}
    </div>
  );
}

/**
 * One channel of the recording. Drawn at its real pixel width with a fixed,
 * compact height, so a wide window shows more of the ride rather than taller
 * charts, and the text stays the same size at any width.
 */
function Panel({ samples, panel, xOf, xMax, fmtX, hover, onHover, analysis, padR = 6, ftp, lthr, hrZones, powerZones, basis, showXAxis, onLarge, onPin, onLeave }: {
  samples: Sample[]; panel: PanelDef; onLarge: () => void; onPin: () => void; onLeave: () => void;
  xOf: (p: Sample) => number; xMax: number; fmtX: (v: number) => string; hover: number | null; onHover: (i: number | null) => void; analysis?: Analysis; padR?: number; ftp: number; lthr: number; hrZones?: Zone[]; powerZones?: Zone[]; basis: 'power' | 'hr'; showXAxis: boolean;
}) {
  const [box, W] = useWidth(480);
  const H = showXAxis ? 86 : 66, padL = 34, padT = 6, padB = showXAxis ? 18 : 4;
  const vals = samples.map(panel.get);
  const present = vals.filter((v): v is number => v != null);
  // Power starts at zero (coasting is real); heart rate, cadence, speed and elevation start just under
  // their own low end, so the trace uses the chart's height instead of floating in the top third.
  const floorAtZero = panel.title === 'Power';
  const sorted = floorAtZero ? [] : [...present].sort((a, b) => a - b);
  const low = sorted.length ? sorted[Math.floor(sorted.length * 0.02)] : 0;
  const lo = floorAtZero ? 0 : Math.max(0, low - Math.max(2, (Math.max(...present) - low) * 0.12));
  const hi0 = Math.max(...present, ...(panel.refs?.map((r) => r.v) ?? []), ...(analysis ? analysis.steps.map((s) => s.targetHigh) : []));
  const hi = hi0 <= lo ? lo + 1 : hi0 + (hi0 - lo) * 0.08;
  const x = (v: number) => padL + (v / xMax) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  let d = '';
  samples.forEach((p, i) => { const v = vals[i]; if (v == null) return; d += `${d && vals[i - 1] != null ? 'L' : 'M'}${x(xOf(p)).toFixed(1)} ${y(Math.max(lo, v)).toFixed(1)}`; });
  // The second line on its own scale, labelled at the right.
  const vals2 = panel.second ? samples.map(panel.second.get) : [];
  const pres2 = vals2.filter((v): v is number => v != null && isFinite(v));
  const lo2 = pres2.length ? Math.max(0, Math.min(...pres2) * 0.9) : 0, hi2 = pres2.length ? Math.max(...pres2) * 1.08 : 1;
  const y2 = (v: number) => padT + (1 - (v - lo2) / ((hi2 - lo2) || 1)) * (H - padT - padB);
  let d2 = '';
  samples.forEach((p, i) => { const v = vals2[i]; if (v == null || !isFinite(v)) return; d2 += `${d2 && vals2[i - 1] != null ? 'L' : 'M'}${x(xOf(p)).toFixed(1)} ${y2(v).toFixed(1)}`; });
  // The thresholds' names stand clear of the ride's line. Worked out once for a width, not at every move of the pointer.
  const spots = useMemo(() => {
    if (!panel.refs?.length) return [];
    const segs: Seg[] = []; let prev: [number, number] | undefined;
    const trace = (get: (p: Sample) => number | undefined, at: (v: number) => number) => { prev = undefined; for (const p of samples) { const v = get(p); if (v == null || !isFinite(v)) { prev = undefined; continue; } const q: [number, number] = [x(xOf(p)), at(v)]; if (prev) segs.push([...prev, ...q]); prev = q; } };
    trace(panel.get, (v) => y(Math.max(lo, v))); if (panel.second) trace(panel.second.get, y2);
    return clearSpots(panel.refs.map((r) => ({ label: r.label, y: y(r.v) })), { left: padL, right: W - padR, top: 0, bottom: H - padB }, segs);
  }, [samples, panel.key, W, xMax, padR, H, lo, hi]);
  const area = panel.area ? `M${x(xOf(samples[0])).toFixed(1)} ${H - padB} ${samples.map((p, i) => `L${x(xOf(p)).toFixed(1)} ${y(vals[i] ?? lo).toFixed(1)}`).join(' ')} L${x(xOf(samples[samples.length - 1])).toFixed(1)} ${H - padB} Z` : '';
  const step = (() => { const raw = (hi - lo) / 2; const p = Math.pow(10, Math.floor(Math.log10(raw || 1))); const r = raw / p; return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p; })();
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => f * xMax);
  const byTime = analysis ? (sec: number) => { // planned bands are in seconds; map through the sample nearest that time
    let best = 0; for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i].t - sec) < Math.abs(samples[best].t - sec)) best = i; return x(xOf(samples[best]));
  } : null;
  const hv = hover != null ? vals[hover] : undefined;
  const hoverStep = hover != null ? stepAt(analysis, samples[hover].t) : undefined;
  // Mouse or finger position → nearest sample along the x axis. Touch keeps the cursor where it was left.
  const pick = (svg: SVGSVGElement, clientX: number) => {
    const r = svg.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    const xv = ((px - padL) / (W - padL - padR)) * xMax;
    let best = 0;
    for (let i = 0; i < samples.length; i++) if (Math.abs(xOf(samples[i]) - xv) < Math.abs(xOf(samples[best]) - xv)) best = i;
    onHover(best);
  };
  return (
    <div style="position:relative" ref={box}>
      <div class="row between" style="margin-bottom:0"><span class="small" title={panel.explain}><b>{panel.title}</b> <span class="faint">({panel.unit}{panel.second ? `; thin line, ${panel.second.unit}` : ''})</span>{panel.note && <span class="faint"> · {panel.note}</span>}</span><span class="row" style="gap:8px">{hv != null && <span class="num small" style="color:var(--ink-2)">{panel.unit === 'mph' || panel.unit === 'km/h' ? hv.toFixed(1) : Math.round(hv)} {panel.unit}</span>}<button class="pc-big" style="width:22px;height:22px" aria-label={`Open ${panel.title.toLowerCase()} large`} title="Open large" onClick={onLarge}><svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 1.5h4v4M12.5 1.5 8 6M5.5 12.5h-4v-4M1.5 12.5 6 8" /></svg></button></span></div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style="display:block;width:100%;touch-action:pan-y;cursor:crosshair" aria-label={`${panel.title} chart`}
        onClick={(e) => { pick(e.currentTarget as SVGSVGElement, e.clientX); onPin(); }}
        onMouseMove={(e) => pick(e.currentTarget as SVGSVGElement, e.clientX)}
        onMouseLeave={onLeave}
        onTouchStart={(e) => pick(e.currentTarget as SVGSVGElement, e.touches[0].clientX)}
        onTouchMove={(e) => pick(e.currentTarget as SVGSVGElement, e.touches[0].clientX)}>
        {ticks.map((t) => <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--grid)" stroke-dasharray="2 4" /><text x={padL - 4} y={y(t) + 3} fill="var(--ink-3)" font-size="10" text-anchor="end">{Math.round(t)}</text></g>)}
        {showXAxis && xt.map((v, i) => <text key={i} x={x(v)} y={H - 4} fill="var(--ink-3)" font-size="10" text-anchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{fmtX(v)}</text>)}
        {analysis && byTime && analysis.steps.map((s) => {
          // The plan as the floor of the chart (31 Oct): each step a block in its zone colour, up to its target, with the ride drawn over it.
          if (s.endSec <= s.startSec) return null;
          const zone = basis === 'power' ? powerZone(((s.targetLow + s.targetHigh) / 2) / ftp, powerZones) : zoneAt((s.targetLow + s.targetHigh) / 2, lthr || 1, hrZones ?? HR_ZONES);
          const x1 = byTime(s.startSec), x2 = byTime(s.endSec);
          const top = y(Math.min(hi, s.targetHigh)), floor = H - padB;
          const on = hoverStep?.index === s.index;
          const colour = ZONE_VAR[zone - 1];
          return <g key={s.index}>
            <rect x={x1} y={top} width={Math.max(0.5, x2 - x1)} height={Math.max(2, floor - top)} fill={colour} fill-opacity={on ? 0.5 : basis === 'power' ? 0.32 : 0.22} />
            {s.targetLow < s.targetHigh && s.targetLow > lo && <line x1={x1} x2={x2} y1={y(s.targetLow)} y2={y(s.targetLow)} stroke={colour} stroke-opacity="0.6" />}
          </g>;
        })}
        {panel.refs?.map((r) => <g key={r.label}><line x1={padL} x2={W - padR} y1={y(r.v)} y2={y(r.v)} stroke="var(--line-2)" stroke-dasharray="3 4" /></g>)}
        {area && <path d={area} fill={panel.color} fill-opacity="0.18" />}
        {d2 && <path d={d2} fill="none" stroke={panel.second!.color} stroke-width="0.9" stroke-linejoin="round" />}
        {d2 && [lo2, (lo2 + hi2) / 2, hi2].map((t, i) => <text key={`r${i}`} x={W - 2} y={Math.min(H - padB, Math.max(padT + 8, y2(t) + 3))} fill="var(--ink-3)" font-size="10" text-anchor="end">{Math.round(t)}</text>)}
        <path d={d} fill="none" stroke={panel.color} stroke-width="1.4" stroke-linejoin="round" />
        {/* Where the ride leaves a clear place; with none, on the side of its line that the ride's last part leaves free, so that the ride does not strike the words through (24 Dec 2026). */}
        {panel.refs?.map((r, i) => <text key={r.label} x={spots[i]?.x ?? W - padR - 2} y={spots[i]?.y ?? y(r.v) + (endsAbove(present, r.v) ? 10 : -2)} fill="var(--ink-3)" font-size="10" text-anchor="end">{r.label}</text>)}
        {hover != null && <line x1={x(xOf(samples[hover]))} x2={x(xOf(samples[hover]))} y1={padT} y2={H - padB} stroke="var(--accent)" />}
        {hover != null && hv != null && <circle cx={x(xOf(samples[hover]))} cy={y(hv)} r="3" fill="var(--accent)" />}
      </svg>
    </div>
  );
}
