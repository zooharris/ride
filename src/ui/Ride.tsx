/**
 * The screen a rider looks at while riding: their pages side by side. Swipe sideways to change page, down for the quick
 * panel, up for the ride controls; press and hold a field to change it. Every swipe has a button as well.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { RideRecord } from '../engine/recorder';
import { hrZoneColourIndex, zoneColoursFor } from '../engine/zones';
import { hub, isNative } from '../hub';
import type { Settings } from '../settings';
import { HOLD_STILL_PX, cancelHolds, holdHandlers } from './bits';
import { THRESHOLDS } from '../engine/thresholds';
import { FieldChooser } from './FieldChooser';
import { PageView } from './PageView';
import { LightSets, RideDevices } from './Devices';
import { BottomMenu, CarBand, EachLight, EndSheet, HoldButton, LapStrip, MoreMenu, PausedStrip, TapButton, TopMenu } from './RideMenus';
import { StepsSheet, WorkoutPage, WorkoutStrip } from './Workouts';
import { TurnArrow, farText, turnWord } from './MapBlock';
import { GUIDE, sideWords } from '../engine/guide';
import { ClimbDrawer } from './ClimbFields';

/** A turn this near is shown as a band on any page without a map. */
export const TURN_BAND_M = 400;
/** A swipe up or down counts only when it begins between these shares of the screen's height. */
export const MIDDLE_BAND = [0.22, 0.82] as const;
/** An up or down swipe opens a sheet only when it travels this far (pixels) and is this many times steeper than it is wide. */
export const SHEET_SWIPE = { minPx: 80, steepness: 3 } as const;

type Sheet = 'none' | 'top' | 'lights' | 'sets' | 'bottom' | 'more' | 'devices' | 'steps' | 'end';

export function Ride({ onEnd, onLeave, onPick }: { onEnd: (r: RideRecord | undefined) => void; onLeave: () => void; onPick: (what: 'workouts' | 'routes' | 'pages' | 'settings') => void }) {
  const [, redraw] = useState(0);
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState<Sheet>('none');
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
  const gest = useRef<{ x: number; y: number; dx: number; dy: number; left: number; t0: number; fingers: number; target: EventTarget | null } | undefined>();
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
  const saving = hub.saving;
  // Battery saver rides in the black colours whatever the rider's own choice, and dims after 15 seconds. Otherwise the
  // screen stays bright for the whole ride (decided once, 5 Dec).
  const settings: Settings = saving ? { ...hub.settings, theme: 'black' } : hub.settings;
  const dimAfter = saving ? 15 : 0;
  const pages = settings.pages.filter((p) => !p.hidden);
  const shown = pages.length ? pages : settings.pages;
  // While a workout is being followed, its own page comes first; the rider's pages follow.
  const wk = hub.run && hub.workoutNow ? hub.workoutNow : undefined, lead = wk ? 1 : 0;
  // The workout page is the one in view when a workout begins (and the rider's first page when it is dropped).
  useEffect(() => { const el = strip.current; if (el) { el.scrollTo({ left: 0 }); setAt(0); } }, [lead]);

  // In battery saver the screen dims when it has not been touched for a while, and brightens at a touch.
  const touched = () => { touchedAt.current = Date.now(); if (dimmed) setDimmed(false); };
  useEffect(() => {
    const t = window.setInterval(() => { if (dimAfter && !dimmed && Date.now() - touchedAt.current > dimAfter * 1000) setDimmed(true); }, 1000);
    return () => window.clearInterval(t);
  }, [dimAfter, dimmed]);
  const level = dimmed ? Math.min(settings.brightness ?? 0.5, 0.12) : settings.brightness;
  useEffect(() => { if (level != null) hub.screen({ brightness: level }); else hub.screen({ brightness: -1 }); }, [level]);
  // Coming back to the app, the ride's brightness is put back (iOS was handed its own while the app was away).
  useEffect(() => {
    const back = () => { if (!document.hidden && level != null) hub.screen({ brightness: level }); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [level]);

  const onScroll = () => { cancelHolds(); const el = strip.current; if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth)); };
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  // The pages go round in a circle (Todd, 6 Dec): on from the last comes the first, back from the first comes the last.
  // The jump is made at once and the new page slides in from the side the swipe was heading, so it never rewinds
  // across every page in between.
  const [wrapping, setWrapping] = useState<'' | 'fwd' | 'back'>('');
  const wrapTo = (i: number, dir: 'fwd' | 'back') => {
    const el = strip.current; if (!el) return;
    // The swipe's own glide is stopped first (overflow off for a moment), so the jump is not pulled back by it.
    el.style.overflowX = 'hidden'; el.style.scrollSnapType = 'none';
    el.scrollTo({ left: i * el.clientWidth, behavior: 'instant' as ScrollBehavior });
    window.setTimeout(() => { el.style.overflowX = ''; el.style.scrollSnapType = ''; el.scrollTo({ left: i * el.clientWidth, behavior: 'instant' as ScrollBehavior }); }, THRESHOLDS.pageWrapMs);
    setAt(i); cancelHolds(); lastTap.current = undefined;
    setWrapping(dir); window.setTimeout(() => setWrapping(''), THRESHOLDS.pageWrapMs);
  };
  // A Di2 button (or any other) asking for the next or previous page; past the last page it comes round to the first.
  const nudge = hub.pageNudge?.at;
  useEffect(() => {
    const n = hub.pageNudge, count = (wk ? 1 : 0) + shown.length;
    if (!n || Date.now() - n.at > 2000 || count < 2) return;
    const to = (at + n.by + count) % count;
    if (at + n.by >= count) wrapTo(to, 'fwd'); else if (at + n.by < 0) wrapTo(to, 'back'); else go(to);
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
    const t = e.touches[0];
    if (!gest.current) gest.current = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, left: strip.current?.scrollLeft ?? 0, t0: Date.now(), fingers: e.touches.length, target: e.target };
    else gest.current.fingers = Math.max(gest.current.fingers, e.touches.length);
  };
  const gestMove = (e: TouchEvent) => {
    const g = gest.current, t = e.touches[0];
    if (g && t) { g.dx = t.clientX - g.x; g.dy = t.clientY - g.y; if (Math.hypot(g.dx, g.dy) > HOLD_STILL_PX) cancelHolds(); }
  };
  const gestEnd = (e: TouchEvent) => {
    if (e.touches.length > 0) return;
    const g = gest.current; gest.current = undefined;
    if (!g || sheet !== 'none' || choosing || locked) return;
    const slid = Math.abs((strip.current?.scrollLeft ?? 0) - g.left) > 4;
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
    // A sideways swipe past the last page, or back past the first, goes round to the other end.
    const el = strip.current, count = lead + shown.length;
    if (el && count > 1 && Math.abs(g.dx) > THRESHOLDS.pageWrapSwipePx && Math.abs(g.dx) > Math.abs(g.dy) * SHEET_SWIPE.steepness) {
      const max = el.scrollWidth - el.clientWidth, w = el.clientWidth;
      if (g.dx < 0 && g.left >= max - 4 && el.scrollLeft >= max - w / 4) { wrapTo(0, 'fwd'); return; }
      if (g.dx > 0 && g.left <= 4 && el.scrollLeft <= w / 4) { wrapTo(count - 1, 'back'); return; }
    }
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

  // Climbs (5 Dec): the Climb page, if the profile has one; the drawer over the page in view, or the Climb page brought
  // forward and back at the top. Radar and a turn being called come first; a workout's hard step is never interrupted.
  const climbIdx = shown.findIndex((p) => p.blocks.some((b) => b.kind === 'field' && b.field === 'climb'));
  const climbAt = climbIdx < 0 ? -1 : climbIdx + lead;
  const climb = hub.climbNow();
  const climbing = climb.kind === 'on' || climb.kind === 'free';
  const turnCalled = !!hub.route && hub.ahead?.cueIn != null && hub.ahead.cueIn <= GUIDE.turnSoonM;
  const hardStep = !!wk && !!wk.step?.work;
  // Climbs show as the drawer, put away with a tap or a swipe (decided once, 5 Dec). Radar and a turn being called come
  // first; a workout's hard step is never interrupted (the drawer is not shown over the workout page).
  void climbing; void hardStep;
  const drawer = climb.kind !== 'none' && moment === 'none' && !turnCalled && at !== climbAt && !(wk && at === 0) && !before;

  const dots = (
    <div class="dots" role="tablist" aria-label="Pages">
      {wk ? <button role="tab" aria-selected={at === 0} aria-label="Workout" class={at === 0 ? 'on' : ''} onClick={() => go(0)} key="workout" /> : null}
      {shown.map((p, j) => <button role="tab" aria-selected={j + lead === at} aria-label={p.name} class={j + lead === at ? 'on' : ''} onClick={() => go(j + lead)} key={p.id} />)}
    </div>
  );

  return (
    <div class={`screen ride m-${moment}${carBehind ? ' car' : ''}${paused ? ' paused' : ''}${paused || lapShown || srcNote || carBehind || moment === 'clear' || (hub.alerts.length > 0 && hub.routePhase() !== 'off') ? ' striped' : ''}`} data-theme={saving ? 'black' : undefined} style={{ '--glow': glow }} onPointerDown={touched}>
      {/* The two menus have buttons too, kept out of sight, for VoiceOver and switch control. */}
      <button class="sr-only" aria-label="Open lights, sound and lock" onClick={() => setSheet('top')} />
      <TopLine before={before} paused={paused} profileName={profileName} />
      {carBehind || moment === 'clear' ? <CarBand /> : null}
      {paused ? <PausedStrip /> : lapShown ? <LapStrip /> : srcNote && !carBehind ? <div class="source-strip" role="status">{srcNote}</div> : !carBehind && hub.alerts.length && hub.routePhase() !== 'off' ? <AlertStrip open={alertsOpen} setOpen={setAlertsOpen} /> : null}
      {/* The practice note gives way to any strip, so the fields keep their room on the smallest phones. */}
      {hub.practice && !paused && !carBehind && !lapShown && !srcNote ? <div class="practice-note">Practice ride · pretend sensors · not saved</div> : null}
      {wk && at === 0 ? null : <WorkoutStrip />}
      <div class={`strip${wrapping ? ` wrap-${wrapping}` : ''}`} ref={strip} onScroll={onScroll} onTouchStart={gestStart} onTouchMove={gestMove} onTouchEnd={gestEnd} onTouchCancel={gestEnd}>
        {wk ? <div class="strip-page workout" key="workout"><WorkoutPage live={live} settings={settings} n={wk} onHoldField={(page, block) => setChoosing({ page, block })} endRide={() => setSheet('bottom')} openSteps={openSteps} /></div> : null}
        {shown.map((p, j) => { const i = j + lead; return (
          <div class="strip-page" key={p.id}>
            {/* Pages next to the one in view are kept drawn, so a swipe shows them at once; the rest wait. */}
            {Math.abs(i - at) <= 1 ? <PageView page={p} live={live} settings={settings} recent={rec.recent} track={track} chart={hub.chart()} slowMap={saving} onHold={(block) => { if (p.blocks.find((b) => b.id === block)?.kind === 'field') setChoosing({ page: p.id, block }); }} /> : null}
          </div>
        ); })}
      </div>
      {/* The climb drawer rises from here: above the turn line, the dots and the Lap and Pause buttons, never over them. */}
      <div class="cd-anchor">{drawer ? <ClimbDrawer settings={settings} /> : null}</div>
      {(() => {
        // With a route, the next turn has its own line under the pages wherever the page in view has no map. Its place
        // is kept for the whole ride, so no field moves when a turn comes near; it lights up when the turn does.
        const page = wk && at === 0 ? undefined : shown[at - lead];
        const hasMap = wk && at === 0 ? !!hub.route : !!page?.blocks.some((b) => b.kind === 'map');
        if (!hub.route || hasMap) return null;
        const a = hub.ahead, imperial = settings.units === 'imperial', phase = hub.routePhase(), p = hub.pointer;
        // To the start, or back to the route: an arrow turned the way to go, the distance, and the side it lies on.
        if (p && (phase === 'toStart' || phase === 'off')) {
          const rel = live.heading != null ? p.bearing - live.heading : p.bearing;
          return (
            <button class={`turn-band ${phase === 'off' ? 'off' : 'start'}`} role="status" onClick={() => setMapsAsk(true)}>
              <svg class="point-arrow" width="34" height="34" viewBox="0 0 24 24" style={{ transform: `rotate(${rel}deg)` }} aria-hidden="true"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor" /></svg>
              <b>{farText(p.dist, imperial)}</b>
              <span>{phase === 'off' ? 'back to the route' : 'to the start'} · {sideWords(p.bearing, live.heading)}</span>
            </button>
          );
        }
        if (!a) return <div class="turn-band quiet" role="status"><b>Route</b><span>{hub.route.name}</span></div>;
        if (!a.cue || a.cueIn == null) return <div class="turn-band quiet" role="status"><b>{farText(a.left, imperial)}</b><span>to the end of the route</span></div>;
        const near = a.cueIn <= TURN_BAND_M;
        return <div class={`turn-band${near ? '' : ' quiet'}${a.cueIn < 150 ? ' near' : ''}`} role="status"><TurnArrow kind={a.cue.kind} size={34} /><b>{farText(a.cueIn, imperial)}</b><span>{a.cue.text ?? turnWord(a.cue.kind)}</span></div>;
      })()}
      {before ? (
        <>
          {dots}
          <div class="before">
            <div class="before-row">
              <button class="btn leave" onClick={() => { hub.screen({ brightness: -1 }); onLeave(); }}><span aria-hidden="true">✕</span>Leave</button>
              <button class="btn go start" onClick={() => hub.startRide(false)}>Start</button>
            </div>
            <div class="before-hint">Swipe up for workout, route and sensors · <button class="link" onClick={() => hub.startRide(true)}>Practice ride</button></div>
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

      {sheet === 'top' ? <TopMenu close={closeSheet} eachLight={() => setSheet('lights')} lock={() => setLocked(true)} /> : null}
      {sheet === 'lights' ? <div class="overlay-screen"><EachLight back={() => setSheet('top')} editSets={() => setSheet('sets')} /></div> : null}
      {sheet === 'sets' ? <div class="overlay-screen plain"><LightSets back={() => setSheet('lights')} /></div> : null}
      {sheet === 'bottom' ? <BottomMenu close={closeSheet} paused={paused} more={() => setSheet('more')} end={askEnd} /> : null}
      {sheet === 'end' ? <EndSheet close={closeSheet} save={() => { closeSheet(); void end(true); }} discard={() => { closeSheet(); void end(false); }} /> : null}
      {sheet === 'more' ? <MoreMenu close={closeSheet} go={(to) => { closeSheet(); if (to === 'sensors') setSheet('devices'); else onPick(to); }} /> : null}
      {sheet === 'steps' ? <StepsSheet close={closeSheet} /> : null}
      {sheet === 'devices' ? <div class="overlay-screen"><RideDevices back={closeSheet} /></div> : null}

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
function TopLine({ before, paused, profileName }: { before: boolean; paused: boolean; profileName: string }) {
  const live = hub.live;
  return (
    <div class="topline">
      <div class="tl-row">
        {before ? <div class="tl-state"><i class="dot before" />Not recording · {profileName}</div>
          : <div class={`tl-time${paused ? ' is-paused' : ''}`}>{paused ? <i class="pause-mark" aria-label="Paused"><b /><b /></i> : <i class={`dot ${live.moving ? 'rec' : 'wait'}`} />}<b>{clockText(live.movSecs)}</b></div>}
        <b class="tl-clock">{hm()}</b>
      </div>
    </div>
  );
}

const ALERT_ICON: Record<string, string> = {
  sensor: 'M3 12h4l3-7 4 14 3-7h4',
  battery: 'M3 7h16v10H3zM21 10v4M6 10v4',
  gps: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v4M12 18v4M2 12h4M18 12h4',
  rain: 'M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 8 4 4 0 0 1 18 15.9H7zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
};
/** The alert strip (4 Dec, night): one band under the top line for everything worth a glance. The most important shows,
 *  the rest are counted; a tap opens them all, and a tap on one clears it. */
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
  return (
    <div class={`alert-strip ${first.level}${open ? ' open' : ''}`} role="alert">
      <button class="as-main" onClick={() => (list.length > 1 ? setOpen(!open) : hub.clearAlert(first.key))} aria-label={list.length > 1 ? 'Show every alert' : 'Clear this alert'}>{row(first, open ? undefined : list.length - 1)}</button>
      {open ? list.map((a) => <button class="as-item" onClick={() => { hub.clearAlert(a.key); if (list.length <= 2) setOpen(false); }} aria-label={`Clear: ${a.word}`}>{row(a)}</button>) : null}
    </div>
  );
}
