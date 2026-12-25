import { fullNameTip } from './glossary';
import { plural } from '../engine/plural';
import { metricNames, midSentence } from '../engine/metrics';
import { SOURCE_MARK } from '../engine/sourceMarks';
import { useEffect, useState } from 'preact/hooks';
import { useWidth } from './useWidth';
import type { SessionKind } from '../engine/types';
import { today } from '../engine/load';
import { fmtDate } from './derived';
import { planWeekLabels } from './axisLabels';
import { hoursLabel, type WeekSummary } from './week';
import { KIND_ICON } from './icons';

const KIND_VAR: Record<SessionKind, string> = { ride: 'var(--ride)', strength: 'var(--strength)', mobility: 'var(--mobility)', walk: 'var(--walk)', run: 'var(--run)', other: 'var(--z1)' };
const KIND_WORD: Record<SessionKind, string> = { ride: 'ride', strength: 'strength', mobility: 'mobility', walk: 'walk', run: 'run', other: 'other' };

/** Whether the window is at most `px` wide (the phone layout), kept up to date as it resizes. */
export function useNarrow(px: number): boolean {
  const q = `(max-width: ${px}px)`;
  const [n, setN] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(q), on = () => setN(m.matches);
    m.addEventListener('change', on); on();
    return () => m.removeEventListener('change', on);
  }, [q]);
  return n;
}

/** What was done in the week beside its plan, when anything was. */
const notPlanned = (w: WeekSummary): string => (w.doneTss > w.ofPlanTss ? ` · ${w.doneTss - w.ofPlanTss} more not planned` : '');

/**
 * The week at a glance: a cell per day with each session's kind icon (filled on
 * a tint when done, a dashed outline when planned, grey when missed), a tick
 * under a day that is all done, today outlined; under it the week's load done
 * against planned. A cell opens that day on the calendar.
 */
export function WeekStrip({ week }: { week: WeekSummary }) {
  const t = today();
  // How many icons fit in a day's box: four on a computer, two on a phone; beyond that the last place says +n.
  const small = useNarrow(420), fit = small ? 2 : 4;
  const pct = week.plannedTss ? Math.min(100, (week.ofPlanTss / week.plannedTss) * 100) : 0;
  return (
    <section class="weekstrip" aria-label="This week">
      <div class="ws-days">
        {week.days.map((d) => {
          const isToday = d.date === t, past = d.date < t;
          const label = `${fmtDate(d.date, { weekday: 'long', month: 'short', day: 'numeric' })}: ${d.sessions.length ? d.sessions.map((s) => `${s.name} (${s.status === 'unscheduled' ? 'done, unscheduled' : s.status === 'completed' ? 'done' : s.status})`).join(', ') : 'nothing planned'}`;
          return (
            <a key={d.date} class={`ws-day${isToday ? ' today' : ''}${past ? ' past' : ''}`} href={`#/calendar?d=${d.date}`} title={label} aria-label={label}>
              <span class="ws-dow">{fmtDate(d.date, { weekday: 'narrow' })}</span>
              <span class="ws-num">{Number(d.date.slice(8))}</span>
              <span class="ws-icons">
                {(d.sessions.length > fit ? d.sessions.slice(0, fit - 1) : d.sessions).map((s, i) => {
                  const state = s.status === 'completed' || s.status === 'unscheduled' ? 'done' : s.status === 'missed' ? 'missed' : 'planned';
                  const Ic = KIND_ICON[s.kind];
                  return <span key={i} class={`ws-ic ${state}`} style={`--c:${KIND_VAR[s.kind]}`} aria-hidden="true"><Ic size={small ? 13 : 16} /></span>;
                })}
                {d.sessions.length > fit && <span class="ws-more" aria-hidden="true">+{d.sessions.length - fit + 1}</span>}
                {d.sessions.length === 0 && <span class="ws-rest" />}
              </span>
              <span class="ws-mark">{d.sessions.some((s) => s.status === 'missed') ? '–' : d.sessions.length && d.sessions.every((s) => s.status === 'completed' || s.status === 'unscheduled') ? '✓' : ''}</span>
            </a>
          );
        })}
      </div>
      <div class="ws-load">
        <div class="ws-track" role="img" aria-label={`${week.ofPlanTss} of ${week.plannedTss} planned ${midSentence(metricNames().load)} done`}>
          <div class="ws-fill" style={`width:${pct}%`} />
        </div>
        {week.sessionsPlanned > 0
          ? <p class="small muted"><b class="num" style="color:var(--ink)">{week.ofPlanTss}</b> of {week.plannedTss} <span title={fullNameTip('load')}>{midSentence(metricNames().load)}</span> · {week.sessionsDone} of {week.sessionsPlanned} planned sessions done{week.sessionsShort ? `, ${week.sessionsShort} cut short` : ''} · {hoursLabel(week.ofPlanMinutes)} of {hoursLabel(week.plannedMinutes)}{notPlanned(week)}</p>
          : <p class="small muted">This week: <b class="num" style="color:var(--ink)">{week.doneTss}</b> <span title={fullNameTip('load')}>{midSentence(metricNames().load)}</span> in {hoursLabel(week.doneMinutes)}. Nothing planned yet.</p>}
      </div>
    </section>
  );
}

/** A small stacked bar of a week's load by kind: done solid, the rest of what was planned faint behind it. */
export function KindStack({ week, width = 140 }: { week: WeekSummary; width?: number }) {
  const kinds = (['ride', 'strength', 'walk', 'run', 'mobility', 'other'] as SessionKind[]).filter((k) => week.byKind[k].done || week.byKind[k].planned);
  const total = Math.max(1, kinds.reduce((a, k) => a + Math.max(week.byKind[k].done, week.byKind[k].planned), 0));
  let x = 0;
  const title = kinds.map((k) => `${KIND_WORD[k]}: ${Math.round(week.byKind[k].done)} done of ${Math.round(week.byKind[k].planned)} planned`).join(' · ');
  return (
    <svg width={width} height="10" viewBox={`0 0 ${width} 10`} role="img" aria-label={title || 'Nothing planned'} style="display:block;flex:0 0 auto">
      <title>{title || 'Nothing planned'}</title>
      <rect x="0" y="0" width={width} height="10" rx="3" fill="var(--bg-3)" />
      {kinds.map((k) => {
        const span = (Math.max(week.byKind[k].done, week.byKind[k].planned) / total) * width;
        const done = (week.byKind[k].done / total) * width;
        const g = <g key={k}><rect x={x} y="0" width={Math.max(0, span - 1)} height="10" fill={KIND_VAR[k]} fill-opacity="0.3" /><rect x={x} y="0" width={Math.max(0, Math.min(span, done) - 1)} height="10" fill={KIND_VAR[k]} /></g>;
        x += span;
        return g;
      })}
    </svg>
  );
}

/** The week header on the calendar: dates, hours and load done against planned, and the stacked bar. */
export function WeekBar({ week, children }: { week: WeekSummary; children?: preact.ComponentChildren }) {
  return (
    <div class="weekbar">
      <div class="wb-title">
        <h2>{fmtDate(week.start, { month: 'short', day: 'numeric' })} – {fmtDate(week.days[6].date, { month: 'short', day: 'numeric' })}</h2>
        <div class="wb-stats small muted">
          {week.plannedMinutes > 0 ? <span title="Hours done of hours planned"><b class="num">{hoursLabel(week.ofPlanMinutes)}</b> of {hoursLabel(week.plannedMinutes)}</span> : <span title="Hours done"><b class="num">{hoursLabel(week.doneMinutes)}</b></span>}
          {week.plannedTss > 0 ? <span title={`Done, of planned. ${fullNameTip('load')}`}><b class="num">{week.ofPlanTss}</b> of {week.plannedTss} {midSentence(metricNames().load)}{notPlanned(week)}</span> : <span title={fullNameTip('load')}><b class="num">{week.doneTss}</b> {midSentence(metricNames().load)}</span>}
          <KindStack week={week} width={120} />
        </div>
      </div>
      {children && <div class="wb-actions">{children}</div>}
    </div>
  );
}

/** A tiny trend line; the last point is dotted. */
/** `marks`: places (by index) where the reading's source changed (11 Dec 2026, Sources), drawn as a thin upright line. */
export function Sparkline({ values, color = 'var(--aqua)', width = 72, height = 22, label, marks }: { values: Array<number | null>; color?: string; width?: number; height?: number; label?: string; marks?: number[] }) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null && isFinite(p.v));
  if (pts.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
  const span = hi - lo || 1;
  const x = (i: number) => 2 + (i / Math.max(1, values.length - 1)) * (width - 4);
  const y = (v: number) => 2 + (1 - (v - lo) / span) * (height - 4);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label ?? 'trend'} style="display:block;overflow:visible">
      {(marks ?? []).map((i) => <line key={i} class="spark-mark" x1={x(i - 0.5)} x2={x(i - 0.5)} y1={0} y2={height} stroke={SOURCE_MARK.stroke} stroke-width={SOURCE_MARK.width} stroke-dasharray={SOURCE_MARK.dash} />)}
      <path d={d} fill="none" stroke={color} stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.4" fill={color} />
    </svg>
  );
}

export type Band = 'go' | 'ease' | 'easy' | 'rest';
export const BAND_COLOR: Record<Band, string> = { go: 'var(--good)', ease: 'var(--accent)', easy: 'var(--warn)', rest: 'var(--bad)' };
/** The arc uses the brighter zone yellow for "easy" so it reads as a colour, not a brown, in the light theme. */
const BAND_ARC: Record<Band, string> = { go: 'var(--good)', ease: 'var(--accent)', easy: 'var(--z4)', rest: 'var(--bad)' };
export const BAND_WORD: Record<Band, string> = { go: 'Ready', ease: 'Ease off a little', easy: 'Keep it easy', rest: 'Rest' };
const BAND_LINES: Record<Band, string[]> = { go: ['Ready'], ease: ['Ease off', 'a little'], easy: ['Keep it', 'easy'], rest: ['Rest'] };

/** The readiness score as the brand's dial: a 270° gauge open at the bottom, filled to the score in the band's colour. */
/**
 * `waiting`: the score rests on form alone because the morning's numbers have not arrived (or were
 * set aside). The dial goes grey and says Waiting, so it does not read as a real verdict. No `score`: too early to say, so the dial has no figure.
 */
export function ReadinessDial({ score: given, band, size = 156, waiting = false }: { score?: number; band: Band; size?: number; waiting?: boolean }) {
  const score = given ?? 0, early = given == null;
  const r = 40, cx = 50, cy = 50, sweep = 270, start = 135;   // degrees, measured clockwise from 3 o'clock
  const arc = (from: number, to: number) => {
    const a0 = (from * Math.PI) / 180, a1 = (to * Math.PI) / 180;
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const end = start + (sweep * Math.max(0, Math.min(100, score))) / 100;
  // The band word must fit inside the ring: anything longer than one short word goes on two lines.
  const lines = early ? ['Too early', 'to say'] : waiting ? ['Waiting'] : BAND_LINES[band];
  const arcColour = waiting ? 'var(--ink-3)' : BAND_ARC[band];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={early ? 'Readiness: too early to say' : waiting ? `Readiness ${score} of 100, from form alone: waiting for this morning's numbers` : `Readiness ${score} of 100: ${BAND_WORD[band]}`} style="display:block;flex:0 0 auto">
      <path d={arc(start, start + sweep)} fill="none" stroke="var(--bg-3)" stroke-width="9" stroke-linecap="round" />
      {score > 0 && <path d={arc(start, Math.max(start + 0.5, end))} fill="none" stroke={arcColour} stroke-width="9" stroke-linecap="round" class="dial-fill" opacity={waiting ? 0.35 : undefined} />}
      <text x="50" y={lines.length > 1 ? 50 : 53} text-anchor="middle" font-size="25" font-weight="700" fill={waiting ? 'var(--ink-3)' : 'var(--ink)'} style="letter-spacing:-0.02em;font-variant-numeric:tabular-nums">{early ? '–' : score}</text>
      <text x="50" y={lines.length > 1 ? 61 : 66} text-anchor="middle" font-size="6.4" font-weight="600" fill={waiting ? 'var(--ink-3)' : BAND_COLOR[band]} style="text-transform:uppercase;letter-spacing:.05em">
        {lines.map((l, i) => <tspan key={i} x="50" dy={i ? 7.4 : 0}>{l}</tspan>)}
      </text>
      <text x="50" y="92" text-anchor="middle" font-size="6" fill="var(--ink-3)">of 100</text>
    </svg>
  );
}

export type PlanPhaseKey = 'base' | 'build' | 'peak' | 'taper' | 'recovery';
export const PHASE_COLOR: Record<Exclude<PlanPhaseKey, 'recovery'>, string> = { base: 'var(--phase-base)', build: 'var(--accent)', peak: 'var(--today)', taper: 'var(--z1)' };
export const PHASE_WORD: Record<PlanPhaseKey, string> = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper', recovery: 'Recovery' };
interface TLWeek { start: string; phase: PlanPhaseKey; label?: string; tss: number }

/** A recovery week takes the colour of the block it sits in, drawn lower; the first block's colour if it opens the plan. */
function phaseColours(weeks: TLWeek[]): string[] {
  let prev: Exclude<PlanPhaseKey, 'recovery'> = 'base';
  const firstReal = weeks.find((w) => w.phase !== 'recovery');
  if (firstReal) prev = firstReal.phase as Exclude<PlanPhaseKey, 'recovery'>;
  return weeks.map((w) => { if (w.phase !== 'recovery') prev = w.phase; return PHASE_COLOR[prev]; });
}

/**
 * The plan's shape, one cell per week coloured by phase. `bars` draws each
 * week's planned load as a bar on a labelled axis (recovery weeks fall out of
 * it naturally); without it, a slim strip with recovery weeks at half height.
 * Today is marked, the event is flagged at the end, and hovering a week names it.
 */
export function PlanTimeline({ weeks, goalDate, event, bars = false, height }: { weeks: TLWeek[]; goalDate?: string; event?: string; bars?: boolean; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, Wm] = useWidth(480);
  if (!weeks.length) return null;
  const t = today();
  const colours = phaseColours(weeks);
  const W = Wm, H = height ?? (bars ? 150 : 36), padL = bars ? 36 : 0, padR = event ? 14 : 2, padT = bars ? 10 : 4, padB = bars ? 22 : 12;
  const n = weeks.length, cw = (W - padL - padR) / n, gap = Math.min(3, cw * 0.18);
  const maxT = Math.max(1, ...weeks.map((w) => w.tss));
  const step = niceStep(maxT / 3);
  const top = Math.ceil(maxT / step) * step;
  const y = (v: number) => padT + (1 - v / top) * (H - padT - padB);
  const todayIdx = weeks.findIndex((w, i) => t >= w.start && (i === n - 1 || t < weeks[i + 1].start));
  const phasesUsed = Array.from(new Set(weeks.map((w) => w.phase)));
  const h = hover;
  return (
    <div class="timeline" style="position:relative" ref={box}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style="display:block;width:100%" role="img" aria-label={`Plan of ${plural(n, 'week')}: ${phasesUsed.map((p) => PHASE_WORD[p]).join(', ')}`}
        onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; const i = Math.floor((px - padL) / cw); setHover(i >= 0 && i < n ? i : null); }}
        onMouseLeave={() => setHover(null)}>
        {bars && [0, step, 2 * step, 3 * step].filter((v) => v <= top).map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="var(--grid)" stroke-dasharray="2 4" /><text x={padL - 5} y={y(v) + 3} font-size="10" text-anchor="end" fill="var(--ink-3)">{v}</text></g>)}
        {bars && <text transform={`translate(9 ${(H - padB) / 2 + padT}) rotate(-90)`} fill="var(--ink-3)" font-size="10" text-anchor="middle"><title>{fullNameTip('load')}</title>planned {midSentence(metricNames().load)} a week</text>}
        {weeks.map((w, i) => {
          const x = padL + i * cw + gap / 2, cwid = cw - gap;
          if (bars) { const yy = y(w.tss); return <rect key={w.start} x={x} y={yy} width={cwid} height={Math.max(1, H - padB - yy)} rx="2" fill={colours[i]} fill-opacity={i < todayIdx ? 0.45 : h === i ? 1 : 0.85} />; }
          const full = H - padT - padB, hh = w.phase === 'recovery' ? full * 0.5 : full;
          return <rect key={w.start} x={x} y={padT + full - hh} width={cwid} height={hh} rx="2" fill={colours[i]} fill-opacity={i < todayIdx ? 0.45 : h === i ? 1 : 0.85} />;
        })}
        {todayIdx >= 0 && (() => { const x = padL + todayIdx * cw + cw / 2; return <g><line x1={x} x2={x} y1={padT - 2} y2={H - padB + 2} stroke="var(--ink)" stroke-width="1.5" /><text x={Math.max(14, Math.min(W - 14, x))} y={bars ? H - 6 : H - 3} font-size="10" text-anchor="middle" fill="var(--ink-2)">today</text></g>; })()}
        {event && <g><line x1={W - padR + 4} x2={W - padR + 4} y1={padT} y2={H - padB} stroke="var(--today)" stroke-width="1.5" /><path d={`M${W - padR + 4} ${padT}l8 3.5l-8 3.5z`} fill="var(--today)" /></g>}
        {bars && planWeekLabels(weeks.map((w) => new Date(w.start + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), { x0: padL, colW: cw, max: W }, todayIdx).map((l) => <text key={`x${l.i}`} x={l.x} y={H - 6} font-size="10" text-anchor={l.anchor} fill="var(--ink-3)">{l.text}</text>)}
      </svg>
      <div class="row wrap faint small" style="gap:4px 14px;margin-top:4px">
        {phasesUsed.filter((p) => p !== 'recovery').map((p) => <span key={p}><span class="sw-dot" style={`background:${PHASE_COLOR[p as Exclude<PlanPhaseKey, 'recovery'>]}`} /> {PHASE_WORD[p]}</span>)}
        {phasesUsed.includes('recovery') && <span>{bars ? 'Lower weeks are recovery weeks' : 'Short cells are recovery weeks'}</span>}
        {event && <span><span class="sw-dot" style="background:var(--today)" /> {event}{goalDate ? `, ${fmtDate(goalDate, { month: 'short', day: 'numeric' })}` : ''}</span>}
      </div>
      {h != null && (
        <div class="panel small" style="position:absolute;top:0;right:0;padding:6px 10px;pointer-events:none;max-width:75%">
          <b>Week of {fmtDate(weeks[h].start, { month: 'short', day: 'numeric' })}</b> · {weeks[h].label || PHASE_WORD[weeks[h].phase]} · {metricNames().load} planned: {weeks[h].tss}
        </div>
      )}
    </div>
  );
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
}
