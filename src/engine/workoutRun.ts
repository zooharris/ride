/**
 * A workout followed on the road. The steps and their targets come from Antogo's own code (buildTimeline,
 * targetBand), so a step means the same in both apps; what is Ride's own is how it is followed outdoors:
 *  - on riding time (the clock stops when the rider does);
 *  - the whole workout made up to 10% easier or harder in 1% steps (power targets);
 *  - a step skipped, begun again, or held when the road does not suit it (a junction, a descent, traffic);
 *  - steps starting on the clock, or waiting for the rider, as the rider chooses;
 *  - each step's average and the share of it ridden on target, kept for the end.
 */
import type { Basis, Profile, Workout } from '../cycling/engine/types';
import { buildTimeline, stepAt, targetBand, totalSeconds, type TimelineStep } from '../cycling/player/timeline';
import { THRESHOLDS } from './thresholds';
import { PowerRun, add, averagePower, effectivePower, noPower, type PowerSums } from '../cycling/engine/ridePower';
import type { MetricFamily } from './figures';
import type { Samples } from './recorder';

/** The five colors of the workout tile (brief of 5 Dec): how far the step so far sits outside the target range. */
export type Tone = 'inside' | 'close' | 'drifting' | 'off' | 'wellOff';
/**
 * The tone of the step so far. Distance is measured outside the edge of the range as a share of the target (the
 * range's middle), the same above and below: inside; up to 3%; 3 to 6%; 6 to 10%; more than 10% (THRESHOLDS).
 */
export function toneOf(soFar: number, band: Band): Tone {
  if (soFar >= band.low && soFar <= band.high) return 'inside';
  const out = (soFar < band.low ? band.low - soFar : soFar - band.high) / Math.max(1, band.mid);
  const [a, b, c] = THRESHOLDS.workoutBands;
  return out <= a ? 'close' : out <= b ? 'drifting' : out <= c ? 'off' : 'wellOff';
}

export interface Band { low: number; high: number; mid: number; text: string }
/** How the reading sits against the target: well inside it, inside but near an edge, or outside it. */
export type Standing = 'on' | 'edge' | 'off';
/** How steps begin: when the clock says, or (hard steps only, or every step) when the rider says or reaches the target. */
export type StepStart = 'clock' | 'hard' | 'every';
export interface StepResult { index: number; name: string; setNote?: string; work: boolean; band: Band; secs: number; average?: number; onTarget: number }
export interface WorkoutNow {
  name: string; step: TimelineStep; band: Band;
  /** Seconds into this step and left in it; seconds into and left in the whole workout. */
  into: number; left: number; at: number; totalLeft: number;
  next?: { step: TimelineStep; band: Band };
  /** Below, in or above the band; and green, yellow or red. Both undefined with no reading or no target. */
  against?: 'under' | 'in' | 'over'; standing?: Standing;
  /** The step is held: its clock is stopped until the rider starts it or reaches its target. */
  held: boolean;
  /** This step's average so far. */
  average?: number;
  /** The step so far, as the tile is judged by it: its average for the first 30 seconds (and throughout a step that
   *  short, or a heart-rate workout), then its Effective Power or its weighted power, whichever family leads. And which it is. */
  soFar?: number; soFarKind?: 'average' | 'effective' | 'weighted';
  /** The tile's color, from the step so far. */
  tone?: Tone;
  done: boolean;
}

/** Green, yellow or red: on target, on target but within a fifth of the band's width (at least 2%) of an edge, or off it. */
export function standingOf(reading: number, band: Band): Standing {
  if (reading < band.low || reading > band.high) return 'off';
  const margin = Math.max((band.high - band.low) * 0.2, band.mid * 0.02);
  return (band.low > 0 && reading < band.low + margin) || reading > band.high - margin ? 'edge' : 'on';
}

/** One step's power, by the calculation the whole app uses, begun afresh with the step. */
class StepPower {
  private run = new PowerRun();
  private sums: PowerSums = noPower();
  /** For Effective Power: its 60-second delay starts at the step's average over its first seconds (THRESHOLDS.stepDelayStartS). */
  private eff?: { run: PowerRun; sums: PowerSums };
  private first: number[] = [];
  private at = 0;
  second(t: number, watts: number, broken: boolean): void {
    if (broken) this.run.stop();
    const got = this.run.second(t, watts);
    if (!got) return;
    add(this.sums, got.sums);
    const from = THRESHOLDS.stepDelayStartS;
    if (from <= 1) return;
    if (this.eff) { add(this.eff.sums, this.eff.run.second(++this.at, watts)!.sums); return; }
    this.first.push(watts);
    if (this.first.length < from) return;
    // The delay starts at the average of the step's first seconds, and those seconds are then followed from there.
    const run = new PowerRun(), sums = noPower();
    run.second(0, averagePower(this.sums)!);
    for (const w of this.first) add(sums, run.second(++this.at, w)!.sums);
    this.eff = { run, sums };
  }
  average(): number | undefined { return averagePower(this.sums); }
  effective(): number | undefined { return THRESHOLDS.stepDelayStartS <= 1 ? effectivePower(this.sums) : this.eff && effectivePower(this.eff.sums); }
  /** Weighted power once a 30-second window lies wholly in the step. */
  weighted(): number | undefined { return this.sums.qN ? (this.sums.q4 / this.sums.qN) ** 0.25 : undefined; }
}

export class WorkoutRun {
  readonly timeline: TimelineStep[];
  readonly total: number;
  /** 0.90 to 1.10: the whole workout made easier or harder. */
  scale = 1;
  start: StepStart = 'clock';
  /** Seconds the workout's own clock is ahead of riding time (steps skipped) or behind it (steps begun again or held). */
  private shift = 0;
  /** Where the workout's clock is stopped, while a step is held. */
  private heldAt?: number;
  private reached = -1;
  private readySince?: number;
  private tally = new Map<number, { secs: number; sum: number; n: number; on: number }>();
  /** Which family "Step so far" is judged in: Cockpit's own choice of metrics. */
  family: MetricFamily = 'effective';
  /** Each step's own power, from the ride's recorded seconds. The step alone: nothing ridden before it comes in. */
  private power = new Map<number, StepPower>();
  /** How many of the ride's recorded seconds have been read, and the riding time they come to. */
  private seen?: number;
  private rodeSeen = 0;
  private broken = false;
  private lastTick?: number;
  constructor(readonly workout: Workout, readonly profile: Profile, readonly basis: Basis, scale = 1) {
    this.timeline = buildTimeline(workout, profile);
    this.total = totalSeconds(this.timeline);
    this.scale = scale;
  }
  band(s: TimelineStep): Band { return targetBand(s, this.basis, this.profile, this.basis === 'power' ? this.scale : 1); }
  private pos(rode: number): number { return Math.max(0, this.heldAt ?? rode + this.shift); }
  /** Where the workout stands after `rode` seconds of riding, judged against a reading (watts or beats a minute). */
  at(rode: number, reading?: number): WorkoutNow | undefined {
    const pos = this.pos(rode);
    const step = pos >= this.total ? this.timeline[this.timeline.length - 1] : stepAt(this.timeline, pos);
    if (!step) return undefined;
    const band = this.band(step), nextStep = this.timeline[step.index + 1], t = this.tally.get(step.index);
    const judged = reading != null && band.high > 0 && this.heldAt == null;
    const average = t && t.n ? t.sum / t.n : undefined, into = Math.min(step.seconds, pos - step.start);
    const own = this.basis === 'power' ? this.power.get(step.index) : undefined;
    const later = step.seconds > THRESHOLDS.workoutWeightedAfterS && into >= THRESHOLDS.workoutWeightedAfterS;
    const judge = later ? (this.family === 'effective' ? own?.effective() : own?.weighted()) : undefined;
    // Under Antogo's metrics the first 30 seconds are the step's own seconds too; the conventional average is as it always was.
    const soFar = judge ?? (this.family === 'effective' ? own?.average() : undefined) ?? average;
    return {
      name: this.workout.name, step, band, into: Math.min(step.seconds, pos - step.start), left: Math.max(0, step.end - pos), at: Math.min(pos, this.total), totalLeft: Math.max(0, this.total - pos),
      next: nextStep ? { step: nextStep, band: this.band(nextStep) } : undefined,
      against: judged ? (reading! < band.low ? 'under' : reading! > band.high ? 'over' : 'in') : undefined, standing: judged ? standingOf(reading!, band) : undefined,
      held: this.heldAt != null, average, done: pos >= this.total,
      soFar, soFarKind: soFar == null ? undefined : judge == null ? 'average' : this.family === 'effective' ? 'effective' : 'weighted', tone: soFar != null && band.high > 0 ? toneOf(soFar, band) : undefined,
    };
  }
  /**
   * Read the ride's seconds recorded since the last time, each into the step it was ridden in (a second belongs where its
   * middle falls), so a phone that slept through the end of a step does not put one step's power in the next. Seconds
   * ridden while a step is held belong to none.
   */
  private read(rode: number, s: Pick<Samples, 't' | 'pw' | 'mov'>): void {
    const n = s.t.length;
    if (this.seen == null || this.seen > n) {
      let k = n, m = 0;
      while (k > 0 && m < rode) if (s.mov[--k]) m++;
      this.seen = k; this.rodeSeen = rode - m;
    }
    for (let i = this.seen; i < n; i++) {
      if (!s.mov[i] || (i > 0 && s.t[i] - s.t[i - 1] > 1)) this.broken = true;
      if (!s.mov[i]) continue;
      this.rodeSeen++;
      const pos = this.rodeSeen - 0.5 + this.shift;
      if (this.heldAt != null || Number.isNaN(s.pw[i]) || pos < 0 || pos >= this.total) continue;
      const at = stepAt(this.timeline, pos)?.index;
      if (at == null) continue;
      let p = this.power.get(at);
      if (!p) this.power.set(at, p = new StepPower());
      p.second(s.t[i], s.pw[i], this.broken);
      this.broken = false;
    }
    this.seen = n;
  }
  /**
   * Called as the ride goes on (with the ride's recorded seconds so far): keeps each step's average and time on target; holds a step at its start when the rider
   * has chosen that steps wait; and starts a held step by itself once its target has been held for three seconds.
   */
  tick(rode: number, reading?: number, ride?: Pick<Samples, 't' | 'pw' | 'mov'>): void {
    const dt = this.lastTick == null ? 0 : Math.max(0, Math.min(2, rode - this.lastTick));
    this.lastTick = rode;
    if (ride) this.read(rode, ride);
    let n = this.at(rode, reading);
    if (!n || n.done) return;
    if (n.step.index > this.reached) {
      this.reached = n.step.index;
      if (n.step.index > 0 && this.heldAt == null && (this.start === 'every' || (this.start === 'hard' && n.step.work))) { this.heldAt = n.step.start; this.readySince = undefined; n = this.at(rode, reading)!; }
    }
    if (this.heldAt != null) {
      // Reaching the bottom of the target and staying there for three seconds starts the step.
      if (reading != null && n.band.low > 0 && reading >= n.band.low) { this.readySince ??= rode; if (rode - this.readySince >= 3) this.release(rode); } else this.readySince = undefined;
      return;
    }
    if (dt > 0) {
      const t = this.tally.get(n.step.index) ?? { secs: 0, sum: 0, n: 0, on: 0 };
      t.secs += dt;
      if (reading != null) { t.sum += reading * dt; t.n += dt; if (n.band.high > 0 && reading >= n.band.low && reading <= n.band.high) t.on += dt; }
      this.tally.set(n.step.index, t);
    }
  }
  /** Hold the present step where it is; or, held, start it now. */
  hold(rode: number): void { if (this.heldAt == null) { this.heldAt = this.pos(rode); this.readySince = undefined; } }
  release(rode: number): void { if (this.heldAt != null) { this.shift = this.heldAt - rode; this.heldAt = undefined; this.readySince = undefined; } }
  /** Go straight to the next step. */
  skip(rode: number): void { const n = this.at(rode); if (!n || n.done) return; const to = n.step.end; this.heldAt = undefined; this.shift = to - rode; }
  /** Begin the present step again; within its first five seconds, go back to the step before. */
  again(rode: number): void {
    const n = this.at(rode); if (!n) return;
    const to = n.into < 5 && n.step.index > 0 ? this.timeline[n.step.index - 1].start : n.step.start;
    this.heldAt = undefined; this.shift = to - rode;
  }
  /** Make the whole workout 1% easier or harder, within 10% either way. */
  nudge(by: -1 | 1): void { this.scale = Math.round(Math.min(1.1, Math.max(0.9, this.scale + by * 0.01)) * 100) / 100; }
  /** How each step went, for the end of the workout. */
  results(): StepResult[] {
    return this.timeline.map((s) => { const t = this.tally.get(s.index), band = this.band(s); return { index: s.index, name: s.name, setNote: s.setNote, work: s.work, band, secs: t?.secs ?? 0, average: t && t.n ? t.sum / t.n : undefined, onTarget: t && t.n && band.high > 0 ? t.on / t.n : 0 }; });
  }
}
