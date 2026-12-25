/**
 * "Have I improved?", answered (approved by Todd from the mockups, 30 Nov 2026). The page opens on a plain verdict for
 * the period chosen at the top, set against the same length of time before it, and beneath it four kinds of evidence,
 * each with before, now and the change in its own unit, and the size a change must pass to count. Where there is room
 * (a Mac, an iPad, a phone on its side) the evidence is a list with the chosen line's chart beside it. On an upright
 * phone each kind is a card that ends in a bar, "Show the chart", and opens where it is: nothing leads to another
 * screen. The repeated workouts and rides, every attempt, and two efforts displayed over each other (the page as it
 * was from 28 Nov) are the fourth line's own detail.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { workoutLinks } from '../../engine/compareRides';
import { IMPROVED, costAt, improved, periodBefore, type ImprovedLine, type LineKey, type Reading } from '../../engine/improved';
import { PERIOD_LABEL } from '../../engine/lab';
import { readQuery } from '../router';
import { fmtDate } from '../derived';
import { findWorkout } from '../store';
import { useWidth } from '../useWidth';
import { RepeatsPanel } from './chartsC';
import { Figures, How, Scope, type Series } from './Scope';
import { C } from './look';
import type { LabData } from './useLab';
import { dayN, plural, short } from './util';
import { addDays } from '../../engine/load';
import { asText, onBand } from '../textColor';

const NAME: Record<LineKey, string> = { power: 'Power you can hold', cost: 'What the same work costs', last: 'How you last', repeat: 'The same thing, done again' };
const CHIP: Record<Reading, string> = { up: 'Improved', same: 'Held', down: 'Slipped', mixed: 'Mixed', few: 'Not enough to say' };
const lengthName = (s: number, long = false) => (s < 60 ? `${s} ${long ? 'seconds' : 's'}` : `${s / 60} ${long ? (s === 60 ? 'minute' : 'minutes') : 'min'}`);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const beats = (n: number) => `${n} ${n === 1 ? 'beat' : 'beats'}`;
const r1 = (v: number) => Math.round(v * 10) / 10;
const tone = (r: Reading) => (r === 'up' ? C.good : r === 'down' ? C.watch : r === 'mixed' ? C.gold : C.ink2);

/** A line's figures in words: before, now, the change, and what a change must pass to count. */
function figures(l: ImprovedLine): { before: string; now: string; change: string; beyond: string } | undefined {
  if (l.before == null || l.now == null || l.change == null || l.beyond == null) return undefined;
  const sign = (v: number, unit: string, digits = 0) => { const a = digits ? r1(Math.abs(v)) : Math.round(Math.abs(v)); return a === 0 ? 'the same' : `${v > 0 ? '+' : '−'}${a}${unit}`; };
  switch (l.key) {
    case 'power': return { before: `${Math.round(l.before)} W`, now: `${Math.round(l.now)} W`, change: sign(l.change, ' W'), beyond: `${Math.max(1, Math.round(l.beyond))} W` };
    case 'cost': { const d = Math.round(Math.abs(l.change)); return { before: `${Math.round(l.before)} bpm`, now: `${Math.round(l.now)} bpm`, change: d === 0 ? 'the same' : `${d} ${l.change < 0 ? 'lower' : 'higher'}`, beyond: beats(Math.max(1, Math.round(l.beyond))) }; }
    case 'last': return { before: `${Math.round(l.before)}%`, now: `${Math.round(l.now)}%`, change: Math.round(Math.abs(l.change)) === 0 ? 'the same' : `${l.change > 0 ? '+' : '−'}${plural(Math.round(Math.abs(l.change)), 'point')}`, beyond: plural(Math.max(1, Math.round(l.beyond)), 'point') };
    case 'repeat': return { before: `${l.before.toFixed(2)}`, now: `${l.now.toFixed(2)}`, change: sign(l.change, '%', 1), beyond: `${r1(Math.max(1, l.beyond))}%` };
  }
}

/** What a line compares, in a sentence. */
function about(l: ImprovedLine): string {
  switch (l.key) {
    case 'power': return `The average of your ${IMPROVED.best} best rides at each length.`;
    case 'cost': return `Your heart rate at ${l.at ? `${l.at} W` : 'the same power'}, in steady riding.`;
    case 'last': return 'Your best 20 minutes after an hour’s worth of work, as a share of your best 20 minutes before it.';
    case 'repeat': return 'Watts for each heartbeat on the workouts and rides you have repeated.';
  }
}

/** What a line rests on, or what it still needs. */
function rests(l: ImprovedLine, comparable: boolean): string {
  if (!comparable) return 'Nothing before this period to compare with.';
  const few = l.reading === 'few';
  switch (l.key) {
    case 'power': return few ? `${plural(l.nNow, 'ride')} with power now and ${l.nBefore} before. ${IMPROVED.best} are needed in each, at the same length.` : `${plural(l.nNow, 'ride')} with power`;
    case 'cost': return few ? `${plural(l.nNow, 'steady effort')} now and ${l.nBefore} before. ${IMPROVED.minEfforts} are needed in each.` : `${plural(l.nNow, 'steady effort')} in ${plural(new Set(l.samplesNow.map((s) => s.id)).size, 'ride')}`;
    case 'last': return few ? `${plural(l.nNow, 'long ride')} now and ${l.nBefore} before. ${IMPROVED.minLong} are needed in each.` : plural(l.nNow, 'long ride');
    case 'repeat': return few ? `${plural(l.nNow, 'repeat')} this period. ${IMPROVED.minRepeats} are needed to judge.` : plural(l.nNow, 'repeat');
  }
}

/** The verdict, as a sentence or two made from the lines. */
function verdictWords(lines: ImprovedLine[]): string {
  const got: string[] = [], lost: string[] = [], held: string[] = [];
  for (const l of lines) {
    if (l.reading === 'few') continue;
    const f = figures(l);
    if (l.key === 'power') {
      const up = (l.lengths ?? []).filter((x) => x.reading === 'up').map((x) => lengthName(x.seconds, true)), down = (l.lengths ?? []).filter((x) => x.reading === 'down').map((x) => lengthName(x.seconds, true));
      if (up.length) got.push(`you hold more power for ${list(up)}`);
      if (down.length) lost.push(`you hold less power for ${list(down)}`);
      if (!up.length && !down.length) held.push('the power you can hold');
    } else if (l.key === 'cost') {
      const n = Math.round(Math.abs(l.change!)), hb = n === 1 ? 'heartbeat' : 'heartbeats';
      if (l.reading === 'up') got.push(`the same work costs you ${n} fewer ${hb}`); else if (l.reading === 'down') lost.push(`the same work costs you ${n} more ${hb}`); else held.push('what steady work costs you');
    } else if (l.key === 'last') {
      if (l.reading === 'up') got.push('you last better on long rides'); else if (l.reading === 'down') lost.push('you fade more on long rides'); else held.push('how you last on long rides');
    } else {
      if (l.reading === 'up') got.push(`your repeated rides give ${f!.change.replace('+', '')} more power for each heartbeat`); else if (l.reading === 'down') lost.push(`your repeated rides give ${f!.change.replace('−', '')} less power for each heartbeat`); else held.push('your repeated rides');
    }
  }
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const out: string[] = [];
  if (got.length) out.push(`${cap(list(got))}.`);
  if (lost.length) out.push(`${got.length ? 'But ' : ''}${got.length ? list(lost) : cap(list(lost))}.`);
  if (held.length) out.push(`${cap(list(held))} ${held.length === 1 ? 'is' : 'are'} unchanged.`);
  return out.join(' ');
}

export function ImprovedPage({ L }: { L: LabData }) {
  const links = useMemo(() => workoutLinks(L.data.planned), [L.data.planned]);
  // A period with nothing the same length before it (the whole history, or a year on eighteen months of record) is
  // judged in two halves, the later against the earlier, and says so (1 Dec 2026: it answered "not enough to say").
  const start = L.from < L.earliest ? L.earliest : L.from;
  const halved = periodBefore(L.from, L.to).to < L.earliest && dayN(start, L.to) + 1 >= 28;
  const from = halved ? addDays(start, Math.ceil((dayN(start, L.to) + 1) / 2)) : L.from;
  const R = useMemo(() => improved(L.rides, L.curves, links, from, L.to, L.earliest), [L.rides, L.curves, links, from, L.to, L.earliest]);
  const [ref, W] = useWidth<HTMLDivElement>(900);
  // The list with a chart beside it needs real width for five columns (30 Nov 2026: at 700 to 900 the names were
  // squeezed into a sliver). Below that it is the cards, except a phone on its side, whose short screen has its own closer-set list.
  const sideways = typeof window !== 'undefined' && window.innerHeight <= 540 && window.innerWidth >= 700;
  const wide = W >= 860 || (sideways && W >= 560);
  const asked = readQuery().get('ride');
  const [openKey, setOpen] = useState<LineKey | null>(asked ? 'repeat' : null);
  // The length the power line is showing (approved 1 Dec 2026): pressed in the line of lengths or read off the chart,
  // and the figures, the label, the chart's marker and its note all follow the one choice.
  const [len, setLen] = useState<number | null>(null);
  useEffect(() => setLen(null), [L.from, L.to]);
  const [repeats, setRepeats] = useState(!!asked);
  const repeatsRef = useRef<HTMLDivElement>(null);
  const showRepeats = () => { setRepeats(true); setTimeout(() => repeatsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  // Beside the list a chart is always showing: the line chosen, else the first that could be judged.
  const dflt = R.lines.find((l) => l.reading !== 'few') ?? R.lines[0];
  const open = R.lines.find((l) => l.key === openKey) ?? (wide ? dflt : undefined);
  const days = dayN(from, L.to) + 1;
  // With the year whenever a span leaves this year, so "Jan 17 to Nov 30" is never two different years unsaid.
  const dated = (d: string) => (R.before.from.slice(0, 4) === R.now.to.slice(0, 4) ? short(d) : fmtDate(d, { month: 'short', day: 'numeric', year: 'numeric' }));
  const span = (p: { from: string; to: string }) => `${dated(p.from)} to ${dated(p.to)}`;
  const whole = L.from <= L.earliest;
  const head = R.verdict === 'yes' ? 'Yes.' : R.verdict === 'no' ? 'No.' : R.verdict === 'part' ? 'In part.' : R.verdict === 'same' ? 'About the same.' : 'Not enough to say yet.';
  const headColor = R.verdict === 'yes' ? C.good : R.verdict === 'no' ? C.watch : R.verdict === 'part' ? C.gold : 'var(--ink)';
  const lead = R.verdict === 'few'
    ? (!R.comparable ? (whole ? 'This period is your whole history, so there is nothing before it to compare with. Choose a shorter period at the top: 3 months sets the last three against the three before.' : 'Your history does not reach back far enough to cover the same length of time before this period. Choose a shorter period.') : L.building ? 'Your rides are still being read.' : 'There are too few like-for-like efforts in the two periods to judge. Each line says what it needs.')
    : verdictWords(R.lines);

  const lenOf = (l: ImprovedLine) => (l.key === 'power' ? (l.lengths ?? []).filter((x) => x.reading !== 'few').find((x) => x.seconds === (len ?? l.at)) : undefined);
  /** The power line as its chosen length reads: that length's figures and its own label. */
  const shown = (l: ImprovedLine): ImprovedLine => { const x = lenOf(l); return x ? { ...l, at: x.seconds, before: x.before, now: x.now, change: x.change, beyond: x.beyond, reading: x.reading } : l; };
  const chip = (l0: ImprovedLine) => { const l = shown(l0); return <span class={`hv-chip ${l.reading}`}>{CHIP[l.reading]}</span>; };
  // The figure on the power line is one length's; its colour is that length's own reading. The chips beneath say
  // each length's change, which is what decides the label (30 Nov 2026: "−4 W, counts beyond 10 W" sat beside "Slipped").
  const shownTone = (l: ImprovedLine) => tone(shown(l).reading);
  const mini = (l: ImprovedLine) => l.key === 'power' && l.lengths?.some((x) => x.reading !== 'few') ? (
    <div class="hv-mini" role="group" aria-label="The length shown">{l.lengths.filter((x) => x.reading !== 'few').map((x) => <button key={x.seconds} type="button" class={x.seconds === (len ?? l.at) ? 'on' : ''} aria-pressed={x.seconds === (len ?? l.at)} onClick={() => { setLen(x.seconds); if (wide) setOpen('power'); }}>{lengthName(x.seconds)} <b style={x.reading === 'same' ? '' : `color:${onBand(tone(x.reading))}`}>{x.reading === 'same' ? 'same' : `${x.change! > 0 ? '+' : '−'}${Math.round(Math.abs(x.change!))} W`}</b></button>)}</div>
  ) : null;
  const detail = (l: ImprovedLine) => <Detail L={L} line={l} R={R} onRepeats={showRepeats} len={lenOf(l)?.seconds ?? null} onLen={setLen} />;
  const under = (l: ImprovedLine) => `${about(l).replace(/\.$/, '')} · ${rests(l, R.comparable)}`;

  const board = (
    <div class="hv-list" role="list">
      <div class="hv-row head" aria-hidden="true"><span /><b>Before</b><b>Now</b><b>Change</b><span /></div>
      {R.lines.map((l) => { const f = figures(shown(l)), on = open?.key === l.key, m = mini(l), x = lenOf(l); return (<>
        <button key={l.key} role="listitem" class={`hv-row${on ? ' on' : ''}${m ? ' has' : ''}`} aria-pressed={on} onClick={() => setOpen(l.key)}>
          <span class={`hv-n${f ? '' : ' all'}`}>{NAME[l.key]}{f ? <small>{under(l)}</small> : <><small>{about(l)}</small><em>{rests(l, R.comparable)}</em></>}</span>
          {f ? <><span class="hv-v"><b class="num">{f.before}</b></span><span class="hv-v"><b class="num">{f.now}</b></span><span class="hv-v"><b class="num" style={`color:${on ? onBand(shownTone(l)) : asText(shownTone(l))}`}>{f.change}</b><small>{x ? `${lengthName(x.seconds, true)} · ` : ''}counts beyond {f.beyond}</small></span></> : null}
          <span class="hv-c">{chip(l)}</span>
        </button>
        {m && <div key={`${l.key}-lengths`} class={`hv-under${on ? ' on' : ''}`}>{m}</div>}
      </>); })}
    </div>
  );
  const cards = (
    <div class="hv-cards">
      {R.lines.map((l) => { const f = figures(shown(l)), on = openKey === l.key; return (
        <div key={l.key} class={`hv-card${on ? ' on' : ''}`}>
          <div class="hv-top"><b>{NAME[l.key]}</b>{chip(l)}</div>
          <p class="hv-sub">{about(l)}</p>
          {f && <div class="hv-nums"><b class="num">{f.before}</b><i>→</i><b class="num">{f.now}</b><em style={`color:${asText(shownTone(l))}`}>{f.change}</em></div>}
          <p class="hv-cb">{f ? `counts beyond ${f.beyond} · ` : ''}{rests(l, R.comparable)}</p>
          {mini(l)}
          {on && <div class="hv-in">{detail(l)}</div>}
          <button class="hv-act" aria-expanded={on} onClick={() => setOpen(on ? null : l.key)}>{on ? 'Hide the chart' : l.key === 'repeat' ? `Show the ${plural(l.nNow, 'repeat')}` : 'Show the chart'}<span aria-hidden="true">{on ? '⌃' : '⌄'}</span></button>
        </div>); })}
    </div>
  );

  return (
    <div class="lc">
      <div class="lc-deep hv" ref={ref}>
        <p class="lc-ctx">{R.comparable ? <>{span(R.now)}, against {span(R.before)}{halved ? (L.from <= L.earliest ? ' · the later half of your history against the earlier half' : ' · the later half of this period against the earlier half: your history does not reach a full period further back') : L.period !== 'custom' && L.period !== 'all' && L.period !== 'plan' ? ` · ${PERIOD_LABEL[L.period]} against the ${PERIOD_LABEL[L.period]} before` : ` · ${plural(days, 'day')} against the ${days} before`}</> : <>{span(R.now)}</>}</p>
        <p class="lc-lead"><b style={`color:${headColor}`}>{head}</b> {lead}</p>
        <How>
          The period chosen at the top is set against the same length of time just before it, on four kinds of evidence. Each line gives the figure before, the figure now and the change, in its own unit.
          {' '}<b>“Counts beyond”</b> is the size a change must pass before it is called improved or slipped. It is worked from your own riding: how much your efforts of that kind vary from one to the next, and how many there are, so a difference that chance alone could produce is marked Held. It is never less than a power meter or a heart-rate sensor can tell apart ({Math.round(IMPROVED.floorPower * 1000) / 10}% of power, {IMPROVED.floorBeats} beat, {IMPROVED.floorPoints} point, {IMPROVED.floorRepeat}%).
          {' '}<b>Power you can hold</b> is the average of your {IMPROVED.best} best rides at each length; its spread is that of your {IMPROVED.spreadOf} best before. <b>What the same work costs</b> uses steady riding only, read from two minutes in, in the first hour and a half of a ride, with each effort set to the same power. <b>How you last</b> needs rides long enough to hold a 20-minute effort after an hour’s worth of work. <b>The same thing, done again</b> counts a workout your calendar ties to rides in both periods, and rides alike in place, length and effort; never rides matched by name.
          {' '}A line with too few efforts says so and is left out of the answer.
        </How>
        {wide ? <div class="hv-two"><div style="min-width:0">{board}</div>{open && <div class="hv-side"><div class="hv-hh"><b>{NAME[open.key]}</b>{chip(open)}</div>{detail(open)}</div>}</div> : cards}
      </div>
      {repeats && <div ref={repeatsRef} class="hv-repeats"><RepeatsPanel L={L} /></div>}
      {!repeats && <div class="lc-deep"><button class="lnk" onClick={showRepeats}>Every repeated workout and ride, and two efforts displayed over each other ›</button></div>}
      <Figures name={`Have I improved ${L.from} to ${L.to}`} head={['Evidence', `Before (${R.before.from} to ${R.before.to})`, `Now (${R.now.from} to ${R.now.to})`, 'Change', 'Counts beyond', 'Reading', 'Rests on']}
        rows={R.lines.flatMap((l) => { const f = figures(l); const row = [NAME[l.key], f?.before ?? '', f?.now ?? '', f?.change ?? '', f?.beyond ?? '', CHIP[l.reading], rests(l, R.comparable)];
          return l.key === 'power' ? [row, ...(l.lengths ?? []).map((x) => [`Power, ${lengthName(x.seconds, true)}`, x.before != null ? `${Math.round(x.before)} W` : '', x.now != null ? `${Math.round(x.now)} W` : '', x.change != null ? `${Math.round(x.change)} W` : '', x.beyond != null ? `${Math.max(1, Math.round(x.beyond))} W` : '', CHIP[x.reading], `${plural(x.nNow, 'ride')} now, ${x.nBefore} before`])] : [row]; })} />
      <div class="lc-up"><a class="lb-jump" href="#/insights/fitter">What does this mean? Am I getting fitter?</a></div>
    </div>
  );
}

/** One line's chart and reading: beside the list on a wide screen, inside its card on an upright phone. */
function Detail({ L, line: l, R, onRepeats, len, onLen }: { L: LabData; line: ImprovedLine; R: ReturnType<typeof improved>; onRepeats: () => void; len: number | null; onLen: (s: number) => void }) {
  const [at, setAt] = useState<number | null>(null);
  const [rides, setRides] = useState(false);
  useEffect(() => { setAt(null); setRides(false); }, [l.key, L.from, L.to]);
  const short_ = typeof window !== 'undefined' && window.innerHeight <= 540 && window.innerWidth >= 700;
  const H = short_ ? 122 : 230;
  const rideOf = (id: string) => L.rides.find((r) => r.id === id);
  const behind = l.rideIds.map(rideOf).filter(Boolean);
  const keys = <div class="hv-key"><span><i style={`background:${C.gold}`} />This period</span><span><i style={`background:${C.grey}`} />The period before</span></div>;
  const links = (
    <div class="hv-btns">
      {behind.length > 0 && <button class="btn sm quiet" aria-expanded={rides} onClick={() => setRides(!rides)}>{rides ? 'Hide' : 'Show'} the {plural(behind.length, 'ride')} behind this</button>}
      <button class="btn sm quiet" onClick={onRepeats}>Display two efforts over each other</button>
      {rides && <ul class="hv-rides">{behind.slice(0, 40).map((r) => <li key={r!.id}><a href={`#/rides/${r!.id}`}>{short(r!.date)} · {r!.name}</a></li>)}</ul>}
    </div>
  );
  if (l.key === 'power') {
    const ls = (l.lengths ?? []).filter((x) => x.reading !== 'few');
    if (!ls.length) return <><p class="lb-note" style="margin:0">{`A chart appears once ${IMPROVED.best} rides with power in each period reach the same length of effort.`}</p>{links}</>;
    const xs = ls.map((x) => x.seconds), pick = ls.find((x) => x.seconds === len) ?? ls.find((x) => x.seconds === l.at) ?? ls[ls.length - 1];
    const series: Series[] = [
      { name: 'Before', kind: 'line', pts: ls.map((x) => [x.seconds, x.before!]), color: C.grey, width: 1.8 }, { name: 'Before', kind: 'dots', pts: ls.map((x) => [x.seconds, x.before!]), color: C.grey },
      { name: 'Now', kind: 'line', pts: ls.map((x) => [x.seconds, x.now!]), color: C.gold, width: 2.4 }, { name: 'Now', kind: 'dots', pts: ls.map((x) => [x.seconds, x.now!]), color: C.gold },
    ];
    return (<>
      {keys}
      <Scope label="The power you can hold at each length, before and now" height={H} x0={Math.min(...xs) * 0.8} x1={Math.max(...xs) * 1.2} xLog xTicks={ls.map((x) => [x.seconds, lengthName(x.seconds)])} yUnit="W" series={series} snap={xs} at={pick.seconds} onAt={(v) => { if (v != null) onLen(v); }} />
      <div class="hv-read" aria-live="polite"><b>For {lengthName(pick.seconds, true)}: {Math.round(pick.now!)} W now, {Math.round(pick.before!)} W before.</b><span>{CHIP[pick.reading]}: a change counts beyond {Math.max(1, Math.round(pick.beyond!))} W. Drag or tap the chart to read another length.</span></div>
      {links}
    </>);
  }
  if (l.key === 'cost') {
    if (!l.samplesBefore.length && !l.samplesNow.length) return <><p class="lb-note" style="margin:0">No steady efforts with power and heart rate in these two periods yet.</p>{links}</>;
    const [lo, hi] = l.span ?? [0, 1], x0 = Math.floor((lo - 5) / 10) * 10, x1 = Math.ceil((hi + 5) / 10) * 10;
    const step = x1 - x0 > 160 ? 40 : 20, ticks: Array<[number, string]> = [];
    for (let v = Math.ceil(x0 / step) * step; v <= x1; v += step) ticks.push([v, `${v} W`]);
    const snap: number[] = []; for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) snap.push(v);
    const judged = l.before != null && l.now != null;
    const p = at != null && snap.includes(at) ? at : l.at ?? snap[0];
    const lineOf = (which: 'before' | 'now'): Array<[number, number]> => { const ws = (which === 'before' ? l.samplesBefore : l.samplesNow).map((s) => s.watts!); return ws.length ? [[Math.min(...ws), costAt(l, which, Math.min(...ws))!], [Math.max(...ws), costAt(l, which, Math.max(...ws))!]] : []; };
    const series: Series[] = [
      { name: 'Each steady effort before', kind: 'dots', pts: l.samplesBefore.map((s) => [s.watts!, s.hr!]), color: C.grey, opacity: 0.35, sizeAt: () => 2.6 },
      { name: 'Each steady effort now', kind: 'dots', pts: l.samplesNow.map((s) => [s.watts!, s.hr!]), color: C.gold, opacity: 0.4, sizeAt: () => 2.6 },
      ...(judged ? [{ name: 'Before', kind: 'line' as const, pts: lineOf('before'), color: C.grey, width: 1.8 }, { name: 'Now', kind: 'line' as const, pts: lineOf('now'), color: C.gold, width: 2.6 }] : []),
    ];
    const nb = Math.round(costAt(l, 'before', p) ?? 0), nn = Math.round(costAt(l, 'now', p) ?? 0);
    return (<>
      {keys}
      <p class="hv-keynote">Each dot is one steady effort, read from two minutes in.</p>
      <Scope label="Heart rate against power in steady riding, before and now" height={H} x0={x0} x1={x1} xTicks={ticks} yUnit="bpm" series={series} snap={judged ? snap : undefined} at={judged ? p : null} onAt={judged ? setAt : undefined} />
      {judged ? <div class="hv-read" aria-live="polite"><b>At {p} W: {plural(nn, 'beat')} now, {nb} before.</b><span>{plural(l.nNow, 'steady effort')} now, {l.nBefore} before. A change counts beyond {beats(Math.max(1, Math.round(l.beyond!)))}. Drag or tap the chart to read another power.</span></div>
        : <div class="hv-read"><b>{plural(l.nNow, 'steady effort')} now, {l.nBefore} before.</b><span>{IMPROVED.minEfforts} are needed in each period before the two are compared.</span></div>}
      {links}
    </>);
  }
  if (l.key === 'last') {
    const all = [...l.samplesBefore, ...l.samplesNow];
    if (!all.length) return <><p class="lb-note" style="margin:0">No rides in these two periods were long enough to hold a 20-minute effort after an hour’s worth of work.</p>{links}</>;
    const x = (d: string) => dayN(R.before.from, d), end = dayN(R.before.from, R.now.to), mid = dayN(R.before.from, R.now.from);
    const series: Series[] = [
      { name: 'Each long ride before', kind: 'dots', pts: l.samplesBefore.map((s) => [x(s.date), s.v]), color: C.grey }, { name: 'Each long ride now', kind: 'dots', pts: l.samplesNow.map((s) => [x(s.date), s.v]), color: C.gold },
      ...(l.before != null && l.now != null ? [{ name: 'Before', kind: 'line' as const, pts: [[0, l.before], [mid - 1, l.before]] as Array<[number, number]>, color: C.grey, width: 1.8 }, { name: 'Now', kind: 'line' as const, pts: [[mid, l.now], [end, l.now]] as Array<[number, number]>, color: C.gold, width: 2.6 }] : []),
    ];
    const f = figures(l);
    return (<>
      {keys}
      <p class="hv-keynote">Each dot is one long ride; the lines are the averages.</p>
      <Scope label="Late power as a share of early power on each long ride" height={H} x0={0} x1={end} xTicks={[[0, short(R.before.from)], [mid, short(R.now.from)], [end, short(R.now.to)]]} yUnit="%" series={series} rules={[{ x: mid, dash: '2 4' }]} />
      <div class="hv-read"><b>{f ? `${f.now} now, ${f.before} before.` : `${plural(l.nNow, 'long ride')} now, ${l.nBefore} before.`}</b><span>100% would be a best 20 minutes late in the ride equal to the best before it. {f ? `A change counts beyond ${f.beyond}.` : `${IMPROVED.minLong} are needed in each period.`}</span></div>
      {links}
    </>);
  }
  const groups = l.groups ?? [];
  const groupName = (g: (typeof groups)[number]['group']) => (g.kind === 'workout' ? findWorkout(L.data.mine, g.workoutId!)?.name ?? 'A workout from your calendar' : `${g.indoors ? 'Indoor' : 'Outdoor'} rides alike, ${short(g.rides[0].date)} to ${short(g.rides[g.rides.length - 1].date)}`);
  return (<>
    {groups.length === 0 ? <p class="lb-note" style="margin:0">Nothing was done in both periods: no workout your calendar ties to a ride in each, and no rides alike in place, length and effort.</p>
      : <ul class="hv-groups">{groups.map((g) => <li key={g.group.key}><span><b>{groupName(g.group)}</b><small>{plural(g.nNow, 'time')} now, {g.nBefore} before</small></span><em style={`color:${Math.abs(g.change) < IMPROVED.floorRepeat ? 'var(--ink-2)' : asText(g.change > 0 ? C.good : C.watch)}`}>{Math.abs(g.change) < 0.05 ? 'the same' : `${g.change > 0 ? '+' : '−'}${r1(Math.abs(g.change))}%`}</em></li>)}</ul>}
    <p class="hv-keynote">The change is in watts for each heartbeat: more is better.</p>
    <div class="hv-btns"><button class="btn sm quiet" onClick={onRepeats}>Every attempt, and two efforts displayed over each other</button></div>
  </>);
}
