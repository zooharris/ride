import { family, fixedNumbers, metricNames, midSentence } from '../engine/metrics';
import { PLAN_STC_MOST } from '../engine/stcRule';
/**
 * The app's words for its numbers, in one place: Help's "The numbers,
 * explained" reads `long`, the hover texts on Today, the fitness chart and the
 * activity page read `short`, so the two can never drift apart. Change a
 * definition here and both follow.
 */

/** The seven zones, named; the key under every zone chart. */
export const ZONE_NAMES = ['recovery', 'endurance', 'tempo', 'threshold', 'VO2max', 'anaerobic', 'sprint'] as const;
export const ZONE_KEY = ZONE_NAMES.map((n, i) => `Z${i + 1} ${n}`).join(' · ');

export interface Term { term: string; short: string; long: string }

export const GLOSSARY = {
  runLoad: {
    term: 'Run load',
    short: 'The training load of a run, worked out from your heart rate and the time you ran',
    long: 'The training load of a run. Antogo works it out from your heart rate and the time you ran, in the same way as for a ride recorded without a power meter. If the run has no heart rate and you are connected to Intervals.icu, Antogo uses the load that Intervals.icu worked out for it. With neither, the run counts 55 points for each hour and the figure is marked ≈ to show that it is an estimate.',
  },
  tss: {
    term: 'Training load',
    short: 'How much a ride took out of you, as one number, from how hard it was and how long it lasted. One hour at your FTP scores 100',
    long: 'One number for how much a session took out of you, from how hard it was and how long it lasted. One hour of riding at your FTP scores 100, an easy hour scores about 50, and two hours score twice what one hour does. For a ride, “how hard” is its Weighted power compared with your FTP. Many popular apps work out a load in a similar way, so this figure is close to theirs. When a ride was recorded without a power meter, Antogo works the load out from heart rate, so that the same effort scores about the same. A ride with neither power nor heart rate is scored from its length alone and marked ≈. A recording shorter than five minutes, or one made at the speed of a car, counts 0. Strength, mobility and walks are scored from their length and how hard they were, and an effort rating that you give replaces Antogo’s figure. An activity without power has this one load whichever metrics you have chosen in Settings.',
  },
  ownLoad: {
    term: 'Effective Load',
    short: 'How much a ride took out of you, as one number, from its Effective Power and how long it lasted. One hour at your FTP scores 100',
    long: 'Antogo’s own measure of how much a ride took out of you, from how hard it was and how long it lasted. One hour of riding at your FTP scores 100, and two hours score twice what one hour does. “How hard” is the ride’s Effective Power compared with your FTP, so the figure is individual to you: it rests on what the ride demanded of your body and on your own measured FTP, not on averages across a population of riders. On a ride with many surges and pauses it is lower than Training load, the figure worked out the way many popular apps do; on a steady ride the two are nearly equal. Walks, runs, strength sessions and rides scored from heart rate have a single load, which is added to Effective Load in your weekly totals, your fitness and your fatigue.',
  },
  ftp: {
    term: 'FTP',
    short: 'Functional threshold power: the highest power you can hold in a steady state, in watts',
    long: 'Functional threshold power, in watts: the highest power you can hold while your breathing and the effort in your legs remain stable. A little below it you can continue for a long time. A little above it the effort becomes harder minute by minute, until you have to ease off. Antogo sets your power zones and the ranges of your workouts as percentages of it. A note beside your FTP says where the figure came from: entered by you, a ramp test, a 20-minute test, your rides, or an STC test, which is the only one that verifies it. Help, under Settings, explains how a ramp test\'s figure is worked out (How Antogo works out your FTP).',
  },
  verifiedFtp: {
    term: 'Verified FTP',
    short: 'An FTP that Antogo has measured from two of your tests, a ramp test and an STC test, instead of estimating it as a fixed percentage of one test’s result',
    long: 'An FTP that Antogo has measured from two of your tests, a ramp test and an STC test, instead of estimating it as a fixed percentage of one test’s result. This is the more accurate method for most riders, because a fixed percentage suits only the average rider. Sports scientists call a figure measured in this way Critical Power, or CP. If your later rides show that you can do more, Antogo offers to raise it. It never lowers a verified FTP from your rides.',
  },
  stc: {
    term: 'Supra-Threshold Capacity (STC)',
    short: 'The amount of work you can do above your FTP before you have to ease off, in kilojoules, a unit of energy',
    long: 'The amount of work you can do above your FTP before you have to ease off. It is measured in kilojoules, a unit of energy. Riding a little above your FTP uses it slowly, so the effort lasts several minutes; riding far above uses it quickly, so the effort lasts a minute or two. Two riders with the same FTP can have very different amounts, which most training apps cannot see. An STC test measures yours. Exercise scientists commonly call this quantity W′ (said “W prime”); Antogo calls it Supra-Threshold Capacity because that name describes what it is.',
  },
  recovery: {
    term: 'Recovery (of STC)',
    short: 'How much of your STC came back in 3 minutes of easy riding during your STC test',
    long: 'When you ease off to a power below your FTP, the STC you have used comes back, quickly at first and then more slowly. This figure is the share of yours that came back in 3 minutes of easy riding during your STC test. STC comes back more slowly the closer you ride to your FTP, and Antogo allows for that. A higher figure means that you are ready for the next hard effort sooner.',
  },
  peakStc: {
    term: 'Peak STC use',
    short: 'The largest share of your Supra-Threshold Capacity (STC) that was in use at any moment of the ride. At 100% you would have had to ease off',
    long: 'The largest share of your STC that was in use at any moment of a ride. Riding above your FTP uses STC, and easing off gives it back. At 100% you would have had to ease off. A figure above 100% usually means that your STC has grown since your test, or that a power reading was too high. It appears on rides from the day of your first STC test.',
  },
  stcDemand: {
    term: 'STC demand',
    short: 'How much of your STC a planned ride would use at its hardest moment, if you rode at the middle of each range',
    long: `How much of your STC a planned ride would use at its hardest moment, if you rode at the middle of each range. It is given as a word: Low, Moderate, High, Very high, or Beyond your STC, which means that you could not finish one of the efforts as written. Antogo works it out from your FTP, your STC and your recovery, and shows it on a Library ride’s page once you have taken the STC test. From then on, your plan does not offer you rides that would use more than ${Math.round(PLAN_STC_MOST * 100)}% of your STC.`,
  },
  lthr: {
    term: 'Threshold heart rate',
    short: 'Your heart rate when you ride steadily at your FTP, in beats per minute',
    long: 'Your heart rate when you ride steadily at your FTP, in beats per minute. Your heart-rate zones are set from it. Some devices and platforms call it LTHR, short for lactate threshold heart rate. Running and walking have a threshold heart rate of their own, usually a few beats higher. You set the top of each heart-rate zone in Settings, as a percentage of this figure or in beats per minute. Runs and walks use the separate table for activities on foot.',
  },
  zones: {
    term: 'Zones',
    short: ZONE_KEY,
    long: `Bands of effort, numbered from the easiest to the hardest: ${ZONE_NAMES.map((n, i) => `${i + 1} ${n}`).join(', ')}. Riding in different zones trains different abilities, which is why each step of a workout asks for one kind of effort. Each zone is a range of power and a range of heart rate, set in the zone tables in Settings, with separate tables for riding and for runs and walks. The zones always have the same colors: gray, blue, green, yellow, orange, red, purple. Charts label them Z1 to Z7, with the names underneath. If Intervals.icu reports heart-rate zones of its own for an activity, Antogo shows those as it receives them.`,
  },
  np: {
    term: 'Weighted power',
    short: 'A second figure for the steady power a ride was worth, calculated the way many popular apps calculate it. Antogo shows it so that you can compare',
    long: 'A second figure, in watts, for the steady power a ride was worth. Antogo works it out in the way many popular apps and bike computers do, so it is the figure to compare with theirs. It counts short surges more heavily than Effective Power does, so it is the higher of the two on a ride with many surges, and nearly equal to it on a steady ride. Antogo shows it for reference and bases its own figures on Effective Power, unless you choose conventional metrics in Settings. Calendar rows show it as "180 W weighted". The lesson “Effective Power” compares the two.',
  },
  ownPower: {
    term: 'Effective Power',
    short: 'The power you would have had to hold steadily for the whole ride to put the same metabolic burden on your body, in watts',
    long: 'The power, in watts, that you would have had to hold steadily for the whole ride to put the same metabolic burden on your body as the ride did. Power on a real ride rises and falls all the time, so its plain average understates how demanding the ride was. Effective Power gives one figure that can be compared from ride to ride, whether a ride was steady or full of surges. Antogo calculates it differently from many popular apps, which commonly use a calculation called Normalized Power (a trademark of TrainingPeaks) that is not as accurate for most riders. In our study of more than a million rides from thousands of riders, Effective Power predicted the riders’ heart rates more closely than that calculation did for about three riders in four. Calendar rows show it as "176 W effective". The lesson “Effective Power” explains how it is worked out.',
  },
  intensity: {
    term: 'Intensity',
    short: 'Weighted power divided by your FTP. At 1.00 the ride was as demanding as riding at your FTP; an easy endurance ride is about 0.70',
    long: 'How hard a ride was for you, as one number: its Weighted power divided by your FTP. At 1.00 the ride was as demanding as riding steadily at your FTP for the same time. An easy endurance ride is about 0.70. A ride recorded without a power meter has no Intensity, and Antogo judges how hard it was from your heart rate.',
  },
  ownIntensity: {
    term: 'Effective Intensity',
    short: 'Effective Power divided by your FTP. At 1.00 the ride was as demanding as riding at your FTP; a steady endurance ride is about 0.70',
    long: 'How hard a ride was for you, as one number: its Effective Power divided by your FTP. At 1.00 the ride was as demanding as riding steadily at your FTP for the same time. A steady endurance ride is about 0.70. An endurance ride outdoors with many surges and pauses is about 0.60, because Effective Power gives a short surge less weight. A ride recorded without a power meter has no Effective Intensity, and Antogo judges how hard it was from your heart rate.',
  },
  fitness: {
    term: 'Fitness',
    get short(): string { return `Your average daily ${loadName()} over about the last six weeks, with recent days counting most`; },
    get long(): string { return `A measure of how much training you have been doing: the average of your daily ${loadName()} over about the last six weeks, with recent days counting more than older ones. It rises slowly when you train consistently and falls slowly when you stop. A plan toward a goal is built to bring your fitness to the level the goal needs by its date. When Antogo’s metrics are chosen in Settings, this number is usually lower than under conventional metrics, because a ride with many surges scores a lower load. A lower number for that reason does not mean that you are less fit.`; },
  },
  fatigue: {
    term: 'Fatigue',
    get short(): string { return `Your average daily ${loadName()} over about the last week, with recent days counting most`; },
    get long(): string { return `A measure of how tired your recent training has left you: the average of your daily ${loadName()} over about the last week, with recent days counting most. It is on the same scale as fitness. It rises quickly after hard days and falls quickly with rest.`; },
  },
  form: {
    term: 'Form',
    short: 'Fitness minus fatigue: how fresh you are. Negative while your training is building, positive when you are rested',
    // The bands are the ones in force, in the family of metrics that leads (engine/metrics).
    get long(): string {
      const { much, building, fresh, top } = fixedNumbers().form;
      return `How fresh you are today: your fitness minus your fatigue. Fitness changes slowly and fatigue changes quickly, so a hard week pushes form down and an easy week lets it rise. Training raises fitness only while fatigue is above it, so form is negative whenever your training is building. The charts shade four ranges of form and name them. Too much is −${-much} or lower: you are doing more than you can absorb, and an easier week is due. Building is between −${-much} and −${-building}: your training is raising your fitness at a rate you can absorb. Balanced is from −${-building} to +${fresh}, as in a recovery week. Fresh is from +${fresh} to +${top}, which is where to be on the day of an event, although staying there for long means that your fitness is falling.`;
    },
  },
  ramp: {
    term: 'Ramp rate',
    short: 'How many points your fitness is rising each week',
    get long(): string { return `How many points your fitness is rising each week. Raising fitness too fast brings more fatigue than you can recover from, so a plan limits the rate: to ${fixedNumbers().fitness.climbMasters} points a week when “Masters (more recovery)” is turned on, and to more when your data show that you recover well.`; },
  },
  powerCurve: {
    term: 'Power curve, W/kg',
    short: 'The highest average power you have held for each length of effort, from a few seconds to several hours',
    long: 'The highest average power you have held for each length of effort, from a few seconds to several hours, drawn as one curve. It shows where you are strongest: in short efforts, in long ones, or in both. Watts per kilogram (W/kg) divides the power by your body weight. It is the fairer way to compare riders on climbs, where a heavier rider needs more power to go at the same speed.',
  },
  ef: {
    term: 'Watts per heartbeat',
    get short(): string { return `${metricNames().power} divided by your average heart rate: the power you produce for each heartbeat. A rise over months on the same kind of ride is a sign of improving endurance fitness`; },
    get long(): string { return `${metricNames().power} divided by your average heart rate: the power you produce for each heartbeat. When it rises over months on the same kind of ride, your heart is doing less work for the same power, which is a sign of improving endurance fitness.`; },
  },
  drift: {
    term: 'Heart-rate drift',
    short: 'How much your heart rate rose in the second half of a ride for the same power. Under 5% on a long, steady ride is a sign of good endurance fitness',
    long: 'How much your heart rate rose in the second half of a ride, compared with the first half, for the same power. On a long ride the heart gradually has to work harder to produce the same power, and the better your endurance fitness, the smaller that rise. Under 5% on a long, steady ride is a sign of good endurance fitness. Antogo leaves out the first ten minutes as a warm-up, and gives a figure when at least half an hour of pedaling remains. The charts that follow drift over months use only steady endurance rides of an hour or more, and leave out a figure beyond 15% in either direction, because it means that the ride was not steady enough to judge.',
  },
  hrv: {
    term: 'HRV',
    short: 'Heart-rate variability: how much the time between your heartbeats varies, measured overnight by your watch or ring. Higher than your four-week normal usually means recovered; lower means stress or fatigue.',
    long: 'Heart-rate variability: the small variation in the time between one heartbeat and the next, measured overnight by a watch or ring, in milliseconds. A rested body shows more variation. Antogo compares each morning with your own normal over the last four weeks. Higher than your normal usually means that you have recovered; lower means stress, fatigue or the start of an illness.',
  },
  sleep: {
    term: 'Sleep',
    short: 'How long and how well you slept last night, compared with your normal over the last four weeks.',
    long: 'How long and how well you slept last night, as your watch or ring recorded it, compared with your normal over the last four weeks.',
  },
  restingHr: {
    term: 'Resting heart rate',
    short: 'Your heart rate at rest this morning, compared with your normal over the last four weeks. Higher than normal is a sign of fatigue, or of an illness starting.',
    long: 'Your heart rate at rest this morning, compared with your normal over the last four weeks. Higher than normal is a sign of fatigue, or of an illness starting.',
  },
  vo2max: {
    term: 'VO2max estimate',
    short: 'The most oxygen your body can use at full effort, estimated from a Ramp Test',
    long: 'The most oxygen your body can use at full effort, in milliliters for each kilogram of body weight each minute. The more oxygen you can use, the more power you can produce for efforts of several minutes. A laboratory measures it from the air you breathe out. Antogo estimates it from the highest power you reached in a Ramp Test and your weight, using a published formula (Hawley and Noakes). The estimate is best used to follow your own change from one test to the next; it will not exactly match a laboratory’s figure.',
  },
  vt: {
    term: 'Breathing thresholds (VT1, VT2)',
    short: 'The two points in a Ramp Test at which your breathing starts to rise more steeply. The first marks the top of easy endurance riding; the second, the hardest effort you can sustain',
    long: 'In a Ramp Test ridden with a breathing sensor, the amount of air you breathe each minute rises steadily as the power rises, and then rises more steeply at two points. The first point, called VT1 (the first ventilatory threshold), marks the top of endurance riding that you can continue for hours. The second, VT2, marks the hardest effort you can sustain for long. A laboratory finds two similar points by measuring a substance called lactate in blood samples, and calls them LT1 and LT2. The breathing thresholds indicate the same two boundaries without a blood test. Antogo sets your breathing zones from them: zone 2 ends at VT1 and zone 3 ends at VT2.',
  },
  readiness: {
    term: 'Readiness',
    short: 'A score out of 100 for how ready you are to train today, from your overnight readings and your form, each compared with your own normal over the last four weeks',
    long: 'A score out of 100 for how ready you are to train today. It combines your overnight readings and your form, each compared with your own normal range over the last four weeks: HRV (35% of the score), sleep (25%, from its length and your device’s sleep score), your resting heart rate and your heart rate while asleep (20% between them), your breathing rate while asleep (5%) and form (15%). A morning at your normal scores about 70. A score of 65 or more reads Ready, 50–64 Ease off a little, 35–49 Keep it easy, and under 35 Rest. Two low mornings in a row count extra, a breathing rate well above your normal moves the result down one step, and a rapid rise in your load takes 5 points off.',
  },
  effort: {
    term: 'Effort',
    short: 'How hard a session felt to you, from 1 (easy) to 10 (as hard as you could go)',
    long: 'How hard a session felt to you, from 1 (easy) to 10 (as hard as you could go). Coaches call this a rating of perceived exertion, or RPE. Antogo uses it when you log a session by hand, and to work out the training load of a strength session.',
  },
} satisfies Record<string, Term>;

/** A term in the family of metrics that leads, for the hover texts and the "i" on its figures. */
export const leadTerm = (of: 'power' | 'intensity' | 'load'): Term => (family() === 'effective'
  ? { power: GLOSSARY.ownPower, intensity: GLOSSARY.ownIntensity, load: GLOSSARY.ownLoad }
  : { power: GLOSSARY.np, intensity: GLOSSARY.intensity, load: GLOSSARY.tss })[of];

/**
 * What a short "load" or "intensity" stands for, for its hover text (22 Dec 2026). The short words are for tight rows
 * only (calendar rows, week totals, list cards, the player's strip, chart units); anywhere with room uses the full
 * name, from engine/metrics' metricNames.
 */
export const fullNameTip = (of: 'intensity' | 'load'): string => `${metricNames()[of]}: ${leadTerm(of).short}`;

/** The load of the family that leads, inside a sentence. */
const loadName = (): string => midSentence(metricNames().load);

/** The order of Help's "The numbers, explained". */
export const NUMBERS_ORDER: Array<keyof typeof GLOSSARY> = ['ftp', 'verifiedFtp', 'stc', 'recovery', 'peakStc', 'stcDemand', 'ownPower', 'ownIntensity', 'ownLoad', 'np', 'intensity', 'tss', 'lthr', 'vo2max', 'vt', 'zones', 'fitness', 'fatigue', 'form', 'ramp', 'powerCurve', 'ef', 'drift', 'hrv', 'readiness', 'effort', 'runLoad'];

/** The hover text on each readiness row on Today. */
export const READINESS_HELP: Record<string, string> = {
  HRV: GLOSSARY.hrv.short,
  Sleep: GLOSSARY.sleep.short,
  'Resting HR': GLOSSARY.restingHr.short,
  'Sleeping HR': 'Your average heart rate while asleep. Lower than your normal means recovered; a few beats higher means strain, a late meal or drink, heat, or illness coming on.',
  'Breathing rate': 'Breaths a minute while asleep. It barely moves from night to night, so a rise of one or two above your normal is one of the earliest signs of illness.',
  get Form(): string { const { fresh, event } = fixedNumbers().form; return `Fitness minus fatigue: how fresh you are. Negative while your training is building, positive when you are rested. From +${fresh} to +${event} is the range to aim for on the day of an event.`; },
};
