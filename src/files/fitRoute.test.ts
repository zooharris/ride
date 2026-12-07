import { describe, expect, it } from 'vitest';
import { FILE_ID, FitWriter, MANUFACTURER_DEVELOPMENT, SINT32, STRING, UINT16, UINT32, ENUM, type MesgDef } from '../export/fitWriter';
import { roadName } from '../ui/MapBlock';
import { isFitRoute, readFitRoute } from './fitRoute';
import { readFit } from './fitRead';

const SEMI = 2 ** 31 / 180;
const COURSE: MesgDef = { global: 31, local: 1, fields: [{ num: 5, type: STRING(16) }, { num: 4, type: ENUM }] };
const RECORD: MesgDef = { global: 20, local: 2, fields: [{ num: 0, type: SINT32 }, { num: 1, type: SINT32 }, { num: 2, type: UINT16 }, { num: 5, type: UINT32 }] };

/** An L-shaped course: 1 km north, then 1 km east, climbing 30 m on the way north. */
function course(points: Array<{ i: number; type: number; name?: string; noPos?: boolean }>, type = 6, room = 16): Uint8Array {
  const f = new FitWriter();
  const POINT: MesgDef = { global: 32, local: 3, fields: [{ num: 2, type: SINT32 }, { num: 3, type: SINT32 }, { num: 4, type: UINT32 }, { num: 5, type: ENUM }, { num: 6, type: STRING(room) }] };
  f.write(FILE_ID, { 0: type, 1: MANUFACTURER_DEVELOPMENT, 2: 0 });
  f.write(COURSE, { 5: 'Lunch loop', 4: 2 });
  const pts: Array<[number, number, number, number]> = [];
  let d = 0;
  for (let i = 0; i <= 20; i++) { pts.push([39.1 + i * 0.00045, -77.56, 100 + i * 1.5, d]); d += 50; }
  for (let i = 1; i <= 20; i++) { pts.push([39.109, -77.56 + i * 0.00058, 130, d]); d += 50; }
  for (const [la, lo, e, dd] of pts) f.write(RECORD, { 0: la * SEMI, 1: lo * SEMI, 2: (e + 500) * 5, 5: dd * 100 });
  for (const p of points) { const [la, lo, , dd] = pts[p.i]; f.write(POINT, { 2: p.noPos ? undefined : la * SEMI, 3: p.noPos ? undefined : lo * SEMI, 4: dd * 100, 5: p.type, 6: p.name }); }
  return f.finish();
}

describe('a route from a FIT file', () => {
  it('reads the path, the heights, the name and the turns', () => {
    const b = course([{ i: 20, type: 7, name: 'Market St' }, { i: 30, type: 6, name: 'Church St' }]);
    expect(isFitRoute(readFit(b))).toBe(true);
    const r = readFitRoute(b, 'x.fit');
    expect(r.name).toBe('Lunch loop');
    expect(r.length).toBeGreaterThan(1900); expect(r.length).toBeLessThan(2100);
    expect(r.hasEle).toBe(true); expect(r.ascent).toBeGreaterThan(20);
    expect(r.cues.map((c) => c.kind)).toEqual(['right', 'left']);
    expect(Math.abs(r.cues[0].at - 1000)).toBeLessThan(30);
    expect(roadName(r.cues[0].text)).toBe('Market St');
  });
  it('never names a road from a name that may have been cut short', () => {
    const r = readFitRoute(course([{ i: 20, type: 7, name: 'Right onto Marke' }, { i: 30, type: 6, name: 'Left' }]));
    expect(r.cues.map((c) => c.kind)).toEqual(['right', 'left']);
    expect(roadName(r.cues[0].text)).toBeUndefined(); expect(roadName(r.cues[1].text)).toBeUndefined();
  });
  it('places a turn by its distance when it has no position', () => {
    const r = readFitRoute(course([{ i: 20, type: 7, noPos: true }, { i: 30, type: 6, noPos: true }]));
    expect(Math.abs(r.cues[0].at - 1000)).toBeLessThan(30); expect(Math.abs(r.cues[1].at - 1500)).toBeLessThan(40);
  });
  it('finds its own turns when the file gives none', () => {
    const r = readFitRoute(course([]));
    expect(r.cues.some((c) => c.kind === 'right')).toBe(true);
  });
  it('a ride or workout is not taken for a route', () => {
    expect(isFitRoute(readFit(course([], 4)))).toBe(false);
    expect(isFitRoute(readFit(course([], 5)))).toBe(false);
  });
  it('counts a name in bytes, so a name cut inside letters such as é or ß is not used', () => {
    const r = readFitRoute(course([{ i: 20, type: 7, name: 'Königstraße Ost' }, { i: 30, type: 6, name: 'Rua São João X' }]));
    expect(roadName(r.cues[0].text)).toBeUndefined(); expect(roadName(r.cues[1].text)).toBeUndefined();
  });
  it('knows how much room the file gave a name', () => {
    expect(roadName(readFitRoute(course([{ i: 20, type: 7, name: 'Pennsylvania Avenue' }, { i: 30, type: 6 }], 6, 10)).cues[0].text)).toBeUndefined();
    expect(roadName(readFitRoute(course([{ i: 20, type: 7, name: 'Pennsylvania Avenue' }, { i: 30, type: 6 }], 6, 32)).cues[0].text)).toBe('Pennsylvania Avenue');
  });
  it("takes the turn from the file's own type, never from the road's name", () => {
    const r = readFitRoute(course([{ i: 20, type: 7, name: 'Left Fork Rd' }, { i: 30, type: 7, name: 'Bayou Turnpike' }]));
    expect(r.cues.map((c) => c.kind)).toEqual(['right', 'right']);
  });
});
