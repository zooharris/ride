/**
 * Breathing thresholds against power and heart rate, on the power zones (approved from the mockups, 1 Dec 2026).
 * Across power: heart rate (left scale) and air breathed (right scale) as two bright lines, each dot the middle of the
 * steady riding at that power in every ride with the strap in the period. The power zones stand behind as colored
 * bands, named along the foot. Each breathing threshold the rider has set is an upright dashed line at the power where
 * the air line reaches it, so the zone it falls in is read at once.
 */
import { useMemo, useState } from 'preact/hooks';
import { breathAcross } from '../../engine/breathAcross';
import { ladderTops, ridePowerZones } from '../../engine/zones';
import { useWidth } from '../useWidth';
import { ZC } from './look';
import type { LabData } from './useLab';
import { BAND_BAR, BandUp } from './ZoneBands';
import { plural } from './util';
import { asText } from '../textColor';

const ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];
const HEART = 'var(--lc-hrline)', AIR = 'var(--lc-air)';
const nice = (lo: number, hi: number, step: number): [number, number] => [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];

export function useBreathAcross(L: LabData) {
  return useMemo(() => breathAcross(L.curves, L.profile.ftp ?? 0, L.from, L.to, { vt1Ve: L.profile.vt1Ve, vt2Ve: L.profile.vt2Ve }), [L.curves, L.profile.ftp, L.profile.vt1Ve, L.profile.vt2Ve, L.from, L.to]);
}

/** The zone a power falls in, and whether it sits at that zone's top or foot (within 2% of FTP). */
export function zoneOf(watts: number, topsW: number[], ftp: number): { zone: number; where: 'top' | 'foot' | 'in' } {
  let z = topsW.findIndex((t) => watts <= t); if (z < 0) z = topsW.length;
  const near = 0.02 * ftp;
  if (z < topsW.length && topsW[z] - watts <= near) return { zone: z + 1, where: 'top' };
  if (z > 0 && watts - topsW[z - 1] <= near) return { zone: z, where: 'top' };
  return { zone: z + 1, where: 'in' };
}

export function BreathAcrossChart({ L }: { L: LabData }) {
  const A = useBreathAcross(L);
  const [ref, W] = useWidth<HTMLDivElement>(820);
  const [sel, setSel] = useState<number | null>(null);
  const ftp = L.profile.ftp ?? 0;
  const ladder = useMemo(() => ridePowerZones(L.profile), [L.profile]);
  if (A.points.length < 3 || !(ftp > 0)) return null;
  const topsW = ladderTops(ladder, ftp);
  const narrow = W < 560;
  const placed = A.marks.filter((m) => m.watts != null);
  const ws = [...A.points.map((p) => p.watts), ...placed.map((m) => m.watts!)];
  const [x0, x1] = nice(Math.min(...ws) - 8, Math.max(...ws) + 8, 25);
  const hrs = A.points.filter((p) => p.hr != null).map((p) => p.hr!);
  const [h0, h1] = hrs.length ? nice(Math.min(...hrs) - 6, Math.max(...hrs) + 6, 10) : [0, 1];
  const [v0, v1] = nice(Math.min(...A.points.map((p) => p.ve)) - 4, Math.max(...A.points.map((p) => p.ve), ...placed.map((m) => m.ve)) + 4, 10);
  // The two threshold labels sit above the plot, the first to the left of its line and the second to the right; when
  // they would run into each other or off the chart they are stacked.
  const boxW = narrow ? 150 : 176, boxH = 34;
  const padL = narrow ? 44 : 58, padR = narrow ? 42 : 58;
  const pw = Math.max(80, W - padL - padR);
  const X = (w: number) => padL + ((w - x0) / (x1 - x0)) * pw;
  const boxes = placed.map((m, i) => { const x = X(m.watts!); const left = Math.max(0, Math.min(W - boxW, i === 0 && placed.length > 1 ? x - boxW : placed.length > 1 ? x : x - boxW / 2)); return { m, x, left }; });
  const stacked = boxes.length === 2 && boxes[0].left + boxW + 6 > boxes[1].left;
  const padT = boxes.length ? (stacked ? 2 * boxH + 14 : boxH + 12) : 12, padB = 76;
  const H = (narrow ? 250 : 300) + padT + padB, ph = H - padT - padB, foot = padT + ph;
  const Yh = (v: number) => padT + (1 - (v - h0) / (h1 - h0)) * ph, Yv = (v: number) => padT + (1 - (v - v0) / (v1 - v0)) * ph;
  const ticks = (lo: number, hi: number, n: number) => Array.from({ length: n + 1 }, (_, k) => lo + ((hi - lo) * k) / n);
  const xStep = (x1 - x0) / pw * 70 > 25 ? 50 : 25, xt: number[] = []; for (let w = Math.ceil(x0 / xStep) * xStep; w <= x1; w += xStep) xt.push(w);
  const bands = ladder.map((z, k) => ({ k, lo: Math.max(x0, z.low * ftp), hi: Math.min(x1, k === ladder.length - 1 ? x1 : z.high * ftp) })).filter((b) => b.hi > b.lo);
  const path = (pts: Array<[number, number]>) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const hrPts = A.points.filter((p) => p.hr != null).map((p) => [X(p.watts), Yh(p.hr!)] as [number, number]), vePts = A.points.map((p) => [X(p.watts), Yv(p.ve)] as [number, number]);
  const p = sel != null ? A.points[sel] : undefined;
  const say = (m: (typeof placed)[number]) => { const z = zoneOf(m.watts!, topsW, ftp); return { z, words: z.where === 'top' ? <>sits at the top of <b style={`color:${asText(ZC[z.zone - 1])}`}>zone {z.zone}</b></> : <>falls in <b style={`color:${asText(ZC[z.zone - 1])}`}>zone {z.zone}</b></> }; };
  const nameOf = (m: { which: 'vt1' | 'vt2' }) => (m.which === 'vt1' ? 'first' : 'second');
  const expect = placed.map((m) => { const k = m.which === 'vt1' ? 1 : 3, top = topsW[k]; if (!(top > 0)) return null; const d = Math.round(m.watts! - top); return `your ${nameOf(m)} is ${d === 0 ? 'at' : `${Math.abs(d)} W ${d > 0 ? 'above' : 'below'}`} the top of zone ${k + 1} (${Math.round(top)} W)`; }).filter(Boolean) as string[];
  const unplaced = A.marks.filter((m) => m.watts == null);
  return (
    <div class="ba">
      <h3 class="lc-sub">Your breathing thresholds, on your power zones <em>{plural(A.rides, 'ride')} with the breathing sensor · {plural(A.minutes, 'minute')} of steady riding</em></h3>
      {placed.length > 0 && <p class="ba-lead">{placed.map((m, i) => <span key={m.which}>{i ? ' ' : ''}Your {nameOf(m)} breathing threshold {say(m).words}, at {m.watts} W{m.hr != null ? ` and ${m.hr} bpm` : ''}.</span>)}</p>}
      <div class="ba-key"><span><i style={`background:${HEART}`} />Heart rate (bpm, left)</span><span><i style={`background:${AIR}`} />Air breathed (L/min, right)</span>{placed.length > 0 && <span><i class="dash" />Breathing thresholds</span>}</div>
      <div ref={ref} class="sc">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-readings={A.points.length} aria-label="Heart rate and air breathed across power in steady riding, over your power zones, with your breathing thresholds as upright lines">
          {bands.map((b, i) => <BandUp key={b.k} x0={X(b.lo)} x1={X(b.hi)} top={padT} bottom={foot} color={ZC[Math.min(ZC.length - 1, b.k)]} first={i === 0} />)}
          <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="var(--lc-edge)" />
          {ticks(h0, h1, 4).map((v, k) => <g key={`h${k}`}><line x1={padL} x2={padL + pw} y1={Yh(v)} y2={Yh(v)} stroke="var(--ink)" stroke-opacity="0.08" stroke-width="0.8" />{hrs.length > 0 && <text class="sc-num ba-h" x={padL - 7} y={Yh(v) + 3.5} text-anchor="end">{Math.round(v)}</text>}</g>)}
          {ticks(v0, v1, 4).map((v, k) => <text key={`v${k}`} class="sc-num ba-v" x={padL + pw + 7} y={Yv(v) + 3.5}>{Math.round(v)}</text>)}
          {hrs.length > 0 && <text class="ba-ax ba-h" transform={`translate(${narrow ? 11 : 14} ${padT + ph / 2}) rotate(-90)`} text-anchor="middle">Heart rate (bpm)</text>}
          <text class="ba-ax ba-v" transform={`translate(${W - (narrow ? 9 : 12)} ${padT + ph / 2}) rotate(90)`} text-anchor="middle">Air breathed (L/min)</text>
          {bands.map((b) => { const w = X(b.hi) - X(b.lo), cx = (X(b.lo) + X(b.hi)) / 2; return w >= 24 ? <g key={`n${b.k}`}><text class="ba-zn" x={cx} y={foot + BAND_BAR + 14} text-anchor="middle">{w >= 58 ? `Zone ${b.k + 1}` : `Z${b.k + 1}`}</text>{w >= 66 && <text class="sc-num" x={cx} y={foot + BAND_BAR + 27} text-anchor="middle">{ZONE_NAMES[b.k]}</text>}</g> : null; })}
          {xt.map((w) => <text key={w} class="sc-num" x={X(w)} y={foot + BAND_BAR + 43} text-anchor={X(w) < padL + 14 ? 'start' : X(w) > padL + pw - 14 ? 'end' : 'middle'}>{w} W</text>)}
          <text class="ba-ax" x={padL + pw / 2} y={H - 3} text-anchor="middle">Power (W)</text>
          {hrPts.length > 1 && <><path d={path(hrPts)} fill="none" stroke="var(--lc-card)" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round" /><path d={path(hrPts)} fill="none" stroke={HEART} stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" /></>}
          {vePts.length > 1 && <><path d={path(vePts)} fill="none" stroke="var(--lc-card)" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round" /><path d={path(vePts)} fill="none" stroke={AIR} stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" /></>}
          {boxes.map(({ m, x, left }, i) => { const y = stacked && i === 1 ? boxH + 6 : 2; return <g key={m.which}>
            <line x1={x} x2={x} y1={y + boxH} y2={foot} stroke="var(--ink)" stroke-width="1.8" stroke-dasharray="5 4" />
            <rect x={left} y={y} width={boxW} height={boxH} rx="7" fill="var(--ink)" />
            <text x={left + boxW / 2} y={y + 14} text-anchor="middle" style="font-size:11.5px;font-weight:650;fill:var(--lc-card)">{m.which === 'vt1' ? 'First threshold (VT1)' : 'Second threshold (VT2)'}</text>
            <text x={left + boxW / 2} y={y + 27} text-anchor="middle" style="font-size:10.5px;fill:var(--lc-card);opacity:.85">{m.watts} W{m.hr != null ? ` · ${m.hr} bpm` : ''} · {m.ve.toFixed(1)} L/min</text>
          </g>; })}
          {A.points.map((q, i) => <g key={i} class="ba-pt" role="button" tabindex={0} aria-label={`${q.watts} W: ${q.hr != null ? `${q.hr} bpm, ` : ''}${q.ve.toFixed(1)} liters a minute`} onPointerEnter={() => setSel(i)} onClick={() => setSel(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(i); } }}>
            <rect x={X(q.watts) - 9} y={padT} width={18} height={ph} fill="transparent" />
            {sel === i && <line x1={X(q.watts)} x2={X(q.watts)} y1={padT} y2={foot} stroke="var(--ink)" stroke-opacity="0.35" stroke-width="1" />}
            {q.hr != null && <circle cx={X(q.watts)} cy={Yh(q.hr)} r={sel === i ? 5 : 3.6} fill={HEART} stroke="var(--lc-card)" stroke-width="1.5" />}
            <circle cx={X(q.watts)} cy={Yv(q.ve)} r={sel === i ? 5 : 3.6} fill={AIR} stroke="var(--lc-card)" stroke-width="1.5" />
          </g>)}
        </svg>
      </div>
      <p class="ba-read" aria-live="polite">{p ? <><b>At {p.watts} W:</b> {p.hr != null ? <><span style={`color:${asText(HEART)}`}>{p.hr} bpm</span>, </> : null}<span style={`color:${asText(AIR)}`}>{p.ve.toFixed(1)} L/min</span> · {plural(Math.round(p.seconds / 60), 'minute')} of steady riding in {plural(p.rides, 'ride')}</> : 'Point at a dot, or press one, to read it.'}</p>
      {expect.length > 0 && <p class="lb-note" style="margin:0">In general the first threshold sits near the top of zone 2 and the second near the top of zone 4. Here {expect.join(', and ')}.</p>}
      {unplaced.map((m) => <p key={m.which} class="lb-note" style="margin:0">Your {nameOf(m)} threshold is set at {m.ve.toFixed(1)} L/min. Your steady riding with the breathing sensor in this period does not cross that rate of air, so it has no place on this chart.</p>)}
      {A.marks.length === 0 && <p class="lb-note" style="margin:0">No breathing thresholds are set, so none are drawn. They are set in Settings, under Thresholds and zones.</p>}
    </div>
  );
}
