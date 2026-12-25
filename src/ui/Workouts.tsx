/**
 * Workouts: what Antogo has planned for the coming days, and the workouts sent to Cockpit with no date, to choose from
 * before a ride; the Antogo folder card
 * used in Settings and setup; and the strip that shows the workout being followed while riding.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { zoneColoursFor } from '../engine/zones';
import { comingWords, totalSeconds } from '../cycling/player/timeline';
import { sameStepsOnRoad } from '../cycling/engine/ranges';
import { roadRide, roadSteps, targetProfile } from '../engine/road';
import type { Basis, Workout } from '../cycling/engine/types';
import type { TimelineStep } from '../cycling/player/timeline';
import { workoutStats } from '../cycling/engine/workout';
import type { Live } from '../engine/recorder';
import { metricsOf } from '../engine/figures';
import { bandFor, basisWords } from '../engine/unknown';
import type { WorkoutNow } from '../engine/workoutRun';
import { hub, isNative } from '../hub';
import type { Settings } from '../settings';
import { Header } from './bits';
import { BroughtLine, Chips, ListHead, SearchBox, SwipeRow, addedWords, bringFiles } from './Lists';
import { RoutePick } from './RoutePick';
import { PageView } from './PageView';
import { StepList, stepEntries, stepLength } from './stepList';
import { FIELDS_ROWS_PX, NEXT_ROOM_PX, ONE_ROW_PX, PIC_ROOM_PX } from './layout';
import { THRESHOLDS } from '../engine/thresholds';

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
/** Such words after others on a line: "today", "sent yesterday"; a day of the week or a month keeps its capital. */
export const midLine = (t: string) => t.replace(/^(Today|Tomorrow|Sent)\b/, (w) => w.toLowerCase());
/** Hours and minutes as a clock reads them: "1:16", "0:45". */
export const hmText = (secs: number) => { const m = Math.round(secs / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
export const lengthText = (secs: number) => { const m = Math.round(secs / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

/** The workout drawn as bars: each step as wide as it is long and as tall as it is hard, in its zone's colour. */
/** On the ride's workout page the picture is in three blues, not zone colors: done, now, to come (board 225). */
const RIDE_BARS = { done: 'var(--wb-done, #5f86d6)', now: 'var(--wb-now, #19C6E8)', next: 'var(--wb-next, #33559e)' };
export function WorkoutBars({ workout, at, height = 56, ride }: { workout: Workout; at?: number; height?: number; ride?: boolean }) {
  const tl = roadSteps(workout, hub.profile()), total = totalSeconds(tl) || 1;
  const cols = zoneColoursFor(hub.settings.theme);
  const top = Math.max(1.2, ...tl.map((s) => Math.min(1.6, s.high)));
  return (
    <svg class="wk-bars" viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" style={{ height: `${height}px` }} aria-hidden="true">
      {tl.map((s) => { const h = Math.max(4, (Math.min(1.6, s.step.allOut ? 1.5 : s.mid) / top) * (height - 2)); return <rect x={(s.start / total) * 300} y={height - h} width={Math.max(0.6, (s.seconds / total) * 300 - 0.6)} height={h} fill={ride && at != null ? (s.end <= at ? RIDE_BARS.done : s.start <= at ? RIDE_BARS.now : RIDE_BARS.next) : cols[Math.max(0, Math.min(6, s.zone - 1))]} opacity={!ride && at != null && s.end <= at ? 0.35 : 1} rx={ride ? 3 : 0} />; })}
      {at != null && !ride ? <rect x={Math.min(299, (at / total) * 300)} y="0" width="2" height={height} fill="var(--ink)" /> : null}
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
      <div class="mute">If you use the Antogo app, connect Cockpit to your Antogo folder, which is a folder you choose in your own cloud storage, such as iCloud Drive or Dropbox. Choose the same folder here that you chose in the Antogo app. Your FTP, zones, heart rates, weight and units then come from Antogo, and your planned rides appear in Cockpit by themselves.</div>
      <button class="btn go" disabled={!isNative} onClick={() => void hub.chooseFolder()}>Choose your Antogo folder…</button>
      {said && !said.ok ? <div class="note warn">{said.text}</div> : null}
    </div>
  );
  return (
    <div class="card">
      <div class="cap"><span>Your Antogo folder</span><span>{hub.folderBusy ? 'Reading…' : sh ? `Read ${new Date(sh.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}</span></div>
      <div class="strong">{s.folder}</div>
      {said ? <div class={said.ok ? 'mute' : 'note warn'}>{said.text}</div> : null}
      {sh ? <div class="mute">{sh.coming.length ? `${sh.coming.length} planned ${sh.coming.length === 1 ? 'ride' : 'rides'} coming` : 'No bike rides planned from today on'}{sh.sent?.length ? ` · ${sh.sent.length} sent to this phone` : ''}</div> : null}
      <label class="field"><span>This phone's name in Antogo</span><input type="text" maxLength={40} value={hub.deviceName()} onChange={(ev) => hub.setDeviceName((ev.target as HTMLInputElement).value)} /><small>The Antogo app lists this phone by this name.{s.deviceId ? ` Its file in your Antogo folder is ${s.deviceId}.` : ''}</small></label>
      {hub.ridesSaid ? <div class={hub.ridesSaid.ok ? 'mute' : 'note warn'}>{hub.ridesSaid.text}</div> : null}
      {hub.removalsAsked ? <div class="note warn"><div><b>{hub.removalsAsked.rides.length} rides recorded on this phone were deleted in Antogo.</b> Delete them here too?</div>
        <div class="pair"><button class="btn danger-fill" onClick={() => void hub.answerRemovals(true)}>Delete them here</button><button class="btn" onClick={() => void hub.answerRemovals(false)}>Keep them here</button></div></div> : null}
      <div class="pair"><button class="btn" disabled={hub.folderBusy} onClick={() => void hub.readFolder()}>Read again</button><button class="btn" onClick={() => void hub.chooseFolder()}>Choose another</button></div>
      <button class="btn quiet" onClick={() => void hub.leaveFolder()}>Stop using your Antogo folder</button>
    </div>
  );
}

/** A workout looked over before riding it: its shape, its totals, every step with its target and length, and the choices. */
export function Preview({ workout: chosen, basis: planned, plannedId, when, brief, back, start }: { workout: Workout; basis: Basis; plannedId?: string; when?: string; /** A suggestion: its reason stays one line, as on its card. */ brief?: boolean; back: () => void; start: () => void }) {
  // The steps start folded away: the shape above says most of it, and Ride stays in reach.
  const [stepsOpen, setStepsOpen] = useState(false);
  // Shown as it will be ridden: the road version. What is chosen for the ride is the workout as it came.
  const workout = roadRide(chosen, hub.profile());
  const both = workout.bases.includes('power') && workout.bases.includes('hr');
  const [basis, setBasis] = useState<Basis>(planned);
  const [scale, setScale] = useState(1);
  const profile = hub.profile(), tl = roadSteps(workout, profile), total = totalSeconds(tl), stats = workoutStats(workout.blocks, metricsOf(hub.settings));
  const hard = tl.filter((s) => s.work).reduce((n, s) => n + s.seconds, 0);
  const cols = zoneColoursFor(hub.settings.theme);
  const band = (s: TimelineStep) => bandFor(s, basis, targetProfile(workout, profile), scale).text;
  // Steps are listed the way the workout is built (board 262): each repeated set under its own heading.
  const entries = stepEntries(workout, tl);
  const colour = (s: TimelineStep) => cols[Math.max(0, Math.min(6, s.zone - 1))];
  const nudge = (by: number) => setScale(Math.round(Math.min(1.1, Math.max(0.9, scale + by * 0.01)) * 100) / 100);
  return (
    <div class="screen scroll">
      <Header title="Workout" onBack={back} />
      <div><b class="wk-title">{workout.name}</b><div class="mute">{[workout.subtitle, when].filter(Boolean).join(' · ')}</div></div>
      <div class="card"><WorkoutBars workout={workout} height={92} /><div class="wk-scale"><span>0</span><span>{lengthText(total / 2)}</span><span>{lengthText(total)}</span></div></div>
      <div class="wk-facts"><div><b>{lengthText(total)}</b><small>riding time</small></div>{hard ? <div><b>{lengthText(hard)}</b><small>of hard work</small></div> : null}<div><b>{stats.tss}</b><small>{metricsOf(hub.settings) === 'effective' ? 'Effective Load' : 'Training load'}</small></div></div>
      <div class="card wk-steps">
        <button class="wk-steps-head" aria-expanded={stepsOpen} onClick={() => setStepsOpen(!stepsOpen)}><span>Steps<small class="mute"> · {tl.length} in all{entries.some((e) => e.kind === 'set') ? `, ${entries.filter((e) => e.kind === 'set').map((e) => e.kind === 'set' ? `${e.label.toLowerCase()} × ${e.times}` : '').join(', ')}` : ''}</small></span><span class="mute">{stepsOpen ? 'Hide' : 'Show'}</span><i class={`chev ${stepsOpen ? 'up' : 'down'}`} aria-hidden="true" /></button>
        {stepsOpen ? <StepList workout={workout} tl={tl} band={band} colour={colour} /> : null}
      </div>
      {workout.purpose ? <div class={brief ? 'mute one-line' : 'mute'}>{workout.purpose}{brief || sameStepsOnRoad(chosen) ? '' : ' (On the road some of the steps are different, as listed below.)'}</div> : null}
      <RoutePick workoutSeconds={total} />
      {both ? <div class="seg">{(['power', 'hr'] as Basis[]).map((b) => <button class={basis === b ? 'on' : ''} onClick={() => setBasis(b)}>{b === 'power' ? 'By power' : 'By heart rate'}</button>)}</div> : null}
      {basis === 'power' && profile.ftp > 0 ? <div class="wk-intensity"><span>Intensity</span><span><button aria-label="1% easier" disabled={scale <= 0.9} onClick={() => nudge(-1)}>−</button><b>{Math.round(scale * 100)}%</b><button aria-label="1% harder" disabled={scale >= 1.1} onClick={() => nudge(1)}>+</button></span></div> : null}
      <button class="btn go big" onClick={() => { hub.useWorkout({ workout: chosen, basis, plannedId, scale }); start(); }}>Ride</button>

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
    ...coming.map((c): Row => ({ key: `cal:${c.id}`, source: 'calendar', workout: c.workout, basis: c.basis, plannedId: c.id, cap: dayCap(c.date), when: `planned for ${midLine(dayText(c.date))}`, date: c.date, done: c.status === 'completed', added: 0 })),
    ...sent.map((x): Row => ({ key: `sent:${x.id}`, source: 'sent', workout: x.workout, basis: x.basis, sentId: x.id, cap: sentText(x.at), when: midLine(sentText(x.at)), added: Date.parse(x.at) || 0 })),
    ...hub.fileWorkouts.map((f): Row => ({ key: `file:${f.id}`, source: 'file', workout: f.workout, basis: f.basis, fileId: f.id, ext: (/\.([a-z0-9]+)$/i.exec(f.fileName)?.[1] ?? '').toLowerCase(), cap: addedWords(f.added), when: f.fileName, added: f.added })),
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
      <Chips filters={(hub.settings.folder ? [['all', 'All'], ['calendar', 'Calendar'], ['sent', 'Sent'], ['files', 'Files']] : [['all', 'All'], ['files', 'Files']]) as Array<[WFilter, string]>} filter={filter} setFilter={setFilter} />
      <BroughtLine kinds={['workout', 'unknown']} />
      {chosen ? <div class="chosen-line"><span><b>For the next ride:</b> {chosen.workout.name}</span><button onClick={() => hub.useWorkout(undefined)}>Ride free</button></div> : null}
      {rows.length === 0 ? <div class="card"><div class="strong">No workouts yet</div><div class="mute">{hub.settings.folder ? "Antogo has no bike rides on the calendar from today on, and none has been sent to Antogo Cockpit. Plan one there, or use “Send to Antogo Cockpit” on a workout, and it appears here." + ' You can also add a workout file: .zwo, .erg, .mrc or .fit.' : 'Add a workout file: .zwo, .erg, .mrc or .fit. Open it on your phone and choose Antogo Cockpit, or tap Add.'}</div></div> : null}
      {rows.length && !shown.length ? <div class="note">No workout fits{words ? ` “${q.trim()}”` : ''} with this filter.</div> : null}
      {shown.map((r) => {
        const secs = totalSeconds(roadSteps(r.workout, hub.profile())), on = r.plannedId ? chosen?.plannedId === r.plannedId : !chosen?.plannedId && chosen?.workout.id === r.workout.id;
        return (
          <SwipeRow onTap={() => setOpen(r.key)} action={action(r)}>
            <div class={`row-card wk-row-card${r.done ? ' asleep' : ''}`}>
              <div class="wk-row-top"><b class="row-title">{r.workout.name}</b><b class="row-len">{hmText(secs)}</b></div>
              <WorkoutBars workout={r.workout} height={28} />
              <div class="wk-row-foot"><span class={`src ${r.source}`}>{on ? 'Chosen · ' : ''}{r.cap}{r.done ? ' · done' : ''}</span><span class="mute">{basisWords(r.basis, hub.settings, r.workout)}</span></div>
            </div>
          </SwipeRow>
        );
      })}
      {rows.length ? <p class="hint center">{hub.settings.folder ? 'Calendar workouts change in Antogo. A sent one is taken off the list in Antogo too. A file is deleted.' : 'Swipe a workout to the left to delete it.'}</p> : null}
      {hub.settings.folder ? null : <FolderCard />}
    </div>
  );
}

/** While riding: the step, its target against what the rider is doing, the time left, and what comes next. */
/** The workout on the rider's other pages (Fable, stage 2 review): one line, about 48 high: the step, the target and the
 *  time left, with an edge in the step-so-far tone. The bar and the next step live on the workout page. */
export function WorkoutStrip() {
  const n = hub.workoutNow, run = hub.run;
  if (!n || !run) return null;
  if (n.done) return <div class="wk-line done" role="status"><b>Workout complete</b><span>end the ride or ride on</span></div>;
  return (
    <div class={`wk-line tone-${n.tone ?? 'none'}`} role="status">
      <b class="wkl-step">{n.step.name}</b>
      <span class="wkl-target">{n.band.text}{n.step.cadence ? <small>{n.step.cadence} rpm</small> : null}</span>
      <b class="wkl-left">{clockText(n.left)}</b>
    </div>
  );
}

// ── the workout page, while riding ─────────────────────────────────────────

/**
 * The workout page (board 225): the step and its time left, one large tile judged by the step so far in five tones, the
 * rider's fields beneath (heart rate and cadence unless chosen otherwise), and the whole workout with the step lit.
 */
export function WorkoutPage({ live: live2, settings, n, onHoldField, endRide, openSteps, still }: { live: Live; settings: Settings; n: WorkoutNow; onHoldField: (page: string, block: string) => void; endRide: () => void; openSteps: () => void; /** A copy at the end of the loop: the map is shown still. */ still?: boolean }) {
  const run = hub.run!;
  const power = run.basis === 'power', reading = power ? live2.p3 : live2.hr, unit = power ? 'W' : 'bpm';
  const fields = hub.workoutFields();
  const fieldsBox = useRef<HTMLDivElement>(null), picGone = useRef(false), nextGone = useRef(false), nextBox = useRef<HTMLButtonElement>(null), nextRoom = useRef(NEXT_ROOM_PX);
  const [fieldsTall, setFieldsTall] = useState<number>();
  useEffect(() => {
    const el = fieldsBox.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const read = () => setFieldsTall(el.clientHeight); read();
    const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, [fieldsBox.current]);
  if (n.done) {
    // A step ridden by feel or all out had no target, so it is not counted as missed.
    const sets = run.results().filter((r) => r.work && r.secs > 5), aimed = sets.filter((r) => r.band.high > 0), all = aimed.reduce((a, r) => a + r.secs, 0);
    const on = all ? aimed.reduce((a, r) => a + r.onTarget * r.secs, 0) / all : 0, avg = sets.filter((r) => r.average != null);
    return (
      <div class="wk-page done">
        <div class="cap"><span>Workout complete</span></div>
        <b class="wk-title">{n.name}</b>
        <div class="wk-facts">{aimed.length ? <div><b>{Math.round(on * 100)}%</b><small>of hard time on target</small></div> : null}<div><b>{sets.length}</b><small>hard {sets.length === 1 ? 'step' : 'steps'} ridden</small></div>{avg.length ? <div><b>{Math.round(avg.reduce((a, r) => a + r.average!, 0) / avg.length)}</b><small>{unit}, their average</small></div> : null}</div>
        <div class="card"><WorkoutBars workout={run.workout} /></div>
        <div class="card wk-steps scrolls">
          {sets.map((r) => <div class="wk-step-row"><div class="grow"><div class="strong">{r.name}{r.setNote ? ` · ${r.setNote}` : ''}</div><div class="mute">{r.band.high > 0 ? `target ${r.band.text}` : r.band.text}</div></div><div class="wk-step-nums"><b>{r.average != null ? `${Math.round(r.average)} ${unit}` : '–'}</b>{r.band.high > 0 ? <small class={r.onTarget >= 0.9 ? 'good' : r.onTarget >= 0.75 ? 'fair' : 'poor'}>{Math.round(r.onTarget * 100)}% on target</small> : null}</div></div>)}
          {sets.length ? null : <div class="mute">No hard steps were ridden.</div>}
        </div>
        <div class="grow" />
        <div class="pair"><button class="btn big" onClick={() => hub.workoutDrop()}>Keep riding</button><button class="btn go big" onClick={endRide}>End the ride…</button></div>
      </div>
    );
  }
  // Board 225 (5 Dec): the step and its time left with a ring that empties; one large tile with live power, the target
  // written once, the step so far and the bar, colored by the step so far in five tones; the rider's fields; the workout.
  const soon = n.left <= 5 && n.next;
  const tone = n.tone ?? 'none', band = n.band, targeted = band.high > 0;
  const half = Math.max((band.high - band.low), band.mid * 0.125);
  const lo = band.mid - half * 2 > 0 ? band.mid - half * 2 : 0, hi = band.mid + half * 2;
  const at = (v: number | undefined) => (v == null ? undefined : Math.max(0, Math.min(100, ((v - lo) / Math.max(1, hi - lo)) * 100)));
  const live = at(reading), so = at(n.soFar);
  const ring = 2 * Math.PI * 31, share = n.step.seconds ? n.left / n.step.seconds : 0;
  const then = n.next ? run.timeline[n.next.step.index + 1] : undefined;
  // On a short phone, or while a car-behind strip takes room, only the first row of fields shows, kept large.
  const shown = fieldsTall != null && fieldsTall < FIELDS_ROWS_PX && fields.blocks.length > 2 ? { ...fields, blocks: fields.blocks.slice(0, 2) } : fields;
  // The small picture gives its room to the fields when they are short (a short phone, a car behind); it comes back
  // only when the fields would still have their two rows with it there, so it never flickers.
  if (fieldsTall != null) picGone.current = picGone.current ? fieldsTall < FIELDS_ROWS_PX + PIC_ROOM_PX : fieldsTall < FIELDS_ROWS_PX;
  // Squeezed further (the smallest phone, a car behind and the turn sign at once), the "Next" line gives its room too,
  // so the fields keep their usual size; it comes back once there is room for both.
  if (nextBox.current?.offsetHeight) nextRoom.current = nextBox.current.offsetHeight + 10;
  if (fieldsTall != null) nextGone.current = nextGone.current ? fieldsTall < ONE_ROW_PX + nextRoom.current + 6 : fieldsTall < ONE_ROW_PX;
  return (
    <div class="wk-page v2">
      {soon ? <div class="wk-soon"><span>In {Math.ceil(n.left)} s · {n.next!.step.name} · {comingWords(n.step, n.next!.step, n.next!.band.text)}</span><b>{clockText(n.left)}</b></div> : null}
      <button class="wk-stepcard" data-dbl onClick={openSteps} aria-label="Show all the steps">
        <div class="wk-sc-words"><span class="wk-sc-of">{whereIn(run, n.step)}</span><b class="wk-sc-name">{n.step.name}</b><b class="wk-sc-left">{clockText(n.left)}<small> left{n.step.cadence ? ` · ${n.step.cadence} rpm` : ''}</small></b></div>
        <span class="wk-sc-steps">Steps ›</span>
        <svg class="wk-sc-ring" width="74" height="74" viewBox="0 0 74 74" aria-hidden="true"><circle cx="37" cy="37" r="31" class="track" stroke-width="8" fill="none" /><circle cx="37" cy="37" r="31" class="left" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray={`${ring * share} ${ring}`} transform="rotate(-90 37 37)" /></svg>
      </button>
      {/* Board 263, revised (6 Dec): a shorter tile, the step so far beside the live number. */}
      <div class={`wk-tile v3 tone-${tone}`}>
        <div class="wk-tcap"><span>{power ? 'Power · 3 s' : 'Heart rate'}</span><span>{targeted ? `Target ${band.text}` : band.text}</span></div>
        <div class="wk-tmid">
          <b class="wk-live">{reading != null ? Math.round(reading) : '–'}</b>
          {targeted ? <div class="wk-so2"><span>Step so far</span><b>{n.soFar != null ? Math.round(n.soFar) : '–'}<small> {unit}</small></b><span>{n.soFarKind ?? 'average'}</span></div> : null}
        </div>
        {targeted ? (
          <div class="wk-bar2">
            <i class="band" style={{ left: `${at(band.low)}%`, width: `${at(band.high)! - at(band.low)!}%` }} />
            {live != null ? <i class="live" style={{ left: `${live}%` }} /> : null}
            {so != null ? <i class="sofar" style={{ left: `${so}%` }} /> : null}
          </div>
        ) : null}
      </div>
      {/* What is coming: the next step and the one after it; a tap opens the whole list. */}
      {nextGone.current ? null : <button class="wk-next" ref={nextBox} data-dbl onClick={openSteps} aria-label="What comes next; tap for all the steps">
        {n.next ? <ComingRow tag="Next" s={n.next.step} text={comingWords(n.step, n.next.step, n.next.band.text)} /> : <div class="wk-nrow"><b class="wk-ntag">Next</b><b class="wk-nname">The end of the workout</b></div>}
        {then ? <ComingRow tag="Then" s={then} text={comingWords(n.next?.step, then, run.band(then).text)} dim /> : null}
      </button>}
      {/* The workout's own fields, with or without a route (Todd, 10 Dec): route information is on the route and map
          pages; a turn coming up shows here only as the turn sign, as any alert does, and then clears. */}
      <div class="wk-fields" ref={fieldsBox}><PageView page={shown} live={live2} settings={settings} recent={hub.rec.recent} track={[]} onHold={(b) => onHoldField(fields.id, b)} /></div>
      {picGone.current ? null : <button class="wk-pic" data-dbl onClick={openSteps} aria-label="Show all the steps"><WorkoutBars workout={run.workout} at={n.at} height={34} ride /></button>}
    </div>
  );
}

/** Where the rider is in the workout, for the step card: "Climb · set 2 of 4" inside a repeated set, else "Step 3 of 22". */
function whereIn(run: { workout: Workout; timeline: TimelineStep[] }, s: TimelineStep): string {
  for (const e of stepEntries(run.workout, run.timeline)) {
    if (e.kind === 'set' && s.index >= e.first && s.index < e.first + e.size * e.times) return `${e.label} · ${/^set\b/i.test(e.label) ? '' : 'set\u00a0'}${Math.floor((s.index - e.first) / e.size) + 1}\u00a0of\u00a0${e.times}`;   // kept on one line
  }
  return `Step ${s.index + 1} of ${run.timeline.length}`;
}

/** One line of what is coming: its color, its name, its length and its target. */
function ComingRow({ tag, s, text, dim }: { tag: string; s: TimelineStep; text: string; dim?: boolean }) {
  const cols = zoneColoursFor(hub.settings.theme);
  return (
    <div class={`wk-nrow${dim ? ' dim' : ''}`}>
      <b class="wk-ntag">{tag}</b><i style={{ background: cols[Math.max(0, Math.min(6, s.zone - 1))] }} />
      <b class="wk-nname">{s.name}</b><span class="wk-nlen">{stepLength(s.seconds)}</span><b class={`wk-ntarget${text.length > 16 ? ' words' : ''}`}>{text}</b>
    </div>
  );
}

/** All the steps while riding (board 263): rises above the Lap and Pause row, never over the top line. Finished steps
 *  are dimmed and the current one marked; a tap outside, or a swipe down from the top of the list, puts it away. */
export function StepsSheet({ close }: { close: () => void }) {
  useHub();
  const run = hub.run, n = hub.workoutNow;
  const y0 = useRef<number | undefined>();
  const box = useRef<HTMLDivElement>(null);
  if (!run || !n) return null;
  const cols = zoneColoursFor(hub.settings.theme);
  const left = run.timeline.length ? Math.max(0, run.timeline[run.timeline.length - 1].end - n.at) : 0;
  return (
    <div class="steps-back" onClick={close}>
      <div class="steps-sheet" role="dialog" aria-label="All the steps" onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => { y0.current = (box.current?.scrollTop ?? 0) <= 0 ? e.touches[0].clientY : undefined; }}
        onTouchEnd={(e) => { const y = e.changedTouches[0]?.clientY; if (y0.current != null && y != null && y - y0.current > THRESHOLDS.sheetPullClosePx) close(); y0.current = undefined; }}>
        <i class="steps-grab" aria-hidden="true" />
        <div class="steps-head"><b>{run.workout.name}</b><span>{clockText(left)} to go</span></div>
        <div class="steps-scroll" ref={box}>
          <StepList workout={run.workout} tl={run.timeline} band={(s) => run.band(s).text} colour={(s) => cols[Math.max(0, Math.min(6, s.zone - 1))]} now={n.done ? run.timeline.length : n.step.index} left={clockText(n.left)} />
        </div>
      </div>
    </div>
  );
}
