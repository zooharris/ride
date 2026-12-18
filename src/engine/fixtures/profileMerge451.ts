// The profile merge exactly as build 451 (release of 11 Dec 2026, commit fe6b33f) has it, kept unchanged for the tests
// that show what a device still on that build does with what this build stores (profileMerge.test.ts). Not used by the app.
import type { Profile } from '../types';

/**
 * The rider's numbers, merged between devices one by one (1 Dec 2026).
 *
 * Until now the profile travelled as one whole and the copy written last won. But a device also writes its profile
 * on its own account (a weight arriving from the rider's service, a higher heart rate seen on a ride), and that
 * write made a copy that had sat unused for weeks the "newest": opened again, it put every number back to what it
 * held, and whatever had been set on another device since (breathing thresholds, a zone table) was gone, with
 * nothing said. Now each number carries the time it last changed, and a merge keeps, for each number, the one
 * changed last. A number removed on purpose is a change like any other.
 */

type Stamped = Profile & { id?: 'me'; changed?: Record<string, string> };
/** Not the rider's numbers: the record's own bookkeeping. */
const META = new Set(['id', 'updatedAt', 'changed']);
/** In `changed`, the time that stands for every number not listed: when the record was last written as a whole. */
export const REST = '*';

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const keysOf = (...ps: Array<object | undefined>) => [...new Set(ps.flatMap((p) => Object.keys(p ?? {})))].filter((k) => !META.has(k));
const at = (p: Stamped | undefined, k: string): string => p?.changed?.[k] ?? p?.changed?.[REST] ?? p?.updatedAt ?? '';

/**
 * The times to keep with a profile about to be saved: every number that differs from the stored copy is stamped
 * `now`; the rest keep the times they had. A record from before this (no times at all) keeps one time for all its
 * numbers: when it was last written.
 */
export function stampChanges(before: Stamped | undefined, after: Stamped, now: string): Record<string, string> {
  const changed: Record<string, string> = { ...(before?.changed ?? {}) };
  if (changed[REST] == null) changed[REST] = before?.updatedAt ?? '';
  const b = before as Record<string, unknown> | undefined, a = after as unknown as Record<string, unknown>;
  for (const k of keysOf(before, after)) if (!before || !same(b![k], a[k])) changed[k] = now;
  return changed;
}

/**
 * Two copies of the profile made one: each number from the copy that changed it last. Says whether the result
 * differs from each side, so the caller knows whether to store it here and whether to send it on.
 */
export function mergeProfile<T extends Stamped>(mine: T, theirs: T): { merged: T; changedHere: boolean; localNewer: boolean } {
  const m = mine as unknown as Record<string, unknown>, t = theirs as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const changed: Record<string, string> = {};
  const rest = [at(mine, REST + REST), at(theirs, REST + REST)].sort()[0] ?? '';       // the older of the two whole-record times
  for (const k of keysOf(mine, theirs)) {
    const am = at(mine, k), ath = at(theirs, k);
    // The later change wins. With the same time on both and different values, one side changed the number without
    // stamping it: a version of the app from before numbers carried times. Its record was then written later as a
    // whole, so the record written later is taken; and failing that, a fixed rule both devices reach alike.
    const whole = (theirs.updatedAt ?? '') === (mine.updatedAt ?? '') ? JSON.stringify(t[k] ?? null) > JSON.stringify(m[k] ?? null) : (theirs.updatedAt ?? '') > (mine.updatedAt ?? '');
    const takeTheirs = ath > am || (ath === am && !same(m[k], t[k]) && whole);
    const v = takeTheirs ? t[k] : m[k];
    if (v !== undefined) out[k] = v;
    const stamp = takeTheirs ? ath : am;
    if (stamp !== rest) changed[k] = stamp;
  }
  changed[REST] = rest;
  const updatedAt = [mine.updatedAt ?? '', theirs.updatedAt ?? ''].sort()[1] || undefined;
  const merged = { ...out, ...(mine.id ?? theirs.id ? { id: 'me' as const } : {}), ...(updatedAt ? { updatedAt } : {}), changed } as unknown as T;
  const numbers = (p: Stamped) => JSON.stringify(keysOf(p).sort().map((k) => [k, (p as unknown as Record<string, unknown>)[k] ?? null]));
  return { merged, changedHere: numbers(merged) !== numbers(mine), localNewer: numbers(merged) !== numbers(theirs) };
}
