import { expect, it } from 'vitest';
import { readyMadeSessions } from '../library/sessions';
import { assess } from './assessment';
import { zoneMix, zoneRides } from './progressMore';
import type { Profile, Ride } from './types';

/** The third tester's faults 17, 25 and 32 (25 Dec 2026). */
const T = '2026-12-25';
const ride = (id: string, more: Partial<Ride> = {}): Ride => ({ id, date: '2026-12-20', startTime: '2026-12-20', name: 'r', type: 'Ride', sport: 'ride', seconds: 5000, ...more }) as Ride;

it('fault 17: no run says when the next one may be, which only the plan knows', () => {
  for (const w of readyMadeSessions(['bodyweight']).filter((x) => x.kind === 'run')) expect(w.purpose, w.name).not.toMatch(/run again/);
});

it('fault 25: two rides are not a polarized mix; six are', () => {
  const weeks = [{ seconds: [3000, 5000, 300, 1300, 0, 0, 0] }], rides = (n: number) => Array.from({ length: n }, (_, i) => ride(`${i}`, { hrZoneSeconds: [3000, 5000, 300, 1300, 0] }));
  expect(zoneMix(weeks, zoneRides(rides(2), '2026-12-14', T))!.polarized).toBe(false);
  expect(zoneMix(weeks, zoneRides(rides(6), '2026-12-14', T))!.polarized).toBe(true);
});

it('fault 32: what holds a rider back is not said to be judged while it is not known, and no power is not called too few rides', () => {
  const p: Profile = { name: 'A', ftp: 0, lthr: 0, maxHr: 184, restingHr: 55, weightKg: 60, basis: 'hr', masters: false, units: 'imperial', rideDays: [], hoursPerWeek: 6, hasPower: false, hasHr: true };
  for (const rides of [[], [ride('a')]]) {
    const a = assess({ today: T, profile: p, rides, wellness: [], planned: [] });
    expect(a.limiterFrom).toBe('none');
    expect(a.summary.join(' ')).not.toMatch(/judged from your other ride data|less work for the same power|\.\./);
  }
  expect(assess({ today: T, profile: { ...p, hasPower: true, ftp: 200 }, rides: [], wellness: [], planned: [] }).efficiencyTrend.note).toMatch(/not enough endurance rides/);
});
