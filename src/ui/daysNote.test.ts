import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { DEFAULT_PROFILE } from '../data/db';
import type { Availability } from '../engine/planner';
import type { Profile } from '../engine/types';
import { DAYS_NOTE } from './dataWords';
import { hoursOn, onRideDays } from './PlanForm';
import { openingWeek, weekShape } from './screens/Plan';

/**
 * "Days you can ride" (fault 37: nothing used them, whatever Help said). Since 26 Dec 2026 a new plan's form starts from
 * them, and nothing else does: a plan that exists, its daily check and its edit page have the days it was made with.
 */
const rider = (more: Partial<Profile> = {}): Profile => ({ ...DEFAULT_PROFILE, ftp: 220, hasPower: true, hoursPerWeek: 7, ...more });
const goal = { kind: 'general' as const, weeks: 8 };
const last: Availability = { hours: [2, 0, 1, 0, 1, 0.5, 3], outdoor: [true, true, true, true, true, true, true], noBike: [false, false, false, false, false, true, false], equipment: ['bodyweight'], pins: [{ dow: 4, kind: 'strength' }] };

describe('the days a rider can ride', () => {
  it('a first plan has its hours on those days and no others, and they add up to the hours given', () => {
    for (const days of [[0, 6], [1, 3, 5], [2], [0, 1, 2, 3, 4, 5, 6]]) for (let h = 2; h <= 15; h += 0.25) {
      const week = openingWeek(rider({ rideDays: days, hoursPerWeek: h })).hours;
      expect(week.reduce((a, b) => a + b, 0)).toBe(h);
      expect(week.flatMap((x, d) => (x > 0 ? [d] : []))).toEqual(h >= 4 || days.length < 7 ? days : expect.any(Array));
    }
    expect(hoursOn([2, 6], 4)).toEqual([0, 0, 1, 0, 0, 0, 3]);
  });
  it('with none chosen, the form is as it was', () => {
    expect(openingWeek(rider()).hours).toEqual(weekShape(7));
    expect(openingWeek(rider(), { goal, availability: last, masters: false })).toEqual(last);
  });
  it('the next plan keeps the hours of the last one on those days; a day kept for something else stays', () => {
    const week = openingWeek(rider({ rideDays: [2, 3, 6] }), { goal, availability: last, masters: false });
    // Sunday goes, Tuesday and Saturday keep their time, Wednesday gets some, and Thursday's strength and Friday without the bike stay.
    expect(week.hours).toEqual([0, 0, 1, hoursOn([2, 3, 6], 7)[3], 1, 0.5, 3]);
    expect(week.hours[3]).toBeGreaterThan(0);
    expect(week.pins).toEqual(last.pins);
  });
  it('a plan built and not yet placed is as the rider left it, unless the days in Settings changed since', () => {
    const saved = { goal, availability: last, masters: false, draft: '2026-12-26T10:00:00.000Z' };
    expect(openingWeek(rider({ rideDays: [6], changed: { rideDays: '2026-12-26T09:00:00.000Z' } }), saved)).toEqual(last);
    expect(openingWeek(rider({ rideDays: [6], changed: { rideDays: '2026-12-26T11:00:00.000Z' } }), saved).hours[0]).toBe(0);
  });
  it('a week that already fits is left alone', () => { expect(onRideDays(last, [0, 2, 6], 7)).toBe(last); });
  it('nothing but Settings and a new plan’s form reads them, and Settings and Help say so', () => {
    expect(DAYS_NOTE).toMatch(/^A new plan starts with these days/);
    const uses = execSync(String.raw`grep -rlE "\b(p|profile|rider|q)\??\.rideDays" src --include=*.ts --include=*.tsx`).toString().trim().split('\n').filter((f) => !/\.test\./.test(f)).sort();
    // known.ts clears days that Antogo itself had once filled in; planner input of the same name is the days in the plan's own week.
    expect(uses).toEqual(['src/engine/known.ts', 'src/ui/screens/Plan.tsx', 'src/ui/screens/Settings.tsx']);
  });
});
