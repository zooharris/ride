import type { Basis, CueKind, Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { relaxFloors } from '../engine/workout';
import { allOut, easySecs, onRoad, rep, secs, span, st, warm as warmStep, warmOnRoad, type Cue } from './write';
import { withTags } from './tags';
import { familyFor, trainsOf, type Skill } from './trains';

/**
 * The twelve sample rides of the ride design guide (12 Nov 2026), each built as a family of four levels: 48 rides.
 * The sample is level 2; each level differs from the one before by what its `change` says, and nothing else. Every
 * ride carries its steps as in the guide, a descriptive subtitle, why it is built in this order, how it can be
 * ridden, its skills, and written cues of the five kinds. Intensities are shares of FTP; an all-out step has no
 * target at all. Names approved by Todd, 12 Nov 2026.
 */

const c = (kind: CueKind, at: number, text: string, rep?: number | 'last'): Cue => ({ kind, at, text, ...(rep != null ? { rep } : {}) });
const easy = (minutes: number, cues: Cue[] = [], cadence?: number): WorkoutStep => st(minutes, 0.5, { label: 'Easy', cues, ...(cadence ? { cadence } : {}) });
const easyS = (seconds: number, cues: Cue[] = []): WorkoutStep => easySecs(seconds, { label: 'Easy', cues });
const cool = (minutes: number, cues: Cue[] = [c('focus', 0, 'The main part is done. Pedal easily until your breathing has settled.')], cadence?: number): WorkoutStep =>
  st(minutes, 0.5, { label: 'Cool down', cues, ...(cadence ? { cadence } : {}) });

/** A "what comes next" line for each repetition but the last, where another one follows. */
const again = (times: number, at: number, text: string): Cue[] => Array.from({ length: times - 1 }, (_, i) => c('next', at, text, i + 1));

/** A warm-up for work above threshold (the guide's limit: ten minutes or more, with a minute near threshold). */
const warmHard = (minutes = 14, road = false): WorkoutStep[] => {
  const at = road ? onRoad : st;
  return [
    (road ? warmOnRoad : warmStep)(minutes - 4, { cues: [c('focus', 0, 'Ease in. Ride gently and let your legs warm up before the pace goes up.')] }),
    at(2, 0.76, { label: 'Warm up, building', cues: [c('focus', 0, 'Build up to an easy tempo. You breathe more deeply but can still talk.')] }),
    at(1, 0.95, { label: 'Warm up, harder minute', cues: [c('why', 0, 'One harder minute, near threshold, so that the first hard effort is less of a shock.')] }),
    st(1, 0.5, { label: 'Warm up, easy', cues: [c('next', 0, 'Easy for a minute. The harder riding starts next.')] }),
  ];
};
/** The warm-up of an easy day. */
const warmEasy = (minutes: number, cadence?: number): WorkoutStep[] => [span(minutes, 0.5, 0.62, { label: 'Warm up', cues: [c('focus', 0, 'Ease in. Light gear, smooth circles.')], ...(cadence ? { cadence } : {}) })];

/** `subtitle`, `purpose`, `why`: this level's own words, when the family's would be true of only some of its levels. */
interface Level { change: string; blocks: WorkoutBlock[]; road?: WorkoutBlock[]; subtitle?: string; purpose?: string; why?: string }
interface FamilyDef {
  key: string; name: string; subtitle: string; bases: Basis[]; purpose: string; physiology: string; why: string;
  skills?: Skill[]; indoorWhy?: string; easyDay?: boolean;
  levels: [Level, Level, Level, Level];
}

// ── 1. Signal Knob: sprints, then VO2max, then threshold ─────────────────────────────────────────────
const sk = (vo2: number, thrMin: number, thrN: number, at = 1.15): WorkoutBlock[] => [
  ...warmHard(14),
  rep(4, 'Sprints',
    allOut(10, 'Sprint, all out', [c('hard', 0, 'No target to hit. Out of the saddle, as hard as you can, for ten seconds.'), c('why', 0, 'Sprints first, while the legs are fresh enough to make them real sprints.', 1)]),
    easySecs(140, { label: 'Easy', cues: [c('focus', 0, 'Easy. Let your legs recover completely before the next one.'), c('next', -30, 'Next: VO2max, two minutes. Settle your breathing now.', 'last')] })),
  rep(vo2, 'VO2max',
    st(2, at, { label: 'VO2max', cues: [c('why', 30, 'Hard efforts like this one train your body to use more oxygen.', 1), c('focus', 0, 'Breathe out hard and keep the cadence up. Even pressure all the way through.'), c('hard', 0, 'The last two-minute effort. Breathe out hard and keep the cadence up.', 'last')] }),
    easy(2, [c('lesson', 30, 'Easy spells are part of the session: the next effort is only as good as this rest.', 1), c('next', -30, 'Next effort in thirty seconds.')])),
  rep(thrN, 'Threshold',
    st(thrMin, 0.98, { label: 'Threshold', cues: [c('focus', 0, 'Threshold: hard and steady. Settle in, and do not start too fast.'), c('hard', -120, 'Tired legs, steady power. This is what the end of a hard climb asks of you.', 'last')] }),
    easy(3, again(thrN, -30, 'Another threshold effort next. Same power as the last.'))),
  cool(5),
];

// ── 2. Woodstock Tower: a pyramid, then sweet spot ─────────────────────────────────────────────────
/** Efforts of 1, 2 and 3 minutes at one VO2max target; the 4 minutes at the top a clear step below them, at threshold. */
const pyramid = (top: 3 | 4, vo2: number): WorkoutStep[] => {
  const up: Array<[number, number, number]> = top === 4 ? [[1, vo2, 1], [2, vo2, 1], [3, vo2, 2], [4, 1.0, 3]] : [[1, vo2, 1], [2, vo2, 1], [3, vo2, 2]];
  const down: Array<[number, number, number]> = top === 4 ? [[3, vo2, 2], [2, vo2, 1], [1, vo2, 4]] : [[2, vo2, 1], [1, vo2, 4]];
  const out: WorkoutStep[] = [];
  [...up, ...down].forEach(([min, x, rest], i) => {
    const isTop = top === 4 ? i === 3 : i === 2;
    const cues: Cue[] = i === 0 ? [c('focus', 0, 'The efforts get longer, then shorter again. Do not start this one too fast.')]
      : isTop ? [c('hard', 0, top === 4 ? 'The longest one, at threshold: a step easier. Settle in. They get shorter after this.' : 'The longest one: three minutes. The next two are shorter.')]
      : i === up.length + down.length - 1 ? [c('focus', 0, 'The last and shortest, at the same hard power.')]
      : i > (top === 4 ? 3 : 2) ? [c('focus', 0, i === 4 && top === 4 ? 'Three minutes, back at the hard power. They get shorter from here.' : 'Shorter again, at the same hard power.')]
      : [c('focus', 0, 'Longer, at the same power. Find a rhythm you can hold to the end of this step.')];
    out.push(st(min, x, { label: `Pyramid, ${min} min`, cues }));
    const last = i === up.length + down.length - 1;
    out.push(easy(rest, i === 0 ? [c('why', 0, 'The power stays the same and the efforts get longer, so you learn how each length feels.')]
      : last ? [c('lesson', 20, 'Efforts of different lengths teach you how hard to start each one.'), c('next', -30, 'Sweet spot next: firm and steady. Start it gently.')]
      : rest >= 3 ? [c('lesson', 20, 'Breathing comes down before the legs do. Wait for both before the next step.')] : []));
  });
  return out;
};
const wt = (top: 3 | 4, ssMin: number, ssN: number, vo2: number): WorkoutBlock[] => [
  ...warmHard(14),
  ...pyramid(top, vo2),
  rep(ssN, 'Sweet spot',
    st(ssMin, 0.915, { label: 'Sweet spot', cues: [c('why', 60, 'The hardest part is done. This is steady riding on legs that are already tired.', 1), c('focus', 0, 'Sweet spot: firm, but an effort you can keep up. Relax your shoulders.'), c('hard', -120, 'Two minutes left. Hold it exactly where it is.', 'last')] }),
    easy(3, again(ssN, -30, 'Another sweet spot effort next. Start it gently.'))),
  cool(5),
];

// ── 3. Goshen Pass: over-unders ────────────────────────────────────────────────────────────────────
const ouSet = (overs: number, over: number, sets: number): WorkoutStep[] => {
  const out: WorkoutStep[] = [];
  for (let k = 0; k < overs; k++) {
    out.push(st(2, 0.95, { label: 'Under', cues: k === 0 ? [c('focus', 0, 'Under: just below threshold. Don’t ease off further than the target.')] : [c('focus', 0, 'Back under. Stay at the target: recovering while you keep riding is what this trains.')] }));
    out.push(st(1, over, { label: 'Over', cues: k === 0 ? [c('hard', 0, 'One minute over threshold. It should feel hard, but not as hard as you can go.'), c('why', 0, 'The harder minute tires you; the two minutes under it let you recover while you keep riding.', 1)] : [c('hard', 0, 'Over. Seated, smooth, one minute.')] }));
  }
  out.push(st(1, 0.95, { label: 'Under', cues: [c('focus', 0, 'The last minute of the set, just under threshold. Hold it to the end.'), c('hard', 0, 'The last minute of the last set. Hold it steady.', 'last')] }));
  out.push(easy(5, [c('lesson', 60, 'A climb that gets steeper and then eases asks for exactly this: recovering without stopping.', 1), ...again(sets, -30, 'Next set in thirty seconds. It starts with the easier part.')]));
  return out;
};
const gp = (sets: number, over: number, overs: number): WorkoutBlock[] => [...warmHard(14), rep(sets, 'Over-unders', ...ouSet(overs, over, sets)), cool(6)];

// ── 4. Edinburg Gap: 30/15s, then tempo on tired legs ───────────────────────────────────────────────
const onOff = (n: number, set: string, at: number): WorkoutBlock => rep(n, set,
  secs(30, at, { label: 'On', cues: [c('hard', 0, 'Thirty seconds, hard, seated and even.'), c('focus', 0, 'Thirty seconds on, fifteen off. The first four feel easy. They are meant to.', 1), c('hard', 0, 'Your breathing is high now and stays high. It is meant to.', 9)] }),
  easyS(15, [c('focus', 0, 'Off. Push very lightly, but keep your legs turning.')]));
const eg = (reps: number, tempoMin: number, at: number): WorkoutBlock[] => [
  ...warmHard(14),
  onOff(reps, 'Set 1', at),
  easy(5, [c('why', 0, 'The rests were too short for your breathing to settle. They are meant to be.'), c('lesson', 90, 'Short rests keep the heart and lungs working near their top, for longer than one effort could.'), c('next', -30, 'Second set next. Same as the first.')]),
  onOff(reps, 'Set 2', at),
  easy(4, [c('focus', 0, 'Easy. Let your breathing settle completely.'), c('next', -30, `Next: ${tempoMin} minutes at tempo on tired legs. Keep it even.`)]),
  st(tempoMin, 0.82, { label: 'Tempo', cues: [c('focus', 0, `${tempoMin === 15 ? 'Fifteen' : 'Twenty'} steady minutes. Relax your shoulders and keep the power even.`), c('why', 90, 'Riding well on tired legs is a skill, and you are practicing it now.')] }),
  cool(4),
];

// ── 5. Thunder Ridge: hard starts ─────────────────────────────────────────────────────────────────
const tr = (n: number, startS: number, effortMin: number, start = 1.3): WorkoutBlock[] => [
  ...warmHard(14),
  rep(n, 'Hard starts',
    secs(startS, start, { label: 'Hard start', cues: [c('hard', 0, `Go. ${startS === 40 ? 'Forty' : 'Fifty'} seconds, well over threshold.`), c('why', 0, 'After a hard start, the threshold minutes that follow feel harder. That is what you are practicing.', 1), c('hard', 0, 'Last one. Start it as hard as the first.', 'last')] }),
    secs(effortMin * 60 - startS, 0.975, { label: 'Threshold', cues: [c('focus', 0, 'Now settle. Stay at the target: your legs can recover from the start while you ride.')] }),
    easySecs(210, { label: 'Easy', cues: [c('lesson', 40, 'Climbs often begin like this: you go hard at the bottom, then have to keep going.', 2), ...again(n, -30, 'Next hard start in thirty seconds.')] })),
  cool(7),
];

/** On the road: a hard first minute, or a minute and a quarter at the upper levels, that a rider can judge without watching a screen, then threshold. */
const trRoad = (n: number, effortMin: number, startS: 60 | 75 = 60): WorkoutBlock[] => [
  ...warmHard(14, true),
  rep(n, 'Hard starts',
    onRoad(startS / 60, 1.2, { label: 'Hard start', cues: [c('hard', 0, `Go. ${startS === 60 ? 'A hard minute' : 'A hard minute and a quarter'}, as if the climb had just begun.`), c('why', 0, 'After a hard start, the threshold minutes that follow feel harder. That is what you are practicing.', 1), c('hard', 0, 'Last one. Start it as hard as the first.', 'last')] }),
    onRoad(effortMin - startS / 60, 0.975, { label: 'Threshold', cues: [c('focus', 0, 'Now settle. Stay at the target: your legs can recover from the start while you ride.')] }),
    easySecs(210, { label: 'Easy', cues: [c('lesson', 40, 'Climbs often begin like this: you go hard at the bottom, then have to keep going.', 2), ...again(n, -30, 'Next hard start in thirty seconds.')] })),
  cool(7),
];

// ── 6. Damascus: race simulation ──────────────────────────────────────────────────────────────────
const warmRace = (road: boolean): WorkoutStep[] => {
  const at = road ? onRoad : st;
  return [
    (road ? warmOnRoad : warmStep)(8, { cues: [c('focus', 0, 'Ease in. A race warm-up is gentle until the last few minutes.')] }),
    at(2, 0.76, { label: 'Warm up, building', cues: [c('focus', 0, 'Build to an easy tempo.')] }),
    at(1, 1.0, { label: 'Warm up, harder minute', cues: [c('why', 0, 'One minute at threshold, so that the first hard push is less of a shock.')] }),
    st(1, 0.5, { label: 'Warm up, easy', cues: [c('next', 0, 'Easy. The race starts next.')] }),
  ];
};
/** The race, for the trainer or for the road: there the surges to close a gap are a minute long and fewer, and gentler for it. */
const dm = (attacks: number, climbMin: 8 | 10, attackAt = 1.3, road = false): WorkoutBlock[] => {
  const at = road ? onRoad : st;
  return [
    ...warmRace(road),
    ...(road ? [rep(2, 'In the group',
      at(7, 0.8, { label: 'In the group', cues: [c('focus', 0, 'Ride in the group. Each push is a minute to close a gap, then straight back to tempo.'), c('why', 0, 'A race often goes like this: short pushes first, the longer hard efforts later.', 1)] }),
      at(1, 1.15, { label: 'Close the gap', cues: [c('hard', 0, 'Gap! A hard minute to close it.')] }))]
      : [rep(4, 'In the group',
        secs(210, 0.8, { label: 'In the group', cues: [c('focus', 0, 'Ride in the group. Each push is thirty seconds to close a gap, then straight back to tempo.'), c('why', 0, 'A race often goes like this: short pushes first, the longer hard efforts later.', 1)] }),
        secs(30, 1.285, { label: 'Close the gap', cues: [c('hard', 0, 'Gap! Thirty seconds to close it.')] }))]),
    easy(3, [c('next', -30, 'Now the race breaks up. Next: one minute hard, then hold threshold.')]),
    rep(attacks, 'Attack',
      at(1, attackAt, { label: 'Attack', cues: [c('hard', 0, 'One very hard minute to get away. Then five minutes to stay away.')] }),
      at(5, 1.0, { label: 'Stay clear', cues: [c('focus', 0, 'Now hold threshold. Stay low on the bike and pedal smoothly.')] }),
      easy(3, [c('lesson', 30, 'Getting away takes a minute. Staying away takes longer, so the threshold part is longer.', 1)])),
    at(climbMin - 1, 0.985, { label: 'The climb', cues: [c('focus', 0, 'The climb, at threshold. It gets steeper at the top, so save something for that.')] }),
    at(1, 1.15, { label: 'The climb, top', cues: [c('hard', 0, 'The steep part at the top. One hard minute, well over threshold.')] }),
    easy(4, [c('lesson', 60, 'Eat and drink in the quiet moments of a race; there are fewer of them than you think.'), c('next', -30, 'The finish is next: tempo, one harder minute, then the sprint.')]),
    at(3, 0.85, { label: 'Near the finish', cues: [c('focus', 0, 'Tempo toward the finish. Stay near the front and ride smoothly.')] }),
    at(1, 1.05, { label: 'Near the finish, harder', cues: [c('hard', 0, 'Harder now. The sprint comes at the end of this minute.')] }),
    allOut(15, 'Sprint, all out', [c('hard', 0, 'Fifteen seconds, as hard as you can.')]),
    cool(9.75),
  ];
};

// ── 7. High Bridge: threshold late, on tired legs ─────────────────────────────────────────────────
const hb = (thrN: number, endRounds: number, extraEnd: boolean, thrMin: number, sprintS: number): WorkoutBlock[] => [
  span(10, 0.5, 0.62, { label: 'Warm up', cues: [c('focus', 0, 'Ease in. Long day; nothing hard for nearly an hour.')] }),
  rep(endRounds, 'Endurance',
    st(6, 0.68, { label: 'Endurance', cadence: 85, cues: [c('why', 60, 'This easy hour tires your legs a little for the harder part later. Eat and drink now.', 2), c('focus', 0, 'Easy pace. You should be able to talk in full sentences.')] }),
    st(4, 0.68, { label: 'Endurance, quick pedaling', cadence: 97, cues: [c('focus', 0, 'Same easy effort, quicker legs: about 97 rpm.')] })),
  ...(extraEnd ? [st(5, 0.68, { label: 'Endurance', cadence: 85, cues: [c('focus', 0, 'Five more easy, steady minutes before the hard part.')] })] : []),
  easy(2, [c('next', -30, `Next: ${thrN} threshold efforts on tired legs.`)]),
  rep(thrN - 1, 'Threshold',
    st(thrMin, 0.975, { label: 'Threshold', cues: [c('hard', 60, 'You have already ridden for an hour. Hold the same power you would on fresh legs.', 1), c('focus', 0, 'Threshold. Settle in, smooth and steady.')] }),
    easy(4, [c('lesson', 60, 'Riding hard when you are tired is an ability of its own, and you are practicing it now.', 1), c('next', -30, 'Another threshold effort next. Same power.')])),
  st(thrMin, 0.975, { label: 'Threshold', cues: [c('focus', 0, 'The last threshold effort. Settle in, smooth and steady.'), c('hard', -120, 'Two minutes to go. Hold it steady to the end.')] }),
  easy(3, [c('focus', 0, 'Easy. Let your breathing settle.'), c('next', -30, 'Two short sprints to finish.')]),
  rep(2, 'Sprints',
    allOut(sprintS, 'Sprint, all out', [c('hard', 0, 'A short sprint, all out. There are two of them to finish the ride.')]),
    easySecs(180 - sprintS, { label: 'Easy', cues: [c('focus', 0, 'Easy. Let your breathing and your legs settle.')] })),
  cool(4),
];

// ── 8. Seven Bends: a climb that steepens ────────────────────────────────────────────────────────
const sb = (thrMin: number, ssMin: number, tempoMin: number): WorkoutBlock[] => [
  span(9, 0.5, 0.65, { label: 'Warm up', cues: [c('focus', 0, 'Ease in. Three long efforts today, each harder than the last.')] }),
  st(3, 0.72, { label: 'Warm up, building', cues: [c('next', -30, 'Next: tempo. Comfortably hard.')] }),
  st(tempoMin, 0.82, { label: 'Tempo', cues: [c('focus', 0, 'Comfortably hard. You could talk in short sentences.'), c('why', 60, 'Each effort is harder than the last, so do not spend too much on this one.')] }),
  easy(4, [c('lesson', 60, 'Your heart rate takes two or three minutes to settle at a new effort. Long efforts give it time.'), c('next', -30, 'Next: sweet spot, a step harder.')]),
  st(ssMin, 0.9, { label: 'Sweet spot', cues: [c('focus', 0, 'Sweet spot: a step harder than tempo, and still just below threshold.')] }),
  easy(4, [c('next', -30, 'Next: threshold, the last and hardest effort.')]),
  st(thrMin, 0.98, { label: 'Threshold', cues: [c('focus', 0, 'Threshold. This is the hardest effort of the three. Settle in.'), c('hard', -180, 'Three minutes. Hold the power, breathe out hard.')] }),
  cool(8),
];

// ── 9. Back Bay: rolling endurance with short sprints ─────────────────────────────────────────────
const SECONDS: Record<number, string> = { 8: 'Eight', 9: 'Nine', 10: 'Ten' };
const sprintBB = (s: number, first: boolean): WorkoutStep[] => [
  allOut(s, 'Sprint, all out', [c('hard', 0, `${SECONDS[s]} seconds, from a rolling start, all out. Then right back to easy.`)]),
  easySecs(240 - s, { label: 'Easy', cues: [c('focus', 0, 'Easy. Let the legs settle completely.'), ...(first ? [c('why', 60, 'Sprints this short tire you very little, and give you practice at riding fast on an easy day.')] : [])] }),
];
const bb = (minutes: 60 | 75 | 90, sprints: 4 | 6, s: 8 | 9 | 10): WorkoutBlock[] => {
  const SPRINT_NEXT = c('next', -30, `Sprint next: ${SECONDS[s].toLowerCase()} seconds, all out, from a rolling start.`);
  const out: WorkoutBlock[] = [
    ...warmEasy(8, 90),
    st(minutes === 60 ? 8 : 10, 0.65, { label: 'Endurance', cadence: 90, cues: [c('focus', 0, 'Easy pace. If you can’t talk in full sentences, ease off.'), SPRINT_NEXT] }),
    ...sprintBB(s, true),
    st(8, 0.7, { label: 'Endurance, lower cadence', cadence: 80, cues: [c('focus', 0, 'A touch firmer at 80 rpm. Still easy breathing.'), SPRINT_NEXT] }),
    ...sprintBB(s, false),
    st(6, 0.6, { label: 'Endurance, quick pedaling', cadence: 100, cues: [c('focus', 0, 'A lighter gear and quicker legs: 100 rpm. Keep your hips still on the saddle.'), SPRINT_NEXT] }),
    ...sprintBB(s, false),
    st(10, 0.68, { label: 'Endurance', cadence: 90, cues: [c('focus', 0, 'Back to an easy pace at 90 rpm.'), c('lesson', 300, 'Your body gets fitter while it recovers, so easy days matter as much as hard ones.'), SPRINT_NEXT] }),
    ...sprintBB(s, false),
  ];
  if (minutes >= 75) out.push(
    st(8, 0.67, { label: 'Endurance, bigger gear', cadence: 80, cues: [c('focus', 0, 'A bigger gear at about 80 rpm. The effort stays easy.')] }),
    st(5, 0.67, { label: 'Endurance, spin', cadence: 98, cues: [c('focus', 0, 'Same effort, light gear: spin at about 98 rpm.')] }));
  if (minutes >= 90) out.push(st(15, 0.67, { label: 'Endurance', cadence: 88, cues: [c('focus', 0, 'Fifteen more steady minutes. Eat something if you have not.')] }));
  if (sprints === 6) { const last = out[out.length - 1] as WorkoutStep; last.cues = [...(last.cues ?? []), SPRINT_NEXT]; }
  if (sprints === 6) out.push(...sprintBB(s, false), st(4, 0.65, { label: 'Endurance', cadence: 90, cues: [c('focus', 0, 'Steady again.'), SPRINT_NEXT] }), ...sprintBB(s, false));
  out.push(cool(4));
  return out;
};

// ── 10. Belle Isle: leg speed ─────────────────────────────────────────────────────────────────────
const ladder = (top: 110 | 120, x: number): WorkoutBlock => rep(3, 'Cadence ladder',
  ...([100, 110, 120] as const).filter((r) => r <= top).map((r, i) => st(1, x, { label: `Cadence ${r}`, cadence: r, cues: [
    r === 100 ? c('focus', 0, 'Quick legs, still hips. If you bounce on the saddle, slow down by 5 rpm.') : r === 120 ? c('focus', 0, 'At the bottom of each turn, pull your foot back as if scraping mud off your shoe.') : c('focus', 0, 'Up ten rpm. Same light gear, quicker feet.'),
    ...(i === 0 ? [c('why', 0, 'The cadence goes up a step at a time, so your legs get used to each speed.', 1)] : []),
  ] })),
  easy(2, [c('lesson', 30, 'Pedaling fast is a skill. Practice it while you are fresh enough to keep it smooth.', 2), ...again(3, -20, 'The next set starts at 100 rpm.')]));
/** `x`: the middle of the drills' target; at 55% or below they are easy riding like the rest. */
const bi = (top: 110 | 120, spins: 6 | 8, x: number): WorkoutBlock[] => [
  ...warmEasy(8, 90),
  ladder(top, x),
  st(5, 0.65, { label: 'Endurance', cadence: 90, cues: [c('focus', 0, 'Five steady minutes at 90. Let the pedaling settle.'), c('next', -30, 'Spin-ups next: twenty seconds as fast as you can pedal smoothly.')] }),
  rep(spins, 'Spin-ups',
    secs(20, x, { label: 'Spin-up', cadence: 120, cues: [c('hard', 0, 'Pedal faster and faster for twenty seconds. Slow down if it stops being smooth.')] }),
    easySecs(100, { label: 'Easy', cues: [c('focus', 0, 'Easy, at any cadence you like.')] })),
  cool(5, undefined, 90),
];

// ── 11. Crabtree Falls: climbing strength ────────────────────────────────────────────────────────
/** `seatedAt`: the seated target. Standing is a clear step up, in the same gear with the legs turning quicker; on the road the two are a little further apart, so they stay two. */
const cf = (climbs: number, standS: number, seatedRpm: 60 | 55, seatedAt = 0.83, road = false, rest: 3 | 2 = 3): WorkoutBlock[] => {
  const at = (s: number, middle: number, o: Parameters<typeof secs>[2]) => secs(s, middle, o, road ? 'outdoor' : 'trainer');
  const seated = (first: boolean) => at(180, road ? 0.82 : seatedAt, { label: 'Seated climb', cadence: seatedRpm, cues: [c('focus', 0, `${seatedRpm === 60 ? 'Sixty' : 'Fifty-five'} rpm. Keep your hands light on the bars and your hips still, and push all the way round.`), ...(first ? [c('why', 0, 'Seated first, so your legs push hard at a low cadence. Standing then uses other muscles too.', 1)] : [])] });
  const stand = at(standS, road ? 0.93 : 0.915, { label: 'Standing', cadence: 70, cues: [c('hard', 0, 'Stand in the same gear and let the legs turn quicker, about 70 rpm. Let the bike move under you.')] });
  return [
    ...(road ? [warmOnRoad(12, { cadence: 90, cues: [c('focus', 0, 'Ease in. Light gear, smooth circles.')] })] : warmEasy(12, 90)),
    rep(climbs, 'Climb', seated(true), stand, seated(false), { ...stand },
      easy(rest, [c('focus', 0, 'Easy, at about 95 rpm. If your knees ache at the low cadence, stop the ride.'), c('lesson', 60, 'At a low cadence your legs push harder on each turn. It is strength training on the bike.', 2), ...again(climbs, -30, 'Next climb: seated, low cadence.')], 95)),
    // Shorter rests are made up in the cool-down, so the ride keeps its length.
    cool(7 + climbs * (3 - rest), undefined, 95),
  ];
};

// ── 12. First Landing: steady hands ──────────────────────────────────────────────────────────────
const fl = (blocks: 2 | 3, at: number, legS: 30 | 45): WorkoutBlock[] => {
  const steady = st(5, at, { label: 'Steady', cues: [c('focus', 0, 'Pick a number inside the range and keep it still. Small corrections, early.'), c('why', 0, 'Holding the power steady comes first, while you are fresh and can feel small changes.', 1), c('hard', -60, 'Last minute. Keep the power as still as you can.')] });
  return [
    ...warmEasy(7),
    rep(blocks, 'Steady', steady, easySecs(90, { label: 'Easy', cues: [c('lesson', 20, 'Speeding up and slowing down tires you more than riding at one even power.', 2)] })),
    rep(5, 'One leg',
      easySecs(legS, { label: 'Left leg only', cues: [c('focus', 0, 'Rest the other foot. Notice where your push fades near the top, and smooth it out.')] }),
      easySecs(legS, { label: 'Right leg only', cues: [c('focus', 0, 'Switch legs. Pull through the top of the stroke.')] }),
      st(1, 0.5, { label: 'Both legs', cues: [c('focus', 0, 'Both legs. Keep the smoothness you just found.')] })),
    rep(2, 'Breathing',
      st(4, 0.68, { label: 'Breathing to a count', cues: [c('focus', 0, 'Breathe out for three pedal strokes and in for two. Keep the breaths long and calm.'), c('why', 30, 'Breathing in a slow rhythm is a habit you can use on any hard climb.', 1)] }),
      easy(2, again(2, -20, 'Another spell of counted breathing next.'))),
    cool(5),
  ];
};

const FAMILIES: FamilyDef[] = [
  { key: 'signal-knob', name: 'Signal Knob', subtitle: 'Sprints, then VO2max, then threshold', bases: ['power'],
    purpose: 'Four all-out sprints of ten seconds, then two-minute VO2max efforts, which leave you breathing very hard, then longer efforts at threshold, which is about your FTP. The shortest and hardest work comes first, while your legs are fresh.',
    physiology: 'Three abilities in one ride: a fast sprint, very hard riding for a couple of minutes, and a hard, steady effort when you are already tired.',
    why: 'Sprints need fresh legs, so they come first. The VO2max efforts come next. Threshold is last because it is the part you can still do well when you are tired.',
    levels: [
      { change: 'three VO2max efforts', blocks: sk(3, 6, 2) },
      { change: 'a fourth VO2max effort', blocks: sk(4, 6, 2) },
      { change: 'threshold efforts of 8 minutes', blocks: sk(4, 8, 2, 1.16) },
      { change: 'a third threshold effort', blocks: sk(4, 8, 3, 1.17) },
    ] },
  { key: 'woodstock-tower', name: 'Woodstock Tower', subtitle: 'A pyramid, then sweet spot', bases: ['power'],
    purpose: 'Hard efforts that get longer and then shorter, 1, 2, 3, 4, 3, 2 and 1 minutes, then firm efforts at sweet spot, just below your threshold. The short efforts share one hard VO2max target. The longest is a step easier, at threshold.',
    physiology: 'Your ability to ride very hard for one to three minutes, and then hold a firm, steady effort on tired legs.',
    why: 'The short efforts share one hard target while the time changes, so you learn how each length feels and how hard to start it. After the longest effort they get shorter again, which makes the set easier to finish.',
    levels: [
      { change: 'a pyramid to 3 minutes', blocks: wt(3, 8, 2, 1.105),
        purpose: 'Hard efforts that get longer and then shorter, 1, 2, 3, 2 and 1 minutes, then firm efforts at sweet spot, just below your threshold. The first five share one VO2max target, hard enough that you can say only a word or two.' },
      { change: 'a pyramid to 4 minutes', blocks: wt(4, 8, 2, 1.105) },
      { change: 'sweet-spot efforts of 10 minutes', blocks: wt(4, 10, 2, 1.1075) },
      { change: 'a third sweet-spot effort', blocks: wt(4, 10, 3, 1.11) },
    ] },
  { key: 'goshen-pass', name: 'Goshen Pass', subtitle: 'Over-unders, 3 × 10 minutes', bases: ['power'],
    purpose: 'Long efforts that switch between two minutes just under threshold and one minute well over it, called over-unders. There is no easy riding inside an effort: the minutes under threshold are where you recover while still riding hard.',
    physiology: 'Your ability to recover from a hard minute without slowing down much.',
    why: 'The harder minutes tire you, and the easier ones are only a little below your threshold, so you practice recovering while you still work. A climb that gets steeper and then eases asks for the same thing.',
    levels: [
      { change: 'two sets', blocks: gp(2, 1.09, 3), subtitle: 'Over-unders, 2 × 10 minutes' },
      { change: 'a third set', blocks: gp(3, 1.09, 3) },
      { change: 'overs a clear step harder', blocks: gp(3, 1.12, 3) },
      { change: 'sets of 13 minutes, four overs each', blocks: gp(3, 1.12, 4), subtitle: 'Over-unders, 3 × 13 minutes' },
    ] },
  { key: 'edinburg-gap', name: 'Edinburg Gap', subtitle: '30/15s, then tempo on tired legs', bases: ['power'],
    purpose: 'Two sets of thirty seconds hard and fifteen easy, in which your breathing rises and stays high, then one steady effort at tempo, a comfortably hard effort, on tired legs.',
    physiology: 'Your body’s ability to take in and use oxygen, and then your ability to ride briskly when you are tired.',
    why: 'The rests are too short to recover in, so your breathing stays high for most of the set. The tempo riding afterward lets you practice holding a steady pace on tired legs.',
    levels: [
      { change: 'sets of 9 repeats', blocks: eg(9, 15, 1.25) },
      { change: 'sets of 12 repeats', blocks: eg(12, 15, 1.26) },
      { change: 'a tempo effort of 20 minutes', blocks: eg(12, 20, 1.265) },
      { change: 'sets of 14 repeats', blocks: eg(14, 20, 1.27) },
    ] },
  { key: 'thunder-ridge', name: 'Thunder Ridge', subtitle: 'Hard starts, 5 × 5 minutes', bases: ['power'],
    purpose: 'Efforts that start with less than a minute far above threshold and then settle at about threshold, close to your FTP, without a rest. Many climbs begin like this. On the road, the hard start is a full minute.',
    physiology: 'Your ability to start very hard and then keep riding at a hard, steady pace.',
    why: 'The hard start tires your legs and raises your breathing, so the steady minutes after it are harder than they would be alone. That is how it feels when a climb starts steeply or a group speeds up.',
    levels: [
      { change: 'four efforts', blocks: tr(4, 40, 5), road: trRoad(4, 5), subtitle: 'Hard starts, 4 × 5 minutes' },
      { change: 'a fifth effort', blocks: tr(5, 40, 5), road: trRoad(5, 5) },
      { change: 'hard starts of 50 seconds, or a minute and a quarter on the road', blocks: tr(5, 50, 5), road: trRoad(5, 5, 75), subtitle: 'Hard starts, 5 × 5 minutes, longer starts',
        purpose: 'Efforts that start with less than a minute far above threshold and then settle at about threshold, close to your FTP, without a rest. Many climbs begin like this. On the road, the hard start is a minute and a quarter.' },
      { change: 'efforts of 6 minutes', blocks: tr(5, 50, 6, 1.31), road: trRoad(5, 6, 75), subtitle: 'Hard starts, 5 × 6 minutes',
        purpose: 'Efforts that start with less than a minute far above threshold and then settle at about threshold, close to your FTP, without a rest. Many climbs begin like this. On the road, the hard start is a minute and a quarter.' },
    ] },
  { key: 'damascus', name: 'Damascus', subtitle: 'Race simulation, 75 minutes', bases: ['power'],
    purpose: 'A ride that follows the pattern of a road race: short pushes to stay with the group, hard attacks that you follow with five minutes at threshold, a climb that gets steeper at the top, and an all-out sprint on tired legs.',
    physiology: 'Your ability to make many different hard efforts in one ride and still sprint at the end.',
    why: 'The efforts come in the order they often do in a race: short pushes in the group first, then attacks, then a climb, and a sprint when you are already tired.',
    levels: [
      { change: 'one attack', blocks: dm(1, 8, 1.28), road: dm(1, 8, 1.28, true), subtitle: 'Race simulation, 66 minutes',
        purpose: 'A ride that follows the pattern of a road race: short pushes to stay with the group, one hard attack that you follow with five minutes at threshold, a climb that gets steeper at the top, and an all-out sprint on tired legs.',
        why: 'The efforts come in the order they often do in a race: short pushes in the group first, then an attack, then a climb, and a sprint when you are already tired.' },
      { change: 'a second attack', blocks: dm(2, 8), road: dm(2, 8, 1.3, true) },
      { change: 'a climb of 10 minutes', blocks: dm(2, 10, 1.31), road: dm(2, 10, 1.31, true), subtitle: 'Race simulation, 77 minutes' },
      { change: 'a third attack', blocks: dm(3, 10, 1.31), road: dm(3, 10, 1.31, true), subtitle: 'Race simulation, 86 minutes' },
    ] },
  { key: 'high-bridge', name: 'High Bridge', subtitle: 'Threshold late, on tired legs', bases: ['power', 'hr'],
    purpose: 'About an hour of easy endurance riding first, then efforts at threshold, which is about your FTP, on legs that are already a little tired. Two short, all-out sprints finish it.',
    physiology: 'Your endurance, and your ability to ride hard and steadily after you have been out for an hour or more.',
    why: 'Most rides put the hard part early, when you are fresh. This one puts it after an hour or so of riding, because holding your power when you are tired is something you have to practice when you are tired.',
    levels: [
      { change: 'two threshold efforts', blocks: hb(2, 5, false, 8, 8) },
      { change: 'a third threshold effort, and sprints of 9 seconds', blocks: hb(3, 5, false, 8, 9) },
      { change: 'endurance first for 65 minutes, and sprints of 10 seconds', blocks: hb(3, 6, true, 8, 10), purpose: 'More than an hour of easy endurance riding first, then efforts at threshold, which is about your FTP, on legs that are already a little tired. Two short, all-out sprints finish it.' },
      { change: 'threshold efforts of 10 minutes, and sprints of 11 seconds', blocks: hb(3, 6, true, 10, 11), purpose: 'More than an hour of easy endurance riding first, then efforts at threshold, which is about your FTP, on legs that are already a little tired. Two short, all-out sprints finish it.' },
    ] },
  { key: 'seven-bends', name: 'Seven Bends', subtitle: 'Tempo, sweet spot, threshold: a climb that steepens', bases: ['power', 'hr'],
    purpose: 'Three long efforts, each harder than the last: tempo, which is comfortably hard, then sweet spot, just below your threshold, then threshold, about your FTP. Each is long enough for your heart rate to settle.',
    physiology: 'Your ability to raise your effort step by step through a ride and finish with the hardest part.',
    why: 'Each effort is harder than the last, as on a climb that keeps getting steeper, so you have to save something for the end. The efforts are long, which makes the ride suit heart rate as well as power.',
    levels: [
      { change: 'a threshold effort of 8 minutes', blocks: sb(8, 12, 15) },
      { change: 'a threshold effort of 10 minutes', blocks: sb(10, 12, 15) },
      { change: 'a sweet spot effort of 15 minutes', blocks: sb(10, 15, 15) },
      { change: 'a tempo effort of 20 minutes', blocks: sb(10, 15, 20) },
    ] },
  { key: 'back-bay', name: 'Back Bay', subtitle: 'Rolling endurance with four short sprints', bases: ['power', 'hr'], easyDay: true,
    purpose: 'Easy riding in zone 2 with small changes of effort and cadence, and a few all-out sprints of ten seconds or less spread through it. Each sprint is followed by almost four minutes of very easy riding.',
    physiology: 'Your endurance on an easy ride, with a little practice at sprinting.',
    why: 'The ride stays easy, so it does not take long to recover from. The changes of cadence and effort give you something to attend to, and the sprints are too short to tire you much.',
    levels: [
      { change: '60 minutes', blocks: bb(60, 4, 8) },
      { change: '75 minutes, and sprints of 9 seconds', blocks: bb(75, 4, 9) },
      { change: '90 minutes, and sprints of 10 seconds', blocks: bb(90, 4, 10) },
      { change: 'six sprints', blocks: bb(90, 6, 10), subtitle: 'Rolling endurance with six short sprints' },
    ] },
  { key: 'belle-isle', name: 'Belle Isle', subtitle: 'Leg speed', bases: ['power', 'hr'], easyDay: true, skills: ['leg-speed', 'smooth'],
    indoorWhy: 'Holding 120 rpm at light resistance needs the steady surface of a trainer.',
    purpose: 'Practice at pedaling fast: sets in which the cadence goes up a minute at a time, then twenty-second spells at about 120 rpm. The resistance stays light. Nothing here is hard on your legs or lungs, but it takes attention.',
    physiology: 'How fast and how smoothly you can pedal. It does little for your fitness, and is not meant to.',
    why: 'The cadence goes up in steps first, so that your legs get used to each speed. The short spells of fast pedaling come last, once it feels smooth. The resistance stays light so that you can think about how you pedal.',
    levels: [
      { change: 'ladders to 110 rpm', blocks: bi(110, 6, 0.5) },
      { change: 'ladders to 120 rpm', blocks: bi(120, 6, 0.5) },
      { change: 'eight spin-ups', blocks: bi(120, 8, 0.5) },
      { change: 'ladders and spin-ups in zone 2 instead of easy', blocks: bi(120, 8, 0.65) },
    ] },
  { key: 'crabtree-falls', name: 'Crabtree Falls', subtitle: 'Climbing strength', bases: ['power', 'hr'], skills: ['low-cadence', 'standing'],
    purpose: 'Climbs of eight or nine minutes in which you take turns: three minutes seated at tempo, a comfortably hard effort, in a big gear at a low cadence, then a minute or so standing and a step harder. Easy, quick pedaling follows each climb.',
    physiology: 'The leg strength to climb in a big gear, and your comfort at changing between sitting and standing.',
    why: 'You sit first, so that your legs push hard at a low cadence. Then you stand, which uses your muscles differently and gives you a change without slowing down. The quick, easy pedaling between climbs rests your legs.',
    levels: [
      { change: 'three climbs', blocks: cf(3, 60, 60), road: cf(3, 60, 60, 0.83, true) },
      { change: 'a fourth climb', blocks: cf(4, 60, 60), road: cf(4, 60, 60, 0.83, true) },
      { change: 'standing spells of 90 seconds', blocks: cf(4, 90, 60), road: cf(4, 90, 60, 0.83, true) },
      { change: 'seated at 55 rpm, and 2 easy minutes between climbs instead of 3', blocks: cf(4, 90, 55, 0.84, false, 2), road: cf(4, 90, 55, 0.84, true, 2) },
    ] },
  { key: 'first-landing', name: 'First Landing', subtitle: 'Steady hands', bases: ['power', 'hr'], easyDay: true, skills: ['steady-power', 'single-leg', 'breathing'],
    indoorWhy: 'Pedaling with one leg is not safe on the road.',
    purpose: 'Easy riding that takes attention: holding your power as still as you can, with the trainer not set to hold it for you, pedaling with one leg at a time against light resistance, and breathing in time with your pedaling.',
    physiology: 'Control: steady power, a smooth pedal stroke and calm breathing. It does little for your fitness, and is not meant to.',
    why: 'Holding a steady power comes first, while you are fresh enough to notice small changes. One-legged pedaling comes next, against light resistance, and the breathing practice comes last, when you are settled.',
    levels: [
      { change: 'two steady parts', blocks: fl(2, 0.65, 30) },
      { change: 'a third steady part', blocks: fl(3, 0.65, 30) },
      { change: 'steady parts a step firmer, still easy zone 2 riding', blocks: fl(3, 0.69, 30) },
      { change: 'single-leg spells of 45 seconds', blocks: fl(3, 0.69, 45) },
    ] },
];

/** Every guide ride, levels 1 to 4 of each family. */
export const GUIDE_RIDES: Workout[] = FAMILIES.flatMap((f) => f.levels.map((lv, i) => {
  const base: Workout = {
    id: `g-${f.key}-${i + 1}`, name: `${f.name}, level ${i + 1}`, subtitle: lv.subtitle ?? f.subtitle, kind: 'ride', source: 'library', setting: 'any',
    family: 'endurance', bases: f.bases, phases: ['any'], purpose: lv.purpose ?? f.purpose, physiology: f.physiology, blocks: lv.blocks, ...(lv.road ? { road: lv.road } : {}),
    why: lv.why ?? f.why, levelChange: i === 0 ? undefined : lv.change, ...(f.skills ? { skills: f.skills } : {}), ...(f.indoorWhy ? { indoorWhy: f.indoorWhy } : {}),
  };
  const t = trainsOf(base);
  // Filed under the family of the hardest system it counts toward; an easy-day ride stays with the easy rides.
  const family = f.easyDay ? 'endurance' : familyFor(t, 'endurance');
  return withTags(relaxFloors({ ...base, family }), { series: { id: `g-${f.key}`, rung: i + 1 }, ...(f.indoorWhy ? { outdoor: 'indoor' as const } : {}) });
}));

/** What each level of a family changes (level 1 is where it starts). */
export function familyLevels(seriesId: string, pool: Workout[]): Workout[] {
  return pool.filter((w) => w.tags?.series?.id === seriesId).sort((a, b) => (a.tags!.series!.rung - b.tags!.series!.rung));
}
