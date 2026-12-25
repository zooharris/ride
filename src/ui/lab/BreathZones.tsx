/**
 * Breathing thresholds against the rider's zones (approved from the mockups, 1 Dec 2026, in place of a dotted curve):
 * two strips, the zones as set now above and the zones as the two breathing thresholds would set them beneath, the
 * thresholds as dashed uprights across both, a line from each boundary to where it would go, and a table of every
 * boundary. By power for a rider with a power meter, by heart rate for every rider with a heart-rate strap; a switch
 * when both can be drawn. The curve of breathing itself is evidence, behind "Show the breathing behind this".
 */
import { useMemo, useState } from 'preact/hooks';
import { AGREE, at, breathAcross, breathAcrossHr, reaches, suggestTops } from '../../engine/breathAcross';
import { hrTopsShown, ladderTops, rideHrZones, ridePowerZones } from '../../engine/zones';
import { go } from '../router';
import { useWidth } from '../useWidth';
import { BreathAcrossChart } from './BreathAcross';
import { Scope } from './Scope';
import { HZC, ZC } from './look';
import type { LabData } from './useLab';
import { BAND_BAR } from './ZoneBands';
import { plural } from './util';
import { asText } from '../textColor';

const P_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'], H_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'Above threshold'];
/** What the Lab hands to Settings: suggested tops for one table, taken there for the rider to edit and save. */
export const ZONE_OFFER = 'antogo.zoneOffer';

interface Basis { key: 'power' | 'hr'; unit: string; tops: number[]; colors: string[]; names: string[]; v1?: number; v2?: number; ve1?: number; ve2?: number; other1?: string; other2?: string; rides: number; minutes: number; points: number }

export function BreathZones({ L }: { L: LabData }) {
  const ftp = L.profile.ftp ?? 0, lthr = L.profile.lthr ?? 0, ve1 = L.profile.vt1Ve, ve2 = L.profile.vt2Ve;
  const P = useMemo(() => breathAcross(L.curves, ftp, L.from, L.to, { vt1Ve: ve1, vt2Ve: ve2 }), [L.curves, ftp, ve1, ve2, L.from, L.to]);
  const H = useMemo(() => breathAcrossHr(L.curves, L.from, L.to), [L.curves, L.from, L.to]);
  const bases = useMemo(() => {
    const out: Basis[] = [];
    const hAir = H.points.map((p) => [p.hr, p.ve] as [number, number]);
    const hv = (ve?: number) => { const x = ve ? reaches(hAir, ve) : undefined; return x != null ? Math.round(x) : undefined; };
    if (ftp > 0 && P.points.length >= 3) {
      const m1 = P.marks.find((m) => m.which === 'vt1'), m2 = P.marks.find((m) => m.which === 'vt2');
      out.push({ key: 'power', unit: 'W', tops: ladderTops(ridePowerZones(L.profile), ftp), colors: ZC, names: P_NAMES, v1: m1?.watts, v2: m2?.watts, ve1, ve2, other1: m1?.hr != null ? `${m1.hr} bpm` : undefined, other2: m2?.hr != null ? `${m2.hr} bpm` : undefined, rides: P.rides, minutes: P.minutes, points: P.points.length });
    }
    if (lthr > 0 && H.points.length >= 3) {
      const pw = P.points.filter((p) => p.hr != null).map((p) => [p.hr!, p.watts] as [number, number]).sort((a, b) => a[0] - b[0]);
      const w = (hr?: number) => { const x = hr != null && pw.length > 1 ? at(pw, hr) : undefined; return x != null ? `${Math.round(x)} W` : undefined; };
      const v1 = hv(ve1), v2 = hv(ve2);
      out.push({ key: 'hr', unit: 'bpm', tops: hrTopsShown(rideHrZones(L.profile), L.profile, lthr), colors: HZC, names: H_NAMES, v1, v2, ve1, ve2, other1: w(v1), other2: w(v2), rides: H.rides, minutes: H.minutes, points: H.points.length });
    }
    return out;
  }, [P, H, ftp, lthr, ve1, ve2, L.profile]);
  const [want, setWant] = useState<'power' | 'hr'>('power');
  const [curve, setCurve] = useState(false);
  const [ref, W] = useWidth<HTMLDivElement>(900);
  if (!bases.length) return null;
  const B = bases.find((b) => b.key === want) ?? bases[0];
  const S = suggestTops(B.tops, B.v1, B.v2);
  const narrow = W < 620, lab = narrow ? 0 : 150;
  // The strips run from below the top of zone 1 to just past the top of zone 5 (or the last zone the thresholds touch),
  // so the zones the thresholds bear on have the room; higher zones run off the right-hand end and are in the table.
  const upto = Math.min(B.tops.length - 1, 4);
  const near = [...B.tops.slice(0, upto + 1), ...(S?.tops.slice(0, upto + 1) ?? []), ...(B.v1 != null ? [B.v1] : []), ...(B.v2 != null ? [B.v2] : [])];
  const x0 = Math.max(0, Math.round(Math.min(...near) * 0.74)), x1 = Math.round(Math.max(...near) * (upto < B.tops.length - 1 ? 1.07 : 1.14));
  const pw = Math.max(120, W - lab - 8), X = (v: number) => lab + ((v - x0) / (x1 - x0)) * pw;
  const marks = ([['vt1', B.v1, B.ve1, B.other1], ['vt2', B.v2, B.ve2, B.other2]] as const).filter((m) => m[1] != null) as Array<readonly ['vt1' | 'vt2', number, number | undefined, string | undefined]>;
  const boxW = narrow ? 150 : 190, boxH = 34;
  const boxes = marks.map((m, i) => { const x = X(m[1]); return { m, x, left: Math.max(0, Math.min(W - boxW, marks.length > 1 ? (i === 0 ? x - boxW : x) : x - boxW / 2)) }; });
  const stacked = boxes.length === 2 && boxes[0].left + boxW + 6 > boxes[1].left;
  const top = boxes.length ? (stacked ? 2 * boxH + 14 : boxH + 16) : (narrow ? 20 : 6), bh = 54, gap = 40, y1 = top + (narrow ? 16 : 0), y2 = y1 + bh + gap + (narrow ? 16 : 0), Hh = (S ? y2 + bh : y1 + bh) + 26;
  const step = B.unit === 'W' ? ((x1 - x0) / pw * 70 > 25 ? 50 : 25) : ((x1 - x0) / pw * 70 > 10 ? 20 : 10), xt: number[] = []; for (let v = Math.ceil((x0 + 1) / step) * step; v < x1; v += step) xt.push(v);
  const strip = (y: number, tops: number[], name: string, sub: string) => { const edges = [x0, ...tops.filter((t) => t < x1), x1]; return (<g>
    {narrow ? <text x={0} y={y - 5} style="font-size:12px;font-weight:650;fill:var(--ink)">{name} <tspan style="font-weight:400;fill:var(--ink-2)">{sub}</tspan></text> : <><text x={0} y={y + 22} style="font-size:13px;font-weight:650;fill:var(--ink)">{name}</text><text x={0} y={y + 38} style="font-size:11.5px;fill:var(--ink-2)">{sub}</text></>}
    {edges.slice(0, -1).map((a, i) => { const b = edges[i + 1], c = B.colors[Math.min(i, B.colors.length - 1)], w = X(b) - X(a); return <g key={i}>
      <rect x={X(a)} y={y} width={w} height={bh} fill={c} opacity="0.24" /><rect x={X(a)} y={y + bh - BAND_BAR} width={w} height={BAND_BAR} fill={c} />
      {i > 0 && <line x1={X(a)} x2={X(a)} y1={y} y2={y + bh} stroke="var(--lc-card)" stroke-width="2" />}
      {w > 72 ? <><text x={X(a) + 9} y={y + 21} style="font-size:12px;font-weight:650;fill:var(--ink)">Zone {i + 1}</text><text class="sc-num" x={X(a) + 9} y={y + 36} style="fill:var(--ink-2)">{B.names[i] ?? ''}</text></> : w > 28 ? <text x={X(a) + 6} y={y + 26} style="font-size:11.5px;font-weight:650;fill:var(--ink)">Z{i + 1}</text> : null}
    </g>; })}
  </g>); };
  const nameOf = (k: 'vt1' | 'vt2') => (k === 'vt1' ? 'first' : 'second');
  const moved = (k: 'vt1' | 'vt2') => { const i = k === 'vt1' ? 1 : 3, v = k === 'vt1' ? B.v1 : B.v2; if (v == null) return null; const d = Math.round(v - B.tops[i]); const z = <b style={`color:${asText(B.colors[i])}`}>zone {i + 1}</b>;
    return Math.abs(v - B.tops[i]) <= AGREE * B.tops[i] ? <>agrees with the top of {z}</> : <>puts the top of {z} {Math.abs(d)} {B.unit === 'W' ? 'W' : Math.abs(d) === 1 ? 'beat' : 'beats'} {d > 0 ? 'higher' : 'lower'} than it is set</>; };
  const m1 = moved('vt1'), m2 = moved('vt2');
  const unplaced = ([['vt1', B.ve1, B.v1], ['vt2', B.ve2, B.v2]] as const).filter((q) => q[1] && q[2] == null);
  const changes = S ? S.tops.some((t, i) => t !== B.tops[i]) : false;
  const take = () => { try { sessionStorage.setItem(ZONE_OFFER, JSON.stringify({ table: B.key, tops: S!.tops })); } catch { /* without it Settings simply opens */ } go('settings?open=thresholds&take=zones'); };
  const why = (w: 'vt1' | 'vt2' | 'scaled' | 'same') => (w === 'vt1' ? 'first threshold' : w === 'vt2' ? 'second threshold' : w === 'scaled' ? 'in proportion' : 'does not move');
  return (
    <div class="bz">
      <h3 class="lc-sub">Your breathing thresholds against your zones <em>{plural(B.rides, 'ride')} with the breathing sensor · {plural(B.minutes, 'minute')} of steady riding</em></h3>
      <div class="bz-top">
        <p class="ba-lead">{m1 || m2 ? <>Your breathing {m1}{m1 && m2 ? ', and ' : ''}{m2 && (m1 ? m2 : m2)}.</> : !B.ve1 && !B.ve2 ? 'No breathing thresholds are set yet, so there is nothing to set against your zones.' : 'Your breathing thresholds cannot be placed on these zones yet.'}</p>
        {bases.length > 1 && <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Zones by">{bases.map((b) => <button key={b.key} role="radio" aria-checked={B.key === b.key} class={B.key === b.key ? 'on' : ''} onClick={() => setWant(b.key)}>{b.key === 'power' ? 'By power' : 'By heart rate'}</button>)}</div>}
      </div>
      <div ref={ref} class="sc">
        <svg width={W} height={Hh} viewBox={`0 0 ${W} ${Hh}`} role="img" data-readings={B.points} aria-label={`Your ${B.key === 'power' ? 'power' : 'heart-rate'} zones as set now${S ? ', and as your breathing thresholds would set them' : ''}, with the thresholds marked`}>
          {strip(y1, B.tops, 'As set now', 'in Settings')}
          {S && strip(y2, S.tops, 'From your breathing', 'suggested')}
          {S && B.tops.map((a, i) => (a >= x1 || S.tops[i] >= x1 ? null : <g key={i}><line x1={X(a)} y1={y1 + bh + 4} x2={X(S.tops[i])} y2={y2 - 4 - (narrow ? 14 : 0)} stroke="var(--ink-2)" stroke-width="1.3" stroke-dasharray={a === S.tops[i] ? '2 3' : undefined} /><circle cx={X(a)} cy={y1 + bh + 4} r="2.5" fill="var(--ink-2)" /><circle cx={X(S.tops[i])} cy={y2 - 4 - (narrow ? 14 : 0)} r="2.5" fill="var(--ink-2)" /></g>))}
          {boxes.map(({ m, x, left }, i) => { const y = stacked && i === 1 ? boxH + 6 : 2; return <g key={m[0]}>
            <line x1={x} x2={x} y1={y + boxH} y2={(S ? y2 : y1) + bh + 4} stroke="var(--ink)" stroke-width="1.8" stroke-dasharray="5 4" />
            <rect x={left} y={y} width={boxW} height={boxH} rx="7" fill="var(--ink)" />
            <text x={left + boxW / 2} y={y + 14} text-anchor="middle" style="font-size:11.5px;font-weight:650;fill:var(--lc-card)">{m[0] === 'vt1' ? 'First threshold (VT1)' : 'Second threshold (VT2)'}</text>
            <text x={left + boxW / 2} y={y + 27} text-anchor="middle" style="font-size:10.5px;fill:var(--lc-card);opacity:.85">{m[1]} {B.unit}{m[3] && !narrow ? ` · ${m[3]}` : ''}{m[2] ? ` · ${m[2].toFixed(1)} L/min` : ''}</text>
          </g>; })}
          {xt.map((v) => <text key={v} class="sc-num" x={X(v)} y={Hh - 6} text-anchor="middle">{v} {B.unit}</text>)}
        </svg>
      </div>
      <div class="bz-foot">
        {S && <div class="zn-table"><table>
          <thead><tr><th>Boundary</th><th class="r">Now</th><th class="r">From breathing</th><th class="r">Change</th><th>Why</th></tr></thead>
          <tbody>{B.tops.map((a, i) => { const b = S.tops[i], d = b - a; return <tr key={i}><td>Top of zone {i + 1}</td><td class="r num">{a} {B.unit}</td><td class="r num"><b>{b} {B.unit}</b></td><td class="r num"><b>{d === 0 ? 'the same' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`}</b></td><td class="bz-why">{i === 1 && S.agrees.vt1 ? 'first threshold agrees' : i === 3 && S.agrees.vt2 ? 'second threshold agrees' : why(S.why[i])}</td></tr>; })}</tbody>
        </table></div>}
        <div class="bz-say">
          {S && <p class="lb-note" style="margin:0">The thresholds fix two boundaries: the first is the top of zone 2, the second the top of zone 4. The others keep their place in proportion. That is a general rule, not one worked from your rides. A boundary within {Math.round(AGREE * 100)}% of its threshold is said to agree and is left where it is.{B.key === 'hr' ? ' Heart rate answers effort late, so the heart-rate view is less exact than the power view.' : ''}</p>}
          {!S && (m1 || m2) && <p class="lb-note" style="margin:0">No zones are suggested from these thresholds: set to them, one zone would not rise above the one below it. The thresholds, or the zones, are worth a second look.</p>}
          {unplaced.map((q) => <p key={q[0]} class="lb-note" style="margin:0">Your {nameOf(q[0])} threshold is set at {q[1]!.toFixed(1)} L/min. Your steady riding with the breathing sensor in this period does not cross that rate of air, so it cannot be placed. A ride that passes through it, or a longer period, would supply it.</p>)}
          {!B.ve1 && !B.ve2 && <p class="lb-note" style="margin:0">Breathing thresholds are set in Settings, under Thresholds and zones.</p>}
          {S && changes && <><p style="margin:0"><button class="btn primary" onClick={take}>Take these zones to Settings</button></p><p class="lb-note" style="margin:0;font-size:12px">Nothing changes until you save there, and you can edit first.</p></>}
          <p style="margin:0"><button class="lnk" aria-expanded={curve} onClick={() => setCurve(!curve)}>{curve ? 'Hide' : 'Show'} the breathing behind this {curve ? '‹' : '›'}</button></p>
        </div>
      </div>
      {curve && (B.key === 'power' ? <BreathAcrossChart L={L} /> : <div><h3 class="lc-sub">Air breathed at each heart rate <em>each dot: your typical breathing in steady riding within 5 beats of that heart rate</em></h3>
        <Scope label="Air breathed each minute against heart rate, in steady riding" height={240} x0={Math.min(...H.points.map((p) => p.hr)) - 4} x1={Math.max(...H.points.map((p) => p.hr)) + 4} xTicks={H.points.filter((_, i) => i % Math.ceil(H.points.length / 8) === 0).map((p) => [p.hr, `${Math.round(p.hr)} bpm`])} yUnit="L/min"
          series={[{ name: 'Air breathed', kind: 'line', pts: H.points.map((p) => [p.hr, p.ve]), color: 'var(--lc-air)', width: 2.4 }, { name: 'Air breathed', kind: 'dots', pts: H.points.map((p) => [p.hr, p.ve]), color: 'var(--lc-air)', width: 3.6 }]}
          rules={[...(B.v1 != null ? [{ x: B.v1, label: 'First threshold', dash: '5 4' }] : []), ...(B.v2 != null ? [{ x: B.v2, label: 'Second threshold', dash: '5 4' }] : [])]} /></div>)}
    </div>
  );
}
