import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hm } from './assessment';
import { hoursText } from './goals';
import { hoursFull, hoursShort, hoursSpaced, sixties } from './sixty';

describe('a length of time is never written with sixty minutes (25 Dec 2026)', () => {
  it('2 hours 59 minutes 40 seconds is 3 hours, however it is written', () => {
    const s = 2 * 3600 + 59 * 60 + 40;
    expect(hm(s)).toBe('3h'); expect(hoursText(s / 3600)).toBe('3h'); expect(hoursFull(s / 3600)).toBe('3h00'); expect(hoursSpaced(s / 3600)).toBe('3 h 00');
    expect(hm(3590)).toBe('1h'); expect(hoursShort(59.8 / 60, 'm')).toBe('1h'); expect(sixties(299.7)).toEqual([5, 0]);
  });
  it('and every other length reads as it did', () => {
    for (let s = 0; s < 20000; s += 60) {
      const h = Math.floor(s / 3600), m = (s % 3600) / 60;
      expect(hm(s)).toBe(h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`);
      expect(hoursFull(s / 3600)).toBe(`${h}h${String(m).padStart(2, '0')}`);
    }
  });
  it('nothing in the app rounds what is left of an hour or a minute by itself', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : []; });
    const wrong = files('src').flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => /padStart\(2, '0'\)/.test(l) && /Math\.round\(\(?\(?[\w.]+ (% (60|1|3600)|- h)/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
    expect(wrong).toEqual([]);
  });
});
