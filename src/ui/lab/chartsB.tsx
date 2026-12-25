import { sixties } from '../../engine/sixty';
import { drawn, shown } from '../../player/shown';
import { metricNames, midSentence, rideLoad } from '../../engine/metrics';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays } from '../../engine/load';
import { dailyLoad, rollingDays, weekStarts, weekStreak, weeklyZones } from '../../engine/progress';
import { MIX_RIDES, RECORD_EFFORTS, zoneMix, zoneRides } from '../../engine/progressMore';
import { CLIMB, carried, climbSeconds, wkgSplit } from '../../engine/weightPower';
import { morningsAfter } from '../../engine/mornings';
import { workoutStats } from '../../engine/workout';
import { ladderTops, rideHrZones, ridePowerZones, zoneAt, zoneEdges } from '../../engine/zones';
import { hasPowerHistory } from '../../engine/hrRecords';
import { knownFtp, rideFtp } from '../../engine/known';
import { fmtValue, inRange } from '../../engine/measures';
import { PERIOD_SPAN, readings } from '../../engine/lab';
import { findWorkout } from '../store';
import { workoutLinks } from '../../engine/compareRides';
import type { Family } from '../../engine/types';
import { weekStart } from '../derived';
import { go } from '../router';
import { useWidth } from '../useWidth';
import { fitAxisLabels } from '../axisLabels';
import { dayNumbers } from '../screens/Progress';
import { ChartShell, Kv, Legend, Pill, Scope, type Rule, type Series } from './Scope';
import { SOURCE_CHANGED, SOURCE_MARK, sourceChangedWords } from '../../engine/sourceMarks';
import { C, ZC, KIND_C, KIND_NAME, type Kind } from './look';
import { KIND_MINUTES, KIND_SHARE, dayKindName, sessionKind } from '../../engine/labMore';
import { BIN_N, BIN_W, RUN_SMOOTH, hrAtPower, sumBins, sumPh } from '../../engine/rideDetail';
import { ZoneCheck } from './ZoneCheck';
import { ZoneEffort } from './ZoneEffort';
import type { Ride } from '../../engine/types';
import type { LabChart } from './types';
import type { LabData } from './useLab';
import { Mini, dayN, dayTicks, hm, longDay, plural, sample, sg, short, shortIn } from './util';
import { asText } from '../textColor';

const periodWords = (L: LabData) => (L.period === 'custom' ? 'these dates' : L.period === 'plan' ? 'this plan' : L.period === 'all' ? 'all your history' : `these ${PERIOD_SPAN[L.period]}`);
const ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];

// ---------- time in zones: every week above, the chosen weeks against the plan below ----------

function zoneWeeks(L: LabData) { return weeklyZones(L.rides, weekStart(L.from), L.to, (d) => weekStart(d)); }

const KINDS5 = [
  { name: 'Endurance', zones: [0, 1], color: C.end }, { name: 'Tempo, sweet spot', zones: [2], color: C.tempo }, { name: 'Threshold', zones: [3], color: C.thr },
  { name: 'VO2max', zones: [4], color: C.vo2 }, { name: 'Sprint', zones: [5, 6], color: C.sprint },
];
/** Points of difference between what was ridden and what was asked that are worth a headline. A stated general rule. */
const SHARE_GAP = 2.5;

function ZonesPage({ L }: { L: LabData }) {
  // Sorted by power, by heart rate or by breathing (28 Nov 2026). Power is offered to a rider with a power meter;
  // breathing to one whose tests have read both breathing thresholds.
  const hasPower = hasPowerHistory(L.rides);
  const ftp0 = knownFtp(L.profile) ?? 0;
  const bTests = useMemo(() => L.tests.map((q) => ({ date: q.date, v1: q.result?.breath?.vt1?.watts, v2: q.result?.breath?.vt2?.watts })).filter((q): q is { date: string; v1: number; v2: number } => !!q.v1 && !!q.v2 && q.v2 > q.v1).sort((a, b) => (a.date < b.date ? -1 : 1)), [L.tests]);
  const canBreath = hasPower && ftp0 > 0 && bTests.length > 0;
  const [want, setWant] = useState<'power' | 'hr' | 'breath'>('power');
  const basis: 'power' | 'hr' | 'breath' = !hasPower ? 'hr' : want === 'breath' && !canBreath ? 'power' : want;
  const power = basis === 'power';
  const weeks = useMemo(() => {
    if (basis === 'power') return zoneWeeks(L);
    const out = weekStarts(weekStart(L.from), L.to, (d) => weekStart(d)).map((start) => ({ start, seconds: [0, 0, 0, 0, 0, 0, 0] }));
    const idx = new Map(out.map((w, i) => [w.start, i]));
    if (basis === 'hr') {
      for (const r of L.rides) { const i = idx.get(weekStart(r.date)); if (r.sport !== 'ride' || i == null || r.date > L.to || !r.hrZoneSeconds) continue; r.hrZoneSeconds.forEach((sec, k) => { out[i].seconds[Math.min(4, k)] += sec ?? 0; }); }
    } else {
      // Each ride's time at every 10 watts, sorted with the thresholds of the newest test on or before it.
      for (const c of L.curves) { const i = idx.get(weekStart(c.date)); const tt = [...bTests].reverse().find((q) => q.date <= c.date); if (!c.bins || i == null || c.date > L.to || !tt) continue; c.bins.forEach((sec, b) => { const mid = (b + 0.5) * BIN_W; if (mid >= 30) out[i].seconds[mid < tt.v1 ? 0 : mid < tt.v2 ? 1 : 2] += sec; }); }
    }
    return out;
  }, [basis, L.rides, L.curves, L.from, L.to, bTests]);
  const bNow = bTests[bTests.length - 1];
  const ladder = basis === 'power' ? ridePowerZones(L.profile) : basis === 'hr' ? rideHrZones(L.profile)
    : [{ n: 1, name: 'Below the first threshold', low: 0.3, high: bNow.v1 / ftp0 }, { n: 2, name: 'Between the two', low: bNow.v1 / ftp0, high: bNow.v2 / ftp0 }, { n: 3, name: 'Above the second', low: bNow.v2 / ftp0, high: Infinity }];
  const nz = Math.min(7, ladder.length);
  const zc = basis === 'breath' ? [C.end, C.thr, C.sprint] : ZC;
  const zname = (z: number) => (basis === 'breath' ? ladder[z].name : `Zone ${z + 1} · ${ZONE_NAMES[z]}`);
  const [at, setAt] = useState<number | null>(null);
  // The week the measured weeks end at, kept by its date; none chosen means the newest week. It was kept as a place in
  // the list, set once when the page opened, so changing the period (or the list growing as rides were read) left the
  // bracket on whichever week now stood at that place: Todd found it on Aug 9 to Sep 5 without having chosen it
  // (29 Nov 2026). A new period starts again at the newest week.
  const [endWeek, setEndWeek] = useState<string | null>(null);
  useEffect(() => { setEndWeek(null); }, [L.from, L.to]);
  const endAt = endWeek ? weeks.findIndex((wk) => wk.start === endWeek) : -1, end = endAt >= 0 ? endAt : weeks.length - 1;
  const setEnd = (k: number) => setEndWeek(k >= weeks.length - 1 ? null : weeks[k]?.start ?? null);
  // The weeks measured (28 Nov 2026): one choice for the whole page. 0 is every week of the period.
  const [span, setSpan] = useState<0 | 1 | 4 | 8>(4);
  const last = span === 0 ? weeks.length - 1 : Math.min(end, weeks.length - 1), first = span === 0 ? 0 : Math.max(0, last - span + 1);
  // The same number of weeks just before the ones chosen, to set them against.
  const before = first > 0 ? weeks.slice(Math.max(0, first - (last - first + 1)), first) : [];
  const [zsel, setZsel] = useState<number>(-1);
  const chosen = weeks.slice(first, last + 1);
  const [ref, W] = useWidth<HTMLDivElement>(720);
  const top = (z: number) => (isFinite(ladder[z].high) ? ladder[z].high : ladder[z].low + (basis === 'hr' ? 0.08 : 0.3));
  // Every 10 watts, where the rides' recordings have been read (28 Nov 2026): offered once four-fifths of the period's rides with power have been.
  const ftpNow = ftp0;
  const fineData = useMemo(() => {
    const inP = L.curves.filter((c) => c.date >= weekStart(L.from) && c.date <= L.to && c.w?.some((v) => v > 0));
    const read = inP.filter((c) => c.bins);
    const by = new Map<string, number[][]>();
    for (const c of read) { const k = weekStart(c.date); const l = by.get(k) ?? []; l.push(c.bins!); by.set(k, l); }
    const ftpBy = new Map<string, number>();
    for (const r of [...L.rides].sort((a, b) => (a.date < b.date ? -1 : 1))) if (r.ftpAtRide && r.date >= weekStart(L.from) && r.date <= L.to) ftpBy.set(weekStart(r.date), r.ftpAtRide);
    return { rides: inP.length, read: read.length, weeks: new Map([...by].map(([k, l]) => [k, sumBins(l)])), ftpBy };
  }, [L.curves, L.rides, L.from, L.to]);
  const canFine = power && ftpNow > 0 && fineData.rides > 0 && fineData.read / fineData.rides >= 0.8;
  const [wantFine, setWantFine] = useState(true);
  const fine = canFine && wantFine;
  const bLo = Math.max(1, Math.floor(0.3 * ftpNow / BIN_W)), bHi = Math.min(BIN_N, Math.ceil(1.5 * ftpNow / BIN_W));
  const fineOf = (start: string) => { const b = fineData.weeks.get(start); const out: number[] = []; if (!b) return out; for (let k = bLo; k < bHi; k++) out.push(b[k] ?? 0); for (let k = bHi; k < BIN_N; k++) out[out.length - 1] += b[k] ?? 0; return out; };
  const fineWeeks = useMemo(() => (fine ? weeks.map((wk) => fineOf(wk.start)) : []), [fine, weeks, fineData]);
  const fineMax = Math.max(1, ...fineWeeks.flat());
  const zoneOfBin = (j: number) => Math.min(nz - 1, zoneAt((bLo + j + 0.5) * BIN_W, ftpNow, ridePowerZones(L.profile)) - 1);
  const lo0 = fine ? bLo * BIN_W / ftpNow : basis !== 'hr' ? 0.3 : Math.max(0.5, ladder[0].high - 0.15), hiAll = fine ? bHi * BIN_W / ftpNow : top(nz - 1);
  const side = W >= 620 ? 120 : 0;
  const padL = 104, padR = 10 + side, padT = 30, padB = 24, H = 340, pw = Math.max(10, W - padL - padR), ph = H - padT - padB;
  const Y = (f: number) => padT + ph - (Math.max(lo0, Math.min(hiAll, f)) - lo0) / (hiAll - lo0) * ph;
  const cw = pw / Math.max(1, weeks.length);
  const max = Math.max(1, ...weeks.flatMap((w) => w.seconds.slice(0, nz)));
  const w = at != null ? weeks[at] : undefined;
  const sum = (ws: typeof weeks) => { const t = [0, 0, 0, 0, 0, 0, 0]; for (const x of ws) x.seconds.forEach((s, z) => { t[z] += s; }); return t; };
  const done = sum(chosen), doneAll = done.reduce((a, b) => a + b, 0);
  const was = sum(before), wasAll = was.reduce((a, b) => a + b, 0);
  // What the calendar asked for in the chosen weeks: each planned ride's steps, sorted into the same zones.
  const planned = useMemo(() => {
    const t = [0, 0, 0, 0, 0, 0, 0, 0];
    if (!chosen.length) return t;
    const a = chosen[0].start, b = addDays(chosen[chosen.length - 1].start, 6);
    const held = new Set<string>();
    for (const p of L.data.planned) {
      const d = p.plannedFor ?? p.date;
      if (d < a || d > b) continue;
      const wk = findWorkout(L.data.mine, p.workoutId);
      if (!wk || wk.kind !== 'ride') continue;
      held.add(weekStart(d));
      // A ramp with no FTP known is in no zone.
      if (shown(wk, L.profile).load != null) workoutStats(drawn(wk, L.profile, p).blocks).zoneSeconds.forEach((s, z) => { t[Math.min(nz - 1, z)] += s; });
    }
    t[7] = held.size;
    return t;
  }, [L.data.planned, L.data.mine, first, last, weeks.length]);
  const plannedWeeks = planned[7];
  const plannedAll = planned.slice(0, 7).reduce((a, b) => a + b, 0);
  const mixRides = zoneRides(L.rides, weekStart(L.from), L.to), mix = zoneMix(weeks, mixRides);
  const sideMax = Math.max(1, ...done.slice(0, nz));
  const h1 = (s: number) => (s / 3600).toFixed(1);
  const ftp = knownFtp(L.profile);
  const kinds = (nz > 5 ? KINDS5 : KINDS5.slice(0, 4).map((k, i) => ({ ...k, zones: i === 0 ? [0, 1] : [i + 1] }))).map((k) => {
    const you = k.zones.reduce((a, z) => a + (done[z] ?? 0), 0), plan = k.zones.reduce((a, z) => a + (planned[z] ?? 0), 0);
    return { ...k, you, plan, youPct: doneAll ? you / doneAll * 100 : 0, planPct: plannedAll ? plan / plannedAll * 100 : 0 };
  });
  const gap = plannedAll && doneAll && plannedWeeks >= chosen.length ? [...kinds].sort((p, q) => Math.abs(q.youPct - q.planPct) - Math.abs(p.youPct - p.planPct))[0] : undefined;
  const gapPts = gap ? gap.youPct - gap.planPct : 0;
  const shareMax = Math.max(1, ...kinds.flatMap((k) => [k.youPct, k.planPct]));
  const move = (e: PointerEvent) => { const box = (e.currentTarget as SVGElement).getBoundingClientRect(); const k = Math.floor(((e.clientX - box.left) / box.width * W - padL) / cw); setAt(k >= 0 && k < weeks.length ? k : null); };
  const chosenLabel = chosen.length ? `${plural(chosen.length, 'week')} · ${shortIn(chosen[0].start, L.t)} to ${shortIn(addDays(chosen[chosen.length - 1].start, 6), L.t)}` : '';

  // 3 · Are my zones right? (28 Nov 2026) Power zones against heart-rate zones on the same seconds, over the weeks measured,
  // with the zones as they are set now.
  const a0 = chosen[0]?.start ?? '', b0 = chosen.length ? addDays(chosen[chosen.length - 1].start, 6) : '';
  const p0 = before[0]?.start ?? '', p1 = before.length ? addDays(before[before.length - 1].start, 6) : '';
  const grid = useMemo(() => sumPh(L.curves.filter((c) => c.date >= a0 && c.date <= b0).map((c) => c.ph)), [L.curves, a0, b0]);
  const gridWas = useMemo(() => sumPh(L.curves.filter((c) => !!p0 && c.date >= p0 && c.date <= p1).map((c) => c.ph)), [L.curves, p0, p1]);
  const pLadder = ridePowerZones(L.profile), hLadder = rideHrZones(L.profile), lthr = L.profile.lthr ?? 0;
  const pTops = pLadder.slice(0, -1).map((z) => z.high), pTopsW = ladderTops(pLadder, ftp0), hTopsB = ladderTops(hLadder, lthr);
  // The page's heart-rate zones are given by the first beat of the zone above.
  const hNext = useMemo(() => hTopsB.map((t) => t + 1), [hTopsB.join()]);
  // Judged from steady riding only (29 Nov 2026): each steady stretch of the weeks measured, and the boundaries to read off them.
  // "Are my zones right?" is a question about now (Todd, 1 Dec 2026), so it does not follow the page's period or the
  // weeks chosen above: it looks back from today, 12 weeks unless the rider chooses otherwise, and always sorts the
  // riding by the zones as they are set now. A new FTP changes the zones, not the body, so recent riding still answers.
  const [zBack, setZBack] = useState<4 | 12 | 26 | 52>(12);
  const z0 = addDays(L.t, -(zBack * 7 - 1)), z1 = L.t;
  const zLabel = `the last ${zBack === 26 ? '6 months' : zBack === 52 ? 'year' : `${zBack} weeks`} · ${shortIn(z0, L.t)} to ${shortIn(z1, L.t)}`;
  const steady = useMemo(() => L.curves.filter((c) => c.date >= z0 && c.date <= z1 && c.steady?.length).flatMap((c) => c.steady!.map(([watts, hr, at, len], i) => ({ watts, hr, at, len, trace: c.sth?.[i], id: c.id, date: c.date }))), [L.curves, z0, z1]);
  const steadyRides = useMemo(() => new Set(steady.map((p) => p.id)).size, [steady]);
  const ridingSec = useMemo(() => L.curves.filter((c) => c.date >= z0 && c.date <= z1).reduce((t, c) => t + (c.bins ?? []).reduce((x, y) => x + y, 0), 0), [L.curves, z0, z1]);
  const zLook = <div class="zn-look"><span class="lb-note" style="margin:0">Look back</span><div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="How far back to look">{([4, 12, 26, 52] as const).map((n) => <button key={n} role="radio" aria-checked={zBack === n} class={zBack === n ? 'on' : ''} onClick={() => setZBack(n)}>{n === 26 ? '6 months' : n === 52 ? '1 year' : `${n} weeks`}</button>)}</div><span class="lb-note" style="margin:0">{zBack > 12 ? 'Older riding reflects older fitness, so this reading leans on what you could do then. ' : ''}Every effort is sorted by your zones as they are set now.</span></div>;
  const zBounds = ftp0 > 0 && lthr > 0 ? [...[0, 1, 2].filter((k) => pTopsW[k] > 0 && hTopsB[k] > 0 && pTops[k] < 1).map((k) => ({ name: `Top of zone ${k + 1}`, watts: pTopsW[k], hr: hTopsB[k] })), { name: 'Threshold (FTP)', watts: ftp0, hr: lthr }] : [];
  const zTests = useMemo(() => L.tests.filter((q) => q.result?.ftpEstimate && q.result?.lthrEstimate).map((q) => ({ date: q.date, watts: q.result!.ftpEstimate!, hr: q.result!.lthrEstimate!, name: q.kind === '20min' ? '20-minute test' : 'Ramp Test' })).sort((x, y) => (x.date < y.date ? -1 : 1)), [L.tests]);

  // 4 · What made up this time: one zone, opened.
  const zs = zsel >= 0 && zsel < nz ? zsel : Math.min(nz - 1, basis === 'breath' ? 1 : 3);
  const { low: zLoW, high: zHiW } = zoneEdges(ladder, ftp0)[zs];
  const curveOf = useMemo(() => new Map(L.curves.map((c) => [c.id, c])), [L.curves]);
  const sameTops = (zt?: number[]) => !!zt && zt.length === pTops.length && zt.every((t, i) => Math.abs(t - pTops[i]) < 0.002);
  const zRides = useMemo(() => {
    if (basis === 'breath') return [];
    return L.rides.filter((r) => r.sport === 'ride' && r.date >= a0 && r.date <= b0).map((r) => {
      const secs = (basis === 'power' ? r.powerZoneSeconds : r.hrZoneSeconds)?.[zs] ?? 0;
      const c = curveOf.get(r.id), f = rideFtp(r, { ftp: ftp0 });
      let stretch: number | undefined, watts: number | undefined, hr: number | undefined;
      if (basis === 'power' && c) {
        if (sameTops(c.zt)) stretch = c.zrun?.[zs] || undefined;
        const { low: lo, high: hi } = zoneEdges(ladder, f)[zs];
        if (c.bins) { let t = 0, sum = 0; c.bins.forEach((sec, b) => { const mid = (b + 0.5) * BIN_W; if (mid >= lo && mid < hi) { t += sec; sum += sec * mid; } }); if (t >= 60) watts = sum / t; }
        if (c.ph) hr = hrAtPower(sumPh([c.ph]), lo, hi);
      }
      return { r, secs, stretch, watts, hr };
    }).filter((x) => x.secs > 0).sort((x, y) => y.secs - x.secs);
  }, [basis, zs, L.rides, a0, b0, curveOf, ftp0]);
  const longest = zRides.filter((x) => x.stretch).sort((x, y) => y.stretch! - x.stretch!)[0];
  const hrIn = basis === 'power' && ftp0 > 0 ? hrAtPower(grid, zLoW, zHiW) : undefined, hrInWas = basis === 'power' && ftp0 > 0 ? hrAtPower(gridWas, zLoW, zHiW) : undefined;
  const zWeekMax = Math.max(1, ...weeks.map((wk) => wk.seconds[zs] ?? 0));
  const mins = (sec: number) => (sec >= 3600 ? hm(sec / 3600) : `${Math.round(sec / 60)} min`);
  return (
    <ChartShell
      context={<>Zones · every week of {periodWords(L)}, by {basis === 'power' ? 'power' : basis === 'hr' ? 'heart rate' : 'breathing'}; the weeks measured against your plan, your zones against each other, and the rides behind each zone</>}
      lead={gap && Math.abs(gapPts) >= SHARE_GAP ? <>{gapPts < 0 ? 'Less' : 'More'} {gap.name.toLowerCase()} work than your calendar asked: <b style={`color:${gap.color}`}>{Math.abs(gapPts).toFixed(1)} points {gapPts < 0 ? 'short' : 'over'}</b> in the chosen weeks.</>
        : mix && basis !== 'breath' ? <><b style={`color:${C.end}`}>{mix.easy}%</b> of your riding was easy, {mix.mid}% in zone 3 and <b style={`color:color-mix(in srgb, ${C.vo2} 95%, var(--ink))`}>{mix.hard}%</b> at zone 4 and above, {mixRides < MIX_RIDES ? `from ${plural(mixRides, 'ride')} so far` : `on ${mix.hoursPerWeek} hours a week`}.{mix.polarized ? ' That is a polarized mix: mostly easy, some hard, little in between.' : ''}</> : <>No riding time in zones in {periodWords(L)}.</>}
      readout={w ? <>
        <div class="lc-when">Week of {short(w.start)}</div>
        <div class="lc-big">{hm(w.seconds.reduce((a, b) => a + b, 0) / 3600)} <small>in zones</small></div>
        <Kv rows={w.seconds.slice(0, nz).map((s, z) => ({ name: zname(z), value: s ? hm(s / 3600) : '–', color: zc[z], kind: 'block' as const })).reverse()} />
        <p>Press the week to end the measured weeks there.</p>
      </> : <>
        <div class="lc-when">{chosenLabel || 'No weeks'}</div>
        <div class="lc-big">{hm(doneAll / 3600)} <small>in zones</small></div>
        <Kv rows={done.slice(0, nz).map((s, z) => ({ name: zname(z), value: s ? `${hm(s / 3600)} · ${Math.round(s / Math.max(1, doneAll) * 100)}%` : '–', color: zc[z], kind: 'block' as const })).reverse()} />
        <p>Run a finger across the weeks to read any one.</p>
      </>}
      how={<>Each column is a week and each row {fine ? 'a step of 10 watts, colored by the zone it falls in' : 'a zone, drawn as tall as the zone is wide'}, with the hardest at the top. The brighter a cell, the more time that week in that zone. The solid lines are your threshold{power && ftp ? ` (${ftp} W)` : ''} and the top of your endurance zone. Press a week to choose it; the weeks outlined in gold are the ones measured{side ? ', summed in the bars at the right,' : ''} and set against your calendar below.</>}
      plain={<>Fitness is built mostly in the lower rows, with a little time in the upper ones. Bright cells in the middle rows week after week mean a lot of riding that is neither easy nor hard. {power ? 'Rides with a power meter are sorted by power; a ride without one is sorted by heart rate.' : 'Your rides are sorted by heart rate, as none has power.'}</>}
      table={{ name: `Time in zones by week ${L.from} to ${L.to}`, head: ['Week starting', ...Array.from({ length: nz }, (_, z) => `Zone ${z + 1} (h)`), 'All (h)'], rows: weeks.map((x) => [x.start, ...x.seconds.slice(0, nz).map(h1), h1(x.seconds.reduce((a, b) => a + b, 0))]).reverse() }}
      question={{ id: L.plan ? 'plan' : 'mix', ask: L.plan ? 'Am I following my plan, and is it working?' : 'Am I doing the right mix of training?' }}
      extra={<>
        {basis === 'breath' ? <div class="lc-deep lc-vs"><h3 class="lc-sub">2 · Against my plan</h3><p class="lb-note" style="margin:0">Your plan is written in power and heart-rate zones. Switch to Power or Heart rate above to measure these weeks against it.</p></div> :
        <div class="lc-deep lc-vs">
          <div class="lc-zhead">
            <h3 class="lc-sub">2 · Against my plan <em>{chosenLabel}{plannedAll ? `, against what your calendar asked for${plannedWeeks < chosen.length ? ` (it held rides in ${plannedWeeks} of these ${chosen.length} weeks, so compare the shares, not the hours)` : ''}` : ''}</em></h3>
          </div>
          <div class="lc-vsrows" role="table" aria-label="The chosen weeks by kind of work, against the plan">
            <div class="lc-vsrow head" role="row"><span /><span /><b>You</b>{plannedAll > 0 && <><b>Plan</b><b>Difference</b></>}</div>
            {kinds.map((k) => { const diff = k.youPct - k.planPct, far = plannedAll > 0 && Math.abs(diff) >= SHARE_GAP; return (
              <div key={k.name} class="lc-vsrow" role="row">
                <span class="lc-vsname"><i class="sc-key" style={`background:${k.color}`} />{k.name}</span>
                <span class="lc-vsbar" aria-hidden="true">
                  {plannedAll > 0 && <s style={`left:${Math.min(k.youPct, k.planPct) / shareMax * 100}%;width:${Math.abs(diff) / shareMax * 100}%;background:${far ? C.vo2 : 'var(--lc-grey2)'}`} />}
                  <i style={`width:${k.youPct / shareMax * 100}%;background:${k.color}`} /><em style={`left:${k.youPct / shareMax * 100}%;background:${k.color}`} />
                  {plannedAll > 0 && <u style={`left:${k.planPct / shareMax * 100}%`} />}
                </span>
                <b>{k.youPct.toFixed(0)}% <small>{h1(k.you)} h</small></b>
                {plannedAll > 0 && <><b class="plan">{k.planPct.toFixed(0)}% <small>{h1(k.plan)} h</small></b><b style={far ? `color:${asText(C.vo2)}` : ''}>{sg(diff, 1)} <small>points</small></b></>}
              </div>); })}
          </div>
          {plannedAll > 0
            ? <Legend items={[{ name: 'The share you rode', color: C.end, kind: 'dot' }, { name: 'The share your calendar asked for (the tick)', color: C.white, kind: 'block' }, { name: `${SHARE_GAP} points apart or more`, color: C.vo2 }]} />
            : <p class="lb-note" style="margin:4px 0 0">Nothing was on your calendar for these weeks, so there is no plan to measure against.</p>}
        </div>}

        {hasPower && (zBounds.length ? <ZoneEffort lookback={zLook} efforts={steady} powerTops={pTopsW} hrTops={hNext} ftp={ftp0} ridingSeconds={ridingSec} label={zLabel} building={L.building} test={zTests.length ? { name: zTests[zTests.length - 1].name, date: short(zTests[zTests.length - 1].date) } : undefined}><ZoneCheck points={steady} ridingSeconds={ridingSec} rides={steadyRides} boundaries={zBounds} hrTops={hTopsB} ftp={ftp0} tests={zTests} label={zLabel} building={L.building}>
            {bNow && pTopsW[1] > 0 && <p>Breathing, from your {short(bNow.date)} test: the first threshold was at {Math.round(bNow.v1)} W and the top of power zone 2 is {Math.round(pTopsW[1])} W ({Math.abs(bNow.v1 - pTopsW[1]) / pTopsW[1] <= 0.05 ? 'they agree' : 'more than 5% apart'}); the second was at {Math.round(bNow.v2)} W and your FTP is {ftp0} W ({Math.abs(bNow.v2 - ftp0) / ftp0 <= 0.05 ? 'they agree' : 'more than 5% apart'}).</p>}
          </ZoneCheck></ZoneEffort>
          : <div class="lc-deep lc-vs"><h3 class="lc-sub">3 · Are my zones right?</h3><p class="lb-note" style="margin:0">This needs your FTP and your threshold heart rate set, in Settings.</p></div>)}

        <div class="lc-deep lc-vs">
          <div class="lc-zhead">
            <h3 class="lc-sub">{hasPower ? 4 : 3} · What made up this time <em>{chosenLabel}</em></h3>
            <div class="seg lc-seg zn-zones" role="radiogroup" aria-label="Zone">{Array.from({ length: nz }, (_, z) => <button key={z} role="radio" aria-checked={zs === z} class={zs === z ? 'on' : ''} onClick={() => setZsel(z)}><i class="sc-key" style={`background:${zc[z]}`} />{basis === 'breath' ? ladder[z].name : `Zone ${z + 1}`}</button>)}</div>
          </div>
          <div class="zn-cards">
            <div><span>Time in {basis === 'breath' ? 'it' : `zone ${zs + 1}`}</span><b>{done[zs] ? mins(done[zs]) : '–'}</b><small>{doneAll ? `${(done[zs] / doneAll * 100).toFixed(done[zs] / doneAll < 0.1 ? 1 : 0)}% of your riding` : ''}{wasAll && was[zs] ? ` · ${mins(was[zs])} in the weeks before` : ''}</small></div>
            {basis === 'power' && <div><span>Longest unbroken stretch</span><b>{longest ? mins(longest.stretch!) : '–'}</b><small>{longest ? <a href={`#/rides/${longest.r.id}`}>{longest.r.name}, {short(longest.r.date)}</a> : 'Not read yet for these rides'}</small></div>}
            {basis === 'power' && <div><span>Heart rate while in it</span><b>{hrIn ? `${Math.round(hrIn)} bpm` : '–'}</b><small>{hrIn && hrInWas ? (Math.abs(hrIn - hrInWas) < 1 ? 'the same as the weeks before' : `${Math.round(Math.abs(hrIn - hrInWas))} ${hrIn < hrInWas ? 'lower' : 'higher'} than the weeks before`) : ''}</small></div>}
            <div class="zn-weeks"><span>Week by week</span><div role="img" aria-label="Time in this zone each week" style={`gap:${weeks.length > 60 ? 0 : weeks.length > 26 ? 1 : 3}px`}>{weeks.map((wk, k) => <i key={k} title={`Week of ${short(wk.start)}: ${mins(wk.seconds[zs] ?? 0)}`} style={`height:${Math.max(2, (wk.seconds[zs] ?? 0) / zWeekMax * 100)}%;background:${zc[zs]};opacity:${k >= first && k <= last ? 1 : 0.35}`} />)}</div></div>
          </div>
          {basis === 'breath' ? <p class="lb-note" style="margin:0">Switch to Power or Heart rate to see the rides behind this time.</p> : zRides.length === 0 ? <p class="lb-note" style="margin:0">No riding in this zone in the weeks measured.</p> : <div class="zn-table"><table>
            <thead><tr><th>Ride</th><th>Date</th><th class="r">In zone {zs + 1}</th>{basis === 'power' && <><th class="r">Longest stretch</th><th class="r">Average there</th><th class="r">Heart rate</th></>}</tr></thead>
            <tbody>{zRides.slice(0, 8).map((x) => <tr key={x.r.id}><td><a href={`#/rides/${x.r.id}`}>{x.r.name}</a></td><td style="white-space:nowrap">{short(x.r.date)}</td><td class="r num"><b>{mins(x.secs)}</b></td>{basis === 'power' && <><td class="r num">{x.stretch ? mins(x.stretch) : '–'}</td><td class="r num">{x.watts ? `${Math.round(x.watts)} W` : '–'}</td><td class="r num">{x.hr ? `${Math.round(x.hr)} bpm` : '–'}</td></>}</tr>)}</tbody>
          </table></div>}
          {basis === 'power' && <p class="lb-note" style="margin:0">{zRides.length > 8 ? `The eight rides with the most time here, of ${zRides.length}. ` : ''}A stretch is unbroken while power, averaged over {RUN_SMOOTH} seconds, stays in the zone. It is shown for rides read with your zones as they are set now.</p>}
        </div>
      </>}
    >
      <div class="zn-measure">
        <div><b>Measuring: <span>{chosenLabel || 'no weeks'}</span></b><small>One choice of weeks for the whole page: the gold bracket on the grid, the plan below, and the rides behind each zone.</small></div>
        <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="How many weeks to measure">{([1, 4, 8, 0] as const).map((n) => <button key={n} role="radio" aria-checked={span === n} class={span === n ? 'on' : ''} onClick={() => setSpan(n)}>{n === 0 ? 'Whole period' : n === 1 ? '1 week' : `${n} weeks`}</button>)}</div>
      </div>
      <div class="zn-head">
        <h3 class="lc-sub">1 · Where my time goes</h3>
        {(hasPower || canBreath) && <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Zones sorted by">
          {hasPower && <button role="radio" aria-checked={basis === 'power'} class={basis === 'power' ? 'on' : ''} onClick={() => setWant('power')}>Power</button>}
          <button role="radio" aria-checked={basis === 'hr'} class={basis === 'hr' ? 'on' : ''} onClick={() => setWant('hr')}>Heart rate</button>
          {canBreath && <button role="radio" aria-checked={basis === 'breath'} class={basis === 'breath' ? 'on' : ''} onClick={() => setWant('breath')}>Breathing</button>}
        </div>}
      </div>
      <div ref={ref} class="sc">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Riding time in each zone, week by week" style="touch-action:pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType !== 'touch') setAt(null); }} onClick={() => { if (at != null) setEnd(at); }}>
          {Array.from({ length: nz }, (_, z) => {
            const y1 = Y(top(z)), y0 = Y(z === 0 ? lo0 : ladder[z].low);
            if (y0 - y1 < 1) return null;
            return <g key={z}>
              <rect x={6} y={(y0 + y1) / 2 - 5} width="10" height="10" rx="2.5" fill={zc[z]} />
              <text class="sc-num" x={22} y={(y0 + y1) / 2 + 3.5} style="fill:var(--ink-2)">{basis === 'breath' ? ['Below', 'Between', 'Above'][z] : `Z${z + 1}${fine ? '' : ` ${ZONE_NAMES[z]}`}`}</text>
              {!fine && weeks.map((wk, k) => { const s = wk.seconds[z] ?? 0, inside = k >= first && k <= last; return <rect key={k} x={padL + k * cw + 0.8} width={Math.max(1, cw - 1.6)} y={y1 + 0.8} height={Math.max(1, y0 - y1 - 1.6)} rx={Math.min(3, cw / 5)} fill={s > 0 ? zc[z] : 'var(--lc-card)'} opacity={(s > 0 ? 0.16 + 0.84 * Math.sqrt(s / max) : 0.6) * (inside ? 1 : 0.38)} />; })}
              {!fine && side > 0 && <g>{wasAll > 0 && <rect x={padL + pw + 12} y={(y0 + y1) / 2 - 7} width={Math.max(1, Math.min(1, was[z] / sideMax) * (side - 54))} height="14" rx="4" fill="none" stroke="var(--ink-3)" stroke-width="1" />}<rect x={padL + pw + 12} y={(y0 + y1) / 2 - 5} width={Math.max(1, done[z] / sideMax * (side - 54))} height="10" rx="3" fill={zc[z]} /><text class="sc-num" x={padL + pw + 16 + done[z] / sideMax * (side - 54)} y={(y0 + y1) / 2 + 3.5}>{done[z] ? `${h1(done[z])} h` : ''}</text></g>}
            </g>;
          })}
          {fine && (() => {
            const rows = bHi - bLo, rh = ph / rows;
            const chosenSum = new Array<number>(rows).fill(0);
            fineWeeks.forEach((col, k) => { if (k >= first && k <= last) col.forEach((s, j) => { chosenSum[j] += s; }); });
            const cMax = Math.max(1, ...chosenSum);
            return <g>
              {fineWeeks.map((col, k) => { const inside = k >= first && k <= last; return <g key={k} opacity={inside ? 1 : 0.38}>{col.map((s, j) => s > 0 && <rect key={j} x={padL + k * cw + 0.6} width={Math.max(1, cw - 1.2)} y={padT + ph - (j + 1) * rh + 0.4} height={Math.max(0.8, rh - 0.8)} rx={Math.min(2, rh / 3)} fill={zc[zoneOfBin(j)]} opacity={0.14 + 0.86 * Math.sqrt(s / fineMax)} />)}</g>; })}
              {side > 0 && before.length > 0 && (() => { const prev = new Array<number>(rows).fill(0); fineWeeks.forEach((col, k) => { if (k >= first - before.length && k < first) col.forEach((sec, j) => { prev[j] += sec; }); }); return prev.map((sec, j) => sec > 0 && <rect key={`p${j}`} x={padL + pw + 12} y={padT + ph - (j + 1) * rh + 0.4} width={Math.max(1, Math.min(1, sec / cMax) * (side - 16))} height={Math.max(0.8, rh - 0.8)} fill="none" stroke="var(--ink-3)" stroke-width="0.7" />); })()}
              {side > 0 && chosenSum.map((s, j) => s > 0 && <rect key={j} x={padL + pw + 12} y={padT + ph - (j + 1) * rh + 0.4} width={Math.max(1, s / cMax * (side - 16))} height={Math.max(0.8, rh - 0.8)} fill={zc[zoneOfBin(j)]} />)}
              {[0.5, 0.75, 1, 1.25].map((f) => { const wv = Math.round(f * ftpNow / 10) * 10; return wv / ftpNow > lo0 && wv / ftpNow < hiAll ? <text key={f} class="sc-num" x={padL - 6} y={Y(wv / ftpNow) + 3.5} text-anchor="end">{wv} W</text> : null; })}
              {/* Your FTP as it stood each week, and the top of endurance beneath it, stepping when it changed. */}
              {[1, top(1)].map((f, i) => { let cur = ftpNow, d = ''; weeks.forEach((wk, k) => { cur = fineData.ftpBy.get(wk.start) ?? cur; const y = Y(f * cur / ftpNow).toFixed(1); d += `${k ? 'L' : 'M'}${(padL + k * cw).toFixed(1)},${y}H${(padL + (k + 1) * cw).toFixed(1)}`; }); return <path key={i} d={d} fill="none" stroke={C.white} stroke-width={i ? 1 : 1.5} opacity={i ? 0.7 : 1} />; })}
            </g>;
          })()}
          {side > 0 && <text class="sc-title" x={padL + pw + 12} y={padT - 12}>Added up</text>}
          {!fine && <line x1={padL} x2={padL + pw} y1={Y(1)} y2={Y(1)} stroke={C.white} stroke-width="1.4" />}
          <text class="sc-lab sc-halo" x={padL + 5} y={Y(1) - 7} style="fill:var(--ink);font-weight:600">{basis === 'power' ? `FTP${ftp ? ` · ${ftp} W` : ''}` : basis === 'hr' ? `Threshold${L.profile.lthr ? ` · ${L.profile.lthr} bpm` : ''}` : `FTP${ftp ? ` · ${ftp} W` : ''}`}</text>
          {nz > 2 && <>{!fine && <line x1={padL} x2={padL + pw} y1={Y(top(1))} y2={Y(top(1))} stroke={C.white} stroke-width="1" opacity="0.7" />}<text class="sc-lab sc-halo" x={padL + 5} y={Y(top(1)) - 6}>{basis === 'breath' ? `Second threshold · ${Math.round(bNow.v2)} W` : 'Top of endurance'}</text></>}
          <rect x={padL + first * cw} width={Math.max(2, (last - first + 1) * cw)} y={padT - 3} height={ph + 6} rx="5" fill="none" stroke={C.gold} stroke-width="1.8" />
          <text class="sc-lab" x={Math.min(padL + pw - 4, padL + (last + 1) * cw)} y={padT - 9} text-anchor="end" style={`fill:${asText(C.gold)};font-weight:600`}>{chosenLabel}</text>
          {weeks.map((wk, k) => k % Math.max(1, Math.ceil(weeks.length / Math.max(3, Math.floor(pw / 62)))) === 0 && <text key={k} class="sc-num" x={padL + (k + 0.5) * cw} y={H - 6} text-anchor="middle">{short(wk.start)}</text>)}
          {at != null && <rect x={padL + at * cw} width={cw} y={padT} height={ph} fill="none" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="3 3" />}
        </svg>
      </div>
      <div class="lc-chips">
        {canFine && <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Rows of the grid"><button role="radio" aria-checked={fine} class={fine ? 'on' : ''} onClick={() => setWantFine(true)}>Every 10 watts</button><button role="radio" aria-checked={!fine} class={!fine ? 'on' : ''} onClick={() => setWantFine(false)}>By zone</button></div>}
        <Legend items={[{ name: 'Brighter means more time that week', color: C.end, kind: 'block' }, { name: fine ? 'Your FTP as it stood each week' : 'Your threshold', color: C.white }, { name: 'The weeks chosen', color: C.gold, kind: 'ring' }]} />
      </div>
      {power && fineData.rides > 0 && <div class="zn-cover">
        <div class="zn-meter" role="img" aria-label={`${fineData.read} of ${plural(fineData.rides, 'ride')} read second by second`}><i style={`width:${Math.round(fineData.read / fineData.rides * 100)}%`} /><small>{fineData.read} of {plural(fineData.rides, 'ride')}</small></div>
        <p>{fine ? <>Drawn from {fineData.read} of {plural(fineData.rides, 'ride')} with power in this period, read second by second. Riding under {bLo * BIN_W} W is left out of the grid; everything over {bHi * BIN_W} W is in the top row. The figures beside the grid and below still count whole zones from every ride.</>
          : canFine ? <>{fineData.read} of {plural(fineData.rides, 'ride')} with power in this period {fineData.rides === 1 ? 'has' : 'have'} been read second by second.</>
          : <>{L.building ? `Reading your rides second by second: ${fineData.read} of ${fineData.rides} in this period so far. ` : `${fineData.read} of ${plural(fineData.rides, 'ride')} in this period ${fineData.rides === 1 ? 'has' : 'have'} been read second by second. `}Once four-fifths have, this grid can be shown in steps of 10 watts.</>}</p>
      </div>}
      {basis === 'breath' && <p class="lb-note" style="margin:0">Sorted by power against your two breathing thresholds: each ride with the thresholds of the newest test on or before it. Below the first is all-day riding; above the second cannot be held for long.</p>}
      {before.length > 0 && side > 0 && <p class="lb-note" style="margin:0">In the bars at the right, the outline is the {before.length === 1 ? 'week' : `${before.length} weeks`} just before the ones measured.</p>}
    </ChartShell>
  );
}

export const zonesChart: LabChart = {
  id: 'zones', name: 'Zones', about: 'Where your time goes, against your plan, whether your zones are right, and the rides behind each zone.', question: 'mix', words: 'time in zones intensity distribution polarized sweet spot plan heart rate breathing matrix',
  ready: (L) => {
    const n = L.rides.filter((r) => r.sport === 'ride' && (r.powerZoneSeconds?.length || r.hrZoneSeconds?.length)).length;
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'ride')} with time in zones` } : { state: 'none', why: 'Needs rides with power or heart rate, and a threshold to sort them by' };
  },
  tile: (L) => {
    const weeks = zoneWeeks(L), mix = zoneMix(weeks);
    const W = 300, h = 64, base = 55, n = Math.max(1, weeks.length), max = Math.max(1, ...weeks.map((w) => w.seconds.reduce((a, b) => a + b, 0)));
    return {
      mini: <svg class="lb-spark" viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" role="img" aria-label="Your riding time in each zone, week by week">
        <line class="lb-ax" x1="4" x2={W - 6} y1={base} y2={base} />
        {weeks.map((w, k) => { let y = base; const bw = (W - 10) / n; return <g key={k}>{w.seconds.map((s, z) => { const hh = s / max * (base - 6); y -= hh; return s > 0 ? <rect key={z} x={4 + k * bw + bw * 0.14} width={bw * 0.72} y={y} height={hh} fill={ZC[z]} /> : null; })}</g>; })}
      </svg>,
      figure: mix ? `${mix.easy}%` : undefined, label: mix ? `easy · ${mix.mid}% zone 3 · ${mix.hard}% zone 4 and up` : 'no riding in this period',
    };
  },
  Page: ZonesPage,
};

// ---------- the year in days ----------

interface YearDay { date: string; tss: number; names: string[]; rides: Ride[]; kind?: Kind; seconds: number }
/** The family of the library workout the calendar ties a ride to, if it ties it to one. */
function familyLookup(L: LabData): (r: Ride) => Family | undefined {
  const links = workoutLinks(L.data.planned);
  return (r) => { const w = links.get(r.id); return w ? findWorkout(L.data.mine, w)?.family : undefined; };
}
function yearDays(L: LabData) {
  const familyOf = familyLookup(L);
  const by = new Map<string, Ride[]>();
  for (const r of L.rides) { if (r.notTraining) continue; const l = by.get(r.date) ?? []; l.push(r); by.set(r.date, l); }
  const start = weekStart(addDays(L.t, -364));
  const days: YearDay[] = [];
  for (let d = start; d <= L.t; d = addDays(d, 1)) { const l = by.get(d) ?? []; days.push({ date: d, tss: l.reduce((a, r) => a + (rideLoad(r) ?? 0), 0), names: l.map((r) => r.name), rides: l, kind: dayKindName(l, familyOf), seconds: l.reduce((a, r) => a + r.seconds, 0) }); }
  return { days, start };
}
/** Four levels of a day's load, against the rider's own days: the quarters of their training days' loads. */
function levels(tss: number[]): number[] {
  const s = tss.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0;
  return [q(0.25), q(0.5), q(0.75)];
}
const levelOf = (v: number, lv: number[]) => (v <= 0 ? 0 : v <= lv[0] ? 1 : v <= lv[1] ? 2 : v <= lv[2] ? 3 : 4);
const LEVEL_O = [0, 0.38, 0.58, 0.8, 1];
const KIND_ORDER: Kind[] = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2', 'sprint', 'run', 'strength', 'walk', 'mobility', 'other'];
const dayFill = (x: YearDay, lv: number[], by: 'kind' | 'load') => {
  const l = x.names.length ? Math.max(1, levelOf(x.tss, lv)) : 0;
  if (!l) return { fill: 'var(--lc-card)', opacity: 1, stroke: 'var(--lc-edge)' };
  return { fill: by === 'kind' ? KIND_C[x.kind ?? 'other'] : C.gold, opacity: LEVEL_O[l], stroke: 'none' };
};

function YearPage({ L }: { L: LabData }) {
  const { days, start } = useMemo(() => yearDays(L), [L.rides, L.t, L.data.planned]);
  const familyOf = useMemo(() => familyLookup(L), [L.data.planned]);
  const lv = useMemo(() => levels(days.map((d) => d.tss)), [days]);
  const [at, setAt] = useState<string | null>(null);
  const [by, setBy] = useState<'kind' | 'load'>('kind');
  const [ref, W] = useWidth<HTMLDivElement>(900);
  const cols = Math.ceil(days.length / 7);
  const padL = 30, padT = 18, cell = Math.max(4, Math.min(18, (W - padL - 4) / cols)), gridH = cell * 7, barsT = padT + gridH + 26, barsH = 84, H = barsT + barsH + 8;
  const d = days.find((x) => x.date === (at ?? L.t));
  const active = days.filter((x) => x.date >= addDays(L.t, -364) && x.names.length).length;
  const streak = weekStreak(L.rides, L.t, (x) => weekStart(x));
  const byWeek = new Map<string, number>();
  for (const x of days) if (x.names.length) byWeek.set(weekStart(x.date), (byWeek.get(weekStart(x.date)) ?? 0) + 1);
  let bestRun = 0, run = 0;
  for (let w = start; w <= L.t; w = addDays(w, 7)) { if (byWeek.get(w)) { run++; bestRun = Math.max(bestRun, run); } else run = 0; }
  // Hours in each week, by the kind of each session.
  const weeks = useMemo(() => Array.from({ length: cols }, (_, c) => { const h: Partial<Record<Kind, number>> = {}; for (const x of days.slice(c * 7, c * 7 + 7)) for (const r of x.rides) { const k = sessionKind(r, familyOf(r)); h[k] = (h[k] ?? 0) + r.seconds / 3600; } return h; }), [days, cols]);
  const weekTotal = (h: Partial<Record<Kind, number>>) => Object.values(h).reduce((a, b) => a + (b ?? 0), 0);
  const maxWeek = Math.max(1, ...weeks.map(weekTotal));
  const used = KIND_ORDER.filter((k) => days.some((x) => x.kind === k) || weeks.some((h) => h[k]));
  const dayNames = ['Mon', 'Wed', 'Fri'];
  const dow = (date: string) => dayN(start, date) % 7;
  const dWeek = d ? weeks[Math.floor(dayN(start, d.date) / 7)] : undefined;
  const power = d?.rides.filter((r) => r.averagePower).sort((p, q) => q.seconds - p.seconds)[0];
  const work = d ? d.rides.reduce((a, r) => a + (r.averagePower ? r.averagePower * (r.movingSeconds ?? r.seconds) / 1000 : 0), 0) : 0;
  const common = used.map((k) => ({ k, n: days.filter((x) => x.kind === k).length })).sort((p, q) => q.n - p.n)[0];
  return (
    <ChartShell
      context={<>The year in days · the 365 days to today</>}
      lead={<>You trained on <b>{active}</b> of the last 365 days, and have gone <b>{plural(streak, 'week')}</b> in a row without a blank one.{common ? <> Most of your days were <b style={`color:${asText(KIND_C[common.k])}`}>{KIND_NAME[common.k].toLowerCase()}</b>.</> : null}</>}
      readout={d ? <>
        <div class="lc-when">{longDay(d.date)}{at == null ? ' · today' : ''}</div>
        <div class="lc-big" style="font-size:22px;line-height:1.2">{d.names.length ? d.names[0] : 'A blank day'}</div>
        {d.kind && <Pill color={KIND_C[d.kind]}>{KIND_NAME[d.kind]}</Pill>}
        {d.names.length > 1 && <p>Also: {d.names.slice(1).join(', ')}</p>}
        {d.names.length > 0 && <Kv rows={[
          { name: 'Time', value: hm(d.seconds / 3600) },
          { name: metricNames().load, value: `${Math.round(d.tss)}` },
          ...(work > 0 ? [{ name: 'Work', value: `${Math.round(work).toLocaleString()} kJ` }] : []),
          ...(power ? [{ name: 'Average power', value: `${Math.round(power.averagePower!)} W` }] : []),
          ...(dWeek ? [{ name: 'That week', value: hm(weekTotal(dWeek)) }] : []),
          { name: 'Against your own training days', value: ['–', 'Among your lightest quarter', 'Lighter than most', 'Heavier than most', 'Among your heaviest quarter'][levelOf(d.tss, lv)] },
        ]} />}
        {d.names.length > 0 && <p><a href={`#/calendar?d=${d.date}`}>Open the day</a></p>}
      </> : null}
      legend={<div class="lc-chips">
        <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Color the days by"><button role="radio" aria-checked={by === 'kind'} class={by === 'kind' ? 'on' : ''} onClick={() => setBy('kind')}>Color by kind</button><button role="radio" aria-checked={by === 'load'} class={by === 'load' ? 'on' : ''} onClick={() => setBy('load')}>Color by load</button></div>
        {by === 'kind' ? <Legend items={used.map((k) => ({ name: KIND_NAME[k], color: KIND_C[k], kind: 'block' as const }))} />
          : <div class="sc-legend" style="margin:0"><span>Lightest</span>{[1, 2, 3, 4].map((k) => <i key={k} class="sc-key" style={`background:${C.gold};opacity:${LEVEL_O[k]}`} />)}<span>Heaviest quarter of your days</span></div>}
      </div>}
      how={<>Each small square is a day; each column a week, with the newest on the right. The color is the kind of training that day, and the brighter the square, the heavier the day against your own training days. Beneath, each bar is that week’s hours, split by kind. A ride your calendar ties to a workout is the kind that workout is. Any other ride is named for where its work mostly was: the hardest kind that was a real part of it, which means {KIND_MINUTES.sprint} minutes and {Math.round(KIND_SHARE.sprint * 100)}% of the ride above VO2max, {KIND_MINUTES.vo2} minutes and {Math.round(KIND_SHARE.vo2 * 1000) / 10}% at VO2max, {KIND_MINUTES.threshold} and {Math.round(KIND_SHARE.threshold * 100)}% at threshold, or {KIND_MINUTES.tempo} and {Math.round(KIND_SHARE.tempo * 100)}% at tempo; otherwise endurance, or recovery when short and easy. A few minutes of hard starts and hills in a long ride do not make it a sprint day. Run a finger over a square to read the day; press it to open it.</>}
      plain={<>Look for columns with no color at all (weeks off) and for runs of bright squares with no dim ones between (little recovery). A steady scatter, mostly blue with a few warmer squares each week, is what consistent training looks like.</>}
      table={{ name: `The year in days to ${L.t}`, head: ['Date', 'Kind', metricNames().load, 'Hours', 'Activities'], rows: days.filter((x) => x.names.length).map((x) => [x.date, KIND_NAME[x.kind ?? 'other'], Math.round(x.tss), (x.seconds / 3600).toFixed(2), x.names.join('; ')]).reverse() }}
      question={{ id: 'enough', ask: 'Am I riding enough, and regularly?' }}
    >
      <div ref={ref} class="sc">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Each of the last 365 days, colored by the kind of training, with each week’s hours beneath">
          {dayNames.map((n, k) => <text key={n} class="sc-num" x={padL - 6} y={padT + (k * 2 + 0.75) * cell} text-anchor="end">{n}</text>)}
          {/* Each month named over the column it begins in; one begun in the last column or two ends at the grid's edge, or,
              where that would print over the month before it (a phone's small grid), goes unnamed (axisLabels.ts). */}
          {fitAxisLabels(days.flatMap((x, i) => (x.date.slice(8) === '01' ? [{ x: padL + Math.floor(i / 7) * cell, text: new Date(x.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short' }), anchor: 'start' as const }] : [])), { min: 0, max: padL + cols * cell, charW: 6.8 })
            .map((m) => <text key={`m${m.i}`} class="sc-num" x={m.x} y={11} text-anchor={m.anchor}>{m.text}</text>)}
          {days.map((x, i) => {
            const c = Math.floor(i / 7), r = weekStart(start) === start ? dow(x.date) : i % 7;
            const f = dayFill(x, lv, by);
            return <g key={x.date}>
              <rect class={`lc-yd${x.date >= L.from && x.date <= L.to ? ' in' : ''}`} x={padL + c * cell + 1} y={padT + r * cell + 1} width={cell - 2} height={cell - 2} rx={Math.min(3.5, cell / 4)} fill={f.fill} opacity={f.opacity} stroke={x.date === (at ?? '') ? 'var(--ink)' : f.stroke} stroke-width={x.date === (at ?? '') ? 1.6 : 1}
                onPointerEnter={() => setAt(x.date)} onClick={() => { if (x.names.length) go(`calendar?d=${x.date}`); }}><title>{`${short(x.date)}: ${x.names.length ? `${KIND_NAME[x.kind ?? 'other']}, ${metricNames().load} ${Math.round(x.tss)}` : 'nothing recorded'}`}</title></rect>
            </g>;
          })}
          <text class="sc-title" x={padL} y={barsT - 8}>Hours each week, by kind</text>
          <line x1={padL} x2={padL + cols * cell} y1={barsT + barsH} y2={barsT + barsH} stroke="var(--lc-edge)" />
          {weeks.map((h, c) => { let y = barsT + barsH; return <g key={c}>{KIND_ORDER.map((k) => { const v = h[k] ?? 0; if (!v) return null; const hh = v / maxWeek * (barsH - 4); y -= hh; return <rect key={k} x={padL + c * cell + 1.5} width={Math.max(1, cell - 3)} y={y} height={Math.max(0.6, hh - 0.6)} rx="1.5" fill={KIND_C[k]} opacity="0.92" />; })}</g>; })}
          <text class="sc-num" x={padL - 6} y={barsT + 8} text-anchor="end">{Math.round(maxWeek)} h</text>
        </svg>
      </div>
    </ChartShell>
  );
}

export const yearChart: LabChart = {
  id: 'year', name: 'The year in days', about: 'Every day of the last year, colored by the kind of training.', question: 'enough', words: 'calendar consistency streak training log heatmap',
  ready: (L) => {
    const n = new Set(L.rides.map((r) => r.date)).size;
    return n >= 7 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'day')} of training` } : { state: 'none', why: 'Needs recorded activities' };
  },
  tile: (L) => {
    const { days } = yearDays(L), lv = levels(days.map((d) => d.tss));
    const cols = Math.ceil(days.length / 7), cw = 290 / cols;
    const streak = weekStreak(L.rides, L.t, (x) => weekStart(x));
    return {
      mini: <svg class="lb-spark" viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label="Your last 365 days, a square for each">
        {days.map((x, i) => { const f = dayFill(x, lv, 'kind'); return <rect key={x.date} x={5 + Math.floor(i / 7) * cw} y={2 + (i % 7) * 8.6} width={Math.max(1, cw - 0.8)} height="7.6" rx="1" fill={f.fill} opacity={f.opacity} />; })}
      </svg>,
      figure: plural(streak, 'week'), label: 'in a row without a blank one',
    };
  },
  Page: YearPage,
};

// ---------- recovery ----------

/** A change of source (Sources) as Today's lines mark it: a thin dotted upright line, between the two days (15 Dec 2026). */
const sourceRules = (L: LabData, id: string, x: (d: string) => number): Rule[] => L.measures.sourceChanges(id).filter((d) => d > L.from && d <= L.to)
  .map((d) => ({ x: x(d) - 0.5, color: SOURCE_MARK.stroke, dash: SOURCE_MARK.dash, cls: 'lv-source', title: `${L.measures.def(id)?.word ?? id}: ${SOURCE_CHANGED}, ${short(d)}` }));
const sourceSaid = (L: LabData, id: string): string => { const w = sourceChangedWords(undefined, L.measures.sourceChanges(id).filter((d) => d > L.from && d <= L.to), short); return w ? `; ${w}` : ''; };

const NIGHT: Array<{ id: 'hrv' | 'restingHr' | 'sleep'; lower?: boolean }> = [{ id: 'hrv' }, { id: 'restingHr', lower: true }, { id: 'sleep' }];
const NIGHT_C = { hrv: C.cyan, restingHr: C.sprint, sleep: C.sleep };

function RecoveryPage({ L }: { L: LabData }) {
  const M = L.measures;
  const [at, setAt] = useState<number | null>(null);
  const have = NIGHT.filter((n) => readings(M, n.id) >= 3);
  const x = (d: string) => dayN(L.from, d);
  const ticks = dayTicks(L.from, L.to);
  const atDay = at != null ? addDays(L.from, at) : undefined;
  const lastDay = have.map((n) => inRange(M.values(n.id), L.from, L.to).pop()?.[0] ?? '').sort().pop();
  const day = atDay ?? lastDay;
  const where = (id: string, d: string) => { const v = M.values(id).get(d), n = M.normal(id)?.get(d); return v == null ? undefined : !n ? 'no normal yet' : v < n[0] ? 'below your normal range' : v > n[1] ? 'above your normal range' : 'inside your normal range'; };
  const rows = useMemo(() => morningsAfter(L.rides, L.data.wellness, L.from, L.to, L.profile.lthr ?? 0, dayNumbers(L.profile, L.rides)).filter((r) => r.n >= 3), [L.rides, L.data.wellness, L.from, L.to, L.profile]);
  const KIND: Record<string, string> = { hard: 'A hard ride or run', long: 'A long ride', strength: 'Strength', run: 'A run', rest: 'A rest day' };
  const snaps = [...new Set(have.flatMap((n) => inRange(M.values(n.id), L.from, L.to).map(([d]) => x(d))))].sort((a, b) => a - b);
  const stress = useMemo(() => dailyLoad(L.rides), [L.rides]);
  const outside = day ? have.filter((n) => { const v = M.values(n.id).get(day), r = M.normal(n.id)?.get(day); return v != null && !!r && (n.lower ? v > r[1] : v < r[0]); }) : [];
  const judged = day ? have.filter((n) => M.values(n.id).get(day) != null && M.normal(n.id)?.get(day)).length : 0;
  // The headline stays on the newest morning (28 Nov 2026): it used to follow the pointer, and jumped about as it crossed the chart.
  const leadBits = lastDay ? have.map((n) => { const def = M.def(n.id)!, v = M.values(n.id).get(lastDay); return v == null ? null : `${def.word} ${fmtValue(def, v)}, ${where(n.id, lastDay)}`; }).filter(Boolean) : [];
  return (
    <ChartShell
      lead={leadBits.length ? <>{lastDay === L.t ? 'This morning' : `On ${short(lastDay!)}, your newest morning`}: {leadBits.join('; ')}.</> : <>Your overnight readings over {periodWords(L)}.</>}
      readout={day ? <>
        <div class="lc-when">{longDay(day)}</div>
        {judged > 0 && <Pill color={outside.length === 0 ? C.good : outside.length === 1 ? C.gold : C.watch}>{outside.length === 0 ? 'Inside your normal range' : outside.length === 1 ? 'One reading outside your normal' : `${outside.length} readings outside your normal`}</Pill>}
        <Kv rows={[...have.map((n) => { const def = M.def(n.id)!, v = M.values(n.id).get(day), nb = M.normal(n.id)?.get(day); return { name: def.name, value: v == null ? '–' : fmtValue(def, v) + (nb ? ` · normal ${fmtValue(def, nb[0], false)} to ${fmtValue(def, nb[1])}` : ''), color: NIGHT_C[n.id], kind: 'dot' as const }; }),
          { name: `${metricNames().load} that day`, value: `${Math.round(stress.get(day)?.tss ?? 0)}`, color: C.gold, kind: 'block' as const }, { name: 'The day before', value: `${Math.round(stress.get(addDays(day, -1))?.tss ?? 0)}` }]} />
        {have.map((n) => { const wv = where(n.id, day); return wv ? <p key={n.id}>{M.def(n.id)!.name}: {wv}.</p> : null; })}
      </> : null}
      context={<>Recovery · your mornings over {periodWords(L)}, against your own normal</>}
      legend={<Legend items={[{ name: 'Each morning', color: C.cyan, kind: 'dot' }, { name: 'Outside your normal, the wrong way', color: C.watch, kind: 'dot' }, { name: '7-day average', color: C.cyan }, { name: 'Your normal range (the 28 mornings before)', color: C.cyan, kind: 'block' }, { name: `${metricNames().load} each day`, color: C.gold, kind: 'block' }]} />}
      how={<>One lane for each overnight reading you have, with your training underneath. A point is a morning; the line is the average of the seven days to it; the shaded band is your own normal range, worked out from the 28 mornings before each day. A larger orange point is a morning outside that range in the direction that usually means strain. The gold bars at the foot are each day’s {midSentence(metricNames().load)}, so cause sits under effect. Run a finger across to read a morning in every lane at once.{have.some((n) => L.measures.sourceChanges(n.id).length) ? ' A thin dotted upright line in a lane marks the day its source changed, as on Today (Settings, Connections, Sources).' : ''}</>}
      plain={<>Points inside the shaded band are ordinary mornings for you. Heart-rate variability under the range, or resting heart rate over it, for two or three mornings running is the usual sign of fatigue, illness or poor sleep. The range needs seven mornings before it is drawn.</>}
      table={{ name: `Recovery ${L.from} to ${L.to}`, head: ['Date', ...have.map((n) => `${M.def(n.id)!.name}${M.def(n.id)!.unit ? ` (${M.def(n.id)!.unit})` : ''}`)], rows: snaps.map((k) => { const d = addDays(L.from, k); return [d, ...have.map((n) => { const v = M.values(n.id).get(d); return v == null ? '' : v.toFixed(M.def(n.id)!.digits); })]; }).reverse() }}
      question={{ id: 'ready', ask: 'Am I ready to train hard today?' }}
      extra={rows.length > 0 && (
        <div class="lc-body wide"><div class="lc-plot">
          <h3 class="lc-sub">The morning after <em>each reading against your average morning in this period; kinds of day with three mornings or more</em></h3>
          <div class="lc-tw" style="margin:0"><table>
            <thead><tr><th>The day before</th><th>Mornings</th>{have.map((n) => <th key={n.id}>{M.def(n.id)!.name}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.kind}><td>{KIND[r.kind]}</td><td>{r.n}</td>
              {have.map((n) => { const v = n.id === 'hrv' ? r.hrv : n.id === 'restingHr' ? r.restingHr : r.sleepSeconds != null ? r.sleepSeconds / 60 : undefined; return <td key={n.id}>{v == null ? '–' : n.id === 'sleep' ? `${sg(v)} min` : `${sg(v, 1)} ${M.def(n.id)!.unit}`}</td>; })}</tr>)}</tbody>
          </table></div>
        </div></div>
      )}
    >
      {have.map((n) => {
        const def = M.def(n.id)!, pts = inRange(M.values(n.id), L.from, L.to);
        const avg = rollingDays(pts.map((p) => p[0]), pts.map((p) => p[1]), 7);
        const nb = M.normal(n.id);
        const band = pts.map(([d]) => [d, nb?.get(d)] as const).filter((b): b is readonly [string, [number, number]] => !!b[1]);
        const col = NIGHT_C[n.id];
        const bad = (d: string, v: number) => { const r = nb?.get(d); return !!r && (n.lower ? v > r[1] : v < r[0]); };
        const lastP = pts[pts.length - 1];
        const series: Series[] = n.id === 'sleep'
          ? [{ name: def.name, kind: 'bars', pts: pts.map(([d, v]) => [x(d), v]), color: col, barW: 0.72, opacity: 0.85, colorAt: (v, xx) => (bad(addDays(L.from, xx), v) ? C.watch : col) }]
          : [
            { name: def.name, kind: 'dots', pts: pts.map(([d, v]) => [x(d), v]), color: col, opacity: 0.75, colorAt: (v, xx) => (bad(addDays(L.from, xx), v) ? C.watch : col), sizeAt: (v, xx) => (bad(addDays(L.from, xx), v) ? 3.6 : 2.1) },
            { name: '7-day average', kind: 'line', pts: pts.map(([d], k) => [x(d), avg[k] ?? pts[k][1]]), color: col, width: 2.2, smooth: true, glow: true },
          ];
        return <Scope key={n.id} title={`${def.name} · ${n.lower ? 'lower is usually better' : 'higher is usually better'}${lastP ? ` · ${fmtValue(def, lastP[1])}` : ''}`} label={`${def.name}, each morning, with your normal range${sourceSaid(L, n.id)}`} height={180} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} series={series} yUnit={def.unit}
          ribbons={[{ pts: band.map(([d, b]) => [x(d), b[0], b[1]] as [number, number, number]), color: col, opacity: 0.13 }]} yMin={n.id === 'sleep' ? 0 : undefined} rules={[...(n.id === 'sleep' ? [{ y: 7, label: '7 hours', color: C.grey }] : []), ...sourceRules(L, n.id, x)]} snap={snaps} at={at} onAt={setAt} />;
      })}
      <Scope title={`${metricNames().load} each day · cause under effect`} label={`${metricNames().load} each day`} height={120} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="load" yMin={0}
        series={[{ name: metricNames().load, kind: 'bars', pts: [...stress].filter(([d]) => d >= L.from && d <= L.to).map(([d, v]) => [x(d), Math.round(v.tss)] as [number, number]), color: C.gold, barW: 0.72, opacity: 0.85 }]} snap={snaps} at={at} onAt={setAt} />
    </ChartShell>
  );
}

export const recoveryChart: LabChart = {
  id: 'recovery', name: 'Recovery', about: 'Your mornings against your own normal range.', question: 'ready', words: 'hrv resting heart rate sleep overnight wellness readiness',
  ready: (L) => {
    const n = Math.max(...NIGHT.map((x) => readings(L.measures, x.id)));
    return n >= 7 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${n} of 7 mornings` } : { state: 'none', why: 'Needs overnight readings from a watch or ring' };
  },
  tile: (L) => {
    const M = L.measures, id = NIGHT.map((n) => n.id).find((i) => readings(M, i) >= 3) ?? 'hrv', def = M.def(id)!;
    const pts = inRange(M.values(id), L.from, L.to), by = new Map(pts), nb = M.normal(id);
    const lastP = pts[pts.length - 1];
    const n = lastP ? nb?.get(lastP[0]) : undefined;
    return { mini: <Mini label={`Your ${def.word} each morning, with your normal range`} lines={[{ vals: sample((d) => nb?.get(d)?.[0], L.from, L.to), color: C.grey2, dash: '3 3' }, { vals: sample((d) => nb?.get(d)?.[1], L.from, L.to), color: C.grey2, dash: '3 3' }, { vals: sample((d) => by.get(d), L.from, L.to, 90), color: NIGHT_C[id], width: 1.8 }]} />,
      figure: lastP ? fmtValue(def, lastP[1]) : undefined, label: lastP ? `${def.word} · ${!n ? 'no normal range yet' : lastP[1] < n[0] ? 'below your normal range' : lastP[1] > n[1] ? 'above your normal range' : 'inside your normal range'}` : 'no mornings in this period' };
  },
  Page: RecoveryPage,
};

// ---------- weight and power to weight ----------

function WeightPage({ L }: { L: LabData }) {
  const M = L.measures;
  const [at, setAt] = useState<number | null>(null);
  const def = M.def('weight')!, unit = def.unit;
  const x = (d: string) => dayN(L.from, d);
  const w = inRange(M.values('weight'), L.from, L.to), w7 = inRange(M.values('weight7'), L.from, L.to);
  const wkg = inRange(M.values('wkg'), L.from, L.to), fat = inRange(M.values('bodyFat'), L.from, L.to);
  const goalKg = L.plan?.goal.kind === 'weight' ? L.plan.goal.targetKg : undefined;
  const goal = goalKg ? (unit === 'lb' ? goalKg * 2.20462 : goalKg) : undefined;
  const ticks = dayTicks(L.from, L.to);
  const lastA = w7[w7.length - 1], firstA = w7[0];
  const d = at != null ? addDays(L.from, at) : lastA?.[0];
  const ch = lastA && firstA ? lastA[1] - firstA[1] : 0;
  const snaps = w.map(([dd]) => x(dd));
  // Each time the FTP your rides were scored with changed inside the period, to mark on the power-to-weight line.
  const ftpMoves = useMemo(() => {
    const out: Array<{ date: string; ftp: number }> = [];
    let prev = 0;
    for (const r of [...L.rides].sort((a, b) => (a.date < b.date ? -1 : 1))) { if (!r.ftpAtRide || r.sport !== 'ride') continue; if (prev && r.ftpAtRide !== prev && r.date >= L.from && r.date <= L.to) out.push({ date: r.date, ftp: Math.round(r.ftpAtRide) }); prev = r.ftpAtRide; }
    return out;
  }, [L.rides, L.from, L.to]);
  // What moved your watts per kilo over the period (28 Nov 2026): the change, split exactly between FTP and weight.
  const ftpOn = M.values('ftp');
  const k0 = wkg[0], k1 = wkg[wkg.length - 1];
  const f0 = k0 ? ftpOn.get(k0[0]) : undefined, f1 = k1 ? ftpOn.get(k1[0]) : undefined;
  const split = k0 && k1 && k0[0] !== k1[0] && f0 && f1 ? wkgSplit(f0, f0 / k0[1], f1, f1 / k1[1]) : undefined;
  const part = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
  // Your power curve per kilo: each ride's best at each length over your weight at the time (the 7-day average, carried up to two weeks).
  const toKg = unit === 'lb' ? 1 / 2.20462 : 1;
  const kgBy = useMemo(() => new Map([...M.values('weight7')].map(([dd, v]) => [dd, v * toKg])), [M, toKg]);
  const span = dayN(L.from, L.to) + 1, prevFrom = addDays(L.from, -span), prevTo = addDays(L.from, -1);
  const perKg = useMemo(() => RECORD_EFFORTS.filter((e) => e.idx >= 0).map((e) => {
    let now = 0, was = 0, ever = 0, everOn = '';
    for (const c of L.curves) { const wv = c.w?.[e.idx] ?? 0; if (!(wv > 0)) continue; const kg = carried(kgBy, c.date, 14, addDays); if (!kg) continue; const v = wv / kg; if (v > ever) { ever = v; everOn = c.date; } if (c.date >= L.from && c.date <= L.to && v > now) now = v; if (c.date >= prevFrom && c.date <= prevTo && v > was) was = v; }
    return { label: e.label, now, was, ever, everOn };
  }).filter((r) => r.ever > 0), [L.curves, kgBy, L.from, L.to]);
  // At a different weight: today's power, another weight, and what that is worth on a stated climb.
  const nowKg = lastA ? lastA[1] * toKg : undefined, ftpNow = knownFtp(L.profile) ?? 0;
  const lo = nowKg ? Math.min(nowKg * (goalKg && goalKg < nowKg ? 1 : 0.92), goalKg ?? Infinity) : 0, hi = nowKg ? Math.max(nowKg * (goalKg && goalKg > nowKg ? 1 : goalKg ? 1 : 1.04), goalKg ?? 0) : 0;
  const [tryKg, setTryKg] = useState<number | null>(null);
  const kgTry = nowKg ? Math.max(lo, Math.min(hi, tryKg ?? goalKg ?? nowKg * 0.97)) : 0;
  const CLIMBS = [{ km: 2, grade: 8 }, { km: 5, grade: 6 }, { km: 10, grade: 5 }];
  const [climbI, setClimbI] = useState(1);
  const climb = CLIMBS[climbI];
  const tNow = nowKg && ftpNow ? climbSeconds(ftpNow, nowKg, climb.km, climb.grade) : undefined, tTry = nowKg && ftpNow ? climbSeconds(ftpNow, kgTry, climb.km, climb.grade) : undefined;
  const clock = (sec: number) => { const [m, s] = sixties(sec); return `${m}:${String(s).padStart(2, '0')}`; };
  const show = (kg: number) => `${(kg / toKg).toFixed(1)} ${unit}`;
  const imperialDist = L.imperial;
  const climbName = (c: { km: number; grade: number }) => `${imperialDist ? `${(c.km / 1.609).toFixed(1)} mi` : `${c.km} km`} at ${c.grade}%`;
  const bestIn = (idx: number) => Math.max(0, ...L.curves.filter((c) => c.date >= L.from && c.date <= L.to).map((c) => c.w?.[idx] ?? 0));
  return (
    <ChartShell
      lead={split && k1 && Math.abs(split.fromFtp) < 0.005 && Math.abs(split.fromWeight) < 0.005 ? <>Your power to weight is <b>{k1[1].toFixed(2)} W/kg</b>, unchanged over {periodWords(L)}: neither your FTP ({Math.round(f1!)} W) nor your weight{lastA ? ` (${lastA[1].toFixed(1)} ${unit})` : ''} has moved.{goal ? ` Your goal is ${goal.toFixed(1)} ${unit}${L.plan ? ` by ${short(L.plan.goalDate)}` : ''}.` : ''}</>
        : split && k1 ? <>Your power to weight is <b>{k1[1].toFixed(2)} W/kg</b>, {Math.abs(split.change) < 0.005 ? 'unchanged' : `${split.change > 0 ? 'up' : 'down'} ${Math.abs(split.change).toFixed(2)}`} over {periodWords(L)}: <b style={`color:${C.gold}`}>{part(split.fromFtp)}</b> from your FTP ({Math.round(f0!)} to {Math.round(f1!)} W) and <b style={`color:${C.purple}`}>{part(split.fromWeight)}</b> from your weight{lastA && firstA ? ` (${firstA[1].toFixed(1)} to ${lastA[1].toFixed(1)} ${unit})` : ''}.{goal ? ` Your goal is ${goal.toFixed(1)} ${unit}${L.plan ? ` by ${short(L.plan.goalDate)}` : ''}.` : ''}</>
        : lastA ? <>Your weight is <b>{lastA[1].toFixed(1)} {unit}</b> on the 7-day average, {Math.abs(ch) < 0.05 ? 'unchanged' : `${ch < 0 ? 'down' : 'up'} ${Math.abs(ch).toFixed(1)} ${unit}`} over {periodWords(L)}.{goal ? ` Your goal is ${goal.toFixed(1)} ${unit}${L.plan ? ` by ${short(L.plan.goalDate)}` : ''}.` : ''}</> : <>No weighings in {periodWords(L)}.</>}
      readout={d ? <>
        <div class="lc-when">{longDay(d)}</div>
        <div class="lc-big">{M.values('weight').get(d) != null ? fmtValue(def, M.values('weight').get(d)) : '–'}</div>
        <Kv rows={[
          { name: '7-day average', value: M.values('weight7').get(d) != null ? `${M.values('weight7').get(d)!.toFixed(1)} ${unit}` : '–', color: C.purple },
          ...(goal ? [{ name: 'Goal', value: `${goal.toFixed(1)} ${unit}`, color: C.good, kind: 'block' as const }] : []),
          ...(wkg.length ? [{ name: 'Power to weight', value: M.values('wkg').get(d) != null ? `${M.values('wkg').get(d)!.toFixed(2)} W/kg` : '–', color: C.gold }] : []),
          ...(fat.length ? [{ name: 'Body fat', value: M.values('bodyFat').get(d) != null ? `${M.values('bodyFat').get(d)!.toFixed(1)}%` : '–', color: C.cyan, kind: 'dot' as const }] : []),
        ]} />
      </> : null}
      context={<>Weight and power to weight · {periodWords(L)}</>}
      extra={<>
        {perKg.length > 0 && <div class="lc-deep lc-vs">
          <h3 class="lc-sub">Your power curve, per kilo <em>each ride's best at each length, over your weight at the time</em></h3>
          <div class="wp-rows" role="table" aria-label="Best watts per kilo at each length of effort">
            <div class="wp-row head" role="row"><span /><span /><b>This period</b><b>The period before</b><b>Best ever</b></div>
            {perKg.map((r) => { const max = Math.max(r.ever, r.now, r.was) || 1; return (
              <div key={r.label} class="wp-row" role="row">
                <b class="wp-name">{r.label}</b>
                <span class="wp-bar" aria-hidden="true">{r.was > 0 && <s style={`width:${r.was / max * 100}%`} />}{r.now > 0 && <i style={`width:${r.now / max * 100}%`} />}<u style={`left:${r.ever / max * 100}%`} /></span>
                <b>{r.now ? r.now.toFixed(2) : '–'} <small>W/kg</small></b>
                <b class="plan">{r.was ? r.was.toFixed(2) : '–'}{r.now > 0 && r.was > 0 && <small> {part(r.now - r.was)}</small>}</b>
                <b class="plan">{r.ever.toFixed(2)} <small>{short(r.everOn)}</small></b>
              </div>); })}
          </div>
          <Legend items={[{ name: 'This period', color: C.gold, kind: 'block' }, { name: 'The period before (outline)', color: C.grey }, { name: 'Your best ever (tick)', color: C.white, kind: 'block' }]} />
          <p class="lb-note" style="margin:0">A ride counts when there is a weighing within the two weeks before it. Your weight is the 7-day average on the day of the ride.</p>
        </div>}
        {nowKg && ftpNow > 0 && hi > lo && <div class="lc-deep lc-vs">
          <h3 class="lc-sub">At a different weight <em>today's power, another weight</em></h3>
          <div class="wp-try">
            <div class="wp-slide">
              <label for="wp-kg">If you weighed <b>{show(kgTry)}</b><small>{Math.abs(kgTry - nowKg) < 0.05 ? 'your weight now' : `${show(Math.abs(kgTry - nowKg))} ${kgTry < nowKg ? 'lighter' : 'heavier'} than now`}{goalKg && Math.abs(kgTry - goalKg) < 0.05 ? ' · your goal' : ''}</small></label>
              <input id="wp-kg" type="range" min={lo} max={hi} step={0.1 * toKg} value={kgTry} onInput={(e) => setTryKg(Number((e.target as HTMLInputElement).value))} />
              <div class="wp-ends"><span>{show(lo)}</span>{goalKg && <button class="btn sm quiet" onClick={() => setTryKg(goalKg)}>Your goal · {show(goalKg)}</button>}<span>{show(hi)}</span></div>
            </div>
            <div class="zn-cards">
              <div><span>At your FTP ({ftpNow} W)</span><b>{(ftpNow / kgTry).toFixed(2)} <small>W/kg</small></b><small>{(ftpNow / nowKg).toFixed(2)} now · {part(ftpNow / kgTry - ftpNow / nowKg)}</small></div>
              {[{ n: '5 minutes', s: 300 }, { n: '20 minutes', s: 1200 }].map((q) => { const idx = RECORD_EFFORTS.find((e) => e.seconds === q.s)?.idx ?? -1, wv = idx >= 0 ? bestIn(idx) : 0; return wv > 0 ? <div key={q.s}><span>Your best {q.n} this period ({Math.round(wv)} W)</span><b>{(wv / kgTry).toFixed(2)} <small>W/kg</small></b><small>{(wv / nowKg).toFixed(2)} now</small></div> : null; })}
              {tNow && tTry && <div><span>A climb of {climbName(climb)}, at your FTP</span><b>{clock(tTry)}</b><small>{clock(tNow)} now · {Math.abs(tNow - tTry) < 0.5 ? 'the same' : `${plural(Math.round(Math.abs(tNow - tTry)), 'second')} ${tTry < tNow ? 'quicker' : 'slower'}`}</small></div>}
            </div>
            <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="The climb">{CLIMBS.map((c, i) => <button key={i} role="radio" aria-checked={climbI === i} class={climbI === i ? 'on' : ''} onClick={() => setClimbI(i)}>{climbName(c)}</button>)}</div>
            <p class="lb-note" style="margin:0">Worked from physics, with nothing taken from other riders. It assumes the same power at the new weight, which holds for small changes and not for large or fast ones. The climb sum assumes a steady grade and effort at your FTP, a {unit === 'lb' ? `${Math.round(CLIMB.bikeKg * 2.20462)} lb` : `${CLIMB.bikeKg} kg`} bike, no wind, ordinary road tires (rolling resistance {CLIMB.rolling}), an upright road position (drag area {CLIMB.dragArea} m²), air at sea level, and {Math.round((1 - CLIMB.drivetrain) * 100)}% lost in the drivetrain.</p>
          </div>
        </div>}
      </>}
      legend={<Legend items={[{ name: 'Each weighing', color: C.grey, kind: 'dot' }, { name: '7-day average', color: C.purple }, ...(goal ? [{ name: 'Your goal', color: C.good, kind: 'block' as const }] : []), ...(wkg.length >= 2 ? [{ name: 'Power to weight', color: C.gold }] : []), ...(fat.length >= 2 ? [{ name: 'Body fat', color: C.cyan, kind: 'dot' as const }] : [])]} />}
      how={<>In the weight plot each point is a weighing; the line is the average of the weighings in the seven days to it, which is the figure to follow.{goal ? ' The green band is your goal.' : ''}{wkg.length ? ' The first plot is your FTP divided by that average weight; a dotted line marks each day your FTP changed.' : ''}{L.measures.sourceChanges('weight').length ? ' In the weight plot, a thin dotted upright line marks the day its source changed, as on Today (Settings, Connections, Sources).' : ''}</>}
      plain={<>Weight wanders by a kilo or more from one morning to the next with food, water and salt, so a single weighing means little. The line moving steadily one way over several weeks is a real change.</>}
      table={{ name: `Weight ${L.from} to ${L.to}`, head: ['Date', `Weight (${unit})`, `7-day average (${unit})`, ...(wkg.length ? ['Power to weight (W/kg)'] : []), ...(fat.length ? ['Body fat (%)'] : [])], rows: w.map(([dd, v]) => [dd, v.toFixed(1), M.values('weight7').get(dd)?.toFixed(1) ?? '', ...(wkg.length ? [M.values('wkg').get(dd)?.toFixed(2) ?? ''] : []), ...(fat.length ? [M.values('bodyFat').get(dd)?.toFixed(1) ?? ''] : [])]).reverse() }}
      question={{ id: goalKg ? 'goal' : 'health', ask: goalKg ? 'Am I on course for my goal?' : 'Is my health improving?' }}
    >
      {wkg.length >= 2 && <Scope title="Power to weight · FTP over your 7-day average weight" label="Power to weight over time" height={160} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="W/kg" series={[{ name: 'Power to weight', kind: 'line', pts: wkg.map(([dd, v]) => [x(dd), v]), color: C.gold, width: 2.2, glow: true }]} rules={ftpMoves.map((m) => ({ x: x(m.date), label: `FTP ${m.ftp} W`, color: C.white, dash: '1 4' }))} snap={snaps} at={at} onAt={setAt} yFmt={(v) => v.toFixed(2)} />}
      <Scope label={`Weight: each weighing and the 7-day average${sourceSaid(L, 'weight')}`} rules={sourceRules(L, 'weight', x)} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit={unit} height={230}
        title="Weight" series={[{ name: 'Each weighing', kind: 'dots', pts: w.map(([dd, v]) => [x(dd), v]), color: C.grey, width: 2.2, opacity: 0.8 }, { name: '7-day average', kind: 'line', pts: w7.map(([dd, v]) => [x(dd), v]), color: C.purple, width: 2.6, smooth: true, glow: true, area: 0.12 }]}
        bands={goal ? [{ y0: goal - (unit === 'lb' ? 1 : 0.5), y1: goal + (unit === 'lb' ? 1 : 0.5), color: C.good, opacity: 0.2, label: `Goal · ${goal.toFixed(1)} ${unit}` }] : []} yMin={Math.min(...w.map((q) => q[1]), goal ?? Infinity) - 1} snap={snaps} at={at} onAt={setAt} />
      {fat.length >= 2 && <Scope title="Body fat · as your scale sends it" label={`Body fat over time${sourceSaid(L, 'bodyFat')}`} rules={sourceRules(L, 'bodyFat', x)} height={150} x0={0} x1={dayN(L.from, L.to)} xTicks={ticks} yUnit="%" series={[{ name: 'Body fat', kind: 'dots', pts: fat.map(([dd, v]) => [x(dd), v]), color: C.cyan, width: 2.4 }]} snap={snaps} at={at} onAt={setAt} />}
    </ChartShell>
  );
}

export const weightChart: LabChart = {
  id: 'weight', name: 'Weight and power to weight', about: 'Each weighing, the 7-day average, and your goal.', question: 'health', words: 'body fat kilos pounds w/kg scale',
  ready: (L) => {
    const n = readings(L.measures, 'weight');
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'weighing')}` } : { state: 'none', why: 'Needs weighings from scales or typed in' };
  },
  tile: (L) => {
    const M = L.measures, by = M.values('weight7'), w7 = inRange(by, L.from, L.to), last = w7[w7.length - 1], unit = M.def('weight')!.unit;
    const ch = last && w7[0] ? last[1] - w7[0][1] : 0;
    let cur: number | undefined;
    return { mini: <Mini label="Your 7-day average weight over this period" lines={[{ vals: sample((d) => { cur = by.get(d) ?? cur; return cur; }, L.from, L.to, 80), color: C.purple, width: 2, area: true }]} />, figure: last ? `${last[1].toFixed(1)} ${unit}` : undefined, label: last ? `7-day average · ${Math.abs(ch) < 0.05 ? 'unchanged' : `${ch < 0 ? 'down' : 'up'} ${Math.abs(ch).toFixed(1)}`} in this period` : 'no weighings in this period' };
  },
  Page: WeightPage,
};
