/**
 * The ride screen's controls after the 5 Dec brief (sections 3 to 5):
 *  - Lap and Pause beside the page dots, each acting only on a clean tap; End needs a still hold of 1.5 seconds;
 *  - the strips under the top line: a car behind (the countdown and fuse), paused, a lap marked (with Undo);
 *  - swipe down: brightness, the light sets, Each light, Sound and Lock (board 244), and Each light itself (board 245);
 *  - swipe up: during a workout Easier, Skip step and Harder; End ride and More (boards 255 and 258); More (board 188).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { avgPower } from '../engine/recorder';
import { countdown, fuseShare } from '../engine/radarMoments';
import { THRESHOLDS } from '../engine/thresholds';
import { PRACTICE_LIGHT_NAMES, hub, isNative } from '../hub';
import { suggestMode, type Theme } from '../settings';
import { BRIGHT } from './layout';
import { LIGHT_BASICS, offLast, type LightMode } from '../sources/radar';

/** A button that acts only on a clean tap: a finger that moves more than a few points is a swipe, never a press. */
export function TapButton({ cls, label, onTap, children, checked }: { cls: string; label?: string; onTap: () => void; children: ComponentChildren; /** Given, the button is a switch, on or off. */ checked?: boolean }) {
  const from = useRef<[number, number] | undefined>();
  return (
    <button class={cls} aria-label={label} role={checked != null ? 'switch' : undefined} aria-checked={checked}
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

/** Every light connected now (a radar's tail light among them, when it is on Full), and a practice ride's pretend ones. */
const connectedLights = (): Array<{ id: string; title: string }> => [
  ...hub.sensors().filter((s) => s.connected && hub.lights.has(s.id)),
  ...[...hub.lights.keys()].filter((id) => id.startsWith('practice-') && !hub.sensors().some((s) => s.id === id)).map((id) => ({ id, title: PRACTICE_LIGHT_NAMES[id] ?? 'Pretend light' })),
];
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return offLast(l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS); };
/** Every connected light off: the rider's "off" set if there is one, otherwise each light's own Off. */
function allOff(): void {
  const set = hub.settings.lightSets.find((s) => s.icon === 'off');
  if (set) { hub.useLightSet(set.id); return; }
  for (const s of connectedLights()) { const off = modesOf(s.id).find((m) => /^off$/i.test(m.name)) ?? { mode: suggestMode('off', modesOf(s.id)) ?? 0 }; hub.setLight(s.id, off.mode); }
}

/** Board 244, and board 265 (6 Dec): the one pull-down, on the ride pages and on Home and Menu. Brightness
 *  (a slider, with a sun at each end that moves it one step; Auto hands it to iOS), the look, the lights, Sound, and
 *  Lock on a ride page or Help elsewhere. */
export function TopMenu({ close, eachLight, lock, help, camera }: { close: () => void; eachLight: () => void; lock?: () => void; help?: () => void; /** Opens the camera settings sheet. */ camera?: () => void }) {
  // Drawn afresh whenever the settings change, wherever it is opened (Home has no ride screen redrawing it).
  const [, redraw] = useState(0);
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);
  const s = hub.settings, lights = connectedLights();
  const offSet = s.lightSets.find((x) => x.icon === 'off');
  const sets = s.lightSets.filter((x) => x !== offSet).slice(0, 3);
  const inUse = s.lightSet ? s.lightSets.find((x) => x.id === s.lightSet) : undefined;
  const auto = s.brightness == null, level = s.brightness ?? BRIGHT.start;
  const step = (by: number) => hub.update({ brightness: Math.round(Math.min(BRIGHT.max, Math.max(BRIGHT.min, level + by)) * 100) / 100 });
  const looks: Array<[Theme | 'auto', string]> = [['auto', 'Auto'], ['night', 'Night'], ['day', 'Day'], ['black', 'Black'], ['red', 'Red']];
  const lookOn = (t: Theme | 'auto') => (t === 'auto' ? !!s.autoLook : !s.autoLook && s.theme === t);
  return (
    <div class="rm-back top" onClick={close}>
      <div class="rm-sheet top" onClick={(e) => e.stopPropagation()}>
        <div class="rm-cap"><span>Brightness</span><span class="rm-inuse">{auto ? 'Auto' : `${Math.round(level * 100)}%`}</span></div>
        <div class={`rm-bright2${auto ? ' auto' : ''}`}>
          <TapButton cls="rm-sun" onTap={() => step(-BRIGHT.step)}><span class="sun small" aria-hidden="true" /><span class="sr-only">Dimmer</span></TapButton>
          <input type="range" min={BRIGHT.min} max={BRIGHT.max} step="0.01" aria-label="Screen brightness" value={level} onInput={(e) => hub.update({ brightness: Number((e.target as HTMLInputElement).value) })} />
          <TapButton cls="rm-sun" onTap={() => step(BRIGHT.step)}><span class="sun" aria-hidden="true" /><span class="sr-only">Brighter</span></TapButton>
        </div>
        <div class="rm-bright-foot"><span>Drag, or tap a sun for one step.</span><TapButton cls={`rm-btn rm-auto${auto ? ' on' : ''}`} onTap={() => hub.update({ brightness: undefined })}>Auto</TapButton></div>
        {!isNative ? <p class="rm-note">Brightness changes the iPhone's screen; a browser cannot show it.</p> : null}
        <div class="rm-cap"><span>Look</span></div>
        <div class="rm-looks">{looks.map(([k, name]) => <TapButton cls={`rm-btn${lookOn(k) ? ' on' : ''}`} onTap={() => hub.chooseLook(k)}>{name}</TapButton>)}</div>
        {lights.length ? (
          <>
            <div class="rm-cap"><span>Lights · {lights.length} connected</span>{inUse ? <span class="rm-inuse">{inUse.name}</span> : null}</div>
            <div class={`rm-grid n${sets.length + 1 === 3 ? 3 : sets.length + 1 === 1 ? 1 : 2}`}>
              <TapButton cls={`rm-btn${inUse && inUse === offSet ? ' on' : ''}`} onTap={allOff}>All off</TapButton>
              {sets.map((x) => <TapButton cls={`rm-btn${inUse?.id === x.id ? ' on' : ''}`} onTap={() => hub.useLightSet(x.id)}>{x.name}</TapButton>)}
            </div>
            <TapButton cls="rm-btn wide" onTap={eachLight}>Each light ›</TapButton>
          </>
        ) : null}
        <CameraSection settings={camera} />
        <div class="rm-grid">
          <TapButton cls={`rm-btn tall${s.soundOff ? '' : ' lit'}`} onTap={() => hub.update({ soundOff: !s.soundOff })}><b>Sound</b><small>{s.soundOff ? 'off' : 'on'}</small></TapButton>
          {lock ? <TapButton cls="rm-btn tall" onTap={() => { close(); lock(); }}><b>Lock</b><small>screen</small></TapButton>
            : <TapButton cls="rm-btn tall" onTap={() => { close(); help?.(); }}><b>Help</b><small>gestures</small></TapButton>}
        </div>
        {/* The battery saver, the rider's own switch (brief of 9 Dec), so it can be changed mid-ride. */}
        <TapButton cls="rm-btn wide rm-saver" checked={s.saver === 'on'} onTap={() => hub.setSaver(s.saver !== 'on')}><span>Battery saver</span><i class={`sw2${s.saver === 'on' ? ' on' : ''}`} aria-hidden="true" /></TapButton>
        <p class="rm-note rm-saver-note">{SAVER_LINE}</p>
        <button class="rm-grab" aria-label="Close" onClick={close}><i /></button>
      </div>
    </div>
  );
}

/** The swipe-down menu's camera section (addendum of 14 Dec, part 3, sketch A): only when a camera is connected, after
 *  the lights. The header says "Recording" while the camera reports it is, otherwise its recording mode; Record clip
 *  (Stop clip, filled red, while a clip is being kept) and Photo; and the camera's settings one tap further. */
function CameraSection({ settings }: { settings?: () => void }) {
  const u = hub.camera(), c = u?.camera;
  if (!c) return null;
  const clip = !!c.state.clip;
  const state = c.recording ? 'Recording' : c.choice('mode')?.name;
  return (
    <>
      <div class="rm-cap"><span>Camera</span>{state ? <span class={`rm-inuse${c.recording ? ' rec' : ''}`}>{c.recording ? <i class="rec-dot" aria-hidden="true" /> : null}{state}</span> : null}</div>
      <div class="rm-grid rm-cam">
        {c.offers('clip') ? <TapButton cls={`rm-btn cam-clip${clip ? ' stop' : ''}`} onTap={() => hub.cameraClip()}>{clip ? 'Stop clip' : 'Record clip'}</TapButton> : null}
        {c.offers('photo') ? <TapButton cls="rm-btn" onTap={() => hub.cameraPhoto()}>{c.state.photo ? 'Taking photo' : 'Photo'}</TapButton> : null}
      </div>
      {settings && c.shown().length ? <TapButton cls="rm-btn wide" onTap={settings}>Camera settings ›</TapButton> : null}
    </>
  );
}

/** Camera settings (addendum, part 4, sketch B): built like Each light, a list that may scroll. Only what the connected
 *  camera has; each shows the value the camera reports. On and off are switches; choices among several are buttons. */
export function CameraSettings({ back }: { back: () => void }) {
  const [, redraw] = useState(0);
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);
  const c = hub.camera()?.camera;
  const list = c?.shown() ?? [];
  let group: string | undefined;
  return (
    <div class="rm-page">
      <div class="rm-head"><button class="rm-back-btn" aria-label="Back" onClick={back}><svg width="34" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round" /></svg></button><b>Camera settings</b></div>
      <div class="rm-list cam-list">
        {c ? list.map((st) => {
          const head = st.group && st.group !== group ? <div class="rm-cap cam-group"><span>{st.group}</span></div> : null;
          group = st.group;
          if (st.kind === 'switch') {
            const on = c.isOn(st.key);
            return <>{head}<TapButton cls="rm-btn wide rm-saver cam-switch" checked={!!on} onTap={() => hub.cameraSet(st.key, on ? st.off! : st.on!)}><span>{st.name}</span><i class={`sw2${on ? ' on' : ''}`} aria-hidden="true" /></TapButton></>;
          }
          const now = c.state.values[st.key];
          return (
            <>{head}<div class="rm-light">
              <b>{st.name}</b>
              <div class="rm-modes" style={{ '--cols': st.choices.length === 4 ? 2 : Math.min(3, st.choices.length) }}>{st.choices.map((ch) => <TapButton cls={`rm-mode${now === ch.value ? ' on' : ''}`} onTap={() => hub.cameraSet(st.key, ch.value)}>{ch.name}</TapButton>)}</div>
            </div></>
          );
        }) : <p class="rm-note">No camera is connected.</p>}
      </div>
    </div>
  );
}

/** A light's extra options on its card (addendum, part 6): the brake light, and any other option a light offers. */
export function LightExtras({ id, big }: { id: string; big?: boolean }) {
  const brake = hub.brakes.get(id);
  if (!brake) return null;
  const choices: Array<['solid' | 'flashing' | 'off', string]> = [['solid', 'Solid'], ['flashing', 'Flashing'], ['off', 'Off']];
  return (
    <div class={`light-extra${big ? ' big' : ''}`}>
      <span class="le-name">Brake light</span>
      <div class="le-choices">{choices.map(([v, name]) => <TapButton cls={`${big ? 'rm-mode' : 'le-btn'}${brake === v ? ' on' : ''}`} onTap={() => hub.setBrake(id, v)}>{name}</TapButton>)}</div>
    </div>
  );
}

/** The battery saver's one plain line, the same in Settings and the pull-down. */
export const SAVER_LINE = 'Dims the screen when you are not touching it, and redraws the map less often.';

/** Mode buttons to a row: at most three, in even rows (four make two by two; five, three and two; six, three by two). */
const modeCols = (n: number) => (n <= 3 ? n : n === 4 ? 2 : 3);
/** Board 245: every connected light, each of its modes a button of its own. A list, so it may scroll. */
export function EachLight({ back, editSets }: { back: () => void; editSets: () => void }) {
  const lights = connectedLights();
  return (
    <div class="rm-page">
      <div class="rm-head"><button class="rm-back-btn" aria-label="Back" onClick={back}><svg width="34" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round" /></svg></button><b>Lights</b></div>
      <div class="rm-list">
        {lights.map((l) => { const now = hub.lights.get(l.id)?.mode; return (
          <div class="rm-light">
            <b>{l.title}</b>
            <div class="rm-modes" style={{ '--cols': modeCols(modesOf(l.id).length) }}>{modesOf(l.id).map((m) => <TapButton cls={`rm-mode${now === m.mode ? ' on' : ''}`} onTap={() => hub.setLight(l.id, m.mode)}>{m.name}</TapButton>)}</div>
            <LightExtras id={l.id} big />
          </div>
        ); })}
        {lights.length ? null : <p class="rm-note">No lights are connected.</p>}
      </div>
      <TapButton cls="rm-btn wide outline" onTap={editSets}>Edit light sets</TapButton>
    </div>
  );
}

// ── swipe up: the ride ─────────────────────────────────────────────────────

/** Boards 255 and 258. Lap and Pause come first only when their buttons are hidden from the ride pages. */
export function BottomMenu({ close, more, end, paused }: { close: () => void; more: () => void; end: () => void; paused: boolean }) {
  const run = hub.run, wk = run && hub.workoutNow && !hub.workoutNow.done ? hub.workoutNow : undefined, power = run?.basis === 'power';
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
