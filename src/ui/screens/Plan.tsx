import { figuresLine, shown, shownPlan } from '../../player/shown';
import { plural } from '../../engine/plural';
import { oneLoadName } from '../activityNumbers';
import { fullNameTip } from '../glossary';
import { metricNames, midSentence } from '../../engine/metrics';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { How } from '../lab/Scope';
import type { DayLine } from '../../engine/review';
import { toast } from '../Toast';
import { useBests } from '../bests';
import { useRecommended } from '../useRecommended';
import { acceptRecommended } from '../judgeService';
import type { AppData } from '../store';
import { allWorkouts, findWorkout, setCurrentEquipment, subscribe } from '../store';

import { assess, LIMITER_LABEL, type Assessment } from '../../engine/assessment';
import { changedSince, findingsOf, limiterChanged, pastTense, type Finding, type PlanFindings } from '../../engine/findings';
import { applyPlan, buildPlan, cancelPlan, changeSig, datedPlanName, defaultPlanName, ensureFindings, type Recommended, freshData, getActivePlan, getPlans, lastDayOf, markChecked, planIn, planScale, overlapping, rejectChanges, renamePlan, replan, type ActivePlan } from '../planService';
import { changeKey, type Change, type Replan } from '../../engine/adapt';
import type { Availability, Plan as GeneratedPlan } from '../../engine/planner';
import { judgedOn } from '../../engine/eventPriority';
import { eventDateProblem, usualKm, type Goal } from '../../engine/goals';
import { hoursText } from '../../engine/goals';
import { addDays, today } from '../../engine/load';
import { tooMuchWords, weeksWords } from '../../engine/planWords';
import { clock } from '../../engine/workout';
import { getSetting, setSetting } from '../../data/db';
import { fmtDate } from '../derived';
import { WorkoutProfile } from '../Profile';
import { go } from '../router';
import { FAMILY_LABEL } from '../../library/workouts';
import type { Fitness, SessionKind, Workout, Profile } from '../../engine/types';
import { KIND_ICON } from '../icons';
import { formBands, LineChart } from '../LineChart';
import { PageHead } from '../PageHead';
import { PlanTimeline } from '../Glance';
import { AwayFields, GoalFields, weeksWrong, DAY_SHAPE, hoursOn, inStep, onRideDays, startingWeek, WeekFields } from '../PlanForm';
import type { AwayRange } from '../../engine/planner';
import { NameSheet } from '../NameSheet';
import { ask } from '../ask';


interface Saved { goal: Goal; availability: Availability; masters: boolean; /** Built and not yet on the calendar: when. Coming back to it, the form is as the rider left it. */ draft?: string }

/**
 * The starting week, shaped like a typical one (longer weekend days, short weekday sessions, Friday off) and sized to
 * the hours the rider gave in setup (13 Nov 2026), in quarter hours; 9 hours when there is no figure.
 */
export function weekShape(hours: number | undefined): number[] {
  const shape = DAY_SHAPE;
  const k = (hours && hours > 0 ? hours : 9) / 9;
  const week = shape.map((h) => Math.round(h * k * 4) / 4), total = Math.round(9 * k * 4) / 4;
  // The days are rounded one by one, which gave 8 hours in setup a week of 8½ (25 Dec 2026): the quarter hours over or
  // short are taken from, or given to, the days that the rounding moved most.
  for (let off = Math.round((week.reduce((a, b) => a + b, 0) - total) * 4); off !== 0; off -= Math.sign(off)) {
    const s = Math.sign(off), day = [0, 1, 2, 3, 4, 5, 6].filter((d) => shape[d] && week[d] - s * 0.25 > 0).sort((a, b) => s * ((week[b] - shape[b] * k) - (week[a] - shape[a] * k)))[0];
    week[day] -= s * 0.25;
  }
  return week;
}

const usualHours = (p: Profile) => (p.hoursPerWeek > 0 ? p.hoursPerWeek : 9);
/** The week a new plan's form opens with: the last plan's, or a typical one, on the days in Settings. A week still being worked on is left as it is, unless the days in Settings have changed since. */
export function openingWeek(p: Profile, saved?: Saved | null): Availability {
  const days = p.rideDays ?? [];
  if (!saved?.availability?.equipment) return startingWeek(p, days.length ? hoursOn(days, usualHours(p)) : weekShape(p.hoursPerWeek));
  const week = inStep(saved.availability, p);
  return saved.draft && saved.draft > (p.changed?.rideDays ?? '') ? week : inStep(onRideDays(week, days, usualHours(p)), p);
}

const DEFAULT_GOAL: Goal = { kind: 'event', date: addDays(today(), 84), name: '', eventType: 'century', distanceKm: usualKm('century'), priority: 'A' };

export function Plan({ data }: { data: AppData }) {
  const profile = data.profile!;
  const [goal, setGoal] = useState<Goal>(DEFAULT_GOAL);
  const [av, setAv] = useState<Availability>(() => openingWeek(profile));
  const [masters, setMasters] = useState(profile.masters);
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [openWeek, setOpenWeek] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const bests = useBests(data);
  const [active, setActive] = useState<ActivePlan | null>(null);
  const [plans, setPlans] = useState<ActivePlan[]>([]);
  const [check, setCheck] = useState<Replan | null>(null);
  const { rec, checking: coachChecking } = useRecommended(data, check);
  const [name, setName] = useState('');
  // Until the rider types a name, each build fills one in that says what and when.
  const [nameTouched, setNameTouched] = useState(false);
  const [startDate, setStartDate] = useState(today());
  const [away, setAway] = useState<AwayRange[]>([]);
  // With a plan under way the form for a new one stays folded away until asked for.
  const [showForm, setShowForm] = useState(false);
  const [renaming, setRenaming] = useState<ActivePlan | null>(null);
  // The plans and the one in force, read together, so the list and the plan in force never disagree; the latest read
  // wins. Read again whenever the store changes (15 Dec 2026): a plan that arrives from the rider's other devices while
  // this page is open (after a restore, say) is listed at once, not on the next visit.
  const reads = useRef(0);
  const refreshPlans = async () => {
    const n = ++reads.current;
    const ps = await getPlans();
    const a = await getActivePlan(ps);
    if (n !== reads.current) return;
    setPlans(ps); setActive(a);
  };

  useEffect(() => {
    getSetting<Saved | null>('planRequest', null).then((s) => { if (s && s.availability.equipment) { setGoal(s.goal); setAv(openingWeek(profile, s)); setMasters(s.masters); } });
    void refreshPlans();
    return subscribe(() => { void refreshPlans(); });
  }, []);

  const assessment = useMemo(() => assess({ today: today(), profile, rides: data.rides, wellness: data.wellness, planned: data.planned, ...bests }), [data.rides, data.wellness, data.planned, bests, profile]);
  // B4 (22 Nov 2026): the plan that covers today, and the findings it was built on (worked out once for an older plan).
  const covering = active && active.start <= today() && active.goalDate >= today() ? active : null;
  const [savedFindings, setSavedFindings] = useState<PlanFindings | undefined>(undefined);
  useEffect(() => {
    if (!covering) { setSavedFindings(undefined); return; }
    let alive = true;
    void ensureFindings(data, covering).then((p) => { if (alive) setSavedFindings(p.findings); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covering?.id, covering?.findings?.date, covering?.appliedAt]);

  async function build() {
    const p = await buildPlan(data, goal, av, masters, startDate, undefined, away);
    setPlan(p);
    if (!nameTouched) {
      const from = p.weeks[0]?.sessions[0]?.date ?? p.weeks[0]?.start ?? startDate;
      setName(datedPlanName(goal, from, p.goalDate));
    }
    setOpenWeek(1);
    setSetting('planRequest', { goal, availability: av, masters, draft: new Date().toISOString() } as Saved);
    setCurrentEquipment(av.equipment);
    // The result opens at its first line, the verdict: #plan-result keeps clear of the pinned header (global.css).
    setTimeout(() => document.getElementById('plan-result')?.scrollIntoView({ block: 'start' }), 50);
  }

  // As it is read here: the Ramp Test as this rider would ride it. What goes on the calendar is `plan` itself.
  const seen = plan && shownPlan(plan, profile, av.outdoor);
  const planStart = plan ? (plan.weeks[0]?.sessions[0]?.date ?? plan.weeks[0]?.start) : startDate;
  const clash = plan ? overlapping(plans, planStart, lastDayOf({ goalDate: plan.goalDate, ...(plan.after ? { easyAfter: true as const } : {}) })) : undefined;
  async function apply() {
    if (!plan || clash) return;
    setBusy(true);
    try {
      await applyPlan(data, plan, goal, av, masters, undefined, { name: name.trim() || defaultPlanName(goal), away, saveFindings: true, also: () => setSetting('planRequest', { goal, availability: av, masters } as Saved) });
      go('calendar');
    } finally { setBusy(false); }
  }

  async function recheck() {
    setBusy(true);
    try { setCheck(await replan(data)); await markChecked(); } finally { setBusy(false); }
  }

  async function rename(p: ActivePlan, n: string) {
    await renamePlan(p.id, n);
    await refreshPlans();
  }

  async function cancel(p: ActivePlan) {
    const pending = data.planned.filter((x) => x.date >= today() && x.status !== 'completed' && x.planId === p.id).length;
    if (!await ask(`Cancel “${p.name}”? ${pending} planned session${pending === 1 ? '' : 's'} from today onward will be removed from the calendar${data.planned.some((x) => x.planId === p.id && x.icuEventId && x.status !== 'completed') ? ', from Intervals.icu and from your devices' : ''}. Sessions already done, and anything you added by hand, are kept.`, { ok: 'Cancel the plan', cancel: 'Keep the plan' })) return;
    setBusy(true);
    try { sayCanceled(p.name, await cancelPlan(data, p.id)); setCheck(null); await refreshPlans(); } finally { setBusy(false); }
  }

  async function acceptChanges(changes: Change[]) {
    if (!check || !active) return;
    setBusy(true);
    try {
      if (rec) await acceptRecommended(data, check, rec, changes, active);
      setCheck(await replan(await freshData(data)));
    } finally { setBusy(false); }
  }
  async function rejectSuggested(changes: Change[]) {
    if (!check) return;
    await rejectChanges(changes, check);
    const gone = new Set(changes.map(changeSig));
    setCheck({ ...check, changes: check.changes.filter((c) => !gone.has(changeSig(c))) });
  }

  async function resetForm() {
    if (!await ask('Reset the goal and your week to what was last saved?', { ok: 'Reset', cancel: 'Keep editing' })) return;
    const saved = await getSetting<Saved | null>('planRequest', null);
    if (saved && saved.availability.equipment) { setGoal(saved.goal); setAv(openingWeek(profile, saved)); setMasters(saved.masters); }
    else { setGoal(DEFAULT_GOAL); setAv(openingWeek(profile)); setMasters(profile.masters); }
    setPlan(null);
  }
  const totalHours = av.hours.reduce((s, h) => s + (h || 0), 0);

  return (
    <div>
      <PageHead eyebrow={data.rides.length ? `Fitness today ${assessment.fitness.ctl.toFixed(0)}` : 'No training on record yet'} title="Plan my training" help="plan" />

      {plans.length > 0 && (
        <section style="margin-bottom:22px">
          <h2 style="margin-bottom:8px">Your plans</h2>
          <div class="stack">
            {plans.map((p) => {
              const t = today();
              const status = lastDayOf(p) < t ? 'finished' : p.start > t ? 'upcoming' : 'current';
              const isActive = active?.id === p.id;
              return (
                <div class={`panel${isActive ? ' accent' : ''}`} key={p.id}>
                  <div class="row between wrap" style="gap:8px">
                    <div>
                      <a class="plain-link" href={`#/plan/${p.id}`}><b>{p.name}</b></a> <span class="faint small">· {status}</span>
                      <div class="muted small">{p.goal.kind === 'event' ? `${p.goal.name || 'Event'} on ${fmtDate(p.goal.date, { month: 'long', day: 'numeric' })} · ` : `${GOAL_LABEL[p.goal.kind]} · `}{fmtDate(p.start, { month: 'short', day: 'numeric' })} to {fmtDate(p.goalDate, { month: 'short', day: 'numeric', year: 'numeric' })}{p.requiredCtl ? ` · goal needs fitness ${planIn(p).requiredCtl}` : ''}</div>
                    </div>
                    <div class="row wrap" style="gap:6px">
                      {isActive && status === 'current' && <button class="btn sm" onClick={recheck} disabled={busy}>{busy ? 'Checking…' : 'Check the plan'}</button>}
                      <a class="btn sm" href={`#/plan/${p.id}`}>Open</a>
                      <button class="btn sm" onClick={() => setRenaming(p)} disabled={busy}>Rename</button>
                      <a class="btn sm" href={`#/print/${p.id}`}>Print</a>
                      {status !== 'finished' && <button class="btn danger sm" onClick={() => cancel(p)} disabled={busy}>Cancel plan</button>}
                    </div>
                  </div>
                  {p.weeks && p.weeks.length > 0 && <div style="margin-top:12px"><PlanTimeline weeks={p.weeks.map((w) => ({ ...w, tss: Math.round(w.tss * planScale(p)) }))} goalDate={p.goalDate} event={p.goal.kind === 'event' ? (p.goal.name || 'Event') : undefined} /></div>}
                  {isActive && check && coachChecking && <div class="small muted row" style="gap:8px;margin-top:12px"><span class="spinner" aria-hidden="true" />Checking your plan…</div>}
                  {isActive && check && !coachChecking && rec && (rec.changes.length > 0 ? <ReplanView check={check} rec={rec} onAccept={acceptChanges} onReject={rejectSuggested} busy={busy} rider={profile} /> : <div class="muted small" style="margin-top:12px">No changes recommended: the plan on the calendar still fits.</div>)}
                </div>
              );
            })}
          </div>
          <p class="faint small" style="margin-top:8px">Plans follow one another and never overlap. The daily re-check works on the plan that covers today; an upcoming plan is re-checked once it starts.</p>
        </section>
      )}

      <DataSay assessment={assessment} covering={covering} saved={savedFindings} />

      {active && !showForm && !plan && (
        <div class="row" style="margin-top:20px">
          <button class="btn" onClick={() => setShowForm(true)}>Build a new plan</button>
        </div>
      )}

      {(!active || showForm || plan) && <>
      <section class="section">
        <h2 style="margin-bottom:12px">{plans.length ? 'New plan' : 'Goal'}</h2>
        <div class="panel"><div class="form">
          <div class="field"><label>Plan name</label><input value={name} placeholder={defaultPlanName(goal)} onInput={(e) => { setName((e.target as HTMLInputElement).value); setNameTouched(true); }} /></div>
          <div class="field"><label>Starts on</label><input type="date" value={startDate} min={today()} onInput={(e) => setStartDate((e.target as HTMLInputElement).value || today())} /></div>
          <GoalFields goal={goal} setGoal={(g) => { if (g.kind !== goal.kind && !nameTouched) setName(''); setGoal(g); }} profile={profile} equipment={av.equipment} starts={startDate} />
        </div></div>
      </section>

      <section class="section">
        <h2>Your week</h2>
        <p class="faint small" style="margin:4px 0 10px">For each day: how much time you have, where you can ride, and whether the day is already spoken for. Leave the commitment on "App decides" unless a day really is fixed (a class, a friend you lift with, a day you always rest): the app chooses ride, strength, walk, run, mobility or rest for every other day, within what you let it schedule. {totalHours ? `${hoursText(totalHours)} a week in total.` : ''}</p>
        <div class="panel">
        <WeekFields av={av} setAv={setAv} masters={masters} setMasters={setMasters} profile={profile} />
        </div>
      </section>

      <section class="section">
        <h2>Time away</h2>
        <p class="faint small" style="margin:4px 0 10px">Travel or a busy stretch you already know about. Nothing is planned on those days; a week mostly away is kept light. You can add or change these later from the plan's page.</p>
        <div class="panel"><AwayFields away={away} setAway={setAway} /></div>
      </section>

      <div class="row" style="margin-top:20px;gap:8px">
        <button class="btn primary" style="flex:1" onClick={build} disabled={totalHours < 2 || startDate < today() || weeksWrong(goal) || (goal.kind === 'event' && (!goal.date || !!eventDateProblem(goal.date, today(), startDate)))}>Build the plan</button>
        <button class="btn quiet" onClick={resetForm}>Reset</button>
      </div>

      {plan && (
        <div id="plan-result">
          <section class="section">
            <div class="panel" style={`border-color:${verdictColor(plan.verdict)}`}>
              <b style={`color:${verdictColor(plan.verdict)}`}>{plan.priority === 'C' ? 'Ridden as training' : verdictLabel(plan.verdict)}</b>
              <p style="margin-top:6px;font-size:14px;line-height:1.55">{plan.advice}</p>
              <p class="muted small" style="margin-top:8px">{plan.demand.why}</p>
            </div>
          </section>

          <section class="section">
            <h2 style="margin-bottom:12px">Fitness projection</h2>
            <div class="panel">
              <Projection now={assessment.fitness.ctl} series={plan.projection} required={plan.requiredCtl} taperStart={judgedOn(goal, plan.weeks)} eases={plan.priority === 'B'} goalDate={plan.goalDate} />
            </div>
          </section>

          <section class="section">
            <h2 style="margin-bottom:12px">Weekly {midSentence(metricNames().load)}</h2>
            <div class="panel">
              <PlanTimeline weeks={seen!.weeks} goalDate={plan.goalDate} event={goal.kind === 'event' ? (goal.name || 'Event') : undefined} bars />
              <p class="faint small" style="margin-top:6px">{weeksWords(seen!.weeks)} Tap or hover over a week for its name and figure.</p>
            </div>
          </section>

          <section class="section">
            <h2>Why it looks like this</h2>
            <ul class="muted small" style="margin:8px 0 0;padding-left:18px;line-height:1.55">
              {[...(plan.priorityWords ? [plan.priorityWords] : []), ...plan.decisions].map((d, i) => <li key={i} style="margin-bottom:6px">{d}</li>)}
            </ul>
          </section>

          <section class="section">
            <h2>Weeks</h2>
            <div class="stack" style="margin-top:8px">
              {seen!.weeks.map((w) => (
                <div class="panel" key={w.index} style="padding:10px 12px">
                  <button class="row between plan-week" style="width:100%;background:none;border:0;padding:0;cursor:pointer;text-align:left" onClick={() => setOpenWeek(openWeek === w.index ? null : w.index)}>
                    <div>
                      <b>{w.label}</b> <span class="faint small">· {fmtDate(w.start, { month: 'short', day: 'numeric' })}</span>
                      <div class="faint small">{w.summary ? w.summary.replace(/^Week \d+: /, '').replace(/^./, (c) => c.toUpperCase()) : <>{plural(w.sessions.filter((s) => s.kind === 'ride').length, 'ride')}, {w.sessions.filter((s) => s.kind === 'strength').length} strength{w.sessions.some((s) => s.kind === 'walk') ? `, ${w.sessions.filter((s) => s.kind === 'walk').length} walk${w.sessions.filter((s) => s.kind === 'walk').length > 1 ? 's' : ''}` : ''} · {w.hours} h · <span title={fullNameTip('load')}>{metricNames().load} {w.tss}</span></>}</div>
                    </div>
                    <div class="row" style="gap:4px">
                      {w.sessions.map((s, k) => s.kind === 'ride' ? <div key={k} style="width:30px"><WorkoutProfile blocks={s.workout.blocks} height={16} ratio={1.9} /></div> : <KindDot key={k} kind={s.kind} />)}
                    </div>
                  </button>
                  {openWeek === w.index && (
                    <div style="margin-top:10px">
                      <p class="faint small" style="margin-bottom:8px">{w.note}</p>
                      <div class="stack">
                        {[...w.sessions, ...(w === seen!.weeks[seen!.weeks.length - 1] ? seen!.after ?? [] : [])].map((s) => (
                          <div class="cal-item" key={s.date + s.kind + s.workout.id} style="cursor:default">
                            {s.kind === 'ride' ? <WorkoutProfile blocks={s.workout.blocks} height={28} ratio={2.2} /> : <KindDot kind={s.kind} big />}
                            <div class="t">
                              <b>{s.workout.name} <span class="faint" style="font-weight:400">· {fmtDate(s.date, { weekday: 'short', day: 'numeric' })}</span></b>
                              <span title={s.kind === 'ride' ? fullNameTip('load') : undefined}>{clock(s.seconds)} · {s.workout.test === 'ramp' && !shown(s.workout, profile).load ? '' : `${s.kind === 'ride' ? metricNames().load : oneLoadName()} ${s.tss} · `}{s.kind === 'ride' ? FAMILY_LABEL[s.workout.family] : KIND_LABEL[s.kind]}</span>
                              <div class="muted small" style="margin-top:4px;white-space:normal;line-height:1.4">{s.reason}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {clash && <p class="msg err" style="margin-top:16px">This plan would run {fmtDate(planStart, { month: 'short', day: 'numeric' })} to {fmtDate(plan.goalDate, { month: 'short', day: 'numeric' })}, which overlaps “{clash.name}” ({fmtDate(clash.start, { month: 'short', day: 'numeric' })} to {fmtDate(clash.goalDate, { month: 'short', day: 'numeric' })}). Plans cannot overlap: start this one after {fmtDate(clash.goalDate, { month: 'short', day: 'numeric' })}, shorten it, or cancel “{clash.name}” above.</p>}
          <p class="small" style="margin:20px 0 0"><b>{name.trim() || defaultPlanName(goal)}</b></p>
          <div class="row" style="margin-top:8px;gap:8px">
            <button class="btn primary" style="flex:1" onClick={apply} disabled={busy || !!clash}>{busy ? 'Placing…' : 'Put it on the calendar'}</button>
            <button class="btn quiet" onClick={() => { setPlan(null); setName(''); setNameTouched(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Discard</button>
          </div>
          <p class="faint small" style="margin-top:10px">Sessions this plan places go on the calendar from {fmtDate(planStart, { month: 'short', day: 'numeric' })}; anything you added by hand stays. The plan is re-checked as rides and wellness arrive.</p>
        </div>
      )}
      </>}

      {renaming && <NameSheet title="Rename the plan" label="Plan name" initial={renaming.name} onSave={(n) => rename(renaming, n)} onClose={() => setRenaming(null)} />}
    </div>
  );
}

function Projection({ now, series, required, taperStart, eases, goalDate }: { now: number; series: Fitness[]; required: number; taperStart?: string; /** The start is a B event's easing, not a taper. */ eases?: boolean; goalDate: string }) {
  if (series.length < 2) return null;
  const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const ti = taperStart ? series.findIndex((f) => f.date === taperStart) : -1;
  const markers = [];
  if (ti > 0) markers.push({ index: ti, label: eases ? 'easing starts' : 'taper starts' });
  const last = series[series.length - 1];
  return (
    <div>
      <How>
        What your fitness, fatigue and form would do if every session in this plan is done as written, day by day from today to the goal.
        Fitness is the same number as on the Today page: a 42-day weighted average of daily load. Fatigue is the 7-day average; form is fitness minus fatigue. Fitness only rises while fatigue sits above it, so form is negative through a build (the shaded "building" band) and comes back up in recovery weeks and the taper; above zero is where you want to be on an event day, not every day.
        {required > 0 && ' The dashed line is the fitness the goal asks for.'}
      </How>
      <LineChart
        series={[
          { name: 'fitness', color: 'var(--info)', values: series.map((f) => Math.round(f.ctl)), width: 2.2, explain: `42-day weighted average of daily ${midSentence(metricNames().load)}` },
          { name: 'fatigue', color: 'var(--fat)', values: series.map((f) => Math.round(f.atl)), width: 1.3, explain: `7-day weighted average of daily ${midSentence(metricNames().load)}` },
          { name: 'form', color: 'var(--ink-3)', values: series.map((f) => Math.round(f.tsb)), dash: '2 3', width: 1.2, explain: 'fitness minus fatigue; positive means fresh' },
        ]}
        xLabels={series.map((f) => f.date)}
        xTick={(d, i) => (i === 0 || i === series.length - 1 || (i % 14 === 0 && i < series.length - 7)) ? fmt(d) : null}
        yTitle={`${midSentence(metricNames().load)} points`}
        refLines={required > 0 ? [{ value: required, label: `goal needs ${required}`, clear: true }] : []}
        markers={markers}
        bands={formBands()}
        readout={(i) => { const f = series[i]; return `${fmt(f.date)}, with that day’s sessions done · fitness ${Math.round(f.ctl)} · fatigue ${Math.round(f.atl)} · form ${f.tsb > 0 ? '+' : ''}${Math.round(f.tsb)}`; }}
      />
      <p class="faint small" style="margin-top:8px">Fitness is {Math.round(now)} today and is expected to be {Math.round(ti > 0 ? series[ti].ctl : last.ctl)}{ti > 0 ? eases ? ' when the plan begins to ease' : ' when the taper starts' : ` by ${fmt(goalDate)}`}. Form is {last.tsb > 0 ? '+' : ''}{Math.round(last.tsb)} on {fmt(last.date)}. Tap or hover over the chart for any day.</p>
      {tooMuchWords(series) && <p class="small" style="margin-top:8px">{tooMuchWords(series)}</p>}
    </div>
  );
}

export const KIND_LABEL: Record<SessionKind, string> = { ride: 'Ride', strength: 'Strength', mobility: 'Mobility', walk: 'Walk', run: 'Run', other: 'Other' };
export const KIND_COLOR: Record<SessionKind, string> = { ride: 'var(--ride)', strength: 'var(--strength)', mobility: 'var(--mobility)', walk: 'var(--walk)', run: 'var(--run)', other: 'var(--z1)' };

export function KindDot({ kind, big = false }: { kind: SessionKind; big?: boolean }) {
  const I = KIND_ICON[kind];
  const w = big ? 54 : 30, h = big ? 28 : 16;
  return <div class="kind-tile" style={`width:${w}px;height:${h}px;flex:0 0 ${w}px;background:color-mix(in srgb, ${KIND_COLOR[kind]} 18%, transparent);color:${KIND_COLOR[kind]}`}><I size={big ? 16 : 11} /></div>;
}

const GOAL_LABEL: Record<string, string> = { ftp: 'Raise FTP', vo2max: 'Raise VO2max', endurance: 'Ride longer', weight: 'Lose weight', general: 'General fitness' };
export const GOAL_LABEL_FULL: Record<string, string> = { ftp: 'Raise FTP', vo2max: 'Raise VO2max', endurance: 'Ride longer comfortably', weight: 'Lose weight', general: 'General fitness' };

/**
 * The plan's recommended changes, one row each with Accept and Reject, in one
 * voice (Batch 7, A3). It renders the list it is given: the coach's choice
 * with its reason beside each row, or with the coach off (or not answering in
 * time) the app's own list with the app's own sentences. Nothing the coach set
 * aside reaches here. How last week went sits above: a fact, not a voice.
 */
/**
 * The ride a recommended change would put on the day, when it is one ride and it can be found (29 Nov 2026): by the
 * coach's own choice, else in the revised plan on that date, else by its name among the rider's workouts and the Library.
 */
export function proposedWorkout(c: Change, check: Replan, rec: Recommended, mine: Workout[]): Workout | undefined {
  if (!c.after || c.kind !== 'ride') return undefined;
  const id = rec.judged?.get(changeSig(c))?.workoutId;
  if (id) return findWorkout(mine, id);
  const inPlan = (check.plan?.weeks ?? []).flatMap((w) => w.sessions).filter((x) => x.date === c.date && x.kind === c.kind && x.workout.name === c.after);
  if (inPlan.length === 1) return inPlan[0].workout;
  const named = allWorkouts(mine).filter((w) => w.kind === 'ride' && w.name === c.after);
  return named.length === 1 ? named[0] : undefined;
}

/** A recommended ride in brief, without leaving the page: its shape, length, load, what it is for, and the way to its own page. */
function ProposedRide({ w, date, rider }: { w: Workout; date: string; rider?: Profile | null }) {
  const st = shown(w, rider);
  return (
    <div class="rp-look">
      <WorkoutProfile blocks={st.w.blocks ?? []} height={64} />
      <div class="small" style="margin-top:8px"><b>{w.name}</b>{w.subtitle ? <span class="muted"> · {w.subtitle}</span> : null} <span class="muted">· {FAMILY_LABEL[w.family] ?? w.family} · {clock(st.seconds)} · {figuresLine(st)}</span></div>
      {w.purpose && <div class="muted small" style="margin-top:4px">{w.purpose}</div>}
      <div style="margin-top:8px"><a class="btn sm quiet" href={`#/workout/${w.id}?from=today&date=${date}`}>Open its page in the Library</a></div>
    </div>
  );
}

/** A plan canceled, said with a way back (24 Dec 2026). */
export function sayCanceled(name: string, done: { removed: number; undo: () => Promise<boolean> }): void {
  toast({ ok: true, text: `Canceled “${name}”.${done.removed ? ` ${plural(done.removed, 'planned session')} came off the calendar.` : ''}`, action: { label: 'Undo', run: async () => { toast(await done.undo() ? { ok: true, text: `“${name}” is back on the calendar.` } : { ok: false, text: 'Not undone: another plan covers those days now.' }); } } });
}

/** What became of yesterday's sessions, each opening what it speaks of; and a missed test that is still open. */
export function RecentLines({ lines }: { lines: DayLine[] }) {
  return <>{lines.map((l) => {
    const href = l.rideId ? `#/rides/${l.rideId}` : l.plannedId ? `#/calendar?d=${l.date}` : undefined;
    return <div class="muted small" key={l.text} style="margin-top:3px">{l.text}{href && <> <a href={href}>{l.rideId ? 'Open the activity' : 'Open the day'}</a></>}</div>;
  })}</>;
}

export function ReplanView({ check, rec, onAccept, onReject, busy, mine, rider }: { rider?: Profile | null; check: Replan; rec: Recommended; onAccept: (changes: Change[]) => void; onReject: (changes: Change[]) => void; busy: boolean; mine?: Workout[] }) {
  const [look, setLook] = useState<string | null>(null);
  const r = check.review;
  const changes = rec.changes;
  const [all, setAll] = useState(false);
  const shown = all ? changes : changes.slice(0, 6);
  const sub = (t?: string) => (t ? <span class="faint small"> · {t}</span> : null);
  const line = (c: Change) => c.note === 'moved' ? <span>{c.after}{sub(c.afterSub)} <span class="faint">· moves here from {fmtDate(c.movedFrom!, { weekday: 'long' })}</span>{c.before !== c.after && <span class="faint"> (was {c.before})</span>}</span> : c.note === 'added' ? <span><span style="color:var(--good)">+</span> {c.after}{sub(c.afterSub)}</span> : c.note === 'removed' ? <span><span style="color:var(--bad)">−</span> {c.before}{sub(c.beforeSub)}</span> : <span>{c.before}{sub(c.beforeSub)} <span class="faint">→</span> {c.after}{sub(c.afterSub)}</span>;
  // The coach's own sentence; without a coach, the app's view of today (Part E, when it has one) above the plan's own reasons.
  const why = rec.byCoach ? (rec.reason ? [rec.reason] : []) : [...(rec.reason ? [rec.reason] : []), ...(check.explain?.(changes.filter((c) => !rec.judged?.has(changeSig(c)))) ?? check.summary)];
  const later = check.later?.length ?? 0;
  return (
    <div style="margin-top:12px">
      {!!check.recent?.length && <div style="margin-bottom:8px"><RecentLines lines={check.recent} /></div>}
      {(r.planned > 0 || r.lines.length > 0) && <>
        <div class="small"><b>Last week:</b> {r.planned ? `${r.completed} of ${plural(r.planned, 'planned session')} done${r.short ? `, ${r.short} of them cut short` : ''}${r.missed ? `, ${r.missed} missed` : ''}` : 'nothing was planned'}.</div>
        {r.lines.filter((l) => !check.recent?.some((x) => x.text === l)).map((l, i) => <div class="muted small" key={i} style="margin-top:3px">{l}</div>)}
        <div class="hr" />
      </>}
      {changes.length > 0 && <>
        <div class="small"><b>Recommended changes</b></div>
        {why.map((l, i) => <div class="muted small" key={i} style="margin-top:3px">{l}</div>)}
        <div class="stack" style="margin-top:12px;gap:6px">
          {shown.map((c) => {
            const reason = rec.reasons.get(changeSig(c)) || c.why;
            const k = changeKey(c) + (c.before ?? '') + (c.after ?? '');
            const w = mine ? proposedWorkout(c, check, rec, mine) : undefined;
            return (<div key={k} style="border-top:1px solid var(--line)">
              <div class="row between wrap small" style="gap:8px;padding:6px 0">
                <span style="flex:1;min-width:200px"><span class="faint">{fmtDate(c.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span> · {line(c)}{c.userEdited && <span class="faint"> · {c.userAdded ? 'you added this' : 'you changed this'}</span>}{reason && <div class="faint small" style="margin-top:2px">{reason}</div>}</span>
                <span class="row" style="gap:6px">
                  {w && <button class="btn sm quiet" aria-expanded={look === k} onClick={() => setLook(look === k ? null : k)}>{look === k ? 'Hide the ride' : 'See the ride'}</button>}
                  <button class="btn sm" onClick={() => onAccept([c])} disabled={busy}>Accept</button>
                  <button class="btn sm quiet" onClick={() => onReject([c])} disabled={busy}>Reject</button>
                </span>
              </div>
              {w && look === k && <ProposedRide w={w} date={c.date} rider={rider} />}
            </div>);
          })}
          {changes.length > 6 && <button class="btn sm quiet" style="align-self:flex-start;margin-left:-10px" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${plural(changes.length, 'change')}`}</button>}
          {changes.length > 1 && (
            <div class="row" style="gap:8px;margin-top:6px">
              <button class="btn primary sm" onClick={() => onAccept(changes.filter((c) => !c.userEdited))} disabled={busy}>Accept all {changes.length}</button>
              <button class="btn sm quiet" onClick={() => onReject(changes)} disabled={busy}>Reject all</button>
            </div>
          )}
        </div>
      </>}
      {later > 0 && <div class="faint small" style="margin-top:8px">{later === 1 ? '1 later change' : `${later} later changes`} will be looked at as {later === 1 ? 'it comes' : 'they come'} near.</div>}
    </div>
  );
}

function verdictColor(v: string) { return { 'on-track': 'var(--good)', close: 'var(--warn)', short: 'var(--bad)' }[v] ?? 'var(--line-2)'; }
function verdictLabel(v: string) { return { 'on-track': 'On track', close: 'Close', short: 'Short of the goal', 'no-target': 'No single number to hit' }[v] ?? v; }

const dotColour = (c: Finding['confidence']) => (c === 'good' ? 'var(--good)' : c === 'thin' ? 'var(--warn)' : 'var(--ink-3)');
const monthDay = (d: string) => fmtDate(d, { month: 'short', day: 'numeric' });

/**
 * "What your data say" (22 Nov 2026, brief Part B): today's list, said to be today's, worked out afresh each time
 * the page opens. With a plan covering today, a line that has moved since the plan was built says what it was
 * then, a changed first limiter says so, and the list the plan was built on is kept folded away underneath.
 */
function DataSay({ assessment, covering, saved }: { assessment: Assessment; covering: ActivePlan | null; saved?: PlanFindings }) {
  const now = findingsOf(assessment);
  const then = covering ? saved : undefined;
  const changed = then ? changedSince(then, now) : new Map();
  const wasFirst = then ? limiterChanged(then, now) : undefined;
  const builtOn = then ? monthDay(then.date) : '';
  return (
    <section>
      <div class="row wrap" style="gap:4px 10px;align-items:baseline">
        <h2>What your data say</h2>
        <span class="faint small">As of today, {fmtDate(now.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
      </div>
      <p class="faint small" style="margin:4px 0 10px">Worked out from your rides and wellness as they stand today. The daily re-check uses these. Green: well supported by your data; amber: thin evidence; gray: a guess with no data behind it yet.</p>
      <div class="panel"><div class="stack" style="gap:6px">
        {now.lines.map((e) => {
          const was = changed.get(e.key);
          return (
            <div class="row" key={e.key} style="align-items:flex-start;gap:10px">
              <span class="dot" style={`margin-top:7px;width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:${dotColour(e.confidence)}`} />
              <span class="small">
                <span class="muted">{e.note}</span>
                {was && <span class="faint finding-was">When the plan was built ({builtOn}): {pastTense(was.note)}</span>}
              </span>
            </div>
          );
        })}
      </div>
      <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
        <p class="small" style="margin:0">{assessment.limiterFrom === 'none' ? 'What to work on first is not known yet, because your rides do not show what holds you back most.' : <>What to work on first: <b>{LIMITER_LABEL[assessment.limiters[0]]}</b>{assessment.limiters[1] ? <span class="muted">, then {LIMITER_LABEL[assessment.limiters[1]]}</span> : null}.{assessment.limiterFrom === 'bests' ? ' This rests on best efforts that were probably not all-out, so an all-out effort at that length may change it.' : ''}</>}</p>
        {wasFirst && <p class="small faint" style="margin:4px 0 0">When the plan was built, the first thing to work on was {LIMITER_LABEL[wasFirst]}. Check the plan to see whether it should change.</p>}
      </div>
      {then && (
        <details class="planned-fold built-on">
          <summary class="small">What this plan was built on, {builtOn}{then.afterwards ? <span class="faint"> · worked out afterward from your history</span> : null}</summary>
          <div class="stack" style="gap:6px;margin-top:10px">
            {then.lines.map((e) => (
              <div class="row" key={e.key} style="align-items:flex-start;gap:10px">
                <span class="dot" style={`margin-top:7px;width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:${dotColour(e.confidence)}`} />
                <span class="small muted">{pastTense(e.note)}</span>
              </div>
            ))}
            {then.limiters?.length ? <p class="small muted" style="margin:4px 0 0">What was worked on first: <b>{LIMITER_LABEL[then.limiters[0]]}</b>{then.limiters[1] ? `, then ${LIMITER_LABEL[then.limiters[1]]}` : ''}.</p> : null}
            {then.afterwards && <p class="faint small" style="margin:4px 0 0">This plan was built before plans kept what they were built on, so this was worked out afterward from your history as it stood when the plan started. Lines that could not honestly be worked out for that day are left out.</p>}
          </div>
        </details>
      )}
      </div>
    </section>
  );
}
