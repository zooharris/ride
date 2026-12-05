import { WORKOUT_FIELDS } from '../settings';
/**
 * The screen a rider looks at while riding: their pages side by side. Swipe sideways to change page, down for the quick
 * panel, up for the ride controls; press and hold a field to change it. Every swipe has a button as well.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { RideRecord } from '../engine/recorder';
import { hrZoneColourIndex, zoneColoursFor } from '../engine/zones';
import { hub, isNative } from '../hub';
import type { Settings, Theme } from '../settings';
import { HOLD_STILL_PX, cancelHolds, holdHandlers } from './bits';
import { RADAR, fuseShare } from '../engine/radarMoments';
import { FieldChooser } from './FieldChooser';
import { PageView } from './PageView';
import { RideDevices } from './Devices';
import { WorkoutPage, WorkoutStrip } from './Workouts';
import { workoutSeconds } from '../cycling/engine/workout';
import { TurnArrow, farText, turnWord } from './MapBlock';
import { GUIDE, sideWords } from '../engine/guide';
import { ClimbDrawer } from './ClimbFields';

/** A turn this near is shown as a band on any page without a map. */
export const TURN_BAND_M = 400;
/** A swipe up or down counts only when it begins between these shares of the screen's height. */
export const MIDDLE_BAND = [0.22, 0.82] as const;
/** An up or down swipe opens a sheet only when it travels this far (pixels) and is this many times steeper than it is wide. */
export const SHEET_SWIPE = { minPx: 80, steepness: 3 } as const;

type Sheet = 'none' | 'quick' | 'controls' | 'end' | 'discard' | 'devices';
type Tab = 'status' | 'quick' | 'profile' | 'workout' | 'route';
const THEMES: Array<[Theme | 'auto', string]> = [['auto', 'Auto'], ['night', 'Night'], ['day', 'Day'], ['black', 'Black'], ['red', 'Red']];
const hoursText = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export function Ride({ onEnd, onLeave, onPick }: { onEnd: (r: RideRecord | undefined) => void; onLeave: () => void; onPick: (what: 'workouts' | 'routes' | 'pages') => void }) {
  const [, redraw] = useState(0);
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('status');
  const [choosing, setChoosing] = useState<{ page: string; block: string } | undefined>();
  const [locked, setLocked] = useState(false);
  const [resting, setResting] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  // Road directions to the start (or back to the route) are left to Apple Maps, one tap away; the ride keeps recording.
  const [mapsAsk, setMapsAsk] = useState(false);
  // The two swipes are shown once, on the first ride, for a few seconds.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (hub.rec.state === 'idle' || hub.settings.swipeHintSeen) return;
    setHint(true); hub.update({ swipeHintSeen: true });
    const t = window.setTimeout(() => setHint(false), 7000);
    return () => window.clearTimeout(t);
  }, [hub.rec.state === 'idle']);
  const strip = useRef<HTMLDivElement>(null);
  const touchedAt = useRef(Date.now());
  const swipe = useRef<{ x: number; y: number; dx: number; dy: number; left: number } | undefined>();
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);

  const { live, rec, track } = hub;
  const saving = hub.saving;
  // Battery saver rides in the black colours whatever the rider's own choice, and dims after 15 seconds.
  const settings: Settings = saving ? { ...hub.settings, theme: 'black' } : hub.settings;
  const dimAfter = saving ? 15 : settings.dimAfter;
  const pages = settings.pages.filter((p) => !p.hidden);
  const shown = pages.length ? pages : settings.pages;
  // While a workout is being followed, its own page comes first; the rider's pages follow.
  const wk = hub.run && hub.workoutNow ? hub.workoutNow : undefined, lead = wk ? 1 : 0;
  // The workout page is the one in view when a workout begins (and the rider's first page when it is dropped).
  useEffect(() => { const el = strip.current; if (el) { el.scrollTo({ left: 0 }); setAt(0); } }, [lead]);

  // The screen dims when it has not been touched for the time the rider chose, and brightens at a touch.
  const touched = () => { touchedAt.current = Date.now(); if (dimmed) setDimmed(false); };
  useEffect(() => {
    const t = window.setInterval(() => { if (dimAfter && !dimmed && Date.now() - touchedAt.current > dimAfter * 1000) setDimmed(true); }, 1000);
    return () => window.clearInterval(t);
  }, [dimAfter, dimmed]);
  const level = resting ? 0.02 : dimmed ? Math.min(settings.brightness ?? 0.5, 0.12) : settings.brightness;
  useEffect(() => { if (level != null) hub.screen({ brightness: level }); else hub.screen({ brightness: -1 }); }, [level]);
  // Coming back to the app, the ride's brightness is put back (iOS was handed its own while the app was away).
  useEffect(() => {
    const back = () => { if (!document.hidden && level != null) hub.screen({ brightness: level }); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [level]);

  const onScroll = () => { cancelHolds(); const el = strip.current; if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth)); };
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  // A Di2 button (or any other) asking for the next or previous page; past the last page it comes round to the first.
  const nudge = hub.pageNudge?.at;
  useEffect(() => {
    const n = hub.pageNudge, count = (wk ? 1 : 0) + shown.length;
    if (!n || Date.now() - n.at > 2000 || count < 2) return;
    go((at + n.by + count) % count);
  }, [nudge]);
  const end = async (keep: boolean) => { const r = await hub.endRide(keep); onEnd(keep ? r : undefined); };

  const paused = live.state === 'paused';
  // Before Start: the ride screens of the chosen profile, live, with nothing recorded until Start.
  const before = hub.rec.state === 'idle';
  const profileName = settings.profiles.find((p) => p.id === settings.profileId)?.name ?? 'Road';
  const zoneCols = zoneColoursFor(settings.theme);
  const glow = live.pZone ? zoneCols[live.pZone - 1] : live.hrZone ? zoneCols[hrZoneColourIndex(live.hrZone)] : 'transparent';
  const hours = hub.hoursLeft;

  // An up or down swipe that starts on the page opens a sheet; sideways is left to the pages. The finger is followed as it
  // moves, so the swipe is known even if iOS takes the touch away before it lifts.
  const swipeStart = (e: TouchEvent) => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, left: strip.current?.scrollLeft ?? 0 }; };
  const swipeMove = (e: TouchEvent) => {
    const s = swipe.current, t = e.touches[0];
    if (s && t) { s.dx = t.clientX - s.x; s.dy = t.clientY - s.y; if (Math.hypot(s.dx, s.dy) > HOLD_STILL_PX) cancelHolds(); }
  };
  const swipeEnd = () => {
    const s = swipe.current; swipe.current = undefined;
    if (!s || sheet !== 'none' || choosing || locked) return;
    // Only a swipe begun in the middle band of the screen counts, so the edges stay iOS's own and a stray brush does nothing.
    const h = window.innerHeight;
    if (s.y < h * MIDDLE_BAND[0] || s.y > h * MIDDLE_BAND[1]) return;
    // A clearly up-or-down swipe only: if the pages slid at all, it was a sideways swipe, whatever its angle.
    if (Math.abs((strip.current?.scrollLeft ?? 0) - s.left) > 4) return;
    if (Math.abs(s.dy) > SHEET_SWIPE.minPx && Math.abs(s.dy) > Math.abs(s.dx) * SHEET_SWIPE.steepness) { if (s.dy > 0) setSheet('quick'); else if (hub.rec.state !== 'idle') setSheet('controls'); }
  };
  // Vehicles behind, from a rear radar: the one that will arrive first leads.
  // Radar: the page warms by the moment (Spotted, Closing, Passing, Clear behind). With a radar in use, the top line is
  // kept tall for the whole ride, so the countdown and the fuse take its place without moving a field.
  const moment = hub.moment.moment;
  const radarReserve = settings.radarLook !== 'color' && hub.radarInUse();
  const toggle = (label: string, hint: string, on: boolean, set: () => void) => (
    <button class={`qp-tile${on ? ' on' : ''}`} role="switch" aria-checked={on} onClick={set}><span class="qp-row"><b>{label}</b><i class="sw" /></span><small>{hint}</small></button>
  );
  const closeSheet = () => setSheet('none');

  // Climbs (5 Dec): the Climb page, if the profile has one; the drawer over the page in view, or the Climb page brought
  // forward and back at the top. Radar and a turn being called come first; a workout's hard step is never interrupted.
  const climbIdx = shown.findIndex((p) => p.blocks.some((b) => b.kind === 'field' && b.field === 'climb'));
  const climbAt = climbIdx < 0 ? -1 : climbIdx + lead;
  const climb = hub.climbNow();
  const climbing = climb.kind === 'on' || climb.kind === 'free';
  const turnCalled = !!hub.route && hub.ahead?.cueIn != null && hub.ahead.cueIn <= GUIDE.turnSoonM;
  const hardStep = !!wk && !!wk.step?.work;
  const mode = settings.climbShow ?? 'drawer';
  const backTo = useRef<number | undefined>();
  useEffect(() => {
    if (mode !== 'page' || climbAt < 0 || before) return;
    if (climbing && at !== climbAt && !hardStep && moment === 'none') { backTo.current = at; go(climbAt); }
    if (!climbing && backTo.current != null) { if (at === climbAt) go(backTo.current); backTo.current = undefined; }
  }, [climbing, climb.kind]);
  const drawer = mode !== 'off' && !(mode === 'page' && climbAt >= 0) && climb.kind !== 'none' && moment === 'none' && !turnCalled && at !== climbAt && !(wk && at === 0) && !before;

  return (
    <div class={`screen ride m-${moment}`} data-theme={saving ? 'black' : undefined} style={{ '--glow': glow }} onPointerDown={touched}>
      <button class="grab-line top" aria-label="Open the menu: status, quick settings, workout and route" onClick={() => setSheet('quick')}><i /></button>
      <TopLine before={before} paused={paused} profileName={profileName} reserve={radarReserve} />
      {hub.practice ? <div class="practice-note">Practice ride · pretend sensors · not saved</div> : null}
      {hub.alerts.length && moment === 'none' && hub.routePhase() !== 'off' ? <AlertStrip open={alertsOpen} setOpen={setAlertsOpen} /> : null}
      {hub.runWaiting && hub.workout ? <div class="wk-wait">{hub.workout.workout.name} begins when you press Lap</div> : null}
      {wk && at === 0 ? null : <WorkoutStrip />}
      <div class="strip" ref={strip} onScroll={onScroll} onTouchStart={swipeStart} onTouchMove={swipeMove} onTouchEnd={swipeEnd} onTouchCancel={swipeEnd}>
        {wk ? <div class="strip-page workout" key="workout"><WorkoutPage live={live} settings={settings} n={wk} onHoldField={(page, block) => setChoosing({ page, block })} endRide={() => { hub.pause(); setSheet('end'); }} /></div> : null}
        {shown.map((p, j) => { const i = j + lead; return (
          <div class="strip-page" key={p.id}>
            {/* Pages next to the one in view are kept drawn, so a swipe shows them at once; the rest wait. */}
            {Math.abs(i - at) <= 1 ? <PageView page={p} live={live} settings={settings} recent={rec.recent} track={track} chart={hub.chart()} slowMap={saving} onHold={(block) => { if (p.blocks.find((b) => b.id === block)?.kind === 'field') setChoosing({ page: p.id, block }); }} /> : null}
          </div>
        ); })}
      </div>
      <div class="cd-anchor">{drawer ? <ClimbDrawer settings={settings} open={climbAt >= 0 ? () => go(climbAt) : undefined} /> : null}</div>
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
      <div class="dots" role="tablist" aria-label="Pages">
        {wk ? <button role="tab" aria-selected={at === 0} aria-label="Workout" class={at === 0 ? 'on' : ''} onClick={() => go(0)} key="workout" /> : null}
        {shown.map((p, j) => <button role="tab" aria-selected={j + lead === at} aria-label={p.name} class={j + lead === at ? 'on' : ''} onClick={() => go(j + lead)} key={p.id} />)}
      </div>
      {before ? (
        <div class="before">
          <div class="before-row">
            <button class="btn leave" onClick={() => { hub.screen({ brightness: -1 }); onLeave(); }}><span aria-hidden="true">✕</span>Leave</button>
            <button class="btn go start" onClick={() => hub.startRide(false)}>Start</button>
          </div>
          <div class="before-hint">Swipe down for sensors, workout and route · <button class="link" onClick={() => hub.startRide(true)}>Practice ride</button></div>
        </div>
      ) : <button class="grab-line bottom" aria-label="Ride controls: lap, pause and end" onClick={() => setSheet('controls')}><i /></button>}

      {choosing ? <FieldChooser pageId={choosing.page} blockId={choosing.block} close={() => setChoosing(undefined)} /> : null}

      {sheet === 'quick' ? (
        <div class="sheet-back top" onClick={closeSheet}>
          <div class="sheet quick" onClick={(e) => e.stopPropagation()}>
            <div class="ch-head"><div class="tabs">{(['status', 'quick', 'profile', 'workout', 'route'] as Tab[]).map((t) => <button class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'status' ? 'Status' : t === 'quick' ? 'Quick' : t === 'profile' ? 'Profile' : t === 'workout' ? 'Workout' : 'Route'}</button>)}</div></div>
            {tab === 'status' ? <StatusTab openDevices={() => setSheet('devices')} /> : null}
            {tab === 'profile' ? <ProfileTab edit={() => { closeSheet(); onPick('pages'); }} /> : null}
            {tab === 'workout' ? <WorkoutTab before={before} pick={() => { closeSheet(); onPick('workouts'); }} /> : null}
            {tab === 'route' ? <RouteTab before={before} pick={() => { closeSheet(); onPick('routes'); }} /> : null}
            {tab === 'quick' ? <>
            <label class="bright"><span class="sun small" />
              <input type="range" min="0.05" max="1" step="0.01" aria-label="Screen brightness" value={settings.brightness ?? 0.6} onInput={(e) => hub.update({ brightness: Number((e.target as HTMLInputElement).value) })} />
              <span class="sun" /></label>
            {!isNative ? <p class="hint">Brightness changes the iPhone's screen; a browser cannot show it.</p> : settings.brightness == null ? <p class="hint">Following the iPhone's own brightness until you move the slider.</p> : <button class="link" onClick={() => hub.update({ brightness: undefined })}>Follow the iPhone's own brightness</button>}
            <div class="qp-grid">
              {toggle('Battery saver', saving && settings.saver !== 'on' ? 'On by itself: battery under 30%' : 'Black, dimmed, slower map', saving, () => hub.update({ saver: saving ? 'off' : 'on' }))}
              {toggle('Touch lock', 'For rain and sweat. Hold to unlock', locked, () => { setLocked(true); closeSheet(); })}
              {toggle('Dim when idle', dimAfter ? `After ${dimAfter} s. Tap to brighten` : 'Screen stays bright', !!dimAfter, () => hub.update({ dimAfter: settings.dimAfter ? 0 : 15 }))}
              {toggle('Keep screen on', settings.keepAwake ? 'The iPhone will not lock' : 'The iPhone locks as usual', settings.keepAwake, () => hub.update({ keepAwake: !settings.keepAwake }))}
            </div>
            <div class="cap"><span>Sound</span></div>
            <div class="qp-grid">
              {toggle('Route voice', settings.routeVoice !== false ? 'Turns spoken' : 'Silent', settings.routeVoice !== false, () => hub.update({ routeVoice: settings.routeVoice === false }))}
              {toggle('Route tones', settings.routeTones !== false ? 'A tone before each turn' : 'Silent', settings.routeTones !== false, () => hub.update({ routeTones: settings.routeTones === false }))}
              {toggle('Radar tones', settings.radarSound ? 'As a car comes and goes' : 'Silent', settings.radarSound, () => hub.update({ radarSound: !settings.radarSound }))}
              {toggle('Radar voice', settings.radarVoice ? '"Car behind, six seconds"' : 'Silent', !!settings.radarVoice, () => hub.update({ radarVoice: !settings.radarVoice }))}
              {toggle('Rain called', settings.rainAlert !== false ? 'Once, when rain is near' : 'Silent', settings.rainAlert !== false, () => hub.update({ rainAlert: settings.rainAlert === false }))}
            </div>
            <div class="seg">{THEMES.map(([t, name]) => <button class={(t === 'auto' ? hub.settings.autoLook : !hub.settings.autoLook && hub.settings.theme === t) ? 'on' : ''} disabled={saving} onClick={() => hub.chooseLook(t)}>{name}</button>)}</div>
            <div class="qp-tile flat">
              <span class="qp-row"><span class="cap"><span>Battery</span></span><span class="cap"><span>{hub.charging ? 'Charging' : hours != null ? 'At this ride\'s rate' : 'Measuring'}</span></span></span>
              <span class="qp-batt"><b class="mid">{hub.battery != null ? `${Math.round(hub.battery * 100)}%` : '––'}</b><span>{hub.battery == null ? 'The iPhone app shows the battery here.' : hub.charging ? 'On charge.' : hours != null ? `about ${hoursText(hours)} left` : 'Time left appears once a few per cent have been used.'}</span></span>
              {hub.battery != null ? <span class="meter"><i style={{ width: `${hub.battery * 100}%` }} /></span> : null}
            </div>
            </> : null}
            {tab === 'quick' && settings.profiles.length > 1 ? (<><div class="cap"><span>Profile</span></div><div class="chips">{settings.profiles.map((p) => <button class={`chip${p.id === settings.profileId ? ' on' : ''}`} onClick={() => { hub.useProfile(p.id); setAt(0); strip.current?.scrollTo({ left: 0 }); }}>{p.name}</button>)}</div></>) : null}
            <button class="btn" onClick={closeSheet}>Done</button>
            <div class="grab" />
          </div>
        </div>
      ) : null}

      {sheet === 'controls' ? (
        <div class="sheet-back" onClick={closeSheet}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <div class="grab" />
            <div class="ch-head"><div class="cap"><span>Ride controls</span></div><div class="cap"><span>Lap {live.lapN} · {clockText(live.lapSecs)}</span></div></div>
            <div class="pair">
              <button class="btn big" onClick={() => { hub.lap(); closeSheet(); }}>Lap</button>
              {paused ? <button class="btn go big" onClick={() => { hub.resume(); closeSheet(); }}>Resume</button> : <button class="btn go big" onClick={() => { hub.pause(); closeSheet(); }}>Pause</button>}
            </div>
            {hub.run && !hub.workoutNow?.done ? (
              <>
                <div class="ch-head"><div class="cap"><span>Workout · {hub.run.workout.name}</span></div><div class="cap"><span>{hub.run.scale === 1 ? 'As planned' : `${hub.run.scale > 1 ? '+' : '−'}${Math.round(Math.abs(hub.run.scale - 1) * 100)}%`}</span></div></div>
                <div class={`wk-controls${hub.run.basis === 'power' ? '' : ' two'}`}>
                  {hub.run.basis === 'power' ? <button onClick={() => hub.workoutNudge(-1)} disabled={hub.run.scale <= 0.9}>1% easier</button> : null}
                  {hub.run.basis === 'power' ? <button onClick={() => hub.workoutNudge(1)} disabled={hub.run.scale >= 1.1}>1% harder</button> : null}
                  <button onClick={() => hub.workoutAgain()}>Step again</button>
                  <button onClick={() => hub.workoutSkip()}>Skip step</button>
                </div>
                <button class="btn quiet" onClick={() => { hub.workoutDrop(); closeSheet(); }}>Stop following the workout</button>
              </>
            ) : null}
            <div class="qp-grid">
              <button class="qp-tile" onClick={() => { setLocked(true); closeSheet(); }}><b>Touch lock</b><small>Hold to unlock</small></button>
              <button class="qp-tile" onClick={() => { setResting(true); closeSheet(); }}><b>Rest the screen</b><small>Dark until you tap. The ride keeps recording</small></button>
            </div>
            <button class="btn" onClick={() => { hub.pause(); setSheet('end'); }}>End ride…</button>
          </div>
        </div>
      ) : null}

      {sheet === 'end' ? (
        <div class="sheet-back" onClick={closeSheet}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>End this ride?</h2>
            <p>{clockText(live.movSecs)} ridden{hub.practice ? '. A practice ride is not saved.' : '. It will be saved on this phone.'}</p>
            <button class="btn go" onClick={() => void end(true)}>{hub.practice ? 'End practice ride' : 'End and save'}</button>
            <button class="btn" onClick={() => { closeSheet(); hub.resume(); }}>Keep riding</button>
            {hub.practice ? null : <button class="btn quiet danger" onClick={() => setSheet('discard')}>Discard this ride</button>}
          </div>
        </div>
      ) : null}
      {sheet === 'discard' ? (
        <div class="sheet-back" onClick={() => setSheet('end')}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Discard this ride?</h2>
            <p>{clockText(live.movSecs)} of riding will not be saved. This cannot be undone.</p>
            <button class="btn danger-fill" onClick={() => void end(false)}>Discard it</button>
            <button class="btn" onClick={() => setSheet('end')}>Go back</button>
          </div>
        </div>
      ) : null}

      {sheet === 'devices' ? <div class="overlay-screen"><RideDevices back={closeSheet} /></div> : null}
      {mapsAsk && hub.pointer ? (
        <div class="sheet-back" onClick={() => setMapsAsk(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>{hub.routePhase() === 'off' ? 'Directions back to the route' : 'Directions to the start'}</h2>
          <p>Antogo Cockpit points the way as the crow flies. For road directions, Apple Maps can take you there; your ride {hub.rec.state === 'idle' ? 'is waiting here' : 'keeps recording'}, and Cockpit picks up the route as soon as you reach it.</p>
          <button class="btn go" onClick={() => { const p = hub.pointer!; setMapsAsk(false); window.open(`https://maps.apple.com/?daddr=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&q=${encodeURIComponent(hub.route?.name ?? 'Route start')}`, '_blank'); }}>Open Apple Maps</button>
          <button class="btn" onClick={() => setMapsAsk(false)}>Not now</button>
        </div></div>
      ) : null}
      {hint ? <button class="swipe-hint" onClick={() => setHint(false)}><span><i class="chev down" />Swipe down from the middle for the menu</span><span><i class="chev up" />Swipe up from the middle for Lap, Pause and End</span></button> : null}
      {dimmed && !isNative ? <div class="dimmer" /> : null}
      {resting ? <button class="rest" aria-label="Wake the screen" onClick={() => { setResting(false); touched(); }}><span>{clockText(live.movSecs)}</span><small>Recording · tap to wake</small></button> : null}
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

// ── The swipe-down tabs: status, the workout and the route ─────────────────

const dotClass = (c: 'good' | 'wait' | 'bad') => `st-dot ${c}`;
function StatusRow({ name, state, word, onClick }: { name: string; state: 'good' | 'wait' | 'bad'; word: string; onClick?: () => void }) {
  return <button class={`st-row ${state}`} onClick={onClick} disabled={!onClick}><span class="st-name"><i class={dotClass(state)} />{name}</span><span class="st-word">{word}</span></button>;
}
/** Everything the ride depends on, each green, yellow or red with one word. */
function StatusTab({ openDevices }: { openDevices: () => void }) {
  const l = hub.live, s = hub.settings, sh = hub.shared;
  const gps: ['good' | 'wait' | 'bad', string] = l.gpsAcc == null ? ['bad', 'No fix yet'] : l.gpsAcc <= 12 ? ['good', 'Strong'] : ['wait', 'Weak'];
  const hhmm = (ms: number) => { const d = new Date(ms); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return (
    <div class="st-list">
      <StatusRow name="GPS" state={gps[0]} word={gps[1]} />
      {hub.sensors().map((d) => <StatusRow name={d.name || d.title || 'Sensor'} state={d.connected ? 'good' : 'wait'} word={d.connected ? 'Ready' : 'Searching'} onClick={openDevices} />)}
      {hub.sensors().length ? null : <StatusRow name="Sensors" state="wait" word="None added" onClick={openDevices} />}
      <StatusRow name="Antogo" state={!s.folder ? 'wait' : sh ? 'good' : 'wait'} word={!s.folder ? 'No folder' : sh ? `Read ${hhmm(sh.at)}` : 'Not read yet'} />
      <div class="st-batt"><span>Phone battery {hub.battery != null ? `${Math.round(hub.battery * 100)}%` : '––'}</span><span>{hub.charging ? 'Charging' : hub.hoursLeft != null ? `about ${Math.floor(hub.hoursLeft)} h ${String(Math.round((hub.hoursLeft % 1) * 60)).padStart(2, '0')}` : ''}</span></div>
    </div>
  );
}
const lengthOf = (secs: number) => `${Math.floor(secs / 3600)}:${String(Math.round((secs % 3600) / 60)).padStart(2, '0')}`;
/** The workout loaded for this ride: change it or clear it before Start; stop following it during the ride. */
function WorkoutTab({ before, pick }: { before: boolean; pick: () => void }) {
  const s = hub.settings, w = hub.workout;
  const routeSecs = hub.route && hub.live.spdAvg ? hub.route.length / Math.max(4, hub.live.spdAvg) : hub.route ? hub.route.length / 7 : undefined;
  return (
    <div class="tab-body">
      <div class="tb-name">{w ? w.workout.name : 'No workout · riding free'}</div>
      {w ? <div class="tb-sub">{lengthOf(workoutSeconds(w.workout.blocks))} · by {w.basis === 'power' ? 'power' : 'heart rate'}{routeSecs ? ` · route about ${lengthOf(routeSecs)}` : ''}</div> : null}
      {before ? <div class="pair"><button class="btn big" onClick={pick}>{w ? 'Change' : 'Choose a workout'}</button>{w ? <button class="btn big" onClick={() => hub.useWorkout(undefined)}>Clear</button> : null}</div>
        : hub.run || hub.runWaiting ? <button class="btn big" onClick={() => hub.workoutDrop()}>Stop following the workout</button> : null}
      <div class="cap"><span>The workout begins</span></div>
      <div class="seg big">{([['start', 'At Start'], ['lap', 'At my first Lap']] as const).map(([v, name]) => <button class={(s.workoutAt ?? 'start') === v ? 'on' : ''} disabled={!before} onClick={() => hub.update({ workoutAt: v })}>{name}</button>)}</div>
    </div>
  );
}
/** The route loaded for this ride: change it or clear it before Start. */
function RouteTab({ before, pick }: { before: boolean; pick: () => void }) {
  const r = hub.route, u = hub.settings.units === 'imperial';
  return (
    <div class="tab-body">
      <div class="tb-name">{r ? r.name : 'No route · riding free'}</div>
      {r ? <div class="tb-sub">{(r.length * (u ? 1 / 1609.344 : 0.001)).toFixed(1)} {u ? 'mi' : 'km'}{r.hasEle ? ` · ${Math.round(r.ascent * (u ? 3.28084 : 1)).toLocaleString('en-US')} ${u ? 'ft' : 'm'} up` : ''}{hub.workout ? ` · workout ${lengthOf(workoutSeconds(hub.workout.workout.blocks))}` : ''}</div> : null}
      {before ? <div class="pair"><button class="btn big" onClick={pick}>{r ? 'Change' : 'Choose a route'}</button>{r ? <button class="btn big" onClick={() => hub.useRoute(undefined)}>Clear</button> : null}</div> : <div class="tb-sub">Routes are chosen before Start.</div>}
    </div>
  );
}

// ── The top line: the ride's time and the clock, or radar's countdown and fuse ──

const hm = () => { const d = new Date(); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * The line at the top of the ride screens. Before Start: "Not recording" and the profile. Riding: the ride's time and
 * the clock, in large figures. While a vehicle is behind (with the fuse chosen): "CAR BEHIND", how far and how many,
 * the seconds until the first arrives in very large figures, and the fuse burning down toward "now". With a radar in
 * use the line keeps the fuse's height all ride, so nothing below it moves.
 */
function TopLine({ before, paused, profileName, reserve }: { before: boolean; paused: boolean; profileName: string; reserve: boolean }) {
  const live = hub.live, m = hub.moment.moment, cars = hub.vehicles, first = cars[0], imperial = hub.settings.units === 'imperial';
  const far = (d: number) => (imperial ? `${Math.round((d * 3.28084) / 10) * 10} ft` : `${Math.round(d / 5) * 5} m`);
  const many = (n: number) => `${n} ${n === 1 ? 'car' : 'cars'}`;
  const showRadar = reserve && (m === 'spotted' || m === 'closing' || m === 'passing');
  if (showRadar) {
    const passing = m === 'passing' || !first;
    const secs = first?.eta != null ? Math.max(1, Math.round(first.eta)) : undefined;
    const share = passing ? 0 : fuseShare(first?.eta);
    return (
      <div class={`topline tall radar-line ${m}`} role="status" aria-live="assertive">
        <div class="tl-row">
          <div class="tl-words"><b>{passing ? 'Passing' : 'Car behind'}</b><span>{passing ? (cars.length ? `${many(cars.length)} still behind` : 'hold your line') : `${far(Math.min(...cars.map((c) => c.dist)))} · ${many(cars.length)}`}</span></div>
          <b class="tl-secs">{passing ? 'NOW' : secs != null ? <>{secs}<small>s</small></> : far(first!.dist)}</b>
        </div>
        <Fuse share={share} lit />
      </div>
    );
  }
  const clear = reserve && m === 'clear';
  return (
    <div class={`topline${reserve ? ' tall' : ''}${clear ? ' radar-line clear' : ''}`}>
      <div class="tl-row">
        {before ? <div class="tl-state"><i class="dot before" />Not recording · {profileName}</div>
          : <div class="tl-time"><i class={`dot ${paused ? 'paused' : live.moving ? 'rec' : 'wait'}`} />{paused ? <span class="tl-paused">Paused</span> : null}<b>{clockText(live.movSecs)}</b></div>}
        {clear ? <div class="tl-clear"><b>Clear behind</b><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5" /></svg></div> : <b class="tl-clock">{hm()}</b>}
      </div>
      {reserve ? <Fuse share={1} /> : null}
    </div>
  );
}

/** The fuse: a line on a scale from "now" to RADAR.scaleS seconds that burns down toward "now", with a spark at its end. */
function Fuse({ share, lit }: { share: number; lit?: boolean }) {
  const ticks = [0.25, 0.5, 0.75];
  return (
    <div class={`fuse${lit ? ' lit' : ''}`} aria-hidden="true">
      <div class="fuse-track">{ticks.map((t) => <i class="tick" style={{ left: `${t * 100}%` }} />)}{lit ? <><i class="burn" style={{ width: `${share * 100}%` }} /><i class="spark" style={{ left: `${share * 100}%` }} /></> : null}</div>
      <div class="fuse-scale"><span>Now</span>{ticks.map((t) => <span>{Math.round(t * RADAR.scaleS)} s</span>)}<span>{RADAR.scaleS} s</span></div>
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

/** The profile being ridden, during a ride: its pages at a glance, shown or hidden with a tap, and the full editor a tap away.
 *  The ride records on underneath (Todd, 5 Dec). */
function ProfileTab({ edit }: { edit: () => void }) {
  const s = hub.settings, prof = s.profiles.find((p) => p.id === s.profileId);
  const toggle = (id: string) => hub.update({ pages: s.pages.map((p) => (p.id === id ? { ...p, hidden: !p.hidden } : p)) });
  return (
    <div class="profile-tab">
      <div class="cap"><span>Riding with {prof?.name || 'this profile'}</span><span>Tap a page to hide or show it</span></div>
      <div class="pt-pages">{s.pages.filter((p) => p.id !== WORKOUT_FIELDS).map((p) => <button class={`chip${p.hidden ? '' : ' on'}`} aria-pressed={!p.hidden} onClick={() => toggle(p.id)}>{p.name}{p.hidden ? ' · hidden' : ''}</button>)}</div>
      <button class="btn" onClick={edit}>Edit this profile: add pages, change fields…</button>
      <small class="pt-note">The ride keeps recording while you edit. Fields can also be changed right on the page: press and hold one.</small>
    </div>
  );
}
