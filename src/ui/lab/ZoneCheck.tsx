/**
 * Zones, section 3: "Are my zones right?", judged from steady riding only (29 Nov 2026, in place of the grid of power
 * zones against heart-rate zones second by second, which booked every short effort against a heart that had not yet
 * answered it). Each point is a steady stretch; the line is the rider's settled heart rate at each power; where it
 * crosses a power boundary it is set beside the heart-rate boundary of the same number.
 */
import { plural } from '../../engine/plural';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useWidth } from '../useWidth';
import { STEADY } from '../../engine/rideDetail';
import { EARLY_SECONDS, GAP_BEATS, LINE_MIN, NEAR_COUNT, checkBoundaries, hrOnLine, steadyLine, type SteadyPoint } from '../../engine/zoneCheck';
import { BandAcross } from './ZoneBands';
import { C, HZC } from './look';
import { short } from './util';
import { asText, onBand } from '../textColor';

export interface ZoneCheckProps {
  /** Every steady stretch of the weeks measured. */
  points: SteadyPoint[];
  /** Seconds of riding with power in the weeks measured, to say how much was used. */
  ridingSeconds: number;
  rides: number;
  /** Power boundaries up to threshold, each with the heart-rate boundary set for it. */
  boundaries: Array<{ name: string; watts: number; hr: number }>;
  /** The tops of the heart-rate zones, in beats, lowest first (the last zone is open). */
  hrTops: number[];
  ftp: number;
  /** Tests in the rider's history: where each put threshold power and its heart rate. */
  tests: Array<{ date: string; watts: number; hr: number; name: string }>;
  label: string;
  building?: boolean;
  /** Anything more for the side panel (the breathing thresholds beside the boundaries). */
  children?: ComponentChildren;
}

const readingWords = (r: string) => (r === 'agree' ? 'They agree' : r === 'disagree' ? 'They disagree' : r === 'beyond' ? 'Not judged: no steady riding near this power' : 'Not judged: too little steady riding to draw the line');

export function ZoneCheck({ points, ridingSeconds, rides, boundaries, hrTops, ftp, tests, label, building, children }: ZoneCheckProps) {
  const [ref, W] = useWidth<HTMLDivElement>(640);
  const [at, setAt] = useState<number | null>(null);
  // Riding above threshold is never used: an effort up there is too short for the heart to settle, however even it was.
  const ceiling = boundaries.length ? boundaries[boundaries.length - 1].watts : ftp;
  const below = useMemo(() => points.filter((p) => p.watts <= ceiling), [points, ceiling]);
  const early = useMemo(() => below.filter((p) => p.at < EARLY_SECONDS), [below]);
  const late = below.length - early.length, above = points.length - below.length;
  const line = useMemo(() => steadyLine(below), [below]);
  const checks = useMemo(() => checkBoundaries(below, line, boundaries), [below, line, boundaries]);
  const judged = checks.filter((c) => c.reading === 'agree' || c.reading === 'disagree');
  const worst = [...checks].filter((c) => c.reading === 'disagree').sort((a, b) => Math.abs(b.gap!) - Math.abs(a.gap!))[0];
  const used = early.reduce((t, p) => t + p.len, 0), lateSec = below.reduce((t, p) => t + (p.at >= EARLY_SECONDS ? p.len : 0), 0);
  const share = (sec: number) => (ridingSeconds > 0 ? Math.min(100, sec / ridingSeconds * 100) : 0);
  const minutes = Math.round(STEADY.min / 60), settle = STEADY.settle % 60 ? `${STEADY.settle} seconds` : `${STEADY.settle / 60} minutes`;
  const rules = <div class="zc-rules">
    <p><b>Steady</b> means your power, averaged over {STEADY.smooth} seconds, stays in one power zone for at least {minutes} minutes (it may stray {Math.round(STEADY.edge * 100)}% of your FTP past either edge, and a lapse of up to {STEADY.lapse} seconds is let pass).</p>
    <p><b>Settled heart rate</b> is the average from {settle} into the stretch to its end.</p>
    <p><b>A boundary is called out</b> when the settled heart rate is more than {GAP_BEATS} beats from the boundary set, . With fewer than {NEAR_COUNT} steady stretches within a tenth of its watts the reading is given as tentative.</p>
    <p><b>The line</b> is drawn from stretches that begin in the first {Math.round(EARLY_SECONDS / 60)} minutes of a ride, so the upward drift of heart rate late in long rides does not tilt it.</p>
  </div>;

  if (!line) return <div class="zc-in">
    <div class="ze-h">The exact gap at each boundary <em class="ze-sm" style="font-weight:400;font-style:normal">{label}</em></div>
    <p class="lb-note" style="margin:0">{building ? 'Your rides are still being read second by second. ' : ''}{early.length ? `${early.length} steady ${early.length === 1 ? 'stretch was' : 'stretches were'} found in the weeks measured. ` : 'No steady stretches were found in the weeks measured. '}This needs at least {LINE_MIN} of them, spread over at least 40 watts, each with heart rate. Measure more weeks with the gold bar at the top, or ride some steady blocks of {minutes} minutes or more at different efforts.</p>
    <p class="lb-note" style="margin:0">Short efforts are never used here: your heart answers your legs a minute or two late, so a surge says nothing about where a boundary belongs.</p>
    {rules}
  </div>;

  // The chart.
  const top = boundaries[boundaries.length - 1]?.watts ?? ftp;
  const testsIn = tests.filter((t) => t.watts > 0 && t.hr > 0);
  const x0 = Math.floor((Math.min(line.from, boundaries[0]?.watts ?? line.from) - 15) / 10) * 10, x1 = Math.ceil((Math.max(line.to, top, ...points.map((p) => p.watts), ...testsIn.map((t) => t.watts)) + 25) / 10) * 10;
  const hrs = [...points.map((p) => p.hr), ...boundaries.map((b) => b.hr), ...testsIn.map((t) => t.hr), hrOnLine(line, x0), hrOnLine(line, Math.min(x1, line.to))];
  const y0 = Math.floor((Math.min(...hrs) - 6) / 10) * 10, y1 = Math.ceil((Math.max(...hrs) + 6) / 10) * 10;
  const padL = 46, padR = 10, padT = 30, padB = 30, H = Math.max(280, Math.min(420, W * 0.56));
  const X = (w: number) => padL + (w - x0) / (x1 - x0) * (W - padL - padR), Y = (h: number) => padT + (y1 - h) / (y1 - y0) * (H - padT - padB);
  const edges = [y0, ...hrTops.filter((t) => t > y0 && t < y1), y1];
  const zoneAt = (h: number) => { const k = hrTops.findIndex((t) => h < t); return k < 0 ? hrTops.length : k; };
  const xt: number[] = []; for (let w = Math.ceil(x0 / 50) * 50; w <= x1; w += 50) xt.push(w);
  const yt: number[] = []; for (let h = Math.ceil(y0 / 20) * 20; h <= y1; h += 20) yt.push(h);
  const narrow = W < 520;
  const sel = at != null ? points[at] : undefined;

  return (
    <div class="zc-in">
      <div class="ze-h">The exact gap at each boundary <em class="ze-sm" style="font-weight:400;font-style:normal">{label}</em></div>
      <p class="lb-note" style="margin:0">Every steady effort as a dot, and where the line through them crosses the top of each power zone. This checks the boundaries themselves, where the page above checks whole zones. </p>
      <p style="margin:0;font-weight:600">{judged.length === 0 ? <>There are not yet enough steady stretches near any boundary to judge it.</>
        : worst ? <>{judged.length - checks.filter((c) => c.reading === 'disagree').length} of the {judged.length} boundaries judged agree. At the {worst.name.toLowerCase()} your heart settles <b style={`color:color-mix(in srgb, ${C.vo2} 95%, var(--ink))`}>{plural(Math.abs(worst.gap!), 'beat')} {worst.gap! > 0 ? 'above' : 'below'}</b> the heart-rate boundary you have set.</>
        : <>The {judged.length === 1 ? 'boundary' : `${judged.length} boundaries`} judged {judged.length === 1 ? 'agrees' : 'agree'}: where your power zones end, your heart-rate zones end within {GAP_BEATS} beats.</>}</p>
      <p class="lb-note" style="margin:0">Judged only from steady riding, where your heart had time to settle. Short efforts are left out: the heart answers the legs a minute or two late, so a surge says nothing about where a boundary belongs.</p>
      <ol class="zc-how">
        <li><b>Each dot is a steady stretch of one ride:</b> power held even for {minutes} minutes or more, set at the heart rate you settled to. The further right, the more power; the higher, the faster your heart.</li>
        <li><b>The dark line runs through the dots.</b> It answers: held steadily at this power, where does my heart settle?</li>
        <li><b>Your power zones run across the top,</b> divided by the dashed uprights. <b>Your heart-rate zones are the colored bands,</b> stacked up the side.</li>
        <li><b>Each ringed number is your heart rate at the top of a power zone.</b> If your zones match, it sits on the edge between the two heart-rate bands of the same numbers: at the top of power zone 2, the edge between heart zones 2 and 3. If it sits well inside a band, the two boundaries disagree.</li>
      </ol>
      <div class="zn-right">
        <div style="min-width:0">
          <div ref={ref} class="sc">
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Your settled heart rate against the power held, one point for each steady stretch, with your zone boundaries">
              {edges.slice(0, -1).map((lo, k) => { const hi = edges[k + 1], z = zoneAt((lo + hi) / 2); return <g key={k}>
                <BandAcross left={padL} right={W - padL - padR + padL} y0={Y(lo)} y1={Y(hi)} color={HZC[Math.min(HZC.length - 1, z)]} first={k === 0} />
                {Y(lo) - Y(hi) > 15 && <text class="sc-num" x={narrow ? W - padR - 5 : padL + 12} y={Y(hi) + 12} text-anchor={narrow ? 'end' : 'start'} style={`fill:${onBand(HZC[Math.min(HZC.length - 1, z)])};font-weight:600`}>Heart Z{z + 1}</text>}
              </g>; })}
              {top < x1 && <g><rect x={X(top)} width={Math.max(0, W - padR - X(top))} y={padT} height={H - padT - padB} fill="var(--ink-3)" opacity="0.10" />
</g>}
              {yt.map((h) => <g key={h}><line x1={padL} x2={W - padR} y1={Y(h)} y2={Y(h)} stroke="var(--lc-edge)" stroke-width="0.6" /><text class="sc-num" x={padL - 6} y={Y(h) + 3.5} text-anchor="end">{h}</text></g>)}
              {xt.map((w) => <text key={w} class="sc-num" x={X(w)} y={H - 10} text-anchor="middle">{w} W</text>)}
              <text class="sc-num" x={4} y={padT + 8}>bpm</text>
              {/* The power zones named along the top, each between its uprights (Todd, 29 Nov 2026). */}
              {[x0, ...boundaries.map((b) => b.watts), x1].slice(0, -1).map((lo, k, all) => { const hi = k + 1 < all.length ? all[k + 1] : x1, w = X(hi) - X(lo), last = k === boundaries.length; if (w < 26) return null; return <g key={`pz${k}`}>
                <rect x={X(lo) + 2} y={4} width={w - 4} height={19} rx="5" fill="var(--ink-3)" opacity={last ? 0.10 : 0.18} />
                <text class="sc-num" x={X(lo) + w / 2} y={17.5} text-anchor="middle" style="fill:var(--ink);font-weight:650">{last ? (w > 150 ? 'Above threshold: not judged' : w > 60 ? 'Above' : '') : w > 74 ? `Power zone ${k + 1}` : `Z${k + 1}`}</text>
              </g>; })}
              {boundaries.map((b) => <line key={b.name} x1={X(b.watts)} x2={X(b.watts)} y1={padT} y2={H - padB} stroke="var(--ink-2)" stroke-width="1.2" stroke-dasharray="5 4" />)}
              {points.map((p, i) => <circle key={i} cx={X(p.watts)} cy={Y(p.hr)} r={at === i ? 6 : 4} fill={C.end} opacity={p.at < EARLY_SECONDS && p.watts <= ceiling ? 0.85 : 0.28} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)}><title>{`${p.watts} W, ${Math.round(p.hr)} bpm, ${Math.round(p.len / 60)} minutes${p.date ? `, ${short(p.date)}` : ''}`}</title></circle>)}
              <line x1={X(line.from)} x2={X(Math.min(line.to, x1))} y1={Y(hrOnLine(line, line.from))} y2={Y(hrOnLine(line, Math.min(line.to, x1)))} stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" />
              {testsIn.map((t, i) => <rect key={i} x={X(t.watts) - 5} y={Y(t.hr) - 5} width="10" height="10" transform={`rotate(45 ${X(t.watts)} ${Y(t.hr)})`} fill="var(--lc-card)" stroke={C.gold} stroke-width="2.4"><title>{`${t.name}, ${short(t.date)}: ${Math.round(t.watts)} W at ${Math.round(t.hr)} bpm`}</title></rect>)}
              {checks.map((c) => c.settles != null && (c.reading === 'agree' || c.reading === 'disagree') ? <g key={c.name}>
                <circle cx={X(c.watts)} cy={Y(c.settles)} r="7" fill="var(--lc-card)" stroke={c.reading === 'disagree' ? C.vo2 : C.good} stroke-width="3" />
                <text class="sc-lab sc-halo" x={X(c.watts) - 11 - 54 > padL ? X(c.watts) - 11 : X(c.watts) + 11} y={X(c.watts) - 11 - 54 > padL ? Y(c.settles) - 10 : Y(c.settles) + 20} text-anchor={X(c.watts) - 11 - 54 > padL ? 'end' : 'start'} style={`fill:${c.reading === 'disagree' ? C.vo2 : C.good};font-weight:700`}>{c.settles} bpm</text>
              </g> : null)}
            </svg>
          </div>
          <div class="zc-key">
            <span><i style={`background:${C.end}`} />A steady stretch, in the first {Math.round(EARLY_SECONDS / 60)} minutes of a ride</span>
            {(late > 0 || above > 0) && <span><i style={`background:${C.end};opacity:.3`} />{late > 0 && above > 0 ? 'Later in a long ride, or above threshold (not used)' : late > 0 ? 'Later in a long ride (not used for the line)' : 'Above threshold (not used)'}</span>}
            {testsIn.length > 0 && <span><i style={`background:var(--lc-card);border:2px solid ${C.gold};border-radius:0;transform:rotate(45deg)`} />A test: threshold power and its heart rate</span>}
            <span><i class="zc-dash" />The top of each power zone (named along the top)</span>
            <span><i class="zc-line" />Your settled heart rate at each power</span>
          </div>
        </div>
        <aside class="lc-read">
          {sel ? <>
            <div class="lc-read-date">{sel.date ? short(sel.date) : 'A steady stretch'} · {Math.round(sel.len / 60)} minutes, {Math.round(sel.at / 60)} minutes into the ride</div>
            <div class="lc-read-big">{sel.watts} W <small>at {Math.round(sel.hr)} bpm</small></div>
            {sel.id && <p><a href={`#/rides/${sel.id}`}>Open the ride</a></p>}
          </> : worst ? <>
            <div class="zn-find">At the {worst.name.toLowerCase()} ({Math.round(worst.watts)} W) your heart settles at <b style={`color:${asText(C.vo2)}`}>{worst.settles} bpm</b>. The heart-rate boundary you have set is {Math.round(worst.set)}.</div>
            <p>So on a steady ride at that effort your power zones and your heart-rate zones name different zones. The two boundaries disagree by {plural(Math.abs(worst.gap!), 'beat')}. This page cannot tell you which one is misplaced; a test can.</p>
          </> : <>
            <div class="zn-find">{judged.length ? 'Your power and heart-rate boundaries agree where they could be judged.' : 'Nothing could be judged yet.'}</div>
            <p>Run a finger over a point to read that stretch.</p>
          </>}
          <p><b>Above threshold.</b> Efforts in the zones above threshold are too short for the heart to settle, so rides cannot place those boundaries. {testsIn.length ? `Your ${testsIn[testsIn.length - 1].name} of ${short(testsIn[testsIn.length - 1].date)} is the evidence there: it put threshold at ${Math.round(testsIn[testsIn.length - 1].watts)} W and ${Math.round(testsIn[testsIn.length - 1].hr)} bpm.` : 'A ramp test is the evidence for those.'}</p>
          {children}
          <div class="zc-from" role="img" aria-label={`${Math.round(share(used))}% of riding time used`}><i style={`width:${share(used)}%;background:${C.end}`} /><i style={`width:${share(lateSec)}%;background:${C.end};opacity:.3`} /></div>
          <p><b>{early.length} steady {early.length === 1 ? 'stretch' : 'stretches'}</b> from {rides} {rides === 1 ? 'ride' : 'rides'} are used{ridingSeconds > 0 ? ` (${Math.round(share(used))}% of your riding time with power)` : ''}.{late > 0 ? ` ${late} more began late in long rides and ${late === 1 ? 'is' : 'are'} shown faintly.` : ''}{above > 0 ? ` ${above} above threshold ${above === 1 ? 'is' : 'are'} shown faintly and not used.` : ''} Everything shorter or less even is left out.</p>
          <p><a class="btn sm" href="#/settings?open=thresholds">Review my zones in Settings</a></p>
        </aside>
      </div>
      <div class="zc-cards">
        {checks.map((c) => { const col = c.reading === 'disagree' ? C.vo2 : c.reading === 'agree' ? C.good : 'var(--ink-3)'; return <div class="zc-card" key={c.name}>
          <div class="zc-card-h"><b>{c.name}</b><span class="num">{Math.round(c.watts)} W</span></div>
          <div class="zc-card-n"><span>Your heart settles at <b class="num">{c.settles != null ? `${c.settles} bpm` : '–'}</b></span><span>Boundary set <b class="num">{Math.round(c.set)} bpm</b></span></div>
          <div style={`color:${asText(col)};font-weight:600`}>{readingWords(c.reading)}{c.tentative ? ', tentative' : ''}{c.gap != null && (c.reading === 'agree' || c.reading === 'disagree') ? ` (${c.gap > 0 ? '+' : c.gap < 0 ? '−' : ''}${Math.abs(c.gap)} bpm)` : ''} <span class="zc-near">· {c.near} steady {c.near === 1 ? 'stretch' : 'stretches'} near it</span></div>
        </div>; })}
        <div class="zc-card"><div class="zc-card-h"><b>Zones above threshold</b><span class="num">over {Math.round(top)} W</span></div><div style="color:var(--ink-3);font-weight:600">Not judged from rides; a test is the evidence</div></div>
      </div>
      <div class="zn-table zc-table"><table>
        <thead><tr><th>Boundary</th><th class="r">Power</th><th class="r">Your heart settles at</th><th class="r">Heart-rate boundary set</th><th class="r">Gap</th><th class="r">Steady stretches near it</th><th>Reading</th></tr></thead>
        <tbody>
          {checks.map((c) => { const col = c.reading === 'disagree' ? C.vo2 : c.reading === 'agree' ? C.good : 'var(--ink-3)'; return <tr key={c.name}>
            <td><b>{c.name}</b></td><td class="r num">{Math.round(c.watts)} W</td><td class="r num"><b>{c.settles != null ? `${c.settles} bpm` : '–'}</b></td><td class="r num">{Math.round(c.set)} bpm</td>
            <td class="r num" style={`color:${asText(col)};font-weight:650`}>{c.gap != null ? `${c.gap > 0 ? '+' : c.gap < 0 ? '−' : ''}${Math.abs(c.gap)} bpm` : '–'}</td><td class="r num">{c.near}</td>
            <td style={`color:${asText(col)};font-weight:600`}>{readingWords(c.reading)}{c.tentative ? ', tentative' : ''}</td>
          </tr>; })}
          <tr><td><b>Zones above threshold</b></td><td class="r num">over {Math.round(top)} W</td><td class="r">–</td><td class="r">–</td><td class="r">–</td><td class="r">–</td><td style="color:var(--ink-3);font-weight:600">Not judged from rides; a test is the evidence</td></tr>
        </tbody>
      </table></div>
      {rules}
    </div>
  );
}
