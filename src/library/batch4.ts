import { relaxFloors } from '../engine/workout';
import type { CueKind, Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { BOTH, POWER } from './batch1';
import { withTags, type WorkoutTags } from './tags';
import { allOut, easySecs, onRoad, rep, secs, span, st, warmOnRoad, waves, type Cue } from './write';

/**
 * Rides for a more varied Library (24 Dec 2026): 61 rides under 52 names, each written for something the Library had too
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
  st(1, 0.5, { label: 'Warm up, easy', cues: [c(/then into zone 2/.test(next) ? 'focus' : 'next', 0, next)] }),
];
/** The same with the road's wider ranges, for a road version written by hand. */
const readyRoad = (): WorkoutStep[] => [
  warmOnRoad(10, { cues: [c('focus', 0, EASE)] }),
  onRoad(2, 0.76, { label: 'Warm up, building', cues: [c('focus', 0, 'Build up to an easy tempo. You breathe more deeply but can still talk.')] }),
  onRoad(1, 0.95, { label: 'Warm up, harder minute', cues: [c('why', 0, 'One harder minute, near threshold, so that the first hard effort is less of a shock.')] }),
  st(1, 0.5, { label: 'Warm up, easy', cues: [c('next', 0, 'Easy for a minute. Then thirty-six minutes without a rest.')] }),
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
type Level = Pick<Def, 'blocks'> & Partial<Pick<Def, 'purpose' | 'physiology' | 'subtitle' | 'why' | 'road'>> & { change?: string };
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
    go(3, 1.05, 'Over', [c('hard', 0, 'Over threshold now, for three minutes. A clear step up, but not a sprint.'), c('why', 40, 'Three minutes is long enough for your heart rate to show each change.', 1)]),
    go(3, 0.92, 'Under', [c('focus', 0, 'Back under. Your breathing should slow a little while you keep riding.')]),
    go(3, 1.05, 'Over', [c('hard', 0, 'Over once more. Stay smooth, and hold it for all three minutes.')]),
    rec(5, c('focus', 0, 'Easy. The set is done.'), c('lesson', 60, 'On a hilly road the effort rises and falls like this. Practice makes the changes smoother.', 1))),
  cool(end)];

export const MIXED: Workout[] = [
  ride({ id: 'd-thr-then-vo2', name: 'Hightop', subtitle: 'Threshold 2 × 10, then VO2max 4 × 3', family: 'vo2max', bases: BOTH,
    purpose: 'Two ten-minute efforts at threshold, which is about your FTP, and then four VO2max efforts of three minutes, hard enough that you speak only in short phrases. The hardest riding comes when your legs are already tired.',
    physiology: 'Your ability to make your hardest efforts near the end of a hard ride instead of at the start.',
    why: 'Most rides put the hardest efforts first, on fresh legs. This one puts them last on purpose, because the end of a hard event asks for them when you are tired.',
    blocks: [...ready(), go(10, 0.98, 'Threshold', [c('focus', 0, 'Threshold: hard and steady. Hold something back, because the hardest part is last.'), c('focus', -60, 'Last minute. Finish it at the pace you started.')]),
      rec(4, c('lesson', 60, 'What you save in the first half of a hard ride, you can spend in the second.')),
      go(10, 0.98, 'Threshold', [c('focus', 0, 'The second one. The same effort, though it feels harder.')]),
      rec(5, c('focus', 0, 'Easy. Drink, and let your breathing come all the way down.'), c('next', -30, 'Next: four hard efforts of three minutes, on tired legs.')),
      rep(4, 'VO2max', go(3, 1.1, 'VO2max', [c('why', 0, 'Your legs are tired already. This is where riding hard on tired legs is learned.', 1), c('focus', 0, VO2, 2), c('hard', 0, 'The last one. Three more minutes, as steady as the first.', 'last')]), rec(3)), cool(8)] }),
  ride({ id: 'd-step-down-75', name: 'Walker Mountain', subtitle: 'VO2max, threshold, then long tempo', family: 'vo2max', bases: BOTH,
    purpose: 'The efforts go from short and hard to long and steady: two of four minutes at VO2max, hard enough that you speak only in short phrases, then ten minutes at threshold, about your FTP, and twenty at tempo, which is comfortably hard.',
    physiology: 'Three paces in one ride, and the skill of settling from very hard riding into a steady effort and staying there.',
    why: 'The hardest efforts come first, while your legs are fresh. Each one after that asks for less power for longer, so you can keep riding well as you tire.',
    blocks: [...ready(), go(4, 1.1, 'VO2max', [c('focus', 0, 'Four hard minutes. Build to the target over the first few seconds, then hold it even.')]), rec(4),
      go(4, 1.1, 'VO2max', [c('focus', 0, 'The second one, and the last this hard. Same effort as the first.'), c('hard', -60, 'Last minute. From here on, every effort is easier than this.')]),
      rec(5, c('next', -30, 'Next: ten minutes at threshold. A clear step easier.')),
      go(10, 0.98, 'Threshold', [c('focus', 0, 'Threshold: hard, but steady. Relax your shoulders and settle in.'), c('focus', 300, 'Halfway. Keep the power where it is.')]),
      rec(4, c('lesson', 60, 'After very hard riding, a steady pace feels easier than it is. Watch your target, not your feeling.')),
      go(20, 0.81, 'Tempo', [c('why', 0, 'Tempo: comfortably hard. The skill now is to be even when you are tired.'), c('focus', 600, 'Halfway through the longest effort. Drink, and check your grip.'), c('hard', -120, 'Two minutes left. Steady to the end.')]), cool(10)] }),
  ride({ id: 'd-tempo-thr-tempo', name: 'Buffalo Mountain', subtitle: 'Tempo, threshold, tempo, no rests', family: 'threshold', bases: BOTH,
    purpose: 'Thirty-six minutes without a rest: thirteen at tempo, which is comfortably hard, ten at threshold, about your FTP, and thirteen more at tempo. After the hard middle you have to settle back into the pace you left.',
    physiology: 'Your ability to raise your effort for a climb in the middle of a long, brisk ride and then carry on without a rest.',
    why: 'The hard part is in the middle, not at the end. The tempo after it is where you learn to recover without stopping.',
    blocks: [...ready(14, 'Easy for a minute. Then thirty-six minutes without a rest.'), go(13, 0.8, 'Tempo', [c('focus', 0, 'Tempo: brisk, with breathing you control. There are thirty-six minutes ahead without a rest.'), c('next', -30, 'Ten minutes at threshold next. Raise the pace gradually.')]),
      go(10, 0.99, 'Threshold', [c('focus', 0, 'Threshold now. Hard and steady, as if the road had started to climb.'), c('hard', -120, 'Two minutes more, then back to tempo. Do not let it fade.')]),
      go(13, 0.8, 'Tempo', [c('why', 0, 'Back to tempo. Your breathing settles while you ride, and that is what you are practicing.'), c('focus', 390, 'Halfway through the last part. Quiet shoulders, smooth legs.')]),
      cool(10)] }),
  ...levels({ id: 'd-float', name: 'Burke’s Garden', subtitle: 'Threshold 4 min, tempo 3 min, in turns', family: 'threshold', bases: BOTH,
    physiology: 'Your ability to recover while still riding at a firm pace, which is what a hilly road or a fast group asks of you.',
    why: 'The easier part of each round is tempo, not easy riding, so you never quite recover. Each effort is long enough for your heart rate to follow.' }, [
    { blocks: [...ready(), floats(2, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(2, 'Set 2'), cool(8)],
      purpose: 'Two sets of fourteen minutes with no easy riding inside them. Twice in each, you ride four minutes at threshold, about your FTP, and then three at tempo, which is still comfortably hard. The tempo is where you catch your breath.' },
    { change: 'a third round in each set', physiology: 'Your ability to keep riding firmly for twenty minutes and more while you recover from the harder parts inside them.', blocks: [...ready(), floats(3, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(3, 'Set 2'), cool(9)],
      purpose: 'Two sets of twenty-one minutes with no easy riding inside them. Three times in each, you ride four minutes at threshold, about your FTP, and then three at tempo, which is still comfortably hard. The tempo is where you catch your breath.' },
    { change: 'a fourth round in each set', physiology: 'Your ability to stay at tempo or above for almost half an hour, with threshold efforts spread through it.', blocks: [...ready(), floats(4, 'Set 1'), rec(5, c('lesson', 60, 'Easing off a little is often enough. You do not always need a full rest.')), floats(4, 'Set 2'), cool(10)],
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
      purpose: 'Two climbs of fourteen minutes that get steeper twice: six minutes at tempo, five at sweet spot, a firm effort just below your threshold, and three a little over threshold, when you can speak only in short phrases. There is no rest until the top.' },
    { change: 'a third climb', physiology: 'Your ability to hold back at the foot of a climb three times over, and still finish each one with its hardest part.', blocks: steepening(3, 6, 5, 3, 4),
      purpose: 'Three climbs of fourteen minutes that get steeper twice: six minutes at tempo, five at sweet spot, a firm effort just below your threshold, and three a little over threshold, when you can speak only in short phrases. There is no rest until the top.' },
    { change: 'climbs of 16 minutes', physiology: 'Your ability to ride over threshold for four minutes at the top of a climb that has already lasted twelve.', blocks: steepening(3, 6, 6, 4, 8),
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
  ...levels({ id: 'd-slow-over-unders', name: 'Jarman Gap', subtitle: 'Over-unders in 3-minute parts', family: 'threshold', bases: BOTH,
    physiology: 'Your ability to go over your threshold, come back under it and go over it again without a rest.',
    why: 'Over-unders usually change every minute or two, too quickly for heart rate to follow. Here each part lasts three minutes, so you can ride them by power or by heart rate.' }, [
    { blocks: slowOverUnders(2, 7),
      purpose: 'Two twelve-minute efforts that change every three minutes, from sweet spot, a firm effort just below your threshold, to a little over threshold, and back. Over threshold you can speak only in short phrases. Under it, you catch your breath as you ride.' },
    { change: 'a third set', physiology: 'Your ability to go over your threshold and come back under it for a third time, when your legs are no longer fresh.', blocks: slowOverUnders(3, 5),
      purpose: 'Three twelve-minute efforts that change every three minutes, from sweet spot, a firm effort just below your threshold, to a little over threshold, and back. Over threshold you can speak only in short phrases. Under it, you catch your breath as you ride.' },
  ]),
  ride({ id: 'd-vo2-two-gears', name: 'Hazel Mountain', subtitle: 'VO2max 4 × 4, big gear and quick legs', family: 'vo2max', bases: BOTH,
    purpose: 'Four efforts of four minutes over threshold, all at the same effort. Two are ridden in a big gear at about 65 rpm and two in a light one at about 100. All four leave you able to say only a word or two, but they are hard in different ways. If your knees ache, use an easier gear.',
    physiology: 'Your ability to ride very hard at a slow cadence or a quick one, whichever a hill asks for.',
    why: 'The big gear tires your legs first and the quick cadence tires your breathing first. Taking them in turns lets each rest a little while the other works.',
    blocks: [...ready(), rep(2, 'Two gears',
      go(4, 1.09, 'VO2max, big gear', [c('focus', 0, 'Big gear, about 65 rpm. Seated, pushing all the way round.'), c('why', 45, 'The same effort at two cadences. Notice where each one is hard.', 1)], 65),
      rec(4, c('next', -30, 'The same effort next, in a light gear.'), c('lesson', 60, 'A slow cadence works your leg muscles harder. A quick one works your breathing harder.', 1)),
      go(4, 1.09, 'VO2max, quick legs', [c('focus', 0, 'Light gear, about 100 rpm. Keep your hips still on the saddle.'), c('hard', -60, 'Last minute of the last one. Keep the legs quick.', 'last')], 100), rec(4)), cool(9)] }),
  ride({ id: 'd-vo2-surges', name: 'Petites Gap', subtitle: 'VO2max 4 × 5, three pushes in each', family: 'vo2max', bases: POWER,
    purpose: 'Four five-minute efforts over threshold. On the trainer, each has three pushes of thirty seconds, a clear step harder than the rest, and no easy riding between them. On the road, each is one steady effort. By the end you can say only a word or two.',
    physiology: 'How quickly your breathing rises when you ride very hard, and how long you can keep riding once it has.',
    why: 'On the trainer, each push brings your breathing up sooner than an even effort would. The part after it is still over threshold, so your breathing has no time to come down.',
    blocks: [...ready(), rep(4, 'VO2max with pushes', ...[0, 1, 2].flatMap((k): WorkoutStep[] => [
      secs(30, 1.19, { label: 'Push', cues: [k === 0 ? c('focus', 0, 'Push: thirty seconds, well over threshold.') : k === 1 ? c('focus', 0, 'Push again. Quick legs.') : c('hard', 0, 'The last push of this effort. Hold it to the end.')] }),
      secs(70, 1.06, { label: 'Hold', cues: [k === 0 ? c('focus', 0, 'Ease back, but stay over threshold.') : k === 1 ? c('why', 0, 'Your breathing stays high here. That is what the pushes are for.', 1) : c('focus', 0, 'Hold this to the end.')] })]),
      rec(5, c('lesson', 60, 'Five minutes easy is not wasted. It is what makes the next effort possible.', 1))), cool(6)],
    road: [...readyRoad(), rep(4, 'VO2max', onRoad(5, 1.11, { label: 'VO2max', cues: [c('focus', 0, 'One steady effort over threshold. A hill of about five minutes is ideal.'), c('why', 60, 'Your breathing climbs for two minutes and then stays high. Those later minutes matter most.', 1), c('hard', -60, 'Last minute. Hold it to the end.')] }),
      rec(5, c('lesson', 60, 'Five minutes easy is not wasted. It is what makes the next effort possible.', 1))), cool(6)] }),
  ride({ id: 'd-an-6x90', name: 'Fork Mountain', subtitle: 'Anaerobic 6 × 90 seconds, long rests', family: 'anaerobic', bases: POWER,
    purpose: 'Six efforts of ninety seconds far above your threshold, with five minutes easy after each. The first half-minute feels possible and the last feels very long. The rests are long so that all six can be good ones.',
    physiology: 'The power you can hold for a minute and a half, about the time it takes to ride up a short, steep hill.',
    why: 'All six are the same, so you can compare the last with the first. If they match, you started each one at the right pace.',
    blocks: [...ready(), rep(6, 'Anaerobic', secs(90, 1.28, { label: 'Hard ninety seconds', cues: [c('focus', 0, 'Ninety seconds, far above threshold. Start firmly, not wildly.'), c('hard', -30, 'Thirty seconds left. This is the part that counts.'), c('why', 30, 'This is the power for a short, steep hill or a gap you need to close.', 1)] }),
      rec(5, c('focus', 0, 'Easy. Turn your legs over and let your breathing come down.'), c('lesson', 90, 'After an effort like this your legs need several minutes, even when your breathing has settled.', 1))), cool(7)] }),
  ride({ id: 'd-an-3x3', name: 'Potts Mountain', subtitle: 'Very hard 3 × 3, seven minutes easy', family: 'anaerobic', bases: POWER,
    purpose: 'Three efforts of three minutes, far enough above threshold that a fourth minute would be very difficult. Seven easy minutes follow each one. There are only three, so give every one your full attention.',
    physiology: 'The highest power you can hold for three minutes, when both your legs and your breathing are working very hard.',
    why: 'The rests are more than twice as long as the efforts, because efforts this hard are only worth doing well. Ten steady minutes at the end finish the ride gently.',
    blocks: [...ready(), rep(3, 'Three hard minutes', go(3, 1.215, 'Very hard', [c('focus', 0, 'Three very hard minutes. The first should feel controlled.'), c('why', 60, 'Three minutes is hard to pace well. That is what you are learning.', 1), c('hard', -60, 'The last minute is the hardest. Breathe out and keep pushing.')]),
      rec(7, c('focus', 0, 'Seven easy minutes. Use all of them.'), c('lesson', 120, 'Your heart rate drops quickly when you stop pushing. Your legs take much longer.', 1))),
      go(10, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 to finish: easy enough to talk.')]), cool(6)] }),
];

// ── Races and events ──────────────────────────────────────────────────────────────────────────────

const MIXED_TAG = { purpose: 'mixed' as const };
const crit = (set: string, first: boolean): WorkoutBlock => rep(9, set,
  secs(20, 1.35, { label: 'Out of the corner', cues: [c('hard', 0, 'Out of the corner: twenty seconds, very hard.'), ...(first ? [c('why', 10, 'A criterium asks for this effort on every lap, corner after corner.', 2)] : [])] }),
  secs(40, 0.8, { label: 'In the group', cues: [c('focus', 0, 'Tempo in the group. Breathe before the next corner.')] }));
const cxLap = (set: string): WorkoutBlock => rep(9, set,
  secs(20, 1.42, { label: 'Out of the corner', cues: [c('hard', 0, 'Out of the corner, very hard, for twenty seconds.')] }),
  secs(40, 0.91, { label: 'Firm ground', cues: [c('focus', 0, 'Firm riding. Smooth and seated.')] }),
  easySecs(20, { label: 'Into the corner', cues: [c('focus', 0, 'Very easy. Look where you want to go.')] }));
const fondo = (flat: number, climb: number, over: number, end: WorkoutBlock[]): WorkoutBlock[] => [
  warmUp(15, 'Ease in. It is a long day, so start slower than you want to.'),
  rep(3, 'Valley and climb',
    go(flat, 0.66, 'Valley, zone 2', [c('focus', 0, 'The valley. Easy enough to talk. Eat and drink here, not on the climb.'), c('lesson', 240, 'On a long ride, start eating in the first hour. By the time you feel hungry it is late.', 1), c('next', -30, 'The climb starts in thirty seconds. Begin it gently.')]),
    go(climb, 0.9, 'The climb', [c('focus', 0, 'The climb: sweet spot, firm but under control.'), c('why', 120, 'You could go faster here. Holding back is what lets you climb well on the last one.', 1), c('focus', Math.round(climb * 30), 'Halfway up. Loosen your grip and keep the legs turning.')]),
    go(3, over, 'Over the top', [c('hard', 0, 'Three minutes over threshold, up and over the top.')])),
  ...end];
/** Three parts of a long day, each with more tempo than the last: zone 2, tempo, and four minutes to eat. */
const stronger = ([[48, 6], [38, 12], [28, 18]] as const).flatMap(([easy, brisk], k): WorkoutStep[] => [
  go(easy, 0.64, 'Zone 2', [c('focus', 0, ['Settle into zone 2. It should feel almost too easy.', 'Zone 2 again. Still easy enough to talk.', 'Zone 2 once more. The longest tempo comes after this.'][k]), ...(k === 0 ? [c('why', 300, 'What you save now is what you ride with in the last hour.')] : []),
    c('next', -30, ['Next: 6 minutes of tempo. Only a taste of it.', 'Next: 12 minutes of tempo. Twice as long this time.', 'Next: 18 minutes of tempo, the longest of the day.'][k])]),
  go(brisk, 0.8, 'Tempo', [c('focus', 0, ['Tempo: brisk, with breathing you control. Stop while it still feels good.', 'Tempo again, at the same effort, for twice as long.', 'Eighteen minutes at tempo. This is what you saved your legs for.'][k]), ...(k === 2 ? [c('hard', -120, 'Two minutes left. Brisk and even to the end.')] : [])]),
  easySecs(240, { label: 'Eat and drink', cues: [c('focus', 0, 'Very easy. Eat something, and drink.'), ...(k === 0 ? [c('lesson', 90, 'A little food often is easier on the stomach than a lot at once.')] : [])] })]);

export const EVENTS: Workout[] = [
  ride({ id: 'd-crit-45', name: 'Harrisonburg', subtitle: 'Criterium in 45 minutes', family: 'anaerobic', bases: POWER, tag: MIXED_TAG,
    indoorWhy: 'The pace changes every few seconds, which is too quick to follow safely on a road.',
    purpose: 'A short criterium, a race of many laps around sharp corners. Two spells of nine minutes, each minute a very hard twenty seconds out of a corner and forty at tempo, a comfortably hard effort. An all-out sprint of ten seconds finishes it.',
    physiology: 'Your ability to speed up hard every minute and settle straight back into a brisk pace.',
    why: 'The hard part of a criterium is not one effort but the number of them. The sprint comes last because that is when the race asks for it.',
    blocks: [...ready(14, 'Easy for a minute. The race starts fast.'), crit('Laps', true), rec(4, c('focus', 0, 'The pace drops for a few minutes. Drink, and breathe.'), c('lesson', 60, 'Riders who look ahead through a corner need to speed up less coming out of it.'), c('next', -30, 'The race speeds up again in thirty seconds.')), crit('Laps', false),
      rec(3, c('next', -30, 'The finish: one sprint of ten seconds. Pick your gear.')), allOut(10, 'Sprint, all out', [c('hard', 0, 'Sprint! Ten seconds to the line, as hard as you can.')]), easySecs(350, { label: 'Cool down', cues: [c('focus', 0, DONE)] })] }),
  ride({ id: 'd-cyclocross-65', name: 'Grottoes', subtitle: 'Cyclocross, 3 × 12 minutes', family: 'anaerobic', bases: POWER, tag: MIXED_TAG,
    indoorWhy: 'The pace changes every few seconds, which is too quick to follow safely on a road.',
    purpose: 'Cyclocross is a short, hard race on grass and mud, where every corner almost stops you. Three spells of twelve minutes repeat one pattern: twenty seconds very hard, forty at sweet spot, just below your threshold, and twenty very easy.',
    physiology: 'Your ability to restart hard from a slow speed again and again, with only a few seconds to breathe.',
    why: 'The seconds of easy pedaling are too short to recover in. You learn to use them anyway: breathe, loosen your grip, and look ahead.',
    blocks: [...ready(14, 'Easy for a minute. Then go to the target at once.'), cxLap('First part'), rec(5, c('why', 0, 'Five minutes easy. Speeding up again and again costs more than holding a pace. That is what tires you.'), c('next', -30, 'Second part next. Same pattern.')),
      cxLap('Second part'), rec(5, c('lesson', 60, 'Relax your hands in the easy seconds. A tight grip tires the whole upper body.'), c('next', -30, 'The last twelve minutes start soon.')), cxLap('Last part'), cool(5)] }),
  ride({ id: 'd-gravel-120', name: 'Monterey', subtitle: 'Gravel ride, 2 hours, long efforts', family: 'threshold', bases: BOTH, tag: MIXED_TAG,
    purpose: 'Two hours like a gravel event in the hills. Five times over: ten minutes at tempo, which is comfortably hard, four at threshold, about your FTP, as if up a loose climb, and six easy in zone 2. Every part is long enough to ride by heart rate.',
    physiology: 'Your ability to ride firmly for two hours, climb hard within it, and still be able to climb hard in the last twenty minutes.',
    why: 'The climbs come at the end of each tempo stretch, never after a rest. That is how they come in an event, and it teaches you not to ride the flat too hard.',
    blocks: [warmUp(15), rep(5, 'Gravel and climb',
      go(10, 0.79, 'Gravel road', [c('focus', 0, 'Tempo on a rough road: seated, hands loose, legs smooth.'), c('why', 120, 'The climb comes straight after this. Save a little for it.', 1)]),
      go(4, 1.01, 'Loose climb', [c('focus', 0, 'The climb, at threshold. Stay seated so that the back wheel grips.'), c('hard', 0, 'The last climb. Hold the same effort as on the first.', 'last')]),
      go(6, 0.64, 'Zone 2', [c('focus', 0, 'Down the other side. Easy, and take a drink.'), c('lesson', 120, 'Rough ground tires your hands and back first. Change position often.', 1), c('next', -30, 'Back to tempo in thirty seconds.', 1)])), cool(5)] }),
  ride({ id: 'd-road-race-90', name: 'Roanoke', subtitle: 'Hilly road race by heart rate or power', family: 'vo2max', bases: BOTH, tag: MIXED_TAG,
    purpose: 'A road race with one hill climbed twice. In the group you ride at tempo, a comfortably hard effort. The hill takes eight minutes at threshold, about your FTP, and three well over it near the top. An all-out sprint of twelve seconds finishes the ride.',
    physiology: 'Your ability to stay with a group on a long hill when the pace goes up near the top.',
    why: 'Races on hilly roads are often decided near the top of the last climb. Here the top is the hardest part both times, and the second time your legs are tired.',
    blocks: [...ready(14, 'Easy for a minute. The race starts at a steady pace.'), go(14, 0.8, 'In the group', [c('focus', 0, 'Tempo in the group. Stay near the front and ride smoothly.'), c('next', -30, 'The hill starts in thirty seconds.')]),
      go(8, 1.0, 'The hill', [c('focus', 0, 'The hill, at threshold. Do not answer every change of pace.')]), go(3, 1.12, 'Near the top', [c('hard', 0, 'The pace goes up. Three minutes to stay with the group.'), c('why', 45, 'This is where races split. You are practicing being there when they do.')]),
      go(8, 0.64, 'The descent', [c('focus', 0, 'The descent. Easy, and eat something now.'), c('lesson', 120, 'Riding close behind others takes much less effort than riding in the wind.')]),
      go(14, 0.8, 'In the group', [c('focus', 0, 'Together again, at tempo. Drink before the hill.'), c('next', -30, 'The hill again. This time it decides the race.')]),
      go(8, 1.0, 'The hill', [c('focus', 0, 'The same hill, on tired legs. Same effort as before.')]), go(3, 1.12, 'Near the top', [c('hard', 0, 'The top, one more time. Three minutes. Stay with the rider in front.')]),
      rec(8, c('focus', 0, 'A small group is away, and you are in it. Recover.'), c('next', -30, 'The finish: a sprint of twelve seconds.')), allOut(12, 'Sprint, all out', [c('hard', 0, 'Sprint! Twelve seconds, as hard as you can.')]), easySecs(588, { label: 'Cool down', cues: [c('focus', 0, DONE)] })] }),
  ...levels({ id: 'd-gran-fondo', name: 'Warm Springs', subtitle: 'Gran fondo pacing, three climbs', family: 'vo2max', bases: BOTH, tag: MIXED_TAG,
    physiology: 'Your pacing over several long climbs, so that the last one is as good as the first.',
    why: 'The climbs are held just under threshold because going over it early costs you later. The push over the top is where a little extra gains the most: you carry the speed down the other side.' }, [
    { blocks: fondo(18, 15, 1.075, [cool(12)]), subtitle: 'Gran fondo pacing, 2¼ hours',
      purpose: 'A long, hilly event in two and a quarter hours. Three valleys in easy zone 2 lead to three climbs of fifteen minutes at sweet spot, a firm effort just below your threshold. Three more minutes follow at the top of each, a little over threshold, when you can speak only in short phrases.' },
    { change: 'valleys of 26 minutes and climbs of 20', physiology: 'Your pacing and eating over three hours of hills, so that a climb of twenty minutes late in the day is still a good one.', subtitle: 'Gran fondo pacing, 3 hours', blocks: fondo(26, 20, 1.085, [go(10, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 toward the finish. Steady and easy.')]), cool(8)]),
      purpose: 'A long, hilly event in three hours. Three valleys in easy zone 2 lead to three climbs of twenty minutes at sweet spot, a firm effort just below your threshold. Three more minutes follow at the top of each, a little over threshold, when you can speak only in short phrases.' },
  ]),
  ride({ id: 'd-tt-wind-60', name: 'Chincoteague', subtitle: 'Time trial, into the wind and back', family: 'threshold', bases: BOTH,
    purpose: 'A time trial of thirty-six minutes on a windy road: nine minutes into the wind a little over your FTP, nine with the wind at sweet spot, a firm effort just below your threshold, and then the same again. There is no easy riding until the end.',
    physiology: 'Your pacing in a time trial: when a little more power is worth it, and how to recover without slowing down much.',
    why: 'On a windy road you spend more time going into the wind than coming back, so extra power gains more there. Riders who know this ride hardest into the wind.',
    blocks: [...ready(14, 'Easy for a minute. Then thirty-six minutes against the clock.'), rep(2, 'Out and back',
      go(9, 1.02, 'Into the wind', [c('focus', 0, 'Into the wind. Hard and steady: get low, elbows in.'), c('why', 60, 'Power gains you the most time here, where you are slowest.', 1), c('hard', -120, 'Two minutes more into the wind, and then it is behind you.', 'last')]),
      go(9, 0.9, 'With the wind', [c('focus', 0, 'The wind is behind you. A step easier, in a bigger gear.'), c('lesson', 120, 'Going a little easier when you are already fast costs very little time.', 1), c('hard', -60, 'One minute to the finish. Hold it to the line.', 'last')])), cool(10)] }),
  ride({ id: 'd-paceline-75', name: 'Cape Charles', subtitle: 'Taking turns at the front, 16 pulls', family: 'threshold', bases: POWER, tag: MIXED_TAG,
    purpose: 'Riding in a small group in which everyone takes turns at the front. For one minute you ride at the front, at threshold, about your FTP. For two you sit behind at tempo, a comfortably hard effort. There are two spells of eight turns.',
    physiology: 'Your ability to take a turn at the front of a fast group and recover behind it before the next.',
    why: 'The turns are short and the time behind is not easy, so they add up. The aim is sixteen turns that are all the same, not a few hard ones.',
    blocks: [...ready(14, 'Easy for a minute. Then you join the group.'), rep(8, 'Turns',
      go(1, 1.03, 'At the front', [c('focus', 0, 'Your turn at the front. Hold the speed of the group; do not speed up.'), c('why', 20, 'A smooth turn is easier on you and on everyone behind you.', 2)]),
      go(2, 0.8, 'Behind', [c('focus', 0, 'Behind the others. Ease to tempo and stay close.')])),
      rec(5, c('focus', 0, 'The group eases off for five minutes. Pedal easily, and drink.'), c('lesson', 60, 'Riding behind another rider can save a quarter of your effort or more.'), c('next', -30, 'Eight more turns, just like the first eight.')),
      rep(8, 'Turns', go(1, 1.03, 'At the front', [c('focus', 0, 'At the front. Smooth and even.'), c('hard', 0, 'Your last turn. As smooth as the first.', 'last')]), go(2, 0.8, 'Behind', [c('focus', 0, 'Behind. Breathe, and stay close.')])), cool(8)] }),
  ride({ id: 'd-century', name: 'Dragon Run', subtitle: 'Century simulation, stronger at the end', family: 'tempo', bases: BOTH, tag: MIXED_TAG,
    purpose: 'Practice for a hundred-mile ride, in three hours. The ride gets harder as it goes: six minutes at tempo, a comfortably hard effort, then twelve, and near the end eighteen, with long stretches of easy zone 2 before each. Four very easy minutes follow each one, to eat and drink.',
    physiology: 'The habits a hundred-mile ride needs: a gentle start, regular food and drink, and enough left to ride the last hour well.',
    why: 'It is easy to start a long event too fast and pay for it in the last hour. Here the brisk parts grow from six minutes to eighteen, so you find out what holding back early is worth.',
    blocks: [warmUp(12, 'Ease in. The first hour of a long ride should feel too easy.'), ...stronger, cool(6)] }),
];

// ── Climbs ────────────────────────────────────────────────────────────────────────────────────────

export const CLIMBS: Workout[] = [
  ride({ id: 'd-sit-stand-60', name: 'Fancy Gap', subtitle: 'One 36-minute climb, sit and stand', family: 'sweetspot', bases: BOTH, skills: ['standing'],
    purpose: 'One climb of thirty-six minutes at sweet spot, a firm effort just below your threshold. You ride five minutes seated and then one standing, six times. The effort does not change when you stand. That is harder than it sounds.',
    physiology: 'Your ability to stand up on a long climb to rest your legs and back without your effort jumping up.',
    why: 'Standing every few minutes gives the muscles you sit on a rest. Riders tend to push too hard when they stand, so practice doing it at the same effort.',
    blocks: [warmUp(12), rep(6, 'Sit and stand', go(5, 0.9, 'Seated', [c('focus', 0, 'Seated, about 80 rpm. Firm and even.'), c('why', 60, 'A long climb is easier when you can change position without changing effort.', 1), c('lesson', 120, 'Most of a long climb is ridden best sitting down. Standing is a short change.', 3), c('next', -20, 'Shift up one gear, then stand.')], 80),
      go(1, 0.9, 'Standing', [c('focus', 0, 'Standing, about 65 rpm. Let the bike move, and keep the effort where it was.'), c('hard', 0, 'The last time out of the saddle. Same effort, all the way to the top.', 'last')], 65)), cool(12)] }),
  ride({ id: 'd-short-hills-90', name: 'Crozet', subtitle: 'Eight short hills in an easy 90 min', family: 'anaerobic', bases: POWER,
    purpose: 'Ninety minutes on a rolling road. Eight times you ride a short, steep hill, one minute well above threshold, and then seven easy minutes in zone 2 on the way to the next. The hills are hard. The road between them is not.',
    physiology: 'Your ability to get over a short, steep hill hard and settle straight back into an easy pace.',
    why: 'You recover from each hill while riding on in zone 2, not by stopping. That way the ride builds endurance as well as strength on short hills.',
    blocks: [...ready(14, 'Easy for a minute. The first hill comes soon.'), rep(8, 'Hill and road', go(1, 1.26, 'Short hill', [c('hard', 0, 'A short, steep hill. One hard minute, over the top and a little beyond.'), c('why', 20, 'Rolling roads ask for this effort again and again.', 1)]),
      go(7, 0.67, 'Zone 2', [c('focus', 0, 'Zone 2 again. It will take a minute or two to feel easy.'), c('lesson', 180, 'Keep pushing gently on the way down a hill. Your legs recover better than when they stop.', 2), c('next', -30, 'The next hill is in sight. Pick your gear.'), c('focus', -30, 'That was the last hill. An easy ride home from here.', 'last')])), cool(12)] }),
  ride({ id: 'd-big-gear-ramps', name: 'Peters Mountain', subtitle: 'Threshold ramps 6 × 3 at 60 rpm', family: 'threshold', bases: BOTH, skills: ['low-cadence'],
    purpose: 'Six short ramps of three minutes at threshold, about your FTP, seated in a big gear at about 60 rpm. You push hard on every turn of the pedals. Three minutes of quick, light pedaling follow each one. If your knees ache, use an easier gear.',
    physiology: 'The strength to stay seated on a steep hill when you have run out of easier gears.',
    why: 'The slow cadence puts the work on your legs more than on your breathing. The quick pedaling after each ramp loosens them before the next.',
    blocks: [...ready(14, 'Easy for a minute. Then the first ramp, in a big gear.'), rep(6, 'Ramps', go(3, 0.99, 'Ramp, big gear', [c('focus', 0, 'Big gear, about 60 rpm. Seated, hands light, hips still.'), c('why', 40, 'On a steep hill your legs turn slowly whether you like it or not. This is practice for it.', 1), c('hard', 0, 'The last ramp. Push all the way round, to the end.', 'last')], 60),
      st(3, 0.5, { label: 'Recover, quick legs', cadence: 95, cues: [c('focus', 0, 'Very easy, about 95 rpm. Let the legs loosen.'), c('lesson', 60, 'Push over the top of the stroke as well as down. It smooths a slow cadence.', 2)] })), cool(5)] }),
];

// ── Hard riding late in a long ride ───────────────────────────────────────────────────────────────

export const LATE: Workout[] = [
  ride({ id: 'd-bookends-150', name: 'Piankatank', subtitle: 'The same 12 minutes, early and late', family: 'threshold', bases: BOTH,
    purpose: 'Twelve minutes at threshold, about your FTP, near the start of the ride and the same twelve near the end, with more than an hour and a half of easy zone 2 between. Compare the two: your heart rate, your breathing, and how hard the second one feels.',
    physiology: 'Your ability to ride as hard after two hours as you can at the start. The sign of it is a second effort that feels much like the first.',
    why: 'The first effort shows what you can do fresh. The second asks for the same effort when you are tired, so the ride tells you how much two hours of riding takes out of you.',
    blocks: [...ready(14, 'Easy for a minute. The first of the two efforts is next.'), go(12, 0.98, 'Threshold, early', [c('focus', 0, 'Twelve minutes at threshold, fresh. Remember how this feels.'), c('focus', -60, 'Last minute. Notice your breathing and your heart rate now.')]), rec(4),
      ...waves(96, 0.657, [c('why', 1260, 'The easy hours are part of the test. Eat and drink as you would on a long ride.'), c('lesson', 3000, 'Riders of equal strength when fresh can be far apart after two hours.'), c('next', 5700, 'The second effort is close. Same effort as the first.')]),
      go(12, 0.98, 'Threshold, late', [c('focus', 0, 'The same twelve minutes. Start at the same effort, not harder.'), c('hard', -120, 'Two minutes left. This is the part you came for.')]), cool(12)] }),
  ride({ id: 'd-late-sprints-180', name: 'Bullpasture', subtitle: 'Three hours, 8 sprints near the end', family: 'anaerobic', bases: BOTH,
    purpose: 'More than two hours of easy riding in zone 2, then eight all-out sprints of ten seconds, one every four minutes. The sprints are short and the rests are long. What makes them hard is how long you have been riding.',
    physiology: 'Your sprint at the end of a long ride, when your legs are tired.',
    why: 'Sprints are usually done on fresh legs, to make them faster. Here they come last on purpose, so that you learn to sprint when you are tired.',
    blocks: [warmUp(12, 'Ease in. Three hours today, and nothing hard for the first two.'), ...waves(128, 0.657, [c('focus', 1560, 'Eat something now, and keep doing it every half hour.'), c('lesson', 4200, 'How fast you can sprint late in a ride depends on how easily you rode before it.'), c('next', 7620, 'Eight sprints next. Shift down a gear and roll into the first.')]),
      rep(8, 'Late sprints', ...sprint(10, 4, [c('hard', 0, 'Sprint! Ten seconds, all out, on tired legs.')], [c('focus', 0, 'Easy. Let your legs recover completely.'), c('why', 60, 'Most finishes come after hours of riding. This is what they feel like.', 1)])), cool(8)] }),
  ride({ id: 'd-long-thirties-180', name: 'Nansemond', subtitle: 'Three hours with 30-second efforts', family: 'anaerobic', bases: POWER,
    purpose: 'Three hours of mostly easy riding in zone 2. Three times, about forty-five minutes apart, you ride three efforts of thirty seconds far above your threshold, with three and a half easy minutes after each. In all, only four and a half minutes are hard.',
    physiology: 'Your endurance, and the power of your short, hard efforts, which can fade when all your riding is easy.',
    why: 'The hard efforts are few and well apart, so the ride stays a long, easy one. They come in the first, second and third hours, so you feel how tiredness changes them.',
    blocks: [...ready(14, 'Easy for a minute, then into zone 2.'), rep(3, 'Easy, then hard',
      go(35, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2. Easy enough to talk, for thirty-five minutes.'), c('why', 300, 'Long rides build endurance. A few hard efforts keep your legs used to pushing hard.', 1), c('lesson', 900, 'Drink before you are thirsty, and eat before you are hungry.', 2), c('next', -30, 'Three short, hard efforts next.')]),
      ...[0, 1, 2].flatMap((k): WorkoutStep[] => [secs(30, 1.5, { label: 'Hard thirty seconds', cues: [c('hard', 0, ['Thirty seconds, very hard. Quick to the target, then hold it.', 'The second one. Same power, smooth legs.', 'The last of the three. Hold it to the end.'][k])] }), easySecs(210, { label: 'Easy', cues: [c('focus', 0, 'Easy. Let your breathing come right down.')] })])),
      go(17, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 for the way home. Steady and easy.')]), cool(8)] }),
  ride({ id: 'd-hourly-vo2-210', name: 'Russell Fork', subtitle: '3½ hours, a hard hill every 45 min', family: 'vo2max', bases: BOTH,
    purpose: 'Three and a half hours of mostly easy zone 2 riding with four hard hills. Each hill is five minutes over threshold, when you can say only a word or two, and they come about forty-five minutes apart. All four ask for the same effort.',
    physiology: 'Your ability to climb hard again and again through a long day, with long, easy stretches between the hills.',
    why: 'The hills are spread through the ride, not gathered at one end. The first is ridden fresh and the last after more than three hours, so you see how well your power lasts.',
    blocks: [...ready(14, 'Easy for a minute, then into zone 2.'), rep(4, 'Road and hill',
      go(37, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 toward the next hill. Easy enough to talk.'), c('focus', 900, 'Eat something small, and drink.'), c('lesson', 1500, 'On a long day, the easy parts decide how good the hard parts are.', 2), c('next', -30, 'The hill is next. Five minutes, over threshold.')]),
      go(5, 1.08, 'Hard hill', [c('focus', 0, 'Five hard minutes. Start at a pace you can keep to the top.'), c('why', 60, 'Remember this effort. You will ride it three more times today.', 1), c('hard', -90, 'The last hill, after three hours. Ninety seconds to the top.', 'last')]),
      rec(4)), cool(12)] }),
  ride({ id: 'd-late-climbs-120', name: 'Big Otter', subtitle: 'Three steepening climbs after an hour', family: 'vo2max', bases: BOTH,
    purpose: 'More than an hour of easy riding in zone 2, then three climbs of eight minutes: five at threshold, about your FTP, and three a little over it, when you can speak only in short phrases. The climbs are hard because of when they come.',
    physiology: 'Your ability to finish strongly on hilly roads after riding for more than an hour.',
    why: 'The easy riding comes first so that you start the climbs already a little tired. Each one ends with its hardest part, as the last climb of an event often does.',
    blocks: [warmUp(12), ...waves(68, 0.657, [c('focus', 1560, 'Eat and drink now, while it is easy.'), c('lesson', 2760, 'Strength late in a ride is trained by riding hard late in a ride.'), c('next', 4020, 'The climbs are next. Start the first at threshold.')]),
      rep(3, 'Late climb', go(5, 0.95, 'The climb', [c('focus', 0, 'The climb, at threshold. Settle in; the hard part is at the top.'), c('why', 60, 'You have been riding for more than an hour. Climbing well now is what this trains.', 1)]),
        go(3, 1.07, 'The steep top', [c('hard', 0, 'The steep top. Three minutes over threshold.')]), rec(4, c('focus', 0, 'Down the other side. Easy.'))), cool(4)] }),
];

// ── Easy rides with something to do ───────────────────────────────────────────────────────────────

const z = (minutes: number, cadence: number, label: string, cues: Cue[], middle = 0.66): WorkoutStep => go(minutes, middle, label, cues, cadence);

export const EASY: Workout[] = [
  ride({ id: 'd-z2-valleys-90', name: 'Scottsville', subtitle: 'Endurance 90, valleys and gentle hills', family: 'endurance', bases: BOTH,
    purpose: 'Ninety easy minutes shaped like a road through gentle hills. Six times, you ride eight minutes along a valley and then four up a rise in a bigger gear. On the trainer the rises are firmer, up to the edge of tempo. On the road only the gear changes. You can talk throughout.',
    physiology: 'Your endurance, and the habit of letting a hill change your gear instead of your breathing.',
    why: 'The rises are short and gentle, so the ride stays easy from beginning to end. The changes give you something to do every few minutes.',
    blocks: [warmUp(10), rep(6, 'Valley and rise', z(8, 90, 'Valley', [c('focus', 0, 'The valley. Light gear, about 90 rpm, easy breathing.'), c('lesson', 240, 'Most riders go too hard uphill on easy days. Shift early and let the speed drop.', 2)], 0.61), z(4, 78, 'Gentle rise', [c('focus', 0, 'A gentle rise in a bigger gear, about 78 rpm. You can still talk.')], 0.735)), cool(8)],
    road: [warmOnRoad(10, { cues: [c('focus', 0, EASE)] }), rep(6, 'Valley and rise', onRoad(8, 0.66, { label: 'Valley', cadence: 90, cues: [c('focus', 0, 'The valley. Light gear, about 90 rpm, easy breathing.'), c('lesson', 240, 'Most riders go too hard uphill on easy days. Shift early and let the speed drop.', 2)] }), onRoad(4, 0.66, { label: 'Gentle rise', cadence: 78, cues: [c('focus', 0, 'A gentle rise in a bigger gear, about 78 rpm. You can still talk.')] })), cool(8)] }),
  ride({ id: 'd-z2-sprinkles', name: 'Lynnhaven', subtitle: 'Easy 3 hours, sprints closer together', family: 'endurance', bases: BOTH,
    purpose: 'Three easy hours in zone 2 with six all-out sprints of ten seconds that come closer and closer together. Forty minutes of easy riding lead to the first, and only ten to the last. Almost four very easy minutes follow each, so you should finish no more tired than after any easy ride of this length.',
    physiology: 'Your endurance on a long, easy ride, and your ability to sprint again as the hours add up and the rests grow shorter.',
    why: 'In a race or a fast group ride, the hard moments often come closer together as the finish gets nearer. Here the sprints do the same, while the riding between them stays easy.',
    blocks: [warmUp(12, 'Ease in. An easy day, with six very short sprints.', 90), ...[40, 32, 25, 18, 13, 10].flatMap((min, k): WorkoutStep[] => [
      z(min, 88, 'Zone 2', [c('focus', 0, ['Zone 2 at about 88 rpm. The first sprint is forty minutes away.', 'Zone 2 again. Thirty-two minutes this time.', 'Twenty-five minutes now. Easy enough to talk in full sentences.', 'Eighteen minutes. The sprints are coming closer together.', 'Thirteen minutes. Drink, and keep it easy.', 'Only ten minutes, and then the last sprint.'][k]),
        ...(k === 0 ? [c('focus', 1200, 'Eat something, and drink. Do it again every half hour.')] : k === 1 ? [c('focus', 960, 'Halfway to the next sprint. Drop your shoulders, and drink.')] : k === 2 ? [c('lesson', 300, 'Short sprints on an easy ride tire you very little, because you rest fully after each.')] : []),
        c('next', -30, 'A sprint in thirty seconds, from a rolling start. It is a very short one.')]),
      ...sprint(10, 4, [c('hard', 0, k === 5 ? 'Sprint! The last one, after almost three hours. As fast as you can.' : 'Sprint! Ten seconds, as fast as your legs will go.')], [c('focus', 0, 'Very easy again. Let your legs recover completely.'), ...(k === 0 ? [c('why', 60, 'A few very short sprints keep your legs used to turning fast.')] : [])])]), cool(6)] }),
  ride({ id: 'd-z2-four-parts-150', name: 'Poquoson', subtitle: 'Endurance 2:30 in four parts', family: 'endurance', bases: BOTH, skills: ['standing'],
    purpose: 'Two and a half easy hours in four parts, all in zone 2. First a bigger gear, then quick legs, then a minute out of the saddle in every five, and last a long, steady stretch. The effort is the same in all four, and always easy enough to talk.',
    physiology: 'Your endurance, and a body that is comfortable on the bike for hours because it changes how it sits and pedals.',
    why: 'A new task every half hour makes a long, easy ride go by more quickly. The steady stretch comes last, when staying even takes the most attention.',
    blocks: [warmUp(12), rep(4, 'Bigger gear', z(6, 75, 'Zone 2, bigger gear', [c('focus', 0, 'Part one: a bigger gear, about 75 rpm, at an easy effort.', 1), c('focus', 0, 'The bigger gear again, about 75 rpm. Push gently all the way round.', 2)]), z(2, 90, 'Zone 2', [c('focus', 0, 'Two minutes at about 90 rpm to loosen your legs.')])),
      rep(4, 'Quick legs', z(6, 100, 'Zone 2, quick legs', [c('focus', 0, 'Part two: quick legs, about 100 rpm, in a light gear.', 1), c('focus', 0, 'Quick legs again. Keep your hips still.', 2)]), z(2, 80, 'Zone 2', [c('focus', 0, 'Two minutes at about 80 rpm. Drink, and eat something small.')])),
      rep(6, 'Out of the saddle', z(4, 90, 'Zone 2, seated', [c('focus', 0, 'Part three: four minutes seated, then one standing.', 1), c('lesson', 60, 'Standing for a minute now and then helps your back and hands on a long ride.', 2)]), z(1, 68, 'Zone 2, standing', [c('focus', 0, 'Up a gear, then stand. The effort stays easy.')])),
      z(38, 90, 'Zone 2, steady', [c('focus', 0, 'Part four: steady at about 90 rpm, all the way home.'), c('focus', 900, 'Drop your shoulders. Is your grip loose?'), c('focus', 1800, 'Eight minutes more. As even as the first ones.')]), cool(6)] }),
  ride({ id: 'd-z2-four-hours', name: 'Northern Neck', subtitle: 'Endurance 4 hours, a new task each part', family: 'endurance', bases: BOTH, skills: ['leg-speed', 'standing'],
    purpose: 'Four easy hours in zone 2, in parts. The first is steady. The second has short spells of quick pedaling, the third a minute out of the saddle in every six, and the fourth has four all-out sprints of eight seconds. A steady ride home follows. Eat and drink all day.',
    physiology: 'Endurance for very long rides, and the patience to keep a whole day easy.',
    why: 'The first hour is plain so that you settle into an easy pace. The sprints come after two and a half hours, when a change is welcome, and they are too short to make the ride hard.',
    blocks: [warmUp(15, 'Ease in. Four hours is a long time; there is no hurry.'), z(45, 90, 'Zone 2', [c('focus', 0, 'The first hour: steady, about 90 rpm, easy enough to talk.'), c('focus', 1200, 'Start eating now, before you feel you need to.'), c('lesson', 2100, 'On a ride this long, food and drink matter as much as fitness.')]),
      rep(4, 'Second hour', z(8, 80, 'Zone 2', [c('focus', 0, 'The second hour: eight minutes at about 80 rpm, then three quick ones.', 1), c('focus', 0, 'Back to about 80 rpm. Take a drink.', 2)]), z(3, 100, 'Zone 2, quick pedaling', [c('focus', 0, 'Quick pedaling, about 100 rpm. The effort does not go up.')])),
      rep(8, 'Third hour', z(5, 90, 'Zone 2, seated', [c('focus', 0, 'The third part: five minutes seated, then one standing.', 1), c('focus', 0, 'Eat something. More than half the ride is done.', 5)]), z(1, 68, 'Zone 2, standing', [c('focus', 0, 'Stand for a minute, one gear harder. Stretch your back.')])),
      rep(4, 'Fourth hour', z(9, 90, 'Zone 2', [c('focus', 0, 'The fourth part. Steady at about 90 rpm, with a sprint every thirteen minutes.', 1), c('next', -30, 'A sprint next: eight seconds, from a rolling start.')]),
        ...sprint(8, 4, [c('hard', 0, 'Sprint! Eight seconds, and then easy again.')], [c('focus', 0, 'Very easy. Let your legs recover completely.'), c('why', 60, 'A few seconds of speed is a welcome change this late, and tires you very little.', 1)])),
      z(28, 90, 'Zone 2', [c('focus', 0, 'The way home. Even and easy to the end.'), c('focus', 1080, 'Ten minutes more like this, and then the cool-down. Stay gentle.')]), cool(8)] }),
  ride({ id: 'd-rec-20', name: 'Urbanna', subtitle: 'Recovery 20, spin and stretch', family: 'recovery', bases: BOTH,
    purpose: 'Twenty very easy minutes for a day when you want to move but not train. Three times, you pedal lightly for four minutes and then stand for one, in a bigger gear, to stretch your back and legs.',
    physiology: 'Nothing new, and that is the purpose: it loosens stiff legs and a stiff back, and leaves you no more tired.',
    blocks: [rep(3, 'Spin and stretch', st(4, 0.5, { label: 'Easy spin', cadence: 92, cues: [c('focus', 0, 'Pedal lightly, about 92 rpm. Almost no pressure.'), c('lesson', 90, 'Gentle movement can make tired legs feel better sooner than sitting still.', 2)] }), st(1, 0.5, { label: 'Stand and stretch', cadence: 65, cues: [c('focus', 0, 'Shift up two gears and stand. Straighten your back and drop your heels.')] })), cool(5, 'Sit down, and pedal lightly until the end. You are done.')] }),
];

// ── Skills ────────────────────────────────────────────────────────────────────────────────────────

const QUARTERS: Array<[string, string]> = [
  ['the top', 'Push your foot forward over the top, as if sliding it into a shoe.'],
  ['the way down', 'Push straight down from the front, evenly, without stamping.'],
  ['the bottom', 'Pull your foot back along the bottom, as if scraping mud off your shoe.'],
  ['the way up', 'Lift your foot on the way up, so that the other leg does not have to.'],
  ['the whole circle', 'Put it all together: over the top, down, back and up.'],
];
const quarters = (rounds: 4 | 5, slow: number, normal: number, light: number, end: number): WorkoutBlock[] => [
  warmUp(8, 'Ease in. Light gear, and notice how each foot moves.', 90),
  rep(rounds, 'Around the circle',
    z(slow, 60, 'Slow, one part of the circle', QUARTERS.slice(0, rounds).map(([, how], i) => c('focus', 0, how, i + 1)).concat([c('why', 40, 'At 60 rpm you have time to feel one part of the circle.', 1)])),
    z(normal, 85, 'The whole circle', [c('focus', 0, 'Normal cadence, about 85 rpm. Keep the part you just practiced.')]),
    st(light, 0.5, { label: 'Easy, quick and smooth', cadence: 100, cues: [c('focus', 0, 'Very light, about 100 rpm. No bouncing.'), c('lesson', 30, 'If you can hear your chain get louder and quieter, your push is uneven.', 2)] })),
  cool(end)];

export const SKILLS: Workout[] = [
  ride({ id: 'd-leg-speed-30', name: 'Wachapreague', subtitle: 'Leg speed in half an hour', family: 'endurance', bases: BOTH, skills: ['leg-speed', 'smooth'],
    indoorWhy: 'Holding 120 rpm at light resistance needs the steady surface of a trainer.',
    purpose: 'Half an hour of practice at pedaling fast. Three times over, the fast spells get quicker and shorter: a minute at about 100 rpm, forty-five seconds at 110 and thirty at 120, with slow, light pedaling after each. The resistance stays very light.',
    physiology: 'How fast you can pedal before you start to bounce. It does little for your fitness, and is not meant to.',
    why: 'As the speed goes up, the time comes down, so you can stay smooth at every step. The rests get longer as well.',
    blocks: [warmUp(7, 'Ease in. Light gear, smooth circles.', 88), rep(3, 'Quicker and shorter', ...([[60, 100, 60], [45, 110, 75], [30, 120, 90]] as const).flatMap(([on, rpm, off], i): WorkoutStep[] => [
      easySecs(on, { label: `Cadence ${rpm}`, cadence: rpm, cues: [c('focus', 0, ['About 100 rpm for a minute. Quick legs, still hips.', 'Up to about 110. Same light gear.', 'About 120 rpm for thirty seconds. If you bounce, slow down by five.'][i]), ...(i === 2 ? [c('hard', 0, 'The last one, about 120 rpm. Fast, light and quiet.', 'last')] : [])] }),
      easySecs(off, { label: 'Easy, slow legs', cadence: 80, cues: [i === 0 ? c('why', 0, 'Slow and light. The contrast helps you feel what fast is.', 1) : i === 1 ? c('lesson', 15, 'Fast pedaling takes coordination more than strength, so do it while you can concentrate.', 2) : c('focus', 0, 'Slow and light. Shake out your hands.')] })])), cool(5)] }),
  ...levels({ id: 'd-smooth', name: 'Kiptopeke', subtitle: 'Smooth pedaling, a quarter at a time', family: 'endurance', bases: BOTH, skills: ['smooth'],
    physiology: 'A rounder pedal stroke, with less of a gap in your push at the top and bottom. The sign of it is a quieter bike at a quick cadence.',
    why: 'You practice each part slowly, then use it at a normal cadence, then test it at a quick one. If it is still smooth at 100 rpm, the practice is working.' }, [
    { blocks: quarters(4, 2, 3, 2, 9),
      purpose: 'Easy riding that teaches you to pedal in circles. In each of four rounds you think about one part of the stroke: two minutes at about 60 rpm to feel it, three at about 85 to use it, and two very light at 100 to see whether it holds.' },
    { change: 'longer rounds, and a fifth for the whole circle', physiology: 'A rounder pedal stroke that you can keep up for longer, and as a whole instead of one part at a time.', blocks: quarters(5, 3, 4, 2, 7),
      purpose: 'An easy hour that teaches you to pedal in circles. In each of four rounds you think about one part of the stroke, and in the fifth about all of it: three minutes at about 60 rpm, four at about 85, and two very light at 100.' },
  ]),
  ride({ id: 'd-single-leg-40', name: 'False Cape', subtitle: 'One-leg ladder, 20 to 60 seconds', family: 'endurance', bases: BOTH, skills: ['single-leg', 'smooth'],
    indoorWhy: 'Pedaling with one leg is not safe on the road.',
    purpose: 'Pedaling with one leg at a time against light resistance. On a trainer, choose Resistance or Free ride and keep it light. The spells go up from twenty seconds a leg to sixty and come back down, with a minute on both legs after each pair. Ten easy minutes in zone 2 finish the ride.',
    physiology: 'An even push from both legs. The sign of it is that your weaker leg stops clunking over the top of the stroke.',
    why: 'The spells grow slowly so that you can keep each one smooth. If a longer one turns jerky, stop early and use both legs.',
    blocks: [warmUp(8, 'Ease in. Check that both shoes are clipped in well.', 90), ...[20, 30, 40, 50, 60, 40, 20].flatMap((s, k): WorkoutStep[] => [
      easySecs(s, { label: 'Left leg only', cadence: 80, cues: [k === 0 ? c('focus', 0, 'Left leg only. Rest the other foot well clear of the crank.') : k === 4 ? c('hard', 0, 'Left leg for a full minute, the longest. Keep it round.') : c('focus', 0, `Left leg, ${s} seconds. Pull through the bottom.`)] }),
      easySecs(s, { label: 'Right leg only', cadence: 80, cues: [k === 0 ? c('focus', 0, 'Right leg. Which of the two is smoother?') : k === 4 ? c('hard', 0, 'Right leg for a full minute. Stop early if it turns jerky.') : c('focus', 0, 'Right leg. Lift the foot over the top.')] }),
      easySecs(60, { label: 'Both legs', cadence: 95, cues: [k === 0 ? c('why', 0, 'Both legs. One leg alone shows you where your push stops; two legs hide it.') : k === 3 ? c('lesson', 10, 'Most riders have one smoother leg. Practice helps the other catch up.') : k === 6 ? c('next', 10, 'Zone 2 next. Keep the smoothness you found.') : c('focus', 0, 'Both legs. Keep that roundness.')] })]),
      z(10, 90, 'Zone 2', [c('focus', 0, 'Zone 2 on both legs, about 90 rpm. Easy enough to talk.')]), easySecs(380, { label: 'Cool down', cues: [c('focus', 0, DONE)] })] }),
  ride({ id: 'd-standing-50', name: 'Meadows of Dan', subtitle: 'Learning to stand, 1 and 2 minutes', family: 'endurance', bases: BOTH, skills: ['standing'],
    purpose: 'Fifty easy minutes, in zone 2, of moving in and out of the saddle. Four times over, you stand for one minute and later for two, in a bigger gear at about 65 rpm, and sit at about 85 between. The effort stays easy whether you sit or stand.',
    physiology: 'Your balance and rhythm out of the saddle, so that standing on a real hill feels natural and costs you less.',
    why: 'Standing is easiest to learn at an easy effort, with time to notice what your body does. The longer spell comes second, once you have found the rhythm.',
    blocks: [warmUp(8), rep(4, 'Sit and stand', z(1, 65, 'Standing', [c('focus', 0, 'Up a gear and stand. Hips over the pedals, hands light.'), c('why', 20, 'Learn it here, where it is easy, and it will be there on a hill.', 1)], 0.67),
      z(2, 85, 'Seated', [c('focus', 0, 'Sit down gently. Do not let the pedals stop.')], 0.67),
      z(2, 65, 'Standing, longer', [c('focus', 0, 'Two minutes standing. Let the bike rock a little from side to side.'), c('hard', -30, 'Thirty seconds more. Relax your arms.', 'last')], 0.67),
      z(4, 85, 'Seated', [c('focus', 0, 'Seated, about 85 rpm. Easy enough to talk.'), c('lesson', 60, 'When you stand, the bike slows for a moment. One gear harder helps keep the pace.', 1), ...[1, 2, 3].map((r) => c('next', -20, 'Standing again next. Shift first, then rise.', r))], 0.67)), cool(6)] }),
  ride({ id: 'd-feel-55', name: 'Lake Moomaw', subtitle: 'Four efforts by feel, up and back down', family: 'threshold', bases: BOTH,
    purpose: 'Learn what four efforts feel like: zone 2, which is easy, tempo, comfortably hard, sweet spot, just below your threshold, and threshold, about your FTP. You ride them from the easiest to the hardest, rest, and then ride them in the opposite order. At each one, say a sentence aloud and notice your breathing.',
    physiology: 'Your sense of effort: telling zone 2, tempo, sweet spot and threshold apart by your breathing and your legs alone.',
    why: 'You meet each effort from below and then from above, because what you rode just before changes how it feels. Knowing that helps you judge a hill or a headwind without looking at a screen.',
    blocks: [warmUp(8), go(4, 0.65, 'Zone 2', [c('focus', 0, 'Zone 2. Say a full sentence aloud. It should be easy.'), c('why', 60, 'If you know an effort by feel, you can find it on any road.')]),
      go(6, 0.8, 'Tempo', [c('focus', 0, 'Tempo. Give it two minutes, then say a sentence. Do you need a breath halfway?'), c('focus', 180, 'Notice your breathing here: deeper, but under control.')]),
      go(5, 0.91, 'Sweet spot', [c('focus', 0, 'Sweet spot. Firmer again. Short sentences only.'), c('focus', 150, 'Where do you feel it more, in your legs or in your breathing?')]),
      go(4, 1.01, 'Threshold', [c('focus', 0, 'Threshold, the hardest of the four. Short phrases, and steady breathing.'), c('focus', -60, 'Remember how this last minute feels. You will ride it again soon.')]),
      rec(4, c('focus', 0, 'Easy. The same four efforts come back, the hardest first.'), c('lesson', 60, 'Your breathing takes a minute or two to catch up with a change of effort. Judge it after that.'), c('next', -30, 'Next: threshold again, then a step down at a time.')),
      go(4, 1.01, 'Threshold', [c('focus', 0, 'Threshold. Look away from the screen and listen to your breathing.'), c('hard', -60, 'Last minute of the hardest one. Is it as you remember it?')]),
      go(5, 0.91, 'Sweet spot', [c('focus', 0, 'Down to sweet spot. Does it feel easier than on the way up?'), c('why', 120, 'The effort is the same as before. What you rode just before it changes how it feels.')]),
      go(6, 0.8, 'Tempo', [c('focus', 0, 'Down to tempo. Listen for your breathing to settle.'), c('focus', 180, 'Say a sentence. Is it easier than it was the first time?')]),
      go(4, 0.65, 'Zone 2', [c('focus', 0, 'Zone 2. How long is it before a full sentence is easy again?')]), cool(5)] }),
  ride({ id: 'd-sprint-starts-65', name: 'Bristol', subtitle: 'Easy ride with six sprint starts', family: 'endurance', bases: BOTH, skills: ['sprint-starts'],
    purpose: 'An easy ride with six all-out sprints of six seconds in the middle, each begun from almost a standstill. You try two seated, two standing, and two that begin seated and rise. Almost four easy minutes follow each, and the rest is zone 2.',
    physiology: 'The first few pedal strokes of a sprint: which gear to start in, when to stand, and how to push before the bike is moving.',
    why: 'The sprints are too short to tire you, so you can think about how you start. Each way of starting is done twice, so the second can be better than the first.',
    blocks: [warmUp(8), go(13, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2, easy enough to talk.'), c('why', 120, 'A sprint is often decided in its first few strokes. That is all you practice today.'), c('next', -30, 'Sprint starts next. Slow right down, in a middle gear.')]),
      rep(6, 'Sprint starts', ...sprint(6, 4, [c('hard', 0, 'Seated! Push hard from almost a stop.', 1), c('hard', 0, 'Seated again! Harder on the first stroke.', 2), c('hard', 0, 'Standing! Drive down with your whole weight.', 3), c('hard', 0, 'Standing again! Pull up on the bars.', 4), c('hard', 0, 'Start seated, then stand after three strokes!', 5), c('hard', 0, 'The last one! Seated, then up.', 6)],
        [c('focus', 0, 'Easy. Which gear felt right?'), c('lesson', 60, 'Too big a gear and you stall. Too small and your legs spin with nothing to push.', 2), c('next', -30, 'The next two are standing.', 2), c('next', -30, 'The last two start seated, then rise.', 4)])),
      go(14, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 again. Smooth and easy after the sprints.')]), cool(6)] }),
  ...levels({ id: 'd-breathing', name: 'Tangier', subtitle: 'Breathing in time with your pedaling', family: 'endurance', bases: BOTH, skills: ['breathing'],
    physiology: 'Calm, deep breathing that you can call on when a ride gets hard. It does little for your fitness, and is not meant to.',
    why: 'The count is easiest to learn when the riding is easy. Between the counted spells you pedal faster and breathe as you like, so you can feel the difference.' }, [
    { subtitle: 'Breathing to a count, 30 minutes', purpose: 'Half an hour of very light pedaling in which you breathe in time with your legs: out for three full turns of the pedals and in for two. After each counted spell, you pedal faster and breathe as you like.',
      blocks: [warmUp(6), rep(4, 'Counted breathing', st(3, 0.5, { label: 'Breathing to a count', cadence: 80, cues: [c('focus', 0, 'Out for three full turns of the pedals, in for two, at about 80 rpm. Let your belly move.'), c('why', 60, 'A long breath out makes the next breath in deeper without any effort.', 1)] }), st(2, 0.5, { label: 'Easy, breathe freely', cadence: 95, cues: [c('focus', 0, 'About 95 rpm. Forget the count and breathe as you like.'), c('lesson', 30, 'Fast, shallow breathing moves less fresh air than slow, deep breathing.', 2), c('next', -20, 'The count again next, at a slower cadence.', 1)] })), cool(4)] },
    { change: '45 minutes, with the counted spells in zone 2', physiology: 'Calm, deep breathing that you can keep up while you ride in zone 2, and not only when you pedal lightly.', subtitle: 'Breathing to a count, 45 minutes', purpose: 'Forty-five minutes in which you breathe in time with your legs while riding in zone 2: out for three full turns of the pedals and in for two. After each counted spell, you pedal faster at a lighter effort and breathe as you like.',
      blocks: [warmUp(8), rep(5, 'Counted breathing', z(4, 80, 'Breathing to a count', [c('focus', 0, 'Zone 2 at about 80 rpm. Out for three full turns of the pedals, in for two.'), c('why', 60, 'If you lose the count, start again. Noticing is part of the practice.', 1), c('hard', 0, 'The last counted spell. Keep it calm to the end.', 'last')]), st(2, 0.5, { label: 'Easy, breathe freely', cadence: 95, cues: [c('focus', 0, 'Light gear, about 95 rpm. Breathe as you like.'), c('lesson', 30, 'Fast, shallow breathing moves less fresh air than slow, deep breathing.', 2), c('next', -20, 'The count again next, back in zone 2.', 1)] })), cool(7)] },
  ]),
  ride({ id: 'd-gear-ladder-45', name: 'Big Stone Gap', subtitle: 'Tempo 3 × 6, a bigger gear each time', family: 'tempo', bases: BOTH, skills: ['low-cadence'],
    purpose: 'Three efforts of six minutes at tempo, a comfortably hard effort. The effort stays the same, but each one is in a bigger gear: about 75 rpm, then 65, then 55. By the last you push hard on every turn. If your knees ache, go back a gear.',
    physiology: 'Your strength at a slow cadence, built up one gear at a time, for hills that are too steep for your easiest gear.',
    why: 'Each gear prepares your legs for the next, so the slowest cadence comes last, when your knees and muscles are warm.',
    blocks: [warmUp(10), ...([75, 65, 55] as const).flatMap((rpm, i): WorkoutStep[] => [
      go(6, 0.82, `Tempo, ${rpm} rpm`, [c('focus', 0, ['Tempo in a bigger gear, about 75 rpm. Seated, hands light.', 'One gear bigger, about 65 rpm. The same effort, more push.', 'The biggest gear, about 55 rpm. Push all the way round.'][i]), i === 0 ? c('why', 60, 'Slower legs must push harder for the same effort. That is the training here.') : i === 2 ? c('hard', -60, 'Last minute. Hips still, steady pressure.') : c('focus', 180, 'Halfway. Do not rock your shoulders.')], rpm),
      st(3, 0.5, { label: 'Recover, quick legs', cadence: 95, cues: [c('focus', 0, 'Easy, about 95 rpm. Let the legs loosen.'), ...(i === 0 ? [c('lesson', 60, 'Low-cadence work asks a lot of knees. Pain there is a reason to stop, always.')] : [])] })]), cool(8)] }),
];

// ── Short days ────────────────────────────────────────────────────────────────────────────────────

export const SHORT: Workout[] = [
  ride({ id: 'd-tempo-30', name: 'Crewe', subtitle: 'Tempo 30, a new gear every 2 minutes', family: 'tempo', bases: BOTH, skills: ['low-cadence'],
    purpose: 'Sixteen minutes of tempo without a rest, in a ride of half an hour. Tempo is comfortably hard: brisk, with breathing you control. Every two minutes you change gear, from about 65 rpm to about 95 and back, and keep the effort the same. If your knees ache, use an easier gear.',
    physiology: 'Your ability to change cadence at a brisk pace, as a rolling road asks you to, without speeding up or easing off.',
    why: 'A slow cadence works your leg muscles harder, and a quick one works your breathing harder. Changing every two minutes gives each a short break while the ride stays brisk.',
    blocks: [warmUp(8), rep(4, 'Two gears', go(2, 0.81, 'Tempo, big gear', [c('focus', 0, 'Big gear, about 65 rpm. Seated, steady pressure.'), c('why', 30, 'Only your cadence changes, never the effort. That is the skill.', 1), c('focus', 60, 'Feel the push all the way round, not only on the way down.', 3)], 65),
      go(2, 0.81, 'Tempo, quick legs', [c('focus', 0, 'Lighter gear, about 95 rpm. The same effort, quicker legs.'), c('lesson', 45, 'Shift first and let your legs follow. A late shift costs you speed on a hill.', 2), c('hard', -60, 'Last minute. Quick legs to the end.', 'last')], 95)), cool(6)] }),
  ride({ id: 'd-ss-30', name: 'Boyce', subtitle: 'Sweet spot 30, three hand positions', family: 'sweetspot', bases: BOTH,
    purpose: 'Three five-minute efforts at sweet spot, a firm effort just below your threshold, with only a minute easy between, in half an hour. You ride each with your hands in a different place: high, then forward, then low. If your neck or back hurts, sit up.',
    physiology: 'The effort you can hold steadily, and the habit of riding low and changing your position without losing it.',
    why: 'The low position comes last, when you are warm, because it asks the most of your back and hips.',
    blocks: [warmUp(8), go(5, 0.9, 'Sweet spot, hands high', [c('focus', 0, 'Hands high, near the middle of the bars. Take the first minute to reach the target.'), c('why', 90, 'Changing your hands rests your back, neck and shoulders. Here you learn to do it at a firm effort.')]),
      rec(1, c('focus', 0, 'One minute easy. Shake out your hands.'), c('next', -30, 'Next: 5 minutes of sweet spot, hands forward.')),
      go(5, 0.9, 'Sweet spot, hands forward', [c('focus', 0, 'Hands forward, by the brake levers. The same effort as before.'), c('focus', 150, 'Halfway. Soft elbows, loose grip.')]),
      rec(1, c('focus', 0, 'One minute easy. Roll your shoulders.'), c('next', -30, 'Next: 5 minutes of sweet spot, hands low.')),
      go(5, 0.9, 'Sweet spot, hands low', [c('focus', 0, 'Hands low, elbows bent, head up. You push less air out of the way here.'), c('hard', -60, 'Last minute. Stay low, and even to the end.')]), cool(5)] }),
  ride({ id: 'd-thr-30', name: 'Eagle Rock', subtitle: 'Threshold 30, 4 × 3, shrinking rests', family: 'threshold', bases: BOTH,
    purpose: 'Four three-minute efforts at threshold, which is about your FTP, in half an hour. The rests shrink from ninety seconds to sixty and then to thirty. The efforts stay the same, but you start each one a little less rested.',
    physiology: 'Your ability to hold a hard, steady effort when your breathing has not settled from the one before.',
    why: 'The long rest comes first, so you begin well. By the end there are only thirty seconds between efforts, and the last two are close to one effort of six minutes.',
    blocks: [warmUp(10), go(3, 0.99, 'Threshold', [c('focus', 0, 'Three minutes at threshold: hard and steady. This one should feel controlled.'), c('why', 60, 'Each rest is thirty seconds shorter than the one before. The efforts do not change.')]),
      rec(1.5, c('focus', 0, 'Ninety seconds. Breathe out fully, and loosen your hands.'), c('next', -30, 'Next: 3 minutes at threshold, the same as the first.')),
      go(3, 0.99, 'Threshold', [c('focus', 0, 'The second one. Start at the target, not above it.')]),
      rec(1, c('focus', 0, 'One minute this time. Breathe out fully.'), c('next', -30, 'Next: 3 minutes at threshold. Pick up where you left off.')),
      go(3, 0.99, 'Threshold', [c('focus', 0, 'The third one. Your breathing starts higher. Keep it steady.')]),
      rec(0.5, c('focus', 0, 'Only thirty seconds. Keep your legs turning.')),
      go(3, 0.99, 'Threshold', [c('focus', 0, 'The last three minutes, with hardly a rest before them.'), c('hard', -60, 'Last minute. Hold it to the end.')]), cool(5)] }),
  ride({ id: 'd-vo2-30', name: 'Dayton', subtitle: 'VO2max 30, 3 × 3 minutes', family: 'vo2max', bases: BOTH,
    purpose: 'Three three-minute efforts over threshold with two minutes easy after each, in half an hour. These are VO2max efforts, hard enough that you speak only in short phrases. The ride is short, but it is not an easy one.',
    physiology: 'How much oxygen your body can take in and use, in nine hard minutes on a day with little time.',
    blocks: [...ready(10), rep(3, 'VO2max', go(3, 1.09, 'VO2max', [c('focus', 0, 'Three minutes over threshold. Build to it over a few seconds, then hold it even.'), c('why', 60, 'Your breathing needs a minute or two to catch up. The last minute is the one that counts.', 1), c('hard', -60, 'The last minute of the last one. Breathe out hard.', 'last')]), rec(2, c('focus', 0, 'Two minutes easy. Let your breathing slow.'))), cool(5)] }),
  ride({ id: 'd-sprint-30', name: 'Elkton', subtitle: 'Sprints 30: 6, 8, 10, 12 and 15 seconds', family: 'anaerobic', bases: BOTH,
    purpose: 'Five all-out sprints in half an hour, each a little longer than the one before: six seconds, then eight, ten, twelve and fifteen. Almost three very easy minutes follow each. As they get longer, notice the moment when you can no longer go any faster.',
    physiology: 'How quickly you can reach your top speed, and for how many seconds you can stay there.',
    why: 'The shortest sprint comes first, so that you practice the start on fresh legs. Each one after it adds a few seconds at top speed, which is the harder part.',
    blocks: [...ready(10, 'Easy for a minute. Sprints come next, the shortest first.'), ...[6, 8, 10, 12, 15].flatMap((sec, k): WorkoutStep[] =>
      sprint(sec, 3, [c('hard', 0, ['Sprint! Six seconds, as fast as you can.', 'Sprint! Eight seconds this time.', 'Sprint! Ten seconds. Keep your legs quick.', 'Sprint! Twelve seconds. Hold on to the speed.', 'Sprint! Fifteen seconds, the longest and the last.'][k])],
        [c('focus', 0, 'Very easy. Let your legs recover completely.'), ...(k === 0 ? [c('why', 60, 'Nobody can hold top speed for long. Each sprint shows you how long you can.')] : k === 1 ? [c('lesson', 60, 'In a sprint, speed comes from quick legs as much as from hard ones.')] : []), ...(k < 4 ? [c('next', -20, 'A longer sprint in twenty seconds. Pick your gear.')] : [])])), cool(5)] }),
  ride({ id: 'd-vo2-tempo-45', name: 'Galax', subtitle: 'VO2max 3 × 3, then 12 min at tempo', family: 'vo2max', bases: BOTH,
    purpose: 'Two kinds of riding in forty-five minutes. Three efforts of three minutes over threshold come first, hard enough that you speak only in short phrases, and then twelve steady minutes at tempo, which is comfortably hard, on tired legs.',
    physiology: 'Your ability to ride a little above threshold for three minutes at a time, and then to settle into a brisk pace and hold it.',
    why: 'The hard efforts come first, while you are fresh. The tempo turns a short, sharp ride into a fuller one and gives you practice at riding evenly when tired.',
    blocks: [...ready(10), rep(3, 'VO2max', go(3, 1.07, 'VO2max', [c('focus', 0, 'Three minutes over threshold. Even from start to finish.'), c('why', 60, 'Three minutes is long enough to bring your breathing to a high level.', 1)]), rec(3, c('focus', 0, 'Three minutes easy.'), c('lesson', 60, 'Your legs can be ready before your breathing is, or after. Wait for both.', 1), c('next', -30, 'Next: twelve minutes at tempo. Settle into it.', 'last'))),
      go(12, 0.81, 'Tempo', [c('focus', 0, 'Tempo now. It will feel harder than usual at first, then settle.'), c('hard', -120, 'Two minutes left. Keep it smooth.')]), cool(5)] }),
];

// ── Around an event, and after time off ───────────────────────────────────────────────────────────

export const AROUND: Workout[] = [
  ride({ id: 'd-openers-45', name: 'Front Royal', subtitle: 'Day before: openers with sprints', family: 'recovery', bases: BOTH,
    purpose: 'For the day before an event, by power or by heart rate. Mostly easy riding, with three minutes at threshold, about your FTP, and three all-out sprints of six seconds. You should get off the bike wanting to ride more.',
    physiology: 'Nothing new: the training is already done. It reminds your legs how fast and hard riding feels, so the start of the event is less of a shock.',
    why: 'The harder parts are very short and the rests are long, so they remind your legs of hard riding without tiring them. The sprints come after the three steady minutes, when you are warm.',
    blocks: [warmUp(12, 'Ease in. Today is about tomorrow. Keep everything light.'), go(10, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2, easy enough to talk.'), c('next', -30, 'Next: three minutes at threshold, just to feel it.')]),
      go(3, 0.98, 'Threshold', [c('focus', 0, 'Three minutes at threshold. Smooth, and well within yourself.'), c('why', 40, 'One steady effort reminds you of the pace. It is too short to tire you.')]), rec(4, c('lesson', 60, 'You cannot get fitter the day before an event. You can only get tired.')),
      rep(3, 'Sprints', ...sprint(6, 3, [c('hard', 0, 'Sprint! Six seconds, as fast as your legs will go.')], [c('focus', 0, 'Easy for almost three minutes. Let your legs recover completely.')])), cool(7, 'All done. Easy to the end, then eat well and rest.')] }),
  ride({ id: 'd-taper-60', name: 'Salem', subtitle: 'Taper ride: sprints, then 3 × 3', family: 'anaerobic', bases: BOTH,
    purpose: 'A short, sharp ride for the days before an event, when you ride less but keep some hard efforts. Four all-out sprints of eight seconds, then three efforts of three minutes a little over threshold, when you can speak only in short phrases, with long rests.',
    physiology: 'It keeps the speed and the hard-riding ability you already have, while the short length lets you rest.',
    why: 'Before an event it helps to ride less, but not to ride only slowly. The efforts here are still hard. There are just fewer of them.',
    blocks: [...ready(14, 'Easy for a minute. Sprints come first.'), rep(4, 'Sprints', ...sprint(8, 3, [c('hard', 0, 'Sprint! Eight seconds, fast and light.')], [c('focus', 0, 'Easy. Let your legs recover completely.')])),
      rep(3, 'VO2max', go(3, 1.07, 'VO2max', [c('focus', 0, 'Three minutes over threshold. Smooth and controlled.'), c('why', 60, 'Efforts like this hold on to your fitness while you rest from longer rides.', 1), c('hard', 0, 'The last one. Finish it feeling that you could do another.', 'last')]), rec(4, c('focus', 0, 'Easy for four minutes.'), c('lesson', 60, 'Feeling restless or heavy before an event is common. It says little about the day.', 1))),
      go(8, 0.66, 'Zone 2', [c('focus', 0, 'Zone 2 for a few minutes. Easy, and nearly done.')]), cool(5)] }),
  ...levels({ id: 'd-return', name: 'Radford', subtitle: 'Back on the bike after time off', family: 'endurance', bases: BOTH,
    physiology: 'The habit of riding again, and the endurance that comes back with it. It comes back faster than it was first built.',
    why: 'The easy riding comes in parts, with very easy minutes between, so that no part feels long. The second level has longer parts and fewer rests.' }, [
    { subtitle: 'Back after time off, 30 minutes', blocks: [warmUp(8, 'Ease in. There is nothing to prove today.'), rep(3, 'Easy parts', go(4, 0.63, 'Zone 2', [c('focus', 0, 'Four minutes of gentle riding. You should be able to talk easily.'), c('why', 60, 'After time off, riding often matters more than riding long.', 1)]), rec(2, c('focus', 0, 'Two very easy minutes. How do your legs feel?'), c('lesson', 30, 'Fitness usually comes back faster than it was first built. Give it a little time.', 2))), cool(4)],
      purpose: 'A first ride after a break from cycling. Three easy parts of four minutes in zone 2, with two very easy minutes after each. You should be able to talk the whole time and finish feeling that you could have done more.' },
    { change: '50 minutes, in two parts of 16', physiology: 'The endurance to ride for a quarter of an hour at a time without a rest, on the way back to ordinary easy rides.', subtitle: 'Back after time off, 50 minutes', blocks: [warmUp(8, 'Ease in. This one is a little longer.'), rep(2, 'Easy parts', go(16, 0.63, 'Zone 2', [c('focus', 0, 'Sixteen minutes of gentle riding. You should be able to talk easily.'), c('focus', 480, 'Halfway. Change your hand position and drink.'), c('why', 60, 'Longer parts with fewer rests bring your endurance back.', 1)]), rec(2, c('focus', 0, 'Two very easy minutes.'), c('lesson', 30, 'Notice how you feel tomorrow. It tells you whether today was the right length.', 1))), cool(6)],
      purpose: 'The last step before ordinary easy rides. Two easy parts of sixteen minutes in zone 2, with two very easy minutes after each. If it feels comfortable, an ordinary easy ride is a good next step.' },
  ]),
];

export const BATCH4: Workout[] = [...MIXED, ...EVENTS, ...CLIMBS, ...LATE, ...EASY, ...SKILLS, ...SHORT, ...AROUND];

const ids = new Set(BATCH4.map((w) => w.id));
/** The Library rides the app does not propose yet; none, once PROPOSE_BATCH4 is on. */
export const NOT_PROPOSED: ReadonlySet<string> = PROPOSE_BATCH4 ? new Set() : ids;
