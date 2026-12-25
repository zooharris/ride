import type { Workout, WorkoutStep } from '../engine/types';
import { BOTH, POWER, ride } from './batch1';
import { allOut, cool, easy, easySecs, lastMinute, lastRep, rep, secs, st, warm, warmFirm, z2, type Cue } from './write';

/**
 * Rides for the days the Library had too few for (Build 2, Stage C, 24 Dec 2026). A plan now chooses no ride that would
 * use more than three quarters of a rider's STC (engine/stcRule), and for riders with a small one hardly any VO2max or
 * anaerobic ride was left; days of 45 minutes were short of rides of every hard kind for everyone. library/coverage
 * says what a plan can ask for, and its test holds the Library to three rides for each.
 *
 * The hard ones follow what a small STC allows: a little less far above threshold, each effort short, and enough easy
 * riding after it that the next one starts fresh. They are rides in their own right, the same for everyone.
 *
 * The planner chooses them only for a rider whose STC is measured (ADDED_FOR_STC), but for the eight that every rider's
 * short days were missing (SHORT_DAYS), which any plan built since may use, so no other plan moves because the
 * Library grew. Names follow the Virginia pool: places for everyday rides, mountains and gaps for the hard ones,
 * landmarks for sprint days.
 */

const say = (text: string): Cue => ({ at: 0, text });
const at = (seconds: number, text: string): Cue => ({ at: seconds, text });
const rec = (minutes: number, text = 'Recover. Pedal easily, and let your breathing settle.'): WorkoutStep => easy(minutes, { label: 'Recover', cues: [say(text)] });
const LAST = lastRep('The last one. Finish it as well as the first.');
/** A sprint and the easy riding that fills the rest of its minutes. */
const sprint = (seconds: number, minutes: number, go: string, off = 'Easy. Let your legs recover completely.', last = 'The last sprint. As quick as the first.'): WorkoutStep[] => [
  allOut(seconds, 'Sprint, all out', [say(go), lastRep(last)]),
  easySecs(minutes * 60 - seconds, { label: 'Easy', cues: [say(off)] })];

export const BATCH3: Workout[] = [
  // ── VO2max, 45 minutes ───────────────────────────────────────────────────
  ride({ id: 'c-vo2-4x2', name: 'Strickler Knob', subtitle: 'Short VO2max 4 × 2, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'Four two-minute efforts a little above threshold, enough to make you breathe deeply, with five minutes easy between. The long rests let you ride every one well. It is a gentle way to add to your time above FTP on a short day. If you ride by heart rate, start these by feel: two minutes is too short for it to reach the target.',
    physiology: 'The oxygen your body can use at a hard effort, in pieces short enough that you can repeat them well.',
    blocks: [warm(12), rep(3, 'VO2max', st(2, 1.07, { label: 'VO2max', cues: [say('Go: two minutes hard. Reach the target quickly, then hold it even.')] }), rec(5, 'Recover. Five easy minutes, so the next one starts fresh.')),
      st(2, 1.07, { label: 'VO2max', cues: [say('The last one. Finish it as well as the first.')] }), cool(10)] }),
  ride({ id: 'c-vo2-5x2', name: 'Duncan Knob', subtitle: 'Hill repeats 5 × 2, seated, big gear', family: 'vo2max', bases: BOTH,
    purpose: 'Five two-minute climbs a little over threshold, seated in a big gear at about 75 rpm, with four and a half minutes easy between. Your breathing gets deep, and the slower cadence makes your legs push harder too. If you ride by heart rate, start these by feel: two minutes is too short for it to reach the target.',
    physiology: 'The strength and breathing to get up a short, steep hill without standing.',
    blocks: [warm(10), rep(4, 'Hill repeats', st(2, 1.06, { label: 'Climb', cadence: 75, cues: [say('A short climb: seated, about 75 rpm, just over threshold.')] }), rec(4.5, 'Back down the hill. Easy, in a light gear.')),
      st(2, 1.06, { label: 'Climb', cadence: 75, cues: [say('The last climb. Same gear, same pressure, to the top.')] }), cool(7)] }),
  ride({ id: 'c-vo2-3222', name: 'Kennedy Peak', subtitle: 'Short VO2max 3-2-2-2, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'One three-minute effort just over threshold while your legs are fresh, then three of two minutes, with five minutes easy between. They are at the lower end of VO2max: by the end of each you are breathing deeply, but could go on. If you ride by heart rate, start the two-minute efforts by feel: two minutes is too short for it to reach the target.',
    physiology: 'Your ability to ride a little above threshold for two or three minutes, with enough rest to do each effort properly.',
    blocks: [warm(10), st(3, 1.06, { label: 'VO2max, longest', cues: [say('The longest one first. Settle just over threshold and stay even.'), lastMinute('Last minute. Keep the shoulders loose.')] }), rec(5),
      rep(2, 'VO2max', st(2, 1.06, { label: 'VO2max', cues: [say('Two minutes now, at the same target.')] }), rec(5)),
      st(2, 1.06, { label: 'VO2max', cues: [say('The last two minutes. Even to the end.')] }), cool(11)] }),
  ride({ id: 'c-vo2-30-30', name: 'Buzzard Rock', subtitle: 'Gentle 30/30s, three short sets', family: 'vo2max', bases: POWER,
    purpose: 'Three sets of six rounds: thirty seconds a little over threshold, thirty seconds easy. With as much rest as effort, each set averages about the effort of tempo riding: your breathing gets deeper, but stays under control. It is a good first try at efforts this short.',
    physiology: 'A feel for riding above threshold, in efforts of only half a minute.',
    blocks: [warm(10), ...[1, 2, 3].flatMap((k) => [
      rep(6, `Set ${k}`, secs(30, 1.08, { label: 'On', cues: [say('On. Over threshold, quick and smooth.')] }), easySecs(30, { label: 'Off', cues: [say('Off. Push very lightly, but keep your legs turning.')] })),
      ...(k < 3 ? [easy(5, { label: 'Between sets', cues: [say('Easy between sets. Drink, and loosen the shoulders.')] })] : [])]), cool(7)] }),
  ride({ id: 'c-vo2-10x1', name: 'Big Schloss', subtitle: 'Short VO2max 10 × 1', family: 'vo2max', bases: POWER,
    purpose: 'Ten one-minute VO2max efforts, a little over threshold, with two minutes easy between. A minute at this effort is brisk, not exhausting, so all ten can be good ones.',
    physiology: 'The oxygen your body can use at a hard effort, built up a minute at a time.',
    blocks: [warm(10), rep(9, 'VO2max', st(1, 1.08, { label: 'VO2max', cues: [say('One minute over threshold. Smooth from the first stroke.')] }), rec(2, 'Two minutes easy.')),
      st(1, 1.08, { label: 'VO2max', cues: [say('Number ten. As smooth as the first.')] }), cool(7)] }),

  // ── VO2max, an hour and more ─────────────────────────────────────────────
  ride({ id: 'c-vo2-5x3', name: 'Tibbet Knob', subtitle: 'VO2max 5 × 3, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'Five three-minute VO2max efforts, hard enough that you speak only in short phrases, with five minutes easy between. Three minutes gives your heart and lungs time to catch up with your legs, and the long rests let you do it five times.',
    physiology: 'How much oxygen your heart and lungs can supply to your legs during a hard effort.',
    blocks: [warm(15), rep(5, 'VO2max', st(3, 1.07, { label: 'VO2max', cues: [say('Three minutes above threshold. Build to it over the first few strokes.'), LAST, lastMinute('Last minute. Breathe out fully.')] }), rec(5)), cool(5)] }),
  ride({ id: 'c-vo2-30-30-60', name: 'Compton Peak', subtitle: 'Gentle 30/30s, four sets of eight', family: 'vo2max', bases: POWER,
    purpose: 'Four sets of eight rounds: thirty seconds a little over threshold, thirty seconds easy. No single effort is very hard, and each set averages about the effort of tempo riding. The work is in the number: there are thirty-two.',
    physiology: 'Your ability to go over threshold and back many times in one ride, in efforts of only thirty seconds.',
    blocks: [warm(10), ...[1, 2, 3, 4].flatMap((k) => [
      rep(8, `Set ${k}`, secs(30, 1.08, { label: 'On', cues: [say('On. Over threshold, quick and smooth.')] }), easySecs(30, { label: 'Off', cues: [say('Off. Push very lightly, but keep your legs turning.')] })),
      ...(k < 4 ? [easy(4, { label: 'Between sets', cues: [say('Four easy minutes. The next set asks the same.')] })] : [])]), cool(6)] }),
  ride({ id: 'c-vo2-endurance-90', name: 'Turk Mountain', subtitle: 'Endurance 90 with VO2max 6 × 2', family: 'vo2max', bases: BOTH,
    purpose: 'Ninety minutes of mostly easy zone 2 riding with a two-minute VO2max effort every ten minutes. Each makes you breathe deeply, and the eight easy minutes that follow give you time to recover before the next. If you ride by heart rate, start these by feel: two minutes is too short for it to reach the target.',
    physiology: 'Your endurance, and your ability to ride hard for a short time and then settle back into an easy pace.',
    blocks: [warm(12), rep(6, 'Every ten minutes', st(2, 1.07, { label: 'VO2max', cues: [say('Two minutes above threshold, like a short, firm climb.'), LAST] }), z2(8, { cues: [say('Back to zone 2. Let the breathing come down as you ride.')] })), cool(18)] }),

  ride({ id: 'c-vo2-thr-75', name: 'Neighbor Mountain', subtitle: 'VO2max 4 × 2, then threshold 2 × 10', family: 'vo2max', bases: BOTH,
    purpose: 'Four two-minute VO2max efforts that make you breathe deeply, while your legs are fresh, then two ten-minute efforts at threshold, which is about your FTP. The long rests in the first part save your legs for the second. If you ride by heart rate, start the two-minute efforts by feel: two minutes is too short for it to reach the target.',
    physiology: 'Two abilities in one ride: riding a little above threshold for a couple of minutes, and holding a hard, steady effort for ten.',
    blocks: [warm(12), rep(4, 'VO2max', st(2, 1.07, { label: 'VO2max', cues: [say('Two minutes above threshold. Quick to the target, then even.'), lastRep('The last two-minute effort. Finish it as well as the first.')] }), rec(5, 'Recover. Five easy minutes.')),
      rep(2, 'Threshold', st(10, 0.98, { label: 'Threshold', cues: [say('Threshold now: hard and steady. Settle into it.'), lastMinute('Last minute. Hold it even.')] }), rec(4)), cool(7)] }),
  ride({ id: 'c-vo2-ss-75', name: 'Knob Mountain', subtitle: 'VO2max 5 × 2, then 20 at sweet spot', family: 'vo2max', bases: BOTH,
    purpose: 'Five two-minute VO2max efforts that make you breathe deeply, then twenty steady minutes at sweet spot, a firm effort just below your threshold. The second part asks you to settle down and hold one pace. If you ride by heart rate, start the two-minute efforts by feel: two minutes is too short for it to reach the target.',
    physiology: 'Your ability to ride hard for two minutes at a time, and then hold a firm effort on legs that have already worked.',
    blocks: [warm(12), rep(5, 'VO2max', st(2, 1.06, { label: 'VO2max', cues: [say('Lift over threshold for two minutes. Deep, steady breaths.'), lastRep('The last two-minute effort. Finish it as well as the first.')] }), rec(4.5, 'Recover. Easy, until your breathing settles.')),
      st(20, 0.91, { label: 'Sweet spot', cues: [say('Twenty minutes of sweet spot. Find a rhythm and stay in it.'), at(600, 'Halfway. Relax your hands and shoulders.'), lastMinute('Last minute. Steady to the end.')] }), cool(10.5)] }),
  ride({ id: 'c-vo2-long-150', name: 'Mount Pleasant', subtitle: 'Long 2:30 with VO2max 6 × 2', family: 'vo2max', bases: BOTH,
    purpose: 'Two and a half hours, mostly easy zone 2, with six two-minute climbs above threshold in the middle hour and twenty minutes at tempo, a comfortably hard effort, near the end. The hard efforts are short and well apart. If you ride by heart rate, start the two-minute efforts by feel: two minutes is too short for it to reach the target.',
    physiology: 'Your endurance on a long ride with hills, and your ability to ride briskly near the end of it.',
    blocks: [warm(15), z2(25, { cues: [say('Zone 2. Easy and steady; start eating in the first half hour.')] }),
      rep(6, 'Every ten minutes', st(2, 1.07, { label: 'VO2max', cues: [say('A short, firm climb: two minutes above threshold.'), lastRep('The last short climb. Finish it as well as the first.')] }), z2(8, { cues: [say('Back to zone 2. Let the breathing come down as you ride.')] })),
      st(20, 0.81, { label: 'Tempo', cues: [say('Tempo for twenty minutes. Brisk, smooth, breathing under control.'), lastMinute('Last minute of tempo.')] }),
      z2(20, { cues: [say('Zone 2 for the way home. Drink, and keep the pedals turning.')] }), cool(10)] }),

  // ── Sprints and short efforts ────────────────────────────────────────────
  ride({ id: 'c-sprint-8x6', name: 'Sky Meadows', subtitle: 'Sprints 8 × 6 seconds', family: 'anaerobic', bases: BOTH,
    purpose: 'Eight all-out sprints of six seconds, each followed by nearly three minutes easy. Six seconds is over before your legs tire, so every sprint can be as fast as you are able to go.',
    physiology: 'How quickly your legs can go from easy pedaling to full power.',
    blocks: [...warmFirm(12), rep(8, 'Sprints', ...sprint(6, 3, 'Sprint! Six seconds, as quick as you can.')), cool(9)] }),
  ride({ id: 'c-sprint-6x8', name: 'Belle Grove', subtitle: 'Sprints 6 × 8 seconds from a slow roll', family: 'anaerobic', bases: BOTH,
    purpose: 'Six all-out sprints of eight seconds from a slow roll in a bigger gear, about four minutes apart. Because you start slowly, you have to push hard before your legs can turn quickly.',
    physiology: 'How hard you can push in the first moments of a sprint, before the bike is moving fast.',
    blocks: [...warmFirm(12), rep(6, 'Sprints', ...sprint(8, 4, 'From a slow roll in a bigger gear: push as hard as you can until your legs turn fast.', 'Easy, in a lighter gear. Let your legs recover.')), cool(9)] }),
  ride({ id: 'c-sprint-2x4x6', name: 'Ferry Farm', subtitle: 'Sprints, two sets of 4 × 6 seconds', family: 'anaerobic', bases: BOTH,
    purpose: 'Two sets of four all-out sprints of six seconds: the first set seated, the second standing, with a longer easy spell between. You learn how each position feels at full power.',
    physiology: 'Your sprint, both seated and standing, so that you can use whichever the moment calls for.',
    blocks: [...warmFirm(12), rep(4, 'Seated sprints', ...sprint(6, 3, 'Sprint, seated! Hold the bars firmly and spin it up.', undefined, 'The last seated sprint. As quick as the first.')), easy(3, { label: 'Between sets', cues: [say('Three more easy minutes. The next four are standing.')] }),
      rep(4, 'Standing sprints', ...sprint(6, 3, 'Sprint, standing! Drive down through each stroke.', undefined, 'The last standing sprint. As quick as the first.')), cool(6)] }),
  ride({ id: 'c-an-14x20', name: 'Veach Gap', subtitle: 'Short pushes 14 × 20 seconds', family: 'anaerobic', bases: POWER,
    purpose: 'Fourteen quick twenty-second pushes above threshold, one every three minutes. It is the kind of effort that closes a gap to another rider or gets you over the top of a rise. You have time to be ready for each one.',
    physiology: 'Your ability to speed up sharply for a few seconds, many times in one ride.',
    blocks: [...warmFirm(12), rep(14, 'Pushes', secs(20, 1.29, { label: 'Push', cues: [say('Push! Twenty quick, strong seconds.'), LAST] }), easySecs(160, { label: 'Easy', cues: [say('Easy. Let your legs recover before the next one.')] })), cool(6)] }),

  ride({ id: 'c-sprint-ss-70', name: 'Kenmore', subtitle: 'Sprints 6 × 8 s, then sweet spot 2 × 12', family: 'anaerobic', bases: BOTH,
    purpose: 'Six all-out sprints of eight seconds on fresh legs, then two twelve-minute efforts at sweet spot, a firm effort just below your threshold. The fast work comes first because sprints need fresh legs.',
    physiology: 'The speed of your sprint, then the power you can hold on a steady effort.',
    blocks: [...warmFirm(12), rep(6, 'Sprints', ...sprint(8, 3, 'Sprint! Eight seconds, as fast as you can.')),
      rep(2, 'Sweet spot', st(12, 0.91, { label: 'Sweet spot', cues: [say('Sweet spot: firm and smooth, at an effort you can keep up.'), lastMinute('Last minute. Keep it even.')] }), rec(4)), cool(8)] }),

  // ── Threshold, sweet spot and tempo, 45 minutes ──────────────────────────
  ride({ id: 'c-thr-2x9', name: 'Mill Mountain', subtitle: 'Threshold 2 × 9', family: 'threshold', bases: BOTH,
    purpose: 'Two nine-minute efforts at threshold, which is about your FTP, with five minutes easy between. That is eighteen minutes of hard, steady riding in a forty-five-minute ride.',
    physiology: 'Your FTP, the highest power you can hold steadily, worked on in a short ride.',
    blocks: [warm(12), st(9, 0.99, { label: 'Threshold', cues: [say('Threshold: hard and steady. Settle in over the first minute.'), lastMinute('Last minute. Hold it even.')] }), rec(5),
      st(9, 0.99, { label: 'Threshold', cues: [say('The second one. The same effort as the first.'), lastMinute('Last minute. Hold it to the end.')] }), cool(10)] }),
  ride({ id: 'c-thr-4x4', name: 'Signal Hill', subtitle: 'Threshold 4 × 4, short rests', family: 'threshold', bases: BOTH,
    purpose: 'Four four-minute efforts at threshold, which is about your FTP, with only two minutes easy between. No effort is long, but you start each one before you have fully recovered.',
    physiology: 'Your ability to hold a hard, steady effort when the rests are short.',
    blocks: [warm(12), rep(3, 'Threshold', st(4, 0.99, { label: 'Threshold', cues: [say('Four minutes at threshold. Smooth pressure, quiet shoulders.')] }), rec(2, 'Two minutes easy. The rest is short on purpose.')),
      st(4, 0.99, { label: 'Threshold', cues: [say('The last four minutes. Hold the same power.')] }), cool(11)] }),
  ride({ id: 'c-ss-2x11', name: 'Haymarket', subtitle: 'Sweet spot 2 × 11', family: 'sweetspot', bases: BOTH,
    purpose: 'Two eleven-minute efforts at sweet spot, a firm effort just below your threshold, with four minutes easy between. It fits a lunch hour, and you should finish feeling that you could have done a third.',
    physiology: 'The power you can hold steadily, at an effort that does not take long to recover from.',
    blocks: [warm(10), st(11, 0.91, { label: 'Sweet spot', cues: [say('Sweet spot: firm, but an effort you can keep up. Relax your hands.'), at(330, 'Halfway. Breathing deep and regular.')] }), rec(4),
      st(11, 0.91, { label: 'Sweet spot', cues: [say('The second one. Find the same rhythm.'), lastMinute('Last minute. Steady to the end.')] }), cool(9)] }),
  ride({ id: 'c-ss-1x22', name: 'Rectortown', subtitle: 'Sweet spot 22 straight', family: 'sweetspot', bases: BOTH,
    purpose: 'One steady effort of twenty-two minutes at sweet spot, a firm effort just below your threshold, with no break in it. Start gently and let your breathing settle.',
    physiology: 'Your ability to hold one firm effort without a rest and keep your attention on it.',
    blocks: [warm(12), st(22, 0.91, { label: 'Sweet spot', cues: [say('One long effort. Start gently and take your time reaching the target.'), at(420, 'A third done. Eyes up, shoulders down.'), at(900, 'Seven minutes to go. Same pressure, smooth circles.'), lastMinute('Last minute. Even to the end.')] }), cool(11)] }),
  ride({ id: 'c-ss-4x5', name: 'Flint Hill', subtitle: 'Sweet spot 4 × 5, slow and quick legs', family: 'sweetspot', bases: BOTH,
    purpose: 'Four five-minute efforts at sweet spot, a firm effort just below your threshold, taking turns between a big gear at about 75 rpm and a light one at about 95. The effort is the same in both.',
    physiology: 'The power you can hold steadily, and your ability to make it by pushing harder or by pedaling faster.',
    blocks: [warm(10), rep(2, 'Two gears',
      st(5, 0.91, { label: 'Sweet spot, big gear', cadence: 75, cues: [say('Big gear, about 75 rpm. Push through the whole stroke, seated.')] }), rec(3),
      st(5, 0.91, { label: 'Sweet spot, quick legs', cadence: 95, cues: [say('Lighter gear, about 95 rpm. The same effort, quicker feet.')] }), rec(3)), cool(3)] }),
  ride({ id: 'c-tempo-1x26', name: 'Sperryville', subtitle: 'Tempo 26 straight', family: 'tempo', bases: BOTH,
    purpose: 'Twenty-six minutes at tempo without a break. Tempo is comfortably hard: brisk and steady, with breathing you control. It is a good use of a short day.',
    physiology: 'Your ability to settle into a brisk pace and stay there.',
    blocks: [warm(10), st(26, 0.81, { label: 'Tempo', cues: [say('Tempo: brisk, with breathing you control. You could talk in short sentences.'), at(780, 'Halfway. Check your grip, and drink.'), lastMinute('Last minute. Keep it smooth to the end.')] }), cool(9)] }),
  ride({ id: 'c-tempo-3x8', name: 'Markham', subtitle: 'Tempo 3 × 8, quicker each time', family: 'tempo', bases: BOTH,
    purpose: 'Three eight-minute efforts at tempo, a comfortably hard effort, each at a quicker cadence than the last: about 80, 90 and 100 rpm. The power stays the same, so change to an easier gear each time.',
    physiology: 'Your ability to hold a brisk pace, and to make the same power at slower and faster cadences.',
    blocks: [warm(10), st(8, 0.81, { label: 'Tempo, 80 rpm', cadence: 80, cues: [say('Tempo in a bigger gear, about 80 rpm. Steady pressure.')] }), rec(3),
      st(8, 0.81, { label: 'Tempo, 90 rpm', cadence: 90, cues: [say('The same effort at about 90 rpm.')] }), rec(3),
      st(8, 0.81, { label: 'Tempo, 100 rpm', cadence: 100, cues: [say('About 100 rpm to finish. Keep your hips still. The effort does not go up.')] }), cool(5)] }),

  // ── Easy, half an hour ───────────────────────────────────────────────────
  ride({ id: 'c-z2-30', name: 'Hume', subtitle: 'Endurance 30', family: 'endurance', bases: BOTH,
    purpose: 'Half an hour of easy zone 2 riding for a day with no more time than that. You should be able to talk the whole way. A short ride still adds a little to your endurance.',
    physiology: 'Your endurance, a little at a time, and the habit of riding even when you are busy.',
    blocks: [warm(6), z2(20, { cues: [say('Zone 2. Easy enough to talk the whole way.'), at(600, 'Halfway. Keep it easy; there is nothing to prove today.')] }), cool(4)] }),
];

/** The Library ids the app proposes only to a rider whose STC is measured (engine/stcRule). */
export const ADDED_FOR_STC: ReadonlySet<string> = new Set(BATCH3.map((w) => w.id));

/**
 * Elden Street, thirty easy minutes in three cadences, was for the trainer until Fort Hunt became a ride of twenty (24 Dec
 * 2026) and left two rides for half an hour outdoors. A plan takes it outdoors only for a day that short, so no other day's
 * choice, and no plan already placed, is touched. A rider can ride it anywhere.
 */
export const OUTDOORS_ON_SHORT_DAYS = new Set(['in-recovery-30']);

/**
 * The eight of them written for days every rider has: threshold, sweet spot and tempo in 45 minutes, endurance in 30. A
 * plan built from 24 Dec 2026 on may give them to any rider, on a day as short as they are (engine/shop, forDay).
 */
export const SHORT_DAYS: ReadonlySet<string> = new Set(['c-thr-2x9', 'c-thr-4x4', 'c-ss-2x11', 'c-ss-1x22', 'c-ss-4x5', 'c-tempo-1x26', 'c-tempo-3x8', 'c-z2-30']);
