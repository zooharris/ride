import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../data/db';
import { applyAthleteNumbers, type AthleteNumbers } from '../sync/intervals';
import { cleanNumberText, numberProblem, parseNumberText } from '../ui/NumberBox';
import { setupProfile } from '../ui/screens/Onboarding';
import { forget, knownFtp, knownLthr, knownMaxHr, numbersToFind, targetsNow, targetsStart } from './known';
import { numberChecks } from './numberChecks';
import type { Profile } from './types';

const T = '2026-12-24';
describe('a number is refused alike wherever it is typed', () => {
  it('heart rates have to fit each other: resting, threshold, max', () => {
    expect(numberChecks({ maxHr: 150 }, T).lthr(190)).toContain('below your max heart rate (150)');
    expect(numberChecks({ maxHr: 182 }, T).lthr(182)).toBeTruthy();
    expect(numberChecks({ maxHr: 182 }, T).lthr(181)).toBeUndefined();
    expect(numberChecks({ lthr: 190 }, T).maxHr(150)).toContain('above your threshold');
    expect(numberChecks({ restingHr: 110 }, T).maxHr(105)).toContain('above your resting');
    expect(numberChecks({ maxHr: 100 }, T).restingHr(105)).toContain('below your max');
  });
  it('birth years and hours', () => {
    const c = numberChecks({}, T);
    for (const y of [-4, 1800, 2030]) expect(c.birthYear(y), `${y}`).toBeTruthy();
    expect(c.birthYear(1975)).toBeUndefined();
    for (const h of [0.5, 40]) expect(c.hours(h)).toBeUndefined();
    for (const h of [-1, 0, 41]) expect(c.hours(h)).toBeTruthy();
  });
  it('no screen has a range of its own for these numbers', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) ? [p] : []; });
    for (const f of files('src/ui')) expect(/usually between \$\{|within\(\d/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
});
describe('a minus sign stays, and the number is refused', () => {
  it('-5 is never 5', () => {
    expect(cleanNumberText('-5', false)).toBe('-5');
    expect(cleanNumberText('\u22121.5', true)).toBe('-1.5');
    expect(parseNumberText('-5')).toBe(-5);
    expect(numberProblem('-5')).toBeTruthy();
    expect(numberProblem('-1', numberChecks({}, T).hours)).toContain('between 0.5 and 40');
    expect(numberProblem('-')).toBeUndefined();
    expect(numberProblem('5')).toBeUndefined();
  });
});

const p = (o: Partial<Profile>): Profile => ({ ...DEFAULT_PROFILE, name: 'T', ftp: 0, lthr: 0, maxHr: 0, ...o });
describe('back to not known', () => {
  it('each number', () => {
    let x = p({ ftp: 230, lthr: 160, maxHr: 182, maxHrLearned: 182 });
    for (const k of ['ftp', 'lthr', 'maxHr'] as const) x = forget(x, k);
    expect([knownFtp(x), knownLthr(x), knownMaxHr(x)]).toEqual([undefined, undefined, undefined]);
    expect(x.maxHrLearned).toBeUndefined();
  });
  it('a sync with another platform does not undo it', () => {
    const held = { ftp: 230, lthr: 160 } as AthleteNumbers, said = { ...forget(p({ ftp: 230 }), 'ftp'), removed: { ftp: '2026-12-24T10:00:00.000Z' } } as Profile;
    expect(knownFtp(applyAthleteNumbers(said, held))).toBeUndefined();
    expect(knownLthr(applyAthleteNumbers(said, held))).toBe(160);
    // Never said: taken as before.
    expect(knownFtp(applyAthleteNumbers(p({ unsure: { ftp: {} } }), held))).toBe(230);
  });
});
describe('what targets are in, said as it is', () => {
  it('a power rider with no number yet is not told heart rate', () => {
    const at = '2026-12-24T10:00:00.000Z', changed = { '*': '', basis: at, name: at };
    expect(targetsNow(p({ basis: 'hr', hasPower: true, unsure: { ftp: {}, lthr: {} }, changed } as Partial<Profile>))).toBe('No targets yet: they will be in power once your FTP is known.');
    expect(targetsNow(p({ basis: 'power', ftp: 230 }))).toBe('Targets in power (change in Settings).');
    expect(targetsNow(p({ basis: 'hr', lthr: 160 }))).toBe('Targets in heart rate (change in Settings).');
  });
  it('an FTP with no threshold and nothing picked: power, the only targets there can be', () => {
    const none = { source: 'unknown' as const }, x = setupProfile(DEFAULT_PROFILE, { ftp: { source: 'typed', value: 230 }, lthr: none, maxHr: none, weightKg: none }, 6, undefined, undefined, false);
    expect(x.basis).toBe('power');
    expect(targetsStart(x)).toContain('Targets start on power');
  });
});
describe('what the player opens on', () => {
  it('the rider’s default, unless only the other has a number', async () => {
    const { startsOn } = await import('../ui/screens/Player');
    const both = p({ ftp: 230, lthr: 160 }), ftpOnly = p({ ftp: 230, unsure: { lthr: {} } }), none = p({ unsure: { ftp: {}, lthr: {} } });
    expect(startsOn(['power', 'hr'], 'hr', both)).toBe('hr');
    expect(startsOn(['power', 'hr'], 'power', both)).toBe('power');
    expect(startsOn(['power', 'hr'], 'hr', ftpOnly)).toBe('power');
    expect(startsOn(['hr'], 'hr', ftpOnly)).toBe('hr');
    expect(startsOn(['power', 'hr'], 'hr', none)).toBe('hr');
  });
  it('with neither number, the one that the plan’s test finds (25 Dec 2026)', async () => {
    const { startsOn } = await import('../ui/screens/Player');
    const none = { ftp: {}, lthr: {} };
    for (const [has, test, on] of [[{ hasPower: true, hasHr: false }, 'ramp', 'power'], [{ hasPower: true, hasHr: true }, 'ramp', 'power'], [{ hasPower: false, hasHr: true }, 'lthr', 'hr']] as const) {
      const rider = p({ ...has, unsure: none });
      expect(numbersToFind(rider)).toMatchObject({ test });
      expect(startsOn(['power', 'hr'], 'hr', rider)).toBe(on);
    }
    expect(startsOn(['hr'], 'hr', p({ hasPower: true, unsure: none }))).toBe('hr');
  });
});
