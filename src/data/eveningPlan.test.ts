import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it, vi } from 'vitest';

const zone = process.env.TZ;
process.env.TZ = 'America/New_York';
afterAll(() => { if (zone == null) delete process.env.TZ; else process.env.TZ = zone; vi.useRealTimers(); });
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };

/** A plan's page said on the evening it was placed that fitness was off what the plan expected (22 Dec 2026): it read the day placed in universal time, which was already tomorrow. */
describe('a plan placed in the evening', () => {
  it('expects today what the rider has today, morning or evening', async () => {
    const { plannedFitness } = await import('../ui/planService');
    const { fitnessFromRides, fitnessOn } = await import('../ui/derived');
    const { addDays } = await import('../engine/load');
    const day = '2026-12-22';
    const rides = Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, date: addDays(day, -i - 1), sport: 'ride', seconds: 3600, tss: 60 }));
    const projection = [0, 1, 2].map((i) => ({ date: addDays(day, i), ctl: 52 + i * 1.5, atl: 60, tsb: -8 }));
    for (const at of ['2026-12-22T14:00:00.000Z', '2026-12-23T01:30:00.000Z']) {
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(at));
      const now = fitnessOn(fitnessFromRides(rides as never), day)!.ctl;
      expect(plannedFitness({ rides } as never, { projection, appliedAt: at } as never, day), at).toBeCloseTo(now, 5);
    }
  });
});
