import { family, fixedNumbers, metricNames } from '../engine/metrics';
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
    short: 'A run scored from heart rate and time, then Intervals.icu, then 55 an hour',
    long: 'A run is scored from heart rate and time, the same way an HR-only ride is. With no heart rate it takes Intervals.icu\'s own load; with neither, 55 an hour, marked ≈ as an estimate.',
  },
  tss: {
    term: 'Training load',
    short: 'How much the ride cost you, from its weighted power. An hour at FTP is 100',
    long: 'How much a session cost you. An hour at FTP is 100. A ride is scored from its weighted power, or from heart rate when there was no power meter (a zone-2 heart rate costs what zone-2 power costs); a ride with neither is worked out from its time and marked ≈; a recording under five minutes, or a "ride" at car speed, is not training and counts 0. Strength, mobility and walks are worked out from their length and effort, and an effort rating you give takes over. An activity without power has this one load whichever metrics lead.',
  },
  ownLoad: {
    term: 'Effective Load',
    short: 'How much the ride cost you, from its Effective Power. An hour at FTP is 100',
    long: 'How much a ride cost you, from its time and its Effective Power against your FTP. An hour at FTP is 100. On an uneven ride it is lower than Training load; on a steady one the two agree. Walks, runs, strength and rides scored from heart rate have one load, and it counts beside Effective Load in your week, fitness and fatigue.',
  },
  ftp: {
    term: 'FTP',
    short: 'Functional threshold power: the highest power you can hold in a steady state',
    long: 'Functional threshold power: the highest power you can hold in a steady state. Just below it your breathing and legs settle; just above it the effort has a time limit. Every power zone is a share of it. A mark beside it says where it came from: entered by you, a ramp test, a 20-minute test, your rides, or an STC test, the only one that verifies it. Help, under Settings, explains how a ramp test\'s figure is worked out (How Antogo works out your FTP).',
  },
  verifiedFtp: {
    term: 'Verified FTP',
    short: 'An FTP Antogo has measured from your ramp test and your STC test together, with no fixed share applied',
    long: 'An FTP Antogo has measured from your ramp test and your STC test together, with no fixed share applied. Sports scientists call this measured figure Critical Power, or CP. Your rides can raise a verified FTP, if you agree, and never lower it.',
  },
  stc: {
    term: 'Supra-Threshold Capacity (STC)',
    short: 'The work you can do above your FTP before you have to ease off, in kilojoules',
    long: 'The amount of work you can do above your FTP before you have to ease off, in kilojoules. A little above FTP it lasts several minutes; far above, a minute or two. Two riders with the same FTP can have very different STC. An STC test measures it.',
  },
  recovery: {
    term: 'Recovery (of STC)',
    short: 'How much of your STC came back in 3 minutes of easy riding during your STC test',
    long: 'When you ease off below your FTP, your STC comes back, quickly at first and then more slowly. This is how much of yours came back in 3 minutes of easy riding during your STC test. It comes back more slowly the closer you ride to your FTP, and Antogo allows for that. A higher figure means you are ready for the next hard effort sooner.',
  },
  peakStc: {
    term: 'Peak STC use',
    short: 'The most of your Supra-Threshold Capacity (STC) in use at any moment of the ride. At 100% you would have had to ease off',
    long: 'The most of your STC in use at any moment of a ride. Riding above FTP uses it; easing off gives it back. At 100% you would have had to ease off. Above 100% usually means your STC has grown, or a power reading was too high. It appears on rides from your first STC test on.',
  },
  stcDemand: {
    term: 'STC demand',
    short: 'How much of your STC a planned ride would use at its hardest moment, ridden at the middle of its targets',
    long: 'How much of your STC a planned ride would use at its hardest moment, ridden at the middle of its targets: Low, Moderate, High, Very high, or Beyond your STC, when you could not finish an effort as written. Antogo works it out from your FTP, STC and recovery, and shows it on a Library ride\'s page once you have taken the STC test.',
  },
  lthr: {
    term: 'Threshold heart rate',
    short: 'The heart rate that goes with FTP',
    long: 'The heart rate that goes with FTP (sometimes written LTHR). Runs and walks have their own, usually a few beats higher. Heart-rate zone tops are set in Settings, as shares of it or in beats per minute; walks and runs are bands on the foot table.',
  },
  zones: {
    term: 'Zones',
    short: ZONE_KEY,
    long: `Seven zones (${ZONE_NAMES.map((n, i) => `${i + 1} ${n}`).join(', ')}), by power and by heart rate as the zone tables set in Settings (on the bike, and on foot for runs and walks), always in the same colors: gray, blue, green, yellow, orange, red, purple. Charts write them Z1 to Z7 with the key underneath. Intervals.icu may report heart-rate zones of its own on an activity; those are shown as it gives them.`,
  },
  np: {
    term: 'Weighted power',
    short: 'The steady power the ride was worth, the usual way: a 30-second average, with hard moments counted for much more',
    long: 'The steady power a ride was worth, worked out the usual way: power averaged over 30 seconds, with hard moments counted for much more than easy ones. Calendar rows write it as "180 W weighted".',
  },
  ownPower: {
    term: 'Effective Power',
    short: 'The steady power the ride was worth to your body: your power followed with a 60-second delay, harder moments counted for more',
    long: 'The steady power a ride was worth to your body. Antogo follows your power with a 60-second delay, as the body does, and counts harder moments for more. On an uneven ride it is lower than weighted power; on a steady one the two agree. Calendar rows write it as "176 W effective".',
  },
  intensity: {
    term: 'Intensity',
    short: 'Weighted power as a share of FTP. 0.70 is endurance, 1.00 is threshold',
    long: 'Weighted power as a share of FTP. 0.70 is endurance, 1.00 is threshold. A ride without power has none; the app then judges it by heart rate.',
  },
  ownIntensity: {
    term: 'Effective Intensity',
    short: 'Effective Power as a share of FTP. 1.00 is threshold; an uneven endurance ride is about 0.60',
    long: 'Effective Power as a share of FTP. 1.00 is threshold. A steady endurance ride is about 0.70, as on the conventional scale; an uneven one outdoors is about 0.60. A ride without power has none; the app then judges it by heart rate.',
  },
  fitness: {
    term: 'Fitness',
    short: '42-day weighted average of daily load',
    long: 'A 42-day weighted average of the load of each day. It rises slowly with consistent training and is what a goal needs on the day. With Antogo\'s metrics leading it is usually a lower number than with the conventional ones, because uneven rides count for less; it does not mean you are less fit.',
  },
  fatigue: {
    term: 'Fatigue',
    short: '7-day weighted average of daily load',
    long: 'A 7-day weighted average of the load of each day, on the same scale as fitness. It rises fast after hard days and falls fast with rest.',
  },
  form: {
    term: 'Form',
    short: 'fitness minus fatigue; negative while building, positive when fresh',
    // The bands are the ones in force, in the family of metrics that leads (engine/metrics).
    get long(): string {
      const { much, building, fresh, top } = fixedNumbers().form;
      return `Fitness minus fatigue, today. Fitness moves slowly and fatigue fast, so on the chart form is the mirror of fatigue: a hard week pushes it down, a rest week lets it climb. Fitness only rises while fatigue is above it, so form is negative through any build: −${-building} to −${-much} is the productive "building" band, below −${-much} is overreaching and a rest week is due, −${-building} to +${fresh} is neutral (recovery weeks), and +${fresh} to +${top} is fresh, where you want to be on an event day but not for long. The charts shade these bands.`;
    },
  },
  ramp: {
    term: 'Ramp rate',
    short: 'How many fitness points a week you are adding',
    get long(): string { return `How many fitness points a week you are adding. The planner caps it (${fixedNumbers().fitness.climbMasters} a week with masters recovery on, more with evidence you recover well).`; },
  },
  powerCurve: {
    term: 'Power curve, W/kg',
    short: 'Your best average power for each length of effort',
    long: 'Your best average power held for each length of effort; watts per kilogram divides it by your weight, the fairer way to compare climbing ability.',
  },
  ef: {
    term: 'Watts per heartbeat',
    get short(): string { return `${metricNames().power} divided by average heart rate. Rising over months on the same kind of ride means aerobic fitness is improving`; },
    get long(): string { return `${metricNames().power} divided by average heart rate. Rising over months on the same kind of ride means aerobic fitness is improving.`; },
  },
  drift: {
    term: 'Heart-rate drift',
    short: 'How much heart rate rose for the same power in the second half. Under 5% on a long ride is a sign of good aerobic base',
    long: 'How much heart rate rose for the same power in the second half of a ride. Under 5% on a steady long ride is a sign of a good aerobic base. Only steady endurance rides of an hour or more count, and a drift reading beyond ±15% means the ride was not steady (stops, a tailwind home), so it is left out.',
  },
  hrv: {
    term: 'HRV',
    short: 'Heart-rate variability this morning against your four-week normal. Higher than normal means recovered; lower means stress or fatigue.',
    long: 'Heart-rate variability overnight, in milliseconds. Higher than your normal usually means recovered; lower means stress, fatigue or illness.',
  },
  sleep: {
    term: 'Sleep',
    short: 'Last night against your four-week normal.',
    long: 'Last night’s sleep against your four-week normal.',
  },
  restingHr: {
    term: 'Resting heart rate',
    short: 'Resting heart rate this morning against your four-week normal. Higher than normal is a fatigue or illness signal.',
    long: 'Resting heart rate this morning against your four-week normal. Higher than normal is a fatigue or illness signal.',
  },
  vo2max: {
    term: 'VO2max estimate',
    short: 'The most oxygen your body can use, estimated from a Ramp Test',
    long: 'The most oxygen your body can use at full effort, in milliliters per kilogram of body weight per minute. A lab measures it from your breath; Antogo estimates it from the peak power of a Ramp Test and your weight (Hawley and Noakes), so it tracks your trend from test to test rather than matching a lab number.',
  },
  vt: {
    term: 'Breathing thresholds (VT1, VT2)',
    short: 'Where your breathing turns more steeply upward on a ramp: VT1 the top of endurance, VT2 the most you can sustain',
    long: 'On a Ramp Test ridden with a breathing sensor, the liters of air you breathe a minute climb steadily, then bend upward twice. The first bend (VT1) is the top of all-day endurance riding; the second (VT2) is the most you can sustain for long. They stand in for your lactate thresholds (LT1 and LT2), which only a blood test measures, and they set the breathing zones: zone 2 ends at VT1 and zone 3 at VT2.',
  },
  readiness: {
    term: 'Readiness',
    short: 'HRV, sleep, heart rate overnight, breathing rate and form against your own four-week normal, as a score out of 100',
    long: 'HRV (35%), sleep (25%, length and the sleep score), resting and sleeping heart rate (20% between them), breathing rate (5%) and form (15%), each against your own normal range over the last four weeks, as a score out of 100. A morning at your normal scores about 70: 65 and up Ready, 50–64 Ease off a little, 35–49 Keep it easy, under 35 Rest. Two low mornings running count extra, a breathing rate well above normal moves the band down a step, and a fast climb in training load takes 5 off.',
  },
  effort: {
    term: 'Effort',
    short: 'How hard a session felt, 1 easy to 10 all-out',
    long: 'How hard a session felt, 1 easy to 10 all-out (sometimes called RPE). Used when you log a session by hand and to set a strength session’s training load.',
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

/** The order of Help's "The numbers, explained". */
export const NUMBERS_ORDER: Array<keyof typeof GLOSSARY> = ['ftp', 'verifiedFtp', 'stc', 'recovery', 'peakStc', 'stcDemand', 'ownPower', 'ownIntensity', 'ownLoad', 'np', 'intensity', 'tss', 'lthr', 'vo2max', 'vt', 'zones', 'fitness', 'fatigue', 'form', 'ramp', 'powerCurve', 'ef', 'drift', 'hrv', 'readiness', 'effort', 'runLoad'];

/** The hover text on each readiness row on Today. */
export const READINESS_HELP: Record<string, string> = {
  HRV: GLOSSARY.hrv.short,
  Sleep: GLOSSARY.sleep.short,
  'Resting HR': GLOSSARY.restingHr.short,
  'Sleeping HR': 'Your average heart rate while asleep. Lower than your normal means recovered; a few beats higher means strain, a late meal or drink, heat, or illness coming on.',
  'Breathing rate': 'Breaths a minute while asleep. It barely moves from night to night, so a rise of one or two above your normal is one of the earliest signs of illness.',
  get Form(): string { const { fresh, event } = fixedNumbers().form; return `Fitness minus fatigue. Negative while building, positive when fresh; +${fresh} to +${event} is the window for an event.`; },
};
