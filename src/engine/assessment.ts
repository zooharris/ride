import { APP_SHORT_NAME } from '../appName';
import { hoursShort } from './sixty';
import { bestsAllOut } from './cpFit';
import type { Fitness, PlannedWorkout, Profile, Ride, Wellness } from './types';
import { addDays, fitnessSeries, historyStart, reachesIntensity, ridingRatio } from './load';
import { hasRidePower, loadsOf, metricNames, rideLoad, rideWattsPerBeat } from './metrics';
import { isSteadyAerobicRide } from './progress';
import { allRead, bestEfforts, heldNearThreshold, RECENT_DAYS, type RideBests } from './bests';
import { canRideRamp } from './known';
import { rideHrZones, rideLadders } from './zones';

/**
 * What the data say about this rider. Every number carries a confidence and a
 * sentence, so the planner can show its reasoning and fall back to a prior
 * when the evidence is thin. Nothing here is a rule; it is evidence.
 */
export type Confidence = 'none' | 'thin' | 'good';

export interface Evidence<T> { value: T; confidence: Confidence; note: string }

export type PowerCurve = Array<{ seconds: number; watts: number }>;

export type Limiter = 'durability' | 'threshold' | 'vo2max' | 'anaerobic' | 'base';

export interface Assessment {
  asOf: string;
  fitness: Fitness;                                  // today
  rampRate: Evidence<number>;                        // fitness points per week over the last 6 weeks
  weeklyHours: Evidence<number>;                     // riding, average over the last 4 weeks
  /** Every recorded activity, over the same weeks as the riding hours (22 Nov 2026): said beside them, never planned from. */
  trainingHours: number;
  weeklyTss: Evidence<number>;
  longestRide: Evidence<number>;                     // seconds, last 8 weeks
  decoupling: Evidence<number>;                      // % on rides over 2 h, last 8 weeks
  efficiencyTrend: Evidence<number>;                 // % change in EF on endurance rides, first half vs second half of 8 weeks
  powerProfile: Evidence<{ p5s: number; p1m: number; p5m: number; p20m: number }>;  // as multiples of FTP
  afterStrength: Evidence<number>;                   // readiness penalty 0..1 the day after a strength day (0 = none seen)
  afterLongRide: Evidence<number>;                   // same, the day after a ride over 2.5 h
  afterHardRide: Evidence<number>;                   // same, the day after a hard ride (metrics.ts intensityLine)
  ftpStatus: Evidence<'fresh' | 'stale' | 'likely-higher' | 'likely-lower'>;   // whether the FTP in use looks right
  compliance: Evidence<number>;                      // share of planned sessions (every kind) completed, last 6 weeks
  limiters: Limiter[];                               // ordered, strongest first
  /** What the first limiter rests on (24 Dec 2026): the rider's data; best efforts that were probably not all-out; or nothing yet, so that it is only where a plan starts. For what is said of it, never for what is planned. */
  limiterFrom?: 'data' | 'bests' | 'none';
  summary: string[];                                 // sentences for the screen
}

export interface AssessmentInput {
  today: string;
  profile: Profile;
  rides: Ride[];
  wellness: Wellness[];
  planned: PlannedWorkout[];
  /** Antogo's own record of each ride's best efforts, however the ride arrived (engine/bests). */
  record?: RideBests[];
  /** The best efforts Intervals.icu works out, used only until Antogo has read every recent ride itself. */
  powerCurve?: PowerCurve;
  /** Antogo is reading rides now, so an effort that is not there may still come. */
  reading?: boolean;
}

/** Rides with power before a rider's best efforts say anything about what holds them back: a best among one or two rides is only what they happened to do. */
export const PROFILE_RIDES = 6;

const none = <T,>(value: T, note: string): Evidence<T> => ({ value, confidence: 'none', note });
const ev = <T,>(value: T, n: number, good: number, note: string): Evidence<T> => ({ value, confidence: n >= good ? 'good' : n > 0 ? 'thin' : 'none', note });

export function assess(inp: AssessmentInput): Assessment {
  const { today, wellness } = inp;
  const rides = inp.rides.filter((r) => r.sport === 'ride');   // riding metrics come from rides; every activity counts toward load
  const allActs = inp.rides;
  const from = historyStart(allActs.map((r) => r.date), today);
  const loads = loadsOf(allActs.filter((r) => r.date >= from));
  const series = fitnessSeries(loads, from, today);
  const fitness = series[series.length - 1] ?? { date: today, ctl: 0, atl: 0, tsb: 0 };

  // Ramp rate: fitness now versus six weeks ago.
  const sixAgo = series.find((f) => f.date === addDays(today, -42));
  const rampRate = sixAgo && rides.length >= 6
    ? ev(round1((fitness.ctl - sixAgo.ctl) / 6), rides.filter((r) => r.date >= addDays(today, -42)).length, 10, `Fitness has moved ${fmtSigned(round1((fitness.ctl - sixAgo.ctl) / 6))} ${Math.abs(round1((fitness.ctl - sixAgo.ctl) / 6)) === 1 ? 'point' : 'points'} a week over six weeks.`)
    : none(0, 'Not enough ride history yet to see how fast your fitness has been climbing.');

  // Hours and load, last four weeks.
  // The 28 days to today, today among them, as Insights counts them (24 Dec 2026): it was 29 days divided by four weeks.
  // Averaged over the weeks the synced history actually covers: two days of
  // history divided by four weeks would read as a quarter of the real volume.
  const last4 = rides.filter((r) => r.date > addDays(today, -28));
  const oldest = rides.reduce((m, r) => (r.date < m ? r.date : m), today);
  const coveredDays = Math.min(28, Math.max(1, Math.round((Date.parse(today) - Date.parse(oldest)) / 864e5) + 1));
  const weeks = Math.max(1, coveredDays / 7);
  const span = coveredDays >= 28 ? 'over the last four weeks' : `over the last ${coveredDays === 1 ? 'day' : `${coveredDays} days`} (all the history so far)`;
  const hours = last4.reduce((s, r) => s + r.seconds, 0) / 3600 / weeks;
  // What a plan is made and checked by still counts the 29th day, as every plan already placed does: on the day a rider's
  // hours cross five a week by that one day, a placed plan would otherwise be offered a round of changes (24 Dec 2026).
  const forPlan = rides.filter((r) => r.date >= addDays(today, -28)), planHours = forPlan.reduce((s, r) => s + r.seconds, 0) / 3600 / weeks;
  // All training (every recorded activity) over the same days, said beside the riding (22 Nov 2026): the figure the
  // plan uses is the riding alone, so the sentence says so. With no riding, over the days the other activities cover.
  const others = allActs.filter((r) => r.date > addDays(today, -28) && (last4.length ? r.date >= oldest : true));
  const oldestAll = others.reduce((m, r) => (r.date < m ? r.date : m), today);
  const allWeeks = last4.length ? weeks : Math.max(1, Math.min(28, Math.max(1, Math.round((Date.parse(today) - Date.parse(oldestAll)) / 864e5) + 1)) / 7);
  const trainingHours = round1(others.reduce((s, r) => s + r.seconds, 0) / 3600 / allWeeks);
  const allSpan = last4.length ? span : (Math.round((Date.parse(today) - Date.parse(oldestAll)) / 864e5) + 1 >= 28 ? 'over the last four weeks' : `over the last ${oldestAll === today ? 'day' : `${Math.round((Date.parse(today) - Date.parse(oldestAll)) / 864e5) + 1} days`}`);
  const hoursWord = (h: number) => `${h} hour${h === 1 ? '' : 's'}`;
  const weeklyHours = ev(round1(hours), last4.length, 8, last4.length
    ? (trainingHours > round1(hours)
      ? `About ${hoursWord(round1(hours))} of riding a week (${hoursWord(trainingHours)} of training in all) ${span}.`
      : `About ${hoursWord(round1(hours))} of riding a week ${span}.`)
    : others.length ? `No rides in the last four weeks (about ${hoursWord(trainingHours)} of other training a week ${allSpan}).` : 'No rides in the last four weeks.');
  const tssWeek = Math.round(forPlan.reduce((s, r) => s + (rideLoad(r) ?? 0), 0) / weeks);
  const weeklyTss = ev(tssWeek, last4.length, 8, `${metricNames().load} of about ${tssWeek} a week from riding ${span}.`);

  // Longest ride, last eight weeks.
  const last8 = rides.filter((r) => r.date >= addDays(today, -56));
  const longest = last8.reduce((m, r) => Math.max(m, r.seconds), 0);
  const longestRide = ev(longest, last8.length, 4, longest ? `Longest ride in eight weeks: ${hm(longest)}.` : 'No long rides on record yet.');

  // A rider with no power meter and no ride with power is told what is missing, not that more rides would show it (25 Dec 2026).
  const byPower = inp.profile.hasPower !== false || rides.some(hasRidePower);
  // Aerobic decoupling on steady rides of two hours or more (the same rule as the Progress page; see isSteadyAerobicRide).
  const steady = last8.filter((r) => isSteadyAerobicRide(r, inp.profile.lthr, undefined, rideHrZones(inp.profile)));
  const longOnes = steady.filter((r) => r.seconds >= 7200 && r.decoupling != null);
  const dec = longOnes.length ? longOnes.reduce((s, r) => s + (r.decoupling ?? 0), 0) / longOnes.length : 0;
  const decoupling = ev(round1(dec), longOnes.length, 3, longOnes.length
    ? `Heart-rate drift on steady long rides averages ${round1(dec)}%${dec <= 5 ? ', which means that your heart rate holds steady on them' : dec <= 8 ? ', so there is some basic endurance still to build' : ', so long, easy rides will help you most'}.`
    : byPower ? 'There is no steady ride of two hours or more with heart rate and power yet, so how well you last on long rides is not known.'
      : 'How well you last on long rides is not known. Working it out takes long, steady rides with both power and heart rate.');

  // Efficiency factor trend on steady endurance rides, first half of the window vs second.
  const endRides = steady.filter((r) => rideWattsPerBeat(r));
  const mid = addDays(today, -28);
  const ef = (list: Ride[]) => list.length ? list.reduce((s, r) => s + (rideWattsPerBeat(r) ?? 0), 0) / list.length : 0;
  const efA = ef(endRides.filter((r) => r.date < mid));
  const efB = ef(endRides.filter((r) => r.date >= mid));
  const efTrend = efA && efB ? Math.round(((efB - efA) / efA) * 100) || 0 : 0;
  const efficiencyTrend = ev(efTrend, Math.min(endRides.filter((r) => r.date < mid).length, endRides.filter((r) => r.date >= mid).length), 3, efA && efB
    ? `Watts per heartbeat on endurance rides ${efTrend === 0 ? 'is level' : `${efTrend > 0 ? 'up' : 'down'} ${Math.abs(efTrend)}%`} over the last month.`
    : byPower ? 'There are not enough endurance rides yet to see whether your heart does less work for the same power.' : 'Watts per heartbeat on endurance rides are not known, because none of your rides has power on record.');

  // Power profile from the power curve, as multiples of FTP.
  const record = inp.record ?? [], own = bestEfforts(rides, record, today), service = inp.powerCurve ?? [];
  const curve = own.length && (!service.length || allRead(rides, record, today)) ? own : service.length ? service : own;
  // A best at a length is one ridden at that length (24 Dec 2026): the nearest shorter one used to stand in, so a rider
  // whose longest ride was 11 minutes was given a 20-minute power. 0: not ridden yet.
  const ftpKnown = inp.profile.ftp > 0;
  const at = (s: number) => { const p = curve.filter((c) => c.seconds >= s * 0.95 && c.seconds <= s).sort((a, b) => b.seconds - a.seconds)[0]; return p && ftpKnown ? p.watts / inp.profile.ftp : 0; };
  const prof = { p5s: at(5), p1m: at(60), p5m: at(300), p20m: at(1200) };
  const ridden = ([['5 s', prof.p5s], ['1 min', prof.p1m], ['5 min', prof.p5m], ['20 min', prof.p20m]] as Array<[string, number]>).filter(([, x]) => x > 0);
  const withPower = rides.filter(hasRidePower).length;
  const powerProfile = curve.length && ridden.length && withPower >= PROFILE_RIDES
    ? ev(prof, curve.length, 5, `Best efforts versus FTP: ${ridden.map(([l, x]) => `${l} ×${x.toFixed(2)}`).join(', ')}.`)
    : curve.length && !ftpKnown ? none(prof, 'Your FTP is not known yet, so your best efforts have nothing to be measured against. What holds you back is judged from your other ride data.')
    : none(prof, `${!withPower ? 'None of your rides has power on record' : withPower < PROFILE_RIDES ? `Only ${withPower === 1 ? 'one ride has' : `${withPower} rides have`} power on record so far, which is too few to compare your best efforts` : inp.reading ? `${APP_SHORT_NAME} is still reading your rides for your best efforts` : !curve.length ? 'There is no ride with power in the last three months whose best efforts can be read' : 'Your rides with power are too short to compare your best efforts'}. What holds you back is judged from your other ride data.`);

  // Recovery response: readiness the day after strength days, and after long rides, against the rest.
  const hrvBase = mean(wellness.slice(-28).map((w) => w.hrv));
  const rhrBase = mean(wellness.slice(-28).map((w) => w.restingHr));
  const penaltyAfter = (isDayBefore: (d: string) => boolean): { value: number; n: number } => {
    const deltas: number[] = [];
    for (const w of wellness.slice(-56)) {
      if (!isDayBefore(addDays(w.date, -1))) continue;
      if (w.hrv && hrvBase) deltas.push((hrvBase - w.hrv) / hrvBase);
      else if (w.restingHr && rhrBase) deltas.push((w.restingHr - rhrBase) / rhrBase * 3);
    }
    const m = mean(deltas) ?? 0;
    return { value: clamp(round2(m * 4), 0, 1), n: deltas.length };
  };
  const strengthDates = new Set(allActs.filter((r) => r.sport === 'strength').map((r) => r.date));
  const afterS = penaltyAfter((d) => strengthDates.has(d));
  const afterStrength = strengthDates.size
    ? ev(afterS.value, afterS.n, 6, afterS.n ? (afterS.value < 0.15 ? 'Mornings after strength sessions look like any other morning; a hard ride after a lift costs you little.' : afterS.value < 0.4 ? 'Mornings after strength sessions are a little flatter; the plan prefers easy riding then, when it has a choice.' : 'Mornings after strength sessions are noticeably flatter; the plan keeps hard rides off those days.') : 'Strength sessions are on record but no wellness data follows them yet; assuming a mild cost.')
    : none(0.3, 'No strength sessions on record yet; assuming a mild cost the day after lifting.');
  const longDates = new Set(rides.filter((r) => r.seconds >= 9000).map((r) => r.date));
  const afterL = penaltyAfter((d) => longDates.has(d));
  const afterLongRide = ev(afterL.value, afterL.n, 4, afterL.n ? (afterL.value < 0.15 ? 'You bounce back from long rides; two long days in a row is on the table.' : afterL.value < 0.4 ? 'Long rides leave a small dent the next morning; back-to-back long days are fine with the second one easier.' : 'Long rides leave a clear dent the next morning; the plan spaces them out.') : 'No wellness data after long rides yet; assuming they cost a little.');

  const ratio = ridingRatio(rides, today);   // what counts as hard, and as proof of FTP, by how evenly this rider rides
  const hardDates = new Set(rides.filter((r) => reachesIntensity(r, 'hard', inp.profile.lthr, rideLadders(inp.profile), ratio) && r.seconds >= 2400).map((r) => r.date));
  const afterH = penaltyAfter((d) => hardDates.has(d));
  const afterHardRide = ev(afterH.value, afterH.n, 4, afterH.n ? (afterH.value < 0.15 ? 'Hard rides do not show in the next morning; two hard days back to back are possible.' : afterH.value < 0.4 ? 'Hard rides leave a small dent the next morning; the plan prefers a gap between them.' : 'Hard rides leave a clear dent the next morning; the plan spaces them well apart.') : 'No wellness data after hard rides yet; assuming a day between them is best.');

  // Is the FTP in use still right? Intervals.icu estimates FTP from hard rides; a
  // long gap without any hard effort, or an estimate drifting from the number in
  // use, is what makes a test worth its place.
  const last6 = rides.filter((r) => r.date >= addDays(today, -RECENT_DAYS)), byId = new Map(record.map((c) => [c.id, c]));
  const recentEst = last6.filter((r) => r.eftp).map((r) => r.eftp!);
  const bestEst = recentEst.length ? Math.max(...recentEst) : 0;
  // A whole ride at a high intensity, or an effort long and hard enough inside one (24 Dec 2026): intervals average low.
  const hardRecent = last6.filter((r) => reachesIntensity(r, 'ftpCurrent', inp.profile.lthr, rideLadders(inp.profile), ratio) || heldNearThreshold(r, byId.get(r.id), inp.profile.ftp, inp.profile.lthr)).length;
  let ftpStatus: Assessment['ftpStatus'];
  // With no FTP, only a rider by heart rate is asked this: a recent hard ride by heart rate still says that no test is due.
  if (!ftpKnown) ftpStatus = none(hardRecent > 0 ? 'fresh' : 'stale', canRideRamp(inp.profile) ? 'Your FTP is not known yet. The Ramp Test in the Library finds it, and a new plan starts with that test.' : 'Your FTP is not known yet. Finding it takes a trainer or a power meter.');
  else if (!rides.length) ftpStatus = none('stale', 'There are no rides yet to show whether the FTP in use is right.');
  else if (bestEst && bestEst >= inp.profile.ftp * 1.03) ftpStatus = ev('likely-higher', recentEst.length, 2, `Intervals.icu's estimate from recent rides is about ${Math.round(bestEst)} W against ${inp.profile.ftp} W in use; a test would likely raise the number.`);
  else if (bestEst && bestEst <= inp.profile.ftp * 0.94 && hardRecent >= 2) ftpStatus = ev('likely-lower', recentEst.length, 2, `Recent hard rides estimate FTP nearer ${Math.round(bestEst)} W than the ${inp.profile.ftp} W in use; targets may be set too high.`);
  else if (hardRecent === 0) ftpStatus = ev('stale', 1, 1, inp.reading ? `${APP_SHORT_NAME} is still reading your rides, and none read so far shows whether the FTP in use is still right.` : 'No ride in the last six weeks holds an effort of five minutes or more close to your FTP, so nothing recent shows whether the FTP in use is still right.');
  else ftpStatus = ev('fresh', hardRecent, 2, 'You have ridden close to your FTP in the last six weeks, so no test is needed yet.');

  // Compliance over the last six weeks.
  const past = inp.planned.filter((p) => p.date >= addDays(today, -42) && p.date < today);
  const done = past.filter((p) => p.status === 'completed').length;
  const compliance = ev(past.length ? round2(done / past.length) : 1, past.length, 6, past.length ? `${done} of ${past.length} planned sessions completed in six weeks.` : 'No planned sessions in the record yet.');

  // Limiters, strongest first, from the evidence above.
  const limiters: Limiter[] = [];
  if (decoupling.confidence !== 'none' && dec > 6) limiters.push('durability');
  if (powerProfile.confidence !== 'none') {
    if (prof.p5m && prof.p5m < 1.12) limiters.push('vo2max');
    if (prof.p1m && prof.p1m < 1.4) limiters.push('anaerobic');
    if (prof.p20m && prof.p20m < 1.02) limiters.push('threshold');
  }
  if (forPlan.length && planHours < 5) limiters.push('base');
  const seen = limiters[0];
  const limiterFrom: Assessment['limiterFrom'] = !seen || (seen === 'base' && coveredDays < 28) ? 'none' : (seen === 'vo2max' || seen === 'anaerobic' || seen === 'threshold') && !bestsAllOut(curve, inp.profile.ftp) ? 'bests' : 'data';
  // Nothing else on record says it either: then it is not judged at all, and the page says so once (25 Dec 2026).
  if (limiterFrom === 'none') powerProfile.note = powerProfile.note.replace(/(?:, so w|\. W)hat holds you back is judged from your other ride data\.$/, '.');
  if (limiters.length === 0) limiters.push(decoupling.confidence === 'none' ? 'base' : 'threshold');

  const summary = [weeklyHours, longestRide, decoupling, efficiencyTrend, powerProfile, ftpStatus, afterStrength, afterLongRide, afterHardRide, compliance, rampRate].map((e) => e.note);
  return { asOf: today, fitness, rampRate, weeklyHours, trainingHours, weeklyTss, longestRide, decoupling, efficiencyTrend, powerProfile, afterStrength, afterLongRide, afterHardRide, ftpStatus, compliance, limiters, limiterFrom, summary };
}

export const LIMITER_LABEL: Record<Limiter, string> = {
  durability: 'endurance on long rides',
  threshold: 'the power you can sustain near your FTP',
  vo2max: 'power in hard efforts of about five minutes (VO2max)',
  anaerobic: 'power in short, hard efforts of about a minute',
  base: 'basic endurance, which more hours of riding build',
};

function mean(xs: Array<number | undefined>): number | undefined {
  const v = xs.filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}
function clamp(n: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, n)); }
function round1(n: number) { return Math.round(n * 10) / 10; }
function round2(n: number) { return Math.round(n * 100) / 100; }
function fmtSigned(n: number) { return (n > 0 ? '+' : '') + n; }
export const hm = (seconds: number): string => hoursShort(seconds / 3600);
