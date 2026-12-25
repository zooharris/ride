import { useEffect, useState } from 'preact/hooks';
import type { Exercise } from '../engine/types';
import { picturesFor as oldPicturesFor, type Pictures } from '../art/pictures';
import { MOVING_ON } from '../art/moving/on';
import { keyPicturesFor } from '../art/moving/pictures';
import { MovingPictures } from './moving/MovingPictures';
import { FIGURES_ON } from '../art/figures/on';
import { Figure, moveFor, MovingFigure } from './figures/Figure';

/** The new pictures of an exercise, once their switch is on and they are there; nothing while it is off. */
export const fresh = (name: string, exerciseId?: string) => (MOVING_ON ? keyPicturesFor(name, exerciseId) : undefined);
/** The still pictures: the new ones where there are any, today's otherwise. */
export function picturesFor(name: string, exerciseId?: string): Pictures { const k = fresh(name, exerciseId); return k ? { a: k.a, b: k.b } : oldPicturesFor(name, exerciseId); }
/** The start picture for a list, in its small size. */
const listPicture = (name: string, exerciseId?: string) => fresh(name, exerciseId)?.small ?? oldPicturesFor(name, exerciseId).a;

/** The figure drawn for an exercise, once the switch is on; nothing while it is off. */
export const drawn = (name: string, exerciseId?: string) => (FIGURES_ON ? moveFor(name, exerciseId) : undefined);

/**
 * An exercise's start and finish pictures on light tiles, with "start" and
 * "finish" under them; one tile and no caption for an exercise that holds
 * still. Tapping a picture opens it larger with its cue. Nothing at all when
 * the exercise has no picture.
 */
export function ExercisePictures({ name, exerciseId, cue }: { name: string; exerciseId?: string; cue?: string }) {
  const p = picturesFor(name, exerciseId);
  const [open, setOpen] = useState(false);
  const m = drawn(name, exerciseId);
  if (m) {
    const still = (at: number, alt: string) => <button type="button" class="ex-tile ex-tile-btn" onClick={() => setOpen(true)} aria-label={`${alt}: see the movement`}><Figure move={m} at={at} /></button>;
    return (
      <div class="ex-pics">
        {m.finish !== undefined ? (
          <>
            <figure>{still(m.start, `${name}, start`)}<figcaption>start</figcaption></figure>
            <span class="ex-arrow" aria-hidden="true">→</span>
            <figure>{still(m.finish, `${name}, finish`)}<figcaption>finish</figcaption></figure>
          </>
        ) : still(m.start, name)}
        {open && <PictureSheet name={name} exerciseId={exerciseId} cue={cue} onClose={() => setOpen(false)} />}
      </div>
    );
  }
  if (!p.a) return null;
  const tile = (src: string, alt: string) => (
    <button type="button" class="ex-tile ex-tile-btn" onClick={() => setOpen(true)} aria-label={`${alt}: see it larger`}>
      <img src={src} alt={alt} width={120} height={120} decoding="async" />
    </button>
  );
  return (
    <div class="ex-pics">
      {p.b ? (
        <>
          <figure>{tile(p.a, `${name}, start`)}<figcaption>start</figcaption></figure>
          <span class="ex-arrow" aria-hidden="true">→</span>
          <figure>{tile(p.b, `${name}, finish`)}<figcaption>finish</figcaption></figure>
        </>
      ) : tile(p.a, name)}
      {open && <PictureSheet name={name} exerciseId={exerciseId} cue={cue} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The pictures as large as the sheet allows, with the cue under them. Escape or a tap outside closes it. */
export function PictureSheet({ name, exerciseId, cue, onClose }: { name: string; exerciseId?: string; cue?: string; onClose: () => void }) {
  const p = picturesFor(name, exerciseId), m = drawn(name, exerciseId), k = fresh(name, exerciseId);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div class="modal-bg" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div class="modal" onClick={(e) => e.stopPropagation()} style="max-width:560px" role="dialog" aria-label={name}>
        <div class="row between" style="margin-bottom:12px;gap:12px"><h2>{name}</h2><button class="btn sm quiet" onClick={onClose}>Close</button></div>
        {m ? <MovingFigure name={name} move={m} /> : k ? <MovingPictures name={name} pictures={k} says={cue} /> : <div class={p.b ? 'ex-big two' : 'ex-big'}>
          {p.a && <figure><div class="ex-tile"><img src={p.a} alt={p.b ? `${name}, start` : name} width={384} height={384} /></div>{p.b && <figcaption>start</figcaption>}</figure>}
          {p.b && <figure><div class="ex-tile"><img src={p.b} alt={`${name}, finish`} width={384} height={384} /></div><figcaption>finish</figcaption></figure>}
        </div>}
        {cue && <p class="small" style="margin-top:12px;line-height:1.45">{cue}</p>}
      </div>
    </div>
  );
}

/**
 * A session's exercises as a strip of start pictures: the first `max` that have
 * one, then a "+N" tile for the rest that have one. Exercises without a picture
 * are skipped. `fill` shares the width equally (Library cards); otherwise the
 * tiles are a fixed size (Today). `under` puts it on a line of its own under a
 * calendar-style row, lined up with the row's text.
 */
export function PictureStrip({ exercises, max, fill = false, under = false }: { exercises: Pick<Exercise, 'name'>[]; max: number; fill?: boolean; under?: boolean }) {
  const pics = exercises.map((e) => ({ name: e.name, src: listPicture(e.name), m: drawn(e.name) })).filter((p) => p.src || p.m);
  if (!pics.length) return null;
  const more = pics.length - max;
  return (
    <div class={`ex-strip${fill ? ' fill' : ''}${under ? ' under' : ''}`}>
      {pics.slice(0, max).map((p, i) => <span class="ex-tile" key={i} title={p.name}>{p.m ? <Figure move={p.m} label={p.name} /> : <img src={p.src} alt={p.name} width={80} height={80} loading="lazy" decoding="async" />}</span>)}
      {more > 0 && <span class="ex-tile ex-more" title={pics.slice(max).map((p) => p.name).join(', ')} aria-label={`and ${more} more`}>+{more}</span>}
    </div>
  );
}

/** How many of these exercises have a picture. */
export const picturedCount = (exercises: Pick<Exercise, 'name'>[]): number => exercises.filter((e) => picturesFor(e.name).a || drawn(e.name)).length;

/** A small start-pose tile for a list row (builder, done record); nothing when the exercise has no picture. */
export function ExThumb({ name, exerciseId, size }: { name: string; exerciseId?: string; size: 36 | 44 }) {
  const a = listPicture(name, exerciseId), m = drawn(name, exerciseId);
  if (m) return <span class="ex-tile ex-thumb" style={`width:${size}px;height:${size}px`}><Figure move={m} /></span>;
  if (!a) return null;
  return <span class="ex-tile ex-thumb" style={`width:${size}px;height:${size}px`}><img src={a} alt="" width={size} height={size} loading="lazy" decoding="async" /></span>;
}
