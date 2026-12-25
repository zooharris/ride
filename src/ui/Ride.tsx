/**
 * The screen a rider looks at while riding: their pages side by side. Swipe sideways to change page, down for the quick
 * panel, up for the ride controls; press and hold a field to change it. Every swipe has a button as well.
 */
import { TURN_BAND_M, turnSignDue } from '../engine/turnSign';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { RideRecord } from '../engine/recorder';
import { hrZoneColourIndex, zoneColoursFor } from '../engine/zones';
import { hub, isNative } from '../hub';
import { rideScreen, wakeScreen, type EyesNeeded } from '../engine/saver';
import { HOLD_STILL_PX, cancelHolds, holdHandlers } from './bits';
import { THRESHOLDS } from '../engine/thresholds';
import { GLIDE_CURVE, Pager, wrap, type Glide } from './pager';
import { FieldChooser } from './FieldChooser';
import { PageView } from './PageView';
import { Devices } from './Devices';
import { DEVICES_WAYS_IN, type DeviceTab } from './devicesLogic';
import { BottomMenu, CarBand, EndSheet, HoldButton, LapStrip, MoreMenu, PausedStrip, TapButton, TopMenu } from './RideMenus';
import { StepsSheet, WorkoutPage, WorkoutStrip } from './Workouts';
import { TurnArrow, farText, turnFit, turnText } from './MapBlock';
import { GUIDE, sideWords } from '../engine/guide';
import { ClimbDrawer } from './ClimbFields';

/** A turn this near is shown as a band on any page without a map. */
export { TURN_BAND_M };
/** A swipe up or down counts only when it begins between these shares of the screen's height. */
export const MIDDLE_BAND = [0.22, 0.82] as const;
/** An up or down swipe opens a sheet only when it travels this far (pixels) and is this many times steeper than it is wide. */
export const SHEET_SWIPE = { minPx: 80, steepness: 3 } as const;

type Sheet = 'none' | 'top' | 'bottom' | 'more' | 'devices' | 'steps' | 'end';

export function Ride({ onEnd, onLeave, onPick }: { onEnd: (r: RideRecord | undefined) => void; onLeave: () => void; onPick: (what: 'workouts' | 'routes' | 'pages' | 'settings') => void }) {
  const [, redraw] = useState(0);
  /** The page in view, by its place among the pages (the workout's first, while there is one). */
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [devicesOn, setDevicesOn] = useState<{ tab: DeviceTab; from: 'top' | 'more' }>({ tab: 'sensors', from: 'more' });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [choosing, setChoosing] = useState<{ page: string; block: string } | undefined>();
  const [locked, setLocked] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  // Road directions to the start (or back to the route) are left to Apple Maps, one tap away; the ride keeps recording.
  const [mapsAsk, setMapsAsk] = useState(false);
  // The two swipes and the two taps are shown once, on the first ride, for a few seconds.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (hub.rec.state === 'idle' || hub.settings.swipeHintSeen) return;
    setHint(true); hub.update({ swipeHintSeen: true });
    const t = window.setTimeout(() => setHint(false), 9000);
    return () => window.clearTimeout(t);
  }, [hub.rec.state === 'idle']);
  const strip = useRef<HTMLDivElement>(null);
  const touchedAt = useRef(Date.now());
  const gest = useRef<{ x: number; y: number; dx: number; dy: number; axis?: 'x' | 'y'; t0: number; fingers: number; target: EventTarget | null } | undefined>();
  const lastTap = useRef<{ at: number; fingers: number } | undefined>();
  // The step card, the Next tile and the small picture open the steps, but only once a double-tap is ruled out, so a
  // double-tap on them pauses or laps like anywhere else on the page (6 Dec).
  const stepsWait = useRef<number>(), dblAt = useRef(0);
  const openSteps = () => {
    if (Date.now() - dblAt.current < THRESHOLDS.doubleTapMs) return;
    window.clearTimeout(stepsWait.current);
    stepsWait.current = window.setTimeout(() => { stepsWait.current = undefined; if (Date.now() - dblAt.current >= THRESHOLDS.doubleTapMs) setSheet('steps'); }, THRESHOLDS.doubleTapMs);
  };
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);

  const { live, rec, track } = hub;
  // Battery saver (brief of 9 Dec): only when the rider has turned it on. It keeps the rider's own look, 3D included; it
  // dims the screen after a while without a touch and moves the map less often. Otherwise the screen stays bright for
  // the whole ride (decided once, 5 Dec).
  const { settings, dimAfterS: dimAfter, slowMap: saving } = rideScreen(hub.settings);
  const pages = settings.pages.filter((p) => !p.hidden);
  const shown = pages.length ? pages : settings.pages;
  // While a workout is being followed, its own page comes first; the rider's pages follow.
  const wk = hub.run && hub.workoutNow ? hub.workoutNow : undefined, lead = wk ? 1 : 0;
  // The workout page is the one in view when a workout begins (and the rider's first page when it is dropped).
  const count = lead + shown.length;

  // In battery saver the screen dims when it has not been touched for a while, and brightens at a touch. Turned off, the
  // screen is bright again at once.
  const touched = () => { touchedAt.current = Date.now(); if (dimmed) setDimmed(false); };
  useEffect(() => { touchedAt.current = Date.now(); if (!dimAfter) setDimmed(false); }, [dimAfter]);
  useEffect(() => {
    const t = window.setInterval(() => { if (dimAfter && !dimmed && Date.now() - touchedAt.current > dimAfter * 1000) setDimmed(true); }, 1000);
    return () => window.clearInterval(t);
  }, [dimAfter, dimmed]);
  const level = dimmed ? Math.min(settings.brightness ?? 0.5, THRESHOLDS.saverDimLevel) : settings.brightness;
  useEffect(() => { if (level != null) hub.screen({ brightness: level }); else hub.screen({ brightness: -1 }); }, [level]);
  // Coming back to the app, the ride's brightness is put back (iOS was handed its own while the app was away).
  useEffect(() => {
    const back = () => { if (!document.hidden && level != null) hub.screen({ brightness: level }); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [level]);

  // The ride pages move with Cockpit's own page mover (brief of 14 Dec, part 1; src/ui/pager.ts): the page follows the
  // finger, then glides to exactly one page and stops dead on it, and the pages go round in a circle. Only the page in
  // view and those either side of it are drawn, and they are drawn at rest, before a swipe starts; nothing is built while
  // a finger is down. The row's position is set straight on the page, never through a redraw, so the live numbers
  // redrawing every quarter second cannot interrupt it.
  const pager = useRef<Pager>(new Pager(count, 0));
  const row = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<number, HTMLDivElement>());
  const glideEnd = useRef<number>();
  const widthNow = () => strip.current?.clientWidth || window.innerWidth || 0;
  const paint = (o: number, ms = 0) => {
    const el = row.current; if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms ${GLIDE_CURVE}` : 'none';
    el.style.transform = `translate3d(${o}px,0,0)`;
  };
  /** Where the row is on the screen now (mid-glide, the glide's own position). */
  const seen = (): number | undefined => {
    const el = row.current; if (!el || !pager.current.glide) return undefined;
    const m = getComputedStyle(el).transform.match(/matrix(?:3d)?\(([^)]+)\)/);
    if (!m) return undefined;
    const v = m[1].split(',').map(Number);
    return v.length === 16 ? v[12] : v[4];
  };
  /** With two pages, the other page goes to the side the row is moving towards. */
  const placeOther = () => {
    const pg = pager.current; if (pg.count !== 2) return;
    const other = wrap(pg.at + 1, 2), el = slots.current.get(other);
    if (el) el.style.transform = `translate3d(${pg.place(other, Date.now()) * 100}%,0,0)`;
  };
  const follow = () => { if (pager.current.at !== at) setAt(pager.current.at); };
  const settleGlide = () => {
    window.clearTimeout(glideEnd.current); glideEnd.current = undefined;
    pager.current.finish();
    paint(0);
    follow();
  };
  const glide = (g: Glide | undefined) => {
    window.clearTimeout(glideEnd.current);
    if (!g) { paint(pager.current.offset); follow(); return; }
    placeOther();
    paint(g.to, g.ms);
    // The glide ends exactly on its page, and the page in view is taken then; a little time is allowed for the
    // screen's own glide to finish drawing.
    glideEnd.current = window.setTimeout(settleGlide, g.ms + 34);
  };
  // A change in the pages (a workout begins or is dropped, pages hidden or shown): the first page, at rest.
  useEffect(() => {
    window.clearTimeout(glideEnd.current);
    pager.current = new Pager(count, widthNow());
    paint(0); setAt(0);
  }, [lead, count]);
  useEffect(() => () => window.clearTimeout(glideEnd.current), []);
  /** To a page by its place among the rider's pages: a glide to the page beside this one, otherwise straight there. */
  const go = (i: number) => {
    const pg = pager.current, n = pg.count;
    if (n < 2 || pg.drag) return;
    const by = wrap(i - pg.at, n) === 1 ? 1 : wrap(pg.at - i, n) === 1 ? -1 : 0;
    if (pg.glide) settleGlide();
    if (i === pg.at) return;
    if (by) { pg.width = widthNow(); glide(pg.go(by as 1 | -1, Date.now())); return; }
    pg.jump(i); paint(0); setAt(i);
  };
  // A Di2 button or the watch asking for the next or previous page: the same glide as a swipe; past the last page it
  // comes round to the first. A second press while the pages are still moving counts on from where the first was going.
  const nudge = hub.pageNudge?.at;
  useEffect(() => {
    const n = hub.pageNudge;
    if (!n || Date.now() - n.at > 2000 || count < 2) return;
    const pg = pager.current;
    if (pg.drag) return;
    pg.width = widthNow();
    const g = pg.go(n.by, Date.now(), seen());
    follow();
    glide(g);
  }, [nudge]);
  const end = async (keep: boolean) => { const r = await hub.endRide(keep); onEnd(keep ? r : undefined); };
  // Ending a real ride asks once more: save, discard or keep riding (board 267). A practice ride is never saved, so it simply ends.
  const askEnd = () => { if (hub.practice) void end(true); else setSheet('end'); };

  const paused = live.state === 'paused';
  // Before Start: the ride screens of the chosen profile, live, with nothing recorded until Start.
  const before = hub.rec.state === 'idle';
  const profileName = settings.profiles.find((p) => p.id === settings.profileId)?.name ?? 'Road';
  const zoneCols = zoneColoursFor(settings.theme);
  const glow = live.pZone ? zoneCols[live.pZone - 1] : live.hrZone ? zoneCols[hrZoneColourIndex(live.hrZone)] : 'transparent';
  const pauseOrResume = () => { if (hub.rec.state === 'paused') hub.resume(); else if (hub.rec.state === 'recording') hub.pause(); };

  // On the pages: a swipe sideways changes page (left to the pages themselves); up or down from the middle of the screen
  // opens a menu; a quick double-tap with one finger pauses or resumes, with two fingers marks a lap (not on the map
  // or the music buttons). Press and hold on a field still changes it. The finger is followed as it moves, so the
  // gesture is known even if iOS takes the touch away before it lifts.
  const gestStart = (e: TouchEvent) => {
    const t = e.touches[0], pg = pager.current;
    if (!gest.current) {
      gest.current = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, t0: Date.now(), fingers: e.touches.length, target: e.target };
      if (e.touches.length === 1) {
        // A finger on a gliding row catches it where it is.
        const was = pg.at, caught = !!pg.glide;
        window.clearTimeout(glideEnd.current);
        pg.width = widthNow();
        pg.down(t.clientX, t.clientY, Date.now(), seen());
        if (caught) { paint(pg.offset); if (pg.at !== was) setAt(pg.at); }
      }
    } else {
      gest.current.fingers = Math.max(gest.current.fingers, e.touches.length);
      // A second finger is a tap with two fingers, never a swipe: the row goes back where it was.
      if (pg.drag) { pg.offset = pg.drag.off0; glide(pg.up(Date.now())); }
    }
  };
  const gestMove = (e: TouchEvent) => {
    const g = gest.current, t = e.touches[0];
    if (!g || !t) return;
    g.dx = t.clientX - g.x; g.dy = t.clientY - g.y;
    if (Math.hypot(g.dx, g.dy) > HOLD_STILL_PX) cancelHolds();
    const pg = pager.current;
    if (!pg.drag) return;
    const axis = pg.move(t.clientX, t.clientY, Date.now());
    if (axis) g.axis = axis;
    if (axis === 'x') { if (e.cancelable) e.preventDefault(); paint(pg.offset); placeOther(); }
  };
  const gestEnd = (e: TouchEvent) => {
    if (e.touches.length > 0) return;
    const g = gest.current; gest.current = undefined;
    // The row glides to its page whatever else the lift means.
    if (pager.current.drag) glide(pager.current.up(Date.now()));
    if (!g || sheet !== 'none' || choosing || locked) return;
    const slid = g.axis === 'x';
    // A tap: no travel, quickly lifted, and not on the map or a button.
    if (!slid && Math.hypot(g.dx, g.dy) <= THRESHOLDS.swipeNotPressPx && Date.now() - g.t0 < THRESHOLDS.doubleTapMs) {
      const el = g.target instanceof Element ? g.target : null;
      // Over the map while it follows, and over the media player away from its buttons and volume, a double-tap works too (6 Dec).
      if (before || el?.closest('.tile.map.exploring, .music-vol, .music-choose, button:not([data-dbl]), input, a, [role="slider"]')) { lastTap.current = undefined; return; }
      const prev = lastTap.current, now = Date.now();
      if (prev && prev.fingers === g.fingers && now - prev.at <= THRESHOLDS.doubleTapMs) {
        lastTap.current = undefined;
        // A double-tap is never also a press and hold: every hold under way is dropped before the ride changes.
        cancelHolds(); window.clearTimeout(stepsWait.current); dblAt.current = Date.now();
        if (g.fingers >= 2) hub.lap(); else pauseOrResume();
      } else lastTap.current = { at: now, fingers: g.fingers };
      return;
    }
    lastTap.current = undefined;
    // Only a swipe begun in the middle band of the screen counts, so the edges stay iOS's own and a stray brush does nothing.
    const h = window.innerHeight;
    if (g.y < h * MIDDLE_BAND[0] || g.y > h * MIDDLE_BAND[1]) return;
    // A clearly up-or-down swipe only: if the pages slid at all, it was a sideways swipe, whatever its angle.
    if (slid) return;
    if (Math.abs(g.dy) > SHEET_SWIPE.minPx && Math.abs(g.dy) > Math.abs(g.dx) * SHEET_SWIPE.steepness) { if (g.dy > 0) setSheet('top'); else setSheet(before ? 'more' : 'bottom'); }
  };
  // Radar: the page warms while a car is behind, and the band under the top line counts down (board 226).
  const moment = hub.moment.moment;
  const carBehind = moment === 'spotted' || moment === 'closing' || moment === 'passing';
  const closeSheet = () => setSheet('none');
  const lapShown = !!hub.lapMarked && Date.now() - hub.lapMarked.at <= THRESHOLDS.lapStripMs;
  // A change of source (board 267): "Heart rate now from Forerunner 965 · Polar H10 lost", for a few seconds.
  const srcNote = hub.sourceNote && Date.now() - hub.sourceNote.at <= THRESHOLDS.sourceNoteMs ? hub.sourceNote.text : undefined;
  const buttons = settings.lapPauseButtons !== false && !before;
  // A known device switched on mid-ride (14 Dec, 6.6): asked about in the strip's place, never over a sheet.
  const foundShown = sheet === 'none' && !choosing ? hub.foundAsk : undefined;

  // Climbs (5 Dec): the Climb page, if the profile has one; the drawer over the page in view, or the Climb page brought
  // forward and back at the top. Radar and a turn being called come first; a workout's hard step is never interrupted.
  const climbIdx = shown.findIndex((p) => p.blocks.some((b) => b.kind === 'field' && b.field === 'climb'));
  const climbAt = climbIdx < 0 ? -1 : climbIdx + lead;
  const climb = hub.climbNow();
  const climbing = climb.kind === 'on' || climb.kind === 'free';
  const turnCalled = !!hub.route && hub.ahead?.cueIn != null && hub.ahead.cueIn <= GUIDE.turnSoonM;
  const hardStep = !!wk && !!wk.step?.work;
  // With the saver on, the dimmed screen brightens as at a touch when something needs the rider's eyes: a car coming up
  // behind, a new alert in the strip, a turn being called (9 Dec). It dims again after the same wait.
  const eyes = useRef<EyesNeeded>();
  useEffect(() => {
    const now: EyesNeeded = { carBehind, alerts: [...hub.alerts.map((a) => a.key), ...(hub.radarLost ? ['radarLost'] : [])], turnCalled };
    if (wakeScreen(eyes.current, now)) touched();
    eyes.current = now;
  });
  // Climbs show as the drawer, put away with a tap or a swipe (decided once, 5 Dec). Radar and a turn being called come
  // first; a workout's hard step is never interrupted (the drawer is not shown over the workout page).
  void climbing; void hardStep;
  const drawer = climb.kind !== 'none' && (moment === 'none' || moment === 'lost') && !turnCalled && at !== climbAt && !(wk && at === 0) && !before;

  const dots = (
    <div class="dots" role="tablist" aria-label="Pages">
      {wk ? <button role="tab" aria-selected={at === 0} aria-label="Workout" class={at === 0 ? 'on' : ''} onClick={() => go(0)} key="workout" /> : null}
      {shown.map((p, j) => <button role="tab" aria-selected={j + lead === at} aria-label={p.name} class={j + lead === at ? 'on' : ''} onClick={() => go(j + lead)} key={p.id} />)}
    </div>
  );

  // One page, by its place; a copy shows a still map, so going round never costs a second live map.
  const pageAt = (i: number, copy: boolean) => {
    if (wk && i === 0) return <WorkoutPage live={live} settings={settings} n={wk} still={copy} onHoldField={(page, block) => setChoosing({ page, block })} endRide={() => setSheet('bottom')} openSteps={openSteps} />;
    const p = shown[i - lead];
    return <PageView page={p} live={live} settings={settings} recent={rec.recent} track={track} chart={hub.chart()} slowMap={saving} still={copy} onHold={(block) => { if (p.blocks.find((b) => b.id === block)?.kind === 'field') setChoosing({ page: p.id, block }); }} />;
  };
  return (
    <div class={`screen ride m-${moment}${carBehind ? ' car' : ''}${paused ? ' paused' : ''}${paused || lapShown || srcNote || carBehind || moment === 'clear' || !!hub.radarLost || !!foundShown || (hub.alerts.length > 0 && hub.routePhase() !== 'off') ? ' striped' : ''}`} style={{ '--glow': glow }} onPointerDown={touched}>
      {/* The two menus have buttons too, kept out of sight, for VoiceOver and switch control. */}
      <button class="sr-only" aria-label="Open lights, sound and lock" onClick={() => setSheet('top')} />
      <TopLine before={before} paused={paused} profileName={profileName} saving={saving} />
      {carBehind || moment === 'clear' ? <CarBand /> : hub.radarLost ? <RadarLostStrip /> : null}
      {paused ? <PausedStrip /> : lapShown ? <LapStrip /> : srcNote && !carBehind ? <div class="source-strip" role="status">{srcNote}</div> : foundShown ? <FoundPrompt id={foundShown} /> : !hub.alertStripHidden() && hub.alerts.length ? <AlertStrip open={alertsOpen} setOpen={setAlertsOpen} /> : null}
      {/* The practice note gives way to the Paused, Lap and source strips and to a car behind; it shows with the alert strip. */}
      {hub.practice && !paused && !carBehind && !lapShown && !srcNote ? <div class="practice-note">Simulated ride · pretend sensors · not saved</div> : null}
      {wk && at === 0 ? null : <WorkoutStrip />}
      <div class="strip" ref={strip} onTouchStart={gestStart} onTouchMove={gestMove} onTouchEnd={gestEnd} onTouchCancel={gestEnd}>
        <div class="track" ref={row}>
          {(() => {
            // Drawn: the page in view and the pages either side of it, each in one place only.
            const pg = pager.current, now = Date.now();
            // (As a workout is dropped the pages are one fewer for a moment, before the row goes to its first page.)
            const drawn = [...new Set([Math.min(at, count - 1), ...pg.neighbours()])].filter((i) => (wk && i === 0) || shown[i - lead]);
            return drawn.sort((a, b) => a - b).map((i) => (
              <div class={`strip-page${wk && i === 0 ? ' workout' : ''}`} key={wk && i === 0 ? 'workout' : shown[i - lead].id} ref={(el) => { if (el) slots.current.set(i, el); else slots.current.delete(i); }}
                style={{ transform: `translate3d(${pg.place(i, now) * 100}%,0,0)` }} aria-hidden={i !== at ? 'true' : undefined}>
                {pageAt(i, false)}
              </div>
            ));
          })()}
        </div>
      </div>
      {/* The climb drawer rises from here: above the turn line, the dots and the Lap and Pause buttons, never over them. */}
      <div class="cd-anchor">{drawer ? <ClimbDrawer settings={settings} /> : null}</div>
      {(() => {
        // With a route, the next turn has its own line under the pages wherever the page in view has no map. Its place
        // is kept for the whole ride, so no field moves when a turn comes near; it lights up when the turn does.
        const onWorkout = !!wk && at === 0;
        const page = onWorkout ? undefined : shown[at - lead];
        const hasMap = !onWorkout && !!page?.blocks.some((b) => b.kind === 'map');
        if (!hub.route || hasMap) return null;
        const a = hub.ahead, imperial = settings.units === 'imperial', phase = hub.routePhase(), p = hub.pointer;
        // On the workout page the turn sign shows only as an alert does: a turn inside its warning distance, or the
        // rider off the route (or not yet on it); otherwise the room is the workout's (10 Dec).
        if (onWorkout && !turnSignDue(phase, a?.cueIn)) return null;
        // To the start, or back to the route: an arrow turned the way to go, the distance, and the side it lies on.
        if (p && (phase === 'toStart' || phase === 'off')) {
          const rel = live.heading != null ? p.bearing - live.heading : p.bearing;
          return (
            <button class={`turn-band ${phase === 'off' ? 'off' : 'start'}`} role="status" onClick={() => setMapsAsk(true)}>
              <svg class="point-arrow" width="34" height="34" viewBox="0 0 24 24" style={{ transform: `rotate(${rel}deg)` }} aria-hidden="true"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor" /></svg>
              <b>{farText(p.dist, imperial)}</b>
              <span class="fit2">{phase === 'off' ? 'back to the route' : 'to the start'} · {sideWords(p.bearing, live.heading)}</span>
            </button>
          );
        }
        if (!a) return <div class="turn-band quiet" role="status"><b>Route</b><span>{hub.route.name}</span></div>;
        if (!a.cue || a.cueIn == null) return <div class="turn-band quiet" role="status"><b>{farText(a.left, imperial)}</b><span>to the end of the route</span></div>;
        const near = a.cueIn <= TURN_BAND_M;
        return <div class={`turn-band${near ? '' : ' quiet'}${a.cueIn < 150 ? ' near' : ''}`} role="status"><TurnArrow kind={a.cue.kind} size={34} /><b>{farText(a.cueIn, imperial)}</b><span class={turnFit(turnText(a.cue)).trim() || undefined}>{turnText(a.cue)}</span></div>;
      })()}
      {before ? (
        <>
          {dots}
          <div class="before">
            <div class="before-row">
              <button class="btn leave" onClick={() => { hub.screen({ brightness: -1 }); onLeave(); }}><span aria-hidden="true">✕</span>Leave</button>
              <button class="btn go start" onClick={() => hub.startRide(false)}>Start</button>
            </div>
            <div class="before-hint">Swipe up for workout, route and sensors<button class="link" onClick={() => hub.startRide(true)}>Simulated ride</button></div>
          </div>
        </>
      ) : buttons ? (
        // Board 251: Lap at the left, Pause at the right, the dots between. Paused (board 256): Hold to end and Resume.
        <div class="lp-row">
          {paused
            ? <HoldButton cls="lp-btn end" label="Hold to end the ride" onDone={askEnd}>Hold to end</HoldButton>
            : <TapButton cls="lp-btn lap" onTap={() => hub.lap()}>Lap</TapButton>}
          {dots}
          <TapButton cls={`lp-btn ${paused ? 'resume' : 'pause'}`} onTap={pauseOrResume}>{paused ? 'Resume' : 'Pause'}</TapButton>
        </div>
      ) : <div class="lp-row only-dots">{dots}</div>}
      <button class="sr-only" aria-label={before ? 'Open workout, route and sensors' : 'Open the ride menu: end and more'} onClick={() => setSheet(before ? 'more' : 'bottom')} />

      {choosing ? <FieldChooser pageId={choosing.page} blockId={choosing.block} close={() => setChoosing(undefined)} /> : null}

      {sheet === 'top' ? <TopMenu close={closeSheet} devices={(tab) => { setDevicesOn({ tab, from: 'top' }); setSheet('devices'); }} lock={() => setLocked(true)} /> : null}
      {sheet === 'bottom' ? <BottomMenu close={closeSheet} paused={paused} more={() => setSheet('more')} end={askEnd} /> : null}
      {sheet === 'end' ? <EndSheet close={closeSheet} save={() => { closeSheet(); void end(true); }} discard={() => { closeSheet(); void end(false); }} /> : null}
      {sheet === 'more' ? <MoreMenu close={closeSheet} go={(to) => { closeSheet(); if (to === 'sensors') { setDevicesOn({ tab: DEVICES_WAYS_IN.rideSensors, from: 'more' }); setSheet('devices'); } else onPick(to); }} /> : null}
      {sheet === 'steps' ? <StepsSheet close={closeSheet} /> : null}
      {/* The one Devices screen (brief of 14 Dec, 10:50 pm); Back goes to the swipe-down menu if it was opened from there. */}
      {sheet === 'devices' ? <div class="overlay-screen"><Devices tab={devicesOn.tab} back={() => (devicesOn.from === 'top' ? setSheet('top') : closeSheet())} /></div> : null}

      {mapsAsk && hub.pointer ? (
        <div class="sheet-back" onClick={() => setMapsAsk(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>{hub.routePhase() === 'off' ? 'Directions back to the route' : 'Directions to the start'}</h2>
          <p>Antogo Cockpit points the way as the crow flies. For road directions, Apple Maps can take you there; your ride {hub.rec.state === 'idle' ? 'is waiting here' : 'keeps recording'}, and Cockpit picks up the route as soon as you reach it.</p>
          <button class="btn go" onClick={() => { const p = hub.pointer!; setMapsAsk(false); window.open(`https://maps.apple.com/?daddr=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&q=${encodeURIComponent(hub.route?.name ?? 'Route start')}`, '_blank'); }}>Open Apple Maps</button>
          <button class="btn" onClick={() => setMapsAsk(false)}>Not now</button>
        </div></div>
      ) : null}
      {hint ? (
        <button class="swipe-hint" onClick={() => setHint(false)}>
          <span><i class="chev down" />Swipe down for lights, sound and lock</span>
          <span><i class="chev up" />Swipe up for End ride and More</span>
          <span><b class="hint-tap">2×</b>Double-tap with one finger to pause</span>
          <span><b class="hint-tap">2×</b>Double-tap with two fingers for a lap</span>
        </button>
      ) : null}
      {dimmed && !isNative ? <div class="dimmer" /> : null}
      {locked ? (
        <div class="lock">
          <button class="lock-pill" {...holdHandlers(() => setLocked(false), 900)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            Touch locked · hold to unlock
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ── The top line: the ride's time and the clock, always (board 226) ─────────

const hm = () => { const d = new Date(); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Before Start: "Not recording" and the profile. Riding: the ride's time and the clock in large figures; paused, the
 *  time in amber with a pause mark. A car behind no longer takes this line: the band below it does. */
function TopLine({ before, paused, profileName, saving }: { before: boolean; paused: boolean; profileName: string; saving: boolean }) {
  const live = hub.live;
  return (
    <div class="topline">
      <div class="tl-row">
        {before ? <div class="tl-state"><i class="dot before" />Not recording · {profileName}</div>
          : <div class={`tl-time${paused ? ' is-paused' : ''}`}>{paused ? <i class="pause-mark" aria-label="Paused"><b /><b /></i> : <i class={`dot ${live.moving ? 'rec' : 'wait'}`} />}<b>{clockText(live.movSecs)}</b></div>}
        {/* The battery saver's quiet mark (brief of 9 Dec): a small battery beside the clock while the rider has it on. */}
        {saving ? <span class="tl-saver" role="img" aria-label="Battery saver on"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ALERT_ICON.saver} /></svg></span> : null}
        <b class="tl-clock">{hm()}</b>
      </div>
    </div>
  );
}

/** "Found: [name]. Connect?" (14 Dec, 6.6): one row in the strip's place, never over the fields; Connect, or Not now. */
function FoundPrompt({ id }: { id: string }) {
  const k = hub.settings.sensors.find((x) => x.id === id), name = k?.label || k?.name || 'a device';
  return (
    <div class="ride-found" role="alert">
      <span class="rf-words"><b>Found: {name}</b><span>Connect?</span></span>
      <TapButton cls="rf-yes" onTap={() => hub.answerFound(true)}>Connect</TapButton>
      <TapButton cls="rf-no" onTap={() => hub.answerFound(false)}>Not now</TapButton>
    </div>
  );
}

const ALERT_ICON: Record<string, string> = {
  sensor: 'M3 12h4l3-7 4 14 3-7h4',
  battery: 'M3 7h16v10H3zM21 10v4M6 10v4',
  saver: 'M3 7h16v10H3zM21 10v4M6 10v4M9 10v4',
  gps: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v4M12 18v4M2 12h4M18 12h4',
  rain: 'M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 8 4 4 0 0 1 18 15.9H7zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
};
/** The radar is lost: in the car band's place and at once, whatever else is showing, in the alert strip's look. A tap clears it. */
function RadarLostStrip() {
  const a = hub.radarLost;
  if (!a) return null;
  return (
    <div class="alert-strip amber" role="alert">
      <button class="as-main" aria-label={`${a.word}. ${a.detail}. Clear this alert`} onClick={() => hub.clearRadarLost()}>
        <span class="as-row"><svg class="as-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ALERT_ICON.sensor} /></svg><span class="as-words"><b>{a.word}</b><span>{a.detail}</span></span></span>
      </button>
    </div>
  );
}

/** The alert strip (4 Dec, night): one band under the top line for everything worth a glance. The most important shows,
 *  the rest are counted; a tap opens them all, and a tap on one clears it. An alert that offers something to do (the
 *  battery saver's offer, 9 Dec) carries its own button and a Not now, and is cleared by either. */
function AlertStrip({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const list = hub.alerts, first = list[0];
  if (!first) return null;
  const row = (a: typeof first, more?: number) => (
    <span class="as-row">
      <svg class="as-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ALERT_ICON[a.kind]} /></svg>
      <span class="as-words"><b>{a.word}</b><span>{a.detail}</span></span>
      {more ? <span class="as-more">{more} more ›</span> : null}
    </span>
  );
  // An offer keeps the strip's one-row height: the level, then its action and a Not now (✕), each a button of its own,
  // so a tap on the words never acts (a tap elsewhere on the strip dismisses other alerts, so it must not turn anything on).
  const offer = (a: typeof first, cls: string) => (
    <div class={`as-offer ${cls}`}>
      <span class="as-row">
        <svg class="as-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ALERT_ICON[a.kind]} /></svg>
        <span class="as-words"><b>{a.word}</b><span>{a.detail}</span></span>
        <button class="as-act" onClick={() => { if (a.action?.job === 'saverOn') hub.setSaver(true); if (list.length <= 2) setOpen(false); }}>{a.action!.label}</button>
        <button class="as-not" aria-label="Not now" onClick={() => { hub.clearAlert(a.key); if (list.length <= 2) setOpen(false); }}>✕</button>
      </span>
    </div>
  );
  return (
    <div class={`alert-strip ${first.level}${open ? ' open' : ''}`} role="alert">
      {first.action && !open
        ? offer(first, 'as-main')
        : <button class="as-main" onClick={() => (list.length > 1 ? setOpen(!open) : hub.clearAlert(first.key))} aria-label={list.length > 1 ? (open ? 'Close the alerts' : 'Show every alert') : 'Clear this alert'}>{row(first, open ? undefined : list.length - 1)}</button>}
      {open ? list.map((a) => (a.action ? offer(a, 'as-item') : <button class="as-item" onClick={() => { hub.clearAlert(a.key); if (list.length <= 2) setOpen(false); }} aria-label={`Clear: ${a.word}`}>{row(a)}</button>)) : null}
    </div>
  );
}

