import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The room a phone's notch and home bar take is read in one place, the four --safe-* variables (29 Nov 2026).
 * A rule that reads the device's figure directly cannot be reproduced on the build machine, where it is zero: that is
 * how the strip menu came to allow for the notch twice on a real iPhone while every check here passed.
 */
describe('the notch and home bar are allowed for through the --safe-* variables only', () => {
  it('no style rule reads the device figure directly, outside the four definitions', () => {
    const dir = __dirname, found: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      readFileSync(join(dir, f), 'utf8').split('\n').forEach((line, i) => { if (line.includes('env(safe-area-inset') && !/^\s*--safe-[tblr]:/.test(line)) found.push(`${f}:${i + 1}`); });
    }
    expect(found).toEqual([]);
  });
});
