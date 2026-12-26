import { shownLoad } from '../../player/shown';
import { RowLines } from '../RowLines';
import { fullNameTip } from '../glossary';
import { metricNames, midSentence } from '../../engine/metrics';
import { useEffect, useRef, useState } from 'preact/hooks';
import { How } from '../lab/Scope';
import type { AppData } from '../store';
import { findWorkout, sessionHref, setCurrentEquipment } from '../store';
import { judgedOn } from '../../engine/eventPriority';
import { builtAsAWords, priorityWords, willChangeWords } from '../../engine/priorityWords';
import { applyPlan, builtGoal, cancelPlan, changeSig, redatedName, freshData, AFTER_LABEL, getActivePlan, getPlans, giveName, lastDayOf, planIn, putPlan, rebuildPlan, rejectChanges, stayWords, renamePlan, replan, type ActivePlan, type PlanWeekSummary, plannedFitness } from '../planService';
import { changeKeys, type Change, type Replan } from '../../engine/adapt';
import { weekSummary, type Availability, type AwayRange, type Plan as GeneratedPlan, type PlannedSession } from '../../engine/planner';
import { contribution } from '../../engine/contribution';
import { restDaysIn } from '../../engine/planTrue';
import { reasonFor } from '../../engine/rideReason';
import { tooMuchWords } from '../../engine/planWords';
import { eventDateProblem } from '../../engine/goals';
import type { Goal } from '../../engine/goals';
import type { PlannedWorkout, Profile, Workout } from '../../engine/types';
import { addDays, today } from '../../engine/load';
import { fitnessFromRides, fitnessOn, fmtDate, weekStart } from '../derived';
import { PlanTimeline } from '../Glance';
import { FitnessChart } from '../FitnessChart';
import { projectFitness } from '../week';
import { StatusMark, StatusPill, statusOf } from '../StatusMark';
import { Empty, PageHead } from '../PageHead';
import { go, leaveFreely } from '../router';
import { toast } from '../Toast';
import { KIND_LABEL, KindDot, ReplanView, sayCanceled } from './Plan';
import { useRecommended } from '../useRecommended';
import { acceptRecommended } from '../judgeService';
import { AwayFields, GOAL_KIND_LABEL, GoalFields, WeekFields } from '../PlanForm';
import { NameSheet } from '../NameSheet';
import { ask, useUnsaved } from '../ask';

const statusOfPlan = (p: ActivePlan) => { const t = today(); return lastDayOf(p) < t ? 'finished' : p.start > t ? 'upcoming' : 'current'; };
const goalLine = (p: ActivePlan) => p.goal.kind === 'event' ? `${p.goal.name || 'Event'} on ${fmtDate(p.goal.date, { month: 'long', day: 'numeric' })}` : GOAL_KIND_LABEL[p.goal.kind];
const range = (r: AwayRange) => r.from === r.to ? fmtDate(r.from, { month: 'short', day: 'numeric' }) : `${fmtDate(r.from, { month: 'short', day: 'numeric' })} to ${fmtDate(r.to, { month: 'short', day: 'numeric' })}`;

/** One plan, opened: its shape, how fitness is tracking, every week's sessions, and the actions. */
export function PlanPage({ data, id, editing }: { data: AppData; id: string; editing: boolean }) {
  const [plan, setPlan] = useState<ActivePlan | null | undefined>(undefined);
  const [isActive, setIsActive] = useState(false);
  const [check, setCheck] = useState<Replan | null>(null);
  const { rec, checking: coachChecking } = useRecommended(data, check);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);

  async function load() {
    const plans = await getPlans();
    const p = plans.find((x) => x.id === id) ?? null;
    setPlan(p);
    const a = await getActivePlan();
    const act = !!p && a?.id === p.id;
    setIsActive(act);
    setCheck(act && p && p.start <= today() && data.rides.length ? await replan(data) : null);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id, data]);

  if (plan === undefined) return null;
  if (!plan) return <Empty title="That plan is not here." action={<a class="btn sm" href="#/plan">Your plans</a>}>It may have been canceled, or this device has not synced it yet.</Empty>;
  if (editing) return <EditPlan data={data} plan={plan} />;

  const sessions = data.planned.filter((p) => p.planId === plan.id).sort((a, b) => a.date.localeCompare(b.date));
  const weeks = weeksOf(plan, sessions, data.mine, data.profile);
  const status = statusOfPlan(plan);
  const series = fitnessFromRides(data.rides);
  const now = fitnessOn(series, today())?.ctl;
  // Restated in the family of metrics that leads; the plan itself keeps its own.
  const shown = planIn(plan);
  // Measured as the re-check measures it, so the page and the re-check speak of the same gap, and there is none on the day the plan is placed.
  const expected = plannedFitness(data, shown, today());
  // Carried forward over what is on the calendar now, the one way everywhere (week.ts projectFitness).
  const projection = series.length ? projectFitness(series[series.length - 1], data.planned, data.mine, plan.goalDate, data.profile) : [];

  const taperStart = judgedOn(builtGoal(plan), plan.weeks), atTaper = projection.find((f) => f.date === taperStart);

  async function rename(n: string) {
    await renamePlan(plan!.id, n);
    await load();
  }
  async function cancel() {
    const pending = sessions.filter((x) => x.date >= today() && x.status !== 'completed').length;
    if (!await ask(`Cancel “${plan!.name}”? ${pending} planned session${pending === 1 ? '' : 's'} from today onward will be removed from the calendar${sessions.some((x) => x.icuEventId && x.status !== 'completed') ? ', from Intervals.icu and from your devices' : ''}. Sessions already done, and anything you added by hand, are kept.`, { ok: 'Cancel the plan', cancel: 'Keep the plan' })) return;
    setBusy(true);
    try { sayCanceled(plan!.name, await cancelPlan(data, plan!.id)); go('plan'); } finally { setBusy(false); }
  }
  async function accept(changes: Change[]) {
    if (!check) return;
    setBusy(true);
    try {
      if (rec) await acceptRecommended(data, check, rec, changes, plan!);
      setCheck(await replan(await freshData(data)));
      toast({ ok: true, text: changes.length === 1 ? 'Change made on the calendar.' : `${changes.length} changes made on the calendar.` });
    } finally { setBusy(false); }
  }
  async function reject(changes: Change[]) {
    if (!check) return;
    await rejectChanges(changes, check);
    const gone = new Set(changes.map(changeSig));
    setCheck({ ...check, changes: check.changes.filter((c) => !gone.has(changeSig(c))) });
  }

  const thisWeek = weekStart(today());
  return (
    <div>
      <PageHead help="plan" back={{ label: 'Plans', href: '#/plan' }} eyebrow={`${status} · ${goalLine(plan)} · ${fmtDate(plan.start, { month: 'short', day: 'numeric' })} to ${fmtDate(plan.goalDate, { month: 'short', day: 'numeric', year: 'numeric' })}`} title={plan.name} />
      <div class="row wrap" style="gap:8px;margin-top:-4px">
        {status !== 'finished' && <a class="btn primary sm" href={`#/plan/${plan.id}/edit`}>Edit plan</a>}
        <button class="btn sm" onClick={() => setRenaming(true)}>Rename</button>
        <a class="btn sm" href={`#/print/${plan.id}`}>Print</a>
        {status !== 'finished' && <button class="btn danger sm" onClick={cancel} disabled={busy}>Cancel plan</button>}
      </div>

      {plan.goal.kind === 'event' && <p class="muted small" style="margin-top:12px">{eventWords(plan, sessions)}</p>}
      {plan.away && plan.away.length > 0 && (
        <p class="muted small" style="margin-top:12px">Away: {plan.away.map((r) => `${range(r)}${r.note ? ` (${r.note})` : ''}`).join('; ')}.</p>
      )}

      {isActive && check && coachChecking && <section class="panel small muted row" style="margin-top:14px;padding:12px 16px;gap:8px"><span class="spinner" aria-hidden="true" />Checking your plan…</section>}
      {isActive && check && !coachChecking && rec && rec.changes.length > 0 && (
        <section class="panel" style="margin-top:14px;padding:12px 16px">
          <div class="row between wrap" style="gap:8px">
            <span class="small"><b>{rec.changes.length === 1 ? '1 recommended change' : `${rec.changes.length} recommended changes`}</b> <span class="muted">to this plan.</span></span>
            <button class="btn sm" aria-expanded={showSuggestions} onClick={() => setShowSuggestions(!showSuggestions)}>{showSuggestions ? 'Hide' : 'Review'}</button>
          </div>
          {showSuggestions && <ReplanView check={check} rec={rec} onAccept={accept} onReject={reject} busy={busy} />}
        </section>
      )}

      {weeks.length > 0 && (
        <section class="section">
          <h2 style="margin-bottom:12px">Weekly {midSentence(metricNames().load)}</h2>
          <div class="panel">
            <PlanTimeline weeks={weeks.filter((w) => w.start <= plan.goalDate)} goalDate={plan.goalDate} event={plan.goal.kind === 'event' ? (plan.goal.name || 'Event') : undefined} bars />
            <How>{metricNames().load} planned for each week as it stands on your calendar now, colored by phase. Tap or hover over a week for its name and figure.</How>
          </div>
        </section>
      )}

      <section class="section">
        <h2 style="margin-bottom:12px">Fitness</h2>
        <div class="panel">
          <FitnessChart series={series} projection={projection} events={plan.goal.kind === 'event' ? [{ date: plan.goalDate, label: 'event' }] : []} />
          <How>The solid lines are your fitness and fatigue to today, each day’s {midSentence(metricNames().load)} averaged over about six weeks and over one. The dashed lines carry them forward over what is on your calendar, with every session done as written. Form is fitness minus fatigue. Hover or touch the chart to read any day.</How>
          {tooMuchWords(projection) && <p class="small" style="margin-top:6px">{tooMuchWords(projection)}</p>}
          <p class="faint small" style="margin-top:6px">
            {now != null && expected != null ? `Fitness today ${Math.round(now)}; the plan expected about ${Math.round(expected)} by now. ` : now != null ? `Fitness today ${Math.round(now)}. ` : ''}
            {projection.length ? `If you do every session on your calendar, it is expected to be about ${Math.round((atTaper ?? projection[projection.length - 1]).ctl)} ${atTaper ? builtGoal(plan).kind === 'event' && plan.builtFor === 'B' ? 'when the plan begins to ease' : 'when the taper starts' : 'at the end of the plan'}, ${fmtDate((atTaper ?? projection[projection.length - 1]).date, { month: 'short', day: 'numeric' })}.` : ''}
          </p>
        </div>
      </section>

      <section class="section">
        <h2>Week by week</h2>
        <div class="stack" style="margin-top:10px;gap:10px">
          {weeks.map((w) => {
            const ws = sessions.filter((s) => weekStart(s.date) === w.start);
            const away = (plan.away ?? []).some((r) => r.from <= addDays(w.start, 6) && r.to >= w.start);
            return (
              <details class="panel" key={w.start} open={w.start === thisWeek || w.start === addDays(thisWeek, 7)} style="padding:10px 14px">
                <summary class="row between" style="cursor:pointer;gap:8px">
                  <span class="small"><b>Week of {fmtDate(w.start, { month: 'short', day: 'numeric' })}</b> <span class="muted">· {w.label || w.phase}{away ? ' · away part of the week' : ''}</span></span>
                  <span class="faint small" style="flex:none;text-align:right"><RowLines title={fullNameTip('load')} groups={[`${ws.length} session${ws.length === 1 ? '' : 's'}`, `${metricNames().load} ${w.tss}`]} /></span>
                </summary>
                {w.summary && <p class="small muted" style="margin:8px 0 0">{w.summary.charAt(0).toUpperCase() + w.summary.slice(1)}</p>}
                <div class="stack" style="gap:6px;margin-top:10px">
                  {ws.length === 0 && !(plan.goal.kind === 'event' && weekStart(plan.goal.date) === w.start) && <span class="faint small">Nothing planned this week.</span>}
                  {ws.map((p) => {
                    const wk = findWorkout(data.mine, p.workoutId);
                    if (!wk) return null;
                    return (
                      <a class={`cal-item ${p.status}`} key={p.id} href={sessionHref(p, wk.id, 'calendar', p.date, data.rides)}>
                        <StatusMark status={statusOf(p.status)} />
                        <KindDot kind={wk.kind} big />
                        <div class="t"><b>{wk.name}</b><span>{fmtDate(p.date, { weekday: 'short', month: 'short', day: 'numeric' })} · {KIND_LABEL[wk.kind]}{p.reason ? ` · ${reasonFor(p, wk)}` : wk.purpose ? ` · ${wk.purpose}` : ''}</span></div>
                        <StatusPill status={statusOf(p.status)} />
                      </a>
                    );
                  })}
                  {plan.goal.kind === 'event' && weekStart(plan.goal.date) === w.start && <div class="cal-item" style="border-color:var(--today)"><div class="t"><b>{plan.goal.name || 'The event'}</b><span>{fmtDate(plan.goal.date, { weekday: 'short', month: 'short', day: 'numeric' })} · Event</span></div></div>}
                </div>
              </details>
            );
          })}
        </div>
      </section>
      {renaming && <NameSheet title="Rename the plan" label="Plan name" initial={plan.name} onSave={rename} onClose={() => setRenaming(false)} />}
    </div>
  );
}

/** What the event's priority did to this plan, from its own weeks; for a plan built before priorities counted, that it did nothing. */
function eventWords(plan: ActivePlan, after: PlannedWorkout[]): string {
  const goal = plan.goal, built = builtGoal(plan);
  if (goal.kind !== 'event' || built.kind !== 'event') return '';
  if (!plan.builtFor && goal.priority !== 'A') return builtAsAWords(goal.priority);
  return priorityWords({ priority: built.priority, date: goal.date, weeks: plan.weeks ?? [], from: plan.start, eventMinutes: plan.eventMinutes, ...(plan.easyAfter ? { after: after.filter((p) => p.date > goal.date).map((p) => ({ date: p.date, kind: 'any' })) } : {}) });
}

/** The plan's weeks with each week's load as it stands on the calendar now (moves and swaps included). */
function weeksOf(plan: ActivePlan, sessions: PlannedWorkout[], mine: Workout[], rider?: Profile | null): PlanWeekSummary[] {
  const load = new Map<string, number>();
  const label = new Map<string, string>();
  for (const s of sessions) {
    const ws = weekStart(s.date);
    const w = findWorkout(mine, s.workoutId);
    load.set(ws, (load.get(ws) ?? 0) + (w ? shownLoad(w, rider, s) : 0));
    if (s.note && !label.has(ws)) label.set(ws, s.note);
  }
  const stored = new Map((plan.weeks ?? []).map((w) => [weekStart(w.start), w]));
  const starts = [...new Set([...stored.keys(), ...load.keys()])].sort();
  return starts.map((ws) => {
    const st = stored.get(ws);
    const lab = st?.label || label.get(ws) || '';
    const phase = st?.phase ?? ((['recovery', 'taper', 'peak', 'build', 'base'] as const).find((ph) => lab.toLowerCase().startsWith(ph)) ?? (lab === AFTER_LABEL ? 'recovery' : 'base'));
    // The week's sentence is read from the calendar as it stands, so a plan placed before the sentences existed, and a week rearranged by hand, both read true.
    const inWeek = sessions.filter((s) => weekStart(s.date) === ws);
    const summary = inWeek.length ? calendarWeekSummary(inWeek, mine, ws, plan, plan.goal.kind === 'event' ? plan.goal : undefined) : st?.summary;
    return { start: ws, phase, label: lab, tss: Math.round(load.get(ws) ?? 0), summary };
  });
}

/**
 * Change a plan already on the calendar: the week, time away, dates and target.
 * Preview lists every session that would change; Save applies the ticked ones
 * and keeps the new settings (unticked ones are declined, so the daily re-check
 * does not bring them back). Only sessions still to come are touched.
 */
function EditPlan({ data, plan }: { data: AppData; plan: ActivePlan }) {
  const profile = data.profile!;
  const [goal, setGoal] = useState<Goal>(plan.goal);
  const [av, setAv] = useState<Availability>(plan.availability);
  const [masters, setMasters] = useState(plan.masters);
  const [away, setAway] = useState<AwayRange[]>(plan.away ?? []);
  const [endDate, setEndDate] = useState(plan.goalDate);
  const upcoming = plan.start > today();
  const [startDate, setStartDate] = useState(plan.start);
  const willChange = willChangeWords(goal, plan.goal.kind === 'event' ? plan.builtFor : goal.kind === 'event' ? goal.priority : undefined);
  const [preview, setPreview] = useState<{ plan: GeneratedPlan; changes: Change[]; stay: PlannedWorkout[] } | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusyDoing] = useState<false | 'save' | 'preview'>(false);
  const setBusy = (b: boolean, what: 'save' | 'preview' = 'save') => setBusyDoing(b ? what : false);

  const shown = JSON.stringify([goal, av, masters, away, endDate, startDate]);
  const opened = useRef(shown);
  useUnsaved(shown !== opened.current);

  // Any edit makes an earlier preview stale.
  useEffect(() => { setPreview(null); }, [goal, av, masters, away, endDate, startDate]);

  const mine = data.planned.filter((p) => !p.planId || p.planId === plan.id);

  async function build() {
    return rebuildPlan(data, plan, { goal, availability: av, masters, away, startDate, endDate });
  }

  const badDate = goal.kind === 'event' && (!goal.date || !!eventDateProblem(goal.date, today(), upcoming ? startDate : undefined));

  async function makePreview() {
    setBusy(true, 'preview');
    try {
      const { built, changes, stay } = await build();
      setPreview({ plan: built, changes, stay });
      setTicked(new Set(changes.filter((c) => !c.userEdited).map(sig)));
    } finally { setBusy(false); }
  }

  const sig = (c: Change) => changeSig(c);
  const garminCount = (changes: Change[]) => changes.filter((c) => mine.some((p) => p.date === c.date && p.icuEventId && p.status !== 'completed' && findWorkout(data.mine, p.workoutId)?.kind === c.kind)).length;
  const onGarmin = preview ? garminCount(preview.changes.filter((c) => ticked.has(sig(c)))) : 0;

  /** Save the settings and make the accepted changes; declined ones are turned down so the re-check does not bring them back. */
  async function apply(built: GeneratedPlan, accepted: Change[], declined: Change[], stay: PlannedWorkout[]) {
    // A name the app gave the plan has its dates in it: moved to other dates, it is given again (25 Dec 2026). A name the rider typed stays.
    const newName = redatedName(plan, goal, built.goalDate, upcoming ? built.weeks[0]?.sessions[0]?.date ?? startDate : undefined);
    await applyPlan(data, built, goal, av, masters, new Set(accepted.flatMap(changeKeys)), { planId: plan.id, away, saveFindings: true,
      // In the same step as the calendar. The settings are kept whatever was accepted, so tomorrow's re-check works from them.
      also: async (saved) => {
        await putPlan({ ...saved, goal, availability: av, masters, away, start: upcoming ? (built.weeks[0]?.sessions[0]?.date ?? startDate) : saved.start, goalDate: built.goalDate, projection: built.projection, requiredCtl: built.requiredCtl });
        if (declined.length) await rejectChanges(declined);
        if (newName) await giveName(plan.id, newName);
      } });
    setCurrentEquipment(av.equipment);   // the Library builds sessions for this equipment
    const sent = garminCount(accepted);
    toast({ ok: true, text: `${accepted.length ? `Plan saved; ${accepted.length} change${accepted.length === 1 ? '' : 's'} made on the calendar.` : 'Plan settings saved; the calendar is unchanged.'}${sent ? ` ${sent} changed session${sent === 1 ? ' was' : 's were'} already sent: send the week again from the calendar.` : ''}${stay.length ? ` ${stayWords(stay)}` : ''}` });
    leaveFreely();
    go(`plan/${plan.id}`);
  }

  /** Save straight away: the settings, and the changes the plan itself calls for. Sessions the rider added or changed by hand are left alone (the preview is where they can be ticked). */
  async function saveNow() {
    setBusy(true);
    try {
      const { built, changes, stay } = await build();
      await apply(built, changes.filter((c) => !c.userEdited), [], stay);
    } finally { setBusy(false); }
  }

  /** The rider's own sessions on days now set to rest, less those they have ticked to go. */
  const stillThere = () => preview!.stay.filter((p) => { const k = findWorkout(data.mine, p.workoutId)?.kind; return !preview!.changes.some((c) => ticked.has(sig(c)) && changeKeys(c).includes(`${p.date}|${k}`)); });

  async function save() {
    if (!preview) return;
    setBusy(true);
    try {
      await apply(preview.plan, preview.changes.filter((c) => ticked.has(sig(c))), preview.changes.filter((c) => !ticked.has(sig(c))), stillThere());
    } finally { setBusy(false); }
  }

  const sub = (t?: string) => (t ? <span class="faint small"> · {t}</span> : null);
  const line = (c: Change) => c.note === 'moved' ? <span>{c.after}{sub(c.afterSub)} <span class="faint">· moves here from {fmtDate(c.movedFrom!, { weekday: 'long' })}</span>{c.before !== c.after && <span class="faint"> (was {c.before})</span>}</span> : c.note === 'added' ? <span><span style="color:var(--good)">+</span> {c.after}{sub(c.afterSub)}</span> : c.note === 'removed' ? <span><span style="color:var(--bad)">−</span> {c.before}{sub(c.beforeSub)}</span> : <span>{c.before}{sub(c.beforeSub)} <span class="faint">→</span> {c.after}{sub(c.afterSub)}</span>;

  return (
    <div>
      <PageHead help="plan" back={{ label: plan.name, href: `#/plan/${plan.id}` }} eyebrow="Edit plan" title={plan.name} />
      <p class="muted small" style="margin-top:-4px">Change what you need, then Save. Only sessions still to come can change: done sessions stay, and anything you added or changed by hand is never replaced unasked. Preview first if you want to see and choose each calendar change before it is made.</p>

      <section class="section">
        <h2 style="margin-bottom:12px">Goal and dates</h2>
        <div class="panel"><div class="form">
          {upcoming && <div class="field"><label>Starts on</label><input type="date" value={startDate} min={today()} onInput={(e) => setStartDate((e.target as HTMLInputElement).value || startDate)} /></div>}
          <GoalFields goal={goal} setGoal={setGoal} profile={profile} equipment={av.equipment} fixedKind was={plan.goal.kind} starts={upcoming ? startDate : today()} endDate={endDate} setEndDate={setEndDate} />
          {willChange && <p class="goal-note" style="grid-column:1/-1">{willChange}</p>}
        </div></div>
      </section>

      <section class="section">
        <h2>Your week</h2>
        <div class="panel" style="margin-top:10px"><WeekFields av={av} setAv={setAv} masters={masters} setMasters={setMasters} profile={profile} /></div>
      </section>

      <section class="section">
        <h2>Time away</h2>
        <p class="faint small" style="margin:4px 0 10px">Nothing is planned on these days; a week mostly away is kept light.</p>
        <div class="panel"><AwayFields away={away} setAway={setAway} /></div>
      </section>

      <div class="row plan-edit-btns" style="margin-top:20px;gap:8px">
        {!preview && <button class="btn primary" style="flex:1" onClick={saveNow} disabled={!!busy || badDate || av.hours.reduce((s, h) => s + (h || 0), 0) < 2}>{busy === 'save' ? 'Saving…' : 'Save'}</button>}
        <button class="btn" style="flex:1" onClick={makePreview} disabled={!!busy || badDate || av.hours.reduce((s, h) => s + (h || 0), 0) < 2}>{busy === 'preview' ? 'Working…' : 'Preview changes'}</button>
        <a class="btn quiet" href={`#/plan/${plan.id}`}>Cancel</a>
      </div>

      {preview && (
        <section class="section" id="edit-preview">
          <h2>What would change</h2>
          <div class="panel" style="margin-top:10px">
            {preview.changes.length === 0 ? <p class="muted small" style="margin:0">No session changes. Saving keeps the new settings for future re-checks.</p> : (
              <div class="stack" style="gap:4px">
                {preview.changes.map((c) => {
                  const k = sig(c);
                  return (
                    <label class="small row" key={k} style="gap:8px;align-items:flex-start;cursor:pointer;padding:4px 0">
                      <input type="checkbox" checked={ticked.has(k)} onChange={() => setTicked((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; })} style="margin-top:3px" />
                      <span><span class="faint">{fmtDate(c.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span> · {line(c)}{c.userEdited && <span class="faint"> · {c.userAdded ? 'you added this' : 'you changed this'}</span>}</span>
                    </label>
                  );
                })}
                <div class="row" style="gap:8px;margin-top:6px">
                  <button class="btn sm quiet" onClick={() => setTicked(new Set(preview.changes.map(sig)))}>Tick all</button>
                  <button class="btn sm quiet" onClick={() => setTicked(new Set())}>Untick all</button>
                </div>
                <p class="faint small" style="margin-top:4px">Unticked changes are declined: the daily re-check will not suggest them again. Changes to sessions you added or changed yourself start unticked.</p>
              </div>
            )}
            {stillThere().length > 0 && <p class="msg small" style="margin-top:10px">{stayWords(stillThere())}</p>}
            {onGarmin > 0 && <p class="msg small" style="margin-top:10px">{onGarmin} session{onGarmin === 1 ? ' is' : 's are'} already sent and will be replaced; send the week again from the calendar afterward.</p>}
            <div class="row" style="gap:8px;margin-top:12px">
              <button class="btn primary" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : ticked.size ? `Save plan and make ${ticked.size} change${ticked.size === 1 ? '' : 's'}` : 'Save plan settings'}</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/** "3½ hours easy, a 3-hour long ride, two hard days (threshold), one strength session, mobility, two rest days." from what is on the calendar. */
function calendarWeekSummary(entries: PlannedWorkout[], mine: Workout[], ws: string, plan: Pick<ActivePlan, 'start' | 'goalDate' | 'away'>, event?: { date: string; name: string }): string {
  const items = entries.filter((p) => !event || p.date <= event.date || weekStart(event.date) !== ws).map((p) => ({ p, w: findWorkout(mine, p.workoutId) })).filter((x): x is { p: PlannedWorkout; w: Workout } => !!x.w);
  const rides = items.filter((x) => x.w.kind === 'ride');
  const minutesOf = (w: Workout) => contribution(w).minutes;
  // The long ride: the week's longest mostly-easy ride of an hour and a half or more, and a second of two hours or more.
  // Where the plan says which ride is the long one, that is the one; a ride near it in length is not (25 Dec 2026).
  const plans = rides.filter((x) => /^(The long ride|The second long day)/.test(x.p.reason ?? '') && !x.p.replacedAt);
  const easyShaped = rides.filter((x) => { const c = contribution(x.w); return c.minutes >= 90 && c.at.easy >= c.minutes * 0.55; }).sort((a, b) => minutesOf(b.w) - minutesOf(a.w));
  const longs = new Set((plans.length ? plans : easyShaped.filter((x, i) => i === 0 || minutesOf(x.w) >= 120).slice(0, 2)).map((x) => x.p.id));
  const HARD = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'];
  const sessions: PlannedSession[] = items.map(({ p, w }) => {
    const c = contribution(w);
    const type = w.kind !== 'ride' ? w.kind : longs.has(p.id) ? 'long' : w.family === 'test' ? 'test' : /openers/i.test(`${w.name} ${w.subtitle ?? ''}`) ? 'openers' : HARD.includes(w.family) ? w.family : w.family === 'recovery' ? 'recovery' : 'endurance';
    return { date: p.date, kind: w.kind, type: type as PlannedSession['type'], workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason: p.reason ?? '' };
  });
  const rest = restDaysIn(ws, sessions, { from: plan.start, event: event?.date ?? addDays(plan.goalDate, 1), away: plan.away });
  return weekSummary(0, sessions, rest, event && weekStart(event.date) === ws ? event.name || 'the event' : undefined).replace(/^Week 0: /, '');
}
