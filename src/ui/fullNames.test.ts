import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fullFigures, inFamily } from '../engine/metrics';
import { fullNameTip } from './glossary';
import { SORT_LABEL } from './LibraryFilters';

/** Load and intensity by their full names wherever there is room (22 Dec 2026), in whichever family leads. */
describe('the full names of load and intensity', () => {
  it('follow the family that leads', () => {
    const s = { tss: 62, intensityFactor: 0.806 };
    expect(inFamily('effective', () => fullFigures(s))).toBe('Effective Load 62 · Effective Intensity 0.81');
    expect(inFamily('conventional', () => fullFigures(s))).toBe('Training load 62 · Intensity 0.81');
    expect(inFamily('effective', () => [SORT_LABEL.tss, SORT_LABEL.intensity])).toEqual(['Effective Load', 'Effective Intensity']);
  });
  it('are what a short word says when it is hovered over', () => {
    expect(inFamily('effective', () => fullNameTip('load'))).toMatch(/^Effective Load: /);
    expect(inFamily('conventional', () => fullNameTip('load'))).toMatch(/^Training load: /);
    expect(inFamily('effective', () => fullNameTip('intensity'))).toMatch(/^Effective Intensity: /);
  });
  it('are used on the pages with room: no short figure is left on them', () => {
    for (const f of ['screens/Workout', 'screens/Builder', 'ChangeSheet', 'screens/PlanPage', 'screens/Player']) {
      const src = readFileSync(`src/ui/${f}.tsx`, 'utf8');
      expect(src, f).not.toMatch(/(s|st|stats|w)\.tss\}? load\b|· intensity \$?\{|caption">(\{ramp \? 'Expected load' : 'Load'\}|Load|Intensity)</);
    }
  });
});
