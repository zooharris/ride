import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { backBend, hipBend, len, sub, type V } from '../src/art/figures/body';
import { EXERCISES } from '../src/library/strength';
import { PILOT, body, moments, type Moment } from '../tools/pictures-kit/poses';

const P = (id: string) => PILOT.find((p) => p.id === id)!, B = (id: string, m: Moment) => body(P(id), m);
const lean = (v: V) => Math.abs((Math.atan2(v[0], v[1]) * 180) / Math.PI);
describe('the pose guides', () => {
  it('are ten exercises of the Library, with three moments each and one for the hold', () => {
    expect(PILOT.length).toBe(10);
    for (const p of PILOT) { expect(EXERCISES.some((e) => e.id === p.id)).toBe(true); expect(moments(p).length).toBe(p.id === 'plank' ? 1 : 3); }
  });
  for (const p of PILOT) for (const m of moments(p)) it(`${p.id} ${m}: hands and feet reach their places, joints stay in range`, () => {
    const b = body(p, m);
    for (const l of [b.legR, b.legL, b.armR, b.armL]) expect(l.short).toBeLessThan(0.012);
    for (const l of [b.legR, b.legL]) expect(l.bend).toBeLessThan(140);
    for (const s of ['R', 'L'] as const) expect(hipBend(b, s)).toBeLessThan(125);
    if (p.id !== 'cable-woodchop') expect(backBend(b)).toBeLessThan(8);
  });
  for (const p of PILOT.filter((q) => !['leg-press', 'ball-hamstring-curl', 'cable-woodchop'].includes(q.id))) it(`${p.id}: the feet do not move`, () => {
    const a = body(p, 'start'); for (const m of moments(p)) { const b = body(p, m); expect(len(sub(a.legR.end, b.legR.end))).toBeLessThan(0.012); expect(len(sub(a.legL.end, b.legL.end))).toBeLessThan(0.012); }
  });
  it('squat: thighs level at the finish, knees over the feet, arms straight', () => {
    const b = B('bw-squat', 'finish'); expect(Math.abs(b.hip[1] - b.legR.mid[1])).toBeLessThan(0.05); expect(b.legR.mid[2]).toBeGreaterThan(b.legR.end[2] - 0.02); expect(b.armR.bend).toBeLessThan(25);
  });
  it('Romanian deadlift: soft knees, long arms, the dumbbells over the feet and close to the legs', () => {
    for (const m of moments(P('db-rdl'))) { const b = B('db-rdl', m); expect(b.legR.bend).toBeLessThan(36); expect(b.armR.bend).toBeLessThan(25); expect(b.gripR[0]).toBeGreaterThan(0.02); expect(b.gripR[0]).toBeLessThan(0.16); }
  });
  it('push-up: shoulders over the wrists, one straight line, the elbows over the wrists at the bottom', () => {
    const a = B('pushup', 'start'), z = B('pushup', 'finish');
    expect(Math.abs(a.armR.top[0] - a.armR.end[0])).toBeLessThan(0.08); expect(Math.abs(z.armR.mid[0] - z.armR.end[0])).toBeLessThan(0.13); expect(z.armR.top[1]).toBeLessThan(0.22);
    for (const m of moments(P('pushup'))) expect(hipBend(B('pushup', m), 'R')).toBeLessThan(10);
  });
  it('plank: elbows under the shoulders and one straight line', () => { const b = B('plank', 'start'); expect(Math.abs(b.armR.top[0] - b.armR.mid[0])).toBeLessThan(0.05); expect(hipBend(b, 'R')).toBeLessThan(10); });
  it('row: a long arm at the start, the dumbbell at the hip and the elbow above the back at the finish', () => {
    expect(B('one-arm-row', 'start').armR.bend).toBeLessThan(30); const b = B('one-arm-row', 'finish'); expect(b.armR.mid[1]).toBeGreaterThan(b.armR.top[1] - 0.02); expect(lean(sub(b.armR.mid, b.armR.end))).toBeLessThan(20);
  });
  it('swing: long arms, the bell behind the thighs, then at chest height with the body upright', () => {
    for (const m of moments(P('kb-swing'))) expect(B('kb-swing', m).armR.bend).toBeLessThan(28);
    const a = B('kb-swing', 'start'), z = B('kb-swing', 'finish'); expect(a.gripR[0]).toBeLessThan(a.legR.mid[0] - 0.1); expect(Math.abs(z.gripR[1] - z.armR.top[1])).toBeLessThan(0.1); expect(lean(z.chestB.u)).toBeLessThan(6);
  });
  it('Pallof press: hips level, chest forward, hands straight out at chest height', () => { for (const m of moments(P('pallof'))) { const b = B('pallof', m); expect(Math.abs(b.pel.r[1])).toBeLessThan(0.001); expect(Math.abs(b.chestB.f[2])).toBeLessThan(0.001); expect(Math.abs(b.gripR[1] - 1.21)).toBeLessThan(0.02); } expect(B('pallof', 'finish').armR.bend).toBeLessThan(25); });
  it('woodchop: the hands stay together and the hips turn with the chest', () => { for (const m of moments(P('cable-woodchop'))) { const b = B('cable-woodchop', m); expect(len(sub(b.gripR, b.gripL))).toBeLessThan(0.12); } expect(B('cable-woodchop', 'start').pel.f[2]).toBeLessThan(-0.3); expect(B('cable-woodchop', 'finish').pel.f[2]).toBeGreaterThan(0.3); });
  it('leg press: a right angle at the finish, never locked, the back on its pad', () => { expect(B('leg-press', 'finish').legR.bend).toBeGreaterThan(80); expect(B('leg-press', 'finish').legR.bend).toBeLessThan(100); expect(B('leg-press', 'start').legR.bend).toBeGreaterThan(8); });
  it('ball curl: one line at the start, the hips never lower, the feet on the ball', () => {
    const a = B('ball-hamstring-curl', 'start'); expect(hipBend(a, 'R')).toBeLessThan(12);
    for (const m of moments(P('ball-hamstring-curl'))) { const b = B('ball-hamstring-curl', m); expect(b.hip[1]).toBeGreaterThan(a.hip[1] - 0.005); const gap = len(sub(b.legR.end, b.x.ball)); expect(gap).toBeGreaterThan(0.3); expect(gap).toBeLessThan(0.37); }
  });
  it('have the data the checking tool reads', () => { const j = JSON.parse(readFileSync('tools/pictures-kit/data/joints.json', 'utf8')); for (const p of PILOT) for (const m of moments(p)) { const d = j[`${p.id}-${m}`]; expect(d).toBeTruthy(); for (const [x, y] of Object.values(d.joints) as number[][]) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(1); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(1); } expect(existsSync(`tools/pictures-kit/data/${p.id}-${m}.png`)).toBe(true); } });
});
