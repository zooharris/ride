import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { bandBpm, bandZoneWords, recoveryBand } from '../engine/foot';
import { CADENCE_BY_FEEL, targetsNow, whatFinds } from '../engine/known';
import { setFamily } from '../engine/metrics';
import { rideVersion } from '../engine/ranges';
import { readActivity, readWords } from '../engine/reads';
import { runBandText } from '../engine/run';
import type { Profile, Ride, WorkoutStep } from '../engine/types';
import { stepTargets, flattenSteps } from '../engine/workout';
import { rideHrZones, zoneAt } from '../engine/zones';
import { readyMadeSessions } from '../library/sessions';
import { LIBRARY } from '../library/workouts';
import { buildTimeline, hrZoneOf, zoneSaid } from '../player/timeline';
import { activityNumbers, loadNotKnown, loadWords } from './activityNumbers';
import { anyChart, type Sample } from './ActivityCharts';
import { StepsTable } from './StepsTable';

/** What a rider without a power meter, or with no sensor at all, is told (the third tester's faults 10, 13, 16, 17, 19, 20, 36, 40, 25 Dec 2026). */
const base = { name: '', ftp: 0, lthr: 0, maxHr: 0, restingHr: 0, weightKg: 75, basis: 'hr', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 5 } as unknown as Profile;
const byHeart = { ...base, lthr: 170, maxHr: 184, hasHr: true, unsure: { ftp: {} } } as Profile;
const nothing = { ...base, unsure: { ftp: {}, lthr: {}, maxHr: {} } } as Profile;
/** Every word of a component that uses no state. */
const words = (v: unknown): string => {
  if (v == null || typeof v === 'boolean') return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(words).join(' ');
  const n = v as { type?: unknown; props?: { children?: unknown } };
  return typeof n.type === 'function' && n.type.length ? words((n.type as (p: unknown) => unknown)(n.props)) : words(n.props?.children);
};
const ride = (o: Partial<Ride>): Ride => ({ id: 'a', date: '2026-12-20', startTime: '2026-12-20T08:00:00', name: 'Ride', type: 'Ride', sport: 'ride', seconds: 1500, ...o } as Ride);

describe('a step’s zone and its beats agree (10)', () => {
  it('on every Library ride that goes by heart rate, for a rider who has only that number', () => {
    for (const p of [byHeart, { ...byHeart, lthr: 148, maxHr: 170 }]) for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.bases.includes('hr') && !x.test)) {
      const drawn = rideVersion(w, 'trainer', 0), tl = buildTimeline(drawn, p);
      flattenSteps(drawn.blocks).forEach((st: WorkoutStep, i) => {
        if (st.noBpm || st.allOut || st.letGo) return;
        const z = zoneSaid(st, p), [a, b] = stepTargets(st, p).bpm.match(/\d+/g)!.map(Number);
        expect(z, `${w.name}: ${st.label}`).toBe(hrZoneOf(tl[i], p));
        // The zone named is one that the beats shown are in.
        const zs = rideHrZones(p), from = b == null ? 1 : zoneAt(a, p.lthr, zs), to = zoneAt(b ?? a, p.lthr, zs);
        expect(z >= from && z <= to, `${w.name}: ${st.label} zone ${z}, ${a}–${b}`).toBe(true);
      });
    }
  });
  it('a rider with an FTP sees the zones they saw', () => {
    const both = { ...byHeart, ftp: 240, unsure: undefined } as Profile;
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) for (const s of buildTimeline(w, both)) expect(zoneSaid(s.step, both)).toBe(s.zone);
  });
});

describe('what is said to a rider with nothing to measure with', () => {
  it('no ride goes by heart rate, and no test is promised (13, 20)', () => {
    expect(targetsNow(nothing)).toBe('No targets yet: rides go by feel until your FTP or your threshold heart rate is known.');
    expect(whatFinds(nothing)).not.toMatch(/test/i);
    expect(whatFinds(byHeart)).toBe('Finding it takes a trainer or a power meter.');
    expect(whatFinds({ ...nothing, hasHr: true })).toMatch(/^The threshold heart-rate test/);
    expect(whatFinds({ ...nothing, hasPower: true, hasHr: true })).toMatch(/^A test finds each number/);
    const steps = LIBRARY.find((w) => w.id === 'lib-z2-60')!.blocks;
    expect(words(StepsTable({ blocks: steps, profile: nothing }))).not.toMatch(/A test finds/);
    expect(words(StepsTable({ blocks: steps, profile: byHeart }))).toMatch(/Finding it takes a trainer or a power meter\./);
    expect(CADENCE_BY_FEEL).toMatch(/no cadence sensor/);
  });
});

describe('runs (16, 17, 36)', () => {
  const runs = readyMadeSessions(['bodyweight', 'outdoor-walk']).filter((w) => w.run), p = { ...base, lthr: 165, maxHr: 185 } as Profile;
  const named = (re: RegExp) => runs.find((w) => re.test(w.name))!;
  it('no band is called the top of a zone whose top it is not', () => {
    for (const w of runs) for (const s of w.run!.steps) if (s.recoverSeconds) {
      const b = recoveryBand(s, p);
      if (/top of zone 1/.test(bandZoneWords(b))) expect(bandBpm(b, p)!.high, w.name).toBe(135);
    }
    expect(bandZoneWords(recoveryBand(named(/^Run-walk/).run!.steps[0], p))).toBe(bandZoneWords(recoveryBand({ seconds: 1, recoverBand: 'walk' }, p)));
  });
  it('a run is listed by the band it holds for five minutes or more', () => {
    expect(runBandText(named(/strides/), p)).toBe('zone 2 (136–146 bpm)');
    expect(runBandText(named(/^Tempo/), p)).toMatch(/^upper zone 3/); expect(runBandText(named(/^Hill/), p)).toMatch(/^zone 5/); expect(runBandText(named(/^Fartlek/), p)).toMatch(/^upper zone 3/);
  });
  it('no run says on which day the next one may be', () => { for (const w of runs) expect(w.purpose).not.toMatch(/again in two days/); });
});

describe('an activity (19, 40)', () => {
  it('with an average heart rate and no load says so, and claims no load', () => {
    const r = readActivity(ride({ averageHr: 150, tssBasis: 'waiting' }), undefined, { profile: nothing });
    const line = readWords(r, { reads: [] })[0];
    expect(line).toMatch(/no recording beyond its duration and average heart rate/); expect(line).not.toMatch(/load/);
  });
  it('a load worked out from the time alone is marked wherever it is shown', () => {
    setFamily('conventional');
    const r = ride({ tss: 16, effectiveLoad: 11, tssBasis: 'estimate' });
    expect(loadWords(r)).toMatch(/ ≈ 16$/);
    expect(activityNumbers(r, nothing).find(([, v]) => v === '≈ 16')).toBeTruthy();
  });
  it('waiting for its load, the list says it in words that follow each other (47)', () => {
    expect(loadNotKnown(ride({ tssBasis: 'waiting' }))).toBe('load not known yet'); expect(loadNotKnown(ride({ tss: 0, tssBasis: 'power' }))).toBeUndefined();
  });
  it('with nothing a chart could show has no charts', () => {
    const bare = [{ t: 0, d: 0 }, { t: 1, d: 0 }] as Sample[];
    expect(anyChart(bare, 'ride')).toBe(false); expect(anyChart(bare.map((s) => ({ ...s, hr: 120 })), 'strength')).toBe(true); expect(anyChart(bare.map((s) => ({ ...s, speed: 3 })), 'mobility')).toBe(false);
  });
});

describe('a cadence step with nothing that reads cadence (26 Dec 2026)', () => {
  it('the player says how to count it, and says only the number where it is read', async () => {
    const { holdCadence } = await import('../engine/known');
    expect(holdCadence(90, false)).toBe('Hold about 90 rpm: one knee comes up about 23 times in 15 seconds.');
    expect(holdCadence(60, false)).toContain('about 15 times'); expect(holdCadence(90, true)).toBe('Hold about 90 rpm.');
  });
});
