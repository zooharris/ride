import { describe, expect, it } from 'vitest';
import { BATCH4, NOT_PROPOSED, PROPOSE_BATCH4 } from './batch4';
import { LIBRARY, libraryById } from './workouts';
import { trainsOf, type System } from './trains';
import { withLessons } from './cueKinds';
import { cadenceDiffers, isEasy, middleOf } from '../engine/ranges';
import { flattenSteps, workoutSeconds, workoutStats } from '../engine/workout';
import { inFamily } from '../engine/metrics';
import { isProposed, mayPropose, shownShare } from '../engine/stcRule';
import { shopLibrary } from '../engine/planner';
import { snap } from '../engine/snap';
import { riderOf } from './coverage';
import type { Workout, WorkoutStep } from '../engine/types';

/** Batch 4 (24 Dec 2026): its 61 rides keep the ride design guide's limits, train what they say, repeat no other ride, and are proposed to nobody yet. */
const rides = BATCH4.map((b) => libraryById(b.id)!);
const easyDay = (w: Workout) => w.family === 'endurance' || w.family === 'recovery';
const work = (s: WorkoutStep) => !!s.allOut || middleOf(s) >= 0.75;
const warming = (s: WorkoutStep) => /^warm/i.test(s.label ?? '');
const steps = (w: Workout) => flattenSteps(w.blocks);
const named = (name: string) => rides.find((w) => w.name === name)!;

/** What each ride is written to train, in the order of its label; a ride whose name is a family's holds for every level. */
const TRAINS: Record<string, System[]> = {
  Hightop: ['vo2', 'threshold'], 'Walker Mountain': ['vo2', 'threshold', 'tempo'], 'Buffalo Mountain': ['threshold', 'tempo'], 'Burke’s Garden': ['threshold', 'tempo'], Catawba: ['vo2', 'tempo'],
  'Brushy Mountain': ['vo2', 'tempo'], 'Salt Pond Mountain': ['vo2', 'sweetspot', 'tempo'], 'Cole Mountain': ['vo2', 'threshold', 'sweetspot'], Abingdon: ['sprint', 'tempo'], 'Jarman Gap': ['threshold', 'sweetspot'],
  'Hazel Mountain': ['vo2'], 'Petites Gap': ['vo2'], 'Fork Mountain': ['anaerobic'], 'Potts Mountain': ['anaerobic'],
  Harrisonburg: ['anaerobic', 'tempo'], Grottoes: ['anaerobic', 'sweetspot'], Monterey: ['threshold', 'tempo', 'endurance'], Roanoke: ['vo2', 'threshold', 'tempo'], 'Warm Springs': ['vo2', 'sweetspot', 'endurance'],
  Chincoteague: ['threshold', 'sweetspot'], 'Cape Charles': ['threshold', 'tempo'], 'Dragon Run': ['tempo', 'endurance'],
  'Fancy Gap': ['sweetspot'], Crozet: ['anaerobic', 'endurance'], 'Peters Mountain': ['threshold'],
  Piankatank: ['threshold', 'endurance'], Bullpasture: ['sprint', 'endurance'], Nansemond: ['anaerobic', 'endurance'], 'Russell Fork': ['vo2', 'endurance'], 'Big Otter': ['vo2', 'threshold', 'endurance'],
  Scottsville: ['endurance'], Lynnhaven: ['sprint', 'endurance'], Poquoson: ['endurance'], 'Northern Neck': ['sprint', 'endurance'], Urbanna: [],
  Wachapreague: [], 'Kiptopeke, level 1': [], 'Kiptopeke, level 2': ['endurance'], 'False Cape': [], 'Meadows of Dan': ['endurance'], 'Lake Moomaw': ['threshold', 'sweetspot', 'tempo'], Bristol: ['sprint', 'endurance'], Tangier: [], 'Big Stone Gap': ['tempo'],
  Crewe: ['tempo'], Boyce: ['sweetspot'], 'Eagle Rock': ['threshold'], Dayton: ['vo2'], Elkton: ['sprint'], Galax: ['vo2', 'tempo'],
  'Front Royal': ['sprint'], Salem: ['sprint', 'vo2'], 'Radford, level 1': [], 'Radford, level 2': ['endurance'],
};
/** Races end in one sprint, and openers touch threshold for three minutes: the only efforts here too few to train their system. */
const TOUCHED: Record<string, System[]> = { Harrisonburg: ['sprint'], Roanoke: ['sprint'], 'Front Royal': ['threshold'] };

describe('batch 4', () => {
  it('is 61 rides, with ids and names of their own; a subtitle fits a phone row and the ride ends on a whole minute', () => {
    expect(rides).toHaveLength(61);
    expect(new Set(LIBRARY.map((w) => w.name.toLowerCase())).size).toBe(LIBRARY.length);
    expect(new Set(LIBRARY.map((w) => w.name.replace(/, level \d$/, '').toLowerCase())).size).toBe(LIBRARY.length - LIBRARY.filter((w) => w.levelChange).length);
    expect(new Set(LIBRARY.map((w) => w.id)).size).toBe(LIBRARY.length);
    for (const w of rides) { expect(w.subtitle!.length, w.subtitle).toBeLessThanOrEqual(40); expect(workoutSeconds(w.blocks) % 60, w.name).toBe(0); expect(tagMinutes(w) % 5, w.name).toBe(0); }
  });
  it('no two rides of the whole Library have the same steps', () => {
    const seen = new Map<string, string>();
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) {
      const k = JSON.stringify(steps(w).map((s) => [s.seconds, s.allOut ? 'all out' : middleOf(s), s.cadence ?? 0]));
      if (BATCH4.some((b) => b.id === w.id)) expect(seen.get(k), `${w.name} has the steps of ${seen.get(k)}`).toBeUndefined();
      seen.set(k, w.name);
    }
  });
  it('each trains what it was written to train, by the Library’s own measure, on the trainer', () => {
    for (const w of rides) {
      const t = trainsOf(w), plain = w.name.replace(/, level \d$/, '');
      expect(t.counted, w.name).toEqual(TRAINS[w.name] ?? TRAINS[plain]);
      // Anything else present is easy riding between the efforts, or one of the few named above.
      expect(t.parts.filter((p) => !p.counts && p.sys !== 'endurance').map((p) => p.sys), w.name).toEqual(TOUCHED[plain] ?? []);
    }
  });
  it('and so does its road version, where that is written by hand', () => {
    for (const w of rides.filter((x) => x.road)) expect(trainsOf({ ...w, blocks: w.road! }).counted, w.name).toEqual(trainsOf(w).counted);
  });
});
const tagMinutes = (w: Workout) => Math.round(workoutSeconds(w.blocks) / 60);

/**
 * The one exception to the guide's easy days, for openers (24 Dec 2026): the day before an event a ride may hold one effort
 * of three minutes at threshold before its sprints, and a sprint of six seconds needs only the rest of its three minutes.
 */
const OPENERS = 'd-openers-45';
describe('the ride design guide’s limits', () => {
  for (const w of rides) it(w.name, () => {
    const t = trainsOf(w), all = steps(w), amt = (s: System) => t.parts.find((p) => p.sys === s)?.amount ?? 0, last = all[all.length - 1];
    expect(t.counted.length).toBeLessThanOrEqual(3);
    expect(amt('threshold')).toBeLessThanOrEqual(45 * 60); expect(amt('sweetspot')).toBeLessThanOrEqual(60 * 60);
    expect(amt('vo2')).toBeLessThanOrEqual(24 * 60); expect(amt('anaerobic')).toBeLessThanOrEqual(10 * 60); expect(amt('sprint')).toBeLessThanOrEqual(easyDay(w) ? 6 : 10);
    expect(last.label).toMatch(/^cool/i); expect(last.seconds).toBeGreaterThanOrEqual(240);
    // Before the first work above threshold, a sprint included: ten minutes or more, with one near threshold; or two firm
    // minutes that lead into it, or half an hour of riding (library/guard.test). On an easy day, fifteen minutes before a sprint.
    const above = all.findIndex((s) => !s.allOut && middleOf(s) > 1.05), sprint = all.findIndex((s) => s.allOut), before = (i: number) => all.slice(0, i).reduce((a, s) => a + s.seconds, 0);
    if (above >= 0) { expect(before(above)).toBeGreaterThanOrEqual(600); expect(all.slice(0, above).some((s) => middleOf(s) >= 0.88 && s.seconds >= 60)).toBe(true); }
    if (sprint >= 0) {
      const pre = all.slice(0, sprint), last_ = pre[sprint - 1];
      expect(before(sprint)).toBeGreaterThanOrEqual(easyDay(w) ? 900 : 600);
      if (!easyDay(w)) expect(pre.some((s) => middleOf(s) >= 0.9 && s.seconds >= 60) || (last_.seconds >= 100 && middleOf(last_) >= 0.75) || before(sprint) >= 1800, 'a firm minute before the first sprint').toBe(true);
    }
    all.forEach((s, i) => {
      const next = all[i + 1];
      if (s.allOut) { expect(next.seconds).toBeGreaterThanOrEqual(easyDay(w) ? (w.id === OPENERS ? 170 : 180) : 120); expect(isEasy(next)).toBe(true); if (easyDay(w)) expect(s.seconds).toBeLessThanOrEqual(10); }
      // A VO2max effort followed by easy riding gets at least half its length; followed by riding, it is part of a longer effort.
      else if (middleOf(s) > 1.05 && middleOf(s) <= 1.2 && next && isEasy(next)) expect(next.seconds).toBeGreaterThanOrEqual(s.seconds / 2);
      if (easyDay(w) && !s.allOut && w.id !== OPENERS) expect(middleOf(s)).toBeLessThan(0.75);
      // Heart rate cannot follow an effort of under three minutes. One at the same power as its neighbor, for a change of cadence, is not an effort of its own.
      if (w.bases.includes('hr') && work(s) && !s.allOut && !warming(s) && s.seconds < 180) expect([all[i - 1], next].some((n) => n && middleOf(n) === middleOf(s) && cadenceDiffers(n, s))).toBe(true);
      // Above 110 rpm only on a trainer.
      if ((s.cadence ?? 0) > 110) expect(w.tags?.outdoor).toBe('indoor');
    });
    if (w.indoorWhy) expect(w.tags?.outdoor).toBe('indoor'); else expect(w.tags?.outdoor).toBe('well');
    // Why a mixed ride is built as it is; every step says something; a cue of each kind that fits.
    if (t.counted.length > 1 && !easyDay(w)) expect(w.why).toBeTruthy();
    expect(all.every((s) => s.cues?.length)).toBe(true);
    const kinds = new Set(withLessons(w, 0).workout.blocks.flatMap((b) => (b.kind === 'step' ? [b] : b.steps)).flatMap((s) => s.cues ?? []).map((c) => c.kind));
    expect(kinds.has('focus')).toBe(true);
    if (all.some((s) => work(s) && !warming(s))) for (const k of ['why', 'hard'] as const) expect(kinds.has(k), k).toBe(true);
  });
  it('all five kinds of cue are in every ride with two kinds of effort and an easy spell long enough for a lesson', () => {
    for (const w of rides.filter((x) => trainsOf(x).counted.length > 1 && !easyDay(x))) {
      const kinds = new Set(withLessons(w, 0).workout.blocks.flatMap((b) => (b.kind === 'step' ? [b] : b.steps)).flatMap((s) => s.cues ?? []).map((c) => c.kind));
      const room = steps(w).some((s) => !work(s) && !/warm|cool/i.test(s.label ?? '') && s.seconds >= 180);
      for (const k of ['why', 'focus', 'hard', 'next', ...(room ? ['lesson'] : [])] as const) expect(kinds.has(k as never), `${w.name}: ${k}`).toBe(true);
    }
  });
  it('a level asks more than the one before it, in both families of metrics, and no less of the STC', () => {
    const r = riderOf(250, 14, 0.6), families = [...new Set(rides.map((w) => w.tags?.series?.id).filter(Boolean))];
    expect(families).toHaveLength(7);
    for (const id of families) {
      const lv = rides.filter((w) => w.tags?.series?.id === id);
      expect(lv.map((w) => w.tags!.series!.rung)).toEqual(lv.map((_, i) => i + 1));
      for (let i = 1; i < lv.length; i++) {
        expect(lv[i].levelChange, lv[i].name).toBeTruthy();
        for (const f of ['conventional', 'effective'] as const) inFamily(f, () => expect(workoutStats(lv[i].blocks).tss, lv[i].name).toBeGreaterThan(workoutStats(lv[i - 1].blocks).tss));
        expect(shownShare(lv[i], r)!, lv[i].name).toBeGreaterThanOrEqual(shownShare(lv[i - 1], r)!);
      }
    }
  });
});

describe('nobody is proposed one of them yet', () => {
  it('the switch is off, and holds back every ride of the batch', () => { expect(PROPOSE_BATCH4).toBe(false); expect(NOT_PROPOSED.size).toBe(61); });
  it('not by a plan, for any basis, nor by a session snapped to the Library, nor by the coach, the Replace list or a suggestion', () => {
    for (const basis of ['power', 'hr'] as const) { const l = shopLibrary(basis, [], []); expect([...l.rides, ...(l.insteadRides ?? [])].filter((w) => NOT_PROPOSED.has(w.id))).toEqual([]); expect(l.rides.length).toBeGreaterThan(150); }
    for (const w of rides) {
      expect(NOT_PROPOSED.has(snap({ ...w, id: 'own', source: 'generated' }, { basis: w.bases[0] })!.id), w.name).toBe(false);
      expect([mayPropose(w), mayPropose(w, riderOf(300, 32, 0.75)), mayPropose({ ...w, id: 'cal', source: 'generated', libraryId: w.id })]).toEqual([false, false, false]);
    }
  });
  it('a rider’s own copy of one is theirs, and a plan may use it like any workout of theirs', () => {
    const own: Workout = { ...named('Catawba'), id: 'mine-1', source: 'mine', libraryId: 'd-flat-then-ramp' };
    expect(isProposed(own)).toBe(true);
    expect(shopLibrary('power', [], [own]).rides).toContain(own);
  });
});
