import { describe, expect, it } from 'vitest';
import { partZoneTime, zoneBands, breathBands } from './activityParts';
import { bandBpm } from './foot';
import { ownNumbers } from './ownNumbers';
import { zoneTime } from './reads';
import { breathFrom, breathZoneOf, breathZones, footHrZones, HR_ZONES, ladderTops, POWER_ZONES, rideHrZones, ridePowerZones, tableOf, zoneAt, type Zone } from './zones';
import type { Profile } from './types';
import { LIBRARY } from '../library/workouts';
import { middleOf, rideVersion } from './ranges';
import { flattenSteps, stepZone } from './workout';

/**
 * One rule for a value at a zone boundary (23 Dec 2026): the table the rider sees and everything that counts or colors by
 * zone put every whole watt and beat in the same zone. Every rider here is made up.
 */
const rider = (o: Partial<Profile> = {}): Profile => ({ name: 'Sam', ftp: 250, lthr: 160, maxHr: 230, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, ...o });
/** Every whole value from 0 to well into zone 7: in one row of the table, and counted in that row's zone. */
function check(zones: Zone[], threshold: number, sport: 'power' | 'hr'): void {
  const table = tableOf(zones, threshold), top = Math.ceil(threshold * 1.7);
  if (table[0].low !== 0 || table[6].high !== null) throw new Error(`${threshold}: the table does not run from 0 upward`);
  for (let i = 1; i < 7; i++) if (table[i].low !== table[i - 1].high! + 1) throw new Error(`${threshold}: a gap or an overlap below zone ${i + 1}`);
  expect(ladderTops(zones, threshold)).toEqual(table.slice(0, 6).map((r) => r.high));
  const row = (v: number) => table.filter((r) => v >= r.low && (r.high == null || v <= r.high)).map((r) => r.zone.n);
  const want = new Array<number>(7).fill(0), all: number[] = [];
  for (let v = 1; v <= top; v++) {
    const at = row(v);
    if (at.length !== 1 || zoneAt(v, threshold, zones) !== at[0]) throw new Error(`${threshold}: ${v} is in ${at}, counted in ${zoneAt(v, threshold, zones)}`);
    want[at[0] - 1]++; all.push(v);
  }
  // One second at each value, through each of the places that count time in zones.
  const time = all.map((_, i) => i), bands = zoneBands(zones, threshold);
  const own = ownNumbers(sport === 'power' ? { time, watts: all } : { time, heartrate: all }, { sport: 'ride', ftp: threshold, lthr: threshold, powerZones: zones, hrZones: zones, has: {} });
  expect(sport === 'power' ? own.powerZoneSeconds : own.hrZoneSeconds).toEqual(want);
  expect(zoneTime(time, all, (v) => zoneAt(v, threshold, zones), 7)).toEqual(want);
  expect(partZoneTime(time, all, 0, all.length - 1, bands)).toEqual(want);
}

describe('the zone table and the count agree at every boundary', () => {
  it('power, for every FTP from 100 to 450 W: the standard shares, the rider\'s own shares, and tops set in watts', () => {
    for (let ftp = 100; ftp <= 450; ftp++) {
      check(POWER_ZONES, ftp, 'power');
      check(ridePowerZones(rider({ ftp, powerZoneMode: 'pct', powerZonePcts: [57, 76, 89, 103, 121, 148] })), ftp, 'power');
      const watts = [0.54, 0.77, 0.91, 1.04, 1.19, 1.51].map((s) => Math.round(s * ftp));
      const own = ridePowerZones(rider({ ftp, powerZoneMode: 'abs', powerZoneWatts: watts }));
      check(own, ftp, 'power'); expect(ladderTops(own, ftp)).toEqual(watts);
    }
  });
  it('heart rate, for every threshold from 120 to 200 bpm, on the bike and on foot', () => {
    for (let lthr = 120; lthr <= 200; lthr++) {
      check(HR_ZONES, lthr, 'hr');
      const tops = [0.81, 0.88, 0.95, 0.99, 1.05, 1.09].map((s) => Math.round(s * lthr));
      check(rideHrZones(rider({ lthr, hrZoneMode: 'abs', hrZoneTops: tops })), lthr, 'hr');
      check(footHrZones(rider({ lthr, footLthr: lthr, footHrZoneMode: 'pct', footHrZonePcts: [80, 88, 93, 101, 105, 111] })), lthr, 'hr');
    }
  });
  it('the reported cases: 110 W at an FTP of 200 is zone 1, and threshold heart rate itself is zone 4', () => {
    expect(tableOf(POWER_ZONES, 200)[0].high).toBe(110);
    expect([zoneAt(110, 200, POWER_ZONES), zoneAt(111, 200, POWER_ZONES)]).toEqual([1, 2]);
    expect(tableOf(HR_ZONES, 160)[3].high).toBe(160);
    expect([zoneAt(160, 160, HR_ZONES), zoneAt(161, 160, HR_ZONES)]).toEqual([4, 5]);
  });
  it('a reading that is not whole goes with the whole number it is shown as', () => {
    expect([zoneAt(110.4, 200, POWER_ZONES), zoneAt(110.5, 200, POWER_ZONES)]).toEqual([1, 2]);
    expect(partZoneTime([0, 1], [110.4, 110.5], 0, 1, zoneBands(POWER_ZONES, 200)).slice(0, 2)).toEqual([1, 1]);
  });
  it('a walk or run set to whole zones asks for the table\'s own beats, on its page and in the file sent to a device', () => {
    for (let lthr = 120; lthr <= 200; lthr++) {
      const p = rider({ lthr }), table = tableOf(footHrZones(p), lthr);
      for (let z = 2; z <= 5; z++) expect(bandBpm({ zoneLow: z, zoneHigh: z + 1 }, p), `${lthr}, zone ${z}`).toEqual({ low: table[z - 1].low, high: table[z - 1].high });
    }
  });
});

describe('breathing zones', () => {
  it('have no gap or overlap: every tenth of a liter is in the one row that shows it, and is counted there', () => {
    for (const [vt1Ve, vt2Ve] of [[60.3, 88.7], [45, 70], [71.9, 104.4], [55, 100]]) {
      const zones = breathZones({ vt1Ve, vt2Ve })!, bands = breathBands(zones);
      for (let k = 1; k <= 2000; k++) {
        const ve = k / 10, rows = zones.filter((z) => ve >= breathFrom(z) - 1e-9 && ve <= z.high + 1e-9).map((z) => z.n);
        if (rows.length !== 1 || breathZoneOf(ve, zones) !== rows[0]) throw new Error(`${vt1Ve}/${vt2Ve}: ${ve} is in ${rows}, counted in ${breathZoneOf(ve, zones)}`);
        if (partZoneTime([0, 1], [ve, ve], 0, 1, bands)[rows[0] - 1] !== 2) throw new Error(`${ve} is counted in another band`);
      }
    }
  });
});

describe('a planned step whose middle is exactly on a zone line', () => {
  it('is in the zone below it, in both versions of every Library ride (24 Dec 2026: 431 steps once took the color above)', () => {
    for (const w of LIBRARY) if (w.kind === 'ride' && w.test !== 'ramp') for (const where of ['trainer', 'outdoor'] as const) for (const s of flattenSteps(rideVersion(w, where, 0).blocks)) {
      const mid = middleOf(s), i = POWER_ZONES.findIndex((z) => Math.abs(z.high - mid) < 1e-6);
      if (s.allOut || i < 0) continue;
      expect(stepZone(s), `${w.name}: ${mid}`).toBeLessThanOrEqual(POWER_ZONES[i].n);
    }
    // And one made for each line, whatever the Library holds.
    for (const z of POWER_ZONES.slice(0, 6)) for (const wide of [0, 0.03]) expect(stepZone({ kind: 'step', seconds: 300, intensity: z.high - wide, intensityHigh: z.high + wide })).toBeLessThanOrEqual(z.n);
  });
});
