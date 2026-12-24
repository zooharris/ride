import { relaxFloors } from '../engine/workout';
import type { CueKind, Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { BOTH, POWER } from './batch1';
import { withTags, type WorkoutTags } from './tags';
import { allOut, easySecs, onRoad, rep, secs, span, st, warmOnRoad, waves, type Cue } from './write';

/**
 * Rides for a more varied Library (24 Dec 2026): 65 rides under 53 names, each written for something the Library had too
 * little of or none of. Hard rides a heart-rate rider can do, in long efforts; races and events; climbs; hard riding late
 * in long rides; easy rides with something to do; skills; half-hour days; the days around an event; a return after time
 * off. They keep the ride design guide's limits (library/batch4.test) and the guard's rules in both versions.
 *
 * Names are Virginia places, natural features and towns before historic sites; each was looked up.
 *
 * A rider can choose, add, send and ride them all. The app does not propose them yet: see PROPOSE_BATCH4.
 */

/**
 * Whether the app may propose these rides: in a plan, a re-check, the Replace list's suggestions, the coach's lists. Off
 * until the owner has looked at them. This is the one switch; turned on, they join the rides every plan chooses from.
 */
export const PROPOSE_BATCH4 = false;

const c = (kind: CueKind, at: number, text: string, rep_?: number | 'last'): Cue => ({ kind, at, text, ...(rep_ != null ? { rep: rep_ } : {}) });
const EASE = 'Ease in. Ride gently and let your legs warm up before the pace goes up.';
const DONE = 'The main part is done. Pedal easily until your breathing has settled.';
/** The usual warm-up: one step through easy riding. */
const warmUp = (minutes: number, text = EASE, cadence?: number): WorkoutStep => span(minutes, 0.5, 0.64, { label: 'Warm up', cues: [c('focus', 0, text)], ...(cadence ? { cadence } : {}) });
/** The warm-up before anything above threshold: at least ten minutes, with one near threshold. */
const ready = (minutes = 14, next = 'Easy for a minute. The harder riding starts next.'): WorkoutStep[] => [
  warmUp(minutes - 4),
  st(2, 0.76, { label: 'Warm up, building', cues: [c('focus', 0, 'Build up to an easy tempo. You breathe more deeply but can still talk.')] }),
  st(1, 0.95, { label: 'Warm up, harder minute', cues: [c('why', 0, 'One harder minute, near threshold, so that the first hard effort is less of a shock.')] }),
  st(1, 0.5, { label: 'Warm up, easy', cues: [c('next', 0, next)] }),
];
/** The same with the road's wider ranges, for a road version written by hand. */
const readyRoad = (): WorkoutStep[] => [
  warmOnRoad(10, { cues: [c('focus', 0, EASE)] }),
  onRoad(2, 0.76, { label: 'Warm up, building', cues: [c('focus', 0, 'Build up to an easy tempo. You breathe more deeply but can still talk.')] }),
  onRoad(1, 0.95, { label: 'Warm up, harder minute', cues: [c('why', 0, 'One harder minute, near threshold, so that the first hard effort is less of a shock.')] }),
  st(1, 0.5, { label: 'Warm up, easy', cues: [c('next', 0, 'Easy for a minute. The harder riding starts next.')] }),
];
const rec = (minutes: number, ...cues: Cue[]): WorkoutStep => st(minutes, 0.5, { label: 'Recover', cues: cues.length ? cues : [c('focus', 0, 'Recover. Pedal easily and let your breathing settle.')] });
const cool = (minutes: number, text = DONE): WorkoutStep => st(minutes, 0.5, { label: 'Cool down', cues: [c('focus', 0, text)] });
const go = (minutes: number, middle: number, label: string, cues: Cue[], cadence?: number): WorkoutStep => st(minutes, middle, { label, cues, ...(cadence ? { cadence } : {}) });
/** A sprint and the easy riding that fills the rest of its minutes. */
const sprint = (seconds: number, minutes: number, cues: Cue[], off: Cue[]): WorkoutStep[] => [
  allOut(seconds, 'Sprint, all out', cues), easySecs(minutes * 60 - seconds, { label: 'Easy', cues: off })];

interface Def extends Pick<Workout, 'id' | 'name' | 'subtitle' | 'family' | 'bases' | 'purpose' | 'physiology' | 'blocks' | 'why' | 'road' | 'skills' | 'indoorWhy' | 'levelChange'> { tag?: Partial<WorkoutTags> }
const ride = (d: Def): Workout => {
  const { tag, ...w } = d;
  return withTags(relaxFloors({ ...w, kind: 'ride', source: 'library', setting: 'any', phases: ['any'] }), { ...(d.indoorWhy ? { outdoor: 'indoor' as const } : {}), ...tag });
};
/** A family: its own words, and for each level what it changes, its steps, and any words of its own. */
type Level = Pick<Def, 'blocks'> & Partial<Pick<Def, 'purpose' | 'subtitle' | 'why' | 'road'>> & { change?: string };
const levels = (d: Omit<Def, 'blocks' | 'purpose'> & { purpose?: string }, ls: Level[]): Workout[] => ls.map(({ change, ...l }, i) =>
  ride({ ...d, purpose: d.purpose ?? '', ...l, id: `${d.id}-${i + 1}`, name: `${d.name}, level ${i + 1}`, ...(change ? { levelChange: change } : {}), tag: { ...d.tag, series: { id: d.id, rung: i + 1 } } }));

// ── Hard rides that mix efforts, most of them long enough for heart rate ───────────────────────────────

const VO2 = 'Hard enough that you can say only a word or two. Breathe out fully.';
const floats = (rounds: number, set: string): WorkoutBlock => rep(rounds, set,
  go(4, 1.0, 'Threshold', [c('focus', 0, 'Threshold for four minutes: hard, steady and smooth.'), c('hard', -60, 'Last minute of the last one in this set. Hold it.', 'last')]),
  go(3, 0.8, 'Tempo', [c('focus', 0, 'Ease to tempo, no further. Catch your breath while you keep riding.'), c('why', 45, 'Recovering while you still ride firmly is what this ride practices.', 1), c('next', -30, 'Threshold again in thirty seconds. Bring the pace up smoothly.', 1)]));
const steepening = (climbs: number, tempo: number, sweet: number, top: number, end: number): WorkoutBlock[] => [
  ...ready(14, 'Easy for a minute. The first climb starts gently.'),
  rep(climbs, 'Climb',
    go(tempo, 0.8, 'Lower slope', [c('focus', 0, 'The lower slope, at tempo. Hold back: it gets steeper twice.')]),
    go(sweet, 0.91, 'Steeper', [c('focus', 0, 'Steeper now: sweet spot. Change to an easier gear and keep your cadence up.'), c('next', -30, 'The steepest part is next. Take two deep breaths.')]),
    go(top, 1.08, 'Steepest part', [c('hard', 0, 'The steepest part, over threshold. Hold this to the top.'), c('why', 30, 'The hardest part comes when you are already working, as it does on a real climb.', 1)]),
    rec(5, c('focus', 0, 'Over the top. Easy, all the way down.'), c('lesson', 90, 'If the top of a climb goes badly, the bottom was usually too fast.', 1))),
  cool(end)];
const slowOverUnders = (sets: number, end: number): WorkoutBlock[] => [
  ...ready(14, 'Easy for a minute. The first set starts under threshold.'),
  rep(sets, 'Under and over',
    go(3, 0.92, 'Under', [c('focus', 0, 'Under: sweet spot, a firm effort just below threshold.')]),
    go(3, 1.06, 'Over', [c('hard', 0, 'Over threshold now, for three minutes. A clear step up, but not a sprint.'), c('why', 40, 'Three minutes is long enough for your heart rate to show each change.', 1)]),
    go(3, 0.92, 'Under', [c('focus', 0, 'Back under. Your breathing should slow a little while you keep riding.')]),
    go(3, 1.06, 'Over', [c('hard', 0, 'Over once more. Stay smooth, and hold it for all three minutes.')]),
    rec(5, c('focus', 0, 'Easy. The set is done.'), c('lesson', 60, 'On a hilly road the effort rises and falls like this. Practice makes the changes smoother.', 1))),
  cool(end)];

export const MIXED: Workout[] = [
  ride({ id: 'd-thr-then-vo2', name: 'Hightop', subtitle: 'Threshold 2 × 10, then VO2max 4 × 3', family: 'vo2max', bases: BOTH,
    purpose: 'Two ten-minute efforts at threshold, which is about your FTP, and then four VO2max efforts of three minutes, hard enough that you can say only a word or two. The hardest riding comes when your legs are already tired.',
    physiology: 'Your ability to make your hardest efforts near the end of a hard ride instead of at the start.',
    why: 'Most rides put the hardest efforts first, on fresh legs. This one puts them last on purpose, because the end of a hard event asks for them when you are tired.',
    blocks: [...ready(), go(10, 0.98, 'Threshold', [c('focus', 0, 'Threshold: hard and steady. Hold something back, because the hardest part is last.'), c('focus', -60, 'Last minute. Finish it at the pace you started.')]),
      rec(4, c('lesson', 60, 'What you save in the first half of a hard ride, you can spend in the second.')),
      go(10, 0.98, 'Threshold', [c('focus', 0, 'The second one. The same power, though it feels harder.')]),
      rec(5, c('focus', 0, 'Easy. Drink, and let your breathing come all the way down.'), c('next', -30, 'Next: four hard efforts of three minutes, on tired legs.')),
      rep(4, 'VO2max', go(3, 1.1, 'VO2max', [c('why', 0, 'Your legs are tired already. This is where riding hard on tired legs is learned.', 1), c('focus', 0, VO2, 2), c('hard', 0, 'The last one. Three more minutes, as steady as the first.', 'last')]), rec(3)), cool(8)] }),
  ride({ id: 'd-step-down-75', name: 'Walker Mountain', subtitle: 'VO2max, threshold, then long tempo', family: 'vo2max', bases: BOTH,
    purpose: 'Every effort is longer and easier than the one before: two of four minutes at VO2max, hard enough that you can say only a word or two, ten minutes at threshold, about your FTP, and twenty at tempo, which is comfortably hard.',
    physiology: 'Three paces in one ride, and the skill of settling from very hard riding into a steady effort and staying there.',
    why: 'The hardest efforts come first, while your legs are fresh. Each one after that asks for less power for longer, so you can keep riding well as you tire.',
    blocks: [...ready(), go(4, 1.1, 'VO2max', [c('focus', 0, 'Four hard minutes. Build to the target over the first few seconds, then hold it even.')]), rec(4),
      go(4, 1.1, 'VO2max', [c('focus', 0, 'The second one, and the last this hard. Same power as the first.'), c('hard', -60, 'Last minute. From here on, every effort is easier than this.')]),
      rec(5, c('next', -30, 'Next: ten minutes at threshold. A clear step easier.')),
      go(10, 0.98, 'Threshold', [c('focus', 0, 'Threshold: hard, but steady. Relax your shoulders and settle in.'), c('focus', 300, 'Halfway. Keep the power where it is.')]),
      rec(4, c('lesson', 60, 'After very hard riding, a steady pace feels easier than it is. Watch your target, not your feeling.')),
      go(20, 0.81, 'Tempo', [c('why', 0, 'Tempo: comfortably hard. The skill now is to be even when you are tired.'), c('focus', 600, 'Halfway through the longest effort. Drink, and check your grip.'), c('hard', -120, 'Two minutes left. Steady to the end.')]), cool(10)] }),
  ride({ id: 'd-tempo-thr-tempo', name: 'Buffalo Mountain', subtitle: 'Tempo, threshold, tempo, no rests', family: 'threshold', bases: BOTH,
    purpose: 'Thirty-six minutes without a rest: thirteen at tempo, which is comfortably hard, ten at threshold, about your FTP, and thirteen more at tempo. After the hard middle you have to settle back into the pace you left.',
    physiology: 'Your ability to raise your effort for a climb in the middle of a long, brisk ride and then carry on without a rest.',
    why: 'The hard part is in the middle, not at the end. The tempo after it is where you learn to recover without stopping.',
    blocks: [...ready(), go(13, 0.8, 'Tempo', [c('focus', 0, 'Tempo: brisk, with breathing you control. There are thirty-six minutes ahead without a rest.'), c('next', -30, 'Ten minutes at threshold next. Raise the pace gradually.')]),
      go(10, 0.99, 'Threshold', [c('focus', 0, 'Threshold now. Hard and steady, as if the road had started to climb.'), c('hard', -120, 'Two minutes more, then back to tempo. Do not let it fade.')]),
      go(13, 0.8, 'Tempo', [c('why', 0, 'Back to tempo. Your breathing settles while you ride, and that is what you are practicing.'), c('focus', 390, 'Halfway through the last part. Quiet shoulders, smooth legs.')]),
      cool(10)] }),
  ...levels({ id: 'd-float', name: 'Burke’s Garden', subtitle: 'Threshold 4 min, tempo 3 min, in turns', family: 'threshold', bases: BOTH,
    physiology: 'Your ability to recover while still riding at a firm pace, which is what a hilly road or a fast group asks of you.',
    why: 'The easier part of each round is tempo, not easy riding, so you never quite recover. Each effort is long enough for your heart rate to follow.' }, [
    { blocks: [...ready(), floats(2, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(2, 'Set 2'), cool(8)],
      purpose: 'Two sets of fourteen minutes with no easy riding inside them. Twice in each, you ride four minutes at threshold, about your FTP, and then three at tempo, which is still comfortably hard. The tempo is where you catch your breath.' },
    { change: 'a third round in each set', blocks: [...ready(), floats(3, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(3, 'Set 2'), cool(9)],
      purpose: 'Two sets of twenty-one minutes with no easy riding inside them. Three times in each, you ride four minutes at threshold, about your FTP, and then three at tempo, which is still comfortably hard. The tempo is where you catch your breath.' },
    { change: 'a fourth round in each set', blocks: [...ready(), floats(4, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(4, 'Set 2'), cool(10)],
      purpose: 'Two sets of twenty-eight minutes with no easy riding inside them. Four times in each, you ride four minutes at threshold, about your FTP, and then three at tempo, which is still comfortably hard. The tempo is where you catch your breath.' },
  ]),
  ride({ id: 'd-flat-then-ramp', name: 'Catawba', subtitle: 'Gentle slope, then a steep hill, 3 ×', family: 'vo2max', bases: BOTH,
    purpose: 'Three times, a gentle slope runs into a steep hill: ten minutes at tempo, which is comfortably hard, and then four over threshold with no rest between. By the top you can say only a word or two.',
    physiology: 'Your ability to ride briskly for a long time and still have something left when the road gets steep.',
    why: 'The long, brisk part comes first and tires you a little, so the steep part starts on legs that have been working. Many roads climb this way.',
    blocks: [...ready(14, 'Easy for a minute. A long, gentle slope comes first.'), rep(3, 'Slope and hill',
      go(10, 0.8, 'Gentle slope', [c('focus', 0, 'The gentle slope, at tempo. Brisk, but save something for the hill.'), c('focus', 300, 'Halfway up the slope. Relax your hands.'), c('next', -30, 'The steep hill is close. Pick your gear now.')], 90),
      go(4, 1.07, 'Steep hill', [c('hard', 0, 'The steep hill. Seated, about 75 rpm, over threshold to the top.'), c('why', 40, 'Hills like this feel hard because of the miles before them. That is what you are training.', 1)], 75),
      rec(5, c('focus', 0, 'Over the top. Very easy, in a light gear.'), c('lesson', 90, 'Changing gear before the road steepens is easier than changing on the hill.', 1))), cool(4)] }),
  ride({ id: 'd-ramp-then-flat', name: 'Brushy Mountain', subtitle: 'Steep first, then keep going, 4 ×', family: 'vo2max', bases: BOTH,
    purpose: 'Four times, three minutes well over threshold and then seven at tempo with no rest between. The start leaves you able to say only a word or two. The tempo, which is comfortably hard, asks you to keep going when you would like to stop.',
    physiology: 'Your ability to keep up a brisk pace over the top of a hill instead of easing off to recover.',
    why: 'The hardest part comes first, so all of the tempo is ridden while you are recovering from it. Groups often split just after the top of a hill, when riders ease off.',
    blocks: [...ready(14, 'Easy for a minute. This one starts with the steep part.'), rep(4, 'Over the top',
      go(3, 1.12, 'Steep part', [c('hard', 0, 'Steep from the start. Three hard minutes, well over threshold.')]),
      go(7, 0.8, 'Over the top, tempo', [c('focus', 0, 'Over the top. Do not stop pushing: settle into tempo.'), c('why', 60, 'Your breathing comes down slowly while you ride on. That is the point of this ride.', 1), c('hard', -60, 'Last minute of the last one. Stay at tempo until it ends.', 'last')]),
      rec(4, c('lesson', 60, 'The first minute after the top feels worst. It gets easier if you keep riding.', 1))), cool(5)] }),
  ...levels({ id: 'd-steepening', name: 'Salt Pond Mountain', subtitle: 'A climb that steepens twice', family: 'vo2max', bases: BOTH,
    physiology: 'Your pacing on a climb, and your ability to finish it with the hardest effort instead of the easiest.',
    why: 'Each climb starts at a pace that feels too easy and ends with the hardest part. Riders often do the reverse and fade near the top.' }, [
    { blocks: steepening(2, 6, 5, 3, 8),
      purpose: 'Two climbs of fourteen minutes that get steeper twice: six minutes at tempo, five at sweet spot, a firm effort just below your threshold, and three over threshold, when you can say only a word or two. There is no rest until the top.' },
    { change: 'a third climb', blocks: steepening(3, 6, 5, 3, 4),
      purpose: 'Three climbs of fourteen minutes that get steeper twice: six minutes at tempo, five at sweet spot, a firm effort just below your threshold, and three over threshold, when you can say only a word or two. There is no rest until the top.' },
    { change: 'climbs of 16 minutes', blocks: steepening(3, 6, 6, 4, 8),
      purpose: 'Three climbs of sixteen minutes that get steeper twice: six minutes at tempo, six at sweet spot, a firm effort just below your threshold, and four over threshold, when you can say only a word or two. There is no rest until the top.' },
  ]),
  ride({ id: 'd-shorter-harder', name: 'Cole Mountain', subtitle: 'Shorter and harder: 10, 8, 5 and 5 min', family: 'vo2max', bases: BOTH,
    purpose: 'Each effort is shorter and harder than the last: ten minutes at sweet spot, a firm effort just below your threshold, eight at threshold, then five over it, when you can say only a word or two. The five minutes are ridden twice.',
    physiology: 'Your sense of how hard you can start an effort of five, eight or ten minutes and still finish it evenly.',
    why: 'The long, easier efforts warm you up for the short, hard ones. By the last two you know how the pace should feel, but your legs are tired.',
    blocks: [...ready(), go(10, 0.91, 'Sweet spot', [c('focus', 0, 'Ten minutes at sweet spot. Firm and smooth: the longest, and the easiest.')]),
      rec(4, c('next', -30, 'Next: eight minutes, a step harder.')),
      go(8, 1.01, 'Threshold', [c('focus', 0, 'Eight minutes at threshold. Settle in during the first one.'), c('why', 60, 'As the efforts get shorter you can ride them harder. You are learning by how much.')]),
      rec(4, c('lesson', 60, 'A good effort ends at the same pace it began. A fast start costs more than it gains.'), c('next', -30, 'Next: five minutes, harder again.')),
      go(5, 1.1, 'VO2max', [c('focus', 0, 'Five minutes over threshold. Breathe out hard, and do not start too fast.')]), rec(5),
      go(5, 1.1, 'VO2max', [c('focus', 0, 'The same five minutes again, on tired legs.'), c('hard', -90, 'Ninety seconds to go. Hold the power and count them down.')]), cool(5)] }),
  ride({ id: 'd-tempo-sprints', name: 'Abingdon', subtitle: 'Tempo 3 × 12, two sprints after each', family: 'anaerobic', bases: BOTH,
    purpose: 'Three times, twelve minutes at tempo, a comfortably hard effort, that end in an all-out sprint of ten seconds. A second sprint follows after nearly three easy minutes. The first is ridden straight out of the tempo, the second from easy riding.',
    physiology: 'Your ability to sprint when you have already been riding briskly for a while, as at the end of a group ride.',
    why: 'The tempo comes first so that your legs are not quite fresh when you sprint. The second sprint, after a rest, shows you the difference.',
    blocks: [warmUp(12), rep(3, 'Tempo, then sprints',
      go(12, 0.81, 'Tempo', [c('focus', 0, 'Tempo: brisk, with breathing you control.'), c('why', 120, 'Sprints at the end of a ride start from this pace, not from a rest.', 1), c('next', -30, 'Sprint in thirty seconds, straight from here. Get your gear ready.')]),
      ...sprint(10, 3, [c('hard', 0, 'Sprint! Ten seconds, all out, from tempo.')], [c('focus', 0, 'Easy. Let your legs recover completely.'), c('next', -30, 'One more sprint, this time from easy riding.')]),
      ...sprint(10, 3, [c('hard', 0, 'Sprint! Ten seconds, on rested legs this time.')], [c('focus', 0, 'Easy again. Let your breathing settle.'), c('lesson', 60, 'A change of gear before the sprint is worth more than one during it.', 1)])), cool(9)] }),
  ...levels({ id: 'd-slow-over-unders', name: 'Jarman Gap', subtitle: 'Over-unders in 3-minute parts', family: 'vo2max', bases: BOTH,
    physiology: 'Your ability to go over your threshold, come back under it and go over it again without a rest.',
    why: 'Over-unders usually change every minute or two, too quickly for heart rate to follow. Here each part lasts three minutes, so you can ride them by power or by heart rate.' }, [
    { blocks: slowOverUnders(2, 7),
      purpose: 'Two twelve-minute efforts that change every three minutes, from sweet spot, a firm effort just below your threshold, to a little over threshold, and back. Over the line you can say only a word or two. Under it, you catch your breath as you ride.' },
    { change: 'a third set', blocks: slowOverUnders(3, 5),
      purpose: 'Three twelve-minute efforts that change every three minutes, from sweet spot, a firm effort just below your threshold, to a little over threshold, and back. Over the line you can say only a word or two. Under it, you catch your breath as you ride.' },
  ]),
  ride({ id: 'd-vo2-two-gears', name: 'Hazel Mountain', subtitle: 'VO2max 4 × 4, big gear and quick legs', family: 'vo2max', bases: BOTH,
    purpose: 'Four efforts of four minutes over threshold, all at the same power. Two are ridden in a big gear at about 65 rpm and two in a light one at about 100. All four leave you able to say only a word or two, but they are hard in different ways.',
    physiology: 'Your ability to ride very hard at a slow cadence or a quick one, whichever a hill asks for.',
    why: 'The big gear tires your legs first and the quick cadence tires your breathing first. Taking them in turns lets each rest a little while the other works.',
    blocks: [...ready(), rep(2, 'Two gears',
      go(4, 1.09, 'VO2max, big gear', [c('focus', 0, 'Big gear, about 65 rpm. Seated, pushing all the way round.'), c('why', 45, 'The same power at two speeds. Notice where each one is hard.', 1)], 65),
      rec(4, c('next', -30, 'Same power next, in a light gear.'), c('lesson', 60, 'A slow cadence works your leg muscles harder. A quick one works your breathing harder.', 1)),
      go(4, 1.09, 'VO2max, quick legs', [c('focus', 0, 'Light gear, about 100 rpm. Keep your hips still on the saddle.'), c('hard', -60, 'Last minute of the last one. Keep the legs quick.', 'last')], 100), rec(4)), cool(9)] }),
  ride({ id: 'd-vo2-surges', name: 'Petites Gap', subtitle: 'VO2max 4 × 5, three surges in each', family: 'vo2max', bases: POWER,
    purpose: 'Four five-minute efforts over threshold. On the trainer, each has three surges of thirty seconds, a clear step harder than the rest, and no easy riding between them. On the road, each is one steady effort. By the end you can say only a word or two.',
    physiology: 'How quickly your breathing rises when you ride very hard, and how long you can keep riding once it has.',
    why: 'On the trainer, each surge brings your breathing up sooner than an even effort would. The part after it is still over threshold, so your breathing has no time to come down.',
    blocks: [...ready(), rep(4, 'VO2max with surges', ...[0, 1, 2].flatMap((k): WorkoutStep[] => [
      secs(30, 1.19, { label: 'Surge', cues: [k === 0 ? c('focus', 0, 'Surge: thirty seconds, well over threshold.') : k === 1 ? c('focus', 0, 'Surge again. Quick legs.') : c('hard', 0, 'The last surge of this effort. Commit to it.')] }),
      secs(70, 1.06, { label: 'Hold', cues: [k === 0 ? c('focus', 0, 'Ease back, but stay over threshold.') : k === 1 ? c('why', 0, 'Your breathing stays high here. That is what the surges are for.', 1) : c('focus', 0, 'Hold this to the end.')] })]),
      rec(5, c('lesson', 60, 'Five minutes easy is not wasted. It is what makes the next effort possible.', 1))), cool(6)],
    road: [...readyRoad(), rep(4, 'VO2max', onRoad(5, 1.11, { label: 'VO2max', cues: [c('focus', 0, 'One steady effort over threshold. A hill of about five minutes is ideal.'), c('why', 60, 'Your breathing climbs for two minutes and then stays high. Those later minutes matter most.', 1), c('hard', -60, 'Last minute. Hold it to the end.')] }),
      rec(5, c('lesson', 60, 'Five minutes easy is not wasted. It is what makes the next effort possible.', 1))), cool(6)] }),
  ride({ id: 'd-an-6x90', name: 'Fork Mountain', subtitle: 'Anaerobic 6 × 90 seconds, long rests', family: 'anaerobic', bases: POWER,
    purpose: 'Six efforts of ninety seconds far above your threshold, with five minutes easy after each. The first half-minute feels possible and the last feels very long. The rests are long so that all six can be good ones.',
    physiology: 'The power you can hold for a minute and a half, about the time it takes to ride up a short, steep hill.',
    why: 'All six are the same, so you can compare the last with the first. If they match, you started each one at the right pace.',
    blocks: [...ready(), rep(6, 'Anaerobic', secs(90, 1.28, { label: 'Hard ninety seconds', cues: [c('focus', 0, 'Ninety seconds, far above threshold. Start firmly, not wildly.'), c('hard', -30, 'Thirty seconds left. This is the part that counts.'), c('why', 30, 'This is the power for a short, steep hill or a gap you need to close.', 1)] }),
      rec(5, c('focus', 0, 'Easy. Turn your legs over and let your breathing come down.'), c('lesson', 90, 'After an effort like this your legs need several minutes, even when your breathing has settled.', 1))), cool(7)] }),
  ride({ id: 'd-an-3x3', name: 'Bluff Mountain', subtitle: 'Very hard 3 × 3, seven minutes easy', family: 'anaerobic', bases: BOTH,
    purpose: 'Three efforts of three minutes, far enough above threshold that a fourth minute would be very difficult. Seven easy minutes follow each one. There are only three, so give every one your full attention.',
    physiology: 'The highest power you can hold for three minutes, when both your legs and your breathing are working very hard.',
    why: 'The rests are more than twice as long as the efforts, because efforts this hard are only worth doing well. Ten steady minutes at the end finish the ride gently.',
    blocks: [...ready(), rep(3, 'Three hard minutes', go(3, 1.215, 'Very hard', [c('focus', 0, 'Three very hard minutes. The first should feel controlled.'), c('why', 60, 'Most riders have never paced three minutes well. That is what you are learning.', 1), c('hard', -60, 'The last minute is the hardest. Breathe out and keep pushing.')]),
      rec(7, c('focus', 0, 'Seven easy minutes. Use all of them.'), c('lesson', 120, 'Your heart rate drops quickly when you stop pushing. Your legs take much longer.', 1))),
      go(10, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 to finish: easy enough to talk.')]), cool(6)] }),
];

export const BATCH4: Workout[] = [...MIXED];

const ids = new Set(BATCH4.map((w) => w.id));
/** The Library rides the app does not propose yet; none, once PROPOSE_BATCH4 is on. */
export const NOT_PROPOSED: ReadonlySet<string> = PROPOSE_BATCH4 ? new Set() : ids;
