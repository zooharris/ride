/**
 * A workout followed on the road. The steps and their targets come from Antogo Cycling's own code (buildTimeline,
 * targetBand), so a step means the same in both apps; what is Ride's own is how it is followed outdoors: on riding
 * time (the clock stops when the rider does), with the whole workout made up to 10% easier or harder in 1% steps,
 * and a step skipped or begun again when the road does not suit it.
 */
import type { Basis, Profile, Workout } from '../cycling/engine/types';
import { buildTimeline, stepAt, targetBand, totalSeconds, type TimelineStep } from '../cycling/player/timeline';

export interface Band { low: number; high: number; mid: number; text: string }
export interface WorkoutNow {
  name: string; step: TimelineStep; band: Band;
  /** Seconds into this step and left in it; seconds left in the whole workout. */
  into: number; left: number; totalLeft: number;
  next?: { step: TimelineStep; band: Band };
  /** How the reading sits against the band: below, in, or above; undefined with no reading or no target. */
  against?: 'under' | 'in' | 'over';
  done: boolean;
}

export class WorkoutRun {
  readonly timeline: TimelineStep[];
  readonly total: number;
  /** 0.90 to 1.10: the whole workout made easier or harder. */
  scale = 1;
  /** Seconds the workout's own clock is ahead of riding time (from steps skipped) or behind it (from steps begun again). */
  private shift = 0;
  constructor(readonly workout: Workout, readonly profile: Profile, readonly basis: Basis) {
    this.timeline = buildTimeline(workout, profile);
    this.total = totalSeconds(this.timeline);
  }
  private band(s: TimelineStep): Band { return targetBand(s, this.basis, this.profile, this.basis === 'power' ? this.scale : 1); }
  /** Where the workout stands after `rode` seconds of riding, judged against a reading (watts or beats a minute). */
  at(rode: number, reading?: number): WorkoutNow | undefined {
    const pos = Math.max(0, rode + this.shift);
    const step = pos >= this.total ? this.timeline[this.timeline.length - 1] : stepAt(this.timeline, pos);
    if (!step) return undefined;
    const band = this.band(step), nextStep = this.timeline[step.index + 1];
    const against = reading == null || band.high <= 0 ? undefined : reading < band.low ? 'under' : reading > band.high ? 'over' : 'in';
    return { name: this.workout.name, step, band, into: Math.min(step.seconds, pos - step.start), left: Math.max(0, step.end - pos), totalLeft: Math.max(0, this.total - pos), next: nextStep ? { step: nextStep, band: this.band(nextStep) } : undefined, against, done: pos >= this.total };
  }
  /** Go straight to the next step. */
  skip(rode: number): void { const n = this.at(rode); if (n && !n.done) this.shift += n.left; }
  /** Begin the present step again; within its first five seconds, go back to the step before. */
  again(rode: number): void { const n = this.at(rode); if (!n) return; this.shift -= n.into < 5 && n.step.index > 0 ? n.into + this.timeline[n.step.index - 1].seconds : n.into; }
  /** Make the whole workout 1% easier or harder, within 10% either way. */
  nudge(by: -1 | 1): void { this.scale = Math.round(Math.min(1.1, Math.max(0.9, this.scale + by * 0.01)) * 100) / 100; }
}
