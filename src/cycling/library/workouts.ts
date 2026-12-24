import { relaxFloors } from '../engine/workout';
import type { Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { OUTDOOR } from './outdoor';
import { INDOOR } from './indoor';
import { RIDE_NAMES } from './names';
import { retag, withTags } from './tags';
import { BATCH1 } from './batch1';
import { BATCH2 } from './batch2';
import { withAutoCues } from './autoCues';
import { GUIDE_RIDES } from './guide';
import { withCueKinds } from './cueKinds';
import { reworked } from './rework';
import { ALL_OUT_STANDIN } from './trains';

// Small helpers so the library reads like a training plan, not JSON.
const m = (minutes: number) => Math.round(minutes * 60);
const step = (minutes: number, intensity: number, extra: Partial<WorkoutStep> = {}): WorkoutStep =>
  ({ kind: 'step', seconds: m(minutes), intensity, ...extra });
const warm = (minutes = 10) => step(minutes, 0.5, { intensityHigh: 0.65, label: 'Warm up' });
const cool = (minutes = 10) => step(minutes, 0.5, { label: 'Cool down', cues: [{ at: 0, text: 'The work is done. Spin it out easy.' }] });
const rep = (times: number, label: string, ...steps: WorkoutStep[]): WorkoutBlock => ({ kind: 'repeat', times, label, steps });

const lib = (w: Omit<Workout, 'source' | 'setting' | 'kind'>): Workout => relaxFloors({ ...w, source: 'library', setting: 'any', kind: 'ride' });

/**
 * The phase-1 starter library: 20 workouts across every family, each with a
 * short, standard or long feel so the calendar has something for most days.
 * Intensities are fractions of FTP; the engine renders them as HR when asked.
 */
export const CORE: Workout[] = [
  // Recovery
  lib({ id: 'lib-spin-30', name: 'Easy Spin', family: 'recovery', phases: ['any'], bases: ['power', 'hr'],
    purpose: 'Thirty minutes of light pedaling to move blood through tired legs the day after strength work or intervals. Keep the cadence high and the ego at home.',
    physiology: 'Circulation and neuromuscular refresh with almost no training stress.',
    blocks: [step(30, 0.45, { intensityHigh: 0.55, cadence: 95 })] }),
  lib({ id: 'lib-opener', name: 'Openers', family: 'recovery', phases: ['peak', 'taper'], bases: ['power'],
    purpose: 'The day before an event: a short ride with a few brisk efforts to wake the legs up without adding fatigue. You should finish feeling better than you started.',
    physiology: 'Neural activation; keeps the engine primed during a taper.',
    blocks: [warm(10), rep(3, 'Openers', step(1, 1.0), step(3, 0.5)), step(1, 1.2, { label: 'Sprint prime' }), cool(10)] }),

  // Endurance
  lib({ id: 'lib-z2-60', name: 'Foundation 60', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'An hour of steady zone 2. The bread and butter of aerobic fitness, and the ride most riders should be doing more of. Conversational the whole way.',
    physiology: 'Mitochondrial density, fat oxidation, capillary growth.',
    blocks: [warm(10), step(45, 0.62, { intensityHigh: 0.72, label: 'Steady' }), cool(5)] }),
  lib({ id: 'lib-z2-90', name: 'Foundation 90', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'Ninety minutes of zone 2 with three short cadence changes to keep the legs honest. Fuel from the first half hour.',
    physiology: 'Aerobic base; practices fueling for longer rides.',
    blocks: [warm(10), step(35, 0.62, { intensityHigh: 0.72 }), step(5, 0.68, { cadence: 100, label: 'High cadence' }), step(30, 0.62, { intensityHigh: 0.72 }), step(5, 0.68, { cadence: 100, label: 'High cadence' }), cool(5)] }),
  lib({ id: 'lib-long-150', name: 'Long Steady', family: 'endurance', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two and a half hours in the aerobic zone. The weekly long ride that builds the engine for a century. Watch heart rate against power in the last hour: if it drifts up more than five percent, aerobic base is the next thing to build.',
    physiology: 'Aerobic durability and glycogen sparing; the decoupling test ride.',
    blocks: [warm(15), step(130, 0.6, { intensityHigh: 0.72 }), cool(5)] }),

  // Tempo
  lib({ id: 'lib-tempo-2x20', name: 'Tempo 2 x 20', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twenty-minute blocks of comfortably hard riding. The feeling of a brisk group ride: hard to talk in full sentences, easy to keep going.',
    physiology: 'Muscular endurance and lactate clearance at a sustainable intensity.',
    blocks: [warm(12), rep(2, 'Tempo', step(20, 0.8, { intensityHigh: 0.86 }), step(5, 0.5)), cool(8)] }),
  lib({ id: 'lib-force-3x8', name: 'Low Cadence Force', family: 'tempo', phases: ['base'], bases: ['power'],
    purpose: 'Three eight-minute tempo efforts at sixty rpm, seated. Strength work on the bike, and the closest thing to lifting you can do in the saddle.',
    physiology: 'Muscular force production and pedaling economy.',
    blocks: [warm(12), rep(3, 'Force', step(8, 0.82, { cadence: 60 }), step(4, 0.5, { cadence: 95 })), cool(8)] }),

  // Sweet spot
  lib({ id: 'lib-ss-3x10', name: 'Sweet Spot 3 x 10', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'The entry point to sweet spot: three ten-minute efforts just below threshold. The most training effect per minute you can get without needing a day to recover.',
    physiology: 'FTP development with manageable fatigue.',
    blocks: [warm(12), rep(3, 'Sweet spot', step(10, 0.88, { intensityHigh: 0.93 }), step(5, 0.5)), cool(8)] }),
  lib({ id: 'lib-ss-3x15', name: 'Sweet Spot 3 x 15', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'The standard sweet spot session. Forty-five minutes of work, each block long enough that the last five minutes ask something of you.',
    physiology: 'FTP development; muscular endurance at high aerobic load.',
    blocks: [warm(12), rep(3, 'Sweet spot', step(15, 0.88, { intensityHigh: 0.93 }), step(5, 0.5)), cool(8)] }),
  lib({ id: 'lib-ss-2x20', name: 'Sweet Spot 2 x 20', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twenty-minute blocks. Long enough to mimic a sustained climb, short enough to recover from by the next morning.',
    physiology: 'Sustained sub-threshold power; pacing discipline.',
    blocks: [warm(12), rep(2, 'Sweet spot', step(20, 0.88, { intensityHigh: 0.93 }), step(6, 0.5)), cool(8)] }),
  lib({ id: 'lib-ss-long', name: 'Sweet Spot Progression', family: 'sweetspot', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Four blocks that climb through sweet spot, with the last one touching threshold. A ninety-minute session for a build week when the legs are ready.',
    physiology: 'Progressive overload within one ride.',
    blocks: [warm(12), step(12, 0.86), step(4, 0.5), step(12, 0.89), step(4, 0.5), step(12, 0.92), step(4, 0.5), step(10, 0.96), cool(10)] }),

  // Threshold
  lib({ id: 'lib-thr-2x20', name: 'Threshold 2 x 20', family: 'threshold', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'The classic. Two twenty-minute efforts at FTP. If you can finish both with the same power, your FTP is probably higher than you think.',
    physiology: 'Lactate threshold; time-trial pacing.',
    blocks: [warm(15), rep(2, 'Threshold', step(20, 0.97, { intensityHigh: 1.02 }), step(8, 0.5)), cool(10)] }),
  lib({ id: 'lib-over-under', name: 'Over-Unders 3 x 9', family: 'threshold', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Three nine-minute blocks alternating two minutes just over threshold with one minute just under. Teaches the body to clear lactate while still working, which is what a surging climb feels like.',
    physiology: 'Lactate shuttling and tolerance.',
    blocks: [warm(15), rep(3, 'Over-under', step(2, 1.05), step(1, 0.92), step(2, 1.05), step(1, 0.92), step(2, 1.05), step(1, 0.92), step(6, 0.5)), cool(10)] }),

  // VO2max
  lib({ id: 'lib-vo2-5x3', name: 'VO2max 5 x 3', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Five three-minute efforts well above threshold, with equal recovery. Hard. One of these a week is plenty in a base block, two at most in build.',
    physiology: 'Maximal oxygen uptake; cardiac stroke volume.',
    blocks: [warm(15), rep(5, 'VO2max', step(3, 1.12, { intensityHigh: 1.18 }), step(3, 0.5)), cool(10)] }),
  lib({ id: 'lib-vo2-30-30', name: '30/30s', family: 'vo2max', phases: ['build', 'peak'], bases: ['power'],
    purpose: 'Two sets of ten repetitions of thirty seconds hard, thirty seconds easy. The short intervals keep you at a high oxygen cost for longer than you could hold it continuously. Power only: heart rate cannot keep up.',
    physiology: 'VO2max with lower perceived strain per minute.',
    blocks: [warm(15), rep(10, 'Set 1', step(0.5, 1.2), step(0.5, 0.5)), step(5, 0.5, { label: 'Between sets', cues: [{ at: 0, text: 'Between sets. Easy until the next one.' }] }), rep(10, 'Set 2', step(0.5, 1.2), step(0.5, 0.5)), cool(10)] }),

  // Anaerobic and sprint
  lib({ id: 'lib-sprints', name: 'Neuromuscular Sprints', family: 'anaerobic', phases: ['build', 'peak', 'any'], bases: ['power'],
    purpose: 'Eight fifteen-second all-out sprints with long, lazy recoveries. Top-end power fades first without it, and this is the cheapest way to keep it. Fresh legs, full gas, long rests.',
    physiology: 'Neuromuscular power and recruitment of fast-twitch fibers.',
    blocks: [warm(15), rep(8, 'Sprints', step(0.25, 1.8), step(4.75, 0.5)), cool(10)] }),
  lib({ id: 'lib-anaerobic-6x1', name: 'Anaerobic 6 x 1', family: 'anaerobic', phases: ['peak'], bases: ['power'],
    purpose: 'Six one-minute efforts far above threshold, with five minutes between. The capacity to attack, bridge, or survive a steep pitch on a group ride.',
    physiology: 'Anaerobic capacity and buffering.',
    blocks: [warm(15), rep(6, 'Anaerobic', step(1, 1.35), step(5, 0.5)), cool(10)] }),

  // Longer and extra sessions
  lib({ id: 'lib-spin-45', name: 'Easy Spin 45', family: 'recovery', phases: ['any'], bases: ['power', 'hr'],
    purpose: 'Forty-five minutes of light pedaling with five one-minute spin-ups in the middle. For the day after the long ride when thirty minutes is not quite enough to feel loose.',
    physiology: 'Circulation and neuromuscular refresh.',
    // Spin-ups inside one easy ceiling (10 Nov 2026, step rule): the change is cadence, said in a cue, never watts.
    blocks: [step(15, 0.45, { intensityHigh: 0.55, label: 'Easy' }), rep(4, 'Spin-ups', step(1, 0.5, { intensityHigh: 0.58, cadence: 105, label: 'Spin-up', cues: [{ at: 0, text: 'Spin up to 105 rpm. No extra effort: same light gear.' }] }), step(1, 0.45, { intensityHigh: 0.55, label: 'Easy', cues: [{ at: 0, text: 'Back to your own cadence.' }] })), step(1, 0.5, { intensityHigh: 0.58, cadence: 105, label: 'Spin-up', cues: [{ at: 0, text: 'The last spin-up. Same light gear.' }] }), step(21, 0.45, { intensityHigh: 0.55, label: 'Easy', cues: [{ at: 0, text: 'Easy to the end.' }] })] }),
  lib({ id: 'lib-z2-120', name: 'Foundation 120', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'Two hours of zone 2 with a cadence change every half hour. The mid-week long ride for a rider with the time, or a weekend ride in a recovery week.',
    physiology: 'Aerobic base; fat oxidation.',
    blocks: [warm(10), step(25, 0.62, { intensityHigh: 0.72 }), step(5, 0.68, { cadence: 100, label: 'High cadence' }), step(25, 0.62, { intensityHigh: 0.72 }), step(5, 0.68, { cadence: 100, label: 'High cadence' }), step(25, 0.62, { intensityHigh: 0.72 }), step(5, 0.68, { cadence: 100, label: 'High cadence' }), step(15, 0.62, { intensityHigh: 0.72 }), cool(5)] }),
  lib({ id: 'lib-long-180', name: 'Long Steady 3:00', family: 'endurance', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Three hours in the aerobic zone. The weekly long ride once the base is in; eat from the first half hour and keep the second half as steady as the first.',
    physiology: 'Aerobic durability; glycogen sparing.',
    blocks: [warm(15), step(160, 0.6, { intensityHigh: 0.72 }), cool(5)] }),
  lib({ id: 'lib-long-210', name: 'Long Steady 3:30', family: 'endurance', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Three and a half hours of zone 2. Watch heart rate against power in the final hour: if it drifts up more than five percent, the base is not done yet.',
    physiology: 'Aerobic durability; the decoupling test at length.',
    blocks: [warm(15), step(190, 0.6, { intensityHigh: 0.72 }), cool(5)] }),
  lib({ id: 'lib-long-240', name: 'Long Steady 4:00', family: 'endurance', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Four hours. Century preparation: seventy grams of carbohydrate an hour after the first forty-five minutes, and a position you can hold for the last hour.',
    physiology: 'Event-specific durability.',
    blocks: [warm(15), step(220, 0.6, { intensityHigh: 0.72 }), cool(5)] }),
  lib({ id: 'lib-long-300', name: 'Long Steady 5:00', family: 'endurance', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Five hours of zone 2: the final long ride before a century, three to four weeks out. Nothing above zone 2, a proper stop for food, and a rest day after.',
    physiology: 'Deep aerobic durability.',
    blocks: [warm(15), step(280, 0.6, { intensityHigh: 0.72 }), cool(5)] }),
  lib({ id: 'lib-tempo-3x15', name: 'Tempo 3 x 15', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Three fifteen-minute tempo blocks with short recoveries. Forty-five minutes of comfortably hard riding; the staple of a base block for a rider who finds sweet spot too much every week.',
    physiology: 'Muscular endurance at moderate strain.',
    blocks: [warm(12), rep(3, 'Tempo', step(15, 0.8, { intensityHigh: 0.86 }), step(4, 0.5)), cool(8)] }),
  lib({ id: 'lib-thr-3x12', name: 'Threshold 3 x 12', family: 'threshold', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Thirty-six minutes at FTP in three efforts. Sits between 3 x 10 and 2 x 20 in the threshold progression; the recovery between efforts is long enough that each one should be as good as the first.',
    physiology: 'Lactate threshold; repeatability at FTP.',
    blocks: [warm(15), rep(3, 'Threshold', step(12, 0.97, { intensityHigh: 1.02 }), step(6, 0.5)), cool(10)] }),
  lib({ id: 'lib-vo2-4x5', name: 'VO2max 4 x 5', family: 'vo2max', phases: ['peak'], bases: ['power'],
    purpose: 'Four five-minute efforts above threshold with five minutes easy. Longer than 4 x 4 and the top of the VO2max progression; once a week at most, ridden fresh.',
    physiology: 'Maximal oxygen uptake; sustained high-intensity tolerance.',
    blocks: [warm(15), rep(4, 'VO2max', step(5, 1.08, { intensityHigh: 1.15 }), step(5, 0.5)), cool(10)] }),

  // Tests
  // 29 Oct 2026 (Step 1): a real test. The player builds its own open-ended ramp from the step size the rider picks;
  // these blocks only give the plan's own sums a test to count. Every screen draws and measures the test as the player
  // lays it out (player/timeline, laidOut).
  lib({ id: 'lib-ramp', name: 'Ramp Test', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true, test: 'ramp',
    purpose: 'Start easy and add a step every minute until you can’t hold it. Antogo works out your FTP from your best minute and offers to update it. Wear a breathing sensor and it also finds your two breathing thresholds and suggests power, heart-rate and breathing zones from them. With its warm-up and cool-down it takes between 20 and 30 minutes, because it ends when you stop. Ride it on the trainer at the start of each block.',
    physiology: 'FTP and VO2max estimates; with a breathing sensor, breathing thresholds (VT1 and VT2).',
    blocks: [step(5, 0.46, { label: 'Warm up' }),step(1, 0.52), step(1, 0.58), step(1, 0.64), step(1, 0.7), step(1, 0.76), step(1, 0.82), step(1, 0.88), step(1, 0.94), step(1, 1.0), step(1, 1.06), step(1, 1.12), step(1, 1.18), step(1, 1.24), step(1, 1.3), step(1, 1.36), cool(10)] }),
  // Build 1, Stage 3 (22 Dec 2026): the STC test. The player lays out its own steps from the rider's last ramp test
  // (player/stcTest); these blocks only draw the familiar shape in the Library and on the calendar. The two efforts are
  // ridden until the rider can't: their lengths here are never shown.
  lib({ id: 'lib-stc', name: 'STC test', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true, test: 'stc',
    purpose: 'Two efforts at one set wattage, with exactly 3 minutes easy between. The trainer holds the wattage; you ride each effort until you can’t. Antogo works out your verified FTP, your STC and your recovery. Ride it after a rest day, on a later day than your ramp test.',
    physiology: 'Verified FTP, Supra-Threshold Capacity (STC) and recovery.',
    blocks: [step(15, 0.5, { intensityHigh: 0.65, label: 'Warm up' }), step(10, 1.1, { label: 'First effort' }), step(3, 0.5, { label: 'Easy riding' }), step(6, 1.1, { label: 'Second effort' }), step(10, 0.47, { intensityHigh: 0.53, label: 'Cool down' })] }),
  // 7 Nov 2026 (Step 2c): the ride that gives Antogo the steady breathing it needs to find the first breathing
  // threshold, which a ramp cannot show with every strap. Nine 5-minute steps, one in the middle of each 5%-of-FTP
  // band from 50% to 95%; ridden twice on different days with the strap, it clears the history read's floors.
  lib({ id: 'lib-breath-steps', name: 'Breathing Steps', family: 'test', phases: ['any'], bases: ['power'], trainerOnly: true,
    purpose: 'Nine steady steps of five minutes, each a little harder, from easy to just under threshold, with a breathing sensor on. Antogo gathers your breathing at each effort to find your first breathing threshold, which a ramp often can’t show. Ride it twice on different days and Settings will show what it found. If the last two steps are too much on the day, end the ride after the seventh.',
    physiology: 'Breathing at nine steady efforts for the first breathing threshold (VT1); an easy aerobic ride in itself.',
    blocks: [step(10, 0.5, { label: 'Warm up' }), step(5, 0.53, { label: 'Step 1' }), step(5, 0.58, { label: 'Step 2' }), step(5, 0.63, { label: 'Step 3' }), step(5, 0.68, { label: 'Step 4' }), step(5, 0.73, { label: 'Step 5' }), step(5, 0.78, { label: 'Step 6' }), step(5, 0.83, { label: 'Step 7' }), step(5, 0.88, { label: 'Step 8' }), step(5, 0.93, { label: 'Step 9' }), cool(5)] }),
  lib({ id: 'lib-20min', name: 'FTP Test, 20 minutes', family: 'test', phases: ['any'], bases: ['power', 'hr'], test: '20min',
    purpose: 'A thorough warm-up, then twenty minutes as hard as you can hold evenly. FTP is ninety-five percent of the result; on heart rate, your average over the last fifteen minutes is a good LTHR. Harder than the ramp test, closer to the truth for steady-state riders.',
    physiology: 'FTP and LTHR estimate.',
    blocks: [warm(15), step(5, 1.05, { label: 'Blow out' }), step(10, 0.5), step(20, 1.0, { label: 'Test' }), cool(10)] }),
  lib({ id: 'lib-lthr-30', name: 'LTHR Test, 30 minutes', family: 'test', phases: ['any'], bases: ['hr'],
    purpose: 'Thirty minutes at the hardest pace you can hold evenly, alone. Press lap at ten minutes: the average heart rate of the final twenty minutes is your lactate threshold heart rate. The test to run when you are training by heart rate.',
    physiology: 'LTHR estimate (Friel protocol).',
    blocks: [warm(15), step(30, 1.0, { label: 'Test, lap at 10 min' }), cool(10)] }),

  // 23 Oct 2026 (Batch 6, B6): lengths the planner asks for that the Library lacked, so plans can be built from named rides.
  lib({ id: 'lib-z2-105', name: 'Foundation 105', family: 'endurance', phases: ['base', 'build', 'any'], bases: ['power', 'hr'],
    purpose: 'An hour and three quarters of steady zone 2: longer than a midweek ride, shorter than the weekend one. Fuel from the first half hour.',
    physiology: 'Aerobic base and durability.',
    blocks: [warm(10), step(90, 0.62, { intensityHigh: 0.72, label: 'Steady' }), cool(5)] }),
  lib({ id: 'lib-ss-2x12', name: 'Sweet Spot 2 x 12', family: 'sweetspot', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twelve-minute sweet spot efforts in fifty minutes: a full session for a short window.',
    physiology: 'FTP development with manageable fatigue.',
    blocks: [warm(10), rep(2, 'Sweet spot', step(12, 0.88, { intensityHigh: 0.93 }), step(4, 0.5)), cool(8)] }),
  lib({ id: 'lib-tempo-2x12', name: 'Tempo 2 x 12', family: 'tempo', phases: ['base', 'build'], bases: ['power', 'hr'],
    purpose: 'Two twelve-minute blocks of tempo in forty-five minutes: brisk, steady and over quickly.',
    physiology: 'Muscular endurance at a sustainable intensity.',
    blocks: [warm(10), rep(2, 'Tempo', step(12, 0.8, { intensityHigh: 0.86 }), step(4, 0.5)), cool(3)] }),
  lib({ id: 'lib-thr-3x6', name: 'Threshold 3 x 6', family: 'threshold', phases: ['build'], bases: ['power', 'hr'],
    purpose: 'Three six-minute efforts at FTP in forty-five minutes: the short way into threshold work.',
    physiology: 'Lactate threshold; raises FTP directly.',
    blocks: [warm(10), rep(3, 'Threshold', step(6, 0.95, { intensityHigh: 1.0 }), step(3, 0.5)), cool(8)] }),
  // 23 Oct 2026 (Batch 6, B2.5): hard rides that work by heart rate, so a rider training by heart rate
  // is never handed a power-only session. Efforts long enough for the heart rate to get there.
  lib({ id: 'lib-vo2-hr-4x4', name: 'VO2max 4 x 4 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'VO2max for a rider training by heart rate: four four-minute efforts, long enough for the heart rate to get there and sit there. Start each one hard and hold it; heart rate lags the legs by a minute.',
    physiology: 'Maximal oxygen uptake.',
    blocks: [warm(10), rep(4, 'VO2max', step(4, 1.1, { intensityHigh: 1.18 }), step(4, 0.5, { label: 'Easy' })), step(10, 0.62, { intensityHigh: 0.7, label: 'Zone 2' }), cool(8)] }),
  lib({ id: 'lib-vo2-hr-5x5', name: 'VO2max 5 x 5 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Five five-minute efforts above threshold, the longest VO2max set there is: by heart rate, each effort spends its last three minutes where it counts. Start hard, hold, and recover fully between.',
    physiology: 'Maximal oxygen uptake, with time at intensity.',
    blocks: [warm(10), rep(5, 'VO2max', step(5, 1.08, { intensityHigh: 1.15 }), step(5, 0.5, { label: 'Easy' })), step(20, 0.62, { intensityHigh: 0.7, label: 'Zone 2' }), cool(10)] }),
  lib({ id: 'lib-anaerobic-hr', name: 'Anaerobic 6 x 2 by heart rate', family: 'anaerobic', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Six two-minute efforts well above threshold with four minutes easy between. Heart rate will not settle in two minutes, so the watch\'s target is a floor to pass, not a band to hold: go by feel, as hard as you can keep even for the whole two minutes.',
    physiology: 'Anaerobic capacity; tolerance of hard efforts.',
    blocks: [warm(12), rep(6, 'Anaerobic', step(2, 1.2, { intensityHigh: 1.3 }), step(4, 0.5, { label: 'Easy' })), step(4, 0.62, { label: 'Zone 2' }), cool(8)] }),
  // 30 Oct 2026 (the plan engine, from the sweep): short hard rides for 45-minute days, by heart rate and by power.
  lib({ id: 'lib-vo2-hr-45', name: 'Short VO2max 4 x 4 by heart rate', family: 'vo2max', phases: ['build', 'peak'], bases: ['power', 'hr'],
    purpose: 'Four four-minute efforts in forty-five minutes: VO2max for a rider training by heart rate on a short day. Start each effort hard and hold it; the heart rate takes a minute to get there.',
    physiology: 'Maximal oxygen uptake.',
    blocks: [warm(10), rep(4, 'VO2max', step(4, 1.1, { intensityHigh: 1.18 }), step(3, 0.5, { label: 'Easy' })), cool(7)] }),
  lib({ id: 'lib-anaerobic-45', name: 'Short anaerobic 6 x 1', family: 'anaerobic', phases: ['peak'], bases: ['power'],
    purpose: 'Six one-minute efforts far above threshold in forty-five minutes, three minutes easy between: the capacity to attack or bridge, on a short day.',
    physiology: 'Anaerobic capacity and buffering.',
    blocks: [warm(12), rep(6, 'Anaerobic', step(1, 1.3, { intensityHigh: 1.4 }), step(3, 0.5)), cool(9)] }),
  lib({ id: 'lib-anaerobic-hr-45', name: 'Short anaerobic 5 x 2 by heart rate', family: 'anaerobic', phases: ['peak'], bases: ['power', 'hr'],
    purpose: 'Five two-minute efforts well above threshold in forty-five minutes. Heart rate will not settle in two minutes, so its target is a floor to pass: go by feel, as hard as you can keep even for the whole two minutes.',
    physiology: 'Anaerobic capacity; tolerance of hard efforts.',
    blocks: [warm(10), rep(5, 'Anaerobic', step(2, 1.2, { intensityHigh: 1.3 }), step(3, 0.5, { label: 'Easy' })), cool(10)] }),
];

/** The whole library: core sessions, trail-shaped outdoor rides, indoor short forms (every step given a cue), and the two batches of 9–10 Nov. */
export const LIBRARY: Workout[] = [...[...[...CORE, ...OUTDOOR, ...INDOOR].map((w) => {
  const place = RIDE_NAMES[w.id];
  return withAutoCues(reworked(withTags(place ? { ...w, name: place, subtitle: w.name } : w)));
}), ...[...BATCH1, ...BATCH2].map(reworked)].map((w) => withCueKinds(sprintsAllOut(w))), ...GUIDE_RIDES];

/**
 * Sprints are all out (12 Nov 2026, brief B3): a Library sprint that had a percentage target (150 to 180% of FTP)
 * becomes an all-out step with no target. A step is a sprint when it is named one (or is in the sprint ride
 * itself), very hard, and 30 seconds or shorter. Its load estimate uses the guide's stand-in.
 */
export function isPercentSprint(w: Workout, s: WorkoutStep): boolean {
  return !s.allOut && s.intensity >= 1.5 && s.seconds <= 30 && (/sprint|standing start/i.test(s.label ?? '') || w.id === 'lib-sprints');
}
function sprintsAllOut(w: Workout): Workout {
  if (w.kind !== 'ride') return w;
  const conv = (s: WorkoutStep): WorkoutStep => (isPercentSprint(w, s) ? { ...s, allOut: true, intensity: ALL_OUT_STANDIN, intensityHigh: undefined, label: /all out/i.test(s.label ?? '') ? s.label : `${s.label ?? 'Sprint'}, all out` } : s);
  if (!w.blocks.some((b) => (b.kind === 'step' ? isPercentSprint(w, b) : b.steps.some((s) => isPercentSprint(w, s))))) return w;
  const blocks = w.blocks.map((b): WorkoutBlock => (b.kind === 'step' ? conv(b) : { ...b, steps: b.steps.map(conv) }));
  // The tags were worked out from the old steps: work them out again, keeping what the ride stated about itself.
  return retag({ ...w, blocks });
}

export function libraryById(id: string): Workout | undefined {
  return LIBRARY.find((w) => w.id === id);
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
