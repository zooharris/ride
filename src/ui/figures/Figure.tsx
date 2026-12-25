import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { exerciseIdFor } from '../../engine/record';
import { shapesAt, windowFor, type Move, type Shape } from '../../art/figures/draw';
import { MOVE } from '../../art/figures/moves';
import { lengthOf } from '../../art/figures/time';
import './figures.css';

/** The drawn movement for an exercise, by its library id or name; nothing when it has none yet. */
export function moveFor(name: string, exerciseId?: string): Move | undefined {
  return MOVE.get(exerciseId ?? '') ?? MOVE.get(name) ?? MOVE.get(exerciseIdFor(name) ?? '');
}

const cls = (s: Shape): string => `f-${s.fill}${s.stroke ? ` s-${s.stroke}` : ''}`;
const markup = (m: Move, t: number, marks: boolean): string => shapesAt(m, t, marks).map((s) => `<path class="${cls(s)}" d="${s.d}"${s.w ? ` stroke-width="${s.w}"` : ''}/>`).join('');

/** Puts one moment's shapes into the paths already on the page, touching only what changed. */
export function paint(g: SVGGElement, shapes: Shape[]): void {
  while (g.childElementCount > shapes.length) g.lastElementChild!.remove();
  shapes.forEach((s, i) => {
    let p = g.children[i];
    if (!p) { p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g.appendChild(p); }
    const c = cls(s), w = s.w ? String(s.w) : null;
    if (p.getAttribute('class') !== c) p.setAttribute('class', c);
    if (p.getAttribute('stroke-width') !== w) { if (w) p.setAttribute('stroke-width', w); else p.removeAttribute('stroke-width'); }
    if (p.getAttribute('d') !== s.d) p.setAttribute('d', s.d);
  });
}

export function useLessMotion(): boolean {
  const q = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
  const [less, set] = useState(!!q?.matches);
  useEffect(() => { const on = () => set(!!q?.matches); q?.addEventListener?.('change', on); return () => q?.removeEventListener?.('change', on); }, []);
  return less;
}

export type FigureLook = 'color' | 'calm' | 'dark';
/**
 * One exercise, drawn. `at` seconds is the moment shown while it is still; `play` runs the repetition round and round,
 * only while it is on the screen. `label` is what a screen reader says: the whole movement, or '' beside its name.
 */
export function Figure({ move, at = move.start, play = false, speed = 1, marks = play, label, look = 'color' }: { move: Move; at?: number; play?: boolean; speed?: number; marks?: boolean; label?: string; look?: FigureLook }) {
  const g = useRef<SVGGElement>(null), time = useRef(at);
  const still = useMemo(() => markup(move, at, marks), [move, at, marks]);
  useEffect(() => {
    time.current = at;
  }, [move, at]);
  useEffect(() => {
    const el = g.current;
    if (!play || !el) return;
    let frame = 0, last = 0, shown = true;
    const step = (now: number) => {
      // A pause of the page (another tab, a sheet) is not jumped over: a long gap counts as one ordinary frame.
      if (last) time.current += Math.min(0.05, (now - last) / 1000) * speed;
      last = now; paint(el, shapesAt(move, time.current % lengthOf(move.keys), marks));
      frame = shown ? requestAnimationFrame(step) : 0;
    };
    const eye = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([e]) => { shown = e.isIntersecting; if (shown && !frame) { last = 0; frame = requestAnimationFrame(step); } });
    eye?.observe(el.ownerSVGElement!);
    frame = requestAnimationFrame(step);
    return () => { shown = false; cancelAnimationFrame(frame); eye?.disconnect(); };
  }, [move, play, speed, marks]);
  return (
    <svg class={`fig fig-${look}`} viewBox={windowFor(move)} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}>
      <g ref={g} dangerouslySetInnerHTML={{ __html: still }} />
    </svg>
  );
}

/**
 * The movement large, for an exercise's own page: it plays, with a button to stop it, and the one thing to watch under
 * it. A rider who has asked their device for less motion sees the start and the finish side by side, still.
 */
export function MovingFigure({ name, move }: { name: string; move: Move }) {
  const less = useLessMotion();
  const [on, setOn] = useState(true);
  if (less && move.finish !== undefined) return (
    <>
      <div class="ex-big two">
        <figure><div class="ex-tile"><Figure move={move} label={`${name}, start`} /></div><figcaption>start</figcaption></figure>
        <figure><div class="ex-tile"><Figure move={move} at={move.finish} label={`${name}, finish. ${move.says}`} /></div><figcaption>finish</figcaption></figure>
      </div>
      <p class="fig-watch">{move.watch}</p>
    </>
  );
  return (
    <div class="fig-moving">
      <div class="ex-tile fig-large"><Figure move={move} play={on && !less} marks label={`${name}. ${move.says}`} />
        {!less && <button type="button" class="fig-pause" onClick={() => setOn(!on)} aria-label={on ? 'Pause the movement' : 'Play the movement'}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">{on ? <path d="M3 2h3v10H3zM8 2h3v10H8z" /> : <path d="M3.5 1.5l8 5.5-8 5.5z" />}</svg>
        </button>}
      </div>
      <p class="fig-watch">{move.watch}</p>
    </div>
  );
}
