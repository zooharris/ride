import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fullFigures, inFamily } from '../engine/metrics';
import { fullNameTip } from './glossary';
import { SORT_LABEL } from './LibraryFilters';
import { OVERLAYS } from './FitnessChart';
import { STC_MINUTES } from './StcTest';
import { measureDefs } from '../engine/measures';
import { assess } from '../engine/assessment';
import { findingsOf, pastTense } from '../engine/findings';
import type { Profile, Ride } from '../engine/types';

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
  it('are used in the month\'s week column, a week of a plan and a finished ride; a bare "load" is left only on the printed plan, whose heading names it in full', () => {
    const read = (f: string) => readFileSync(`src/ui/${f}.tsx`, 'utf8');
    for (const f of ['MonthGrid', 'screens/Rides', 'screens/Plan', 'screens/Calendar', 'screens/Today', 'StrengthLibrary', 'Glance']) expect(read(f), f).not.toMatch(/>load<|\} load\b/);
    expect(read('screens/RideScreens').match(/briefLoad\(/g)).toHaveLength(1);
    expect(read('screens/Print').match(/\} load</g)).toHaveLength(2); expect(read('screens/Print')).toContain('{metricNames().load} planned: {totalTss}');
  });
});

/** The review of 23 Dec 2026. */
describe('wording put right after the review of the pictures', () => {
  it('the Lab names its load measures and its overlay in the family that leads', () => {
    const names = () => [...measureDefs({ weightUnit: 'lb', distUnit: 'mi' }).filter((d) => d.isLoad).map((d) => d.name), OVERLAYS.find((o) => o.key === 'load')!.label];
    expect(inFamily('effective', names)).toEqual(['Effective Load, each day', 'Effective Load, each week', 'Daily Effective Load']);
    expect(inFamily('conventional', names)).toEqual(['Training load, each day', 'Training load, each week', 'Daily training load']);
  });
  it('a change that rounds to 0% is level, never up', () => {
    const ride = (date: string, averageHr: number) => ({ id: date, date, startTime: date, name: 'Endurance', type: 'Ride', sport: 'ride', seconds: 5400, tss: 60, normalizedPower: 172, averagePower: 165, averageHr, intensityFactor: 0.67, efficiencyFactor: 172 / averageHr }) as Ride;
    const note = (now: number) => { const a = assess({ today: '2026-12-16', profile: { ftp: 255, lthr: 166, maxHr: 186 } as Profile, rides: [ride('2026-10-28', 132), ride('2026-11-04', 132), ride('2026-12-02', now), ride('2026-12-09', now)], wellness: [], planned: [] }); return findingsOf(a).lines.find((l) => l.key === 'efficiencyTrend')!; };
    for (const hr of [132, 132.4, 131.6]) { expect(note(hr).note).toBe('Watts per heartbeat on endurance rides is level over the last month.'); expect(Object.is(note(hr).figure, 0)).toBe(true); }
    expect(note(120).note).toBe('Watts per heartbeat on endurance rides up 10% over the last month.');
    expect(pastTense(note(132).note)).toContain('was level');
  });
  it('the Lab\'s days and mornings name the load in full, and no screen calls FTP an hour\'s power', () => {
    expect(readFileSync('src/ui/lab/chartsB.tsx', 'utf8')).not.toMatch(/name: 'Load|'Load'/);
    for (const f of ['screens/Onboarding', 'PlanForm', 'StcThresholds', 'glossary']) expect(readFileSync(`src/ui/${f}.${f === 'glossary' ? 'ts' : 'tsx'}`, 'utf8'), f).not.toMatch(/hold for (about )?an hour/);
  });
  it('the STC test says how long it takes', () => { expect(STC_MINUTES).toBe('35 to 70'); });
});
