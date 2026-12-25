import { oneLoadName } from '../activityNumbers';
import { EASY_WALK, WALK_PRESETS, bandBpm, bandZoneWords, hasNoFloor, walkBand } from '../../engine/foot';
import { footLthr } from '../../engine/zones';
import { useRef, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import type { AppData } from '../store';
import { alreadyText, findWorkout, getCurrentEquipment, notify, scheduleWorkout } from '../store';
import type { Equipment, Exercise, SessionKind, Workout } from '../../engine/types';
import { EXERCISES, lightLoad, type Pattern } from '../../library/strength';
import { MOBILITY, type Target } from '../../library/mobility';
import { db } from '../../data/db';
import { newId } from '../../engine/workout';
import { estimateSessionTss } from '../../engine/sessions';
import { today } from '../../engine/load';
import { fmtDate } from '../derived';
import { go, goBack, leaveFreely } from '../router';
import { deleteWorkoutEverywhere } from '../planService';
import { KIND_LABEL } from './Plan';
import { PageHead } from '../PageHead';
import { ExThumb } from '../ExercisePictures';
import { toast } from '../Toast';
import { AddList, ChipPicker, ExerciseSheet, InsertHere, countsOf, type AddItem } from '../ExerciseAdd';
import { missingWords } from '../builderWords';
import { ask, useUnsaved } from '../ask';

/** Build a strength, mobility or walk session by hand. */
export function SessionBuilder({ data, kind, id, copyId }: { data: AppData; kind: Exclude<SessionKind, 'ride' | 'other'>; id?: string; copyId?: string }) {
  const existing = id ? findWorkout(data.mine, id) : undefined;
  const source = existing ?? (copyId ? findWorkout(data.mine, copyId) : undefined);
  const [name, setName] = useState(existing?.name ?? (source ? `${source.name} (copy)` : ''));
  const [purpose, setPurpose] = useState(source?.purpose ?? '');
  const [exercises, setExercises] = useState<Exercise[]>(source?.exercises ?? []);
  const [minutes, setMinutes] = useState(source?.minutes ?? (kind === 'walk' ? 45 : kind === 'strength' ? 40 : 12));
  const [packLb, setPackLb] = useState(source?.walk?.packKg ? Math.round(source.walk.packKg * 2.2) : 0);
  const [equipment, setEquipment] = useState<Equipment[]>(getCurrentEquipment());
  const [date, setDate] = useState(today());
  const [effort, setEffort] = useState<number>(source?.effort ?? 6);
  // The walk's band as zone positions on the foot table (an older walk's share-of-max target is converted on open).
  const startBand = source?.walk ? walkBand(source.walk, data.profile ?? undefined) : EASY_WALK;
  const [hrLow, setHrLow] = useState(startBand.zoneLow);
  const [hrHigh, setHrHigh] = useState(startBand.zoneHigh);
  // Where the builder started, for Reset and for the leave-without-saving guard (as in the ride builder).
  const snapshot = () => JSON.stringify({ name, purpose, exercises, minutes, packLb, effort, hrLow, hrHigh });
  const initial = useRef(snapshot());
  const dirty = snapshot() !== initial.current;
  async function reset() {
    if (dirty && !await ask('Reset the builder to where it started? Your edits here will be lost.', { ok: 'Reset', cancel: 'Keep editing' })) return;
    const s0 = JSON.parse(initial.current) as { name: string; purpose: string; exercises: Exercise[]; minutes: number; packLb: number; effort: number; hrLow: number; hrHigh: number };
    setName(s0.name); setPurpose(s0.purpose); setExercises(s0.exercises); setMinutes(s0.minutes); setPackLb(s0.packLb); setEffort(s0.effort); setHrLow(s0.hrLow); setHrHigh(s0.hrHigh);
  }
  // Leaving asks, by this button and by every other way off the page (useUnsaved).
  useUnsaved(dirty);
  const cancel = () => goBack('library');
  const walkSpec = { minutes, zoneLow: hrLow, zoneHigh: hrHigh, packKg: packLb ? packLb / 2.2 : undefined };
  const tss = estimateSessionTss({ kind, minutes, walk: kind === 'walk' ? walkSpec : undefined, effort: kind === 'strength' ? effort : undefined });
  /** The ends a custom walk band can have, as positions on the foot table. */
  const LOW_ENDS: Array<[number, string]> = [[0, 'no minimum'], [2, 'bottom of zone 2'], [2.5, 'middle of zone 2'], [3, 'bottom of zone 3'], [3.5, 'middle of zone 3']];
  const HIGH_ENDS: Array<[number, string]> = [[2, 'top of zone 1'], [2.5, 'middle of zone 2'], [3, 'top of zone 2'], [3.5, 'middle of zone 3'], [4, 'top of zone 3'], [5, 'top of zone 4']];
  const bandNow = { zoneLow: hrLow, zoneHigh: hrHigh };
  const bpmNow = bandBpm(bandNow, data.profile ?? undefined);

  const pool = kind === 'strength' ? EXERCISES.filter((e) => e.equipment.some((q) => equipment.includes(q))) : [];
  /** Where the "Add an exercise here" list is open (the index the new one goes in at), if anywhere. */
  const [insertAt, setInsertAt] = useState<number | null>(null);
  /** The details sheet: an item that can be added, or an exercise already in the session (no Add button). */
  const [sheet, setSheet] = useState<{ item?: AddItem; ex: Exercise; at?: number } | null>(null);
  const counts = countsOf(exercises);
  /** Add at the end, or at a spot; a second or later add of the same exercise can be undone. */
  const addItem = (i: AddItem, at?: number) => {
    const e = i.make();
    const again = (countsOf(exercises).get(e.name) ?? 0) > 0;
    setExercises((list) => (at == null || at >= list.length ? [...list, e] : [...list.slice(0, at), e, ...list.slice(at)]));
    if (again) toast({ ok: true, text: `${e.name} added again.`, action: { label: 'Undo', run: () => setExercises((list) => list.filter((x) => x !== e)) } });
  };
  const update = (i: number, patch: Partial<Exercise>) => setExercises(exercises.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => setExercises(exercises.filter((_, k) => k !== i));
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= exercises.length) return; const n = [...exercises]; [n[i], n[j]] = [n[j], n[i]]; setExercises(n); };

  async function save(then: 'date' | 'library') {
    const missing = missingWords('session', name, kind === 'walk' || exercises.length ? undefined : kind === 'strength' ? 'an exercise' : 'a stretch');
    if (missing) { toast({ ok: false, text: missing }); return; }
    const w: Workout = {
      id: existing?.id ?? `mine-${newId()}`, name: name.trim(), kind, family: kind === 'walk' ? 'endurance' : 'recovery',
      purpose: purpose.trim() || (kind === 'walk' ? `A walk, heart rate ${bandZoneWords({ zoneLow: hrLow, zoneHigh: hrHigh })}.` : `Built in the app: ${exercises.length} ${kind === 'strength' ? 'exercises' : 'stretches'}.`),
      phases: ['any'], bases: ['power', 'hr'], setting: 'any', blocks: [], source: 'mine', minutes,
      exercises: kind === 'walk' ? undefined : exercises,
      walk: kind === 'walk' ? walkSpec : undefined,
      effort: kind === 'strength' ? effort : undefined,
      estimatedTss: tss,
    };
    await db.workouts.put(w);
    const added = then === 'date' ? await scheduleWorkout(w, date, data.profile!.basis) : undefined;
    notify(); toast({ ok: true, text: `Saved to My Workouts.${added === 'already' ? ` ${alreadyText(w.name, date)}` : ''}` });
    leaveFreely();
    if (then === 'date') go('calendar'); else goBack('library');
  }

  const PATTERN_LABEL: Record<Pattern, string> = { squat: 'Squat', hinge: 'Hinge', 'single-leg': 'Single leg', push: 'Push', pull: 'Pull', carry: 'Carry', rotate: 'Rotate', trunk: 'Trunk', hip: 'Hips and calves' };
  const TARGET_LABEL: Record<Target, string> = { hips: 'Hips', hamstrings: 'Hamstrings', thoracic: 'Upper back', glutes: 'Glutes', quads: 'Quads', calves: 'Calves', 'neck-shoulders': 'Neck and shoulders', 'low-back': 'Lower back' };

  // What can be added, in the chips' order: strength by movement for the equipment chosen, stretches by target.
  const addItems: AddItem[] = kind === 'strength'
    ? pool.map((e) => ({ name: e.name, group: PATTERN_LABEL[e.pattern], make: () => ({ name: e.name, sets: 3, reps: /carry/i.test(e.name) ? undefined : `${e.reps ?? '8–10'}${e.unilateral ? ' per side' : ''}`, holdSeconds: /carry/i.test(e.name) ? 40 : undefined, load: e.loadable ? 'Leave 2 reps in reserve' : lightLoad(e), cue: e.cue, why: e.why, equipment: e.equipment }) }))
    : kind === 'mobility'
      ? MOBILITY.map((m) => ({ name: m.name, group: TARGET_LABEL[m.target], make: () => ({ name: m.name, holdSeconds: m.holdSeconds, reps: m.perSide ? 'each side' : undefined, cue: m.cue, why: m.why, equipment: m.equipment }) }))
      : [];
  const insertList = (at: number) => (
    <AddList key={`ins-${at}`} items={addItems} counts={counts} autoFocus placeholder={`Find ${kind === 'strength' ? 'an exercise' : 'a stretch'} to put here`}
      onChoose={(i) => { addItem(i, at); setInsertAt(null); }} onDetails={(i) => setSheet({ item: i, ex: i.make(), at })} onClose={() => setInsertAt(null)} />
  );
  const insertButton = (at: number) => (insertAt === at ? insertList(at) : <InsertHere label={`Add ${kind === 'strength' ? 'an exercise' : 'a stretch'} here`} onClick={() => setInsertAt(at)} />);

  return (
    <div>
      <PageHead help="library" back={{ label: 'Library', onClick: cancel }} title={existing ? `Edit ${KIND_LABEL[kind].toLowerCase()} session` : `New ${KIND_LABEL[kind].toLowerCase()} session`} eyebrow={<span title="About what this session costs you; it counts toward fitness and fatigue the way a ride’s load does. Walks are estimated from the heart-rate target and pack, strength from the planned effort, mobility from its length.">{minutes} min · {oneLoadName()} about {tss}</span>} />
      <div class="form">
        <div class="field" style="grid-column:1/-1"><label>Name</label><input value={name} placeholder={kind === 'strength' ? 'Tuesday legs' : kind === 'walk' ? 'Lunchtime walk' : 'Evening stretch'} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <div class="field" style="grid-column:1/-1"><label>What it is for (optional)</label><input value={purpose} onInput={(e) => setPurpose((e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label>Minutes</label><input type="number" min="5" value={minutes} onInput={(e) => setMinutes(Number((e.target as HTMLInputElement).value) || 30)} /></div>
        {kind === 'walk' && <div class="field"><label>Pack weight (lb, 0 for none)</label><input type="number" min="0" value={packLb} onInput={(e) => setPackLb(Number((e.target as HTMLInputElement).value) || 0)} /></div>}
        {kind === 'strength' && (
          <div class="field wide"><label title="Sets the training-load estimate shown at the top of the page.">Planned effort (1–10)</label>
            <select value={effort} onChange={(e) => setEffort(Number((e.target as HTMLSelectElement).value))}>
              {[[3, '3 · very easy: mobility-like, no strain'], [4, '4 · easy: light weights, long rests'], [5, '5 · light: moderate weights, reps in reserve'], [6, '6 · moderate: working weights, 2 reps in reserve'], [7, '7 · hard: heavy, 1 rep in reserve on the last set'], [8, '8 · very hard: near maximal on main lifts']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></div>
        )}
      </div>

      {kind === 'walk' && (
        <section class="section">
          <h2>Heart-rate band</h2>
          <p class="muted small" style="margin:6px 0 10px;max-width:64ch">Walks go by heart rate, not power: there is no power meter on foot, and a treadmill’s readout is not comparable to a bike’s. The band is a zone on your foot table, so it follows the table if you change your numbers later.</p>
          <div class="chips" style="margin-bottom:10px">
            {WALK_PRESETS.map((t) => <button key={t.label} class={`chip${hrLow === t.zoneLow && hrHigh === t.zoneHigh ? ' on' : ''}`} title={t.blurb} onClick={() => { setHrLow(t.zoneLow); setHrHigh(t.zoneHigh); }}>{t.label} · {bandZoneWords(t)}</button>)}
          </div>
          <div class="form">
            <div class="field"><label>Low end</label><select value={hrLow} onChange={(e) => setHrLow(Number((e.target as HTMLSelectElement).value))}>{LOW_ENDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div class="field"><label>High end</label><select value={hrHigh} onChange={(e) => setHrHigh(Number((e.target as HTMLSelectElement).value))}>{HIGH_ENDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          </div>
          <p class="small" style="margin-top:10px">{bpmNow ? <>That is <b>{hasNoFloor(bandNow) ? 'up to ' : `${bpmNow.low}–`}{bpmNow.high} bpm</b> on your foot table (threshold {footLthr(data.profile!)}).{hasNoFloor(bandNow) ? ' No minimum: a casual stroll counts, even if the heart rate stays near resting.' : ''}</> : 'Set your threshold heart rate in Settings to see this in beats per minute.'}{hrHigh <= hrLow && <span style="color:var(--bad)"> The high end must be above the low end.</span>}</p>
        </section>
      )}

      {kind === 'strength' && (
        <section class="section">
          <div class="field"><label>Equipment to choose from</label>
            <div class="chips">{([['dumbbells', 'Dumbbells'], ['kettlebell', 'Kettlebell'], ['bench', 'Bench'], ['band', 'Bands'], ['bodyweight', 'Bodyweight'], ['barbell', 'Barbell'], ['pullup-bar', 'Pull-up bar'], ['dip-bars', 'Dip bars']] as Array<[Equipment, string]>).map(([q, l]) => <button key={q} class={`chip${equipment.includes(q) ? ' on' : ''}`} onClick={() => setEquipment(equipment.includes(q) ? equipment.filter((e) => e !== q) : [...equipment, q])}>{l}</button>)}</div></div>
          <ChipPicker counts={counts} onAdd={(i) => addItem(i)} onDetails={(i) => setSheet({ item: i, ex: i.make() })} label="Add an exercise" items={addItems} />
        </section>
      )}
      {kind === 'mobility' && (
        <section class="section">
          <ChipPicker counts={counts} onAdd={(i) => addItem(i)} onDetails={(i) => setSheet({ item: i, ex: i.make() })} label="Add a stretch" items={addItems} />
        </section>
      )}

      {kind !== 'walk' && (
        <section class="section">
          <h2>{kind === 'strength' ? 'Exercises' : 'Stretches'} <span class="muted" style="font-weight:400">· {exercises.length}</span></h2>
          {exercises.length === 0 && <div class="empty small" style="margin-top:8px">Nothing yet. Add from the chips above or the list below.</div>}
          <div class="stack" style="margin-top:8px">
            {exercises.map((e, i) => (
              <Fragment key={i}>
              {insertButton(i)}
              <div class="panel" style="padding:10px 12px">
                <div class="row between"><span class="row" style="gap:10px;min-width:0"><button type="button" class="ex-thumb-btn" onClick={() => setSheet({ ex: e })} aria-label={`Details: ${e.name}`} title="See its pictures and how to do it"><ExThumb name={e.name} size={44} /></button><b>{e.name}</b></span>
                  <span class="row" style="gap:2px"><button class="btn sm quiet" aria-label="Move up" onClick={() => move(i, -1)}>↑</button><button class="btn sm quiet" aria-label="Move down" onClick={() => move(i, 1)}>↓</button><button class="btn sm quiet" aria-label="Remove" onClick={() => remove(i)}>×</button></span></div>
                <div class="row wrap" style="gap:8px;margin-top:6px">
                  {kind === 'strength' ? (
                    <>
                      <input type="number" min="1" value={e.sets ?? 3} aria-label={`${e.name}: sets`} onInput={(ev) => update(i, { sets: Number((ev.target as HTMLInputElement).value) || 1 })} style="width:60px" /><span class="faint small">sets ×</span>
                      <input value={e.reps ?? ''} placeholder="8–10" aria-label={`${e.name}: reps`} onInput={(ev) => update(i, { reps: (ev.target as HTMLInputElement).value })} style="width:140px" />
                      <input value={e.load ?? ''} placeholder="weight or load, e.g. 35 lb" aria-label={`${e.name}: weight or load`} onInput={(ev) => update(i, { load: (ev.target as HTMLInputElement).value })} style="flex:1;min-width:140px" />
                    </>
                  ) : (
                    <>
                      <input type="number" min="10" step="5" value={e.holdSeconds ?? 45} aria-label={`${e.name}: seconds to hold`} onInput={(ev) => update(i, { holdSeconds: Number((ev.target as HTMLInputElement).value) || 30 })} style="width:70px" /><span class="faint small">seconds{e.reps ? ', each side' : ''}</span>
                    </>
                  )}
                </div>
                <div class="faint small" style="margin-top:6px">{e.cue}</div>
              </div>
              </Fragment>
            ))}
            <div class="panel add-block">
              <div class="row" style="gap:10px;margin-bottom:8px"><span class="add-block-plus" aria-hidden="true">+</span><b>Add {kind === 'strength' ? 'an exercise' : 'a stretch'}</b></div>
              <AddList items={addItems} counts={counts} placeholder={`Find ${kind === 'strength' ? 'an exercise' : 'a stretch'} by name`}
                onChoose={(i) => addItem(i)} onDetails={(i) => setSheet({ item: i, ex: i.make() })} />
            </div>
          </div>
        </section>
      )}
      {sheet && <ExerciseSheet ex={sheet.ex} count={sheet.item ? counts.get(sheet.ex.name) ?? 0 : 0} onAdd={sheet.item ? () => { addItem(sheet.item!, sheet.at); if (sheet.at != null) setInsertAt(null); } : undefined} onClose={() => setSheet(null)} />}

      <div class="row wrap" style="margin-top:22px;gap:8px;align-items:center">
        <button class="btn primary" onClick={() => save('library')} disabled={kind === 'walk' && hrHigh <= hrLow}>Save to My Workouts</button>
        <button class="btn" onClick={() => save('date')} disabled={date < today() || (kind === 'walk' && hrHigh <= hrLow)}>Save and put on {date === today() ? 'today' : fmtDate(date)}</button>
        <input type="date" value={date} min={today()} onInput={(e) => setDate((e.target as HTMLInputElement).value || today())} style="width:auto" aria-label="Date to put it on" />
        <button class="btn quiet" onClick={reset} disabled={!dirty}>Reset</button>
        <button class="btn quiet" onClick={cancel}>Cancel</button>
        {existing && <button class="btn danger" onClick={async () => { if (await deleteWorkoutEverywhere(existing)) { leaveFreely(); go('library'); } }}>Delete</button>}
      </div>
    </div>
  );
}
