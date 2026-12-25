import { describe, expect, it } from 'vitest';
import { BATCH2 } from './batch2';
import { LIBRARY } from './workouts';
import { BY_HARDNESS, tagsOf } from './tags';
import { middleOf } from '../engine/ranges';
import { familyOrder } from '../ui/RideTrains';
import { bandOf } from '../engine/depth';
import { flattenStepsWithSets, plannedPower, workoutSeconds } from '../engine/workout';
import { fastShare, stcDemand } from '../engine/stc';
import { buildTimeline, cueAt } from '../player/timeline';
import type { Profile } from '../engine/types';

/**
 * Where a ride is filed for plans (its family), in the words the depth sweep used. Since 12 Nov 2026 a ride's purpose
 * is what its steps train (library/trains), which can differ from its family; the sweep's targets were set by family.
 */
const FILED: Record<string, string> = { recovery: 'recovery', endurance: 'endurance', tempo: 'tempo', sweetspot: 'sweetspot', threshold: 'threshold', vo2max: 'vo2', anaerobic: 'anaerobic', test: 'test' };
const filedAs = (w: { family: string; tags?: { purpose?: string } }) => (w.tags?.purpose === 'mixed' ? 'mixed' : FILED[w.family]);

const steps = (w: (typeof LIBRARY)[number]) => flattenStepsWithSets(w.blocks).map((x) => x.step);
const byName = (n: string) => BATCH2.find((w) => w.name === n)!;

describe('the Library grows up, Part C, batch 2 (10 Nov 2026)', () => {
  it('adds 61 rides, then 7 more for the gaps after it,, every name from the pool used once and every id new', () => {
    expect(BATCH2).toHaveLength(68);
    const names = LIBRARY.map((w) => w.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(LIBRARY.map((w) => w.id)).size).toBe(LIBRARY.length);
    expect(LIBRARY.filter((w) => /^b[23]-/.test(w.id))).toHaveLength(68);
  });

  it('every subtitle says what the ride is, short enough for a phone row', () => {
    for (const w of BATCH2) {
      expect(w.subtitle, w.name).toBeTruthy();
      expect(w.subtitle!.length, w.subtitle).toBeLessThanOrEqual(40);
    }
  });

  it('every new ride has cues on its work, and its steps add up to whole minutes', () => {
    for (const w of BATCH2) {
      const s = steps(w);
      expect(s.every((x) => x.cues?.length), w.name).toBe(true);
      const secs = s.reduce((a, x) => a + x.seconds, 0);
      expect(Math.abs(secs / 60 - Math.round(secs / 60)), w.name).toBeLessThan(0.02);
    }
  });

  it('a ride that works by heart rate never asks heart rate to follow efforts shorter than two minutes', () => {
    for (const w of BATCH2.filter((x) => x.bases.includes('hr') && tagsOf(x).purpose !== 'recovery' && tagsOf(x).purpose !== 'endurance'))
      for (const s of steps(w)) if (s.intensity >= 0.88) expect(s.seconds, w.name).toBeGreaterThanOrEqual(120);
  });

  it('fills the gaps the depth sweep and modern training call for', () => {
    const has = (re: RegExp) => BATCH2.filter((w) => re.test(w.subtitle ?? '')).length;
    expect(has(/over-under|criss-cross/i)).toBeGreaterThanOrEqual(4);
    expect(has(/30\/15/)).toBe(1);
    expect(has(/^Long ride.*(late|after 2 hours|sweet spot finish.*)/)).toBe(5);
    expect(has(/^Low cadence|Big gear|Low-cadence/)).toBeGreaterThanOrEqual(3);
    expect(has(/Standing starts|Flying sprints|Tabata|Micro-bursts|20\/40/)).toBe(5);
    // Sweet spot by heart rate in 45 to 60 minutes, and easy rides of 65 to 80 minutes.
    const ssHr = BATCH2.filter((w) => filedAs(w) === 'sweetspot' && w.bases.includes('hr') && bandOf(tagsOf(w).minutes) === '45–60 min');
    expect(ssHr.length).toBeGreaterThanOrEqual(4);
    const easy = BATCH2.filter((w) => filedAs(w) === 'endurance' && tagsOf(w).minutes >= 65 && tagsOf(w).minutes <= 80);
    expect(easy.length).toBeGreaterThanOrEqual(7);
    // The sweep's shopping list: endurance of 1½–2 h and sweet spot of 3–4 h, both ways.
    expect(BATCH2.some((w) => filedAs(w) === 'endurance' && bandOf(tagsOf(w).minutes) === '1½–2 h' && w.bases.includes('hr'))).toBe(true);
    expect(BATCH2.some((w) => filedAs(w) === 'sweetspot' && bandOf(tagsOf(w).minutes) === '3–4 h' && w.bases.includes('hr'))).toBe(true);
  });

  it('fast on/off work is for the trainer; long rides for the road ride well outdoors', () => {
    expect(tagsOf(byName('Mary’s Rock')).outdoor).toBe('indoor');
    expect(tagsOf(byName('Natural Chimneys')).outdoor).toBe('indoor');
    for (const w of BATCH2.filter((x) => x.setting === 'outdoor')) expect(tagsOf(w).outdoor, w.name).not.toBe('indoor');
  });

  /** The numbers mean what they say (24 Dec 2026): held for every group with levels, the twelve families too. */
  it('levels run from 1, and each asks more than the one before: more planned load, and more of a rider\'s STC where any effort is above FTP', () => {
    const RIDERS = [[258, 14300, 0.6], [200, 7000, 0.45], [300, 25000, 0.75]];
    const groups = new Map<string, Array<(typeof LIBRARY)[number]>>();
    for (const w of LIBRARY) { const s = w.tags?.series; if (s) groups.set(s.id, [...(groups.get(s.id) ?? []), w]); }
    expect([...groups.keys()].filter((k) => !k.startsWith('g-')).sort()).toEqual(['d-breathing', 'd-float', 'd-gran-fondo', 'd-return', 'd-slow-over-unders', 'd-smooth', 'd-steepening', 'durability', 'durability-vo2', 'endurance-cadence', 'over-under', 'recovery', 'sweetspot-hr', 'threshold-long', 'threshold-short', 'vo2-hr']);
    for (const [id, all] of groups) {
      const levels = all.sort((a, b) => a.tags!.series!.rung - b.tags!.series!.rung);
      expect(levels.map((w) => w.tags!.series!.rung), id).toEqual(levels.map((_, i) => i + 1));
      const load = (w: (typeof LIBRARY)[number], f: 'conventional' | 'effective') => workoutSeconds(w.blocks) * plannedPower(w.blocks)[f] ** 2;
      const demand = (w: (typeof LIBRARY)[number], [ftp, joules, back]: number[]) => stcDemand(w.blocks, ftp, { joules, fast: fastShare(back, ftp * 0.5, ftp) })?.peak ?? 0;
      for (let i = 1; i < levels.length; i++) {
        const [a, b] = [levels[i - 1], levels[i]];
        if (BY_HARDNESS.has(id)) continue;                       // by the rule of their own, below
        for (const f of ['conventional', 'effective'] as const) expect(load(b, f), `${b.name} after ${a.name}, ${f}`).toBeGreaterThan(load(a, f));
        for (const r of RIDERS) if (demand(b, r) > 0 || demand(a, r) > 0) expect(demand(b, r), `${b.name} after ${a.name}, STC at ${r[0]} W`).toBeGreaterThan(demand(a, r));
      }
    }
  });

  /**
   * The four groups whose levels follow what a coach would call harder to finish (the owner, 24 Dec 2026). Each ride has a
   * longest effort without a break, or minutes of effort in all, at least a fifth above the ride before it; and of its longest effort, its minutes
   * and its power, two are no lower, unless the minutes are half as many again.
   */
  it('in four groups levels rise by how hard a ride is to finish, not by its load', () => {
    const asks = (w: (typeof LIBRARY)[number]) => {
      const s = steps(w).filter((x) => !/^warm/i.test(x.label ?? '') && middleOf(x) >= 0.85), minutes = s.reduce((a, x) => a + x.seconds, 0) / 60;
      return { longest: Math.max(...s.map((x) => x.seconds)) / 60, minutes, power: s.reduce((a, x) => a + middleOf(x) * x.seconds, 0) / 60 / minutes };
    };
    const harder = (b: ReturnType<typeof asks>, a: ReturnType<typeof asks>) => (b.longest >= a.longest * 1.2 - 1e-9 || b.minutes >= a.minutes * 1.2 - 1e-9)
      && ([b.longest >= a.longest, b.minutes >= a.minutes, b.power >= a.power - 0.0101].filter(Boolean).length >= 2 || b.minutes >= a.minutes * 1.5);
    const order: Record<string, string[]> = {
      'sweetspot-hr': ['Burke Lake', 'Scott’s Run', 'Banshee Reeks', 'Whiteoak Canyon'], 'threshold-long': ['Douthat', 'Stony Man', 'Afton', 'Massanutten'],
      'threshold-short': ['Wintergreen', 'Vesuvius', 'The Priest', 'Tinker Cliffs'], durability: ['Meherrin', 'Elizabeth River', 'Dan River'],
    };
    expect(Object.keys(order).sort()).toEqual([...BY_HARDNESS].sort());
    for (const id of BY_HARDNESS) {
      const levels = LIBRARY.filter((w) => w.tags?.series?.id === id).sort((a, b) => a.tags!.series!.rung - b.tags!.series!.rung);
      expect(levels.map((w) => w.name)).toEqual(order[id]);
      for (let i = 1; i < levels.length; i++) {
        const [a, b] = [asks(levels[i - 1]), asks(levels[i])];
        expect(harder(b, a), `${levels[i].name} after ${levels[i - 1].name}: ${JSON.stringify([a, b])}`).toBe(true);
      }
    }
    // It can fail: forty unbroken minutes below two halves of it, or the order these groups had by load.
    const of = (name: string) => asks(LIBRARY.find((w) => w.name === name)!);
    for (const [above, below] of [['Banshee Reeks', 'Whiteoak Canyon'], ['Stony Man', 'Afton'], ['Wintergreen', 'The Priest'], ['Vesuvius', 'The Priest'], ['Wintergreen', 'Vesuvius']]) expect(harder(of(above), of(below)), `${above} above ${below}`).toBe(false);
  });
  it('the page says what the order means', () => {
    const says = (id: string) => familyOrder(id, LIBRARY.filter((w) => w.tags?.series?.id === id));
    expect(says('g-goshen-pass')).toMatch(/^The same ride at 4 levels/);
    expect(says('d-smooth')).toMatch(/^The same ride at 2 levels/);
    expect(says('threshold-long')).toMatch(/^4 rides of the same kind, from the easiest to finish to the hardest/);
    expect(says('recovery')).toMatch(/in order of how much work they add up to/);
  });
});

describe('every Library ride speaks in the player (10 Nov 2026)', () => {
  const profile: Profile = { name: 'T', ftp: 250, lthr: 160, maxHr: 180, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'imperial', rideDays: [], hoursPerWeek: 6 };
  it('every Library ride has cues, and every step of the first 96 rides has one', () => {
    const batches = new Set(LIBRARY.filter((w) => /^(b[12]|g)-/.test(w.id)).map((w) => w.id));
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) {
      expect(steps(w).some((s) => s.cues?.length), w.name).toBe(true);
      if (!batches.has(w.id)) expect(steps(w).filter((s) => !s.cues?.length).length, w.name).toBe(0);
    }
  });
  it('hand-written cues are kept; the first rides get cues from their effort', () => {
    const tl = buildTimeline(LIBRARY.find((w) => w.id === 'lib-vo2-hr-45')!, profile);
    const hard = tl.filter((s) => s.intensity >= 1.06);
    expect(hard.length).toBeGreaterThan(2);
    expect(cueAt(hard[0], 5)).toMatch(/VO2max/);
    expect(cueAt(hard[hard.length - 1], 5)).toMatch(/The last one/);
    expect(cueAt(hard[0], 5)).not.toMatch(/The last one/);
  });
});
