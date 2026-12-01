/**
 * Durability, as approved from the mockups on 1 Dec 2026: the answer first, as a dial with the period before beside
 * it; beneath it one bar for each ride against the 90% line; and, one press away, fresh against late at each length.
 * A bar pressed is read out beside the chart, with the way to its ride: the page itself stays where it is.
 */
import { useMemo, useState } from 'preact/hooks';
import { IMPROVED, lateLine, periodBefore } from '../../engine/improved';
import { PERIOD_LABEL } from '../../engine/lab';
import { DURABILITY_MIN_RIDES, durability } from '../../engine/progressMore';
import { useWidth } from '../useWidth';
import { ChartShell, Kv, Legend, Scope } from './Scope';
import { C } from './look';
import type { LabData } from './useLab';
import { longDay, mean, plural, short } from './util';

/** Nine-tenths of fresh power held late: the general mark of a rider who fades very little. */
export const HOLDS = 90;
const toneOf = (v: number) => (v >= HOLDS ? C.good : v >= HOLDS - 10 ? C.gold : C.watch);
const periodWords = (L: LabData) => (L.period === 'custom' ? 'these dates' : L.period === 'plan' ? 'this plan' : L.period === 'all' ? 'all your history' : `these ${PERIOD_LABEL[L.period]}`);
const beforeWords = (L: LabData) => (L.period === 'custom' || L.period === 'plan' || L.period === 'all' ? 'the same length of time before' : `the ${PERIOD_LABEL[L.period]} before`);
const count = (n: number) => ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? `${n}`;

/** A dial from nothing to all of it, with the mark at nine-tenths. */
function Dial({ value, label, color }: { value: number; label: string; color: string }) {
  const R = 62, cx = 80, cy = 80, a0 = 135, sweep = 270;
  const pt = (f: number, r = R) => { const a = ((a0 + sweep * f) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (f: number) => { const [x0, y0] = pt(0), [x1, y1] = pt(f); return `M${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 ${sweep * f > 180 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)}`; };
  const f = Math.max(0.01, Math.min(1, value / 100)), [m0x, m0y] = pt(HOLDS / 100, R + 5), [m1x, m1y] = pt(HOLDS / 100, R + 15);
  return (
    <svg class="du-dial" width="160" height="150" viewBox="0 0 160 150" role="img" aria-label={`${Math.round(value)}% held late, ${label}. The mark is ${HOLDS}%.`}>
      <path d={arc(1)} fill="none" stroke="var(--ink-3)" stroke-opacity="0.28" stroke-width="12" stroke-linecap="round" />
      <path d={arc(f)} fill="none" stroke={color} stroke-width="12" stroke-linecap="round" />
      <line x1={m0x} y1={m0y} x2={m1x} y2={m1y} stroke="var(--ink)" stroke-width="2" />
      <text x={cx} y={cy + 8} text-anchor="middle" style="font-size:34px;font-weight:650;fill:var(--ink)">{Math.round(value)}%</text>
      <text x={cx} y={cy + 28} text-anchor="middle" style="font-size:10.5px;fill:var(--ink-2)">{label}</text>
    </svg>
  );
}

export function DurabilityPage({ L }: { L: LabData }) {
  const [sel, setSel] = useState<string | null>(null);
  const [effort, setEffort] = useState<300 | 1200>(1200);
  const [view, setView] = useState<'rides' | 'lengths'>('rides');
  const pb = periodBefore(L.from, L.to);
  const d = useMemo(() => durability(L.curves, L.from, L.to, effort), [L.curves, L.from, L.to, effort]);
  const line = useMemo(() => lateLine(L.curves, [L.from, L.to], [pb.from, pb.to], effort), [L.curves, L.from, L.to, effort]);
  const held = d.rides.map((r) => ({ ...r, share: (r.after / r.before) * 100, ride: L.rides.find((q) => q.id === r.id) }));
  const len = effort === 300 ? '5-minute' : '20-minute';
  const kj = L.profile.ftp > 0 ? Math.round(L.profile.ftp * 3.6) : 0;
  const enough = held.length >= DURABILITY_MIN_RIDES;
  const avg = held.length ? mean(held.map((h) => h.share)) : 0;
  const good = held.filter((h) => Math.round(h.share) >= HOLDS).length;
  const r = held.find((h) => h.id === sel) ?? held[held.length - 1];
  const judged = line.before != null && line.now != null && line.beyond != null;
  const reads = line.reading === 'up' ? 'improved' : line.reading === 'down' ? 'slipped' : 'held';
  // Fresh against late at each length the rides are read at: the averages of the rides that made both efforts.
  const lengths = useMemo(() => ([300, 1200] as const).map((e) => { const rs = durability(L.curves, L.from, L.to, e).rides; return { e, n: rs.length, fresh: rs.length ? mean(rs.map((q) => q.before)) : 0, late: rs.length ? mean(rs.map((q) => q.after)) : 0, share: rs.length ? mean(rs.map((q) => (q.after / q.before) * 100)) : 0 }; }).filter((q) => q.n >= DURABILITY_MIN_RIDES), [L.curves, L.from, L.to]);

  const [ref, W] = useWidth<HTMLDivElement>(720);
  const H = 300, padL = 44, padR = 8, padT = 26, padB = 46, pw = Math.max(60, W - padL - padR), ph = H - padT - padB;
  const shares = held.map((h) => h.share);
  const lo = Math.min(50, Math.floor((Math.min(HOLDS, ...shares) - 8) / 10) * 10), hi = Math.max(110, Math.ceil((Math.max(HOLDS, ...shares) + 6) / 10) * 10);
  const Y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * ph;
  const slot = pw / Math.max(1, held.length), bw = Math.max(2, Math.min(56, slot * 0.62));
  const every = Math.max(1, Math.ceil(54 / slot));
  const yt: number[] = []; for (let v = lo; v <= hi; v += (hi - lo) / 10 > 8 ? 20 : 10) yt.push(v);
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

  return (
    <ChartShell
      context={<>Durability · {periodWords(L)} · {len} power</>}
      lead={enough ? <>Late in a ride you hold <b style={`color:${toneOf(avg)}`}>{Math.round(avg)}%</b> of your fresh {len} power: the average of {plural(held.length, 'ride')}. {good === held.length ? 'Every one' : `${count(good)} of the ${held.length}`} held {HOLDS}% or more.</>
        : <>Durability compares your best {len} effort late in a ride with your best before it. {held.length ? `There ${held.length === 1 ? 'is' : 'are'} ${plural(held.length, 'such ride')} in ${periodWords(L)}; a headline figure needs ${DURABILITY_MIN_RIDES}.` : `No ride in ${periodWords(L)} went that far with a ${len} effort on both sides.`}</>}
      readout={r ? <>
        <div class="lc-when">{longDay(r.date)}</div>
        <div class="lc-big" style={`color:${toneOf(r.share)}`}>{Math.round(r.share)}% <small>held late</small></div>
        <Kv rows={[{ name: `Best ${len}, fresh`, value: `${r.before} W`, color: C.grey, kind: 'ring' }, { name: `Best ${len}, late`, value: `${r.after} W`, color: toneOf(r.share), kind: 'dot' }]} />
        {r.ride && <p><a href={`#/rides/${r.ride.id}`}>Open this ride: {r.ride.name} ›</a></p>}
      </> : <p>Nothing to read out yet.</p>}
      how={<>
        <b>The dial</b> is the answer: the share of your fresh {len} power you still hold late in a ride, averaged over the rides in {periodWords(L)}, with the same for {beforeWords(L)} beside it. The short mark on each dial is {HOLDS}%.
        {' '}<b>Each bar</b> is one ride that went long enough and had a hard {len} effort both early and late: your best {len} power after {kj ? `${kj} kJ of work (an hour’s worth at your FTP)` : 'an hour’s worth of work at your FTP'}, as a share of your best before it on the same ride. Green holds {HOLDS}% or more, gold {HOLDS - 10} to {HOLDS - 1}%, red less. A bar above 100% is a ride where the late effort was the stronger one. Press a bar to read that ride beside the chart; the link there opens the ride.
        {' '}<b>By length</b> sets your average fresh power against your average late power at each length, so you can see whether you fade more on shorter efforts or longer ones.
        {' '}<b>“Counts beyond”</b> is the size a change between the two periods must pass before it is called improved or slipped. It is worked from how much your own rides vary and how many there are, and is never less than {IMPROVED.floorPoints} points.
      </>}
      plain={<>A rider who holds nine-tenths or more of their fresh power late in a ride fades very little; that is a general rule, not one drawn from your rides. Only rides with a hard {len} effort both early and late are counted, so easy long rides do not appear.</>}
      table={{ name: `Durability ${len} ${L.from} to ${L.to}`, head: ['Date', 'Ride', 'Fresh (W)', 'Late (W)', 'Held (%)'], rows: held.map((h) => [h.date, h.ride?.name ?? '', h.before, h.after, h.share.toFixed(0)]).reverse() }}
      question={{ id: 'profile', ask: 'What am I good at, and what holds me back?' }}
    >
      {enough && <div class="du-top">
        <div class="du-dials">
          <Dial value={avg} label={periodWords(L)} color={toneOf(avg)} />
          {judged && <Dial value={line.before!} label={beforeWords(L)} color={C.grey} />}
        </div>
        <div class="du-say">
          <b>You hold <span style={`color:${toneOf(avg)}`}>{Math.round(avg)}%</span> of your fresh {len} power late in a ride{judged ? <>, against {Math.round(line.before!)}% before</> : null}.</b>
          <span>The mark on each dial is {HOLDS}%, where a rider fades very little. {plural(line.nNow, 'ride')} in this period, {line.nBefore} in the one before. {judged ? <>A change counts beyond {plural(Math.max(1, Math.round(line.beyond!)), 'point')}, so this reads as <b>{reads}</b>.</> : `${IMPROVED.minLong} are needed in each before the two are compared.`}</span>
        </div>
      </div>}
      <div class="du-ctl">
        <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Length of effort"><button role="radio" aria-checked={effort === 300} class={effort === 300 ? 'on' : ''} onClick={() => setEffort(300)}>5 minutes</button><button role="radio" aria-checked={effort === 1200} class={effort === 1200 ? 'on' : ''} onClick={() => setEffort(1200)}>20 minutes</button></div>
        <div class="seg lc-seg" style="margin:0" role="radiogroup" aria-label="Show"><button role="radio" aria-checked={view === 'rides'} class={view === 'rides' ? 'on' : ''} onClick={() => setView('rides')}>Ride by ride</button><button role="radio" aria-checked={view === 'lengths'} class={view === 'lengths' ? 'on' : ''} onClick={() => setView('lengths')}>By length</button></div>
      </div>
      {view === 'rides' && held.length > 0 && <div>
        <Legend items={[{ name: `${HOLDS}% or more`, color: C.good, kind: 'block' }, { name: `${HOLDS - 10} to ${HOLDS - 1}%`, color: C.gold, kind: 'block' }, { name: `under ${HOLDS - 10}%`, color: C.watch, kind: 'block' }, { name: `${HOLDS}%: a rider who holds it fades very little`, color: C.white, dash: '5 4' }]} />
        <div ref={ref} class="sc">
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-readings={held.length} aria-label={`The share of fresh ${len} power held late, one bar for each ride, against a line at ${HOLDS}%`}>
            <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="var(--lc-edge)" />
            {yt.map((v) => <g key={v}><line x1={padL} x2={padL + pw} y1={Y(v)} y2={Y(v)} stroke="var(--lc-edge)" stroke-width="0.6" /><text class="sc-num" x={padL - 6} y={Y(v) + 3.5} text-anchor="end">{v}%</text></g>)}
            {held.map((h, i) => { const cx = padL + slot * (i + 0.5), top = Y(Math.min(hi, h.share)), on = r?.id === h.id; return (
              <g key={h.id} class="du-bar" role="button" tabIndex={0} aria-label={`${short(h.date)}${h.ride ? `, ${h.ride.name}` : ''}: ${Math.round(h.share)}% held`} aria-pressed={on} onClick={() => setSel(h.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(h.id); } }}>
                <rect x={padL + slot * i} y={padT} width={slot} height={ph} fill="transparent" />
                <rect x={cx - bw / 2} y={top} width={bw} height={Math.max(1, padT + ph - top)} rx={Math.min(3, bw / 3)} fill={toneOf(h.share)} opacity={on ? 1 : 0.86} stroke={on ? 'var(--ink)' : 'none'} stroke-width="1.6" />
                {slot >= 34 && <text class="sc-num" x={cx} y={top - 6} text-anchor="middle" style="fill:var(--ink);font-weight:650">{Math.round(h.share)}%</text>}
                {(i % every === 0) && <text class="sc-num" x={cx} y={padT + ph + 15} text-anchor="middle">{short(h.date)}</text>}
                {slot >= 84 && h.ride && <text class="sc-num" x={cx} y={padT + ph + 30} text-anchor="middle" style="font-size:10px">{clip(h.ride.name, Math.floor(slot / 6.2))}</text>}
              </g>); })}
            <line x1={padL} x2={padL + pw} y1={Y(HOLDS)} y2={Y(HOLDS)} stroke="var(--ink)" stroke-width="1.3" stroke-dasharray="5 4" />
          </svg>
        </div>
      </div>}
      {view === 'lengths' && (lengths.length ? <div class="du-len">
        {lengths.length > 1 && <div style="min-width:0">
          <Legend items={[{ name: 'Fresh', color: C.grey }, { name: 'After an hour’s work', color: C.gold }]} />
          <Scope label="Average fresh power and average late power at each length" height={230} x0={240} x1={1500} xLog xTicks={lengths.map((q) => [q.e, `${q.e / 60} min`])} yUnit="W"
            series={[{ name: 'Fresh', kind: 'line', pts: lengths.map((q) => [q.e, q.fresh]), color: C.grey, width: 1.8 }, { name: 'Fresh', kind: 'dots', pts: lengths.map((q) => [q.e, q.fresh]), color: C.grey, hollow: true, width: 3.6 },
              { name: 'Late', kind: 'line', pts: lengths.map((q) => [q.e, q.late]), color: C.gold, width: 2.4 }, { name: 'Late', kind: 'dots', pts: lengths.map((q) => [q.e, q.late]), color: C.gold, width: 4 }]} />
        </div>}
        <table class="du-table"><thead><tr><th>Length</th><th>Fresh</th><th>Late</th><th>Held</th><th>Rides</th></tr></thead>
          <tbody>{lengths.map((q) => <tr key={q.e}><td>{q.e / 60} minutes</td><td class="num">{Math.round(q.fresh)} W</td><td class="num">{Math.round(q.late)} W</td><td class="num"><b style={`color:${toneOf(q.share)}`}>{Math.round(q.share)}%</b></td><td class="num">{q.n}</td></tr>)}</tbody></table>
        <p class="lb-note" style="margin:0;grid-column:1/-1">Averages of the rides that made a hard effort of that length both early and late. Rides are read at 5 and at 20 minutes.</p>
      </div> : <p class="lb-note" style="margin:0">A length appears here once {DURABILITY_MIN_RIDES} rides in {periodWords(L)} have a hard effort of that length both early and late.</p>)}
    </ChartShell>
  );
}
