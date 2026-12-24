import type { CueKind, Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { middleOf, rideVersion } from '../engine/ranges';
import { flattenSteps } from '../engine/workout';
import { bandOf, SPRINT_MAX_S, trainsOf, type System } from './trains';

/**
 * Written cues of the five kinds for the Library's existing rides (12 Nov 2026, brief B5; the ride design guide,
 * section 11). A ride's own cues always win: these are added only where a ride has nothing to say at that moment.
 * Each ride gets, where it fits: a "why" line at its first hard effort; a "what comes next" line in the last half
 * minute of an easy spell before a hard effort; a word at the hard point of its last effort; and (at ride time, so
 * a rider does not see the same one twice running) a short lesson in any easy spell of three minutes or more.
 * Every line is text only, at most 110 characters, spoken plainly to the rider, promises nothing, and carries no
 * number that belongs to one rider.
 */

export const CUE_MAX = 110;

/** Short, true, general statements about training, for easy spells. One shared list; a ride never repeats one. */
export const LESSONS: string[] = [
  'Easy spells are part of the session: the next effort is only as good as this rest.',
  'Fitness is built in the recovery after training, not during the effort itself.',
  'Your breathing settles before your legs recover. Give both time before the next effort.',
  'Easy riding builds the endurance that every harder effort depends on.',
  'Most of a good week is easy. The hard days only work because the easy ones are easy.',
  'Drink a little now, before you feel thirsty.',
  'A steady effort tires you less than speeding up and slowing down at the same average.',
  'Relaxed shoulders and a loose grip save energy for the legs.',
  'Pick one thing to do well in the next effort: even power, or calm breathing.',
  'Your heart rate takes a minute or more to catch up with your legs; power shows the effort at once.',
  'A quick cadence is easier on your leg muscles. A slow one is easier on your breathing.',
  'Short hard efforts teach your body to recover while you are still riding.',
  'Sweet spot is firm riding that you can recover from sooner than riding at threshold.',
  'Threshold is about the hardest effort you can hold steadily. A little above it, you soon have to ease off.',
  'VO2max is the most oxygen your body can use. Hard efforts of a few minutes train it.',
  'Sprints are about speed, so they need fresh legs. Rest fully between them.',
  'The first effort of a set should feel too easy. If it does not, the last will be too hard.',
  'Even pacing beats a fast start: the last effort tells you how well you paced the first.',
  'Much of the benefit of training comes while you sleep.',
  'Carbohydrate fuels hard efforts; eat before the hard part, not after it.',
  'Have your bottle within reach before a long effort begins.',
  'Consistency over weeks matters more than any single session.',
  'On long easy rides your body learns to get more of its energy from fat.',
  'If you ride an easy day too hard, you will be tired for the next hard one.',
  'Breathe out fully. A full breath out makes room for a full breath in.',
  'Keep the upper body still: movement there is power that never reaches the pedals.',
  'Change your hand position now and then. It rests your shoulders and neck.',
  'In a long effort, settle in the first minute and judge it in the last.',
  'Riding well when tired is a skill, and it is trained by doing it.',
  'If your rides are always the same, your body has less to respond to. Some variety helps.',
  'Strength and mobility work off the bike keep the body able to train on it.',
  'A cool-down lets your breathing and heart rate come down gently.',
  'Feeling flat one day is normal. One session never makes or breaks a season.',
  'Tired legs are normal late in a hard ride. Sharp pain is not: if you feel it, stop.',
  'Recovery between efforts is active: keep the legs turning lightly.',
  'Ride the easy days easily, so that you are rested enough for the hard ones.',
  'Tempo is comfortably hard: you could talk in short sentences.',
  'Zone 2 should feel easy enough to hold a conversation the whole way.',
  'Standing shares the work with other muscles; sit back down before the effort drops.',
  'A good warm-up makes the first hard effort feel less of a shock.',
  'Look ahead and relax your face; tension spreads from the jaw to the shoulders.',
  'Hard efforts feel longer near the end than they are. Count down, not up.',
];

/** Why a hard effort matters, by the system it trains. */
const WHY: Record<System, string> = {
  sprint: 'Short, very hard efforts train your speed. They work best on fresh legs.',
  anaerobic: 'This trains the power to close a gap to a rider in front or get over a short, steep hill.',
  vo2: 'These hard efforts train your body to use more oxygen, which helps at every pace.',
  threshold: 'Threshold riding trains the power you can hold on a long climb.',
  sweetspot: 'Sweet spot trains the power you can hold for a long time, and does not take long to recover from.',
  tempo: 'Tempo builds endurance at a steady, firm pace you could hold for a long time.',
  endurance: 'Steady, easy riding builds the endurance that every harder effort depends on.',
};

const isEasy = (s: WorkoutStep) => !s.allOut && middleOf(s) < 0.75;
const isHard = (s: WorkoutStep) => !!s.allOut || !isEasy(s);
const WARM = /warm|cool/i;
/** The short lifts of a warm-up: never the ride's work, so no reason, and no word for the last effort, rests on one. */
const OPENING = /warm|cool|pickup/i;

/** A length exactly as it is, in plain words: "45 seconds", "90 seconds", "2 and a half minutes", "4 minutes and 45 seconds". */
export function mins(seconds: number): string {
  if (seconds < 60 || seconds === 90) return `${seconds} seconds`;
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  if (s === 30) return `${m} and a half minutes`;
  return `${m} minute${m === 1 ? '' : 's'}${s ? ` and ${s} seconds` : ''}`;
}

/** A run of firm steps with no easy one inside it: one effort, however many steps it is written in. */
type Run = WorkoutStep[];
const runFrom = (steps: WorkoutStep[], i: number): Run => { let j = i; while (j < steps.length && isHard(steps[j])) j++; return steps.slice(i, j); };

const WHAT: Record<System, string> = { sprint: 'a sprint', anaerobic: 'well over threshold', vo2: 'at VO2max effort', threshold: 'at threshold', sweetspot: 'of sweet spot', tempo: 'of tempo', endurance: 'of steady riding' };
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const whatOf = (s: WorkoutStep): string => WHAT[bandOf(s) ?? 'endurance'];
const lengthOf = (run: Run) => run.reduce((a, s) => a + s.seconds, 0);

/** An effort in words, as it will be ridden: its whole length, and how it changes where it does. */
export function effortWords(run: Run): string {
  const [a, b] = run, key = (s: WorkoutStep) => (s.allOut ? 'all out' : middleOf(s).toFixed(3));
  const kinds = [...new Set(run.map(key))], total = lengthOf(run);
  if (a.allOut) return 'a sprint, all out';
  /** One part of it: a push of twenty seconds or less is said by its kind, since nobody rides it by the clock. */
  const part = (s: WorkoutStep) => (s.seconds <= SPRINT_MAX_S && ['sprint', 'anaerobic'].includes(bandOf(s)!) ? 'a short, very hard effort' : `${mins(s.seconds)} ${whatOf(s)}`);
  if (kinds.length === 1) return part({ ...a, seconds: total });
  if (run.length === 2) {
    if (b.allOut) return a.seconds <= 60 ? `build your speed for ${mins(a.seconds)}, then sprint all out` : `${mins(a.seconds)} ${whatOf(a)}, then a sprint, all out`;
    const easier = middleOf(b) < middleOf(a);
    const then = whatOf(a) === whatOf(b) ? `a little ${easier ? 'easier' : 'harder'}` : whatOf(b);
    return `${a.seconds === 60 && easier ? '1 hard minute' : part(a)}, then ${mins(b.seconds)} ${then}`;
  }
  const [low, high] = [...run].sort((x, y) => middleOf(x) - middleOf(y)).filter((s, i, all) => i === 0 || i === all.length - 1);
  // Two targets in turn: over and under threshold, or one steady effort with short pushes in it.
  if (kinds.length === 2 && middleOf(low) >= 0.88 && middleOf(high) > 1 && middleOf(high) <= 1.06) return `${mins(total)} that change between a little under and a little over threshold`;
  const pushes = run.filter((s) => key(s) === key(high));
  if (kinds.length === 2 && high.seconds <= 60 && !high.allOut) return `${mins(total)} ${whatOf(low)} with ${COUNT[pushes.length] ?? pushes.length} ${high.seconds === 60 ? 'one-minute' : 'short'} pushes`;
  return `${mins(total)} without a rest, starting with ${part(a)}`;
}

/** What comes next, in plain words: "Next: 4 minutes at VO2max effort. Settle your breathing now." `rounds`: how many times it comes, with the short rest after each, when the rests are too short to announce every round. */
export function nextWords(run: Run, rounds?: { times: number; off: number }): string {
  const say = (what: string, then: string) => (`Next: ${what}. ${then}`.length <= CUE_MAX ? `Next: ${what}. ${then}` : `Next: ${what}.`);
  if (rounds) return say(`${rounds.times} rounds of ${mins(lengthOf(run))} ${middleOf(run[0]) > 1.3 ? 'very hard' : 'hard'} and ${mins(rounds.off)} easy`, 'Settle your breathing now.');
  const what = effortWords(run);
  return say(what, /sprint|^a short, very hard effort/.test(what) ? 'Get ready.' : 'Settle your breathing now.');
}

const near = (cues: WorkoutStep['cues'], seconds: number, at: number, within: number): boolean =>
  (cues ?? []).some((c) => Math.abs((c.at < 0 ? seconds + c.at : c.at) - (at < 0 ? seconds + at : at)) < within);

const add = (s: WorkoutStep, kind: CueKind, at: number, text: string, rep?: number | 'last', road?: string): WorkoutStep =>
  ({ ...s, cues: [...(s.cues ?? []), { at, text, kind, ...(rep != null ? { rep } : {}), ...(road && road !== text ? { road } : {}) }] });

/**
 * The kind of work a ride is for, from what its steps measure (library/trains): the one its family is named after when
 * enough of it is there to count, otherwise the hardest that counts. A minute in the warm-up never decides it.
 */
export function mainWork(w: Pick<Workout, 'blocks' | 'family' | 'skills'>): System | undefined {
  const counted = trainsOf(w).counted;
  const own: Partial<Record<Workout['family'], System[]>> = { anaerobic: ['sprint', 'anaerobic'], vo2max: ['vo2'], threshold: ['threshold'], sweetspot: ['sweetspot'], tempo: ['tempo'] };
  return own[w.family]?.find((s) => counted.includes(s)) ?? counted[0];
}
/** Whether a step is part of that work. The hard half of a set of short rounds counts as VO2max, whatever its watts. */
const doesWork = (s: WorkoutStep, sys: System): boolean => { const b = bandOf(s); return b === sys || (sys === 'vo2' && b === 'anaerobic' && s.seconds <= 60); };

/** A ride with "why", "next" and "hard" lines added where it fits and has nothing to say. Lessons are added at ride time. */
export function withCueKinds(w: Workout): Workout {
  if (w.kind !== 'ride' || w.family === 'test') return w;
  const has = (k: CueKind) => w.blocks.some((b) => (b.kind === 'step' ? [b] : b.steps).some((s) => s.cues?.some((c) => c.kind === k)));
  const blocks: WorkoutBlock[] = w.blocks.map((b) => (b.kind === 'step' ? { ...b } : { ...b, steps: b.steps.map((s) => ({ ...s })) }));
  // Positions in ride order: [block, step in block].
  const pos: Array<[number, number]> = [];
  blocks.forEach((b, bi) => (b.kind === 'step' ? pos.push([bi, -1]) : b.steps.forEach((_, si) => pos.push([bi, si]))));
  const get = ([bi, si]: [number, number]) => { const b = blocks[bi]; return b.kind === 'step' ? b : b.steps[si]; };
  const set = ([bi, si]: [number, number], s: WorkoutStep) => { const b = blocks[bi]; if (b.kind === 'step') blocks[bi] = s; else b.steps[si] = s; };

  // Why: just before the ride's main work begins, and about that work.
  if (!has('why')) {
    const sys = pos.some((p) => isHard(get(p)) && !WARM.test(get(p).label ?? '')) ? mainWork(w) : undefined;
    /** How long the effort that begins here lasts, a set with no rest in it counted whole. */
    const lengthFrom = (k: number): number => {
      let n = 0;
      for (let i = k; i < pos.length && isHard(get(pos[i])); i++) { const b = blocks[pos[i][0]]; n += get(pos[i]).seconds * (b.kind === 'repeat' && b.steps.every(isHard) ? b.times : 1); }
      return n;
    };
    const main = (p: [number, number], k: number): boolean => {
      const s = get(p);
      if (!sys || OPENING.test(s.label ?? '') || !doesWork(s, sys)) return false;
      if (sys === 'endurance') return s.seconds >= 300;
      // A minute at threshold on its own is a lift, not the work: the effort it is part of has to last.
      return ['sprint', 'anaerobic', 'vo2'].includes(sys) || lengthFrom(k) >= 180;
    };
    const k = pos.findIndex(main);
    if (k >= 0) {
      const s = get(pos[k]), text = WHY[sys!];
      const inSet = pos[k][1] >= 0;
      // Said in the easy spell that leads into the effort, so the effort's own opening line stands; when there is no such
      // spell, twenty seconds into the effort. Easy riding has no spell before it: two minutes in.
      // An effort of under a minute has no room for it, so it is said in the last easy spell long enough, or the one after it.
      const fits = (i: number) => { const p = get(pos[i]); return isEasy(p) && p.seconds >= 90 && !near(p.cues, p.seconds, -50, 15); };
      // The effort may begin with a part of another kind: look before the whole of it.
      let from = k;
      while (from > 0 && isHard(get(pos[from - 1])) && isHard(s) && !OPENING.test(get(pos[from - 1]).label ?? '')) from--;
      let q = from - 1;
      // Behind that, a warm-up's firmer minutes are in the way: then it waits for the first easy spell after the work has begun.
      if (s.seconds < 60) while (q > 0 && !fits(q) && !isHard(get(pos[q - 1]))) q--;
      if (s.seconds < 60 && !(q >= 0 && fits(q))) q = pos.findIndex((_, i) => i > k && fits(i));
      if (sys === 'endurance') { if (!near(s.cues, s.seconds, 120, 15)) set(pos[k], add(s, 'why', 120, text, inSet ? 1 : undefined)); }
      else if (q >= 0 && fits(q)) set(pos[q], add(get(pos[q]), 'why', -50, text, pos[q][1] < 0 ? undefined : pos[q][0] === pos[k][0] || q > k ? 1 : 'last'));
      else if (s.seconds >= 60 && !near(s.cues, s.seconds, 20, 15)) set(pos[k], add(s, 'why', 20, text, inSet ? 1 : undefined));
    }
  }
  // Next: the last half-minute of an easy spell of a minute or more that comes before a hard effort. It gives the whole
  // effort, and on the road the effort as the road version has it, where steps may be joined into one.
  if (!has('next')) {
    const all: Array<{ s: WorkoutStep; k: number; rep: number; end: number }> = [];
    let t = 0;
    blocks.forEach((b, bi) => {
      const steps = b.kind === 'step' ? [b] : b.steps, k0 = pos.findIndex((p) => p[0] === bi);
      for (let r = 1; r <= (b.kind === 'step' ? 1 : b.times); r++) steps.forEach((s, si) => { t += s.seconds; all.push({ s, k: k0 + si, rep: r, end: t }); });
    });
    const flat = all.map((x) => x.s);
    const road = w.road ? undefined : flattenSteps(rideVersion(w, 'outdoor').blocks);
    const starts = new Map<number, number>();
    if (road) { let at = 0; road.forEach((s, i) => { starts.set(at, i); at += s.seconds; }); }
    /** The rounds that start here, when their rests are too short for a line before each. */
    const roundsAt = (i: number) => {
      const n = all[i], b = n && blocks[pos[n.k][0]];
      if (!b || b.kind === 'step' || n.rep !== 1 || b.times < 3 || b.steps.length !== 2 || n.s !== b.steps[0]) return undefined;
      const off = b.steps[1];
      return isEasy(off) && off.seconds < 60 && !b.steps[0].allOut ? { times: b.times, off: off.seconds } : undefined;
    };
    pos.forEach((p, k) => {
      const s = get(p);
      if (!isEasy(s) || s.seconds < 60 || /cool/i.test(s.label ?? '') || near(s.cues, s.seconds, -30, 20)) return;
      const lines = all.map((x, i) => ({ x, i })).filter(({ x }) => x.k === k).map(({ x, i }) => {
        const run = runFrom(flat, i + 1);
        if (!run.length) return undefined;
        const text = nextWords(run, roundsAt(i + 1)), j = starts.get(x.end);
        const there = road && j != null ? runFrom(road, j) : [];
        return { text, road: there.length && !roundsAt(i + 1) ? nextWords(there) : undefined };
      });
      const same = lines.every((l) => l && l.text === lines[0]!.text && l.road === lines[0]!.road);
      if (same) set(p, add(s, 'next', -30, lines[0]!.text, undefined, lines[0]!.road));
      else set(p, lines.reduce((cur, l, r) => (l ? add(cur, 'next', -30, l.text, r + 1 === lines.length ? 'last' : r + 1, l.road) : cur), s));
    });
  }
  // Hard: the last hard effort of the ride, near its end.
  if (!has('hard')) {
    const work = (i: number) => isHard(get(pos[i])) && !OPENING.test(get(pos[i]).label ?? '');
    for (let k = pos.length - 1; k >= 0; k--) {
      const s = get(pos[k]);
      if (!work(k)) continue;
      // One effort in the whole ride is not "the last one".
      const b = blocks[pos[k][0]];
      let from = k; while (from > 0 && work(from - 1)) from--;
      const only = (b.kind === 'step' || b.times === 1) && !pos.slice(0, from).some((_, i) => work(i));
      const at = s.allOut || s.seconds < 40 ? 0 : -Math.min(60, Math.round(s.seconds / 3));
      if (!near(s.cues, s.seconds, at, 15)) set(pos[k], add(s, 'hard', at, at === 0 ? (s.allOut ? 'The last one. As hard as you can.' : 'The last one. Hold it to the end.') : only ? 'The last part. Hold it steady to the end.' : s.seconds >= 300 ? 'The last part of the last effort. Hold it steady to the end.' : 'Last one, nearly done. Hold it to the end.', pos[k][1] >= 0 ? 'last' : undefined));
      // A line the ride already has at that moment ("Last minute. Hold it to the end.") is its word at the hard point.
      else set(pos[k], { ...s, cues: s.cues!.map((c) => (!c.kind && Math.abs((c.at < 0 ? s.seconds + c.at : c.at) - (at < 0 ? s.seconds + at : at)) < 15 ? { ...c, kind: 'hard' as const } : c)) });
      break;
    }
  }
  return { ...w, blocks };
}

/**
 * A lesson in each easy spell of three minutes or more that has nothing to say a minute in, taken in turn from
 * LESSONS starting at `start`, so a ride never repeats one and the next ride carries on where this one stopped.
 * Rides that carry their own lessons keep them. Returns the ride and how many lessons it used.
 */
export function withLessons(w: Workout, start = 0): { workout: Workout; used: number } {
  if (w.kind !== 'ride' || w.family === 'test') return { workout: w, used: 0 };
  if (w.blocks.some((b) => (b.kind === 'step' ? [b] : b.steps).some((s) => s.cues?.some((c) => c.kind === 'lesson')))) return { workout: w, used: 0 };
  let used = 0;
  const next = () => LESSONS[(start + used++) % LESSONS.length];
  const fit = (s: WorkoutStep) => isEasy(s) && s.seconds >= 180 && !WARM.test(s.label ?? '') && !near(s.cues, s.seconds, 60, 25);
  const blocks = w.blocks.map((b): WorkoutBlock => {
    if (b.kind === 'step') return fit(b) && used < LESSONS.length ? add(b, 'lesson', 60, next()) : b;
    // In a set, one lesson for each repetition, so none repeats within the ride.
    return { ...b, steps: b.steps.map((s) => { if (!fit(s)) return s; let cur = s; for (let r = 1; r <= b.times && used < LESSONS.length; r++) cur = add(cur, 'lesson', 60, next(), r); return cur; }) };
  });
  return { workout: { ...w, blocks }, used };
}
