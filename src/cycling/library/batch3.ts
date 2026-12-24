import type { Workout, WorkoutStep } from '../engine/types';
import { BOTH, POWER, ride } from './batch1';
import { allOut, cool, easy, easySecs, lastMinute, lastRep, rep, secs, st, warm, z2, type Cue } from './write';

/**
 * Rides for the days the Library had too few for (Build 2, Stage C, 24 Dec 2026). A plan now chooses no ride that would
 * use more than three quarters of a rider's STC (engine/stcRule), and for riders with a small one hardly any VO2max or
 * anaerobic ride was left; days of 45 minutes were short of rides of every hard kind for everyone. library/coverage
 * says what a plan can ask for, and its test holds the Library to three rides for each.
 *
 * The hard ones follow what a small STC allows: a little less far above threshold, each effort short, and enough easy
 * riding after it that the next one starts fresh. They are rides in their own right, the same for everyone.
 *
 * The planner chooses them only for a rider whose STC is measured (ADDED_FOR_STC), so no other plan moves because the
 * Library grew. Names follow the Virginia pool: places for everyday rides, mountains and gaps for the hard ones,
 * landmarks for sprint days.
 */

const say = (text: string): Cue => ({ at: 0, text });
const at = (seconds: number, text: string): Cue => ({ at: seconds, text });
const rec = (minutes: number, text = 'Recover. Easy spin, and let the breathing settle.'): WorkoutStep => easy(minutes, { label: 'Recover', cues: [say(text)] });
const LAST = lastRep('The last one. Finish it as well as the first.');
/** A sprint and the easy riding that fills the rest of its minutes. */
const sprint = (seconds: number, minutes: number, go: string, off = 'Easy. Let the legs come all the way back.'): WorkoutStep[] => [
  allOut(seconds, 'Sprint, all out', [say(go), lastRep('The last sprint. As quick as the first.')]),
  easySecs(minutes * 60 - seconds, { label: 'Easy', cues: [say(off)] })];

export const BATCH3: Workout[] = [
  // ── VO2max, 45 minutes ───────────────────────────────────────────────────
  ride({ id: 'c-vo2-4x2', name: 'Strickler Knob', subtitle: 'Short VO2max 4 × 2, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'Four two-minute efforts above threshold with five minutes easy after each. The long rests let every effort be a good one, so a short day still holds real VO2max work.',
    physiology: 'Maximal oxygen uptake, in efforts short enough to repeat well.',
    blocks: [warm(12), rep(3, 'VO2max', st(2, 1.07, { label: 'VO2max', cues: [say('Go: two minutes hard. Reach the target quickly, then hold it even.')] }), rec(5, 'Recover. Five easy minutes, so the next one starts fresh.')),
      st(2, 1.07, { label: 'VO2max', cues: [say('The last one. Finish it as well as the first.')] }), cool(10)] }),
  ride({ id: 'c-vo2-5x2', name: 'Duncan Knob', subtitle: 'Hill repeats 5 × 2, seated, big gear', family: 'vo2max', bases: BOTH,
    purpose: 'Five two-minute climbs a clear step over threshold, seated in a big gear at about 75 rpm, with four and a half minutes easy between. The slower cadence puts more of the work on the legs, as a short steep road does.',
    physiology: 'Time above threshold, with force on the pedals.',
    blocks: [warm(10), rep(4, 'Hill repeats', st(2, 1.06, { label: 'Climb', cadence: 75, cues: [say('A short climb: seated, about 75 rpm, just over threshold.')] }), rec(4.5, 'Back down the hill. Easy, in a light gear.')),
      st(2, 1.06, { label: 'Climb', cadence: 75, cues: [say('The last climb. Same gear, same pressure, to the top.')] }), cool(7)] }),
  ride({ id: 'c-vo2-3222', name: 'Kennedy Peak', subtitle: 'Short VO2max 3-2-2-2, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'One three-minute effort just over threshold while the legs are fresh, then three of two minutes, with five minutes easy between. The longest comes first, when you have the most to give.',
    physiology: 'Maximal oxygen uptake, with full recovery between efforts.',
    blocks: [warm(10), st(3, 1.06, { label: 'VO2max, longest', cues: [say('The longest one first. Settle just over threshold and stay even.'), lastMinute('Last minute. Keep the shoulders loose.')] }), rec(5),
      rep(2, 'VO2max', st(2, 1.06, { label: 'VO2max', cues: [say('Two minutes now, at the same target.')] }), rec(5)),
      st(2, 1.06, { label: 'VO2max', cues: [say('The last two minutes. Even to the end.')] }), cool(11)] }),
  ride({ id: 'c-vo2-30-30', name: 'Buzzard Rock', subtitle: '30/30s, three short sets', family: 'vo2max', bases: POWER,
    purpose: 'Three sets of six rounds: thirty seconds over threshold, thirty seconds easy. The rests are too short for breathing to settle, so it stays high for the whole set while each effort stays manageable.',
    physiology: 'Time at a high oxygen uptake, in small pieces.',
    blocks: [warm(10), ...[1, 2, 3].flatMap((k) => [
      rep(6, `Set ${k}`, secs(30, 1.08, { label: 'On', cues: [say('On. Over threshold, quick and smooth.')] }), easySecs(30, { label: 'Off', cues: [say('Off. Soft pedals, keep them turning.')] })),
      ...(k < 3 ? [easy(5, { label: 'Between sets', cues: [say('Easy between sets. Drink, and loosen the shoulders.')] })] : [])]), cool(7)] }),
  ride({ id: 'c-vo2-10x1', name: 'Big Schloss', subtitle: 'Short VO2max 10 × 1', family: 'vo2max', bases: POWER,
    purpose: 'Ten one-minute efforts over threshold with two minutes easy between. A minute is long enough to raise the breathing and short enough to stay sharp, so ten good ones fit in a short day.',
    physiology: 'Maximal oxygen uptake, built up a minute at a time.',
    blocks: [warm(10), rep(9, 'VO2max', st(1, 1.08, { label: 'VO2max', cues: [say('One minute over threshold. Smooth from the first stroke.')] }), rec(2, 'Two minutes easy.')),
      st(1, 1.08, { label: 'VO2max', cues: [say('Number ten. As smooth as the first.')] }), cool(7)] }),

  // ── VO2max, an hour and more ─────────────────────────────────────────────
  ride({ id: 'c-vo2-5x3', name: 'Tibbet Knob', subtitle: 'VO2max 5 × 3, long rests', family: 'vo2max', bases: BOTH,
    purpose: 'Five three-minute efforts above threshold with five minutes easy after each. Long enough for the heart and lungs to catch up with the legs, with the rest to do it five times.',
    physiology: 'Maximal oxygen uptake; cardiac stroke volume.',
    blocks: [warm(15), rep(5, 'VO2max', st(3, 1.07, { label: 'VO2max', cues: [say('Three minutes above threshold. Build to it over the first few strokes.'), LAST, lastMinute('Last minute. Breathe out fully.')] }), rec(5)), cool(5)] }),
  ride({ id: 'c-vo2-30-30-60', name: 'Compton Peak', subtitle: '30/30s, four sets of eight', family: 'vo2max', bases: POWER,
    purpose: 'Four sets of eight rounds of thirty seconds over threshold and thirty seconds easy. More rounds than a classic session, at a little less power, so the breathing stays high for longer.',
    physiology: 'Time at a high oxygen uptake.',
    blocks: [warm(10), ...[1, 2, 3, 4].flatMap((k) => [
      rep(8, `Set ${k}`, secs(30, 1.08, { label: 'On', cues: [say('On. Over threshold, quick and smooth.')] }), easySecs(30, { label: 'Off', cues: [say('Off. Soft pedals, keep them turning.')] })),
      ...(k < 4 ? [easy(4, { label: 'Between sets', cues: [say('Four easy minutes. The next set asks the same.')] })] : [])]), cool(6)] }),
  ride({ id: 'c-vo2-endurance-90', name: 'Turk Mountain', subtitle: 'Endurance 90 with VO2max 6 × 2', family: 'vo2max', bases: BOTH,
    purpose: 'Ninety minutes of zone 2 with a two-minute effort above threshold every ten minutes. The steady riding between is long enough to be ready each time, so the hard minutes come without the strain of a full interval day.',
    physiology: 'Maximal oxygen uptake inside an aerobic ride.',
    blocks: [warm(12), rep(6, 'Every ten minutes', st(2, 1.07, { label: 'VO2max', cues: [say('Two minutes above threshold, like a short, firm climb.'), LAST] }), z2(8, { cues: [say('Back to zone 2. Let the breathing come down as you ride.')] })), cool(18)] }),

  ride({ id: 'c-vo2-thr-75', name: 'Neighbor Mountain', subtitle: 'VO2max 4 × 2, then threshold 2 × 10', family: 'vo2max', bases: BOTH,
    purpose: 'Four two-minute efforts above threshold while the legs are fresh, then two ten-minute blocks at threshold. The short efforts come with long rests, so there is plenty left for the steady work that fills out the day.',
    physiology: 'Maximal oxygen uptake, then lactate threshold.',
    blocks: [warm(12), rep(4, 'VO2max', st(2, 1.07, { label: 'VO2max', cues: [say('Two minutes above threshold. Quick to the target, then even.'), LAST] }), rec(5, 'Recover. Five easy minutes.')),
      rep(2, 'Threshold', st(10, 0.98, { label: 'Threshold', cues: [say('Threshold now: hard and steady. Settle into it.'), lastMinute('Last minute. Hold it even.')] }), rec(4)), cool(7)] }),
  ride({ id: 'c-vo2-ss-75', name: 'Knob Mountain', subtitle: 'VO2max 5 × 2, then 20 at sweet spot', family: 'vo2max', bases: BOTH,
    purpose: 'Five two-minute efforts a step over threshold, then twenty steady minutes just below it. The second half asks the legs to settle down and hold a firm effort after changing pace.',
    physiology: 'Maximal oxygen uptake, then muscular endurance.',
    blocks: [warm(12), rep(5, 'VO2max', st(2, 1.06, { label: 'VO2max', cues: [say('Lift over threshold for two minutes. Deep, steady breaths.'), LAST] }), rec(4.5, 'Recover. Easy, all the way down.')),
      st(20, 0.91, { label: 'Sweet spot', cues: [say('Twenty minutes of sweet spot. Find a rhythm and stay in it.'), at(600, 'Halfway. Hands loose, shoulders down.'), lastMinute('Last minute. Steady to the end.')] }), cool(10.5)] }),
  ride({ id: 'c-vo2-long-150', name: 'Mount Pleasant', subtitle: 'Long 2:30 with VO2max 6 × 2', family: 'vo2max', bases: BOTH,
    purpose: 'Two and a half hours, mostly zone 2, with six two-minute climbs above threshold in the middle hour and twenty minutes of tempo near the end. The hard efforts are short and well apart, so it stays a long ride with some edge to it.',
    physiology: 'Aerobic durability, with short work above threshold.',
    blocks: [warm(15), z2(25, { cues: [say('Zone 2. Easy and steady; start eating in the first half hour.')] }),
      rep(6, 'Every ten minutes', st(2, 1.07, { label: 'VO2max', cues: [say('A short, firm climb: two minutes above threshold.'), LAST] }), z2(8, { cues: [say('Back to zone 2. Let the breathing come down as you ride.')] })),
      st(20, 0.81, { label: 'Tempo', cues: [say('Tempo for twenty minutes. Brisk, smooth, breathing under control.'), lastMinute('Last minute of tempo.')] }),
      z2(20, { cues: [say('Zone 2 for the way home. Drink, and keep the pedals turning.')] }), cool(10)] }),

  // ── Sprints and short efforts ────────────────────────────────────────────
  ride({ id: 'c-sprint-8x6', name: 'Sky Meadows', subtitle: 'Sprints 8 × 6 seconds', family: 'anaerobic', bases: BOTH,
    purpose: 'Eight six-second sprints, all out, each with nearly three minutes easy after it. Six seconds is over before the legs tire, so every sprint is about speed and snap.',
    physiology: 'Neuromuscular power: how fast the legs can make force.',
    blocks: [warm(12), rep(8, 'Sprints', ...sprint(6, 3, 'Sprint! Six seconds, as quick as you can.')), cool(9)] }),
  ride({ id: 'c-sprint-6x8', name: 'Belle Grove', subtitle: 'Sprints 6 × 8 seconds from a slow roll', family: 'anaerobic', bases: BOTH,
    purpose: 'Six eight-second sprints from a slow roll in a bigger gear, about four minutes apart. Starting slowly makes the legs push hard before they can spin fast: strength first, then speed.',
    physiology: 'Peak force and the start of a sprint.',
    blocks: [warm(12), rep(6, 'Sprints', ...sprint(8, 4, 'From a slow roll, in a bigger gear: push hard until it spins.', 'Easy. A lighter gear, and let the legs come back.')), cool(9)] }),
  ride({ id: 'c-sprint-2x4x6', name: 'Ferry Farm', subtitle: 'Sprints, two sets of 4 × 6 seconds', family: 'anaerobic', bases: BOTH,
    purpose: 'Two sets of four six-second sprints: the first set seated, the second standing, with a long easy spell between. The same effort from two positions, on fresh legs.',
    physiology: 'Neuromuscular power, seated and standing.',
    blocks: [warm(12), rep(4, 'Seated sprints', ...sprint(6, 3, 'Sprint, seated! Hold the bars firmly and spin it up.')), easy(3, { label: 'Between sets', cues: [say('Three more easy minutes. The next four are standing.')] }),
      rep(4, 'Standing sprints', ...sprint(6, 3, 'Sprint, standing! Drive down through each stroke.')), cool(6)] }),
  ride({ id: 'c-an-14x20', name: 'Veach Gap', subtitle: 'Short surges 14 × 20 seconds', family: 'anaerobic', bases: POWER,
    purpose: 'Fourteen twenty-second surges far above threshold, one every three minutes. The kind of push that closes a gap or clears the top of a rise, with time to be ready for the next.',
    physiology: 'Power well above threshold, repeated.',
    blocks: [warm(12), rep(14, 'Surges', secs(20, 1.29, { label: 'Surge', cues: [say('Surge! Twenty seconds, hard and smooth.'), LAST] }), easySecs(160, { label: 'Easy', cues: [say('Easy. Let the legs clear before the next one.')] })), cool(6)] }),

  ride({ id: 'c-sprint-ss-70', name: 'Kenmore', subtitle: 'Sprints 6 × 8 s, then sweet spot 2 × 12', family: 'anaerobic', bases: BOTH,
    purpose: 'Six short sprints on fresh legs, then two twelve-minute efforts just below threshold. The sprints wake up the quick end; the steady work after them gives the day its substance.',
    physiology: 'Neuromuscular power, then muscular endurance.',
    blocks: [warm(12), rep(6, 'Sprints', ...sprint(8, 3, 'Sprint! Eight seconds, all of it quick.')),
      rep(2, 'Sweet spot', st(12, 0.91, { label: 'Sweet spot', cues: [say('Sweet spot: firm, smooth and sustainable.'), lastMinute('Last minute. Keep it even.')] }), rec(4)), cool(8)] }),

  // ── Threshold, sweet spot and tempo, 45 minutes ──────────────────────────
  ride({ id: 'c-thr-2x9', name: 'Mill Mountain', subtitle: 'Threshold 2 × 9', family: 'threshold', bases: BOTH,
    purpose: 'Two nine-minute efforts at threshold with five minutes easy between. Eighteen minutes at the effort that sets your FTP, on a day with only forty-five to spare.',
    physiology: 'Lactate threshold.',
    blocks: [warm(12), st(9, 0.99, { label: 'Threshold', cues: [say('Threshold: hard and steady. Settle in over the first minute.'), lastMinute('Last minute. Hold it even.')] }), rec(5),
      st(9, 0.99, { label: 'Threshold', cues: [say('The second one. The same effort as the first.'), lastMinute('Last minute. Hold it to the end.')] }), cool(10)] }),
  ride({ id: 'c-thr-4x4', name: 'Signal Hill', subtitle: 'Threshold 4 × 4, short rests', family: 'threshold', bases: BOTH,
    purpose: 'Four four-minute efforts at threshold with only two minutes easy between. The efforts are short and so are the rests, so the work builds up without any one part of it being long.',
    physiology: 'Lactate threshold, with incomplete recovery.',
    blocks: [warm(12), rep(3, 'Threshold', st(4, 0.99, { label: 'Threshold', cues: [say('Four minutes at threshold. Smooth pressure, quiet shoulders.')] }), rec(2, 'Two minutes easy. The rest is short on purpose.')),
      st(4, 0.99, { label: 'Threshold', cues: [say('The last four minutes. Hold the same line.')] }), cool(11)] }),
  ride({ id: 'c-ss-2x11', name: 'Haymarket', subtitle: 'Sweet spot 2 × 11', family: 'sweetspot', bases: BOTH,
    purpose: 'Two eleven-minute efforts just below threshold with four minutes easy between. Firm, steady work that fits a lunch hour and leaves the legs ready for tomorrow.',
    physiology: 'FTP development with manageable fatigue.',
    blocks: [warm(10), st(11, 0.91, { label: 'Sweet spot', cues: [say('Sweet spot: firm and sustainable. Relax the hands.'), at(330, 'Halfway. Breathing deep and regular.')] }), rec(4),
      st(11, 0.91, { label: 'Sweet spot', cues: [say('The second one. Find the same rhythm.'), lastMinute('Last minute. Steady to the end.')] }), cool(9)] }),
  ride({ id: 'c-ss-1x22', name: 'Rectortown', subtitle: 'Sweet spot 22 straight', family: 'sweetspot', bases: BOTH,
    purpose: 'One steady block of twenty-two minutes just below threshold, with no break in it. Holding one firm effort without a rest is a skill, and this is a short place to practice it.',
    physiology: 'Muscular endurance just below threshold.',
    blocks: [warm(12), st(22, 0.91, { label: 'Sweet spot', cues: [say('One long block. Start gently and let the effort come to you.'), at(420, 'A third done. Eyes up, shoulders down.'), at(900, 'Seven minutes to go. Same pressure, smooth circles.'), lastMinute('Last minute. Even to the end.')] }), cool(11)] }),
  ride({ id: 'c-ss-4x5', name: 'Flint Hill', subtitle: 'Sweet spot 4 × 5, slow and quick legs', family: 'sweetspot', bases: BOTH,
    purpose: 'Four five-minute efforts just below threshold, by turns in a big gear at about 75 rpm and a light one at about 95. The effort stays the same; the legs learn two ways to make it.',
    physiology: 'FTP development; force and leg speed at one power.',
    blocks: [warm(10), rep(2, 'Two gears',
      st(5, 0.91, { label: 'Sweet spot, big gear', cadence: 75, cues: [say('Big gear, about 75 rpm. Push through the whole stroke, seated.')] }), rec(3),
      st(5, 0.91, { label: 'Sweet spot, quick legs', cadence: 95, cues: [say('Lighter gear, about 95 rpm. The same effort, quicker feet.')] }), rec(3)), cool(3)] }),
  ride({ id: 'c-tempo-1x26', name: 'Sperryville', subtitle: 'Tempo 26 straight', family: 'tempo', bases: BOTH,
    purpose: 'Twenty-six minutes of tempo in one piece: brisk, steady and never hard. The quickest way to put some purpose into a short day.',
    physiology: 'Muscular endurance at modest strain.',
    blocks: [warm(10), st(26, 0.81, { label: 'Tempo', cues: [say('Tempo: brisk, with breathing you control. You could talk in short sentences.'), at(780, 'Halfway. Check your grip, and drink.'), lastMinute('Last minute. Keep it smooth to the end.')] }), cool(9)] }),
  ride({ id: 'c-tempo-3x8', name: 'Markham', subtitle: 'Tempo 3 × 8, quicker each time', family: 'tempo', bases: BOTH,
    purpose: 'Three eight-minute tempo efforts at one power, each at a quicker cadence than the last: about 80, 90 and 100 rpm. A short ride with a shape to it.',
    physiology: 'Muscular endurance; pedaling at different speeds under load.',
    blocks: [warm(10), st(8, 0.81, { label: 'Tempo, 80 rpm', cadence: 80, cues: [say('Tempo in a bigger gear, about 80 rpm. Steady pressure.')] }), rec(3),
      st(8, 0.81, { label: 'Tempo, 90 rpm', cadence: 90, cues: [say('The same effort at about 90 rpm.')] }), rec(3),
      st(8, 0.81, { label: 'Tempo, 100 rpm', cadence: 100, cues: [say('About 100 rpm to finish. Light feet, still hips, no harder.')] }), cool(5)] }),

  // ── Easy, half an hour ───────────────────────────────────────────────────
  ride({ id: 'c-z2-30', name: 'Hume', subtitle: 'Endurance 30', family: 'endurance', bases: BOTH,
    purpose: 'Half an hour of easy, steady riding for a day with no more time than that. Short rides like this keep the habit and add up over a month.',
    physiology: 'Aerobic base.',
    blocks: [warm(6), z2(20, { cues: [say('Zone 2. Easy enough to talk the whole way.'), at(600, 'Halfway. Keep it easy; there is nothing to prove today.')] }), cool(4)] }),
];

/** The Library ids the app proposes only to a rider whose STC is measured (engine/stcRule). */
export const ADDED_FOR_STC: ReadonlySet<string> = new Set(BATCH3.map((w) => w.id));
