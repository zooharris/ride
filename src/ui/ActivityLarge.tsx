import { family, metricNames } from '../engine/metrics';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PanelDef, Sample } from './ActivityCharts';
import { chartHeight, COLORS, DASH, HONEST, LANE_H, LineKey } from './LargeView';
import { correlation, linkWords, trendLine, type Pair } from '../engine/compare';
import { getSetting, setSetting } from '../data/db';
import { deliver } from '../export/deliver';
import { safeName } from '../export/names';
import { useWidth } from './useWidth';
import { niceTicks } from './lab/Scope';
import { indexAt, namesThatFit, partNumbers, partZones, readyQuestions, smoothedAt, SMOOTHING, type LapMark, type PartNumbers, type Smoothing, type TargetBands, type ZoneBand } from '../engine/activityParts';
import { breathZoneVar, ZONE_VAR } from './Profile';
import { clock } from '../engine/workout';
import { coachConfig } from './coachConfig';
import { askPart, lastPartAnswer, partAllowed, type PartAnswer } from './partCoach';
import type { Profile } from '../engine/types';

/**
 * One chart of a recording opened large (13 Nov 2026), on the pattern of the large Progress charts: the measure
 * clicked, with up to three of the recording's other measures laid over it, together (each on its own scale) or
 * stacked in lanes; a pointer that reads every measure at that moment; a strip to look at one part of the
 * activity; and panels that give each measure's low, high and average over that part and say how closely two of
 * them move together. Everything is worked out from the recording itself.
 */

/** A measure of the recording: the chart's own, plus the breathing rate when there is one. */
export interface Channel { key: string; title: string; unit: string; get: (p: Sample) => number | undefined; digits: number }

export function channelsOf(panels: PanelDef[], samples: Sample[]): Channel[] {
  const out: Channel[] = panels.map((p) => ({ key: p.key, title: p.key === 've' ? 'Ventilation' : p.title, unit: p.unit, get: p.get, digits: p.key === 'speed' || p.key === 'pace' ? 1 : 0 }));
  if (samples.some((s) => s.br != null)) out.push({ key: 'br', title: 'Breathing rate', unit: 'breaths/min', get: (p) => p.br, digits: 0 });
  return out;
}

const fmt = (c: Channel, v: number | undefined) => (v == null || !isFinite(v) ? '–' : `${c.digits ? v.toFixed(c.digits) : Math.round(v)} ${c.unit}`);
const num = (c: Channel, v: number) => (c.digits ? v.toFixed(c.digits) : `${Math.round(v)}`);
/** Samples needed where both measures have a value before anything is said about them together. */
export const MIN_SAMPLES = 30;

/** The lowest and highest reading of a recording between two of its seconds; undefined with none there. */
export function lowHigh(time: number[], v: Array<number | null | undefined>, from: number, to: number): { low: number; high: number } | undefined {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < time.length; i++) { const x = v[i]; if (time[i] < from || time[i] > to || x == null || !isFinite(x)) continue; if (x < low) low = x; if (x > high) high = x; }
  return high >= low ? { low, high } : undefined;
}

/** Low, high and average of a measure over part of the recording. */
export function partSummary(samples: Sample[], get: (p: Sample) => number | undefined, lo: number, hi: number): { low: number; high: number; avg: number; n: number } | undefined {
  let low = Infinity, high = -Infinity, s = 0, n = 0;
  for (let i = lo; i <= hi && i < samples.length; i++) { const v = get(samples[i]); if (v == null || !isFinite(v)) continue; if (v < low) low = v; if (v > high) high = v; s += v; n++; }
  return n ? { low, high, avg: s / n, n } : undefined;
}

/**
 * What the large view adds for an activity (22 Nov 2026, brief Part C): its laps, the planned target, the rider's
 * zones as of the ride, the recording second by second (for smoothing and the part's numbers), and what the coach
 * is told. Each is optional; a chip appears only when the activity has what it needs.
 */
export interface LargeExtras {
  id: string;
  raw?: { time: number[]; watts?: Array<number | null>; heartrate?: Array<number | null>; distance?: Array<number | null>; altitude?: Array<number | null>; ve?: Array<number | null>; cadence?: Array<number | null>; pauses?: Array<[number, number]> };
  /** The activity's own figures as its page shows them: what is said here of the whole activity. */
  page?: { power?: number; avgWatts?: number; avgHr?: number; wattsPerBeat?: number; drift?: number };
  laps?: LapMark[];
  target?: TargetBands;
  zones?: Partial<Record<'watts' | 'hr' | 've', ZoneBand[]>>;
  test?: boolean;
  imperial: boolean;
  profile?: Profile;
  /** "Saturday Nov 21: Long ride (a ride)", for the coach. */
  activity: string;
}

/** What is shown on the large chart, remembered on the device. Laps and the target start on, zones off. */
export interface ShowChoice { laps: boolean; target: boolean; zones: boolean }
export const SHOW_DEFAULT: ShowChoice = { laps: true, target: true, zones: false };

export function ActivityLarge({ name, samples: rawSamples, panels, open, xOf, fmtX, byDistance, onClose, extras }: {
  name: string; samples: Sample[]; panels: PanelDef[]; open: string; xOf: (p: Sample) => number; fmtX: (v: number) => string; byDistance: boolean; onClose: () => void; extras?: LargeExtras;
}) {
  // Smoothing for power (C4): the line and the pointer's reading from the recording's trailing average.
  const [smooth, setSmooth0] = useState<Smoothing>(0);
  const [show, setShow0] = useState<ShowChoice>(SHOW_DEFAULT);
  useEffect(() => { void Promise.all([getSetting<number>('activitySmoothing', 0), getSetting<ShowChoice>('activityShow', SHOW_DEFAULT)]).then(([sm, sh]) => { setSmooth0((SMOOTHING as readonly number[]).includes(sm) ? sm as Smoothing : 0); setShow0({ ...SHOW_DEFAULT, ...sh }); }); }, []);
  const setSmooth = (v: Smoothing) => { setSmooth0(v); void setSetting('activitySmoothing', v); };
  const setShow = (k: keyof ShowChoice, v: boolean) => { const next = { ...show, [k]: v }; setShow0(next); void setSetting('activityShow', next); };
  const raw = extras?.raw;
  const canSmooth = !!raw?.watts?.some((w) => w != null && w > 0) && rawSamples.some((x) => x.watts != null);
  const smoothed = useMemo(() => (canSmooth && smooth ? smoothedAt(rawSamples.map((x) => x.t), raw!.time, raw!.watts!, smooth) : undefined), [canSmooth, smooth, rawSamples, raw]);
  const samples = useMemo(() => (smoothed ? rawSamples.map((x, i) => (x.watts == null ? x : { ...x, watts: smoothed[i] ?? x.watts })) : rawSamples), [rawSamples, smoothed]);
  const ts = useMemo(() => rawSamples.map((x) => x.t), [rawSamples]);
  const channels = useMemo(() => channelsOf(panels, samples), [panels, samples]);
  const view = channels.find((c) => c.key === open) ?? channels[0];
  const others = channels.filter((c) => c.key !== view.key);
  const [over, setOver0] = useState<string[]>([]);
  const [stacked, setStacked0] = useState(false);
  useEffect(() => {
    void Promise.all([getSetting<Record<string, string[]>>('activityOver', {}), getSetting<string>('largeShow', 'together')]).then(([o, show]) => {
      setOver0((o[view.key] ?? []).filter((k) => others.some((c) => c.key === k)).slice(0, 3));
      setStacked0(show === 'stacked');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.key]);
  const setOver = (o: string[]) => { setOver0(o); void getSetting<Record<string, string[]>>('activityOver', {}).then((all) => setSetting('activityOver', { ...all, [view.key]: o })); };
  const setStacked = (b: boolean) => { setStacked0(b); void setSetting('largeShow', b ? 'stacked' : 'together'); };
  const full = over.length >= 3;
  const toggle = (k: string) => setOver(over.includes(k) ? over.filter((x) => x !== k) : full ? over : [...over, k]);
  const defs = [view, ...over.map((k) => channels.find((c) => c.key === k)!).filter(Boolean)];

  // The part of the activity being looked at, as sample numbers.
  const last = samples.length - 1;
  const [win, setWin] = useState<[number, number]>([0, last]);
  const [lo, hi] = [Math.max(0, Math.min(win[0], last)), Math.max(0, Math.min(win[1], last))];
  const [at0, setAt] = useState<number | null>(null);
  const at = at0 != null && at0 >= lo && at0 <= hi ? at0 : hi;
  // Laps and steps (C1): the lap being looked at, while the window is still on it.
  const laps = extras?.laps && extras.laps.length >= 2 ? extras.laps : undefined;
  const lapIdx = useMemo(() => (laps ?? []).map((l) => [Math.min(last, indexAt(ts, l.start)), Math.min(last, indexAt(ts, l.end))] as [number, number]), [laps, ts, last]);
  const [lapPicked, setLapPicked] = useState<number | null>(null);
  const lapOn = lapPicked != null && lapIdx[lapPicked] && lapIdx[lapPicked][0] === lo && lapIdx[lapPicked][1] === hi ? lapPicked : null;
  const pickLap = (k: number) => { setLapPicked(k); setWin([lapIdx[k][0], Math.max(lapIdx[k][0] + 1, lapIdx[k][1])]); setAt(null); };
  const showLaps = !!laps && show.laps;
  const target = extras?.target;
  const targetOk = target && 'bands' in target ? target : undefined;
  const showTarget = !!targetOk && show.target;
  const zoneSet = extras?.zones?.[view.key as 'watts' | 'hr' | 've'];
  const showZones = !!zoneSet?.length && show.zones;
  const zoneColour = (n: number) => (view.key === 've' ? breathZoneVar(n) : ZONE_VAR[Math.min(6, n - 1)]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('.lv-close')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', key);
    document.body.classList.add('lv-open');
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('lv-open'); opener?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [wrap, wrapW] = useWidth<HTMLDivElement>(900);
  const phone = typeof window !== 'undefined' && window.innerWidth < 760;
  const W = Math.max(260, wrapW);
  const together = !stacked && defs.length >= 2;
  const col = phone ? 38 : 46;
  const padL = 46, padR = together ? col * (defs.length - 1) : 12, padT = 8, padB = 22, gap = 18;
  const lanes = stacked ? defs.map((_, i) => [i]) : [defs.map((_, i) => i)];
  const laneH = lanes.length > 1 ? LANE_H : chartHeight(W);
  const H = padT + padB + lanes.length * laneH + (lanes.length - 1) * gap;
  const plotW = W - padL - padR;
  const x0 = xOf(samples[lo]), x1 = Math.max(x0 + 1e-9, xOf(samples[hi]));
  const X = (i: number) => padL + ((xOf(samples[i]) - x0) / (x1 - x0)) * plotW;
  const sums = defs.map((d) => partSummary(samples, d.get, lo, hi));
  // A measure's scale takes in its planned target over the part shown, so a band above or below what was ridden is still seen.
  const bandRange = (i: number): [number, number] | undefined => {
    if (!showTarget || defs[i].key !== targetOk!.measure) return undefined;
    let a = Infinity, b = -Infinity;
    for (const x of targetOk!.bands) { const i0 = indexAt(ts, x.start), i1 = indexAt(ts, x.end); if (i1 < lo || i0 > hi) continue; a = Math.min(a, x.low); b = Math.max(b, x.high); }
    return isFinite(a) ? [a, b] : undefined;
  };
  const scale = (i: number) => {
    const s = sums[i]; if (!s) return { a: 0, b: 1 };
    const br = bandRange(i);
    const low = br ? Math.min(s.low, br[0]) : s.low, high = br ? Math.max(s.high, br[1]) : s.high;
    const pad = (high - low || 1) * 0.08;
    return { a: defs[i].key === 'watts' ? 0 : low - pad, b: high + pad };
  };
  const scales = defs.map((_, i) => scale(i));
  const laneTop = (l: number) => padT + l * (laneH + gap);
  const Y = (i: number, v: number) => { const s = scales[i]; return laneTop(stacked ? i : 0) + laneH - ((v - s.a) / (s.b - s.a)) * laneH; };
  // The planned target at the pointer (22 Nov 2026): said in words, so the band is never mistaken for a zone.
  const targetAt = (() => {
    if (!showTarget) return undefined;
    const c = channels.find((x) => x.key === targetOk!.measure);
    const t = ts[at];
    const b = targetOk!.bands.find((x) => t >= x.start && t < x.end);
    if (!c || !b) return undefined;
    return `${num(c, b.low)}${Math.round(b.high) !== Math.round(b.low) ? ` to ${num(c, b.high)}` : ''} ${c.unit}${defs.some((d) => d.key === c.key) ? '' : ` (${c.title.toLowerCase()})`}`;
  })();
  const clampY = (l: number, y: number) => Math.max(laneTop(l), Math.min(laneTop(l) + laneH, y));
  const path = (i: number) => { let d = '', prev = false; for (let k = lo; k <= hi; k++) { const v = defs[i].get(samples[k]); if (v == null || !isFinite(v)) { prev = false; continue; } d += `${prev ? 'L' : 'M'}${X(k).toFixed(1)},${Y(i, v).toFixed(1)}`; prev = true; } return d; };
  const ticks = (i: number) => { const s = scales[i]; return niceTicks(s.a, s.b, 3); };
  const svg = useRef<SVGSVGElement>(null);
  const pick = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    const xv = x0 + (((clientX - r.left) / r.width) * W - padL) / plotW * (x1 - x0);
    let best = lo; for (let k = lo; k <= hi; k++) if (Math.abs(xOf(samples[k]) - xv) < Math.abs(xOf(samples[best]) - xv)) best = k;
    setAt(best);
  };

  // Two measures against each other, over the part shown.
  const [pairWith, setPairWith] = useState(0);
  const j = Math.max(0, Math.min(pairWith, defs.length - 2));
  const other = defs.length > 1 ? defs[j + 1] : undefined;
  const pairs: Pair[] = useMemo(() => {
    if (!other) return [];
    const out: Pair[] = [];
    for (let k = lo; k <= hi; k++) { const y = view.get(samples[k]), x = other.get(samples[k]); if (y != null && x != null && isFinite(x) && isFinite(y)) out.push({ key: String(k), x, y }); }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [other?.key, view.key, lo, hi, samples]);

  const download = () => {
    const rows = [`${byDistance ? 'Distance' : 'Time'},${defs.map((d) => `${d.title} (${d.unit})`).join(',')}`];
    for (let k = lo; k <= hi; k++) { const cells = defs.map((d) => { const v = d.get(samples[k]); return v == null || !isFinite(v) ? '' : num(d, v); }); if (cells.some((c) => c)) rows.push(`${fmtX(xOf(samples[k]))},${cells.join(',')}`); }
    void deliver([{ name: safeName(`${name} ${view.title}`, 'csv'), data: rows.join('\r\n') + '\r\n', mime: 'text/csv' }]);
  };
  const whole = lo === 0 && hi === last;
  // The part in the recording's own seconds; the chart's last point is an average, so the whole runs to the recording's end.
  const t0 = lo === 0 && raw?.time.length ? raw.time[0] : ts[lo], t1 = hi === last && raw?.time.length ? raw.time[raw.time.length - 1] : ts[hi];
  // Time in each zone for the part (C3), from the recording second by second.
  const zoneTime = useMemo(() => (showZones && raw ? partZones(raw, view.key === 'hr' ? raw.heartrate : view.key === 've' ? raw.ve : raw.watts, t0, t1, zoneSet!) : undefined), [showZones, raw, view.key, t0, t1, zoneSet]);
  const zoneTotal = zoneTime ? Math.max(1, zoneTime.reduce((a, b) => a + b, 0)) : 1;
  // More numbers for the part (C5), the same way; for the whole activity, the figures on its page.
  // Low and high are the recording's own (24 Dec 2026): the drawn line averages some seconds into each point, so its highest
  // point, 275 W, stood in the table as recorded for a ride whose highest second was 304 W.
  const ends = useMemo(() => {
    if (!raw) return {};
    const watts = raw.watts && (smooth ? smoothedAt(raw.time, raw.time, raw.watts, smooth) : raw.watts);
    const of: Record<string, Array<number | null | undefined> | undefined> = { watts, hr: raw.heartrate, cad: raw.cadence };
    return Object.fromEntries(Object.entries(of).map(([k, v]) => [k, v && lowHigh(raw.time, v, t0, t1)]));
  }, [raw, smooth, t0, t1]);
  const lowOf = (i: number) => (ends[defs[i].key] ?? sums[i]!).low, highOf = (i: number) => (ends[defs[i].key] ?? sums[i]!).high;
  const more = useMemo((): PartNumbers => {
    const part = raw ? partNumbers(raw, t0, t1, { test: extras?.test }) : {}, page = whole ? extras?.page : undefined;
    return page ? { ...part, avgWatts: page.avgWatts ?? part.avgWatts, avgHr: page.avgHr ?? part.avgHr, wattsPerBeat: page.wattsPerBeat ?? part.wattsPerBeat, driftPct: page.drift ?? part.driftPct } : part;
  }, [raw, t0, t1, extras?.test, whole, extras?.page]);
  // The averages of power and heart rate are the recording's own, whatever the smoothing (C4), with stopped time left out.
  const avgOf = (key: string, drawn?: number) => (key === 'watts' ? more.avgWatts : key === 'hr' ? more.avgHr : undefined) ?? drawn;
  const imperial = !!extras?.imperial;
  const partWatts = (whole ? extras?.page?.power : undefined) ?? (family() === 'effective' ? more.ep ?? more.np : more.np);
  const moreRows: Array<[string, string]> = [
    partWatts != null ? [metricNames().power, `${Math.round(partWatts)} W`] : null,
    more.workKj != null ? ['Work done', `${Math.round(more.workKj).toLocaleString()} kJ`] : null,
    more.wattsPerBeat != null ? ['Watts per heartbeat', more.wattsPerBeat.toFixed(2)] : null,
    more.driftPct != null ? ['Heart-rate drift', `${more.driftPct.toFixed(1)}%`] : null,
    more.distanceM != null ? ['Distance', imperial ? `${(more.distanceM / 1609.344).toFixed(2)} mi` : `${(more.distanceM / 1000).toFixed(2)} km`] : null,
    more.climbM != null ? ['Climb', imperial ? `${Math.round(more.climbM * 3.28084)} ft` : `${Math.round(more.climbM)} m`] : null,
  ].filter((x): x is [string, string] => !!x);
  const partWords = whole ? 'the whole activity' : lapOn != null ? `the lap ${laps![lapOn].name}, ${fmtX(x0)} to ${fmtX(x1)}` : `${fmtX(x0)} to ${fmtX(x1)}`;
  const coachLines = [
    ...defs.map((d, i) => { const sm = sums[i]; return sm ? `${d.title}${d.key === 'watts' && smooth ? ` (${smooth}-second power for low and high)` : ''}: low ${num(d, lowOf(i))} ${d.unit}, high ${num(d, highOf(i))} ${d.unit}, average ${num(d, avgOf(d.key, sm.avg)!)} ${d.unit}` : `${d.title}: no values`; }),
    ...moreRows.map(([k, v]) => `${k}: ${v}`),
    ...(zoneTime ? [`Time in ${view.title.toLowerCase()} zones: ${zoneSet!.map((z, k) => (zoneTime[k] >= 1 ? `Z${z.n} ${z.name} ${clock(Math.round(zoneTime[k]))}` : '')).filter(Boolean).join(', ')}`] : []),
    ...(showTarget ? targetWords(targetOk!, samples, ts, lo, hi, channels) : []),
    ...(showLaps && laps ? [`Laps in view: ${laps.filter((_, k) => lapIdx[k][1] >= lo && lapIdx[k][0] <= hi).map((l) => l.name).join(', ')}`] : []),
  ];

  return (
    <div class="lv-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="lv" role="dialog" aria-modal="true" aria-labelledby="al-title" ref={box}>
        <div class="lv-head">
          <div class="lv-title"><h2 id="al-title">{view.title}</h2><p class="small muted">{name}</p></div>
          <button class="btn sm lv-close" onClick={onClose} aria-label={`Close ${view.title}`}>Close</button>
        </div>
        <div class="lv-tools">
          <span class="small muted">{whole ? 'The whole activity' : lapOn != null ? `${laps![lapOn].name}: ${fmtX(x0)} to ${fmtX(x1)}` : `${fmtX(x0)} to ${fmtX(x1)}`}</span>
          {!whole && <button class="btn sm" onClick={() => { setWin([0, last]); setLapPicked(null); }}>Whole activity</button>}
          <button class="btn sm" onClick={download}>Download these numbers</button>
        </div>
        <div class="lv-ctl">
          {others.length > 0 && (
            <div class="lv-row" role="group" aria-label="Overlay">
              <span class="lv-lab">Overlay</span>
              {others.map((c) => { const i = over.indexOf(c.key); const on = i >= 0; return <button key={c.key} class={`chip sm${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && full} onClick={() => toggle(c.key)}>{on && <LineKey i={i + 1} />}{c.title}</button>; })}
              {full && <span class="faint small">Three at once is the most.</span>}
            </div>
          )}
          {(laps || target || zoneSet?.length) && (
            <div class="lv-row" role="group" aria-label="Show">
              <span class="lv-lab">Show</span>
              {laps && <button class={`chip sm${show.laps ? ' on' : ''}`} aria-pressed={show.laps} onClick={() => setShow('laps', !show.laps)}>Laps and steps</button>}
              {target && <button class={`chip sm${showTarget ? ' on' : ''}`} aria-pressed={showTarget} disabled={!targetOk} onClick={() => setShow('target', !show.target)}>Planned target</button>}
              {zoneSet?.length ? <button class={`chip sm${show.zones ? ' on' : ''}`} aria-pressed={show.zones} onClick={() => setShow('zones', !show.zones)}>Zones</button> : null}
              {target && 'unavailable' in target && <span class="small muted">{target.unavailable}</span>}
              {targetOk && show.target && !defs.some((d) => d.key === targetOk.measure) && (channels.some((c) => c.key === targetOk.measure)
                ? <span class="small muted">The target was set in {channels.find((c) => c.key === targetOk.measure)!.title.toLowerCase()}. <button class="btn sm" disabled={full} onClick={() => toggle(targetOk.measure)}>Lay {channels.find((c) => c.key === targetOk.measure)!.title.toLowerCase()} over</button></span>
                : <span class="small muted">The target was set in a measure this recording doesn't have.</span>)}
            </div>
          )}
          {over.length > 0 && (
            <div class="lv-row" role="group" aria-label="Arrange">
              <span class="lv-lab">Arrange</span>
              <div class="seg range sm">
                <button class={!stacked ? 'on' : ''} aria-pressed={!stacked} onClick={() => setStacked(false)}>Together</button>
                <button class={stacked ? 'on' : ''} aria-pressed={stacked} onClick={() => setStacked(true)}>Stacked</button>
              </div>
              {!stacked && <span class="faint small">Each measure has its own scale, in its own color.</span>}
            </div>
          )}
        </div>
        <div class="lv-main">
          <div class="lv-chartcol" ref={wrap}>
            <div class="lv-read small" aria-live="polite">
              <b>{fmtX(xOf(samples[at]))}</b>
              {defs.map((d, i) => <span key={d.key} class="pr-item"><LineKey i={i} />{d.title} <b>{fmt(d, d.get(samples[at]))}</b></span>)}
              {targetAt && <span class="pr-item lv-target-read">Target <b>{targetAt}</b></span>}
            </div>
            {canSmooth && defs.some((d) => d.key === 'watts') && (
              <div class="lv-row lv-smooth" role="group" aria-label="Power smoothing">
                <span class="faint small">Power</span>
                <div class="seg range sm">{SMOOTHING.map((v) => <button key={v} class={smooth === v ? 'on' : ''} aria-pressed={smooth === v} onClick={() => setSmooth(v)}>{v ? `${v} seconds` : 'As recorded'}</button>)}</div>
              </div>
            )}
            {showLaps && <LapStrip laps={laps!} idx={lapIdx} lo={lo} hi={hi} X={X} padL={padL} plotW={plotW} width={W} on={lapOn} onPick={pickLap} />}
            <svg ref={svg} class="lv-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" style="touch-action:pan-y"
              aria-label={`${view.title}${defs.length > 1 ? ` with ${defs.slice(1).map((d) => d.title.toLowerCase()).join(', ')}` : ''}. Arrow keys move the pointer.`}
              onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt(Math.max(lo, Math.min(hi, at + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
              <defs><pattern id="lv-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--ink)" fill-opacity="0.05" /><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink-2)" stroke-opacity="0.35" stroke-width="1.5" /></pattern></defs>
              {lanes.map((ids, l) => (
                <g key={l}>
                  <rect x={padL} y={laneTop(l)} width={plotW} height={laneH} fill="none" stroke="var(--line)" />
                  {showZones && ids.includes(0) && zoneSet!.map((z) => { const top = clampY(l, Y(0, Math.min(z.high, scales[0].b))), bot = clampY(l, Y(0, Math.max(z.low, scales[0].a))); return bot - top > 0.5 ? <g key={`z${z.n}`} class="lv-zone"><rect x={padL} y={top} width={plotW} height={bot - top} fill={zoneColour(z.n)} fill-opacity="0.1" />{bot - top >= 12 && <text x={padL + plotW - 4} y={top + 10} text-anchor="end" font-size="9" fill="var(--ink-3)" stroke="var(--bg-2)" stroke-width="3" paint-order="stroke">Z{z.n}</text>}</g> : null; })}
                  {showTarget && ids.map((i) => defs[i].key === targetOk!.measure ? targetOk!.bands.map((b, k) => { const i0 = indexAt(ts, b.start), i1 = Math.min(last, indexAt(ts, b.end)); if (i1 < lo || i0 > hi) return null; const xa = X(Math.max(lo, i0)), xb = X(Math.min(hi, i1)); const top = clampY(l, Y(i, b.high)), bot = clampY(l, Y(i, b.low)); return <g key={`t${k}`} class="lv-target"><rect x={xa} y={top} width={Math.max(1, xb - xa)} height={Math.max(2, bot - top)} fill="url(#lv-hatch)" /><line x1={xa} x2={xb} y1={top} y2={top} stroke="var(--ink-2)" stroke-width="1.2" stroke-dasharray="5 3" /><line x1={xa} x2={xb} y1={bot} y2={bot} stroke="var(--ink-2)" stroke-width="1.2" stroke-dasharray="5 3" /></g>; }) : null)}
                  {showLaps && lapIdx.map(([a], k) => (a > lo && a <= hi ? <line key={`l${k}`} x1={X(a)} x2={X(a)} y1={laneTop(l)} y2={laneTop(l) + laneH} stroke="var(--ink-3)" stroke-opacity="0.55" stroke-width="0.8" /> : null))}
                  {ids.filter((i) => stacked || i === 0).map((i) => ticks(i).map((tv, k) => <g key={`${i}-${k}`}>
                    <line x1={padL} x2={padL + plotW} y1={Y(i, tv)} y2={Y(i, tv)} stroke="var(--line)" stroke-dasharray="2 4" />
                    <text x={padL - 5} y={Y(i, tv) + 3} text-anchor="end" font-size="10" fill={COLORS[i]}>{num(defs[i], tv)}</text>
                  </g>))}
                  {together && ids.filter((i) => i > 0).map((i) => ticks(i).map((tv, k) => <text key={`r${i}-${k}`} x={padL + plotW + 5 + (i - 1) * col} y={Y(i, tv) + 3} font-size="10" fill={COLORS[i]}>{num(defs[i], tv)}</text>))}
                  {ids.map((i) => <path key={defs[i].key} d={path(i)} fill="none" stroke={COLORS[i]} stroke-width={i === 0 ? 2 : 1.6} stroke-dasharray={DASH[i]} stroke-linejoin="round" />)}
                  {stacked && <text x={padL + 6} y={laneTop(l) + 13} font-size="11" font-weight="600" fill={COLORS[ids[0]]} stroke="var(--bg-2)" stroke-width="4" stroke-linejoin="round" paint-order="stroke">{defs[ids[0]].title} ({defs[ids[0]].unit})</text>}
                  <line x1={X(at)} x2={X(at)} y1={laneTop(l)} y2={laneTop(l) + laneH} stroke="var(--ink-2)" />
                  {ids.map((i) => { const v = defs[i].get(samples[at]); return v == null || !isFinite(v) ? null : <circle key={`p${i}`} cx={X(at)} cy={Y(i, v)} r="3.6" fill={COLORS[i]} stroke="var(--bg-2)" stroke-width="1.5" />; })}
                </g>
              ))}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={padL + f * plotW} y={H - 6} text-anchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} font-size="10" fill="var(--ink-3)">{fmtX(x0 + f * (x1 - x0))}</text>)}
            </svg>
            <PartStrip samples={samples} get={view.get} lo={lo} hi={hi} width={W} onChange={(a, b) => setWin([a, b])} />
            <p class="faint small" style="margin:0">The strip is the whole activity. Drag its window to move along it; pull the window's ends to look at one part.</p>
          </div>
          <div class="lv-panels">
            <section class="lv-p">
              <h3>{whole ? 'Over the whole activity' : 'Over this part'}</h3>
              <table class="lv-t small">
                <thead><tr><th /><th class="r">Low</th><th class="r">High</th><th class="r">Average</th></tr></thead>
                <tbody>{defs.map((d, i) => { const s = sums[i]; const avg = avgOf(d.key, s?.avg); return <tr key={d.key}><td><LineKey i={i} /> {d.title} <span class="faint">({d.unit})</span></td>{s ? <><td class="r">{num(d, lowOf(i))}</td><td class="r">{num(d, highOf(i))}</td><td class="r">{avg != null ? num(d, avg) : '–'}</td></> : <td class="r faint" colSpan={3}>no values</td>}</tr>; })}</tbody>
              </table>
              {canSmooth && defs.some((d) => d.key === 'watts') && <p class="faint small lv-foot">Power's low and high are {smooth ? `from ${smooth}-second power` : 'as recorded'}; its average is always from the recording. Each point of the line is the average of a few seconds, so the line can stop short of them.</p>}
            </section>
            {showZones && zoneTime && (
              <section class="lv-p">
                <h3>Time in {view.title.toLowerCase()} zones{whole ? '' : ', this part'}</h3>
                <table class="lv-t small"><tbody>{zoneSet!.map((z, k) => zoneTime[k] >= 1 ? <tr key={z.n}><td><span class="z" style={`background:${zoneColour(z.n)}`} /> Z{z.n} {z.name}</td><td class="r">{clock(Math.round(zoneTime[k]))}</td><td class="r faint">{Math.round((zoneTime[k] / zoneTotal) * 100)}%</td></tr> : null)}</tbody></table>
              </section>
            )}
            {moreRows.length > 0 && (
              <section class="lv-p">
                <h3>More for {whole ? 'the whole activity' : 'this part'}</h3>
                <table class="lv-t small"><tbody>{moreRows.map(([k, v]) => <tr key={k}><td>{k}</td><td class="r">{v}</td></tr>)}</tbody></table>
              </section>
            )}
            {extras && extras.profile && <PartCoach extras={extras} lines={coachLines} part={partWords} over={defs.slice(1).map((d) => d.title)} view={view.title} lap={lapOn != null ? laps![lapOn].name : undefined} target={showTarget} whole={whole} />}
            {other && (
              <section class="lv-p">
                <h3>Do they move together?</h3>
                {defs.length > 2 && <div class="lv-row" style="margin-bottom:6px">{defs.slice(1).map((d, k) => <button key={d.key} class={`chip sm${k === j ? ' on' : ''}`} aria-pressed={k === j} onClick={() => setPairWith(k)}><LineKey i={k + 1} />{d.title}</button>)}</div>}
                <Scatter view={view} other={other} pairs={pairs} oi={j + 1} />
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Scatter({ view, other, pairs, oi }: { view: Channel; other: Channel; pairs: Pair[]; oi: number }) {
  const a = view.title.toLowerCase(), b = other.title.toLowerCase();
  if (pairs.length < MIN_SAMPLES) return <p class="small" style="margin:0">Too little of this part has both {a} and {b} to say anything about them together.</p>;
  const r = correlation(pairs), tl = trendLine(pairs);
  const W = 260, H = 150, pl = 34, pb = 20, pt = 6, pr = 8;
  let xl = Infinity, xh = -Infinity, yl = Infinity, yh = -Infinity;
  for (const p of pairs) { xl = Math.min(xl, p.x); xh = Math.max(xh, p.x); yl = Math.min(yl, p.y); yh = Math.max(yh, p.y); }
  if (xh === xl) xh = xl + 1; if (yh === yl) yh = yl + 1;
  const X = (x: number) => pl + ((x - xl) / (xh - xl)) * (W - pl - pr), Y = (y: number) => pt + (1 - (y - yl) / (yh - yl)) * (H - pt - pb);
  const words = linkWords(r);
  const dir = r == null || Math.abs(r) < 0.2 ? '' : r > 0 ? `: when ${b} is higher, ${a} tends to be higher too` : `: when ${b} is higher, ${a} tends to be lower`;
  return (
    <>
      <p class="small" style="margin:0 0 6px">Moment by moment, {words} between {a} and {b}{dir}.</p>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} class="lv-scatter" role="img" aria-label={`${a} against ${b}: ${words}`}>
        <rect x={pl} y={pt} width={W - pl - pr} height={H - pt - pb} fill="none" stroke="var(--line)" />
        {pairs.map((p) => <circle key={p.key} cx={X(p.x)} cy={Y(p.y)} r="2" fill={COLORS[0]} fill-opacity="0.45" />)}
        {tl && <line x1={X(xl)} y1={Y(tl.slope * xl + tl.intercept)} x2={X(xh)} y2={Y(tl.slope * xh + tl.intercept)} stroke={COLORS[oi]} stroke-width="1.8" stroke-dasharray={DASH[oi]} />}
        <text x={pl} y={H - 5} font-size="9" fill="var(--ink-3)">{fmt(other, xl)}</text>
        <text x={W - pr} y={H - 5} font-size="9" text-anchor="end" fill="var(--ink-3)">{other.title} {fmt(other, xh)}</text>
        <text x={pl - 3} y={pt + 8} font-size="9" text-anchor="end" fill="var(--ink-3)">{num(view, yh)}</text>
        <text x={pl - 3} y={H - pb} font-size="9" text-anchor="end" fill="var(--ink-3)">{num(view, yl)}</text>
      </svg>
      <p class="faint small lv-foot">One dot for each moment of the recording. Some measures answer late (heart rate follows power by a minute or so), which weakens the link shown. {HONEST}</p>
    </>
  );
}

/** The whole activity in miniature, with a window over the part the chart shows. */
function PartStrip({ samples, get, lo, hi, width, onChange }: { samples: Sample[]; get: (p: Sample) => number | undefined; lo: number; hi: number; width: number; onChange: (lo: number, hi: number) => void }) {
  const last = samples.length - 1;
  const H = 36, padL = 46, padR = 12, plotW = width - padL - padR;
  const X = (i: number) => padL + (i / Math.max(1, last)) * plotW;
  let a = Infinity, b = -Infinity; for (const s of samples) { const v = get(s); if (v != null && isFinite(v)) { a = Math.min(a, v); b = Math.max(b, v); } }
  if (!isFinite(a)) { a = 0; b = 1; } if (b === a) b = a + 1;
  let d = '', prev = false;
  samples.forEach((s, i) => { const v = get(s); if (v == null || !isFinite(v)) { prev = false; return; } d += `${prev ? 'L' : 'M'}${X(i).toFixed(1)},${(4 + (H - 8) * (1 - (v - a) / (b - a))).toFixed(1)}`; prev = true; });
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ mode: 'move' | 'lo' | 'hi'; i0: number; lo0: number; hi0: number } | null>(null);
  const MIN = Math.min(last, 10);
  const iAt = (e: PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return Math.round(((((e.clientX - r.left) / r.width) * width - padL) / plotW) * last); };
  const down = (e: PointerEvent) => {
    const i = iAt(e), near = Math.max(2, Math.round(last * 0.015));
    const mode = Math.abs(i - lo) <= near ? 'lo' : Math.abs(i - hi) <= near ? 'hi' : i > lo && i < hi ? 'move' : null;
    if (!mode) { const span = hi - lo; let f = Math.max(0, Math.min(last - span, i - Math.round(span / 2))); onChange(f, f + span); return; }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, i0: i, lo0: lo, hi0: hi };
  };
  const move = (e: PointerEvent) => {
    const g = drag.current; if (!g) return;
    const k = iAt(e) - g.i0;
    if (g.mode === 'move') { const span = g.hi0 - g.lo0; const f = Math.max(0, Math.min(last - span, g.lo0 + k)); onChange(f, f + span); }
    else if (g.mode === 'lo') onChange(Math.max(0, Math.min(g.hi0 - MIN, g.lo0 + k)), g.hi0);
    else onChange(g.lo0, Math.min(last, Math.max(g.lo0 + MIN, g.hi0 + k)));
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const span = hi - lo, k = (e.key === 'ArrowLeft' ? -1 : 1) * Math.max(1, Math.round(span / 10));
    const f = Math.max(0, Math.min(last - span, lo + k)); onChange(f, f + span);
  };
  return (
    <svg ref={svg} class="lv-strip" width={width} height={H} viewBox={`0 0 ${width} ${H}`} tabIndex={0} role="slider" aria-label="The whole activity: drag the window to move along it, pull its ends to look at one part, or use the arrow keys"
      aria-valuetext={`from ${Math.round((lo / Math.max(1, last)) * 100)}% to ${Math.round((hi / Math.max(1, last)) * 100)}% of the activity`} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onKeyDown={keys}>
      <rect x={padL} y={1} width={plotW} height={H - 2} fill="var(--soft)" rx="3" />
      <path d={d} fill="none" stroke={COLORS[0]} stroke-width="1.2" opacity="0.8" />
      <rect class="lv-win" x={X(lo)} y={1} width={Math.max(4, X(hi) - X(lo))} height={H - 2} rx="3" />
      <rect x={X(lo) - 3} y={8} width={6} height={H - 16} rx="2" fill="var(--ink-2)" style="cursor:ew-resize" />
      <rect x={X(hi) - 3} y={8} width={6} height={H - 16} rx="2" fill="var(--ink-2)" style="cursor:ew-resize" />
    </svg>
  );
}

/** The planned target against what was done in each step in view, for the coach. */
function targetWords(t: Extract<TargetBands, { bands: unknown }>, samples: Sample[], ts: number[], lo: number, hi: number, channels: Channel[]): string[] {
  const c = channels.find((x) => x.key === t.measure);
  if (!c) return [];
  const rows = t.bands.map((b) => {
    const i0 = Math.max(lo, indexAt(ts, b.start)), i1 = Math.min(hi, indexAt(ts, b.end));
    if (i1 <= i0) return '';
    const s = partSummary(samples, c.get, i0, i1);
    return s ? `${clock(Math.round(b.start))} to ${clock(Math.round(b.end))}: target ${num(c, b.low)}${b.high !== b.low ? ` to ${num(c, b.high)}` : ''} ${c.unit}, done ${num(c, s.avg)} ${c.unit}` : '';
  }).filter(Boolean);
  return rows.length ? [`Planned target, by step (${c.title.toLowerCase()}): ${rows.slice(0, 24).join('; ')}`] : [];
}

/**
 * The laps along the top of the chart (C1): a thin target per lap, its name shown where it fits (dropped, never
 * overlapped, where it does not; the tap target stays). Tapping one looks at just that lap.
 */
function LapStrip({ laps, idx, lo, hi, X, padL, plotW, width, on, onPick }: { laps: LapMark[]; idx: Array<[number, number]>; lo: number; hi: number; X: (i: number) => number; padL: number; plotW: number; width: number; on: number | null; onPick: (k: number) => void }) {
  const spans = laps.map((l, k) => { const [a, b] = idx[k]; const x0 = Math.max(padL, X(Math.max(lo, a))), x1 = Math.min(padL + plotW, X(Math.min(hi, b))); return { x0, x1, name: l.name, inView: b > lo && a < hi && x1 - x0 >= 1 }; });
  const fits = namesThatFit(spans);
  return (
    <div class="lv-laps" style={`width:${width}px`} role="group" aria-label="Laps: tap one to look at just that lap">
      {spans.map((sp, k) => sp.inView ? (
        <button key={k} class={`lv-lap${on === k ? ' on' : ''}`} style={`left:${sp.x0}px;width:${Math.max(6, sp.x1 - sp.x0)}px`} title={sp.name} aria-label={`Look at just ${laps[k].name}`} aria-pressed={on === k} onClick={() => onPick(k)}>
          {fits[k] ? sp.name : ''}
        </button>
      ) : null)}
    </div>
  );
}

/**
 * The coach on the part selected (C6): only with an AI connected, and nothing at all without one. Opening the
 * chart sends nothing: it only shows the last answer kept with the activity. One request per question.
 */
function PartCoach({ extras, lines, part, over, view, lap, target, whole }: { extras: LargeExtras; lines: string[]; part: string; over: string[]; view: string; lap?: string; target: boolean; whole: boolean }) {
  const [on, setOn] = useState(false);
  const [last, setLast] = useState<PartAnswer | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    // Not offered for an activity from Apple Health that the rider has not shared with the coach (coach/gate).
    void Promise.all([coachConfig(), partAllowed(extras.id)]).then(([c, ok]) => { if (alive) setOn(!!c && ok); });
    void lastPartAnswer(extras.id).then((a) => { if (alive) setLast(a); });
    return () => { alive = false; };
  }, [extras.id]);
  if (!on || !extras.profile) return null;
  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const cfg = await coachConfig();
    if (!cfg) return;
    setBusy(true); setErr(null);
    try { setLast(await askPart(extras.id, cfg, { profile: extras.profile!, activity: extras.activity, part, lines, over: over.length ? over.join(', ') : 'nothing' }, text)); setQ(''); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const ready = readyQuestions({ view, over, lap, target, whole });
  return (
    <section class="lv-p lv-coach" aria-live="polite">
      <h3><b class="coach-mark">Coach</b></h3>
      <div class="lv-row" style="margin-bottom:6px">{ready.map((r) => <button key={r} class="chip sm" disabled={busy} onClick={() => void ask(r)}>{r}</button>)}</div>
      <div class="row" style="gap:6px">
        <input value={q} aria-label="Ask the coach about the part selected" placeholder="Ask about what is showing" onInput={(e) => setQ((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') void ask(q); }} style="flex:1;min-width:0" disabled={busy} />
        <button class={`btn sm${q.trim() ? ' primary' : ''}`} onClick={() => void ask(q)} disabled={busy || !q.trim()}>{busy ? 'Asking…' : 'Ask'}</button>
      </div>
      {busy && <p class="small muted" style="margin:6px 0 0">The coach is reading this part…</p>}
      {err && <p class="small" style="margin:6px 0 0;color:var(--bad)">No answer came: {err}</p>}
      {last && !busy && !err && <div class="coach-line small" style="margin-top:6px"><div class="faint" style="margin-bottom:2px">You asked about {last.part}: {last.q}</div><div>{last.a}</div></div>}
    </section>
  );
}
