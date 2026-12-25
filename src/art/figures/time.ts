import type { Pose } from './body';

/**
 * An exercise's movement: key poses in time. Between two keys the numbers glide, starting and ending at rest; a key
 * marked `through` is passed without stopping, for a swing or a path that curves.
 */
export interface Key { at: number; pose: Pose; through?: true }
type Tree = { [k: string]: number | Tree } | number[];

/** A pose made from another with only what differs. Lists of numbers are replaced whole. */
export type Change<T> = { [K in keyof T]?: T[K] extends number[] | number | undefined ? T[K] : Change<NonNullable<T[K]>> };
export function but(a: Pose, change: Change<Pose>): Pose {
  const over = (x: unknown, y: unknown): unknown => {
    if (y === undefined) return x;
    if (Array.isArray(y) || typeof y !== 'object' || x === undefined) return y;
    const o: Record<string, unknown> = { ...(x as object) };
    for (const [k, v] of Object.entries(y as object)) o[k] = over(o[k], v);
    return o;
  };
  return over(a, change) as Pose;
}

/** One repetition: wait at the start, move, hold the finish, and return. The loop closes where it began. */
export function rep(start: Pose, finish: Pose, t: { wait?: number; go: number; hold?: number; back: number }): Key[] {
  const w = t.wait ?? 0.9, h = t.hold ?? 0.7;
  return [{ at: 0, pose: start }, { at: w, pose: start }, { at: w + t.go, pose: finish }, { at: w + t.go + h, pose: finish }, { at: w + t.go + h + t.back, pose: start }];
}

const zip = (a: unknown, b: unknown, f: (x: number, y: number, path: string) => number, path = ''): unknown => {
  if (typeof a === 'number') return f(a, typeof b === 'number' ? b : a, path);
  if (Array.isArray(a)) return a.map((x, i) => zip(x, (b as unknown[])?.[i], f, `${path}.${i}`));
  if (a && typeof a === 'object') return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, zip(v, (b as Record<string, unknown>)?.[k], f, `${path}.${k}`)]));
  return a;
};
const pick = (o: unknown, path: string): number => path.split('.').slice(1).reduce<unknown>((x, k) => (x as Tree as Record<string, unknown>)?.[k], o) as number;

export const lengthOf = (keys: Key[]): number => keys[keys.length - 1].at;

export function poseAt(keys: Key[], time: number): Pose {
  const T = lengthOf(keys), t = ((time % T) + T) % T;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].at <= t) i++;
  const A = keys[i], B = keys[i + 1], d = B.at - A.at || 1, s = (t - A.at) / d;
  if (A.pose === B.pose) return A.pose;
  // The speed at a key: none where it rests; the slope between its neighbours where it is passed through.
  const speed = (n: number, path: string): number => {
    const k = keys[n];
    if (!k.through) return 0;
    const p = keys[n - 1] ?? keys[keys.length - 2], q = keys[n + 1] ?? keys[1];
    const pa = keys[n - 1] ? p.at : p.at - T, qa = keys[n + 1] ? q.at : q.at + T;
    return (pick(q.pose, path) - pick(p.pose, path)) / (qa - pa);
  };
  const s2 = s * s, s3 = s2 * s;
  return zip(A.pose, B.pose, (a, b, path) => {
    if (a === b && !A.through && !B.through) return a;
    return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * d * speed(i, path) + (3 * s2 - 2 * s3) * b + (s3 - s2) * d * speed(i + 1, path);
  }) as Pose;
}
