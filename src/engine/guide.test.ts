import { describe, expect, it } from 'vitest';
import { GUIDE, farWords, sideWords, startGuide, stepGuide, turnWords, type GuideState } from './guide';
import { ahead, build, nearest } from './route';

// A straight road north for 2 km, then a right turn east for 1 km.
const pts = [
  ...Array.from({ length: 41 }, (_, i) => ({ lat: 39 + (i * 50) / 111320, lon: -77 })),
  ...Array.from({ length: 20 }, (_, i) => ({ lat: 39 + 2000 / 111320, lon: -77 + ((i + 1) * 50) / (111320 * Math.cos(39 * Math.PI / 180)) })),
];
const r = build('Test', pts, [{ lat: 39 + 2000 / 111320, lon: -77, text: 'Right onto Snickersville Turnpike', type: 'right' }, { lat: 39 + 2000 / 111320, lon: -77 + 900 / (111320 * Math.cos(39 * Math.PI / 180)), text: 'Left onto Main Street', type: 'left' }] as never, 'test.gpx');

function ride(path: Array<[number, number]>) {
  let st: GuideState = startGuide();
  const said: string[] = [];
  let along: number | undefined;
  for (const [lat, lon] of path) {
    const w = nearest(r, lat, lon, st.phase === 'toStart' ? undefined : along);
    along = w.along;
    const g = stepGuide(st, r, lat, lon, w, ahead(r, w), true);
    st = g.state;
    said.push(...g.say.map((s) => s.kind));
  }
  return { st, said };
}

describe('guidance along a route', () => {
  it('points to the start from off the route, then says when the rider is there', () => {
    const away: Array<[number, number]> = [[38.995, -77.004], [38.997, -77.002], [38.999, -77.0005], [39.0001, -77]];
    const { said, st } = ride(away);
    expect(said).toEqual(['start', 'atStart']);
    expect(st.phase).toBe('onRoute');
  });

  it('joins the route midway when the rider rides onto it', () => {
    const { said } = ride([[39.009, -77.005], [39.009, -77.0002]]);
    expect(said).toEqual(['start', 'joined']);
  });

  it('calls a turn ahead and at the turn, each once, with the road named', () => {
    const north = Array.from({ length: 45 }, (_, i) => [39 + (i * 45) / 111320, -77] as [number, number]);
    const { said } = ride(north);
    expect(said.filter((k) => k === 'turnSoon').length).toBe(1);
    expect(said.filter((k) => k === 'turnNow').length).toBe(1);
    expect(turnWords(r.cues[0])).toBe('Right onto Snickersville Turnpike');
  });

  it('says off route, points back, and says back on route', () => {
    let st: GuideState = { phase: 'onRoute', said: [] };
    const step = (lat: number, lon: number) => { const w = nearest(r, lat, lon, 400); const g = stepGuide(st, r, lat, lon, w, ahead(r, w), false); st = g.state; return g; };
    const off = step(39 + 400 / 111320, -77 + 120 / (111320 * Math.cos(39 * Math.PI / 180)));
    expect(off.say.map((s) => s.kind)).toEqual(['off']);
    expect(off.pointer!.dist).toBeGreaterThan(GUIDE.offM);
    const back = step(39 + 420 / 111320, -77);
    expect(back.say.map((s) => s.kind)).toEqual(['back']);
  });

  it('says distances and sides plainly', () => {
    expect(farWords(180, true)).toBe('600 feet');
    expect(farWords(1609.344 * 0.62, true)).toBe('0.6 miles');
    expect(farWords(320, false)).toBe('300 metres');
    expect(sideWords(10, 0)).toBe('ahead');
    expect(sideWords(270, 0)).toBe('to your left');
    expect(sideWords(180, 0)).toBe('behind you');
  });
});
