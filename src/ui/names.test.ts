import { describe, expect, it } from 'vitest';
import { FORM_ZONES } from '../engine/formZones';
import { inFamily } from '../engine/metrics';
import { POWER_ZONES, HR_ZONES } from '../engine/zones';
import { purposeColor, type Purpose } from '../library/tags';
import type { Ride } from '../engine/types';
import { loadWords } from './activityNumbers';
import { GLOSSARY } from './glossary';
import { formBands } from './LineChart';

/** One name for each thing, wherever it is shown (24 Dec 2026). */
describe('names', () => {
  it('the bands on the fitness charts have the app’s own names for form', () => {
    expect(formBands().map((b) => b.label)).toEqual([...FORM_ZONES].reverse().map((z) => z.name));
    for (const b of formBands()) expect(b.explain).toContain(b.label);
  });
  it('fitness and fatigue are explained by the load of the family that leads', () => {
    inFamily('effective', () => { expect(GLOSSARY.fitness.short).toContain('daily Effective Load'); expect(GLOSSARY.fatigue.long).toContain('daily Effective Load'); });
    inFamily('conventional', () => { expect(GLOSSARY.fitness.short).toContain('daily training load'); expect(GLOSSARY.fatigue.short).toContain('daily training load'); });
  });
  it('an activity’s load in a row has its full name', () => {
    const ride = { id: 'a', date: '2026-12-01', sport: 'ride', type: 'Ride', name: 'Ride', seconds: 3600, tss: 70, effectiveLoad: 66, normalizedPower: 200, averagePower: 190, effectivePower: 195, tssBasis: 'power' } as unknown as Ride;
    expect(inFamily('effective', () => loadWords(ride))).toBe('Effective Load 66');
    expect(inFamily('conventional', () => loadWords(ride))).toBe('Training load 70');
  });
  it('zone 7 is Sprint', () => { expect([POWER_ZONES[6].name, HR_ZONES[6].name]).toEqual(['Sprint', 'Sprint']); });
  it('a Library label has one color, whatever ride it is on', () => {
    for (const p of ['recovery', 'endurance', 'tempo', 'sweetspot', 'threshold', 'vo2', 'anaerobic', 'mixed', 'test'] as Purpose[]) expect(purposeColor(p)).toMatch(/^var\(--z[1-7]\)$/);
  });
});
