import { relaxFloors } from '../engine/workout';
import type { Basis, Family, Workout, WorkoutBlock } from '../engine/types';
import { withTags, type WorkoutTags } from './tags';
import { allOut, building, cool, easy, lastMinute, lastRep, onRoad, rep, secs, setThen, st, warm, warmFirm, warmOnRoad, WHY_BUILDING, z2 } from './write';

/**
 * The Library grows up, Part C, batch 1 (9 Nov 2026): the 52 rides the depth sweep said plans need so
 * they stop handing a rider the same ride again and again (docs/library-depth.md). Weighted to where
 * plans live: endurance of 45 to 90 minutes, short recovery, threshold and VO2max of under an hour,
 * with heart-rate versions wherever the efforts are long enough for heart rate to follow. Every ride
 * carries in-ride cues for the player, and its name comes from the approved Virginia pool: places
 * for everyday rides, rivers for long steady ones, climbs for the hard ones, landmarks for the
 * signature rides. Intensities are shares of FTP, as everywhere in the Library.
 */

export const BOTH: Basis[] = ['power', 'hr'];
export const POWER: Basis[] = ['power'];

interface Def {
  id: string; name: string; subtitle: string; family: Family; bases: Basis[];
  setting?: Workout['setting']; purpose: string; physiology: string; blocks: WorkoutBlock[];
  /** The ride's own road version, when the rule for the road does not suit it. */
  road?: WorkoutBlock[]; why?: string;
  tag?: Partial<WorkoutTags>;
}
export const ride = (d: Def): Workout => {
  const w: Workout = { id: d.id, name: d.name, subtitle: d.subtitle, family: d.family, bases: d.bases, setting: d.setting ?? 'any', purpose: d.purpose, physiology: d.physiology, blocks: d.blocks, ...(d.road ? { road: d.road } : {}), ...(d.why ? { why: d.why } : {}), phases: ['any'], source: 'library', kind: 'ride' };
  return withTags(relaxFloors(w), d.tag ?? {});
};

export const BATCH1: Workout[] = [
  // ── Endurance, 45–60 minutes ─────────────────────────────────────────────
  ride({ id: 'b1-z2-cadence-50', name: 'Delaplane', subtitle: 'Endurance 50 with quick pedaling', family: 'endurance', bases: BOTH, tag: { series: { id: 'endurance-cadence', rung: 1 } },
    purpose: 'Fifty minutes of easy zone 2 riding in three parts. Each part ends with four minutes of pedaling at about 100 rpm. The effort stays the same throughout; only the speed of your legs changes.',
    physiology: 'Your endurance, and pedaling that stays smooth when your legs turn faster than they usually do.',
    blocks: [warm(10), rep(3, 'Zone 2', z2(8, { cadence: 88, cues: [{ at: 0, text: 'Settle at a comfortable cadence, 85 to 90 rpm.' }] }), z2(4, { cadence: 100, label: 'Quick pedaling', cues: [{ at: 0, text: 'Same effort, faster legs: about 100 rpm. Keep the hips still.' }] })), cool(4)] }),
  ride({ id: 'b1-z2-touches-55', name: 'Marshall', subtitle: 'Endurance 55 with two spells of tempo', family: 'endurance', bases: BOTH,
    purpose: 'Fifty-five minutes of easy riding with two five-minute spells at tempo, a comfortably hard effort. It is like pressing a little harder on a gentle rise. The rest stays easy.',
    physiology: 'Your endurance, with a small amount of brisker riding that tires you much less than a whole ride at tempo.',
    blocks: [warm(10), st(15, 0.655, { label: 'Zone 2' }), st(5, 0.805, { label: 'Tempo', cues: [{ at: 0, text: 'Press a little harder, up to tempo, as if on a gentle hill. Breathe deeply and steadily.' }, lastMinute('Hold it to the top, then drop back to zone 2.')] }), st(10, 0.655, { label: 'Zone 2' }), st(5, 0.805, { label: 'Tempo', cues: [{ at: 0, text: 'Second rise. Same pressure as the first.' }] }), cool(10)] }),
  ride({ id: 'b1-z2-rolling-60', name: 'The Plains', subtitle: 'Rolling endurance 60', family: 'endurance', bases: BOTH,
    purpose: 'An hour that goes up and down like a road through gentle hills. Four times, you ride six minutes in easy zone 2 and then three minutes a step harder, at the bottom of tempo. Most of it is easy, and the rises are brisk, not hard.',
    physiology: 'Your endurance, and your ability to change effort smoothly and settle again afterward.',
    blocks: [warm(10), rep(4, 'Rolling', st(6, 0.655, { label: 'Zone 2', cues: [{ at: 0, text: 'The flat between rises. Easy and smooth.' }] }), st(3, 0.756, { label: 'Rise', cues: [{ at: 0, text: 'A gentle rise: just into tempo, no higher.' }] })), cool(14)], road: [warmOnRoad(10), rep(4, 'Rolling', onRoad(6, 0.64, { label: 'Zone 2', cues: [{ at: 0, text: 'The flat between rises. Easy and smooth.' }] }), onRoad(3, 0.79, { label: 'Rise', cues: [{ at: 0, text: 'A gentle rise: just into tempo, no higher.' }] })), cool(14)] }),
  ride({ id: 'b1-z2-lowcad-50', name: 'Paris', subtitle: 'Endurance 50 with slow pedaling in a bigger gear', family: 'endurance', bases: BOTH,
    purpose: 'Fifty minutes at one easy effort. Three times, you pedal for six minutes at about 70 rpm in a bigger gear, then for four at a normal cadence. The slow pedaling makes you press harder on each turn, as on a long, gentle climb.',
    physiology: 'Your endurance, and the feel of turning a bigger gear slowly and smoothly.',
    blocks: [warm(10), rep(3, 'Low cadence', st(6, 0.69, { label: 'Low cadence', cadence: 70, cues: [{ at: 0, text: 'About 70 rpm. Push through the whole stroke, upper body quiet.' }] }), st(4, 0.69, { cadence: 92, label: 'Spin', cues: [{ at: 0, text: 'Back to a normal cadence. Let the legs loosen.' }] })), cool(10)] }),
  ride({ id: 'b1-z2-descending-45', name: 'Clifton', subtitle: 'Endurance 45, building leg speed', family: 'endurance', bases: BOTH,
    purpose: 'Forty-five minutes at one easy effort, in zone 2. You start at about 80 rpm, move to 90, and finish at 100. The ride never gets harder, but your legs turn faster and faster.',
    physiology: 'Quick pedaling without extra effort. The sign of it is that your heart rate stays low as your cadence goes up.',
    blocks: [warm(8), st(12, 0.68, { label: 'Zone 2, steady legs', cadence: 80, cues: [{ at: 0, text: 'Start in a bigger gear, about 80 rpm. You should be able to talk.' }] }), st(12, 0.68, { label: 'Zone 2, quicker', cadence: 90, cues: [{ at: 0, text: 'Same effort, a little quicker: about 90 rpm.' }] }), st(8, 0.68, { label: 'Zone 2, quickest', cadence: 100, cues: [{ at: 0, text: 'About 100 rpm to finish. You should still be able to talk easily.' }] }), cool(5)] }),
  ride({ id: 'b1-z2-spinblocks-60', name: 'Burke', subtitle: 'Endurance 60 with fast pedaling', family: 'endurance', bases: BOTH, tag: { series: { id: 'endurance-cadence', rung: 2 } },
    purpose: 'An hour of easy zone 2 riding with three minutes of fast pedaling, at about 105 rpm, in every ten. The effort never changes. If you bounce on the saddle, slow your legs a little.',
    physiology: 'Your endurance, and your ability to pedal fast and smoothly for a few minutes at a time.',
    blocks: [warm(10), rep(4, 'Zone 2', z2(7, { cadence: 88 }), z2(3, { cadence: 105, label: 'Quick pedaling', cues: [{ at: 0, text: 'Spin up to about 105 rpm at the same effort. Bouncing means too fast.' }] })), cool(10)] }),
  ride({ id: 'b1-z2-negsplit-55', name: 'Lorton', subtitle: 'Endurance 55, a quicker second half', family: 'endurance', bases: BOTH,
    purpose: 'Two twenty-minute halves at one easy effort, the second at a quicker cadence than the first. You should finish feeling that you could go on.',
    physiology: 'Your endurance, and pedaling a little faster when your legs are no longer fresh.',
    blocks: [warm(10), st(20, 0.68, { label: 'First half', cadence: 85, cues: [{ at: 0, text: 'Settle at about 85 rpm. You should be able to talk in full sentences.' }] }), st(20, 0.68, { label: 'Second half', cadence: 95, cues: [{ at: 0, text: 'Same effort, quicker legs: about 95 rpm to the end.' }, lastMinute('Last minute. Even to the end; no sprint.')] }), cool(5)] }),

  // ── Endurance, 1–1½ hours ────────────────────────────────────────────────
  ride({ id: 'b1-z2-tiers-75', name: 'Occoquan', subtitle: 'Endurance 75, three steps of cadence', family: 'endurance', bases: BOTH,
    purpose: 'Seventy-five minutes with three twenty-minute parts at one easy zone 2 effort, each at a quicker cadence: about 80, 90 and 100 rpm. Shift to an easier gear each time.',
    physiology: 'Your ability to ride steadily for over an hour, and to pedal quickly even when your legs have been working for a while.',
    blocks: [warm(10), st(20, 0.685, { label: 'First part', cadence: 80, cues: [{ at: 0, text: 'The first part: about 80 rpm in a bigger gear. Drink early.' }] }), st(20, 0.685, { label: 'Second part', cadence: 90, cues: [{ at: 0, text: 'The second part: about 90 rpm, the same effort.' }] }), st(20, 0.685, { label: 'Third part', cadence: 100, cues: [{ at: 0, text: 'The third part: about 100 rpm. Keep your hips still. The effort does not go up.' }] }), cool(5)] }),
  ride({ id: 'b1-z2-ss-touches-80', name: 'Accotink', subtitle: 'Endurance 80 with four short spells of tempo', family: 'endurance', bases: BOTH,
    purpose: 'Eighty minutes of easy zone 2 riding with four three-minute lifts to the top of tempo, one every quarter of an hour. They are comfortably hard and short, and most of the ride stays easy.',
    physiology: 'Your endurance, with a few minutes of brisk riding so that a change of pace does not come as a surprise.',
    blocks: [warm(10), rep(4, 'Zone 2', z2(12), st(3, 0.85, { label: 'Lift', cues: [{ at: 0, text: 'Up to the top of tempo for three minutes: comfortably hard.' }] })), cool(10)] }),
  ride({ id: 'b1-z2-cadpyramid-70', name: 'Pohick', subtitle: 'Endurance 70, cadence pyramid', family: 'endurance', bases: BOTH, tag: { series: { id: 'endurance-cadence', rung: 3 } },
    purpose: 'Seventy minutes of easy zone 2 riding with the cadence rising from 85 to 95 and 105 rpm and falling back again, twice. Each step is five minutes, and the last ten are at 85. The effort stays easy while your legs speed up and slow down.',
    physiology: 'Your endurance, and comfortable pedaling at any cadence from 85 to 105 rpm.',
    blocks: [warm(10), rep(2, 'Cadence pyramid', z2(5, { cadence: 85 }), z2(5, { cadence: 95 }), z2(5, { cadence: 105, cues: [{ at: 0, text: 'Top of the pyramid: 105 rpm. Smooth, not bouncy.' }] }), z2(5, { cadence: 95 })), z2(10, { cadence: 85 }), cool(10)] }),
  ride({ id: 'b1-z2-seated-85', name: 'Cub Run', subtitle: 'Endurance 85 with seated climbs', family: 'endurance', bases: BOTH,
    purpose: 'Eighty-five minutes of mostly easy zone 2 riding with five three-minute climbs. Stay seated on them, at a low cadence and a firm tempo effort, which is comfortably hard.',
    physiology: 'Your endurance, and the strength in your legs to climb without standing up.',
    blocks: [warm(10), rep(5, 'Zone 2', z2(10), st(3, 0.83, { label: 'Seated climb', cadence: 72, cues: [{ at: 0, text: 'Seated climb: about 72 rpm, firm tempo. Stay in the saddle.' }] })), cool(10)] }),

  // ── Endurance, 1½–3½ hours ───────────────────────────────────────────────
  ride({ id: 'b1-z2-tempofinish-105', name: 'Rapidan', subtitle: 'Endurance 1:45 with a tempo finish', family: 'endurance', bases: BOTH,
    purpose: 'An hour of easy zone 2 riding, then twenty minutes at tempo, a comfortably hard effort, once your legs are a little tired. Hold back in the first hour so that you can ride the finish well.',
    physiology: 'Your ability to pick up the pace near the end of a ride, when it would be easier to slow down.',
    blocks: [warm(15), st(60, 0.655, { label: 'Zone 2', cues: [{ at: 0, text: 'An hour of zone 2. Eat something in the first half hour.' }] }), st(20, 0.805, { label: 'Tempo finish', cues: [{ at: 0, text: 'Tempo now, on tired legs. Steady, not a race.' }, lastMinute('One more minute. Hold the same pressure.')] }), cool(10)] }),
  ride({ id: 'b1-z2-cadence-100', name: 'Rivanna', subtitle: 'Endurance 1:40 with quick pedaling', family: 'endurance', bases: BOTH, tag: { series: { id: 'endurance-cadence', rung: 4 } },
    purpose: 'A hundred minutes of easy zone 2 riding in five parts, each ending with four minutes of quick pedaling at about 100 rpm. Stay at the same effort when your legs speed up.',
    physiology: 'Your endurance on a longer ride, and smooth, quick pedaling after an hour or more on the bike.',
    blocks: [warm(15), rep(5, 'Zone 2', z2(12, { cadence: 88 }), z2(4, { cadence: 102, label: 'Quick pedaling', cues: [{ at: 0, text: 'Quicker legs, same effort. About 100 rpm.' }] })), cool(5)] }),
  ride({ id: 'b1-z2-fastfinish-150', name: 'Rappahannock', subtitle: 'Endurance 2:30 with a fast finish', family: 'endurance', bases: BOTH, setting: 'outdoor',
    purpose: 'Two and a half hours, mostly easy zone 2, with fifteen minutes near the end a step harder, at the bottom of tempo. Eat every half hour or so, so that you are not short of energy at the end.',
    physiology: 'Your ability to ride for more than two hours and still have something left to speed up with.',
    blocks: [warm(20), st(100, 0.655, { label: 'Zone 2', cues: [{ at: 0, text: 'Long and steady. Eat every 30 to 40 minutes, drink every 15.' }, { at: 3000, text: 'Halfway. Have you been eating?' }] }), st(15, 0.756, { label: 'Fast finish', cues: [{ at: 0, text: 'The fast finish: just into tempo for fifteen minutes. An easy cool-down follows.' }] }), cool(15)], road: [warmOnRoad(20), onRoad(100, 0.65, { label: 'Zone 2', cues: [{ at: 0, text: 'Long and steady. Eat every 30 to 40 minutes, drink every 15.' }, { at: 3000, text: 'Halfway. Have you been eating?' }] }), onRoad(15, 0.8, { label: 'Fast finish', cues: [{ at: 0, text: 'The fast finish: just into tempo for fifteen minutes. An easy cool-down follows.' }] }), cool(15)] }),
  ride({ id: 'b1-z2-hilltempo-135', name: 'Appomattox', subtitle: 'Endurance 2:15 with hill tempo', family: 'endurance', bases: BOTH, setting: 'outdoor',
    purpose: 'Two and a quarter hours of easy zone 2 riding with four six-minute efforts at tempo, a comfortably hard effort. Use hills for them if you have any: they do not have to fall exactly on time.',
    physiology: 'Your endurance, and your ability to climb at a brisk, steady pace and then go straight back to easy riding.',
    blocks: [warm(20), rep(4, 'Zone 2', z2(20), st(6, 0.82, { label: 'Hill tempo', cues: [{ at: 0, text: 'A hill: tempo, seated if you can.' }] })), cool(11)] }),
  ride({ id: 'b1-z2-long-210', name: 'James River', subtitle: 'Long 3:30, steady, with stops to eat', family: 'endurance', bases: BOTH, setting: 'outdoor',
    purpose: 'Three and a half hours of easy zone 2 riding in three long parts, with five very easy minutes after each to eat, drink and stretch. It is useful practice for a hundred-mile event.',
    physiology: 'Your ability to ride for hours at a steady effort, and the habit of eating and drinking on time.',
    blocks: [warm(20), rep(3, 'Long part', z2(55, { cues: [{ at: 0, text: 'Settle in for 55 minutes. Eat something every half hour.' }] }), easy(5, { label: 'Refuel', cues: [{ at: 0, text: 'Easy for five minutes: eat, drink, stand and stretch.' }] })), cool(10)] }),

  // ── VO2max ───────────────────────────────────────────────────────────────
  ride({ id: 'b1-vo2-hr-5x4', name: 'Old Rag', subtitle: 'VO2max 5 × 4 by heart rate', family: 'vo2max', bases: BOTH, tag: { series: { id: 'vo2-hr', rung: 2 } },
    purpose: 'Five four-minute VO2max efforts with four minutes easy between, then easy zone 2 riding. They leave you breathing very hard, and four minutes gives your heart rate time to climb to its target.',
    physiology: 'How much oxygen your heart and lungs can deliver when you ride hard, five times over.',
    blocks: [...warmFirm(15), rep(5, 'VO2max', st(4, 1.115, { label: 'VO2max', cues: [{ at: 0, text: 'Go to the target at once and hold it. Heart rate takes a minute or more to catch up.' }, lastMinute('Last minute. Hold it even.'), lastRep('The last one. Same as the others; no more.', 0)] }), easy(4, { cues: [{ at: 0, text: 'Easy. Let your breathing settle.' }] })), z2(15), cool(10)] }),
  ride({ id: 'b1-vo2-hr-3x6', name: 'Spy Rock', subtitle: 'VO2max 3 × 6 by heart rate', family: 'vo2max', bases: BOTH, tag: { series: { id: 'vo2-hr', rung: 1 } },
    purpose: 'Three six-minute efforts just above threshold. These are VO2max efforts, longer and a little less hard than most. Your heart rate has time to rise near its highest and stay there for the last few minutes.',
    physiology: 'Your ability to keep riding hard for several minutes with your heart rate close to its highest.',
    blocks: [...warmFirm(15), rep(3, 'VO2max', st(6, 1.083, { label: 'VO2max', cues: [{ at: 0, text: 'Six minutes. Start firmly, but not as hard as you can.' }, { at: 180, text: 'Halfway. Heart rate should be near its top now.' }, lastMinute('One minute. Stay relaxed and keep it even.')] }), easy(5)), z2(15), cool(10)] }),
  ride({ id: 'b1-vo2-hr-4x5', name: 'Three Ridges', subtitle: 'VO2max 4 × 5 by heart rate', family: 'vo2max', bases: BOTH,
    purpose: 'Four five-minute VO2max efforts with five minutes easy between, then easy zone 2 riding. By the third minute of each you should be breathing very hard. Hold the same power to the end.',
    physiology: 'The oxygen your body can use at a hard effort, and your ability to hold on when your breathing is already high.',
    blocks: [...warmFirm(15), rep(4, 'VO2max', st(5, 1.095, { label: 'VO2max', cues: [{ at: 0, text: 'Five minutes. Get up to the target early, then hold it.' }, lastMinute('Last minute. Even to the end.')] }), easy(5)), z2(15), cool(10)] }),
  ride({ id: 'b1-vo2-hr-ladder', name: 'Reddish Knob', subtitle: 'VO2max ladder 3-4-5-4-3 by heart rate', family: 'vo2max', bases: BOTH,
    purpose: 'Five VO2max efforts at one target: three, four, five, four and three minutes, with the same time easy after each. They leave you breathing very hard, and the longest one is in the middle.',
    physiology: 'Your ability to hold a very hard effort for three, four or five minutes, and to pace it to the length it has.',
    blocks: [...warmFirm(15), st(3, 1.105, { label: 'Ladder 3 min', cues: [{ at: 0, text: 'The first one: three minutes.' }] }), easy(3), st(4, 1.105, { label: 'Ladder 4 min', cues: [{ at: 0, text: 'Four minutes. Longer than the last, at the same target.' }] }), easy(4), st(5, 1.105, { label: 'Ladder 5 min', cues: [{ at: 0, text: 'The longest one: five minutes.' }, lastMinute('One more minute of the longest one.')] }), easy(5), st(4, 1.105, { label: 'Ladder 4 min', cues: [{ at: 0, text: 'They get shorter from here. Four minutes.' }] }), easy(4), st(3, 1.105, { label: 'Ladder 3 min', cues: [{ at: 0, text: 'The last one. Three minutes.' }] }), easy(3), z2(10), cool(10)] }),
  ride({ id: 'b1-vo2-hr-3x5', name: 'Dragon’s Tooth', subtitle: 'Short VO2max 3 × 5 by heart rate', family: 'vo2max', bases: BOTH,
    purpose: 'Three five-minute VO2max efforts in under fifty minutes, for a short day. They are hard enough that you can say only a word or two. Your heart rate takes a minute or more to catch up, so start by feel.',
    physiology: 'How much oxygen your body can use when you ride hard for minutes at a time.',
    blocks: [...warmFirm(12), rep(3, 'VO2max', st(5, 1.095, { label: 'VO2max', cues: [{ at: 0, text: 'Go to the target at once and hold it. Heart rate takes a minute or more to catch up.' }, lastRep('Last one.', 0)] }), easy(4)), cool(8)] }),
  ride({ id: 'b1-vo2-hr-4x4-shrink', name: 'McAfee Knob', subtitle: 'VO2max 4 × 4, shrinking rests, by heart rate', family: 'vo2max', bases: BOTH,
    purpose: 'Four four-minute VO2max efforts, hard enough that you can say only a word or two, with rests that get shorter: four, three, then two minutes. The target stays the same, so each effort feels harder than the one before.',
    physiology: 'How quickly you catch your breath between hard efforts, as well as how hard you can ride during them.',
    blocks: [...warmFirm(12), st(4, 1.115, { label: 'VO2max 1', cues: [{ at: 0, text: 'The first: four minutes, hard and even.' }] }), easy(4), st(4, 1.115, { label: 'VO2max 2', cues: [{ at: 0, text: 'The second, at the same target.' }] }), easy(3, { cues: [{ at: 0, text: 'A shorter rest this time.' }] }), st(4, 1.115, { label: 'VO2max 3', cues: [{ at: 0, text: 'The third, after a shorter rest.' }] }), easy(2, { cues: [{ at: 0, text: 'Two minutes only. Breathe deep.' }] }), st(4, 1.115, { label: 'VO2max 4', cues: [{ at: 0, text: 'Last one, on short rest. Hold the same target.' }] }), z2(8), cool(10)] }),
  ride({ id: 'b1-vo2-2sets-5x3', name: 'Mount Rogers', subtitle: 'VO2max two sets of 5 × 3', family: 'vo2max', bases: POWER,
    purpose: 'Two sets of five three-minute VO2max efforts, with eleven easy minutes between the sets. Each effort leaves you breathing very hard. Thirty minutes of that is a lot, so do not start too fast.',
    physiology: 'Your ability to keep repeating hard three-minute efforts. The sign of it is a second set at the same power as the first.',
    blocks: [...warmFirm(15), rep(5, 'Set 1', st(3, 1.145, { label: 'VO2max', cues: [{ at: 0, text: 'Set one. Steady and strong.' }] }), easy(3)), easy(8, { label: 'Between sets', cues: [{ at: 0, text: 'Halfway. Eat or drink something.' }] }), rep(5, 'Set 2', st(3, 1.145, { label: 'VO2max', cues: [{ at: 0, text: 'Set two. The same target as set one.' }, lastRep('The very last one. Finish it well.', 0)] }), easy(3)), z2(10), cool(7)] }),
  ride({ id: 'b1-vo2-inside-z2', name: 'Whitetop', subtitle: 'VO2max 6 × 3 inside an endurance ride', family: 'vo2max', bases: POWER, setting: 'outdoor',
    purpose: 'Half an hour of easy zone 2 riding, six three-minute VO2max efforts that leave you breathing very hard, then easy riding home. You need a quiet stretch of road for the hard part.',
    physiology: 'Your ability to ride very hard for a few minutes in the middle of a longer ride, and then carry on.',
    blocks: [warm(20), z2(30, { cues: [{ at: 0, text: 'Zone 2. Steady, and easy enough to talk.' }, { at: 1500, text: 'Look for a quiet stretch of road for the hard part.' }] }), rep(6, 'VO2max', st(3, 1.16, { label: 'VO2max', cues: [{ at: 0, text: 'Three minutes. Hard and even.' }] }), easy(3)), z2(15), cool(5)] }),
  ride({ id: 'b1-vo2-short-4x3', name: 'Elliott Knob', subtitle: 'Short VO2max 4 × 3', family: 'vo2max', bases: POWER,
    purpose: 'Four three-minute VO2max efforts in forty minutes, with three minutes easy between. They are hard enough that you can say only a word or two, so warm up properly even though time is short.',
    physiology: 'The oxygen your body can use at a hard effort, with only twelve minutes of hard riding.',
    blocks: [...warmFirm(10), rep(4, 'VO2max', st(3, 1.16, { label: 'VO2max', cues: [{ at: 0, text: 'Three minutes. Take deep breaths.' }, lastRep('Last one.', 0)] }), easy(3)), cool(6)] }),
  ride({ id: 'b1-vo2-short-6x2', name: 'High Knob', subtitle: 'Short VO2max 6 × 2', family: 'vo2max', bases: POWER,
    purpose: 'Six two-minute VO2max efforts with two minutes easy between, in forty minutes. Two minutes is just long enough for your breathing to reach a very hard level before you rest.',
    physiology: 'Your ability to reach a very hard effort quickly and hold it evenly for two minutes.',
    blocks: [...warmFirm(10), rep(6, 'VO2max', st(2, 1.2, { label: 'VO2max', cues: [{ at: 0, text: 'Two minutes. Hard but even.' }, lastRep('The sixth and last. Keep it even to the end.', 0)] }), easy(2)), cool(6)] }),

  // ── Sweet spot ───────────────────────────────────────────────────────────
  ride({ id: 'b1-ss-long-3x20', name: 'Shenandoah', subtitle: 'Long 3:30 with sweet spot 3 × 20', family: 'sweetspot', bases: BOTH, setting: 'outdoor',
    purpose: 'Three and a half hours with three twenty-minute efforts at sweet spot, a firm effort just below your threshold, then more than an hour of easy zone 2 riding home. A big day, useful before a long event with hills. Eat throughout.',
    physiology: 'Your ability to climb firmly for the first part of a long ride and still ride steadily for the rest of it.',
    blocks: [warm(25), z2(30), ...setThen(3, 'Sweet spot', (last) => st(20, 0.905, { label: 'Sweet spot', cues: [{ at: 0, text: last ? 'The last twenty. Firm and steady.' : 'Twenty minutes of sweet spot: firm and steady.' }, { at: 600, text: 'Halfway through this effort.' }] }), z2(10), z2(70, { cues: [{ at: 0, text: 'The hard part is done. Zone 2 home, and keep eating.' }] })), cool(5)] }),
  ride({ id: 'b1-ss-long-second-half', name: 'New River', subtitle: 'Long 3:10, sweet spot in the second half', family: 'sweetspot', bases: BOTH, setting: 'outdoor',
    purpose: 'An hour and a half of easy zone 2 riding, then two twenty-five-minute efforts at sweet spot, a firm effort just below your threshold. By then your legs are tired, as they are in the second half of a long event.',
    physiology: 'Your ability to hold a firm effort when you have already been riding for nearly two hours.',
    blocks: [warm(20), z2(90, { cues: [{ at: 0, text: 'Ninety minutes of zone 2 first. Eat now, so you have energy later.' }] }), rep(2, 'Sweet spot', st(25, 0.885, { label: 'Sweet spot', cues: [{ at: 0, text: 'Sweet spot on tired legs. Stay in the range; there is no need to go above it.' }] }), z2(10)), cool(10)] }),
  ride({ id: 'b1-ss-long-4x15', name: 'Clinch River', subtitle: 'Long 3:15 with sweet spot 4 × 15', family: 'sweetspot', bases: BOTH, setting: 'outdoor',
    purpose: 'Three and a quarter hours with four fifteen-minute efforts at sweet spot, a firm effort just below your threshold, spread through the middle. There are eight minutes of easy zone 2 riding between them, not complete rest.',
    physiology: 'Your endurance, and your ability to return to a firm effort several times during a long ride.',
    blocks: [warm(20), z2(40), ...setThen(4, 'Sweet spot', (last) => st(15, 0.9, { label: 'Sweet spot', cues: [{ at: 0, text: last ? 'The last effort. Ride it like the first.' : 'Fifteen minutes of sweet spot.' }] }), z2(8), z2(46, { cues: [{ at: 0, text: 'Sweet spot done. Zone 2 from here, and keep eating.' }] })), cool(5)] }),
  // Its stairs are steps of cadence, not of watts: three of a few watts each could not be told apart. Still power only, since heart rate would not show them.
  ride({ id: 'b1-ss-stairs-3x9', name: 'Gilberts Corner', subtitle: 'Sweet spot 3 × 9, stepping up the cadence', family: 'sweetspot', bases: ['power'],
    purpose: 'Three nine-minute efforts at sweet spot, a firm effort just below your threshold. In each, you pedal at about 75, then 85, then 95 rpm without changing the effort.',
    physiology: 'The power you can hold steadily, and your ability to make that power in a big gear or a small one.',
    blocks: [warm(10), rep(3, 'Sweet spot', st(3, 0.91, { label: 'Sweet spot, 75 rpm', cadence: 75, cues: [{ at: 0, text: 'Start at about 75 rpm in a bigger gear.' }] }), st(3, 0.91, { label: 'Sweet spot, 85 rpm', cadence: 85, cues: [{ at: 0, text: 'A lighter gear: the same effort at about 85 rpm.' }] }), st(3, 0.91, { label: 'Sweet spot, 95 rpm', cadence: 95, cues: [{ at: 0, text: 'The quickest: about 95 rpm. Hold it to the end.' }] }), easy(3)), cool(8)] }),
  ride({ id: 'b1-ss-2x18', name: 'Evergreen Mills', subtitle: 'Sweet spot 2 × 18, building leg speed', family: 'sweetspot', bases: BOTH,
    purpose: 'Two eighteen-minute efforts at sweet spot, a firm effort just below your threshold, in an hour. There are only four easy minutes between them, so ride the first one evenly.',
    physiology: 'Your ability to hold a firm effort for nearly twenty minutes, as on a long hill.', why: WHY_BUILDING,
    blocks: [warm(10), building(2, 'Sweet spot', 18, 0.92, easy(4), [{ at: 0, text: 'Eleven minutes at about 80 rpm, then seven with quicker legs. Find a rhythm and keep it.', kind: 'focus' }, { at: 540, text: 'Two more minutes here, then the legs speed up. Relax the shoulders.', kind: 'focus' }]), cool(6)] }),
  ride({ id: 'b1-ss-rolling-150', name: 'Holston', subtitle: 'Sweet spot 2:30, rolling', family: 'sweetspot', bases: BOTH, setting: 'outdoor',
    purpose: 'Two and a half hours. Four times, you ride twelve minutes at sweet spot, a firm effort just below your threshold, with twelve minutes of easy zone 2 between, then ride easily home. It feels like a day of long, rolling hills.',
    physiology: 'Your ability to climb firmly, recover while still riding, and do it again for more than an hour.',
    blocks: [warm(20), ...setThen(4, 'Sweet spot', (last) => st(12, 0.9, { label: 'Sweet spot', cues: [{ at: 0, text: last ? 'The last twelve minutes of sweet spot.' : 'Twelve minutes of sweet spot.' }] }), z2(12), z2(42, { cues: [{ at: 0, text: 'Sweet spot done. Zone 2 to the finish.' }] })), cool(4)] }),

  // ── Recovery ─────────────────────────────────────────────────────────────
  ride({ id: 'b1-rec-spinups-25', name: 'Dyke Marsh', subtitle: 'Recovery 25 with spin-ups', family: 'recovery', bases: BOTH, tag: { series: { id: 'recovery', rung: 1 } },
    purpose: 'Twenty-five easy minutes with four one-minute spells of fast pedaling at about 105 rpm in a light gear. The fast pedaling should not raise your effort.',
    physiology: 'Rest, not fitness, with a little practice at pedaling quickly. You should finish no more tired than you began.',
    blocks: [st(5, 0.5, { label: 'Easy', cues: [{ at: 0, text: 'Very easy. Use a lighter gear than you think you need.' }] }), rep(4, 'Spin-up', st(1, 0.54, { label: 'Spin-up', cadence: 105, cues: [{ at: 0, text: 'Spin up to about 105 rpm, no extra effort.' }] }), st(2, 0.5, { label: 'Easy', cadence: 88 })), st(8, 0.5, { label: 'Easy' })] }),
  ride({ id: 'b1-rec-35', name: 'Huntley Meadows', subtitle: 'Recovery 35', family: 'recovery', bases: BOTH, tag: { series: { id: 'recovery', rung: 2 } },
    purpose: 'Thirty-five minutes as easy as you can turn the pedals. If you find yourself pushing, change to a lighter gear.',
    physiology: 'Rest, not fitness. The sign that you have done it right is that it feels almost too easy.',
    blocks: [st(35, 0.5, { label: 'Easy', cadence: 90, cues: [{ at: 0, text: 'Easy spinning. If you can’t chat, it’s too hard.' }, { at: 900, text: 'Still easy. Loosen the grip on the bars.' }] })] }),
  ride({ id: 'b1-rec-40', name: 'Daingerfield Island', subtitle: 'Recovery 40, cadence play', family: 'recovery', bases: BOTH, tag: { series: { id: 'recovery', rung: 3 } },
    purpose: 'Forty very easy minutes, with a different cadence every ten minutes: about 85, 95 and 105 rpm, then back to 88. Your legs move at different speeds without working.',
    physiology: 'Rest, with some variety. Turning your legs quickly in a light gear is good practice that costs you very little.',
    blocks: [st(10, 0.5, { label: 'Easy', cadence: 85 }), st(10, 0.5, { label: 'Easy, quicker', cadence: 95, cues: [{ at: 0, text: 'Quicker legs, same easy effort.' }] }), st(10, 0.5, { label: 'Easy, quickest', cadence: 105 }), st(10, 0.5, { label: 'Easy', cadence: 88, cues: [{ at: 0, text: 'Settle back down. Nearly done.' }] })] }),
  // Thirty minutes until 24 Dec 2026, step for step Reston; that ride's id is retired (library/formerly).
  ride({ id: 'b1-rec-20', name: 'Fort Hunt', subtitle: 'Recovery 20, very light', family: 'recovery', bases: BOTH,
    purpose: 'Twenty very easy minutes, for a day of rest with little time. The purpose is to move, not to train.',
    physiology: 'Rest, not fitness. Your breathing should stay as calm as it is on a walk.',
    blocks: [st(20, 0.5, { label: 'Easy', cues: [{ at: 0, text: 'Easy for twenty minutes. Hardly push at all.' }] })] }),
  ride({ id: 'b1-rec-50', name: 'Mason Neck', subtitle: 'Recovery 50 with three spin-ups', family: 'recovery', bases: BOTH, tag: { series: { id: 'recovery', rung: 4 } },
    purpose: 'Fifty very easy minutes with three one-minute spells of fast pedaling. It is longer than most rest-day rides, so keep the pressure on the pedals light the whole way.',
    physiology: 'Rest, with a few minutes of quick pedaling. You should be able to chat from beginning to end.',
    blocks: [st(12, 0.5, { label: 'Easy' }), rep(2, 'Easy', st(1, 0.54, { label: 'Spin-up', cadence: 105, cues: [{ at: 0, text: 'Spin up, no extra effort.' }] }), st(10, 0.5, { label: 'Easy' })), st(1, 0.54, { label: 'Spin-up', cadence: 105, cues: [{ at: 0, text: 'Last spin-up, no extra effort.' }] }), st(15, 0.5, { label: 'Easy' })] }),

  // ── Tempo ────────────────────────────────────────────────────────────────
  ride({ id: 'b1-tempo-3x20', name: 'York', subtitle: 'Tempo 1:45, 3 × 20', family: 'tempo', bases: BOTH,
    purpose: 'Three twenty-minute efforts at tempo in an hour and three quarters. Tempo is comfortably hard: you breathe deeply and can speak in short sentences. Try to ride all three at the same power.',
    physiology: 'Your ability to keep up a brisk, steady effort for an hour in total, with short breaks.',
    blocks: [warm(15), rep(3, 'Tempo', st(20, 0.815, { label: 'Tempo', cues: [{ at: 0, text: 'Twenty minutes of tempo: steady, deep breathing.' }, lastRep('The last effort. Keep it even.', 0)] }), easy(5)), cool(15)] }),
  ride({ id: 'b1-tempo-45-block', name: 'Blackwater', subtitle: 'Tempo 1:40, one long effort', family: 'tempo', bases: BOTH,
    purpose: 'One forty-five-minute effort at tempo, which is comfortably hard, then easy zone 2 riding. Start at the bottom of the range, because the first ten minutes will feel too easy and the last ten will not.',
    physiology: 'Your patience and pacing: holding one brisk effort for forty-five minutes without starting too fast.',
    blocks: [warm(20), st(45, 0.805, { label: 'Tempo', cues: [{ at: 0, text: 'Forty-five minutes. Start at the bottom of the range.' }, { at: 1500, text: 'Twenty-five minutes done. Keep your upper body still and relaxed.' }, lastMinute('Last minute of tempo.')] }), st(25, 0.655, { label: 'Zone 2' }), cool(10)] }),
  ride({ id: 'b1-tempo-2x15', name: 'Sully', subtitle: 'Tempo 50, 2 × 15', family: 'tempo', bases: BOTH,
    purpose: 'Two fifteen-minute efforts at tempo in fifty minutes, with three easy minutes between. Tempo is comfortably hard, and this is a good amount of it for a short ride.',
    physiology: 'Your ability to ride at a brisk pace that you could keep up for much longer than fifteen minutes.',
    blocks: [warm(10), rep(2, 'Tempo', st(15, 0.81, { label: 'Tempo', cues: [{ at: 0, text: 'Fifteen minutes of tempo.' }] }), easy(3)), cool(4)] }),
  ride({ id: 'b1-tempo-long-150', name: 'Nottoway', subtitle: 'Endurance 2:30 with tempo efforts', family: 'tempo', bases: BOTH, setting: 'outdoor',
    purpose: 'Two and a half hours with three fifteen-minute efforts at tempo, a comfortably hard effort, in the middle. The rest is easy zone 2 riding, including the ten minutes between efforts.',
    physiology: 'Your ability to ride for a long time and raise the pace several times along the way.',
    blocks: [warm(20), z2(30), ...setThen(3, 'Tempo', (last) => st(15, 0.81, { label: 'Tempo', cues: [{ at: 0, text: last ? 'The last fifteen minutes of tempo.' : 'Fifteen minutes of tempo.' }] }), z2(10), z2(30, { cues: [{ at: 0, text: 'Tempo done. Zone 2 to the finish.' }] })), cool(5)] }),
  ride({ id: 'b1-tempo-climb-75', name: 'Bull Run', subtitle: 'Tempo 75, seated climbing', family: 'tempo', bases: BOTH,
    purpose: 'Three twelve-minute efforts at tempo, a comfortably hard effort, seated at a climbing cadence of about 74 rpm. Between them you pedal quickly and lightly for five minutes.',
    physiology: 'The strength to climb for a long time without leaving the saddle, at an effort you can keep up.',
    blocks: [warm(12), rep(3, 'Tempo climb', st(12, 0.81, { label: 'Tempo climb', cadence: 74, cues: [{ at: 0, text: 'A long climb: about 74 rpm, seated, steady.' }] }), st(5, 0.6, { label: 'Spin', cadence: 95, cues: [{ at: 0, text: 'Down the other side: easy, quick pedaling in a light gear.' }] })), cool(12)] }),

  // ── Threshold ────────────────────────────────────────────────────────────
  ride({ id: 'b1-thr-3x8', name: 'Vesuvius', subtitle: 'Threshold 3 × 8', family: 'threshold', bases: BOTH, tag: { series: { id: 'threshold-short', rung: 4 } },
    purpose: 'Three eight-minute efforts at threshold, which is about your FTP, with four minutes easy between. The effort is hard but steady, like the climb out of Vesuvius that the ride is named for.',
    physiology: 'Your FTP, the highest power you can hold steadily, and your skill at spreading a hard effort evenly over eight minutes.',
    blocks: [warm(12), rep(3, 'Threshold', st(8, 0.975, { label: 'Threshold', cues: [{ at: 0, text: 'Eight minutes at threshold. Even pacing beats a fast start.' }, lastMinute('Last minute. Hold it.')] }), easy(4)), cool(8)] }),
  ride({ id: 'b1-thr-2x12-climb', name: 'The Priest', subtitle: 'Threshold 2 × 12, climbing', family: 'threshold', bases: BOTH, tag: { series: { id: 'threshold-short', rung: 2 } },
    purpose: 'Two twelve-minute efforts at threshold, which is about your FTP, seated at a climbing cadence of about 75 rpm. The ride is named for a mountain in Virginia, and should feel like a long, steady climb.',
    physiology: 'The power you can hold on a hard climb, and the leg strength to turn a bigger gear while you do.',
    blocks: [warm(12), rep(2, 'Threshold climb', st(12, 0.965, { label: 'Threshold climb', cadence: 75, cues: [{ at: 0, text: 'Twelve minutes, seated, about 75 rpm.' }, { at: 360, text: 'Halfway up.' }, lastMinute('The last minute of the climb.')] }), easy(5)), cool(9)] }),
  ride({ id: 'b1-thr-4x6', name: 'Wintergreen', subtitle: 'Threshold 4 × 6', family: 'threshold', bases: BOTH, tag: { series: { id: 'threshold-short', rung: 3 } },
    purpose: 'Four six-minute efforts at threshold, which is about your FTP, with three minutes easy between. The efforts are short enough to finish well even if this kind of riding is new to you.',
    physiology: 'Your ability to hold a hard, steady effort, practiced in pieces of six minutes.',
    blocks: [warm(10), rep(4, 'Threshold', st(6, 0.985, { label: 'Threshold', cues: [{ at: 0, text: 'Six minutes at threshold.' }, lastRep('The fourth. Finish as strong as you started.', 0)] }), easy(3)), cool(8)] }),
  ride({ id: 'b1-thr-20', name: 'Tinker Cliffs', subtitle: 'Threshold 20 straight', family: 'threshold', bases: BOTH, tag: { series: { id: 'threshold-short', rung: 1 } },
    purpose: 'One twenty-minute effort just under threshold, then easy zone 2 riding. There is no rest to break it up, so it shows you clearly what you can hold today.',
    physiology: 'Your ability to pace one long, hard effort, and the power you can hold for twenty minutes.',
    blocks: [warm(15), st(20, 0.965, { label: 'Threshold', cues: [{ at: 0, text: 'Twenty minutes. The first five should feel too easy.' }, { at: 600, text: 'Halfway. Keep it even; do not speed up.' }, lastMinute('Last minute. Keep it even to the end.')] }), z2(10), cool(8)] }),

  // ── Race and group rides ─────────────────────────────────────────────────
  ride({ id: 'b1-mix-granfondo-150', name: 'Monticello', subtitle: 'Gran fondo simulation 2:40', family: 'threshold', bases: POWER, setting: 'outdoor', tag: { purpose: 'mixed' },
    purpose: 'Two and a half hours and a little more, in the pattern of a gran fondo, which is a long organized ride with hills: a twelve-minute climb, three four-minute attacks, a second climb and a short, hard sprint. Between them you ride in zone 2. Eat as you would on the day.',
    physiology: 'Your ability to climb, follow a sudden change of pace and still finish strongly, all in one ride.',
    blocks: [warm(20), z2(30), st(12, 0.95, { label: 'First climb', cues: [{ at: 0, text: 'The first climb: steady, just under threshold.' }] }), z2(10), rep(3, 'Attacks', st(4, 1.03, { label: 'Attack', cues: [{ at: 0, text: 'An attack: go with it for four minutes.' }] }), easy(4)), z2(30, { cues: [{ at: 0, text: 'Back to easy riding. Eat and drink.' }] }), st(10, 0.975, { label: 'Second climb', cues: [{ at: 0, text: 'The last climb. Pace it from the bottom.' }] }), z2(10), secs(20, 1.7, { label: 'Sprint', cues: [{ at: 0, text: 'Sprint for the line!' }] }), cool(11.67)] }),
  ride({ id: 'b1-mix-fastgroup-135', name: 'Yorktown', subtitle: 'Fast group ride 2:15', family: 'threshold', bases: POWER, setting: 'outdoor', tag: { purpose: 'mixed' },
    purpose: 'Two and a quarter hours like a fast ride with a group: long spells at tempo, short, harder pushes when the pace goes up, two climbs and an all-out sprint. Ride it alone or use it to prepare for the group.',
    physiology: 'Your ability to follow other riders’ changes of pace and recover while you are still riding.',
    blocks: [warm(20), st(15, 0.83, { label: 'Tempo in the group', cues: [{ at: 0, text: 'Tempo in the group. Ride smoothly.' }] }), st(2, 1.09, { label: 'Close the gap', cues: [{ at: 0, text: 'The pace goes up. Close the gap.' }] }), st(12, 0.83, { label: 'Tempo in the group', cues: [{ at: 0, text: 'Tempo in the group. Ride smoothly.' }] }), st(5, 0.98, { label: 'Climb', cues: [{ at: 0, text: 'A climb, at threshold. Hard and steady to the top.' }] }), z2(10), st(3, 1.04, { label: 'Pull', cues: [{ at: 0, text: 'Your turn on the front.' }] }), st(15, 0.815, { label: 'Tempo in the group', cues: [{ at: 0, text: 'Tempo in the group. Ride smoothly.' }] }), st(2, 1.09, { label: 'Close the gap', cues: [{ at: 0, text: 'The pace goes up again. Close the gap.' }] }), st(6, 0.98, { label: 'Climb', cues: [{ at: 0, text: 'A climb, at threshold. Hard and steady to the top.' }] }), z2(8), allOut(15, 'Town-line sprint, all out', [{ at: 0, text: 'Town-line sprint!' }]), z2(32.75, { label: 'Zone 2 home' }), cool(5)] }),
  ride({ id: 'b1-mix-crit-70', name: 'Jamestown', subtitle: 'Criterium simulation 70', family: 'threshold', bases: POWER, setting: 'indoor', tag: { purpose: 'mixed' },
    purpose: 'Seventy minutes like a criterium, a race of many laps on a short circuit with sharp corners: a fast start, twelve hard accelerations, a five-minute effort alone in front and a thirty-second sprint. It is easiest to ride accurately on a trainer.',
    physiology: 'Your ability to speed up sharply again and again, with firm riding and not rest in between.',
    blocks: [warm(15), st(3, 1.045, { label: 'Fast start', cues: [{ at: 0, text: 'The race starts. Stay close behind the rider in front.' }] }), rep(6, 'Corners', st(0.25, 1.5, { label: 'Corner exit', cues: [{ at: 0, text: 'Out of the corner: accelerate!' }] }), st(1.75, 0.885, { label: 'In the group', cues: [{ at: 0, text: 'In the group. Settle, and be ready for the next corner.' }] })), easy(4), st(5, 1.05, { label: 'Breakaway', cues: [{ at: 0, text: 'You go off the front of the group. Hold this for five minutes.' }] }), easy(5), rep(6, 'Corners', st(0.25, 1.5, { label: 'Corner exit', cues: [{ at: 0, text: 'Corner! Accelerate.' }] }), st(1.75, 0.885, { label: 'In the group', cues: [{ at: 0, text: 'In the group. Settle, and be ready for the next corner.' }] })), st(0.5, 1.7, { label: 'Final sprint', cues: [{ at: 0, text: 'The final sprint: thirty seconds, hard and even to the line.' }] }), cool(13.5)] }),
  ride({ id: 'b1-mix-hillygroup-75', name: 'Luray', subtitle: 'Hilly group ride 75', family: 'threshold', bases: POWER, tag: { purpose: 'mixed' },
    purpose: 'Seventy-five minutes like a group ride over hills: tempo on the flat, three climbs at threshold, which is about your FTP, and one hard minute over the top of the second. There is easy riding between them.',
    physiology: 'Your ability to climb hard, keep going over the top, and recover before the next hill.',
    blocks: [warm(12), st(8, 0.815, { label: 'Tempo', cues: [{ at: 0, text: 'Tempo on the flat.' }] }), st(4, 0.985, { label: 'Climb', cues: [{ at: 0, text: 'A climb: threshold, seated.' }] }), z2(6), st(5, 0.985, { label: 'Climb', cues: [{ at: 0, text: 'The second climb. Save something for the top.' }] }), st(1, 1.2, { label: 'Over the top', cues: [{ at: 0, text: 'One very hard minute, over the top!' }] }), z2(8), st(8, 0.83, { label: 'Tempo', cues: [{ at: 0, text: 'Tempo on the flat.' }] }), st(4, 1.005, { label: 'Climb', cues: [{ at: 0, text: 'Last climb.' }] }), z2(9), cool(10)] }),

  // ── Anaerobic ────────────────────────────────────────────────────────────
  ride({ id: 'b1-ana-hr-hill-5x2', name: 'Hogback', subtitle: 'Anaerobic hill repeats 5 × 2 by heart rate', family: 'anaerobic', bases: BOTH,
    purpose: 'Five two-minute hill repeats well above threshold, seated at about 75 rpm, with four minutes easy between. Heart rate takes most of two minutes to climb, so it reaches its range only near the end: start firmly and keep the effort even from the first minute to the last.',
    physiology: 'The power you can hold for two hard minutes, as on a short, steep hill.',
    blocks: [...warmFirm(12), rep(5, 'Hill repeat', st(2, 1.25, { label: 'Hill repeat', cadence: 75, cues: [{ at: 0, text: 'Hard up the hill, seated, about 75 rpm, as even as you can.' }, lastRep('The last one. The same even effort as the first.', 0)] }), easy(4)), z2(6), cool(10)] }),
  ride({ id: 'b1-ana-3sets-3x1', name: 'Humpback Rocks', subtitle: 'Anaerobic, three sets of 3 × 1', family: 'anaerobic', bases: POWER,
    purpose: 'Three sets of three one-minute efforts far above threshold, with two minutes easy between efforts and seven between sets. The rests inside a set are too short to recover fully, so the third effort of each is the hardest.',
    physiology: 'Your ability to make a very hard one-minute effort again before you have fully recovered.',
    blocks: [...warmFirm(15), rep(3, 'Set 1', st(1, 1.375, { label: 'Anaerobic', cues: [{ at: 0, text: 'One minute, very hard.' }] }), easy(2)), easy(5, { cues: [{ at: 0, text: 'Between sets. Easy until the next one.' }], label: 'Between sets' }), rep(3, 'Set 2', st(1, 1.375, { label: 'Anaerobic', cues: [{ at: 0, text: 'One minute, very hard.' }] }), easy(2)), easy(5, { cues: [{ at: 0, text: 'Between sets. Easy until the next one.' }], label: 'Between sets' }), rep(3, 'Set 3', st(1, 1.375, { label: 'Anaerobic', cues: [{ at: 0, text: 'The last set.' }] }), easy(2)), z2(8), cool(8)] }),
];
