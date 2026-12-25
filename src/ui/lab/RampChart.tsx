/**
 * Your ramp test, drawn (approved from the mockup, 1 Dec 2026): breathing through the test as a smoothed line with the
 * readings faint behind it, the power ridden as steps (or heart rate, by a switch), each threshold a dot on the
 * breathing line with a line dropped through three zone bars laid along the test: the zones as this test suggests, as
 * set now, and as the rider's rides suggest. A threshold the test read has a solid line; one placed from the rate of
 * air the rider has set has a dashed one. The test is the controlled case, so this leads the Breathing page.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { sixties } from '../../engine/sixty';
import type { StreamSet } from '../../data/db';
import { breathAcross, breathAcrossHr, reaches, suggestTops } from '../../engine/breathAcross';
import { rampSeries, valueAt, whenBreathing, whenReached, type RampSeries } from '../../engine/rampChart';
import { ladderTops, rideHrZones, ridePowerZones } from '../../engine/zones';
import { cachedRecording, recordingOf } from '../../sync/ownService';
import { useWidth } from '../useWidth';
import { HZC, ZC } from './look';
import type { LabData } from './useLab';
import { BAND_BAR } from './ZoneBands';
import { longDay, short, shortIn } from './util';

interface Mark { which: 'vt1' | 'vt2'; t: number; watts?: number; hr?: number; ve?: number; read: boolean }

/** The ramp tests that could be drawn: those tied to an activity, newest first. */
export const rampTests = (L: LabData) => L.tests.filter((q) => q.kind === 'ramp' && q.rideId);

export function RampChart({ L, onNone }: { L: LabData; onNone?: () => void }) {
  const tests = useMemo(() => rampTests(L), [L.tests]);
  const [key, setKey] = useState<string | undefined>(undefined);
  const [series, setSeries] = useState<Record<string, RampSeries | null>>({});
  const [second, setSecond] = useState<'power' | 'hr'>('power');
  const [ref, W] = useWidth<HTMLDivElement>(900);
  // Read each test's recording from this device until one with breathing is found; the newest such is shown first.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const got: Record<string, RampSeries | null> = {};
      for (const q of tests) {
        if (q.key in series) { got[q.key] = series[q.key]; continue; }
        let s: StreamSet | undefined;
        try { s = (await cachedRecording(q.rideId!)) ?? (await recordingOf(q.rideId!)); } catch { s = undefined; }
        got[q.key] = s?.time?.length ? rampSeries(s) : null;
      }
      if (alive) setSeries(got);
    })();
    return () => { alive = false; };
  }, [tests.map((q) => q.key).join('|')]);
  const usable = tests.filter((q) => series[q.key]?.hasBreath);
  const read = tests.length > 0 && tests.every((q) => q.key in series);
  useEffect(() => { if (read && !usable.length) onNone?.(); }, [read, usable.length]);
  const test = usable.find((q) => q.key === key) ?? usable[0];
  const S = test ? series[test.key]! : undefined;
  const ftp = L.profile.ftp ?? 0, lthr = L.profile.lthr ?? 0;
  const rides = useMemo(() => {
    const P = breathAcross(L.curves, ftp, L.from, L.to, { vt1Ve: L.profile.vt1Ve, vt2Ve: L.profile.vt2Ve });
    const H = breathAcrossHr(L.curves, L.from, L.to), air = H.points.map((p) => [p.hr, p.ve] as [number, number]);
    const hv = (ve?: number) => { const x = ve ? reaches(air, ve) : undefined; return x != null ? Math.round(x) : undefined; };
    return { w1: P.marks.find((m) => m.which === 'vt1')?.watts, w2: P.marks.find((m) => m.which === 'vt2')?.watts, h1: hv(L.profile.vt1Ve), h2: hv(L.profile.vt2Ve) };
  }, [L.curves, ftp, L.from, L.to, L.profile.vt1Ve, L.profile.vt2Ve]);
  if (!test || !S) return null;
  const pts = S.points, basis = second === 'hr' && S.hasHr && lthr > 0 ? 'hr' : 'power';
  const of = basis === 'power' ? 'watts' as const : 'hr' as const, unit = basis === 'power' ? 'W' : 'bpm';
  const b = test.result?.breath;
  const mark = (which: 'vt1' | 'vt2'): Mark | undefined => {
    const r = which === 'vt1' ? b?.vt1 : b?.vt2, set = which === 'vt1' ? L.profile.vt1Ve : L.profile.vt2Ve;
    if (r?.watts) { const t = whenReached(pts, r.watts, 'watts'); if (t != null) return { which, t, watts: Math.round(r.watts), hr: r.hr != null ? Math.round(r.hr) : (valueAt(pts, t, 'hr') != null ? Math.round(valueAt(pts, t, 'hr')!) : undefined), ve: r.ve ?? valueAt(pts, t, 'line'), read: true }; }
    if (set) { const t = whenBreathing(pts, set); if (t != null) { const w = valueAt(pts, t, 'watts'), h = valueAt(pts, t, 'hr'); return { which, t, watts: w != null ? Math.round(w) : undefined, hr: h != null ? Math.round(h) : undefined, ve: set, read: false }; } }
    return undefined;
  };
  const m1 = mark('vt1'), m2raw = mark('vt2'), m2 = m2raw && (!m1 || m2raw.t > m1.t) ? m2raw : undefined;
  const marks = [m1, m2].filter((m): m is Mark => !!m);
  const valOf = (m?: Mark) => (m ? (basis === 'power' ? m.watts : m.hr) : undefined);
  const ladder = basis === 'power' ? ridePowerZones(L.profile) : rideHrZones(L.profile), thr = basis === 'power' ? ftp : lthr;
  const now = ladderTops(ladder, thr), colors = basis === 'power' ? ZC : HZC;
  const fromTest = thr > 0 ? suggestTops(now, valOf(m1), valOf(m2)) : undefined;
  const fromRides = thr > 0 ? suggestTops(now, basis === 'power' ? rides.w1 : rides.h1, basis === 'power' ? rides.w2 : rides.h2) : undefined;
  const bars: Array<{ name: string; sub: string; tops?: number[]; why?: string }> = [
    { name: 'From this test', sub: 'what its thresholds suggest', tops: fromTest?.tops, why: marks.length ? 'Set to these thresholds, one zone would not rise above the one below it, so no zones are suggested from this test.' : 'This test placed no threshold, so it suggests no zones.' },
    { name: 'As set now', sub: 'in Settings', tops: thr > 0 ? now : undefined, why: basis === 'power' ? 'No FTP is set.' : 'No threshold heart rate is set.' },
    { name: 'From your rides', sub: fromRides ? `${shortIn(L.from, L.t)} to ${shortIn(L.to, L.t)}` : 'not drawn yet', tops: fromRides?.tops, why: 'Your rides with the breathing sensor in this period do not yet place your thresholds. When they do, this bar is drawn.' },
  ];
  // Layout
  const narrow = W < 640, lab = narrow ? 0 : 150, padR = narrow ? 40 : 56, padL = lab + (narrow ? 38 : 0);
  const pw = Math.max(120, W - padL - padR), x1 = Math.max(60, S.seconds), X = (t: number) => padL + (Math.max(0, Math.min(x1, t)) / x1) * pw;
  const boxW = narrow ? 168 : 268, boxH = 40;
  const boxes = marks.map((m, i) => { const x = X(m.t); return { m, x, left: Math.max(0, Math.min(W - boxW, marks.length > 1 ? (i === 0 ? x - boxW : x) : x - boxW / 2)) }; });
  const stacked = boxes.length === 2 && boxes[0].left + boxW + 6 > boxes[1].left;
  const padT = boxes.length ? (stacked ? 2 * boxH + 16 : boxH + 16) : 14, ph = narrow ? 220 : 300, foot = padT + ph;
  const lines = pts.filter((p) => p.line != null).map((p) => p.line!), raws = pts.filter((p) => p.ve != null).map((p) => p.ve!);
  const v0 = Math.floor((Math.min(...lines, ...raws) - 2) / 10) * 10, v1 = Math.ceil((Math.max(...lines, ...raws) + 2) / 10) * 10, Yv = (v: number) => padT + (1 - (v - v0) / (v1 - v0)) * ph;
  const sv = pts.map((p) => (basis === 'power' ? p.watts : p.hrLine)).filter((v): v is number => v != null && v > 0);
  const stepS = basis === 'power' ? 50 : 20, s0 = Math.floor((Math.min(...sv) - 5) / stepS) * stepS, s1 = Math.ceil((Math.max(...sv) + 5) / stepS) * stepS, Ys = (v: number) => padT + (1 - (v - s0) / (s1 - s0)) * ph;
  const bh = 30, gap = narrow ? 26 : 12, barsTop = foot + 34 + (narrow ? 14 : 0), H = barsTop + bars.length * (bh + gap) - gap + 6;
  const secondCol = basis === 'power' ? 'var(--ink-2)' : 'var(--lc-hrline)';
  const path = (xs: Array<[number, number]>) => xs.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const breath = pts.filter((p) => p.line != null).map((p) => [X(p.t + 7.5), Yv(p.line!)] as [number, number]);
  const stepsD = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Ys(p.watts).toFixed(1)} L${X(p.t + 15).toFixed(1)},${Ys(p.watts).toFixed(1)}`).join(' ');
  const hrD = path(pts.filter((p) => p.hrLine != null).map((p) => [X(p.t + 7.5), Ys(p.hrLine!)] as [number, number]));
  const mins = Math.max(1, Math.round(x1 / 60 / (narrow ? 4 : 7))), xt: number[] = []; for (let m = 0; m * 60 <= x1; m += mins) xt.push(m);
  const ticks = (lo: number, hi: number) => Array.from({ length: 5 }, (_, k) => lo + ((hi - lo) * k) / 4);
  const d4 = fromTest && fromTest.tops[3] != null ? fromTest.tops[3] - now[3] : undefined;
  const say = (m: Mark) => `${m.watts != null ? `${m.watts} W` : ''}${m.watts != null && m.hr != null ? ' · ' : ''}${m.hr != null ? `${m.hr} bpm` : ''}`;
  return (
    <div class="bz rt">
      <h3 class="lc-sub">Your ramp test <em>{longDay(test.date)} · {sixties(S.seconds)[0]} min {String(sixties(S.seconds)[1]).padStart(2, '0')} s</em></h3>
      <div class="bz-top">
        <p class="ba-lead">{m2 ? <>Your second threshold came at <b>{m2.watts} W</b>{m2.hr != null ? <> and <b>{m2.hr} bpm</b></> : null}{m2.read ? '' : ', placed from the rate of air you set'}.</> : m1 ? <>Your first threshold came at <b>{m1.watts} W</b>{m1.hr != null ? <> and <b>{m1.hr} bpm</b></> : null}.</> : 'This test placed neither breathing threshold.'}{basis === 'power' && d4 != null ? <> By this test the top of <b style={`color:${colors[3]}`}>zone 4</b> {d4 === 0 ? 'is where it is set' : `sits ${Math.abs(d4)} W ${d4 < 0 ? 'below' : 'above'} where it is set`}.</> : null}</p>
        <div class="rt-ctl">
          {usable.length > 1 && <select aria-label="Which ramp test" value={test.key} onChange={(e) => setKey((e.target as HTMLSelectElement).value)}>{usable.map((q) => <option key={q.key} value={q.key}>Ramp test · {short(q.date)}</option>)}</select>}
          {S.hasHr && lthr > 0 && <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Beside the breathing, show"><button role="radio" aria-checked={basis === 'power'} class={basis === 'power' ? 'on' : ''} onClick={() => setSecond('power')}>Power</button><button role="radio" aria-checked={basis === 'hr'} class={basis === 'hr' ? 'on' : ''} onClick={() => setSecond('hr')}>Heart rate</button></div>}
        </div>
      </div>
      <div class="ba-key"><span><i style="background:var(--lc-air)" />Air breathed, smoothed over about two minutes</span><span><i class="dot" style="background:var(--lc-air)" />each quarter-minute</span><span><i style={`background:${secondCol}`} />{basis === 'power' ? 'Power, as ridden' : 'Heart rate'}</span><span><i class="solid" />a threshold this test read</span><span><i class="dash" />a threshold placed from the rate of air you set</span></div>
      <div ref={ref} class="sc">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-readings={breath.length} aria-label={`Air breathed through the ramp test of ${longDay(test.date)}, with ${basis === 'power' ? 'the power ridden' : 'heart rate'}, each threshold marked, and the zones laid along the test beneath`}>
          <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="var(--lc-edge)" />
          {ticks(v0, v1).map((v, k) => <g key={`v${k}`}><line x1={padL} x2={padL + pw} y1={Yv(v)} y2={Yv(v)} stroke="var(--ink)" stroke-opacity="0.07" /><text class="sc-num ba-v" x={padL - 7} y={Yv(v) + 3.5} text-anchor="end">{Math.round(v)}</text></g>)}
          {ticks(s0, s1).map((v, k) => <text key={`s${k}`} class="sc-num" x={padL + pw + 7} y={Ys(v) + 3.5} style={`fill:${secondCol};font-weight:650`}>{Math.round(v)}</text>)}
          <text class="ba-ax ba-v" transform={`translate(${padL - (narrow ? 28 : 40)} ${padT + ph / 2}) rotate(-90)`} text-anchor="middle">Air breathed (L/min)</text>
          <text class="ba-ax" transform={`translate(${W - (narrow ? 8 : 10)} ${padT + ph / 2}) rotate(90)`} text-anchor="middle" style={`fill:${secondCol}`}>{basis === 'power' ? 'Power (W)' : 'Heart rate (bpm)'}</text>
          {xt.map((m) => <text key={m} class="sc-num" x={X(m * 60)} y={foot + 15} text-anchor={m === 0 ? 'start' : 'middle'}>{m} min</text>)}
          {basis === 'power' ? <path d={stepsD} fill="none" stroke={secondCol} stroke-width="1.8" opacity="0.85" /> : <><path d={hrD} fill="none" stroke="var(--lc-card)" stroke-width="5" /><path d={hrD} fill="none" stroke={secondCol} stroke-width="2.4" /></>}
          {pts.filter((p) => p.ve != null).map((p) => <circle key={p.t} cx={X(p.t + 7.5)} cy={Yv(p.ve!)} r="2.4" fill="var(--lc-air)" opacity="0.32" />)}
          <path d={path(breath)} fill="none" stroke="var(--lc-card)" stroke-width="6" stroke-linejoin="round" /><path d={path(breath)} fill="none" stroke="var(--lc-air)" stroke-width="3" stroke-linejoin="round" />
          {bars.map((bar, k) => { const y = barsTop + k * (bh + gap); const edges = bar.tops ? [0, ...bar.tops.map((v) => whenReached(pts, v, of)).filter((t): t is number => t != null), x1] : []; return <g key={bar.name}>
            {narrow ? <text x={0} y={y - 6} style="font-size:12px;font-weight:650;fill:var(--ink)">{bar.name} <tspan style="font-weight:400;fill:var(--ink-2)">{bar.sub}</tspan></text> : <><text x={0} y={y + 13} style="font-size:12.5px;font-weight:650;fill:var(--ink)">{bar.name}</text><text x={0} y={y + 27} style="font-size:11px;fill:var(--ink-2)">{bar.sub}</text></>}
            {!bar.tops ? <rect x={padL} y={y} width={pw} height={bh} rx="5" fill="none" stroke="var(--ink-3)" stroke-dasharray="4 4" />
              : edges.slice(0, -1).map((a, i) => { const e = edges[i + 1], w = X(e) - X(a), c = colors[Math.min(i, colors.length - 1)]; return w <= 0 ? null : <g key={i}>
                <rect x={X(a)} y={y} width={w} height={bh} fill={c} opacity="0.26" /><rect x={X(a)} y={y + bh - BAND_BAR + 1} width={w} height={BAND_BAR - 1} fill={c} />
                {i > 0 && <line x1={X(a)} x2={X(a)} y1={y} y2={y + bh} stroke="var(--lc-card)" stroke-width="2" />}
                {w > 58 ? <><text x={X(a) + 4} y={y + 11} style="font-size:11px;font-weight:650;fill:var(--ink)">Zone {i + 1}</text>{i > 0 && <text x={X(a) + 4} y={y + 22} style="font-size:10px;fill:var(--ink-2)">from {bar.tops![i - 1]} {unit}</text>}</> : w > 20 ? <text x={X(a) + 3} y={y + 12} style="font-size:10.5px;font-weight:650;fill:var(--ink)">Z{i + 1}</text> : null}
              </g>; })}
          </g>; })}
          {boxes.map(({ m, x, left }, i) => { const y = stacked && i === 1 ? boxH + 6 : 2; return <g key={m.which}>
            <line x1={x} x2={x} y1={y + boxH} y2={H - 4} stroke="var(--ink)" stroke-width="1.8" stroke-dasharray={m.read ? undefined : '5 4'} />
            {m.ve != null && <circle cx={x} cy={Yv(valueAt(pts, m.t, 'line') ?? m.ve)} r="6" fill="var(--ink)" stroke="var(--lc-card)" stroke-width="2" />}
            <rect x={left} y={y} width={boxW} height={boxH} rx="7" fill="var(--ink)" />
            <text x={left + boxW / 2} y={y + 16} text-anchor="middle" style="font-size:11.5px;font-weight:650;fill:var(--lc-card)">{narrow ? (m.which === 'vt1' ? 'VT1' : 'VT2') : m.which === 'vt1' ? 'First threshold (VT1)' : 'Second threshold (VT2)'} · {say(m)}</text>
            <text x={left + boxW / 2} y={y + 31} text-anchor="middle" style="font-size:10.5px;fill:var(--lc-card);opacity:.85">{m.ve != null ? `${m.ve.toFixed(1)} L/min · ` : ''}{m.read ? 'read by this test' : narrow ? 'as you set it' : 'as you set it · not read by this test'}</text>
          </g>; })}
        </svg>
      </div>
      {bars.filter((x) => !x.tops).map((x) => <p key={x.name} class="lb-note" style="margin:0"><b>{x.name}:</b> {x.why}</p>)}
      <div class="bz-foot">
        {fromTest && <div class="zn-table"><table>
          <thead><tr><th>Boundary</th><th class="r">From this test</th><th class="r">As set now</th><th class="r">Difference</th>{fromRides && <th class="r">From your rides</th>}</tr></thead>
          <tbody>{now.map((a, i) => { const t = fromTest.tops[i], d = t - a; return <tr key={i}><td>Top of zone {i + 1}</td><td class="r num"><b>{t} {unit}</b></td><td class="r num">{a} {unit}</td><td class="r num"><b>{d === 0 ? 'the same' : `${d > 0 ? '+' : '−'}${Math.abs(d)} ${unit}`}</b></td>{fromRides && <td class="r num">{fromRides.tops[i]} {unit}</td>}</tr>; })}</tbody>
        </table></div>}
        <div class="bz-say">
          <p class="lb-note" style="margin:0 0 6px"><b>What the period at the top changes.</b> This chart is one test, so the period does not change it, nor “From this test” or “As set now”. It changes “From your rides” (the rides with the breathing sensor between {short(L.from)} and {short(L.to)}) and the plots further down the page.</p>
          <p class="lb-note" style="margin:0"><b>How the bars are made.</b> Each bar is laid along the test by {basis === 'power' ? 'the power you were riding' : 'your heart rate'}, so a zone starts where the test reached that zone’s first {basis === 'power' ? 'watt' : 'beat'}. “From this test” takes the first threshold as the top of zone 2 and the second as the top of zone 4, the others in proportion: a general rule, not one worked from your rides. “From your rides” does the same with the thresholds placed from your rides with the breathing sensor in the period chosen above.</p>
          {marks.some((m) => !m.read) && <p class="lb-note" style="margin:0"><b>A dashed line</b> is a threshold this test did not read. It is marked where the smoothed breathing line reaches the rate of air you have set, and stays at or above it.</p>}
          {basis === 'hr' && <p class="lb-note" style="margin:0">Heart rate answers effort late, more so in a test that climbs every minute, so the heart-rate view runs a little behind the power view.</p>}
        </div>
      </div>
    </div>
  );
}
