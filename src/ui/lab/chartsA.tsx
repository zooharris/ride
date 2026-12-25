import { fixedNumbers, metricNames, midSentence, rideLoad } from '../../engine/metrics';
import { getThresholdCtx } from '../../engine/thresholdCtx';
import { entryOn } from '../../engine/thresholdHistory';
import { ftpStatus } from '../../engine/thresholdStatus';
import { StatusTag } from '../StcThresholds';
import { useMemo, useState } from 'preact/hooks';
import { addDays, fillingIn } from '../../engine/load';
import { CURVE_LABELS, CURVE_SECONDS, bestCurve, dailyLoad } from '../../engine/progress';
import { DURABILITY_MIN_RIDES, LATE_LENGTHS, durability, lateAt } from '../../engine/progressMore';
import { boardRow, recordLines } from '../../engine/recordBoard';
import { RecordsPage, recordValue } from './Records';
import { DurabilityPage, HOLDS } from './Durability';
import { fitCp, FIT_SECONDS } from '../../engine/cpFit';
import { kj } from '../../engine/stc';
import { stcNow } from '../stcService';
import { loadUnknownOn } from '../week';
import { formZone, formEdges, FORM_ZONES } from '../../engine/formZones';
import { hasPowerHistory } from '../../engine/hrRecords';
import { periodBefore, PERIOD_SPAN } from '../../engine/lab';
import { rampWise, weeklyGain } from '../../engine/labMore';
import { knownFtp, NOT_KNOWN } from '../../engine/known';
import { findWorkout } from '../store';
import { weekStart } from '../derived';
import { shownLoad } from '../../player/shown';
import { projectFitness } from '../week';
import { useWidth } from '../useWidth';
import { ChartShell, Kv, Legend, Pill, Scope, type Band, type Series } from './Scope';
import { C, FORM_C } from './look';
import type { LabChart } from './types';
import type { LabData } from './useLab';
import { Mini, dayN, dayTicks, leftOutWords, longDay, plural, sample, sg, short, shortIn } from './util';
import { asText } from '../textColor';

const periodWords = (L: LabData) => (L.period === 'custom' ? 'these dates' : L.period === 'plan' ? 'this plan' : L.period === 'all' ? 'all your history' : `these ${PERIOD_SPAN[L.period]}`);
const formColor = (tsb: number) => FORM_C[FORM_ZONES.indexOf(formZone(tsb))];

// ---------- fitness, fatigue and form: three lanes on one span of days ----------

function fitnessIn(L: LabData) { return L.series.filter((f) => f.date >= L.from && f.date <= L.to); }

function FitnessPage({ L }: { L: LabData }) {
  const [at, setAt] = useState<number | null>(null);
  const s = fitnessIn(L);
  const load = useMemo(() => dailyLoad(L.rides), [L.rides]);
  const loadName = metricNames().load, ofLoad = midSentence(loadName);
  const x = (d: string) => dayN(L.from, d);
  const first = s[0], last = s[s.length - 1];
  // What the calendar holds from tomorrow, carried forward from today's figures: shown only when the period ends today.
  const ahead = useMemo(() => {
    if (L.to !== L.t || !last) return { proj: [], tss: new Map<string, number>() };
    const span = dayN(L.from, L.to), far = addDays(L.t, Math.max(14, Math.min(84, Math.round(span * 0.3))));
    const lastPlanned = L.data.planned.filter((p) => p.date > L.t && (p.status === 'planned' || p.status === 'sent')).reduce((m, p) => (p.date > m ? p.date : m), '');
    if (!lastPlanned) return { proj: [], tss: new Map<string, number>() };
    const to = lastPlanned < far ? lastPlanned : far;
    const tss = new Map<string, number>();
    for (const p of L.data.planned) { if (p.date <= L.t || p.date > to || !(p.status === 'planned' || p.status === 'sent')) continue; const w = findWorkout(L.data.mine, p.workoutId); if (w) tss.set(p.date, (tss.get(p.date) ?? 0) + shownLoad(w, L.data.profile, p)); }
    return { proj: projectFitness(last, L.data.planned, L.data.mine, to, L.data.profile), tss };
  }, [L.data.planned, L.data.mine, L.to, L.t, last?.date, last?.ctl]);
  const proj = ahead.proj;
  const x1 = dayN(L.from, proj.length ? proj[proj.length - 1].date : L.to);
  const z = formZone(last.tsb);
  const all = [...s, ...proj];
  const f = at != null ? all.find((p) => x(p.date) === at) : last;
  const future = !!f && f.date > L.t;
  const fz = f ? formZone(f.tsb) : z;
  const day = f ? load.get(f.date) : undefined;
  const wk = f ? all.find((p) => p.date === addDays(f.date, -7)) ?? L.series.find((p) => p.date === addDays(f.date, -7)) : undefined;
  const ticks = dayTicks(L.from, addDays(L.from, x1));
  const gains = useMemo(() => weeklyGain(L.series, L.from, L.to, (d) => weekStart(d)), [L.series, L.from, L.to]);
  const weekAgo = L.series.find((p) => p.date === addDays(last.date, -7)), gained7 = weekAgo && !fillingIn(last.date, L.series[0].date) ? last.ctl - weekAgo.ctl : undefined;
  // The weekly chart keeps a fifth of its height clear above the dashed line, so the line's figure stands between it and the frame (23 Dec 2026).
  const gLo = Math.min(0, ...gains.map((g) => g.gain)), gHi = Math.max(rampWise(), ...gains.map((g) => g.gain)), gPad = (gHi - gLo) * 0.06;
  const gMin = gLo < 0 ? gLo - gPad : 0, gMax = Math.max(gHi + gPad, (rampWise() - 0.21 * gMin) / 0.79);
  const todayRule = proj.length ? [{ x: x(L.t), label: 'Today', color: C.white, dash: '2 3' }] : [];
  const join = (k: 'ctl' | 'atl' | 'tsb') => [[x(last.date), last[k]] as [number, number], ...proj.map((p) => [x(p.date), p[k]] as [number, number])];
  const top: Series[] = [
    { name: `${loadName}, each day`, kind: 'bars', pts: s.map((p) => [x(p.date), Math.round(load.get(p.date)?.tss ?? 0)] as [number, number]), color: C.bar, axis: 1, barW: 0.7, opacity: 0.22 },
    ...(proj.length ? [{ name: `Planned ${ofLoad}`, kind: 'bars' as const, pts: proj.map((p) => [x(p.date), Math.round(ahead.tss.get(p.date) ?? 0)] as [number, number]), color: C.grey2, axis: 1 as const, barW: 0.7, opacity: 0.7 }] : []),
    { name: 'Fatigue', kind: 'line', pts: s.map((p) => [x(p.date), p.atl]), color: C.violet, width: 1.1 },
    { name: 'Fitness', kind: 'line', pts: s.map((p) => [x(p.date), p.ctl]), color: C.gold, width: 2.2, glow: true, area: 0.16 },
    ...(proj.length ? [{ name: 'Fatigue, if the plan is ridden', kind: 'line' as const, pts: join('atl'), color: C.violet, width: 1, dash: '3 4' }, { name: 'Fitness, if the plan is ridden', kind: 'line' as const, pts: join('ctl'), color: C.gold, width: 2, dash: '6 5' }] : []),
  ];
  // The first six weeks of a record show the figures filling in, whatever the training was (engine/load, FILLING_DAYS): the
  // change over the period is taken from after them, and nothing is said of a day inside them.
  const begins = L.series[0]?.date ?? L.from, early = (d: string) => fillingIn(d, begins);
  const base = early(first.date) ? s.find((p) => !early(p.date)) : first;
  const over = base === first ? <>over {periodWords(L)}</> : base ? <>since {shortIn(base.date, L.t)}, once your record was six weeks long</> : null;
  const change = base ? last.ctl - base.ctl : 0;
  const settled = s.filter((p) => !early(p.date)), peak = settled.reduce((m, p) => (p.ctl > m.ctl ? p : m), settled[0]), low = settled.reduce((m, p) => (p.ctl < m.ctl ? p : m), settled[0]);
  const level = Math.abs(change) < fixedNumbers().fitness.change;
  const tsbs = all.map((p) => p.tsb), fHi = Math.max(14, ...tsbs) + 3;
  // The lane always reaches far enough under "Too much" for the band to hold its name (23 Dec 2026): 15% of its height.
  const much = formEdges().much, fLo = Math.min(Math.min(-32, ...tsbs) - 3, (much - 0.15 * fHi) / 0.85);
  return (
    <ChartShell
      context={<>Fitness, fatigue and form · {periodWords(L)}</>}
      lead={<>Fitness is <b>{Math.round(last.ctl)}</b>{over ? <>, {level ? 'level' : change > 0 ? `up ${Math.round(change)}` : `down ${Math.round(-change)}`} {over}</> : ' so far'}. Form is <b style={`color:${formColor(last.tsb)}`}>{sg(last.tsb)}, {z.name.toLowerCase()}</b>: {z.says}.</>}
      readout={f && <>
        <div class="lc-when">{future ? `${longDay(f.date)} · if the plan is ridden` : at == null ? 'Today' : longDay(f.date)}</div>
        <div class="lc-big">{Math.round(f.ctl)} <small>fitness</small></div>
        {early(f.date) ? <p>Your record began on {longDay(begins)}, and fitness and fatigue start from nothing there. For the first six weeks they show the record filling in, not how hard you trained.</p> : <Pill color={formColor(f.tsb)}>{fz.name} · form {sg(f.tsb)}</Pill>}
        <Kv rows={[
          { name: 'Fitness', value: f.ctl.toFixed(1), color: C.gold },
          { name: 'Fatigue', value: f.atl.toFixed(1), color: C.violet },
          { name: 'Form', value: sg(f.tsb), color: early(f.date) ? C.grey : formColor(f.tsb), kind: 'block' },
          { name: future ? `Planned ${ofLoad}` : `${loadName} that day`, value: future && loadUnknownOn(f.date, L.data.planned, L.data.mine, L.profile) ? NOT_KNOWN : `${Math.round(future ? ahead.tss.get(f.date) ?? 0 : day?.tss ?? 0)}`, color: C.bar, kind: 'block' },
          { name: 'Fitness gained in the 7 days to it', value: wk ? sg(f.ctl - wk.ctl, 1) : '–' },
        ]} />
        {!future && (day?.names.length ? <><ul class="lc-acts">{L.rides.filter((q) => q.date === f.date).map((q) => <li key={q.id}><a href={`#/rides/${q.id}`}>{q.name} ›</a></li>)}</ul><p><a href={`#/calendar?d=${f.date}`}>This day on the calendar ›</a></p></> : <p>Nothing recorded that day.</p>)}
        {peak && <><hr /><p>Highest fitness in this period: {Math.round(peak.ctl)}, on {shortIn(peak.date, L.t)}. Lowest: {Math.round(low.ctl)}, on {shortIn(low.date, L.t)}.</p></>}
      </>}
      legend={<Legend items={[{ name: 'Fitness', color: C.gold }, { name: 'Fatigue', color: C.violet }, { name: `${loadName} each day (right-hand scale)`, color: C.bar, kind: 'block' }, ...(proj.length ? [{ name: 'If the plan is ridden', color: C.gold, dash: '6 5' }] : []), ...FORM_ZONES.map((q, k) => ({ name: q.name, color: FORM_C[k], kind: 'block' as const })).reverse()]} />}
      how={<>Three lanes share one span of days. On top, the gold line is fitness, your average daily {ofLoad} over about six weeks; the thin violet line is fatigue, the same over one week; the faint bars are each day’s {ofLoad}.{proj.length ? ' Right of “Today”, the dashed lines are where both go if the rides on your calendar are ridden as written.' : ''} In the middle, form is fitness less fatigue, colored by the band it sits in. At the bottom, each bar is the fitness gained or lost in a week; the dashed line marks +{rampWise()}, above which a week is building faster than is wise for long.{early(first.date) ? ' Your record begins in this period. Fitness and fatigue start from nothing there, so the first six weeks, in gray, show the figures filling in.' : ''} Run a finger across any lane to read a day in all three.</>}
      plain={<>Fitness climbs when the weeks are steady and falls when they stop. Form below zero is normal while you are building; it is called Too much only at {formEdges().much} or lower. A week that adds more than {rampWise()} to fitness is a general sign of building faster than is wise for long.</>}
      tiles={[
        { name: 'Fitness', value: Math.round(last.ctl), note: base === first ? `${level ? 'level' : sg(change)} over ${periodWords(L)}` : base ? `${level ? 'level' : sg(change)} since ${shortIn(base.date, L.t)}` : 'so far', color: C.gold },
        { name: 'Fatigue', value: Math.round(last.atl), note: `the last week’s average daily ${ofLoad}`, color: C.violet },
        { name: 'Form', value: sg(last.tsb), note: z.name, color: formColor(last.tsb) },
        // The same seven days as the figure beside the chart: a calendar week that has only begun gave another number for one question (24 Dec 2026).
        ...(gained7 != null ? [{ name: `Gained in the 7 days to ${short(last.date)}`, value: sg(gained7, 1), note: gained7 > rampWise() ? `above +${rampWise()}: more than is wise for long` : gained7 <= -0.05 ? 'fitness is falling' : gained7 < 0.05 ? 'fitness is level' : 'a steady build', color: gained7 > rampWise() ? C.vo2 : gained7 < 0 ? C.grey : C.good }] : []),
      ]}
      table={{ name: `Fitness fatigue form ${L.from} to ${L.to}`, head: ['Date', 'Fitness', 'Fatigue', 'Form', loadName], rows: s.map((p) => [p.date, p.ctl.toFixed(1), p.atl.toFixed(1), p.tsb.toFixed(1), Math.round(load.get(p.date)?.tss ?? 0)]).reverse() }}
      question={{ id: 'fitter', ask: 'Am I getting fitter?' }}
    >
      <Scope title="Fitness and fatigue" label={`Fitness and fatigue, with each day’s ${ofLoad} behind`} x0={0} x1={x1} xTicks={ticks} series={top} y2Unit="load" yMin={0} y2Min={0} rules={todayRule}
        snap={all.map((p) => x(p.date))} at={at} onAt={setAt} />
      <Scope title="Form" label="Form, colored by its named band" height={170} x0={0} x1={x1} xTicks={ticks} yMin={fLo} yMax={fHi}
        series={[...(early(first.date) ? [{ name: 'Form, while the record fills in', kind: 'line' as const, pts: s.filter((p) => early(p.date) || p === base).map((p) => [x(p.date), p.tsb] as [number, number]), color: C.grey, width: 1.6 }] : []), { name: 'Form', kind: 'line', pts: settled.map((p) => [x(p.date), p.tsb]), color: C.white, width: 2.2, colorAt: (y) => formColor(y) }, ...(proj.length ? [{ name: 'Form, if the plan is ridden', kind: 'line' as const, pts: join('tsb'), color: C.grey, width: 1.6, dash: '5 4' }] : [])]}
        bands={clearOfLine([{ y0: fLo, y1: formEdges().much, color: FORM_C[0], label: 'Too much', opacity: 0.13 }, { y0: formEdges().much, y1: formEdges().building, color: FORM_C[1], label: 'Building', opacity: 0.11 }, { y0: formEdges().building, y1: formEdges().fresh, color: FORM_C[2], label: 'Balanced', opacity: 0.12 }, { y0: formEdges().fresh, y1: fHi, color: FORM_C[3], label: 'Fresh', opacity: 0.12 }], [...s.map((p) => [x(p.date), p.tsb] as [number, number]), ...(proj.length ? join('tsb') : [])], x1, fHi - fLo)}
        rules={todayRule.map((r) => ({ ...r, label: undefined }))} snap={all.map((p) => x(p.date))} at={at} onAt={setAt} yFmt={(v) => sg(v)} />
      {gains.length > 1 && <Scope title="Fitness gained each week" label="Fitness gained or lost each week" height={140} yMin={gMin} yMax={gMax} x0={0} x1={x1} xTicks={ticks}
        series={[...(early(first.date) ? [{ name: 'Gained while the record fills in', kind: 'bars' as const, pts: gains.filter((g) => early(g.start)).map((g) => [x(g.start) + 3, g.gain] as [number, number]), color: C.grey2, barW: 5, opacity: 0.7 }] : []), { name: 'Gained in the week', kind: 'bars', pts: gains.filter((g) => !early(g.start)).map((g) => [x(g.start) + 3, g.gain] as [number, number]), color: C.good, barW: 5, opacity: 0.9, colorAt: (y) => (y > rampWise() ? C.vo2 : y < 0 ? C.grey : C.good) }]}
        rules={[{ y: rampWise(), label: `+${rampWise()}`, color: C.vo2, dash: '3 4' }, { y: 0, color: C.grey2, dash: '0' }, ...todayRule.map((r) => ({ ...r, label: undefined }))]} yFmt={(v) => sg(v)} />}
    </ChartShell>
  );
}

export const fitnessChart: LabChart = {
  id: 'fitness', name: 'Fitness, fatigue and form', about: 'How much training you carry, and how fresh you are.', question: 'fitter', words: 'ctl atl tsb load pmc ramp projection plan',
  ready: (L) => {
    const withLoad = new Set(L.rides.filter((r) => (rideLoad(r) ?? 0) > 0).map((r) => r.date)).size;
    return withLoad >= 7 ? { state: 'ok' } : withLoad ? { state: 'some', so: `Your data so far: ${plural(withLoad, 'day')} of training. Fitness needs about a week to mean anything.` } : { state: 'none', why: 'Needs recorded activities' };
  },
  tile: (L) => {
    const s = fitnessIn(L), last = s[s.length - 1], base = s.find((p) => !fillingIn(p.date, L.series[0].date)), ch = last && base ? last.ctl - base.ctl : 0;
    const by = new Map(s.map((p) => [p.date, p]));
    return { mini: <Mini label="Your fitness and fatigue over this period" lines={[{ vals: sample((d) => by.get(d)?.atl, L.from, L.to), color: C.violet, width: 1 }, { vals: sample((d) => by.get(d)?.ctl, L.from, L.to), color: C.gold, area: true, width: 2 }]} />, figure: last ? `${Math.round(last.ctl)}` : undefined, label: last ? `fitness · ${!base ? 'so far' : Math.abs(ch) < 1 ? 'level' : ch > 0 ? `up ${Math.round(ch)}` : `down ${Math.round(-ch)}`} · form ${sg(last.tsb)}` : undefined };
  },
  Page: FitnessPage,
};

// ---------- the power curve ----------

const durWords = (s: number) => (s < 60 ? `${s} seconds` : s === 60 ? '1 minute' : s < 3600 ? `${s / 60} minutes` : s === 3600 ? '1 hour' : `${s / 3600} hours`);
/** The kinds of effort along the curve, by length: general names, the same for every rider. */
const EFFORT_BANDS = [
  { x0: 1, x1: 15, label: 'Sprint', color: C.sprint }, { x0: 15, x1: 120, label: 'Short and hard', short: 'Short', color: C.vo2 }, { x0: 120, x1: 480, label: 'VO2max', short: 'VO2', color: C.thr },
  { x0: 480, x1: 2400, label: 'Threshold', short: 'Thr', color: C.tempo }, { x0: 2400, x1: 7200, label: 'Endurance', short: 'End', color: C.end },
];
const CURVE_STOPS: Array<[number, string]> = [[1, C.sprint], [8, C.sprint], [45, C.vo2], [240, C.thr], [1100, C.tempo], [4200, C.end], [7200, C.end]];

function curveSets(L: LabData) {
  const withW = L.curves.filter((c) => c.w?.length);
  const pick = (a: string, b: string) => withW.filter((c) => c.date >= a && c.date <= b);
  const now = pick(L.from, L.to), pb = periodBefore(L.from, L.to), before = pick(pb.from, pb.to);
  const best = (cs: typeof withW) => (cs.length ? bestCurve(cs.map((c) => c.w)) : []);
  const when = CURVE_SECONDS.map((_, k) => { let m = 0, d = ''; for (const c of now) if ((c.w[k] ?? 0) > m) { m = c.w[k]; d = c.date; } return d; });
  return { now: best(now), before: best(before), all: best(withW), when, rides: now.length, total: withW.length };
}

/** How recently each best of the period was set: a cell under each length, gold when new, dim when old. */
function Recency({ when, to, from }: { when: string[]; to: string; from: string }) {
  const [ref, W] = useWidth<HTMLDivElement>(720);
  const padL = 46, pw = Math.max(10, W - padL - 12), span = Math.max(1, dayN(from, to));
  const X = (v: number) => padL + (Math.log(v) - Math.log(1)) / (Math.log(7200) - Math.log(1)) * pw;
  const cells = CURVE_SECONDS.map((sec, k) => ({ sec, k, d: when[k] })).filter((c) => c.d);
  return (
    <div ref={ref} class="sc">
      <svg width={W} height={46} viewBox={`0 0 ${W} 46`} role="img" aria-label="How recently each best was set">
        <text class="sc-title" x={padL} y={10}>How recently each best was set</text>
        {cells.map((c) => {
          const a = c.k ? Math.sqrt(CURVE_SECONDS[c.k - 1] * c.sec) : 1, b = c.k < CURVE_SECONDS.length - 1 ? Math.sqrt(c.sec * CURVE_SECONDS[c.k + 1]) : 7200;
          const age = dayN(c.d, to), fresh = 1 - Math.min(1, age / span), wk = Math.round(age / 7);
          const wide = X(b) - X(a);
          return <g key={c.sec}><rect x={X(a) + 1.5} width={Math.max(2, wide - 3)} y={16} height={24} rx="6" fill={C.gold} opacity={0.14 + 0.8 * fresh} /><title>{`${CURVE_LABELS[c.k]}: set ${short(c.d)}`}</title>
            {wide > 30 && <text class="sc-num" x={(X(a) + X(b)) / 2} y={32} text-anchor="middle" style={`fill:${fresh > 0.55 ? '#14100A' : 'var(--ink)'};font-weight:600`}>{wk < 1 ? (wide > 58 ? 'this week' : 'now') : `${wk} wk`}</text>}</g>;
        })}
      </svg>
    </div>
  );
}

function PowerPage({ L }: { L: LabData }) {
  const [at, setAt] = useState<number | null>(null);
  const kg = L.profile.weightKg > 0 ? L.profile.weightKg : 0;
  const [perKg, setPerKg] = useState(false);
  const c = useMemo(() => curveSets(L), [L.curves, L.from, L.to]);
  const div = perKg && kg ? kg : 1;
  const pts = (w: number[]) => CURVE_SECONDS.map((s, k) => [s, (w[k] ?? 0) / div] as [number, number]).filter((p) => p[1] > 0);
  const fit = useMemo(() => fitCp(FIT_SECONDS.map((s) => ({ seconds: s, watts: c.now[CURVE_SECONDS.indexOf(s)] ?? 0 })).filter((e) => e.watts > 0)), [c.now]);
  const k = at != null ? CURVE_SECONDS.indexOf(at) : CURVE_SECONDS.indexOf(1200);
  const sec = CURVE_SECONDS[k];
  const f = (v?: number) => (v && v > 0 ? (perKg && kg ? `${(v / kg).toFixed(2)} W/kg` : `${Math.round(v)} W`) : '–');
  const i20 = CURVE_SECONDS.indexOf(1200), i5s = CURVE_SECONDS.indexOf(5);
  const d20 = (c.now[i20] ?? 0) - (c.before[i20] ?? 0);
  const model = (s: number) => (fit?.ok ? fit.cp + fit.wPrime / s : 0);
  // Where this period sits furthest below the line its own best efforts fit: the length most worth testing.
  const short3 = fit?.ok ? FIT_SECONDS.map((s) => ({ s, now: c.now[CURVE_SECONDS.indexOf(s)] ?? 0, off: (c.now[CURVE_SECONDS.indexOf(s)] ?? 0) / model(s) - 1 })).filter((q) => q.now > 0 && q.off <= -0.03).sort((a, b) => a.off - b.off)[0] : undefined;
  const inModel = fit?.ok && sec >= 120 && sec <= 1800;
  const offAt = inModel && c.now[k] ? c.now[k] / model(sec) - 1 : undefined;
  const vsBefore = c.now[k] && c.before[k] ? c.now[k] / c.before[k] - 1 : undefined;
  const nowPts = pts(c.now);
  const lowest = Math.min(...[...nowPts, ...pts(c.before), ...pts(c.all)].map((q) => q[1]));
  const series: Series[] = [
    { name: 'All time', kind: 'line', pts: pts(c.all), color: C.grey2, width: 1.6, smooth: true },
    ...(c.before.length ? [{ name: 'The period before', kind: 'line' as const, pts: pts(c.before), color: C.grey, width: 1.6, smooth: true }] : []),
    ...(fit?.ok ? [{ name: 'What your best efforts predict', kind: 'line' as const, pts: [120, 180, 300, 450, 600, 900, 1200, 1800].map((s) => [s, model(s) / div] as [number, number]), color: C.white, width: 1.4, dash: '1 5', smooth: true }] : []),
    { name: 'This period', kind: 'line', pts: nowPts, color: C.gold, width: 3.5, smooth: true, glow: true, area: 0.16, stops: CURVE_STOPS },
  ];
  const ftp = knownFtp(L.profile), stc = stcNow();
  // The FTP in force and where it came from, said as Settings › Thresholds and zones says it.
  const entry = entryOn(getThresholdCtx()?.ftp, L.t), from = ftp && entry?.value === Math.round(ftp) ? ftpStatus(entry, short) : undefined;
  return (
    <ChartShell
      context={<>The power curve · {plural(c.rides, 'ride')} with power in {periodWords(L)}</>}
      lead={c.now[i20] ? <>Your best 20 minutes is <b>{Math.round(c.now[i20])} W</b>{c.before[i20] ? <>, {Math.abs(d20) < 1 ? 'the same as' : `${Math.round(Math.abs(d20))} W ${d20 > 0 ? 'above' : 'below'}`} the period before</> : null}{c.all[i20] > c.now[i20] ? <>. Your best ever is {Math.round(c.all[i20])} W</> : c.total > c.rides ? <>, your best on record</> : null}.{short3 ? <> Your {durWords(short3.s)} best sits below what your other efforts predict.</> : null}</>
        : <>The best power you held for every length of effort, from one second to two hours, across {plural(c.rides, 'ride')} in {periodWords(L)}.</>}
      readout={<>
        <div class="lc-when">Best {durWords(sec)}</div>
        <div class="lc-big">{f(c.now[k])}</div>
        {vsBefore != null && <Pill color={vsBefore >= 0 ? C.good : C.watch}>{Math.abs(vsBefore) < 0.0005 ? 'Level with the period before' : `${vsBefore >= 0 ? '▲' : '▼'} ${Math.abs(vsBefore * 100).toFixed(1)}% on the period before`}</Pill>}
        <Kv rows={[
          { name: 'The period before', value: f(c.before[k]), color: C.grey },
          { name: 'All time', value: f(c.all[k]), color: C.grey2 },
          ...(inModel ? [{ name: 'Predicted by your best efforts', value: f(model(sec)), color: C.white, dash: '1 4' }] : []),
          ...(offAt != null ? [{ name: 'Against that prediction', value: `${sg(offAt * 100, 1)}%` }] : []),
          { name: 'Set on', value: c.when[k] ? short(c.when[k]) : '–' },
          ...(ftp && c.now[k] ? [{ name: 'Against your FTP', value: `×${(c.now[k] / ftp).toFixed(2)}` }] : []),
        ]} />
        {offAt != null && offAt <= -0.03 && <p><b style={`color:${asText(C.watch)}`}>Worth testing.</b> This length sits below the line your other efforts fit, which usually means you have not gone all-out at it lately.</p>}
        {!fit?.ok && c.now.length > 0 && <p>No prediction line is drawn: this period’s best 2- to 30-minute efforts do not fit one, which usually means they were not all-out.</p>}
      </>}
      legend={<>
        <Legend items={[{ name: 'This period, colored by the kind of effort', color: C.vo2 }, ...(c.before.length ? [{ name: 'The period before', color: C.grey }] : []), { name: 'All time', color: C.grey2 }, ...(fit?.ok ? [{ name: 'What your best 2- to 30-minute efforts predict', color: C.white, dash: '1 4' }] : [])]} />
        {kg > 0 && <div class="seg lc-seg" role="radiogroup" aria-label="Show power as"><button role="radio" aria-checked={!perKg} class={!perKg ? 'on' : ''} onClick={() => setPerKg(false)}>Watts</button><button role="radio" aria-checked={perKg} class={perKg ? 'on' : ''} onClick={() => setPerKg(true)}>Watts per kilo</button></div>}
      </>}
      how={<>Left to right is the length of an effort, from one second to two hours; both scales are squeezed so the short efforts have room. The height is the most power you held for that long. The colored line is this period, its color following the kind of effort named along the top; the gray lines are the period before and your whole history. The dotted line is what your best 2- to 30-minute efforts predict for the lengths between. The strip beneath shows how long ago each best was set. Run a finger across to read any length. {leftOutWords(L.curves)}</>}
      plain={<>Where the colored line sits on the gray ones, this period holds your best on record. Where it dips under the dotted line, you have probably not gone all-out at that length lately. A dim cell in the strip is an old best: it may be out of date.{perKg ? ` Watts per kilo uses the weight in your settings, ${kg} kg.` : ''}</>}
      tiles={[
        ...(c.now[i5s] ? [{ name: 'Sprint · best 5 seconds', value: f(c.now[i5s]), note: c.when[i5s] ? `set ${short(c.when[i5s])}` : undefined, color: C.sprint }] : []),
        ...(fit?.ok ? [{ name: 'Critical power', value: f(fit.cp), note: 'what you could hold for a long time', color: C.tempo }] : []),
        stc ? { name: 'Your STC', value: `${kj(stc.value)} kJ`, note: stc.source === 'rides' ? `raised by your ride of ${short(stc.from)}` : `from your STC test of ${short(stc.tested)}`, color: C.vo2 }
          : { name: 'Your STC', value: '–', note: <a href="#/workout/lib-stc">Take the STC test</a>, color: C.vo2 },
        ...(ftp ? [{ name: 'Your FTP', value: f(ftp), note: from ? <StatusTag s={from} /> : L.profile.ftpSetOn ? `set ${short(L.profile.ftpSetOn)}` : undefined, color: C.end, last: true }] : []),
      ]}
      table={{ name: `Power curve ${L.from} to ${L.to}`, head: ['Length', 'This period (W)', 'Set on', 'Period before (W)', 'All time (W)', ...(kg ? ['This period (W/kg)'] : [])], rows: CURVE_SECONDS.map((s, i) => [CURVE_LABELS[i], Math.round(c.now[i] ?? 0) || '', c.when[i], Math.round(c.before[i] ?? 0) || '', Math.round(c.all[i] ?? 0) || '', ...(kg ? [c.now[i] ? (c.now[i] / kg).toFixed(2) : ''] : [])]) }}
      question={{ id: 'profile', ask: 'What am I good at, and what holds me back?' }}
    >
      <Scope label="Best power for every length of effort" xLog yLog x0={1} x1={7200} xTicks={[[1, '1 s'], [5, '5 s'], [15, '15 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min'], [3600, '1 h'], [7200, '2 h']]} series={series} strip={EFFORT_BANDS}
        yUnit={perKg && kg ? 'W/kg' : 'W'} yMin={isFinite(lowest) ? lowest * 0.82 : undefined} snap={CURVE_SECONDS.filter((_, i) => (c.now[i] ?? 0) > 0)} at={at} onAt={(v) => { if (v != null) setAt(v); }} height={360}
        notes={short3 ? [{ x: short3.s, y: short3.now / div, text: 'Below what your other efforts predict', color: C.watch }] : []} />
      <Recency when={c.when} from={L.from} to={L.to} />
    </ChartShell>
  );
}

export const powerChart: LabChart = {
  id: 'power', name: 'The power curve', about: 'Your best power for every length of effort.', question: 'profile', words: 'mmp best efforts critical power watts per kilo',
  ready: (L) => {
    if (!hasPowerHistory(L.rides)) return { state: 'none', why: 'Needs rides recorded with power' };
    const n = L.curves.filter((c) => c.w?.some((v) => v > 0)).length;
    return n >= 3 ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${plural(n, 'ride')} with power` } : { state: 'none', why: L.building ? 'Your rides are still being read' : 'Needs rides with a power meter' };
  },
  tile: (L) => {
    const c = curveSets(L), i20 = CURVE_SECONDS.indexOf(1200);
    const log = (w: number[]) => CURVE_SECONDS.map((_, i) => (w[i] > 0 ? Math.log(w[i]) : null));
    return { mini: <Mini label="Your power curve for this period against all time" lines={[{ vals: log(c.all), color: C.grey2 }, { vals: log(c.now), color: C.gold, width: 2.4, rainbow: [C.sprint, C.vo2, C.thr, C.tempo, C.end], area: true }]} />, figure: c.now[i20] ? `${Math.round(c.now[i20])} W` : undefined, label: c.now[i20] ? 'best 20 minutes in this period' : 'no rides with power in this period' };
  },
  Page: PowerPage,
};

// ---------- records: a scoreboard of every kind of record, in Records.tsx ----------

export const recordsChart: LabChart = {
  id: 'records', name: 'Records', about: 'Your records, and how close you are to them now.', question: 'profile', words: 'peak power bests personal fastest speed top speed longest distance climbing biggest week month heart rate days in a row',
  // Any rider with a ride has records (29 Nov 2026): it used to need a power meter.
  ready: (L) => (L.rides.some((r) => r.sport === 'ride' && !r.notTraining) ? { state: 'ok' } : { state: 'none', why: L.building ? 'Your rides are still being read' : 'Needs a ride' }),
  tile: (L) => {
    const lines = recordLines(L.rides, L.curves, (d) => weekStart(d)).filter((l) => l.group === 'power' || l.group === 'rides');
    const rows = lines.map((l) => boardRow(l, L.from, L.to, L.earliest));
    const whole = L.from <= L.earliest, n = rows.filter((r) => r.isNew).length;
    const newest = [...rows].sort((a, b) => (a.record.date < b.record.date ? 1 : -1))[0];
    // A load record says which load in its words, so its figure is the number alone. The line is worded to fit two rows of
    // the narrowest iPhone's card with its date (23 Dec 2026).
    const load = newest?.line.unit === 'load', what = !newest ? '' : load ? `biggest ${midSentence(metricNames().load)}` : newest.line.label.toLowerCase();
    return { mini: <Mini label="This period's best for each record, as a share of the record" bars={{ vals: rows.map((r) => (r.share ?? 0) * 100), colors: rows.map((r) => (r.period && r.period.value >= r.record.value ? C.gold : C.grey2)) }} />,
      figure: whole || !n ? (newest ? recordValue(newest.record.value, newest.line.unit, L.imperial).slice(0, load ? 1 : 2).filter(Boolean).join(' ') : undefined) : `${n}`,
      label: whole || !n ? (newest ? `newest record: ${what}${newest.line.group === 'power' ? ' of power' : ''}, ${short(newest.record.date)}` : 'no records yet') : `new ${n === 1 ? 'best' : 'bests'} in this period` };
  },
  Page: RecordsPage,
};

// ---------- durability ----------

export const durabilityChart: LabChart = {
  id: 'durability', name: 'Durability', about: 'How well your power holds late in a ride.', question: 'profile', words: 'fatigue resistance fade late stamina',
  ready: (L) => {
    if (!hasPowerHistory(L.rides)) return { state: 'none', why: 'Needs rides recorded with power' };
    const n = L.curves.filter((c) => LATE_LENGTHS.some((e) => lateAt(c.late, e)[0])).length;
    return n >= DURABILITY_MIN_RIDES ? { state: 'ok' } : n ? { state: 'some', so: `Your data so far: ${n} of ${DURABILITY_MIN_RIDES} long rides with a hard effort early and late` } : { state: 'none', why: L.building ? 'Your rides are still being read' : 'Needs long rides with a hard effort early and late' };
  },
  tile: (L) => {
    const d = durability(L.curves, L.from, L.to, 1200), d5 = durability(L.curves, L.from, L.to, 300);
    const use = d.rides.length >= d5.rides.length ? d : d5;
    const shares = use.rides.map((r) => r.after / r.before * 100);
    return { mini: <Mini label="Share of fresh power held late, ride by ride" bars={{ vals: shares, colors: shares.map((v) => (v >= HOLDS ? C.good : v >= HOLDS - 10 ? C.gold : C.watch)) }} />, figure: shares.length ? `${Math.round(shares.reduce((a, b) => a + b, 0) / shares.length)}%` : undefined, label: shares.length ? `of fresh ${use.effort === 300 ? '5' : '20'}-minute power held late · ${plural(shares.length, 'ride')}` : 'no such rides in this period' };
  },
  Page: DurabilityPage,
};

/**
 * Each band's name put at the end of the band the line leaves clear: the right, unless the line runs through the
 * name's strip there and not at the left. The strip is the top eighth of the chart's height and the last sixth of
 * its width, which is about what a name covers.
 */
export function clearOfLine(bands: Band[], pts: Array<[number, number]>, x1: number, span: number): Band[] {
  const deep = span / 8, wide = x1 / 6;
  const hit = (b: Band, left: boolean) => pts.some(([px, py]) => (left ? px <= wide : px >= x1 - wide) && py <= b.y1 && py >= b.y1 - deep);
  return bands.map((b) => ({ ...b, labelAt: hit(b, false) && !hit(b, true) ? 'left' as const : 'right' as const }));
}
