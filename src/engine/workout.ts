import type { Basis, Profile, Workout, WorkoutBlock, WorkoutStats, WorkoutStep } from './types';
import { family, plannedScoring, type MetricFamily } from './metrics';
import { effectivePower, powerOfSeconds, weightedPower } from './ridePower';
import { breathTargetOf, bpmFor, hrRangeOf, hrShares, hrTopShare, powerZone, ridePowerZones, POWER_ZONES, type BreathTarget, type Ladders, type Zone } from './zones';
import { filePercents, kindOf, middleOf, rideVersion, stepShown } from './ranges';

/** Flatten repeats into a plain list of steps, in ride order. */
export function flattenSteps(blocks: WorkoutBlock[]): WorkoutStep[] {
  const out: WorkoutStep[] = [];
  for (const b of blocks) {
    if (b.kind === 'step') out.push(b);
    else for (let i = 0; i < b.times; i++) out.push(...b.steps);
  }
  return out;
}

export function workoutSeconds(blocks: WorkoutBlock[]): number {
  return flattenSteps(blocks).reduce((s, st) => s + st.seconds, 0);
}

/** Representative intensity of a step (the middle of its range): the same for every rider and in both versions of a ride. */
export const stepIntensity = (step: WorkoutStep): number => middleOf(step);

/**
 * The power zone a step is in, for its color, its label and the time a ride spends in each zone: the zone of its middle by
 * the rider's own table, a middle on a boundary counting as the zone below it. So the zone the player names is the one the
 * ridden minutes are counted in (24 Dec 2026: sweet spot went by the foot of its range, and was "Zone 3" in the player
 * and zone 4 on the activity). The kind of effort is the step's name, and is not the zone.
 */
export function stepZone(step: WorkoutStep, zones: Zone[] = POWER_ZONES): number {
  const mid = middleOf(step);
  return powerZone(step.allOut ? mid : mid - 1e-6, zones);
}

/** What a planned ride is worth in each family: its power as a share of FTP (which is its intensity), unrounded. */
export type PlannedPower = Record<MetricFamily, number>;
const scored = new Map<string, PlannedPower>();
/** Far more than any Library; a rider trying steps in the builder makes a new one with each change. */
const KEEP = 2000;

/**
 * A planned ride ridden exactly as written, second by second, through the same calculation as a finished ride
 * (engine/ridePower, Build 1, Stage 2): the middle of each range, repeats in their order, an all-out step at its
 * stand-in, by the same rules (the 60-second delay starts at the first 30 seconds' average). Worked out once for each set of steps and kept.
 * It is ridden as shares of FTP, so it is the same for every rider.
 */
export function plannedPower(blocks: WorkoutBlock[]): PlannedPower {
  const steps = flattenSteps(blocks);
  let key = '';
  for (const st of steps) key += `${st.seconds}:${stepIntensity(st)},`;
  const had = scored.get(key);
  if (had) return had;
  const seconds: number[] = [];
  for (const st of steps) { const i = stepIntensity(st); for (let k = 0; k < st.seconds; k++) seconds.push(i); }
  const sums = powerOfSeconds(seconds);
  const out = { conventional: weightedPower(sums) ?? 0, effective: effectivePower(sums) ?? 0 };
  if (scored.size >= KEEP) scored.clear();
  scored.set(key, out);
  return out;
}

/**
 * Derived numbers for a planned ride. Its load and intensity are those of the family that leads, or of the one asked
 * for, as the ride would score if ridden exactly as written (plannedPower); an hour at FTP is 100. The fields keep the
 * names they have always had in the code.
 */
export function workoutStats(blocks: WorkoutBlock[], f: MetricFamily = family()): WorkoutStats {
  const steps = flattenSteps(blocks);
  const seconds = steps.reduce((s, st) => s + st.seconds, 0);
  const zoneSeconds = [0, 0, 0, 0, 0, 0, 0];
  let work = 0; // Σ seconds × intensity²
  for (const st of steps) {
    const i = stepIntensity(st);
    work += st.seconds * i * i;
    zoneSeconds[stepZone(st) - 1] += st.seconds;
  }
  const intensity = seconds <= 0 ? 0 : plannedScoring() === 'steps' ? Math.sqrt(work / seconds) : plannedPower(blocks)[f];
  return { seconds, tss: Math.round((seconds * intensity ** 2) / 36), intensityFactor: Math.round(intensity * 100) / 100, dominantZone: dominantZone(zoneSeconds), zoneSeconds };
}

/**
 * The zone a workout is "about". Time in Z1 is never the point of a workout
 * (it is warm-up, recovery and cool-down), so the dominant zone is the zone with
 * the most time above Z1, unless the whole ride is Z1.
 */
export function dominantZone(zoneSeconds: number[]): number {
  let best = 1;
  let bestSeconds = 0;
  for (let z = 2; z <= 7; z++) {
    const s = zoneSeconds[z - 1];
    if (s > bestSeconds) { best = z; bestSeconds = s; }
  }
  return bestSeconds > 0 ? best : 1;
}

/**
 * Render a workout as Intervals.icu workout text, in one target basis.
 * Garmin accepts one target type per workout, so a workout is always rendered
 * entirely as power or entirely as HR.
 *
 * Power steps are "% of FTP"; HR steps are "% LTHR". Intervals.icu converts
 * these to the athlete's current numbers when it builds the Garmin workout, so
 * the file is right on the day FTP changes.
 */
export function renderIntervalsText(workout: Workout, basis: Basis, ladders?: Ladders): string {
  // Always a ride as shown, so every target is a range; one not yet put in a version goes in the trainer's.
  const w = workout.shown ? workout : rideVersion(workout, 'trainer');
  const ftp = w.shown?.ftp ?? 0;
  const lines: string[] = [];
  for (const b of w.blocks) {
    if (b.kind === 'step') {
      lines.push(renderStep(b, basis, ftp, ladders));
    } else {
      lines.push('');
      lines.push(`${nameInWords(b.label ?? '') || 'Set'} ${b.times}x`);
      for (const st of b.steps) lines.push(renderStep(st, basis, ftp, ladders));
      lines.push('');
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/**
 * Intervals.icu and Garmin need a range with two ends, so a step with no
 * minimum is sent with a floor nothing moving falls under: 10% of FTP (a
 * couple of dozen watts) or 20% of threshold heart rate (about 30 bpm).
 */
export const NO_FLOOR: Record<Basis, number> = { power: 0.1, hr: 0.2 };

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const inWords = (n: number): string => (n < 20 ? ONES[n] : n < 100 ? `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`
  : n < 1000 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${inWords(n % 100)}` : ''}` : n < 1e6 ? `${inWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${inWords(n % 1000)}` : ''}` : '');
/**
 * A step's name as Intervals.icu is sent it: a number in a name can be read as the step's length or target, and the watch
 * then shows no name, so numbers are written as words ("Ladder three min", "Zone two", "VO two max"). Only in that text:
 * on Antogo's own screens a ride's names are as the ride has them (24 Dec 2026).
 */
export function nameInWords(name: string): string {
  return name.replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1 to ').replace(/(\d)\s*[/:×x]\s*(?=\d)/g, '$1 ').replace(/(\d)s\b/g, '$1 seconds').replace(/(\d)%/g, '$1 percent')
    .replace(/\d+(?:\.\d+)?/g, (m) => ` ${inWords(Math.round(Number(m)))} `).replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
}

function renderStep(step: WorkoutStep, basis: Basis, ftp: number, ladders?: Ladders): string {
  // A breathing target added to the name (library/breathSend) keeps its numbers: they are what the rider rides to.
  const [own, breath] = (step.label ?? '').split(/(?= · breathing )/), name = `${nameInWords(own ?? '')}${breath ?? ''}`.trim(), label = name ? `${name} ` : '';
  // An all-out step has no target: Intervals.icu's "freeride" step, which reaches a bike computer as an open step.
  if (step.allOut) return `- Sprint, all out ${formatDuration(step.seconds)} freeride`;
  // The effort a test measures goes the same way (a trainer holding a number would spoil it), and so, by heart rate, does a step too short for it.
  if (step.letGo || (basis === 'hr' && step.noBpm)) return `- ${label}${formatDuration(step.seconds)} freeride${step.cadence ? ` ${step.cadence}rpm` : ''}`;
  const pct = (f: number) => Math.round(f * 100);
  const ends = (): { lo: number; hi: number } => {
    if (basis === 'power') { const f = filePercents(step, ftp); return step.noFloor ? { lo: pct(NO_FLOOR.power), hi: f.hi } : f; }
    const hi = step.intensityHigh ?? step.intensity;
    const s = step.noFloor ? { lo: NO_FLOOR.hr, hi: hrTopShare(hi, ladders) } : hrShares(step.intensity, hi, ladders?.hr, ladders?.power, ladders?.hrMax, ladders?.hrLeast);
    // A percentage rounded up could pass the rider's max heart rate by a beat.
    const most = Math.floor((ladders?.hrMax ?? Infinity) * 100 + 1e-6);
    let from = pct(s.lo), to = Math.min(pct(s.hi), most);
    // Whole percents can lose a beat or two of the least width: the end rounded inward is moved out by one.
    while (!step.noFloor && (to - from) / 100 < (ladders?.hrLeast ?? 0) - 1e-6) { if (to < most && s.hi * 100 - to > from - s.lo * 100) to++; else from--; }
    return { lo: from, hi: to };
  };
  // A test's set watts are one number: the trainer in Antogo holds them, and nothing else is sent them.
  const e = ends(), target = step.single && basis === 'power' ? `${pct(middleOf(step))}%` : `${e.lo}-${e.hi}%`;
  const unit = basis === 'power' ? '' : ' LTHR';
  const cadence = step.cadence ? ` ${step.cadence}rpm` : '';
  return `- ${label}${formatDuration(step.seconds)} ${target}${unit}${cadence}`;
}

/** 90 → "1m30s", 600 → "10m", 3600 → "1h". Intervals.icu accepts all three. */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s) parts.push(`${s}s`);
  return parts.join('') || '0s';
}

/** "1:05:00" style for screens. */
export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Targets shown in the app for a step, in the athlete's numbers: always a range, "up to", or all out (Build 2, 23 Dec
 * 2026). The step comes from a ride as shown (engine/ranges rideVersion), which knows the version and its neighbors; a
 * step given on its own is shown as the trainer's range.
 */
/** What stands where the target would, on the effort a test measures. */
export const LET_GO = 'Your best even effort';
/** Where a rider whose FTP is right rides the effort a 20-minute FTP test measures, in their watts: "235–248 W". A guide beside "no target"; nothing when the FTP is not known. */
export function guideWatts(step: WorkoutStep, ftp = 0): string | undefined {
  const w = step.guide && ftp > 0 ? stepShown(step, ftp).watts : undefined;
  return w && `${w[0]}–${w[1]} W`;
}
export function stepTargets(step: WorkoutStep, profile: Profile): { watts: string; bpm: string } {
  if (step.allOut) return { watts: 'All out', bpm: 'All out' };
  if (step.letGo) return { watts: LET_GO, bpm: LET_GO };
  if (step.fixedWatts != null) return { watts: `${step.fixedWatts}`, bpm: '' };
  const s = stepShown(step, profile.ftp);
  const [lo, hi] = s.watts ?? [0, 0];
  if (s.noFloor) return { watts: `up to ${hi}`, bpm: s.noBpm ? '' : `up to ${bpmFor(profile, s.intensityHigh ?? s.intensity)}` };
  const b = hrRangeOf(s.intensity, s.intensityHigh ?? s.intensity, profile);
  return { watts: s.single ? `${Math.round(middleOf(s) * profile.ftp)}` : `${lo}–${hi}`, bpm: s.noBpm ? '' : `${b.low}–${b.high}` };
}

/**
 * A step's breathing target (Step 5, 11 Nov 2026), worked out from its power range and the rider's two zone
 * tables, or undefined when the rider has no breathing zones.
 */
export function stepBreath(step: WorkoutStep, profile: Profile): BreathTarget | undefined {
  if (step.allOut || step.letGo) return undefined;
  const s = stepShown(step, profile.ftp);
  return breathTargetOf(s.intensity, s.intensityHigh ?? s.intensity, !!s.noFloor, profile);
}

/**
 * A step's share of FTP, as the steps table and the diagram's label both show it: "88–94%", "up to 55%". With the FTP known
 * it is worked out from the watts beside it, as the exported files do (24 Dec 2026): at a lower FTP a range has its least
 * width in watts, and the percentage says the same width.
 */
export function stepShare(step: WorkoutStep, ftp = 0): string {
  if (step.allOut) return 'all out';
  if (step.letGo) return 'no target';
  const own = ftp > 0 ? stepShown(step, ftp) : step;
  if (own.watts && !own.noFloor && !own.single) { const f = filePercents(own, ftp); return `${f.lo}–${f.hi}%`; }
  const s = stepShown(step, 0), pct = (f: number) => Math.round(f * 100 + 1e-6);
  if (s.noFloor) return `up to ${pct(s.intensityHigh ?? s.intensity)}%`;
  return s.single ? `${pct(middleOf(s))}%` : `${pct(s.intensity)}–${pct(s.intensityHigh ?? s.intensity)}%`;
}

/** The cadence to show beside a step's name: none where the name says it already ("Tempo, 80 rpm"). */
export const cadenceBeside = (name: string | undefined, cadence: number | undefined): number | undefined => (cadence && !new RegExp(`\\b${cadence} rpm\\b`).test(name ?? '') ? cadence : undefined);

/** Where a step sits in a repeat: its set's label, which repeat it is, and how many there are. */
export interface StepSet { label: string; rep: number; times: number }

/** The steps in ride order, as `flattenSteps`, each with the set it belongs to (Batch 7, B3). */
export function flattenStepsWithSets(blocks: WorkoutBlock[]): Array<{ step: WorkoutStep; set?: StepSet }> {
  const out: Array<{ step: WorkoutStep; set?: StepSet }> = [];
  for (const b of blocks) {
    if (b.kind === 'step') out.push({ step: b });
    else for (let i = 0; i < b.times; i++) for (const st of b.steps) out.push({ step: st, set: { label: b.label ?? 'Set', rep: i + 1, times: b.times } });
  }
  return out;
}

/**
 * What the diagram's label shows for one step (Batch 7, B1): its name with its
 * set and cadence, its time, its share of FTP, and its watts and heart rate
 * from the rider's own tables, the same numbers as the steps table.
 */
export function stepTip(step: WorkoutStep, set: StepSet | undefined, profile: Profile): { title: string; time: string; share: string; watts: string; bpm: string; zone: number } {
  const zone = stepZone(step, ridePowerZones(profile));
  // A step with no name of its own inside a set takes the set's name: "Sweet spot · set 2 of 3".
  const title = `${step.label ?? set?.label ?? `Zone ${zone}`}${set ? ` · set ${set.rep} of ${set.times}` : ''}${cadenceBeside(step.label ?? set?.label, step.cadence) ? ` · ${step.cadence} rpm` : ''}`;
  const t = stepTargets(step, profile);
  return { title, time: formatDuration(step.seconds), share: stepShare(step, profile.ftp), watts: step.allOut ? 'All out, no target' : step.letGo ? `${LET_GO}, no target` : `${t.watts} W`, bpm: step.allOut || step.letGo ? 'no target' : t.bpm && `${t.bpm} bpm`, zone };
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/**
 * A recovery workout enforces no minimum: every easy step (its middle at 55% of
 * FTP or below) becomes "up to" its ceiling, so the rider may spin as softly as
 * they like without the Garmin complaining. Harder steps (openers' efforts) keep
 * their targets.
 */
export function relaxFloors(w: Workout): Workout {
  if (w.family !== 'recovery' || w.kind !== 'ride') return w;
  const relax = (s: WorkoutStep): WorkoutStep => (!s.allOut && kindOf(middleOf(s)) === 'recovery' && (s.intensityHigh ?? s.intensity) <= 0.65 ? { ...s, noFloor: true } : s);
  return { ...w, blocks: w.blocks.map((b) => b.kind === 'step' ? relax(b) : { ...b, steps: b.steps.map(relax) }) };
}

/**
 * A ride for the trainer and never for the road (24 Dec 2026): one only the ride player can run, or one that says why it
 * is not for a road (`indoorWhy`: pedaling with one leg, say). A plan never chooses one for a day ridden outdoors, and it
 * has no road version to show or send.
 */
export const forTrainerOnly = (w?: Partial<Pick<Workout, 'trainerOnly' | 'indoorWhy'>>): boolean => !!w && (!!w.trainerOnly || !!w.indoorWhy);

/**
 * Whether a session can be sent to the Garmin: every kind the app sends, except
 * a trainer-only workout (the Ramp Test), which only the ride player can run.
 */
export function garminSendable(w?: Pick<Workout, 'kind' | 'trainerOnly'>): boolean {
  if (!w || w.trainerOnly) return false;
  return w.kind === 'ride' || w.kind === 'walk' || w.kind === 'run' || w.kind === 'strength' || w.kind === 'mobility';
}
