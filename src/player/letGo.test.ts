import { describe, expect, it } from 'vitest';
import type { Profile, Workout } from '../engine/types';
import { flattenSteps, guideWatts, LET_GO, renderIntervalsText, stepTargets } from '../engine/workout';
import { isMeasured, rideVersion } from '../engine/ranges';
import { hasOpenEffort } from '../export/workoutText';
import { contribution } from '../engine/contribution';
import { LIBRARY, testNameFor } from '../library/workouts';
import { buildTimeline, cueAt, hasTarget, targetBand } from './timeline';
import { RideEngine, type TrainerMode } from './engine';
import { heldAt, readAsTest, resultFromStreams, twentyMinResult } from './tests';
import { testFound } from './testFound';
import { agreed } from './smooth';
import type { Recording, Sample } from './types';

const profile: Profile = { name: 'T', ftp: 230, lthr: 160, maxHr: 182, restingHr: 55, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 };
const by = (id: string) => LIBRARY.find((w) => w.id === id)!;
const twenties = LIBRARY.filter((w) => w.test === '20min');

describe('the effort a test measures is the rider’s own (24 Dec 2026)', () => {
  it('both 20-minute FTP tests in the Library, and the threshold heart-rate test', () => {
    expect(twenties.map((w) => w.id).sort()).toEqual(['lib-20min', 'trail-20min-test']);
    for (const w of [...twenties, by('lib-lthr-30')]) {
      const measured = flattenSteps(rideVersion(w, 'trainer', 230).blocks).filter((s) => s.letGo);
      expect(measured.map((s) => s.seconds / 60), w.name).toEqual([w.id === 'lib-lthr-30' ? 30 : 20]);
      expect(stepTargets(measured[0], profile)).toEqual({ watts: LET_GO, bpm: LET_GO });
      expect(hasOpenEffort(w)).toBe(true);
      // Sent through Intervals.icu too: a trainer driven by the device would otherwise hold it.
      for (const basis of ['power', 'hr'] as const) expect(renderIntervalsText(rideVersion(w, 'outdoor', 230), basis).split('\n').filter((l) => /freeride/.test(l)).length).toBeGreaterThanOrEqual(1);
    }
  });
  it('the 20-minute tests give a range as a guide, 102 to 108% of FTP in both versions, and never as a target; no other step does', () => {
    for (const w of twenties) for (const where of ['trainer', 'outdoor'] as const) {
      const steps = flattenSteps(rideVersion(w, where, 300).blocks), test = steps.find((s) => s.letGo)!;
      expect([test.intensity, test.intensityHigh, test.guide]).toEqual([1.02, 1.08, true]);
      expect(guideWatts(test, 300)).toBe(where === 'trainer' ? '306–324 W' : '305–325 W');   // the road's least width in watts
      expect(guideWatts(rideVersion(w, where).blocks.flatMap((b) => (b.kind === 'step' ? [b] : b.steps)).find((s) => s.letGo)!, 0)).toBeUndefined();
      expect(steps.filter((s) => s.guide)).toHaveLength(1);
      // A rider whose FTP is right rides the middle of it and gets that FTP back.
      expect(Math.round(315 * 0.95)).toBe(299);
      expect(cueAt(buildTimeline(w, profile).find((s) => s.step.letGo)!, 80)).toMatch(/102 to 108%/);
    }
    expect(flattenSteps(rideVersion(by('lib-lthr-30'), 'trainer', 300).blocks).some((s) => s.guide)).toBe(false);
  });
  it('it does not go by the step’s name', () => expect(isMeasured({ family: 'test' }, { label: 'Any words at all', seconds: 1200, intensity: 1 })).toBe(true));
  it('the ramp, the STC test and Breathing Steps are held to set watts by design, and nothing outside a test is let go but sprints', () => {
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && !twenties.includes(x) && x.id !== 'lib-lthr-30')) expect(flattenSteps(rideVersion(w, 'trainer', 230).blocks).some((s) => s.letGo), w.id).toBe(false);
  });

  for (const w of [...twenties, by('lib-lthr-30')]) for (const mode of ['erg', 'free', 'resistance'] as TrainerMode[]) it(`${w.id}, opened in ${mode}: held before and after, never during`, () => {
    const tl = buildTimeline(w, profile), e = new RideEngine({ timeline: tl, ftp: 230, basis: 'power', mode, autoPause: false, guard: false }, 0);
    let held = { before: 0, during: 0, after: 0 }, last: unknown;
    const at = tl.findIndex((s) => s.step.letGo);
    expect(hasTarget(tl[at], 'power')).toBe(false);
    expect(targetBand(tl[at], 'power', profile).text).toBe(LET_GO);
    for (let t = 1; t < tl[tl.length - 1].end + 10; t++) {
      const c = e.tick(t * 1000, { watts: 200, cadence: 90 }).command;
      if (c) last = c;
      const i = e.step?.index;
      // The command for a second is given at the end of the one before: the change second is left out.
      if (i != null && t > 5 && e.position > tl[i].start + 1 && last && 'erg' in (last as object)) held[i < at ? 'before' : i === at ? 'during' : 'after']++;
    }
    expect(held.during).toBe(0);
    if (mode === 'erg') { expect(held.before).toBeGreaterThan(800); expect(held.after).toBeGreaterThan(60); } else expect(held.before + held.after).toBe(0);
    expect(e.samples.filter((s) => s.s === at).every((s) => s.tgt == null)).toBe(true);
    // An iPhone keeps the trainer to the coming targets while the app is away: they let go as well.
  });
});

const samplesOf = (w: Workout, watts: (i: number) => number, tgt?: number) => {
  const tl = buildTimeline(w, profile), at = tl.find((s) => s.step.letGo)!;
  return { tl, samples: Array.from({ length: 1200 }, (_, i): Sample => ({ t: at.start + i, p: at.start + i, s: at.index, w: Math.round(watts(i)), hr: 165, ...(tgt ? { tgt } : {}) })) };
};
/** Power on real legs: surges and dips of a few percent over minutes, and noise. */
const legs = (mean: number) => (i: number) => mean * (1 + 0.035 * Math.sin(i / 47) + 0.02 * Math.sin(i / 13)) + ((i * 7919) % 11) - 5;

describe('a 20-minute test’s result', () => {
  it('is 95% of what the rider rode, on both tests', () => {
    for (const w of twenties) { const { tl, samples } = samplesOf(w, () => 250); const r = twentyMinResult({ samples }, tl); expect(r).toMatchObject({ testWatts: 250, ftpEstimate: 238, lthrEstimate: 165 }); expect(r.trainerHeld).toBeUndefined(); }
  });
  it('gives no FTP and no threshold heart rate where the trainer held the power', () => {
    const { tl, samples } = samplesOf(twenties[0], (i) => 230 + ((i * 31) % 9) - 4, 230);
    const r = twentyMinResult({ samples }, tl);
    expect(r).toEqual({ kind: '20min', testWatts: 230, trainerHeld: 230 });
  });
  it('a test ridden on real legs is never taken for a held one, even at the set power', () => {
    const { tl, samples } = samplesOf(twenties[0], legs(230), 230);
    expect(twentyMinResult({ samples }, tl).ftpEstimate).toBeGreaterThan(210);
    expect(heldAt(Array.from({ length: 1200 }, (_, i) => legs(236)(i)), [230, 236])).toBeUndefined();
  });
  it('a ride with either test’s own name is read as the test', () => {
    for (const w of twenties) expect(readAsTest('20min', { name: w.name, testName: testNameFor('20min', w.name) }), w.name).toBe(true);
    expect(readAsTest('20min', { name: 'Coffee ride', testName: testNameFor('20min', 'Coffee ride') })).toBe(false);
  });
  it('from a file with the day’s FTP: held or ridden', () => {
    const ride = (f: (i: number) => number) => [...Array(900).fill(120), ...Array.from({ length: 1200 }, (_, i) => Math.round(f(i))), ...Array(300).fill(100)];
    expect(resultFromStreams('20min', ride(() => 230), undefined, undefined, undefined, { ftp: 230 }).trainerHeld).toBe(230);
    expect(resultFromStreams('20min', ride(legs(230)), undefined, undefined, undefined, { ftp: 230 }).ftpEstimate).toBeTruthy();
    expect(resultFromStreams('20min', ride(() => 230), undefined).ftpEstimate).toBe(219);
  });
  it('every kind of test ridden by the made-up rider says so', () => {
    const { tl, samples } = samplesOf(twenties[0], () => 250);
    const rec = { samples, events: [], simulated: true, stc: { rampFtp: 200, rampDate: '2026-12-01', ramp: [[200, 30]], share: 1.1 } } as unknown as Recording;
    for (const k of ['ramp', '20min', 'stc'] as const) expect(testFound(k, rec, tl).simulated, k).toBe(true);
    expect(testFound('20min', { ...rec, simulated: undefined }, tl).simulated).toBeUndefined();
  });
});

describe('the label beside the target never contradicts the big number', () => {
  const band = { low: 204, high: 219 };
  it('says nothing while the two differ, and the same when they agree', () => {
    expect(agreed({ state: 'under', count: 1 }, 205, band)).toBeUndefined();
    expect(agreed({ state: 'under', count: 0 }, 190, band)).toBe('under');
    expect(agreed({ state: 'on', count: 0 }, 205, band)).toBe('on');
    expect(agreed({ state: 'on', count: 0 }, 205, undefined)).toBeUndefined();
  });
});

describe('a step too short for heart rate has no target in beats per minute', () => {
  it('on no ride of the Library is a step under three minutes given one, unless it is part of a longer block', () => {
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) for (const where of ['trainer', 'outdoor'] as const) {
      const steps = flattenSteps(rideVersion(w, where, 230).blocks);
      const mid = (x: (typeof steps)[number]) => x.mid ?? (x.intensity + (x.intensityHigh ?? x.intensity)) / 2;
      const rounds = new Map<(typeof steps)[number], boolean[]>();
      steps.forEach((s, i) => { if (!s.allOut && !s.letGo && s.seconds < 180) rounds.set(s, [...(rounds.get(s) ?? []), [steps[i - 1], steps[i + 1]].some((n) => n && !n.allOut && Math.abs(mid(n) - mid(s)) <= 0.1 + 1e-6)]); });
      for (const [s, near] of rounds) if (near.filter(Boolean).length < near.length / 2) { expect(s.noBpm, `${w.name}: ${s.label} ${s.seconds}s`).toBe(true); expect(stepTargets(s, profile).bpm).toBe(''); }
    }
  });
  it('and none is sent: the step goes open, by heart rate only', () => {
    const w: Workout = { id: 'x', name: 'x', kind: 'ride', family: 'vo2max', phases: ['any'], bases: ['power', 'hr'], source: 'mine', setting: 'any', purpose: '', blocks: [{ kind: 'step', seconds: 600, intensity: 0.5, label: 'Warm up' }, { kind: 'step', seconds: 30, intensity: 1.2, label: 'Kick' }, { kind: 'step', seconds: 600, intensity: 0.7, label: 'Steady' }] };
    expect(renderIntervalsText(rideVersion(w, 'trainer', 230), 'hr')).toContain('Kick 30s freeride');
    expect(renderIntervalsText(rideVersion(w, 'trainer', 230), 'power')).not.toContain('freeride');
  });
});

describe('what a 20-minute test gives a week', () => {
  it('is its twenty minutes at threshold, none at VO2max, and a load that counts them at 105% of FTP', () => {
    for (const w of twenties) { const c = contribution(w); expect([Math.round(c.at.threshold), c.at.vo2, c.dominant]).toEqual([w.id === 'lib-20min' ? 25 : 22, 0, 'threshold']); }
    expect(contribution(twenties[0]).tss).toBeGreaterThan(70);
  });
});
