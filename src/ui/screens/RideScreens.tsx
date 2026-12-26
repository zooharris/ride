import { fullNameTip, leadTerm } from '../glossary';
import { timePlace } from '../axisLabels';
import { plural } from '../../engine/plural';
import { HEALTH_SAVE, saveSession } from '../../health';
import { appHealth } from '../../shell';
import { thisDevice } from '../../shell';
import { useEffect, useRef, useState } from 'preact/hooks';
import { brShown } from '../../engine/breathThresholds';
import type { Profile, Workout, PlannedWorkout } from '../../engine/types';
import { cadenceBeside, clock, guideWatts, workoutStats } from '../../engine/workout';
import { today } from '../../engine/load';
import { breathZones, rideHrZones, zoneAt } from '../../engine/zones';
import { Mark } from '../Brand';
import { BELOW_BAND, breathZoneVar, ZONE_VAR } from '../Profile';
import { toast } from '../Toast';
import { notify, useSyncState } from '../store';
import { go } from '../router';
import { useSensors } from './Player';
import { phoneScreen } from '../../player/platform';
import { usePadSide, usePadUpright } from '../usePad';
import { TrainerSeg } from '../TrainerSeg';
import { controlledTrainer, type SensorState } from '../../player/hub';
import { cleanName } from '../../player/devices';
import { comingWords, breathBand, cueAt, hasTarget, hrZoneOf, rampRef, rampView, targetBand, totalSeconds, type TimelineStep } from '../../player/timeline';
import { bestWords, targetWords } from '../../player/shown';
import { breathTrend } from '../../player/breathControl';
import { CUE_WORDS, hrSlot, zoneWords } from '../../player/hrCue';
import { metricNames } from '../../engine/metrics';
import { isEffort, observation, observationHr, stepStats, stopsOf, timeInZone, type StepStats } from '../../player/summary';
import { PRACTICE_RIDE } from '../../engine/practice';
import { rideFigures } from '../../player/figures';
import { agreed, bandWords } from '../../player/smooth';
import { heartMove, runs, skippedSpans, stepCaption, wasSkipped } from '../../player/ridden';
import { resultKeyFor, withActions, type TestResult } from '../../player/tests';
import { testFound } from '../../player/testFound';
import { stcView } from '../../player/stcTest';
import { putBack, putBackAsk } from '../takeTest';
import { UNTIL } from '../StcTest';
import { rampContextFor } from '../maxHrSeen';
import { TestResults } from '../TestResults';
import { deleteRecording, downloadRide, getRecording, patchRecording, rideSeconds, uploadRide } from '../../player/rides';
import { getSetting, setSetting } from '../../data/db';
import { keepVeloiqInstead, KEPT_GARMIN } from '../../player/garmin';
import { plannedSeconds, TRIVIAL_SECONDS } from '../../sync/syncService';
import type { Recording, Sample } from '../../player/types';
import type { TrainerMode } from '../../player/engine';
import { miles } from '../../engine/units';
import { holdCadence, knownFtp, knownLthr, NOT_KNOWN, ZONE_FEEL } from '../../engine/known';
import {
  answerBreath, answerHr, carryOnWithout, clearRide, refreshRide, nudgeBreath, currentRide, endRide, lapNow, pauseRide, resumeRide, setRideEffort, setRideFreeWatts, setRideLevel, setRideMode, setRideScale, skipStep, stopTest, subscribeRide, type ActiveRide,
} from '../rideController';
import { ask } from '../ask';
import { useDialog } from '../useDialog';

export function useRide(): ActiveRide | undefined {
  const [, set] = useState(0);
  useEffect(() => subscribeRide(() => set((n) => n + 1)), []);
  return currentRide();
}

/** A load's name where the full one does not fit: "Eff. Load". */
const briefLoad = (name: string) => name.replace(/^Effective /, 'Eff. ');
const mmss = (s: number) => clock(Math.max(0, Math.round(s)));
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A step's target as a share of FTP, a range like its watts (24 Dec 2026: it was one number beside a range); only a test's set watts are one. */
const shareOf = (s: TimelineStep, scale: number) => (s.noFloor ? `up to ${pct(s.high * scale)}` : s.step.single ? pct(s.mid * scale) : `${Math.round(s.low * scale * 100)}–${pct(s.high * scale)}`);
const mph = (kmh: number, p: Profile) => (miles(p) ? `${(kmh / 1.609344).toFixed(1)}` : kmh.toFixed(1));
const speedUnit = (p: Profile) => (miles(p) ? 'mph' : 'km/h');
const distText = (m: number, p: Profile) => (miles(p) ? `${(m / 1609.344).toFixed(1)} mi` : `${(m / 1000).toFixed(1)} km`);

function fullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {});
}

async function askEnd() {
  if (!await ask('End the ride?\n\nYou\'ll see your summary next, where you save it.', { ok: 'End the ride', cancel: 'Keep riding' })) return;
  await endRide();
}

// ── Riding (spec screen 2) ──────────────────────────────────────────────────

/** + and −, space and the rest, for a keyboard: the same on every size of screen. */
function useRideKeys(): void {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest?.('input, textarea')) return;
      // A browser's own shortcut (Command and L, Command and +) is not one of the ride's, and a question on the screen is answered first.
      if (ev.metaKey || ev.ctrlKey || ev.altKey || document.querySelector('.ask')) return;
      const r = currentRide();
      if (!r || r.engine.phase === 'finished') return;
      if (ev.key === ' ') { ev.preventDefault(); if (r.engine.phase === 'paused') resumeRide(); else pauseRide(); }
      else if (ev.key === '+' || ev.key === '=') nudge(r, 1);
      else if (ev.key === '-' || ev.key === '_') nudge(r, -1);
      else if (ev.key === 'e' || ev.key === 'E') void askEnd();
      else if (ev.key === 'f' || ev.key === 'F') fullScreen();
      else if (ev.key === 'l' || ev.key === 'L') lapNow();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}

/** The ride, while riding. A phone gets two pages of one screen each, an iPad one screen upright or on its side (27 Nov 2026); a computer, the wide screen. */
export function Riding({ ride, profile, rider = profile }: { ride: ActiveRide; profile: Profile; /** The rider's own numbers, which score the ride; `profile` is what its targets are built on. */ rider?: Profile }) {
  const [phone] = useState(phoneScreen);
  const pad = usePadUpright();
  const side = usePadSide();
  return phone || pad || side ? <RideBoard ride={ride} profile={profile} rider={rider} shape={phone ? 'phone' : pad ? 'pad' : 'side'} /> : <RidingWide ride={ride} profile={profile} rider={rider} />;
}

/** Time in the target zone on a ride by heart rate, over the steps that have one; nothing for a ride with none, such as one by feel. */
const timeOnHr = (samples: Recording['samples'], tl: TimelineStep[], p: Profile) =>
  (tl.some((s) => hasTarget(s, 'hr', p)) ? timeInZone(samples, tl, (s) => (hasTarget(s, 'hr', p) ? targetBand(s, 'hr', p) : undefined)) : undefined);
/** A ride by power with no FTP to build its targets on. */
const byFeel = (tl: TimelineStep[], p: Profile) => tl.length > 0 && !tl.some((s) => hasTarget(s, 'power', p)) && !knownFtp(p);
/** The pill over a step: its zone and name, or its name alone on a ride by heart rate whose threshold is not known, where there are no zones. */
const pillOf = (ride: ActiveRide, step: TimelineStep, profile: Profile, z: number, breath: boolean): string => {
  if (!breath && ride.setup.basis === 'hr' && !knownLthr(profile)) return step.name;
  return `${breath ? 'Breathing zone' : 'Zone'} ${z}${step.ramp ? '' : ` · ${step.name}`}`;
};

function RidingWide({ ride, profile, rider }: { ride: ActiveRide; profile: Profile; rider: Profile }) {
  const { sensors } = useSensors();
  const e = ride.engine;
  const tl = ride.timeline;
  const step = e.step;
  const next = e.next;
  const then = next ? tl[next.index + 1] : undefined;
  const byHr = ride.setup.basis === 'hr';
  const byBreath = !!ride.setup.byBreath;
  const t = rideFigures({ samples: e.samples, events: e.events, date: ride.rec.date }, rider, { live: true });
  const testing = isOpenTest(ride.setup.workout?.test);
  // An open-ended test has no planned length or load to measure against.
  const planned = ride.setup.workout && !testing ? workoutStats(ride.setup.workout.blocks) : undefined;
  const onRamp = (!!step?.ramp && e.rampEndAt == null) || !!step?.open;
  const names = metricNames();
  const trainer = controlledTrainer();
  const paused = e.phase === 'paused';
  const zoneTime = byHr ? timeOnHr(e.samples, tl, profile) : undefined;
  const hasPower = t.avgPower != null;
  // Step 3 (30 Oct): with a breathing strap connected, breathing takes cadence's tile and cadence joins the strip.
  const strap = sensors.find((s) => s.kind === 'breath' && s.status === 'connected');
  const ves = e.samples.map((x) => x.ve).filter((x): x is number => x != null);
  const avgVe = ves.length ? Math.round(ves.reduce((x, y) => x + y, 0) / ves.length) : undefined;
  const cadenceCell = strap && <div><span class="caption">Cadence · speed</span><div><b class="num">{ride.live.cadence != null ? Math.round(ride.live.cadence) : '—'}</b><small> rpm · </small><b class="num">{ride.live.speedKmh != null ? mph(ride.live.speedKmh, profile) : '—'}</b><small> {speedUnit(profile)}</small></div></div>;
  const veCell = strap && <div><span class="caption">Average ventilation</span><div><b class="num">{avgVe ?? '—'}</b><small> L/min</small></div></div>;

  useRideKeys();

  const lost = sensors.filter((s) => s.status === 'lost');
  return (
    <div class="player fit ride">
      <header class="pl-head">
        <Mark size={20} />
        <div class="rd-title">
          <div class="rd-name">{ride.setup.workout?.name ?? 'Free ride'}</div>
          <div class="rd-sub">{ride.setup.workout ? (ride.setup.workout.subtitle ?? '') : 'No workout: ride as you like'}</div>
        </div>
        <span style="flex:1" />
        <div class="rd-pills">{sensors.map((s) => <SensorPill key={s.id} s={s} mode={e.mode} byHr={byHr && ride.timeline.length > 0} byBreath={byBreath && ride.timeline.length > 0} />)}</div>
        <span class="pl-head-sep" />
        <button class="btn primary rd-pause" onClick={() => (paused ? resumeRide() : pauseRide())}>
          {paused ? <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.5v13a.8.8 0 0 0 1.2.7l11-6.5a.8.8 0 0 0 0-1.4l-11-6.5A.8.8 0 0 0 1 1.5z" fill="currentColor" /></svg>
            : <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="1" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" rx="1" fill="currentColor" /></svg>}
          {paused ? 'Resume' : 'Pause'}
        </button>
        {onRamp && <button class="btn rd-stoptest" onClick={stopTest}>Stop the test</button>}
        <button class="btn" onClick={() => void askEnd()}>End ride</button>
        <KeysHelp />
      </header>
      {lost.length > 0 && <div class="rd-lost">{lost.map((s) => s.name).join(' and ')} lost: reconnecting… The ride keeps recording.</div>}
      {ride.breathQuiet && !lost.some((s) => s.kind === 'breath') && <div class="rd-lost">Breathing sensor: no breaths, and Antogo could not wake it. Take it off for a minute and put it back on; Antogo keeps trying. The ride keeps recording.</div>}

      <main class="rd-main">
        <section class="rd-top">
          {byBreath ? <BreathHero ride={ride} profile={profile} trainerOk={!!trainer} /> : byHr ? <HrHero ride={ride} profile={profile} trainerOk={!!trainer} /> : <Hero ride={ride} profile={profile} trainerOk={!!trainer} />}
          {tl.length ? <Dial ride={ride} step={step} next={next} then={then} profile={profile} /> : <FreeCard ride={ride} trainerOk={!!trainer} />}
          <div class="rd-col">
            {byHr || byBreath ? <PowerTile watts={ride.shownWatts} sensors={sensors} by={byBreath ? 'breathing' : 'heart rate'} /> : <HrTile bpm={ride.live.bpm} samples={e.samples} profile={profile} />}
            {byBreath ? <HrTile bpm={ride.live.bpm} samples={e.samples} profile={profile} /> : strap ? <BreathTile shown={ride.shownBreath} name={cleanName(strap.name)} /> : <section class="rd-card rd-tile">
              <span class="caption">Cadence</span>
              <div class="rd-big2 num">{ride.live.cadence != null ? Math.round(ride.live.cadence) : '—'}<small> rpm</small></div>
              <div class="rd-grow" />
              <div class="rd-tile-foot"><span>{step?.cadence ? `Target ${step.cadence} rpm` : 'Any comfortable cadence'}</span><span><b class="num">{ride.live.speedKmh != null ? mph(ride.live.speedKmh, profile) : '—'}</b> {speedUnit(profile)}</span></div>
            </section>}
          </div>
        </section>

        {byHr ? (
          <section class={`rd-card rd-strip${strap ? ' tight' : ''}`} style={`grid-template-columns:repeat(${(hasPower ? 6 : 5) + (strap ? 1 : 0)}, minmax(0, 1fr))${strap ? ' minmax(0, 1.4fr)' : ''}`}>
            <div><span class="caption">Elapsed time</span><div><b class="num">{mmss(e.timer)}</b>{planned && <small> of {clock(planned.seconds)}</small>}</div></div>
            {zoneTime ? <div><span class="caption">Time in target zone</span><div><b class="num">{mmss(zoneTime.seconds)}</b>{zoneTime.share != null && <small> · {pct(zoneTime.share)} of steps</small>}</div></div>
              : <div><span class="caption">Highest heart rate</span><div><b class="num">{t.maxHr ?? '—'}</b><small> bpm</small></div></div>}
            <div><span class="caption">Average heart rate</span><div><b class="num">{t.avgHr ?? '—'}</b><small> bpm</small></div></div>
            <div title={fullNameTip('load')}><span class="caption">{t.loadName} so far</span><div><b class="num">{t.load ?? '—'}</b>{t.waiting ? <small> not known yet</small> : planned && <small> of {planned.tss}</small>}</div></div>
            {hasPower && <div><span class="caption">Average power</span><div><b class="num">{t.avgPower}</b><small> W</small></div></div>}
            <div><span class="caption">Distance</span><div><b class="num">{distText(t.distanceM, profile).split(' ')[0]}</b><small> {miles(profile) ? 'mi' : 'km'}</small></div></div>
            {veCell}{cadenceCell}
          </section>
        ) : (
          <section class={`rd-card rd-strip tight${strap ? '' : ' seven'}`} style={strap ? 'grid-template-columns:repeat(8, minmax(0, 1fr)) minmax(0, 1.4fr)' : undefined}>
            <div><span class="caption">Elapsed time</span><div><b class="num">{mmss(e.timer)}</b>{planned && <small> of {clock(planned.seconds)}</small>}</div></div>
            <div><span class="caption">Average power</span><div><b class="num">{t.avgPower ?? '—'}</b><small> W</small></div></div>
            <div><span class="caption">{names.power}</span><div><b class="num">{t.np ?? '—'}</b><small> W</small></div></div>
            <div><span class="caption">{names.intensity}</span><div><b class="num">{t.intensity?.toFixed(2) ?? '—'}</b></div></div>
            <div title={fullNameTip('load')}><span class="caption">{names.load}</span><div><b class="num">{t.load ?? '—'}</b>{t.waiting ? <small> not known yet</small> : planned && <small> of {planned.tss}</small>}</div></div>
            <div><span class="caption">Average heart rate</span><div><b class="num">{t.avgHr ?? '—'}</b><small> bpm</small></div></div>
            <div><span class="caption">Work done</span><div><b class="num">{t.kj ?? '—'}</b><small> kJ</small></div></div>
            {veCell}{cadenceCell}
          </section>
        )}

        <section class="rd-card rd-chartcard">
          <div class="rd-chart-head">
            <span class="caption">{tl.length ? 'Workout' : 'Your ride'}</span>
            {byBreath && breathZones(profile) ? <>
              <span class="rd-key"><i class="ln br" />Your breathing, 30-second average</span>
              {tl.length > 0 && <span class="rd-key"><i class="bx" />Breathing target</span>}
              {hasPower && <span class="rd-key"><i class="ln" />Power</span>}
            </> : byHr ? <>
              <span class="rd-key"><i class="ln hr" />Your heart rate</span>
              {tl.length > 0 && <span class="rd-key"><i class="bx" />{tl.some((s) => hasTarget(s, 'hr', profile)) ? 'Target zone' : 'The steps'}</span>}
              {hasPower && <span class="rd-key"><i class="ln" />Power</span>}
            </> : <>
              <span class="rd-key"><i class="ln" />Your power</span>
              {tl.length > 0 && <span class="rd-key"><i class={boxOf(tl)} />{knownFtp(rider) ? 'Target, colored by zone' : byFeel(tl, profile) ? 'The steps' : 'Target'}</span>}
              <span class="rd-key"><i class="ln hr" />Heart rate</span>
            </>}
            <span style="flex:1" />
            {step && !step.ramp && !e.testing && <button class="btn sm quiet" onClick={skipStep}>Skip this step ›</button>}
          </div>
          <RideChart timeline={testView(tl, e.position)} samples={e.samples} profile={profile} position={e.position} live by={byBreath ? 'breath' : ride.setup.basis} rider={rider} />
        </section>
      </main>

      {e.phase === 'countdown' && <div class="rd-overlay"><div class="rd-count num">{e.countdownLeft || 'Go'}</div><p>Get pedaling</p></div>}
      {paused && (
        <div class="rd-overlay" role="dialog" aria-label="Paused">
          <div class="rd-paused">
            <h2>{e.isAutoPaused ? 'Paused: you stopped pedaling' : 'Paused'}</h2>
            <p class="muted">{e.isAutoPaused ? 'Start pedaling and the ride carries on, or press Resume.' : 'The clock has stopped and the trainer has let go.'}</p>
            <div class="row" style="gap:10px;justify-content:center;margin-top:16px">
              <button class="btn primary rd-resume" onClick={resumeRide}>Resume</button>
              <button class="btn" onClick={() => void askEnd()}>End ride</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Riding on a phone and on an iPad: one design in three shapes (27 Nov 2026) ──────────────────────────────────────────────

/** A test with no planned length: the ramp, and the STC test. */
const isOpenTest = (t?: string) => t === 'ramp' || t === 'stc';
/** What the chart shows of a test while it is being ridden: never a step no one knows the length of. */
const testView = (tl: TimelineStep[], at: number) => stcView(rampView(tl, at), at);
/** How long a step is, in words: an effort of the STC test lasts until the rider can't. */
const lengthOf = (s: TimelineStep) => (s.open ? UNTIL : mmss(s.seconds));
/** What the rider is told during the STC test's own steps. */
const OPEN_CUE = <>Hold it as long as you can. Press <b>Stop the test</b> when you can’t.</>;

/** A step's target as words, and its colour, by what the ride is ridden by. */
function stepTarget(ride: ActiveRide, profile: Profile, s: TimelineStep): { text: string; colour: string } {
  const e = ride.engine;
  const bb = ride.setup.byBreath ? breathBand(s, profile, e.scale) : undefined;
  return {
    text: bb?.text ?? targetWords(s, ride.setup.basis, profile, e.scale),
    colour: bb?.zone ? breathZoneVar(bb.zone) : ZONE_VAR[(ride.setup.basis === 'hr' ? hrZoneOf(s, profile) : s.zone) - 1],
  };
}

/** The workout's steps as a list: done ones ticked, the one being ridden marked with its target and kept in view, the next one named. */
function PhoneSteps({ ride, profile, title }: { ride: ActiveRide; profile: Profile; title?: boolean }) {
  const e = ride.engine;
  const tl = ride.timeline;
  const cur = e.step?.index ?? (e.workoutDone ? tl.length : -1);
  const box = useRef<HTMLDivElement>(null);
  const spans = skippedSpans(e.samples, e.position);
  useEffect(() => {
    // Moved by hand, never by scrollIntoView: that would also slide the pages sideways to this one.
    const b = box.current;
    const el = b?.querySelector<HTMLElement>('.now');
    if (b && el) b.scrollTop = Math.max(0, el.offsetTop - b.clientHeight / 2 + el.offsetHeight / 2);
  }, [cur]);
  return (
    <section class="rd-card rb-list">
      {title && <span class="caption">The {plural(tl.length, 'step')}</span>}
      <div class="rp-steps" ref={box} role="list" aria-label="Steps">
        {tl.map((s) => {
          const t = stepTarget(ride, profile, s);
          const state = s.index < cur ? (wasSkipped(s, spans) ? 'done skipped' : 'done') : s.index === cur ? 'now' : s.index === cur + 1 ? 'next' : '';
          return (
            <div key={s.index} role="listitem" class={`rp-step ${state}`}>
              {state === 'done' ? <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="var(--good)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-label="Done"><path d="M2 6.5l2.6 2.6L10 3.4" /></svg> : <i style={`background:${t.colour}`} />}
              <div class="rp-step-n"><b>{s.name}</b>{cadenceBeside(s.name, s.cadence) ? <small class="num rp-step-cad">{s.cadence} rpm</small> : null}{state === 'now' && <small class="num">Now · {t.text}</small>}{state === 'next' && <small class="num">Next · {ride.noShares ? t.text : comingWords(e.step, s, t.text)}</small>}{state === 'done skipped' && <small>Skipped</small>}</div>
              <span class="num">{s.open && s.index >= cur ? UNTIL : mmss(s.seconds)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface Cell { label: string; value: string | number; unit?: string; note?: string; cls?: string; /** Its full name and what it is, on hover. */ tip?: string }
/** One of the readings beside the big number: its live value, a line about it, and what the ride has made of it so far. */
interface Reading extends Cell { key: string; /** The target, kept beside the name when there is no room for a line of its own. */ aim?: string; foot?: [string, string][]; brief?: string }

/** A phone's pages: a strip that snaps from one to the next, the page kept when the phone is turned. */
function usePages(count: number) {
  const pager = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const at = useRef(0);
  at.current = page;
  const turning = useRef(0);
  const goTo = (i: number) => {
    const el = pager.current;
    if (!el) return;
    setPage(i);
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  const onScroll = () => {
    const el = pager.current;
    if (!el || !el.clientWidth || Date.now() < turning.current) return;
    const i = Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (i !== at.current) setPage(i);
  };
  useEffect(() => {
    const keep = () => { const el = pager.current; if (el) el.scrollLeft = at.current * el.clientWidth; };
    const turned = () => { turning.current = Date.now() + 500; keep(); setTimeout(keep, 120); setTimeout(keep, 400); };
    addEventListener('resize', turned);
    return () => removeEventListener('resize', turned);
  }, []);
  return { pager, page, goTo, onScroll };
}

/**
 * The step being ridden (27 Nov 2026): its time left, the larger number, inside a ring that fills as the step goes by;
 * the ride's own time beside it, smaller, with how much of the ride is done; and the workout's cue beneath. What comes next is in the step
 * list, so it is not repeated here.
 */
function StepBox({ ride, profile }: { ride: ActiveRide; profile: Profile }) {
  const e = ride.engine;
  const step = e.step;
  if (!step) return <Dial ride={ride} step={undefined} profile={profile} />;
  const done = e.position - step.start;
  const left = step.end - e.position;
  const frac = step.open ? 1 : Math.max(0, Math.min(1, done / step.seconds));
  const bz = ride.setup.byBreath ? breathBand(step, profile, e.scale)?.zone : undefined;
  const z = bz ?? (ride.setup.basis === 'hr' ? hrZoneOf(step, profile) : step.zone);
  const colour = bz ? breathZoneVar(bz) : ZONE_VAR[z - 1];
  const total = isOpenTest(ride.setup.workout?.test) ? 0 : totalSeconds(ride.timeline);
  const R = 52, C = 2 * Math.PI * R;
  const leftText = mmss(step.open ? done : left), elapsed = mmss(e.timer);
  return (
    <section class="rd-card rb-step">
      <div class="rb-step-head">
        <span class="caption">{stepCaption(step, ride.timeline)}</span>
        {!ride.noShares && <span class="rd-zone" style={`--c:${colour}`}>{pillOf(ride, step, profile, z, !!bz)}</span>}
      </div>
      <div class="rb-step-body">
        <div class="rb-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <g transform="rotate(-90 60 60)" fill="none" stroke-width="8">
              <circle cx="60" cy="60" r={R} stroke="var(--line)" />
              <circle cx="60" cy="60" r={R} stroke={colour} stroke-linecap="round" stroke-dasharray={`${C * frac} ${C}`} />
            </g>
          </svg>
          <div class="rb-ring-text"><b class={`num${leftText.length > 5 ? ' long' : ''}`}>{leftText}</b>{step.open ? <><span>held</span><small>{UNTIL}</small></> : <><span>left in step</span><small class="num">of {mmss(step.seconds)}</small></>}</div>
        </div>
        <div class="rb-elapsed">
          <span class="caption">Ride time</span>
          <b class={`num${elapsed.length > 5 ? ' long' : ''}`}>{elapsed}</b>
          {total > 0 && <>
            <div class="rb-bar" aria-hidden="true"><i style={`width:${Math.max(0, Math.min(100, (e.position / total) * 100))}%`} /></div>
            <div class="rb-small num"><span>of {clock(total)}</span><span>{mmss(total - e.position)} to go</span></div>
          </>}
        </div>
      </div>
      <div class="rd-msg" aria-live="polite">
        {step.ramp || step.open ? <p class="rd-cue">{OPEN_CUE}</p>
          : cueAt(step, done) ? <p key={`${step.index}|${cueAt(step, done)}`} class="rd-cue rd-cue-own">{cueAt(step, done)}</p>
          : <p class="rd-cue rd-cue-default">{step.cadence ? holdCadence(step.cadence, ride.live.cadence != null || e.samples.some((s) => s.cad != null)) : step.step.letGo ? 'Start a little easier than feels right, then hold it even.' : step.work ? 'Settle in and hold it steady.' : 'Easy: spin and recover.'}</p>}
      </div>
    </section>
  );
}

/**
 * The ride on a phone and on an iPad (27 Nov 2026): one design in three shapes. A phone has two pages of one screen
 * each, Ride and Workout; an iPad, upright or on its side, has everything on one screen. Each shows the big number,
 * the step in its ring with the ride's elapsed time, the other readings grouped by subject, the ride so far, the
 * ride's profile, and the whole list of steps.
 */
function RideBoard({ ride, profile, rider, shape }: { ride: ActiveRide; profile: Profile; rider: Profile; shape: 'phone' | 'pad' | 'side' }) {
  const { sensors } = useSensors();
  useRideKeys();
  const e = ride.engine;
  const tl = ride.timeline;
  const step = e.step;
  const byHr = ride.setup.basis === 'hr';
  const byBreath = !!ride.setup.byBreath;
  const t = rideFigures({ samples: e.samples, events: e.events, date: ride.rec.date }, rider, { live: true });
  const testing = isOpenTest(ride.setup.workout?.test);
  const planned = ride.setup.workout && !testing ? workoutStats(ride.setup.workout.blocks) : undefined;
  const onRamp = (!!step?.ramp && e.rampEndAt == null) || !!step?.open;
  const trainer = controlledTrainer();
  const paused = e.phase === 'paused';
  const zoneTime = byHr ? timeOnHr(e.samples, tl, profile) : undefined;
  const hasPower = t.avgPower != null;
  const strap = sensors.find((s) => s.kind === 'breath' && s.status === 'connected');
  const ves = e.samples.map((x) => x.ve).filter((x): x is number => x != null);
  const avgVe = ves.length ? Math.round(ves.reduce((x, y) => x + y, 0) / ves.length) : undefined;
  const lost = sensors.filter((s) => s.status === 'lost');

  const { pager, page, goTo, onScroll } = usePages(2);

  const dash = '—';
  const bpm = ride.live.bpm != null ? Math.round(ride.live.bpm) : undefined;
  const cadence = ride.live.cadence != null ? Math.round(ride.live.cadence) : undefined;
  const speed = ride.live.speedKmh != null ? mph(ride.live.speedKmh, profile) : undefined;
  const lthrKnown = !!knownLthr(profile);
  // The label says what the big number says, or nothing (player/smooth, agreed).
  const liveBand = !step ? undefined : byBreath ? breathBand(step, profile, e.scale) : hasTarget(step, byHr ? 'hr' : 'power', profile) ? targetBand(step, byHr ? 'hr' : 'power', profile, e.scale) : undefined;
  const st = agreed(ride.band, byBreath ? ride.veNow : byHr ? ride.shownBpm : ride.shownWatts, liveBand && { low: step!.noFloor ? 0 : liveBand.low, high: liveBand.high });
  const zoneWord = st === 'on' ? 'in zone' : st === 'under' ? 'below zone' : st === 'over' ? 'above zone' : undefined;

  // The live readings in brief, for the Workout page.
  const first: Cell = byBreath ? { label: `Breathing${zoneWord && breathBand(step!, profile, e.scale) ? ` · ${zoneWord}` : ''}`, value: ride.veNow != null ? Math.round(ride.veNow) : dash, unit: 'L/min' }
    : byHr ? { label: `Heart rate${zoneWord && lthrKnown ? ` · ${zoneWord}` : ''}`, value: ride.shownBpm ?? dash, unit: 'bpm', cls: 'rd-hr' }
    : { label: `Power${st && knownFtp(profile) ? ` · ${st === 'on' ? 'on target' : st}` : ''}`, value: ride.shownWatts ?? dash, unit: 'W' };
  const second: Cell = step?.open ? { label: 'Held so far', value: mmss(e.position - step.start) } : step ? { label: 'Left in step', value: mmss(step.end - e.position) } : { label: 'Elapsed', value: mmss(e.timer) };
  const third: Cell = byHr ? { label: 'Power', value: ride.shownWatts ?? dash, unit: 'W' } : { label: 'Heart rate', value: bpm ?? dash, unit: 'bpm', cls: 'rd-hr' };
  const live = (cls: string) => (
    <div class={`rp-live ${cls}`}>
      {[first, second, third].map((c) => <div key={c.label}><span class="caption">{c.label}</span><div><b class={`num ${c.cls ?? ''}`}>{c.value}</b>{c.unit && <small> {c.unit}</small>}</div></div>)}
    </div>
  );

  // The readings the big number is not, grouped by subject: heart rate beside breathing, cadence beside speed.
  const hz = bpm && lthrKnown ? zoneAt(bpm, profile.lthr, rideHrZones(profile)) : undefined;
  const dist = distText(t.distanceM, profile);
  const hrR: Reading = { key: 'hr', label: 'Heart rate', value: bpm ?? dash, unit: 'bpm', cls: 'rd-hr', note: hz ? `Zone ${hz}` : '',
    foot: t.avgHr != null ? [['Average', `${t.avgHr}`], ['Highest', `${t.maxHr ?? dash}`]] : undefined, brief: t.avgHr != null ? `avg ${t.avgHr} · max ${t.maxHr ?? dash}` : hz ? `Zone ${hz}` : '' };
  const pwR: Reading = { key: 'pw', label: 'Power', value: ride.shownWatts ?? dash, unit: 'W', note: hasPower ? '' : 'No power source',
    foot: hasPower ? [['Average', `${t.avgPower} W`]] : undefined, brief: hasPower ? `avg ${t.avgPower} W` : '' };
  const brR: Reading | undefined = strap ? { key: 'br', label: 'Breathing', value: ride.shownBreath?.ve != null ? Math.round(ride.shownBreath.ve) : dash, unit: 'L/min', cls: 'rp-br',
    note: ride.shownBreath?.br != null ? `${brShown(ride.shownBreath.br)} breaths a minute` : '', foot: avgVe != null ? [['Average', `${avgVe} L/min`]] : undefined,
    brief: ride.shownBreath?.br != null ? `${brShown(ride.shownBreath.br)} a minute` : '' } : undefined;
  const cadR: Reading = { key: 'cad', label: 'Cadence', value: cadence ?? dash, unit: 'rpm', note: step?.cadence ? `Target ${step.cadence} rpm` : 'Any comfortable cadence', brief: step?.cadence ? `Target ${step.cadence}` : '', aim: step?.cadence ? `Target ${step.cadence}` : undefined };
  const spR: Reading = { key: 'sp', label: 'Speed', value: speed ?? dash, unit: speedUnit(profile), note: `Distance ${dist}`, brief: dist };
  const readings = (byBreath ? [pwR, hrR, cadR, spR] : byHr ? [pwR, brR, cadR, spR] : [hrR, brR, cadR, spR]).filter((c): c is Reading => !!c);

  // The ride so far: the totals that suit what the ride is ridden by.
  const load: Cell = { label: shape === 'side' ? t.loadName : briefLoad(t.loadName), value: t.load ?? dash, unit: t.waiting ? NOT_KNOWN : planned ? `of ${planned.tss}` : '', tip: fullNameTip('load') }, m = metricNames();
  const power3: Cell[] = [{ label: 'Avg power', value: t.avgPower ?? dash, unit: 'W' }, { label: shape !== 'side' ? m.powerShort : m.power, value: t.np ?? dash, unit: 'W', tip: `${m.power}: ${leadTerm('power').short}` }, { label: shape !== 'side' ? m.intensityShort : m.intensity, value: t.intensity?.toFixed(2) ?? dash, unit: '', tip: fullNameTip('intensity') }];
  const soFar: Cell[] = byBreath ? [{ label: 'Avg breathing', value: avgVe ?? dash, unit: 'L/min' }, power3[0], { label: 'Work done', value: t.kj ?? dash, unit: 'kJ' }, load]
    : byHr ? [...(zoneTime ? [{ label: 'In zone', value: mmss(zoneTime.seconds), unit: zoneTime.share != null ? pct(zoneTime.share) : '' }] : []), { label: 'Average', value: t.avgHr ?? dash, unit: 'bpm' }, { label: 'Highest', value: t.maxHr ?? dash, unit: 'bpm' }, load]
    : [...power3, load];

  const names = ['Ride', tl.length ? 'Workout' : 'Chart'];
  const list = tl.length > 0 && ride.setup.workout?.test !== 'ramp';
  const heroCard = byBreath ? <BreathHero ride={ride} profile={profile} trainerOk={!!trainer} bare /> : byHr ? <HrHero ride={ride} profile={profile} trainerOk={!!trainer} bare /> : <Hero ride={ride} profile={profile} trainerOk={!!trainer} bare />;
  const stepCard = tl.length ? <StepBox ride={ride} profile={profile} /> : <FreeCard ride={ride} trainerOk={!!trainer} phone={shape === 'phone'} />;
  const cards = (
    <div class={`rb-cards n${readings.length}`}>
      {readings.map((c) => (
        <div key={c.key} class="rd-card rb-card">
          <span class="caption">{c.label}{c.aim && <em class="rb-aim num">{c.aim}</em>}</span>
          <div class="rb-v"><b class={`num ${c.cls ?? ''}`}>{c.value}</b><small>{c.unit}</small></div>
          {c.note && <em class="rb-note">{c.note}</em>}
          {c.foot && <div class="rb-foot">{c.foot.map(([k, v]) => <span key={k}>{k} <b class="num">{v}</b></span>)}</div>}
          <em class="rb-brief num">{c.brief}</em>
        </div>
      ))}
    </div>
  );
  const soFarRow = (
    <section class="rd-card rb-sofar" style={`--n:${soFar.length}`}>
      <span class="caption rb-sofar-h"><span>The ride so far</span><span>So far</span></span>
      {soFar.map((c) => <div key={c.label} title={c.tip}><span class="caption">{c.label}</span><div><b class="num">{c.value}</b>{c.unit && <small> {c.unit}</small>}</div></div>)}
    </section>
  );
  const chartCard = (
    <section class="rd-card rd-chartcard">
      <div class="rd-chart-head">
        <span class="caption">{tl.length ? 'Workout' : 'Your ride'}</span>
        {byBreath && breathZones(profile) ? <>
          <span class="rd-key"><i class="ln br" />Your breathing</span>
          {tl.length > 0 && <span class="rd-key"><i class="bx" />Target</span>}
          {hasPower && <span class="rd-key"><i class="ln" />Power</span>}
        </> : byHr ? <>
          <span class="rd-key"><i class="ln hr" />Your heart rate</span>
          {tl.length > 0 && <span class="rd-key"><i class="bx" />{tl.some((s) => hasTarget(s, 'hr', profile)) ? 'Target zone' : 'The steps'}</span>}
          {hasPower && <span class="rd-key"><i class="ln" />Power</span>}
        </> : <>
          <span class="rd-key"><i class="ln" />Your power</span>
          {tl.length > 0 && <span class="rd-key"><i class={boxOf(tl)} />{byFeel(tl, profile) ? 'The steps' : 'Target'}</span>}
          <span class="rd-key"><i class="ln hr" />Heart rate</span>
        </>}
      </div>
      <RideChart timeline={testView(tl, e.position)} samples={e.samples} profile={profile} position={e.position} live by={byBreath ? 'breath' : ride.setup.basis} rider={rider} />
    </section>
  );
  const controls = (
    <div class="rp-ctl">
      {byBreath ? <BreathControls ride={ride} trainerOk={!!trainer} /> : byHr ? <HrControls ride={ride} trainerOk={!!trainer} /> : <PowerControls ride={ride} trainerOk={!!trainer} />}
      {step && !step.ramp && !e.testing && <button class="btn quiet rp-skip" aria-label="Skip this step ›" onClick={skipStep}><span>Skip<span class="rp-skip-more"> this step</span> ›</span></button>}
    </div>
  );
  const overlays = <>
    {e.phase === 'countdown' && <div class="rd-overlay"><div class="rd-count num">{e.countdownLeft || 'Go'}</div><p>Get pedaling</p></div>}
    {paused && (
      <div class="rd-overlay" role="dialog" aria-label="Paused">
        <div class="rd-paused">
          <h2>{e.isAutoPaused ? 'Paused: you stopped pedaling' : 'Paused'}</h2>
          <p class="muted">{e.isAutoPaused ? 'Start pedaling and the ride carries on, or press Resume.' : 'The clock has stopped and the trainer has let go.'}</p>
          <div class="row" style="gap:10px;justify-content:center;margin-top:16px">
            <button class="btn primary rd-resume" onClick={resumeRide}>Resume</button>
            <button class="btn" onClick={() => void askEnd()}>End ride</button>
          </div>
        </div>
      </div>
    )}
  </>;
  const notices = <>
    {lost.length > 0 && <div class="rd-lost">{lost.map((s) => s.name).join(' and ')} lost: reconnecting… The ride keeps recording.</div>}
    {ride.breathQuiet && !lost.some((s) => s.kind === 'breath') && <div class="rd-lost">Breathing sensor: no breaths, and Antogo could not wake it. Take it off for a minute and put it back on; Antogo keeps trying. The ride keeps recording.</div>}
  </>;
  const bar = (
    <header class="rp-bar">
      <div class="rp-title">
        <div class="rp-name">{ride.setup.workout?.name ?? 'Free ride'}</div>
        <div class="rp-sub num">{tl.length ? (ride.setup.workout?.subtitle ?? '') : `${mmss(e.timer)} · ride as you like`}</div>
      </div>
      {shape === 'phone' && live('rp-live-bar')}
      {/* The buttons together (17 Dec 2026): where they and the name cannot share a line, they move under it whole, so
          the name is never squeezed to a letter a line (an iPhone during the Ramp Test). */}
      <div class="rp-acts">
        {onRamp && <button class="btn rd-stoptest" onClick={stopTest}>Stop the test</button>}
        <button class="btn" onClick={() => void askEnd()}>End ride</button>
        <button class="btn primary rd-pause" onClick={() => (paused ? resumeRide() : pauseRide())}>{paused ? 'Resume' : 'Pause'}</button>
      </div>
    </header>
  );

  // An upright iPad: everything on one screen. The step and the list of steps on the left, the readings on the right.
  if (shape === 'pad') {
    return (
      <div class="player ride rp rb rpad">
        {bar}
        {notices}
        <div class="rpad-body">
          {heroCard}
          <div class={`rb-two${list ? '' : ' nolist'}`}>
            <div class="rb-left">{stepCard}{list && <PhoneSteps ride={ride} profile={profile} title />}</div>
            <div class="rb-right">{cards}{soFarRow}</div>
          </div>
          {chartCard}
          {controls}
        </div>
        {overlays}
      </div>
    );
  }

  // An iPad on its side: the same, with the list of steps down the right-hand side.
  if (shape === 'side') {
    return (
      <div class="player ride rp rb rside">
        {bar}
        {notices}
        <div class={`rside-body${list ? '' : ' nolist'}`}>
          <div class="rside-main">
            <div class="rside-top">{heroCard}{stepCard}</div>
            {cards}
            {soFarRow}
            {chartCard}
          </div>
          {list && <PhoneSteps ride={ride} profile={profile} title />}
          {controls}
        </div>
        {overlays}
      </div>
    );
  }

  return (
    <div class={`player ride rp rb rphone${page ? ' rp-away' : ''}`}>
      {bar}
      {notices}
      <div class="rp-pages" ref={pager} onScroll={onScroll}>
        <section class="rp-page rp-ride" aria-label={names[0]}>
          {heroCard}
          {stepCard}
          {cards}
          {soFarRow}
        </section>
        <section class={`rp-page rp-workout${list ? '' : ' nolist'}`} aria-label={names[1]}>
          {live('rp-live-page')}
          {chartCard}
          {list && <PhoneSteps ride={ride} profile={profile} />}
          {controls}
        </section>
      </div>
      <nav class="rp-dots" aria-label="Pages">
        {names.map((n, i) => <button key={n} class={page === i ? 'on' : ''} aria-current={page === i ? 'page' : undefined} onClick={() => goTo(i)}><i />{n}</button>)}
      </nav>
      {overlays}
    </div>
  );
}

function SensorPill({ s, mode, byHr, byBreath }: { s: SensorState; mode: TrainerMode; byHr?: boolean; byBreath?: boolean }) {
  const word = s.kind === 'trainer' ? `Trainer · ${!s.controllable ? 'not in control' : byBreath && mode === 'erg' ? 'adjusting to breathing' : byHr && mode === 'erg' ? 'adjusting to heart rate' : MODE_WORD[mode]}` : s.kind === 'power' ? 'Power' : s.kind === 'hr' ? 'Heart rate' : s.kind === 'breath' ? 'Breathing' : 'Cadence';
  return <span class={`rd-pill ${s.status}`}><i />{word}</span>;
}
const MODE_WORD: Record<TrainerMode, string> = { erg: 'ERG', resistance: 'Resistance', free: 'Free ride', self: 'your gears' };

function KeysHelp() {
  const [open, setOpen] = useState(false);
  const box = useDialog(() => setOpen(false), open, 'menu');
  return (
    <div class="menu rd-keys-help">
      <button class="icon-btn" aria-label="Keyboard keys" title="Keyboard keys" aria-expanded={open} onClick={() => setOpen(!open)}><span style="font-weight:700;font-size:14px">⌨</span></button>
      {open && <>
        <div class="menu-bg" onClick={() => setOpen(false)} />
        <div class="menu-list pl-menu rd-keys" ref={box}>
          <div class="menu-title">Keys</div>
          <div><kbd>Space</kbd> Pause or resume</div>
          <div><kbd>+</kbd> <kbd>−</kbd> Workout intensity, resistance level or watts</div>
          <div><kbd>L</kbd> Lap</div>
          <div><kbd>F</kbd> Full screen</div>
          <div><kbd>E</kbd> End ride</div>
        </div>
      </>}
    </div>
  );
}

/** + and −: the watts of a free ride in ERG, the resistance level, or the workout intensity on a power ride. */
function nudge(r: ActiveRide, dir: 1 | -1) {
  const e = r.engine;
  if (e.mode === 'resistance') setRideLevel(e.level + dir);
  else if (e.mode === 'erg' && !r.timeline.length) setRideFreeWatts(e.freeWatts + 5 * dir);
  else if (e.mode === 'erg' && r.setup.byBreath) nudgeBreath(dir);
  else if (e.mode === 'erg' && r.setup.basis === 'power') setRideScale(e.scale + 0.01 * dir);
}

/** Riding by heart rate (spec screen 3): heart rate is the big number, against the step's zone, with the cue when you drift out of it. */
/** What the player says in place of a target during an all-out step (12 Nov 2026). */
const ALL_OUT_WORDS = <><b>All out.</b> No number to hit: everything you have until the step ends.</>;
/** And during the effort a test measures (24 Dec 2026), or a step too short for heart rate: undefined for a step that has a target. */
function noTargetWords(step: TimelineStep | undefined, basis: 'power' | 'hr', control: boolean, ftp?: number, noNumber = false) {
  if (!step || hasTarget(step, basis)) return undefined;
  if (step.step.allOut) return ALL_OUT_WORDS;
  if (step.step.letGo) return <><b>No target.</b> Ride the {bestWords(basis)} you can hold evenly for the whole {Math.round(step.seconds / 60)} minutes.{basis === 'power' && guideWatts(step.step, ftp) ? ` If your FTP is right, that is about ${guideWatts(step.step, ftp)}.` : ''}{control ? ' The trainer has let go: use your gears.' : ''}</>;
  if (noNumber) return undefined;   // said as every other step of a ride by feel is
  return <><b>By feel, in zone {step.zone}.</b> This step is too short for heart rate to follow.</>;
}

function HrHero({ ride, profile, trainerOk, bare }: { ride: ActiveRide; profile: Profile; trainerOk: boolean; bare?: boolean }) {
  const e = ride.engine;
  const step = e.step;
  // Threshold heart rate not known yet (13 Nov 2026): no band built on a stand-in, and no zones either: the effort in words.
  const noNumber = !knownLthr(profile);
  const band = step && hasTarget(step, 'hr', profile) ? targetBand(step, 'hr', profile) : undefined;
  const bpm = ride.shownBpm;
  const mb = ride.markerBpm ?? bpm;
  const state = agreed(ride.band, bpm, band);
  const lo = band ? (band.low || Math.round(band.high * 0.8)) : 0;
  const span = band ? Math.max(14, (band.high - lo) * 1.1) : 1;
  const mid = band ? (lo + band.high) / 2 : 0;
  const pos = (x: number) => Math.max(0, Math.min(100, band ? ((x - (mid - span)) / (2 * span)) * 100 : 50));
  const zone = step ? hrZoneOf(step, profile) : undefined;
  const adjusting = e.mode === 'erg' && ride.timeline.length > 0 && !step?.step.letGo;
  return (
    <section class="rd-card rd-hero">
      <div class="row between">
        <span class="caption">Heart rate<span class="rd-smooth"> · {ride.setup.smoothing === 1 ? 'every second' : `${ride.setup.smoothing}-second average`}</span></span>
        {state && <span class={`rd-state ${state}`}>{state === 'on' ? 'In zone' : state === 'under' ? 'Below the zone' : 'Above the zone'}</span>}
      </div>
      <div class="rd-big num rd-hr">{bpm ?? '—'}<small>bpm</small></div>
      {band && zone ? (
        <>
          <div class="rd-target"><span class="muted">Target</span><b class="num" style={`color:${ZONE_VAR[zone - 1]}`}>Zone {zone} · {band.text.replace(/–/, ' to ')}</b></div>
          <div class="rd-band" aria-hidden="true">
            <div class="rd-band-track" />
            <div class="rd-band-ok" style={`left:${pos(band.low || lo - span)}%;width:${Math.max(2, pos(band.high) - pos(band.low || lo - span))}%`} />
            {mb != null && <div class="rd-band-mark" style={`left:${pos(mb)}%`} />}
          </div>
          <div class="rd-band-words"><span>Too easy</span><span>{band && bpm != null ? zoneWords(bpm, band, !adjusting && ride.cueState.closing) : ''}</span><span>Too hard</span></div>
        </>
      ) : <div class="rd-target"><span class="muted">{e.workoutDone && ride.timeline.length ? 'Workout complete: ride on, or end the ride.' : noTargetWords(step, 'hr', trainerOk && e.mode !== 'self', undefined, noNumber) ?? (noNumber && step ? `By feel: ${ZONE_FEEL[step.zone - 1]}.${ride.rec.lthr > 0 ? '' : ' Your threshold heart rate is not known yet.'}` : 'Free ride: no target.')}</span></div>}
      {/* One message slot (10 Nov 2026): an instruction, the trainer's account of itself, or nothing; its space is always kept, so nothing below moves. */}
      {(() => {
        const slot = hrSlot({ adjusting, status: ride.hr?.status, cue: step && band ? ride.cue : undefined });
        if (slot.kind === 'status') return <div class="rd-signal quiet" aria-live="polite"><span>{slot.text}</span></div>;
        if (slot.kind === 'signal') {
          const w = CUE_WORDS[slot.cue];
          return (
            <div class="rd-signal on" role="status" aria-live="polite">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{slot.cue === 'under' ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M5 12l7 7 7-7" />}</svg>
              <b>{w.head}</b><span class="rd-signal-how">{w.short}</span>
            </div>
          );
        }
        return <div class="rd-signal" aria-hidden="true" />;
      })()}
      {adjusting && ride.hr?.st.asking && (
        <div class="rd-ask" role="group" aria-label="Heart rate staying low">
          <span>Your heart rate is staying low today.</span>
          <button class="btn" onClick={() => answerHr('harder')}>Allow harder</button>
          <button class="btn quiet" onClick={() => answerHr('keep')}>Keep it here</button>
        </div>
      )}
      {!bare && <><div class="rd-grow" /><HrControls ride={ride} trainerOk={trainerOk} /></>}
    </section>
  );
}


/**
 * Riding by breathing (Step 5, 11 Nov 2026): the same layout as by heart rate, with breathing in heart rate's
 * place. Ventilation (30 seconds, corrected for today's strap) large with breathing rate beside it; the step's
 * breathing range as the target bar; the one message line beneath. Watts and heart rate are in the tiles beside.
 */
function BreathHero({ ride, profile, trainerOk, bare }: { ride: ActiveRide; profile: Profile; trainerOk: boolean; bare?: boolean }) {
  const e = ride.engine;
  const step = e.step;
  const b = step && hasTarget(step, 'power') ? breathBand(step, profile, e.scale) : undefined;
  const ve = ride.veNow;
  const mv = ride.markerVe ?? ve;
  const lowShown = b && step?.noFloor ? 0 : b?.low ?? 0;
  const state = agreed(ride.band, ve, b && { low: lowShown, high: b.high });
  const lo = b ? (lowShown || Math.round(b.high * 0.8)) : 0;
  const span = b ? Math.max(4, (b.high - lo) * 1.1) : 1;
  const mid = b ? (lo + b.high) / 2 : 0;
  const pos = (x: number) => Math.max(0, Math.min(100, b ? ((x - (mid - span)) / (2 * span)) * 100 : 50));
  const adjusting = e.mode === 'erg' && ride.timeline.length > 0 && !step?.step.letGo;
  const trend = adjusting && ride.breath ? breathTrend(ride.breath.st) : ride.cueState.closing;
  const words = b && ve != null ? (ve > b.high ? `Above the zone${trend ? `, ${trend}` : ''}` : step?.noFloor || ve >= lowShown ? `In zone${trend ? `, ${trend}` : ''}` : `Below the zone${trend ? `, ${trend}` : ''}`) : '';
  return (
    <section class="rd-card rd-hero">
      <div class="row between">
        <span class="caption">Breathing<span class="rd-smooth"> · 30-second average</span></span>
        {state && <span class={`rd-state ${state}`}>{state === 'on' ? 'In zone' : state === 'under' ? 'Below the zone' : 'Above the zone'}</span>}
      </div>
      <div class="rd-breath-pair rd-big-pair">
        <div class="rd-big num">{ve != null ? Math.round(ve) : '—'}<small>L/min</small></div>
        <div class="rd-big num rd-big-b">{ride.shownBreath?.br != null ? brShown(ride.shownBreath.br) : '—'}<small>a minute</small></div>
      </div>
      {b && step ? (
        <>
          <div class="rd-target"><span class="muted">Target</span><b class="num" style={`color:${breathZoneVar(b.zone)}`}>Zone {b.zone} · {b.text}</b></div>
          <div class="rd-band" aria-hidden="true">
            <div class="rd-band-track" />
            <div class="rd-band-ok" style={`left:${pos(lowShown || lo - span)}%;width:${Math.max(2, pos(b.high) - pos(lowShown || lo - span))}%`} />
            {mv != null && <div class="rd-band-mark" style={`left:${pos(mv)}%`} />}
          </div>
          <div class="rd-band-words"><span>Too easy</span><span>{words}</span><span>Too hard</span></div>
        </>
      ) : <div class="rd-target"><span class="muted">{e.workoutDone && ride.timeline.length ? 'Workout complete: ride on, or end the ride.' : noTargetWords(step, 'power', trainerOk && e.mode !== 'self', knownFtp(profile)) ?? 'No target.'}</span></div>}
      {ride.breathStopped ? (
        <div class="rd-ask" role="group" aria-label="Breathing has stopped arriving">
          <span>Breathing has stopped arriving.{adjusting ? ' The trainer is holding these watts.' : ''}</span>
          {ride.setup.workout?.bases.includes('hr') && ride.live.bpm != null && <button class="btn" onClick={() => carryOnWithout('hr')}>Carry on by heart rate</button>}
          <button class="btn quiet" onClick={() => carryOnWithout('power')}>Carry on by power</button>
        </div>
      ) : (() => {
        const slot = hrSlot({ adjusting, status: ride.breath?.status, cue: step && b ? ride.cue : undefined });
        if (slot.kind === 'status') return <div class="rd-signal quiet" aria-live="polite"><span>{slot.text}</span></div>;
        if (slot.kind === 'signal') {
          const w = CUE_WORDS[slot.cue];
          return (
            <div class="rd-signal on" role="status" aria-live="polite">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{slot.cue === 'under' ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M19 12l-7 7-7-7" />}</svg>
              <b>{w.head}</b><span class="rd-signal-how">{w.short}</span>
            </div>
          );
        }
        return <div class="rd-signal" aria-hidden="true" />;
      })()}
      {adjusting && ride.breath?.st.asking && !ride.breathStopped && (
        <div class="rd-ask" role="group" aria-label="Breathing staying low">
          <span>Your breathing is staying low today.</span>
          <button class="btn" onClick={() => answerBreath('harder')}>Allow harder</button>
          <button class="btn quiet" onClick={() => answerBreath('keep')}>Keep it here</button>
        </div>
      )}
      {!bare && <><div class="rd-grow" /><BreathControls ride={ride} trainerOk={trainerOk} /></>}
    </section>
  );
}

/**
 * Breathing (Step 3): ventilation over 30 seconds and breaths a minute, large and side by side (Step 2c, Part D,
 * 7 Nov 2026: with a strap that records breath size faintly, breathing rate carries as much as the litres); breath
 * size under them. No zones yet.
 */
function BreathTile({ shown, name }: { shown?: { ve?: number; br?: number; tv?: number }; name: string }) {
  return (
    <section class="rd-card rd-tile rd-breath">
      <div class="row between" style="gap:8px;min-width:0"><span class="caption">Breathing</span><span class="faint small rd-breath-from" title={name}>{name}</span></div>
      <div class="rd-breath-pair">
        <div class="rd-big2 num">{shown?.ve != null ? Math.round(shown.ve) : '—'}<small> L/min</small></div>
        <div class="rd-big2 num">{shown?.br != null ? brShown(shown.br) : '—'}<small> a minute</small></div>
      </div>
      <div class="rd-grow" />
      <div class="rd-tile-foot"><span><b class="num">{shown?.tv != null ? shown.tv.toFixed(1) : '—'}</b> L a breath</span></div>
    </section>
  );
}

/** On a ride by heart rate: power, for interest, from whichever device supplies it. */
function PowerTile({ watts, sensors, by = 'heart rate' }: { watts?: number; sensors: SensorState[]; by?: string }) {
  const meter = sensors.find((s) => s.kind === 'power' && s.status === 'connected');
  const trainer = sensors.find((s) => s.kind === 'trainer' && s.status === 'connected');
  const from = meter ? 'from your power meter' : trainer ? 'from your trainer' : undefined;
  return (
    <section class="rd-card rd-tile">
      <span class="caption">Power{from ? ` · ${from}` : ''}</span>
      <div class="rd-big2 num">{watts ?? '—'}<small> W</small></div>
      <div class="rd-grow" />
      <div class="faint small">{from ? (by === 'breathing' ? 'What the trainer is giving you.' : 'Shown for interest, not as a target.') : `No power source: nothing needed for a ride by ${by}.`}</div>
    </section>
  );
}

/** A free ride's centre card: what the trainer is doing, large, with + and −. */
function FreeCard({ ride, trainerOk, phone }: { ride: ActiveRide; trainerOk: boolean; phone?: boolean }) {
  const e = ride.engine;
  const control = trainerOk && e.mode !== 'self';
  const [label, value, unit, down, up] = !control ? ['Riding with your gears', undefined, '', undefined, undefined]
    : e.mode === 'resistance' ? ['Resistance level', `${e.level}`, 'of 10', () => setRideLevel(e.level - 1), () => setRideLevel(e.level + 1)]
    : e.mode === 'erg' ? ['Holding', `${e.freeWatts}`, 'W', () => setRideFreeWatts(e.freeWatts - 5), () => setRideFreeWatts(e.freeWatts + 5)]
    : ['Flat road', undefined, '', undefined, undefined];
  return (
    <section class="rd-card rd-dial rd-free">
      <span class="caption" style="align-self:flex-start">Free ride</span>
      <div class="rd-free-body">
        <span class="muted">{label}</span>
        {value != null && <div class="rd-free-v num">{value}<small> {unit}</small></div>}
        {down && up && (
          <div class="rd-free-btns">
            <button class="btn" aria-label={`Lower ${label.toLowerCase()}`} onClick={down}>−</button>
            <button class="btn" aria-label={`Raise ${label.toLowerCase()}`} onClick={up}>+</button>
          </div>
        )}
        {value == null && <div class="num rd-dial-time">{mmss(e.timer)}</div>}
        <p class="faint small">{control ? (phone ? 'Change it with the buttons. Pick another way to ride on the Chart page.' : 'Change it with the buttons or the + and − keys. Pick another way to ride under the big number.') : 'Ride as you like; end the ride when you are done.'}</p>
      </div>
    </section>
  );
}

function Hero({ ride, profile, trainerOk, bare }: { ride: ActiveRide; profile: Profile; trainerOk: boolean; bare?: boolean }) {
  const e = ride.engine;
  const step = e.step ?? (e.workoutDone ? undefined : undefined);
  const noNumber = !knownFtp(profile);
  const band = step && hasTarget(step, 'power', profile) ? targetBand(step, 'power', profile, e.scale) : undefined;
  const w = ride.shownWatts;
  // The marker and the label use the calmer reading (smooth.ts); the big number stays the rider's chosen average.
  const mw = ride.markerWatts ?? w;
  const state = agreed(ride.band, w, band);
  const span = band ? Math.max(30, band.mid * 0.25) : 1;
  const pos = (x: number) => Math.max(0, Math.min(100, band ? ((x - (band.mid - span)) / (2 * span)) * 100 : 50));
  const ergNow = e.mode === 'erg' && trainerOk;
  return (
    <section class="rd-card rd-hero">
      <div class="row between">
        <span class="caption">Power<span class="rd-smooth"> · {ride.setup.smoothing === 1 ? 'every second' : `${ride.setup.smoothing}-second average`}</span></span>
        {state && <span class={`rd-state ${state}`}>{state === 'on' ? 'On target' : state === 'under' ? 'Under' : 'Over'}</span>}
      </div>
      <div class="rd-big num">{w ?? '—'}<small>W</small></div>
      {band ? (
        <>
          <div class="rd-target"><span class="muted">Target</span><b class="num" style={`color:${ZONE_VAR[step!.zone - 1]}`}>{band.text}</b><span class="faint">{ride.noShares ? (ergNow ? 'the trainer holds it' : '') : ergNow && !step!.step.single ? `the trainer holds ${band.mid} W` : `${shareOf(step!, e.scale)} of FTP${ergNow ? ' · the trainer holds it' : ''}`}</span></div>
          <div class="rd-band" aria-hidden="true">
            <div class="rd-band-track" />
            <div class="rd-band-ok" style={`left:${pos(band.low)}%;width:${Math.max(2, pos(band.high) - pos(band.low))}%`} />
            {mw != null && <div class="rd-band-mark" style={`left:${pos(mw)}%`} />}
          </div>
          <div class="rd-band-words"><span>Too easy</span><span>{bandWords(w, band.low, band.high)}</span><span>Too hard</span></div>
        </>
      ) : <div class="rd-target"><span class="muted">{e.workoutDone && ride.timeline.length ? 'Workout complete: ride on, or end the ride.' : noTargetWords(step, 'power', trainerOk && e.mode !== 'self', knownFtp(profile)) ?? (noNumber && step ? `Zone ${step.zone}, by feel: ${ZONE_FEEL[step.zone - 1]}. Your FTP is not known yet.` : 'Free ride: no target.')}</span></div>}
      {!bare && <><div class="rd-grow" /><PowerControls ride={ride} trainerOk={trainerOk} /></>}
    </section>
  );
}

/** The trainer's controls on a ride by heart rate. */
function HrControls({ ride, trainerOk }: { ride: ActiveRide; trainerOk: boolean }) {
  const e = ride.engine;
  return (
    <>
      {trainerOk && e.mode !== 'self' && (
        <div class="rd-controls">
          <TrainerSeg modes={ride.timeline.length ? ['erg', 'resistance', 'free'] : ['resistance', 'free']} value={e.mode} onPick={setRideMode} by="hr" />
          <span style="flex:1" />
          {ride.timeline.length > 0 && e.mode === 'resistance' && <Stepper label="Level" value={`${e.level}`} onDown={() => setRideLevel(e.level - 1)} onUp={() => setRideLevel(e.level + 1)} />}
        </div>
      )}
    </>
  );
}

/** The trainer's controls on a ride by breathing. */
function BreathControls({ ride, trainerOk }: { ride: ActiveRide; trainerOk: boolean }) {
  const e = ride.engine;
  return (
    <>
      {trainerOk && e.mode !== 'self' && (
        <div class="rd-controls">
          <TrainerSeg modes={['erg', 'resistance', 'free']} value={e.mode} onPick={setRideMode} by="breath" />
        </div>
      )}
      {trainerOk && e.mode !== 'self' && (e.mode === 'erg' || e.mode === 'resistance') && (
        <div class="rd-controls">
          <span class="faint small">{e.mode === 'erg' ? 'Set the watts yourself for the rest of this step' : 'Resistance level'}</span>
          <span style="flex:1" />
          {e.mode === 'erg' && <Stepper label="Watts" value={`${e.ergTarget() ?? '—'}`} onDown={() => nudgeBreath(-1)} onUp={() => nudgeBreath(1)} />}
          {e.mode === 'resistance' && <Stepper label="Level" value={`${e.level}`} onDown={() => setRideLevel(e.level - 1)} onUp={() => setRideLevel(e.level + 1)} />}
        </div>
      )}
    </>
  );
}

/** How the trainer is driven on a ride by power, and how hard: under the big number on a wide screen, on the Workout page on a phone. */
function PowerControls({ ride, trainerOk }: { ride: ActiveRide; trainerOk: boolean }) {
  const e = ride.engine;
  // With no FTP there are no watts for the trainer to hold, nor a target to make easier or harder.
  const byFeel = ride.timeline.length > 0 && !knownFtp(ride.setup.profile);
  return (
    <div class="rd-controls">
      {ride.setup.stc ? <span class="faint small">{e.step?.open ? "The trainer holds the set power until you can’t." : "The trainer holds the set power."}</span> : trainerOk ? (
        <TrainerSeg modes={byFeel ? ['resistance', 'free'] : ['erg', 'resistance', 'free']} value={e.mode} onPick={setRideMode} by="power" free={!ride.timeline.length} />
      ) : <span class="faint small">{ride.timeline.length && !byFeel ? "You're riding to the targets yourself." : 'Riding with your gears.'}</span>}
      <span style="flex:1" />
      {!ride.timeline.length ? null : e.mode === 'resistance' && trainerOk ? (
        <Stepper label="Level" value={`${e.level}`} onDown={() => setRideLevel(e.level - 1)} onUp={() => setRideLevel(e.level + 1)} />
      ) : e.mode !== 'free' && ride.timeline.length > 0 && !byFeel && !ride.setup.workout?.test ? (
        <Stepper label="Intensity" value={pct(e.scale)} onDown={() => setRideScale(e.scale - 0.01)} onUp={() => setRideScale(e.scale + 0.01)} />
      ) : null}
    </div>
  );
}

function Stepper({ label, value, onDown, onUp }: { label: string; value: string; onDown: () => void; onUp: () => void }) {
  return (
    <div class="rd-stepper">
      <span class="faint small">{label}</span>
      <button class="btn" aria-label={`Lower ${label.toLowerCase()}`} onClick={onDown}>−</button>
      <b class="num">{value}</b>
      <button class="btn" aria-label={`Raise ${label.toLowerCase()}`} onClick={onUp}>+</button>
    </div>
  );
}

function Dial({ ride, step, next, then, profile }: { ride: ActiveRide; step?: TimelineStep; next?: TimelineStep; then?: TimelineStep; profile: Profile }) {
  const e = ride.engine;
  const C = 2 * Math.PI * 110;
  const arc = C * 0.75;
  if (!step) {
    return (
      <section class="rd-card rd-dial">
        <span class="caption">{ride.timeline.length ? 'Workout complete' : 'Free ride'}</span>
        <div class="rd-dial-done">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--good)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6.5" /></svg>
          <div class="num rd-dial-time">{mmss(e.timer)}</div>
          <p class="muted">{ride.timeline.length ? 'Keep riding as long as you like, or end the ride.' : 'Ride as you like; end the ride when you are done.'}</p>
        </div>
      </section>
    );
  }
  const done = e.position - step.start;
  const left = step.end - e.position;
  const frac = step.open ? 1 : Math.max(0, Math.min(1, done / step.seconds));
  const band = (s: TimelineStep) => (ride.setup.byBreath ? breathBand(s, profile, e.scale)?.text : undefined) ?? targetWords(s, ride.setup.basis, profile, e.scale);
  const zoneColour = (s: TimelineStep) => { const bz = ride.setup.byBreath ? breathBand(s, profile, e.scale)?.zone : undefined; return bz ? breathZoneVar(bz) : ZONE_VAR[(ride.setup.basis === 'hr' ? hrZoneOf(s, profile) : s.zone) - 1]; };
  return (
    <section class="rd-card rd-dial">
      <div class="row between" style="align-self:stretch">
        <span class="caption">{stepCaption(step, ride.timeline)}</span>
        {(() => { const bz = ride.setup.byBreath ? breathBand(step, profile, e.scale)?.zone : undefined; const z = bz ?? (ride.setup.basis === 'hr' ? hrZoneOf(step, profile) : step.zone); return !ride.noShares && <span class="rd-zone" style={`--c:${bz ? breathZoneVar(bz) : ZONE_VAR[z - 1]}`}>{pillOf(ride, step, profile, z, !!bz)}</span>; })()}
      </div>
      <div class="rd-ring">
        <svg viewBox="0 0 260 260" aria-hidden="true">
          <g transform="rotate(135 130 130)" fill="none" stroke-width="14" stroke-linecap="round">
            <circle cx="130" cy="130" r="110" stroke="var(--line)" stroke-dasharray={`${arc} ${C}`} />
            <circle cx="130" cy="130" r="110" stroke="var(--accent)" stroke-dasharray={`${arc * frac} ${C}`} />
          </g>
        </svg>
        <div class="rd-ring-text">
          <span class="num rd-dial-time">{mmss(step.open ? done : left)}</span>
          <span class="muted">{step.open ? 'held' : 'left in this step'}</span>
          <span class="faint small">{step.open ? UNTIL : `${mmss(done)} of ${mmss(step.seconds)} done`}</span>
        </div>
      </div>
      {/* The message line (10 Nov 2026): the workout's own voice, directly under the ring. Two lines' room, so a long
          cue doesn't move Next. A ride's cue arrives in teal and settles to ink; a step without one shows the plain default. */}
      <div class="rd-msg" aria-live="polite">
        {step.ramp || step.open ? <p class="rd-cue">{OPEN_CUE}</p>
          : cueAt(step, done) ? <p key={`${step.index}|${cueAt(step, done)}`} class="rd-cue rd-cue-own">{cueAt(step, done)}</p>
          : <p class="rd-cue rd-cue-default">{step.cadence ? holdCadence(step.cadence, ride.live.cadence != null || e.samples.some((s) => s.cad != null)) : step.step.letGo ? 'Start a little easier than feels right, then hold it even.' : step.work ? 'Settle in and hold it steady.' : 'Easy: spin and recover.'}</p>}
      </div>
      <div class="rd-grow" />
      <div class="rd-next">
        {next ? <div><span class="caption">Next</span><i style={`background:${zoneColour(next)}`} /><b>{next.name}</b><span class="num muted">{lengthOf(next)} · {comingWords(step, next, band(next))}</span></div>
          : <div><span class="caption">Next</span><i style="background:var(--good)" /><b>Workout complete</b><span class="muted">ride on, or end</span></div>}
        {then && <div><span class="caption">Then</span><i style={`background:${zoneColour(then)}`} /><span class="muted">{then.name}</span><span class="num muted">{lengthOf(then)} · {comingWords(next, then, band(then))}</span></div>}
      </div>
    </section>
  );
}

function HrTile({ bpm, samples, profile }: { bpm?: number; samples: Sample[]; profile: Profile }) {
  const zone = bpm && knownLthr(profile) ? zoneAt(bpm, profile.lthr, rideHrZones(profile)) : undefined;
  const last = samples.slice(-600).map((s) => s.hr).filter((x): x is number => x != null && x > 0);
  const lo = last.length ? Math.min(...last) - 3 : 0, hi = last.length ? Math.max(...last) + 3 : 1;
  const pts = last.map((h, i) => `${(i / Math.max(1, last.length - 1)) * 200},${40 - ((h - lo) / Math.max(1, hi - lo)) * 36 - 2}`).join(' ');
  const move = heartMove(samples);
  return (
    <section class="rd-card rd-tile">
      <div class="row between"><span class="caption">Heart rate</span>{zone && <span class="rd-zone" style={`--c:${ZONE_VAR[zone - 1]}`}>Zone {zone}</span>}</div>
      <div class="rd-big2 num rd-hr">{bpm != null ? Math.round(bpm) : '—'}<small> bpm</small></div>
      <div class="rd-grow" />
      {last.length > 10 && <svg class="rd-spark" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="var(--z6)" stroke-width="2" vector-effect="non-scaling-stroke" /></svg>}
      <div class="faint small">{move ? move.words : 'How your heart rate has moved appears here after a minute.'}</div>
    </section>
  );
}

/**
 * The workout's targets as zone-coloured blocks with the ride drawn over them,
 * and a strip beneath, on one time axis. By power: power over the watts
 * targets, heart rate beneath. By heart rate: heart rate over the zone bands,
 * power beneath (when there is any).
 */
export function RideChart({ timeline, samples, profile, position, live, by = 'power', rider = profile }: { /** Whose FTP the line stands for: `profile` can hold a test's own reference in its place. No line for a rider with none. */ rider?: Profile; timeline: TimelineStep[]; samples: Sample[]; profile: Profile; position?: number; live?: boolean; by?: 'power' | 'hr' | 'breath' }) {
  // A free ride's chart starts ten minutes wide and grows with the ride.
  const total = Math.max(totalSeconds(timeline), samples.length ? (samples[samples.length - 1].p ?? samples.length) + 1 : 0, timeline.length ? 60 : 600);
  const W = 1000, H = 200, HH = 56;
  const x = (sec: number) => (sec / total) * W;
  // By breathing (11 Nov 2026): the main plot is ventilation over each step's breathing target, with power beneath,
  // just as a ride by heart rate draws heart rate over its zones. Without the rider's breathing zones it falls back.
  const byBreath = by === 'breath' && !!breathZones(profile);
  const byHr = by === 'hr' || (by === 'breath' && !byBreath);
  const alt = byHr || byBreath;
  const ws = samples.map((s) => s.w ?? 0);
  const ves = byBreath ? samples.map((s) => s.ve).filter((v): v is number => v != null && v > 0) : [];
  const bBands = byBreath ? timeline.map((s) => breathBand(s, profile)) : [];
  const hrs = samples.map((s) => s.hr).filter((h): h is number => h != null && h > 0);
  const hasPower = samples.some((s) => s.w != null);
  // The main plot's scale: watts from 0, or bpm across the useful range.
  const bands = byHr ? timeline.map((s) => targetBand(s, 'hr', profile)) : [];
  // With no number to build targets on, each step stands as high as it is hard beside the others: the ride's shape, with no scale.
  const byFeel = byBreath ? false : byHr ? !knownLthr(profile) : !(profile.ftp > 0);
  const top = byBreath ? Math.max((profile.vt2Ve ?? 60) * 1.25, ...ves.map((v) => v * 1.05), ...bBands.map((b) => (b ? b.high * 1.1 : 0))) : byHr ? Math.max(profile.maxHr, ...hrs, ...bands.map((b) => b.high + 5)) : Math.max(profile.ftp * 1.25, ...timeline.map((s) => (s.step.single ? s.mid : s.high) * profile.ftp * 1.1), ...(ws.length ? [Math.max(...ws) * 1.05] : []));
  // Breathing's scale starts a little under the lowest target or reading, not at zero, so the bands have room to be read.
  const bLows = bBands.map((b) => (b ? b.low || b.high * 0.8 : 0)).filter((v) => v > 0);
  const bottom = byBreath ? Math.max(0, Math.floor(Math.min(...ves, ...bLows, (profile.vt2Ve ?? 60) * 0.5) * 0.75)) : byHr ? Math.min(Math.round(profile.lthr * 0.55), ...hrs.map((h) => h - 5)) : 0;
  const y = (v: number) => H - ((v - bottom) / Math.max(1, top - bottom)) * H;
  const shape = (s: TimelineStep) => H * (1 - Math.min(1, s.mid / 1.5));
  // The strip beneath: heart rate (by power) or power (by heart rate).
  const stripVals = alt ? ws : hrs;
  const slo = alt ? 0 : Math.min(80, ...hrs), shi = alt ? Math.max(100, ...ws) * 1.05 : Math.max(profile.maxHr, ...hrs);
  const sy = (v: number) => HH - ((v - slo) / Math.max(1, shi - slo)) * (HH - 4) - 2;
  // The main line, smoothed over 5 s so it reads at a glance (breathing over 30 s, as the big number is).
  const val = (s: Sample) => (byBreath ? s.ve : byHr ? s.hr : s.w);
  const span = byBreath ? 29 : 4;
  const lineAt = samples.map((s, i) => {
    const from = Math.max(0, i - span);
    let sum = 0, n = 0; for (let k = from; k <= i; k++) { const v = val(samples[k]); if (v != null && v > 0) { sum += v; n++; } }
    return n ? `${x(s.p ?? i).toFixed(1)},${y(sum / n).toFixed(1)}` : '';
  });
  // Each stretch ridden is a line of its own: nothing is drawn across a part that was skipped (24 Dec 2026).
  const order = new Map(samples.map((s, i) => [s, i]));
  const stretches = runs(samples);
  const lines = stretches.map((r) => r.map((s) => lineAt[order.get(s)!]).filter(Boolean).join(' ')).filter(Boolean);
  const skipped = timeline.length ? skippedSpans(samples, live ? position : undefined) : [];
  const strips = stretches.map((r) => (alt
    ? (hasPower ? r.map((s) => `${x(s.p ?? order.get(s)!).toFixed(1)},${sy(s.w ?? 0).toFixed(1)}`).join(' ') : '')
    : r.filter((s) => s.hr).map((s) => `${x(s.p ?? order.get(s)!).toFixed(1)},${sy(s.hr!).toFixed(1)}`).join(' '))).filter(Boolean);
  const tick = total <= 12 * 60 ? 120 : total <= 35 * 60 ? 300 : total <= 90 * 60 ? 600 : total <= 150 * 60 ? 900 : total <= 240 * 60 ? 1800 : 3600;
  const ticks: number[] = [];
  for (let t = 0; t <= total; t += tick) ticks.push(t);
  const nowX = position != null ? x(position) : undefined;
  const threshold = byBreath ? (profile.vt2Ve ?? 0) : byHr ? profile.lthr : knownFtp(rider) ? profile.ftp : 0;
  return (
    <div class="rd-chart">
      <div class="rd-chart-pw">
        <svg class="rd-chart-p" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={byBreath ? "Breathing over the workout's breathing targets" : byHr ? "Heart rate over the workout's zones" : "Power over the workout's targets"}>
          {/* A bar chart on every kind of ride (27 Nov 2026): each step is a bar in its zone colour. Steps to come are
              near full strength, the one being ridden is full strength with an outline, finished ones are dimmed. By
              heart rate or breathing the bar rises to the top of the step's zone, and its brighter cap is the zone itself. */}
          {timeline.map((s, i) => {
            const now = live && position != null && s.start <= position && (position < s.end || (!!s.open && position === s.end && i === timeline.length - 1));
            const op = !live ? 0.7 : now ? 1 : position != null && s.end <= position ? 0.38 : 0.82;
            const bx = x(s.start), bw = Math.max(0.5, x(s.end) - x(s.start) - 1.6);
            const edge = (top: number) => now && <rect x={bx} y={top} width={bw} height={Math.max(1, H - top)} fill="none" stroke="var(--ink)" stroke-width="1.5" vector-effect="non-scaling-stroke" />;
            if (byFeel) return <g key={s.index}><rect x={bx} y={shape(s)} width={bw} height={H - shape(s)} fill={ZONE_VAR[s.zone - 1]} opacity={op * 0.42} />{edge(shape(s))}</g>;
            if (byBreath || byHr) {
              const b = byBreath ? bBands[i] : bands[i];
              if (!b) return null;
              const fill = byBreath ? breathZoneVar(bBands[i]!.zone) : ZONE_VAR[hrZoneOf(s, profile) - 1];
              const y1 = y(b.high), y0 = b.low ? Math.min(H, y(b.low)) : H;
              return <g key={s.index}>
                {y0 < H && <rect x={bx} y={y0} width={bw} height={H - y0} fill={fill} opacity={op * 0.42} />}
                <rect x={bx} y={y1} width={bw} height={Math.max(1, y0 - y1)} fill={fill} opacity={op} />
                {edge(y1)}
              </g>;
            }
            // By power, the brighter top of the bar is the step's range (Build 2, 23 Dec 2026); an all-out step, a ceiling and a test's set watts have none.
            const [lo, hi] = s.watts ?? [s.low * profile.ftp, s.high * profile.ftp], whole = s.noFloor || s.step.allOut || s.step.letGo || !!s.step.single;
            const t = y(whole && !s.noFloor ? s.mid * profile.ftp : hi), t0 = whole ? H : y(lo), fill = ZONE_VAR[s.zone - 1];
            return <g key={s.index}>
              {t0 < H && <rect x={bx} y={t0} width={bw} height={H - t0} fill={fill} opacity={op * BELOW_BAND} />}
              <rect x={bx} y={t} width={bw} height={Math.max(1, t0 - t)} fill={fill} opacity={op} />
              {edge(t)}
            </g>;
          })}
          {threshold > 0 && <line x1="0" x2={W} y1={y(threshold)} y2={y(threshold)} stroke="var(--ink-3)" stroke-dasharray="4 5" vector-effect="non-scaling-stroke" />}
          {/* A part that was skipped is paled almost to the card: it was planned, and not ridden. */}
          {skipped.map((k) => <rect key={`k${k.from}`} class="rd-skipped" x={x(k.from)} y="0" width={Math.max(0, x(k.to) - x(k.from))} height={H} fill="var(--bg-2)" opacity="0.8" />)}
          {lines.map((line, i) => <polyline key={`b${i}`} points={line} fill="none" stroke="var(--bg-2)" stroke-opacity="0.6" stroke-width="4.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />)}
          {lines.map((line, i) => <polyline key={`l${i}`} points={line} fill="none" stroke={byBreath ? 'var(--aqua)' : byHr ? 'var(--z6)' : 'var(--ink)'} stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />)}
          {nowX != null && live && <line x1={nowX} x2={nowX} y1="0" y2={H} stroke="var(--today)" stroke-width="2" vector-effect="non-scaling-stroke" />}
        </svg>
        {threshold > 0 && <span class={`rd-ftp${timeline.some((s) => s.open) ? ' at-left' : ''}`} style={y(threshold) < H * 0.12 ? `top:calc(${(y(threshold) / H) * 100}% + 4px)` : `bottom:calc(${100 - (y(threshold) / H) * 100}% + 4px)`}>{byBreath ? `Second threshold ${Math.round(threshold)} L/min` : byHr ? `Threshold ${profile.lthr} bpm` : `FTP ${profile.ftp} W`}</span>}
      </div>
      {(!alt || hasPower) && (
        <svg class="rd-chart-h" viewBox={`0 0 ${W} ${HH}`} preserveAspectRatio="none" role="img" aria-label={alt ? 'Power' : 'Heart rate'}>
          <rect x="0" y="0" width={W} height={HH} fill="var(--bg)" />
          {stripVals.length > 0 && strips.map((strip, i) => <polyline key={i} points={strip} fill="none" stroke={alt ? 'var(--ink-2)' : 'var(--z6)'} stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />)}
          {nowX != null && live && <line x1={nowX} x2={nowX} y1="0" y2={HH} stroke="var(--today)" stroke-width="2" vector-effect="non-scaling-stroke" />}
        </svg>
      )}
      <div class="rd-chart-x" aria-hidden="true">
        {ticks.filter((t) => !(nowX != null && live && Math.abs(x(t) - nowX) < W * (timeline.some((s) => s.open) ? 0.1 : 0.045))).map((t) => <span key={t} style={timePlace(t / total)}>{clock(t)}</span>)}
        {nowX != null && live && <span class="now" style={`left:${(nowX / W) * 100}%;transform:translateX(-50%)`}>Now</span>}
      </div>
    </div>
  );
}

// ── Ride complete (spec screen 4) ───────────────────────────────────────────

/** The swatch beside "Target": the plain color the steps are drawn in when no FTP is known. */
const boxOf = (tl: TimelineStep[]): string => (tl[0]?.step.fixedWatts != null ? 'bx plain' : 'bx');

export function RideDone({ rec, workout, planned, timeline, profile, recovered, stamp }: { /** Changes when the rider's record does. */ stamp?: unknown; rec: Recording; workout?: Workout; planned?: PlannedWorkout; timeline: TimelineStep[]; profile: Profile; recovered?: boolean }) {
  const byHr = rec.basis === 'hr';
  const t = rideFigures(rec, profile);
  const testKind = workout?.test;
  // An open-ended ramp has no planned length or load to measure against.
  const plannedStats = workout && !isOpenTest(testKind) ? workoutStats(workout.blocks) : undefined;
  // A test's results, worked out from the recording; what the rider chose is kept with them on the recording.
  const [test, setTest] = useState<TestResult | undefined>(() => {
    if (!testKind) return undefined;
    // Read against the settings the test was ridden with; the highest heart rate seen and the riding's FTP follow below.
    const found = testFound(testKind, rec, timeline, profile.weightKg, { ftp: rec.ftp, lthr: rec.lthr, maxHr: profile.maxHr });
    const was = rec.test;
    return { ...found, ftpBefore: was?.ftpBefore ?? profile.ftp, ftpAction: was?.ftpAction, lthrBefore: was?.lthrBefore ?? (found.lthrEstimate != null ? profile.lthr : undefined), lthrAction: was?.lthrAction, zonesAction: was?.zonesAction, ...(was?.before ? { before: was.before } : {}),
      // Taken before the trainer let go: what the rider took is still said.
      ...(was && found.trainerHeld ? { ftpEstimate: was.ftpAction === 'updated' ? was.ftpEstimate : undefined, lthrEstimate: was.lthrAction === 'updated' ? was.lthrEstimate : undefined } : {}) };
  });
  useEffect(() => {
    if (test) void patchRecording(rec.id, { test });
    // Part A: the ramp read again with the highest heart rate seen in the rider's rides and the FTP recent riding shows, before the rider acts on it.
    if (testKind !== 'ramp') return;
    void rampContextFor({ ftp: rec.ftp, lthr: rec.lthr, maxHr: profile.maxHr }, rec.activityId).then((ctx) => {
      if (ctx.learnedMaxHr == null && ctx.cpFtp == null) return;
      setTest((cur) => {
        if (!cur || cur.ftpAction || cur.lthrAction || cur.zonesAction) return cur;
        const next = withActions(testFound('ramp', rec, timeline, profile.weightKg, ctx), cur);
        void patchRecording(rec.id, { test: next });
        return next;
      });
    });
  }, []);
  const changeTest = async (r: TestResult) => {
    setTest(r);
    await patchRecording(rec.id, { test: r });
    // Already saved: the kept copy (which syncs to the other devices) follows the choice.
    const now = await getRecording(rec.id);
    const { before: _before, ...kept } = r;
    for (const id of [now?.activityId, now?.localId]) if (id) await setSetting(resultKeyFor(r, id), kept);
  };
  // The ride is drawn and judged with the numbers it was ridden at, even after a test result changes the settings.
  // A ramp test ridden with no FTP was built on the ramp's own fixed watts, and is drawn from them.
  const asRidden: Profile = { ...profile, ftp: testKind === 'ramp' ? rampRef(rec.ftp) : rec.ftp, lthr: rec.lthr };
  // Step 5 (11 Nov 2026): a ride by breathing is judged against its breathing targets, with the zones it was ridden with.
  const byBreath = !!rec.byBreath && !!breathZones(asRidden);
  const by: 'power' | 'hr' | 'breath' = byBreath ? 'breath' : rec.basis;
  // The threshold heart-rate test, and a ride whose number was not known, had no target to be on.
  const aimed = (s: TimelineStep) => testKind !== 'lthr' && hasTarget(s, rec.basis, asRidden);
  const bandOf = (s: TimelineStep) => (byBreath ? breathBand(s, asRidden) : undefined) ?? (aimed(s) || s.step.letGo ? targetBand(s, rec.basis, asRidden) : undefined);
  const stats = stepStats(rec.samples, timeline, bandOf, by, stopsOf(rec.events));
  const work = stats.filter((s) => isEffort(s.step, by) && s.seconds > 0);
  const doneSteps = stats.filter((s) => s.seconds >= s.step.seconds * 0.9).length;
  const note = byBreath ? observationHr(stats, 'breathing') : byHr ? observationHr(stats) : observation(stats);
  const zoneTime = byBreath && timeline.length ? timeInZone(rec.samples, timeline, (s) => breathBand(s, asRidden), (x) => x.ve) : byHr && timeline.some(aimed) ? timeInZone(rec.samples, timeline, (s) => (aimed(s) ? bandOf(s) : undefined)) : undefined;
  // Said only where there is an upload to wait for.
  const uploads = !!useSyncState().connected;
  const [rpe, setRpe] = useState<number | undefined>(rec.rpe);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'waiting'>(rec.activityId || rec.localId || rec.supersededBy ? 'saved' : 'idle');
  // The app saves a waiting ride by itself when it comes back to the front: the summary says so and does not offer Save again.
  const isSaved = !!(rec.activityId || rec.localId || rec.supersededBy);
  useEffect(() => { if (isSaved) setState((s) => (s === 'idle' ? 'saved' : s)); }, [isSaved]);
  useEffect(() => { if (!recovered) void refreshRide(); }, [profile, stamp]);
  const [said, setSaid] = useState<string>(rec.supersededBy ? KEPT_GARMIN : '');
  const [garmins, setGarmins] = useState(!!rec.supersededBy);
  const want = plannedSeconds(workout);
  const short = !!workout && (rideSeconds(rec) < TRIVIAL_SECONDS || (!!want && rideSeconds(rec) < want * 0.2));
  const hasPower = t.avgPower != null;
  const when = new Date(rec.startMs);
  const [phone] = useState(phoneScreen);
  const pad = usePadUpright();
  const brief = phone || pad;
  const { pager, page, goTo, onScroll } = usePages(2);

  const pick = async (n: number) => {
    const v = rpe === n ? undefined : n;
    setRpe(v);
    await setRideEffort(v);
    await patchRecording(rec.id, { rpe: v });
  };
  const save = async () => {
    setState('saving');
    const r = await uploadRide(rec.id);
    await refreshRide();
    // The ride is in the record now: every screen reads it again (23 Nov 2026: no pull from a data service does that for it).
    notify();
    setSaid(r.text);
    setGarmins(!!r.superseded);
    setState(r.ok ? 'saved' : 'waiting');
    if (!r.superseded) toast({ ok: r.ok, text: r.text });
  };
  // The Garmin's recording was kept; the rider would rather have Antogo's.
  const ours = async () => {
    setState('saving');
    const r = await keepVeloiqInstead(rec.id);
    notify();
    setSaid(r.text);
    setGarmins(false);
    setState(r.ok ? 'saved' : 'waiting');
    toast({ ok: r.ok, text: r.text });
  };
  const done = () => { clearRide(); go('today'); };
  const rideChart = (
        <section class="rd-card rd-chartcard">
          <div class="rd-chart-head"><span class="caption">The ride</span>{byBreath ? <>
            <span class="rd-key"><i class="ln br" />{brief ? 'Your breathing' : 'Your breathing, 30-second average'}</span>{timeline.length > 0 && <span class="rd-key"><i class="bx" />{brief ? 'Target' : 'Breathing target'}</span>}{hasPower && <span class="rd-key"><i class="ln" />Power</span>}
          </> : byHr ? <>
            <span class="rd-key"><i class="ln hr" />Your heart rate</span>{timeline.length > 0 && <span class="rd-key"><i class="bx" />{timeline.some(aimed) ? 'Target zone' : 'The steps'}</span>}{hasPower && <span class="rd-key"><i class="ln" />Power</span>}
          </> : <>
            <span class="rd-key"><i class="ln" />Your power</span>{timeline.length > 0 && <span class="rd-key"><i class={boxOf(timeline)} />{byFeel(timeline, asRidden) ? 'The steps' : brief || !rec.ftp ? 'Target' : 'Target, colored by zone'}</span>}<span class="rd-key"><i class="ln hr" />Heart rate</span>
          </>}</div>
          <RideChart timeline={timeline} samples={rec.samples} profile={asRidden} rider={{ ...profile, ftp: rec.ftp }} by={by} />
        </section>
  );
  const discard = async () => {
    if (!await ask('Discard this ride?\n\nIt won\'t be saved anywhere.', { ok: 'Discard', cancel: 'Keep the ride' })) return;
    // Saved meanwhile by the app itself (it saves a waiting ride when it comes back to the front): it is in the record now.
    const now = await getRecording(rec.id);
    if (now?.localId || now?.activityId) { setState('saved'); setSaid('Your ride was saved while this page was open. To remove it, open it in Activities and delete it there.'); return; }
    // Numbers taken from this ride can go with it: whether they do is the rider's choice.
    const back = await putBackAsk(test);
    if (back && await ask(back, { ok: 'Put them back', cancel: 'Keep the new ones' })) { await putBack(test!); toast({ ok: true, text: 'Your numbers are as they were before this ride.' }); }
    await deleteRecording(rec.id);
    clearRide();
    go('today');
  };

  // The ride's six numbers (five where one has nothing to show), by what the ride was ridden by.
  // With no FTP and no threshold heart rate yet there is nothing to score it with: said, never worked out on a stand-in.
  const load: Cell = { label: t.loadName, value: t.load ?? '—', unit: t.waiting ? 'not known yet' : rec.simulated ? '· practice' : plannedStats ? `of ${plannedStats.tss}` : undefined };
  const length: Cell = { label: 'Duration', value: clock(t.seconds) };
  const avgHr: Cell = { label: 'Average heart rate', value: t.avgHr ?? '—', unit: 'bpm' };
  const topHr: Cell = { label: 'Highest heart rate', value: t.maxHr ?? '—', unit: 'bpm' };
  const avgPw: Cell = { label: 'Average power', value: t.avgPower ?? '—', unit: 'W' };
  const far: Cell = { label: 'Distance', value: distText(t.distanceM, profile) };
  const inZone = (label: string): Cell | undefined => zoneTime ? { label, value: clock(zoneTime.seconds), unit: zoneTime.share != null ? `· ${pct(zoneTime.share)}` : undefined } : undefined;
  const ves = rec.samples.map((x) => x.ve).filter((x): x is number => x != null && x > 0);
  const figs: Cell[] = (byBreath ? [length, load, { label: 'Average ventilation', value: ves.length ? Math.round(ves.reduce((x, y) => x + y, 0) / ves.length) : '—', unit: 'L/min' }, inZone('Time in breathing zone'), avgPw, avgHr]
    : byHr ? [length, load, avgHr, inZone('Time in target zone') ?? topHr, hasPower ? avgPw : undefined, far]
    : hasPower ? [length, load, { label: metricNames().power, value: t.np ?? '—', unit: 'W' }, avgPw, avgHr, { label: 'Work done', value: t.kj ?? '—', unit: 'kJ' }]
    : [length, load, far, topHr, avgHr, { label: 'Average cadence', value: t.avgCadence ?? '—', unit: 'rpm' }]).filter((c): c is Cell => !!c);
  const figCard = (
    <div class="rd-card rd-figs" style={`--n:${figs.length}`}>
      {figs.map((c) => <div key={c.label}><span class="caption">{c.label}</span>{c.unit ? <span><b class="num">{c.value}</b><small> {c.unit}</small>{c.note && <small class="rd-fig-note"><i> · </i>{c.note}</small>}</span> : <b class="num">{c.value}</b>}</div>)}
    </div>
  );
  const verdict = <>
    {rec.simulated ? <span class="pill">{PRACTICE_RIDE}</span> : short ? <span class="pill">Too short to count as this workout: saved as a ride on its own</span>
      : planned && planned.date === rec.date ? <span class="rd-state on">Today's planned session</span> : workout ? <span class="pill">Goes on {rec.date === today() ? "today's" : 'its day\'s'} calendar as done</span> : null}
    {timeline.length > 0 && !isOpenTest(testKind) && <span class="pill">{doneSteps === timeline.length && timeline.length > 1 ? `All ${timeline.length} steps done` : `${doneSteps} of ${plural(timeline.length, 'step')} done`}</span>}
  </>;
  const whenWords = `${when.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  // The efforts' columns: on a phone, three after the step's name, in fewer words.
  const heads = byBreath ? (brief ? ['Effort', 'Ventilation', 'In zone', 'Heart rate'] : ['Step', 'Average ventilation', 'Time in breathing zone', 'Average power', 'Average heart rate'])
    : byHr ? (brief ? ['Effort', 'Heart rate', 'In zone', 'Highest'] : ['Step', 'Average heart rate', 'Time in zone', 'Highest heart rate', ...(hasPower ? ['Average power'] : [])])
    : brief ? ['Effort', 'Power', 'On target', 'Heart rate'] : ['Step', 'Average power', 'Time on target', 'Average heart rate', 'Highest heart rate'];
  const good = (s: StepStats) => `num ${s.onTarget != null && s.onTarget >= 0.8 ? 'good' : ''}`;
  const share = (s: StepStats) => (s.onTarget != null ? pct(s.onTarget) : '—');
  const w = (v?: number) => (v != null ? `${v} W` : '—');
  const hr = (v?: number) => (v != null ? `${v} bpm` : '—');
  const named = (s: StepStats, colour: string) => <td><i style={`background:${colour}`} />{s.step.name}{s.step.setNote ? <span class="faint"> · {s.step.setNote}</span> : null}</td>;
  const efforts = work.length > 0 ? (
    <>
      <h2 class="pl-h2">{work.length === 1 ? 'The effort' : `The ${work.length === 2 ? 'two' : work.length === 3 ? 'three' : work.length} efforts`}</h2>
      <table class="rd-table">
        <thead><tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{work.map((s) => (
          <tr key={s.step.index}>
            {byBreath ? <>
              {named(s, breathZoneVar(breathBand(s.step, asRidden)?.zone ?? 1))}
              <td class="num">{s.avgVe != null ? `${Math.round(s.avgVe)} L/min` : '—'}</td>
              <td class={good(s)}>{share(s)}</td>
              {!brief && <td class="num">{w(s.avgPower)}</td>}
              <td class="num">{hr(s.avgHr)}</td>
            </> : byHr ? <>
              {named(s, ZONE_VAR[hrZoneOf(s.step, profile) - 1])}
              <td class="num">{hr(s.avgHr)}</td>
              <td class={good(s)}>{share(s)}</td>
              <td class="num">{hr(s.maxHr)}</td>
              {hasPower && !brief && <td class="num">{w(s.avgPower)}</td>}
            </> : <>
              {named(s, ZONE_VAR[s.step.zone - 1])}
              <td class="num">{w(s.avgPower)}</td>
              <td class={good(s)}>{share(s)}</td>
              <td class="num">{hr(s.avgHr)}</td>
              {!brief && <td class="num">{hr(s.maxHr)}</td>}
            </>}
          </tr>
        ))}</tbody>
      </table>
    </>
  ) : <><h2 class="pl-h2">The ride</h2><p class="muted">{timeline.length ? 'No hard efforts in this workout to compare.' : 'A free ride: no workout to compare against.'}</p></>;
  const finding = note ? <div class="rd-note"><span class="pl-kind">↗</span><p>{note}</p></div> : null;
  const cueLines = rec.cues?.lines.length ? rec.cues.lines.filter((l) => l.t <= rec.timerSeconds + 1) : [];
  const cueTitle = `What the cues said${rec.cues?.by === 'ai' ? ', written for you by your AI' : ''}`;
  const chips = (
    <div class="rd-effort" role="group" aria-label="Effort from 1 to 10">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button key={n} class={`chip${rpe === n ? ' on' : ''}`} aria-pressed={rpe === n} onClick={() => void pick(n)}>{n}</button>)}
    </div>
  );
  const savedBox = (
    <div class="rd-saved"><span class="rd-state on">{garmins ? "Your device's kept" : 'Saved'}</span><span class="small">{said || 'Your ride is saved.'}</span>
      {garmins && <button class="btn quiet sm" onClick={() => void ours()}>Save Antogo's instead</button>}
      {!garmins && <HealthLine id={rec.id} />}</div>
  );
  const saveWord = state === 'saving' ? 'Saving…' : state === 'waiting' ? 'Try saving again' : 'Save ride';

  // What becomes of the ride. On a phone or an iPad only the two a rider must know are said, where there is room for one line:
  // a ride still to be saved, and (25 Dec 2026) one for practice, which a computer alone said counts toward nothing.
  // A phone on its side has the room for it under the ride's name, and not under the buttons.
  const keptWords = state === 'waiting' ? `The ride is kept on ${thisDevice()} and tried again each time the app opens.` : rec.simulated ? `A practice ride is kept on ${thisDevice()} when you save it, and counts toward nothing.` : uploads ? `A copy stays on ${thisDevice()} until the upload succeeds.` : `The ride is kept on ${thisDevice()} when you save it.`;
  const kept = (state === 'waiting' || (rec.simulated && state !== 'saved')) && <p class="faint small rc-kept">{keptWords}</p>;
  // Save, Download and Discard: the same three, in the same place, on both of a phone's pages (26 Nov 2026).
  const actions = <>
    {state === 'saved' ? savedBox : <button class="btn primary rd-savebtn" disabled={state === 'saving'} onClick={() => void save()}>{saveWord}</button>}
    <div class="rc-others">
      <button class="btn" onClick={() => downloadRide(rec)}>Download the file</button>
      {state !== 'saved' && <button class="btn danger" onClick={() => void discard()}>Discard ride…</button>}
      {state === 'waiting' && <button class="btn quiet" onClick={done}>Done for now</button>}
      {state === 'saved' && <button class="btn primary" onClick={done}>Done</button>}
    </div>
    {kept}
  </>;

  const headBlock = (
    <div class="rc-head">
      <p class="eyebrow"><span>{testKind ? 'Test complete' : 'Ride complete'}{recovered ? ', recovered' : ''}</span> · <span>{whenWords}</span></p>
      <h1>{rec.name}</h1>
      <div class="rc-pills">{verdict}</div>
      {phone && kept}
    </div>
  );
  const feelCard = (
    <div class="rd-card rc-feel">
      <div class="rc-feel-head"><h2 class="pl-h2">How hard did that feel?</h2><span class="faint small">Optional</span></div>
      {chips}
      <div class="rd-effort-words faint small"><span>Very easy</span><span>All out</span></div>
    </div>
  );

  // An upright iPad (26 Nov 2026): one screen, no pages. The ride drawn at its one proportion; the efforts beside
  // what the cues said; how it felt beside Save, Download and Discard.
  if (pad) {
    return (
      <div class="player rp rc rcpad">
        <div class="rcpad-body">
          {headBlock}
          {figCard}
          {rideChart}
          <div class={`rcpad-two rcpad-detail${test || !cueLines.length ? ' one' : ''}${test ? ' fits' : ''}`}>
            {test ? <div class="rd-card rc-eff"><TestResults result={test} profile={profile} onChange={changeTest} /></div> : <>
              <div class="rd-card rc-eff">{efforts}{finding}</div>
              {cueLines.length > 0 && <div class="rd-card rc-cues">
                <h2 class="pl-h2">{cueTitle}</h2>
                <ol>{cueLines.map((l, i) => <li key={i}><span class="num faint">{mmss(l.t)}</span><span>{l.text}</span></li>)}</ol>
              </div>}
            </>}
          </div>
          <div class="rcpad-two">
            {feelCard}
            <div class="rc-act">{actions}</div>
          </div>
        </div>
      </div>
    );
  }

  // A phone (26 Nov 2026): two pages of one screen each, Summary and Details, swiped like the ride's own.
  if (phone) {
    const names = ['Summary', test ? 'Result' : 'Details'];
    return (
      <div class="player rp rc">
        <div class="rp-pages" ref={pager} onScroll={onScroll}>
          <section class="rp-page rc-sum" aria-label={names[0]}>
            <div class="rc-top">
              {headBlock}
              {figCard}
            </div>
            {rideChart}
            <div class="rc-act">
              {feelCard}
              {actions}
            </div>
          </section>
          <section class={`rp-page rc-det${test || !cueLines.length ? ' one' : ''}`} aria-label={names[1]}>
            <div class="rc-bar">
              <div class="rp-title">
                <div class="rp-name">{rec.name}</div>
                <div class="rp-sub">{testKind ? 'Test complete' : 'Ride complete'} · {clock(t.seconds)} · {state === 'saved' ? 'saved' : 'not saved yet'}</div>
              </div>
            </div>
            {test ? <div class="rd-card rc-eff"><TestResults result={test} profile={profile} onChange={changeTest} /></div> : <>
              <div class="rd-card rc-eff">{efforts}{finding}</div>
              {cueLines.length > 0 && <div class="rd-card rc-cues">
                <h2 class="pl-h2">{cueTitle}</h2>
                <ol>{cueLines.map((l, i) => <li key={i}><span class="num faint">{mmss(l.t)}</span><span>{l.text}</span></li>)}</ol>
              </div>}
            </>}
            <div class="rc-act">{actions}</div>
          </section>
        </div>
        <nav class="rp-dots" aria-label="Pages">
          {names.map((n, i) => <button key={n} class={page === i ? 'on' : ''} aria-current={page === i ? 'page' : undefined} onClick={() => goTo(i)}><i />{n}</button>)}
        </nav>
      </div>
    );
  }

  return (
    <div class="player">
      <header class="pl-head">
        <Mark size={20} />
        <span class="rd-name">{testKind ? 'Test complete' : 'Ride complete'}</span>
        <span style="flex:1" />
        {state === 'saved' && <button class="btn primary" onClick={done}>Done</button>}
      </header>
      <main class="pl-main rd-done">
        <section class="rd-done-head">
          <div class="rd-done-title">
            <p class="eyebrow">{recovered ? 'Recovered ride · ' : ''}{whenWords}</p>
            <h1>{rec.name}</h1>
            <div class="row" style="gap:8px;flex-wrap:wrap">{verdict}</div>
          </div>
          {figCard}
        </section>

        {!test && rideChart}
        <section class="rd-done-grid">
          {test ? <div class="rd-card"><TestResults result={test} profile={profile} onChange={changeTest} /></div> : <div class="rd-card">
            {efforts}
            {finding}
            {cueLines.length > 0 && (
              <details class="rd-cues">
                <summary class="small">{cueTitle}</summary>
                <ol class="small">{cueLines.map((l, i) => <li key={i}><span class="num faint">{mmss(l.t)}</span> {l.text}</li>)}</ol>
              </details>
            )}
          </div>}

          <div class="rd-card rd-save">
            <div>
              <h2 class="pl-h2">How hard did that feel?</h2>
              <p class="faint small" style="margin:2px 0 10px">Optional. The coach uses it alongside your numbers.</p>
              {chips}
              <div class="rd-effort-words faint small"><span>Very easy</span><span>All out</span></div>
            </div>
            <div class="rd-grow" />
            {state === 'saved' ? savedBox : <button class="btn primary rd-savebtn" disabled={state === 'saving'} onClick={() => void save()}>{saveWord}</button>}
            <div class="row" style="gap:10px;flex-wrap:wrap">
              <button class="btn" style="flex:1 1 auto" onClick={() => downloadRide(rec)}>Download the ride file</button>
              {state !== 'saved' && <button class="btn danger" style="flex:1 1 auto" onClick={() => void discard()}>Discard ride…</button>}
              {state === 'waiting' && <button class="btn quiet" onClick={done}>Done for now</button>}
            </div>
            <p class="faint small" style="text-align:center;margin:0">{keptWords}</p>
          </div>
        </section>
        {test && rideChart}
      </main>
    </div>
  );
}

/**
 * How a saved session stands with Apple Health (11 Dec 2026), when saving to it is on: "In Apple Health", or "Not added
 * to Apple Health" with Try again. The session is kept in Antogo either way. Nothing is shown where saving is off.
 */
function HealthLine({ id }: { id: string }) {
  const [mark, setMark] = useState<Recording['health'] | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const look = async () => { const [r, o] = await Promise.all([getRecording(id), getSetting<boolean>(HEALTH_SAVE, false)]); if (alive) { setMark(r?.health ?? null); setOn(o && !!appHealth()); } };
    void look();
    const t = setInterval(() => void look(), 1500);
    return () => { alive = false; clearInterval(t); };
  }, [id]);
  if (!on || !mark) return null;
  if (mark.ok) return <span class="small rd-health">In Apple Health</span>;
  return (
    <span class="small rd-health" style="color:var(--warn)">Not added to Apple Health.{' '}
      <button class="btn quiet sm" disabled={busy} onClick={async () => { setBusy(true); await saveSession(id); setMark((await getRecording(id))?.health ?? null); setBusy(false); }}>{busy ? 'Trying…' : 'Try again'}</button>
    </span>
  );
}

