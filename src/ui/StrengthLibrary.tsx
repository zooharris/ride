import { midSentence } from '../engine/metrics';
import { oneLoadName } from './activityNumbers';
import { plural } from '../engine/plural';
import { useEffect, useState } from 'preact/hooks';
import type { Equipment, StrengthDose, StrengthQuality, Workout } from '../engine/types';
import { getSetting, setSetting } from '../data/db';
import { getCurrentEquipment, readyMade } from './store';
import { DOSE_WORDS, EQUIPMENT_WORDS, FOCUS_WORDS, hasNeeds, redose } from '../library/strengthSessions';
import { strengthTss } from '../library/sessions';
import { QUALITY_LABEL } from '../library/strength';
import { PictureStrip, picturedCount } from './ExercisePictures';
import { applyFilters, lastDoneWords, NothingMatches, sortIn, YoursTag, type Filters, type Mine } from './LibraryFilters';
import { libraryKey } from './favorites';
import { Star } from './Star';

/**
 * The Library's Strength tab (30 Oct 2026): sessions by what they train, a switch
 * between the rider's equipment and everything (a gym included), and a level
 * switch that sets the sets, reps and load on every card. A session the rider's
 * equipment does not allow says what it needs and can still be added.
 */
export const ALL_EQUIPMENT: Equipment[] = ['bodyweight', 'dumbbells', 'bench', 'kettlebell', 'band', 'barbell', 'pullup-bar', 'dip-bars', 'treadmill', 'outdoor-walk'];
const LEVELS: StrengthDose[] = ['foundation', 'build', 'maintain', 'light'];
const QUALITIES: StrengthQuality[] = ['heavy', 'power', 'endurance', 'stability'];
const LEAD: Record<StrengthQuality, string> = {
  heavy: 'Few reps, big lifts: the strength riding alone never builds, and which fades fastest with age. A plan uses it early in a block, while the riding is steady.',
  power: 'Moving a load fast: swings, quick step-ups and lunges. The bridge from strength to sprints and standing climbs; a plan uses it as the riding gets harder, and late in the block for group rides.',
  endurance: 'Higher reps, carries and long holds: legs and a trunk that last. A plan uses it late in the block for a century, a long climb or a time trial.',
  stability: 'Single-leg lifts and hip control: finds and fixes the weaker side. Good after a lay-off, and on any day heavy work would cost too much.',
};
const LEVEL_NOTE: Record<StrengthDose, string> = {
  foundation: 'Foundation: 3 sets of 10–12 at a moderate weight, to learn the movements.',
  build: 'Build: 4 sets of 6–8, heavier; the level that builds strength.',
  maintain: 'Maintain: 2 sets of 8 at Build weights; keeps strength while the riding is hard.',
  light: 'Light: 2 sets of 10, light and quick; recovery and taper weeks.',
};

interface Prefs { show: 'mine' | 'all'; level: StrengthDose }
const PREFS_KEY = 'libraryStrength';

export function useStrengthPrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [p, setP] = useState<Prefs>({ show: 'mine', level: 'build' });
  useEffect(() => { getSetting<Prefs | null>(PREFS_KEY, null).then((v) => { if (v) setP((x) => ({ ...x, ...v })); }).catch(() => {}); }, []);
  return [p, (next) => setP((prev) => { const v = { ...prev, ...next }; void setSetting(PREFS_KEY, v).catch(() => {}); return v; })];
}

/**
 * What the tab lists before its filters: the rider's own strength sessions first, as their own rides are (23 Dec 2026),
 * then the Library's at the level chosen. The rider's own keep the sets, reps and equipment they gave them.
 */
export function strengthPool(own: Workout[], equipment: Equipment[], level: StrengthDose): Workout[] {
  return [...own.filter((w) => w.kind === 'strength' && w.source === 'mine'),
    ...readyMade(equipment).filter((w) => w.kind === 'strength' && w.source === 'library').map((w) => (w.strength ? redose(w, level, strengthTss) : w))];
}

export function StrengthLibrary({ own, f, mine: mineSets, onAdd, sortLine }: { /** The rider's own workouts, of every kind. */ own: Workout[]; f: Filters; mine: Mine; onAdd: (w: Workout) => void; sortLine?: (count: number) => preact.ComponentChildren }) {
  const [prefs, setPrefs] = useStrengthPrefs();
  const mine = getCurrentEquipment();
  const list = applyFilters(strengthPool(own, prefs.show === 'all' ? ALL_EQUIPMENT : mine, prefs.level), f, 'strength', mineSets);
  const yours = list.filter((w) => w.source === 'mine');
  const byQuality = (q: StrengthQuality) => list.filter((w) => w.source !== 'mine' && w.strength?.quality === q);
  const purpose = list.filter((w) => w.source !== 'mine' && !w.strength);
  return (
    <div>
      <div class="str-switches">
        <div class="str-switch">
          <span class="small muted">Show sessions for</span>
          <div class="seg" role="group" aria-label="Show sessions for">
            <button class={prefs.show === 'mine' ? 'on' : ''} aria-pressed={prefs.show === 'mine'} onClick={() => setPrefs({ show: 'mine' })}>My equipment</button>
            <button class={prefs.show === 'all' ? 'on' : ''} aria-pressed={prefs.show === 'all'} onClick={() => setPrefs({ show: 'all' })}>Everything, gym included</button>
          </div>
        </div>
        <div class="str-switch">
          <span class="small muted">Level</span>
          <div class="seg" role="group" aria-label="Level">
            {LEVELS.map((l) => <button key={l} class={prefs.level === l ? 'on' : ''} aria-pressed={prefs.level === l} onClick={() => setPrefs({ level: l })}>{DOSE_WORDS[l]}</button>)}
          </div>
        </div>
      </div>
      <p class="muted small" style="margin:0 0 16px;max-width:66ch">{LEVEL_NOTE[prefs.level]} {prefs.show === 'mine' ? 'Showing what your equipment allows (as ticked in your plan’s week); switch to Everything to see the gym sessions too.' : 'Showing every session; those that need equipment you have not ticked say what they need.'}</p>
      {sortLine?.(list.length)}
      {list.length === 0 && <NothingMatches f={f} />}
      {/* Under any sort but Suggested, one flat list in that order (10 Nov 2026). */}
      {sortIn(f, 'strength') !== 'suggested' && list.length > 0 && <div class="grid">{list.map((w) => <StrengthCard key={w.id} w={w} have={mine} onAdd={() => onAdd(w)} f={f} done={mineSets} />)}</div>}
      {sortIn(f, 'strength') === 'suggested' && yours.length > 0 && (
        <section class="str-group">
          <h2>My workouts</h2>
          <p class="muted small str-lead">Sessions you made. They keep the sets, reps and weights you gave them, whatever level is chosen above.</p>
          <div class="grid">{yours.map((w) => <StrengthCard key={w.id} w={w} have={mine} onAdd={() => onAdd(w)} />)}</div>
        </section>
      )}
      {sortIn(f, 'strength') === 'suggested' && QUALITIES.map((q) => byQuality(q).length > 0 && (
        <section key={q} class="str-group">
          <h2>{QUALITY_LABEL[q]}</h2>
          <p class="muted small str-lead">{LEAD[q]}</p>
          <div class="grid">{byQuality(q).map((w) => <StrengthCard key={w.id} w={w} have={mine} onAdd={() => onAdd(w)} />)}</div>
        </section>
      ))}
      {sortIn(f, 'strength') === 'suggested' && purpose.length > 0 && (
        <section class="str-group">
          <h2>For a purpose</h2>
          <p class="muted small str-lead">Sessions with one job each, for a particular day: a hotel room, a short trunk session, the aero position. Their sets and reps are their own; plans don’t schedule these, so add one when the day calls for it.</p>
          <div class="grid">{purpose.map((w) => <StrengthCard key={w.id} w={w} have={mine} onAdd={() => onAdd(w)} />)}</div>
        </section>
      )}
    </div>
  );
}

function StrengthCard({ w, have, onAdd, f, done }: { w: Workout; have: Equipment[]; onAdd: () => void; f?: Filters; done?: Mine }) {
  const missing = w.strength ? w.strength.needs.filter((q) => !have.includes(q)) : [];
  const ex = w.exercises ?? [];
  return (
    <div class="wcard" style="display:flex;flex-direction:column;gap:8px">
      <div class="row between wrap" style="gap:6px">
        <span class="faint small">Strength{w.strength ? ` · ${FOCUS_WORDS[w.strength.focus]}` : ''}{w.source === 'mine' && <> <YoursTag /></>}</span>
        <span class="row" style="gap:8px">{missing.length > 0 && !hasNeeds(w.strength!.needs, have) && <span class="tag" style="--c:var(--z5);--w:var(--z5-w)">Needs {missing.map((q) => EQUIPMENT_WORDS[q] ?? q).join(', ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>}<Star w={w} /></span>
      </div>
      <a href={`#/workout/${w.id}?from=library`} style="color:inherit;text-decoration:none"><h3 style="margin:0">{w.name}</h3></a>
      <p class="muted small" style="margin:0">{w.subtitle ? `${w.subtitle} · ` : ''}<span class={f?.sort === 'length' ? 'sorted-by' : ''}>about {w.minutes} min</span> · <span class={f?.sort === 'exercises' ? 'sorted-by' : ''}>{plural(ex.length, 'exercise')}</span>{f?.sort === 'tss' ? <> · <span class="sorted-by">≈ {w.estimatedTss ?? 0} {midSentence(oneLoadName())}</span></> : null}{f?.sort === 'last' && done ? <> · <span class="sorted-by">done {lastDoneWords((done.last ?? done.recent).get(libraryKey(w)))}</span></> : null}</p>
      {picturedCount(ex) >= 2 && <PictureStrip exercises={ex} max={6} fill />}
      <p class="faint small" style="margin:0;line-height:1.4">{ex.map((e) => e.name).join(' · ')}</p>
      <div class="row" style="gap:6px;margin-top:auto"><button class="btn sm" onClick={onAdd}>Add to a date</button><a class="btn sm quiet" href={`#/workout/${w.id}?from=library`}>View</a></div>
    </div>
  );
}
