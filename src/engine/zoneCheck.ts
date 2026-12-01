/**
 * "Are my zones right?", judged from steady riding only (29 Nov 2026). Each steady stretch is one point: the power held
 * and the heart rate once settled. A line through the points gives the rider's heart rate at each power, and where it
 * crosses a power-zone boundary it is set beside the heart-rate boundary of the same number. The page reports the gap;
 * it does not say which boundary is misplaced. Short efforts are never part of it.
 */

export interface SteadyPoint { watts: number; hr: number; /** Seconds into its ride. */ at: number; len: number; id?: string; date?: string }

/** Stretches that begin after this many seconds of a ride are shown but kept out of the line: heart rate drifts up late in long rides. */
export const EARLY_SECONDS = 5400;
/** A gap larger than this many beats is called out; a boundary is judged with at least this many early stretches within NEAR of its watts; the line needs LINE_MIN early stretches spanning LINE_SPAN watts. Stated general rules. */
export const GAP_BEATS = 5, NEAR_COUNT = 5, NEAR = 0.1, LINE_MIN = 8, LINE_SPAN = 40;

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export interface SteadyLine { slope: number; at0: number; from: number; to: number; n: number }

/**
 * The line through the early points: the median of the slopes between every pair of points (so one odd stretch cannot
 * tilt it), and the median height that goes with it. Undefined with too few points or too narrow a spread of power.
 */
export function steadyLine(points: SteadyPoint[]): SteadyLine | undefined {
  const early = points.filter((p) => p.at < EARLY_SECONDS);
  if (early.length < LINE_MIN) return undefined;
  const ws = early.map((p) => p.watts), from = Math.min(...ws), to = Math.max(...ws);
  if (to - from < LINE_SPAN) return undefined;
  const slopes: number[] = [];
  for (let i = 0; i < early.length; i++) for (let j = i + 1; j < early.length; j++) { const dw = early[j].watts - early[i].watts; if (Math.abs(dw) >= 10) slopes.push((early[j].hr - early[i].hr) / dw); }
  if (!slopes.length) return undefined;
  const slope = median(slopes);
  if (!(slope > 0)) return undefined;
  return { slope, at0: median(early.map((p) => p.hr - slope * p.watts)), from, to, n: early.length };
}

export const hrOnLine = (l: SteadyLine, watts: number) => l.at0 + l.slope * watts;

export interface BoundaryCheck { name: string; watts: number; set: number; settles?: number; gap?: number; near: number; reading: 'agree' | 'disagree' | 'few' | 'beyond'; tentative?: boolean }

/**
 * Each boundary read off the line. `boundaries` are the power boundaries up to threshold with the heart-rate boundary
 * set for each. One is judged when it lies inside the power the early points span and enough of them lie near it.
 */
export function checkBoundaries(points: SteadyPoint[], line: SteadyLine | undefined, boundaries: Array<{ name: string; watts: number; hr: number }>): BoundaryCheck[] {
  const early = points.filter((p) => p.at < EARLY_SECONDS);
  return boundaries.map((b) => {
    const near = early.filter((p) => Math.abs(p.watts - b.watts) <= NEAR * b.watts).length;
    if (!line) return { name: b.name, watts: b.watts, set: b.hr, near, reading: 'few' as const };
    if (b.watts < line.from * (1 - NEAR) || b.watts > line.to * (1 + NEAR)) return { name: b.name, watts: b.watts, set: b.hr, near, reading: 'beyond' as const };
    const settles = Math.round(hrOnLine(line, b.watts)), gap = settles - Math.round(b.hr);
    // Judged on what there is (1 Dec 2026); fewer than NEAR_COUNT stretches near the boundary makes it tentative, not unjudged.
    return { name: b.name, watts: b.watts, set: b.hr, settles, gap, near, tentative: near < NEAR_COUNT, reading: Math.abs(gap) > GAP_BEATS ? 'disagree' as const : 'agree' as const };
  });
}
