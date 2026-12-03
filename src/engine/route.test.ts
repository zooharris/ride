import { describe, expect, it } from 'vitest';
import { ahead, build, findClimbs, nearest, readRoute, turns } from './route';

/** A pretend road: north for 2 km on the flat, then a right turn east and 2 km climbing at 5 per cent, then 1 km flat. */
function road() {
  const pts: Array<{ lat: number; lon: number; ele: number }> = [];
  const m = 1 / 111195;
  for (let d = 0; d <= 2000; d += 20) pts.push({ lat: 39 + d * m, lon: -77.4, ele: 100 });
  const k = 1 / (111195 * Math.cos((39 * Math.PI) / 180));
  for (let d = 20; d <= 3000; d += 20) pts.push({ lat: 39 + 2000 * m, lon: -77.4 + d * k, ele: 100 + Math.min(d, 2000) * 0.05 });
  return pts;
}

describe('a route', () => {
  it('is measured: length, climbing, its one climb and its one turn', () => {
    const r = build('Test', road());
    expect(r.length).toBeGreaterThan(4950);
    expect(r.length).toBeLessThan(5050);
    expect(r.ascent).toBeGreaterThan(90);
    expect(r.ascent).toBeLessThan(105);
    expect(r.climbs).toHaveLength(1);
    expect(r.climbs[0].from).toBeGreaterThan(1850);
    expect(r.climbs[0].from).toBeLessThan(2150);
    expect(r.climbs[0].to).toBeGreaterThan(3900);
    expect(r.climbs[0].grade).toBeGreaterThan(4.3);
    expect(r.climbs[0].grade).toBeLessThan(5.3);
    expect(r.cues).toHaveLength(1);
    expect(r.cues[0].kind).toBe('right');
    expect(Math.abs(r.cues[0].at - 2000)).toBeLessThan(25);
  });
  it('finds no climb on a flat road, and no turn on a straight one', () => {
    const r = build('Flat', road().slice(0, 100));
    expect(findClimbs(r)).toHaveLength(0);
    expect(turns(r)).toHaveLength(0);
  });
  it('knows where the rider is, what is left, and when they have left it', () => {
    const r = build('Test', road());
    const m = 1 / 111195;
    const w = nearest(r, 39 + 1000 * m, -77.4 + 0.00005);
    expect(Math.abs(w.along - 1000)).toBeLessThan(5);
    expect(w.off).toBeLessThan(6);
    const a = ahead(r, w);
    expect(a.offRoute).toBe(false);
    expect(Math.abs(a.left - 4000)).toBeLessThan(30);
    expect(Math.abs(a.cueIn! - 1000)).toBeLessThan(30);
    expect(a.onClimb).toBe(false);
    expect(a.climbIn!).toBeGreaterThan(800);
    expect(a.ascentLeft).toBeGreaterThan(90);
    const far = ahead(r, nearest(r, 39 + 1000 * m, -77.4 + 0.002, w.along));
    expect(far.offRoute).toBe(true);
    const k = 1 / (111195 * Math.cos((39 * Math.PI) / 180));
    const on = ahead(r, nearest(r, 39 + 2000 * m, -77.4 + 1000 * k, 2900));
    expect(on.onClimb).toBe(true);
    expect(Math.abs(on.climbLeft! - 1000)).toBeLessThan(130);
    expect(on.climbGainLeft!).toBeGreaterThan(40);
    expect(on.climbGainLeft!).toBeLessThan(56);
    expect(on.gradeAhead!).toBeGreaterThan(4);
  });
  it('follows an out-and-back in order', () => {
    const out = road().slice(0, 60), pts = [...out, ...out.slice().reverse().map((p) => ({ ...p, lon: p.lon + 0.00002 }))];
    const r = build('Out and back', pts);
    const m = 1 / 111195;
    const going = nearest(r, 39 + 600 * m, -77.4, 550), coming = nearest(r, 39 + 600 * m, -77.4, r.length - 650);
    expect(going.along).toBeLessThan(700);
    expect(coming.along).toBeGreaterThan(r.length - 700);
  });
});

describe('reading route files', () => {
  it('reads a GPX track with heights and a name', () => {
    const body = road().map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele></trkpt>`).join('');
    const r = readRoute(`<?xml version="1.0"?><gpx><metadata><name>ignored</name></metadata><trk><name>Loudoun &amp; back</name><trkseg>${body}</trkseg></trk></gpx>`, 'x.gpx');
    expect(r.name).toBe('Loudoun & back');
    expect(r.hasEle).toBe(true);
    expect(r.climbs).toHaveLength(1);
  });
  it('reads a TCX course and its turn notes', () => {
    const pts = road();
    const body = pts.map((p) => `<Trackpoint><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lon}</LongitudeDegrees></Position><AltitudeMeters>${p.ele}</AltitudeMeters></Trackpoint>`).join('');
    const cp = (i: number, type: string, notes: string) => `<CoursePoint><Name>${type}</Name><Position><LatitudeDegrees>${pts[i].lat}</LatitudeDegrees><LongitudeDegrees>${pts[i].lon}</LongitudeDegrees></Position><PointType>${type}</PointType><Notes>${notes}</Notes></CoursePoint>`;
    const r = readRoute(`<TrainingCenterDatabase><Courses><Course><Name>Club loop</Name><Track>${body}</Track>${cp(100, 'Right', 'Turn right onto Hill Rd')}${cp(200, 'Left', 'Turn left onto Top Ln')}</Course></Courses></TrainingCenterDatabase>`);
    expect(r.name).toBe('Club loop');
    expect(r.cues.map((c) => c.kind)).toEqual(['right', 'left']);
    expect(r.cues[0].text).toBe('Turn right onto Hill Rd');
  });
  it('says so plainly when a file holds no route', () => {
    expect(() => readRoute('<gpx></gpx>')).toThrow(/no route/);
  });
});
