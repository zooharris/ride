import { describe, expect, it } from 'vitest';
import { mergeProfile, stampChanges } from './profileMerge';
import type { Profile } from './types';

const base = { name: 'A', ftp: 238, lthr: 154, weightKg: 80, units: 'metric', rideDays: [0, 2], hoursPerWeek: 7, masters: false } as unknown as Profile;
type P = Profile & { changed?: Record<string, string>; updatedAt?: string };
/** Save `after` over `before` at `now`, as the database does. */
const save = (before: P | undefined, after: P, now: string): P => ({ ...after, changed: stampChanges(before, after, now), updatedAt: now });

describe('the profile, merged number by number (1 Dec 2026)', () => {
  it('a copy that sat unused, then saved a weight by itself, does not put the other numbers back', () => {
    // Both devices hold the same record from 1 Nov, written before numbers carried their own times.
    const old: P = { ...base, updatedAt: '2026-11-01T00:00:00.000Z' };
    // The laptop sets breathing thresholds and a zone table on 29 Nov.
    const laptop = save(old, { ...old, vt1Ve: 37.5, vt2Ve: 40.4, breathSetOn: '2026-11-29', breathZoneMode: 'abs', breathZoneTops: [33, 37.5, 40.4, 48.5], ftp: 232 }, '2026-11-29T05:03:58.000Z');
    // The desktop, unused since 1 Nov, opens on 1 Dec and its own sync saves a new weight: the whole record is stamped now.
    const desktop = save(old, { ...old, weightKg: 81 }, '2026-12-01T12:43:07.000Z');
    for (const [mine, theirs] of [[desktop, laptop], [laptop, desktop]] as const) {
      const { merged } = mergeProfile(mine, theirs);
      expect(merged).toMatchObject({ vt1Ve: 37.5, vt2Ve: 40.4, breathZoneTops: [33, 37.5, 40.4, 48.5], ftp: 232, weightKg: 81, lthr: 154 });
    }
    const a = mergeProfile(desktop, laptop), b = mergeProfile(laptop, desktop);
    expect(a.changedHere).toBe(true); expect(a.localNewer).toBe(true);
    expect({ ...a.merged }).toEqual({ ...b.merged });
    // Settled: merging again changes nothing on either side.
    expect(mergeProfile(a.merged, b.merged)).toMatchObject({ changedHere: false, localNewer: false });
  });

  it('a number removed on purpose stays removed, and one never touched follows the other copy', () => {
    const old: P = { ...base, vt1Ve: 30, updatedAt: '2026-11-01T00:00:00.000Z' };
    const cleared = save(old, { ...old, vt1Ve: undefined }, '2026-11-20T00:00:00.000Z');
    const other = save(old, { ...old, hoursPerWeek: 9 }, '2026-11-25T00:00:00.000Z');
    const { merged } = mergeProfile(other, cleared);
    expect(merged.vt1Ve).toBeUndefined();
    expect(merged.hoursPerWeek).toBe(9);
  });

  it('the later of two changes to the same number wins, whichever side holds it', () => {
    const old: P = { ...base, updatedAt: '2026-11-01T00:00:00.000Z' };
    const first = save(old, { ...old, ftp: 240 }, '2026-11-10T00:00:00.000Z');
    const second = save(old, { ...old, ftp: 245 }, '2026-11-12T00:00:00.000Z');
    expect(mergeProfile(first, second).merged.ftp).toBe(245);
    expect(mergeProfile(second, first).merged.ftp).toBe(245);
  });

  it('two records from before numbers carried times: the one written last, whole, as it always was', () => {
    const a: P = { ...base, ftp: 200, updatedAt: '2026-10-01T00:00:00.000Z' }, b: P = { ...base, ftp: 210, updatedAt: '2026-10-05T00:00:00.000Z' };
    expect(mergeProfile(a, b)).toMatchObject({ merged: { ftp: 210 }, changedHere: true, localNewer: false });
    expect(mergeProfile(b, a)).toMatchObject({ merged: { ftp: 210 }, changedHere: false, localNewer: true });
  });

  it('saving the same numbers again stamps nothing new', () => {
    const old: P = { ...base, updatedAt: '2026-11-01T00:00:00.000Z' };
    const once = save(old, { ...old, ftp: 240 }, '2026-11-10T00:00:00.000Z');
    const again = stampChanges(once, { ...once }, '2026-11-11T00:00:00.000Z');
    expect(again).toEqual(once.changed);
  });

  it('a change made by an older version of the app, which stamps nothing, is still taken: its record was written later', () => {
    const old: P = { ...base, updatedAt: '2026-11-01T00:00:00.000Z' };
    const here = save(old, { ...old, hoursPerWeek: 9 }, '2026-12-01T10:00:00.000Z');
    // An older version receives that record, then changes the FTP: the times ride along untouched, the record is stamped later.
    const older: P = { ...here, ftp: 250, updatedAt: '2026-12-01T12:00:00.000Z' };
    expect(mergeProfile(here, older)).toMatchObject({ merged: { ftp: 250, hoursPerWeek: 9 }, changedHere: true, localNewer: false });
    expect(mergeProfile(older, here)).toMatchObject({ merged: { ftp: 250, hoursPerWeek: 9 }, changedHere: false });
  });
});
