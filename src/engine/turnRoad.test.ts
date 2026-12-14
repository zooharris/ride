import { describe, expect, it } from 'vitest';
import { cueRoad, roadAfterTurn } from './turnRoad';
import { turnWords } from './guide';
import type { Cue, Route } from './route';
import type { NamedWay } from '../watch/roads';

// A made-up crossroads: the route runs north up Main St, turns right (east) onto Glade Dr.
const lat0 = 38.95, lon0 = -77.35, mLat = 1 / 111000, mLon = 1 / (111000 * Math.cos((lat0 * Math.PI) / 180));
const pts: Array<[number, number]> = [];
for (let m = 0; m <= 300; m += 10) pts.push([lat0 + m * mLat, lon0]);
for (let m = 10; m <= 400; m += 10) pts.push([lat0 + 300 * mLat, lon0 + m * mLon]);
const dist = pts.map((_, i) => i * 10);
const route: Route = { id: 'r', name: 'Test', added: 0, lat: pts.map((p) => p[0]), lon: pts.map((p) => p[1]), ele: [], dist, length: dist[dist.length - 1], ascent: 0, hasEle: false, cues: [], climbs: [] } as unknown as Route;
const turn: Cue = { at: 300, kind: 'right' };
const main: NamedWay = { k: 2, n: 'Main St', p: [[lat0 - 0.001, lon0], [lat0 + 0.01, lon0]] };
const glade: NamedWay = { k: 2, n: 'Glade Dr', p: [[lat0 + 300 * mLat + 2 * mLat, lon0 - 0.001], [lat0 + 300 * mLat + 2 * mLat, lon0 + 0.01]] };

describe('turns name the street from the map', () => {
  it('names the road the route follows after the turn', () => {
    expect(roadAfterTurn(route, turn, [main, glade])).toBe('Glade Dr');
  });
  it('names nothing when no road carries the route there, or two do equally', () => {
    expect(roadAfterTurn(route, turn, [main])).toBeUndefined();
    expect(roadAfterTurn(route, turn, [main, glade, { ...glade, n: 'Glade Drive Service' }])).toBeUndefined();
  });
  it('says it in the voice, and lets a name from the route file win', () => {
    expect(turnWords({ ...turn, mapRoad: 'Glade Dr' })).toBe('turn right onto Glade Dr');
    expect(cueRoad({ ...turn, text: 'Turn right onto Market St', mapRoad: 'Glade Dr' })).toBe('Market St');
    expect(turnWords({ ...turn, text: 'Turn right onto Market St', mapRoad: 'Glade Dr' })).toBe('Turn right onto Market St');
    expect(turnWords({ ...turn, text: 'Right', mapRoad: 'Glade Dr' })).toBe('turn right onto Glade Dr');
    expect(turnWords(turn)).toBe('turn right');
  });
});
