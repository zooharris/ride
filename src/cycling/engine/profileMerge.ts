import type { Profile } from './types';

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
 * Where a copy's max heart rate came from (15 Dec 2026): typed by the rider (or set by a test, Settings or their
 * service: anything but the learning), learned from recordings, still unknown or estimated, or absent.
 */
export type MaxHrKind = 'typed' | 'learned' | 'unsure' | 'none';
export function maxHrKind(p: Pick<Profile, 'maxHr' | 'maxHrLearned' | 'unsure'> | undefined): MaxHrKind {
  if (!p || p.maxHr == null) return 'none';
  if (p.unsure?.maxHr) return 'unsure';
  return p.maxHrLearned != null && p.maxHrLearned === p.maxHr ? 'learned' : 'typed';
}
/** A stamp later than `than`, and not before now: what a device on an older build, which goes only by the later stamp, takes. */
const laterThan = (than: string, now: string): string => { const t = Date.parse(than); return Number.isFinite(t) && new Date(t + 1).toISOString() > now ? new Date(t + 1).toISOString() : now; };

/**
 * Two copies of the profile made one: each number from the copy that changed it last. Says whether the result
 * differs from each side, so the caller knows whether to store it here and whether to send it on.
 *
 * One exception (15 Dec 2026): a max heart rate the rider typed, on either device, wins over one learned from
 * recordings, or one still unknown or estimated from the setup, whichever changed last ("not known" is set only by the
 * setup, so it never stands for a later wish). A typed number that wins over a later learned one is stamped again, later than
 * that, so a device on an older build, which goes only by the later stamp, takes it too.
 */
export function mergeProfile<T extends Stamped>(mine: T, theirs: T, now: string = new Date().toISOString()): { merged: T; changedHere: boolean; localNewer: boolean } {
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
  // The rider's own max heart rate over a learned or unknown one, whichever changed last: with it the learned mark it carries
  // (none, or one it no longer equals), and "not known" taken off the max heart rate, so nothing learns over it again.
  let restamped: 'mine' | 'theirs' | undefined;
  const km = maxHrKind(mine), kt = maxHrKind(theirs);
  const yields = (k: MaxHrKind) => k === 'learned' || k === 'unsure';
  if ((km === 'typed' && yields(kt)) || (yields(km) && kt === 'typed')) {
    const win = km === 'typed' ? mine : theirs, lose = km === 'typed' ? theirs : mine;
    out.maxHr = win.maxHr;
    if (win.maxHrLearned != null) out.maxHrLearned = win.maxHrLearned; else delete out.maxHrLearned;
    const u = out.unsure as Profile['unsure'];
    if (u?.maxHr) { const { maxHr: _known, ...others } = u; if (Object.keys(others).length) out.unsure = others; else delete out.unsure; }
    // The three go together, under one stamp no earlier than any either side gave them, so a later round cannot part them.
    const keys = ['maxHr', 'maxHrLearned', 'unsure'];
    const latest = (p: Stamped) => keys.map((k) => at(p, k)).sort().pop() ?? '';
    if (at(win, 'maxHr') <= latest(lose)) { restamped = km === 'typed' ? 'mine' : 'theirs'; for (const k of keys) changed[k] = laterThan(latest(lose), now); }
    else { const stamp = [latest(win), latest(lose)].sort().pop()!; for (const k of keys) changed[k] = stamp; }
  }
  // The same for FTP, threshold heart rate and weight (22 Dec 2026): a number known on either device wins over one the
  // other's setup left unknown or estimated, however late that setup was. A new device whose rider answered "I don't know"
  // used to take a number away from all the others, a verified FTP among them.
  for (const [k, setOn] of [['ftp', 'ftpSetOn'], ['lthr', 'lthrSetOn'], ['weightKg', undefined]] as const) {
    const unknown = (p: Stamped) => !!p.unsure?.[k], known = (p: Stamped) => p[k] != null && !p.unsure?.[k];
    const win = known(mine) && unknown(theirs) ? mine : unknown(mine) && known(theirs) ? theirs : undefined;
    if (!win) continue;
    const lose = win === mine ? theirs : mine, w = win as unknown as Record<string, unknown>, keys = [k, 'unsure', ...(setOn ? [setOn] : [])];
    out[k] = w[k];
    if (setOn) { if (w[setOn] !== undefined) out[setOn] = w[setOn]; else delete out[setOn]; }
    const u = out.unsure as Profile['unsure'];
    if (u?.[k]) { const { [k]: _known, ...others } = u; if (Object.keys(others).length) out.unsure = others; else delete out.unsure; }
    const latest = keys.flatMap((x) => [at(win, x), at(lose, x), changed[x] ?? '']).sort().pop() ?? '';
    restamped = win === mine ? 'mine' : 'theirs';
    for (const x of keys) changed[x] = laterThan(latest, now);
  }
  changed[REST] = rest;
  const updatedAt = [mine.updatedAt ?? '', theirs.updatedAt ?? ''].sort()[1] || undefined;
  const merged = { ...out, ...(mine.id ?? theirs.id ? { id: 'me' as const } : {}), ...(updatedAt ? { updatedAt } : {}), changed } as unknown as T;
  const numbers = (p: Stamped) => JSON.stringify(keysOf(p).sort().map((k) => [k, (p as unknown as Record<string, unknown>)[k] ?? null]));
  // Stamped again here: kept here, and sent on, though the numbers are those of one side.
  return { merged, changedHere: numbers(merged) !== numbers(mine) || !!restamped, localNewer: numbers(merged) !== numbers(theirs) || !!restamped };
}
