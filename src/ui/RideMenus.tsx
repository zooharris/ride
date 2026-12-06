/**
 * The ride screen's controls after the 5 Dec brief (sections 3 to 5):
 *  - Lap and Pause beside the page dots, each acting only on a clean tap; End needs a still hold of 1.5 seconds;
 *  - the strips under the top line: a car behind (the countdown and fuse), paused, a lap marked (with Undo);
 *  - swipe down: brightness, the light sets, Each light, Sound and Lock (board 244), and Each light itself (board 245);
 *  - swipe up: during a workout Easier, Skip step and Harder; End ride and More (boards 255 and 258); More (board 188).
 */
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { avgPower } from '../engine/recorder';
import { fuseShare } from '../engine/radarMoments';
import { THRESHOLDS } from '../engine/thresholds';
import { PRACTICE_LIGHT_NAMES, hub, isNative } from '../hub';
import { suggestMode } from '../settings';
import { LIGHT_BASICS, type LightMode } from '../sources/radar';

/** A button that acts only on a clean tap: a finger that moves more than a few points is a swipe, never a press. */
export function TapButton({ cls, label, onTap, children }: { cls: string; label?: string; onTap: () => void; children: ComponentChildren }) {
  const from = useRef<[number, number] | undefined>();
  return (
    <button class={cls} aria-label={label}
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
  const m = hub.moment.moment, cars = hub.vehicles, first = cars[0], imperial = hub.settings.units === 'imperial';
  if (m === 'clear') return <div class="car-band clear" role="status"><b>Clear behind</b><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5" /></svg></div>;
  if (m !== 'spotted' && m !== 'closing' && m !== 'passing') return null;
  const passing = m === 'passing' || !first;
  const secs = first?.eta != null ? Math.max(1, Math.round(first.eta)) : undefined;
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
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS; };
/** Every connected light off: the rider's "off" set if there is one, otherwise each light's own Off. */
function allOff(): void {
  const set = hub.settings.lightSets.find((s) => s.icon === 'off');
  if (set) { hub.useLightSet(set.id); return; }
  for (const s of connectedLights()) { const off = modesOf(s.id).find((m) => /^off$/i.test(m.name)) ?? { mode: suggestMode('off', modesOf(s.id)) ?? 0 }; hub.setLight(s.id, off.mode); }
}

/** Board 244. */
export function TopMenu({ close, eachLight, lock }: { close: () => void; eachLight: () => void; lock: () => void }) {
  const s = hub.settings, lights = connectedLights();
  const offSet = s.lightSets.find((x) => x.icon === 'off');
  const sets = s.lightSets.filter((x) => x !== offSet).slice(0, 3);
  const inUse = s.lightSet ? s.lightSets.find((x) => x.id === s.lightSet) : undefined;
  return (
    <div class="rm-back top" onClick={close}>
      <div class="rm-sheet top" onClick={(e) => e.stopPropagation()}>
        <label class="rm-bright"><span class="sun small" aria-hidden="true" />
          <input type="range" min="0.05" max="1" step="0.01" aria-label="Screen brightness" value={s.brightness ?? 0.6} onInput={(e) => hub.update({ brightness: Number((e.target as HTMLInputElement).value) })} />
        </label>
        {!isNative ? <p class="rm-note">Brightness changes the iPhone's screen; a browser cannot show it.</p> : null}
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
        <div class="rm-grid">
          <TapButton cls={`rm-btn tall${s.soundOff ? '' : ' lit'}`} onTap={() => hub.update({ soundOff: !s.soundOff })}><b>Sound</b><small>{s.soundOff ? 'off' : 'on'}</small></TapButton>
          <TapButton cls="rm-btn tall" onTap={() => { close(); lock(); }}><b>Lock</b><small>screen</small></TapButton>
        </div>
        <button class="rm-grab" aria-label="Close" onClick={close}><i /></button>
      </div>
    </div>
  );
}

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
