import { leadingWatts, family } from '../../engine/metrics';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addDays } from '../../engine/load';
import { inRange } from '../../engine/measures';
import { PERIOD_SPAN, periodBefore, readings } from '../../engine/lab';
import { CURVE_SECONDS } from '../../engine/progress';
import { BIN_W, EFFORT } from '../../engine/rideDetail';
import type { Ride } from '../../engine/types';
import type { StreamSet } from '../../data/db';
import { cachedRecording, corrected, recordingOf } from '../../sync/ownService';
import { fetchPowerStream } from '../../sync/intervals';
import { credentials } from '../../sync/syncService';
import { weekStart } from '../derived';
import { BreathZones } from './BreathZones';
import { RampChart, rampTests } from './RampChart';
import { C, ZC } from './look';
import { differences, firstPair, improvement, improvementWords, nominees, pairKind, repeatGroups, sortedFor, workoutLinks, type RepeatGroup } from '../../engine/compareRides';
import { findWorkout } from '../store';
import { improved } from '../../engine/improved';
import { ImprovedPage } from './Improved';
import { ridePowerZones, zoneAt } from '../../engine/zones';
import { knownFtp } from '../../engine/known';
import { PedalMap, type PedalRead } from './PedalMap';
import { readQuery } from '../router';
import { ChartShell, Kv, Legend, Scope, type Series } from './Scope';
import type { LabChart } from './types';
import type { LabData } from './useLab';
import { Mini, dayN, dayTicks, hm, longDay, mean, median, plural, sg, short, shortIn } from './util';
import { asText } from '../textColor';

const periodWords = (L: LabData) => (L.period === 'custom' ? 'these dates' : L.period === 'plan' ? 'this plan' : L.period === 'all' ? 'all your history' : `these ${PERIOD_SPAN[L.period]}`);

// ---------- heart rate in full ----------

function hrWeeks(L: LabData) {
  const out = new Map<string, number[]>();
  for (let w = weekStart(L.from); w <= L.to; w = addDays(w, 7)) out.set(w, [0, 0, 0, 0, 0, 0, 0]);
  for (const r of L.rides) { if (r.date < L.from || r.date > L.to || !r.hrZoneSeconds?.length) continue; const row = out.get(weekStart(r.date)); if (row) r.hrZoneSeconds.forEach((s, z) => { row[Math.min(6, z)] += s ?? 0; }); }
  return [...out.entries()].map(([start, seconds]) => ({ start, seconds }));
}
/** The band of FTP most of the rider's rides have heart rate for: the one with the most rides in the period. */
function bestBand(L: LabData) {
  const count = new Map<string, number>();
  for (const c of L.curves) if (c.date >= L.from && c.date <= L.to) for (const b of c.hrAtPower ?? []) count.set(`${b.lo}-${b.hi}`, (count.get(`${b.lo}-${b.hi}`) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 3) return undefined;
  const [lo, hi] = top[0].split('-').map(Number);
  const pts = L.curves.filter((c) => c.date >= L.from && c.date <= L.to).map((c) => { const b = c.hrAtPower?.find((q) => q.lo === lo && q.hi === hi); return b ? { date: c.date, hr: b.hr, id: c.id } : null; }).filter((p): p is { date: string; hr: number; id: string } => !!p).sort((a, b) => a.date.localeCompare(b.date));
  return { lo, hi, pts };
}

function HeartPage({ L }: { L: LabData }) {
  const M = L.measures;
  const [at, setAt] = useState<number | null>(null);
  const weeks = useMemo(() => hrWeeks(L), [L.rides, L.from, L.to]);
  const nz = Math.max(1, ...L.rides.map((r) => r.hrZoneSeconds?.length ?? 0));
  const band = useMemo(() => bestBand(L), [L.curves, L.from, L.to]);
  const x = (d: string) => dayN(L.from, d);
  const ticks = dayTicks(L.from, L.to);
  const avg = inRange(M.values('avgHr'), L.from, L.to), peak = inRange(M.values('hr30'), L.from, L.to), mx = inRange(M.values('maxHr'), L.from, L.to);
  const top = peak.length ? peak : mx;
  const hi = top.reduce((m, p) => (p[1] > m[1] ? p : m), top[0] ?? ['', 0]);
  const tot = [0, 0, 0, 0, 0, 0, 0];
  for (const w of weeks) w.seconds.forEach((s, z) => { tot[z] += s; });
  const all = tot.reduce((a, b) => a + b, 0);
  const d = at != null ? addDays(L.from, at) : undefined;
  const wk = d ? weeks.find((w) => w.start === weekStart(d)) : undefined;
  const half = band && band.pts.length >= 6 ? Math.floor(band.pts.length / 2) : 0;
  const early = half ? mean(band!.pts.slice(0, half).map((p) => p.hr)) : 0, late = half ? mean(band!.pts.slice(half).map((p) => p.hr)) : 0;
  const rides = d ? L.rides.filter((r) => r.date === d && r.averageHr) : [];
  // From the rides read second by second (28 Nov 2026): the heart-rate curve, and the fall after hard efforts.
  const [atLen, setAtLen] = useState<number | null>(null);
  const pb = periodBefore(L.from, L.to);
  const hrIn = useMemo(() => L.curves.filter((c) => c.hrc && c.date >= L.from && c.date <= L.to), [L.curves, L.from, L.to]);
  const bestHr = (cs: typeof hrIn) => CURVE_SECONDS.map((sec, k) => [sec, Math.max(0, ...cs.map((c) => c.hrc![k] ?? 0))] as [number, number]).filter((q) => q[0] >= 5 && q[1] > 0);
  const hrNow = useMemo(() => bestHr(hrIn), [hrIn]);
  const hrWas = useMemo(() => bestHr(L.curves.filter((c) => c.hrc && c.date >= pb.from && c.date <= pb.to)), [L.curves, pb.from, pb.to]);
  const drops = useMemo(() => L.curves.filter((c) => c.hrDrop && c.date >= L.from && c.date <= L.to).sort((a, b) => (a.date < b.date ? -1 : 1)), [L.curves, L.from, L.to]);
  return (
    <ChartShell
      context={<>Heart rate in full · {periodWords(L)}</>}
      lead={all ? <>Over {periodWords(L)} your heart spent <b>{Math.round((tot[0] + tot[1]) / all * 100)}%</b> of its recorded time in zones 1 and 2{hi[1] ? <>, and reached <b>{Math.round(hi[1])} bpm</b>{peak.length ? ' for thirty seconds' : ''} on {short(hi[0])}</> : null}.{half ? ` At ${Math.round(band!.lo * 100)} to ${Math.round(band!.hi * 100)}% of FTP it averaged ${Math.round(early)} bpm in the first half of the period and ${Math.round(late)} in the second.` : ''}</>
        : <>Heart rate on your rides over {periodWords(L)}.</>}
      readout={d ? <>
        <div class="lc-when">{longDay(d)}</div>
        {rides.length ? <Kv rows={rides.flatMap((r) => [{ name: <a href={`#/rides/${r.id}`}>{r.name} ›</a>, value: `${Math.round(r.averageHr!)} bpm avg` }, ...(r.maxHr ? [{ name: 'Highest', value: `${Math.round(r.maxHr)} bpm` }] : [])])} /> : <p>No ride with heart rate that day.</p>}
        {wk && <><hr /><div class="lc-when">Week of {short(wk.start)}</div><Kv rows={wk.seconds.slice(0, nz).map((s, z) => ({ name: `Heart-rate zone ${z + 1}`, value: s ? hm(s / 3600) : '–', color: ZC[Math.min(z, ZC.length - 1)], kind: 'block' as const })).reverse()} /></>}
      </> : <>
        <div class="lc-when">The whole period</div>
        <div class="lc-big">{hm(all / 3600)} <small>with heart rate</small></div>
        <Kv rows={tot.slice(0, nz).map((s, z) => ({ name: `Heart-rate zone ${z + 1}`, value: s ? `${hm(s / 3600)} · ${Math.round(s / Math.max(1, all) * 100)}%` : '–', color: ZC[Math.min(z, ZC.length - 1)], kind: 'block' as const })).reverse()} />
        <p>Run a finger across any plot to read a day and its week.</p>
      </>}
      how={<>{hrNow.length ? 'At the top, the highest heart rate you held for every length of effort, from five seconds to two hours, against the period before. Then: the ' : 'The '}first plot of weeks stacks the hours your heart spent in each of your heart-rate zones, week by week, every activity with heart rate together. The second shows each ride: its average heart rate as a filled point and the highest it reached as a ring, against your threshold heart rate.{band ? ' The third shows what your heart did at one steady level of power, ride by ride.' : ''}</>}
      plain={<>{band ? 'If the points in the third plot drift down over the weeks, the same power is costing you fewer heartbeats, which is one of the plainest signs of aerobic fitness. ' : ''}Heart rate also rises with heat, a poor night, caffeine and illness, so a single high ride means little.</>}
      table={{ name: `Heart-rate zones by week ${L.from} to ${L.to}`, head: ['Week starting', ...Array.from({ length: nz }, (_, z) => `Zone ${z + 1} (h)`)], rows: weeks.map((w) => [w.start, ...w.seconds.slice(0, nz).map((s) => (s / 3600).toFixed(1))]).reverse() }}
      question={{ id: 'fitter', ask: 'Am I getting fitter?' }}
    >
      {hrNow.length > 0 && <Scope title={`The highest heart rate you held, for every length of effort · ${plural(hrIn.length, 'ride')} read`} label="Highest heart rate held for every length of effort" xLog x0={5} x1={7200} height={250} yUnit="bpm"
        xTicks={[[5, '5 s'], [30, '30 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min'], [3600, '1 h'], [7200, '2 h']]}
        series={[...(hrWas.length ? [{ name: 'The period before', kind: 'line' as const, pts: hrWas, color: C.grey, width: 1.6, smooth: true }] : []), { name: 'This period', kind: 'line', pts: hrNow, color: C.sprint, width: 3, smooth: true, glow: true, area: 0.14 }]}
        rules={L.profile.lthr ? [{ y: L.profile.lthr, label: `Threshold · ${L.profile.lthr} bpm`, color: C.white, dash: '1 5' }] : []} snap={hrNow.map((q) => q[0])} at={atLen} onAt={setAtLen}
        notes={atLen != null ? hrNow.filter((q) => q[0] === atLen).map((q) => ({ x: q[0], y: q[1], text: `${Math.round(q[1])} bpm`, color: C.white })) : []} />}
      {hrNow.length > 0 && <Legend items={[{ name: 'This period', color: C.sprint }, ...(hrWas.length ? [{ name: 'The period before', color: C.grey }] : []), ...(L.profile.lthr ? [{ name: 'Your threshold heart rate', color: C.white, dash: '1 4' }] : [])]} />}
      <div><h3 class="lc-sub">Hours in each heart-rate zone <em>by week</em></h3>
        <Scope label="Hours in each heart-rate zone, by week" height={210} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="h" yMin={0}
          stack={{ xs: weeks.map((w) => x(w.start) + 3), barW: 5, parts: Array.from({ length: nz }, (_, z) => ({ name: `Zone ${z + 1}`, color: ZC[Math.min(z, ZC.length - 1)], vals: weeks.map((w) => w.seconds[z] / 3600) })) }}
          snap={weeks.map((w) => Math.max(0, x(w.start) + 3))} at={at} onAt={setAt} />
        <Legend items={Array.from({ length: nz }, (_, z) => ({ name: `Zone ${z + 1}`, color: ZC[Math.min(z, ZC.length - 1)], kind: 'block' as const }))} /></div>
      <div><h3 class="lc-sub">Each ride <em>average, and the highest it reached</em></h3>
        <Scope label="Average and highest heart rate, ride by ride" height={190} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="bpm"
          series={[{ name: 'Highest', kind: 'dots', pts: top.map(([dd, v]) => [x(dd), v]), color: C.watch, hollow: true, width: 2.8 }, { name: 'Average', kind: 'dots', pts: avg.map(([dd, v]) => [x(dd), v]), color: C.sprint, width: 2.8 }]}
          rules={L.profile.lthr ? [{ y: L.profile.lthr, label: `Threshold · ${L.profile.lthr} bpm` }] : []} snap={avg.map(([dd]) => x(dd))} at={at} onAt={setAt} />
        <Legend items={[{ name: 'Average of the ride', color: C.sprint, kind: 'dot' }, { name: peak.length ? 'Highest held for 30 seconds' : 'Highest reached', color: C.watch, kind: 'ring' }, { name: 'Your threshold heart rate', color: C.white, dash: '5 4' }]} /></div>
      {band && <div><h3 class="lc-sub">Heart rate at {Math.round(band.lo * 100)} to {Math.round(band.hi * 100)}% of FTP <em>the level of power most of your rides have; after the first ten minutes</em></h3>
        <Scope label="Heart rate at one steady level of power, ride by ride" height={170} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="bpm"
          series={[{ name: 'Heart rate at that power', kind: 'dots', pts: band.pts.map((p) => [x(p.date), p.hr]), color: C.sprint, width: 3 }]} snap={band.pts.map((p) => x(p.date))} at={at} onAt={setAt} /></div>}
      {drops.length >= 3 && <div><h3 class="lc-sub">Beats dropped in the first minute after a hard effort <em>each ride with one: two minutes at {Math.round(EFFORT.atLeast * 100)}% of FTP or more, then a minute at {Math.round(EFFORT.easyAtMost * 100)}% or less; more is better</em></h3>
        <Scope label="Beats heart rate fell in the minute after hard efforts, ride by ride" height={180} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="beats" yMin={0}
          series={[{ name: 'Each ride', kind: 'dots', pts: drops.map((c) => [x(c.date), c.hrDrop!.drop]), color: C.good, width: 3, opacity: 0.8 }, ...(drops.length >= 5 ? [{ name: 'Trend: the average of five rides', kind: 'line' as const, pts: drops.map((c, k) => { const w5 = drops.slice(Math.max(0, k - 4), k + 1); return [x(c.date), mean(w5.map((q) => q.hrDrop!.drop))] as [number, number]; }), color: C.good, width: 2.2, smooth: true, glow: true }] : [])]}
          snap={drops.map((c) => x(c.date))} at={at} onAt={setAt} /></div>}
    </ChartShell>
  );
}

export const heartChart: LabChart = {
  id: 'heart', name: 'Heart rate in full', about: 'Zones by week, every ride, and heart rate at steady power.', question: 'fitter', words: 'hr zones bpm lthr max efficiency',
  ready: (L) => {
    const n = L.rides.filter((r) => r.averageHr).length;
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'activity', 'activities')} with heart rate` } : { state: 'none', why: 'Needs activities recorded with heart rate' };
  },
  tile: (L) => {
    const weeks = hrWeeks(L), n = Math.max(1, weeks.length), max = Math.max(1, ...weeks.map((w) => w.seconds.reduce((a, b) => a + b, 0)));
    const avg = inRange(L.measures.values('avgHr'), L.from, L.to);
    const has = weeks.some((w) => w.seconds.some((s) => s > 0));
    const W = 300, base = 55;
    return {
      mini: has ? <svg class="lb-spark" viewBox={`0 0 ${W} 64`} preserveAspectRatio="none" role="img" aria-label="Your hours in each heart-rate zone, week by week">
        <line class="lb-ax" x1="4" x2={W - 6} y1={base} y2={base} />
        {weeks.map((w, k) => { let y = base; const bw = (W - 10) / n; return <g key={k}>{w.seconds.map((s, z) => { const hh = s / max * (base - 6); y -= hh; return s > 0 ? <rect key={z} x={4 + k * bw + bw * 0.14} width={bw * 0.72} y={y} height={hh} fill={ZC[Math.min(z, ZC.length - 1)]} /> : null; })}</g>; })}
      </svg> : <Mini label="Your average heart rate, ride by ride" lines={[{ vals: avg.map((p) => p[1]), color: C.sprint, width: 1.8 }]} />,
      figure: avg.length ? `${Math.round(mean(avg.map((p) => p[1])))} bpm` : undefined, label: avg.length ? `average across ${plural(avg.length, 'day')} with rides` : 'no rides with heart rate in this period',
    };
  },
  Page: HeartPage,
};

// ---------- breathing across the season ----------

/** A trend line through rides scattered in time (1 Dec 2026). */
const TREND_NAME = 'Trend: the average of the rides in the 8 weeks to each, where there are 3 or more';
/**
 * The average of the rides in the 56 days to each ride, given only where 3 or more rides lie in them, and broken into
 * separate lines wherever more than 45 days pass between two such points. Five rides spread over a year used to be
 * joined into one swooping line as though they were a season of riding; now rides far apart are left as dots.
 */
function trend(pts: Array<[number, number]>): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = []; let cur: Array<[number, number]> = [];
  for (const [d] of pts) {
    const w = pts.filter(([q]) => q <= d && q > d - 56);
    if (w.length < 3) continue;
    const p: [number, number] = [d, w.reduce((t, q) => t + q[1], 0) / w.length];
    if (cur.length && d - cur[cur.length - 1][0] > 45) { if (cur.length > 1) out.push(cur); cur = []; }
    cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function BreathPage({ L }: { L: LabData }) {
  // The ramp test leads the page (1 Dec 2026); where no ramp test with breathing is on this device, the two strips of zones do.
  const [noRamp, setNoRamp] = useState(() => rampTests(L).length === 0);
  useEffect(() => { if (rampTests(L).length) setNoRamp(false); }, [L.tests.length]);
  const M = L.measures;
  const [at, setAt] = useState<number | null>(null);
  const x = (d: string) => dayN(L.from, d);
  const ticks = dayTicks(L.from, L.to);
  const get = (id: string) => inRange(M.values(id), L.from, L.to);
  const vt1 = get('vt1'), vt2 = get('vt2'), ve = get('veEndurance'), br = get('breath');
  const d = at != null ? addDays(L.from, at) : [...ve, ...br, ...vt1, ...vt2].map((p) => p[0]).sort().pop();
  const snaps = [...new Set([...ve, ...br, ...vt1, ...vt2].map((p) => x(p[0])))].sort((a, b) => a - b);
  const chg = (pts: Array<[string, number]>) => (pts.length >= 2 ? pts[pts.length - 1][1] - pts[0][1] : undefined);
  const val = (id: string) => (d ? M.values(id).get(d) : undefined);
  // Time below, between and above the two thresholds (28 Nov 2026): each ride's time at every 10 watts, sorted with the
  // thresholds of the newest test on or before it that read both. Nothing is drawn for a rider with no such test.
  const bz = useMemo(() => {
    const tests = L.tests.map((q) => ({ date: q.date, v1: q.result?.breath?.vt1?.watts, v2: q.result?.breath?.vt2?.watts })).filter((q): q is { date: string; v1: number; v2: number } => !!q.v1 && !!q.v2 && q.v2 > q.v1).sort((a, b) => (a.date < b.date ? -1 : 1));
    const by = new Map<string, number[]>();
    let rides = 0;
    if (tests.length) for (const c of L.curves) {
      if (!c.bins || c.date < weekStart(L.from) || c.date > L.to) continue;
      const tt = [...tests].reverse().find((q) => q.date <= c.date);
      if (!tt) continue;
      rides++;
      const e = by.get(weekStart(c.date)) ?? [0, 0, 0];
      c.bins.forEach((sec, b) => { const mid = (b + 0.5) * BIN_W; if (mid >= 30) e[mid < tt.v1 ? 0 : mid < tt.v2 ? 1 : 2] += sec; });
      by.set(weekStart(c.date), e);
    }
    return { rides, weeks: [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([start, sec]) => ({ start, s: sec })) };
  }, [L.tests, L.curves, L.from, L.to]);
  return (
    <ChartShell
      context={<>Breathing across the season · {periodWords(L)}</>}
      lead={vt1.length || vt2.length ? <>Your breathing thresholds, as your tests read them: {vt1.length ? <>the first at <b>{Math.round(vt1[vt1.length - 1][1])} W</b>{chg(vt1) ? ` (${sg(chg(vt1)!)} W in this period)` : ''}</> : null}{vt1.length && vt2.length ? ', ' : ''}{vt2.length ? <>the second at <b>{Math.round(vt2[vt2.length - 1][1])} W</b>{chg(vt2) ? ` (${sg(chg(vt2)!)} W)` : ''}</> : null}. These are measured from your breathing, not worked out from power.</>
        : ve.length ? <>At endurance power you breathed <b>{ve[ve.length - 1][1].toFixed(0)} liters a minute</b> on your newest ride with a sensor{chg(ve) != null ? `, ${Math.abs(chg(ve)!) < 1 ? 'the same as' : `${Math.abs(chg(ve)!).toFixed(0)} ${chg(ve)! < 0 ? 'fewer' : 'more'} than`} at the start of ${periodWords(L)}` : ''}.</> : <>Breathing on your rides over {periodWords(L)}.</>}
      readout={d ? <>
        <div class="lc-when">{longDay(d)}</div>
        <Kv rows={[
          { name: 'Air breathed at endurance power', value: val('veEndurance') != null ? `${val('veEndurance')!.toFixed(1)} L/min` : '–' },
          { name: 'Breaths a minute at endurance power', value: val('breath') != null ? val('breath')!.toFixed(1) : '–' },
          { name: 'First threshold', value: val('vt1') != null ? `${Math.round(val('vt1')!)} W` : '–' },
          { name: 'Second threshold', value: val('vt2') != null ? `${Math.round(val('vt2')!)} W` : '–' },
        ]} />
      </> : null}
      how={<>{!noRamp ? <><b>Your ramp test, at the top,</b> runs across the minutes of the test. The green line is the air you breathed, smoothed over about two minutes so the rise and the bends show; the faint dots are the quarter-minute readings it is smoothed from. The gray steps are the power you rode (or, by the switch, your heart rate). Each threshold is a dot on the green line with a line dropped through the three bars beneath: a solid line for a threshold the test itself read from the bend in your breathing, a dashed one for a threshold placed where the line reaches the rate of air you have set. The bars are your zones laid along the test: as this test suggests, as set now, and as your rides suggest, so you can see in which zone each threshold lands on each. </> : null}<b>{noRamp ? 'The two strips at the top' : 'Where there is no ramp test, two strips'}</b> set your breathing thresholds against your zones. The upper strip is your zones as they stand in Settings. The lower is the same zones as your two breathing thresholds would set them: the first threshold as the top of zone 2, the second as the top of zone 4, the others kept in proportion. The dashed uprights are the thresholds themselves, each placed where your breathing in steady riding reaches the rate of air you set for it. A line joins each boundary to where it would go, and the table gives every figure. “Show the breathing behind this” opens the curve the placing rests on. <b>Beneath it,</b> the plots run across time. {vt1.length || vt2.length ? 'The first plot marks each test that read your breathing thresholds: the power where breathing first quickens, and the power where it runs away. ' : ''}The {vt1.length || vt2.length ? 'second' : 'first'} plot is one point for each ride with a breathing sensor: the air you breathed each minute while riding at 55 to 75% of FTP, and beneath it how many breaths a minute that took.</>}
      plain={<>Thresholds moving up mean you can ride harder before breathing becomes the limit. Less air for the same endurance power, over weeks, is a sign that your endurance fitness is improving. A ride needs five minutes at endurance power to give a point.</>}
      table={{ name: `Breathing ${L.from} to ${L.to}`, head: ['Date', 'Air at endurance power (L/min)', 'Breaths a minute', 'First threshold (W)', 'Second threshold (W)'], rows: snaps.map((k) => { const dd = addDays(L.from, k); const v = (id: string, n = 1) => M.values(id).get(dd)?.toFixed(n) ?? ''; return [dd, v('veEndurance'), v('breath'), v('vt1', 0), v('vt2', 0)]; }).reverse() }}
      question={{ id: 'fitter', ask: 'Am I getting fitter?' }}
    >
      {noRamp ? <BreathZones L={L} /> : <RampChart L={L} onNone={() => setNoRamp(true)} />}
      {ve.length > 0 && ve.length < 8 && <p class="lb-note" style="margin:0">The plots below run across time and have few points yet: {plural(ve.length, 'ride')} with the breathing sensor in {periodWords(L)} held 5 minutes of steady riding at endurance power, and each gives one point. With so few, they are shown as separate dots, not joined into a line.{vt1.length + vt2.length > 0 ? ' The thresholds plot has a point only for each test that read one.' : ''}</p>}
      {(vt1.length > 0 || vt2.length > 0) && <div><h3 class="lc-sub">Both thresholds <em>each test that read them</em></h3>
        <Scope label="Breathing thresholds, each test" height={190} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="W"
          series={[{ name: 'Second', kind: 'step', pts: vt2.map(([dd, v]) => [x(dd), v]), color: C.sprint, width: 1.8 }, { name: 'First', kind: 'step', pts: vt1.map(([dd, v]) => [x(dd), v]), color: C.end, width: 1.8 },
            { name: 'Second', kind: 'dots', pts: vt2.map(([dd, v]) => [x(dd), v]), color: C.sprint, width: 4 }, { name: 'First', kind: 'dots', pts: vt1.map(([dd, v]) => [x(dd), v]), color: C.end, width: 4 }]} snap={snaps} at={at} onAt={setAt} />
        <Legend items={[{ name: 'First threshold', color: C.end, kind: 'dot' }, { name: 'Second threshold', color: C.sprint, kind: 'dot' }]} /></div>}
      {ve.length > 0 && <div><h3 class="lc-sub">Air breathed at endurance power <em>each ride with a sensor</em></h3>
        <Scope label="Air breathed each minute at endurance power, ride by ride" height={180} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="L/min" series={[{ name: 'Air breathed', kind: 'dots', pts: ve.map(([dd, v]) => [x(dd), v]), color: C.cyan, width: ve.length <= 12 ? 4.2 : 2.8, opacity: 0.9 }, ...trend(ve.map(([dd, v]) => [x(dd), v] as [number, number])).map((pts) => ({ name: TREND_NAME, kind: 'line' as const, pts, color: C.cyan, width: 2.2, smooth: true, glow: true }))]} snap={snaps} at={at} onAt={setAt} /></div>}
      {br.length > 0 && <div><h3 class="lc-sub">Breaths a minute at endurance power</h3>
        <Scope label="Breaths a minute at endurance power, ride by ride" height={150} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="br/min" series={[{ name: 'Breaths a minute', kind: 'dots', pts: br.map(([dd, v]) => [x(dd), v]), color: C.purple, width: 2.8 }]} snap={snaps} at={at} onAt={setAt} /></div>}
      {bz.weeks.length > 0 && <div><h3 class="lc-sub">Hours in three breathing zones <em>by week: riding below your first threshold, between the two, and above the second, sorted by power against the thresholds your tests read</em></h3>
        <Scope label="Hours below, between and above your breathing thresholds, by week" height={200} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="h" yMin={0}
          stack={{ xs: bz.weeks.map((w) => x(w.start) + 3), barW: 5, parts: [{ name: 'Below the first', color: C.end, vals: bz.weeks.map((w) => w.s[0] / 3600) }, { name: 'Between', color: C.thr, vals: bz.weeks.map((w) => w.s[1] / 3600) }, { name: 'Above the second', color: C.sprint, vals: bz.weeks.map((w) => w.s[2] / 3600) }] }} />
        <Legend items={[{ name: 'Below the first threshold', color: C.end, kind: 'block' }, { name: 'Between the two', color: C.thr, kind: 'block' }, { name: 'Above the second', color: C.sprint, kind: 'block' }]} />
        <p class="lb-note" style="margin:6px 0 0">From {plural(bz.rides, 'ride')} read second by second. Each ride is sorted with the thresholds of the newest test on or before it.</p></div>}
    </ChartShell>
  );
}

const breathCount = (L: LabData) => readings(L.measures, 'veEndurance') + readings(L.measures, 'breath') / 2 + readings(L.measures, 'vt1') + readings(L.measures, 'vt2');
export const breathChart: LabChart = {
  id: 'breathing', name: 'Breathing across the season', about: 'Both thresholds, and the air you breathe at endurance power.', question: 'fitter', words: 'ventilation vt1 vt2 breaths sensor',
  ready: (L) => {
    const n = Math.floor(breathCount(L));
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'reading')} from rides with a breathing sensor` } : { state: 'none', why: 'Needs a breathing sensor' };
  },
  tile: (L) => {
    const M = L.measures, ve = inRange(M.values('veEndurance'), L.from, L.to), v1 = inRange(M.values('vt1'), L.from, L.to);
    return { mini: <Mini label="Air breathed at endurance power, ride by ride" lines={[{ vals: (ve.length ? ve : v1).map((p) => p[1]), color: C.cyan, width: 1.8 }]} />,
      figure: v1.length ? `${Math.round(v1[v1.length - 1][1])} W` : ve.length ? `${ve[ve.length - 1][1].toFixed(0)} L/min` : undefined, label: v1.length ? 'first breathing threshold' : ve.length ? 'air breathed at endurance power' : 'nothing in this period' };
  },
  Page: BreathPage,
};

// ---------- how you pedal ----------

function pedalRides(L: LabData) { return L.rides.filter((r) => r.sport === 'ride' && r.date >= L.from && r.date <= L.to && (r.averageCadence ?? 0) > 0); }

function PedalPage({ L }: { L: LabData }) {
  const rides = useMemo(() => pedalRides(L), [L.rides, L.from, L.to]);
  const power = rides.filter((r) => (r.averagePower ?? 0) > 0);
  const useP = power.length >= 3;
  const xs = useP ? power : rides.filter((r) => (r.averageSpeedMs ?? 0) > 0);
  const k = L.imperial ? 2.236936 : 3.6;
  const xv = (r: Ride) => (useP ? r.averagePower! : r.averageSpeedMs! * k);
  const [at, setAt] = useState<number | null>(null);
  const [atDay, setAtDay] = useState<number | null>(null);
  const lo = Math.min(...xs.map(xv)), hi = Math.max(...xs.map(xv));
  const pad = (hi - lo) * 0.08 || 5;
  const r = at != null ? xs.find((q) => xv(q) === at) : atDay != null ? rides.find((q) => dayN(L.from, q.date) === atDay) : rides[rides.length - 1];
  const cad = mean(rides.map((q) => q.averageCadence!));
  const coast = rides.filter((q) => (q.coastingSeconds ?? 0) > 0 && q.seconds > 0);
  const x = (d: string) => dayN(L.from, d);
  // Whether cadence rises with power across the rides: the least-squares slope, per 100 W.
  const slope = useMemo(() => { if (!useP || xs.length < 5) return undefined; const mx = mean(xs.map(xv)), my = mean(xs.map((q) => q.averageCadence!)); let a = 0, b = 0; for (const q of xs) { a += (xv(q) - mx) * (q.averageCadence! - my); b += (xv(q) - mx) ** 2; } return b > 0 ? a / b * 100 : undefined; }, [xs.length, useP]);
  const unit = useP ? 'W' : L.imperial ? 'mph' : 'km/h';
  // The fuller picture (28 Nov 2026): every second of the rides read in this period, cadence against power.
  const inP = useMemo(() => L.curves.filter((c) => c.date >= L.from && c.date <= L.to && c.w?.some((v) => v > 0)), [L.curves, L.from, L.to]);
  const cps = useMemo(() => inP.filter((c) => c.cp?.length).map((c) => c.cp), [inP]);
  const mapRides = inP.length;
  const hasMap = cps.length >= 3;
  const [read, setRead] = useState<PedalRead | null>(null);
  const ladder = useMemo(() => ridePowerZones(L.profile), [L.profile]);
  const zoneOf = (f: number) => { const ftp = knownFtp(L.profile) ?? 1; return zoneAt(f * ftp, ftp, ladder) - 1; };
  return (
    <ChartShell
      context={<>How you pedal · {periodWords(L)}</>}
      lead={<>Across {plural(rides.length, 'ride')} in {periodWords(L)} you pedaled at <b>{Math.round(cad)} rpm</b> on average{slope != null ? <>, {Math.abs(slope) < 1 ? 'much the same whether a ride was easy or hard' : `about ${Math.abs(slope).toFixed(0)} rpm ${slope > 0 ? 'faster' : 'slower'} for each 100 W harder a ride was`}</> : null}{coast.length ? <> and coasted for {Math.round(mean(coast.map((q) => q.coastingSeconds! / q.seconds * 100)))}% of your riding time</> : null}.</>}
      readout={r ? <>
        <div class="lc-when">{longDay(r.date)}</div>
        <div class="lc-big">{Math.round(r.averageCadence!)} <small>rpm</small></div>
        <Kv rows={[...(r.averagePower ? [{ name: 'Average power', value: `${Math.round(r.averagePower)} W` }] : []), ...(r.averageSpeedMs ? [{ name: 'Average speed', value: `${(r.averageSpeedMs * k).toFixed(1)} ${L.imperial ? 'mph' : 'km/h'}` }] : []), ...(r.coastingSeconds && r.seconds ? [{ name: 'Coasting', value: `${Math.round(r.coastingSeconds / r.seconds * 100)}% of the ride` }] : [])]} />
        <p><a href={`#/rides/${r.id}`}>Open this ride: {r.name} ›</a></p>
      </> : null}
      how={<>{hasMap ? 'The map shows where your pedaling time fell: cadence left to right, power bottom to top, brighter where you spent more time. The bars along the top and side are the same time by cadence alone and by power alone. The solid lines are your FTP and your own average cadence; the dashed curves join points of equal force on the pedals. Beneath it, ' : ''}{hasMap ? 'in the next plot' : 'In the first plot'} each point is a whole ride: how hard it was on average, left to right, against how fast you pedaled, bottom to top. The second plot is the same rides in date order. Run a finger across to read a ride; press to open it.</>}
      plain={<>Most riders spin a little faster as the effort rises. Points low and to the right are hard rides ground out at a slow cadence; high and to the left, easy rides spun quickly. {hasMap ? 'On the map, time bunched low and to the left of your average is easy spinning; time high and to the left is grinding.' : 'This uses each ride’s averages.'}</>}
      table={{ name: `Pedaling ${L.from} to ${L.to}`, head: ['Date', 'Ride', 'Cadence (rpm)', 'Average power (W)', `Average speed (${L.imperial ? 'mph' : 'km/h'})`, 'Coasting (%)'], rows: rides.map((q) => [q.date, q.name, Math.round(q.averageCadence!), q.averagePower ? Math.round(q.averagePower) : '', q.averageSpeedMs ? (q.averageSpeedMs * k).toFixed(1) : '', q.coastingSeconds && q.seconds ? Math.round(q.coastingSeconds / q.seconds * 100) : '']).reverse() }}
    >
      {hasMap && <div><h3 class="lc-sub">Where your pedaling time fell <em>every second of {plural(cps.length, 'ride')} read in this period{read ? ` · ${read.cadence}–${read.cadence + 2.5} rpm at ${read.power}–${read.power + 20} W: ${read.seconds >= 60 ? `${Math.round(read.seconds / 60)} min` : `${Math.round(read.seconds)} s`}` : ''}</em></h3>
        <PedalMap cps={cps} ftp={knownFtp(L.profile) ?? 0} zoneOf={zoneOf} onRead={setRead} /></div>}
      {!hasMap && mapRides > 0 && <p class="lb-note" style="margin:0">{L.building ? 'Reading your rides second by second. ' : ''}The map of cadence against power appears once rides in this period have been read with cadence ({cps.length} of {mapRides} so far).</p>}
      {xs.length >= 3 && <div><h3 class="lc-sub">Cadence against {useP ? 'power' : 'speed'} <em>each point a whole ride</em></h3>
        <Scope label={`Average cadence against average ${useP ? 'power' : 'speed'}, each ride a point`} height={260} x0={lo - pad} x1={hi + pad} xTicks={Array.from({ length: 6 }, (_, i) => { const v = lo + (hi - lo) * i / 5; return [v, `${useP ? Math.round(v) : v.toFixed(1)} ${unit}`] as [number, string]; })} yUnit="rpm"
          series={[{ name: 'Each ride', kind: 'dots', pts: xs.map((q) => [xv(q), q.averageCadence!]), color: C.purple, width: 3.4, opacity: 0.8 }]} rules={[{ y: cad, label: `Your average · ${Math.round(cad)} rpm` }]}
          snap={xs.map(xv)} at={at} onAt={(v) => { setAt(v); if (v != null) setAtDay(null); }} /></div>}
      <div><h3 class="lc-sub">Cadence, ride by ride</h3>
        <Scope label="Average cadence, ride by ride" height={160} x0={0} x1={dayN(L.from, L.to)} xTicks={dayTicks(L.from, L.to)} yUnit="rpm" series={[{ name: 'Cadence', kind: 'dots', pts: rides.map((q) => [x(q.date), q.averageCadence!]), color: C.purple, width: 2.8, opacity: 0.8 }]}
          snap={rides.map((q) => x(q.date))} at={atDay} onAt={(v) => { setAtDay(v); if (v != null) setAt(null); }} /></div>
      <Legend items={[{ name: 'A ride', color: C.purple, kind: 'dot' }, { name: 'Your average cadence', color: C.white, dash: '5 4' }]} />
    </ChartShell>
  );
}

export const pedalChart: LabChart = {
  id: 'pedal', name: 'How you pedal', about: 'Cadence against effort, each ride a point.', words: 'cadence rpm coasting spin',
  ready: (L) => {
    const n = L.rides.filter((r) => r.sport === 'ride' && (r.averageCadence ?? 0) > 0).length;
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'ride')} with cadence` } : { state: 'none', why: 'Needs a cadence sensor' };
  },
  tile: (L) => {
    const rides = pedalRides(L);
    return { mini: <Mini label="Your average cadence, ride by ride" lines={[{ vals: rides.map((r) => r.averageCadence!), color: C.purple, width: 1.8 }]} />, figure: rides.length ? `${Math.round(mean(rides.map((r) => r.averageCadence!)))} rpm` : undefined, label: rides.length ? `average across ${plural(rides.length, 'ride')}` : 'no rides with cadence in this period' };
  },
  Page: PedalPage,
};

// ---------- two rides compared ----------

/** A recording averaged into half-minutes, so two rides can be laid over each other and read. */
function halfMinutes(s: StreamSet): Array<{ t: number; w?: number; hr?: number }> {
  const out: Array<{ t: number; w?: number; hr?: number }> = [];
  const n = s.time.length; if (!n) return out;
  const t0 = s.time[0];
  let k = 0;
  for (let b = 0; k < n; b++) {
    let sw = 0, nw = 0, sh = 0, nh = 0;
    while (k < n && s.time[k] - t0 < (b + 1) * 30) { const w = s.watts?.[k], h = s.heartrate?.[k]; if (w != null && isFinite(w)) { sw += w; nw++; } if (h != null && h > 30) { sh += h; nh++; } k++; }
    if (nw || nh) out.push({ t: b * 0.5, w: nw ? sw / nw : undefined, hr: nh ? sh / nh : undefined });
  }
  return out;
}


const sameDay = (a?: { id: string }, b?: { id: string }) => !a || !b || a.id === b.id;
/** A ride in the picker: its date, name, length and power, since the name alone does not tell rides apart. */
const optionText = (r: Ride) => `${short(r.date)} · ${r.name} · ${hm((r.movingSeconds ?? r.seconds) / 3600)}${r.averagePower ? ` · ${Math.round(r.averagePower)} W` : ''}`;

const allRides = (L: LabData) => L.rides.filter((r) => r.sport === 'ride' && (r.averageHr || r.averagePower)).sort((a, b) => a.date.localeCompare(b.date));
const effortOf = leadingWatts;

/**
 * "Have I improved?" (28 Nov 2026). The page starts from what the rider has done more than once, or from one ride and
 * the rides the app puts forward for it; it shows every attempt in order, and lays any two over each other. It looks
 * across all the rider's history: the period above does not narrow it.
 */
export function RepeatsPanel({ L }: { L: LabData }) {
  const rides = useMemo(() => allRides(L), [L.rides]);
  const links = useMemo(() => workoutLinks(L.data.planned), [L.data.planned]);
  const groups = useMemo(() => repeatGroups(rides, links), [rides, links]);
  /** A tile's two lines: the kind of thing, and a heading short enough never to wrap. */
  const groupTile = (g: RepeatGroup): { kind: string; head: string } => {
    if (g.kind === 'workout') return { kind: 'The same workout', head: findWorkout(L.data.mine, g.workoutId!)?.name ?? 'From your calendar' };
    const t = median(g.rides.map((r) => (r.movingSeconds ?? r.seconds) / 3600)), w = median(g.rides.map(effortOf).filter((v) => v > 0));
    return { kind: `${g.indoors ? 'Indoor' : 'Outdoor'} rides`, head: `${t < 1 ? `${Math.round(t * 60)} min` : hm(t)}${w ? ` at ${Math.round(w / 5) * 5} W` : ''}` };
  };
  const groupName = (g: RepeatGroup) => {
    if (g.kind === 'workout') return findWorkout(L.data.mine, g.workoutId!)?.name ?? 'A workout from your calendar';
    const t = median(g.rides.map((r) => (r.movingSeconds ?? r.seconds) / 3600)), w = median(g.rides.map(effortOf).filter((v) => v > 0));
    return `${g.indoors ? 'Indoor' : 'Outdoor'} rides of about ${hm(t)}${w ? ` at about ${Math.round(w / 5) * 5} W` : ''}`;
  };
  // Opened from a ride's own page: start from that ride.
  const asked = readQuery().get('ride') ?? '';
  const [fromId, setFromId] = useState<string>(rides.some((r) => r.id === asked) ? asked : '');
  const fromRide = rides.find((r) => r.id === fromId);
  const noms = useMemo(() => (fromRide ? nominees(fromRide, rides, links) : []), [fromRide, rides, links]);
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => { setTicked(noms.filter((n) => !n.loose).slice(0, 6).map((n) => n.ride.id)); }, [fromId, noms.length]);
  // The attempts on show: a repeated thing, or the ride started from with the ones ticked.
  // One path in three steps (approved from the mockups, 1 Dec 2026): 1 choose what to look at, 2 every attempt,
  // 3 two of them over each other. Step 1 has two ways of choosing, and each remembers its own choice, so going to
  // "Start from one ride" and back returns to the tile last shown.
  type Sel = { key: string; name: string; ids: string[] };
  const [mode, setMode] = useState<'groups' | 'ride'>(asked && rides.some((r) => r.id === asked) ? 'ride' : 'groups');
  const [selG, setSelG] = useState<Sel | undefined>(undefined), [selR, setSelR] = useState<Sel | undefined>(undefined);
  const sel = mode === 'groups' ? selG : selR;
  useEffect(() => { if (!selG && groups[0]) setSelG({ key: groups[0].key, name: groupName(groups[0]), ids: groups[0].rides.map((r) => r.id) }); }, [groups.length]);
  const step2 = useRef<HTMLDivElement>(null);
  const toStep2 = () => setTimeout(() => step2.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  const [how, setHow] = useState(false);
  const attempts = useMemo(() => (sel ? sel.ids.map((id) => rides.find((r) => r.id === id)).filter((r): r is Ride => !!r).sort((a, b) => a.date.localeCompare(b.date)) : []), [sel, rides]);
  const [showAll, setShowAll] = useState(false);
  const [allRows, setAllRows] = useState(false);
  const first = useMemo(() => (attempts.length >= 2 ? [attempts[0].id, attempts[attempts.length - 1].id] as [string, string] : mode === 'groups' ? firstPair(rides, links)?.ids : undefined), [attempts, rides, links, mode]);
  const [ids, setIds] = useState<[string, string] | undefined>(first);
  useEffect(() => { setIds(first); }, [first?.[0], first?.[1]]);
  const [recs, setRecs] = useState<Record<string, ReturnType<typeof halfMinutes> | null>>({});
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    for (const id of ids ?? []) {
      if (id in recs) continue;
      void (async () => {
        // From this device first (the cache, then the kept file); only then, for a rider who has connected one, from the data service.
        let s: StreamSet | undefined = (await cachedRecording(id)) ?? (await recordingOf(id));
        if (!s) { try { const c = await credentials(); if (c) { const f = await fetchPowerStream(c, id); if (f.time?.length) s = await corrected(id, { id, ...f } as StreamSet); } } catch { /* said below: no recording to draw */ } }
        if (alive) setRecs((cur) => ({ ...cur, [id]: s ? halfMinutes(s) : null }));
      })();
    }
    return () => { alive = false; };
  }, [ids?.[0], ids?.[1]]);
  const idsOr = ids ?? (['', ''] as [string, string]);
  const [a, b] = idsOr.map((id) => rides.find((r) => r.id === id) ?? L.rides.find((r) => r.id === id));
  const ra = recs[idsOr[0]], rb = recs[idsOr[1]];
  // What ties the two together: the same library workout, rides alike in every measure the app has, or nothing.
  const kind = a && b ? pairKind(a, b, links) : 'different';
  const differ = a && b && kind === 'different' ? differences(a, b) : [];
  const workoutName = a && kind === 'same' ? findWorkout(L.data.mine, links.get(a.id)!)?.name : undefined;
  const end = Math.max(1, ...(ra ?? []).map((p) => p.t), ...(rb ?? []).map((p) => p.t));
  const ticks: Array<[number, string]> = Array.from({ length: Math.floor(end / (end > 120 ? 30 : end > 50 ? 10 : 5)) + 1 }, (_, i) => { const v = i * (end > 120 ? 30 : end > 50 ? 10 : 5); return [v, `${v} min`]; });
  const ser = (rec: typeof ra, key: 'w' | 'hr', color: string, later?: boolean): Series => ({ name: key, kind: 'line', pts: (rec ?? []).filter((p) => p[key] != null).map((p) => [p.t, p[key]!]), color, width: later ? 2 : 1.4, glow: later, area: later ? 0.1 : undefined });
  // Beats a minute the later ride ran below the earlier, half-minute by half-minute, where both have a reading.
  const hrB = new Map((rb ?? []).filter((p) => p.hr != null).map((p) => [p.t, p.hr!]));
  const saved = sameDay(a, b) || kind === 'different' ? [] : (ra ?? []).filter((p) => p.hr != null && hrB.has(p.t)).map((p) => [p.t, (dayN(a!.date, b!.date) >= 0 ? p.hr! - hrB.get(p.t)! : hrB.get(p.t)! - p.hr!)] as [number, number]);
  const savedAvg = saved.length ? saved.reduce((q, v) => q + v[1], 0) / saved.length : undefined;
  // The efforts of the later ride: stretches of two minutes or more at 90% of FTP or above, on the half-minute averages.
  const cmpFtp = knownFtp(L.profile) ?? 0;
  const later = a && b && dayN(a.date, b.date) >= 0 ? rb : ra, earlier = later === rb ? ra : rb;
  const efforts = (() => {
    const out: Array<{ x0: number; x1: number; label: string; w: number; hr?: number; w0?: number; hr0?: number; rise?: number }> = [];
    if (!later || !(cmpFtp > 0)) return out;
    const avg = (rec: typeof ra, x0: number, x1: number, key: 'w' | 'hr') => { const v = (rec ?? []).filter((q) => q.t >= x0 && q.t < x1 && q[key] != null).map((q) => q[key]!); return v.length ? v.reduce((q, z) => q + z, 0) / v.length : undefined; };
    let start = -1;
    const close = (end: number) => { if (start >= 0 && end - start >= 2) { const hrs = later.filter((q) => q.t >= start && q.t < end && q.hr != null).map((q) => q.hr!); out.push({ x0: start, x1: end, label: `${out.length + 1}`, w: avg(later, start, end, 'w')!, hr: avg(later, start, end, 'hr'), w0: avg(earlier, start, end, 'w'), hr0: avg(earlier, start, end, 'hr'), rise: hrs.length > 1 ? hrs[hrs.length - 1] - hrs[0] : undefined }); } start = -1; };
    for (const q of later) { if ((q.w ?? 0) >= 0.9 * cmpFtp) { if (start < 0) start = q.t; } else close(q.t); }
    close((later[later.length - 1]?.t ?? 0) + 0.5);
    return out.slice(0, 24);
  })();
  const hasW = [ra, rb].some((r) => r?.some((p) => p.w != null)), hasHr = [ra, rb].some((r) => r?.some((p) => p.hr != null));
  const pick = (which: 0 | 1) => (
    <label class="lc-pick">{which ? 'against' : 'Compare'} <select value={idsOr[which]} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setIds(which ? [idsOr[0], v] : [v, idsOr[1]]); }}>
      {which === 0 || !a ? [...rides].reverse().map((r) => <option key={r.id} value={r.id}>{optionText(r)}</option>)
        : (['same', 'alike', 'different'] as const).map((k) => { const l = sortedFor(a, rides, links).filter((x) => x.kind === k); return l.length ? <optgroup key={k} label={k === 'same' ? 'The same workout' : k === 'alike' ? 'Alike in place, length and effort' : 'Other rides (not a like-for-like comparison)'}>{l.map((x) => <option key={x.ride.id} value={x.ride.id}>{optionText(x.ride)}</option>)}</optgroup> : null; })}</select></label>
  );
  const pa = at != null ? ra?.find((p) => p.t === at) : undefined, pb = at != null ? rb?.find((p) => p.t === at) : undefined;
  const dW = a?.averagePower && b?.averagePower ? b.averagePower - a.averagePower : undefined, dH = a?.averageHr && b?.averageHr ? b.averageHr - a.averageHr : undefined;
  const loading = ra === undefined || rb === undefined, missing = ra === null || rb === null;
  const span = (l: Ride[]) => (l.length ? `${shortIn(l[0].date, L.t)} to ${shortIn(l[l.length - 1].date, L.t)}` : '');
  const wpb = (r: Ride) => (effortOf(r) && r.averageHr ? effortOf(r) / r.averageHr : undefined);
  const lay = (id: string) => { if (idsOr.includes(id)) return; const next = [idsOr[1], id].sort((x, y) => (rides.find((r) => r.id === x)?.date ?? '').localeCompare(rides.find((r) => r.id === y)?.date ?? '')) as [string, string]; setIds(next); };
  const change = attempts.length >= 2 ? improvementWords(improvement(attempts[0], attempts[attempts.length - 1])) : '';
  return (<>
    <div class="lc-deep lc-vs hi-step">
      <p class="lc-ctx" style="margin:0">Things you have done more than once · every attempt, and two of them displayed over each other</p>
      <h3 class="hi-h"><i>1</i>Choose what to look at <em>{mode === 'groups' ? 'Press one. Steps 2 and 3 below show it. Lengths and watts are about.' : 'Pick a ride and Antogo puts forward the rides to compare it with.'}</em></h3>
      <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Choose by"><button role="radio" aria-checked={mode === 'groups'} class={mode === 'groups' ? 'on' : ''} onClick={() => setMode('groups')}>Something I have repeated</button><button role="radio" aria-checked={mode === 'ride'} class={mode === 'ride' ? 'on' : ''} onClick={() => setMode('ride')}>Start from one ride</button></div>
      <div class="lc-howto"><button class="lnk" aria-expanded={how} onClick={() => setHow(!how)}>How to read this {how ? '‹' : '›'}</button>
        {how && <div class="lc-how"><span><b>Something I have repeated</b> lists the things you have done more than once, across all your history: a workout tied to rides by your calendar, or rides alike in place, length and effort. Rides are never matched by name. Each tile gives how many times, the dates of the first and the latest, and a last line such as <b>“15 W more at 10 beats higher”</b>. That line sets your <b>latest</b> attempt against your <b>first</b>: here the latest was ridden at 15 W more power, with an average heart rate 10 beats higher. More power at the same or a lower heart rate is fitness; more power at a higher heart rate is simply a harder ride. <b>Start from one ride</b> lets you pick any ride, and Antogo puts forward the rides most like it. <b>Step 2</b> lists every attempt of what you chose, in order. <b>Step 3</b> draws two of them over each other; press Display on a row in step 2 to swap one in.</span></div>}
      </div>
      {mode === 'groups' ? (groups.length === 0 ? <p class="lb-note" style="margin:0">Nothing yet: no workout has been ridden twice from your calendar, and no two rides are alike in place, length and effort. “Start from one ride” offers the nearest rides, marked as loose matches.</p> : <>
        <div class="hi-groups">
          {(showAll ? groups : groups.slice(0, 8)).map((g) => { const words = improvementWords(improvement(g.rides[0], g.rides[g.rides.length - 1])), on = selG?.key === g.key, t = groupTile(g); return (
            <button key={g.key} class={`hi-group${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { setSelG({ key: g.key, name: groupName(g), ids: g.rides.map((r) => r.id) }); toStep2(); }}>
              {on && <i class="hi-tag">Showing</i>}<u>{t.kind} · {g.rides.length} times</u><b>{t.head}</b><span>{span(g.rides)}</span>{words && <small>{words}</small>}
            </button>); })}
        </div>
        {groups.length > 8 && <p style="margin:0"><button class="btn sm quiet" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${groups.length}`}</button></p>}
      </>) : <>
      <label class="lc-pick">Start from <select value={fromId} onChange={(e) => setFromId((e.target as HTMLSelectElement).value)}><option value="">Choose a ride…</option>{[...rides].reverse().map((r) => <option key={r.id} value={r.id}>{optionText(r)}</option>)}</select></label>
      {fromRide && (noms.length === 0 ? <p class="lb-note" style="margin:0">There is no other ride to set beside this one yet.</p> : <>
        <div class="hi-noms" role="group" aria-label="Rides put forward to compare">
          {noms.map((n) => { const on = ticked.includes(n.ride.id); return (
            <label key={n.ride.id} class={`hi-nom${n.loose ? ' loose' : ''}`}><input type="checkbox" checked={on} onChange={() => setTicked(on ? ticked.filter((x) => x !== n.ride.id) : [...ticked, n.ride.id])} />
              <span><b>{optionText(n.ride)}</b><small>{n.loose ? `A loose match: ${n.why}` : n.why.charAt(0).toUpperCase() + n.why.slice(1)}</small></span></label>); })}
        </div>
        {noms.every((n) => n.loose) && <p class="lb-note" style="margin:0">Antogo looked through all your rides and found none like this one in place, length and effort. These are the nearest, and a comparison with them is not like for like.</p>}
        <p style="margin:0"><button class="btn sm primary" disabled={!ticked.length} onClick={() => { setSelR({ key: `r:${fromId}:${ticked.join(',')}`, name: `${short(fromRide.date)} · ${fromRide.name}, and the rides chosen`, ids: [fromId, ...ticked] }); toStep2(); }}>Compare {ticked.length === 1 ? 'these two' : `these ${ticked.length + 1}`}</button></p>
      </>)}
      </>}
    </div>

    {attempts.length < 2 && <div class="lc-deep lc-vs hi-step wait" ref={step2}><h3 class="hi-h"><i>2</i>Every attempt, in order</h3><p class="lb-note" style="margin:0">{mode === 'ride' ? 'Choose a ride in step 1, then press Compare.' : 'Choose a tile in step 1.'}</p></div>}
    {attempts.length >= 2 && <div class="lc-deep lc-vs hi-step" ref={step2}>
      <h3 class="hi-h"><i>2</i>Every attempt, in order <em>{sel!.name} · {attempts.length} attempts</em></h3>
      <p class="hi-lead" style="margin:0">{plural(attempts.length, 'ride')}, {plural(Math.abs(dayN(attempts[0].date, attempts[attempts.length - 1].date)), 'day')} from first to last{change ? <>: <b>{change}</b>.</> : '.'}</p>
      <div class="hi-trend">
        {attempts.some(effortOf) && <Scope title="Power · each attempt" label="Power of each attempt, in order" height={150} x0={0} x1={attempts.length - 1} xTicks={attempts.map((r, i) => [i, short(r.date)] as [number, string]).filter((_, i) => attempts.length <= 8 || i % Math.ceil(attempts.length / 8) === 0)} yUnit="W" series={[{ name: 'Power', kind: 'line', pts: attempts.map((r, i) => [i, effortOf(r)] as [number, number]).filter((q) => q[1] > 0), color: C.gold, width: 2.2, glow: true }, { name: 'Power', kind: 'dots', pts: attempts.map((r, i) => [i, effortOf(r)] as [number, number]).filter((q) => q[1] > 0), color: C.gold, width: 3 }]} />}
        {attempts.some((r) => r.averageHr) && <Scope title="Heart rate · each attempt" label="Average heart rate of each attempt, in order" height={150} x0={0} x1={attempts.length - 1} xTicks={attempts.map((r, i) => [i, short(r.date)] as [number, string]).filter((_, i) => attempts.length <= 8 || i % Math.ceil(attempts.length / 8) === 0)} yUnit="bpm" series={[{ name: 'Heart rate', kind: 'line', pts: attempts.filter((r) => r.averageHr).map((r) => [attempts.indexOf(r), r.averageHr!] as [number, number]), color: C.sprint, width: 2.2, glow: true }, { name: 'Heart rate', kind: 'dots', pts: attempts.filter((r) => r.averageHr).map((r) => [attempts.indexOf(r), r.averageHr!] as [number, number]), color: C.sprint, width: 3 }]} />}
      </div>
      <div class="zn-table"><table>
        <thead><tr><th>Date</th><th>Ride</th><th class="r">Length</th><th class="r">Power</th><th class="r">Heart rate</th><th class="r">Watts per beat</th><th class="r">Display</th></tr></thead>
        <tbody>{(allRows || attempts.length <= 12 ? attempts : attempts.slice(-12)).map((r) => <tr key={r.id}><td>{short(r.date)}{r.date.slice(0, 4) !== L.t.slice(0, 4) ? ` ${r.date.slice(0, 4)}` : ''}</td><td><a href={`#/rides/${r.id}`}>{r.name}</a></td><td class="r num">{hm((r.movingSeconds ?? r.seconds) / 3600)}</td><td class="r num"><b>{effortOf(r) ? `${Math.round(effortOf(r))} W` : '–'}</b></td><td class="r num">{r.averageHr ? `${Math.round(r.averageHr)} bpm` : '–'}</td><td class="r num">{wpb(r) ? wpb(r)!.toFixed(2) : '–'}</td>
          <td class="r"><button class={`btn sm${idsOr.includes(r.id) ? ' primary' : ' quiet'}`} aria-pressed={idsOr.includes(r.id)} onClick={() => lay(r.id)}>{idsOr.includes(r.id) ? 'Shown below' : 'Display'}</button></td></tr>)}</tbody>
      </table></div>
      {attempts.length > 12 && <p style="margin:0"><button class="btn sm quiet" onClick={() => setAllRows(!allRows)}>{allRows ? 'Show the newest 12' : `Show all ${attempts.length}`}</button>{!allRows && <span class="lb-note"> The newest 12 are listed; the charts above show every one.</span>}</p>}
      <p class="lb-note" style="margin:0">Power is {family() === 'effective' ? 'Effective Power' : 'weighted power'} where the ride has it, else average power. Watts per beat is that power over average heart rate: rising across attempts of the same work is fitness. Two attempts are displayed over each other in step 3; press Display on another row to swap it in.</p>
    </div>}

    {!ids ? <div class="lc-deep lc-vs hi-step wait"><h3 class="hi-h"><i>3</i>Two attempts, displayed over each other</h3><p class="lb-note" style="margin:0">{mode === 'ride' ? 'Choose a ride in step 1, then press Compare.' : 'Two rides with power or heart rate are needed to compare.'}</p></div> : <>
    <div class="lc-deep lc-vs hi-step" style="padding-bottom:10px"><h3 class="hi-h"><i>3</i>Two attempts, displayed over each other</h3>
      {sel && attempts.length >= 2 && first && ids.some((id) => !sel.ids.includes(id)) && <div class="hi-ban"><span><b>{ids.filter((id) => !sel.ids.includes(id)).map((id) => { const r = rides.find((q) => q.id === id); return r ? `${short(r.date)} · ${r.name}` : 'A ride'; }).join(' and ')}</b> {ids.filter((id) => !sel.ids.includes(id)).length > 1 ? 'are' : 'is'} not among these {attempts.length} attempts.</span><button class="btn sm" onClick={() => setIds(first)}>‹ Back to the first and latest of these</button></div>}
      <div class="lc-picks" style="margin-top:0">{pick(0)}{pick(1)}<span class="faint small">Either can be changed to any ride.</span></div>
    </div>
    <ChartShell
      context={<>Two efforts, displayed over each other</>}
      lead={a && b ? <>{kind === 'same' ? <>The same workout{workoutName ? <>, <b>{workoutName}</b></> : null}, {plural(Math.abs(dayN(a.date, b.date)), 'day')} apart</> : kind === 'alike' ? <>Two rides alike in place, length and effort, {plural(Math.abs(dayN(a.date, b.date)), 'day')} apart</> : <>Two different rides, {short(a.date)} and {short(b.date)} ({differ.join('; ')})</>}{dW != null ? <>: average power {Math.abs(dW) < 1.5 ? 'the same' : `${Math.round(Math.abs(dW))} W ${dW > 0 ? 'higher' : 'lower'}`} the second time</> : null}{dH != null ? <>{dW != null ? ', ' : ': '}average heart rate <b>{Math.abs(dH) < 1 ? 'the same' : `${plural(Math.round(Math.abs(dH)), 'beat')} ${dH > 0 ? 'higher' : 'lower'}`}</b></> : null}.</> : <>Choose two rides.</>}
      readout={<>
        <div class="lc-when">{at != null ? `${plural(at, 'minute')} in` : 'The whole of each ride'}</div>
        <Kv rows={[
          { name: a ? `${short(a.date)}` : 'First', value: at != null ? `${pa?.w != null ? `${Math.round(pa.w)} W` : '–'} · ${pa?.hr != null ? `${Math.round(pa.hr)} bpm` : '–'}` : `${a?.averagePower ? `${Math.round(a.averagePower)} W` : '–'} · ${a?.averageHr ? `${Math.round(a.averageHr)} bpm` : '–'}`, color: C.grey, dash: '5 3' },
          { name: b ? `${short(b.date)}` : 'Second', value: at != null ? `${pb?.w != null ? `${Math.round(pb.w)} W` : '–'} · ${pb?.hr != null ? `${Math.round(pb.hr)} bpm` : '–'}` : `${b?.averagePower ? `${Math.round(b.averagePower)} W` : '–'} · ${b?.averageHr ? `${Math.round(b.averageHr)} bpm` : '–'}`, color: C.gold },
        ]} />
        {a && <p><a href={`#/rides/${a.id}`}>Open {short(a.date)}</a>{b && <> · <a href={`#/rides/${b.id}`}>Open {short(b.date)}</a></>}</p>}
        {loading && <p>Reading the two recordings…</p>}
        {missing && <p>A ride here has no recording that could be read, so only its totals can be compared.</p>}
      </>}
      legend={<><Legend items={[{ name: a ? `${short(a.date)} · ${a.name}` : 'First', color: C.grey }, { name: b ? `${short(b.date)} · ${b.name}` : 'Second', color: C.gold }, ...(saved.length ? [{ name: 'Heartbeats saved', color: C.good, kind: 'block' as const }] : [])]} /></>}
      how={<>Two rides displayed over each other from their starts, averaged over each half-minute so they can be read. The gray line is the first ride chosen, the colored line the second. Power is above, heart rate below, and beneath them the beats a minute the later ride ran under the earlier: green where it cost fewer, orange where more. Run a finger across to read both at any minute.</>}
      plain={<>When the power lines sit together and the colored heart-rate line sits under the gray one, the same work cost your heart less the second time. That is fitness you can see. It is a fair comparison only for rides done the same way: the same workout, indoors, is best.{kind === 'different' ? ' These two were not ridden alike, so no beats saved are worked out for them.' : ''} Rides are never matched by name: a bike computer names every ride from one town alike.</>}
      question={{ id: 'fitter', ask: 'Am I getting fitter?' }}
    >
      {hasW && <div><h3 class="lc-sub">Power <em>half-minute averages</em></h3><Scope label="Power through the two rides" height={200} x0={0} x1={end} xTicks={ticks} yUnit="W" yMin={0} marks={efforts} series={[ser(ra, 'w', C.grey), ser(rb, 'w', C.gold, true)]} snap={(rb ?? ra ?? []).map((p) => p.t)} at={at} onAt={setAt} /></div>}
      {hasHr && <div><h3 class="lc-sub">Heart rate <em>half-minute averages</em></h3><Scope label="Heart rate through the two rides" height={200} x0={0} x1={end} xTicks={ticks} yUnit="bpm" marks={efforts.map((e) => ({ x0: e.x0, x1: e.x1 }))} series={[ser(ra, 'hr', C.grey), ser(rb, 'hr', C.sprint, true)]} snap={(rb ?? ra ?? []).map((p) => p.t)} at={at} onAt={setAt} /></div>}
      {saved.length > 4 && <Scope title={`Heartbeats saved · the later ride below the earlier${savedAvg != null ? ` · ${sg(savedAvg, 1)} a minute on average` : ''}`} label="Heart rate of the earlier ride less the later, through the ride" height={150} x0={0} x1={end} xTicks={ticks} yUnit="bpm" series={[{ name: 'Heartbeats saved', kind: 'bars', pts: saved, color: C.good, barW: 0.5, opacity: 0.85, colorAt: (y) => (y >= 0 ? C.good : C.watch) }]} rules={[{ y: 0, color: C.grey2, dash: '0' }]} snap={saved.map((p) => p[0])} at={at} onAt={setAt} yFmt={(v) => sg(v)} />}
      {efforts.length > 0 && <div><h3 class="lc-sub">Effort by effort <em>the later ride’s stretches of two minutes or more at 90% of FTP or above, each against the same minutes of the earlier ride</em></h3>
        <div class="lc-tw" style="margin:0"><table>
          <thead><tr><th>Effort</th><th>Minutes</th><th>Power, later</th><th>Power, earlier</th><th>Heart rate, later</th><th>Heart rate, earlier</th><th>Beats saved</th><th>Rise within it</th></tr></thead>
          <tbody>{efforts.map((e) => <tr key={e.label}><td>{e.label}</td><td>{e.x0}–{e.x1}</td><td>{Math.round(e.w)} W</td><td>{e.w0 != null ? `${Math.round(e.w0)} W` : '–'}</td><td>{e.hr != null ? `${Math.round(e.hr)} bpm` : '–'}</td><td>{e.hr0 != null ? `${Math.round(e.hr0)} bpm` : '–'}</td>
            <td style={e.hr != null && e.hr0 != null ? `color:${asText(e.hr0 - e.hr >= 0 ? C.good : C.watch)};font-weight:600` : ''}>{e.hr != null && e.hr0 != null ? sg(e.hr0 - e.hr, 1) : '–'}</td><td>{e.rise != null ? `${sg(e.rise)} bpm` : '–'}</td></tr>)}</tbody>
        </table></div></div>}
      {!hasW && !hasHr && !loading && <p class="lb-note">Neither ride has a recording that could be read.</p>}
    </ChartShell></>}
  </>);
}

export const compareChart: LabChart = {
  id: 'compare', name: 'Have I improved?', about: 'A plain answer for the period you choose against the one before it, on four kinds of evidence: the power you hold, what the same work costs, how you last, and the same thing done again.', question: 'fitter', words: 'compare two rides same workout repeat overlay against earlier comparable improved better fitter progress',
  ready: (L) => {
    const n = L.rides.filter((r) => r.sport === 'ride' && (r.averageHr || r.averagePower)).length;
    return n >= 2 ? { state: 'ok' } : n ? { state: 'some', so: 'Your data so far: 1 of the 2 rides a comparison needs' } : { state: 'none', why: 'Needs two rides with power or heart rate' };
  },
  tile: (L) => {
    const R = improved(L.rides, L.curves, workoutLinks(L.data.planned), L.from, L.to, L.earliest);
    const judged = R.lines.filter((l) => l.reading !== 'few');
    const score = (r: string) => (r === 'up' ? 1 : r === 'down' ? -1 : 0);
    return { mini: <Mini label="Each kind of evidence: above the line improved, below it slipped" lines={[{ vals: R.lines.map((l) => (l.reading === 'few' ? null : score(l.reading))), color: C.gold, width: 1.8 }]} />,
      figure: R.verdict === 'yes' ? 'Yes' : R.verdict === 'no' ? 'No' : R.verdict === 'part' ? 'In part' : R.verdict === 'same' ? 'The same' : undefined,
      label: judged.length ? `${periodWords(L)} against the same time before, on ${plural(judged.length, 'kind')} of evidence` : 'not enough like-for-like riding to judge yet' };
  },
  Page: ImprovedPage,
};

