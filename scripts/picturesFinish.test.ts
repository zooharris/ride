import { beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { draw } from '../tools/pictures-kit/mesh';
import { PILOT, scene, type Moment } from '../tools/pictures-kit/poses';
import { clearFloorLine, clearPatches, compare, cutOut, edgeColor, fit, overlap, placed, solid, steady, HERE, type Mask, type Pic } from '../tools/pictures-kit/picture';
import { readFileSync } from 'node:fs';

/** Stand-ins for returned pictures: the guide itself in a blue top, on a chosen background, at another size and place. */
const joints = JSON.parse(readFileSync('tools/pictures-kit/data/joints.json', 'utf8'));
const S = 512, mask = async (n: string): Promise<Mask> => Uint8Array.from(await sharp(`tools/pictures-kit/data/${n}.png`).toColourspace('b-w').raw().toBuffer(), (v) => (v > 60 ? 1 : 0));
const made = new Map<string, Pic>();
function returned(id: string, m: Moment, bg: [number, number, number, number], drop?: string): Pic {
  const key = `${id}${m}${bg}${drop}`, had = made.get(key); if (had) return had;
  const p = PILOT.find((x) => x.id === id)!, win = joints[`${id}-${m}`], solids = scene(p, m).filter((s) => !drop || !s.part.startsWith(drop)).map((s) => (s.part === 'chest' ? { ...s, color: [52, 132, 235] as [number, number, number] } : s));
  // The window of the real guide, worked back from the joints file: metres across, and where the floor is.
  const w = 1 / win.metre, y = -w * (1 - win.floor), x0 = joints[`${id}-start`].joints.hip[0], b = (p.poses.start.hip ?? [0, 0, 0]), c = Math.cos((p.view.turn * Math.PI) / 180), s = Math.sin((p.view.turn * Math.PI) / 180);
  const g = draw(solids, p.view, { x: b[0] * c - b[2] * s - x0 * w, y, w, h: w }, S, S, -99), d = new Uint8ClampedArray(S * S * 4);
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = g.kind[i] ? (k < 3 ? g.rgb[i * 3 + k] : 255) : bg[k];
  const out = { w: S, h: S, d }; made.set(key, out); return out;
}
const PINK: [number, number, number, number] = [255, 0, 255, 255], CLEAR: [number, number, number, number] = [0, 0, 0, 0], WHITE: [number, number, number, number] = [255, 255, 255, 255];
let start: Mask, finish: Mask, still: Mask;
beforeAll(async () => { start = await mask('bw-squat-start'); finish = await mask('bw-squat-finish'); still = await mask('bw-squat-still'); });

describe('finishing a returned picture', () => {
  it('takes away magenta, white and nothing, and says when it cannot', () => {
    for (const [bg, way] of [[PINK, 'magenta'], [WHITE, 'white'], [CLEAR, 'transparent']] as const) {
      const { pic, way: did } = cutOut(returned('bw-squat', 'finish', bg)); expect(did).toBe(way); expect(overlap(finish, solid(pic), HERE)).toBeGreaterThan(0.94);
      let tint = 0; for (let i = 0; i < pic.d.length; i += 4) if (pic.d[i + 3] > 200) tint = Math.max(tint, Math.min(pic.d[i], pic.d[i + 2]) - pic.d[i + 1]); expect(tint).toBeLessThan(40);
    }
    expect(cutOut({ w: 40, h: 40, d: Uint8ClampedArray.from({ length: 6400 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 251)) }).way).toBe('unknown');
    expect(edgeColor(returned('bw-squat', 'finish', PINK)).even).toBe(1);
  });
  it('finds the size and place again when the picture came back smaller and moved', () => {
    const { pic } = cutOut(returned('bw-squat', 'finish', PINK)), small = placed(pic, { s: 1.2, x: 0.05, y: -0.04 }, S), f = fit(finish, solid(small));
    expect(f.match).toBeGreaterThan(0.9); expect(f.s).toBeCloseTo(1 / 1.2, 1);
    const back = placed(small, f, S); expect(compare(back, finish, joints['bw-squat-finish'].joints, small).verdict).toBe('good');
  });
  it('lines the planted feet up between two frames', () => {
    const a = placed(cutOut(returned('bw-squat', 'start', PINK)).pic, HERE, 1024), b = placed(cutOut(returned('bw-squat', 'finish', PINK)).pic, { s: 1, x: 10 / 1024, y: -6 / 1024 }, 1024), s = steady(a, b, still);
    expect(s.after).toBeLessThan(s.before / 2); expect(s.x * 1024).toBeCloseTo(-10, -0.7); expect(s.y * 1024).toBeCloseTo(6, -0.7);
  });
  it('takes out a copied floor line and nothing of the figure', () => {
    const { pic } = cutOut(returned('bw-squat', 'start', PINK)), d = new Uint8ClampedArray(pic.d), y = Math.round(joints['bw-squat-start'].floor * S), g = solid(pic);
    for (let x = 0; x < S; x++) for (const v of [y, y + 1]) if (!d[(v * S + x) * 4 + 3]) d.set([150, 150, 150, 255], (v * S + x) * 4);
    const p = { w: S, h: S, d }; expect(clearFloorLine(p)).toBe(true); expect(overlap(g, solid(p), HERE)).toBeGreaterThan(0.99); expect(clearFloorLine(p)).toBe(false);
  });
  it('clears white shut in by the figure where the guide has background, and keeps a white shoe', () => {
    const { pic } = cutOut(returned('one-arm-row', 'start', CLEAR)), d = new Uint8ClampedArray(pic.d), g = solid(pic); let hole = 0;
    // Fill a gap between the arms with white, as today's pictures have.
    const [hx, hy] = joints['one-arm-row-start'].joints.elbowL, cx = Math.round((hx - 0.045) * S), cy = Math.round(hy * S);
    for (let y = -12; y <= 12; y++) for (let x = -14; x <= 14; x++) { const i = ((cy + y) * S + cx + x) * 4; if (!d[i + 3]) { d.set([255, 255, 255, 255], i); hole++; } }
    const p = { w: S, h: S, d }; if (hole > 120) { expect(clearPatches(p, g)).toBe(1); expect(overlap(g, solid(p), HERE)).toBeGreaterThan(0.99); }
    const [ax, ay] = joints['one-arm-row-start'].joints.ankleR; for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) d.set([255, 255, 255, 255], ((Math.round(ay * S) + y) * S + Math.round(ax * S) + x) * 4);
    expect(clearPatches(p, g, [[ax, ay]])).toBe(0);
  });
});
describe('checking a returned picture against its guide', () => {
  const look = (id: string, m: Moment, g: Mask, of: string, drop?: string) => { const { pic } = cutOut(returned(id, m, PINK, drop)), f = fit(g, solid(pic)); return compare(placed(pic, f, S), g, joints[of].joints, pic); };
  it('passes the right pose', () => { const l = look('bw-squat', 'finish', finish, 'bw-squat-finish'); expect(l.notes).toEqual([]); expect(l.verdict).toBe('good'); });
  it('refuses the pose of another moment', () => { expect(look('bw-squat', 'start', finish, 'bw-squat-finish').verdict).toBe('wrong'); expect(look('bw-squat', 'finish', start, 'bw-squat-start').verdict).toBe('wrong'); });
  it('sees a missing piece of equipment', async () => { const l = look('kb-swing', 'finish', await mask('kb-swing-finish'), 'kb-swing-finish', 'bell'); expect(l.verdict).not.toBe('good'); });
  it('sees a view turned the other way round', () => {
    const { pic } = cutOut(returned('bw-squat', 'finish', PINK)), d = new Uint8ClampedArray(pic.d.length); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) d.set(pic.d.subarray((y * S + S - 1 - x) * 4, (y * S + S - x) * 4), (y * S + x) * 4);
    const p = { w: S, h: S, d }, l = compare(placed(p, fit(finish, solid(p)), S), finish, joints['bw-squat-finish'].joints, p); expect(l.mirrored).toBe(true); expect(l.verdict).toBe('wrong');
  });
});
