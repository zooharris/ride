import { useState } from 'preact/hooks';
import { picturesFor } from '../../art/pictures';
import { keyPicturesFor } from '../../art/moving/pictures';
import type { Change } from '../../art/moving/loop';
import { EXERCISES } from '../../library/strength';
import { MovingPictures } from './MovingPictures';

/** The ten exercises made first. */
export const FIRST_TEN = ['bw-squat', 'db-rdl', 'pushup', 'one-arm-row', 'plank', 'kb-swing', 'pallof', 'cable-woodchop', 'leg-press', 'ball-hamstring-curl'];

function Choice<T extends string | number>({ name, value, all, set }: { name: string; value: T; all: Array<[T, string]>; set: (v: T) => void }) {
  return (
    <div><div class="small muted" style="margin-bottom:4px">{name}</div>
      <div class="seg" role="group" aria-label={name}>{all.map(([v, w]) => <button key={v} class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => set(v)}>{w}</button>)}</div>
    </div>
  );
}
/** A sample for the owner (25 Dec 2026), at #/dev/moving: the loop with whatever pictures there are. Nothing in Antogo links here. */
export function MovingPage() {
  const [change, setChange] = useState<Change>('cut'), [speed, setSpeed] = useState(1);
  return (
    <main class="mv-page">
      <h1>Exercise pictures that move: a sample</h1>
      <p class="muted" style="max-width:70ch">These are the first ten exercises. Each one plays its new pictures when they are ready, and today’s start and finish pictures until then. This page is for review only, and nothing in Antogo links to it.</p>
      <div class="mv-controls">
        <Choice name="From one picture to the next" value={change} set={setChange} all={[['cut', 'Direct'], ['soft', 'Soft']]} />
        <Choice name="Speed" value={speed} set={setSpeed} all={[[0.5, 'Half'], [1, 'Normal']]} />
      </div>
      <div class="mv-grid">
        {FIRST_TEN.map((id) => {
          const e = EXERCISES.find((x) => x.id === id)!, fresh = keyPicturesFor(id), old = picturesFor(id), p = fresh ?? (old.a ? { a: old.a, b: old.b } : undefined);
          return (
            <section class="panel" key={id} data-exercise={id}>
              {p ? <MovingPictures name={e.name} pictures={p} says={e.cue} change={change} speed={speed} /> : <div class="ex-tile" style="width:100%;height:auto;aspect-ratio:1;display:flex;align-items:center;justify-content:center;color:#454D5A">No picture yet</div>}
              <h2 style="margin:12px 0 0">{e.name}</h2>
              <p class="faint small" style="margin:4px 0 0">{fresh ? 'New pictures' : p ? 'Today’s pictures' : 'Its first pictures come with the new set.'}</p>
              <p class="small" style="margin:8px 0 0">{e.cue}</p>
            </section>
          );
        })}
      </div>
    </main>
  );
}
