import { loadFigure, shown } from '../player/shown';
import { RowLines } from './RowLines';
import { useState } from 'preact/hooks';
import type { AppData } from './store';
import { allWorkouts, alreadyText, findWorkout } from './store';
import { runBandText } from '../engine/run';
import { WorkoutProfile } from './Profile';
import { clock, forTrainerOnly } from '../engine/workout';
import { planSays, plansNow } from '../library/sendWhere';
import { today } from '../engine/load';
import { db } from '../data/db';
import { fmtDate, quickMoveDays, quickMoveLabel } from './derived';
import { PURPOSE_LABEL, tagsOf } from '../library/tags';
import type { PlannedWorkout, Workout } from '../engine/types';
import { KIND_LABEL, KindDot } from './screens/Plan';
import { movePlanned, pruneOrphanWorkouts, putBack, removePlanned, replacePlanned, undoable, undoRemoval } from './planService';
import { toast } from './Toast';
import { applyFilters, FilterBar, SortLine, useFilters } from './LibraryFilters';
import { useMine } from './favorites';
import { replaceList } from './stcService';
import { isProposed, PLAN_STC_MOST } from '../engine/stcRule';
import { packWords } from '../engine/units';
import { useDialog } from './useDialog';

/**
 * Move a session to another day and say so. If the day already has a session of
 * the same kind the move still happens; the message mentions it.
 */
export async function moveSession(data: AppData, p: PlannedWorkout, date: string): Promise<void> {
  if (!date || date === p.date) return;
  const w = findWorkout(data.mine, p.workoutId);
  const kind = w?.kind;
  const clash = kind && data.planned.some((o) => o.id !== p.id && o.date === date && findWorkout(data.mine, o.workoutId)?.kind === kind);
  const wasSent = p.status === 'sent';
  await movePlanned(p, date);
  const kindWord = kind === 'ride' ? 'a ride' : kind === 'walk' ? 'a walk' : kind ? `a ${KIND_LABEL[kind].toLowerCase()} session` : 'a session';
  toast({ ok: true, text: `Moved ${w?.name ?? 'the session'} to ${fmtDate(date)}.${clash ? ` That day already has ${kindWord}.` : ''}${wasSent ? ' It came off Intervals.icu and your devices; send it again when you are ready.' : ''}`, action: undoAction(p, 'moved') });
}

/** Undo for a change just made, where the change can be taken back (planService, undoable). */
const undoAction = (before: PlannedWorkout, changed: 'moved' | 'replaced') => undoable(before, changed)
  ? { label: 'Undo', run: async () => { toast(await putBack(before, changed) ? { ok: true, text: before.icuEventId || before.status === 'sent' ? 'Undone. Send it again when you are ready.' : 'Undone.' } : { ok: false, text: 'Not undone: this session has changed since.' }); } }
  : undefined;

/** Take a session off the calendar, once the rider has said yes, and say so with Undo. Returns false when they said no. */
export async function removeSession(data: AppData, p: PlannedWorkout): Promise<boolean> {
  const w = findWorkout(data.mine, p.workoutId), name = w?.name ?? 'the session';
  const before = (await db.planned.get(p.id)) ?? p;
  if (!await removePlanned(p.id, data.mine)) return false;
  toast({ ok: true, text: `Removed ${name} from ${fmtDate(p.date)}.`, action: { label: 'Undo', run: async () => { toast(await undoRemoval(before, w) ? { ok: true, text: before.icuEventId && before.status !== 'completed' ? 'Undone. Send it again when you are ready.' : 'Undone.' } : { ok: false, text: 'Not undone: this session has changed since.' }); } } });
  return true;
}

/** Replace a session with another workout and say so. Returns false when that workout is already on that day. */
export async function replaceSession(data: AppData, p: PlannedWorkout, nw: Workout, basis: 'power' | 'hr'): Promise<boolean> {
  const was = findWorkout(data.mine, p.workoutId)?.name ?? 'the session';
  const canUndo = undoable(p, 'replaced');
  if (await replacePlanned(p, nw, basis, { undoable: canUndo }) === 'already') { toast({ ok: false, text: alreadyText(nw.name, p.date) }); return false; }
  toast({ ok: true, text: `${fmtDate(p.date)}: ${nw.name} instead of ${was}.`, action: undoAction(p, 'replaced') });
  // The workout replaced, when the plan made it, is let go once Undo has left the screen.
  if (canUndo) setTimeout(() => void pruneOrphanWorkouts(), 6000);
  return true;
}

/**
 * The sheet for changing one calendar session: move it (one tap for the next
 * few days, or any date), replace it with another workout of any kind, or
 * remove it. Shared by the Calendar, Today and a session's own page.
 */
export function ChangeSheet({ data, planned, onClose, onDone, startWith }: {
  data: AppData;
  planned: PlannedWorkout;
  onClose: () => void;
  /** Called after a change, with what happened, so the page can follow the session. */
  onDone?: (what: 'moved' | 'replaced' | 'removed', p: PlannedWorkout) => void;
  startWith?: 'menu' | 'replace';
}) {
  const [mode, setMode] = useState<'menu' | 'replace'>(startWith ?? 'menu');
  const [date, setDate] = useState(planned.date);
  const [busy, setBusy] = useState(false);
  const w = findWorkout(data.mine, planned.workoutId);
  const basis = data.profile?.basis ?? 'power';
  const box = useDialog(onClose, mode === 'menu');

  async function move(to: string) {
    if (busy || !to || to === planned.date) return;
    setBusy(true);
    try { await moveSession(data, planned, to); onClose(); onDone?.('moved', { ...planned, date: to }); }
    finally { setBusy(false); }
  }
  async function replace(nw: Workout) {
    setBusy(true);
    try {
      if (!await replaceSession(data, planned, nw, basis)) return;
      onClose(); onDone?.('replaced', planned);
    }
    finally { setBusy(false); }
  }
  async function remove() {
    onClose();
    if (await removeSession(data, planned)) onDone?.('removed', planned);
  }

  if (mode === 'replace') return <WorkoutPicker data={data} title={`Replace ${w?.name ?? 'this session'}`} onPick={replace} onClose={onClose} onBack={startWith === 'replace' ? undefined : () => setMode('menu')} startKind={w?.kind === 'other' ? 'ride' : w?.kind} replacing={planned} />;

  return (
    <div class="modal-bg" onClick={onClose}>
      <div class="modal" onClick={(e) => e.stopPropagation()} style="max-width:480px" ref={box} role="dialog" aria-label={`Change ${w?.name ?? 'this session'}`}>
        <div class="row between" style="margin-bottom:6px"><h2>{w?.name ?? 'This session'}</h2><button class="btn sm quiet" onClick={onClose}>Cancel</button></div>
        <p class="muted small" style="margin:0 0 14px">{fmtDate(planned.date)}{planned.planId ? ' · from your plan' : ''}{planned.status === 'sent' ? ' · sent' : ''}{planned.status === 'missed' ? ' · missed' : ''}</p>
        <div class="stack">
          <div class="panel" style="padding:10px 12px">
            <div class="small" style="margin-bottom:8px"><b>Move to another day</b></div>
            <div class="row wrap quick-days" style="gap:6px;margin-bottom:10px">
              {quickMoveDays(planned.date).map((d) => (
                <button key={d} class="btn sm" disabled={busy} onClick={() => move(d)} title={`Move to ${fmtDate(d)}`}>{quickMoveLabel(d)}</button>
              ))}
            </div>
            <div class="row wrap" style="gap:8px">
              <span class="faint small">Or a date</span>
              <input type="date" value={date} min={today()} onInput={(e) => setDate((e.target as HTMLInputElement).value)} style="width:auto" aria-label="Date to move to" />
              <button class="btn sm" onClick={() => move(date)} disabled={busy || !date || date === planned.date || date < today()}>Move</button>
            </div>
          </div>
          <button class="btn" style="justify-content:flex-start" onClick={() => setMode('replace')}>Replace with another session<span class="faint small" style="margin-left:auto">any kind</span></button>
          <button class="btn danger" style="justify-content:flex-start" onClick={remove}>Remove from the calendar</button>
        </div>
        {planned.status === 'sent' && <p class="faint small" style="margin:12px 0 0">Moving or replacing takes it off Intervals.icu and your devices; send the new one when you are ready.</p>}
        {planned.planId && <p class="faint small" style="margin:8px 0 0">The plan keeps your change. The daily re-check may still suggest something for this day, which you can accept or ignore.</p>}
      </div>
    </div>
  );
}

/** Choose a workout of any kind from the library and My Workouts. */
export function WorkoutPicker({ data, title, onPick, onClose, onBack, startKind, replacing }: { data: AppData; title: string; onPick: (w: Workout) => void; onClose: () => void; onBack?: () => void; startKind?: 'ride' | 'strength' | 'mobility' | 'walk' | 'run'; /** In place of a session on the calendar: the list then proposes only what replaceList allows. */ replacing?: PlannedWorkout }) {
  const box = useDialog(onClose);
  const [kind, setKind] = useState<'ride' | 'strength' | 'mobility' | 'walk' | 'run'>(startKind ?? 'ride');
  const kinds = ['ride', 'strength', 'mobility', 'walk', 'run'] as const;
  // The Library's filters, so a shorter ride is a length filter away (Batch 10 C). Kept while the sheet is open.
  const [f, setF] = useFilters();
  const mine = useMine(data.planned, (id) => findWorkout(data.mine, id), data);
  const all = allWorkouts(data.mine).filter((w) => w.kind === kind && w.source !== 'generated');
  const looking = !!f.query.trim() || f.show !== 'all';
  const offered = replacing ? replaceList(all, data.profile, looking, replacing) : all;
  const outdoorDay = !!replacing && planSays(replacing, plansNow()) === 'outdoor';
  const roadOnly = outdoorDay && !looking && offered.some((w) => w.source !== 'mine' && forTrainerOnly(w));
  const list = applyFilters(roadOnly ? offered.filter((w) => w.source === 'mine' || !forTrainerOnly(w)) : offered, f, kind, mine, data.profile);
  return (
    <div class="modal-bg" onClick={onClose}>
      <div class="modal" onClick={(e) => e.stopPropagation()} ref={box} role="dialog" aria-label={title}>
        <div class="row between" style="margin-bottom:12px">
          <div class="row" style="gap:4px;min-width:0">{onBack && <button class="btn sm quiet" style="margin-left:-8px" onClick={onBack} aria-label="Back">‹</button>}<h2>{title}</h2></div>
          <button class="btn sm quiet" onClick={onClose}>Cancel</button>
        </div>
        <div class="seg" style="margin-bottom:12px">
          {kinds.map((k) => <button key={k} class={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'ride' ? 'Rides' : k === 'walk' ? 'Walks' : k === 'run' ? 'Runs' : KIND_LABEL[k]}</button>)}
        </div>
        <FilterBar kind={kind} f={f} set={setF} />
        <SortLine kind={kind} f={f} set={setF} count={list.length} noun={kind === 'ride' ? ['ride', 'rides'] : ['session', 'sessions']} />
        <p class="faint small" style="margin:0 0 10px">{list.length === 0 ? (f.show === 'favorites' ? 'No favorites of this kind yet. ' : f.show === 'recent' ? 'Nothing of this kind done in the last 90 days. ' : 'Nothing matches: widen the length or clear the search. ') : ''}Or <a href="#/build">make a new workout</a>.</p>
        {replacing && offered.length < all.filter(isProposed).length && <p class="faint small" style="margin:0 0 10px">Rides that would use more than {Math.round(PLAN_STC_MOST * 100)}% of your STC are left out. Search for one by name to see it.</p>}
        {roadOnly && <p class="faint small" style="margin:0 0 10px">Rides for the trainer only are left out, because your plan has you outdoors on this day. Search for one by name to see it.</p>}
        <div class="stack">
          {list.map((w) => {
            const s = shown(w, data.profile);
            const n = w.exercises?.length ?? 0;
            return (
              <button class="cal-item" key={w.id} onClick={() => onPick(w)} style="cursor:pointer;text-align:left">
                {w.kind === 'ride' ? <WorkoutProfile blocks={s.w.blocks} height={28} ratio={2.2} /> : <KindDot kind={w.kind} big />}
                <div class="t"><b>{w.name}</b>{w.kind === 'ride' ? <RowLines groups={[w.subtitle || PURPOSE_LABEL[tagsOf(w).purpose], [clock(s.seconds), loadFigure(s)].filter(Boolean).join(' · ')]} /> : <span>{w.kind === 'walk' ? `${w.walk?.minutes ?? w.minutes} min${w.walk?.packKg ? ` · ${packWords(w.walk.packKg)} pack` : ''}` : w.kind === 'run' ? `${w.minutes ?? '–'} min · ${runBandText(w, data.profile ?? undefined)}` : `${w.minutes ?? '–'} min · ${n} ${w.kind === 'strength' ? 'exercises' : 'stretches'}`}</span>}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
