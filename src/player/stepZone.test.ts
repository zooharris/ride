import { describe, expect, it } from 'vitest';
import { flattenSteps, stepZone } from '../engine/workout';
import { middleOf, rideVersion } from '../engine/ranges';
import { ridePowerZones, zoneAt } from '../engine/zones';
import type { Profile } from '../engine/types';
import { LIBRARY } from '../library/workouts';

const p = (o: Partial<Profile>): Profile => ({ name: 'T', ftp: 230, lthr: 160, maxHr: 182, restingHr: 55, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, ...o });
describe('the zone a step is labeled with is the zone its minutes are counted in', () => {
  const riders = [p({}), p({ ftp: 150 }), p({ ftp: 320 }), p({ powerZoneMode: 'abs', powerZoneWatts: [120, 175, 200, 235, 280, 340] })];
  for (const r of riders) it(`every step of the Library, FTP ${r.ftp}${r.powerZoneWatts ? ', own zones' : ''}`, () => {
    const zones = ridePowerZones(r);
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && !x.trainerOnly)) for (const s of flattenSteps(rideVersion(w, 'trainer', r.ftp).blocks)) {
      if (s.allOut) continue;
      const watts = middleOf(s) * r.ftp, edge = zones.some((z) => Math.abs(z.high * r.ftp - watts) < 1);   // on a boundary, a watt either way
      if (!edge) expect(stepZone(s, zones), `${w.name} ${s.label} ${Math.round(watts)} W`).toBe(zoneAt(watts, r.ftp, zones));
    }
  });
});
