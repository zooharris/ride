/**
 * Workouts: what Antogo Cycling has planned for the coming days, to choose from before a ride; the Antogo folder card
 * used in Settings and setup; and the strip that shows the workout being followed while riding.
 */
import { useEffect, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { ZONE_COLOURS } from '../engine/zones';
import { buildTimeline, totalSeconds } from '../cycling/player/timeline';
import type { Workout } from '../cycling/engine/types';
import { hub, isNative } from '../hub';
import { Header } from './bits';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
const dayText = (date: string) => {
  const d = new Date(`${date}T12:00:00`), now = new Date(), days = Math.round((d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
};
export const lengthText = (secs: number) => { const m = Math.round(secs / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

/** The workout drawn as bars: each step as wide as it is long and as tall as it is hard, in its zone's colour. */
export function WorkoutBars({ workout, at, height = 56 }: { workout: Workout; at?: number; height?: number }) {
  const tl = buildTimeline(workout, hub.profile()), total = totalSeconds(tl) || 1;
  const cols = hub.settings.theme === 'day' ? ZONE_COLOURS.light : ZONE_COLOURS.dark;
  const top = Math.max(1.2, ...tl.map((s) => Math.min(1.6, s.high)));
  return (
    <svg class="wk-bars" viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" style={{ height: `${height}px` }} aria-hidden="true">
      {tl.map((s) => { const h = Math.max(4, (Math.min(1.6, s.step.allOut ? 1.5 : (s.low + s.high) / 2) / top) * (height - 2)); return <rect x={(s.start / total) * 300} y={height - h} width={Math.max(0.6, (s.seconds / total) * 300 - 0.6)} height={h} fill={cols[Math.max(0, Math.min(6, s.zone - 1))]} opacity={at != null && s.end <= at ? 0.35 : 1} />; })}
      {at != null ? <rect x={Math.min(299, (at / total) * 300)} y="0" width="2" height={height} fill="var(--ink)" /> : null}
    </svg>
  );
}

/** The Antogo folder: choosing it, what was read from it, and any fault said plainly. Used in Settings and in setup. */
export function FolderCard() {
  useHub();
  const s = hub.settings, sh = hub.shared, said = hub.folderSaid;
  if (!s.folder) return (
    <div class="card">
      <div class="strong">Use my settings from Antogo Cycling</div>
      <div class="mute">If you use Antogo Cycling with a folder that keeps your devices in step, choose that same folder here. Your FTP, zones, heart rates, weight and units then come from Cycling, and your planned rides appear here by themselves.</div>
      <button class="btn go" disabled={!isNative} onClick={() => void hub.chooseFolder()}>Choose the folder…</button>
      {said && !said.ok ? <div class="note warn">{said.text}</div> : null}
    </div>
  );
  return (
    <div class="card">
      <div class="cap"><span>Antogo folder</span><span>{hub.folderBusy ? 'Reading…' : sh ? `Read ${new Date(sh.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}</span></div>
      <div class="strong">{s.folder}</div>
      {said ? <div class={said.ok ? 'mute' : 'note warn'}>{said.text}</div> : null}
      {sh ? <div class="mute">{sh.coming.length ? `${sh.coming.length} planned ${sh.coming.length === 1 ? 'ride' : 'rides'} coming` : 'No bike rides planned from today on'}{s.deviceId ? ` · this phone is ${s.deviceId} in the folder` : ''}</div> : null}
      <div class="pair"><button class="btn" disabled={hub.folderBusy} onClick={() => void hub.readFolder()}>Read again</button><button class="btn" onClick={() => void hub.chooseFolder()}>Choose another</button></div>
      <button class="btn quiet" onClick={() => void hub.leaveFolder()}>Stop using the folder</button>
    </div>
  );
}

export function Workouts({ back }: { back: () => void }) {
  useHub();
  const coming = hub.shared?.coming ?? [], chosen = hub.workout;
  return (
    <div class="screen scroll">
      <Header title="Workouts" onBack={back} />
      {chosen ? <div class="card"><span class="in-use">For the next ride</span><b class="wk-name">{chosen.workout.name}</b><WorkoutBars workout={chosen.workout} /><button class="btn" onClick={() => hub.useWorkout(undefined)}>Ride free instead</button></div> : null}
      {hub.settings.folder ? null : <FolderCard />}
      {hub.settings.folder && !coming.length ? <div class="card"><div class="strong">Nothing planned</div><div class="mute">Antogo Cycling has no bike rides on the calendar from today on. Plan one there and it appears here.</div></div> : null}
      {coming.length ? <div class="cap pad"><span>From Antogo Cycling's calendar</span></div> : null}
      {coming.map((c) => {
        const secs = totalSeconds(buildTimeline(c.workout, hub.profile())), on = chosen?.plannedId === c.id;
        return (
          <div class={`card${c.status === 'completed' ? ' asleep' : ''}`}>
            <div class="cap"><span>{dayText(c.date)}</span><span>{lengthText(secs)} · by {c.basis === 'power' ? 'power' : 'heart rate'}{c.status === 'completed' ? ' · done' : ''}</span></div>
            <b class="wk-name">{c.workout.name}</b>
            {c.workout.subtitle ? <div class="mute">{c.workout.subtitle}</div> : null}
            <WorkoutBars workout={c.workout} />
            <button class={on ? 'btn' : 'btn go'} onClick={() => { hub.useWorkout(on ? undefined : { workout: c.workout, basis: c.basis, plannedId: c.id }); if (!on) back(); }}>{on ? 'Chosen · tap to ride free instead' : 'Ride this workout'}</button>
          </div>
        );
      })}
      <p class="hint">Workouts come from Antogo Cycling's calendar through your Antogo folder. Workouts sent to Ride without a date, and workout files, are still to come.</p>
    </div>
  );
}

/** While riding: the step, its target against what the rider is doing, the time left, and what comes next. */
export function WorkoutStrip() {
  const n = hub.workoutNow, run = hub.run;
  if (!n || !run) return null;
  const power = run.basis === 'power', reading = power ? hub.live.p3 : hub.live.hr, unit = power ? 'W' : 'bpm';
  if (n.done) return <div class="wk-strip done"><b>Workout complete</b><span>{n.name} · ride on, or end the ride</span></div>;
  // Where the reading sits on a scale that runs from well under the band to well over it.
  const lo = n.band.low, hi = n.band.high || 1, span = Math.max(hi - lo, hi * 0.1), from = lo - span, to = hi + span;
  const pos = reading == null ? undefined : Math.max(0, Math.min(1, (reading - from) / (to - from)));
  return (
    <div class={`wk-strip ${n.against ?? 'none'}`} role="status">
      <div class="wk-row"><span class="wk-step">{n.step.name}{n.step.setNote ? ` · ${n.step.setNote}` : ''}</span><b class="wk-left">{clockText(n.left)}</b></div>
      <div class="wk-row"><span class="wk-target">{n.band.text}{run.scale !== 1 ? ` (${run.scale > 1 ? '+' : '−'}${Math.round(Math.abs(run.scale - 1) * 100)}%)` : ''}</span><span class="wk-now">{n.band.high <= 0 ? '' : n.against === 'in' ? 'On target' : n.against === 'under' ? 'Below' : n.against === 'over' ? 'Above' : ''}{reading != null ? ` · ${Math.round(reading)} ${unit}` : ''}</span></div>
      {n.band.high > 0 ? <div class="wk-gauge"><i class="band" style={{ left: `${((lo - from) / (to - from)) * 100}%`, width: `${((hi - lo) / (to - from)) * 100}%` }} />{pos != null ? <i class="mark" style={{ left: `${pos * 100}%` }} /> : null}</div> : null}
      <div class="wk-next">{n.next ? `Next: ${n.next.step.name} · ${n.next.band.text} · ${lengthText(n.next.step.seconds)}` : 'Last step'}</div>
    </div>
  );
}
