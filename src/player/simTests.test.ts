import { describe, expect, it } from 'vitest';
import type { Profile } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import { RideEngine } from './engine';
import { SimRider } from './sim';
import { testFound } from './testFound';
import { buildTimeline } from './timeline';
import type { Recording } from './types';

const profile = (ftp: number): Profile => ({ name: 'T', ftp, lthr: 160, maxHr: 182, restingHr: 55, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 });
/** A test ridden to its end by the made-up rider, with nobody pressing anything. */
function ride(id: string, ftp: number) {
  const w = LIBRARY.find((x) => x.id === id)!, p = profile(ftp), tl = buildTimeline(w, p);
  const e = new RideEngine({ timeline: tl, ftp, basis: 'power', mode: 'erg', autoPause: false, guard: false }, 0), r = new SimRider(p);
  if (w.test === 'ramp') r.limitForRamp();
  let t = 0;
  for (; t < 9000 && !e.workoutDone; t++) {
    r.setEffort(!!e.step?.step.letGo);
    const x = r.tick(1), c = e.tick((t + 1) * 1000, { watts: x.watts, cadence: x.cadence, bpm: x.bpm }).command;
    if (c) r.target = 'erg' in c ? c.erg : 130 + c.grade * 18;
  }
  return { e, found: testFound(w.test!, { samples: e.samples, events: e.events, rampStep: 20, rampEndAt: e.rampEndAt, simulated: true } as unknown as Recording, tl, 75) };
}
describe('the made-up rider rides a test as a person would', () => {
  for (const ftp of [120, 230, 330]) {
    it(`FTP ${ftp}: the ramp ends by itself, a few steps past threshold`, () => {
      const { e, found } = ride('lib-ramp', ftp);
      expect(e.rampEndAt).toBeDefined();
      expect(found.endedBy).toBe('auto');
      expect(found.ftpEstimate! / ftp).toBeGreaterThan(0.95);
      expect(found.ftpEstimate! / ftp).toBeLessThan(1.35);
    });
    it(`FTP ${ftp}: both 20-minute tests give their own effort, not the trainer's`, () => {
      for (const id of ['lib-20min', 'trail-20min-test']) { const { found } = ride(id, ftp); expect(found.trainerHeld).toBeUndefined(); expect(found.testWatts! / ftp).toBeCloseTo(1.05, 1); }
    });
  }
});
