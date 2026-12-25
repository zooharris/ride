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
const META = new Set(['id', 'updatedAt', 'changed', 'removed', 'setAt']);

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
 * by this very save. A number the rider knows is likewise never replaced by "not known" or an estimate from a setup:
 * it is not known again only when they say so themselves (24 Dec 2026), which is a removal like the others.
 */
export function keepThresholds<T extends Stamped>(before: Stamped | undefined, after: T, removes: readonly string[] = []): T {
  if (!before) return after;
  const b = before as unknown as Loose, out = { ...after } as unknown as Loose;
  for (const k of THRESHOLD_KEYS) if (has(b[k]) && !has(out[k]) && !removes.includes(k)) out[k] = b[k];
  // A profile from the app holds 0 for a number not known (engine/known, onlyKnown): the record keeps the stand-in it had.
  for (const k of UNSURE) if (has(b[k]) && !has(out[k]) && before.unsure?.[k]) out[k] = b[k];
  for (const k of UNSURE) if (has(b[k]) && !before.unsure?.[k] && after.unsure?.[k] && !removes.includes(k)) {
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
  for (const k of removes) if ((KEEP.has(k) || k === 'weightKg') && has(b[k]) && !has(a[k])) out[k] = now;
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
  const h = here as unknown as Loose, changed: Record<string, string> = { ...(backup.changed ?? {}) }, setAt: Notes = { ...(backup.setAt ?? {}) };
  const take = (keys: readonly string[]) => { for (const k of keys) if (h[k] !== undefined) { out[k] = h[k]; changed[k] = at(here, k); note(setAt, k, rawSet(here, k), changed[k]); } else delete out[k]; };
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
  if (kept.length) { if (changed[REST] == null) changed[REST] = backup.updatedAt ?? ''; out.changed = changed; withNotes(out, setAt); }
  return { profile: out as unknown as T, kept };
}
/** In `changed`, the time that stands for every number not listed: when the record was last written as a whole. */
export const REST = '*';

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const keysOf = (...ps: Array<object | undefined>) => [...new Set(ps.flatMap((p) => Object.keys(p ?? {})))].filter((k) => !META.has(k));
const at = (p: Stamped | undefined, k: string): string => p?.changed?.[k] ?? p?.changed?.[REST] ?? p?.updatedAt ?? '';

/**
 * When a number was really set (23 Dec 2026). The time in `changed` does two jobs that can part: it says when the number
 * changed, and it is all a device on an older version goes by. A number that wins over a copy with a later time has to
 * go out with a later time still, or that device would not take it; and that time, "now", then beat a third device's
 * number, set after this one but before now. So a number sent out under such a time keeps beside it, in `setAt`, when it
 * was really set, and every comparison here goes by that. The note names the time it explains: once the number changes
 * again, on any version of the app, the times no longer match and the note says nothing.
 *
 * `atMost`: not known. All that is known is when a record that already held the number was written as a whole.
 */
type Notes = NonNullable<Profile['setAt']>;
interface SetTime { at: string; known: boolean }
function rawSet(p: Stamped, k: string): SetTime {
  const stamp = p.changed?.[k], n = p.setAt?.[k];
  if (stamp == null) return { at: at(p, k), known: false };
  return n && n.stamp === stamp ? { at: n.at, known: !n.atMost } : { at: stamp, known: true };
}
/** The day kept beside FTP and threshold heart rate says when they were set where nothing else does. */
const DAY_OF: Partial<Record<string, 'ftpSetOn' | 'lthrSetOn'>> = { ftp: 'ftpSetOn', ftpSetOn: 'ftpSetOn', lthr: 'lthrSetOn', lthrSetOn: 'lthrSetOn' };
/** When a threshold or zone table was set, as well as this copy can tell. A time not known never outranks one that is. */
export function setTime(p: Stamped, k: string, raw: SetTime = rawSet(p, k)): SetTime {
  const day = DAY_OF[k] && p[DAY_OF[k]!];
  return raw.known || !day ? raw : { at: day, known: true };
}
/** Below zero: `a` was set before `b`, as far as can be told. */
const compareSet = (a: SetTime, b: SetTime): number => Number(a.known) - Number(b.known) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
/** Keep, or drop, the note for a number that carries the time `stamp`: only a time that does not speak for itself has one. */
function note(notes: Notes, k: string, raw: SetTime, stamp: string): void {
  if (raw.known && raw.at === stamp) delete notes[k];
  else notes[k] = { at: raw.at, stamp, ...(raw.known ? {} : { atMost: true as const }) };
}
/**
 * The notes laid on a record, under a time of their own in `changed`: a device on a version that does not know them keeps
 * them like any number, by the later time, and so hands them on with the numbers they belong to.
 */
function withNotes(out: Loose, notes: Notes): void {
  const changed = out.changed as Record<string, string>;
  for (const [k, n] of Object.entries(notes)) if (changed[k] !== n.stamp) delete notes[k];
  const last = Object.values(notes).map((n) => n.stamp).sort().pop();
  if (last != null) { out.setAt = notes; changed.setAt = last; } else { delete out.setAt; delete changed.setAt; }
}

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
  const m = mine as unknown as Loose, t = theirs as unknown as Loose;
  const out: Loose = {};
  const changed: Record<string, string> = {}, setAt: Notes = {};
  const removed: Record<string, string> = { ...(mine.removed ?? {}) };
  for (const [k, when] of Object.entries(theirs.removed ?? {})) if (!removed[k] || removed[k] < when) removed[k] = when;
  // Stamped again here: kept here, and sent on, though the numbers are those of one side.
  const again = new Set<string>();
  let sayWhole = false;
  const rest = [at(mine, REST + REST), at(theirs, REST + REST)].sort()[0] ?? '';       // the older of the two whole-record times
  for (const k of keysOf(mine, theirs)) {
    const am = at(mine, k), ath = at(theirs, k), equal = same(m[k], t[k]), keep = KEEP.has(k);
    let rm = rawSet(mine, k), rt = rawSet(theirs, k);
    // The same number under the same time, and only one copy still has the note that explains it (the other has been
    // through a version that dropped it): the note holds for both.
    if (equal && am === ath && mine.changed?.[k] != null && theirs.changed?.[k] != null) {
      if (mine.setAt?.[k]?.stamp === am) rt = rm; else if (theirs.setAt?.[k]?.stamp === am) rm = rt;
    }
    let takeTheirs: boolean, tie = false;
    if (keep && has(m[k]) !== has(t[k])) {
      // A copy that lacks it says nothing about it, whatever its date.
      takeTheirs = has(t[k]);
      const win = takeTheirs ? theirs : mine, set = setTime(win, k, takeTheirs ? rt : rm);
      // Removed by the rider, and not set again since: a record written later as a whole is not the rider setting it.
      if (removed[k] && !(set.known && set.at > removed[k])) {
        const held = takeTheirs ? ath : am, gone = [removed[k], takeTheirs ? am : ath].sort()[1];
        // The removal goes out later than the number it removes, for a device on an older version.
        if (gone > held) changed[k] = gone; else { changed[k] = laterThan(held, now); again.add(k); }
        continue;
      }
    } else if (keep && !has(m[k])) continue;
    else {
      // The number set last wins, whatever later time either copy had to be sent out under.
      const c = keep ? compareSet(setTime(mine, k, rm), setTime(theirs, k, rt)) : rm.at < rt.at ? -1 : rm.at > rt.at ? 1 : 0;
      // Set at the same time on both and still different: one side changed the number without stamping it, a version of the
      // app from before numbers carried times. Its record was then written later as a whole, so the record written later
      // is taken; and failing that, a fixed rule both devices reach alike.
      tie = c === 0 && am === ath;
      const whole = (theirs.updatedAt ?? '') === (mine.updatedAt ?? '') ? JSON.stringify(t[k] ?? null) > JSON.stringify(m[k] ?? null) : (theirs.updatedAt ?? '') > (mine.updatedAt ?? '');
      takeTheirs = c < 0 || (c === 0 && (tie && !equal ? whole : ath > am));
    }
    const v = takeTheirs ? t[k] : m[k], raw = takeTheirs ? rt : rm, lose = takeTheirs ? mine : theirs, last = takeTheirs ? am : ath;
    if (v !== undefined) out[k] = v;
    let stamp = takeTheirs ? ath : am;
    if (equal) stamp = [am, ath].sort()[1];
    // Later than the other copy, so a device on an older version, which goes only by the later time, takes it too.
    else if (last > stamp || (last === stamp && !tie)) { stamp = laterThan(last, now); again.add(k); if (!lose.changed) sayWhole = true; }
    // A number under the record's one time for all the rest is not listed, unless that would lose what is known of it.
    if (stamp !== rest || (keep && raw.known)) { changed[k] = stamp; if (keep || raw.at !== stamp) note(setAt, k, keep ? raw : { at: raw.at, known: true }, stamp); }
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
    const later = at(win, 'maxHr') <= latest(lose);
    for (const k of keys) if (later) again.add(k); else again.delete(k);
    const stamp = later ? laterThan([latest(win), latest(lose)].sort()[1], now) : [latest(win), latest(lose)].sort()[1];
    // Each keeps when it was really set: a number the rider typed later on a third device still wins over this one.
    for (const k of keys) { changed[k] = stamp; note(setAt, k, k === 'unsure' ? laterSet(mine, theirs, k) : rawSet(win, 'maxHr'), stamp); }
  }
  // The same for FTP, threshold heart rate and weight (22 Dec 2026): a number known on either device wins over one the
  // other's setup left unknown or estimated, however late that setup was. A new device whose rider answered "I don't know"
  // used to take a number away from all the others, a verified FTP among them.
  for (const [k, setOn] of [['ftp', 'ftpSetOn'], ['lthr', 'lthrSetOn'], ['weightKg', undefined]] as const) {
    const unknown = (p: Stamped) => !!p.unsure?.[k], known = (p: Stamped) => p[k] != null && !p.unsure?.[k];
    const win = known(mine) && unknown(theirs) ? mine : unknown(mine) && known(theirs) ? theirs : undefined;
    if (!win) continue;
    // Said to be not known since it was set, on either device: that stands, on both.
    const gone = removed[k], set = gone ? setTime(win, k) : undefined;
    if (gone && !(set!.known && set!.at > gone)) { delete out[k]; out.unsure = { ...((out.unsure as object | undefined) ?? {}), [k]: {} }; continue; }
    const lose = win === mine ? theirs : mine, w = win as unknown as Loose, keys = [k, 'unsure', ...(setOn ? [setOn] : [])];
    out[k] = w[k];
    if (setOn) { if (w[setOn] !== undefined) out[setOn] = w[setOn]; else delete out[setOn]; }
    const u = out.unsure as Profile['unsure'];
    if (u?.[k]) { const { [k]: _known, ...others } = u; if (Object.keys(others).length) out.unsure = others; else delete out.unsure; }
    const latest = [...keys.flatMap((x) => [at(win, x), at(lose, x)]), again.has('unsure') ? changed.unsure ?? '' : ''].sort().pop() ?? '';
    const later = keys.some((x) => at(win, x) <= at(lose, x)), stamp = later ? laterThan(latest, now) : latest;
    for (const x of keys) if (later) again.add(x); else if (x !== 'unsure') again.delete(x);
    for (const x of keys) { changed[x] = stamp; note(setAt, x, x === 'unsure' ? laterSet(mine, theirs, x) : rawSet(win, x), stamp); }
  }
  changed[REST] = rest;
  const later = [mine.updatedAt ?? '', theirs.updatedAt ?? ''].sort()[1] || undefined;
  // A version from before 1 December takes a whole record, and only one written later than its own.
  const updatedAt = sayWhole && later ? laterThan(later, now) : later;
  for (const k of Object.keys(removed)) if (has(out[k])) delete removed[k];
  const merged = { ...out, ...(mine.id ?? theirs.id ? { id: 'me' as const } : {}), ...(updatedAt ? { updatedAt } : {}), ...(Object.keys(removed).length ? { removed } : {}), changed } as unknown as T;
  withNotes(merged as unknown as Loose, setAt);
  const numbers = (p: Stamped) => JSON.stringify([keysOf(p).sort().map((k) => [k, (p as unknown as Loose)[k] ?? null]).filter(([, v]) => v != null), Object.entries(p.removed ?? {}).sort()]);
  return { merged, changedHere: numbers(merged) !== numbers(mine) || again.size > 0, localNewer: numbers(merged) !== numbers(theirs) || again.size > 0 };
}
/** The later of the two copies' times for a number made from both. */
const laterSet = (a: Stamped, b: Stamped, k: string): SetTime => { const x = rawSet(a, k), y = rawSet(b, k); return { at: x.at > y.at ? x.at : y.at, known: true }; };
