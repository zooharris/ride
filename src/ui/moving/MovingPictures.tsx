import { useEffect, useRef, useState } from 'preact/hooks';
import type { KeyPictures } from '../../art/moving/pictures';
import { framesFor, steps, type Change } from '../../art/moving/loop';
import './moving.css';

export function useLessMotion(): boolean {
  const q = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
  const [less, set] = useState(!!q?.matches);
  useEffect(() => { const on = () => set(!!q?.matches); q?.addEventListener?.('change', on); return () => q?.removeEventListener?.('change', on); }, []);
  return less;
}

/**
 * An exercise's key pictures as a loop. It starts when every picture is ready, plays only while it is on the screen, and
 * has a button to stop it. A rider who asked their device for less motion sees the start and the finish side by side.
 * `says` is the exercise in words, for a rider who cannot see it.
 */
export function MovingPictures({ name, pictures: p, says, change = 'cut', speed = 1 }: { name: string; pictures: Pick<KeyPictures, 'a' | 'm' | 'b'>; says?: string; change?: Change; speed?: number }) {
  const less = useLessMotion(), [on, setOn] = useState(true), box = useRef<HTMLDivElement>(null), playing = useRef<Animation[]>([]), seen = useRef(true);
  const all = [p.a, p.m, p.b].filter((x): x is string => !!x), key = all.join(' '), moves = all.length > 1 && !less;
  // Read when it is needed, so that a tap on the button before the pictures are ready counts.
  const wanted = useRef(on); wanted.current = on;
  const go = () => { for (const a of playing.current) { if (wanted.current && seen.current) a.play(); else a.pause(); } };
  useEffect(() => {
    const el = box.current; if (!moves || !el || !el.animate) return;
    let gone = false; const imgs = [...el.querySelectorAll('img')];
    const eye = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; go(); });
    void Promise.all(imgs.map((i) => i.decode())).then(() => {
      if (gone) return;
      const { length } = steps(imgs.length, change);
      playing.current = imgs.map((img, i) => { const a = img.animate(framesFor(i, imgs.length, change) as unknown as Keyframe[], { duration: length, iterations: Infinity }); a.playbackRate = speed; a.pause(); return a; });
      // One clock for all of them, so that they never drift apart.
      const now = document.timeline.currentTime; if (wanted.current && seen.current) for (const a of playing.current) { a.play(); a.startTime = now; }
      eye?.observe(el);
    }, () => { /* A picture that cannot be read: the start stays in view. */ });
    return () => { gone = true; eye?.disconnect(); for (const a of playing.current) a.cancel(); playing.current = []; };
  }, [key, moves, change, speed]);
  useEffect(() => { go(); }, [on]);
  if (less && p.b) return (
    <div class="ex-big two">
      <figure><div class="ex-tile"><img src={p.a} alt={`${name}, start`} width={384} height={384} /></div><figcaption>start</figcaption></figure>
      <figure><div class="ex-tile"><img src={p.b} alt={`${name}, finish`} width={384} height={384} /></div><figcaption>finish</figcaption></figure>
    </div>
  );
  return (
    <div class="mv">
      <div class="ex-tile" ref={box} role="img" aria-label={says ? `${name}. ${says}` : name}>{all.map((src) => <img key={src} src={src} alt="" width={768} height={768} decoding="async" />)}</div>
      {moves && <button type="button" class="mv-pause" onClick={() => setOn(!on)} aria-label={on ? 'Pause the movement' : 'Play the movement'}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">{on ? <path d="M3 2h3v10H3zM8 2h3v10H8z" /> : <path d="M3.5 1.5l8 5.5-8 5.5z" />}</svg>
      </button>}
    </div>
  );
}
