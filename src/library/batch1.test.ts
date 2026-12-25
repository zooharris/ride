import { describe, expect, it } from 'vitest';
import { BATCH1 } from './batch1';
import { LIBRARY } from './workouts';
import { tagsOf } from './tags';
import { rideVersion } from '../engine/ranges';
import { bandOf } from '../engine/depth';
import { flattenStepsWithSets } from '../engine/workout';
import { buildTimeline, cueAt } from '../player/timeline';
import type { Profile } from '../engine/types';

/**
 * Where a ride is filed for plans (its family), in the words the depth sweep used. Since 12 Nov 2026 a ride's purpose
 * is what its steps train (library/trains), which can differ from its family; the sweep's targets were set by family.
 */
const FILED: Record<string, string> = { recovery: 'recovery', endurance: 'endurance', tempo: 'tempo', sweetspot: 'sweetspot', threshold: 'threshold', vo2max: 'vo2', anaerobic: 'anaerobic', test: 'test' };
const filedAs = (w: { family: string; tags?: { purpose?: string } }) => (w.tags?.purpose === 'mixed' ? 'mixed' : FILED[w.family]);

/** What the depth sweep asked for (docs/library-depth.md, 9 Nov): purpose, length band, and how many must work by heart rate. */
const WANTED: Array<{ purpose: string; band: string; n: number; hr: number }> = [
  { purpose: 'endurance', band: '45–60 min', n: 7, hr: 7 }, { purpose: 'endurance', band: '1–1½ h', n: 4, hr: 4 },
  { purpose: 'endurance', band: '1½–2 h', n: 2, hr: 2 }, { purpose: 'endurance', band: '2–3 h', n: 2, hr: 2 }, { purpose: 'endurance', band: '3–4 h', n: 1, hr: 1 },
  { purpose: 'vo2', band: '1–1½ h', n: 4, hr: 4 }, { purpose: 'vo2', band: '45–60 min', n: 2, hr: 2 }, { purpose: 'vo2', band: '1½–2 h', n: 2, hr: 0 }, { purpose: 'vo2', band: 'under 45 min', n: 2, hr: 0 },
  { purpose: 'sweetspot', band: '3–4 h', n: 3, hr: 3 }, { purpose: 'sweetspot', band: '45–60 min', n: 2, hr: 1 /* Gilberts Corner became power only on 10 Nov: its stairs are too close for heart rate (step rule) */ }, { purpose: 'sweetspot', band: '2–3 h', n: 1, hr: 1 },
  { purpose: 'recovery', band: 'under 45 min', n: 4, hr: 4 }, { purpose: 'recovery', band: '45–60 min', n: 1, hr: 1 },
  { purpose: 'tempo', band: '1½–2 h', n: 2, hr: 2 }, { purpose: 'tempo', band: '45–60 min', n: 1, hr: 1 }, { purpose: 'tempo', band: '2–3 h', n: 1, hr: 1 }, { purpose: 'tempo', band: '1–1½ h', n: 1, hr: 1 },
  { purpose: 'threshold', band: '45–60 min', n: 4, hr: 4 },
  { purpose: 'mixed', band: '2–3 h', n: 2, hr: 0 }, { purpose: 'mixed', band: '1–1½ h', n: 2, hr: 0 },
  { purpose: 'anaerobic', band: '45–60 min', n: 1, hr: 1 }, { purpose: 'anaerobic', band: '1–1½ h', n: 1, hr: 0 },
];

describe('the Library grows up, Part C, batch 1 (9 Nov 2026)', () => {
  it('is the 52 rides the depth sweep asked for, each in its purpose and length', () => {
    expect(BATCH1).toHaveLength(52);
    for (const want of WANTED) {
      const got = BATCH1.filter((w) => filedAs(w) === want.purpose && bandOf(tagsOf(w).minutes) === want.band);
      expect(got.length, `${want.purpose} ${want.band}`).toBe(want.n);
      expect(got.filter((w) => w.bases.includes('hr')).length, `${want.purpose} ${want.band} by heart rate`).toBeGreaterThanOrEqual(want.hr);
    }
  });

  it('every name in the Library is used once, and every new ride has a descriptive subtitle', () => {
    const names = LIBRARY.map((w) => w.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(LIBRARY.map((w) => w.id)).size).toBe(LIBRARY.length);
    for (const w of BATCH1) expect(w.subtitle, w.name).toBeTruthy();
  });

  it('every new ride has in-ride cues, and the steps add up to whole minutes', () => {
    for (const w of BATCH1) {
      const steps = flattenStepsWithSets(w.blocks).map((x) => x.step);
      expect(steps.some((s) => s.cues?.length), w.name).toBe(true);
      const secs = steps.reduce((a, s) => a + s.seconds, 0);
      expect(Math.abs(secs / 60 - Math.round(secs / 60)), w.name).toBeLessThan(0.02);
    }
  });

  it('a ride that works by heart rate never asks heart rate to follow efforts shorter than two minutes', () => {
    for (const w of BATCH1.filter((x) => x.bases.includes('hr') && tagsOf(x).purpose !== 'recovery' && tagsOf(x).purpose !== 'endurance'))
      for (const s of flattenStepsWithSets(w.blocks).map((x) => x.step)) if (s.intensity >= 0.88 && !/^warm/i.test(s.label ?? '')) expect(s.seconds, w.name).toBeGreaterThanOrEqual(120);
  });

  it('long rides meant for the road ride well outdoors; the criterium is adjusted for it', () => {
    for (const w of BATCH1.filter((x) => x.setting === 'outdoor')) expect(tagsOf(w).outdoor, w.name).not.toBe('indoor');
    expect(tagsOf(BATCH1.find((w) => w.name === 'Jamestown')!).outdoor).not.toBe('well');
  });
});

describe('in-ride cues (9 Nov 2026)', () => {
  const profile: Profile = { name: 'T', ftp: 250, lthr: 160, maxHr: 180, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'imperial', rideDays: [], hoursPerWeek: 6 };
  const oldRag = BATCH1.find((w) => w.name === 'Old Rag')!;
  const tl = buildTimeline(oldRag, profile);
  const efforts = tl.filter((s) => s.name === 'VO2max');
  it('a cue shows from its moment until the next one', () => {
    expect(cueAt(efforts[0], 0)).toMatch(/Go to the target/);
    expect(cueAt(efforts[0], 100)).toMatch(/Go to the target/);
    expect(cueAt(efforts[0], 200)).toMatch(/Last minute/);
  });
  it('a cue for the last repetition shows only on the last one', () => {
    expect(cueAt(efforts[0], 10)).not.toMatch(/The last one/);
    expect(cueAt(efforts[4], 10)).toMatch(/The last one/);
  });
  it('a step with no cues has none', () => {
    expect(cueAt(tl.find((s) => s.name === 'Zone 2')!, 30)).toBeUndefined();
  });
});

describe('the road version (Build 2, 23 Dec 2026)', () => {
  const road = (id: string) => flattenStepsWithSets(rideVersion(LIBRARY.find((w) => w.id === id)!, 'outdoor').blocks).map((x) => x.step);
  it('over-unders far enough apart stay over-unders, each in the road\'s wider range', () => {
    const set = road('lib-over-under').filter((s) => s.intensity > 0.8).slice(0, 2);
    expect(set.map((s) => [s.seconds, s.intensity, s.intensityHigh])).toEqual([[120, 0.99, 1.09], [60, 0.875, 0.975]]);
  });
  it('a fast start and its effort are one on a road, at their average; efforts told apart by cadence stay two', () => {
    const set = road('lib-vo2-4x5').filter((s) => s.intensity > 0.8 && !/^warm/i.test(s.label ?? ''));
    expect(set).toHaveLength(4);
    expect(set[0]).toMatchObject({ seconds: 300, label: 'VO2max' });
    expect(set[0].mid).toBeCloseTo((1.18 * 60 + 1.075 * 240) / 300, 3);
    expect(set[0].intensityHigh! - set[0].intensity).toBeCloseTo(0.12, 3);
    expect(road('lib-ss-3x15').filter((s) => s.intensity > 0.8).map((s) => s.cadence)).toEqual([80, 95, 80, 95, 80, 95]);
  });
  it('a joined effort is named for what it now is, and keeps a low cadence', () => {
    const s = (seconds: number, lo: number, hi: number, o: object) => ({ kind: 'step' as const, seconds, intensity: lo, intensityHigh: hi, ...o });
    const own = { ...BATCH1[0], id: 'joined', blocks: [s(120, 0.92, 0.98, { label: 'Under', cadence: 60 }), s(60, 1.0, 1.06, { label: 'Over', cadence: 57 })] };
    expect(rideVersion(own, 'outdoor').blocks).toMatchObject([{ seconds: 180, label: 'Threshold', cadence: 59 }]);
  });
  it('a ride with bursts too short for a road has a road version of its own, as long as the other, with none under a minute but all-out sprints', () => {
    const own = LIBRARY.filter((w) => w.road);
    expect(own.length).toBeGreaterThanOrEqual(20);
    for (const w of own) {
      const steps = road(w.id);
      expect(steps.reduce((a, x) => a + x.seconds, 0), w.name).toBe(flattenStepsWithSets(w.blocks).reduce((a, x) => a + x.step.seconds, 0));
      expect(steps.every((x) => x.cues?.length), w.name).toBe(true);
      for (const x of steps) if (x.seconds < 60 && !x.allOut && !x.noFloor && x.label !== 'Sprint') throw new Error(`${w.name}: ${x.label}, ${x.seconds} s`);
    }
  });
  it('sprints and surges are left alone', () => {
    const out = flattenStepsWithSets(rideVersion(BATCH1.find((w) => w.name === 'Jamestown')!, 'outdoor').blocks).map((x) => x.step);
    expect(out.filter((s) => s.label === 'Corner exit')).toHaveLength(12);
  });
});
