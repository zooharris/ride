import { describe, expect, it } from 'vitest';
import { maxHrOffer } from './maxHr';

const d = '2026-12-24';
describe('a maximum heart rate is offered only from a hard, sustained effort (24 Dec 2026)', () => {
  it('a warm-up at 123 bpm offers nothing, with nothing known', () => {
    expect(maxHrOffer({ efforts: [{ date: d, hr30: 123 }] })).toBeUndefined();
    expect(maxHrOffer({ efforts: [{ date: d, hr30: 123, best5: 120, ftp: 200 }], lthr: 160 })).toBeUndefined();
  });
  it('an all-out test, five minutes at FTP, or a heart rate well over threshold does', () => {
    expect(maxHrOffer({ efforts: [{ date: d, hr30: 184, allOutTest: true }] })).toEqual({ bpm: 184, date: d });
    expect(maxHrOffer({ efforts: [{ date: d, hr30: 181, best5: 210, ftp: 200 }] })?.bpm).toBe(181);
    expect(maxHrOffer({ efforts: [{ date: d, hr30: 176 }], lthr: 165 })?.bpm).toBe(176);
  });
  it('never a lower number than the rider has, nor one they said no to', () => {
    const efforts = [{ date: d, hr30: 184, allOutTest: true }];
    expect(maxHrOffer({ efforts, known: 184 })).toBeUndefined();
    expect(maxHrOffer({ efforts, known: 190 })).toBeUndefined();
    expect(maxHrOffer({ efforts, declined: 184 })).toBeUndefined();
  });
});
