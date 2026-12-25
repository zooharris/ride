/** The ten pilot exercises as construction drawings: the pose at each key moment, the side it is seen from, and its equipment. */
import { add, along, basis, cross, mix, mul, pose, sub, unit, type Body, type Pose, type V } from '../../src/art/figures/body';
import { MOVE } from '../../src/art/figures/moves';
import { but, poseAt } from '../../src/art/figures/time';
import { BALL, BAND, IRON, MAT, PAD, STEEL, block, cylinder, dumbbell, gear, kettlebell, mannequin, rod, sphere, type Hands } from './figure';
import { box, tube, type Solid, type View } from './mesh';

export type Moment = 'start' | 'middle' | 'finish';
export interface Pilot {
  id: string; who: 'woman' | 'man'; view: View; says: string;
  poses: Partial<Record<Moment, Pose>> & { start: Pose };
  hands: (b: Body) => Hands; toes?: (p: Pose) => { R?: V; L?: V };
  gear?: (b: Body, m: Moment) => Solid[];
}
const at = (id: string, when: 'start' | 'finish' | number): Pose => { const m = MOVE.get(id)!; return poseAt(m.keys, typeof when === 'number' ? when : when === 'start' ? m.start : m.finish!); };
const mid3 = (id: string) => ({ start: at(id, 'start'), finish: at(id, 'finish') });
const inward = (): Hands => ({ R: { flat: [0, 0, -1] }, L: { flat: [0, 0, 1] } });
const down = (): Hands => ({ R: { flat: [0, -1, 0] }, L: { flat: [0, -1, 0] } });
const round = (axis: V) => (): Hands => ({ R: { grip: axis }, L: { grip: axis } });
const mat = (x: number, half: number): Solid => block('mat', MAT, [x, -0.012, 0], [half, 0.012, 0.34]);
const onToes = () => ({ R: [1, 0, 0] as V, L: [1, 0, 0] as V });
const heelUp = (p: Pose) => { const one = (f: [number, number]) => (f[0] > 8 ? basis([0, f[1], 0]).f : undefined); return { R: one(p.lR.f), L: one(p.lL.f) }; };

/** Both arms straight and raised this many degrees from hanging. */
const reach = (p: Pose, deg: number): Pose => ({ ...p, aR: { swing: [deg, 0.63, 0.17], e: [0, -1, 0.4] }, aL: { swing: [deg, 0.63, -0.17], e: [0, -1, -0.4] } });
/** Dumbbells in front of the thighs, turned a little so that the two are seen as two. */
const TURN_R: V = [-0.6, 0, 0.8], TURN_L: V = [-0.6, 0, -0.8];

export const PILOT: Pilot[] = [
  { id: 'bw-squat', who: 'woman', view: { turn: 24, above: 6 }, says: 'Side view turned slightly toward the front, facing right',
    poses: { start: at('bw-squat', 'start'), middle: reach(but(at('bw-squat', 'finish'), { hip: [-0.165, 0.71, 0], pel: [27, 0, 0], chest: [29, 0, 0], head: [-17, 0] }), 48), finish: reach(at('bw-squat', 'finish'), 84) },
    hands: (b) => (b.gripR[0] > 0.3 ? down() : inward()) },
  { id: 'db-rdl', who: 'woman', view: { turn: 30, above: 6 }, says: 'Side view turned slightly toward the front, facing right',
    poses: { ...mid3('db-rdl'), middle: at('db-rdl', 2) }, hands: () => ({ R: { grip: TURN_R }, L: { grip: TURN_L } }),
    gear: (b) => [...dumbbell(b.gripR, TURN_R, 'bellR'), ...dumbbell(b.gripL, TURN_L, 'bellL')] },
  { id: 'pushup', who: 'woman', view: { turn: 12, above: 7 }, says: 'Side view, facing right', poses: { ...mid3('pushup'), middle: at('pushup', 1.75) }, hands: down, toes: onToes, gear: () => [mat(-0.1, 1.0)] },
  { id: 'one-arm-row', who: 'woman', view: { turn: 20, above: 7 }, says: 'Side view turned slightly toward the front, facing right', poses: { ...mid3('one-arm-row'), middle: but(at('one-arm-row', 'start'), { aR: { h: [0.18, 0.59, 0.205], e: [-1, 0.5, 0.05] } }) },
    hands: () => ({ R: { grip: [1, 0, 0] }, L: { flat: [0, -1, 0] } }),
    gear: (b) => [block('bench-top', PAD, [0, 0.405, -0.12], [0.6, 0.035, 0.15]), ...[-0.42, 0.42].flatMap((x) => [block(`bench-leg${x}`, STEEL, [x, 0.2, -0.12], [0.028, 0.17, 0.028]), block(`bench-foot${x}`, STEEL, [x, 0.02, -0.12], [0.028, 0.02, 0.17])]), ...dumbbell(b.gripR, [1, 0, 0], 'bell')] },
  { id: 'plank', who: 'man', view: { turn: 12, above: 7 }, says: 'Side view, facing right', poses: { start: at('plank', 'start') }, hands: round([0, 1, 0]), toes: onToes, gear: () => [mat(-0.05, 1.05)] },
  { id: 'kb-swing', who: 'man', view: { turn: 24, above: 6 }, says: 'Side view turned slightly toward the front, facing right', poses: { ...mid3('kb-swing'), middle: at('kb-swing', 0.42) }, hands: round([0, 0, 1]),
    gear: (b) => { const g = mix(b.gripR, b.gripL, 0.5); return kettlebell(g, sub(g, mix(b.armR.top, b.armL.top, 0.5)), [0, 0, 1]); } },
  { id: 'pallof', who: 'man', view: { turn: 60, above: 6 }, says: 'Front view turned a little toward the side, so that the reach of the arms can be seen; the post is on the right of the picture', poses: { ...mid3('pallof'), middle: but(at('pallof', 'start'), { aR: { h: [0.43, 1.215, 0.02], e: [-0.2, -0.85, 0.85] }, aL: { h: [0.43, 1.215, -0.02], e: [-0.2, -0.85, -0.85] } }) }, hands: round([0, 1, 0]),
    gear: (b) => { const g = mix(b.gripR, b.gripL, 0.5), p: V = [0.1, 1.2, -1.0]; return [block('post', STEEL, [0.1, 0.88, -1.04], [0.04, 0.88, 0.04]), block('post-foot', IRON, [0.1, 0.015, -1.04], [0.2, 0.015, 0.16]), block('loop', BAND, [0.1, 1.2, -1.04], [0.047, 0.03, 0.047]), ...[0.02, -0.02].map((y) => gear('band', BAND, tube([add(p, [0, y, 0]), add(g, [0, y, 0])], 0.0095, 10)))]; } },
  { id: 'cable-woodchop', who: 'woman', view: { turn: 62, above: 6 }, says: 'Front view turned toward the side; the machine is on the right of the picture', poses: { ...mid3('cable-woodchop'), middle: at('cable-woodchop', 1.3) },
    hands: (b) => { const a = sub(b.gripR, b.gripL); return { R: { grip: a }, L: { grip: a } }; }, toes: heelUp,
    gear: (b) => { const a = unit(sub(b.gripR, b.gripL)), g = mix(b.gripR, b.gripL, 0.5), k: V = [0.27, 1.86, -0.98]; return [block('column', STEEL, [0.27, 1.0, -1.08], [0.05, 1.0, 0.06]), block('foot', IRON, [0.27, 0.02, -1.08], [0.2, 0.02, 0.18]), gear('pulley', IRON, cylinder([0.27, 1.88, -1.0], [1, 0, 0], 0.05, 0.02)), gear('cable', IRON, tube([k, g], 0.006, 8)), gear('handle', IRON, cylinder(g, a, 0.016, 0.1))]; } },
  { id: 'leg-press', who: 'man', view: { turn: -14, above: 6 }, says: 'Side view, facing right, seen from very slightly behind so that the feet on the plate can be seen', poses: { ...mid3('leg-press'), middle: at('leg-press', 1.85) }, hands: round([1, 0, 0]),
    gear: (b) => { const pl = b.x.plate, B = (part: string, c: typeof PAD, o: V, h: V, t: number) => block(part, c, o, h, t); return [
      B('back-pad', PAD, [-0.345, 0.475, 0], [0.04, 0.42, 0.2], -55), B('seat-pad', PAD, [0.03, 0.205, 0], [0.19, 0.035, 0.2], -14),
      ...[-0.33, 0.33].flatMap((z) => [rod('rail', STEEL, [0.12, 0.06, z], [1.2, 0.966, z], 0.024), rod('upright', STEEL, [1.12, 0.02, z], [1.12, 0.9, z], 0.024), rod('base', STEEL, [-0.5, 0.024, z], [1.14, 0.024, z], 0.024)]), rod('back-post', STEEL, [-0.42, 0.03, 0.2], [-0.42, 0.46, 0.2], 0.022), rod('back-post2', STEEL, [-0.42, 0.03, -0.2], [-0.42, 0.46, -0.2], 0.022),
      B('plate', IRON, pl, [0.022, 0.24, 0.29], -40), ...[0.3, -0.3].flatMap((z) => [rod(`grip${z}`, IRON, [-0.09, 0.27, z], [0.05, 0.27, z], 0.015), rod(`grip-post${z}`, STEEL, [0.05, 0.27, z], [0.05, 0.03, z], 0.015)])]; } },
  { id: 'ball-hamstring-curl', who: 'woman', view: { turn: 12, above: 7 }, says: 'Side view, head at the left and feet at the right', poses: { ...mid3('ball-hamstring-curl'), middle: at('ball-hamstring-curl', 1.6) }, hands: down,
    gear: (b) => [mat(-0.25, 0.68), gear('ball', BALL, sphere(b.x.ball, 0.26))] },
];
export const body = (p: Pilot, m: Moment): Body => pose(p.poses[m]!);
export const scene = (p: Pilot, m: Moment): Solid[] => { const b = body(p, m); return [...mannequin(b, p.hands(b), p.toes?.(p.poses[m]!)), ...(p.gear?.(b, m) ?? [])]; };
export const moments = (p: Pilot): Moment[] => (['start', 'middle', 'finish'] as const).filter((m) => p.poses[m]);
export { along, box, cross, mul };
