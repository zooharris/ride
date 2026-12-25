import { describe, expect, it } from 'vitest';
import { LIBRARY, libraryById } from './workouts';
import { readyMadeSessions } from './sessions';
import { outdoorRating, tagsOf } from './tags';
import { inFamily } from '../engine/metrics';
import type { Workout } from '../engine/types';

const EVERYTHING = readyMadeSessions(['bodyweight', 'dumbbells', 'bench', 'kettlebell', 'band', 'barbell', 'pullup-bar', 'dip-bars', 'treadmill', 'outdoor-walk']);

describe('Library tags (9 Nov 2026, Part A)', () => {
  it('every Library workout carries its tags as data', () => {
    for (const w of [...LIBRARY, ...EVERYTHING]) {
      expect(w.tags, w.name).toBeDefined();
      expect(w.tags!.minutes, w.name).toBeGreaterThan(0);
      if (w.kind === 'ride') expect(w.tags!.outdoor, w.name).toBeDefined();
      else expect(w.tags!.outdoor, w.name).toBeUndefined();
    }
  });

  it('fast on/off work and drills are indoors only; the Ramp Test too', () => {
    expect(libraryById('lib-vo2-30-30')!.tags!.outdoor).toBe('indoor');
    expect(libraryById('in-vo2-40-20')!.tags!.outdoor).toBe('indoor');
    expect(libraryById('in-spinups')!.tags!.outdoor).toBe('indoor');
    expect(LIBRARY.filter((w) => w.trainerOnly).every((w) => w.tags!.outdoor === 'indoor')).toBe(true);
  });

  it('every ride written for the road rides well outdoors', () => {
    for (const w of LIBRARY.filter((x) => x.setting === 'outdoor')) expect(w.tags!.outdoor, w.subtitle).not.toBe('indoor');
  });

  it('a ride keeps its steps on the road, unless some are too alike to tell apart there and are joined', () => {
    expect(libraryById('lib-over-under')!.tags!.outdoor).toBe('well');
    expect(libraryById('lib-ss-3x15')!.tags!.outdoor).toBe('well');           // one power, told apart by cadence
    expect(libraryById('lib-vo2-4x5')!.tags!.outdoor).toBe('adjustable');     // each fast start is joined to its effort
    expect(libraryById('b2-ou-4x8')!.tags!.outdoor).toBe('well');             // a road version of its own
    const two = (a: number, b: number): Workout => ({ id: `x${a}${b}`, name: 'x', kind: 'ride', family: 'threshold', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'mine', blocks: [a, b].map((x) => ({ kind: 'step' as const, seconds: 600, intensity: x })) });
    expect(outdoorRating(two(0.95, 0.99))).toBe('adjustable');
    expect(outdoorRating(two(0.92, 1.03))).toBe('well');
  });

  it('purpose and intensity follow what the ride is, not just its average', () => {
    const vo2 = libraryById('lib-vo2-5x3')!;
    expect(vo2.tags!.purpose).toBe('vo2');
    expect(tagsOf(vo2).intensity).toBe('very-hard');
    expect(libraryById('in-race-sim')!.tags!.purpose).toBe('mixed');
    expect(tagsOf(libraryById('lib-spin-30')!).intensity).toBe('easy');
  });

  it('a day of short sprints with full rests is Moderate; other work in the ride, or rests too short, make it more (24 Dec 2026)', () => {
    for (const id of ['lib-sprints', 'b2-sprint-standing', 'b2-sprint-flying', 'c-sprint-8x6', 'c-sprint-6x8', 'c-sprint-2x4x6', 'd-sprint-30', 'd-late-sprints-180']) for (const f of ['conventional', 'effective'] as const)
      inFamily(f, () => expect(tagsOf(libraryById(id)!), id).toMatchObject({ purpose: 'anaerobic', intensity: 'moderate' }));
    expect(tagsOf(libraryById('c-sprint-ss-70')!).intensity).toBe('hard');                                // 24 minutes of sweet spot after its sprints
    for (const id of ['g-signal-knob-1', 'd-taper-60', 'lib-anaerobic-45', 'c-an-14x20', 'lib-vo2-5x3']) expect(tagsOf(libraryById(id)!).intensity, id).toBe('very-hard');
    const sprints = (rest: number): Workout => ({ ...libraryById('lib-sprints')!, id: `s${rest}`, source: 'mine', tags: undefined, blocks: [{ kind: 'step', seconds: 900, intensity: 0.6 }, { kind: 'repeat', times: 8, steps: [{ kind: 'step', seconds: 15, intensity: 1.8, allOut: true }, { kind: 'step', seconds: rest, intensity: 0.5 }] }] });
    expect([120, 45].map((r) => tagsOf(sprints(r)).intensity)).toEqual(['moderate', 'very-hard']);
  });

  it('pushes inside or after longer work do not decide the label: the main work does (24 Dec 2026)', () => {
    const label = (id: string) => { const w = libraryById(id)!, t = tagsOf(w); return [t.purpose, t.intensity, w.family]; };
    expect(label('in-ss-bursts')).toEqual(['sweetspot', 'hard', 'sweetspot']);                              // Cascades
    expect(label('b2-ss-kicks')).toEqual(['sweetspot', 'hard', 'sweetspot']);                               // Chester Gap
    expect(label('b2-sprint-tired')).toEqual(['sweetspot', 'hard', 'sweetspot']);                           // The Channels: its sprints come after 40 minutes of it
    expect(label('b2-thr-surges')).toEqual(['threshold', 'hard', 'threshold']);                             // Thornton Gap
    expect(label('b2-attack-hold')).toEqual(['threshold', 'hard', 'threshold']);                            // Raven Rocks
    expect(label('in-vo2-hard-start')).toEqual(['vo2', 'very-hard', 'vo2max']);                             // Route 28
    expect(label('b2-vo2-surgestart')).toEqual(['vo2', 'very-hard', 'vo2max']);                             // Loft Mountain
    for (const k of ['goshen-pass', 'thunder-ridge']) for (const n of [1, 2, 3, 4]) expect(label(`g-${k}-${n}`)).toEqual(['threshold', 'hard', 'threshold']);
    expect(label('d-tempo-sprints')).toEqual(['tempo', 'moderate', 'tempo']);                               // Abingdon
    // A set of hard efforts that opens the ride is what it is for, and so is hard work as large as the steady work round it.
    expect(label('c-vo2-thr-75')).toEqual(['vo2', 'very-hard', 'vo2max']);                                  // Neighbor Mountain
    for (const n of [1, 2, 3, 4]) expect(label(`g-signal-knob-${n}`)).toEqual(['anaerobic', 'very-hard', 'anaerobic']);
    expect(label('d-flat-then-ramp')).toEqual(['vo2', 'very-hard', 'vo2max']);                              // Catawba: 12 minutes over threshold, 30 of tempo
    expect(label('c-sprint-ss-70')).toEqual(['anaerobic', 'hard', 'anaerobic']);                            // Kenmore: sprints first
  });
  it('a ride labeled VO2max or Anaerobic is filed under it for plans, and one filed under it has its label; race and group rides are labeled as such', () => {
    const FILED: Record<string, string> = { vo2max: 'vo2' }, high = ['vo2', 'anaerobic'];
    const differ = LIBRARY.filter((w) => w.kind === 'ride' && !['mixed', 'test'].includes(w.tags!.purpose)).map((w) => ({ name: w.name, filed: FILED[w.family] ?? w.family, label: w.tags!.purpose as string }));
    expect(differ.filter((x) => x.filed !== x.label && (high.includes(x.filed) || high.includes(x.label)))).toEqual([]);
  });

  it("a rider's own workout gets tags worked out on the spot", () => {
    const mine: Workout = { id: 'm1', name: 'Mine', kind: 'ride', family: 'sweetspot', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'mine', blocks: [{ kind: 'step', seconds: 3600, intensity: 0.88, intensityHigh: 0.93 }] };
    expect(tagsOf(mine)).toMatchObject({ purpose: 'sweetspot', minutes: 60, outdoor: 'well' });
  });
});
