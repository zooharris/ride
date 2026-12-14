import { describe, expect, it } from 'vitest';
import { FOUND, answerFound, startFound, stepFound, type FoundState } from './found';

describe('a known device switched on mid-ride', () => {
  const run = (frames: Array<{ t: number; nearby: string[]; hidden?: boolean }>, answerAt?: number) => {
    let st: FoundState = startFound();
    const shown: Array<string | undefined> = [];
    for (const f of frames) {
      const r = stepFound(st, { now: f.t * 1000, riding: true, nearby: f.nearby, hidden: !!f.hidden });
      st = r.state; shown.push(r.show);
      if (answerAt === f.t) st = answerFound(st);
    }
    return shown;
  };
  it('asks once, and goes after ten seconds unanswered (Not now)', () => {
    const frames = Array.from({ length: 30 }, (_, t) => ({ t, nearby: ['vue'] }));
    const shown = run(frames);
    expect(shown.filter((x) => x === 'vue').length).toBe(FOUND.showS);
    expect(shown.slice(FOUND.showS)).toEqual(Array(30 - FOUND.showS).fill(undefined));
  });
  it('waits while a car is behind or a turn is called, its time not running', () => {
    const frames = Array.from({ length: 40 }, (_, t) => ({ t, nearby: ['vue'], hidden: t >= 3 && t < 20 }));
    const shown = run(frames);
    expect(shown.slice(3, 20).every((x) => x === undefined)).toBe(true);
    expect(shown.filter((x) => x === 'vue').length).toBeGreaterThanOrEqual(FOUND.showS - 1);
    expect(shown[25]).toBe('vue');
  });
  it('asks about one device at a time, and each once per ride', () => {
    const shown = run(Array.from({ length: 12 }, (_, t) => ({ t, nearby: ['a', 'b'] })), 2);
    expect(shown[0]).toBe('a');
    expect(shown[3]).toBe('b');
    expect(run([{ t: 0, nearby: ['a'] }, { t: 1, nearby: [] }, { t: 2, nearby: ['a'] }])).toEqual(['a', undefined, undefined]);
  });
  it('asks nothing when no ride is on', () => {
    expect(stepFound(startFound(), { now: 0, riding: false, nearby: ['a'], hidden: false }).show).toBeUndefined();
  });
});
