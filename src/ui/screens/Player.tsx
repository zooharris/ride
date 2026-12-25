import { metricNames } from '../../engine/metrics';
import { plural } from '../../engine/plural';
import { rideLoad } from '../../engine/metrics';
import { coachSharesHealth, forCoach } from '../../coach/gate';
import { canGoBack, goBack, replaceRoute } from '../router';
import { appKind, inApp, thisDevice } from '../../shell';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { brShown } from '../../engine/breathThresholds';
import type { ComponentChildren } from 'preact';
import type { AppData } from '../store';
import { allWorkouts, findWorkout } from '../store';
import { hrAlternatives } from '../../player/alternatives';
import type { Basis, PlannedWorkout, Profile, Workout, WorkoutStep } from '../../engine/types';
import { cadenceBeside, clock, flattenSteps, formatDuration, guideWatts, stepBreath, stepIntensity, stepTargets, workoutStats } from '../../engine/workout';
import { rideVersion } from '../../engine/ranges';
import { addDays, today } from '../../engine/load';
import { fmtDate } from '../derived';
import { WorkoutProfile, ZONE_VAR } from '../Profile';
import { Logo } from '../Brand';
import { Empty } from '../PageHead';
import { getSetting, setSetting } from '../../data/db';
import { buildTimeline, laidOut, rampAbout, RAMP_STEP, rampRef, rampWords, wattsOnly, zoneSaid } from '../../player/timeline';
import { RAMP_STEPS, useRampStep } from '../useRampStep';
import { getRecording, patchRecording, unfinishedRides } from '../../player/rides';
import type { Recording } from '../../player/types';
import type { TrainerMode } from '../../player/engine';
import { clearRide, currentRide, leaveRide, startRide } from '../rideController';
import { inOtherWindow } from '../../player/inHand';
import { LESSONS, withLessons } from '../../library/cueKinds';
import { aiCues } from '../../coach/rideCues';
import { coachConfig } from '../coachConfig';
import { Riding, RideDone, useRide } from './RideScreens';
import { bluetoothAvailable } from '../../player/ble/web';
import { platform, phoneScreen } from '../../player/platform';
import { usePadUpright } from '../usePad';
import { TrainerSeg } from '../TrainerSeg';
import { breathBand } from '../../player/timeline';
import { bestWords, targetWords } from '../../player/shown';
const mmss = (sec: number) => clock(Math.max(0, Math.round(sec)));
import { APP_SHORT_NAME } from '../../appName';
import { addSensor, addSimulated, breathDetails, connectSaved, disconnect, getSensors, getSlots, knownNow, loadSlots, madeUp, restoreSaved, savedDevices, setRiderNumbers, setSlot, SIM_KEY, subscribe, wakeStrap, WAKE_WORDS, type SensorState, type WakeStep } from '../../player/hub';
import { breathQuiet, pickSources, type Metric, type Supplied } from '../../player/sources';
import { breathBlocked, chooseBreathMode, chooseFreeMode, chooseMode, type ModeChoice } from '../../player/mode';
import { breathZones } from '../../engine/zones';
import { BREATH_OPTIONAL, BREATH_QUIET, cleanName, FIND_KIND, FIND_WORDS, KIND_NOUN, optionsFor, pillFor, SLOT_BRIEF, SLOT_CAPTION, slotView, WAKE, type Slot } from '../../player/devices';
import { toast } from '../Toast';
import { miles } from '../../engine/units';
import { sameSessionName } from '../../engine/units';
import { isUnknown, knownFtp, numbersToFind } from '../../engine/known';
import { gateWords, StcSteps } from '../StcTest';
import { proposes, usePracticeSetup, useStcGate } from '../stcService';
import { easyWatts, effortWatts } from '../../player/stcTest';
import { useDialog } from '../useDialog';

/** The connected sensors, redrawn as readings arrive and once a second so a sensor that falls silent shows it. */
export function useSensors(): { sensors: SensorState[]; now: number } {
  const [state, setState] = useState({ sensors: getSensors(), now: Date.now() });
  useEffect(() => {
    const tick = () => setState({ sensors: getSensors(), now: Date.now() });
    // The remembered devices and the rider's choices load once; the boxes redraw when they arrive.
    void Promise.all([savedDevices(), loadSlots()]).then(tick);
    const off = subscribe(tick);
    const t = setInterval(tick, 1000);
    return () => { off(); clearInterval(t); };
  }, []);
  return state;
}

/** Back to the page the player was opened from; opened with nothing behind it, to Today. */
function back(): void {
  goBack('today');
}

/**
 * The ride player, before the ride (spec screen 1, as redesigned 27 Oct): the
 * workout on the left; on the right, "Your devices" (a box per kind of device,
 * its numbers live), how the ride runs, and Start. Reached from "Ride indoors on the trainer"
 * (#/play/planned/<id>) or a ride's page (#/play/workout/<id>). It has the
 * whole window, without the app's menu.
 */
export function Player({ data, parts }: { data: AppData; parts: string[] }) {
  const pad = usePadUpright();
  const profile = data.profile!;
  const [, how, id] = parts;
  const planned = how === 'planned' ? data.planned.find((p) => p.id === id) : undefined;
  const workout = planned ? findWorkout(data.mine, planned.workoutId) : how === 'workout' && id ? findWorkout(data.mine, id) : undefined;
  const [sim, setSim] = useState(false);
  useEffect(() => { getSetting<boolean>(SIM_KEY, false).then(setSim); }, []);
  useEffect(() => {
    setRiderNumbers({ ftp: profile.ftp, lthr: profile.lthr, restingHr: profile.restingHr, maxHr: profile.maxHr });
    if (bluetoothAvailable()) void restoreSaved();
  }, [profile.ftp, profile.lthr, profile.restingHr, profile.maxHr]);

  const ride = useRide();
  // A finished ride's summary belongs to the address it was ridden at. Any other ride opened here starts clean
  // (24 Dec 2026: a ramp test's summary, left by its address and not by Done, stood in the way of the next test).
  const at = parts.join('/');
  const old = !!ride && ride.engine.phase === 'finished' && ride.at !== at;
  useEffect(() => { if (old) clearRide(); }, [old]);
  useEffect(() => () => { void leaveRide(); }, []);
  // Opened straight at a ride's address after the browser closed in the middle of one: Today comes first, where the ride
  // left behind is offered to be saved.
  useEffect(() => {
    if (canGoBack() || how === 'recovered') return;
    void unfinishedRides(currentRide()?.rec.id).then((r) => { if (r.left.length && !currentRide()) replaceRoute('today'); }).catch(() => undefined);
  }, []);
  const [recovered, setRecovered] = useState<Recording | null | undefined | 'elsewhere'>(undefined);
  useEffect(() => {
    if (how !== 'recovered' || !id) return;
    // A ride the browser closed in the middle of: it ends where the recording stopped.
    getRecording(id).then(async (r) => {
      if (r && (await inOtherWindow())(r)) { setRecovered('elsewhere'); return; }
      if (r && r.status === 'recording') { r = { ...r, status: 'finished' }; await patchRecording(r.id, { status: 'finished' }); }
      setRecovered(r ?? null);
    });
  }, [how, id]);

  if (ride && !old) {
    // The STC test is ridden and drawn against the FTP its ramp test gave, and a ramp test against its own fixed watts
    // while there is no FTP: the screen's targets and the trainer's come from the one setup.
    if (ride.engine.phase !== 'finished') return <Riding ride={ride} profile={ride.setup.workout?.test ? ride.setup.profile : profile} rider={profile} />;
    return <RideDone key={ride.rec.id} rec={ride.rec} workout={ride.setup.workout} planned={ride.setup.planned} timeline={ride.timeline} profile={profile} stamp={data.rides} />;
  }
  if (how === 'recovered') {
    if (recovered === undefined) return <Frame><div class="pl-empty" /></Frame>;
    if (recovered === 'elsewhere') return <Frame><div class="pl-empty"><Empty title="This ride is open in another window" action={<button class="btn" onClick={back}>Back</button>}>Go to the window it is being ridden in to carry on, end it or save it.</Empty></div></Frame>;
    if (!recovered) return <Frame><div class="pl-empty"><Empty title="That ride isn't here" action={<button class="btn" onClick={back}>Back</button>}>It has already been saved or discarded.</Empty></div></Frame>;
    const w = recovered.workoutId ? findWorkout(data.mine, recovered.workoutId) : undefined;
    const p = recovered.plannedId ? data.planned.find((x) => x.id === recovered.plannedId) : undefined;
    return <RideDone key={recovered.id} rec={recovered} workout={w} planned={p} timeline={w ? buildTimeline(w, profile, { rampStep: recovered.rampStep, rampEndAt: recovered.rampEndAt, stc: recovered.stc, openEnds: recovered.openEnds }) : []} profile={profile} recovered />;
  }
  const bt = bluetoothAvailable();
  if (!bt && !sim) return <Frame><NoBluetooth /></Frame>;
  if (how === 'free') return <Frame fit bare={phoneScreen() || pad}><FreePre profile={profile} sim={sim} bt={bt} /></Frame>;
  if (!workout || workout.kind !== 'ride') {
    return <Frame><div class="pl-empty"><Empty title="That ride isn't here" action={<button class="btn" onClick={back}>Back</button>}>It may have been removed from your calendar or your workouts on another device.</Empty></div></Frame>;
  }
  return <Frame fit bare={phoneScreen() || pad}><PreRide key={`${planned?.id ?? ""}:${workout.id}`} workout={workout} planned={planned} profile={profile} sim={sim} bt={bt} mine={data.mine} history={rideHistory(data, workout)} historyNoHealth={rideHistory(forCoach(data, false), workout)} /></Frame>;
}

function Frame({ children, fit, bare }: { children: ComponentChildren; fit?: boolean; bare?: boolean }) {
  // On a phone the screen before the ride has its own short heading, so every point of height goes to the ride (26 Nov 2026).
  if (bare) return <div class="player fit pp-frame">{children}</div>;
  return (
    <div class={`player${fit ? ' fit' : ''}`}>
      <header class="pl-head">
        <Logo height={54} tag="below" />
        <span class="pl-head-sep" />
        <span class="pl-head-name">Ride player</span>
        <span style="flex:1" />
        <button class="btn quiet" onClick={back}>‹ Back</button>
      </header>
      {children}
    </div>
  );
}

function NoBluetooth() {
  const where = platform();
  const [head, text] = appKind() === 'ios'
    ? [`${APP_SHORT_NAME} can't reach Bluetooth on ${thisDevice()}`, <>So it can't talk to a smart trainer or sensors here. Check that Bluetooth is turned on in the Settings app, and that {APP_SHORT_NAME} is allowed to use it (Settings, then {APP_SHORT_NAME} in the list of apps), then open {APP_SHORT_NAME} again.</>]
    : inApp()
    ? ['The app can’t reach Bluetooth on this computer', <>So it can't talk to a smart trainer or sensors here. Check that Bluetooth is turned on, and that {APP_SHORT_NAME} is allowed to use it (on a Mac: System Settings, Privacy &amp; Security, Bluetooth), then open {APP_SHORT_NAME} again.</>]
    : where === 'iphone'
    ? ['Riding with a trainer needs a computer or an iPad', <>An iPhone's browsers can't reach Bluetooth, so they can't talk to a smart trainer or sensors. Open {APP_SHORT_NAME} in <b>Chrome</b> or <b>Edge</b> on a computer (Mac, Windows or Chromebook), or in the free <b>Bluefy</b> browser on an iPad.</>]
    : where === 'ipad'
      ? ['Riding with a trainer on an iPad needs the Bluefy browser', <>Safari on an iPad can't reach Bluetooth, so it can't talk to a smart trainer or sensors. Open {APP_SHORT_NAME} in the free <b>Bluefy</b> browser on this iPad, or in <b>Chrome</b> or <b>Edge</b> on a computer.</>]
      : ['Riding with a trainer needs Chrome or Edge', <>This browser can't reach Bluetooth, so it can't talk to a smart trainer or sensors. Open {APP_SHORT_NAME} in <b>Chrome</b> or <b>Edge</b> on this computer (Mac, Windows or Chromebook).</>];
  return (
    <div class="pl-empty">
      <div class="panel" style="max-width:560px">
        <h2 style="margin-top:0">{head}</h2>
        <p class="muted">{text}</p>
        <p class="muted small">Everything else in the app works here as usual. To try the player without a trainer, turn on <b>Practice with a simulated trainer</b> in Settings.</p>
        <div class="row" style="margin-top:12px"><button class="btn" onClick={back}>Back</button><a class="btn quiet" href="#/help?s=player">Help</a></div>
      </div>
    </div>
  );
}

// ── The workout, left ───────────────────────────────────────────────────────

/** The rider's recent riding in a few lines, for the AI that writes the ride's cues (B6): what the coach already uses. */
export function rideHistory(data: AppData, w: Workout): string[] {
  const since = addDays(today(), -21);
  const lines = data.rides.filter((r) => r.date >= since).slice(0, 12).map((r) => `${r.date}: ${r.name}, ${Math.round(r.seconds / 60)} min${rideLoad(r) ? `, training load ${Math.round(rideLoad(r)!)}` : ''}`);
  const last = data.planned.filter((p) => p.status === 'completed' && (p.workoutId === w.id || sameSessionName(findWorkout(data.mine, p.workoutId)?.name ?? '', w.name))).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (last) lines.unshift(`Last rode this same workout on ${last.date}.`);
  return lines;
}

/** A ride whose number is not known yet (25 Dec 2026): set-up promises that it is ridden by feel, so it starts, whatever is connected. */
const feelSays = (sources: Partial<Record<Metric, Supplied>>): string => `You ride by feel, with your gears: each step says how hard it should feel.${sources.watts || sources.bpm || sources.speedKmh ? '' : ' Nothing is connected, so the ride records its time and nothing else.'}`;
const LTHR_SAYS = 'You set the effort yourself, with your gears. The trainer does not hold a target.';

/**
 * What the player opens on: the rider's default where the ride works by it, unless only the other has a number to ride to.
 * With neither number known, the one that the plan's test finds (25 Dec 2026): a rider with a power meter was told here that
 * their threshold heart rate was missing, while their plan and the ride's page sent them to the Ramp Test for their FTP.
 */
export function startsOn(bases: Basis[], usual: Basis, profile: Profile): Basis {
  const has = (b: Basis) => !isUnknown(profile, b === 'power' ? 'ftp' : 'lthr'), first = bases.includes(usual) ? usual : bases[0];
  const found = numbersToFind(profile), finds: Basis | undefined = found && 'test' in found ? (found.test === 'ramp' ? 'power' : 'hr') : undefined;
  return has(first) ? first : bases.find(has) ?? (finds && bases.includes(finds) ? finds : first);
}

function PreRide({ workout: given, planned, profile, sim, bt, mine, history, historyNoHealth }: { workout: Workout; planned?: PlannedWorkout; profile: Profile; sim: boolean; bt: boolean; mine: Workout[]; history: string[]; historyNoHealth: string[] }) {
  // The ride's cues are made ready here, before it starts (12 Nov 2026, B5 and B6): the next lessons in turn, and
  // with an AI connected (and the setting on) the cues reworded for this rider. Start never waits for the AI: after
  // ten seconds, or on any error, or if Start is pressed first, the ride has its written cues.
  const [prepared, setPrepared] = useState<{ workout: Workout; by: 'ai' | 'written'; used: number; from: number }>({ workout: given, by: 'written', used: 0, from: 0 });
  const started = useRef(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const from = await getSetting<number>(LESSON_NEXT, 0);
      const l = withLessons(given, from);
      if (!alive) return;
      setPrepared({ workout: l.workout, by: 'written', used: l.used, from });
      if (given.test === 'stc') return;
      if (!(await getSetting<boolean>(PREF.aiCues, DEFAULT_PREFS.aiCues))) return;
      const cfg = await coachConfig();
      if (!cfg || !alive) return;
      // The coach's gate for Apple Health (coach/gate): activities from it go to the coach only with the rider's yes.
      const r = await aiCues(cfg, l.workout, (await coachSharesHealth()) ? history : historyNoHealth);
      if (alive && r && !started.current) setPrepared({ workout: r.workout, by: 'ai', used: l.used, from });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given.id]);
  const workout = prepared.workout;
  const allowsHr = workout.bases.includes('hr');
  // Power or heart rate (10 Nov 2026 evening): chosen here, on the opening screen, starting on the rider's default
  // whatever page the player was opened from and however the ride was sent.
  // Where that one's number is not known and the other's is, on the other (24 Dec 2026): it is the one there are targets for.
  const [basis, setBasis] = useState<Basis>(() => startsOn(workout.bases, profile.basis, profile));
  const { sensors, now } = useSensors();
  const sources = pickSources(sensors, now, getSlots());
  // Step 5 (11 Nov 2026): Breathing, offered when a breathing strap is connected; it can be pressed when the ride
  // works by heart rate and the rider has breathing zones. A rider whose default is Breathing starts on it once the strap is there.
  const strapOn = sensors.some((x) => x.kind === 'breath' && x.status === 'connected');
  const whyNotBreath = breathBlocked(allowsHr, !!breathZones(profile));
  const [byBreath, setByBreath] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched && profile.preferBreath && strapOn && !whyNotBreath && !workout.test) setByBreath(true); }, [strapOn, touched]);
  useEffect(() => { if (!strapOn) setByBreath(false); }, [strapOn]);
  const pick = (b: 'power' | 'hr' | 'breath') => { setTouched(true); setByBreath(b === 'breath'); if (b !== 'breath') setBasis(b); };
  const ramp = workout.test === 'ramp', isTest = !!workout.test || workout.family === 'test';
  const [rampStep, pickRampStep] = useRampStep(ramp);
  // The Ramp Test is drawn as it will be ridden at the chosen step, as far as a typical rider gets; it goes on until the rider stops.
  // A number the rider doesn't know yet (13 Nov 2026): the ramp starts at its fixed first step, as with no FTP, and
  // no target is built on a stand-in.
  const ftpKnown = !isUnknown(profile, 'ftp'), lthrKnown = !isUnknown(profile, 'lthr');
  // The number this ride's targets are built on, when the rider doesn't know it yet. A test is still ridden (it is how
  // the number is found) with the trainer not holding a target, and any other ride goes by feel.
  const unknownNumber: 'ftp' | 'lthr' | undefined = ramp || byBreath ? undefined : basis === 'power' ? (ftpKnown ? undefined : 'ftp') : (lthrKnown ? undefined : 'lthr');
  const byFeel = !!unknownNumber && !isTest;
  const choice: ModeChoice = byFeel ? { says: feelSays(sources) } : byBreath ? chooseBreathMode(sensors, sources) : chooseMode(basis, sensors, sources, allowsHr);
  const rampFtp = ftpKnown ? profile.ftp : 0;
  // The STC test (Build 1, Stage 3): set from the rider's last ramp test; on the simulated trainer, a practice run.
  const isStc = workout.test === 'stc';
  // The threshold heart-rate test is ridden by effort, whatever the number was before: nothing holds the rider to it.
  const isLthr = workout.test === 'lthr';
  const gate = useStcGate(isStc), practice = usePracticeSetup(isStc && sim, profile);
  const trainer = sensors.find((x) => x.kind === 'trainer' && x.status === 'connected');
  const asPractice = trainer ? madeUp(trainer) : sim && !gate?.ok;
  const stc = !isStc ? undefined : asPractice ? practice : gate?.ok ? gate.setup : undefined;
  const shown: Workout = laidOut(workout, rampFtp, rampStep), noShares = wattsOnly(workout, rampFtp);
  const shownProfile: Profile = ramp ? { ...profile, ftp: rampRef(rampFtp), unsure: undefined } : profile;
  const s = workoutStats(shown.blocks);
  // The trainer's version, in the rider's own ranges (Build 2, 23 Dec 2026): what the player rides.
  const drawn = rideVersion(shown, 'trainer', ramp || ftpKnown ? shownProfile.ftp : 0);
  const when = planned ? (planned.date === today() ? `Today · ${fmtDate(planned.date)}` : `Planned for ${fmtDate(planned.date)}`) : 'Not on your calendar';
  const power = basis === 'power' && !byBreath;
  // A test measures power, so no other ride stands in for it: no heart-rate alternatives.
  const alternatives = useMemo(() => (allowsHr || workout.test ? [] : hrAlternatives(workout, allWorkouts(mine).filter((w) => proposes(w, profile)), 5)), [workout.id, allowsHr, mine]);
  const prefs = usePrefs();
  const [chosenMode, setMode] = useState<TrainerMode>('erg');
  // By heart rate, "erg" means the trainer adjusts its watts to keep heart rate in each zone.
  const mode: TrainerMode = chosenMode;
  const [scale, setScale] = useState(1);
  const [level, setLevel] = useState(3);
  const setSound = (on: boolean) => { void setSetting(PREF.sound, on); prefs.set({ ...prefs, sound: on }); };
  const startable = isStc ? !!stc && choice.mode === 'erg' && !!trainer?.controllable : byFeel || (byBreath ? (choice.mode === 'breath-self' || choice.mode === 'breath-trainer') : basis === 'power' ? (choice.mode === 'erg' || choice.mode === 'power-self') : (choice.mode === 'hr-self' || choice.mode === 'hr-trainer'));
  // By breathing, the trainer works from watts, which are shares of the FTP: without one, the rider holds each zone with the gears.
  const trainerRuns = !isLthr && (isStc || !unknownNumber) && !(byBreath && !ftpKnown) && (choice.mode === 'erg' || choice.mode === 'hr-trainer' || choice.mode === 'breath-trainer');
  const [open, setOpen] = useState<Slot | null>(null);
  // When the ride can't start, the place where Start would be says why, and opens the box that fixes it.
  const blocked: { head: string; text: string; action?: [string, () => void] } | undefined = startable ? undefined
    : isStc ? (gate && !gate.ok && !asPractice ? (() => { const w = gateWords(gate); return { head: w.head, text: w.text, action: w.ramp ? ['Ramp Test', () => { location.hash = '#/workout/lib-ramp'; }] : undefined }; })()
      : trainer ? { head: 'This test needs a trainer Antogo can control', text: 'The trainer has to hold one set power until you can’t. The one connected can’t be controlled from here.', action: ['Choose another trainer', () => setOpen('trainer')] }
      : { head: 'Connect your trainer to start', text: 'This test needs a trainer Antogo can control: it holds one set power until you can’t.', action: ['Choose your trainer', () => setOpen('trainer')] })
    : byBreath ? { head: 'Waiting for breathing', text: choice.says, action: ['Ride by heart rate instead', () => pick('hr')] }
    : choice.needsPower ? { head: 'This workout needs a power meter', text: 'Connect a power meter, or a smart trainer that measures power, to ride it.', action: ['Choose power', () => setOpen('watts')] }
    : choice.suggestHr ? { head: 'No power source connected', text: 'Connect your trainer or a power meter to ride by power, or ride this workout by heart rate.', action: ['Ride by heart rate', () => setBasis('hr')] }
    : basis === 'hr' ? { head: 'Connect a heart-rate monitor', text: 'This ride is by heart rate: connect a heart-rate sensor, or your watch broadcasting heart rate.', action: ['Choose heart rate', () => setOpen('bpm')] }
    : { head: 'Connect your trainer to start', text: 'Or a power meter: this ride is by power.', action: ['Choose your trainer', () => setOpen('trainer')] };
  const start = () => { started.current = true; if (prepared.used) void setSetting(LESSON_NEXT, (prepared.from + prepared.used) % LESSONS.length); startRide({
    workout, planned, basis: byBreath ? 'power' : basis, byBreath: byBreath || undefined, profile, scale, level, rampStep: ramp ? rampStep : undefined, stc, cuesBy: prepared.by,
    mode: isStc ? 'erg' : trainerRuns ? mode : 'self',
    sound: prefs.sound, autoPause: prefs.autoPause, guard: prefs.guard, smoothing: prefs.smoothing,
  }); };

  // The effort a test measures (24 Dec 2026): said before the ride, as the player says it during it.
  const measured = flattenSteps(drawn.blocks).find((st) => st.letGo);
  const letGoSays = measured ? `For the ${Math.round(measured.seconds / 60)}-minute test ${trainerRuns ? 'the trainer lets go, so that it measures you: ' : ''}ride the ${bestWords(basis)} you can hold evenly for the whole ${Math.round(measured.seconds / 60)} minutes${trainerRuns ? ', using your gears' : ''}.${basis === 'power' && guideWatts(measured, knownFtp(profile)) ? ` If your FTP is right, that is about ${guideWatts(measured, knownFtp(profile))}.` : ''}` : '';

  // On a phone, the screen before the ride is one screen (26 Nov 2026): the ride, your devices, how it runs, Start.
  // The steps, the test's own choice and the longer explanations open over it.
  const [phone] = useState(phoneScreen);
  const pad = usePadUpright();
  const [sheet, setSheet] = useState(false);
  const sheetBox = useDialog(() => setSheet(false), sheet);
  if (phone || pad) {
    const all = flattenSteps(drawn.blocks);
    const zoneIs = (st: WorkoutStep) => zoneSaid(st, shownProfile, byBreath ? 'power' : basis);
    const first = all[0];
    const saved = planned ? 'saved to this session when you finish' : 'saved when you finish';
    const startNote = first && !ramp && !isStc ? `Starts with ${clock(first.seconds)} of ${(first.label ?? 'the first step').toLowerCase()} · ${saved}` : `${saved[0].toUpperCase()}${saved.slice(1)}`;
    const outline = drawn.blocks.map((b) => b.kind === 'step'
      ? { name: b.label ?? `Zone ${zoneIs(b)}`, time: clock(b.seconds), z: b.fixedWatts != null ? 1 : zoneIs(b) }
      : { name: `${b.label ?? 'Set'}${b.times > 1 ? ` × ${b.times}` : ''}`, time: `${clock(b.steps.reduce((a, st) => a + st.seconds, 0))}${b.times > 1 ? ' each' : ''}`, z: Math.max(...b.steps.map((st) => zoneIs(st))) });
    const says = !startable ? (choice.needsPower ? '' : 'Choices for the trainer appear here once what the ride needs is connected.')
      : isStc ? 'The trainer holds one set power. You ride each effort until you can’t.'
      : isLthr ? LTHR_SAYS
      : !trainerRuns ? (choice.mode === 'breath-self' ? 'You ride to each breathing zone with your gears.' : choice.mode === 'hr-self' ? 'You ride to each heart-rate zone with your gears.' : choice.says.replace(/^Ready\.\s*/, ''))
      : byBreath ? (mode === 'erg' ? 'The trainer adjusts its resistance to keep your breathing in each zone.' : 'You ride to each breathing zone with your gears.')
      : !power ? (mode === 'erg' ? 'The trainer adjusts its resistance to keep your heart rate in each zone.' : 'You ride to each heart-rate zone with your gears.')
      : mode === 'erg' ? 'The trainer holds each step’s watts. You just pedal.' : mode === 'resistance' ? 'You hold each step’s watts with your gears, at the resistance you set.' : 'You hold each step’s watts with your gears, on a flat road.';
    const more = trainerRuns && (byBreath || !power)
      ? (mode === 'erg' ? (byBreath ? 'Steps under two minutes are held at steady watts, and the first few minutes are held while Antogo reads your breathing sensor for today.' : 'Steps under three minutes are held at steady watts.') : 'After 20 seconds outside the zone the screen says Reduce intensity or Increase intensity.')
      : startable && !isLthr && !trainerRuns && (choice.mode === 'breath-self' || choice.mode === 'hr-self') ? 'After 20 seconds outside the zone the screen says Reduce intensity or Increase intensity.' : '';
    const beeps = <button class={`pl-switch${prefs.sound ? ' on' : ''}`} role="switch" aria-checked={prefs.sound} aria-label="Beeps before each step" onClick={() => setSound(!prefs.sound)}><i /></button>;
    // An upright iPad has room for every step, named with its length and target (26 Nov 2026).
    const padSteps = pad && !ramp && !isStc ? buildTimeline(drawn, shownProfile).map((st) => {
      const bb = byBreath ? breathBand(st, shownProfile, scale) : undefined;
      return { index: st.index, name: st.name, cadence: cadenceBeside(st.name, st.cadence), seconds: st.seconds, target: bb?.text ?? targetWords(st, basis, shownProfile, scale), colour: ZONE_VAR[zoneIs(st.step) - 1] };
    }) : [];
    return (
      <>
        {!bt && <div class="pl-banner pp-banner">{appKind() === 'ios' ? `${APP_SHORT_NAME} can't reach Bluetooth (check it is on, and allowed for ${APP_SHORT_NAME}, in the Settings app): simulated sensors only.` : "This browser can't reach Bluetooth: only the simulated sensors are available."}</div>}
        <main class={`pp${pad ? ' pad' : ''}`}>
          <div class="pp-ride pl-workout">
            <div class="pp-head">
              <button class="btn quiet" onClick={back}>‹ Back</button>
              <div class="pp-title"><h1>{workout.name}</h1><p>{[planned ? (planned.date === today() ? 'Today' : fmtDate(planned.date)) : undefined, workout.subtitle].filter(Boolean).join(' · ')}</p></div>
            </div>
            <section class="pl-card pp-profile">
              {pad && workout.purpose && <p class="pp-purpose"><b>What this ride is for.</b> {workout.purpose}</p>}
              {isStc ? <><StcFigures setup={stc} /><div class="pp-stc"><StcSteps setup={stc} profile={profile} compact /></div></> : <>
              <div class="pl-figures">
                <div><div class="caption">Duration</div><div class="pl-fig num">{ramp && <small>about </small>}{clock(s.seconds)}</div></div>
                <div><div class="caption">{metricNames().load}</div>{noShares ? <div class="pl-fig nk">not known yet</div> : <div class="pl-fig num">{ramp && <small>about </small>}{s.tss}</div>}</div>
                <div><div class="caption">{metricNames().intensity}</div>{noShares ? <div class="pl-fig nk">not known yet</div> : <div class="pl-fig num">{s.intensityFactor.toFixed(2)}<small> of {power || byBreath ? 'FTP' : 'threshold'}</small></div>}</div>
                {byBreath && profile.vt2Ve
                  ? <div><div class="caption">Second breathing threshold</div><div class="pl-fig num">{Math.round(profile.vt2Ve)}<small> L/min</small></div></div>
                  : <div><div class="caption">{power ? 'Your FTP' : 'Threshold'}</div>{(power ? ftpKnown : lthrKnown) ? <div class="pl-fig num">{power ? profile.ftp : profile.lthr}<small>{power ? ' W' : ' bpm'}</small></div> : <div class="pl-fig nk">not known yet</div>}</div>}
              </div>
              <button class="pp-chart" aria-label="See the steps" onClick={() => setSheet(true)}>
                <WorkoutChart workout={drawn} profile={shownProfile} basis={basis} seconds={s.seconds} known={ramp ? !noShares : (basis === 'power' ? ftpKnown : lthrKnown)} />
              </button>
              <div class="pp-outline">
                {outline.slice(0, outline.length > 3 ? 2 : 3).map((o, i) => <div key={i}><i style={`background:${ZONE_VAR[o.z - 1]}`} /><b>{o.name}</b><span class="num">{o.time}</span></div>)}
                {outline.length > 3 && <div class="faint">and {outline.length - 2} more</div>}
              </div>
              </>}
              {pad && !ramp && !isStc && (
                <div class="pp-padsteps">
                  <div class="caption">The {plural(padSteps.length, 'step')}</div>
                  <div class="pp-padlist" style={`--rows:${Math.ceil(padSteps.length / 2)}`}>
                    {padSteps.map((st) => <div key={st.index}><i style={`background:${st.colour}`} /><b>{st.name}{st.cadence ? <span class="faint num"> · {st.cadence} rpm</span> : null}</b><span class="num">{mmss(st.seconds)} · {st.target}</span></div>)}
                  </div>
                </div>
              )}
              {!isStc && <div class="pp-stepsline">
                <span>{ramp ? `Step size ${rampStep} W · press the chart for more` : `${plural(all.length, 'step')} · press the chart to see ${all.length === 1 ? 'it' : 'them'}`}</span>
                <button class="pp-link" onClick={() => setSheet(true)}>{ramp ? 'The test ›' : <><span class="pp-all">{all.length === 1 ? '1 step' : `All ${all.length} steps`}</span><span class="pp-few">Steps</span> ›</>}</button>
              </div>}
            </section>
          </div>
          <div class="pp-devices">
            <Ready sensors={sensors} sources={sources} profile={profile} sim={sim} bt={bt} allSet={startable} open={open} setOpen={setOpen} />
          </div>
          <div class="pp-right">
            {!choice.needsPower && (
              <section class="pl-card pp-runs">
                <div class="pp-row">
                  <span>Ride by</span>
                  {allowsHr || (strapOn && !workout.test) ? (
                    <div class="seg" role="group" aria-label="Targets by">
                      <button class={power ? 'on' : ''} aria-pressed={power} onClick={() => pick('power')}>Power</button>
                      {allowsHr && <button class={!power && !byBreath ? 'on' : ''} aria-pressed={!power && !byBreath} onClick={() => pick('hr')}>Heart rate</button>}
                      {strapOn && !workout.test && <button class={byBreath ? 'on' : ''} aria-pressed={byBreath} disabled={!!whyNotBreath} title={whyNotBreath} onClick={() => pick('breath')}>Breathing</button>}
                    </div>
                  ) : <b class="pp-only">Power only</b>}
                </div>
                {trainerRuns && !isStc && (
                  <div class="pp-row">
                    <span>Trainer</span>
                    <TrainerSeg modes={['erg', 'resistance', 'free']} value={mode} onPick={setMode} by={power ? 'power' : byBreath ? 'breath' : 'hr'} />
                  </div>
                )}
                {says && <p class="pp-says">{says}{letGoSays && ` ${letGoSays}`}</p>}
                {startable && (
                  <div class="pp-tune">
                    {trainerRuns && mode === 'resistance' ? <div class="pp-pair"><span>Level</span><StepperSmall value={`${level}`} onDown={() => setLevel(Math.max(0, level - 1))} onUp={() => setLevel(Math.min(10, level + 1))} label="resistance level" /></div>
                      : trainerRuns && mode === 'erg' && power && !workout.test ? <div class="pp-pair"><span>Intensity</span><StepperSmall value={`${Math.round(scale * 100)}%`} onDown={() => setScale(Math.max(0.5, Math.round((scale - 0.01) * 100) / 100))} onUp={() => setScale(Math.min(1.5, Math.round((scale + 0.01) * 100) / 100))} label="workout intensity" /></div>
                      : null}
                    <div class="pp-pair pp-beeps"><span><span class="pp-all">Beeps before each step</span><span class="pp-few">Beeps</span></span>{beeps}</div>
                  </div>
                )}
              </section>
            )}
            {blocked ? <Blocked b={blocked} alternatives={choice.needsPower ? alternatives : []} /> : (
              <>
                <button class="btn primary pl-start" onClick={start}>Start ride</button>
                <p class="pl-start-note">{startNote}</p>
              </>
            )}
          </div>
        </main>
        {sheet && (
          <div class="pp-sheet" ref={sheetBox} role="dialog" aria-label="The workout">
            <div class="pp-sheet-head"><div class="pp-title"><h1>{workout.name}</h1><p>{when}</p></div><button class="btn" onClick={() => setSheet(false)}>Close</button></div>
            <div class="pp-sheet-body">
              {prepared.by === 'ai' && <p class="faint small">The cues on this ride were written for you by your AI.</p>}
              {strapOn && whyNotBreath && !workout.test && <p class="faint small">{whyNotBreath}</p>}
              {unknownNumber && isTest && <p class="faint small">Your {unknownNumber === 'ftp' ? 'FTP' : 'threshold heart rate'} is not known yet: this test finds it. Ride the warm-up easy, and the test effort at the {bestWords(basis)} you can hold evenly to its end. The trainer does not hold a target.</p>}
              {says && <p class="pp-sheet-says"><b>How the ride runs.</b> {says}{more ? ` ${more}` : ''}{letGoSays && ` ${letGoSays}`}</p>}
              {ramp && <RampCard step={rampStep} onStep={pickRampStep} ftp={rampFtp} ergOff={!trainerRuns || mode !== 'erg'} startable={startable} />}
              <StepList workout={drawn} profile={shownProfile} basis={basis} byBreath={byBreath} />
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {!bt && <div class="pl-banner">{appKind() === 'ios' ? `${APP_SHORT_NAME} can't reach Bluetooth on ${thisDevice()} (check that it is turned on and allowed for ${APP_SHORT_NAME} in the Settings app): for now only the simulated sensors are available.` : inApp() ? "The app can't reach Bluetooth on this computer: only the simulated sensors are available. Check that Bluetooth is turned on and that the app is allowed to use it." : "This browser can't reach Bluetooth: only the simulated sensors are available. For real sensors, use Chrome or Edge on a computer."}</div>}
      <main class="pl-main pl-pre">
        <section class="pl-card pl-workout">
          <p class="eyebrow">{when}</p>
          <div class="pl-title-row">
            <div style="min-width:0">
              <h1>{workout.name}</h1>
              {workout.subtitle && <p class="pl-sub">{workout.subtitle}</p>}
              {prepared.by === 'ai' && <p class="faint small" style="margin:2px 0 0">The cues on this ride were written for you by your AI.</p>}
            </div>
            {allowsHr || (strapOn && !workout.test) ? (
              <div class="seg" role="group" aria-label="Targets by">
                <button class={power ? 'on' : ''} aria-pressed={power} onClick={() => pick('power')}>Power</button>
                {allowsHr && <button class={!power && !byBreath ? 'on' : ''} aria-pressed={!power && !byBreath} onClick={() => pick('hr')}>Heart rate</button>}
                {strapOn && !workout.test && <button class={byBreath ? 'on' : ''} aria-pressed={byBreath} disabled={!!whyNotBreath} title={whyNotBreath} onClick={() => pick('breath')}>Breathing</button>}
              </div>
            ) : <span class="faint small">Power only</span>}
          </div>
          {isStc ? <><StcFigures setup={stc} /><StcSteps setup={stc} profile={profile} /></> : <>
          <div class="pl-figures">
            <div><div class="caption">{ramp ? 'Expected duration' : 'Duration'}</div><div class="pl-fig num">{ramp && <small>about </small>}{clock(s.seconds)}</div></div>
            <div><div class="caption">{metricNames().load}</div>{noShares ? <div class="pl-fig nk">not known yet</div> : <div class="pl-fig num">{ramp && <small>about </small>}{s.tss}</div>}</div>
            <div><div class="caption">{metricNames().intensity}</div>{noShares ? <div class="pl-fig nk">not known yet</div> : <div class="pl-fig num">{s.intensityFactor.toFixed(2)}<small> of {power || byBreath ? 'FTP' : 'threshold'}</small></div>}</div>
            {byBreath && profile.vt2Ve
              ? <div><div class="caption">Second breathing threshold</div><div class="pl-fig num">{Math.round(profile.vt2Ve)}<small> L/min</small></div></div>
              : <div><div class="caption">{power ? 'Your FTP' : 'Threshold heart rate'}</div>{(power ? ftpKnown : lthrKnown) ? <div class="pl-fig num">{power ? profile.ftp : profile.lthr}<small>{power ? ' W' : ' bpm'}</small></div> : <div class="pl-fig nk">not known yet</div>}</div>}
          </div>
          {strapOn && whyNotBreath && !workout.test && <p class="faint small" style="margin:-4px 0 8px">{whyNotBreath}</p>}
          {profile.preferBreath && !byBreath && !touched && !workout.test && <p class="faint small" style="margin:-4px 0 8px">{!strapOn ? `Starting on ${power ? 'power' : 'heart rate'}: no breathing sensor connected yet.` : whyNotBreath ? `Starting on ${power ? 'power' : 'heart rate'}.` : ''}</p>}
          <WorkoutChart workout={drawn} profile={shownProfile} basis={basis} seconds={s.seconds} known={ramp ? !noShares : (basis === 'power' ? ftpKnown : lthrKnown)} />
          {unknownNumber && isTest && <p class="faint small" style="margin:-4px 0 8px">Your {unknownNumber === 'ftp' ? 'FTP' : 'threshold heart rate'} is not known yet: this test finds it. Ride the warm-up easy, and the test effort at the {bestWords(basis)} you can hold evenly to its end. The trainer does not hold a target.</p>}
          {ramp && <RampCard step={rampStep} onStep={pickRampStep} ftp={rampFtp} ergOff={!trainerRuns || mode !== 'erg'} startable={startable} />}
          <StepList workout={drawn} profile={shownProfile} basis={basis} byBreath={byBreath} />
          </>}
        </section>

        <aside class={`pl-side${choice.needsPower ? ' needs' : ''}`}>
          {choice.needsPower ? (
            <>
              {blocked && <Blocked b={blocked} alternatives={alternatives} />}
              <div class="pl-side-body">
              <Ready sensors={sensors} sources={sources} profile={profile} sim={sim} bt={bt} allSet={startable} open={open} setOpen={setOpen} />
              </div>
            </>
          ) : (
          <div class="pl-side-body">
          <Ready sensors={sensors} sources={sources} profile={profile} sim={sim} bt={bt} allSet={startable} open={open} setOpen={setOpen} />
          <section class="pl-card pl-runs-card">
            <h2 class="pl-h2">How the ride runs</h2>
            {trainerRuns ? (
              <>
                {byBreath && (mode === 'erg'
                  ? <p class="pl-runs">The trainer adjusts its resistance, a few watts at a time, to keep your breathing in each zone. Steps under two minutes are held at steady watts, and the first few minutes are held while Antogo reads your breathing sensor for today.</p>
                  : <p class="pl-runs">You ride to each breathing zone with your gears. After 20 seconds outside the zone the screen says <b>Reduce intensity</b> or <b>Increase intensity</b>.</p>)}
                {!power && !byBreath && (mode === 'erg'
                  ? <p class="pl-runs">The trainer adjusts its resistance, a few watts at a time, to keep your heart rate in each zone. Steps under three minutes are held at steady watts.</p>
                  : <p class="pl-runs">You ride to each heart-rate zone with your gears. After 20 seconds outside the zone the screen says <b>Reduce intensity</b> or <b>Increase intensity</b>.</p>)}
                {isStc ? <p class="pl-runs">The trainer holds one set power. You ride each effort until you can’t, and press <b>Stop the test</b>.</p> : <div class="pl-runs-row">
                  <span>Trainer</span>
                  <TrainerSeg modes={['erg', 'resistance', 'free']} value={mode} onPick={setMode} by={power ? 'power' : byBreath ? 'breath' : 'hr'} />
                </div>}
                {letGoSays && <p class="pl-runs">{letGoSays}</p>}
                {mode === 'resistance' ? (
                  <div class="pl-runs-row"><span>Resistance level</span><StepperSmall value={`${level}`} onDown={() => setLevel(Math.max(0, level - 1))} onUp={() => setLevel(Math.min(10, level + 1))} label="resistance level" /></div>
                ) : mode === 'erg' && power && !workout.test ? (
                  <div class="pl-runs-row"><span>Workout intensity</span><StepperSmall value={`${Math.round(scale * 100)}%`} onDown={() => setScale(Math.max(0.5, Math.round((scale - 0.01) * 100) / 100))} onUp={() => setScale(Math.min(1.5, Math.round((scale + 0.01) * 100) / 100))} label="workout intensity" /></div>
                ) : null}
                <div class="pl-runs-row"><span>Beeps before each step</span>
                  <button class={`pl-switch${prefs.sound ? ' on' : ''}`} role="switch" aria-checked={prefs.sound} aria-label="Beeps before each step" onClick={() => setSound(!prefs.sound)}><i /></button></div>
              </>
            ) : (
              <>
              {startable ? <p class="pl-runs">{isLthr ? LTHR_SAYS : choice.mode === 'breath-self' ? <>You ride to each breathing zone with your gears. After 20 seconds outside the zone the screen says <b>Reduce intensity</b> or <b>Increase intensity</b>.</> : choice.mode === 'hr-self' ? <>You ride to each heart-rate zone with your gears. After 20 seconds outside the zone the screen says <b>Reduce intensity</b> or <b>Increase intensity</b>.</> : choice.says.replace(/^Ready\.\s*/, '')}</p>
                : !choice.needsPower && <p class="pl-runs muted">Choices for the trainer appear here once what the ride needs is connected.</p>}
              {startable && letGoSays && <p class="pl-runs">{letGoSays}</p>}
              {startable && <div class="pl-runs-row"><span>Beeps before each step</span>
                <button class={`pl-switch${prefs.sound ? ' on' : ''}`} role="switch" aria-checked={prefs.sound} aria-label="Beeps before each step" onClick={() => setSound(!prefs.sound)}><i /></button></div>}
            {choice.needsPower && alternatives.length > 0 && (
              <div class="pl-alts">
                <span class="muted small">No power meter? These are close in length and effort, and can be ridden by heart rate:</span>
                {alternatives.map((a) => (
                  <a key={a.id} class="pl-alt" href={`#/play/workout/${a.id}`}>
                    <b>{a.name}</b><span class="faint small">{a.subtitle ? `${a.subtitle} · ` : ''}{clock(workoutStats(a.blocks).seconds)}</span>
                  </a>
                ))}
              </div>
            )}
              </>
            )}
          </section>
          </div>
          )}
          {choice.needsPower ? null : blocked ? <Blocked b={blocked} /> : (
            <>
              <button class="btn primary pl-start" onClick={start}>
                <svg width="15" height="17" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.5v13a.8.8 0 0 0 1.2.7l11-6.5a.8.8 0 0 0 0-1.4l-11-6.5A.8.8 0 0 0 1 1.5z" fill="currentColor" /></svg>
                Start ride
              </button>
              <p class="pl-start-note">{planned ? 'Saved and matched to this session when you finish' : 'Saved when you finish'}</p>
            </>
          )}
        </aside>
      </main>
    </>
  );
}

/** The STC test's own three figures: no length, because no one knows it. */
function StcFigures({ setup }: { setup?: import('../../player/stcTest').StcSetup }) {
  return (
    <div class="pl-figures">
      <div><div class="caption">Each effort</div><div class="pl-fig num">{setup ? effortWatts(setup) : '–'}<small> W</small></div></div>
      <div><div class="caption">Easy between</div><div class="pl-fig num">3:00<small>{setup ? ` at ${easyWatts(setup)} W` : ''}</small></div></div>
      <div><div class="caption">{setup?.practice ? 'Made-up FTP' : 'Ramp-test FTP'}</div><div class="pl-fig num">{setup?.rampFtp ?? '–'}<small> W</small></div></div>
    </div>
  );
}


/**
 * The Ramp Test's one choice, above the devices: how big each minute's step is.
 * The first step and the climb are shown in watts, in the words the Library's page uses (player/timeline, rampWords). In ERG the trainer holds each step; otherwise the rider is told.
 */
function RampCard({ step, onStep, ftp, ergOff, startable }: { step: number; onStep: (v: number) => void; ftp: number; ergOff: boolean; startable: boolean }) {
  const words = rampWords(ftp || undefined, step);
  return (
    <section class="pl-ramp">
      <div class="pl-runs-row">
        <span><b>The test</b> · step size</span>
        <div class="seg" role="group" aria-label="Step size">
          {RAMP_STEPS.map((v) => <button key={v} class={step === v ? 'on' : ''} aria-pressed={step === v} onClick={() => onStep(v)}>{v === RAMP_STEP ? `${v} W (standard)` : `${v} W`}</button>)}
        </div>
      </div>

      <p class="pl-runs" style="margin:0">{words.climb} Press <b>Stop the test</b> when you can’t.</p>
      <p class="pl-runs muted small pl-ramp-why" style="margin:0">{words.steps} {rampAbout(ftp || undefined)}</p>
      {startable && ergOff && <p class="pl-runs muted small" style="margin:0">The test works best with the trainer holding each step (ERG). You can carry on and hold each step's watts yourself.</p>}
    </section>
  );
}

/** The workout's shape at full width with its axes: the threshold line labelled in watts or bpm, time along the bottom. Pointing at a block names it (the shared diagram's own readout). */
function WorkoutChart({ workout, profile, basis, seconds, known = true }: { workout: Workout; profile: Profile; basis: Basis; seconds: number; known?: boolean }) {
  const steps = flattenSteps(workout.blocks);
  const maxI = Math.max(1.25, ...steps.map((st) => st.intensityHigh ?? st.intensity));
  const thresholdFromTop = (1 - 1 / maxI) * 100;
  const tick = seconds <= 90 * 60 ? 600 : seconds <= 150 * 60 ? 900 : seconds <= 240 * 60 ? 1800 : 3600;
  const ticks: number[] = [];
  for (let t = 0; t <= seconds + 1; t += tick) ticks.push(t);
  // The end gets its own label; a regular one too close before it would collide with it.
  if (ticks.length > 1 && seconds - ticks[ticks.length - 1] > 1 && seconds - ticks[ticks.length - 1] < tick * 0.6) ticks.pop();
  return (
    <div class="pl-chart">
      <div class="pl-chart-y" aria-hidden="true">
        {!steps.some((st) => st.fixedWatts != null) && <span style={`top:calc(${thresholdFromTop}% - 7px)`}>{!known ? 'threshold' : basis === 'power' ? `${profile.ftp} W` : `${profile.lthr} bpm`}</span>}
        <span style="bottom:-7px">0</span>
      </div>
      <div class="pl-chart-plot">
        <WorkoutProfile blocks={workout.blocks} height={150} hero targets={{ profile, basis, breath: workout.bases.includes('hr') }} />
        <div class="pl-chart-x" aria-hidden="true">
          {ticks.map((t, i) => <span key={t} style={i === 0 ? 'left:0' : t >= seconds - 1 ? 'right:0' : `left:${(t / seconds) * 100}%;transform:translateX(-50%)`}>{clock(t)}</span>)}
          {ticks[ticks.length - 1] < seconds - tick / 3 && <span style="right:0">{clock(seconds)}</span>}
        </div>
      </div>
    </div>
  );
}

/** The steps, compact: a repeated set once under its heading, each step with its length and the one target that matters on this basis. */
function StepList({ workout, profile, basis, byBreath }: { workout: Workout; profile: Profile; basis: Basis; byBreath?: boolean }) {
  // A step without a name of its own: inside a set, the set's name for the work and "Recovery" for the easy part; elsewhere, its zone.
  const nameOf = (st: WorkoutStep, z: number, set?: string) => st.label ?? (set ? (stepIntensity(st) < 0.6 ? 'Recovery' : set) : `Zone ${z}`);
  const row = (st: WorkoutStep, key: string, set?: string, flat = false) => {
    const z = zoneSaid(st, profile, byBreath ? 'power' : basis);
    const t = stepTargets(st, profile);
    const inSet = !!set && !flat;
    return (
      <div key={key} class={`pl-step${inSet ? ' in-set' : ''}`}>
        <span class="z" style={`background:${ZONE_VAR[st.fixedWatts != null ? 0 : z - 1]}`} />
        <span class="pl-step-name">{nameOf(st, z, set)}{cadenceBeside(nameOf(st, z, set), st.cadence) ? <span class="faint"> · {st.cadence} rpm</span> : null}</span>
        <span class="num muted">{formatDuration(st.seconds)}</span>
        <span class="num pl-step-target">{st.allOut || st.letGo ? (st.allOut ? 'All out' : 'your best, no target') : byBreath ? (() => { const b = stepBreath(st, profile); return b ? (b.ceiling ? `up to ${Math.round(b.hi)} L/min` : `${Math.round(b.lo)}–${Math.round(b.hi)} L/min`) : `${t.watts} W`; })() : basis === 'power' ? (isUnknown(profile, 'ftp') ? `zone ${z}` : `${t.watts} W`) : (isUnknown(profile, 'lthr') || !t.bpm ? `zone ${z}, by feel` : `${t.bpm} bpm`)}</span>
      </div>
    );
  };
  return (
    <>
    <h2 class="pl-steps-head">Steps <span class="faint">· {flattenSteps(workout.blocks).length}</span></h2>
    <ScrollMore class="pl-steps" label="The workout's steps">
      {workout.blocks.map((b, i) => b.kind === 'step' ? row(b, `${i}`) : b.times === 1 ? b.steps.map((st, j) => row(st, `${i}-${j}`, b.label, true)) : (
        <div key={i} class="pl-set">
          <div class="pl-set-head"><span>{b.label ?? 'Set'} <b>× {b.times}</b></span></div>
          {b.steps.map((st, j) => row(st, `${i}-${j}`, b.label ?? 'Set'))}
        </div>
      ))}
    </ScrollMore>
    </>
  );
}

// ── Free ride: no workout ──────────────────────────────────────────────────

function FreePre({ profile, sim, bt }: { profile: Profile; sim: boolean; bt: boolean }) {
  const { sensors, now } = useSensors();
  const sources = pickSources(sensors, now, getSlots());
  const free = chooseFreeMode(sensors, sources);
  const prefs = usePrefs();
  const [mode, setMode] = useState<TrainerMode>('resistance');
  const [level, setLevel] = useState(3);
  const [watts, setWatts] = useState(150);
  const [open, setOpen] = useState<Slot | null>(null);
  const start = () => startRide({
    workout: undefined, planned: undefined, basis: sources.watts ? 'power' : sources.bpm ? 'hr' : 'power', profile, scale: 1, level, freeWatts: watts,
    mode: free.control ? mode : 'self',
    sound: prefs.sound, autoPause: prefs.autoPause, guard: prefs.guard, smoothing: prefs.smoothing,
  });
  const [phone] = useState(phoneScreen);
  const pad = usePadUpright();
  if (phone || pad) {
    return (
      <>
        {!bt && <div class="pl-banner pp-banner">{appKind() === 'ios' ? `${APP_SHORT_NAME} can't reach Bluetooth (check it is on, and allowed for ${APP_SHORT_NAME}, in the Settings app): simulated sensors only.` : "This browser can't reach Bluetooth: only the simulated sensors are available."}</div>}
        <main class={`pp${pad ? ' pad' : ''}`}>
          <div class="pp-ride pl-workout">
            <div class="pp-head">
              <button class="btn quiet" onClick={back}>‹ Back</button>
              <div class="pp-title"><h1>Free ride</h1><p>No workout: ride as you like</p></div>
            </div>
            <section class="pl-card pp-profile pp-free">
              <p class="pp-says">Recorded and saved like any other ride, on today's calendar as a ride of its own. It counts toward your training load.</p>
              <div class="pp-ways">
                <div><b>Resistance</b><span>A road of a fixed steepness, levels 0 to 10.</span></div>
                <div><b>Hold watts</b><span>The trainer holds the watts you choose (ERG).</span></div>
                <div><b>Free ride</b><span>A flat road.</span></div>
              </div>
            </section>
          </div>
          <div class="pp-devices">
            <Ready sensors={sensors} sources={sources} profile={profile} sim={sim} bt={bt} allSet={free.ready} open={open} setOpen={setOpen} />
          </div>
          <div class="pp-right">
            <section class="pl-card pp-runs">
              {free.control && free.ready ? (
                <>
                  <div class="pp-row">
                    <span>Trainer</span>
                    <TrainerSeg modes={['resistance', 'erg', 'free']} value={mode} onPick={setMode} by="power" free />
                  </div>
                  <p class="pp-says">You can change any of these as you ride.</p>
                  <div class="pp-tune">
                    {mode === 'resistance' && <div class="pp-pair"><span>Level</span><StepperSmall value={`${level}`} onDown={() => setLevel(Math.max(0, level - 1))} onUp={() => setLevel(Math.min(10, level + 1))} label="resistance level" /></div>}
                    {mode === 'erg' && <div class="pp-pair"><span>Watts to hold</span><StepperSmall value={`${watts} W`} onDown={() => setWatts(Math.max(50, watts - 5))} onUp={() => setWatts(Math.min(600, watts + 5))} label="watts to hold" /></div>}
                  </div>
                </>
              ) : <p class="pp-says">{free.says.replace(/^Ready\.\s*/, '')}</p>}
            </section>
            <button class="btn primary pl-start" disabled={!free.ready} onClick={start}>Start ride</button>
            <p class="pl-start-note">{free.ready ? 'Saved when you finish' : 'Connect what the ride needs to start'}</p>
          </div>
        </main>
      </>
    );
  }
  return (
    <>
      {!bt && <div class="pl-banner">{appKind() === 'ios' ? `${APP_SHORT_NAME} can't reach Bluetooth on ${thisDevice()} (check that it is turned on and allowed for ${APP_SHORT_NAME} in the Settings app): for now only the simulated sensors are available.` : inApp() ? "The app can't reach Bluetooth on this computer: only the simulated sensors are available. Check that Bluetooth is turned on and that the app is allowed to use it." : "This browser can't reach Bluetooth: only the simulated sensors are available. For real sensors, use Chrome or Edge on a computer."}</div>}
      <main class="pl-main pl-pre">
        <section class="pl-card pl-workout pl-free">
          <p class="eyebrow">{`Today · ${fmtDate(today())}`}</p>
          <h1>Free ride</h1>
          <p class="pl-sub">No workout: ride as you like</p>
          <p class="pl-free-text">The ride is recorded and saved like any other, and goes on today's calendar as a ride of its own. It counts toward your training load, and your plan takes it into account when it next checks itself.</p>
          <div class="pl-free-ways">
            <div><b>Resistance</b><span class="muted">A road of a fixed steepness, levels 0 to 10. Change gear as you like.</span></div>
            <div><b>Hold watts</b><span class="muted">The trainer holds the watts you choose (ERG), whatever gear you are in.</span></div>
            <div><b>Free ride</b><span class="muted">A flat road.</span></div>
          </div>
          <p class="faint small">You can change any of these as you ride, with the buttons or the + and − keys.</p>
        </section>
        <aside class="pl-side">
          <div class="pl-side-body">
            <Ready sensors={sensors} sources={sources} profile={profile} sim={sim} bt={bt} allSet={free.ready} open={open} setOpen={setOpen} />
            <section class="pl-card pl-runs-card">
              <h2 class="pl-h2">How the ride runs</h2>
              {free.control && free.ready ? (
                <>
                  <div class="pl-runs-row">
                    <span>Trainer</span>
                    <TrainerSeg modes={['resistance', 'erg', 'free']} value={mode} onPick={setMode} by="power" free />
                  </div>
                  {mode === 'resistance' && <div class="pl-runs-row"><span>Resistance level</span><StepperSmall value={`${level}`} onDown={() => setLevel(Math.max(0, level - 1))} onUp={() => setLevel(Math.min(10, level + 1))} label="resistance level" /></div>}
                  {mode === 'erg' && <div class="pl-runs-row"><span>Watts to hold</span><StepperSmall value={`${watts} W`} onDown={() => setWatts(Math.max(50, watts - 5))} onUp={() => setWatts(Math.min(600, watts + 5))} label="watts to hold" /></div>}
                </>
              ) : <p class={`pl-runs ${free.ready ? '' : 'muted'}`}>{free.says.replace(/^Ready\.\s*/, '')}</p>}
            </section>
          </div>
          <button class="btn primary pl-start" disabled={!free.ready} onClick={start}>
            <svg width="15" height="17" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.5v13a.8.8 0 0 0 1.2.7l11-6.5a.8.8 0 0 0 0-1.4l-11-6.5A.8.8 0 0 0 1 1.5z" fill="currentColor" /></svg>
            Start ride
          </button>
          <p class="pl-start-note">{free.ready ? 'Saved when you finish' : 'Connect what the ride needs to start'}</p>
        </aside>
      </main>
    </>
  );
}

// ── Your devices, right (decided 28 Oct 2026): a box for the trainer and for each number ──

const SUB_DATE = (iso?: string) => (iso ? `last used ${iso === new Date().toISOString().slice(0, 10) ? 'today' : new Date(iso + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'used before');

function Ready({ sensors, sources, profile, sim, bt, allSet, open, setOpen }: { sensors: SensorState[]; sources: Partial<Record<Metric, Supplied>>; profile: Profile; sim: boolean; bt: boolean; allSet: boolean; open: Slot | null; setOpen: (s: Slot | null) => void }) {
  const known = knownNow();
  const chosen = getSlots();
  const pill = pillFor(sensors, allSet);
  // The one diagnostic in the app: a strap connected but silent for 30 seconds.
  const quietStrap = sensors.find((x) => breathQuiet(x, Date.now()));
  const ref = useRef<HTMLElement>(null);
  // The list floats over the page beside its box, so a scrolling panel never cuts it off; it opens upward when there is no room below.
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) { setAt(null); return; }
    const cell = ref.current?.querySelector(`[data-slot="${open}"]`) as HTMLElement | null;
    if (!cell) return;
    cell.scrollIntoView({ block: 'nearest' });
    const r = cell.getBoundingClientRect();
    const w = 330, gap = 6;
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    const below = innerHeight - r.bottom - gap - 8, above = r.top - gap - 8;
    setAt(below >= 300 || below >= above ? { left, top: r.bottom + gap, maxHeight: below } : { left, bottom: innerHeight - r.top + gap, maxHeight: above });
  }, [open]);
  const done = () => setOpen(null);
  // Escape closes the list, as it does every other (24 Dec 2026).
  const pickBox = useDialog(done, !!open, 'menu');
  const pickOption = async (slot: Slot, id: string, connected: boolean) => {
    done();
    if (!connected && !(await connectSaved(id))) return;
    if (slot !== 'trainer') await setSlot(slot, id);
  };
  const find = async (slot: Slot) => {
    done();
    const id = await addSensor(FIND_KIND[slot]);
    if (id && slot !== 'trainer') await setSlot(slot, id);
  };
  const simulate = async (slot: Slot) => {
    done();
    const kind = FIND_KIND[slot];
    addSimulated(kind);
    if (slot !== 'trainer') await setSlot(slot, `sim-${kind}`);
  };
  const none = async (slot: Slot) => {
    done();
    if (slot === 'trainer') { const t = sensors.find((x) => x.kind === 'trainer'); if (t) disconnect(t.id); }
    else await setSlot(slot, 'none');
  };
  const reading = (id: string, slot: Slot) => {
    const s = sensors.find((x) => x.id === id);
    if (slot === 'trainer') return s?.status !== 'connected' ? 'connecting…' : s.controllable ? 'controls the resistance' : 'not in control';
    const v = s?.reading?.[slot];
    return v != null ? `${fmtValue(slot, v, profile)} ${unitOf(slot, profile)}` : s?.status === 'connected' ? 'connected' : 'connecting…';
  };

  const box = (slot: Slot) => {
    const v = slotView(slot, sensors, known, sources, chosen);
    const d = v.device;
    const name = d ? cleanName(d.name) : undefined;
    const opts = optionsFor(slot, sensors, known, sources);
    const isOpen = open === slot;
    const quiet = slot === 've' && !!d && breathQuiet(d, Date.now());
    return (
      <div key={slot} class="menu pl-devcell" data-slot={slot}>
        <button class={`pl-dev ${v.state}`} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : slot)}>
          <span class="pl-dev-k">{SLOT_BRIEF[slot] ? <><span class="full">{SLOT_CAPTION[slot]}</span><span class="brief">{SLOT_BRIEF[slot]}</span></> : SLOT_CAPTION[slot]}<span class="pl-dev-chev" aria-hidden="true">⌄</span></span>
          {v.state === 'connected' && <>
            <span class="pl-dev-name">{name}</span>
            {slot === 'trainer' && <span class={`pl-dev-ctl${d?.controllable ? '' : ' off'}`} title={d?.controllable ? 'The player sets the resistance' : 'Another app has the trainer, or it does not take control from the browser'}>{d?.controllable ? 'In control' : 'Not in control'}</span>}
            {slot !== 'trainer' && v.value != null && (slot === 've'
              // Step 2c, Part D (7 Nov 2026): breathing rate beside the litres a minute, at the same size.
              ? <span class="pl-dev-v num pl-dev-v-pair"><span>{fmtValue('ve', v.value, profile)}<small> L/min</small></span>{sources.br?.value != null && <span>{fmtValue('br', sources.br.value, profile)}<small> breaths a minute</small></span>}</span>
              : <span class="pl-dev-v num">{fmtValue(slot, v.value, profile)}<small> {unitOf(slot, profile)}</small></span>)}
            {slot === 've' && quiet
              ? <span class="pl-dev-s warn"><span class="pl-dot connecting" />Connected · no breathing yet</span>
              : <span class="pl-dev-s"><span class="pl-dot ok" />Connected{slot === 've' && d?.battery != null ? ` · battery ${d.battery}%` : ''}</span>}
            {slot === 'trainer' && d?.warning && <span class="pl-dev-warn">{d.warning}</span>}
          </>}
          {v.state === 'waiting' && <>
            <span class="pl-dev-name">{name}</span>
            <span class="pl-dev-s"><span class="pl-dot connecting" />{d?.status === 'lost' ? 'Lost: reconnecting…' : d?.status === 'unanswered' ? 'Not answering. Trying again…' : 'Connecting…'}</span>
          </>}
          {v.state === 'off' && <span class="pl-dev-none">None for this ride</span>}
          {v.state === 'empty' && <>
            <span class="pl-dev-none">Not connected</span>
            {v.lastUsed ? <span class="pl-dev-hint">Last used: {cleanName(v.lastUsed)}</span> : slot === 've' ? <span class="pl-dev-hint"><span class="full">{BREATH_OPTIONAL}</span><span class="brief">Optional</span></span> : null}
          </>}
          <span class="pl-dev-act">{v.state === 'connected' || v.state === 'waiting' ? 'Change…' : 'Choose…'}</span>
        </button>
        {isOpen && <>
          <div class="menu-bg" onClick={done} />
          <div class="pl-pick" ref={pickBox} role="menu" aria-label={`${SLOT_CAPTION[slot]} from`} style={at ? `left:${at.left}px;${at.top != null ? `top:${at.top}px` : `bottom:${at.bottom}px`};max-height:${at.maxHeight}px` : 'visibility:hidden'}>
            <div class="pl-pick-title">{SLOT_CAPTION[slot]} from</div>
            {opts.map((o) => (
              <button key={o.id} role="menuitemradio" aria-checked={o.selected} class="pl-pick-it" onClick={() => void pickOption(slot, o.id, o.connected)}>
                <span class={`pl-radio${o.selected ? ' on' : ''}`} aria-hidden="true" />
                <span class="pl-pick-m"><b>{o.name}</b><span>{KIND_NOUN[o.kind]} · {o.connected ? reading(o.id, slot) : SUB_DATE(o.lastUsed)}</span></span>
              </button>
            ))}
            {(opts.length > 0) && <hr />}
            {bt && <button role="menuitem" class="pl-pick-find" onClick={() => void find(slot)}>+ {FIND_WORDS[slot]}</button>}
            {sim && <button role="menuitem" class="pl-pick-find" onClick={() => void simulate(slot)}>+ Simulated {KIND_NOUN[FIND_KIND[slot]].toLowerCase()}</button>}
            <button role="menuitemradio" aria-checked={v.state === 'off'} class="pl-pick-it" onClick={() => void none(slot)}>
              <span class={`pl-radio${v.state === 'off' ? ' on' : ''}`} aria-hidden="true" /><span class="pl-pick-m"><span class="pl-pick-none">None for this ride</span></span>
            </button>
            {WAKE[slot] && <p class="pl-pick-note">{WAKE[slot]}</p>}
          </div>
        </>}
      </div>
    );
  };

  return (
    <section class="pl-card" ref={ref}>
      <div class="row between">
        <h2 class="pl-h2">Your devices</h2>
        <span class={`pl-pill ${pill.ok ? 'ok' : 'wait'}`}><span class="pl-dot" />{pill.text}</span>
      </div>
      <div class="pl-devgrid">
        {box('trainer')}{box('watts')}{box('bpm')}
        {box('cadence')}{box('speedKmh')}{box('ve')}
      </div>
      {quietStrap && <QuietStrap id={quietStrap.id} simulated={!!quietStrap.simulated} />}
      {!known.length && !sensors.length && <p class="pl-note">{appKind() === 'ios' ? 'Tap' : 'Click'} a box to choose the device for it. {inApp() ? 'You pick each one from a list of the devices found nearby.' : `Your browser asks before connecting each one, and ${thisDevice()} remembers them for next time.`}</p>}
    </section>
  );
}

/**
 * A strap connected but sending no breaths (strap brief, 4 Nov 2026): Wake the strap runs the recovery ladder by
 * hand (start the session again; stop and start it; re-enable notifications; reconnect), showing each step, so we
 * learn which one brings a stalled sensor back without waiting for a stall mid-ride.
 */
function QuietStrap({ id, simulated }: { id: string; simulated: boolean }) {
  const [step, setStep] = useState<WakeStep | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setSaid(null);
    const worked = await wakeStrap(id, (s) => setStep(s));
    setStep(null); setBusy(false);
    setSaid(worked ? `Breathing is back after: ${WAKE_WORDS[worked]}.` : 'Nothing woke it. Press Copy details and send them to us, then take the breathing sensor off for a minute and put it back on.');
  };
  return (
    <div class="pl-dev-quiet" role="status">
      <span>{busy && step ? `Waking the breathing sensor: ${WAKE_WORDS[step]}…` : said ?? BREATH_QUIET}</span>
      <span class="row" style="gap:6px">
        {!simulated && <button class="btn sm" disabled={busy} onClick={() => void run()}>Wake the breathing sensor</button>}
        <button class="btn sm" onClick={() => copyDetails(id)}>Copy details</button>
      </span>
    </div>
  );
}

/** The strap's last 20 packets and its name, for the rider to paste to us. */
function copyDetails(id: string): void {
  const text = breathDetails(id);
  const done = () => toast({ ok: true, text: 'Copied. Paste it into a message to us.' });
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => window.prompt('Copy these details:', text));
  else window.prompt('Copy these details:', text);
}

function fmtValue(m: Metric, v: number, profile: Profile): string {
  if (m === 'br') return brShown(v);
  if (m === 'speedKmh') return miles(profile) ? (v / 1.609344).toFixed(1) : v.toFixed(1);
  return String(Math.round(v));
}

function unitOf(m: Metric, profile: Profile): string {
  return m === 'watts' ? 'W' : m === 'bpm' ? 'bpm' : m === 'cadence' ? 'rpm' : m === 've' ? 'L/min' : m === 'br' ? 'a minute' : m === 'tv' ? 'L' : miles(profile) ? 'mph' : 'km/h';
}


/** The player's preferences on this computer (Settings → Ride player). */
export const PREF = { sound: 'playerSound', autoPause: 'playerAutoPause', guard: 'playerGuard', smoothing: 'playerSmoothing', aiCues: 'playerAiCues' } as const;
export interface Prefs { sound: boolean; autoPause: boolean; guard: boolean; smoothing: number; aiCues: boolean }
export const DEFAULT_PREFS: Prefs = { sound: true, autoPause: true, guard: true, smoothing: 3, aiCues: true };
/** Where the next ride's lessons start in the shared list, so consecutive rides never show the same one. */
const LESSON_NEXT = 'lessonNext';
export async function loadPrefs(): Promise<Prefs> {
  return {
    sound: await getSetting(PREF.sound, DEFAULT_PREFS.sound),
    autoPause: await getSetting(PREF.autoPause, DEFAULT_PREFS.autoPause),
    guard: await getSetting(PREF.guard, DEFAULT_PREFS.guard),
    smoothing: await getSetting(PREF.smoothing, DEFAULT_PREFS.smoothing),
    aiCues: await getSetting(PREF.aiCues, DEFAULT_PREFS.aiCues),
  };
}
function usePrefs(): Prefs & { set: (p: Prefs) => void } {
  const [p, set] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => { loadPrefs().then(set); }, []);
  return { ...p, set };
}

function StepperSmall({ value, onDown, onUp, label }: { value: string; onDown: () => void; onUp: () => void; label: string }) {
  return (
    <div class="pl-stepper">
      <button class="btn" aria-label={`Lower ${label}`} onClick={onDown}>−</button>
      <b class="num">{value}</b>
      <button class="btn" aria-label={`Raise ${label}`} onClick={onUp}>+</button>
    </div>
  );
}

/**
 * A panel that scrolls inside the window, showing that it does: while there
 * is more below, its foot fades and a "More below" tab sits at the bottom
 * (click it to scroll on). Both go once the end is in view.
 */
function ScrollMore({ class: cls, children, label }: { class: string; children: ComponentChildren; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const check = () => { const el = ref.current; if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 6); };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : undefined;
    ro?.observe(el);
    for (const c of Array.from(el.children)) ro?.observe(c);
    return () => ro?.disconnect();
  });
  return (
    <div class={`pl-scrollwrap ${cls}-wrap`}>
      <div ref={ref} class={`${cls}${more ? ' more' : ''}`} onScroll={check} tabIndex={0} aria-label={label}>{children}</div>
      {more && <button type="button" class="pl-more" onClick={() => ref.current?.scrollBy({ top: ref.current.clientHeight * 0.7, behavior: 'smooth' })}>More below <span aria-hidden="true">↓</span></button>}
    </div>
  );
}

/** Where the ride can't start: why, and the one next step. */
/** Where the ride can't start: why, the one next step, and for a power-only workout, rides to do by heart rate instead. */
function Blocked({ b, alternatives = [] }: { b: { head: string; text: string; action?: [string, () => void] }; alternatives?: Workout[] }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const altBox = useDialog(() => setOpen(false), open, 'menu');
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) { setAt(null); return; }
    const r = btn.current.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.min(r.left, innerWidth - 368)), top: r.bottom + 6 });
  }, [open]);
  return (
    <div class={`pl-blocked${alternatives.length ? ' with-alts' : ''}`} role="status">
      <span class="pl-blocked-icon" aria-hidden="true">!</span>
      <div style="min-width:0;flex:1">
        {alternatives.length > 0 ? <>
          <div class="pl-bl-row">
            <div class="pl-bl-text"><b>{b.head}</b><p>{b.text}</p></div>
            {b.action && <div class="pl-blocked-acts"><button class="btn primary" onClick={b.action[1]}>{b.action[0]}</button></div>}
          </div>
          <div class="pl-blocked-alts pl-bl-row">
            <div class="pl-bl-text"><b class="pl-blocked-sub">Ride one of these by heart rate instead</b>
            <span class="pl-blocked-or">Close in length and effort to this workout, and can be ridden by heart rate alone.</span></div>
            <div class="pl-bl-btn"><button ref={btn} class="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Choose a heart-rate workout <span aria-hidden="true">▾</span></button></div>
            {open && <>
              <div class="menu-bg" onClick={() => setOpen(false)} />
              <div class="pl-pick pl-alt-menu" ref={altBox} role="menu" aria-label="Heart-rate workouts" style={at ? `left:${at.left}px;top:${at.top}px;max-height:${innerHeight - at.top - 8}px` : 'visibility:hidden'}>
                
                {alternatives.map((a) => (
                  <a key={a.id} class="pl-alt-row pl-alt-thumbrow" href={`#/play/workout/${a.id}`}>
                    <span class="pl-alt-thumb"><WorkoutProfile blocks={a.blocks} height={30} /></span>
                    <span class="pl-alt-text"><b>{a.name}</b><span>{a.subtitle ? `${a.subtitle} · ` : ''}{clock(workoutStats(a.blocks).seconds)}</span></span>
                  </a>
                ))}
              </div>
            </>}
          </div>
        </> : <><b>{b.head}</b><p>{b.text}</p></>}
      </div>
      {!alternatives.length && b.action && <button class="btn primary" onClick={b.action[1]}>{b.action[0]}</button>}
    </div>
  );
}
