/**
 * The loop of an exercise's key pictures (25 Dec 2026): start, middle, finish, middle, and round again, resting at the
 * start and the finish. Each picture gets a list of moments at which it is seen or not; the browser plays them by itself,
 * so nothing runs in the page while the loop plays.
 */
/**
 * How one picture becomes the next. `cut` changes it at once, and is what Antogo uses: looked at frame by frame, a soft
 * change shows two bodies and two heads for its whole length, because the poses are too far apart to melt together.
 */
export type Change = 'soft' | 'cut';
/** Milliseconds: the rest at the start and the finish, the time the middle is seen, and how long one picture takes to become the next. */
export const TIMES = { start: 1000, finish: 800, middle: 150, soft: 170, cut: 0 };

export interface Step { picture: number; from: number; to: number }
/** Which picture is fully seen, and when. Between one and the next lies the change. */
export function steps(pictures: number, change: Change): { all: Step[]; length: number } {
  if (pictures < 2) return { all: [{ picture: 0, from: 0, to: 1000 }], length: 1000 };
  // Out: from the start through every picture to the finish. Back: the same way.
  const order = [...Array(pictures).keys(), ...Array.from({ length: pictures - 2 }, (_, i) => pictures - 2 - i)], gap = change === 'soft' ? TIMES.soft : TIMES.cut;
  // A cut has no change of its own, so each picture is seen that much longer and both ways take the same time.
  const more = change === 'cut' ? TIMES.soft : 0;
  let t = 0; const all: Step[] = [];
  for (const picture of order) { const d = more + (picture === 0 ? TIMES.start : picture === pictures - 1 ? TIMES.finish : TIMES.middle); all.push({ picture, from: t, to: t + d }); t += d + gap; }
  return { all, length: t };
}

export interface Frame { offset: number; opacity: number; easing: string }
const IN = 'ease-out', HOLD = 'linear';
/**
 * The browser's keyframes for one picture. In a soft change the next picture comes in quickly and the last one leaves a
 * little later, so that the body stays solid and the background never shows through it.
 */
export function framesFor(picture: number, pictures: number, change: Change): Frame[] {
  const { all, length } = steps(pictures, change), out: Array<[number, number, string]> = [], gap = change === 'soft' ? TIMES.soft : 0;
  const mine = all.filter((s) => s.picture === picture);
  if (pictures < 2) return [{ offset: 0, opacity: 1, easing: HOLD }, { offset: 1, opacity: 1, easing: HOLD }];
  out.push([0, picture === 0 ? 1 : 0, HOLD]);
  for (const s of mine) {
    if (s.from > 0) out.push([s.from - gap, 0, change === 'soft' ? IN : HOLD], [change === 'soft' ? s.from - gap * 0.4 : s.from, 1, HOLD]);
    out.push([s.to + gap * 0.4, 1, change === 'soft' ? IN : HOLD], [s.to + gap, 0, HOLD]);
  }
  if (picture === 0) { out.push([length - gap, 0, change === 'soft' ? IN : HOLD], [length - gap * 0.4, 1, HOLD], [length, 1, HOLD]); } else out.push([length, 0, HOLD]);
  return out.map(([t, opacity, easing]) => ({ offset: Math.min(1, t / length), opacity, easing }));
}
