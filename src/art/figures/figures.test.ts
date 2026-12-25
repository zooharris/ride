import { describe, expect, it } from 'vitest';
import { backBend, basis, hipBend, len, sub, type V } from './body';
import { bodyAt, shapesAt, windowFor, type Move } from './draw';
import { MOVE, MOVES } from './moves';
import { lengthOf, poseAt } from './time';
import { EXERCISES } from '../../library/strength';

const N = 60;
const times = (m: Move) => Array.from({ length: N }, (_, i) => (i / N) * lengthOf(m.keys));
const at = (id: string, when: 'start' | 'finish') => { const m = MOVE.get(id)!; return bodyAt(m, when === 'start' ? m.start : m.finish!); };

describe('every drawn exercise', () => {
  for (const m of MOVES) describe(m.id, () => {
    const poses = times(m).map((t) => poseAt(m.keys, t)), bodies = times(m).map((t) => bodyAt(m, t));
    it('is an exercise of the Library, says what it shows, and closes its loop', () => {
      expect(EXERCISES.some((e) => e.id === m.id)).toBe(true);
      expect(m.says.length).toBeGreaterThan(40); expect(m.watch.length).toBeGreaterThan(20);
      expect(JSON.stringify(m.keys[0].pose)).toBe(JSON.stringify(m.keys[m.keys.length - 1].pose));
    });
    it('reaches every place it is given: no foot or hand falls short', () => {
      for (const b of bodies) for (const l of [b.legR, b.legL, b.armR, b.armL]) expect(l.short).toBeLessThan(0.012);
    });
    it('keeps a planted foot and a fixed hand where they are', () => {
      const fixed = (get: (p: (typeof poses)[number]) => V | undefined, is: (b: (typeof bodies)[number]) => V) => {
        const first = get(poses[0]); if (!first || !poses.every((p) => len(sub(get(p)!, first)) < 1e-9)) return;
        for (const b of bodies) expect(len(sub(is(b), is(bodies[0])))).toBeLessThan(0.012);
      };
      fixed((p) => p.lR.a, (b) => b.legR.end); fixed((p) => p.lL.a, (b) => b.legL.end); fixed((p) => p.aR.h, (b) => b.gripR); fixed((p) => p.aL.h, (b) => b.gripL);
    });
    it('stays inside the range of a healthy joint, with no jump between frames', () => {
      bodies.forEach((b, i) => {
        for (const l of [b.legR, b.legL]) expect(l.bend).toBeLessThan(140);
        for (const l of [b.armR, b.armL]) expect(l.bend).toBeLessThan(155);
        for (const s of ['R', 'L'] as const) expect(hipBend(b, s)).toBeLessThan(125);
        expect(backBend(b)).toBeLessThan(60);
        const was = bodies[(i + N - 1) % N];
        for (const j of ['mid', 'end'] as const) for (const k of ['armR', 'armL', 'legR', 'legL'] as const) expect(len(sub(b[k][j], was[k][j]))).toBeLessThan(0.3);
      });
    });
    it('draws clean numbers inside its window', () => {
      expect(windowFor(m)).toMatch(/^-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+$/);
      for (const t of times(m)) for (const s of shapesAt(m, t)) expect(s.d).not.toMatch(/NaN|Infinity|undefined/);
    });
  });
});

const pitchOf = (v: V) => (Math.atan2(v[0], v[1]) * 180) / Math.PI;
describe('the movement each one shows', () => {
  it('squat: thighs level, knees over the feet, weight over the middle of the foot', () => {
    const b = at('bw-squat', 'finish');
    expect(Math.abs(b.hip[1] - b.legR.mid[1])).toBeLessThan(0.05);
    expect(b.legR.mid[0]).toBeLessThan(b.legR.end[0] + 0.24);
    expect(b.legR.mid[2]).toBeGreaterThan(b.legR.end[2] - 0.02);
  });
  it('Romanian deadlift: a flat back, soft knees, the dumbbells over the feet the whole way', () => {
    const m = MOVE.get('db-rdl')!;
    for (const t of times(m)) { const b = bodyAt(m, t); expect(backBend(b)).toBeLessThan(5); expect(b.gripR[0]).toBeGreaterThan(0.02); expect(b.gripR[0]).toBeLessThan(0.16); expect(b.legR.bend).toBeLessThan(35); }
    expect(at('db-rdl', 'finish').hip[0]).toBeLessThan(-0.2);
  });
  it('push-up and plank: one straight line from shoulders to ankles', () => {
    for (const id of ['pushup', 'plank']) for (const t of times(MOVE.get(id)!)) { const b = bodyAt(MOVE.get(id)!, t); expect(b.legR.bend).toBeLessThan(15); expect(hipBend(b, 'R')).toBeLessThan(10); }
    expect(at('pushup', 'finish').armR.top[1]).toBeLessThan(0.22);
  });
  it('pull-up: straight arms below, the chin over the bar at the top', () => {
    expect(at('pull-up', 'start').armR.bend).toBeLessThan(25);
    expect(at('pull-up', 'finish').head[1] - 0.1).toBeGreaterThan(at('pull-up', 'finish').gripR[1]);
  });
  it('row: the back stays level and the elbow passes above it', () => {
    const b = at('one-arm-row', 'finish'); expect(b.armR.mid[1]).toBeGreaterThan(b.armR.top[1]);
    for (const t of times(MOVE.get('one-arm-row')!)) expect(backBend(bodyAt(MOVE.get('one-arm-row')!, t))).toBeLessThan(6);
  });
  it('swing: the hips are through before the arms rise', () => {
    const m = MOVE.get('kb-swing')!, b = bodyAt(m, 0.42);
    expect(Math.abs(pitchOf(b.chestB.u))).toBeLessThan(10); expect(b.gripR[1]).toBeLessThan(1.0);
    for (const t of times(m)) expect(backBend(bodyAt(m, t))).toBeLessThan(5);
  });
  it('split squat: the front shin near upright, the back knee just off the floor', () => {
    const b = at('split-squat', 'finish'), shin = sub(b.legR.mid, b.legR.end);
    expect(Math.abs(pitchOf(shin))).toBeLessThan(12); expect(b.legL.mid[1]).toBeLessThan(0.2); expect(b.legL.mid[1]).toBeGreaterThan(0.06);
  });
  it('Pallof press: the hands go straight out and the trunk does not turn', () => {
    const m = MOVE.get('pallof')!;
    for (const t of times(m)) { const b = bodyAt(m, t); expect(Math.abs(b.chestB.f[2])).toBeLessThan(0.001); expect(Math.abs(b.gripR[2] + b.gripL[2])).toBeLessThan(0.02); }
  });
  it('woodchop: hips and chest turn, the hands stay together', () => {
    const m = MOVE.get('cable-woodchop')!;
    expect(at('cable-woodchop', 'start').pel.f[2]).toBeLessThan(-0.3); expect(at('cable-woodchop', 'finish').pel.f[2]).toBeGreaterThan(0.3);
    for (const t of times(m)) { const b = bodyAt(m, t); expect(len(sub(b.gripR, b.gripL))).toBeLessThan(0.12); }
  });
  it('leg press: to about a right angle, never locked, the feet on the plate', () => {
    expect(at('leg-press', 'finish').legR.bend).toBeGreaterThan(80); expect(at('leg-press', 'finish').legR.bend).toBeLessThan(100);
    expect(at('leg-press', 'start').legR.bend).toBeGreaterThan(8);
    const m = MOVE.get('leg-press')!, gap = (t: number) => len(sub(bodyAt(m, t).x.plate, bodyAt(m, t).legR.end));
    for (const t of times(m)) expect(Math.abs(gap(t) - gap(0))).toBeLessThan(0.01);
  });
  it('pulldown: straight arms above, the bar at the top of the chest in front of the neck', () => {
    expect(at('lat-pulldown', 'start').armR.bend).toBeLessThan(30);
    const b = at('lat-pulldown', 'finish'); expect(b.gripR[0]).toBeGreaterThan(b.neck[0]); expect(Math.abs(b.gripR[1] - b.armR.top[1])).toBeLessThan(0.1);
  });
  it('ball curl: the hips never drop below the line they started on', () => {
    const m = MOVE.get('ball-hamstring-curl')!, h0 = bodyAt(m, 0).hip[1];
    for (const t of times(m)) expect(bodyAt(m, t).hip[1]).toBeGreaterThan(h0 - 0.005);
  });
  it('a turn to the left faces the left', () => { expect(basis([0, 90, 0]).f[2]).toBeCloseTo(-1); });
});
