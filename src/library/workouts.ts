import { relaxFloors } from '../engine/workout';
import type { Workout, WorkoutStep } from '../engine/types';
import { OUTDOOR } from './outdoor';
import { INDOOR } from './indoor';
import { RIDE_NAMES } from './names';
import { withTags } from './tags';
import { idNow } from './formerly';
import { BATCH1 } from './batch1';
import { BATCH2 } from './batch2';
import { BATCH3 } from './batch3';
import { BATCH4 } from './batch4';
import { withAutoCues } from './autoCues';
import { GUIDE_RIDES } from './guide';
import { withCueKinds } from './cueKinds';
import { allOut, building, cool, descending, easy, fastStarts, m, rep, st, TWENTY_MINUTE_CUES, TWENTY_MINUTE_GUIDE, waves, warm, warmFirm, WHY_BUILDING, WHY_DESCENDING, WHY_FAST_STARTS, WHY_WAVES } from './write';

/** A step exactly as written: the tests alone hold a set wattage. */
const step = (minutes: number, intensity: number, extra: Partial<WorkoutStep> = {}): WorkoutStep =>
  ({ kind: 'step', seconds: m(minutes), intensity, ...extra });
const testCool = (minutes: number) => step(minutes, 0.5, { label: 'Cool down', cues: [{ at: 0, text: 'The main part is done. Pedal easily to the end.' }] });

const OVER = { cues: [{ at: 0, text: 'Over: two minutes a little above threshold.' }] };
const UNDER = { cues: [{ at: 0, text: 'Under: one minute a little below threshold. Catch your breath.' }] };

const lib = (w: Omit<Workout, 'source' | 'setting' | 'kind'>): Workout => relaxFloors({ ...w, source: 'library', setting: 'any', kind: 'ride' });

/**
 * The phase-1 starter library: 20 workouts across every family, each with a
 * short, standard or long feel so the calendar has something for most days.
 * Intensities are fractions of FTP; the engine renders them as HR when asked.
 */
export const CORE: Workout[] = [
  // Recovery
  lib({ id: 'lib-spin-30', name: 'Easy Spin', family: 'recovery', phases: ['any'], bases: ['power', 'hr'],
    purpose: 'Thirty minutes of light pedaling at about 95 rpm, for a day when your legs are tired from harder work. Keep the pressure on the pedals so light that it feels like almost nothing.',
    physiology: 'Nothing new, and that is the purpose: gentle pedaling keeps your legs moving on a day of rest. You should get off the bike feeling no more tired than when you got on.',
    blocks: [st(30, 0.5, { cadence: 95 })] }),
  lib({ id: 'lib-opener', name: 'Openers', family: 'recovery', phases: ['peak', 'taper'], bases: ['power'],
    purpose: 'For the day before an event: a short ride with three brisk one-minute efforts and a fourth that is a clear step harder. They remind your legs what a hard effort feels like without tiring them. You should finish with plenty left.',
    physiology: 'Practice, not fitness. A few short efforts let you practice the change from easy to hard, so it feels familiar when the event begins.',
    blocks: [warm(10), rep(3, 'Openers', st(1, 1.0, { cues: [{ at: 0, text: 'A short hard effort. Lift the pace and hold it.' }, { at: 0, text: 'The third. Same effort as the others.', rep: 'last' }, { at: 25, text: 'These short efforts remind your legs what hard riding feels like. They should not tire you.', rep: 1, kind: 'why' }] }), easy(3)), st(1, 1.2, { label: 'Last opener', cues: [{ at: 0, text: 'One last minute, a clear step harder than the others.' }] }), cool(10)] }),

  // Endurance
  lib({ id: 'lib-z2-60', name: 'Foundation 60', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'An hour of steady riding in zone 2, the easy endurance zone. Most of a week’s riding is done at this effort. You should be able to hold a conversation the whole way.',
    physiology: 'Your ability to ride for longer without getting tired. Over time, the sign of it is a lower heart rate at the same easy power.',
    blocks: [warm(10), st(45, 0.67, { label: 'Steady' }), cool(5)] }),
  lib({ id: 'lib-z2-90', name: 'Foundation 90', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'Ninety minutes of zone 2, the easy endurance zone, with two five-minute stretches of quicker pedaling to change the feel. Eat something in the first half hour and keep drinking.',
    physiology: 'Your endurance on a longer easy ride, along with the habit of eating and drinking before you feel you need to.',
    blocks: [warm(10), st(35, 0.67), st(5, 0.67, { cadence: 100, label: 'Quick pedaling' }), st(30, 0.67), st(5, 0.67, { cadence: 100, label: 'Quick pedaling' }), cool(5)] }),
  lib({ id: 'lib-long-150', name: 'Long Steady, gentle waves of cadence', family: 'endurance', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two and a half hours at one easy effort, in zone 2. In the last hour, compare your heart rate with what it was in the first hour, both times at about 90 rpm and the same power. If it has risen by more than about five percent, more easy riding is what will help you most.',
    physiology: 'Your ability to keep riding at a steady effort for hours without your heart rate creeping up.', why: WHY_WAVES,
    blocks: [warm(15), ...waves(130), cool(5)] }),

  // Tempo
  lib({ id: 'lib-tempo-2x20', name: 'Tempo 2 × 20, building leg speed', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twenty-minute efforts at tempo, which is comfortably hard: you can speak in short sentences, but not chat. It is the effort of a brisk group ride, and one you could keep up for a long time.',
    physiology: 'Your ability to ride at a brisk, steady pace for a long time. The sign of it is that the second effort feels much like the first.', why: WHY_BUILDING,
    blocks: [warm(12), building(2, 'Tempo', 20, 0.805, easy(5)), cool(8)] }),
  lib({ id: 'lib-force-3x8', name: 'Low cadence, 3 × 8 at 60 rpm', family: 'tempo', phases: ['base'], bases: ['power'],
    purpose: 'Three eight-minute efforts at tempo, a comfortably hard effort, in a big gear at about 60 rpm. Stay seated. The slow cadence means you push harder on the pedals with each turn, as you do on a steep hill.',
    physiology: 'How hard your legs can push on each turn of the pedals, minute after minute. It helps on hills where you run out of easier gears.',
    blocks: [warm(12), rep(3, 'Low cadence', st(8, 0.82, { cadence: 60, cues: [{ at: 0, text: 'Tempo at about 60 rpm, seated. Push all the way round, and keep the upper body still.' }, { at: 0, text: 'The last one. The same slow, steady push.', rep: 'last' }, { at: -60, text: 'Last minute. Hold it to the end.' }] }), st(4, 0.5, { cadence: 95 })), cool(8)] }),

  // Sweet spot
  lib({ id: 'lib-ss-3x10', name: 'Sweet spot 3 × 10, building leg speed', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'A good first ride at sweet spot, which is a firm effort just below your threshold. Three ten-minute efforts are long enough to feel like work and short enough to finish well.',
    physiology: 'The power you can hold on a long, steady effort. Because sweet spot sits just below threshold, you can ride a lot of it and still be ready to ride again soon.', why: WHY_BUILDING,
    blocks: [warm(12), building(3, 'Sweet spot', 10, 0.92, easy(5)), cool(8)] }),
  lib({ id: 'lib-ss-3x15', name: 'Sweet spot 3 × 15, building leg speed', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Forty-five minutes at sweet spot, a firm effort just below your threshold, in three efforts of fifteen minutes. Each one is long enough that the last five minutes take some concentration.',
    physiology: 'Your ability to hold a firm effort for a quarter of an hour at a time and then do it again. It is the kind of strength a long climb asks for.', why: WHY_BUILDING,
    blocks: [warm(12), building(3, 'Sweet spot', 15, 0.92, easy(5)), cool(8)] }),
  lib({ id: 'lib-ss-2x20', name: 'Sweet spot 24 and 16 minutes', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two sweet spot efforts, twenty-four minutes and then sixteen, at the same target. Sweet spot is a firm effort just below your threshold, and the first effort is about as long as a sustained climb.',
    physiology: 'How long you can hold a firm effort without a break, and your feel for starting at a pace you can finish.', why: WHY_DESCENDING,
    blocks: [warm(12), ...descending('Sweet spot', [24, 16], 0.92, easy(6)), cool(8)] }),
  lib({ id: 'lib-ss-long', name: 'Sweet spot 3 × 12, then threshold', family: 'sweetspot', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Three twelve-minute efforts at sweet spot, a firm effort just below your threshold, then ten minutes a clear step harder, at threshold. It takes eighty minutes, and the hardest part comes last.',
    physiology: 'Your ability to go harder at the end of a ride, when your legs have already done half an hour of firm work.',
    blocks: [warm(12), rep(3, 'Sweet spot', st(12, 0.885, { cues: [{ at: 0, text: 'Sweet spot: firm, but an effort you can keep up. Relax your shoulders.' }, { at: 0, text: 'The last at sweet spot. Hold it steady: ten minutes at threshold come next.', rep: 'last' }, { at: -60, text: 'Last minute. Hold it to the end.' }] }), easy(4)), st(10, 0.99, { label: 'Threshold' }), cool(10)] }),

  // Threshold
  lib({ id: 'lib-thr-2x20', name: 'Threshold 2 × 20, building leg speed', family: 'threshold', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Two twenty-minute efforts at threshold, which is about your FTP. This is hard, steady riding. If you finish both at the same power with something to spare, your FTP may be higher than you think.',
    physiology: 'The power you can hold on a long, hard effort. You also learn the pace at which twenty minutes is hard but possible.', why: WHY_BUILDING,
    blocks: [warm(15), building(2, 'Threshold', 20, 0.99, easy(8)), cool(10)] }),
  lib({ id: 'lib-over-under', name: 'Over-unders 3 × 9', family: 'threshold', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Three nine-minute efforts that switch between two minutes just over threshold and one minute just under it. There is no easy riding until the nine minutes are over, so you catch your breath while still pushing.',
    physiology: 'Your ability to recover from a short, harder stretch without slowing down, as you need to when a hill gets steeper and then eases.',
    blocks: [warm(15), rep(3, 'Over-under', st(2, 1.04, OVER), st(1, 0.925, UNDER), st(2, 1.04, OVER), st(1, 0.925, UNDER), st(2, 1.04, OVER), st(1, 0.925, { cues: [...UNDER.cues, { at: 0, text: 'The last minute, a little easier. Hold it to the end.', rep: 'last' }] }), easy(6)), cool(10)] }),

  // VO2max
  lib({ id: 'lib-vo2-5x3', name: 'VO2max 5 efforts, 3:30 to 2:30, shorter each time', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Five VO2max efforts, which are hard efforts of a few minutes that leave you breathing very hard. They go from three and a half minutes down to two and a half, all at the same target, with three minutes easy between.',
    physiology: 'How much oxygen your body can take in and use when you ride hard. The more it can use, the more power you can hold for a few minutes.', why: WHY_DESCENDING,
    blocks: [...warmFirm(15), ...descending('VO2max', [3.5, 3.5, 3, 2.5, 2.5], 1.11, easy(3)), cool(10)] }),
  lib({ id: 'lib-vo2-30-30', name: '30/30s', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Two sets of ten: thirty seconds hard, then thirty seconds easy. The rests are so short that your breathing stays high for most of each set, although no single effort is long. Ride it by power, because heart rate changes too slowly to follow efforts this short.',
    physiology: 'Your body’s ability to take in and use oxygen, built up in short pieces that feel more manageable than one long, hard effort.',
    blocks: [...warmFirm(15), rep(10, 'Set 1', st(0.5, 1.19), easy(0.5, { cues: [{ at: 0, text: 'Off. Push very lightly, but keep your legs turning.' }] })), st(5, 0.5, { label: 'Between sets', cues: [{ at: 0, text: 'Between sets. Easy until the next one.' }] }), rep(10, 'Set 2', st(0.5, 1.19), easy(0.5, { cues: [{ at: 0, text: 'Off. Push very lightly, but keep your legs turning.' }] })), cool(10)] }),

  // Anaerobic and sprint
  lib({ id: 'lib-sprints', name: 'Short Sprints', family: 'anaerobic', phases: ['build', 'peak', 'any'], bases: ['power'],
    purpose: 'Eight all-out sprints of fifteen seconds, each followed by almost five minutes of very easy riding. The long rests are there so that every sprint can be as fast as the first. Do not cut them short.',
    physiology: 'Your fastest sprint: how quickly your legs can push hard and speed up from an easy pace.',
    blocks: [...warmFirm(15), rep(8, 'Sprints', allOut(15, 'Sprint, all out', [{ at: 0, text: 'Sprint! As hard as you can until it ends.' }]), easy(4.75)), cool(10)] }),
  lib({ id: 'lib-anaerobic-6x1', name: 'Anaerobic 6 × 1', family: 'anaerobic', phases: ['peak'], bases: ['power'],
    purpose: 'Six one-minute efforts far above your threshold, with five minutes easy between. They are the kind of effort you make to pass someone, to close a gap to a rider in front, or to get over a short, steep hill.',
    physiology: 'The power you can hold for about a minute, when you are riding much harder than you could keep up.',
    blocks: [...warmFirm(15), rep(6, 'Anaerobic', st(1, 1.35), easy(5)), cool(10)] }),

  // Longer and extra sessions
  lib({ id: 'lib-spin-45', name: 'Easy Spin 45', family: 'recovery', phases: ['any'], bases: ['power', 'hr'],
    purpose: 'Forty-five minutes of light pedaling with five one-minute spells of fast pedaling, at about 105 rpm, in the middle. The gear stays light, so your legs move quickly without working hard.',
    physiology: 'Quick, relaxed pedaling, on a day of rest. You should finish feeling looser than you started, and no more tired.',
    // Spin-ups inside one easy ceiling (10 Nov 2026, step rule): the change is cadence, said in a cue, never watts.
    blocks: [easy(15), rep(4, 'Spin-ups', st(1, 0.5, { cadence: 105, label: 'Spin-up', cues: [{ at: 0, text: 'Spin up to 105 rpm. No extra effort: same light gear.' }] }), st(1, 0.5, { label: 'Easy', cues: [{ at: 0, text: 'Back to your own cadence.' }] })), st(1, 0.5, { cadence: 105, label: 'Spin-up', cues: [{ at: 0, text: 'The last spin-up. Same light gear.' }] }), st(21, 0.5, { label: 'Easy', cues: [{ at: 0, text: 'Easy to the end.' }] })] }),
  lib({ id: 'lib-z2-120', name: 'Foundation 120', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'Two hours of zone 2, the easy endurance zone. Three times, five minutes of quicker pedaling at about 100 rpm give your legs a change. The effort does not go up.',
    physiology: 'Your ability to ride for two hours and still feel comfortable at the end. Riding this long at an easy effort also accustoms your body to using fat as fuel.',
    blocks: [warm(10), st(25, 0.67), st(5, 0.67, { cadence: 100, label: 'Quick pedaling' }), st(25, 0.67), st(5, 0.67, { cadence: 100, label: 'Quick pedaling' }), st(25, 0.67), st(5, 0.67, { cadence: 100, label: 'Quick pedaling' }), st(15, 0.67), cool(5)] }),
  lib({ id: 'lib-long-180', name: 'Long Steady 3:00, gentle waves of cadence', family: 'endurance', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Three hours at one easy effort, in zone 2. Eat something in the first half hour and keep eating after that. Try to ride the second half at the same power as the first.',
    physiology: 'Your ability to ride for three hours without fading. The sign of it is a last hour that feels much like the first.', why: WHY_WAVES,
    blocks: [warm(15), ...waves(160), cool(5)] }),
  lib({ id: 'lib-long-210', name: 'Long Steady 3:30, gentle waves of cadence', family: 'endurance', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Three and a half hours of easy zone 2 riding. In the final hour, compare your heart rate with what it was in the first hour, both times at about 90 rpm and the same power. A rise of less than about five percent shows that you have the endurance for a ride this long.',
    physiology: 'Your ability to hold the same easy power late in a long ride without your heart working harder for it.', why: WHY_WAVES,
    blocks: [warm(15), ...waves(190), cool(5)] }),
  lib({ id: 'lib-long-240', name: 'Long Steady 4:00, gentle waves of cadence', family: 'endurance', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Four hours of easy zone 2 riding, useful before an event of a hundred miles or so. Eat and drink at regular times from the first hour, and find a position on the bike that is still comfortable in the fourth.',
    physiology: 'Endurance for a very long day, and practice at eating, drinking and sitting comfortably for hours.', why: WHY_WAVES,
    blocks: [warm(15), ...waves(220), cool(5)] }),
  lib({ id: 'lib-long-300', name: 'Long Steady 5:00, gentle waves of cadence', family: 'endurance', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Five hours of easy zone 2 riding, about as long as a fast rider needs for a hundred miles. Never go above zone 2, and stop once for proper food.',
    physiology: 'Your ability to keep going in the fourth and fifth hours, when most of the difficulty is tiredness, food and comfort and not speed.', why: WHY_WAVES,
    blocks: [warm(15), ...waves(280), cool(5)] }),
  lib({ id: 'lib-tempo-3x15', name: 'Tempo 18, 15 and 12 minutes, shorter each time', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Three efforts at tempo of eighteen, fifteen and twelve minutes, all at the same target, with four easy minutes between. Tempo is comfortably hard, so these forty-five minutes are easier to recover from than the same time just below threshold.',
    physiology: 'Your ability to hold a brisk, steady pace for longer. It is a pace you could use for hours in a long event.', why: WHY_DESCENDING,
    blocks: [warm(12), ...descending('Tempo', [18, 15, 12], 0.805, easy(4)), cool(8)] }),
  lib({ id: 'lib-thr-3x12', name: 'Threshold 14:30, 12:00 and 9:30, shorter each time', family: 'threshold', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Thirty-six minutes at threshold, which is about your FTP, in three efforts that get shorter as your legs tire: fourteen and a half minutes, twelve, then nine and a half. The target stays the same, and the six easy minutes between let you start each one ready.',
    physiology: 'Your ability to ride at about your FTP more than once in a ride, with the last effort as strong as the first.', why: WHY_DESCENDING,
    blocks: [warm(15), ...descending('Threshold', [14.5, 12, 9.5], 0.99, easy(6)), cool(10)] }),
  lib({ id: 'lib-vo2-4x5', name: 'VO2max 4 × 5, fast starts', family: 'vo2max', phases: ['peak'], bases: ['power'],
    purpose: 'Four five-minute efforts above threshold with five minutes easy between. These are VO2max efforts: by the end of each one you are breathing very hard. On the trainer, the first minute of each is ridden harder than the rest.',
    physiology: 'How long you can keep riding when your breathing is close to its limit.', why: WHY_FAST_STARTS,
    blocks: [...warmFirm(15), fastStarts(4, 'VO2max', 5, easy(5)), cool(10)] }),

  // Tests
  // 29 Oct 2026 (Step 1): a real test. The player builds its own open-ended ramp from the step size the rider picks;
  // these blocks only give the plan's own sums a test to count. Every screen draws and measures the test as the player
  // lays it out (player/timeline, laidOut).
  lib({ id: 'lib-ramp', name: 'Ramp Test', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true, test: 'ramp',
    purpose: 'Start easy and ride harder every minute until you can’t hold it. Antogo works out your FTP from your best minute and offers to update it. If you wear a breathing sensor, it also finds your two breathing thresholds and suggests power, heart-rate and breathing zones from them. It ends when you stop, so the higher your FTP, the longer it takes: usually between 20 and 40 minutes, with its warm-up and cool-down. Ride it on the trainer.',
    physiology: 'Nothing: this is a measurement, not training. It gives your FTP and an estimate of your VO2max. With a breathing sensor, it also gives your two breathing thresholds, called VT1 and VT2.',
    blocks: [step(5, 0.46, { label: 'Warm up' }),step(1, 0.52), step(1, 0.58), step(1, 0.64), step(1, 0.7), step(1, 0.76), step(1, 0.82), step(1, 0.88), step(1, 0.94), step(1, 1.0), step(1, 1.06), step(1, 1.12), step(1, 1.18), step(1, 1.24), step(1, 1.3), step(1, 1.36), testCool(10)] }),
  // Build 1, Stage 3 (22 Dec 2026): the STC test. The player lays out its own steps from the rider's last ramp test
  // (player/stcTest); these blocks only draw the familiar shape in the Library and on the calendar. The two efforts are
  // ridden until the rider can't: their lengths here are never shown.
  lib({ id: 'lib-stc', name: 'STC test', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true, test: 'stc',
    purpose: 'Two efforts at one set wattage, with exactly 3 minutes easy between. The trainer holds the wattage; you ride each effort until you can’t. Antogo works out your verified FTP, your STC and your recovery. Ride it after a rest day, on a later day than your ramp test.',
    physiology: 'Nothing: this is a measurement, not training. It gives your Verified FTP, your Supra-Threshold Capacity (STC), which is how much work you can do above your FTP before you have to ease off, and how quickly that capacity returns.',
    blocks: [step(15, 0.5, { intensityHigh: 0.65, label: 'Warm up' }), step(10, 1.1, { label: 'First effort' }), step(3, 0.5, { label: 'Easy riding' }), step(6, 1.1, { label: 'Second effort' }), step(10, 0.47, { intensityHigh: 0.53, label: 'Cool down' })] }),
  // 7 Nov 2026 (Step 2c): the ride that gives Antogo the steady breathing it needs to find the first breathing
  // threshold, which a ramp cannot show with every strap. Nine 5-minute steps, one in the middle of each 5%-of-FTP
  // band from 50% to 95%; ridden twice on different days with the strap, it clears the history read's floors.
  lib({ id: 'lib-breath-steps', name: 'Breathing Steps', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true,
    purpose: 'Nine steady steps of five minutes, each a little harder, from easy to just under threshold, with a breathing sensor on. The ride has a set length of an hour. Antogo gathers your breathing at each effort to find your first breathing threshold, which a ramp often can’t show. Ride it twice on different days and Settings will show what it found. If the last two steps are too much on the day, end the ride after the seventh.',
    physiology: 'Nothing: this is mainly a measurement. It shows how your breathing changes over nine steady efforts, which is used to find your first breathing threshold (VT1). Most of it is also easy endurance riding.',
    blocks: [step(10, 0.5, { label: 'Warm up' }), step(5, 0.53, { label: 'Step 1' }), step(5, 0.58, { label: 'Step 2' }), step(5, 0.63, { label: 'Step 3' }), step(5, 0.68, { label: 'Step 4' }), step(5, 0.73, { label: 'Step 5' }), step(5, 0.78, { label: 'Step 6' }), step(5, 0.83, { label: 'Step 7' }), step(5, 0.88, { label: 'Step 8' }), step(5, 0.93, { label: 'Step 9' }), testCool(5)] }),
  lib({ id: 'lib-20min', name: 'FTP Test, 20 minutes', family: 'test', phases: ['any'], bases: ['power', 'hr'], test: '20min',
    purpose: 'A thorough warm-up with five hard minutes in it, then twenty minutes at the highest power you can hold evenly for the whole of it. A smart trainer lets go for those twenty minutes, and you set the power yourself with your gears. FTP is ninety-five percent of your average power, so a rider whose FTP is right averages about 102 to 108% of it: a guide for the start, not a target. If you train by heart rate, your average over the last fifteen minutes is a good value for your threshold heart rate. It takes more effort than the ramp test, and suits riders who can judge a steady pace.',
    physiology: 'Nothing: this is a measurement, not training. It gives your FTP and your threshold heart rate.',
    blocks: [step(15, 0.5, { intensityHigh: 0.65, label: 'Warm up' }), step(5, 1.05, { label: 'Hard five minutes' }), step(10, 0.5), st(20, TWENTY_MINUTE_GUIDE, { label: 'Test', cues: TWENTY_MINUTE_CUES }), testCool(10)] }),
  lib({ id: 'lib-lthr-30', name: 'Threshold heart-rate test, 30 minutes', family: 'test', phases: ['any'], bases: ['hr'], test: 'lthr',
    purpose: 'Thirty minutes at the hardest pace you can hold evenly, riding alone and without stopping. Wear a heart-rate sensor. Antogo averages your heart rate over the final twenty minutes: that is your threshold heart rate, also called LTHR. It shows you the number and asks before it uses it. Choose this test if you train by heart rate.',
    physiology: 'Nothing: this is a measurement, not training. It gives your threshold heart rate, which your heart-rate zones are set from.',
    blocks: [step(15, 0.5, { intensityHigh: 0.65, label: 'Warm up' }), step(30, 1.0, { label: 'Test', cues: [{ at: 0, text: 'The test. As hard as you can hold evenly to the end.' }, { at: 600, text: 'The last twenty minutes start now. Your average heart rate over them is your result.', kind: 'focus' }] }), testCool(10)] }),

  // 23 Oct 2026 (Batch 6, B6): lengths the planner asks for that the Library lacked, so plans can be built from named rides.
  lib({ id: 'lib-z2-105', name: 'Foundation 105, gentle waves of cadence', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'An hour and three quarters at one easy effort, in zone 2. The effort never changes; only how fast you pedal does. Eat something in the first half hour.',
    physiology: 'Your ability to stay comfortable on the bike for the better part of two hours, at an effort where you can still talk.', why: WHY_WAVES,
    blocks: [warm(10), ...waves(90), cool(5)] }),
  lib({ id: 'lib-ss-2x12', name: 'Sweet spot 2 × 12, building leg speed', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twelve-minute efforts at sweet spot, a firm effort just below your threshold, in a ride of fifty minutes. There is enough hard riding here to count, and the whole ride fits in under an hour.',
    physiology: 'The power you can hold on a steady climb or into a headwind, worked on in a small amount of time.', why: WHY_BUILDING,
    blocks: [warm(10), building(2, 'Sweet spot', 12, 0.92, easy(4)), cool(8)] }),
  lib({ id: 'lib-tempo-2x12', name: 'Tempo 2 × 12, building leg speed', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twelve-minute efforts at tempo in forty-five minutes. Tempo is comfortably hard: your breathing is deeper, but you are in control of it and can speak in short sentences.',
    physiology: 'A brisk pace you can hold without strain. Each effort also ends with faster pedaling, so you practice keeping your power up as your legs speed up.', why: WHY_BUILDING,
    blocks: [warm(10), building(2, 'Tempo', 12, 0.805, easy(4)), cool(3)] }),
  lib({ id: 'lib-thr-3x6', name: 'Threshold 3 × 6', family: 'threshold', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Three six-minute efforts at threshold, which is about your FTP, in forty-five minutes. Six minutes is short enough to learn how a hard, steady effort should feel.',
    physiology: 'Your FTP, the highest power you can hold steadily, and your sense of what that effort feels like.',
    blocks: [warm(10), rep(3, 'Threshold', st(6, 0.975), easy(3)), cool(8)] }),
  // 23 Oct 2026 (Batch 6, B2.5): hard rides that work by heart rate, so a rider training by heart rate
  // is never handed a power-only session. Efforts long enough for the heart rate to get there.
  lib({ id: 'lib-vo2-hr-4x4', name: 'VO2max 4 × 4 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Four four-minute efforts above threshold for a rider who trains by heart rate. These are VO2max efforts, which leave you breathing very hard. Start each one firmly and hold it. Your heart rate takes a minute or more to catch up, so do not chase it.',
    physiology: 'How much oxygen your heart and lungs can deliver when you ride hard for several minutes.', why: 'All four efforts ask for the same power. Your heart rate needs most of the four minutes to climb to its target, and a change of effort on the way would hide how high it has reached.',
    blocks: [...warmFirm(10), rep(4, 'VO2max', st(4, 1.105), easy(4)), st(10, 0.66, { label: 'Zone 2' }), cool(8)] }),
  lib({ id: 'lib-vo2-hr-5x5', name: 'VO2max 5 × 5 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Five five-minute VO2max efforts, which leave you breathing very hard. Five minutes gives your heart rate time to climb to its target and stay there. Easy zone 2 riding follows.',
    physiology: 'Your ability to ride for minutes at a time with your heart and breathing close to their limit.',
    blocks: [...warmFirm(10), rep(5, 'VO2max', st(5, 1.095, { label: 'VO2max', cues: [{ at: 0, text: 'Go to the target at once and hold it. Heart rate takes a minute or more to catch up.' }, { at: 0, text: 'The last one. The same as the others.', rep: 'last' }, { at: -60, text: 'Last minute. Hold it even.' }] }), easy(5)), st(20, 0.66, { label: 'Zone 2' }), cool(10)] }),
  lib({ id: 'lib-anaerobic-hr', name: 'Anaerobic 6 × 2 by heart rate', family: 'anaerobic', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Six two-minute efforts well above threshold with four minutes easy between. Heart rate takes most of two minutes to climb, so it reaches its range only near the end: start firmly and keep the effort even from the first minute to the last.',
    physiology: 'The power you can hold for about two minutes, well above what you could keep up for longer. A short, steep hill asks for it.',
    blocks: [...warmFirm(12), rep(6, 'Anaerobic', st(2, 1.25), easy(4)), st(4, 0.62, { label: 'Zone 2' }), cool(8)] }),
  // 30 Oct 2026 (the plan engine, from the sweep): short hard rides for 45-minute days, by heart rate and by power.
  lib({ id: 'lib-vo2-hr-45', name: 'Short VO2max 4 × 4 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Four four-minute VO2max efforts in forty-five minutes, for a rider who trains by heart rate. They are hard enough that you can say only a word or two. Start each one firmly and hold it; your heart rate takes a minute or more to catch up.',
    physiology: 'Your body’s ability to take in and use oxygen, in a ride short enough for a busy day.',
    blocks: [...warmFirm(10), rep(4, 'VO2max', st(4, 1.13), easy(3)), cool(7)] }),
  lib({ id: 'lib-anaerobic-45', name: 'Short anaerobic 6 × 1', family: 'anaerobic', phases: ['peak'], bases: ['power'],
    purpose: 'Six one-minute efforts far above your threshold in forty-five minutes, with three minutes easy between. The rests are not quite long enough to recover completely, so the last two efforts will feel harder than the first two.',
    physiology: 'The power you can hold for one very hard minute, and your ability to do it again before you have fully recovered.',
    blocks: [...warmFirm(12), rep(6, 'Anaerobic', st(1, 1.35), easy(3)), cool(9)] }),
  lib({ id: 'lib-anaerobic-hr-45', name: 'Short anaerobic 5 × 2 by heart rate', family: 'anaerobic', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Five two-minute efforts well above threshold in forty-five minutes. Heart rate takes most of two minutes to climb, so it reaches its range only near the end: start firmly and keep the effort even from the first minute to the last.',
    physiology: 'Your ability to ride very hard for two minutes and be ready to do it again after three easy ones.',
    blocks: [...warmFirm(10), rep(5, 'Anaerobic', st(2, 1.25), easy(3)), cool(10)] }),
];

/** A ride's cues, and those of the road version it carries, if it has one. */
const spoken = (w: Workout, how: (w: Workout) => Workout): Workout => ({ ...how(w), ...(w.road ? { road: how({ ...w, blocks: w.road }).blocks } : {}) });

/** The whole library: core sessions, trail-shaped outdoor rides, indoor short forms (every step given a cue), the two batches of 9–10 Nov, the twelve families, the rides of 24 Dec 2026 for riders with a small STC, and batch 4 of the same day, which the app does not propose yet. */
export const LIBRARY: Workout[] = [...[...[...CORE, ...OUTDOOR, ...INDOOR].map((w) => {
  const place = RIDE_NAMES[w.id];
  return spoken(withTags(place ? { ...w, name: place, subtitle: w.name } : w), withAutoCues);
}), ...BATCH1, ...BATCH2].map((w) => spoken(w, withCueKinds)), ...GUIDE_RIDES, ...BATCH3.map((w) => spoken(w, withCueKinds)), ...BATCH4.map((w) => spoken(w, withCueKinds))];

export function libraryById(id: string): Workout | undefined {
  return LIBRARY.find((w) => w.id === idNow(id));
}

export const FAMILY_LABEL: Record<Workout['family'], string> = {
  recovery: 'Recovery',
  endurance: 'Endurance',
  tempo: 'Tempo',
  sweetspot: 'Sweet spot',
  threshold: 'Threshold',
  vo2max: 'VO2max',
  anaerobic: 'Anaerobic',
  test: 'Test',
};

/** The name a ride of a kind of test goes by: this ride's own where a test of the Library has it (there are two 20-minute tests), else the first's. */
export const testNameFor = (kind: NonNullable<Workout['test']>, name: string): string =>
  LIBRARY.find((x) => x.test === kind && x.name.trim().toLowerCase() === name.trim().toLowerCase())?.name ?? LIBRARY.find((x) => x.test === kind)!.name;
