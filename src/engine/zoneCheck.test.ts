import { describe, expect, it } from 'vitest';
import { steadyStretches } from './rideDetail';
import { checkBoundaries, steadyLine, type SteadyPoint } from './zoneCheck';

describe('steady stretches of a ride', () => {
  const secs = (n: number, v: number) => new Array<number>(n).fill(v);
  it('finds a stretch held steady and takes the heart rate once settled', () => {
    // Ten minutes at 180 W; the heart climbs for two minutes, then sits at 135.
    const w = secs(600, 180), hr = [...Array.from({ length: 120 }, (_, i) => 110 + i * 25 / 120), ...secs(480, 135)];
    const st = steadyStretches(w, hr);
    expect(st).toHaveLength(1);
    expect(st[0][0]).toBe(180);
    expect(st[0][1]).toBe(135);
    expect(st[0][3]).toBeGreaterThan(540);
  });
  it('leaves a short surge out entirely', () => {
    // Zone 2, a 40-second surge to 350 W, back to zone 2: the surge is no stretch, and the riding either side still is.
    const w = [...secs(400, 170), ...secs(40, 350), ...secs(400, 170)], hr = [...secs(400, 130), ...secs(40, 133), ...secs(400, 134)];
    const st = steadyStretches(w, hr);
    expect(st.every((x) => x[0] < 200)).toBe(true);
    expect(st.length).toBeGreaterThanOrEqual(1);
  });
  it('finds nothing in a ride that never settles, or with no heart rate', () => {
    const jumpy = Array.from({ length: 900 }, (_, i) => (Math.floor(i / 45) % 2 ? 120 : 260));
    expect(steadyStretches(jumpy, secs(900, 140))).toEqual([]);
    expect(steadyStretches(secs(600, 180), secs(600, 0))).toEqual([]);
  });
});

describe('zones judged from steady riding', () => {
  // A rider whose heart sits at 100 + 0.36 × (watts − 100) once settled.
  const pts: SteadyPoint[] = [];
  for (let k = 0; k < 30; k++) { const watts = 120 + k * 5; pts.push({ watts, hr: 100 + 0.36 * (watts - 100) + (k % 3 - 1), at: 600, len: 400 }); }
  const line = steadyLine(pts)!;
  it('draws the line through the early stretches, untilted by late ones', () => {
    expect(line.slope).toBeCloseTo(0.36, 1);
    const late = [...pts, ...Array.from({ length: 10 }, (_, k) => ({ watts: 150 + k * 3, hr: 140, at: 7000, len: 400 }))];
    expect(steadyLine(late)!.slope).toBeCloseTo(line.slope, 6);
  });
  it('reads each boundary off the line and calls out a gap of more than five beats', () => {
    const c = checkBoundaries(pts, line, [{ name: 'Top of zone 2', watts: 188, hr: 134 }, { name: 'Top of zone 3', watts: 230, hr: 140 }, { name: 'Threshold', watts: 320, hr: 170 }]);
    expect(c[0]).toMatchObject({ settles: 132, gap: -2, reading: 'agree' });
    expect(c[1]).toMatchObject({ settles: 147, gap: 7, reading: 'disagree' });
    expect(c[2].reading).toBe('beyond');
  });
  it('does not judge on too few stretches, or too narrow a spread of power', () => {
    expect(steadyLine(pts.slice(0, 5))).toBeUndefined();
    expect(steadyLine(pts.slice(0, 7).map((p) => ({ ...p, watts: 150 })))).toBeUndefined();
    const sparse = checkBoundaries(pts.filter((p) => p.watts < 150 || p.watts > 250), line, [{ name: 'Top of zone 2', watts: 188, hr: 134 }]);
    expect(sparse[0].reading).not.toBe('few'); expect(sparse[0].tentative).toBe(true);   // judged on what there is, and said to be tentative
  });
});
