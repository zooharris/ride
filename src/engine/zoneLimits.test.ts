import { afterEach, describe, expect, it } from 'vitest';
import { HR_LADDER, hrTops, hrZone, powerTops, powerZone, setOwnZones } from './zones';
import { zoneAt, zoneTable, rideHrZones, ridePowerZones } from '../cycling/engine/zones';
import { numbersFrom } from '../link';
import type { Profile } from '../cycling/engine/types';

/** Cockpit's zone colors and Antogo's zone table put every whole watt and beat in the same zone (23 Dec 2026). A made-up rider. */
const rider = (o: Partial<Profile>): Profile => ({ name: 'Sam', ftp: 250, lthr: 160, maxHr: 222, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, ...o });
afterEach(() => setOwnZones({}));

describe('a value at a zone boundary', () => {
  it('is in the zone the table says, for every FTP from 100 to 450 W, with the standard shares and with zones taken from Antogo', () => {
    for (let ftp = 100; ftp <= 450; ftp++) {
      const p = rider({ ftp }), table = zoneTable(p, 'power');
      for (const own of [undefined, numbersFrom(p).powerTops!.map((w) => w / ftp)]) {
        setOwnZones({ power: own });
        expect(powerTops(ftp), `${ftp}`).toEqual(table.slice(0, 6).map((r) => r.high));
        for (const row of table) for (const w of [row.low, row.high ?? row.low + 50]) if (powerZone(w, ftp) !== row.zone.n || zoneAt(w, ftp, ridePowerZones(p)) !== row.zone.n) throw new Error(`FTP ${ftp}, ${w} W`);
      }
    }
  });
  it('and for every threshold heart rate from 120 to 200', () => {
    for (let lthr = 120; lthr <= 200; lthr++) for (const maxHr of [lthr + 15, 222]) {
      const p = rider({ lthr, maxHr }), table = zoneTable(p, 'hr');
      for (const own of [HR_LADDER.map((f) => (f * lthr) / maxHr), numbersFrom(p).hrTops!.map((b) => b / maxHr)]) {
        setOwnZones({ hr: own });
        expect(hrTops(maxHr), `${lthr}`).toEqual(table.slice(0, 6).map((r) => r.high));
        for (const row of table) for (const b of [row.low, row.high ?? row.low + 5]) if (hrZone(b, maxHr) !== row.zone.n || zoneAt(b, lthr, rideHrZones(p)) !== row.zone.n) throw new Error(`threshold ${lthr}, ${b} bpm`);
      }
    }
  });
  it('follows the whole number on the screen: 110.4 W shows as 110 and is zone 1 at an FTP of 200, 110.6 shows as 111 and is zone 2', () => {
    expect([powerZone(110, 200), powerZone(110.4, 200), powerZone(110.6, 200), powerZone(111, 200)]).toEqual([1, 1, 2, 2]);
  });
});
