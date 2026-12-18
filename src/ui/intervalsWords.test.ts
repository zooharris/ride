import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARTICLES } from './help/articles';
import { textOf } from './help/search';
import { INTERVALS_IS, INTERVALS_STANDING } from './intervalsWords';

/**
 * Intervals.icu is described in the same words everywhere (15 Dec 2026, Todd): "an independent service, not affiliated
 * with Antogo"; never "not part of Antogo".
 */
const ROOT = join(__dirname, '..', '..');
const read = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? read(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/ ([.,;:])/g, '$1');

describe('Intervals.icu is described the same way everywhere', () => {
  it('says "not affiliated with Antogo"', () => {
    expect(INTERVALS_STANDING).toBe('an independent service, not affiliated with Antogo');
    expect(INTERVALS_IS).toBe('Intervals.icu is an independent service, not affiliated with Antogo.');
  });
  it('the hub (both rows), the Intervals.icu page, the "Bike computer or watch" page and the first-run screen use the shared words', () => {
    const src = (f: string) => readFileSync(join(ROOT, f), 'utf8');
    expect(src('src/ui/connect/Hub.tsx').match(/\$\{INTERVALS_(STANDING|IS)\}/g)?.length).toBe(2);
    expect(src('src/ui/connect/IntervalsPage.tsx')).toContain('Intervals.icu is {INTERVALS_STANDING};');
    expect(src('src/ui/connect/DevicesPage.tsx')).toContain('{INTERVALS_IS}');
    expect(src('src/ui/screens/Onboarding.tsx')).toContain('{INTERVALS_STANDING}');
  });
  it('Help says it on the platforms page and on Connect Intervals.icu', () => {
    for (const id of ['connections', 'connect-intervals']) {
      const a = ARTICLES.find((x) => x.id === id)!;
      expect(flat(textOf(a.body()))).toContain(`Intervals.icu is ${INTERVALS_STANDING}`);
    }
  });
  it('no screen or Help page says "not part of Antogo" or calls it independent in other words', () => {
    const all = read(join(ROOT, 'src')).filter((f) => !f.endsWith('intervalsWords.ts')).map((f) => [f, readFileSync(f, 'utf8')] as const);
    expect(all.filter(([, s]) => /not part of Antogo/i.test(s)).map(([f]) => f)).toEqual([]);
    expect(all.filter(([, s]) => /independent service(?!.*INTERVALS)/.test(s)).map(([f]) => f)).toEqual([]);
  });
});
