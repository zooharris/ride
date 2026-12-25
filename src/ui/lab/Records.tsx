/**
 * Records, as a scoreboard (approved by Todd from the mockups, 29 Nov 2026, night). Each row sets the rider's record
 * beside their best in the period chosen at the top, with how close the two are. Four groups: power, rides, weeks and
 * months, heart rate. Choosing a row shows how that one record has moved, week by week or month by month: beside the
 * scoreboard where there is room (a Mac, an iPad, a phone on its side), in its place on an upright phone, where a
 * line says which group and record it is. Nothing here needs a switch or a month chosen first.
 */
import { hoursFull } from '../../engine/sixty';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays } from '../../engine/load';
import { PERIOD_LABEL, PERIOD_SPAN } from '../../engine/lab';
import { FAST_RIDE_M, GROUP_NAME, TOP_SPEED_SECONDS, boardRow, lineHistory, recordLines, type BoardRow, type RecordGroup, type RecordLine, type RecordUnit } from '../../engine/recordBoard';
import { weekStart } from '../derived';
import { useWidth } from '../useWidth';
import { fitAxisLabels } from '../axisLabels';
import { Figures } from './Scope';
import { C } from './look';
import type { LabData } from './useLab';
import { monthYear } from '../derived';
import { dayN, leftOutWords, plural, short } from './util';
import { asText, onBand } from '../textColor';

const GROUPS: RecordGroup[] = ['power', 'rides', 'weeks', 'heart'];
const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
const hmm = (sec: number) => hoursFull(sec / 3600);

/** A record's value in the rider's units: the figure, and its unit apart so it can be set smaller. */
export function recordValue(v: number, unit: RecordUnit, imperial: boolean): [string, string] {
  switch (unit) {
    case 'W': return [String(Math.round(v)), 'W'];
    case 'distance': return [(imperial ? v / 1609.344 : v / 1000).toFixed(1), imperial ? 'mi' : 'km'];
    case 'time': return [hmm(v), ''];
    case 'climb': return [thousands(imperial ? v * 3.28084 : v), imperial ? 'ft' : 'm'];
    case 'speed': return [(imperial ? v * 2.236936 : v * 3.6).toFixed(1), imperial ? 'mph' : 'km/h'];
    case 'load': return [String(Math.round(v)), 'load'];
    case 'kJ': return [thousands(v), 'kJ'];
    case 'bpm': return [String(Math.round(v)), 'bpm'];
    case 'days': return [String(Math.round(v)), v === 1 ? 'day' : 'days'];
  }
}
const words = (v: number, unit: RecordUnit, imperial: boolean) => recordValue(v, unit, imperial).filter(Boolean).join(' ');
/** A date said shortly, with its year when that is not this year. */
const when = (d: string, t: string) => (d.slice(0, 4) === t.slice(0, 4) ? short(d) : `${short(d)}, '${d.slice(2, 4)}`);
const inPeriod = (L: LabData) => (L.period === 'custom' ? 'These dates' : L.period === 'plan' ? 'This plan' : L.period === 'all' ? 'All time' : `Last ${PERIOD_LABEL[L.period].replace('months', 'mo').replace('weeks', 'wk').replace('year', 'yr')}`);
const periodWords = (L: LabData) => (L.period === 'custom' ? 'these dates' : L.period === 'plan' ? 'this plan' : L.period === 'all' ? 'all your history' : `these ${PERIOD_SPAN[L.period]}`);
const title = (l: RecordLine) => (l.group === 'power' ? `Best ${l.label.replace(' min', ' minutes').replace(' s', ' seconds')} of power` : l.group === 'heart' && l.key !== 'hmax' ? `Highest heart rate held for ${l.label.replace(' min', l.label === '1 min' ? ' minute' : ' minutes')}` : `${l.label}${l.sub ? `, ${l.sub}` : ''}`);
const crumb = (l: RecordLine) => (l.group === 'power' ? `Best ${l.label}` : l.group === 'heart' && l.key !== 'hmax' ? `Held for ${l.label}` : `${l.label}${l.sub ? `, ${l.sub.split(',')[0]}` : ''}`);

export function RecordsPage({ L }: { L: LabData }) {
  const lines = useMemo(() => recordLines(L.rides, L.curves, (d) => weekStart(d)), [L.rides, L.curves]);
  const have = GROUPS.filter((g) => lines.some((l) => l.group === g));
  const [groupPick, setGroup] = useState<RecordGroup | null>(null);
  const group = groupPick && have.includes(groupPick) ? groupPick : have[0];
  const rows = useMemo(() => lines.filter((l) => l.group === group).map((l) => boardRow(l, L.from, L.to, L.earliest)), [lines, group, L.from, L.to, L.earliest]);
  const [ref, W] = useWidth<HTMLDivElement>(900);
  const wide = W >= 540;
  const [openKey, setOpen] = useState<string | null>(null);
  useEffect(() => { setOpen(null); }, [group]);
  // Beside the scoreboard a history is always showing: the row chosen, else the newest record of the group.
  const dflt = [...rows].sort((a, b) => (a.record.date < b.record.date ? 1 : -1))[0];
  const open = rows.find((r) => r.line.key === openKey) ?? (wide ? dflt : undefined);
  const [how, setHow] = useState(false);
  const news = rows.filter((r) => r.isNew), whole = L.from <= L.earliest;
  const all = useMemo(() => lines.map((l) => boardRow(l, L.from, L.to, L.earliest)), [lines, L.from, L.to, L.earliest]);

  if (!have.length) return <div class="lc"><div class="lc-deep"><p class="lc-lead">No records yet.</p><p class="lb-note" style="margin:0">{L.building ? 'Your rides are still being read. ' : ''}Records appear once you have rides: your longest, your fastest, your biggest weeks, and your best power and heart rate where your rides have them.</p></div></div>;

  const name = (r: BoardRow) => (r.line.group === 'power' ? r.line.label : `${r.line.label.toLowerCase()}${r.line.sub ? ` (${r.line.sub.split(',')[0]})` : ''}`);
  const board = (
    <div class="rk" role="table" aria-label={`${GROUP_NAME[group]} records`}>
      <div class="rk-row head" role="row"><span /><b>Your record</b><b>{inPeriod(L)}</b><b>How close</b></div>
      {rows.map((r) => { const [rv, ru] = recordValue(r.record.value, r.line.unit, L.imperial), p = r.period ? recordValue(r.period.value, r.line.unit, L.imperial) : undefined;
        const top = !!r.period && r.period.value >= r.record.value, set = top && r.record.date >= L.from, fill = r.share != null ? Math.max(4, Math.min(100, (r.share - 0.7) / 0.3 * 100)) : 0;
        return (
          <button key={r.line.key} role="row" class={`rk-row${open?.line.key === r.line.key ? ' on' : ''}`} aria-pressed={open?.line.key === r.line.key} onClick={() => setOpen(r.line.key)}>
            <span class="rk-n">{r.line.label}{r.line.sub && <small>{r.line.sub}</small>}</span>
            <span class="rk-v"><b class="num">{rv}{ru && <em> {ru}</em>}</b><small>{when(r.record.date, L.t)}</small></span>
            <span class="rk-v">{p ? <><b class="num">{p[0]}{p[1] && <em> {p[1]}</em>}</b><small>{when(r.period!.date, L.t)}</small></> : <><b>–</b><small>none</small></>}</span>
            <span class="rk-gap"><i><u style={`width:${fill}%;background:${set ? C.gold : C.grey}`} /></i><small style={set ? `color:${open?.line.key === r.line.key ? onBand(C.gold) : asText(C.gold)};font-weight:650` : ''}>{!r.period ? 'nothing in the period' : set ? 'a record' : top ? 'matches it' : `${Math.max(1, Math.round((1 - r.share!) * 100))}% under`}{!wide && <span aria-hidden="true"> ›</span>}</small></span>
          </button>); })}
    </div>
  );
  const rules = group === 'rides' ? <>Distance, climbing and speed count outdoor rides only. Fastest ride is the average speed of a whole ride of {L.imperial ? '20 miles' : `${Math.round(FAST_RIDE_M / 1000)} km`} or more. Top speed leaves out GPS jumps: it is the fastest you held for {TOP_SPEED_SECONDS} seconds, read from the recordings kept on this device. Indoor top speed is your trainer's figure, listed apart.</>
    : group === 'weeks' ? <>A week runs from its first day as your calendar shows it. Distance and climbing count outdoor rides only; riding time and load count every ride.</>
    : group === 'heart' ? <>The highest heart rate you held for each length of time, and the highest you reached, from rides whose recordings have been read.</>
    : <>Your best average power for each length of effort, from every ride with a power meter. {leftOutWords(L.curves)}</>;

  return (
    <div class="lc">
      <div class="lc-deep rkp" ref={ref}>
        <p class="lc-ctx">Records · your best set beside your best in {periodWords(L)}</p>
        <p class="lc-lead">{whole ? <>Your {GROUP_NAME[group].toLowerCase()} records across all your history.</>
          : news.length ? <>You set <b style={`color:${C.gold}`}>{plural(news.length, 'new best')}</b> in {periodWords(L)}: {news.map(name).join(', ')}.</>
          : <>No new {group === 'power' ? 'power ' : group === 'heart' ? 'heart-rate ' : ''}bests in {periodWords(L)}: these records were all set before it.</>}</p>
        <div class="rk-groups" role="radiogroup" aria-label="Which records">{have.map((g) => <button key={g} role="radio" aria-checked={g === group} class={g === group ? 'on' : ''} onClick={() => setGroup(g)}>{GROUP_NAME[g]}</button>)}</div>
        {wide ? <div class="rk-two"><div style="min-width:0">{board}<p class="lb-note rk-rules" style="margin:8px 4px 0">{rules} Choose a row to see how it has moved.</p></div>{open && <History L={L} row={open} />}</div>
          : open ? <>
            <p class="rk-crumb"><button class="lnk" onClick={() => setOpen(null)}>‹ All {GROUP_NAME[group].toLowerCase()} records</button><span> · {GROUP_NAME[group]} › <b>{crumb(open.line)}</b></span></p>
            <History L={L} row={open} />
          </> : <>{board}<p class="lb-note" style="margin:8px 4px 0">{rules} Tap a row to see how it has moved.</p></>}
        <div><button class="lnk" aria-expanded={how} onClick={() => setHow(!how)}>How to read this {how ? '‹' : '›'}</button>
          {how && <p class="lb-note" style="margin:6px 0 0">Each row is one record. "Your record" is the best you have ever done and when. "{inPeriod(L)}" is your best in the period chosen at the top of the page. {rules} "How close" sets the two side by side: the bar is full, and gold, when your best in the period is your record. Choosing a row shows the best of each week (for a short period) or month (for a long one), gold where it was a record when you set it, with your record as a dotted line. Touch the chart to read a week or month and open the ride.</p>}</div>
      </div>
      <Figures name={`Records ${L.from} to ${L.to}`} head={['Group', 'Record', 'Best ever', 'Set on', `Best ${L.from} to ${L.to}`, 'On']} rows={all.map((r) => [GROUP_NAME[r.line.group], `${r.line.label}${r.line.sub ? `, ${r.line.sub}` : ''}`, words(r.record.value, r.line.unit, L.imperial), r.record.date, r.period ? words(r.period.value, r.line.unit, L.imperial) : '', r.period?.date ?? ''])} />
      <div class="lc-up"><a class="lb-jump" href="#/insights/profile">What does this mean? What am I good at, and what holds me back?</a></div>
    </div>
  );
}

/** How one record has moved: the best of each week or month of the period, gold where it was a record when set. */
function History({ L, row }: { L: LabData; row: BoardRow }) {
  const line = row.line;
  const first = line.points[0]?.date ?? L.t, from = L.from < first ? first : L.from;
  // Weeks for a short period, months for a long one; a line made of months is never cut into weeks.
  const monthly = line.key.startsWith('m'), byWeek = !monthly && dayN(from, L.to) <= 100;
  const keyOf = useMemo(() => (byWeek ? (d: string) => weekStart(d) : (d: string) => d.slice(0, 7)), [byWeek]);
  const spans = useMemo(() => {
    const out: string[] = [];
    if (byWeek) for (let d = weekStart(from); d <= L.to; d = addDays(d, 7)) out.push(d);
    else { let y = +from.slice(0, 4), m = +from.slice(5, 7); for (let k = 0; k < 600; k++) { const id = `${y}-${String(m).padStart(2, '0')}`; if (id > L.to.slice(0, 7)) break; out.push(id); m += 1; if (m > 12) { m = 1; y += 1; } } }
    return out.length ? out : [keyOf(L.to)];
  }, [byWeek, from, L.to, keyOf]);
  const by = useMemo(() => lineHistory(line, keyOf), [line, keyOf]);
  const [ref, W] = useWidth<HTMLDivElement>(420);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { setPick(null); }, [line.key, L.from, L.to]);
  const vals = spans.map((k) => by.get(k)), have = vals.filter(Boolean) as NonNullable<typeof vals[number]>[];
  const newest = [...spans].reverse().find((k) => by.get(k));
  const sel = pick && spans.includes(pick) ? pick : newest ?? spans[spans.length - 1], b = by.get(sel);
  const each = byWeek ? 'week' : 'month';
  const spanName = (k: string) => (byWeek ? `The week of ${short(k)}` : new Date(`${k}-15T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
  const rec = row.record.value;
  const short_ = typeof window !== 'undefined' && window.innerHeight <= 540 && window.innerWidth >= 700;
  const H = short_ ? 128 : Math.max(170, Math.min(260, W * 0.55)), padL = 44, padR = 12, padT = 20, padB = 24;
  const top = Math.max(1, ...have.map((x) => x.best)), near = rec <= top * 1.25, hi = (near ? Math.max(top, rec) : top) * 1.02, lo = Math.min(hi, ...have.map((x) => x.best)) * 0.97;
  const X = (k: number) => padL + (spans.length > 1 ? k / (spans.length - 1) : 0.5) * (W - padL - padR), Y = (v: number) => padT + (hi - v) / (hi - lo || 1) * (H - padT - padB);
  const at = (e: PointerEvent | MouseEvent) => { const box = (e.currentTarget as SVGElement).getBoundingClientRect(); const px = (e.clientX - box.left) / box.width * W; return spans[Math.max(0, Math.min(spans.length - 1, Math.round((px - padL) / (W - padL - padR) * (spans.length - 1))))]; };
  const tick = Math.max(1, Math.ceil(spans.length / Math.max(2, Math.floor((W - padL - padR) / 58))));
  const ticks = [0, 0.5, 1].map((f) => lo + (hi - lo) * (0.08 + f * 0.84));
  const [rv, ru] = recordValue(rec, line.unit, L.imperial);
  const pts = vals.map((x, k) => (x ? `${X(k).toFixed(1)},${Y(x.best).toFixed(1)}` : '')).filter(Boolean).join(' ');
  const isRec = !!b && (b.record || b.date === row.record.date);
  return (
    <div class="rk-hist">
      <div class="rk-hh"><b>{title(line)}</b><span>record <b style={`color:${asText(C.gold)}`} class="num">{rv}{ru ? ` ${ru}` : ''}</b> · {when(row.record.date, L.t)}</span></div>
      {have.length === 0 ? <p class="lb-note" style="margin:0">Nothing for this record in {periodWords(L)}. A longer period at the top shows more.</p> : <>
        <div ref={ref} class="sc">
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title(line)}: the best of each ${each}`} style="touch-action:pan-y;cursor:pointer"
            onPointerDown={(e) => setPick(at(e))} onPointerMove={(e) => { if (e.pointerType !== 'mouse' || e.buttons) setPick(at(e)); }} onClick={(e) => setPick(at(e))}>
            {ticks.map((v, i) => <g key={i}><line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--lc-edge)" /><text class="sc-num" x={padL - 6} y={Y(v) + 4} text-anchor="end">{recordValue(v, line.unit, L.imperial)[0]}</text></g>)}
            {near && <><line x1={padL} x2={W - padR} y1={Y(rec)} y2={Y(rec)} stroke={C.white} stroke-dasharray="1 4" /><text class="sc-num sc-halo" x={padL + 4} y={Y(rec) - 5} style="fill:var(--ink);font-weight:600">your record</text></>}
            <line class="sc-cross" x1={X(spans.indexOf(sel))} x2={X(spans.indexOf(sel))} y1={padT - 8} y2={H - padB} />
            <polyline points={pts} fill="none" stroke={C.grey} stroke-width="1.6" />
            {vals.map((x, k) => x && <circle key={k} cx={X(k)} cy={Y(x.best)} r={x.record || x.date === row.record.date ? 5 : spans.length > 40 ? 2.2 : 3.2} fill={x.record || x.date === row.record.date ? C.gold : C.grey} />)}
            {b && <circle cx={X(spans.indexOf(sel))} cy={Y(b.best)} r="8" fill="none" stroke={C.white} stroke-width="2" />}
            {/* The dates beneath, each held inside the chart and none over another (axisLabels.ts, 10 Dec 2026). */}
            {fitAxisLabels(spans.flatMap((m, k) => (k % tick === 0 ? [{ x: X(k), text: byWeek ? short(m) : (spans.length > 14 ? monthYear(`${m}-15`) : new Date(`${m}-15T00:00:00`).toLocaleDateString(undefined, { month: 'short' })), anchor: k === 0 ? 'start' as const : 'middle' as const }] : [])), { min: 0, max: W, charW: 6.4 })
              .map((l) => <text key={`x${l.i}`} class="sc-num" x={l.x} y={H - 6} text-anchor={l.anchor}>{l.text}</text>)}
          </svg>
        </div>
        <div class="rk-read" aria-live="polite">
          <div><small>{spanName(sel)}</small><span><b class="num">{b ? words(b.best, line.unit, L.imperial) : '–'}</b>{b ? <em style={isRec ? `color:${asText(C.gold)};font-weight:650` : ''}> {isRec ? (b.date === row.record.date ? 'your record' : 'a record then') : b.best >= rec ? 'matches your record' : `${Math.max(1, Math.round((1 - b.best / rec) * 100))}% under your record`}</em> : <em> nothing that {each}</em>}</span></div>
          {b?.id && <a class="lnk" href={`#/rides/${b.id}`}>Open the ride ›</a>}
        </div>
        <p class="lb-note rk-rules" style="margin:0">The best of each {each}; gold is a record when it was set. Drag or tap the chart to read a {each}. The period at the top sets how far back it goes.</p>
      </>}
    </div>
  );
}
