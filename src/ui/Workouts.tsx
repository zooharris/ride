/**
 * Workouts: what Antogo has planned for the coming days, and the workouts sent to Cockpit with no date, to choose from
 * before a ride; the Antogo folder card
 * used in Settings and setup; and the strip that shows the workout being followed while riding.
 */
import { useEffect, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { ZONE_COLOURS } from '../engine/zones';
import { buildTimeline, totalSeconds } from '../cycling/player/timeline';
import type { Basis, Workout } from '../cycling/engine/types';
import { targetBand, type TimelineStep } from '../cycling/player/timeline';
import { workoutStats } from '../cycling/engine/workout';
import type { Live } from '../engine/recorder';
import type { Band, WorkoutNow } from '../engine/workoutRun';
import { hub, isNative } from '../hub';
import type { Settings } from '../settings';
import { Header, holdHandlers } from './bits';
import { PageView } from './PageView';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
const dayText = (date: string) => {
  const d = new Date(`${date}T12:00:00`), now = new Date(), days = Math.round((d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
};
/** When a workout was sent, in the rider's own day: "Sent today", "Sent yesterday", "Sent Mon, Dec 1". */
const sentText = (at: string) => {
  const d = new Date(at), now = new Date(), start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 864e5);
  return days <= 0 ? 'Sent today' : days === 1 ? 'Sent yesterday' : `Sent ${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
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
      <div class="strong">Use my settings from Antogo</div>
      <div class="mute">If you use the Antogo app with a folder that keeps your devices in step, choose that same folder here. Your FTP, zones, heart rates, weight and units then come from Antogo, and your planned rides appear here by themselves.</div>
      <button class="btn go" disabled={!isNative} onClick={() => void hub.chooseFolder()}>Choose the folder…</button>
      {said && !said.ok ? <div class="note warn">{said.text}</div> : null}
    </div>
  );
  return (
    <div class="card">
      <div class="cap"><span>Antogo folder</span><span>{hub.folderBusy ? 'Reading…' : sh ? `Read ${new Date(sh.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}</span></div>
      <div class="strong">{s.folder}</div>
      {said ? <div class={said.ok ? 'mute' : 'note warn'}>{said.text}</div> : null}
      {sh ? <div class="mute">{sh.coming.length ? `${sh.coming.length} planned ${sh.coming.length === 1 ? 'ride' : 'rides'} coming` : 'No bike rides planned from today on'}{sh.sent?.length ? ` · ${sh.sent.length} sent to Cockpit` : ''}</div> : null}
      <label class="field"><span>This phone's name in Antogo</span><input type="text" maxLength={40} value={hub.deviceName()} onChange={(ev) => hub.setDeviceName((ev.target as HTMLInputElement).value)} /><small>How the Antogo app lists this phone among your devices.{s.deviceId ? ` In the folder it is ${s.deviceId}.` : ''}</small></label>
      {hub.ridesSaid ? <div class={hub.ridesSaid.ok ? 'mute' : 'note warn'}>{hub.ridesSaid.text}</div> : null}
      {hub.removalsAsked ? <div class="note warn"><div><b>{hub.removalsAsked.rides.length} rides recorded on this phone were deleted in Antogo.</b> Delete them here too?</div>
        <div class="pair"><button class="btn danger-fill" onClick={() => void hub.answerRemovals(true)}>Delete them here</button><button class="btn" onClick={() => void hub.answerRemovals(false)}>Keep them here</button></div></div> : null}
      <div class="pair"><button class="btn" disabled={hub.folderBusy} onClick={() => void hub.readFolder()}>Read again</button><button class="btn" onClick={() => void hub.chooseFolder()}>Choose another</button></div>
      <button class="btn quiet" onClick={() => void hub.leaveFolder()}>Stop using the folder</button>
    </div>
  );
}

/** A workout looked over before riding it: its shape, its totals, every step with its target and length, and the choices. */
function Preview({ workout, basis: planned, plannedId, when, back, start }: { workout: Workout; basis: Basis; plannedId?: string; when?: string; back: () => void; start: () => void }) {
  const both = workout.bases.includes('power') && workout.bases.includes('hr');
  const [basis, setBasis] = useState<Basis>(planned);
  const [scale, setScale] = useState(1);
  const profile = hub.profile(), tl = buildTimeline(workout, profile), total = totalSeconds(tl), stats = workoutStats(workout.blocks);
  const hard = tl.filter((s) => s.work).reduce((n, s) => n + s.seconds, 0);
  const cols = hub.settings.theme === 'day' ? ZONE_COLOURS.light : ZONE_COLOURS.dark;
  const band = (s: TimelineStep) => targetBand(s, basis, profile, basis === 'power' ? scale : 1).text;
  // A repeated set is listed once, with how many times it comes round.
  const rows = tl.filter((s) => !s.rep || s.rep === 1);
  const nudge = (by: number) => setScale(Math.round(Math.min(1.1, Math.max(0.9, scale + by * 0.01)) * 100) / 100);
  return (
    <div class="screen scroll">
      <Header title="Workout" onBack={back} />
      <div><b class="wk-title">{workout.name}</b><div class="mute">{[workout.subtitle, when].filter(Boolean).join(' · ')}</div></div>
      <div class="card"><WorkoutBars workout={workout} height={92} /><div class="wk-scale"><span>0</span><span>{lengthText(total / 2)}</span><span>{lengthText(total)}</span></div></div>
      <div class="wk-facts"><div><b>{lengthText(total)}</b><small>riding time</small></div>{hard ? <div><b>{lengthText(hard)}</b><small>of hard work</small></div> : null}<div><b>{stats.tss}</b><small>load</small></div></div>
      <div class="card wk-steps">
        {rows.map((s) => (
          <div class="wk-step-row"><i style={{ background: cols[Math.max(0, Math.min(6, s.zone - 1))] }} /><div class="grow"><div class="strong">{s.name}{s.reps ? ` × ${s.reps}` : ''}</div>{s.cadence ? <div class="mute">{s.cadence} rpm</div> : null}</div><div class="wk-step-nums"><b>{band(s)}</b><small>{lengthText(s.seconds)}{s.reps ? ' each' : ''}</small></div></div>
        ))}
      </div>
      {workout.purpose ? <div class="mute">{workout.purpose}</div> : null}
      {both ? <div class="seg">{(['power', 'hr'] as Basis[]).map((b) => <button class={basis === b ? 'on' : ''} onClick={() => setBasis(b)}>{b === 'power' ? 'By power' : 'By heart rate'}</button>)}</div> : null}
      {basis === 'power' ? <div class="wk-intensity"><span>Intensity</span><span><button aria-label="1% easier" disabled={scale <= 0.9} onClick={() => nudge(-1)}>−</button><b>{Math.round(scale * 100)}%</b><button aria-label="1% harder" disabled={scale >= 1.1} onClick={() => nudge(1)}>+</button></span></div> : null}
      <button class="btn go big" onClick={() => { hub.useWorkout({ workout, basis, plannedId, scale }); hub.startRide(false); start(); }}>Start ride with this workout</button>
      <button class="btn quiet" onClick={() => { hub.useWorkout({ workout, basis, plannedId, scale }); back(); }}>Choose it, and start later</button>
    </div>
  );
}

export function Workouts({ back, start }: { back: () => void; start: () => void }) {
  useHub();
  const [open, setOpen] = useState<string | undefined>();
  const coming = hub.shared?.coming ?? [], sent = hub.shared?.sent ?? [], chosen = hub.workout;
  const looked = coming.find((c) => c.id === open), lookedSent = open?.startsWith('sent:') ? sent.find((x) => `sent:${x.id}` === open) : undefined;
  if (looked) return <Preview workout={looked.workout} basis={looked.basis} plannedId={looked.id} when={`planned for ${dayText(looked.date).toLowerCase()} in Antogo`} back={() => setOpen(undefined)} start={start} />;
  if (lookedSent) return <Preview workout={lookedSent.workout} basis={lookedSent.basis} when="sent from Antogo" back={() => setOpen(undefined)} start={start} />;
  return (
    <div class="screen scroll">
      <Header title="Workouts" onBack={back} />
      {chosen ? <div class="card"><span class="in-use">For the next ride</span><b class="wk-name">{chosen.workout.name}</b><WorkoutBars workout={chosen.workout} /><button class="btn" onClick={() => hub.useWorkout(undefined)}>Ride free instead</button></div> : null}
      {hub.settings.folder ? null : <FolderCard />}
      {hub.settings.folder && !coming.length && !sent.length ? <div class="card"><div class="strong">Nothing planned</div><div class="mute">Antogo has no bike rides on the calendar from today on. Plan one there and it appears here.</div></div> : null}
      {coming.length ? <div class="cap pad"><span>From Antogo's calendar</span></div> : null}
      {coming.map((c) => {
        const secs = totalSeconds(buildTimeline(c.workout, hub.profile())), on = chosen?.plannedId === c.id;
        return (
          <div class={`card${c.status === 'completed' ? ' asleep' : ''}`}>
            <div class="cap"><span>{dayText(c.date)}</span><span>{lengthText(secs)} · by {c.basis === 'power' ? 'power' : 'heart rate'}{c.status === 'completed' ? ' · done' : ''}</span></div>
            <b class="wk-name">{c.workout.name}</b>
            {c.workout.subtitle ? <div class="mute">{c.workout.subtitle}</div> : null}
            <WorkoutBars workout={c.workout} />
            <button class={on ? 'btn' : 'btn go'} onClick={() => setOpen(c.id)}>{on ? 'Chosen · look it over' : 'Look it over'}</button>
          </div>
        );
      })}
      {sent.length ? <div class="cap pad"><span>Sent from Antogo</span></div> : null}
      {sent.map((x) => {
        const secs = totalSeconds(buildTimeline(x.workout, hub.profile())), on = !chosen?.plannedId && chosen?.workout.id === x.id;
        return (
          <div class="card">
            <div class="cap"><span>{sentText(x.at)}</span><span>{lengthText(secs)}</span></div>
            <b class="wk-name">{x.workout.name}</b>
            {x.workout.subtitle ? <div class="mute">{x.workout.subtitle}</div> : null}
            <WorkoutBars workout={x.workout} />
            <div class="pair"><button class={on ? 'btn' : 'btn go'} onClick={() => setOpen(`sent:${x.id}`)}>{on ? 'Chosen · look it over' : 'Look it over'}</button><button class="btn quiet" onClick={() => hub.takeOffSent(x.id)}>Take it off the list</button></div>
          </div>
        );
      })}
      <p class="hint">Workouts come from Antogo's calendar, and from "Send to Antogo Cockpit" on a workout in the Antogo app, through your Antogo folder. Taking one off the list here takes it off in Antogo too. Workout files are still to come.</p>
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
    <div class={`wk-strip ${n.held ? 'held' : n.standing ?? 'none'}`} role="status">
      <div class="wk-row"><span class="wk-step">{n.step.name}{n.step.setNote ? ` · ${n.step.setNote}` : ''}</span><b class="wk-left">{clockText(n.left)}</b></div>
      <div class="wk-row"><span class="wk-target">{n.band.text}{run.scale !== 1 ? ` (${run.scale > 1 ? '+' : '−'}${Math.round(Math.abs(run.scale - 1) * 100)}%)` : ''}</span><span class="wk-now">{n.held ? 'Held' : n.band.high <= 0 ? '' : n.against === 'in' ? 'On target' : n.against === 'under' ? 'Below' : n.against === 'over' ? 'Above' : ''}{reading != null ? ` · ${Math.round(reading)} ${unit}` : ''}</span></div>
      {n.band.high > 0 ? <div class="wk-gauge"><i class="band" style={{ left: `${((lo - from) / (to - from)) * 100}%`, width: `${((hi - lo) / (to - from)) * 100}%` }} />{pos != null ? <i class="mark" style={{ left: `${pos * 100}%` }} /> : null}</div> : null}
      <div class="wk-next">{n.next ? `Next: ${n.next.step.name} · ${n.next.band.text} · ${lengthText(n.next.step.seconds)}` : 'Last step'}</div>
    </div>
  );
}

// ── the workout page, while riding ─────────────────────────────────────────

const WORD = { on: 'On target', edge: 'On target, near the edge', off: '' } as const;
/** The target as a band on a scale, and a marker for the reading: a straight bar, or a dial. Press and hold to change which. */
function Gauge({ band, reading, look }: { band: Band; reading?: number; look: 'bar' | 'dial' }) {
  const span = Math.max(band.high - band.low, band.high * 0.08), from = Math.max(0, band.low - span * 2.2), to = band.high + span * 2.2;
  const share = (v: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));
  if (look === 'dial') {
    const pt = (f: number, r: number) => { const a = Math.PI * (1 - f); return `${100 + r * Math.cos(a)} ${96 - r * Math.sin(a)}`; };
    return (
      <svg class="wk-dial" viewBox="0 0 200 104" aria-hidden="true">
        <path d={`M${pt(0, 84)} A84 84 0 0 1 ${pt(1, 84)}`} class="track" />
        <path d={`M${pt(share(band.low), 84)} A84 84 0 0 1 ${pt(share(band.high), 84)}`} class="band" />
        {reading != null ? <path d={`M${pt(share(reading), 74)} L${pt(share(reading), 98)}`} class="needle" /> : null}
        <text x={Number(pt(share(band.low), 66).split(' ')[0]) - 4} y={pt(share(band.low), 66).split(' ')[1]} text-anchor="end">{band.low || ''}</text>
        <text x={Number(pt(share(band.high), 66).split(' ')[0]) + 4} y={pt(share(band.high), 66).split(' ')[1]} text-anchor="start">{band.high}</text>
      </svg>
    );
  }
  return (
    <div class="wk-bar">
      <i class="track" /><i class="band" style={{ left: `${share(band.low) * 100}%`, width: `${(share(band.high) - share(band.low)) * 100}%` }} />
      {reading != null ? <i class="needle" style={{ left: `${share(reading) * 100}%` }} /> : null}
      <span style={{ left: `${share(band.low) * 100}%` }}>{band.low || ''}</span><span style={{ left: `${share(band.high) * 100}%` }}>{band.high}</span>
    </div>
  );
}

/**
 * The workout page: the step and its time left, the reading against the target with the page itself going green,
 * yellow or red, what comes next, the whole workout with a marker, and six fields of the rider's choosing.
 */
export function WorkoutPage({ live, settings, n, onHoldField, endRide }: { live: Live; settings: Settings; n: WorkoutNow; onHoldField: (page: string, block: string) => void; endRide: () => void }) {
  const run = hub.run!;
  const [pick, setPick] = useState(false);
  const power = run.basis === 'power', reading = power ? live.p3 : live.hr, unit = power ? 'W' : 'bpm';
  const fields = hub.workoutFields();
  if (n.done) {
    const sets = run.results().filter((r) => r.work && r.secs > 5), all = sets.reduce((a, r) => a + r.secs, 0);
    const on = all ? sets.reduce((a, r) => a + r.onTarget * r.secs, 0) / all : 0, avg = sets.filter((r) => r.average != null);
    return (
      <div class="wk-page done">
        <div class="cap"><span>Workout complete</span></div>
        <b class="wk-title">{n.name}</b>
        <div class="wk-facts">{sets.length ? <div><b>{Math.round(on * 100)}%</b><small>of hard time on target</small></div> : null}<div><b>{sets.length}</b><small>hard {sets.length === 1 ? 'step' : 'steps'} ridden</small></div>{avg.length ? <div><b>{Math.round(avg.reduce((a, r) => a + r.average!, 0) / avg.length)}</b><small>{unit}, their average</small></div> : null}</div>
        <div class="card"><WorkoutBars workout={run.workout} /></div>
        <div class="card wk-steps scrolls">
          {sets.map((r) => <div class="wk-step-row"><div class="grow"><div class="strong">{r.name}{r.setNote ? ` · ${r.setNote}` : ''}</div><div class="mute">target {r.band.text}</div></div><div class="wk-step-nums"><b>{r.average != null ? `${Math.round(r.average)} ${unit}` : '–'}</b><small class={r.onTarget >= 0.9 ? 'good' : r.onTarget >= 0.75 ? 'fair' : 'poor'}>{Math.round(r.onTarget * 100)}% on target</small></div></div>)}
          {sets.length ? null : <div class="mute">No hard steps were ridden.</div>}
        </div>
        <div class="grow" />
        <div class="pair"><button class="btn big" onClick={() => hub.workoutDrop()}>Keep riding</button><button class="btn go big" onClick={endRide}>End the ride…</button></div>
      </div>
    );
  }
  const state = n.held ? 'held' : n.standing ?? 'none';
  const soon = !n.held && n.left <= 5 && n.next;
  return (
    <div class={`wk-page ${state}`}>
      {soon ? <div class="wk-soon"><span>In {Math.ceil(n.left)} s · {n.next!.step.name} · {n.next!.band.text}</span><b>{clockText(n.left)}</b></div> : null}
      <div class="wk-main">
        <div class="wk-row"><div><div class="wk-step">{n.step.name}</div><div class="mute">{n.held ? 'Held · the ride is still recording' : n.step.setNote ?? `Step ${n.step.index + 1} of ${run.timeline.length}`}</div></div><div class="wk-leftbox"><b>{clockText(n.left)}</b><small>left in step</small></div></div>
        <div class="wk-progress"><i style={{ width: `${(n.into / Math.max(1, n.step.seconds)) * 100}%` }} /></div>
        <div class="wk-row end">
          <div><div class="cap"><span>{power ? 'Power · 3 s' : 'Heart rate'}</span></div><b class="wk-reading">{reading != null ? Math.round(reading) : '–'}</b></div>
          <div class="wk-side"><span class="wk-word">{n.held ? 'Waiting for you' : n.standing === 'off' ? (n.against === 'under' ? 'Below · push' : 'Above · ease') : n.standing ? WORD[n.standing] : n.band.high > 0 ? '' : 'All out'}</span><b class="wk-target">{n.band.text}{run.scale !== 1 ? <small> {run.scale > 1 ? '+' : '−'}{Math.round(Math.abs(run.scale - 1) * 100)}%</small> : null}</b></div>
        </div>
        {n.band.high > 0 && !n.held ? <div {...holdHandlers(() => setPick(true))}><Gauge band={n.band} reading={reading} look={settings.workoutGauge} /></div> : null}
        {n.held ? <button class="btn go big" onClick={() => hub.workoutHold()}>Start the step now</button> : null}
        {n.held && n.band.low > 0 ? <div class="mute center">or it starts by itself when you hold {n.band.low} {unit} for 3 seconds</div> : null}
      </div>
      <div class="wk-nextrow"><span class="cap"><span>Next</span></span><b>{n.next ? `${n.next.step.name} · ${n.next.band.text} · ${lengthText(n.next.step.seconds)}` : 'Last step'}</b></div>
      <div class="card slim"><WorkoutBars workout={run.workout} at={n.at} height={46} /></div>
      <div class="wk-fields"><PageView page={fields} live={live} settings={settings} recent={hub.rec.recent} track={[]} onHold={(b) => onHoldField(fields.id, b)} /></div>
      <div class="wk-acts"><button onClick={() => hub.workoutHold()}>{n.held ? 'Start step' : 'Hold step'}</button><button onClick={() => hub.workoutAgain()}>Step again</button><button onClick={() => hub.workoutSkip()}>Skip</button></div>
      {pick ? (
        <div class="sheet-back" onClick={() => setPick(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <div class="grab" /><div class="ch-head"><div class="cap"><span>How the target is shown</span></div></div>
          <div class="choice">{(['bar', 'dial'] as const).map((g) => <button class={settings.workoutGauge === g ? 'on' : ''} onClick={() => { hub.update({ workoutGauge: g }); setPick(false); }}><b>{g === 'bar' ? 'Bar' : 'Dial'}</b><small>{g === 'bar' ? 'The target as a band on a straight scale' : 'The target as an arc, with a needle'}</small></button>)}</div>
        </div></div>
      ) : null}
    </div>
  );
}
