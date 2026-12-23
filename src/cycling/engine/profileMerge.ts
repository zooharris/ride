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
const META = new Set(['id', 'updatedAt', 'changed', 'removed']);

/**
 * The rider's thresholds and zone tables, by what stands or falls together (22 Dec 2026). None of them is ever lost
 * as a side effect: a copy that lacks one says nothing about it, whatever its date. A device on an older version, or
 * one that had lost them, writes the whole profile when its weight changes; until now that record was the latest word
 * on every number, the ones it did not have included, and breathing thresholds set elsewhere went from every device.
 * One goes only when the rider removes it, which leaves a mark of its own (`removed`, with the time).
 */
export const THRESHOLD_GROUPS: ReadonlyArray<{ words: string; keys: ReadonlyArray<keyof Profile> }> = [
  { words: 'FTP', keys: ['ftp', 'ftpSetOn'] },
  { words: 'threshold heart rate on the bike', keys: ['lthr', 'lthrSetOn'] },
  { words: 'threshold heart rate on foot', keys: ['footLthr'] },
  { words: 'max heart rate', keys: ['maxHr', 'maxHrLearned'] },
  { words: 'threshold run pace', keys: ['thresholdPaceSec'] },
  { words: 'first breathing threshold', keys: ['vt1Ve'] },
  { words: 'second breathing threshold', keys: ['vt2Ve'] },
  { words: 'power zones', keys: ['powerZonePcts', 'powerZoneWatts', 'powerZoneMode'] },
  { words: 'heart-rate zones on the bike', keys: ['hrZonePcts', 'hrZoneTops', 'hrZoneMode'] },
  { words: 'heart-rate zones on foot', keys: ['footHrZonePcts', 'footHrZoneTops', 'footHrZoneMode'] },
  { words: 'breathing zones', keys: ['breathZonePcts', 'breathZoneTops', 'breathZoneMode'] },
];
/** Every number the rule covers. The learned mark on a max heart rate is not one: it goes when the rider types their own. */
export const THRESHOLD_KEYS: ReadonlyArray<string> = [...THRESHOLD_GROUPS.flatMap((g) => g.keys as string[]), 'breathSetOn'].filter((k) => k !== 'maxHrLearned');
const KEEP = new Set(THRESHOLD_KEYS);
/** A value that is there: not absent, not blank, not zero, not an empty table. */
export const has = (v: unknown): boolean => v != null && v !== 0 && v !== '' && !(typeof v === 'number' && Number.isNaN(v)) && !(Array.isArray(v) && !v.length);
const UNSURE = ['ftp', 'lthr', 'maxHr', 'weightKg'] as const;
const SET_ON: Partial<Record<string, 'ftpSetOn' | 'lthrSetOn'>> = { ftp: 'ftpSetOn', lthr: 'lthrSetOn' };
type Loose = Record<string, unknown>;
const withoutUnsure = (o: Loose, k: string): void => {
  const u = o.unsure as Record<string, unknown> | undefined;
  if (!u?.[k]) return;
  const { [k]: _known, ...others } = u;
  if (Object.keys(others).length) o.unsure = others; else delete o.unsure;
};

/**
 * A profile about to be saved over `before`, with every threshold it lacks put back, except those the rider removes
 * by this very save. A number the rider knows is likewise never replaced by "not known" or an estimate from a setup.
 */
export function keepThresholds<T extends Stamped>(before: Stamped | undefined, after: T, removes: readonly string[] = []): T {
  if (!before) return after;
  const b = before as unknown as Loose, out = { ...after } as unknown as Loose;
  for (const k of THRESHOLD_KEYS) if (has(b[k]) && !has(out[k]) && !removes.includes(k)) out[k] = b[k];
  for (const k of UNSURE) if (has(b[k]) && !before.unsure?.[k] && after.unsure?.[k]) {
    out[k] = b[k];
    const on = SET_ON[k];
    if (on) { if (b[on] !== undefined) out[on] = b[on]; else delete out[on]; }
    withoutUnsure(out, k);
  }
  return out as unknown as T;
}

/** The marks of what the rider has removed, after a save: this save's removals added, and the mark gone from anything there again. */
export function removalMarks(before: Stamped | undefined, after: Stamped, removes: readonly string[], now: string): Record<string, string> | undefined {
  const b = (before ?? {}) as unknown as Loose, a = after as unknown as Loose, out: Record<string, string> = {};
  for (const [k, at] of Object.entries(before?.removed ?? {})) if (!has(a[k])) out[k] = at;
  for (const k of removes) if (KEEP.has(k) && has(b[k]) && !has(a[k])) out[k] = now;
  return Object.keys(out).length ? out : undefined;
}

/**
 * A backup's profile, made ready to put in place of this device's: what the backup has replaces what is here; a
 * threshold it lacks (or knew only as "not known") is kept from here, and named, so the rider can be told.
 */
export function restoredProfile<T extends Stamped>(here: Stamped | undefined, backup: T): { profile: T; kept: string[] } {
  const out = { ...backup } as unknown as Loose, kept: string[] = [];
  delete out.removed;
  if (!here) return { profile: out as unknown as T, kept };
  const h = here as unknown as Loose, changed: Record<string, string> = { ...(backup.changed ?? {}) };
  const take = (keys: readonly string[]) => { for (const k of keys) if (h[k] !== undefined) { out[k] = h[k]; changed[k] = at(here, k); } else delete out[k]; };
  for (const g of THRESHOLD_GROUPS) {
    const main = g.keys[0], values = g.keys.filter((k) => !/Mode$|SetOn$|Learned$/.test(k));
    const unsure = (p: Stamped) => !!p.unsure?.[main as typeof UNSURE[number]];
    if (!values.some((k) => has(h[k])) || unsure(here)) continue;
    if (values.some((k) => has(out[k])) && !unsure(backup)) continue;
    take(g.keys as readonly string[]);
    withoutUnsure(out, main);
    kept.push(g.words);
  }
  if (!has(out.breathSetOn) && has(h.breathSetOn) && (has(out.vt1Ve) || has(out.vt2Ve))) take(['breathSetOn']);
  // A record from before numbers carried times keeps the one time it had for all the rest.
  if (kept.length) { if (changed[REST] == null) changed[REST] = backup.updatedAt ?? ''; out.changed = changed; }
  return { profile: out as unknown as T, kept };
}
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
  const removed: Record<string, string> = { ...(mine.removed ?? {}) };
  for (const [k, when] of Object.entries(theirs.removed ?? {})) if (!removed[k] || removed[k] < when) removed[k] = when;
  // Stamped again here: kept here, and sent on, though the numbers are those of one side.
  let restamped = false, sayWhole = false;
  const rest = [at(mine, REST + REST), at(theirs, REST + REST)].sort()[0] ?? '';       // the older of the two whole-record times
  for (const k of keysOf(mine, theirs)) {
    const am = at(mine, k), ath = at(theirs, k);
    if (KEEP.has(k)) {
      const here = has(m[k]), there = has(t[k]);
      if (!here && !there) continue;
      let win: Stamped | undefined;
      if (here !== there) {
        win = here ? mine : theirs;
        // Removed by the rider, and not set again since: a record written later as a whole is not the rider setting it.
        const set = win.changed?.[k] ?? win.changed?.[REST];
        if (removed[k] && !(set && set > removed[k])) { changed[k] = [removed[k], at(win, k)].sort()[1]; continue; }
      }
      // A device on a version from before numbers carried times says only when it last wrote its whole record. That is
      // no word on a number another device knows the rider changed.
      else if (!same(m[k], t[k]) && !mine.changed !== !theirs.changed) { const s = mine.changed ? mine : theirs; if (s.changed![k]) win = s; }
      if (win) {
        const lose = win === mine ? theirs : mine;
        out[k] = (win as unknown as Loose)[k];
        let stamp = at(win, k);
        // Later than the copy without it, so a device on an older version, which goes only by the later time, takes it too.
        if (at(lose, k) >= stamp) { stamp = laterThan(at(lose, k), now); restamped = true; if (!lose.changed) sayWhole = true; }
        if (stamp !== rest) changed[k] = stamp;
        continue;
      }
    }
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
    if (at(win, 'maxHr') <= latest(lose)) { restamped = true; for (const k of keys) changed[k] = laterThan(latest(lose), now); }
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
    restamped = true;
    for (const x of keys) changed[x] = laterThan(latest, now);
  }
  changed[REST] = rest;
  const later = [mine.updatedAt ?? '', theirs.updatedAt ?? ''].sort()[1] || undefined;
  // A version from before 1 December takes a whole record, and only one written later than its own.
  const updatedAt = sayWhole && later ? laterThan(later, now) : later;
  for (const k of Object.keys(removed)) if (has(out[k])) delete removed[k];
  const merged = { ...out, ...(mine.id ?? theirs.id ? { id: 'me' as const } : {}), ...(updatedAt ? { updatedAt } : {}), ...(Object.keys(removed).length ? { removed } : {}), changed } as unknown as T;
  const numbers = (p: Stamped) => JSON.stringify([keysOf(p).sort().map((k) => [k, (p as unknown as Record<string, unknown>)[k] ?? null]).filter(([, v]) => v != null), Object.entries(p.removed ?? {}).sort()]);
  return { merged, changedHere: numbers(merged) !== numbers(mine) || restamped, localNewer: numbers(merged) !== numbers(theirs) || restamped };
}
