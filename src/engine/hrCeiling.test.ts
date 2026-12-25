import { describe, expect, it } from 'vitest';
import type { Profile } from './types';
import { bpmFor, footZoneTable, hrRangeOf, hrTopsUnder, hrTopsShown, ladderTops, rideHrZones, rideLadders, validTops, zoneAt, zoneTable } from './zones';
import { bandBpm, FOOT_BANDS } from './foot';
import { flattenSteps, renderIntervalsText, stepTargets } from './workout';
import { rideVersion } from './ranges';
import { analyseRide } from './analysis';
import { buildTimeline, heldBand } from '../player/timeline';
import { LIBRARY } from '../library/workouts';
import { numbersToPush } from '../sync/intervals';

const rider = (lthr: number, maxHr: number, o: Partial<Profile> = {}): Profile => ({ name: 'T', ftp: 230, lthr, maxHr, restingHr: 50, weightKg: 75, basis: 'hr', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, ...o });
/** Every threshold and max heart rate Settings accepts together. */
const pairs: Array<[number, number]> = [];
for (let l = 80; l <= 220; l++) for (let m = Math.max(100, l + 1); m <= 230; m++) pairs.push([l, m]);

describe('no heart-rate zone or target passes the rider’s max heart rate, for every threshold and max', () => {
  it(`zone tables, on the bike and on foot (${pairs.length} pairs)`, () => {
    for (const [l, m] of pairs) for (const table of [zoneTable(rider(l, m), 'hr'), footZoneTable(rider(l, m))]) {
      let next = 0;
      for (const r of table) {
        if (r.empty) { if (r.low <= m) throw new Error(`${l}/${m}: Z${r.zone.n} called empty from ${r.low}`); continue; }
        if (r.high == null || r.low > r.high || r.high > m || r.low !== next) throw new Error(`${l}/${m}: Z${r.zone.n} ${r.low}–${r.high}`);
        next = r.high + 1;
      }
      // Between them the zones hold every beat up to the max, and no more.
      expect(next).toBe(m + 1);
    }
  });
  it('targets at any effort, and the bands of runs and walks', () => {
    for (const [l, m] of pairs) {
      const p = rider(l, m);
      for (let f = 0.3; f <= 1.8; f += 0.1) {
        const r = hrRangeOf(f, f + 0.08, p);
        if (r.high > m || r.low >= r.high || r.high - r.low < 2) throw new Error(`${l}/${m} at ${f}: ${r.low}–${r.high}`);
        if (bpmFor(p, f) > m) throw new Error(`${l}/${m} ceiling ${bpmFor(p, f)}`);
      }
      for (const b of FOOT_BANDS) { const x = bandBpm(b, p)!; if (x.high > m || x.low > x.high) throw new Error(`${l}/${m} ${b.key}: ${x.low}–${x.high}`); }
    }
  });
  const some: Array<[number, number]> = [[175, 182], [181, 182], [165, 172], [160, 200], [120, 122]];
  it('every ride of the Library: on screen, in the player, sent, and as its activity is judged', () => {
    for (const [l, m] of some) {
      const p = rider(l, m);
      for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.bases.includes('hr'))) {
        const ride = rideVersion(w, 'trainer', p.ftp);
        for (const s of flattenSteps(ride.blocks)) for (const n of stepTargets(s, p).bpm.match(/\d+/g) ?? []) expect(Number(n), w.name).toBeLessThanOrEqual(m);
        for (const s of buildTimeline(w, p)) expect(heldBand(s, 'hr', p).high).toBeLessThanOrEqual(m);
        for (const x of renderIntervalsText(ride, 'hr', rideLadders(p)).matchAll(/-(\d+)% LTHR/g)) expect((Number(x[1]) / 100) * l, `${w.name} ${x[0]}`).toBeLessThanOrEqual(m + 1e-6);
        for (const s of analyseRide(w, p, 'hr', [], [], []).steps) expect(s.targetHigh).toBeLessThanOrEqual(m);
      }
    }
  });
  it('zone tops sent to another platform rise and stay under the max sent with them, or are not sent', () => {
    for (const [l, m] of pairs) { const t = numbersToPush(rider(l, m)).hrZoneTops; if (t && (!validTops(t) || t[5] >= m)) throw new Error(`${l}/${m}: ${t}`); }
    expect(hrTopsUnder([140, 150, 160, 175, 185, 192], 182)).toEqual([140, 150, 160, 175, 180, 181]);
    expect(hrTopsShown(rideHrZones(rider(175, 182)), rider(175, 182)).every((t) => t <= 182)).toBe(true);
  });
});
describe('a rider whose zones already fit is not touched', () => {
  it('threshold 160, max 185: the table, the targets and the tops are as they were', () => {
    const p = rider(160, 185);
    expect(zoneTable(p, 'hr').map((r) => [r.low, r.high])).toEqual([[0, 131], [132, 142], [143, 150], [151, 160], [161, 169], [170, 176], [177, 185]]);
    expect(numbersToPush(p).hrZoneTops).toEqual(ladderTops(rideHrZones(p), 160));
    expect(hrRangeOf(0.95, 1.02, p)).toEqual(hrRangeOf(0.95, 1.02, rider(160, 0)));
  });
  it('which zone a beat is counted in never depends on the max', () => {
    for (let b = 100; b <= 182; b++) expect(zoneAt(b, 175, rideHrZones(rider(175, 182)))).toBe(zoneAt(b, 175, rideHrZones(rider(175, 0))));
  });
  it('with no max known, nothing is cut', () => expect(zoneTable(rider(175, 0), 'hr')[6]).toMatchObject({ low: 193, high: null }));
});
