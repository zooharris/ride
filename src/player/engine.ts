/**
 * The ride, second by second (spec §5, §7). Given the time and the live
 * numbers once a second, it moves through the workout, decides what the
 * trainer should hold, records a sample, opens and closes laps, and pauses by
 * itself when the rider stops pedalling. It never touches Bluetooth or
 * storage, so it is tested with a fake clock; the controller does the rest.
 */
import { endRamp, ergWatts, stepAt, totalSeconds, type TimelineStep } from './timeline';
import { rampGaveOut } from './tests';
import { EFFORT_LEAST_S, EFFORT_MOST_S, effortGaveOut, endOpen, heldPart, type OpenEnd } from './stcTest';
import { guardStep, type GuardState } from './erg';
import type { Lap, RideEvent, Sample } from './types';
import type { TrainerCommand } from './hub';

/** Whether the trainer lets go for a step, whatever mode the player is in: an all-out sprint, and the effort a test measures (24 Dec 2026: held at the rider's present FTP, a 20-minute test could only give that FTP back). */
const letsGo = (s: TimelineStep | undefined): boolean => !!s && (!!s.step.allOut || !!s.step.letGo);

/** After an all-out step, the trainer eases back to the next target over this many seconds, starting from this share of it. */
export const EASE_IN_S = 8;
export const EASE_IN_FROM = 0.5;

export type Phase = 'countdown' | 'riding' | 'paused' | 'finished';
/** ERG: the trainer holds the watts. Resistance: a road of a set gradient. Free: a flat road. Self: no trainer control at all. */
export type TrainerMode = 'erg' | 'resistance' | 'free' | 'self';

export interface Live {
  watts?: number; cadence?: number; speedKmh?: number; bpm?: number;
  /** A breathing strap's last breath, held until the next: ventilation L/min, breaths a minute, breath size L. */
  ve?: number; br?: number; tv?: number; ie?: number;
  /** Whether any connected sensor can tell that the rider is moving (a trainer, a power meter, a speed or cadence sensor). Without one, the ride never pauses itself. Absent means yes. */
  canMove?: boolean;
}

export interface EngineOptions {
  timeline: TimelineStep[];
  ftp: number;
  basis: 'power' | 'hr';
  mode: TrainerMode;
  autoPause: boolean;
  guard: boolean;
  /** The target in the units recorded beside each sample: watts for power, bpm for heart rate. */
  targetOf?: (s: TimelineStep, scale: number) => number | undefined;
}

export interface TickOut {
  /** A trainer command to send now (only when it changes). */
  command?: TrainerCommand;
  /** A beep: the three seconds before a step change, then the change. */
  beep?: 'count' | 'go';
  /** Something to tell the rider once. */
  note?: string;
}

const COUNTDOWN = 3;
const AUTO_PAUSE_S = 10;
/**
 * Auto-resume (Todd, 4 Nov 2026): three seconds in a row of real pedalling, at 30 rpm or more (or 30 W or more
 * from a rider with no cadence reading). A single crank tick (unclipping, a bumped pedal) no longer restarts the ride.
 */
export const RESUME_S = 3;
export const RESUME_RPM = 30;
export const RESUME_WATTS = 30;

export class RideEngine {
  phase: Phase = 'countdown';
  /** Seconds ridden (pauses left out). */
  timer = 0;
  /** Seconds the workout has been moved on by skipping. */
  private shift = 0;
  scale = 1;
  level = 3;
  /** A free ride in ERG: the watts the trainer holds (the rider sets them). */
  freeWatts = 150;
  /** Riding by heart rate with the trainer adjusting: the watts the heart-rate loop asks for, held in ERG in place of the step's own. */
  hrWatts?: number;
  mode: TrainerMode;
  samples: Sample[] = [];
  laps: Lap[] = [];
  events: RideEvent[] = [];
  distanceM = 0;
  workoutDone: boolean;
  private countdown = COUNTDOWN;
  private openLap?: Lap;
  private stepIndex?: number;
  private still = 0;
  private going = 0;
  private autoPaused = false;
  private guardState: GuardState = { eased: false };
  private lastCommand?: string;
  private lastWall = 0;
  /** The Ramp Test: where in the workout the ramp ended (seconds), once it has. */
  rampEndAt?: number;
  /** The STC test: where each effort ended, and what followed it. */
  openEnds: OpenEnd[] = [];

  constructor(private o: EngineOptions, private startMs: number) {
    this.mode = o.mode;
    this.workoutDone = !o.timeline.length;
  }

  /** Seconds since the ride began, pauses included (the recording's clock). */
  wall(now: number): number { return Math.max(0, Math.round((now - this.startMs) / 1000)); }
  /** Where in the workout the ride is. */
  get position(): number { return this.timer + this.shift; }
  get step(): TimelineStep | undefined { return this.workoutDone ? undefined : stepAt(this.o.timeline, this.position); }
  /** In the STC test's efforts or the easy minutes between them: nothing is skipped, and no other control changes them. */
  get testing(): boolean { const s = this.step; return !!s && (!!s.open || (!!this.o.timeline[s.index - 1]?.open && !!this.o.timeline[s.index + 1]?.open)); }
  get next(): TimelineStep | undefined { const s = this.step; return s ? this.o.timeline[s.index + 1] : undefined; }
  get total(): number { return totalSeconds(this.o.timeline); }
  get isAutoPaused(): boolean { return this.autoPaused; }
  /** Seconds left of the countdown before the ride starts. */
  get countdownLeft(): number { return this.phase === 'countdown' ? this.countdown : 0; }

  /** The trainer command for right now, sent even if unchanged (after the rider changes something). */
  commandNow(now: number, cadence?: number): TrainerCommand | undefined {
    this.lastCommand = undefined;
    return this.send(now / 1000, cadence);
  }

  /** The watts the trainer is asked to hold in ERG now (before the cadence guard). */
  ergTarget(): number | undefined {
    if (!this.o.timeline.length) return this.freeWatts;
    if (this.hrWatts != null) return this.hrWatts;
    const s = this.step ?? this.o.timeline[this.o.timeline.length - 1];
    return s ? ergWatts(s, this.o.ftp, this.scale) : undefined;
  }

  private command(): TrainerCommand | undefined {
    if (this.mode === 'self') return undefined;
    if (this.phase === 'paused' || this.phase === 'countdown' || this.phase === 'finished') return { grade: 0 };
    if (this.mode === 'free') return { grade: 0 };
    if (this.mode === 'resistance') return { grade: this.level };
    // An all-out sprint (12 Nov 2026): the trainer lets go, as on a flat road, and the rider pushes freely.
    const s = this.step;
    if (letsGo(s)) return { grade: 0 };
    const t = this.ergTarget();
    if (t == null) return { grade: 0 };
    // After an all-out step the trainer takes the resistance back gently over the first seconds, never as a wall.
    const prev = s ? this.o.timeline[s.index - 1] : undefined;
    const into = s ? this.position - s.start : EASE_IN_S;
    if (letsGo(prev) && into < EASE_IN_S) return { erg: Math.round(t * (EASE_IN_FROM + (1 - EASE_IN_FROM) * (into / EASE_IN_S))) };
    return { erg: t };
  }

  private send(now: number, cadence?: number): TickOut['command'] {
    let cmd = this.command();
    // No cadence reading at all (a trainer without it), or not pedalling (auto-pause's business): nothing to guard on.
    if (cmd && 'erg' in cmd && this.o.guard && this.phase === 'riding' && cadence != null && cadence > 0) {
      const g = guardStep(this.guardState, cadence, now * 1000);
      this.guardState = g.state;
      if (g.justEased) this.event(this.lastWall, 'eased');
      cmd = { erg: Math.round(cmd.erg * g.factor) };
    }
    const key = cmd ? JSON.stringify(cmd) : '';
    if (!cmd || key === this.lastCommand) return undefined;
    this.lastCommand = key;
    return cmd;
  }

  private event(t: number, type: RideEvent['type'], value?: RideEvent['value']) { this.events.push({ t, type, value }); }

  private closeLap(t: number) {
    if (this.openLap && t > this.openLap.start) { this.openLap.end = t; this.laps.push(this.openLap); }
    this.openLap = undefined;
  }

  /**
   * The laps as they stand now, the step being ridden among them, ended where the recording has got to. Every save during
   * a ride takes these (24 Dec 2026): a ride recovered after the page was closed was missing its last step.
   */
  get lapsNow(): Lap[] {
    const end = this.samples.length ? this.samples[this.samples.length - 1].t + 1 : 0;
    return this.openLap && end > this.openLap.start ? [...this.laps, { ...this.openLap, end }] : [...this.laps];
  }

  /** Once a second. */
  tick(now: number, live: Live): TickOut {
    const t = this.wall(now);
    this.lastWall = t;
    const out: TickOut = {};
    if (this.phase === 'finished') return out;

    if (this.phase === 'countdown') {
      this.countdown -= 1;
      out.beep = this.countdown > 0 ? 'count' : 'go';
      if (this.countdown <= 0) {
        this.phase = 'riding';
        this.event(t, 'start');
        this.stepIndex = this.step?.index;
        // The first sample is the next second's.
        this.openLap = { start: t + 1, end: t + 1, step: this.stepIndex };
      }
      out.command = this.send(now / 1000, live.cadence);
      return out;
    }

    // Moving: pedalling (cadence) or power. Speed counts only when there is neither: a roller (a KICKR ROLLR) or a
    // flywheel keeps turning after the rider stops, so its speed alone would hold off the pause (4 Nov 2026).
    const noLegs = live.cadence == null && live.watts == null;
    const moving = (live.cadence ?? 0) > 0 || (live.watts ?? 0) >= 10 || (noLegs && (live.speedKmh ?? 0) > 3);
    const watching = this.o.autoPause && live.canMove !== false;
    if (this.phase === 'paused') {
      const pedalling = live.cadence != null ? live.cadence >= RESUME_RPM : live.watts != null ? live.watts >= RESUME_WATTS : (live.speedKmh ?? 0) > 3;
      this.going = this.autoPaused && pedalling ? this.going + 1 : 0;
      if (this.autoPaused && this.going >= RESUME_S) this.resume(now);
      else { out.command = this.send(now / 1000, live.cadence); return out; }
    }

    // Auto-pause after ten seconds without pedalling.
    this.still = moving || !watching ? 0 : this.still + 1;
    if (watching && this.still >= AUTO_PAUSE_S) {
      // No pop-up as well (26 Nov 2026): the Paused panel says it, and that pedalling carries the ride on.
      this.pause(now, true);
      out.command = this.send(now / 1000, live.cadence);
      return out;
    }

    const step = this.step;
    if (step?.index !== this.stepIndex) {
      this.closeLap(t);
      this.stepIndex = step?.index;
      if (step) { this.openLap = { start: t, end: t, step: step.index }; out.beep = 'go'; }
      else if (!this.workoutDone) { this.workoutDone = true; this.event(t, 'done'); out.note = 'Workout complete. Keep riding, or end the ride.'; this.openLap = { start: t, end: t }; }
    }
    if (step && !step.open && !out.beep) {
      const left = step.end - this.position;
      if (left <= 3 && left >= 1 && this.o.timeline[step.index + 1]) out.beep = 'count';
    }

    this.distanceM += ((live.speedKmh ?? 0) / 3.6);
    const tgt = step && !letsGo(step) ? (this.o.targetOf ? this.o.targetOf(step, this.scale) : ergWatts(step, this.o.ftp, this.scale)) : undefined;
    this.samples.push({
      t,
      w: live.watts != null ? Math.round(live.watts) : undefined,
      hr: live.bpm != null ? Math.round(live.bpm) : undefined,
      cad: live.cadence != null ? Math.round(live.cadence) : undefined,
      spd: live.speedKmh != null ? Math.round(live.speedKmh * 10) / 10 : undefined,
      ...(live.ve != null ? { ve: Math.round(live.ve * 10) / 10, br: live.br != null ? Math.round(live.br * 10) / 10 : undefined, tv: live.tv != null ? Math.round(live.tv * 100) / 100 : undefined, ie: live.ie != null ? Math.round(live.ie * 100) / 100 : undefined } : {}),
      d: Math.round(this.distanceM),
      tgt,
      s: step?.index,
      p: this.position,
    });
    this.timer += 1;
    // The Ramp Test ends by itself when the power falls well short of the step for ten seconds.
    if (step?.ramp && this.rampEndAt == null) {
      const target = ergWatts(step, this.o.ftp, this.scale);
      if (rampGaveOut(this.samples.slice(-10).map((x) => x.w), target, this.position - step.start, step.ramp) && this.endTest(now, 'auto')) {
        out.note = 'Legs went \u2014 test over. Cooling down.';
      }
    }
    // An effort of the STC test ends by itself once its power has fallen away (stcTest, effortGaveOut), or after its longest time.
    if (step?.open) {
      const into = this.position - step.start;
      if (into >= EFFORT_MOST_S) { this.endEffort(now, step, 'long'); out.note = 'Twenty minutes: the test is over. Cooling down.'; }
      else if (effortGaveOut(this.samples.filter((x) => x.s === step.index).map((x) => x.w), ergWatts(step, this.o.ftp, this.scale))) out.note = this.effortWords(this.endEffort(now, step, 'auto'), step);
    }
    out.command = this.send(now / 1000, live.cadence);
    return out;
  }

  /**
   * An effort of the STC test ends here. After the first, the 3 easy minutes start at once, unless it was too short or
   * too long to measure from; then, and after the second, the cool-down does.
   */
  private endEffort(now: number, s: TimelineStep, by: 'rider' | 'auto' | 'long'): OpenEnd['to'] {
    const at = this.position;
    const last = !this.o.timeline.slice(s.index + 1).some((x) => x.open);
    const held = heldPart(this.samples.filter((x) => x.s === s.index), ergWatts(s, this.o.ftp, this.scale))?.to ?? 0;
    const to: OpenEnd['to'] = last || by === 'long' || held < EFFORT_LEAST_S ? 'cool' : 'next';
    const next = endOpen(this.o.timeline, s.index, at, to);
    this.o.timeline.splice(0, this.o.timeline.length, ...next);
    this.openEnds = [...this.openEnds, { at, to }];
    this.lastCommand = undefined;
    this.event(this.wall(now), 'test', by);
    return to;
  }
  /** What the rider is told as an effort ends. */
  effortWords(to: OpenEnd['to'], s: TimelineStep): string {
    return to === 'next' ? 'First effort done. Three easy minutes, then the same power again.' : /^First/.test(s.name) ? 'The first effort was too short to measure from. Cooling down.' : 'Test over. Cooling down.';
  }

  /**
   * End the Ramp Test now (the rider's button, or by itself): the step being
   * ridden ends here and the cool-down starts at once. The timeline is changed
   * in place, so everything reading it sees the cool-down next. False when the
   * ramp isn't being ridden (warm-up, cool-down, or already ended).
   */
  endTest(now: number, by: 'rider' | 'auto'): boolean {
    const s = this.step;
    if (s?.open && this.phase !== 'finished' && this.phase !== 'countdown') { this.endEffort(now, s, by); return true; }
    if (!s?.ramp || this.rampEndAt != null || this.phase === 'finished' || this.phase === 'countdown') return false;
    const at = this.position;
    const next = endRamp(this.o.timeline, at);
    this.o.timeline.splice(0, this.o.timeline.length, ...next);
    this.rampEndAt = at;
    this.lastCommand = undefined;
    this.event(this.wall(now), 'test', by);
    return true;
  }

  pause(now: number, auto = false): void {
    if (this.phase !== 'riding') return;
    // Stopping in the middle of an effort is the end of that effort: its clock cannot wait for the rider.
    if (this.step?.open) this.endEffort(now, this.step, auto ? 'auto' : 'rider');
    this.phase = 'paused';
    this.autoPaused = auto;
    this.still = 0;
    this.going = 0;
    this.event(this.wall(now), 'pause', auto ? 'auto' : 'manual');
  }

  resume(now: number): void {
    if (this.phase !== 'paused') return;
    this.phase = 'riding';
    this.autoPaused = false;
    this.lastCommand = undefined;
    this.event(this.wall(now), 'resume');
  }

  /** Move on to the next step now. */
  skip(now: number): void {
    const s = this.step;
    if (!s || this.phase === 'finished' || this.testing) return;
    this.shift += s.end - this.position;
    this.event(this.wall(now), 'skip', s.index);
  }

  /** A lap of the rider's own, inside the step. */
  lap(now: number): void {
    if (this.phase !== 'riding' || !this.openLap) return;
    const t = this.wall(now);
    const step = this.openLap.step;
    this.closeLap(t);
    this.openLap = { start: t, end: t, step, manual: true };
  }

  setScale(now: number, scale: number): void {
    this.scale = Math.max(0.5, Math.min(1.5, Math.round(scale * 100) / 100));
    this.event(this.wall(now), 'intensity', this.scale);
  }

  setMode(now: number, mode: TrainerMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.lastCommand = undefined;
    this.event(this.wall(now), 'mode', mode);
  }

  setLevel(level: number): void { this.level = Math.max(0, Math.min(10, Math.round(level))); }

  /** A free ride in ERG: the watts to hold, in 5 W steps, 50 to 600. */
  setFreeWatts(now: number, watts: number): void {
    this.freeWatts = Math.max(50, Math.min(600, Math.round(watts / 5) * 5));
    this.event(this.wall(now), 'intensity', this.freeWatts);
  }

  /**
   * What the trainer will be asked for from here on, if the rider keeps riding as now (26 Nov 2026): each change of
   * command with the moment it falls due, for up to `seconds` ahead. It is worked out on a copy of the ride, so the
   * ride itself is untouched. An iPhone or iPad keeps the trainer to these while the app is not in front and its
   * pages are stopped. A ride steered by heart rate or breathing has no schedule to foresee (the copy holds the
   * watts it has now), and a paused or finished ride has none either.
   */
  foresee(now: number, seconds: number, live: Live = { cadence: 90, canMove: true }): Array<{ at: number; command: TrainerCommand }> {
    if (this.phase !== 'riding' && this.phase !== 'countdown') return [];
    const twin = Object.assign(Object.create(Object.getPrototypeOf(this)) as RideEngine, this) as unknown as { [k: string]: unknown } & RideEngine;
    // The copy rides on its own timeline and its own records, so nothing it does reaches the ride.
    (twin as unknown as { o: EngineOptions }).o = { ...this.o, autoPause: false, timeline: this.o.timeline.map((x) => ({ ...x })) };
    twin.samples = [];
    twin.laps = [];
    twin.events = [];
    (twin as unknown as { guardState: GuardState }).guardState = { ...this.guardState };
    (twin as unknown as { openLap?: Lap }).openLap = this.openLap ? { ...this.openLap } : undefined;
    const out: Array<{ at: number; command: TrainerCommand }> = [];
    for (let k = 1; k <= seconds; k++) {
      const at = now + k * 1000;
      const step = twin.step;
      // Power as asked, so a test that ends when the legs give out does not end in the copy.
      const watts = step && !letsGo(step) ? ergWatts(step, this.o.ftp, twin.scale) : live.watts;
      const t = twin.tick(at, { ...live, watts });
      if (t.command) out.push({ at, command: t.command });
      if (twin.workoutDone && !t.command && k > 5 && twin.step == null) break;
    }
    return out;
  }

  /** Something the controller noticed, for the record (a heart-rate cue). */
  mark(now: number, type: RideEvent['type'], value?: RideEvent['value']): void { this.event(this.wall(now), type, value); }

  /** End the ride: close the last lap. The trainer is let go (a flat road). */
  finish(now: number): TrainerCommand | undefined {
    if (this.phase === 'finished') return undefined;
    const t = this.wall(now);
    if (this.phase === 'riding' || this.phase === 'paused') this.closeLap(this.samples.length ? this.samples[this.samples.length - 1].t + 1 : t);
    this.phase = 'finished';
    this.event(t, 'stop');
    return this.mode === 'self' ? undefined : { grade: 0 };
  }

}
