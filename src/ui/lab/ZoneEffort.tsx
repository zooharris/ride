/**
 * Zones, section 3: "Are my zones right?", as the rider's average steady effort in each power zone (approved by Todd,
 * 29 Nov 2026, in place of the dots chart as the headline; the dots and the boundary table sit one level down). Blue
 * steps are the power zones; over each, the average heart rate of every steady effort ridden in that zone, lined up at
 * their start, climbs and levels off against the heart-rate zones. A zone matches when the level part is in the
 * heart-rate zone of the same number.
 */
import { plural } from '../../engine/plural';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useWidth } from '../useWidth';
import { STEADY, STEADY_TRACE } from '../../engine/rideDetail';
import { EARLY_SECONDS, GAP_BEATS, NEAR_COUNT } from '../../engine/zoneCheck';
import { CURVE_MIN, placeWords, zoneEfforts, type SteadyEffort, type ZoneEffort as Z } from '../../engine/zoneEffort';
import { BandAcross } from './ZoneBands';
import { C, HZC } from './look';
import { asText, onBand } from '../textColor';

export interface ZoneEffortProps {
  efforts: SteadyEffort[];
  /** Tops of the power zones in watts, and of the heart-rate zones in beats, lowest first. */
  powerTops: number[]; hrTops: number[]; ftp: number;
  ridingSeconds: number;
  label: string;
  building?: boolean;
  /** The newest test, named as the evidence for the zones above threshold. */
  test?: { name: string; date: string };
  /** Widens the weeks measured, where there are more to measure; offered when a zone has too little steady riding. */
  onMore?: () => void; moreWords?: string;
  /** The choice of how far back to look, shown under the heading. */
  lookback?: ComponentChildren;
  /** The exact gap at each boundary: the dots and the table, shown on request. */
  children?: ComponentChildren;
}

const HEART = 'var(--lc-sprint)';
/** The orange as a headline's large figure: a step toward the ink, enough for 3 to 1 on the pale ground. */
const LEAD_VO2 = `color-mix(in srgb, ${C.vo2} 95%, var(--ink))`;
const tone = (z: Z) => (z.reading === 'match' ? C.good : z.reading === 'close' ? C.gold : z.reading === 'off' ? C.vo2 : 'var(--ink-3)');
const mmss = (sec: number) => (sec < 60 ? `${Math.round(sec / 10) * 10} s` : `${Math.floor(sec / 60)} min${Math.round((sec % 60) / 10) * 10 ? ` ${Math.round((sec % 60) / 10) * 10} s` : ''}`);
const beats = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'beat' : 'beats'}`;
const hrBand = (z: Z) => (z.hrFrom > 0 ? (Number.isFinite(z.hrTo) ? `${Math.round(z.hrFrom)} to ${Math.round(z.hrTo) - 1} bpm` : `${Math.round(z.hrFrom)} bpm and up`) : `under ${Math.round(z.hrTo)} bpm`);
const wattBand = (z: Z) => (z.from > 0 ? `${Math.round(z.from) + 1} to ${Math.round(z.to)} W` : `up to ${Math.round(z.to)} W`);

function verdict(z: Z): string {
  if (z.reading === 'few') return 'No steady riding here in the weeks measured';
  const t = z.sure === 'tentative' ? ` (tentative: ${z.efforts.length} steady ${z.efforts.length === 1 ? 'effort' : 'efforts'})` : '';
  if (z.reading === 'match') return `Inside heart zone ${z.zone}: they match${t}`;
  const way = z.outside! < 0 ? 'short of' : 'above';
  return (z.reading === 'close' ? `${beats(z.outside!)} ${way} heart zone ${z.zone}: close` : `${beats(z.outside!)} ${way} heart zone ${z.zone}: ${z.outside! < 0 ? 'still' : 'already'} in heart zone ${z.hrZone}`) + t;
}

export function ZoneEffort({ efforts, powerTops, hrTops, ftp, ridingSeconds, label, building, test, children, onMore, moreWords, lookback }: ZoneEffortProps) {
  const [ref, W] = useWidth<HTMLDivElement>(640);
  const [exact, setExact] = useState(false);
  const zones = useMemo(() => zoneEfforts(efforts, powerTops, hrTops, ftp), [efforts, powerTops, hrTops, ftp]);
  const judged = zones.filter((z) => z.reading !== 'few'), fine = judged.filter((z) => z.reading !== 'off');
  const worst = [...judged].filter((z) => z.reading === 'off').sort((a, b) => Math.abs(b.outside!) - Math.abs(a.outside!))[0];
  const used = zones.flatMap((z) => z.efforts), rides = new Set(used.map((e) => e.id)).size;
  const share = ridingSeconds > 0 ? Math.min(100, Math.round(used.reduce((t, e) => t + e.len, 0) / ridingSeconds * 100)) : 0;
  const minutes = Math.round(STEADY.min / 60), skip = STEADY.settle % 60 ? `${STEADY.settle} seconds` : `${STEADY.settle / 60} minutes`, span = Math.round(STEADY_TRACE.seconds / 60);
  const head = <h3 class="lc-sub">3 · Are my zones right? <em>{label}, your average steady effort in each power zone</em></h3>;
  const rules = <div class="zc-rules">
    <p><b>A steady effort</b> is power, averaged over {STEADY.smooth} seconds, that stays in one power zone for {minutes} minutes or more. It may stray {Math.round(STEADY.edge * 100)}% of your FTP past either edge, and a lapse of up to {STEADY.lapse} seconds is let pass.</p>
    <p><b>Where the heart settles</b> is its average from {skip} into the effort to its end.</p>
    <p><b>A zone is called off</b> when your heart settles more than {GAP_BEATS} beats outside the heart zone of the same number. Within {GAP_BEATS} beats it is called close. A zone needs {NEAR_COUNT} steady efforts to be judged.</p>
    <p><b>Only efforts that begin in the first {Math.round(EARLY_SECONDS / 60)} minutes</b> of a ride are used, so the upward drift late in long rides does not raise the line.</p>
    <p><b>This is not one ride.</b> Each step is the average of many efforts, lined up at the moment each began. Each began from wherever you were riding before, so the climb is an average of different starts; the level part is the measure.</p>
  </div>;
  const how = <ol class="zc-how">
    <li><b>The blue steps are your power zones,</b> lowest on the left. Each step is a steady effort in that zone, up to {span} minutes long.</li>
    <li><b>The red line is your average heart rate</b> across all your steady efforts in that zone. It climbs, then levels off. The pale red around it shows how much your rides varied.</li>
    <li><b>The colored bands are your heart-rate zones.</b> Where the red line levels off, read the band it is in.</li>
    <li><b>If your zones match, the line levels off in the band with the same number as the step.</b> Somewhere inside the band is right; it need not be at the top. A green label means it does, and an orange one means it does not.</li>
  </ol>;

  if (!judged.length) return <div class="lc-deep lc-vs">
    {head}
    <p class="lb-note" style="margin:0">{building ? 'Your rides are still being read second by second. ' : ''}There is no steady riding with heart rate in the weeks measured: a steady effort is {minutes} minutes or more in one power zone. Look further back below, or ride some steady blocks at different efforts.</p>
    {lookback}
    <p class="lb-note" style="margin:0">Short efforts are never used here: your heart answers your legs a minute or two late, so a surge says nothing about your zones.</p>
    {rules}
  </div>;

  // The chart.
  const narrow = W < 560, n = zones.length;
  const ax = narrow ? 30 : 46, nj = narrow ? 44 : 150, top = 10, hH = narrow ? 210 : Math.min(340, Math.max(260, W * 0.3)), sH = narrow ? 62 : 96, gap = 12;
  const H = hH + gap + sH + 24, sw = (W - ax - nj) / n, yb = hH + gap + sH, fs = narrow ? 10 : 12;
  const all = judged.flatMap((z) => [...z.curve.flatMap((c) => [c.low, c.high]), z.settles!, Math.min(z.hrTo, z.settles! + 12), z.hrFrom || z.settles! - 12]);
  const lo = Math.floor((Math.min(...all) - 4) / 10) * 10, hi = Math.ceil((Math.max(...all) + 6) / 10) * 10;
  const Y = (h: number) => top + (hi - h) / (hi - lo) * (hH - top);
  const edges = [lo, ...hrTops.filter((t) => t > lo && t < hi), hi];
  const hzAt = (h: number) => { const k = hrTops.findIndex((t) => h < t); return k < 0 ? hrTops.length : k; };
  const yt: number[] = []; for (let h = Math.ceil(lo / 20) * 20; h <= hi; h += 20) yt.push(h);
  const maxW = Math.max(...zones.map((z) => z.watts ?? z.to), 1);
  const X = (k: number, t: number) => ax + k * sw + sw * t / STEADY_TRACE.seconds;
  const x5 = ax + n * sw;

  return (
    <div class="lc-deep lc-vs ze">
      {head}
      <p class="hi-lead" style="margin:0">{worst
        ? <>In {fine.length} of the {judged.length} power zones judged, your heart settles in or close to the heart-rate zone of the same number. In power zone {worst.zone} it settles <b style={`color:${LEAD_VO2}`}>{beats(worst.outside!)} {worst.outside! < 0 ? 'short of' : 'above'} heart zone {worst.zone}</b>.</>
        : <>In {judged.length === 1 ? 'the one power zone' : `all ${judged.length} power zones`} judged, your heart settles in{judged.some((z) => z.reading === 'close') ? ` or within ${GAP_BEATS} beats of` : ''} the heart-rate zone of the same number.</>}</p>
      <p class="lb-note" style="margin:0">Built from every steady effort in your rides, lined up at the moment each began and averaged. Short efforts are left out: the heart answers the legs a minute or two late, so a surge says nothing about your zones. <span class="num">{used.length} steady efforts from {rides} {rides === 1 ? 'ride' : 'rides'}{share ? ` · ${share}% of your riding time with power` : ''}.</span></p>
      {lookback}
      {zones.some((z) => z.sure === 'tentative') && <p class="lb-note" style="margin:0">A reading marked tentative rests on fewer than {NEAR_COUNT} steady efforts. It is given because it is what your riding shows so far, and it will firm up with more rides.</p>}
      {onMore && zones.some((z) => z.reading === 'few') && <p class="ze-more"><span>{zones.filter((z) => z.reading === 'few').length === 1 ? 'One zone has' : `${zones.filter((z) => z.reading === 'few').length} zones have`} too little steady riding in the weeks measured to be judged. More weeks give more efforts.</span> <button class="btn sm" onClick={onMore}>{moreWords}</button></p>}
      <div class="ze-body">
        <div class="ze-how">{how}</div>
        <div class="ze-chart">
          <div ref={ref} class="sc">
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Your average steady effort in each power zone: power steps up, and your average heart rate rises and levels off on each step, drawn over your heart-rate zones">
              <defs><pattern id="ze-hat" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="var(--ink-3)" opacity="0.22" /></pattern></defs>
              {edges.slice(0, -1).map((a, k) => { const b = edges[k + 1], z = Math.min(HZC.length - 1, hzAt((a + b) / 2)); return <g key={k}>
                <BandAcross left={ax} right={W} y0={Y(a)} y1={Y(b)} color={HZC[z]} first={k === 0} />
                {Y(a) - Y(b) > fs + 6 && <text class="sc-num" x={W - 6} y={Y(b) + fs + 3} text-anchor="end" style={`fill:${onBand(HZC[z])};font-weight:650;font-size:${fs}px`}>{narrow ? 'HZ' : 'Heart zone '}{hzAt((a + b) / 2) + 1}</text>}
              </g>; })}
              {yt.filter((h) => Y(h) > top + 16).map((h) => <text key={h} class="sc-num" x={ax - 5} y={Y(h) + 4} text-anchor="end">{h}</text>)}
              <text class="sc-num" x={2} y={top + 8}>bpm</text>
              <rect x={x5} y={top} width={nj} height={yb - top} fill="url(#ze-hat)" />
              <text class="sc-lab" x={x5 + nj / 2} y={hH + gap + (narrow ? 18 : 34)} text-anchor="middle" style={`font-weight:650;font-size:${narrow ? 10 : 13}px`}>{narrow ? `Z${n + 1}+` : `Zones ${n + 1} and up`}</text>
              {narrow ? <><text class="sc-num" x={x5 + nj / 2} y={hH + gap + 31} text-anchor="middle" style="font-size:9px">not</text><text class="sc-num" x={x5 + nj / 2} y={hH + gap + 42} text-anchor="middle" style="font-size:9px">judged</text></>
                : <><text class="sc-num" x={x5 + nj / 2} y={hH + gap + 52} text-anchor="middle">Not judged from rides.</text><text class="sc-num" x={x5 + nj / 2} y={hH + gap + 68} text-anchor="middle">{test ? 'See your tests.' : 'A test is the evidence.'}</text></>}
              {zones.map((z, k) => { const x0 = ax + k * sw, h = sH * Math.max(0.3, (z.watts ?? (z.from + z.to) / 2) / maxW), few = z.reading === 'few';
                const pts = z.curve.map((c) => `${X(k, c.t).toFixed(1)},${Y(c.hr).toFixed(1)}`).join(' ');
                const area = [...z.curve.map((c) => `${X(k, c.t).toFixed(1)},${Y(c.high).toFixed(1)}`), ...[...z.curve].reverse().map((c) => `${X(k, c.t).toFixed(1)},${Y(c.low).toFixed(1)}`)].join(' ');
                const endT = z.curve.length ? z.curve[z.curve.length - 1].t : STEADY_TRACE.seconds, lx = X(k, Math.max(STEADY.settle + 40, (STEADY.settle + endT) / 2 + 20)), pw = narrow ? 52 : 66, ph = narrow ? 17 : 22;
                return <g key={z.zone}>
                  <rect x={x0} y={top} width={sw * STEADY.settle / STEADY_TRACE.seconds} height={hH - top} fill="url(#ze-hat)" />
                  {k > 0 && <line x1={x0} x2={x0} y1={top} y2={yb} stroke="var(--lc-card)" stroke-width="2" />}
                  {few ? <text class="sc-num" x={x0 + sw / 2} y={Y((lo + hi) / 2)} text-anchor="middle" style="font-weight:600">{narrow ? 'Too little' : 'Too little steady riding'}</text> : <>
                    {z.curve.length > 1 && <polygon points={area} fill={HEART} opacity="0.2" />}
                    {z.curve.length > 1 && <polyline points={pts} fill="none" stroke={HEART} stroke-width={narrow ? 2.4 : 3} stroke-linejoin="round" stroke-linecap="round" />}
                    <rect x={Math.min(lx - pw / 2, x0 + sw - pw - 2)} y={Y(z.settles!) - ph - 9} width={pw} height={ph} rx="6" fill={asText(tone(z))} />
                    <text x={Math.min(lx, x0 + sw - pw / 2 - 2)} y={Y(z.settles!) - ph / 2 - 9} text-anchor="middle" dominant-baseline="central" style={`font-size:${fs}px;font-weight:700;fill:var(--on-color);font-variant-numeric:tabular-nums`}>{Math.round(z.settles!)} bpm</text>
                  </>}
                  <rect x={x0 + 1} y={yb - h} width={Math.max(0, sw - 2)} height={h} rx="3" fill={C.end} opacity={few ? 0.4 : 1} />
                  <text x={x0 + sw / 2} y={yb - h / 2 - (narrow || h < 40 ? 0 : 6)} text-anchor="middle" dominant-baseline="central" style={`font-size:${fs + 1}px;font-weight:650;fill:var(--on-color)`}>{narrow ? 'PZ' : 'Power zone '}{z.zone}</text>
                  {!narrow && h >= 40 && z.watts != null && <text x={x0 + sw / 2} y={yb - h / 2 + 11} text-anchor="middle" dominant-baseline="central" style="font-size:11px;fill:var(--on-color);opacity:.97">{Math.round(z.watts)} W on average</text>}
                  {!narrow && (sw < 170 ? [0, 4, 8] : [0, 2, 4, 6, 8]).filter((m) => m * 60 <= STEADY_TRACE.seconds && (m < 8 || k === n - 1)).map((m) => <text key={m} class="sc-num" x={X(k, m * 60)} y={yb + 15} text-anchor={m ? 'middle' : 'start'}>{m ? (m === 4 && sw < 170 ? '4 min' : m) : sw < 170 ? '0' : '0 min'}</text>)}
                </g>; })}
              {!narrow && sw * STEADY.settle / STEADY_TRACE.seconds > 20 && <><text class="sc-num" x={ax + 6} y={top + 14} style="font-weight:650;fill:var(--ink)">First {skip}:</text><text class="sc-num" x={ax + 6} y={top + 27} style="fill:var(--ink-2)">settling, not counted</text></>}
            </svg>
          </div>
          {narrow && <p class="lb-note" style="margin:6px 0 0">Each step is up to {span} minutes. PZ: power zone. HZ: heart-rate zone. Hatched: the first {skip}, and the zones above threshold, are not counted.</p>}
        </div>
        <div class="ze-tiles" style={sw < 215 ? '' : `margin-left:${ax}px;margin-right:${nj}px;grid-template-columns:repeat(${n},minmax(0,1fr))`}>
          {zones.map((z) => <div class="ze-tile" key={z.zone}>
            <div class="ze-tile-h"><b>Power zone {z.zone}</b><span class="num">{wattBand(z)}</span></div>
            {z.settles != null && <><div class="ze-big num">{Math.round(z.settles)} bpm</div><div class="ze-sm" style="margin-top:-2px">where your heart settles</div></>}
            <div style={`color:${asText(tone(z))};font-weight:600;font-size:13.5px`}>{verdict(z)}</div>
            <div class="ze-sm num">Heart zone {z.zone} is {hrBand(z)}{z.settles != null ? <> · {plural(z.efforts.length, 'steady effort')}{z.settleSeconds != null && z.settleSeconds >= 30 ? ` · settles in about ${mmss(z.settleSeconds)}` : ''}</> : null}</div>
            {z.watts != null && z.settles != null && <div class="ze-sm num">Your efforts here averaged {Math.round(z.watts)} W{placeWords(z) ? `, ${placeWords(z)}` : ''}.</div>}
          </div>)}
        </div>
        {!narrow && <div class="zc-key">
          <span><i class="zc-line" style={`background:${HEART}`} />Your average heart rate</span>
          <span><i style={`background:${HEART};opacity:.25;border-radius:2px;width:14px`} />How much your rides varied</span>
          <span><i style={`background:${C.end};border-radius:2px;width:14px`} />Power held</span>
          <span><i style="background:repeating-linear-gradient(135deg,var(--ink-3) 0 2px,transparent 2px 5px);border-radius:2px;width:14px;opacity:.6" />Not counted</span>
        </div>}
      </div>

      <div>
        <div class="ze-h">Zone by zone, in detail</div>
        <p class="lb-note" style="margin:2px 0 10px">The same efforts, one zone at a time. The heavy line is the average, drawn for as long as at least {CURVE_MIN} efforts were still going; the thin lines are a few of your own efforts. The band is the heart-rate zone of the same number.</p>
        <div class="ze-panels">{judged.map((z) => <Panel key={z.zone} z={z} />)}</div>
      </div>

      <div class="ze-mean">
        <div style="min-width:0">
          <div class="ze-h">What this means</div>
          {worst ? <p>Riding steadily in power zone {worst.zone}, your heart is {worst.outside! < 0 ? 'still' : 'already'} in heart zone {worst.hrZone}. So on a steady ride your power zones and your heart-rate zones name different zones for the same effort. {worst.outside! < 0
            ? <>Either the top of power zone {worst.zone - 1} is set too low, or the top of heart zone {worst.zone - 1} is set too high.</>
            : <>Either the top of power zone {worst.zone} is set too high, or the top of heart zone {worst.zone} is set too low.</>} This page cannot tell you which; a test can.</p>
            : <p>Where they could be judged, your power zones and your heart-rate zones name the same zone for the same steady effort.{zones.some((z) => z.reading === 'few') ? ' A zone with no steady riding in the weeks measured cannot be read; looking further back may fill it.' : ''}</p>}
          <p class="ze-sm">The zones above threshold are not judged: efforts up there are too short for the heart to settle. {test ? `Your ${test.name} of ${test.date} is the evidence for those.` : 'A ramp test is the evidence for those.'}</p>
          <div class="row wrap" style="gap:8px;margin-top:10px">
            <a class="btn sm" href="#/settings?open=thresholds">Review my zones in Settings</a>
            {children && <button class="btn sm" aria-expanded={exact} onClick={() => setExact(!exact)}>{exact ? 'Hide the exact gap at each boundary' : 'The exact gap at each boundary'}</button>}
          </div>
        </div>
        {rules}
      </div>
      {exact && children}
    </div>
  );
}

/** One power zone's efforts on their own: the heart-rate zone of the same number, a few efforts, and their average. */
function Panel({ z }: { z: Z }) {
  const W = 250, H = 150, mid = z.settles!;
  const vals = [...z.curve.flatMap((c) => [c.low, c.high]), mid];
  const lo = Math.min(...vals, mid - 14) - 3, hi = Math.max(...vals, mid + 10) + 3;
  const Y = (h: number) => 6 + (hi - h) / (hi - lo) * (H - 12), X = (t: number) => W * t / STEADY_TRACE.seconds;
  const y1 = Math.max(0, Y(Math.min(hi, z.hrTo))), y2 = Math.min(H, Y(Math.max(lo, z.hrFrom || lo)));
  // A few efforts, spread through the list, so the same ones show each time.
  const pick = z.efforts.filter((e) => e.trace && e.trace.length > 3), stepBy = Math.max(1, Math.floor(pick.length / 7)), some = pick.filter((_, i) => i % stepBy === 0).slice(0, 7);
  const col = HZC[Math.min(HZC.length - 1, z.zone - 1)];
  return (
    <div style="min-width:0">
      <div style="font-weight:600;font-size:14px;margin-bottom:6px">Power zone {z.zone} <span class="ze-sm" style="font-weight:400">· {plural(z.efforts.length, 'effort')}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} class="ze-panel" role="img" aria-label={`Power zone ${z.zone}: your average heart rate across ${plural(z.efforts.length, 'steady effort')}`}>
        {y2 > y1 && <BandAcross left={0} right={W} y0={y1} y1={y2} color={col} first />}
        <text x={W - 6} y={Math.min(H - 6, Math.max(14, y1 + 14))} text-anchor="end" style={`font-size:11px;font-weight:650;fill:${onBand(col)}`}>Heart zone {z.zone}</text>
        {some.map((e, i) => <polyline key={i} fill="none" stroke={HEART} stroke-width="1" opacity="0.3" points={e.trace!.map((h, k) => (h > 0 ? `${X((k + 0.5) * STEADY_TRACE.step).toFixed(1)},${Y(Math.max(lo, Math.min(hi, h))).toFixed(1)}` : '')).filter(Boolean).join(' ')} />)}
        {z.curve.length > 1 && <polyline fill="none" stroke={HEART} stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points={z.curve.map((c) => `${X(c.t).toFixed(1)},${Y(c.hr).toFixed(1)}`).join(' ')} />}
      </svg>
      <div class="ze-sm num" style="margin-top:6px">Settled between {Math.round(z.low!)} and {Math.round(z.high!)} bpm · <b style={`color:${asText(tone(z))}`}>{z.reading}</b></div>
    </div>
  );
}
