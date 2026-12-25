import { LEG, SIZE, type Pose, type V } from './body';
import { but, rep, type Key } from './time';
import type { Move } from './draw';

/**
 * The exercises as numbers (24 Dec 2026): key poses, timing, the camera, the equipment and what to watch. Adding an
 * exercise is adding an entry here. Metres and degrees; the figure faces +x, y is up, and z is its right-hand side.
 */

const A = SIZE.sole;
/** Standing tall, arms at the sides, feet under the hips. */
const STAND: Pose = {
  hip: [0.0, 0.913, 0], pel: [0, 0, 0], chest: [0, 0, 0], head: [0, 0],
  aR: { h: [0.05, 0.8, 0.24], e: [-1, 0, 0.35] }, aL: { h: [0.05, 0.8, -0.24], e: [-1, 0, -0.35] },
  lR: { a: [-0.05, A, 0.11], k: [1, 0, 0.12], f: [0, -8] }, lL: { a: [-0.05, A, -0.11], k: [1, 0, -0.12], f: [0, 8] },
};

// ── Bodyweight squat ─────────────────────────────────────────────────────────────────────────────
const squatFeet = { lR: { a: [-0.05, A, 0.16] as V, k: [1, 0, 0.28] as V, f: [0, -14] as [number, number] }, lL: { a: [-0.05, A, -0.16] as V, k: [1, 0, -0.28] as V, f: [0, 14] as [number, number] } };
const squatA = but(STAND, { ...squatFeet, hip: [0, 0.905, 0], aR: { h: [0.1, 0.8, 0.23] }, aL: { h: [0.1, 0.8, -0.23] } });
const squatB = but(squatA, { hip: [-0.26, 0.5, 0], pel: [36, 0, 0], chest: [40, 0, 0], head: [-26, 0], aR: { h: [0.655, 0.93, 0.17], e: [0, -1, 0.4] }, aL: { h: [0.655, 0.93, -0.17], e: [0, -1, -0.4] } });

// ── Dumbbell Romanian deadlift ───────────────────────────────────────────────────────────────────
// The arms hang: they swing from the shoulder just enough to keep the dumbbells over the feet.
const rdlA: Pose = { ...STAND, aR: { swing: [11, 0.604, 0.19], e: [-1, 0, 0.5] }, aL: { swing: [11, 0.604, -0.19], e: [-1, 0, -0.5] } };
const rdlB = but(rdlA, { hip: [-0.222, 0.868, 0], pel: [72, 0, 0], chest: [74, 0, 0], head: [-14, 0], aR: { swing: [-11, 0.622, 0.19] }, aL: { swing: [-11, 0.622, -0.19] } });
const rdlMid = but(rdlA, { hip: [-0.12, 0.9, 0], pel: [36, 0, 0], chest: [37, 0, 0], head: [-7, 0], aR: { swing: [-5, 0.614, 0.19] }, aL: { swing: [-5, 0.614, -0.19] } });

// ── Push-up and planks: the body turns as one piece about the toes ───────────────────────────────
const TOES = { x: -0.86, y: 0.145 };
/** A straight body with its ankles at the given place, tipped to `pitch`. */
const straight = (pitch: number, x = TOES.x, y = TOES.y) => ({ rod: [x, y, pitch, LEG - 0.004] as [number, number, number, number], pel: [pitch, 0, 0] as V, chest: [pitch, 0, 0] as V });
const toesDown = (z: number, f = 68) => ({ a: [TOES.x, TOES.y, z] as V, k: [0, -1, 0] as V, f: [f, 0] as [number, number] });
const pushA: Pose = {
  ...STAND, hip: [0, 0, 0], ...straight(70.6), head: [-12, 0],
  aR: { h: [0.385, 0.03, 0.24], g: [1, 0, 0.1], e: [-1, 0, 0.7] }, aL: { h: [0.385, 0.03, -0.24], g: [1, 0, -0.1], e: [-1, 0, -0.7] },
  lR: toesDown(0.09), lL: toesDown(-0.09),
};
const pushB = but(pushA, { ...straight(88.6) });

const plankPose: Pose = {
  ...pushA, ...straight(81), head: [-6, 0],
  aR: { h: [0.73, 0.045, 0.16], e: [0, -1, 0] }, aL: { h: [0.73, 0.045, -0.16], e: [0, -1, 0] },
};
const breathing = (p: Pose): Key[] => [{ at: 0, pose: but(p, { breath: 0.98 }) }, { at: 1.7, pose: but(p, { breath: 1.07 }) }, { at: 4, pose: but(p, { breath: 0.98 }) }];

const sideTilt = 73;
const sidePlank: Pose = {
  ...STAND, hip: [0, 0.335, 0], pel: [0, 0, sideTilt], chest: [0, 0, sideTilt], head: [0, 0],
  aR: { h: [0.3, 0.045, 0.52], e: [-0.3, -1, 0.1] }, aL: { h: [0.05, 0.53, -0.03], e: [-0.25, 1, 0.1] },
  lR: { a: [0, 0.075, -0.79], k: [1, 0, 0], f: [0, 0] }, lL: { a: [0.0, 0.16, -0.8], k: [1, 0, 0], f: [0, 0] },
};

// ── Pull-up ──────────────────────────────────────────────────────────────────────────────────────
const BAR = 2.22;
const hang: Pose = {
  ...STAND, hip: [-0.03, 1.105, 0], pel: [4, 0, 0], chest: [0, 0, 0], head: [-8, 0],
  aR: { h: [0, BAR, 0.27], e: [0.15, -0.2, 1] }, aL: { h: [0, BAR, -0.27], e: [0.15, -0.2, -1] },
  lR: { a: [-0.2, 0.33, 0.08], k: [1, 0, 0.1], f: [48, 0] }, lL: { a: [-0.2, 0.33, -0.08], k: [1, 0, -0.1], f: [48, 0] },
};
const hangTop = but(hang, { hip: [-0.07, 1.735, 0], pel: [-6, 0, 0], chest: [-12, 0, 0], head: [2, 0], aR: { e: [-0.1, -1, 0.55] }, aL: { e: [-0.1, -1, -0.55] }, lR: { a: [-0.2, 0.96, 0.08] }, lL: { a: [-0.2, 0.96, -0.08] } });

// ── One-arm dumbbell row ─────────────────────────────────────────────────────────────────────────
const rowA: Pose = {
  hip: [-0.14, 0.905, 0.02], pel: [76, 0, 0], chest: [78, 0, 0], head: [-10, 0],
  aR: { h: [0.33, 0.375, 0.2], e: [-1, 0.2, 0.1] }, aL: { h: [0.36, 0.47, -0.14], g: [1, 0, 0], e: [-1, 0, -0.2] },
  lR: { a: [-0.3, A, 0.24], k: [1, 0, 0.2], f: [0, -6] }, lL: { a: [-0.6, 0.5, -0.09], k: [1, -0.6, 0], f: [122, 0] },
};
const rowB = but(rowA, { chest: [76, 0, 0], aR: { h: [0.08, 0.81, 0.21], e: [-1, 0.75, 0.05] } });

// ── Kettlebell swing ─────────────────────────────────────────────────────────────────────────────
const swingFeet = { lR: { a: [-0.05, A, 0.19] as V, k: [1, 0, 0.22] as V, f: [0, -12] as [number, number] }, lL: { a: [-0.05, A, -0.19] as V, k: [1, 0, -0.22] as V, f: [0, 12] as [number, number] } };
const swing = (deg: number, reach: number, hip: V, trunk: number, head: number): Pose => ({
  ...STAND, ...swingFeet, hip, pel: [trunk, 0, 0], chest: [trunk * 1.02, 0, 0], head: [head, 0],
  aR: { swing: [deg, reach, 0.035], e: [0.1, -0.5, 1] }, aL: { swing: [deg, reach, -0.035], e: [0.1, -0.5, -1] },
});
const swingBack = swing(-42, 0.603, [-0.25, 0.79, 0], 66, -22);
const swingSnap = swing(22, 0.604, [0.02, 0.9, 0], 6, 0);
const swingTop = swing(86, 0.61, [0.02, 0.9, 0], -3, 0);

// ── Bulgarian split squat ────────────────────────────────────────────────────────────────────────
const splitA: Pose = {
  hip: [-0.13, 0.855, 0], pel: [8, 0, 0], chest: [8, 0, 0], head: [-4, 0],
  aR: { h: [-0.03, 0.735, 0.25], e: [-1, 0, 0.3] }, aL: { h: [-0.03, 0.735, -0.25], e: [-1, 0, -0.3] },
  lR: { a: [0.12, A, 0.1], k: [1, 0, 0.06], f: [0, -4] }, lL: { a: [-0.74, 0.515, -0.1], k: [0.6, -1, 0], f: [150, 0] },
};
const splitB = but(splitA, { hip: [-0.235, 0.5, 0], pel: [12, 0, 0], chest: [15, 0, 0], head: [-8, 0], aR: { h: [-0.1, 0.38, 0.25] }, aL: { h: [-0.1, 0.38, -0.25] } });

// ── Band Pallof press ────────────────────────────────────────────────────────────────────────────
const pallofA = but(STAND, {
  hip: [0, 0.893, 0], lR: { a: [-0.05, A, 0.18], k: [1, 0, 0.15] }, lL: { a: [-0.05, A, -0.18], k: [1, 0, -0.15] },
  aR: { h: [0.2, 1.2, 0.02], e: [-0.3, -0.7, 1] }, aL: { h: [0.2, 1.2, -0.02], e: [-0.3, -0.7, -1] },
});
const pallofB = but(pallofA, { aR: { h: [0.6, 1.22, 0.02], e: [-0.1, -1, 0.7] }, aL: { h: [0.6, 1.22, -0.02], e: [-0.1, -1, -0.7] } });

// ── Cable woodchop ───────────────────────────────────────────────────────────────────────────────
const chopA: Pose = {
  hip: [0, 0.86, -0.03], pel: [0, 26, 0], chest: [-2, 52, -6], head: [-6, 6],
  aR: { h: [0.32, 1.63, -0.38], e: [0.2, -1, 0.3] }, aL: { h: [0.3, 1.65, -0.43], e: [-0.6, -0.8, -0.4] },
  lR: { a: [-0.05, 0.1, 0.3], k: [1, 0, 0.1], f: [14, 14] }, lL: { a: [-0.05, A, -0.3], k: [1, 0, -0.25], f: [0, 14] },
};
const chopMid: Pose = but(chopA, { hip: [0, 0.85, 0], pel: [6, 0, 0], chest: [10, 0, 0], head: [0, 0], aR: { h: [0.55, 1.18, 0.02], e: [0, -1, 0.4] }, aL: { h: [0.55, 1.18, -0.05], e: [0, -1, -0.4] }, lR: { a: [-0.05, 0.085, 0.3], f: [4, 2] }, lL: { a: [-0.05, 0.085, -0.3], f: [4, 4] } });
const chopB: Pose = but(chopA, { hip: [0, 0.8, 0.05], pel: [14, -30, 0], chest: [26, -52, 4], head: [-4, -4], aR: { h: [0.28, 0.72, 0.47], e: [-0.6, -0.4, 0.7] }, aL: { h: [0.31, 0.73, 0.42], e: [0.4, -1, -0.2] }, lR: { a: [-0.05, A, 0.3], k: [1, 0, 0.3], f: [0, -12] }, lL: { a: [-0.05, 0.12, -0.3], k: [1, 0, -0.05], f: [24, -14] } });

// ── Leg press: the plate slides on a rail; the feet go with it ───────────────────────────────────
const RAIL = 40 * Math.PI / 180, railX = Math.cos(RAIL), railY = Math.sin(RAIL), SEAT: V = [0, 0.36, 0];
/** The leg press with the ankles this far along the rail from the seat. */
const press = (out: number): Pose => {
  const x = SEAT[0] + out * railX + 0.03, y = SEAT[1] + out * railY - 0.03, foot: [number, number] = [-(90 + 40), 0];
  return {
    ...STAND, hip: SEAT, pel: [-56, 0, 0], chest: [-54, 0, 0], head: [16, 0],
    aR: { h: [-0.02, 0.27, 0.3], e: [-1, -0.4, 0.5] }, aL: { h: [-0.02, 0.27, -0.3], e: [-1, -0.4, -0.5] },
    lR: { a: [x, y, 0.13], k: [-0.6, 0.8, 0.12], f: foot }, lL: { a: [x, y, -0.13], k: [-0.6, 0.8, -0.12], f: foot },
    x: { plate: [x + railX * 0.105 - railY * 0.05, y + railY * 0.105 + railX * 0.05, 0] },
  };
};

// ── Lat pulldown ─────────────────────────────────────────────────────────────────────────────────
const pullA: Pose = {
  hip: [0, 0.56, 0], pel: [-4, 0, 0], chest: [2, 0, 0], head: [-12, 0],
  aR: { h: [0.13, 1.66, 0.29], e: [0.1, -0.4, 1] }, aL: { h: [0.13, 1.66, -0.29], e: [0.1, -0.4, -1] },
  lR: { a: [0.36, A, 0.13], k: [1, 0.6, 0.1], f: [0, -6] }, lL: { a: [0.36, A, -0.13], k: [1, 0.6, -0.1], f: [0, 6] },
};
const pullB = but(pullA, { pel: [-10, 0, 0], chest: [-16, 0, 0], head: [4, 0], aR: { h: [0.1, 1.05, 0.29], e: [-0.45, -1, 0.35] }, aL: { h: [0.1, 1.05, -0.29], e: [-0.45, -1, -0.35] } });

// ── Ball hamstring curl: the shoulders stay down and the body turns about them ───────────────────
const BALL = 0.26;
const bridge = (pitch: number) => ({ rod: [-0.5, 0.13, pitch + 180, SIZE.shoulderUp] as [number, number, number, number], pel: [pitch, 0, 0] as V, chest: [pitch, 0, 0] as V });
const ballA: Pose = {
  ...STAND, hip: [0, 0, 0], ...bridge(-110.2), head: [22, 0],
  aR: { h: [-0.06, 0.03, 0.36], g: [1, 0, 0.1], e: [-0.2, 0, 1] }, aL: { h: [-0.06, 0.03, -0.36], g: [1, 0, -0.1], e: [-0.2, 0, -1] },
  lR: { a: [0.722, 0.6, 0.09], k: [0, 1, 0], f: [-104, 0] }, lL: { a: [0.722, 0.6, -0.09], k: [0, 1, 0], f: [-104, 0] },
  x: { ball: [0.75, BALL, 0] },
};
const ballB = but(ballA, { ...bridge(-131), head: [40, 0], lR: { a: [0.34, 0.595, 0.09], f: [-14, 0] }, lL: { a: [0.34, 0.595, -0.09], f: [-14, 0] }, x: { ball: [0.43, BALL, 0] } });

const mat = (x: number, half: number): NonNullable<Move['gear']>[number] => ({ k: 'box', at: [x, -0.012, 0], half: [half, 0.012, 0.36], color: 'mat', z: -9 });

export const MOVES: Move[] = [
  {
    id: 'bw-squat', who: 'long', camera: [28, 9], start: 0, finish: 3.1, keys: rep(squatA, squatB, { go: 2, hold: 0.5, back: 1.3 }),
    marks: [{ k: 'arrow', a: [-0.55, 0.92, 0], b: [-0.62, 0.62, 0], from: 0.18, to: 0.62 }],
    watch: 'The hips go back and down until the thighs are level, and the heels stay on the floor.',
    says: 'Standing with the feet shoulder width apart, the figure sits back and down until the thighs are level, arms reaching forward for balance, then stands up through the whole foot.',
  },
  {
    id: 'db-rdl', who: 'long', camera: [24, 8], start: 0, finish: 3.3,
    keys: [{ at: 0, pose: rdlA }, { at: 0.9, pose: rdlA }, { at: 2, pose: rdlMid, through: true }, { at: 3.1, pose: rdlB }, { at: 3.5, pose: rdlB }, { at: 4.2, pose: rdlMid, through: true }, { at: 4.9, pose: rdlA }],
    gear: [{ k: 'dumbbell', at: 'R', axis: [0, 0, 1] }, { k: 'dumbbell', at: 'L', axis: [0, 0, 1] }],
    marks: [{ k: 'arrow', a: [-0.3, 0.98, 0], b: [-0.56, 0.98, 0], from: 0.18, to: 0.6 }],
    watch: 'The hips move back while the back stays flat, and the dumbbells stay close to the legs.',
    says: 'Standing with a dumbbell in each hand, the figure pushes the hips back with a flat back and slightly bent knees while the dumbbells slide down close to the legs to below the knees, then drives the hips forward to stand.',
  },
  {
    id: 'pushup', who: 'long', camera: [16, 10], start: 0, finish: 2.8, keys: rep(pushA, pushB, { go: 1.7, hold: 0.4, back: 1.1 }), gear: [mat(-0.1, 1.0)],
    marks: [{ k: 'line', a: 'ankleR', b: 'shoulderR' }],
    watch: 'Head, hips and heels move together in one straight line.',
    says: 'From straight arms with the hands under the shoulders, the figure lowers a straight body until the chest is just above the floor, then presses back up.',
  },
  {
    id: 'pull-up', who: 'short', camera: [66, 4], start: 0, finish: 2.4, keys: rep(hang, hangTop, { go: 1.2, hold: 0.5, back: 2.1 }), noFloor: true, bias: { head: 0.25 },
    gear: [{ k: 'bar', at: [0, BAR, 0], half: 0.62, color: 'iron' }],
    marks: [{ k: 'arrow', a: 'elbowR', b: [-0.1, 1.72, 0.36], from: 0.16, to: 0.36 }],
    watch: 'The elbows drive down until the chin clears the bar; the way down is slow, to straight arms.',
    says: 'Hanging from a bar with straight arms and the hands a little wider than the shoulders, the figure pulls until the chin clears the bar, then lowers slowly to straight arms.',
  },
  {
    id: 'one-arm-row', who: 'long', camera: [22, 12], start: 0, finish: 2.3, keys: rep(rowA, rowB, { go: 1.1, hold: 0.5, back: 1.8 }),
    gear: [{ k: 'box', at: [-0.1, 0.405, -0.12], half: [0.68, 0.035, 0.15], color: 'pad', z: -0.8 }, { k: 'box', at: [-0.58, 0.185, -0.12], half: [0.022, 0.185, 0.1], color: 'steel', z: -0.9 }, { k: 'box', at: [0.4, 0.185, -0.12], half: [0.022, 0.185, 0.1], color: 'steel', z: -0.9 }, { k: 'dumbbell', at: 'R', axis: [1, 0, 0] }],
    marks: [{ k: 'arrow', a: [0.08, 1.12, 0.2], b: [-0.2, 1.18, 0.2], bow: 0.05, from: 0.14, to: 0.5 }],
    watch: 'The elbow travels back toward the hip, close to the side, while the back stays level.',
    says: 'With one hand and one knee on a bench and the back level, the figure pulls a dumbbell from a straight arm up to the hip, keeping the elbow close, then lowers it slowly.',
  },
  {
    id: 'plank', who: 'short', camera: [16, 10], start: 0, hold: true, keys: breathing(plankPose), gear: [mat(-0.05, 1.05)],
    marks: [{ k: 'line', a: 'ankleR', b: 'shoulderR' }],
    watch: 'Hold one straight line from head to heels, and keep breathing.',
    says: 'The figure holds still on the forearms and toes with the body in one straight line. Only the breathing moves.',
  },
  {
    id: 'side-plank', who: 'long', camera: [78, 10], start: 0, hold: true, keys: breathing(sidePlank), gear: [{ k: 'box', at: [0.03, -0.012, -0.12], half: [0.34, 0.012, 1.02], color: 'mat', z: -9 }],
    marks: [{ k: 'arrow', a: [0.1, 0.02, -0.02], b: [0.1, 0.2, -0.02] }],
    watch: 'The hips stay lifted, one above the other, and the elbow is under the shoulder.',
    says: 'The figure holds still on one forearm with the hips lifted and stacked and the body straight from head to feet. Only the breathing moves.',
  },
  {
    id: 'kb-swing', who: 'short', camera: [24, 8], start: 0, finish: 0.95,
    keys: [{ at: 0, pose: swingBack }, { at: 0.42, pose: swingSnap, through: true }, { at: 0.95, pose: swingTop }, { at: 1.42, pose: swingSnap, through: true }, { at: 1.95, pose: swingBack }],
    gear: [{ k: 'kettlebell', at: 'hands', hang: 'arms' }], bias: { lR: 0.16 },
    marks: [{ k: 'arrow', a: [-0.42, 0.98, 0], b: [-0.16, 1.0, 0], from: 0.02, to: 0.34 }],
    watch: 'The hips snap forward and throw the bell; the arms only guide it.',
    says: 'From a hinge with the kettlebell between the thighs and a flat back, the figure snaps the hips forward to stand tall and the bell floats to chest height, then swings back between the legs.',
  },
  {
    id: 'split-squat', who: 'long', camera: [24, 9], start: 0, finish: 3.1, keys: rep(splitA, splitB, { go: 2, hold: 0.4, back: 1.3 }),
    gear: [{ k: 'box', at: [-0.8, 0.4, -0.05], half: [0.16, 0.035, 0.3], color: 'pad', z: -0.75 }, { k: 'box', at: [-0.8, 0.185, -0.28], half: [0.1, 0.185, 0.02], color: 'steel', z: -0.8 }, { k: 'box', at: [-0.8, 0.185, 0.18], half: [0.1, 0.185, 0.02], color: 'steel', z: -0.78 }, { k: 'dumbbell', at: 'R', axis: [1, 0, 0] }, { k: 'dumbbell', at: 'L', axis: [1, 0, 0] }],
    marks: [{ k: 'arrow', a: [0.32, 0.95, 0], b: [0.32, 0.62, 0], from: 0.18, to: 0.6 }],
    watch: 'The body goes straight down, the front shin stays upright, and the back knee nearly touches the floor.',
    says: 'With the rear foot on a bench and a dumbbell in each hand, the figure lowers straight down until the rear knee nearly touches the floor, then drives up through the front foot.',
  },
  {
    id: 'pallof', who: 'short', camera: [62, 12], start: 0, finish: 2.4, keys: rep(pallofA, pallofB, { go: 1.3, hold: 1.4, back: 1.4 }),
    gear: [{ k: 'box', at: [0.1, 0.8, -1.02], half: [0.035, 0.8, 0.035], color: 'steel' }, { k: 'line', a: [0.1, 1.2, -0.98], b: 'hands', color: 'band', w: 3, z: 0.15 }],
    marks: [{ k: 'arrow', a: [0.35, 1.36, -0.25], b: [0.3, 1.36, -0.55], from: 0.35, to: 0.72 }],
    watch: 'The band pulls to the side, and the chest and hips keep facing forward.',
    says: 'Standing side-on to a band fixed at chest height, the figure presses both hands straight out from the chest and holds them there. The band pulls sideways and the trunk does not turn.',
  },
  {
    id: 'cable-woodchop', who: 'long', camera: [58, 9], start: 0, finish: 2.05,
    keys: [{ at: 0, pose: chopA }, { at: 0.8, pose: chopA }, { at: 1.3, pose: chopMid, through: true }, { at: 1.8, pose: chopB }, { at: 2.3, pose: chopB }, { at: 3.3, pose: chopMid, through: true }, { at: 4.3, pose: chopA }],
    gear: [{ k: 'stand', x: 0.25, z: -1.05, top: 2.0, pulley: 1.86 }, { k: 'line', a: [0.27, 1.86, -0.98], b: 'hands', color: 'cable', w: 1.8, z: 0.3 }, { k: 'rod', a: 'gripL', b: 'gripR', r: 0.02, color: 'iron', z: 0.3 }],
    marks: [{ k: 'arrow', a: [0.35, 1.1, 0.02], b: [0.1, 1.0, 0.36], bow: 0.08, from: 0.2, to: 0.5 }],
    watch: 'The hips and chest turn together and carry the long arms across.',
    says: 'Standing side-on to a cable set high, the figure pulls the handle down and across the body to the outside of the far knee, turning the hips and chest together, then returns slowly.',
  },
  {
    id: 'leg-press', who: 'short', camera: [18, 10], start: 0, finish: 3.0, keys: rep(press(0.812), press(0.6), { go: 1.9, hold: 0.4, back: 1.3 }),
    gear: [
      { k: 'box', at: [-0.33, 0.42, 0], half: [0.045, 0.42, 0.2], turn: [-55, 0, 0], color: 'pad', z: -0.7 }, { k: 'box', at: [0.0, 0.2, 0], half: [0.17, 0.035, 0.2], turn: [-14, 0, 0], color: 'pad', z: -0.71 },
      { k: 'rod', a: [0.1, 0.05, -0.27], b: [1.15, 0.93, -0.27], r: 0.022, color: 'steel', z: -0.8 }, { k: 'rod', a: [0.1, 0.05, 0.27], b: [1.15, 0.93, 0.27], r: 0.022, color: 'steel', z: -0.6 },
      { k: 'rod', a: [1.1, 0.0, -0.27], b: [1.1, 0.9, -0.27], r: 0.022, color: 'steel', z: -0.82 }, { k: 'rod', a: [1.1, 0, 0.27], b: [1.1, 0.9, 0.27], r: 0.022, color: 'steel', z: -0.61 }, { k: 'rod', a: [-0.4, 0.02, 0.2], b: [1.1, 0.02, 0.2], r: 0.022, color: 'steel', z: -0.81 },
      { k: 'box', at: 'x.plate', half: [0.02, 0.24, 0.25], turn: [-40, 0, 0], color: 'iron', z: -0.5 }, { k: 'rod', a: [-0.1, 0.27, 0.3], b: [0.06, 0.27, 0.3], r: 0.016, color: 'iron', z: -0.1 }, { k: 'rod', a: [-0.02, 0.27, 0.3], b: [-0.02, 0.03, 0.2], r: 0.016, color: 'steel', z: -0.2 },
    ],
    marks: [{ k: 'ring', at: 'kneeR', r: 0.1, from: 0.45, to: 0.62 }],
    watch: 'The knees bend to about a right angle, and the lower back stays on the pad.',
    says: 'Leaning back in the machine with both feet on the plate, the figure lets the plate come down until the knees are bent to about a right angle, then pushes it away and stops just short of straight knees.',
  },
  {
    id: 'lat-pulldown', who: 'short', camera: [38, 8], start: 0, finish: 2.4, keys: rep(pullA, pullB, { go: 1.2, hold: 0.5, back: 2 }),
    gear: [
      { k: 'box', at: [-0.02, 0.41, 0], half: [0.19, 0.035, 0.17], color: 'pad', z: -0.5 }, { k: 'box', at: [0.0, 0.19, 0], half: [0.04, 0.19, 0.04], color: 'steel', z: -0.55 },
      { k: 'rod', a: [0.32, 0.72, -0.2], b: [0.32, 0.72, 0.2], r: 0.05, color: 'pad', z: 0.42 }, { k: 'box', at: [0.62, 1.05, 0], half: [0.04, 1.05, 0.05], color: 'steel', z: -0.6 }, { k: 'rod', a: [0.32, 0.72, 0], b: [0.62, 0.62, 0], r: 0.02, color: 'steel', z: -0.4 },
      { k: 'rod', a: [0.62, 2.06, 0], b: [0.12, 2.06, 0], r: 0.025, color: 'steel', z: -0.5 }, { k: 'disc', at: [0.13, 2.02, 0], axis: [0, 0, 1], r: 0.06, half: 0.02, color: 'iron', z: -0.45 },
      { k: 'line', a: [0.13, 1.97, 0], b: 'hands', color: 'cable', w: 1.8, z: -0.44 }, { k: 'bar', at: 'hands', half: 0.5, color: 'iron', bend: 0.05 },
    ],
    marks: [{ k: 'arrow', a: [-0.05, 1.42, 0.42], b: [-0.12, 1.12, 0.42], from: 0.16, to: 0.45 }],
    watch: 'The elbows drive down and bring the bar to the top of the chest; the body stays almost still.',
    says: 'Seated with the thighs under a pad and the arms straight up on a wide bar, the figure pulls the bar down to the top of the chest, then lets it rise slowly until the arms are straight.',
  },
  {
    id: 'ball-hamstring-curl', who: 'long', camera: [14, 10], start: 0, finish: 2.5, keys: rep(ballA, ballB, { go: 1.4, hold: 0.5, back: 2 }),
    gear: [mat(-0.32, 0.62), { k: 'ball', at: 'x.ball', r: BALL, roll: 'x.ball', z: -0.3 }],
    marks: [{ k: 'arrow', a: [0.12, 0.08, 0.1], b: [0.12, 0.26, 0.1] }],
    watch: 'The hips stay up the whole time, while the heels draw the ball in.',
    says: 'Lying on the back with the heels on a ball and the hips lifted, the figure bends the knees to roll the ball toward the hips, then straightens them slowly. The hips do not drop.',
  },
];
export const MOVE = new Map(MOVES.map((m) => [m.id, m]));
