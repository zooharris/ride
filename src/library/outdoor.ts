import { relaxFloors } from '../engine/workout';
import type { Family, Phase, Workout, WorkoutBlock } from '../engine/types';
import { allOut, cool, easy, rep, span, st, TWENTY_MINUTE_CUES, TWENTY_MINUTE_GUIDE, z2, type Cue } from './write';

/**
 * Outdoor workouts, shaped for a long uninterrupted road or path:
 * a 25-minute warm-up with two one-minute pickups, the intervals, and the rest
 * of the ride in zone 2, so the quality work happens on fresh legs and the ride
 * still delivers its endurance hours. Durations are the whole ride.
 */
function warmUp(): WorkoutBlock[] {
  return [span(15, 0.57, 0.72, { label: 'Warm up, build gently' }), st(1, 0.975, { label: 'Pickup' }), easy(3), st(1, 0.975, { label: 'Pickup' }), easy(5)];
}

/** `at`: the middle of the efforts' target. */
interface Set { reps: number; work: number; at: number; rest: number; label: string; cues?: Cue[] }

/** The set as blocks. A set with no rest has no rest step: a rest of 0 minutes would go to devices as a step of 0 seconds. */
const setOf = (s: Set): WorkoutBlock => rep(s.reps, s.label, st(s.work, s.at, s.cues ? { cues: s.cues } : {}), ...(s.rest > 0 ? [easy(s.rest, { label: 'Easy between' })] : []));

function trail(opts: {
  id: string; name: string; family: Family; phases: Phase[]; bases: Array<'power' | 'hr'>;
  total: number; set?: Set; purpose: string; physiology?: string; /** A fitness test the app reads results from. */ test?: Workout['test'];
}): Workout {
  const blocks: WorkoutBlock[] = [...warmUp()];
  let used = 25;
  if (opts.set) {
    const s = opts.set;
    blocks.push(setOf(s));
    used += s.reps * (s.work + s.rest);
  }
  const fill = opts.total - used - 5;
  if (fill > 0) blocks.push(z2(fill, { label: 'Zone 2 for the rest' }));
  blocks.push(cool(5));
  return relaxFloors({ ...opts, blocks, source: 'library', setting: 'outdoor', kind: 'ride' });
}

/** A long zone-2 ride with the quality set at the end, on tired legs. */
function finish(opts: { id: string; name: string; total: number; set: Set; purpose: string; physiology?: string }): Workout {
  const blocks: WorkoutBlock[] = [...warmUp()];
  const setMinutes = opts.set.reps * (opts.set.work + opts.set.rest);
  const fill = opts.total - 25 - setMinutes - 5;
  if (fill > 0) blocks.push(z2(fill));
  blocks.push(setOf(opts.set));
  blocks.push(cool(5));
  return { id: opts.id, name: opts.name, family: opts.set.label === 'Tempo' ? 'tempo' : 'sweetspot', phases: ['build', 'peak'], bases: BOTH, purpose: opts.purpose, physiology: opts.physiology, blocks, source: 'library', setting: 'outdoor', kind: 'ride' };
}

/** A century rehearsal: zone 2 with three sweet-spot blocks spread through the ride and a tempo finish. */
function century(opts: { id: string; name: string; total: number }): Workout {
  const blocks: WorkoutBlock[] = [...warmUp()];
  const body = opts.total - 30;
  const between = (body - 3 * 15 - 20) / 4;
  for (let i = 0; i < 3; i++) { blocks.push(z2(between)); blocks.push(st(15, 0.885, { label: `Sweet spot ${i + 1}` })); }
  blocks.push(z2(between));
  blocks.push(st(20, 0.81, { label: 'Tempo finish' }));
  blocks.push(cool(5));
  return { id: opts.id, name: opts.name, family: 'endurance', phases: ['build', 'peak'], bases: BOTH, blocks, source: 'library', setting: 'outdoor', kind: 'ride',
    purpose: 'Practice for a century, a hundred-mile ride: five hours, mostly easy zone 2, with three fifteen-minute efforts at sweet spot, just below your threshold, where climbs might be, and twenty minutes at tempo near the end. Eat and drink as you will on the day.',
    physiology: 'Your ability to ride for five hours with some firm climbing in it, and to pace and feed yourself for a day like that.' };
}

/** A group ride, outdoors: tempo with surges, two climbs, a sprint, then zone 2 home. */
function group(opts: { id: string; name: string; total: number }): Workout {
  const blocks: WorkoutBlock[] = [...warmUp(),
    st(10, 0.83, { label: 'Tempo in the group', cues: [{ at: 0, text: 'Tempo in the group. Stay near the front and ride smoothly.' }, { at: 30, text: 'A fast group ride is mostly tempo, with short, harder efforts when the pace goes up.', kind: 'why' }, { at: -60, text: 'Last minute of tempo. The pace goes up next.' }] }), st(2, 1.05, { label: 'Push' }), st(8, 0.83), st(4, 1.0, { label: 'Climb' }), st(5, 0.6, { label: 'Zone 2' }),
    st(10, 0.835), allOut(15, 'Sprint, all out', [{ at: 0, text: 'Sprint! As hard as you can until it ends.' }]), st(5, 0.6, { label: 'Zone 2' }), st(5, 1.0, { label: 'Climb' }), st(3, 0.6, { label: 'Zone 2' }), st(1, 1.1, { label: 'Last push', cues: [{ at: 0, text: 'One hard minute, the last of the fast part. Then easy riding home.' }] })];
  const used = 25 + 53.25;
  blocks.push(z2(opts.total - used - 5, { label: 'Zone 2 home' }));
  blocks.push(cool(5));
  return { id: opts.id, name: opts.name, family: 'threshold', phases: ['build', 'peak'], bases: ['power'], blocks, source: 'library', setting: 'outdoor', kind: 'ride',
    purpose: 'Two and a half hours like a fast group ride: tempo riding, a two-minute push, two climbs at threshold, an all-out sprint and one last hard minute in the first part, then more than an hour of easy zone 2 riding home. Ride it alone for practice, or use it as a guide when you ride with a group.',
    physiology: 'Your ability to cope with a pace that keeps changing, and to recover while you are still riding.' };
}

const ss = (reps: number, work: number, rest = 5): Set => ({ reps, work, at: 0.905, rest, label: 'Sweet spot' });
const thr = (reps: number, work: number, rest = 4): Set => ({ reps, work, at: 0.975, rest, label: 'Threshold' });
const vo2 = (reps: number, work: number, rest = 4, at = 1.135): Set => ({ reps, work, at, rest, label: 'VO2max' });
const tempo = (reps: number, work: number, rest = 5): Set => ({ reps, work, at: 0.83, rest, label: 'Tempo' });

const PH_BASE: Phase[] = ['base', 'build'];
const BOTH: Array<'power' | 'hr'> = ['power', 'hr'];

export const OUTDOOR: Workout[] = [
  // Sweet spot progression
  trail({ id: 'trail-ss-3x10', name: 'Sweet spot 3 × 10', family: 'sweetspot', phases: PH_BASE, bases: BOTH, total: 90, set: ss(3, 10),
    purpose: 'Three ten-minute efforts at sweet spot, a firm effort just below your threshold, with five minutes easy between, then easy zone 2 riding home. Hold back a little in the first one.',
    physiology: 'The power you can hold on a steady effort of ten minutes or so. The easy riding afterward adds to your endurance.' }),
  trail({ id: 'trail-ss-3x12', name: 'Sweet spot 3 × 12', family: 'sweetspot', phases: PH_BASE, bases: BOTH, total: 105, set: ss(3, 12),
    purpose: 'Three twelve-minute efforts at sweet spot, a firm effort just below your threshold. If your road has crossings, start each effort right after one, so that nothing interrupts the middle.',
    physiology: 'Your ability to hold a firm effort a little beyond ten minutes, then ride home at an easy pace on legs that have worked.' }),
  trail({ id: 'trail-ss-3x15', name: 'Sweet spot 3 × 15', family: 'sweetspot', phases: PH_BASE, bases: BOTH, total: 120, set: ss(3, 15),
    purpose: 'Forty-five minutes at sweet spot, a firm effort just below your threshold, inside a two-hour ride. Expect the third effort to feel much harder than the first, at the same target.',
    physiology: 'Your ability to keep a firm effort going when your legs are already tired, which is where a long ride with hills becomes difficult.' }),
  trail({ id: 'trail-ss-2x20', name: 'Sweet spot 2 × 20', family: 'sweetspot', phases: PH_BASE, bases: BOTH, total: 120, set: ss(2, 20, 6),
    purpose: 'Two twenty-minute efforts at sweet spot, a firm effort just below your threshold. They are as long as a big climb. Start each one a little easier than you think you should, because it is hard to recover from a fast start.',
    physiology: 'Your ability to judge a pace and hold it for twenty minutes, and the power you can hold for that long.' }),
  trail({ id: 'trail-ss-4x10', name: 'Sweet spot 4 × 10', family: 'sweetspot', phases: PH_BASE, bases: BOTH, total: 120, set: ss(4, 10),
    purpose: 'Four ten-minute efforts at sweet spot, a firm effort just below your threshold, with five minutes easy between. It is forty minutes of firm work, cut into pieces that are easier to concentrate on.',
    physiology: 'Your ability to repeat a firm effort. The sign of it is that the fourth effort can be ridden at the same power as the first.' }),
  trail({ id: 'trail-ss-3x20', name: 'Sweet spot 3 × 20', family: 'sweetspot', phases: ['build'], bases: BOTH, total: 150, set: ss(3, 20, 6),
    purpose: 'An hour at sweet spot, a firm effort just below your threshold, in three efforts of twenty minutes. This is a big day. Start eating before the first effort and keep eating between them.',
    physiology: 'How long you can hold a firm effort when the total adds up to an hour, and your ability to eat and drink while you work.' }),

  // Threshold progression
  trail({ id: 'trail-thr-3x8', name: 'Threshold 3 × 8', family: 'threshold', phases: ['build'], bases: BOTH, total: 90, set: thr(3, 8),
    purpose: 'Three eight-minute efforts at threshold, which is about your FTP, with four minutes easy between. The effort is hard but even: if you slow down before the end, you started too fast.',
    physiology: 'Your FTP, the highest power you can hold steadily. Easy riding afterward adds to your endurance.' }),
  trail({ id: 'trail-thr-4x8', name: 'Threshold 4 × 8', family: 'threshold', phases: ['build'], bases: BOTH, total: 105, set: thr(4, 8),
    purpose: 'Four eight-minute efforts at threshold, which is about your FTP, with four minutes easy between. If the fourth is much slower than the first, start the first a little easier next time.',
    physiology: 'Your ability to come back to a hard, steady effort four times in one ride without losing power.' }),
  trail({ id: 'trail-thr-3x10', name: 'Threshold 3 × 10', family: 'threshold', phases: ['build'], bases: BOTH, total: 105, set: thr(3, 10, 5),
    purpose: 'Thirty minutes at threshold, which is about your FTP, in three efforts of ten minutes with five minutes easy between. This is a hard day, so start the first effort calmly.',
    physiology: 'The power you can hold for ten hard minutes and longer, and your confidence that you can stay at that effort.' }),
  trail({ id: 'trail-thr-2x15', name: 'Threshold 2 × 15', family: 'threshold', phases: ['build', 'peak'], bases: BOTH, total: 105, set: thr(2, 15, 8),
    purpose: 'Two fifteen-minute efforts at threshold, which is about your FTP, with eight minutes easy between. Each is a long time to ride this hard, so begin at the bottom of the range.',
    physiology: 'Your ability to stay at a hard, steady effort for fifteen minutes at a time, and to keep your mind on it.' }),

  // VO2max progression
  trail({ id: 'trail-vo2-4x4', name: 'VO2max 4 × 4', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'], total: 90, set: vo2(4, 4),
    purpose: 'Four four-minute efforts well above threshold with four minutes easy between. These are VO2max efforts, and by the second minute you should be breathing hard. Choose a long, flat stretch of road with no crossings.',
    physiology: 'How much oxygen your body can use at a hard effort. This sets a limit on all your harder riding, including your FTP.' }),
  trail({ id: 'trail-vo2-5x4', name: 'VO2max 5 × 4', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'], total: 105, set: vo2(5, 4),
    purpose: 'Five four-minute VO2max efforts, hard enough that you can say only a word or two, with four minutes easy between. It is demanding, so it goes best on rested legs. If you feel tired on the day, ride easily in zone 2 instead.',
    physiology: 'Your ability to repeat a very hard four-minute effort, with your breathing near its limit each time.' }),
  trail({ id: 'trail-vo2-6x3', name: 'VO2max 6 × 3', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'], total: 90, set: vo2(6, 3, 3, 1.15),
    purpose: 'Six three-minute VO2max efforts with three minutes easy between. The efforts leave you breathing very hard, but each one is over sooner, so it is easier to hold the target to the end.',
    physiology: 'The oxygen your body can use at a hard effort, built up in shorter pieces. The sign of it is a sixth effort as strong as the first.' }),

  // Tempo
  trail({ id: 'trail-tempo-2x20', name: 'Tempo 2 × 20', family: 'tempo', phases: PH_BASE, bases: BOTH, total: 105, set: tempo(2, 20),
    purpose: 'Two twenty-minute efforts at tempo with five minutes easy between. Tempo is comfortably hard: brisk enough that you speak in short sentences, and steady enough that you could go on much longer.',
    physiology: 'A faster pace that you can hold for a long time, such as you would use on a brisk ride with friends.' }),
  trail({ id: 'trail-tempo-40', name: 'Tempo 40', family: 'tempo', phases: PH_BASE, bases: BOTH, total: 105, set: tempo(1, 40, 0),
    purpose: 'One forty-minute effort at tempo, which is comfortably hard. The challenge is to keep the power even for the whole of it: do not speed up when you feel good or push hard over small rises.',
    physiology: 'Your ability to hold one steady, brisk effort for forty minutes without surging or fading.' }),

  // Long and easy rides
  trail({ id: 'trail-long-90', name: 'Easy 90', family: 'endurance', phases: ['any'], bases: BOTH, total: 90,
    purpose: 'Ninety minutes with an hour of easy zone 2 riding in it. The only harder riding is two one-minute lifts in the warm-up. You should be able to talk the whole way and finish feeling fresh.',
    physiology: 'Your endurance, at a length and effort that tire you very little.' }),
  trail({ id: 'trail-long-120', name: 'Long 2:00', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 120,
    purpose: 'Two hours of easy riding, most of it steady zone 2. Eat something in the first half hour, and pedal at whatever cadence feels relaxed.',
    physiology: 'Your ability to ride for two hours comfortably. At this easy effort your body also gets used to drawing more of its energy from fat.' }),
  trail({ id: 'trail-long-135', name: 'Long 2:15', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 135,
    purpose: 'Two and a quarter hours, most of it steady zone 2, where you can hold a conversation. Keep the effort down on the hills, even if that means climbing slowly.',
    physiology: 'Your ability to go a little beyond two hours at an effort that still feels easy at the end.' }),
  trail({ id: 'trail-long-150', name: 'Long 2:30', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 150,
    purpose: 'Two and a half hours, most of it steady zone 2. It may feel too easy at the start. Stay in zone 2 anyway, because the last hour is where you find out whether the pace was right.',
    physiology: 'Your ability to keep riding at a steady effort for hours. The sign of it is a heart rate that stays level late in the ride.' }),
  trail({ id: 'trail-long-165', name: 'Long 2:45', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 165,
    purpose: 'Two and three quarter hours, most of it steady zone 2. In the last forty minutes, compare your heart rate with what it was earlier at the same power. A rise of less than about five percent is a sign of good endurance.',
    physiology: 'Your ability to hold an easy effort for nearly three hours without your heart having to work harder for it.' }),
  trail({ id: 'trail-long-180', name: 'Long 3:00', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 180,
    purpose: 'Three hours, most of it steady zone 2. Use the ride to learn what you can eat and drink comfortably, and whether your position on the bike still suits you after two hours.',
    physiology: 'Endurance for a long event, and knowledge of which food, drink and riding position work for you.' }),
  trail({ id: 'trail-long-195', name: 'Long 3:15', family: 'endurance', phases: PH_BASE, bases: BOTH, total: 195,
    purpose: 'Three and a quarter hours, most of it steady zone 2. If there is a wind, plan your route so that it is behind you for the last hour.',
    physiology: 'Your ability to finish a ride of more than three hours at the same easy effort you started with.' }),
  trail({ id: 'trail-long-240', name: 'Long 4:00', family: 'endurance', phases: ['build', 'peak'], bases: BOTH, total: 240,
    purpose: 'Four hours, most of it steady zone 2. If you are preparing for a hundred-mile event, eat and drink as you mean to on the day: small amounts, often, starting in the first hour.',
    physiology: 'Endurance for a very long event, and practice at eating enough while you ride.' }),

  trail({ id: 'trail-long-270', name: 'Long 4:30', family: 'endurance', phases: ['build', 'peak'], bases: BOTH, total: 270,
    purpose: 'Four and a half hours, most of it steady zone 2. On rides this long, running short of food and getting uncomfortable stop more riders than lack of fitness. Practice both, and stop once for a proper meal.',
    physiology: 'Your ability to ride for more than four hours, and to eat and drink enough to do it.' }),
  trail({ id: 'trail-long-300', name: 'Long 5:00', family: 'endurance', phases: ['build', 'peak'], bases: BOTH, total: 300,
    purpose: 'Five hours, most of it steady zone 2. Stay in zone 2 even when your legs feel good. The last ninety minutes are what the ride is for, and they go well only if everything before them was easy.',
    physiology: 'Your ability to keep a steady effort in the fifth hour of a ride, when the early miles have already tired you.' }),
  trail({ id: 'trail-long-360', name: 'Long 6:00', family: 'endurance', phases: ['peak'], bases: BOTH, total: 360,
    purpose: 'Six hours, most of it steady zone 2, for riders preparing for something very long or curious about how such a day feels. Plan before you leave where you will get food and water every hour.',
    physiology: 'Endurance for a full day on the bike: steady riding, regular eating and staying comfortable for six hours.' }),
  century({ id: 'trail-century-sim', name: 'Century Simulation 5:00', total: 300 }),
  trail({ id: 'trail-tempo-3x20', name: 'Tempo 3 × 20', family: 'tempo', phases: PH_BASE, bases: BOTH, total: 135, set: tempo(3, 20),
    purpose: 'An hour at tempo in three efforts of twenty minutes with five minutes easy between. Tempo is comfortably hard, so you finish a long way from exhausted, but an hour of it is real work.',
    physiology: 'Your ability to ride for an hour at a brisk pace. It is the effort many riders use for the faster parts of a long event.' }),
  trail({ id: 'trail-ss-4x15', name: 'Sweet spot 4 × 15', family: 'sweetspot', phases: ['build'], bases: BOTH, total: 150, set: ss(4, 15),
    purpose: 'An hour at sweet spot, a firm effort just below your threshold, in four efforts of fifteen minutes. The efforts are short enough that you can hold the target on every one, including the fourth.',
    physiology: 'Your ability to repeat a firm, steady effort until it adds up to an hour, while eating and drinking between efforts.' }),
  trail({ id: 'trail-thr-3x15', name: 'Threshold 3 × 15', family: 'threshold', phases: ['build', 'peak'], bases: BOTH, total: 120, set: thr(3, 15, 7),
    purpose: 'Forty-five minutes at threshold, which is about your FTP, in three efforts of fifteen minutes with seven minutes easy between. It is one of the hardest steady rides in the Library. Hold back in the first effort.',
    physiology: 'How long you can ride at about your FTP. The third effort tests whether you started at a pace you can keep up.' }),
  finish({ id: 'trail-long-tempo-180', name: 'Long 3:00 with Tempo Finish', total: 180, set: tempo(1, 30, 0),
    purpose: 'Three hours, mostly easy zone 2, with the last half hour at tempo, a comfortably hard effort. It is how the final miles of a long event feel. Keep everything before it easy, so that you have something left for the tempo.',
    physiology: 'Your ability to ride briskly when you are already tired from hours on the bike.' }),
  finish({ id: 'trail-long-ss-210', name: 'Long 3:30 with Sweet spot', total: 210, set: ss(2, 15, 6),
    purpose: 'Three and a half hours, mostly easy zone 2, with two fifteen-minute sweet spot efforts in the final hour. Sweet spot is a firm effort just below your threshold, and after nearly three hours it feels harder than usual. Eat well beforehand.',
    physiology: 'Your ability to push firmly late in a very long ride, as you would on the last climbs of an event.' }),
  group({ id: 'trail-group-150', name: 'Group Ride 2:30', total: 150 }),

  // Test
  trail({ id: 'trail-20min-test', name: 'FTP Retest, 20 minutes', family: 'test', test: '20min', phases: ['any'], bases: BOTH, total: 75,
    set: { reps: 1, work: 20, at: TWENTY_MINUTE_GUIDE, rest: 0, label: '20 minutes, hard and even', cues: TWENTY_MINUTE_CUES },
    purpose: 'After the full warm-up, twenty minutes at the highest power you can hold evenly for the whole of it, on the longest stretch of road you have without crossings. New FTP is ninety-five percent of the average power, so a rider whose FTP is right averages about 102 to 108% of it: a guide for the start, not a target. Pick a still day. On a smart trainer, the trainer lets go for the twenty minutes, and you set the power yourself with your gears.',
    physiology: 'Nothing: this is a measurement, not training. It gives your FTP, which your power zones and targets are set from.' }),
];
