import { familyColor } from '../../library/tags';
import { fullFigures } from '../../engine/metrics';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppData } from '../store';
import { alreadyText, findWorkout, notify, scheduleWorkout } from '../store';
import { WorkoutProfile, ZONE_VAR } from '../Profile';
import { clock, newId, stepIntensity, stepTargets, stepZone, workoutStats } from '../../engine/workout';
import { kindOf, rideVersion } from '../../engine/ranges';
import { ridePowerZones } from '../../engine/zones';
import type { Family, Workout, WorkoutBlock, WorkoutStep } from '../../engine/types';
import { db } from '../../data/db';
import { go, goBack, leaveFreely } from '../router';
import { deleteWorkoutEverywhere } from '../planService';
import { today } from '../../engine/load';
import { FAMILY_LABEL } from '../../library/workouts';
import { PageHead } from '../PageHead';
import { toast } from '../Toast';
import { NumberBox } from '../NumberBox';
import { knownFtp } from '../../engine/known';
import { TrainsLine } from '../RideTrains';
import { missingWords } from '../builderWords';
import { ask, useUnsaved } from '../ask';
import { onWash } from '../textColor';

/** A row in the editor: either a single step or a repeated set of steps. */
interface StepRow { minutes: number; pct: number; pctHigh?: number; label: string; cadence?: number; /** The step's target as it was stored, for a step opened from a saved workout or a Library ride. */ was?: Pick<WorkoutStep, 'intensity' | 'intensityHigh' | 'mid' | 'noFloor' | 'allOut'> }
type Row = ({ id: string; kind: 'step' } & StepRow)
         | { id: string; kind: 'repeat'; times: number; label: string; steps: Array<{ id: string } & StepRow> };

/** What a stored target shows in the two percentage boxes. */
const boxes = (s: Pick<WorkoutStep, 'intensity' | 'intensityHigh' | 'noFloor'>) => ({ pct: s.noFloor ? 0 : Math.round(s.intensity * 100), pctHigh: s.intensityHigh ? Math.round(s.intensityHigh * 100) : undefined });

export function toBlocks(rows: Row[]): WorkoutBlock[] {
  // Percentages nobody has changed keep the target exactly as it was stored: the easy effort an "up to" step is ridden
  // at, an all-out sprint, a half percent. The boxes can't show those, so they were lost from a copy before (23 Dec 2026).
  const kept = (r: StepRow) => r.was && boxes(r.was).pct === r.pct && boxes(r.was).pctHigh === r.pctHigh ? r.was : undefined;
  const st = (r: StepRow): WorkoutStep => ({
    // A low of 0 means no minimum: the step is "up to" its high end (50% if none given), and the
    // load estimate assumes the rider sits around half of that.
    kind: 'step', seconds: Math.round(r.minutes * 60),
    intensity: r.pct === 0 ? (r.pctHigh || 50) / 200 : r.pct / 100,
    intensityHigh: r.pct === 0 ? (r.pctHigh || 50) / 100 : r.pctHigh ? r.pctHigh / 100 : undefined,
    noFloor: r.pct === 0 || undefined,
    ...kept(r),
    label: r.label || undefined, cadence: r.cadence || undefined,
  });
  return rows.map((r) => r.kind === 'step' ? st(r) : { kind: 'repeat', times: r.times, label: r.label || undefined, steps: r.steps.map(st) });
}

export function fromBlocks(blocks: WorkoutBlock[]): Row[] {
  const row = (s: WorkoutStep) => ({ id: newId(), minutes: Math.round(s.seconds / 6) / 10, ...boxes(s), label: s.label ?? '', cadence: s.cadence, was: { intensity: s.intensity, ...(s.intensityHigh != null ? { intensityHigh: s.intensityHigh } : {}), ...(s.mid != null ? { mid: s.mid } : {}), ...(s.noFloor ? { noFloor: true } : {}), ...(s.allOut ? { allOut: true } : {}) } });
  return blocks.map((b) => b.kind === 'step' ? { kind: 'step', ...row(b) } : { id: newId(), kind: 'repeat', times: b.times, label: b.label ?? '', steps: b.steps.map(row) });
}

/** The steps being edited as a ride, for the picture of it. */
/** The zone a row's bar is drawn in, by the bar's own steps. */
export const rowZone = (r: StepRow, ftp: number): number => stepZone(rideVersion({ ...MINE, blocks: toBlocks([{ ...r, id: 'row', kind: 'step' }]) }, 'trainer', ftp).blocks[0] as WorkoutStep);
const MINE: Workout = { id: 'building', name: '', kind: 'ride', family: 'endurance', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', blocks: [], source: 'mine' };

const FAMILIES: Family[] = ['recovery', 'endurance', 'tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test'];

function guessFamily(blocks: WorkoutBlock[]): Family {
  const z = workoutStats(blocks).dominantZone;
  const steps = blocks.flatMap((b) => b.kind === 'step' ? [b] : b.steps);
  const has = (kind: ReturnType<typeof kindOf>) => steps.some((s) => kindOf(stepIntensity(s)) === kind && s.seconds >= 300);
  // Sweet spot lies across the top of zone 3 and the bottom of zone 4.
  if (has('sweetspot') && (z === 3 || (z === 4 && !has('threshold')))) return 'sweetspot';
  return (['recovery', 'endurance', 'tempo', 'threshold', 'vo2max', 'anaerobic', 'anaerobic'] as Family[])[z - 1];
}

export function Builder({ data, id, copyId }: { data: AppData; id?: string; copyId?: string }) {
  const profile = data.profile!;
  const existing = id ? findWorkout(data.mine, id) : undefined;
  const source = existing ?? (copyId ? findWorkout(data.mine, copyId) : undefined);
  const [name, setName] = useState(existing?.name ?? (source ? `${source.name} (copy)` : ''));
  const [purpose, setPurpose] = useState(source?.purpose ?? '');
  const [family, setFamily] = useState<Family | 'auto'>(source ? source.family : 'auto');
  const [rows, setRows] = useState<Row[]>(source ? fromBlocks(source.blocks) : [
    { id: newId(), kind: 'step', minutes: 10, pct: 55, pctHigh: 65, label: 'Warm up' },
    { id: newId(), kind: 'repeat', times: 3, label: 'Main set', steps: [{ id: newId(), minutes: 10, pct: 88, pctHigh: 93, label: '' }, { id: newId(), minutes: 5, pct: 50, label: 'Easy' }] },
    { id: newId(), kind: 'step', minutes: 10, pct: 50, label: 'Cool down' },
  ]);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { setSaved(null); }, [rows, name]);
  const initial = useRef({ name, purpose, family, rows: JSON.stringify(rows) });
  const dirty = name !== initial.current.name || purpose !== initial.current.purpose || family !== initial.current.family || JSON.stringify(rows) !== initial.current.rows;
  async function reset() {
    if (dirty && !await ask('Reset the builder to where it started? Your edits here will be lost.', { ok: 'Reset', cancel: 'Keep editing' })) return;
    setName(initial.current.name); setPurpose(initial.current.purpose); setFamily(initial.current.family); setRows(JSON.parse(initial.current.rows));
  }
  // Leaving asks, by this button and by every other way off the page (useUnsaved).
  useUnsaved(dirty && !saved);
  const cancel = () => goBack('library');

  const blocks = toBlocks(rows);
  const stats = workoutStats(blocks);
  const fam = family === 'auto' ? guessFamily(blocks) : family;
  const zones = ridePowerZones(profile);

  const update = (rid: number, patch: Partial<Row>) => setRows(rows.map((r, i) => i === rid ? { ...r, ...patch } as Row : r));
  const updateSub = (rid: number, sid: number, patch: Partial<Row & { minutes: number }>) =>
    setRows(rows.map((r, i) => i === rid && r.kind === 'repeat' ? { ...r, steps: r.steps.map((s, j) => j === sid ? { ...s, ...patch } : s) } : r));
  const remove = (rid: number) => setRows(rows.filter((_, i) => i !== rid));
  const move = (rid: number, dir: -1 | 1) => {
    const to = rid + dir;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[rid], next[to]] = [next[to], next[rid]];
    setRows(next);
  };
  const addStep = () => setRows([...rows, { id: newId(), kind: 'step', minutes: 10, pct: 65, label: '' }]);
  const addSet = () => setRows([...rows, { id: newId(), kind: 'repeat', times: 3, label: 'Set', steps: [{ id: newId(), minutes: 5, pct: 100, label: '' }, { id: newId(), minutes: 3, pct: 50, label: 'Easy' }] }]);

  async function save(then?: 'today' | 'library') {
    const missing = missingWords('workout', name, rows.length ? undefined : 'a step');
    if (missing) { toast({ ok: false, text: missing }); return; }
    const w: Workout = {
      id: existing?.id ?? `mine-${newId()}`, name: name.trim(), family: fam, purpose: purpose.trim() || `Built in the app: ${clock(stats.seconds)}.`,
      phases: ['any'], bases: stats.dominantZone >= 5 ? ['power'] : ['power', 'hr'], blocks, source: 'mine', setting: 'any', kind: 'ride',
    };
    await db.workouts.put(w);
    const added = then === 'today' ? await scheduleWorkout(w, today(), profile.basis) : undefined;
    notify();
    setSaved(w.id);
    toast({ ok: true, text: `Saved “${w.name}” to My Workouts.${added === 'already' ? ` ${alreadyText(w.name, today())}` : ''}` });
    leaveFreely();
    if (then === 'today') go('today');
    if (then === 'library') goBack('library');
  }

  const pctField = (value: number | undefined, on: (v: number | undefined) => void, placeholder = '', name = 'Percent of FTP') => (
    <input type="number" min="0" max="250" value={value ?? ''} placeholder={placeholder} title="0 in the low box means no minimum" aria-label={name} onInput={(e) => { const raw = (e.target as HTMLInputElement).value; on(raw === '' ? undefined : Math.max(0, Number(raw) || 0)); }} style="width:64px" />
  );
  const minField = (value: number, on: (v: number) => void) => (
    <NumberBox decimals value={value} onValue={(v) => on(v ?? 0)} style="width:64px" ariaLabel="Minutes" />
  );
  const labelField = (value: string, on: (v: string) => void) => (
    <input value={value} placeholder="step name, e.g. Warm-up" aria-label="Step name" onInput={(e) => on((e.target as HTMLInputElement).value)} style="flex:1;min-width:90px" />
  );
  // The color of the bar drawn for it above: the zone its middle is in (25 Dec 2026: the foot of its range was used, and 88 to 93% was green beside a gold bar).
  const zoneDot = (r: StepRow) => <span class="z" style={`background:${ZONE_VAR[rowZone(r, profile.ftp) - 1]};display:inline-block;width:10px;height:10px;border-radius:2px;flex:0 0 10px`} />;

  return (
    <div>
      <PageHead help="library" back={{ label: 'Library', onClick: cancel }} title={existing ? 'Edit workout' : 'New ride workout'} eyebrow={<span class="figs-line">{`${clock(stats.seconds)} · ${fullFigures(stats)}`.split(' · ').map((x, i, all) => <>{i > 0 && ' '}<span key={i}>{x}{i < all.length - 1 ? ' ·' : ''}</span></>)}</span>} />

      <div class="panel" style="padding:14px 16px 12px">
        <div class="row between" style="margin-bottom:8px">
          <span class="tag" style={`--c:${familyColor(fam)};--w:${onWash(familyColor(fam))}`}>{FAMILY_LABEL[fam]}</span>
          <span class="faint small">{knownFtp(profile) ? `intensity as % of FTP ${profile.ftp} W` : 'intensity as % of FTP (yours is not known yet)'}</span>
        </div>
        <WorkoutProfile blocks={rideVersion({ ...MINE, blocks }, 'trainer', profile.ftp).blocks} height={88} targets={{ profile, basis: profile.basis, touch: true }} />
        {/* What the steps train, as on a ride's page, following each edit (13 Nov 2026). Tests are measured differently and say nothing. */}
        {fam !== 'test' && <div style="margin-top:10px"><TrainsLine w={{ blocks, family: fam, skills: source?.skills }} /></div>}
      </div>

      <div class="form" style="margin-top:16px">
        <div class="field" style="grid-column:1/-1"><label>Name</label><input value={name} placeholder="Tuesday sweet spot" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <div class="field" style="grid-column:1/-1"><label>What it is for (optional)</label><input value={purpose} placeholder="One sentence you will read on the day" onInput={(e) => setPurpose((e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label>Type</label>
          <select value={family} onChange={(e) => setFamily((e.target as HTMLSelectElement).value as Family | 'auto')}>
            <option value="auto">Auto ({FAMILY_LABEL[guessFamily(blocks)]})</option>
            {FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_LABEL[f]}</option>)}
          </select>
        </div>
      </div>

      <section class="section">
        <h2>Steps</h2>
        <p class="faint small" style="margin-bottom:10px">Minutes, then intensity as a percentage of FTP. Give a high value for a range (88 to 93). A single number is kept as you typed it and shown as a range around it, as wide as that kind of effort needs. Sets repeat their steps in order.</p>
        <div class="stack">
          {rows.map((r, i) => (
            <div class="panel" key={r.id} style="padding:10px 12px">
              {r.kind === 'step' ? (
                <div class="row wrap" style="gap:8px">
                  {zoneDot(r)}
                  {minField(r.minutes, (v) => update(i, { minutes: v }))}<span class="faint small">min</span>
                  {pctField(r.pct, (v) => update(i, { pct: v ?? 50 }))}<span class="faint small">to</span>{pctField(r.pctHigh, (v) => update(i, { pctHigh: v }), '–', 'Percent of FTP, high end')}<span class="faint small">%</span>
                  {labelField(r.label, (v) => update(i, { label: v }))}
                  <span class="num small muted" style="min-width:72px;text-align:right">{knownFtp(profile) ? `${stepTargets(toBlocks([r])[0] as WorkoutStep, profile).watts} W` : ''}</span>
                  <RowButtons onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => remove(i)} />
                </div>
              ) : (
                <div>
                  <div class="row wrap" style="gap:8px;margin-bottom:8px">
                    <span class="faint small">Repeat</span>
                    <input type="number" min="1" max="30" value={r.times} aria-label="Times to repeat the set" onInput={(e) => update(i, { times: Number((e.target as HTMLInputElement).value) || 1 })} style="width:56px" /><span class="faint small">×</span>
                    {labelField(r.label, (v) => update(i, { label: v }))}
                    <RowButtons onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => remove(i)} />
                  </div>
                  <div class="stack" style="padding-left:14px;border-left:2px solid var(--line-2)">
                    {r.steps.map((s, j) => (
                      <div class="row wrap" key={s.id} style="gap:8px">
                        {zoneDot(s)}
                        {minField(s.minutes, (v) => updateSub(i, j, { minutes: v }))}<span class="faint small">min</span>
                        {pctField(s.pct, (v) => updateSub(i, j, { pct: v ?? 50 } as never))}<span class="faint small">to</span>{pctField(s.pctHigh, (v) => updateSub(i, j, { pctHigh: v } as never), '–', 'Percent of FTP, high end')}<span class="faint small">%</span>
                        {labelField(s.label, (v) => updateSub(i, j, { label: v } as never))}
                        <button class="btn sm quiet" aria-label="Remove step" onClick={() => update(i, { steps: r.steps.filter((_, k) => k !== j) } as never)}>×</button>
                      </div>
                    ))}
                    <button class="btn sm quiet" style="align-self:flex-start" onClick={() => update(i, { steps: [...r.steps, { id: newId(), minutes: 3, pct: 50, label: 'Easy' }] } as never)}>+ step in set</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <div class="row" style="margin-top:10px">
          <button class="btn sm" onClick={addStep}>+ Step</button>
          <button class="btn sm" onClick={addSet}>+ Set (repeats)</button>
        </div>
      </section>

      <section class="section">
        <h2>Your zones</h2>
        <div class="row wrap faint small" style="gap:12px">
          {zones.map((z, i) => <span key={z.n}><span style={`color:${ZONE_VAR[i]}`}>■</span> Z{z.n} {z.name.toLowerCase()} {Math.round(z.low * 100)}{isFinite(z.high) ? `–${Math.round(z.high * 100)}` : '+'}%</span>)}
        </div>
      </section>

      <div class="row wrap" style="margin-top:22px;gap:8px">
        <button class="btn primary" onClick={() => save('library')}>Save to My Workouts</button>
        <button class="btn" onClick={() => save('today')}>Save and ride today</button>
        <button class="btn quiet" onClick={reset} disabled={!dirty}>Reset</button>
        <button class="btn quiet" onClick={cancel}>Cancel</button>
        {existing && <button class="btn danger" onClick={async () => { if (await deleteWorkoutEverywhere(existing)) { leaveFreely(); go('library'); } }}>Delete</button>}
      </div>
    </div>
  );
}

function RowButtons({ onUp, onDown, onRemove }: { onUp: () => void; onDown: () => void; onRemove: () => void }) {
  return (
    <span class="row" style="gap:2px;margin-left:auto">
      <button class="btn sm quiet" aria-label="Move up" onClick={onUp}>↑</button>
      <button class="btn sm quiet" aria-label="Move down" onClick={onDown}>↓</button>
      <button class="btn sm quiet" aria-label="Remove" onClick={onRemove}>×</button>
    </span>
  );
}
