/**
 * The ride screen's controls after the 5 Dec brief (sections 3 to 5):
 *  - Lap and Pause beside the page dots, each acting only on a clean tap; End needs a still hold of 1.5 seconds;
 *  - the strips under the top line: a car behind (the countdown and fuse), paused, a lap marked (with Undo);
 *  - swipe down: brightness, then the tabs Screen, Lights and Camera (brief of 14 Dec, 10:50 pm; sheet AC, option A);
 *  - swipe up: during a workout Easier, Skip step and Harder; End ride and More (boards 255 and 258); More (board 188).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { avgPower } from '../engine/recorder';
import { countdown, fuseShare } from '../engine/radarMoments';
import { THRESHOLDS } from '../engine/thresholds';
import { PRACTICE_LIGHT_NAMES, hub } from '../hub';
import { suggestMode, type Theme } from '../settings';
import { BRIGHT } from './layout';
import { LIGHT_BASICS, offLast, type LightMode } from '../sources/radar';
import { Btn, Cap, Go, RecDot, Row, Switch, Tabs } from './Panel';
import { LightCard } from './Devices';
import { inLightSets } from '../sources/lightControl';
import { DEVICES_WAYS_IN, MENU_OPENS_ON, MENU_TAB_NAMES, choiceWord, menuTabs, tabShown, type DeviceTab, type MenuTab } from './devicesLogic';

/** A button that acts only on a clean tap: a finger that moves more than a few points is a swipe, never a press. */
export function TapButton({ cls, label, onTap, children, checked, role, selected, pressed }: { cls: string; label?: string; onTap: () => void; children: ComponentChildren; /** Given, the button is a switch, on or off. */ checked?: boolean; role?: 'tab'; /** A tab: whether it is the one shown. */ selected?: boolean; /** A choice: whether it is the one on. */ pressed?: boolean }) {
  const from = useRef<[number, number] | undefined>();
  return (
    <button class={cls} aria-label={label} role={checked != null ? 'switch' : role} aria-checked={checked} aria-selected={selected} aria-pressed={pressed}
      onPointerDown={(e) => { from.current = [e.clientX, e.clientY]; }}
      onPointerMove={(e) => { const f = from.current; if (f && Math.hypot(e.clientX - f[0], e.clientY - f[1]) > THRESHOLDS.swipeNotPressPx) from.current = undefined; }}
      onPointerUp={() => { if (from.current) onTap(); from.current = undefined; }}
      onPointerCancel={() => { from.current = undefined; }}
      // A keyboard or switch control still works (a click with no pointer behind it).
      onClick={(e) => { if (e.detail === 0) onTap(); }}>
      {children}
    </button>
  );
}

/** A button that acts only when held still for a while; it fills as it is held, and lifting or sliding away cancels. */
export function HoldButton({ cls, label, ms = THRESHOLDS.holdToEndMs, onDone, children }: { cls: string; label?: string; ms?: number; onDone: () => void; children: ComponentChildren }) {
  const [held, setHeld] = useState(false);
  const timer = useRef<number | undefined>(), from = useRef<[number, number] | undefined>();
  const cancel = () => { if (timer.current) window.clearTimeout(timer.current); timer.current = undefined; from.current = undefined; setHeld(false); };
  return (
    <button class={`${cls} hold${held ? ' holding' : ''}`} aria-label={label} style={{ '--hold': `${ms}ms` }}
      onPointerDown={(e) => { from.current = [e.clientX, e.clientY]; setHeld(true); timer.current = window.setTimeout(() => { timer.current = undefined; setHeld(false); onDone(); }, ms); }}
      onPointerMove={(e) => { const f = from.current; if (f && Math.hypot(e.clientX - f[0], e.clientY - f[1]) > THRESHOLDS.swipeNotPressPx) cancel(); }}
      onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={(e) => e.preventDefault()}>
      <span class="hold-fill" aria-hidden="true" />
      <span class="hold-words">{children}</span>
    </button>
  );
}

// ── the strips under the top line ──────────────────────────────────────────

const far = (d: number, imperial: boolean) => (imperial ? `${Math.round((d * 3.28084) / 10) * 10} ft` : `${Math.round(d / 5) * 5} m`);
const many = (n: number) => `${n} ${n === 1 ? 'car' : 'cars'}`;

/** A car behind (board 226): what, how far and how many, the countdown, and the fuse burning toward "now". */
export function CarBand() {
  const m = hub.moment.moment, nowed = hub.moment.nowed ?? {}, cars = hub.vehicles.filter((v) => !nowed[v.id]), first = cars[0], imperial = hub.settings.units === 'imperial';
  if (m === 'clear') return <div class="car-band clear" role="status"><b>Clear behind</b><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5" /></svg></div>;
  if (m !== 'spotted' && m !== 'closing' && m !== 'passing') return null;
  const passing = m === 'passing' || !first;
  // The countdown runs to "Now", two seconds before the car reaches the rider (14 Dec): 3, 2, 1, Now.
  const secs = countdown(first?.eta);
  const share = passing ? 0 : fuseShare(first?.eta);
  return (
    <div class={`car-band ${m}`} role="status" aria-live="assertive">
      <div class="cb-row">
        <div class="cb-words"><b>{passing ? 'Passing' : 'Car behind'}</b><span>{passing ? (cars.length ? `${many(cars.length)} still behind` : 'hold your line') : `${far(Math.min(...cars.map((c) => c.dist)), imperial)} · ${many(cars.length)}`}</span></div>
        <b class="cb-secs">{passing ? 'NOW' : secs != null ? <>{secs}<small> s</small></> : far(first!.dist, imperial)}</b>
      </div>
      <div class="cb-fuse" aria-hidden="true"><i class="burn" style={{ width: `${share * 100}%` }} /><i class="spark" style={{ left: `${share * 100}%` }} /></div>
    </div>
  );
}
/** Paused (board 256): the strip under the top line. */
export const PausedStrip = () => <div class="paused-strip" role="status"><b>Paused</b><span>Restarts when you ride off</span></div>;

/** A lap marked: its number, its time, power and distance, and Undo for a few seconds. */
export function LapStrip() {
  const m = hub.lapMarked, lap = m ? hub.rec.laps[m.n - 1] : undefined;
  if (!m || !lap || Date.now() - m.at > THRESHOLDS.lapStripMs) return null;
  const imperial = hub.settings.units === 'imperial', p = avgPower(lap);
  const dist = imperial ? `${(lap.dist / 1609.344).toFixed(1)} mi` : `${(lap.dist / 1000).toFixed(1)} km`;
  return (
    <div class="lap-strip" role="status">
      <div class="ls-words"><b>Lap {m.n} marked</b><span>{clockText(lap.movSecs)}{p != null ? ` · ${Math.round(p)} W` : ''} · {dist}</span></div>
      <TapButton cls="ls-undo" onTap={() => hub.lapUndo()}>Undo</TapButton>
    </div>
  );
}

// ── swipe down: the phone and the bike ─────────────────────────────────────

/** Every light connected now (a radar's tail light among them), and a practice ride's pretend ones. */
export const connectedLights = (): Array<{ id: string; title: string }> => [
  ...hub.sensors().filter((s) => s.connected && hub.lights.has(s.id)),
  ...[...hub.lights.keys()].filter((id) => id.startsWith('practice-') && !hub.sensors().some((s) => s.id === id)).map((id) => ({ id, title: PRACTICE_LIGHT_NAMES[id] ?? 'Pretend light' })),
];
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return offLast(l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS); };
/** Every connected light off: the rider's "off" set if there is one, otherwise each light's own Off. A light Cockpit
 *  cannot command, or one with no Off, is left as it is, with no error (brief of 17 Dec). */
function allOff(): void {
  const set = hub.settings.lightSets.find((s) => s.icon === 'off');
  if (set) { hub.useLightSet(set.id); return; }
  for (const s of connectedLights()) { const off = modesOf(s.id).find((m) => /^off$/i.test(m.name))?.mode ?? suggestMode('off', modesOf(s.id)); if (off != null) hub.setLight(s.id, off); }
}

/**
 * The swipe-down menu (brief of 14 Dec, 10:50 pm; sheet AC, option A), on the ride pages and on Home and Menu.
 * Brightness always at the top (dimmer, the slider, brighter, Auto); a faint line; then the tabs Screen, Lights and
 * Camera, a tab only when there is something to control. It opens on Screen every time. With no light and no camera
 * there is no tab strip, and the Screen controls sit directly under the line.
 */
export function TopMenu({ close, devices, lock, help }: { close: () => void; /** Opens the Devices screen on a tab. */ devices: (tab: DeviceTab) => void; lock?: () => void; help?: () => void }) {
  // Drawn afresh whenever the settings change, wherever it is opened (Home has no ride screen redrawing it).
  const [, redraw] = useState(0);
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);
  const [want, setWant] = useState<MenuTab>(MENU_OPENS_ON);
  const s = hub.settings, lights = connectedLights(), cam = hub.camera()?.camera;
  const tabs = menuTabs({ lights: lights.length, camera: !!cam });
  const tab = tabShown(tabs, want, MENU_OPENS_ON);
  const auto = s.brightness == null, level = s.brightness ?? BRIGHT.start;
  const step = (by: number) => hub.update({ brightness: Math.round(Math.min(BRIGHT.max, Math.max(BRIGHT.min, level + by)) * 100) / 100 });
  const looks: Array<[Theme | 'auto', string]> = [['auto', 'Auto'], ['night', 'Night'], ['day', 'Day'], ['black', 'Black'], ['red', 'Red']];
  const lookOn = (t: Theme | 'auto') => (t === 'auto' ? !!s.autoLook : !s.autoLook && s.theme === t);
  const screen = (
    <>
      <Cap text="Look" />
      <Row n={5}>{looks.map(([k, name]) => <Btn on={lookOn(k)} onTap={() => hub.chooseLook(k)}>{name}</Btn>)}</Row>
      <Row n={2}>
        <Switch name="Sound" on={!s.soundOff} flip={() => hub.update({ soundOff: !s.soundOff })} />
        {/* The battery saver, the rider's own switch (brief of 9 Dec); what it does is told in Help. */}
        <Switch name="Battery saver" on={s.saver === 'on'} flip={() => hub.setSaver(s.saver !== 'on')} />
      </Row>
      <Row n={1}>{lock ? <Btn onTap={() => { close(); lock(); }}>Lock screen</Btn> : <Btn onTap={() => { close(); help?.(); }}>Help</Btn>}</Row>
    </>
  );
  const body = tab === 'lights' ? <LightsTab close={close} devices={devices} /> : tab === 'camera' ? <CameraTab close={close} devices={devices} /> : screen;
  return (
    <div class="rm-back top" onClick={close}>
      <div class="rm-sheet top tz" onClick={(e) => e.stopPropagation()}>
        <div class={`rm-bright2${auto ? ' auto' : ''}`}>
          <TapButton cls="rm-sun" onTap={() => step(-BRIGHT.step)}><span class="sun small" aria-hidden="true" /><span class="sr-only">Dimmer</span></TapButton>
          <input type="range" min={BRIGHT.min} max={BRIGHT.max} step="0.01" aria-label="Screen brightness" value={level} onInput={(e) => hub.update({ brightness: Number((e.target as HTMLInputElement).value) })} />
          <TapButton cls="rm-sun" onTap={() => step(BRIGHT.step)}><span class="sun" aria-hidden="true" /><span class="sr-only">Brighter</span></TapButton>
          <TapButton cls={`tz-b tz-auto${auto ? ' on' : ''}`} pressed={auto} onTap={() => hub.update({ brightness: undefined })}>Auto</TapButton>
        </div>
        <div class="tz-hr" aria-hidden="true" />
        {tabs.length
          ? <Tabs tabs={tabs} names={MENU_TAB_NAMES} on={tab} pick={setWant} mark={{ camera: cam?.recording ? <RecDot /> : null }}>{body}</Tabs>
          : <div class="tz-bare">{screen}</div>}
        <button class="rm-grab" aria-label="Close" onClick={close}><i /></button>
      </div>
    </div>
  );
}

/** The battery saver's one plain line, in Settings. */
export const SAVER_LINE = 'Dims the screen when you are not touching it, and redraws the map less often.';

/** The menu's Lights tab: the rider's light sets, three to a row ("All off" first, the set in use yellow), then Each light. */
function LightsTab({ close, devices }: { close: () => void; devices: (tab: DeviceTab) => void }) {
  const s = hub.settings, offSet = s.lightSets.find((x) => x.icon === 'off');
  const sets = s.lightSets.filter((x) => x !== offSet);
  const inUse = s.lightSet ? s.lightSets.find((x) => x.id === s.lightSet) : undefined;
  const each = () => { close(); devices(DEVICES_WAYS_IN.eachLight); };
  // With only lights Cockpit cannot command connected (brief of 17 Dec), sets could do nothing: each light's card shows
  // what it reports instead, and the line to change it on the light.
  const lights = connectedLights();
  if (!lights.some((l) => inLightSets(hub.lightCard(l.id)))) {
    const all = hub.sensors();
    return <>{lights.map((l) => { const d = all.find((x) => x.id === l.id); return d ? <LightCard s={d} open={each} /> : null; })}<Go name="Each light" onTap={each} /></>;
  }
  return (
    <>
      <Cap text="Light sets" />
      <Row n={3} cols={3}>
        <Btn on={!!inUse && inUse === offSet} onTap={allOff}>All off</Btn>
        {sets.map((x) => <Btn on={inUse?.id === x.id} onTap={() => hub.useLightSet(x.id)}>{x.name}</Btn>)}
      </Row>
      <Go name="Each light" onTap={each} />
    </>
  );
}

/** The menu's Camera tab: Record clip (Stop clip, red, while a clip is kept) and Photo; the recording mode, when the
 *  camera offers one, with "Recording" at the right of the first caption while the camera reports it is recording; then
 *  All camera settings. */
function CameraTab({ close, devices }: { close: () => void; devices: (tab: DeviceTab) => void }) {
  const c = hub.camera()?.camera;
  if (!c) return null;
  const clip = !!c.state.clip, mode = c.shown().find((x) => x.key === 'mode');
  const buttons = [
    c.offers('clip') ? <Btn stop={clip} onTap={() => hub.cameraClip()}>{clip ? 'Stop clip' : 'Record clip'}</Btn> : null,
    c.offers('photo') ? <Btn onTap={() => hub.cameraPhoto()}>{c.state.photo ? 'Taking photo' : 'Photo'}</Btn> : null,
  ].filter(Boolean);
  const word = c.recording ? <><RecDot />Recording</> : undefined;
  return (
    <>
      {buttons.length ? <Row n={buttons.length}>{buttons}</Row> : null}
      {mode ? <><Cap text={mode.short ?? mode.name} right={word} /><Row n={mode.choices.length}>{mode.choices.map((ch) => <Btn on={c.state.values.mode === ch.value} onTap={() => hub.cameraSet('mode', ch.value)}>{choiceWord(ch)}</Btn>)}</Row></>
        : word ? <Cap text="Camera" right={word} /> : null}
      {c.shown().length ? <Go name="All camera settings" onTap={() => { close(); devices(DEVICES_WAYS_IN.cameraSettings); }} /> : null}
    </>
  );
}

// ── swipe up: the ride ─────────────────────────────────────────────────────

/** Boards 255 and 258. Lap and Pause come first only when their buttons are hidden from the ride pages. */
export function BottomMenu({ close, more, end, paused }: { close: () => void; more: () => void; end: () => void; paused: boolean }) {
  const run = hub.run, wk = run && hub.workoutNow && !hub.workoutNow.done ? hub.workoutNow : undefined, power = run?.basis === 'power' && run.profile.ftp > 0;   // with no FTP there is no target to change
  const buttons = hub.settings.lapPauseButtons !== false;
  return (
    <div class="rm-back" onClick={close}>
      <div class="rm-sheet bottom" onClick={(e) => e.stopPropagation()}>
        <button class="rm-grab" aria-label="Close" onClick={close}><i /></button>
        {buttons ? null : (
          <div class="rm-grid">
            <TapButton cls="rm-btn tall lap" onTap={() => { hub.lap(); close(); }}><b>Lap</b></TapButton>
            <TapButton cls="rm-btn tall pause" onTap={() => { if (paused) hub.resume(); else hub.pause(); close(); }}><b>{paused ? 'Resume' : 'Pause'}</b></TapButton>
          </div>
        )}
        {wk && run ? (
          <>
            <div class="rm-cap"><span>Workout · step {wk.step.index + 1} of {run.timeline.length}</span></div>
            <div class="rm-grid three">
              {power ? <TapButton cls="rm-btn tall" onTap={() => hub.workoutNudge(-1)}><b>Easier</b><small>1%</small></TapButton> : null}
              <TapButton cls="rm-btn tall skip" onTap={() => hub.workoutSkip()}><b>Skip step</b></TapButton>
              {power ? <TapButton cls="rm-btn tall" onTap={() => hub.workoutNudge(1)}><b>Harder</b><small>1%</small></TapButton> : null}
            </div>
          </>
        ) : null}
        <div class="rm-cap"><span>Ride</span></div>
        <div class="rm-grid">
          <HoldButton cls="rm-btn tall" label="End ride: hold to end" onDone={() => { close(); end(); }}><b>End ride</b><small>hold to end</small></HoldButton>
          <TapButton cls="rm-btn tall" onTap={more}><b>More</b><small>pages and settings</small></TapButton>
        </div>
      </div>
    </div>
  );
}

/** Board 188: what needs attention, one step further away. */
export function MoreMenu({ close, go }: { close: () => void; go: (to: 'pages' | 'workouts' | 'routes' | 'sensors' | 'settings') => void }) {
  const row = (to: Parameters<typeof go>[0], name: string, sub: string) => <TapButton cls="rm-row" onTap={() => go(to)}><span><b>{name}</b><small>{sub}</small></span><i aria-hidden="true">›</i></TapButton>;
  return (
    <div class="rm-back" onClick={close}>
      <div class="rm-sheet bottom" onClick={(e) => e.stopPropagation()}>
        <button class="rm-grab" aria-label="Close" onClick={close}><i /></button>
        <div class="rm-cap"><span>More</span></div>
        {row('pages', 'Pages', 'Change this profile\'s pages and fields')}
        {row('workouts', 'Workout', hub.workout ? hub.workout.workout.name : 'No workout on this ride')}
        {row('routes', 'Route', hub.route ? hub.route.name : 'No route on this ride')}
        {row('sensors', 'Sensors', 'What is connected now')}
        {row('settings', 'Settings', 'Units, look and sound')}
      </div>
    </div>
  );
}

/** Board 267 (6 Dec): ending a ride asks once more: save it, discard it (with a press and hold), or keep riding. A
 *  discarded ride is never written, never placed in the folder and never sent. Antogo and a planned workout are spoken
 *  of only when this copy is connected to Antogo's folder. */
export function EndSheet({ close, save, discard }: { close: () => void; save: () => void; discard: () => void }) {
  const l = hub.live, imperial = hub.settings.units === 'imperial';
  const dist = imperial ? `${(l.dist / 1609.344).toFixed(1)} mi` : `${(l.dist / 1000).toFixed(1)} km`;
  const name = hub.workout?.workout.name ?? hub.route?.name;
  const linked = !!hub.settings.folder;
  const planned = linked && !!hub.workout?.plannedId;
  return (
    <div class="rm-back" onClick={close}>
      <div class="rm-sheet bottom end-sheet" role="dialog" aria-label="End this ride?" onClick={(e) => e.stopPropagation()}>
        <h2 class="es-title">End this ride?</h2>
        <p class="es-facts">{clockText(l.elapsed)} · {dist}{name ? ` · ${name}` : ''}</p>
        <TapButton cls="es-btn save" onTap={save}>Save the ride</TapButton>
        <HoldButton cls="es-btn discard" label="Hold to discard the ride" onDone={discard}>Hold to discard</HoldButton>
        <TapButton cls="es-btn keep" onTap={close}>Keep riding</TapButton>
        <p class="es-note">A discarded ride cannot be brought back.{linked ? ` It is never sent to Antogo${planned ? ', and today’s planned workout stays open' : ''}.` : ''}</p>
      </div>
    </div>
  );
}
