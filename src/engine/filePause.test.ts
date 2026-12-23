import { describe, expect, it } from 'vitest';
import { fromGpx, fromTcx } from '../import/readers';
import { rideFromParsed } from '../import/importer';
import { ownNumbers, type OwnContext } from './ownNumbers';

/** What Help says of a .tcx or .gpx file (export-differences, "Pauses"): a gap of more than five seconds between recorded points is a pause, and one of five is not. */
const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 9, 0, s)).toISOString();
// 120 seconds at 100 W, a gap, then 120 seconds at 200 W.
const times = (gap: number) => [...Array.from({ length: 120 }, (_, i) => [i, 100]), ...Array.from({ length: 120 }, (_, i) => [119 + gap + i, 200])];
const gpx = (gap: number) => `<gpx><trk><type>cycling</type><trkseg>${times(gap).map(([t, w]) => `<trkpt lat="1" lon="1"><time>${at(t)}</time><extensions><power>${w}</power><hr>${w}</hr></extensions></trkpt>`).join('')}</trkseg></trk></gpx>`;
const tcx = (gap: number) => `<TrainingCenterDatabase><Activity Sport="Biking"><Lap StartTime="${at(0)}"><TotalTimeSeconds>240</TotalTimeSeconds><Track>${times(gap).map(([t, w]) => `<Trackpoint><Time>${at(t)}</Time><HeartRateBpm><Value>${w}</Value></HeartRateBpm><Extensions><Watts>${w}</Watts></Extensions></Trackpoint>`).join('')}</Track></Lap></Activity></TrainingCenterDatabase>`;
const zone = [{ n: 1, name: 'All', low: 0, high: 9 }] as unknown as OwnContext['powerZones'];
const ctx: OwnContext = { sport: 'ride', ftp: 250, lthr: 160, powerZones: zone, hrZones: zone, has: {} };
const read = { gpx: (g: number) => fromGpx(gpx(g))!, tcx: (g: number) => fromTcx(tcx(g))! };

describe('a gap in a .tcx or .gpx file', () => {
  for (const kind of ['gpx', 'tcx'] as const) {
    it(`of more than five seconds is a pause (.${kind})`, () => {
      for (const gap of [6, 600]) {
        const n = ownNumbers(read[kind](gap).streams!, ctx);
        expect([n.averagePower, n.averageHr, n.powerZoneSeconds, n.hrZoneSeconds], `${gap}`).toEqual([150, 150, [240], [240]]);
      }
    });
    it(`of five seconds is ridden time, at the last reading (.${kind})`, () => {
      const n = ownNumbers(read[kind](5).streams!, ctx);
      expect([n.powerZoneSeconds, n.hrZoneSeconds]).toEqual([[244], [244]]);
    });
  }
  it('does not shorten the moving time, which is the file\'s own', () => {
    expect(rideFromParsed(read.gpx(600)).seconds).toBe(119 + 600 + 119);
    expect(rideFromParsed(read.tcx(600)).seconds).toBe(240);
  });
});
