import { drawn, figuresLine, loadFigure, shown } from '../../player/shown';
import { plural } from '../../engine/plural';
import { loadWords, oneLoadName } from '../activityNumbers';
import { PURPOSE_LABEL, purposeColor, tagsOf } from '../../library/tags';
import { fullNameTip } from '../glossary';
import { holdsBoth, metricNames } from '../../engine/metrics';
import { RowLines } from '../RowLines';
import { rideLoad, rideWatts, loadsOf, midSentence, NAMES, intensityFamily, rideWattsWord } from '../../engine/metrics';
import { forCoach } from '../../coach/gate';
import { useCoachShares } from '../useCoachShares';
import { StepNotice } from '../StepNotice';
import { EmptyArrivals } from '../EmptyArrivals';
import { How } from '../lab/Scope';
import { StoppedReadings } from '../StoppedReadings';
import { APP_SHORT_NAME } from '../../appName';
import { useEffect, useState } from 'preact/hooks';
import type { AppData } from '../store';
import { GettingStarted } from './Help';
import { findWorkout } from '../store';
import { WorkoutProfile } from '../Profile';
import { FAMILY_LABEL } from '../../library/workouts';
import { planSays, trainerOnlyWords, type PlanDays } from '../../library/sendWhere';
import { SendButton } from '../SendButton';
import { clock } from '../../engine/workout';
import { today } from '../../engine/load';
import { distance, fitnessFromRides, fitnessOn, fmtDate, missedThisWeek, plannedOn, missingText, readinessToday, splitToday, syncLine, weekStart } from '../derived';
import { getSetting, setSetting } from '../../data/db';
import { credentials, syncAll } from '../../sync/syncService';
import { notify, saveDayNote, sessionHref, subscribe, useSyncState } from '../store';
import { onDeviceSync } from '../../data/devicesync';
import { durationWords, noteSignature, type CoachContext } from '../../coach/claude';
import { runBandText } from '../../engine/run';
import { CoachPanel } from '../CoachPanel';
import { FtpCheckPanel } from '../FtpCheckPanel';
import { MaxHrPanel } from '../MaxHrPanel';
import { BreathNoticePanel } from '../ThresholdStatus';
import { FitnessChart, RangePicker, valueDaysAgo, type RangeKey } from '../FitnessChart';
import { ReadinessDial, Sparkline, WeekStrip } from '../Glance';
import { lastPlannedDate, projectFitness, weekSummary } from '../week';
import { StepsTable } from '../StepsTable';
import { addDays } from '../../engine/load';
import { KIND_LABEL, RecentLines, ReplanView } from './Plan';
import { useRecommended } from '../useRecommended';
import { StatusPill, statusOf } from '../StatusMark';
import { changeSig, coachPlan, recentWeeks, tomorrowLines, freshData, getActivePlan, eventName, eventOn, markChecked, recentNoteLines, rejectChanges, replan, getPlans, type ActivePlan } from '../planService';
import { acceptRecommended, getJudgment, onJudgment } from '../judgeService';
import { STANCE_TEXT, type Judgment } from '../../coach/judge';
import type { Change, Replan } from '../../engine/adapt';
import type { DayNote } from '../../engine/types';
import type { ReadinessDriver } from '../../engine/readiness';
import { NOT_KNOWN } from '../../engine/known';
import { READY_FORM } from '../../engine/readiness';
import { reasonFor } from '../../engine/rideReason';
import { toast } from '../Toast';
import { Empty, PageHead } from '../PageHead';
import { RideNotices } from '../RideNotices';
import { WorkingOut } from '../Metrics';
import { Icon } from '../icons';
import { ChangeSheet } from '../ChangeSheet';
import { PictureStrip } from '../ExercisePictures';
import { ActivityPicture, RouteThumb, EffortThumb, useThumb } from '../Thumbs';
import { SOURCE_CHANGED } from '../../engine/sourceMarks';
import { PlanPicture } from './Calendar';
import type { Profile, Ride, Workout } from '../../engine/types';
import { offPlan } from '../../engine/compliance';
import { scoreDone } from '../../engine/review';
import { GLOSSARY, READINESS_HELP } from '../glossary';
import type { PlannedWorkout } from '../../engine/types';
import { playerOffered, TRAINER_ONLY_ELSEWHERE } from '../../player/platform';
import { TwoRecordings } from '../TwoRecordings';

/** Change rows outside a plan (the coach's, for sessions placed by hand) have no week review of their own. */
const NO_CHECK = { review: { from: '', to: '', planned: 0, completed: 0, missed: 0, lines: [] }, changes: [], summary: [], fitnessNow: 0 } as unknown as Replan;

export function Today({ data }: { data: AppData }) {
  const profile = data.profile!;
  const date = today();
  const coachShares = useCoachShares();
  const series = fitnessFromRides(data.rides);
  const fit = fitnessOn(series, date);
  const ready = readinessToday(data.wellness, fit, date, loadsOf(data.rides));
  const todayNote = data.dayNotes.find((n) => n.date === date);
  const wellnessSetAside = !!todayNote?.badWellness && data.wellnessAll.some((w) => w.date === date);
  const plans = plannedOn(data.planned, date, (id) => findWorkout(data.mine, id)?.kind ?? 'ride');
  const withW = plans.map((p) => ({ p, w: findWorkout(data.mine, p.workoutId) })).filter((x) => x.w);
  // Every session on the day is shown: the first undone ride as the card, the rest (other rides included) below.
  const { hero: ridePlan, rest, rideCount } = splitToday(withW);
  const rideNo = (p: PlannedWorkout) => withW.filter((x) => x.w!.kind === 'ride').findIndex((x) => x.p.id === p.id) + 1;
  const plan = ridePlan?.p;
  // Today's ride in the version its day is ridden in (Build 2); `workout` is the ride as written, which is what a send starts from.
  const workout = ridePlan?.w, stats = workout && shown(workout, profile, plan);
  const doneRide = plan?.status === 'completed' && plan.activityId ? data.rides.find((r) => r.id === plan.activityId) : undefined;
  // What is on today's calendar, in one string: the coach note is remade when this changes.
  const recOf = (p: { activityId?: string }) => (p.activityId ? data.rides.find((r) => r.id === p.activityId) : undefined);
  // Everything done today that was not on the calendar (7 Nov 2026): Today shows what was done, not only what was planned.
  const extras = data.rides.filter((r) => r.date === date && !data.planned.some((p) => p.activityId === r.id));

  const [busy, setBusy] = useState<string | null>(null);
  const setMsg = toast;
  const [connected, setConnected] = useState<boolean | null>(null);
  const [active, setActive] = useState<ActivePlan | null>(null);
  // The coach is told about the plan, so it waits until the plan has been read (a note written before would say "no plan").
  const [planRead, setPlanRead] = useState(false);
  const daySig = noteSignature({
    sessions: [...withW.map((x) => `${x.w!.id}:${x.p.status}:${x.p.activityId ?? ''}:${recOf(x.p)?.seconds ?? ''}`), ...extras.map((r) => `extra:${r.id}:${r.seconds}`)],
    noteText: todayNote?.text, badWellness: todayNote?.badWellness,
    wellnessToday: data.wellness.some((w) => w.date === date), band: ready.band, plan: coachPlan(active, date),
  });
  const [check, setCheck] = useState<Replan | null>(null);
  // Batch 7, A2: one voice. With the coach on, the list waits for it ("Checking your plan…"), then shows only what it recommends.
  const { rec, checking: coachChecking } = useRecommended(data, check);
  const [checking, setChecking] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  // The coach's judgment of today (1 Nov 2026): its stance goes under the readiness score.
  const [judgment, setJudgment] = useState<Judgment | null>(null);
  useEffect(() => { let alive = true; const load = () => void getJudgment().then((j) => alive && setJudgment(j)); load(); const off = onJudgment(load); return () => { alive = false; off(); }; }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void getJudgment().then(setJudgment); }, [data]);
  const syncState = useSyncState();
  const [tourDone, setTourDone] = useState<boolean | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [changing, setChanging] = useState<PlannedWorkout | null>(null);
  // The plans' outdoor weekdays, for which version of a two-version ride goes to the Garmin (10 Nov 2026 review, B2).
  const [planDays, setPlanDays] = useState<PlanDays[]>([]);
  useEffect(() => { void getPlans().then(setPlanDays).catch(() => {}); }, [data.planned]);
  const [range, setRange] = useState<RangeKey>('3m');
  useEffect(() => { getSetting<RangeKey>('fitnessRange', '3m').then(setRange); }, []);
  const pickRange = (k: RangeKey) => { setRange(k); setSetting('fitnessRange', k); };
  useEffect(() => { getSetting<boolean>('tourDone', false).then(setTourDone); }, []);

  useEffect(() => { credentials().then((c) => setConnected(!!c)); }, []);
  const [locked, setLocked] = useState<{ question: string } | null>(null);
  // The offer to connect is an offer: "Not now" puts it away for good on this device (25 Nov 2026).
  const [offerDone, setOfferDone] = useState(true);
  useEffect(() => { getSetting<boolean>('connectOfferDone', false).then(setOfferDone); }, []);
  const [copyWaiting, setCopyWaiting] = useState<{ savedAt: string } | null>(null);
  // Looked at again whenever anything changes, so the notice appears as soon as a saved copy is found and goes once the rider has chosen.
  useEffect(() => {
    const look = () => { void Promise.all([getSetting<{ waiting?: { savedAt: string } } | null>('deviceSync', null), getSetting<string | null>('deviceChoice', null)]).then(([st, ch]) => setCopyWaiting(!ch && st?.waiting ? st.waiting : null)); };
    look();
    const a = subscribe(look); const b = onDeviceSync(look);
    return () => { a(); b(); };
  }, []);
  useEffect(() => { getSetting<{ locked?: { question: string } } | null>('deviceSync', null).then((s) => setLocked(s?.locked ?? null)); }, [data.planned.length, data.rides.length, data.dayNotes.length]);

  // The plan re-checks itself whenever the data change; its suggestions stay on offer until accepted or rejected.
  useEffect(() => {
    let alive = true;
    (async () => {
      const a = await getActivePlan();
      if (!alive) return;
      setActive(a); setPlanRead(true);
      if (a && a.start <= date && data.rides.length) {
        const r = await replan(data);
        if (alive) setCheck(r);
        if (a.lastCheck !== date) await markChecked();
      } else if (alive) setCheck(null);
    })();
    return () => { alive = false; };
    // Re-read on every data change: plans can arrive from another device without the calendar changing size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function acceptChanges(changes: Change[]) {
    if (!rec) return;
    setChecking(true);
    try {
      const r = await acceptRecommended(data, check, rec, changes, active);
      if (active) setCheck(await replan(await freshData(data)));
      const sent = r.wereSent ? ` ${r.wereSent === 1 ? 'A session that was sent came off Intervals.icu and your devices' : `${r.wereSent} sessions that were sent came off Intervals.icu and your devices`}: send the week again from the Calendar.` : '';
      setMsg({ ok: true, text: `${changes.length === 1 ? 'Change made on the calendar.' : `${changes.length} changes made on the calendar.`}${sent}` });
    } catch (e) { setMsg({ ok: false, text: `Not changed: ${(e as Error).message}` }); }
    finally { setChecking(false); }
  }

  async function rejectSuggested(changes: Change[]) {
    await rejectChanges(changes);
    const gone = new Set(changes.map(changeSig));
    if (check) setCheck({ ...check, changes: check.changes.filter((c) => !gone.has(changeSig(c))) });
    else notify();
  }

  // What the coach is given passes the coach's gate for Apple Health (coach/gate): without the rider's yes, its readings
  // and activities are taken out, and fitness and readiness are worked out for the coach from what is left.
  const cdata = forCoach(data, coachShares);
  const cfit = cdata === data ? fit : fitnessOn(fitnessFromRides(cdata.rides), date);
  const cready = cdata === data ? ready : readinessToday(cdata.wellness, cfit, date, loadsOf(cdata.rides));
  const coachCtx: CoachContext = {
    profile, date, fitness: cfit, readiness: cready,
    todaySessions: withW.map((x) => ({ planned: x.p, workout: x.w!, recorded: recOf(x.p) })),
    recentRides: cdata.rides, missedThisWeek: missedThisWeek(data.planned),
    riderNote: todayNote?.text, wellnessSetAside,
    recentNotes: recentNoteLines(data.dayNotes.filter((n) => n.date !== date), date, 90),
    plan: coachPlan(active, date), tomorrow: tomorrowLines(cdata, date), recentWeeks: recentWeeks(cdata, date),
  };

  async function sync() {
    setBusy('sync');
    try {
      const r = await syncAll();
      notify();
      setMsg({ ok: true, text: `Synced ${plural(r.rides, 'activity', 'activities')} and ${plural(r.wellness, 'day')} of wellness.${r.newIds.length ? ` ${r.newIds.length} new.` : ''}` });
    } catch (e) {
      setMsg({ ok: false, text: `Sync failed: ${(e as Error).message} Your calendar and activities here are unchanged; try again, or run the connection checks in Settings.` });
    } finally { setBusy(null); }
  }

  const last = series[series.length - 1];
  const projEnd = lastPlannedDate(data.planned, date);
  const projection = last && projEnd ? projectFitness(last, data.planned, data.mine, projEnd > addDays(date, 180) ? addDays(date, 180) : projEnd, data.profile) : [];
  const event = active && eventOn([active], date);
  const events = active && active.goal.kind === 'event' ? [{ date: active.goalDate, label: 'event' }] : [];

  // With nothing on record, fitness, fatigue and form have no figure: a nought would read as a measurement (24 Dec 2026).
  const onRecord = data.rides.length ? series : [];
  const line = syncLine(syncState, new Date());
  // Batch 9 B: say plainly when the score does not rest on every input.
  const gap = missingText(ready, wellnessSetAside);
  const waiting = !ready.known || wellnessSetAside || ready.formOnly;
  // With the coach's judgment of today, its stance; otherwise the score's own advice.
  const judgedToday = judgment && !judgment.failed && judgment.date === date ? judgment : null;
  // Without a coach, the app's own view when it calls for less: the line never says to ride in full beside a change that eases the day.
  const bandText = judgedToday ? STANCE_TEXT[judgedToday.stance] : rec?.stance && rec.reason ? rec.reason.replace(/\.$/, '') : readinessAdvice(ready.band, withW.filter((x) => x.p.status !== 'completed').map((x) => x.w!.kind));

  return (
    <div>
      <PageHead help="today" eyebrow={fmtDate(date)} title={profile.name ? `Hello, ${profile.name.split(' ')[0]}` : 'Today'}>
        <div class="sync-stack">
          <button class="btn sm" onClick={sync} disabled={busy === 'sync' || syncState.running || connected === false}><Icon.sync size={15} />{busy === 'sync' || syncState.running ? 'Syncing…' : 'Sync'}</button>
          {connected === false && <span class="sync-when">Nothing is connected to sync with</span>}
          {connected && <span class={`sync-when${line.failed ? ' failed' : ''}`}>{line.text}</span>}
        </div>
      </PageHead>

      <RideNotices />
      <WorkingOut />

      <WeekStrip week={weekSummary(weekStart(date), data.planned, data.rides, data.mine, profile)} />

      <div class="today-grid">
      <div class="today-main">
      {tourDone === false && connected !== null && (
        <GettingStarted connected={connected === true} synced={data.rides.length > 0} planned={!!active} sent={data.planned.some((p) => p.status === 'sent' || p.status === 'completed')} reviewed={data.planned.some((p) => p.status === 'completed' && !!p.activityId)} onDismiss={() => { setTourDone(true); setSetting('tourDone', true); }} />
      )}
      {connected === false && tourDone !== false && !offerDone && (
        <div class="panel" style="margin-bottom:14px">
          <b>Optional: connect your devices and history</b>
          <p class="muted small" style="margin-top:4px">{APP_SHORT_NAME} works as it is. If you use Intervals.icu, connecting it brings your history and recordings from your bike computer or watch, and sends your sessions to it. In the {APP_SHORT_NAME} app you can also bring activities straight from Garmin with a personal key. Both are in Settings, whenever you want them.</p>
          <div class="row wrap" style="margin-top:10px;gap:8px">
            <a class="btn sm" href="#/settings">Open Settings</a>
            <button class="btn sm quiet" onClick={() => { setOfferDone(true); void setSetting('connectOfferDone', true); }}>Not now</button>
          </div>
        </div>
      )}

      <EmptyArrivals rides={data.ridesAll} today={date} />
      <StoppedReadings wellness={data.wellness} today={date} />
      <StepNotice />
      {copyWaiting && (
        <div class="panel accent" style="margin-bottom:14px">
          <b>{APP_SHORT_NAME} found its saved copy from another device</b>
          <p class="muted small" style="margin-top:4px">It is in your Intervals.icu account, last saved {new Date(copyWaiting.savedAt).toLocaleString()}. Nothing has been combined: choose whether this device is kept in step with your others, or kept separate.</p>
          <a class="btn sm" href="#/settings/connections/folder" style="margin-top:10px">Choose in Connections</a>
        </div>
      )}
      {locked && (
        <div class="panel accent" style="margin-bottom:14px">
          <b>Your sync note is locked on this device</b>
          <p class="muted small" style="margin-top:4px">The note in Intervals.icu is encrypted. Until this device has the passphrase, or the answer to your question, nothing from your other devices arrives here and nothing from here is sent. Nothing is lost either way.</p>
          <a class="btn sm" href="#/settings" style="margin-top:10px">Unlock in Settings</a>
        </div>
      )}

      <TwoRecordings edits={data.edits} rides={data.ridesAll} />

      {active && (
        <section class="panel" style="margin-bottom:14px;padding:12px 16px">
          <div class="row between">
            <a class="small plain-link" href={`#/plan/${active.id}`} title="Open the plan"><b>{active.name}</b>{active.start > date ? <span class="muted"> · starts {fmtDate(active.start, { month: 'short', day: 'numeric' })}</span> : null}{plan?.note ? <span class="muted"> · {plan.note}</span> : rest[0]?.p.note ? <span class="muted"> · {rest[0].p.note}</span> : null}{active.goal.kind === 'event' ? <span class="muted"> · {plural(Math.ceil((Date.parse(active.goalDate) - Date.parse(date)) / 864e5), 'day')} to go</span> : null} <span class="faint">›</span></a>
          </div>
          {coachChecking && <div class="small muted row" style="gap:8px;margin-top:8px"><span class="spinner" aria-hidden="true" />Checking your plan…</div>}
          {!coachChecking && check && rec && rec.changes.length > 0 && (
            <div class="row between wrap" style="gap:8px;margin-top:8px">
              <span class="small"><b>{rec.changes.length === 1 ? '1 recommended change' : `${rec.changes.length} recommended changes`}</b> <span class="muted">to your plan.</span></span>
              <button class="btn sm" aria-expanded={showSuggestions} onClick={() => setShowSuggestions(!showSuggestions)}>{showSuggestions ? 'Hide' : 'Review'}</button>
            </div>
          )}
          {!!check?.recent?.some((l) => l.notable) && !(showSuggestions && !coachChecking && rec && rec.changes.length > 0) && <div style="margin-top:6px"><RecentLines lines={check.recent.filter((l) => l.notable)} /></div>}
          {!coachChecking && check && rec && rec.changes.length > 0 && showSuggestions && <ReplanView check={check} rec={rec} onAccept={acceptChanges} onReject={rejectSuggested} busy={checking} mine={data.mine} rider={profile} />}
        </section>
      )}

      {!active && rec?.byCoach && rec.changes.length > 0 && (
        <section class="panel" style="margin-bottom:14px;padding:12px 16px">
          <div class="row between wrap" style="gap:8px">
            <span class="small"><b>{rec.changes.length === 1 ? '1 recommended change' : `${rec.changes.length} recommended changes`}</b> <span class="muted">to your calendar.</span></span>
            <button class="btn sm" aria-expanded={showSuggestions} onClick={() => setShowSuggestions(!showSuggestions)}>{showSuggestions ? 'Hide' : 'Review'}</button>
          </div>
          {showSuggestions && <ReplanView check={NO_CHECK} rec={rec} onAccept={acceptChanges} onReject={rejectSuggested} busy={checking} mine={data.mine} rider={profile} />}
        </section>
      )}

      {workout && plan && stats ? (
        <section class="panel accent" style="padding:18px 18px 16px">
          <div class="row between">
            <span class="row" style="gap:8px"><span class="tag" style={`--c:${purposeColor(tagsOf(workout).purpose)}`}>{PURPOSE_LABEL[tagsOf(workout).purpose]}</span>{rideCount > 1 && <span class="faint small">Ride {rideNo(plan)} of {rideCount}</span>}</span>
            <StatusPill status={statusOf(plan.status)} />
          </div>
          <h2 style="font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.02em;margin:12px 0 2px">{workout.name}</h2>
          {workout.subtitle && <div style="color:var(--ink-2);font-size:15px">{workout.subtitle}</div>}
          {!doneRide && <p class="muted small" title={workout.kind === 'ride' ? `${fullNameTip('load')}. ${fullNameTip('intensity')}.` : undefined}>{plan.status === 'completed' ? doneWords(plan) : `${durationWords(stats.seconds)} · ${figuresLine(stats)}`}</p>}
          {doneRide ? <DoneHero ride={doneRide} profile={profile} fallback={<WorkoutProfile blocks={workout.blocks} height={96} />} />
            : <div style="margin:14px 0 12px"><WorkoutProfile blocks={stats.w.blocks} height={96} hero targets={{ profile, basis: plan.basis, breath: workout.bases.includes('hr'), touch: true }} /></div>}
          {doneRide && (() => { const c = scoreDone(workout, doneRide, plan); return c && offPlan(c) ? <p class="muted small" style="margin:8px 0 4px"><b>{c.label}.</b> {c.reason}</p> : null; })()}
          {reasonFor(plan, workout) && <p style="font-size:14px;margin:0 0 4px">{reasonFor(plan, workout)}</p>}
          <p class="muted" style="font-size:14px">{workout.purpose}</p>
          <div class="row wrap" style="margin-top:14px;gap:8px">
            {plan.status !== 'completed' && playerOffered() && <a class="btn primary" href={`#/play/planned/${plan.id}`}>Ride indoors on the trainer</a>}
            {/* How it goes to the Garmin is chosen here, when it is sent (10 Nov 2026 evening). */}
            {!workout.trainerOnly && (plan.status === 'planned' || plan.status === 'sent') && <SendButton w={workout} entry={plan} profile={profile} plans={planDays} large primary={!playerOffered() && plan.status === 'planned'} />}
            <button class="btn" aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)}>{showSteps ? 'Hide steps' : 'Steps and targets'}</button>
            {plan.status === 'completed' && plan.activityId && data.rides.some((r) => r.id === plan.activityId) && <a class="btn primary" href={`#/rides/${plan.activityId}`}>See the recording</a>}
            <a class="btn quiet" href={`#/workout/${workout.id}?from=today&date=${date}`}>{plan.status === 'completed' ? 'The plan' : 'Details'}</a>
            {plan.status !== 'completed' && <button class="icon-btn" style="margin-left:auto" onClick={() => setChanging(plan)} title="Move, replace or remove" aria-label="Move, replace or remove"><Icon.more /></button>}
          </div>
          {workout.trainerOnly && plan.status !== 'completed' && !playerOffered() && <p class="faint small" style="margin:10px 0 0">{TRAINER_ONLY_ELSEWHERE}</p>}
          {workout.indoorWhy && plan.status !== 'completed' && <p class="faint small" style="margin:10px 0 0"><b>Trainer only:</b> {trainerOnlyWords(workout, planSays(plan, planDays) === 'outdoor')}</p>}
          {showSteps && <div style="margin-top:14px"><StepsTable blocks={stats.w.blocks} basis={plan.basis} profile={profile} breath={workout.bases.includes('hr')} /></div>}
        </section>
      ) : rest.length === 0 && extras.length === 0 ? (
        event ? <Empty title={`Today is ${eventName(event)}.`} action={<a class="btn sm" href={`#/plan/${event.id}`}>Open the plan</a>}>This is the day your plan has been leading to. Nothing else is planned.</Empty>
        : <Empty title="Nothing planned today." action={<a class="btn primary sm" href="#/library">Choose a workout</a>}>Pick something from the library, build a plan, or take the day.</Empty>
      ) : null}

      {(rest.length > 0 || extras.length > 0) && (
        <section class="section" style={workout ? '' : 'margin-top:0'}>
          <h2>{workout ? 'Also today' : 'Today'}</h2>
          <div class="stack" style="margin-top:8px">
            {extras.map((r) => (
              <a class="cal-item completed" key={r.id} href={`#/rides/${r.id}`}>
                <ActivityPicture ride={r} profile={profile} height={52} width={88} />
                <div class="t"><b>{r.name}</b><RowLines title={fullNameTip('load')} groups={[`${clock(r.seconds)} · ${loadWords(r)}${rideWatts(r) ? ` · ${rideWatts(r)} W ${rideWattsWord(r)}` : r.averageHr ? ` · ${r.averageHr} bpm` : ''}`, 'unscheduled · tap for the recording']} /></div>
                <StatusPill status="done" />
              </a>
            ))}
            {rest.map(({ p, w }) => { const rs = w!.kind === 'ride' ? shown(w!, profile, p) : undefined; return (
              <div class={`cal-item ${p.status}`} key={p.id}>
              <a class="row" style="flex:1;min-width:0;text-decoration:none" href={sessionHref(p, w!.id, 'today', date, data.rides)}>
                {(() => { const r = p.status === 'completed' && p.activityId ? data.rides.find((x) => x.id === p.activityId) : undefined; return r ? <ActivityPicture ride={r} w={w} profile={profile} height={52} width={88} /> : <PlanPicture w={drawn(w!, profile, p)} />; })()}
                <div class="t"><b>{w!.name}</b>{p.status === 'completed' ? <span title={fullNameTip('load')}>{doneWords(p, recOf(p), w)}{rideCount > 1 && rs ? ` · Ride ${rideNo(p)} of ${rideCount}` : ''}</span> : rs ? <span title={fullNameTip('load')}>{[clock(rs.seconds), loadFigure(rs)].filter(Boolean).join(' · ')} · {w!.subtitle ?? FAMILY_LABEL[w!.family]}{rideCount > 1 ? ` · Ride ${rideNo(p)} of ${rideCount}` : ''}</span> : <span>{KIND_LABEL[w!.kind]}{w!.minutes ? ` · ${w!.minutes} min` : ''}{w!.kind === 'run' ? ` · ${runBandText(w!, profile)}` : ''} · tap to see it or log it</span>}</div>
                <StatusPill status={statusOf(p.status)} />
                {p.reason && p.status !== 'completed' && <span class="small muted cal-why">{reasonFor(p, w)}</span>}
                {(w!.kind === 'strength' || w!.kind === 'mobility') && w!.exercises && <PictureStrip exercises={w!.exercises} max={5} under />}
              </a>
              {p.status !== 'completed' && <button class="icon-btn" onClick={() => setChanging(p)} title="Move, replace or remove" aria-label={`Move, replace or remove ${w!.name}`}><Icon.more /></button>}
              </div>
            ); })}
          </div>
        </section>
      )}

      <NextUp data={data} date={date} />
      {changing && <ChangeSheet data={data} planned={changing} onClose={() => setChanging(null)} />}

      {planRead && <CoachPanel ctx={coachCtx} date={date} daySig={daySig} data={data} check={check} />}
      {date === today() && <FtpCheckPanel data={data} />}
      {date === today() && <MaxHrPanel data={data} />}
      {date === today() && <BreathNoticePanel data={data} />}
      </div>
      <div class="today-side">
      <section class="section">
        <h2 style="margin-bottom:12px">Readiness</h2>
        <div class="panel readiness">
          <div class="rd-top">
            <a href="#/lab/chart/overlay?on=readiness,fatigue,load&r=6w" class="rd-dial-link" aria-label="Readiness over time"><ReadinessDial score={ready.known ? ready.score : undefined} band={ready.band} waiting={waiting} /></a>
            <p class="rd-advice">{waiting ? gap : <>{bandText}.{gap && <> <span class="faint">{gap}</span></>}</>}</p>
          </div>
          <ReadinessRows data={data} date={date} series={onRecord} drivers={ready.drivers} />
          {wellnessSetAside ? (
            <p class="small" style="margin-top:10px;color:var(--warn)">The day is also left out of your four-week normal.</p>
          ) : (
            <p class="faint small" style="margin-top:10px">{ready.drivers.some((d) => d.normal != null) ? 'Each overnight reading is compared with your own normal range over the last four weeks, and a morning at your normal is Ready. ' : ready.known ? 'This score comes from your form alone, because there are no overnight readings to compare with your normal. ' : ''}{ready.known ? `Form is read on its own scale, where ${signed(READY_FORM())} or higher is Ready. ` : ''}The score weighs HRV most, then sleep, heart rate overnight, breathing rate and form. Lines show the last two weeks. Green is better than normal and red is worse. Tap the dial for readiness over time.</p>
          )}
          {data.wellnessAll.length === 0 && <p class="faint small" style="margin-top:10px">HRV, sleep and resting heart rate appear once {APP_SHORT_NAME} has a source of overnight readings: a watch, ring or service you connect in <a href="#/settings/connections">Settings, Connections</a>.</p>}
          <DayNoteEditor date={date} note={todayNote} hasWellness={data.wellnessAll.some((w) => w.date === date)} />
        </div>
      </section>

      <section class="section">
        <div class="row between wrap" style="margin-bottom:12px;gap:8px">
          <h2>Fitness</h2>
          <RangePicker value={range} onChange={pickRange} />
        </div>
        <div class="panel">
          <FitnessTiles series={onRecord} />
          <FitnessChart series={series} range={range} projection={projection} events={events} />
        </div>
        <How>Hover or touch the chart to read any day. Form is fitness minus fatigue. It runs below zero while fitness is being built (the blue band), returns toward zero in a recovery week, and should sit above zero on an event day. Dashed lines carry all three forward over what is on your calendar, every session done as planned; form is the mirror of fatigue because fitness moves slowly. Tap or hover over a band or a line for more.</How>
      </section>
      </div>
      </div>
    </div>
  );
}

/** A done session's line: what was done, never what was planned (24 Dec 2026). */
export function doneWords(p: PlannedWorkout, rec?: Ride, w?: Workout): string {
  const c = rec && scoreDone(w, rec, p);
  if (rec) return `${clock(rec.seconds)} · ${loadWords(rec)} · ${c && offPlan(c) ? c.label.charAt(0).toLowerCase() + c.label.slice(1) : 'done'}, tap for the recording`;
  return `${p.loggedSeconds ? `${clock(p.loggedSeconds)} · ` : ''}done, logged by hand`;
}

function NextUp({ data, date }: { data: AppData; date: string }) {
  const upcoming = data.planned.filter((p) => p.date > date && p.status !== 'completed').sort((a, b) => a.date.localeCompare(b.date));
  if (!upcoming.length) return null;
  const nextDate = upcoming[0].date;
  const items = plannedOn(upcoming, nextDate, (id) => findWorkout(data.mine, id)?.kind ?? 'ride').map((p) => ({ p, w: findWorkout(data.mine, p.workoutId) })).filter((x) => x.w);
  if (!items.length) return null;
  const days = Math.round((Date.parse(nextDate) - Date.parse(date)) / 864e5);
  return (
    <section class="section">
      <h2>Next up <span class="muted" style="font-weight:400">· {days === 1 ? 'tomorrow' : fmtDate(nextDate, { weekday: 'long' })}</span></h2>
      <div class="stack" style="margin-top:8px">
        {items.map(({ p, w }) => (
          <a class={`cal-item ${p.status}`} key={p.id} href={sessionHref(p, w!.id, 'today', nextDate, data.rides)}>
            <PlanPicture w={drawn(w!, data.profile, p)} />
            <div class="t"><b>{w!.name}</b><span title={w!.kind === 'ride' ? fullNameTip('load') : undefined}>{w!.kind === 'ride' ? [clock(shown(w!, data.profile, p).seconds), loadFigure(shown(w!, data.profile, p))].filter(Boolean).join(' · ') : `${KIND_LABEL[w!.kind]}${w!.minutes ? ` · ${w!.minutes} min` : ''}`}{p.note ? ` · ${p.note}` : ''}{p.userEdited ? ' · changed by you' : ''}</span></div>
            <StatusPill status={statusOf(p.status)} />
          </a>
        ))}
      </div>
    </section>
  );
}

/**
 * The rider's own word on the day: a note the coach reads first, and a switch to
 * set the day's wellness numbers aside when the watch got them wrong. Saved on
 * blur or Save, synced across devices with everything else.
 */
function DayNoteEditor({ date, note, hasWellness }: { date: string; note?: DayNote; hasWellness: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(note?.text ?? '');
  const [bad, setBad] = useState(!!note?.badWellness);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setText(note?.text ?? ''); setBad(!!note?.badWellness); }, [note?.text, note?.badWellness]);
  const dirty = text.trim() !== (note?.text ?? '') || bad !== !!note?.badWellness;
  async function save() {
    setSaving(true);
    try { await saveDayNote(date, { text, badWellness: bad }); setOpen(false); } finally { setSaving(false); }
  }
  if (!open) {
    if (!note?.text && !note?.badWellness) return <button class="btn sm quiet" style="margin-top:10px;padding-left:0;padding-right:0" onClick={() => setOpen(true)}>Add a note about today</button>;
    return (
      <div class="row between" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line);gap:10px;align-items:flex-start">
        <div class="small"><span class="muted">Your note:</span> {note.text || <span class="faint">no text</span>}{note.badWellness ? <span class="faint"> · wellness set aside</span> : null}</div>
        <button class="btn sm" onClick={() => setOpen(true)}>Edit</button>
      </div>
    );
  }
  return (
    <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="field">
        <label>Your note about today <span class="faint">· the coach reads this before the numbers</span></label>
        <textarea rows={3} value={text} placeholder="e.g. the watch was out of sleep mode overnight, so the sleep and HRV are wrong; or: traveling, legs heavy from yard work, a cold coming on" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} style="resize:vertical;min-height:64px" />
      </div>
      <label class="row small" style="gap:8px;margin-top:8px;align-items:flex-start;cursor:pointer">
        <input type="checkbox" checked={bad} onChange={() => setBad(!bad)} style="margin-top:3px" />
        <span>Set this morning's numbers aside</span>
      </label>
      <p class="faint small" style="margin-top:6px">Ticked, this morning's HRV, sleep and resting heart rate are left out of readiness, of your normal range and of the charts{!hasWellness ? ' (none synced for today yet; they will be set aside when they arrive)' : ''}. Tick it on any morning you do not want counted, whatever the reason: a poor or broken night, a watch that was not measuring you, or other circumstances. The numbers themselves are kept, and unticking brings them back. The coach reads your notes before the numbers, the last three months of them.</p>
      <div class="row" style="gap:8px;margin-top:10px">
        <button class="btn sm primary" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button class="btn sm quiet" onClick={() => { setText(note?.text ?? ''); setBad(!!note?.badWellness); if (!dirty) setOpen(false); }} disabled={saving}>{dirty ? 'Reset' : 'Close'}</button>
      </div>
    </div>
  );
}

/**
 * The one-line advice under the readiness score, written for what is actually
 * on the calendar today (anything not yet done), not for an assumed ride.
 */
export function readinessAdvice(band: 'go' | 'ease' | 'easy' | 'rest', kinds: string[]): string {
  const ride = kinds.includes('ride'), lift = kinds.includes('strength'), walk = kinds.includes('walk'), mob = kinds.includes('mobility'), run = kinds.includes('run');
  if (run && !ride && !lift) return { go: 'Recovered and ready; the run as planned, by heart rate', ease: 'A little below normal; keep the run at the bottom of its band', easy: 'Below normal; make the run a short easy one, or walk it', rest: 'Well below normal; skip the run today, a walk at most' }[band];
  const gentleOnly = kinds.length > 0 && !ride && !lift;
  if (kinds.length === 0) {
    return { go: 'Recovered and ready; nothing is on the calendar, so the day is yours', ease: 'A little below normal; a free day suits', easy: 'Below normal; keep anything you add gentle', rest: 'Well below normal; rest is the right call today' }[band];
  }
  if (gentleOnly) {
    const what = walk && mob ? 'the walk and the mobility work' : walk ? 'the walk' : 'the mobility work';
    return { go: `Recovered and ready; ${what} will do its job`, ease: `A little below normal; ${what} is the right kind of day`, easy: `Below normal; ${what} is just right, keep it easy`, rest: `Well below normal; ${what} is fine if it stays gentle, or take the day` }[band];
  }
  if (lift && !ride) {
    return { go: 'Ready for the full session, loads as planned', ease: 'Ease off a little: drop the load 10–15% or a set if it feels heavy', easy: 'Below normal; keep the lifting light today, technique over load', rest: 'Well below normal; a rest day would serve you better than lifting' }[band];
  }
  const extra = lift ? ' Fit the strength work around it, lighter if the ride is the priority' : '';
  return { go: 'Ready for the full session' + extra, ease: 'Ease the intensity 10–15% if it feels heavy' + extra, easy: 'Keep the ride in zone 1–2 today' + (lift ? ' and keep the lifting light' : ''), rest: 'A rest day would serve you better' + (lift ? '; if you do anything, make it the mobility and skip the lifting' : '') }[band];
}



const signed = (n: number) => (n < 0 ? `−${-n}` : n > 0 ? `+${n}` : '0');

/** Fitness, fatigue and form today, each with its change over the last seven days. */
function FitnessTiles({ series }: { series: ReturnType<typeof fitnessFromRides> }) {
  const now = series[series.length - 1], ago = valueDaysAgo(series, 7);
  const tile = (label: string, v: number | undefined, prev: number | undefined, color: string, help: string, signed = false) => {
    const d = v != null && prev != null ? Math.round(v) - Math.round(prev) : null;
    return (
      <a class="stat stat-link" href="#/lab/chart/overlay?on=fitness,fatigue,form" title={help} aria-label={`${label} over time`}>
        <div class="v" style={`font-size:28px;line-height:32px;color:${color}`}>{v == null ? '–' : `${signed && v > 0 ? '+' : ''}${Math.round(v) < 0 ? '−' + Math.abs(Math.round(v)) : Math.round(v)}`}</div>
        <div class="l">{label}{d != null && <span class="delta" style={`color:${d === 0 ? 'var(--ink-3)' : 'var(--ink-2)'}`}>{d === 0 ? 'no change in 7 days' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} in 7 days`}</span>}</div>
      </a>
    );
  };
  return (
    <div class="stats tiles" style="margin-bottom:12px">
      {tile('Fitness', now?.ctl, ago?.ctl, 'var(--info)', `Fitness: the ${GLOSSARY.fitness.short}.`)}
      {tile('Fatigue', now?.atl, ago?.atl, 'var(--fat)', `Fatigue: the ${GLOSSARY.fatigue.short}.`)}
      {tile('Form', now?.tsb, ago?.tsb, 'var(--ink)', `Form, today: ${GLOSSARY.form.short}.`, true)}
    </div>
  );
}

/**
 * The inputs to readiness, each with this morning's value, its last two weeks
 * as a line, and the difference from the four-week normal, coloured by whether
 * that difference helps.
 */
/** A sleep difference in hours, shown as minutes under an hour ("37 min"), else hours and minutes ("1h05"). */
function sleepDiff(h: number): string {
  const m = Math.round(h * 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

/** Each readiness row opens Progress with that metric on the fitness chart, over six weeks. */
const RD_LINK: Record<string, string> = {
  HRV: '#/lab/chart/overlay?on=hrv,fatigue,load&r=6w',
  Sleep: '#/lab/chart/overlay?on=sleep,fatigue,load&r=6w',
  'Resting HR': '#/lab/chart/overlay?on=restinghr,fatigue,load&r=6w',
  Form: '#/lab/chart/overlay?on=fitness,fatigue,form&r=6w',
  'Sleeping HR': '#/lab/chart/overlay?on=readiness,restinghr,load&r=6w',
  'Breathing rate': '#/lab/chart/overlay?on=readiness,fatigue,load&r=6w',
  'Load climbing fast': '#/lab/chart/overlay?on=readiness,fatigue,load&r=6w',
};

function ReadinessRows({ data, date, series, drivers }: { data: AppData; date: string; series: ReturnType<typeof fitnessFromRides>; drivers: ReadinessDriver[] }) {
  // The lines show the last two weeks; "vs normal" is against the four weeks before today, as the score is.
  const days = Array.from({ length: 15 }, (_, i) => addDays(date, i - 14));
  const normalDays = Array.from({ length: 28 }, (_, i) => addDays(date, i - 28));
  const w = (d: string) => data.wellness.find((x) => x.date === d);
  const mean = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x != null && x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  // Form is negative as often as not, so its normal is the plain mean.
  const meanSigned = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const has = (name: string) => drivers.some((d) => d.name === name);
  type Row = { name: string; get: (d: string) => number | null; fmt: (v: number) => string; unit: string; help: string; signed?: boolean };
  // Sources (11 Dec 2026): where a reading's source changed, the line marks the day; HRV's normal is from today's source only.
  const KIND: Record<string, string> = { HRV: 'hrv', Sleep: 'sleep', 'Resting HR': 'restingHr', 'Breathing rate': 'respiration', 'Blood oxygen': 'spO2', 'Sleeping HR': 'sleep' };
  const marksOf = (name: string) => { const k = KIND[name]; if (!k) return undefined; const out: number[] = []; let prev: string | undefined; days.forEach((d, i) => { const f = w(d)?.from?.[k]; if (f && prev && f !== prev) out.push(i); if (f) prev = f; }); return out; };
  const hrvToday = w(date)?.from?.hrv ?? [...days].reverse().map((d) => w(d)?.from?.hrv).find(Boolean);
  const rows: Row[] = [
    { name: 'HRV', get: (d) => w(d)?.hrv ?? null, fmt: (v) => `${Math.round(v)}`, unit: 'ms', help: READINESS_HELP.HRV },
    { name: 'Sleep', get: (d) => { const s = w(d)?.sleepSeconds; return s ? s / 3600 : null; }, fmt: (v) => `${Math.floor(v)}h${String(Math.round((v % 1) * 60)).padStart(2, '0')}`, unit: '', help: READINESS_HELP.Sleep },
    { name: 'Resting HR', get: (d) => w(d)?.restingHr ?? null, fmt: (v) => `${Math.round(v)}`, unit: 'bpm', help: READINESS_HELP['Resting HR'] },
    ...(has('Sleeping HR') ? [{ name: 'Sleeping HR', get: (d: string) => w(d)?.avgSleepingHr ?? null, fmt: (v: number) => `${Math.round(v)}`, unit: 'bpm', help: READINESS_HELP['Sleeping HR'] }] : []),
    ...(has('Breathing rate') ? [{ name: 'Breathing rate', get: (d: string) => w(d)?.respiration ?? null, fmt: (v: number) => v.toFixed(1), unit: '/min', help: READINESS_HELP['Breathing rate'] }] : []),
    { name: 'Form', get: (d) => series.find((f) => f.date === d)?.tsb ?? null, fmt: (v) => { const n = Math.round(v); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`; }, unit: '', help: READINESS_HELP.Form, signed: true },
    // More each day (11 Nov 2026): shown when your watch or ring sent them in the last two weeks. They are for
    // your information; the readiness score does not use them, so their change is never coloured.
    ...(days.some((d) => w(d)?.spO2) ? [{ name: 'Blood oxygen', get: (d: string) => w(d)?.spO2 ?? null, fmt: (v: number) => `${Math.round(v)}`, unit: '%', help: 'Blood oxygen overnight, from your watch or ring. Shown for your information; the readiness score does not use it.' }] : []),
    ...(days.some((d) => w(d)?.deviceReadiness) ? [{ name: 'Device readiness', get: (d: string) => w(d)?.deviceReadiness ?? null, fmt: (v: number) => `${Math.round(v)}`, unit: '', help: "Your watch's or ring's own readiness score, beside the app's. The app's score does not use it." }] : []),
  ];
  const ramp = drivers.find((d) => d.name === 'Load climbing fast');
  return (
    <div class="rd-rows">
      <div class="rd-row rd-head caption" aria-hidden="true"><span /><span class="rd-spark" /><span class="rd-val">Today</span><span class="rd-delta">vs 4-week normal</span></div>
      {rows.map((r) => {
        const vals = days.map(r.get);
        const todayV = vals[14];
        const baseDays = r.name === 'HRV' && hrvToday ? normalDays.filter((d) => { const f = w(d)?.from?.hrv; return !f || f === hrvToday; }) : normalDays;
        const base = r.signed ? meanSigned(baseDays.map(r.get)) : mean(baseDays.map(r.get));
        const drv = drivers.find((d) => d.name === r.name);
        const eff = drv?.effect ?? 'flat';
        const color = eff === 'up' ? 'var(--good)' : eff === 'down' ? 'var(--bad)' : 'var(--ink-2)';
        const raw = todayV != null && base != null ? todayV - base : null;
        // round before choosing the sign, so a difference under half a unit reads ±0, not −0
        const diff = raw == null ? null : r.name === 'Sleep' ? Math.round(raw * 60) / 60 : r.name === 'Breathing rate' ? Math.round(raw * 10) / 10 : Math.round(raw);
        const shown = diff == null ? 'none today' : `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${r.name === 'Sleep' ? sleepDiff(Math.abs(diff)) : r.name === 'Breathing rate' ? Math.abs(diff).toFixed(1) : Math.abs(Math.round(diff))}`;
        return (
          <a class="rd-row" key={r.name} title={drv?.note ? `${r.help} Today: ${drv.note}.` : r.help} href={RD_LINK[r.name]} aria-label={`${r.name} over time`}>
            <span class="rd-name">{r.name}</span>
            <span class="rd-spark"><Sparkline values={vals} width={56} color={r.name === 'Form' ? 'var(--ink-3)' : 'var(--aqua)'} label={`${r.name}, last two weeks${marksOf(r.name)?.length ? `; ${SOURCE_CHANGED}` : ''}`} marks={marksOf(r.name)} /></span>
            <span class="rd-val num">{todayV != null ? r.fmt(todayV) : '–'}{todayV != null && r.unit ? <span class="rd-unit">{r.unit}</span> : null}</span>
            <span class="rd-delta small" style={`color:${color}`}>{shown}<span class="rd-go" aria-hidden="true"> ›</span></span>
          </a>
        );
      })}
      {ramp && (
        <a class="rd-row" title={`Your ${midSentence(metricNames().load)} over the last week is well above your last four weeks. The score takes 5 off until it settles.`} href={RD_LINK['Load climbing fast']} aria-label="Readiness over time">
          <span class="rd-name wide">Load climbing fast</span>
          <span class="rd-val num small">{ramp.value.replace('last 7 days ', '').replace(' your 4-week average', '')}</span>
          <span class="rd-delta small" style="color:var(--bad)">−5<span class="rd-go" aria-hidden="true"> ›</span></span>
        </a>
      )}
    </div>
  );
}

/** Today's main session once it's done: the route on a map (else the ride's effort), with its three headline numbers. */
function DoneHero({ ride, profile, fallback }: { ride: Ride; profile: Profile; fallback: preact.JSX.Element }) {
  const t = useThumb(ride);
  const numbers: Array<[string, string]> = [
    ['time', clock(ride.seconds)],
    ride.distanceM ? ['distance', distance(ride.distanceM, profile)] : ride.averageHr ? ['average heart rate', `${ride.averageHr} bpm`] : ['', ''],
    [midSentence(holdsBoth(ride) ? metricNames().load : oneLoadName()), rideLoad(ride) != null ? `${rideLoad(ride)}` : ride.tssBasis === 'waiting' ? NOT_KNOWN : '–'],
  ];
  if (rideWatts(ride)) numbers.splice(2, 0, [midSentence(NAMES[intensityFamily(ride)].power), `${rideWatts(ride)} W`]);
  const pic = t?.route ? <RouteThumb thumb={t as typeof t & { route: Array<[number, number]> }} height={150} /> : t?.profile ? <div class="act-pic eff" style="height:96px"><EffortThumb thumb={t.profile} profile={profile} height={90} /></div> : t === undefined ? <div class="skeleton" style="height:150px;border-radius:8px" /> : fallback;
  return (
    <div class="done-hero">
      {pic}
      <div class="dh-nums">{numbers.filter(([k]) => k).map(([k, v]) => <div key={k}><b class="num">{v}</b><span>{k}</span></div>)}</div>
    </div>
  );
}
