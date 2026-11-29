import { describe, expect, it } from 'vitest';
import { differences, firstPair, pairKind, sortedFor, workoutLinks } from './compareRides';
import type { Ride } from './types';

const ride = (id: string, date: string, o: Partial<Ride> = {}): Ride => ({ id, date, startTime: '', name: 'Herndon Road Cycling', type: 'Ride', sport: 'ride', seconds: 5400, averagePower: 180, normalizedPower: 195, averageHr: 140, distanceM: 40000, elevationM: 400, ...o } as Ride);

describe('which two rides can be compared', () => {
  it('does not treat two rides as the same because they share a name', () => {
    const a = ride('a', '2026-09-01'), b = ride('b', '2026-11-01', { seconds: 12600, distanceM: 110000, elevationM: 1400 });
    expect(pairKind(a, b, new Map())).toBe('different');
    expect(differences(a, b)).toEqual(expect.arrayContaining(['they differ in length', 'they differ in distance', 'they differ in climbing']));
  });
  it('calls two rides the same workout only when the calendar ties both to one workout', () => {
    const links = workoutLinks([{ activityId: 'a', workoutId: 'ss-4x10' }, { activityId: 'b', workoutId: 'ss-4x10' }, { activityId: 'c', workoutId: 'vo2-5x4' }]);
    const a = ride('a', '2026-09-01', { type: 'VirtualRide', name: 'Morning' }), b = ride('b', '2026-11-01', { type: 'VirtualRide', name: 'Evening', seconds: 9000 }), c = ride('c', '2026-11-05', { type: 'VirtualRide' });
    expect(pairKind(a, b, links)).toBe('same');
    expect(pairKind(a, c, links)).not.toBe('same');
  });
  it('calls rides alike when place, length, effort, distance and climbing all agree', () => {
    expect(pairKind(ride('a', '2026-09-01'), ride('b', '2026-11-01', { seconds: 5700, normalizedPower: 205, distanceM: 42000, elevationM: 430 }), new Map())).toBe('alike');
    expect(pairKind(ride('a', '2026-09-01'), ride('b', '2026-11-01', { type: 'VirtualRide' }), new Map())).toBe('different');
    expect(pairKind(ride('a', '2026-09-01'), ride('b', '2026-11-01', { normalizedPower: 240 }), new Map())).toBe('different');
  });
  it('offers a repeated workout first, then rides alike, then says the last two differ', () => {
    const rides = [ride('a', '2026-09-01', { type: 'VirtualRide' }), ride('x', '2026-09-20'), ride('b', '2026-10-01', { type: 'VirtualRide', seconds: 3000 }), ride('y', '2026-11-20', { seconds: 5500 })];
    expect(firstPair(rides, workoutLinks([{ activityId: 'a', workoutId: 'w' }, { activityId: 'b', workoutId: 'w' }]))).toEqual({ ids: ['a', 'b'], kind: 'same' });
    expect(firstPair(rides, new Map())).toEqual({ ids: ['x', 'y'], kind: 'alike' });
    expect(firstPair([ride('a', '2026-09-01'), ride('b', '2026-10-01', { seconds: 20000 })], new Map())!.kind).toBe('different');
  });
  it('sorts the picker: same workout, then alike, then the rest', () => {
    const a = ride('a', '2026-09-01'), s = sortedFor(a, [a, ride('d', '2026-10-01', { seconds: 20000 }), ride('k', '2026-09-10'), ride('w', '2026-08-01', { seconds: 20000 })], workoutLinks([{ activityId: 'a', workoutId: 'q' }, { activityId: 'w', workoutId: 'q' }]));
    expect(s.map((x) => `${x.ride.id}:${x.kind}`)).toEqual(['w:same', 'k:alike', 'd:different']);
  });
});

import { improvement, improvementWords, nominees, repeatGroups } from './compareRides';

describe('the things done more than once, and a ride\'s comparables (28 Nov 2026)', () => {
  const ride = (id: string, date: string, o: Partial<Ride> = {}): Ride => ({ id, date, name: 'Morning Ride', sport: 'ride', type: 'VirtualRide', seconds: 3600, movingSeconds: 3600, averagePower: 200, normalizedPower: 205, averageHr: 140, ...o } as Ride);
  const rides = [
    ride('a', '2026-09-01'), ride('b', '2026-10-01', { normalizedPower: 214, averageHr: 136 }), ride('c', '2026-11-01', { normalizedPower: 220, averageHr: 135 }),
    ride('x', '2026-09-10', { seconds: 7200, movingSeconds: 7200, type: 'Ride', distanceM: 60000, elevationM: 400, normalizedPower: 170 }),
    ride('y', '2026-10-10', { seconds: 7400, movingSeconds: 7400, type: 'Ride', distanceM: 62000, elevationM: 430, normalizedPower: 176 }),
    ride('z', '2026-10-20', { seconds: 1800, movingSeconds: 1800, type: 'Ride', distanceM: 14000, normalizedPower: 120, averagePower: 118, averageHr: 110 }),
  ];
  const links = new Map([['a', 'lib-ss'], ['b', 'lib-ss'], ['c', 'lib-ss']]);
  it('groups a repeated workout by the calendar, and rides alike by what they were, never by name', () => {
    const g = repeatGroups(rides, links);
    expect(g.map((q) => [q.kind, q.rides.map((r) => r.id).join('')])).toEqual([['workout', 'abc'], ['alike', 'xy']]);
  });
  it('says the change between two attempts in a sentence', () => {
    expect(improvementWords(improvement(rides[0], rides[2]))).toBe('15 W more at 5 beats lower');
    expect(improvementWords(improvement(rides[0], rides[0]))).toBe('the same power at the same heart rate');
  });
  it('puts forward the same workout first, and offers loose matches only when little else exists', () => {
    const n = nominees(rides[2], rides, links);
    expect(n.slice(0, 2).map((q) => [q.ride.id, q.why])).toEqual([['b', 'the same workout'], ['a', 'the same workout']]);
    expect(n[2].loose).toBe(true);
    const far = nominees(rides[5], rides, links);
    expect(far.every((q) => q.loose)).toBe(true);
    expect(far[0].why).toMatch(/differ/);
  });
});
