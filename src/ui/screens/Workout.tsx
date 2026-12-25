import { recordingOfSession } from '../handLog';
import { figuresLine, shown } from '../../player/shown';
import { plural } from '../../engine/plural';
import { useRampStep } from '../useRampStep';
import { rampAbout, rampWords } from '../../player/timeline';
import { oneLoadName } from '../activityNumbers';
import { midSentence } from '../../engine/metrics';
import { RideTrains } from '../RideTrains';
import { SendToComputer } from '../SendToComputer';
import { canSendByBreath, shapedForSend } from '../../library/breathSend';
import { breathZones } from '../../engine/zones';
import { footLthr, rideLadders } from '../../engine/zones';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { AppData } from '../store';
import { alreadyText, doneHistory, findWorkout, notify, scheduleWorkout, useSyncState } from '../store';
import { WorkoutProfile } from '../Profile';
import { clock, flattenSteps } from '../../engine/workout';
import { sentGroups } from '../sentWords';
import { addDays, today } from '../../engine/load';
import { go, goBack, replaceRoute } from '../router';
import { BackLink } from '../BackLink';
import type { Basis, PlannedWorkout, Profile, Ride, Workout } from '../../engine/types';
import { fmtDate } from '../derived';
import { SessionLog } from '../SessionLog';
import { type HrProfile } from '../../sync/intervals';
import { credentials } from '../../sync/syncService';
import { runEvent, sessionSteps } from '../../sync/intervals';
import { paceHint, timeWords } from '../../engine/run';
import { bandBpm, bandKeyOf, bandZoneWords, capFirst, hasNoFloor, recoveryBand, stepBand, walkBand, walkZoneWords } from '../../engine/foot';
import { KIND_LABEL, KindDot } from './Plan';
import { AddToDate } from './Library';
import { getPlans, sendPlanned } from '../planService';
import { ChangeSheet, moveSession, removeSession } from '../ChangeSheet';
import { reasonFor } from '../../engine/rideReason';
import { toast } from '../Toast';
import { Empty } from '../PageHead';
import { Star } from '../Star';
import { PURPOSE_LABEL, purposeColor, tagsOf } from '../../library/tags';
import { basisFor, hasTwoVersions, onGarmin, planSays, sendDefault, sendWords, trainerOnlyWords, whereFor, type PlanDays, type Where } from '../../library/sendWhere';
import { SendButton, useBreathTable } from '../SendButton';
import { LIBRARY } from '../../library/workouts';
import { StepsTable } from '../StepsTable';
import { LEAST_WATTS, sameStepsOnRoad, WHERE_NAME } from '../../engine/ranges';
import { lastDone, setsText, weightText } from '../../engine/record';
import { ExercisePictures } from '../ExercisePictures';
import { playerOffered, TRAINER_ONLY_ELSEWHERE } from '../../player/platform';
import { TrainerOnlyTag } from '../Thumbs';
import { APP_SHORT_NAME } from '../../appName';
import { DownloadWorkout } from '../DownloadSheet';
import { workoutExportable } from '../../export/formats';
import { miles, weightSystem } from '../../engine/units';
import { packWords, sameSessionName } from '../../engine/units';
import { CADENCE_BY_FEEL, FEEL_WORDS, whatFinds, knownFtp, knownLthr } from '../../engine/known';
import { StcAbout, StcBlocked, StcSteps, UNTIL, useSimulated } from '../StcTest';
import { proposes, usePracticeSetup, useStcGate } from '../stcService';
import { StcDemand } from '../StcDemand';
import { AfterSend, NothingReceives, SEND_LABEL, SendWhereLine, sentWords, useDestinations } from '../Destinations';
import { onWash } from '../textColor';

/** How a fitness test's recording completes it: never by its day alone, as its result is offered as the rider's own number. */
export const testMatches = (test: NonNullable<Workout['test']>): string => `A test ridden in the ride player completes this session by itself. So does a recording brought in from your device ${test === 'lthr' ? 'if the test’s half hour of hard riding stands out clearly from the rest of the ride, or if' : 'if'} its name says that it was the test. If the session is still to do once your recording has arrived, open the recording in Activities, find Correct this activity, and match it to this session.`;

export function WorkoutScreen({ data, id, params }: { data: AppData; id: string; params: URLSearchParams }) {
  const profile = data.profile!;
  const w = findWorkout(data.mine, id);
  // The calendar entry this page is about: the one on the date in the link, else the nearest upcoming entry for
  // this workout or for a copy of it (a library session is copied when it is put on a date).
  const sameSession = (p: PlannedWorkout) => { if (!w) return false; if (p.workoutId === w.id) return true; const c = findWorkout(data.mine, p.workoutId); return !!c && c.source === 'generated' && c.kind === w.kind && sameSessionName(c.name, w.name); };
  const plannedEntry = !w ? undefined : params.get('date')
    ? data.planned.find((p) => p.date === params.get('date') && p.workoutId === w.id)
    : data.planned.filter((p) => p.date >= today() && p.status !== 'completed' && sameSession(p)).sort((a, b) => a.date.localeCompare(b.date))[0];
  // Power or heart rate, and outdoors or as written (10 Nov 2026 evening): chosen when the ride is sent, or in the
  // player. The page shows every target and sets nothing; the rider's default only orders what is drawn.
  const basis: Basis = w ? basisFor(w, profile.basis) : profile.basis;
  const [adding, setAdding] = useState(false);
  const { connected } = useSyncState();
  const [showText, setShowText] = useState(false);
  const [change, setChange] = useState<'menu' | 'replace' | null>(null);
  // Download at any time (12 Nov 2026): the sheet with the format and, for a ride, the same choices as Send.
  const [downloading, setDownloading] = useState(false);
  // The plans' outdoor weekdays, for where a ride with an outdoor version will be ridden (10 Nov 2026).
  const [plans, setPlans] = useState<PlanDays[]>([]);
  const isStc = w?.test === 'stc';
  const [rampStep] = useRampStep(w?.test === 'ramp');
  const sim = useSimulated(), gate = useStcGate(isStc), practice = usePracticeSetup(isStc && sim, profile);
  const stcSetup = gate?.ok ? gate.setup : practice;
  const breathTable = useBreathTable();
  // Which version the page shows (Build 2, 23 Dec 2026): the one its day is ridden in, until the rider looks at the other.
  const [look, setLook] = useState<Where | null>(null);
  useEffect(() => { void getPlans().then(setPlans).catch(() => {}); }, [data.planned]);
  if (!w) return <Empty title="That workout is not in the library." action={<a class="btn sm" href="#/library">Open the library</a>}>It may have been deleted from My Workouts on this or another device.</Empty>;
  const from = params.get('from') ?? 'library';
  // Where Back goes when nothing is behind this page (a fresh tab); otherwise Back returns to the page before, as it was left.
  const backHref = from === 'today' ? '#/today' : from === 'calendar' ? (params.get('date') ? `#/calendar?d=${params.get('date')}` : '#/calendar') : from === 'rides' ? (params.get('ride') ? `#/rides/${params.get('ride')}` : '#/rides') : '#/library';
  const recording = plannedEntry?.status === 'completed' ? recordingOfSession(plannedEntry, data.rides) : undefined;
  // Weights in strength and walk records follow the weight setting; distances and paces the distance setting.
  const units = weightSystem(profile);
  const milesOn = miles(profile);
  // Move, replace or remove this session; the page follows a move to its new date.
  const changeSheet = change && plannedEntry && <ChangeSheet data={data} planned={plannedEntry} startWith={change} onClose={() => setChange(null)}
    onDone={(what, p) => { if (what === 'moved') replaceRoute(`workout/${w.id}?from=${from}&date=${p.date}`); else goBack(backHref); }} />;
  const changeButtons = plannedEntry && plannedEntry.status !== 'completed' && <><button class="btn sm" style="margin-left:6px" onClick={() => setChange('menu')}>Move</button><button class="btn sm" style="margin-left:6px" onClick={() => setChange('replace')}>Replace</button></>;
  const canDownload = workoutExportable(w).ok;
  const downloadSheet = downloading && <DownloadWorkout w={w} entry={plannedEntry} profile={profile} plans={plans} onClose={() => setDownloading(false)} />;
  if (w.kind !== 'ride') return <><SessionScreen w={w} backHref={backHref} planned={plannedEntry} recording={recording} history={doneHistory(data.planned, data.edits)} units={units} milesOn={milesOn} basis={data.profile?.basis ?? 'power'} maxHr={data.profile?.maxHr ?? 0} lthr={data.profile?.lthr ?? 0} hr={data.profile ?? undefined} thresholdPace={data.profile?.thresholdPaceSec} changeButtons={changeButtons} changeSheet={changeSheet} onRemove={plannedEntry ? async () => { if (await removeSession(data, plannedEntry)) goBack(backHref); } : undefined} onDownload={canDownload ? () => setDownloading(true) : undefined} />{downloadSheet}</>;
  // The version its day is ridden in, until the rider looks at the other (Build 2). The Ramp Test is as the player lays it out
  // for this rider: one length, load and intensity in both (24 Dec 2026).
  const where: Where = look ?? whereFor(plannedEntry, w, plans);
  const s = shown(w, profile, where, rampStep), drawn = s.w, isRamp = w.test === 'ramp', words = rampWords(knownFtp(profile), rampStep);
  const outdoorDay = !!plannedEntry && plannedEntry.status !== 'completed' && planSays(plannedEntry, plans) === 'outdoor';
  const neither = !knownFtp(profile) && !knownLthr(profile);
  // Steps that give a cadence, for a rider who may have nothing that reads it.
  const byCadence = !knownFtp(profile) && !profile.hasPower && flattenSteps(drawn.blocks).some((st) => st.cadence) ? ` ${CADENCE_BY_FEEL}` : '';

  async function schedule(date: string) {
    // This page is a session of the calendar: riding it on another day moves it there, as dragging it on the calendar does (24 Dec 2026). A second copy of it is never placed.
    if (plannedEntry && plannedEntry.status !== 'completed' && plannedEntry.date !== date) { await moveSession(data, plannedEntry, date); go('calendar'); return; }
    // Through the one adding function, so the duplicate check (and the library-copy step) apply here too.
    if (await scheduleWorkout(w!, date, basis) === 'already') { toast({ ok: false, text: alreadyText(w!.name, date) }); return; }
    go('calendar');
  }



  return (
    <div>
      <BackLink fallback={backHref} style="margin-left:-10px;margin-bottom:8px" />
      <div class="row between" style="margin-bottom:6px">
        <span class="row" style="gap:6px"><span class="tag" style={`--c:${purposeColor(tagsOf(w).purpose)};--w:${onWash(purposeColor(tagsOf(w).purpose))}`}>{PURPOSE_LABEL[tagsOf(w).purpose]}</span>{w.trainerOnly && <TrainerOnlyTag />}</span>
        <span class="faint small">{w.bases.length > 1 ? (breathZones(profile) ? 'Works by power, heart rate or breathing' : 'Works by power or by heart rate') : w.bases[0] === 'power' ? 'power only' : 'heart rate only'}</span>
      </div>
      <div class="row" style="gap:8px;align-items:center"><h1>{w.name}</h1><Star w={w} /></div>
      {w.subtitle && <p style="margin:2px 0 0;font-size:16px;color:var(--ink-2)">{w.subtitle}</p>}
      {isStc ? <><p class="muted small" style="margin:4px 0 14px">Two efforts at a set wattage, each {UNTIL}</p><StcAbout /></> : <><p class="muted small" style="margin:4px 0 14px">{isRamp && 'About '}{clock(s.seconds)}{s.load == null ? '' : ` · ${figuresLine(s)}`}</p>
      {isRamp && <p class="faint small" style="margin:-10px 0 14px">{rampAbout(knownFtp(profile))}</p>}
      <StcDemand w={w} profile={profile} day={plannedEntry && whereFor(plannedEntry, w, plans)} placed={!!plannedEntry && plannedEntry.status !== 'completed' && plannedEntry.date >= today()} />
      <WorkoutProfile blocks={drawn.blocks} height={110} hero targets={{ profile, basis, breath: w.bases.includes('hr'), touch: true }} /></>}
      <p style="margin:16px 0 6px;font-size:15px;line-height:1.6">{w.purpose}</p>
      {w.physiology && <p class="faint small"><b>What it develops:</b> {w.physiology}</p>}
      <OutdoorNote w={w} profile={profile} outdoorDay={outdoorDay} />
      <RideTrains w={w} />

      {isStc && gate && !gate.ok && <StcBlocked gate={gate} />}
      <div class="row wrap" style="margin:18px 0;gap:8px">
        {w.trainerOnly && playerOffered() && (!isStc || gate?.ok || sim) && <a class="btn primary" href={plannedEntry && plannedEntry.status !== 'completed' ? `#/play/planned/${plannedEntry.id}` : `#/play/workout/${w.id}`}>{isStc && !gate?.ok ? 'Practice on the simulated trainer' : 'Ride indoors on the trainer'}</a>}
        <button class={`btn${w.trainerOnly ? '' : ' primary'}`} onClick={() => schedule(today())}>Ride today</button>
        <button class="btn" onClick={() => schedule(addDays(today(), 1))}>Tomorrow</button>
        {!w.trainerOnly && playerOffered() && <a class="btn" href={plannedEntry && plannedEntry.status !== 'completed' ? `#/play/planned/${plannedEntry.id}` : `#/play/workout/${w.id}`}>Ride indoors on the trainer</a>}
        {w.source === 'mine' ? <a class="btn" href={`#/build/${w.id}`}>Edit</a> : !isStc && <a class="btn" href={`#/build?copy=${w.id}`}>Copy and edit</a>}
        {byPlan(plannedEntry) && <span class="faint small" style="align-self:center">built by the plan</span>}
        {/* The same Add to a date sheet as every other page (10 Nov 2026): a hidden date box over a label opened nothing on a laptop. */}
        <button class="btn" onClick={() => setAdding(true)}>Pick a date</button>
        {canDownload && !(plannedEntry && plannedEntry.status !== 'completed') && <button class="btn" onClick={() => setDownloading(true)}>Download workout file</button>}
        {w.kind === 'ride' && !w.trainerOnly && <SendToComputer workoutId={w.id} name={w.name} />}
      </div>
      {w.trainerOnly && <p class="faint small" style="margin-top:-8px;margin-bottom:14px">Ridden on the trainer in {APP_SHORT_NAME}, not sent to your devices: {trainerOnlyWhy(w)}{outdoorDay ? ' Your plan has you outdoors on this day, and this ride needs the trainer.' : ''}{playerOffered() ? '' : ` ${TRAINER_ONLY_ELSEWHERE}`}</p>}
      {plannedEntry && (<>
        <p class="faint small" style="margin-top:-8px;margin-bottom:14px">Planned for {fmtDate(plannedEntry.date)}{plannedEntry.note ? ` · ${plannedEntry.note}` : ''}.{plannedEntry.status !== 'completed' && !w.trainerOnly && <span style="display:block;margin:8px 0"><SendButton w={w} entry={plannedEntry} profile={profile} plans={plans} /></span>}<span style="display:block;margin:8px 0 0 -6px">{changeButtons}{plannedEntry.status !== 'completed' && canDownload && <button class="btn sm" style="margin-left:6px" onClick={() => setDownloading(true)}>Download workout file</button>} <button class="btn sm quiet" onClick={async () => { if (await removeSession(data, plannedEntry)) goBack(backHref); }}>Remove from the calendar</button></span></p>
        {plannedEntry.status === 'sent' && !w.trainerOnly && <div style="margin:-8px 0 14px"><AfterSend entry={plannedEntry} /></div>}
        {reasonFor(plannedEntry, w) && <p style="margin:-6px 0 14px;font-size:15px"><b>Why it’s on your plan:</b> {reasonFor(plannedEntry, w)}</p>}
      </>)}

      <section class="section">
        <h2>Steps</h2>
        {isStc ? <StcSteps setup={stcSetup} profile={profile} /> : <>
        {w.test === 'ramp' ? <p class="faint small" style="margin:4px 0 8px">{words.climb} The trainer holds each step. You choose the step size in the ride player. {words.steps}</p>
        : (knownFtp(profile) || knownLthr(profile)) ? <p class="faint small" style="margin:4px 0 8px">Each step's targets {[knownFtp(profile) && `in watts (FTP ${profile.ftp})`, knownLthr(profile) && `in beats per minute (threshold ${profile.lthr}, through your zone tables)`].filter(Boolean).join(' and ')}{breathZones(profile) && w.bases.includes('hr') ? <>, and as breathing: a share of your second breathing threshold ({Math.round(profile.vt2Ve!)} L/min) and liters a minute, for riding by breathing in the ride player</> : null}.{knownFtp(profile) && knownLthr(profile) && w.bases.includes('hr') && w.bases.includes('power') ? ' When you send the ride to a device, you choose which of the two it shows.' : ''}{byCadence}</p>
        : <p class="faint small" style="margin:4px 0 8px">Each step shows its zone. Your FTP and threshold heart rate are not known yet, so there are no watts or beats per minute: ride each zone by feel ({FEEL_WORDS}). {whatFinds(profile)}{byCadence}</p>}
        {hasTwoVersions(w) && <VersionPick watts={!!knownFtp(profile)} w={w} where={where} set={setLook} />}
        <StepsTable explained={isRamp || neither} blocks={drawn.blocks} basis={basis} profile={profile} breath={w.bases.includes('hr')} />
        </>}
      </section>

      {plannedEntry && plannedEntry.status === 'completed' && (
        <section class="section">
          <h2>Done</h2>
          <div style="margin-top:8px"><SessionLog planned={plannedEntry} workout={w} rider={profile} defaultMinutes={Math.round(s.seconds / 60)} recording={recording} units={units} miles={milesOn} history={doneHistory(data.planned, data.edits)} /></div>
        </section>
      )}
      {plannedEntry && plannedEntry.status !== 'completed' && (
        <section class="section">
          <h2>Rode it without a device?</h2>
          <p class="faint small" style="margin:4px 0 8px">{w.test ? testMatches(w.test) : 'A ride in the ride player, or a recording brought in from your device, completes this session by itself. Use this only when nothing recorded it.'}</p>
          <SessionLog planned={plannedEntry} workout={w} rider={profile} defaultMinutes={Math.round(s.seconds / 60)} units={units} miles={milesOn} history={doneHistory(data.planned, data.edits)} />
        </section>
      )}

      {!w.trainerOnly && <section class="section">
        <button class="btn quiet sm" style="margin-left:-10px" onClick={() => setShowText(!showText)}>{showText ? 'Hide' : 'Show'} what is sent to your devices</button>
        {showText && (() => { const c = plannedEntry?.status === 'sent' ? onGarmin(plannedEntry, w, plans) : sendDefault(plannedEntry ?? { date: today() }, w, profile.basis, plans, !!profile.preferBreath && canSendByBreath(w, profile, breathTable)); return <><p class="faint small" style="margin:8px 0 0">{plannedEntry?.status === 'sent' ? 'As it was sent' : connected ? 'As Send to my devices sends it' : 'As a bike computer or watch gets it'}: {sendWords(c)}.</p><div class="panel small sent-steps" style="margin-top:6px">{(() => { const x = shapedForSend(w, c.basis, profile, breathTable, c.where); return sentGroups(x.workout, x.targets, rideLadders(profile)).map((g, i) => <div key={i}>{g.times > 1 && <p style="margin:6px 0 2px"><b>{g.name ? `${g.name}, ` : ''}{g.times} times:</b></p>}<ul style={`margin:0 0 4px;padding-left:${g.times > 1 ? 34 : 18}px`}>{g.steps.map((st, j) => <li key={j}><b>{st.name}</b>: {st.time}, {st.target}</li>)}</ul></div>); })()}</div></>; })()}
      </section>}
      {changeSheet}
      {downloadSheet}
      {adding && <AddToDate w={w} basis={basis} onClose={() => setAdding(false)} />}
    </div>
  );
}


/** Why a ride the player alone can run is not sent to a bike computer. */
export const trainerOnlyWhy = (w: Pick<Workout, 'test'>): string => (w.test === 'ramp' || w.test === 'stc'
  ? 'a workout on a bike computer or watch is a fixed list of steps, and this one goes on until you can’t.'
  : 'the trainer has to hold each of its steps at a set wattage.');

/** Strength, mobility and walk sessions: the checklist is the player. */
function SessionScreen({ w, backHref, planned, recording, history, units, milesOn, basis, maxHr, lthr, hr, thresholdPace, onRemove, changeButtons, changeSheet, onDownload }: { w: NonNullable<ReturnType<typeof findWorkout>>; backHref: string; planned?: PlannedWorkout; recording?: Ride; history: PlannedWorkout[]; units: 'imperial' | 'metric'; milesOn: boolean; basis: 'power' | 'hr'; maxHr: number; lthr: number; hr?: HrProfile; thresholdPace?: number; onRemove?: () => void; changeButtons?: ComponentChildren; changeSheet?: ComponentChildren; onDownload?: () => void }) {
  const { connected } = useSyncState();
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const setSendMsg = toast;
  async function sendWalk() {
    if (!planned) return;
    const c = await credentials();
    if (!c) { setSendMsg({ ok: false, text: 'Sending a session straight to a bike computer or watch goes through Intervals.icu, which is not connected. You can connect it in Settings, or save the session as a file under Settings, Export to other apps.' }); return; }
    setSending(true);
    try {
      const again = planned.status === 'sent';
      await sendPlanned(c, { ...planned, basis }, w, hr ?? { maxHr, lthr });
      notify();
      setSendMsg({ ok: true, text: again ? 'Sent again: Intervals.icu replaces the copy it passed to your devices at its next upload.' : w.kind === 'strength' || w.kind === 'mobility' ? 'Sent to Intervals.icu. It goes as an indoor ride so each step\'s name shows on the device (some show step names only for rides); the recording is filed here as what it really was.' : 'Sent to Intervals.icu. It passes it to the devices you\'ve connected there; each picks it up at its next sync.' });
    } catch (e) { setSendMsg({ ok: false, text: `Could not send: ${(e as Error).message}` }); }
    finally { setSending(false); }
  }
  const estimated = Math.round((w.exercises ?? []).reduce((s, e) => s + ((e.holdSeconds ?? 0) * (e.reps === 'each side' ? 2 : 1) + 15) * (e.sets ?? 1) + (e.sets && !e.holdSeconds ? e.sets * 75 : 0), 0) / 60);
  const minutes = w.minutes ?? w.walk?.minutes ?? (estimated || 30);
  return (
    <div>
      <BackLink fallback={backHref} style="margin-left:-10px;margin-bottom:8px" />
      <div class="row" style="gap:10px;margin-bottom:6px"><KindDot kind={w.kind} big /><span class="faint small">{KIND_LABEL[w.kind]} · about {minutes} min{planned ? <> · on the calendar {planned.date === today() ? 'today' : fmtDate(planned.date, { weekday: 'long', month: 'short', day: 'numeric' })}</> : null}{w.estimatedTss ? <span title="About what this session costs you; it counts toward fitness and fatigue the way a ride’s load does."> · {midSentence(oneLoadName())} about {w.estimatedTss}</span> : null}</span></div>
      <div class="row" style="gap:8px;align-items:center"><h1>{w.name}</h1><Star w={w} /></div>
      {planned && <p class="faint small" style="margin-top:4px">Planned for {fmtDate(planned.date)}{planned.note ? ` · ${planned.note}` : ''}.{changeButtons}{onDownload && planned.status !== 'completed' && <button class="btn sm" style="margin-left:6px" onClick={onDownload}>Download</button>}{onRemove && <button class="btn danger sm" style="margin-left:6px" onClick={onRemove}>Remove from the calendar</button>}</p>}
      {planned && reasonFor(planned, w) && <p style="margin:8px 0 0;font-size:15px"><b>Why it’s on your plan:</b> {reasonFor(planned, w)}</p>}
      <p style="margin:14px 0 6px;font-size:15px;line-height:1.6">{w.purpose}</p>
      {w.physiology && <p class="faint small">{w.physiology}</p>}

      {w.walk && (() => {
        const b = walkBand(w.walk, hr);
        const bpm = bandBpm(b, hr);
        const noFloor = hasNoFloor(b);
        return (
        <section class="section">
          <h2>The walk</h2>
          <div class="stats" style="margin-top:10px">
            <div class="stat"><div class="v">{w.walk.minutes}<span class="faint small" style="font-weight:400"> min</span></div><div class="l">Duration</div></div>
            <div class="stat"><div class="v">{capFirst(walkZoneWords(w.walk, hr))}</div><div class="l">heart-rate band on your foot table{noFloor ? ' · no minimum' : ''}</div></div>
            {bpm && <div class="stat"><div class="v">{noFloor ? 'up to ' : `${bpm.low}–`}{bpm.high}</div><div class="l">beats per minute (foot threshold {footLthr(hr ?? { lthr })})</div></div>}
            {w.estimatedTss ? <div class="stat"><div class="v">≈ {w.estimatedTss}</div><div class="l">{midSentence(oneLoadName())}, from the heart-rate band{w.walk.packKg ? ' and pack' : ''}</div></div> : null}
            {w.walk.packKg && <div class="stat"><div class="v">{packWords(w.walk.packKg).split(' ')[0]}<span class="faint small" style="font-weight:400"> {packWords(w.walk.packKg).split(' ')[1]}</span></div><div class="l">Pack weight</div></div>}
          </div>
          <p class="muted small" style="margin-top:10px">{noFloor ? 'No minimum: walk at whatever pace feels steady; the only rule is to slow down if the heart rate climbs past the ceiling. On the flat it drifts up slowly over the walk and may stay in zone 1 the whole way, and that is the walk done right.' : <>{b.zoneLow >= 2.5 ? 'Purposeful: arms swinging, breathing noticeably but still able to talk in short sentences.' : 'Talk-in-full-sentences effort.'} Walks go by heart rate rather than power. Speed and grade are what get the heart rate up, far more than a heavier pack: walk faster or find a hill (or raise the treadmill's grade) until it settles in the band, and back off if it drifts higher.</>}</p>
        </section>
        );
      })()}

      {w.run && (
        <section class="section">
          <h2>The run</h2>
          <table class="steps" style="margin-top:8px">
            <tr><td class="faint small">Step</td><td class="faint small">Time</td><td class="faint small">Heart-rate band</td><td class="faint small r">bpm</td>{thresholdPace ? <td class="faint small r">Pace, as a guide</td> : null}</tr>
            {w.run.steps.flatMap((s, i) => {
              const n = Math.max(1, s.repeat ?? 1);
              const row = (key: string, label: string, sec: number, b: ReturnType<typeof stepBand>) => {
                const bpm = bandBpm(b, hr);
                return (
                <tr key={key}>
                  <td style="white-space:nowrap">{label}</td><td class="num" style="white-space:nowrap">{n > 1 && key.endsWith('w') ? `${n} × ` : ''}{timeWords(sec)}</td><td>{bandZoneWords(b)}</td>
                  <td class="r num">{bpm ? `${hasNoFloor(b) ? 'up to ' : `${bpm.low}–`}${bpm.high}` : '–'}</td>
                  {thresholdPace ? <td class="r num">{paceHint(bandKeyOf(b), thresholdPace, milesOn) ?? '–'}</td> : null}
                </tr>
                );
              };
              const out = [row(`${i}w`, s.label ? s.label.charAt(0).toUpperCase() + s.label.slice(1) : `Step ${i + 1}`, s.seconds, stepBand(s, hr))];
              if (n > 1 && s.recoverSeconds) { const rb = recoveryBand(s, hr); out.push(row(`${i}r`, `  between: ${hasNoFloor(rb) ? 'walk' : 'easy'}`, s.recoverSeconds, rb)); }
              return out;
            })}
          </table>
          <p class="muted small" style="margin-top:10px">Runs go by heart rate, each band a zone on your foot table{footLthr(hr ?? { lthr }) > 0 ? ` (threshold ${footLthr(hr ?? { lthr })} bpm)` : ''}: your device holds you in it. {thresholdPace ? 'The pace column comes from your threshold pace and is only a guide; on hills, heat or tired legs, follow the heart rate.' : 'Set a threshold run pace in Settings to see the pace each band implies.'} Easy means easy: if the heart rate climbs past the band, slow down or walk.</p>
        </section>
      )}

      {w.exercises && (
        <section class="section">
          <h2>{w.kind === 'strength' ? 'Exercises' : 'Stretches'}</h2>
          <div class="stack" style="margin-top:10px">
            {w.exercises.map((e, i) => (
              <div class="panel ex-panel" key={i} style="padding:12px 14px">
                <ExercisePictures name={e.name} cue={e.cue} />
                <div class="ex-text">
                <div class="row between">
                  <b>{e.name}</b>
                  <span class="num small muted">{e.sets ? `${e.sets} × ` : ''}{e.reps ?? (e.holdSeconds ? `${e.holdSeconds} s${e.sets ? '' : ' hold'}` : '')}</span>
                </div>
                {e.load && <div class="small" style="margin-top:4px;color:var(--ink-2)">{e.load}</div>}
                {w.kind === 'strength' && planned?.status !== 'completed' && (() => { const last = lastDone(e.name, history, planned?.date ?? today()); return last ? <div class="small" style="margin-top:4px;color:var(--accent)">Last time: {weightText(last)} · {setsText(last)} · {fmtDate(last.date)}</div> : null; })()}
                <div class="small" style="margin-top:6px;line-height:1.45">{e.cue}</div>
                {e.why && <div class="faint small" style="margin-top:4px;line-height:1.4">{e.why}</div>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* For a rider who has connected the service a send goes through, and no one else (24 Dec 2026): the ride's page leaves its Send out in the same way. */}
      {planned && w.kind !== 'ride' && planned.status !== 'completed' && (connected || planned.status === 'sent') && (
        <section class="section">
          <h2>On your devices</h2>
          <p class="muted small" style="margin:4px 0 8px">{planned.status === 'sent' ? `${sentWords(planned)} ${w.kind === 'walk' ? 'It goes to your devices as a walking workout with the heart-rate target.' : w.kind === 'run' ? 'It goes to your devices as a running workout with each step and its heart-rate band.' : 'It goes to your devices as a step-by-step workout; start it from the device\u2019s workouts. The recording comes back here through Intervals.icu.'}` : w.kind === 'walk' ? 'Send it as a walking workout with the heart-rate target, so the watch or head unit guides the effort and records it; the recording then comes back through Intervals.icu like a ride.' : w.kind === 'run' ? 'Send it as a running workout: the watch shows each step with its heart-rate band and moves you on. The recording comes back through Intervals.icu and is matched to this session.' : w.kind === 'strength' ? 'Send it as a step-by-step strength workout: the watch names each exercise with its reps and load, each set ends when you press lap, and each rest counts down. The recording comes back through Intervals.icu and is matched to this session.' : 'Send it as a timed stretching routine: the watch names each stretch and counts the hold down, then moves you on. The recording comes back through Intervals.icu and is matched to this session.'}</p>
          <FootSend planned={planned} sending={sending} onSend={() => void sendWalk()} />
          {planned.status === 'sent' && <AfterSend entry={planned} />}
          {w.kind === 'run' && (
            <details style="margin-top:10px"><summary class="small muted">What the watch will show, step by step</summary>
              <pre class="panel small" style="white-space:pre-wrap;margin-top:8px;font-family:inherit">{runEvent(w, planned.date, hr ?? { maxHr, lthr }).description.split('\n').slice(2).join('\n')}</pre>
              <p class="faint small">Percentages are of your threshold heart rate on foot ({footLthr(hr ?? { lthr })} bpm), which is how Intervals.icu and your devices take heart-rate targets; the app's bands are zones on your foot table, so the percentages come straight from it.</p>
            </details>
          )}
          {w.kind !== 'walk' && w.kind !== 'run' && (
            <details style="margin-top:10px"><summary class="small muted">What the watch will show, step by step</summary>
              <pre class="panel small" style="white-space:pre-wrap;margin-top:8px;font-family:inherit">{sessionSteps(w).map((l) => /^\d+x$/.test(l) ? `${plural(Number(l.slice(0, -1)), 'set')} of:` : l.replace(/^- /, '  ')).join('\n')}</pre>
              <p class="faint small">"Press lap" steps end when you press the lap button; the time after a set is only the estimate the plan uses. Rests and holds count down on the watch. Repeated sets appear as repeats.</p>
            </details>
          )}
        </section>
      )}
      {planned && (
        <section class="section">
          <h2>{planned.status === 'completed' ? 'Done' : 'Or log it by hand'}</h2>
          <div style="margin-top:8px"><SessionLog planned={planned} workout={w} defaultMinutes={minutes} recording={recording} units={units} miles={milesOn} history={history} /></div>
        </section>
      )}

      <div class="row wrap" style="margin-top:22px;gap:8px">
        {!planned && <button class="btn primary" onClick={() => setAdding(true)}>Add to a date</button>}
        {w.source === 'mine' ? <a class="btn" href={`#/build/${w.id}`}>Edit</a> : <a class="btn" href={`#/build?copy=${w.id}`}>Copy and edit</a>}
        {onDownload && !(planned && planned.status !== 'completed') && <button class="btn" onClick={onDownload}>Download</button>}
        {byPlan(planned) && <span class="faint small" style="align-self:center">built by the plan</span>}
      </div>
      {adding && <AddToDate w={w} basis={basis} onClose={() => setAdding(false)} />}
      {changeSheet}
    </div>
  );
}

/**
 * The ride's two versions (Build 2, 23 Dec 2026): the same ride with ranges for a trainer, or wider ones for a road, where
 * steps too close to tell apart are ridden as one. Looking at the other changes nothing about the day or the send.
 */
function VersionPick({ w, where, set, watts }: { /** The rider has an FTP, so the ranges are in watts. */ watts: boolean; w: Workout; where: Where; set: (w: Where) => void }) {
  // The words about a ride are written for the trainer's steps; where the road's are different ones, the page says so.
  const road = w.road ? ' This ride has steps of its own for the road, a little different from the description above.' : sameStepsOnRoad(w) ? '' : ' Steps too close to tell apart on a road are joined, so there are fewer than the description above says.';
  return (
    <div class="send-row" style="margin:0 0 10px">
      <div class="seg" role="group" aria-label="Version">{(['trainer', 'outdoor'] as Where[]).map((x) => <button key={x} class={where === x ? 'on' : ''} aria-pressed={where === x} onClick={() => set(x)}>{WHERE_NAME[x]}</button>)}</div>
      <span class="faint small" style="flex:1;min-width:200px">{where === 'outdoor' ? `For riding outdoors: ${watts ? `wider ranges, at least ${LEAST_WATTS.outdoor} watts, and ` : ''}your average over each step is what counts.${road}` : watts ? `For a trainer: each range is at least ${LEAST_WATTS.trainer} watts wide. When the trainer holds the power, it holds the middle.` : 'For riding indoors, where nothing interrupts a step.'}</span>
    </div>
  );
}

/** Whether a plan put this session on the calendar, and the rider has not put it there or changed it themselves (25 Dec 2026): how the workout is stored does not say. */
const byPlan = (p?: Pick<PlannedWorkout, 'planId' | 'replacedAt'> | null): boolean => !!p?.planId && !p.replacedAt;

/**
 * A word on a ride that is best indoors (9 Nov 2026, Part C): why, or the nearest Library ride of the same purpose that
 * rides well outdoors.
 */
function OutdoorNote({ w, profile, outdoorDay }: { w: Workout; profile: Profile; outdoorDay: boolean }) {
  const t = tagsOf(w);
  if (w.trainerOnly) return null;
  if (w.indoorWhy) return <p class="faint small" style="margin-top:6px"><b>Trainer only:</b> {trainerOnlyWords(w, outdoorDay)}</p>;
  if (t.outdoor !== 'indoor') return null;
  const alt = LIBRARY.filter((x) => x.id !== w.id && tagsOf(x).purpose === t.purpose && tagsOf(x).outdoor === 'well' && w.bases.some((b) => x.bases.includes(b)) && proposes(x, profile))
    .sort((a, b) => Math.abs(tagsOf(a).minutes - t.minutes) - Math.abs(tagsOf(b).minutes - t.minutes))[0];
  return <p class="faint small" style="margin-top:6px"><b>Best on the trainer:</b> its quick changes can't be followed on an open road.{alt ? <> For a road ride, <a href={`#/workout/${alt.id}?from=library`}>{alt.name}</a> ({alt.subtitle ?? PURPOSE_LABEL[t.purpose]}) does a similar job.</> : null}</p>;
}

/** Send for a walk, run, strength or mobility session: the same words and the same "where it goes" line as a ride's Send. */
function FootSend({ planned, sending, onSend }: { planned: PlannedWorkout; sending: boolean; onSend: () => void }) {
  const dest = useDestinations();
  const sent = planned.status === 'sent';
  if (!sent && dest.kind === 'ok' && !dest.d.receiving.length) return <NothingReceives state={dest} busy={sending} onAnyway={onSend} />;
  return (
    <span class="send-wrap">
      {sent ? <button class="btn" onClick={onSend} disabled={sending} title="Intervals.icu replaces the copy it passed to your devices">{sending ? 'Sending…' : 'Send again'}</button>
        : <button class="btn primary" onClick={onSend} disabled={sending}>{sending ? 'Sending…' : SEND_LABEL}</button>}
      {!sent && <SendWhereLine state={dest} date={planned.date} />}
    </span>
  );
}
