import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script, without types
import { problems } from './mapOrigin.mjs';

const ROOT = join(__dirname, '..');
const site = (js: string) => { const d = mkdtempSync(join(tmpdir(), 'site-')); mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'index.js'), js); return d; };

describe('a build for riders fetches its maps from OpenFreeMap only (10 Dec 2026)', () => {
  it('a build with OpenFreeMap\'s addresses alone passes', () => {
    expect(problems(site('const a="https://tiles.openfreemap.org/planet",g="https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";'))).toEqual([]);
  });
  it('the journeys\' stand-in, or any other map address, fails it', () => {
    expect(problems(site('const a="http://localhost:4174/planet",g="http://localhost:4174/fonts/{fontstack}/{range}.pbf";')).join('\n')).toMatch(/localhost:4174/);
    expect(problems(site('const a="https://tiles.openfreemap.org/planet";fetch("x/planet/standin/1")')).join('\n')).toMatch(/stand-in/);
    // As the journeys' build has it: the origin alone, put in place of OpenFreeMap's when the style is made.
    expect(problems(site('const h="tiles.openfreemap.org",o=`https://${h}`,a="https://tiles.openfreemap.org/planet",x="http://localhost:4174";')).join('\n')).toMatch(/localhost:4174/);
  });
  it.runIf(existsSync(join(ROOT, 'dist', 'index.html')))('the build in dist is a build for riders', () => {
    expect(problems(join(ROOT, 'dist'))).toEqual([]);
  });
  it.runIf(existsSync(join(ROOT, 'dist-journeys', 'index.html')))('the journeys\' own build is told apart (so the check above can see it)', () => {
    expect(problems(join(ROOT, 'dist-journeys')).length).toBeGreaterThan(0);
  });
});
