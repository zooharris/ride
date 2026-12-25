import { describe, expect, it } from 'vitest';
import { breathFrom, breathNotices, thresholdStatus } from './thresholdStatus';
import { breathSourceWords } from './breathLog';
import { usedWords } from './thresholdHistory';
import type { Profile } from './types';

const today = '2026-11-28';
const p = { name: 'A', ftp: 250, ftpSetOn: '2026-11-07', lthr: 160, lthrSetOn: '2026-10-01', maxHr: 180, restingHr: 50, weightKg: 70, vt1Ve: 60, vt2Ve: 100, breathSetOn: '2026-11-07' } as Profile;
const ramp = { date: '2026-11-07', kind: 'ramp', vt1: { ve: 60.04, watts: 180 }, vt2: { ve: 100, watts: 245 } };

describe('where a breathing threshold came from', () => {
  it('names the test whose reading it matches', () => { expect(breathFrom('vt2', 100, [ramp], undefined, today)).toBe('Ramp Test of Nov 7'); });
  it('names the rides when their reading matches the first threshold', () => { expect(breathFrom('vt1', 62, [ramp], { ve: 62 }, today)).toBe('your rides with the breathing sensor'); });
  it('says nothing when neither matches', () => { expect(breathFrom('vt2', 95, [ramp], { ve: 62 }, today)).toBeUndefined(); });
});

describe('the thresholds in one place', () => {
  it('gives each value, its day and its source', () => {
    const rows = thresholdStatus(p, { ftp: { entries: [{ from: '2026-11-07', value: 250, source: 'test', note: 'Ramp Test', at: '' }] }, tests: [ramp], today });
    expect(rows.find((r) => r.key === 'ftp')).toMatchObject({ value: '250 W', setOn: '2026-11-07', from: 'Ramp Test in Antogo' });
    expect(rows.find((r) => r.key === 'vt1')).toMatchObject({ value: '60 L/min', from: 'Ramp Test of Nov 7' });
    expect(rows.find((r) => r.key === 'lthr')?.from).toBeUndefined();
  });
  it('says plainly that a number came from a practice ride, and never calls it verified or a test of the rider’s (24 Dec 2026)', () => {
    for (const e of [{ source: 'stc', note: 'Practice STC test' }, { source: 'test', note: 'Practice ramp test' }, { source: 'test', note: 'Practice 20-minute test' }] as const) {
      const rows = thresholdStatus(p, { ftp: { entries: [{ from: '2026-11-07', value: 250, at: '', ...e }] }, lthr: { entries: [{ from: '2026-10-01', value: 160, at: '', source: 'test', note: 'Practice ramp test' }] }, tests: [], today });
      expect(rows[0].status).toEqual({ words: 'from a practice ride', verified: false });
      expect([rows[0].from, rows[1].from]).toEqual(['from a practice ride', 'from a practice ride']);
      expect(usedWords({ value: 250, why: { kind: 'history', entry: { from: '2026-11-07', value: 250, at: '', ...e } } }, 'W', today)).toContain('(from a practice ride,');
    }
    expect(breathSourceWords('practice')).toBe('from a practice ride');
  });
  it('leaves a number that is not known without a value', () => {
    const rows = thresholdStatus({ ...p, unsure: { ftp: {} }, vt1Ve: undefined }, { tests: [], today });
    expect(rows.find((r) => r.key === 'ftp')?.value).toBeUndefined();
    expect(rows.find((r) => r.key === 'vt1')?.value).toBeUndefined();
  });
});

describe('readings that differ from what is set', () => {
  it('is quiet when the rides agree within five percent', () => { expect(breathNotices(p, [ramp], { ve: 62, certainty: 'clear' }, today)).toEqual([]); });
  it('shows a clear reading from the rides five percent or more away', () => {
    expect(breathNotices(p, [ramp], { ve: 66, watts: 190, certainty: 'clear' }, today)).toMatchObject([{ which: 'vt1', reading: 66, set: 60, from: 'rides' }]);
  });
  it('does not show an unsure reading, or one at or above the second threshold', () => {
    expect(breathNotices(p, [], { ve: 66, certainty: 'unsure' }, today)).toEqual([]);
    expect(breathNotices(p, [], { ve: 101, certainty: 'clear' }, today)).toEqual([]);
  });
  it('shows a later test that was never answered, and not one the rider answered', () => {
    const later = { date: '2026-11-20', kind: 'ramp', vt2: { ve: 108, watts: 255 } };
    expect(breathNotices(p, [ramp, later], undefined, today)).toMatchObject([{ which: 'vt2', reading: 108, from: 'test', date: '2026-11-20' }]);
    expect(breathNotices(p, [ramp, { ...later, vt2Action: 'kept' }], undefined, today)).toEqual([]);
  });
  it('offers the first reading when nothing is set', () => {
    expect(breathNotices({}, [], { ve: 58, certainty: 'clear' }, today)).toMatchObject([{ which: 'vt1', reading: 58, set: undefined }]);
  });
});
