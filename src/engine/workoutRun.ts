/**
 * A workout followed on the road. The steps and their targets come from Antogo Cycling's own code (buildTimeline,
 * targetBand), so a step means the same in both apps; what is Ride's own is how it is followed outdoors:
 *  - on riding time (the clock stops when the rider does);
 *  - the whole workout made up to 10% easier or harder in 1% steps (power targets);
 *  - a step skipped, begun again, or held when the road does not suit it (a junction, a descent, traffic);
 *  - steps starting on the clock, or waiting for the rider, as the rider chooses;
 *  - each step's average and the share of it ridden on target, kept for the end.
 */
import type { Basis, Profile, Workout } from '../cycling/engine/types';
import { buildTimeline, stepAt, targetBand, totalSeconds, type TimelineStep } from '../cycling/player/timeline';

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
  done: boolean;
}

/** Green, yellow or red: on target, on target but within a fifth of the band's width (at least 2%) of an edge, or off it. */
export function standingOf(reading: number, band: Band): Standing {
  if (reading < band.low || reading > band.high) return 'off';
  const margin = Math.max((band.high - band.low) * 0.2, band.mid * 0.02);
  return (band.low > 0 && reading < band.low + margin) || reading > band.high - margin ? 'edge' : 'on';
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
    return {
      name: this.workout.name, step, band, into: Math.min(step.seconds, pos - step.start), left: Math.max(0, step.end - pos), at: Math.min(pos, this.total), totalLeft: Math.max(0, this.total - pos),
      next: nextStep ? { step: nextStep, band: this.band(nextStep) } : undefined,
      against: judged ? (reading! < band.low ? 'under' : reading! > band.high ? 'over' : 'in') : undefined, standing: judged ? standingOf(reading!, band) : undefined,
      held: this.heldAt != null, average: t && t.n ? t.sum / t.n : undefined, done: pos >= this.total,
    };
  }
  /**
   * Called as the ride goes on: keeps each step's average and time on target; holds a step at its start when the rider
   * has chosen that steps wait; and starts a held step by itself once its target has been held for three seconds.
   */
  tick(rode: number, reading?: number): void {
    const dt = this.lastTick == null ? 0 : Math.max(0, Math.min(2, rode - this.lastTick));
    this.lastTick = rode;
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
