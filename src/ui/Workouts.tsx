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
import { BroughtLine, Chips, ListHead, SearchBox, SwipeRow, bringFiles } from './Lists';
import { RoutePick } from './RoutePick';
import { MapBlock } from './MapBlock';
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
/** Hours and minutes as a clock reads them: "1:16", "0:45". */
export const hmText = (secs: number) => { const m = Math.round(secs / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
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
export function Preview({ workout, basis: planned, plannedId, when, back, start }: { workout: Workout; basis: Basis; plannedId?: string; when?: string; back: () => void; start: () => void }) {
  // The steps start folded away: the shape above says most of it, and Ride stays in reach.
  const [stepsOpen, setStepsOpen] = useState(false);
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
        <button class="wk-steps-head" aria-expanded={stepsOpen} onClick={() => setStepsOpen(!stepsOpen)}><span>{rows.length} {rows.length === 1 ? 'step' : 'steps'}</span><span class="mute">{stepsOpen ? 'Hide' : 'Show'}</span><i class={`chev ${stepsOpen ? 'up' : 'down'}`} /></button>
        {stepsOpen && rows.map((s) => (
          <div class="wk-step-row"><i style={{ background: cols[Math.max(0, Math.min(6, s.zone - 1))] }} /><div class="grow"><div class="strong">{s.name}{s.reps ? ` × ${s.reps}` : ''}</div>{s.cadence ? <div class="mute">{s.cadence} rpm</div> : null}</div><div class="wk-step-nums"><b>{band(s)}</b><small>{lengthText(s.seconds)}{s.reps ? ' each' : ''}</small></div></div>
        ))}
      </div>
      {workout.purpose ? <div class="mute">{workout.purpose}</div> : null}
      <RoutePick workoutSeconds={total} />
      {both ? <div class="seg">{(['power', 'hr'] as Basis[]).map((b) => <button class={basis === b ? 'on' : ''} onClick={() => setBasis(b)}>{b === 'power' ? 'By power' : 'By heart rate'}</button>)}</div> : null}
      {basis === 'power' ? <div class="wk-intensity"><span>Intensity</span><span><button aria-label="1% easier" disabled={scale <= 0.9} onClick={() => nudge(-1)}>−</button><b>{Math.round(scale * 100)}%</b><button aria-label="1% harder" disabled={scale >= 1.1} onClick={() => nudge(1)}>+</button></span></div> : null}
      <button class="btn go big" onClick={() => { hub.useWorkout({ workout, basis, plannedId, scale }); start(); }}>Ride</button>

    </div>
  );
}

type WFilter = 'all' | 'calendar' | 'sent' | 'files';
interface Row { key: string; source: 'calendar' | 'sent' | 'file'; workout: Workout; basis: Basis; cap: string; plannedId?: string; when: string; date?: string; done?: boolean; added: number; fileId?: string; sentId?: string; ext?: string }

/** The day a calendar ride is for, in capitals for the row's line: "TODAY", "TOMORROW", "SAT 5 DEC". */
const dayCap = (date: string) => { const t = dayText(date); return t === 'Today' || t === 'Tomorrow' ? t : new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };

export function Workouts({ back, start, openId }: { back: () => void; start: () => void; openId?: string }) {
  useHub();
  const [open, setOpen] = useState<string | undefined>(openId ? `file:${openId}` : undefined);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<WFilter>('all');
  const coming = hub.shared?.coming ?? [], sent = hub.shared?.sent ?? [], chosen = hub.workout;
  useEffect(() => { if (hub.brought?.kind === 'workout' && hub.brought.id && !hub.brought.fault && hub.brought.opened) setOpen(`file:${hub.brought.id}`); }, [hub.brought?.at]);
  const rows: Row[] = [
    ...coming.map((c): Row => ({ key: `cal:${c.id}`, source: 'calendar', workout: c.workout, basis: c.basis, plannedId: c.id, cap: `${dayCap(c.date)} · Antogo calendar`, when: `planned for ${dayText(c.date).toLowerCase()} in Antogo`, date: c.date, done: c.status === 'completed', added: 0 })),
    ...sent.map((x): Row => ({ key: `sent:${x.id}`, source: 'sent', workout: x.workout, basis: x.basis, sentId: x.id, cap: `Sent from Antogo · ${sentText(x.at).replace(/^Sent /, '')}`, when: 'sent from Antogo', added: Date.parse(x.at) || 0 })),
    ...hub.fileWorkouts.map((f): Row => ({ key: `file:${f.id}`, source: 'file', workout: f.workout, basis: f.basis, fileId: f.id, ext: (/\.([a-z0-9]+)$/i.exec(f.fileName)?.[1] ?? '').toLowerCase(), cap: `From a file · .${(/\.([a-z0-9]+)$/i.exec(f.fileName)?.[1] ?? '').toLowerCase()}`, when: `from the file ${f.fileName}`, added: f.added })),
  ];
  const looked = rows.find((r) => r.key === open);
  if (looked) return <Preview workout={looked.workout} basis={looked.basis} plannedId={looked.plannedId} when={looked.when} back={() => setOpen(undefined)} start={start} />;
  const words = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => filter === 'all' || (filter === 'calendar' && r.source === 'calendar') || (filter === 'sent' && r.source === 'sent') || (filter === 'files' && r.source === 'file'))
    .filter((r) => !words || r.workout.name.toLowerCase().includes(words) || (r.workout.subtitle ?? '').toLowerCase().includes(words));
  const action = (r: Row) => r.source === 'file'
    ? { label: 'Delete', title: `Delete “${r.workout.name}”?`, text: 'The workout file is deleted from this phone. This cannot be undone.', yes: 'Delete it', act: () => void hub.deleteFileWorkout(r.fileId!) }
    : r.source === 'sent' ? { label: 'Take off the list', title: `Take “${r.workout.name}” off the list?`, text: 'It is taken off this list here and in Antogo, on all your devices. The workout itself stays in Antogo.', yes: 'Take it off', act: () => hub.takeOffSent(r.sentId!) }
    : undefined;
  return (
    <div class="screen scroll">
      <ListHead title="Workouts" back={back} add={(f) => void bringFiles(f)} />
      <SearchBox value={q} set={setQ} hint="Search workouts" />
      <Chips filters={[['all', 'All'], ['calendar', 'Calendar'], ['sent', 'Sent from Antogo'], ['files', 'Files']] as Array<[WFilter, string]>} filter={filter} setFilter={setFilter} />
      <BroughtLine kinds={['workout', 'unknown']} />
      {chosen ? <div class="chosen-line"><span><b>For the next ride:</b> {chosen.workout.name}</span><button onClick={() => hub.useWorkout(undefined)}>Ride free</button></div> : null}
      {rows.length === 0 ? <div class="card"><div class="strong">No workouts yet</div><div class="mute">{hub.settings.folder ? "Antogo has no bike rides on the calendar from today on, and none has been sent to Antogo Cockpit. Plan one there, or use “Send to Antogo Cockpit” on a workout, and it appears here." : 'Choose your Antogo folder in Settings and the rides on your Antogo calendar appear here by themselves.'} You can also add a workout file: .zwo, .erg, .mrc or .fit.</div></div> : null}
      {rows.length && !shown.length ? <div class="note">No workout fits{words ? ` “${q.trim()}”` : ''} with this filter.</div> : null}
      {shown.map((r) => {
        const secs = totalSeconds(buildTimeline(r.workout, hub.profile())), on = r.plannedId ? chosen?.plannedId === r.plannedId : !chosen?.plannedId && chosen?.workout.id === r.workout.id;
        return (
          <SwipeRow onTap={() => setOpen(r.key)} action={action(r)}>
            <div class={`row-card wk-row-card${r.done ? ' asleep' : ''}`}>
              <div class="wk-row-top"><b class="row-title">{r.workout.name}</b><b class="row-len">{hmText(secs)}</b></div>
              <WorkoutBars workout={r.workout} height={28} />
              <div class="wk-row-foot"><span class={`src ${r.source}`}>{on ? 'Chosen · ' : ''}{r.cap}{r.done ? ' · done' : ''}</span><span class="mute">by {r.basis === 'power' ? 'power' : 'heart rate'}</span></div>
            </div>
          </SwipeRow>
        );
      })}
      {rows.length ? <p class="hint center">Calendar workouts change in Antogo. A sent one is taken off the list in Antogo too. A file is deleted.</p> : null}
      {hub.settings.folder ? null : <FolderCard />}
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
      {/* With a route loaded, the map takes the lower half and leads the way; otherwise the rider's own fields. */}
      {hub.route ? <div class="wk-map"><MapBlock live={live} settings={settings} track={hub.track} route={hub.route} ahead={hub.ahead} slow={hub.saving} /></div>
        : <div class="wk-fields"><PageView page={fields} live={live} settings={settings} recent={hub.rec.recent} track={[]} onHold={(b) => onHoldField(fields.id, b)} /></div>}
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
