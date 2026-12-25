import { describe, expect, it } from 'vitest';
import { maxHrKind, mergeProfile, stampChanges } from './profileMerge';
import { mergeProfile as merge451 } from './fixtures/profileMerge451';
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
    // Removed by the rider: the save says so (22 Dec 2026), and leaves a mark. One merely missing is not a removal.
    const cleared: P = { ...save(old, { ...old, vt1Ve: undefined }, '2026-11-20T00:00:00.000Z'), removed: { vt1Ve: '2026-11-20T00:00:00.000Z' } };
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

describe('max heart rate: the rider\'s own number wins over a learned one (15 Dec 2026)', () => {
  // The rider set up both devices not knowing their max heart rate.
  const old: P = { ...base, maxHr: 180, unsure: { maxHr: {}, lthr: {} }, updatedAt: '2026-12-01T00:00:00.000Z' };
  // On the laptop the rider types 188 on 10 Dec.
  const typed = save(old, { ...old, maxHr: 188, unsure: { lthr: {} } }, '2026-12-10T08:00:00.000Z');
  // The iPad, not yet in touch, learns 192 from a recording on 12 Dec (as App.tsx saves it).
  const learned = save(old, { ...old, maxHr: 192, maxHrLearned: 192, unsure: { lthr: {} } }, '2026-12-12T08:00:00.000Z');
  const NOW = '2026-12-15T09:00:00.000Z';

  it('tells typed, learned and unknown apart', () => {
    expect(maxHrKind(typed)).toBe('typed');
    expect(maxHrKind(learned)).toBe('learned');
    expect(maxHrKind(old)).toBe('unsure');
    // A learned number the rider then changes is theirs: the mark no longer matches.
    expect(maxHrKind({ ...learned, maxHr: 186 })).toBe('typed');
  });

  it('typed earlier on another device, learned later here: the typed number wins, on both devices, and nothing learns over it', () => {
    for (const [mine, theirs] of [[learned, typed], [typed, learned]] as const) {
      const m = mergeProfile(mine, theirs, NOW);
      expect(m.merged.maxHr).toBe(188);
      expect(maxHrKind(m.merged)).toBe('typed');
      expect(m.merged.unsure).toEqual({ lthr: {} });
      // Stamped again, after the learned number, so a device on build 451 takes it too.
      expect(m.merged.changed!.maxHr > learned.changed!.maxHr).toBe(true);
      expect(m.changedHere).toBe(true);
      expect(m.localNewer).toBe(true);
    }
  });

  it('heard of only after many rounds, the typed number still wins; and once combined, the devices settle', () => {
    let ipad = learned;
    // The iPad learns again, higher, a few days later; still no word from the laptop.
    ipad = save(ipad, { ...ipad, maxHr: 195, maxHrLearned: 195 }, '2026-12-14T08:00:00.000Z');
    const a = mergeProfile(ipad, typed, NOW);
    expect(a.merged.maxHr).toBe(188);
    const b = mergeProfile(typed, ipad, NOW);
    expect(b.merged.maxHr).toBe(188);
    expect(mergeProfile(a.merged, b.merged, '2026-12-16T00:00:00.000Z')).toMatchObject({ changedHere: false, localNewer: false });
    expect(mergeProfile(a.merged, ipad, '2026-12-16T00:00:00.000Z').changedHere).toBe(false);
  });

  it('typed later than the learned number: the typed number wins as before', () => {
    const late = save(old, { ...old, maxHr: 186, unsure: { lthr: {} } }, '2026-12-13T08:00:00.000Z');
    expect(mergeProfile(learned, late, NOW).merged.maxHr).toBe(186);
    expect(mergeProfile(late, learned, NOW).merged.maxHr).toBe(186);
  });

  it('a device still not knowing it, whose "not known" changed later for another number, takes the typed number as known', () => {
    const fresh = save(old, { ...old, unsure: { maxHr: {} } }, '2026-12-14T08:00:00.000Z');   // its threshold became known on the 14th
    for (const [mine, theirs] of [[fresh, typed], [typed, fresh]] as const) {
      const m = mergeProfile(mine, theirs, NOW);
      expect(m.merged.maxHr).toBe(188);
      expect(m.merged.unsure?.maxHr).toBeUndefined();
    }
  });

  it('two typed numbers, or two learned ones: the later wins, as for every other number', () => {
    const t2 = save(typed, { ...typed, maxHr: 190 }, '2026-12-11T08:00:00.000Z');
    expect(mergeProfile(typed, t2, NOW).merged.maxHr).toBe(190);
    const l2 = save(old, { ...old, maxHr: 194, maxHrLearned: 194, unsure: { lthr: {} } }, '2026-12-13T08:00:00.000Z');
    expect(mergeProfile(learned, l2, NOW).merged.maxHr).toBe(194);
  });

  it('a device on build 451 meeting the new form: it carries the learned mark unread, and takes the typed number once a device on this build has combined the two', () => {
    // Build 451 merges by the later stamp only. Meeting the learned copy first, it takes the learned number, as before.
    const ipad451 = merge451(typed, learned).merged;
    expect(ipad451.maxHr).toBe(192);
    // It keeps the mark it does not know, as it keeps any number: so the copy it writes still reads as learned here.
    expect(ipad451.maxHrLearned).toBe(192);
    expect(maxHrKind(ipad451)).toBe('learned');
    // A device on this build combines the two, and its copy, stamped later, brings the 451 device to the typed number.
    const combined = mergeProfile(learned, typed, NOW).merged;
    const after = merge451(ipad451, combined);
    expect(after.merged.maxHr).toBe(188);
    expect(after.merged.unsure).toEqual({ lthr: {} });
    // Nothing else is lost or changed on the 451 device.
    expect(after.merged).toMatchObject({ ftp: base.ftp, lthr: base.lthr, weightKg: base.weightKg });
    // And this build reading the 451 device's copy keeps the typed number.
    expect(mergeProfile(combined, after.merged, '2026-12-16T00:00:00.000Z').merged.maxHr).toBe(188);
  });
});

describe('a number known on one device, not known on the other (22 Dec 2026)', () => {
  const at = (h: string) => `2026-12-22T${h}:00.000Z`;
  const has = { ...({ ftp: 258, ftpSetOn: '2026-12-14', lthr: 166, weightKg: 75, hoursPerWeek: 6 } as never as object), id: 'me', updatedAt: at('08:00'), changed: { '*': at('08:00') } } as never as Parameters<typeof mergeProfile>[0];
  // Set up later, with "I don't know" to the FTP and an estimate for the weight.
  const isNew = { ...({ ftp: 190, lthr: 160, weightKg: 70, hoursPerWeek: 9, unsure: { ftp: {}, weightKg: { estimate: 'a usual weight' } } } as never as object), id: 'me', updatedAt: at('12:00'), changed: { '*': at('12:00') } } as never as Parameters<typeof mergeProfile>[0];
  it('the known one stands on both, however late the other was set up, and everything else follows the later change', () => {
    const a = mergeProfile(isNew, has, at('13:00')), b = mergeProfile(has, isNew, at('13:00'));
    for (const m of [a.merged, b.merged]) { expect(m).toMatchObject({ ftp: 258, ftpSetOn: '2026-12-14', weightKg: 75, lthr: 160, hoursPerWeek: 9 }); expect(m.unsure).toBeUndefined(); }
    expect(a.changedHere).toBe(true); expect(b.localNewer).toBe(true);
    // Settled: neither has anything more to tell the other, and a device on an older build takes it too.
    const again = mergeProfile(a.merged, b.merged, at('14:00'));
    expect([again.changedHere, again.localNewer]).toEqual([false, false]);
    expect(merge451(isNew as never, a.merged as never).merged).toMatchObject({ ftp: 258 });
  });
  it('unknown on both stays unknown', () => expect(mergeProfile(isNew, { ...isNew, updatedAt: at('13:00') } as never, at('14:00')).merged.unsure).toEqual({ ftp: {}, weightKg: { estimate: 'a usual weight' } }));
});
