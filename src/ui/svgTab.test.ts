import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A drawing takes keyboard focus only by the attribute written "tabindex": inside an svg the browser passes over "tabIndex",
 * and a chart that says "use the arrow keys" could not be reached with Tab (25 Dec 2026).
 */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx$/.test(e.name) ? [join(dir, e.name)] : []));

describe('drawings and the keyboard', () => {
  it('no svg element is given tabIndex', () => {
    const wrong = files(join(__dirname)).flatMap((f) => readFileSync(f, 'utf8').split('\n')
      .filter((l) => /<(svg|g|rect|circle|path|line|text)\b/.test(l) && /\btabIndex=/.test(l) && !/<(button|div|tr|h1|a|input)\b[^<]*\btabIndex=/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 80)}`));
    expect(wrong).toEqual([]);
  });
});
