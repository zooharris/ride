import { useState } from 'preact/hooks';
import { picturesFor } from '../../art/pictures';
import { MOVES } from '../../art/figures/moves';
import { EXERCISES } from '../../library/strength';
import { Figure, useLessMotion, type FigureLook } from './Figure';

/**
 * A sample for the owner (24 Dec 2026), at #/dev/figures: every movement drawn so far, playing large, with controls for
 * its speed, look and size. Nothing in Antogo links here.
 */
function Choice<T extends string | number>({ name, value, all, set }: { name: string; value: T; all: Array<[T, string]>; set: (v: T) => void }) {
  return (
    <div><div class="small muted" style="margin-bottom:4px">{name}</div>
      <div class="seg" role="group" aria-label={name}>{all.map(([v, w]) => <button key={v} class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => set(v)}>{w}</button>)}</div>
    </div>
  );
}
export function FiguresPage() {
  const less = useLessMotion();
  const [speed, setSpeed] = useState(less ? 0 : 1), [look, setLook] = useState<FigureLook>('color'), [size, setSize] = useState(360), [marks, setMarks] = useState(1), [was, setWas] = useState(1);
  return (
    <main class="figs-page">
      <h1>Exercise figures: a sample</h1>
      <p class="muted" style="max-width:70ch">These {MOVES.length} exercises are drawn by Antogo itself as they play. The page is for review only, and nothing in Antogo links to it.</p>
      <div class="figs-controls">
        <Choice name="Speed" value={speed} set={setSpeed} all={[[0, 'Still'], [0.25, 'Quarter'], [0.5, 'Half'], [1, 'Normal']]} />
        <Choice name="Look" value={look} set={setLook} all={[['color', 'As the pictures'], ['calm', 'Grey'], ['dark', 'Dark tile']]} />
        <Choice name="Size" value={size} set={setSize} all={[[200, 'Small'], [360, 'Medium'], [560, 'Large']]} />
        <Choice name="What to watch" value={marks} set={setMarks} all={[[1, 'Shown'], [0, 'Hidden']]} />
        <Choice name="Today's pictures" value={was} set={setWas} all={[[1, 'Shown'], [0, 'Hidden']]} />
      </div>
      <div class="figs-grid" style={`--figs-w:${size}px`}>
        {MOVES.map((m) => {
          const e = EXERCISES.find((x) => x.id === m.id)!, p = picturesFor(m.id);
          return (
            <section class="panel" key={m.id} data-move={m.id}>
              <div class={`ex-tile fig-large${look === 'dark' ? ' on-dark' : ''}`}><Figure move={m} play={speed > 0} speed={speed || 1} marks={!!marks} look={look} label={`${e.name}. ${m.says}`} /></div>
              <h2 style="margin:12px 0 0">{e.name}</h2>
              <p class="fig-watch">{m.watch}</p>
              {size > 200 && <p class="faint small" style="margin:8px 0 0">{e.cue}</p>}
              {!!was && p.a && <div class="figs-was"><span class="ex-tile"><img src={p.a} alt={`${e.name}, today's start picture`} /></span>{p.b && <span class="ex-tile"><img src={p.b} alt={`${e.name}, today's finish picture`} /></span>}</div>}
            </section>
          );
        })}
      </div>
    </main>
  );
}
