import { describe, expect, it } from 'vitest';
import { analyseRide, stepReadout } from './analysis';
import { judgeSession } from './sessionVerdict';
import { flattenSteps } from './workout';
import { middleOf, rideVersion } from './ranges';
import { hrRangeOf } from './zones';
import { stepStats } from '../player/summary';
import { targetBand, buildTimeline } from '../player/timeline';
import { LIBRARY } from '../library/workouts';
import type { Sample } from '../player/types';
import type { Profile } from './types';

/**
 * A sprint is all out and has no target (24 Dec 2026), so nothing says that one was on target, under it or over it. The
 * power kept with a sprint is a stand-in for load alone, and it was read as a target after the ride: "3 of 8 work
 * intervals on target, 5 over", and a well-ridden session "fell short of its targets" because its sprints faded.
 */
const profile = { ftp: 250, lthr: 160, maxHr: 185, basis: 'power' } as unknown as Profile;
const SPRINTS = LIBRARY.filter((w) => w.kind === 'ride' && flattenSteps(w.blocks).some((s) => s.allOut));
/** The ride as asked: each step at the middle of its range, the sprints at three times FTP and fading. */
function ridden(id: string) {
  const w = rideVersion(LIBRARY.find((x) => x.id === id)!, 'trainer', profile.ftp), steps = flattenSteps(w.blocks);
  const time: number[] = [], watts: number[] = [], hr: number[] = [], laps: Array<{ start: number; end: number; step: number }> = [];
  let sprint = 0;
  steps.forEach((s, i) => {
    const r = hrRangeOf(s.intensity, s.intensityHigh ?? s.intensity, profile), start = time.length;
    const power = s.allOut ? 750 * 0.95 ** sprint++ : middleOf(s) * profile.ftp;
    for (let k = 0; k < s.seconds; k++) { time.push(start + k); watts.push(Math.round(power)); hr.push(s.allOut ? 120 : Math.round((r.low + r.high) / 2)); }
    laps.push({ start, end: start + s.seconds, step: i });
  });
  return { w, time, watts, hr, laps };
}

describe('a sprint has no target, before the ride or after it', () => {
  it('the activity’s page: every interval with a range is on target, and no sprint is counted for or against', () => {
    expect(SPRINTS.length).toBeGreaterThan(10);
    for (const { id } of SPRINTS) {
      const r = ridden(id), a = analyseRide(r.w, profile, 'power', r.time, r.watts, r.hr, r.laps), sprints = a.steps.filter((s) => s.allOut);
      expect(sprints.length, id).toBe(flattenSteps(r.w.blocks).filter((s) => s.allOut).length);
      expect(a.workHit, id).toBe(a.workSteps);
      expect(a.summary, id).not.toMatch(/under|over/);
      for (const s of sprints) expect(stepReadout(s, 'W'), id).toMatch(/ · all out, no target · you rode \d+ W$/);
    }
  });
  it('the player’s own summary gives a sprint its power and no time on target', () => {
    const r = ridden('b2-sprint-tired'), tl = buildTimeline(r.w, profile);
    const samples = r.time.map((t, i) => ({ t, w: r.watts[i], s: r.laps.findIndex((l) => t >= l.start && t < l.end) })) as unknown as Sample[];
    const stats = stepStats(samples, tl, (s) => targetBand(s, 'power', profile));
    const sprints = stats.filter((s) => s.step.step.allOut);
    expect(sprints).toHaveLength(6);
    for (const s of sprints) { expect(s.avgPower).toBeGreaterThan(400); expect(s.onTarget).toBeUndefined(); }
    expect(stats.filter((s) => !s.step.step.allOut).every((s) => s.onTarget === 1)).toBe(true);
  });
  it('a hard session ridden as asked is held, by power and by heart rate, however its sprints went', () => {
    for (const id of ['b2-sprint-tired', 'g-high-bridge-1', 'c-sprint-ss-70']) {
      const r = ridden(id);
      expect(judgeSession(r.w, profile, 'power', r.time, r.watts, r.hr, r.laps)?.kind, `${id} by power`).toBe('held');
      if (r.w.bases.includes('hr')) expect(judgeSession(r.w, profile, 'hr', r.time, r.watts, r.hr, r.laps)?.kind, `${id} by heart rate`).toBe('held');
    }
  });
});
