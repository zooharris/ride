/**
 * The screen a rider looks at while riding: their pages side by side. Swipe sideways to change page, down for the quick
 * panel, up for the ride controls; press and hold a field to change it. Every swipe has a button as well.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { RideRecord } from '../engine/recorder';
import { ZONE_COLOURS, hrZoneColourIndex } from '../engine/zones';
import { hub, isNative } from '../hub';
import type { Settings, Theme } from '../settings';
import { Logo, holdHandlers } from './bits';
import { FieldChooser } from './FieldChooser';
import { PageView } from './PageView';
import { RideDevices } from './Devices';
import { WorkoutPage, WorkoutStrip } from './Workouts';
import { workoutSeconds } from '../cycling/engine/workout';
import { TurnArrow, farText, turnWord } from './MapBlock';

/** A turn this near is shown as a band on any page without a map. */
export const TURN_BAND_M = 400;

type Sheet = 'none' | 'quick' | 'controls' | 'end' | 'discard' | 'devices';
type Tab = 'status' | 'quick' | 'workout' | 'route';
const THEMES: Array<[Theme, string]> = [['night', 'Night'], ['day', 'Daylight'], ['black', 'Black']];
const hoursText = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export function Ride({ onEnd, onLeave, onPick }: { onEnd: (r: RideRecord | undefined) => void; onLeave: () => void; onPick: (what: 'workouts' | 'routes') => void }) {
  const [, redraw] = useState(0);
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [tab, setTab] = useState<Tab>('status');
  const [choosing, setChoosing] = useState<{ page: string; block: string } | undefined>();
  const [locked, setLocked] = useState(false);
  const [resting, setResting] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const touchedAt = useRef(Date.now());
  const swipe = useRef<{ x: number; y: number; dx: number; dy: number } | undefined>();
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

  const onScroll = () => { const el = strip.current; if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth)); };
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  const end = async (keep: boolean) => { const r = await hub.endRide(keep); onEnd(keep ? r : undefined); };

  const paused = live.state === 'paused';
  // Before Start: the ride screens of the chosen profile, live, with nothing recorded until Start.
  const before = hub.rec.state === 'idle';
  const profileName = settings.profiles.find((p) => p.id === settings.profileId)?.name ?? 'Road';
  const status = before ? `Not recording · ${profileName}` : paused ? 'Paused' : live.moving ? 'Recording' : 'Stopped · timer waiting';
  const now = new Date();
  const zoneCols = settings.theme === 'day' ? ZONE_COLOURS.light : ZONE_COLOURS.dark;
  const glow = live.pZone ? zoneCols[live.pZone - 1] : live.hrZone ? zoneCols[hrZoneColourIndex(live.hrZone)] : 'transparent';
  const gps = live.gpsAcc == null ? 'none' : live.gpsAcc <= 12 ? 'good' : 'fair';
  const hours = hub.hoursLeft;

  // An up or down swipe that starts on the page opens a sheet; sideways is left to the pages. The finger is followed as it
  // moves, so the swipe is known even if iOS takes the touch away before it lifts.
  const swipeStart = (e: TouchEvent) => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; };
  const swipeMove = (e: TouchEvent) => { const s = swipe.current, t = e.touches[0]; if (s && t) { s.dx = t.clientX - s.x; s.dy = t.clientY - s.y; } };
  const swipeEnd = () => {
    const s = swipe.current; swipe.current = undefined;
    if (!s || sheet !== 'none' || choosing || locked) return;
    if (Math.abs(s.dy) > 56 && Math.abs(s.dy) > Math.abs(s.dx) * 1.6) { if (s.dy > 0) setSheet('quick'); else if (hub.rec.state !== 'idle') setSheet('controls'); }
  };
  // Vehicles behind, from a rear radar: the one that will arrive first leads.
  const cars = hub.vehicles;
  const first = cars[0];
  const etaText = first?.eta != null ? `${Math.max(1, Math.round(first.eta))} s` : first ? `${Math.round(first.dist * (settings.units === 'imperial' ? 1.0936 : 1))} ${settings.units === 'imperial' ? 'yd' : 'm'}` : '';
  const urgent = first?.eta != null && first.eta < 5;
  const toggle = (label: string, hint: string, on: boolean, set: () => void) => (
    <button class={`qp-tile${on ? ' on' : ''}`} role="switch" aria-checked={on} onClick={set}><span class="qp-row"><b>{label}</b><i class="sw" /></span><small>{hint}</small></button>
  );
  const closeSheet = () => setSheet('none');

  return (
    <div class="screen ride" data-theme={saving ? 'black' : undefined} style={{ '--glow': glow }} onPointerDown={touched}>
      <button class="topbar" aria-label="Open the quick panel" onClick={() => setSheet('quick')}>
        <Logo height={22} onDark={settings.theme !== 'day'} />
        <div class={`status ${before ? 'before' : paused ? 'paused' : live.moving ? 'rec' : 'wait'}`}><i />{status}{before ? '' : ` · ${clockText(live.movSecs)}`}</div>
        <div class="top-right">
          {saving ? <span class="saver-badge">SAVER</span> : <span>{`${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`}</span>}
          <span class={`gps ${gps}`}>GPS</span>
          {hub.battery != null ? <span>{Math.round(hub.battery * 100)}%</span> : null}
        </div>
      </button>
      {hub.practice ? <div class="practice-note">Practice ride · pretend sensors · not saved</div> : null}
      <button class="pull" onClick={() => setSheet('quick')}><i class="chev down" />{before ? 'Sensors, workout and route' : 'Quick panel'}</button>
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
      {(() => {
        // The next turn, as a band on whatever page is up, when that page has no map to show it.
        const a = hub.ahead, page = wk && at === 0 ? undefined : shown[at - lead];
        const hasMap = wk && at === 0 ? !!hub.route : !!page?.blocks.some((b) => b.kind === 'map');
        if (!hub.route || !a || hasMap) return null;
        const imperial = settings.units === 'imperial';
        if (a.offRoute) return <div class="turn-band off" role="status"><b>Off the route</b><span>{farText(a.off, imperial)} away</span></div>;
        if (!a.cue || a.cueIn == null || a.cueIn > TURN_BAND_M) return null;
        return <div class={`turn-band${a.cueIn < 150 ? ' near' : ''}`} role="status"><TurnArrow kind={a.cue.kind} size={34} /><b>{farText(a.cueIn, imperial)}</b><span>{a.cue.text ?? turnWord(a.cue.kind)}</span></div>;
      })()}
      {first ? (
        <div class={`radar${urgent ? ' urgent' : ''}`} role="status" aria-label={`${cars.length} behind`}>
          <div class="radar-text"><span class="cap"><span>Behind you</span></span><b class="mid">{etaText}</b><small>{first.eta != null ? 'until the first reaches you' : 'behind, speed not yet known'}</small></div>
          <svg class="radar-arcs" viewBox="0 0 200 100" aria-hidden="true">
            {[25, 50, 75, 100].map((r) => <path d={`M${100 - r} 100 A${r} ${r} 0 0 1 ${100 + r} 100`} class="ring" />)}
            {cars.slice(0, 4).map((c) => { const r = Math.max(8, Math.min(100, ((c.eta ?? c.dist / 8) / 12) * 100)); /* With full detail the arc leans to the side the vehicle is on, and a large vehicle's arc is wider and heavier. */ const lean = Math.max(-0.5, Math.min(0.5, (c.side ?? 0) / 6)); const half = c.size === 'large' ? 0.62 : c.size === 'small' ? 0.3 : 0.5; const p = (t: number) => `${100 + r * Math.sin(t)} ${100 - r * Math.cos(t)}`; return <path d={`M${p(lean - half)} A${r} ${r} 0 0 1 ${p(lean + half)}`} class={`car${c.eta != null && c.eta < 5 ? ' near' : ''}${c.size === 'large' ? ' large' : ''}`} />; })}
            <circle cx="100" cy="98" r="4" class="me-dot" />
          </svg>
          <div class="radar-count"><b class="mid">{cars.length}</b><small>{cars.length === 1 ? 'vehicle' : 'vehicles'}</small></div>
        </div>
      ) : null}
      {before ? null : <button class="pull" onClick={() => setSheet('controls')}><i class="chev up" />Ride controls</button>}
      <div class="dots" role="tablist" aria-label="Pages">
        {wk ? <button role="tab" aria-selected={at === 0} aria-label="Workout" class={at === 0 ? 'on' : ''} onClick={() => go(0)} key="workout" /> : null}
        {shown.map((p, j) => <button role="tab" aria-selected={j + lead === at} aria-label={p.name} class={j + lead === at ? 'on' : ''} onClick={() => go(j + lead)} key={p.id} />)}
        <span class="page-name">{wk && at === 0 ? 'Workout' : shown[at - lead]?.name}</span>
      </div>
      {before ? (
        <div class="before">
          <div class="before-row">
            <button class="btn leave" onClick={() => { hub.screen({ brightness: -1 }); onLeave(); }}><span aria-hidden="true">✕</span>Leave</button>
            <button class="btn go start" onClick={() => hub.startRide(false)}>Start</button>
          </div>
          <div class="before-hint">Swipe down for sensors, workout and route</div>
        </div>
      ) : <div class="controls">
        {paused ? <button class="btn" onClick={() => setSheet('end')}>End ride</button> : <button class="btn" onClick={() => hub.lap()}>Lap {live.lapN}</button>}
        {paused ? <button class="btn go wide" onClick={() => hub.resume()}>Resume</button> : <button class="btn go wide" onClick={() => hub.pause()}>Pause</button>}
        <button class="btn more" aria-label="Ride controls" onClick={() => setSheet('controls')}>•••</button>
      </div>}

      {choosing ? <FieldChooser pageId={choosing.page} blockId={choosing.block} close={() => setChoosing(undefined)} /> : null}

      {sheet === 'quick' ? (
        <div class="sheet-back top" onClick={closeSheet}>
          <div class="sheet quick" onClick={(e) => e.stopPropagation()}>
            <div class="ch-head"><div class="tabs">{(['status', 'quick', 'workout', 'route'] as Tab[]).map((t) => <button class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'status' ? 'Status' : t === 'quick' ? 'Quick' : t === 'workout' ? 'Workout' : 'Route'}</button>)}</div></div>
            {tab === 'status' ? <StatusTab openDevices={() => setSheet('devices')} /> : null}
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
            <div class="seg">{THEMES.map(([t, name]) => <button class={hub.settings.theme === t ? 'on' : ''} disabled={saving} onClick={() => hub.update({ theme: t })}>{name}</button>)}</div>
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
      {first ? <div class={`radar-glow${urgent ? ' urgent' : ''}`} /> : null}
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
