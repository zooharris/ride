import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultWhere, fileWhere, hasTwoVersions, remembering, riddenWhere, rideOn, setPlanDays, setRemembered, versionFor, whereFor, type PlanDays } from './sendWhere';
import { libraryById } from './workouts';
import { sendWorkout } from '../sync/intervals';
import { flattenStepsWithSets } from '../engine/workout';
import type { PlannedWorkout, Workout } from '../engine/types';

/** Outdoors or on a trainer, chosen when a ride goes to the Garmin (10 Nov 2026 brief, Part B). */

const overUnder = libraryById('lib-over-under')!;
const sweetSpot = libraryById('lib-ss-3x15')!;
// A plan whose Saturdays and Sundays are outdoor days. 2026-11-14 is a Saturday, 2026-11-17 a Tuesday.
const plan: PlanDays = { id: 'p1', start: '2026-11-09', goalDate: '2027-01-31', availability: { outdoor: [true, false, false, false, false, false, true] } };
const entry = (date: string, extra: Partial<PlannedWorkout> = {}): PlannedWorkout => ({ id: date, date, workoutId: overUnder.id, basis: 'power', status: 'planned', planId: 'p1', ...extra });

/** The steps a send actually carries, captured from the request to Intervals.icu. */
async function sent(w: Workout, where: 'outdoor' | 'trainer'): Promise<string> {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  await sendWorkout({ athleteId: 'x', apiKey: 'y' }, w, '2026-11-14', 'power', undefined, where);
  const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  return body.description as string;
}
afterEach(() => vi.unstubAllGlobals());

describe('which version goes to the Garmin', () => {
  it('on the trainer: the ride\'s own ranges', async () => {
    expect(hasTwoVersions(overUnder)).toBe(true);
    const text = await sent(overUnder, 'trainer');
    expect(text).toMatch(/101-107%/);   // the over, about 104%
    expect(text).toMatch(/90-96%/);     // and the under, a little over 92%
  });

  it('on the road: the wider ranges, and never one number', async () => {
    const text = await sent(overUnder, 'outdoor');
    expect(text).toMatch(/99-109%/);
    expect(text).toMatch(/88-98%/);
    for (const where of ['outdoor', 'trainer'] as const) for (const line of (await sent(sweetSpot, where)).split('\n').filter((l) => l.startsWith('- '))) expect(line).toMatch(/\d+-\d+%/);
  });

  it('every ride has a road version; there, steps too alike are one', () => {
    expect(hasTwoVersions(sweetSpot)).toBe(true);
    const long = flattenStepsWithSets(versionFor(libraryById('lib-vo2-4x5')!, 'outdoor').blocks).map((x) => x.step).filter((s) => s.label === 'VO2max');
    expect(long.map((s) => s.seconds)).toEqual([300, 300, 300, 300]);   // each fast start is part of its effort there
  });

  it('for a light rider the shares sent are the watts shown, at least 15 or 20 wide', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await sendWorkout({ athleteId: 'x', apiKey: 'y' }, sweetSpot, '2026-11-14', 'power', { ftp: 150, lthr: 160, maxHr: 180 }, 'outdoor');
    const text = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).description as string;
    const range = text.match(/Sweet spot, settle 9m (\d+)-(\d+)%/)!;
    expect((Number(range[2]) - Number(range[1])) * 1.5).toBeGreaterThanOrEqual(20);
  });
});

describe('where, when the rider hasn’t chosen', () => {
  afterEach(() => setRemembered({}));
  it("the plan's outdoor weekday gives the road; a weekday it doesn't mark gives the trainer", () => {
    expect(defaultWhere(entry('2026-11-14'), overUnder, [plan])).toBe('outdoor');
    expect(defaultWhere(entry('2026-11-17'), overUnder, [plan])).toBe('trainer');
  });
  it('a hand-added entry inside a plan’s dates follows that plan too', () => {
    expect(defaultWhere(entry('2026-11-17', { planId: undefined }), overUnder, [plan])).toBe('trainer');
  });
  it('with no plan, a send starts on the road; a ride best indoors starts on the trainer', () => {
    expect(defaultWhere(entry('2026-11-17', { planId: undefined }), overUnder, [])).toBe('outdoor');
    expect(defaultWhere(entry('2026-11-17', { planId: undefined }), { setting: 'indoor', source: 'library' }, [])).toBe('trainer');
    expect(defaultWhere(entry('2026-11-17', { planId: undefined }), libraryById('lib-vo2-30-30')!, [])).toBe('trainer');
  });
  it('what the rider chose is where the next one starts, kept apart for each kind of day and for trainer files', () => {
    setRemembered(remembering(entry('2026-11-17'), [plan], 'outdoor'));
    expect(defaultWhere(entry('2026-11-17'), overUnder, [plan])).toBe('outdoor');
    expect(defaultWhere(entry('2026-11-14'), overUnder, [plan])).toBe('outdoor');
    expect(fileWhere()).toBe('trainer');
    setRemembered({ any: 'trainer', file: 'outdoor' });
    expect(defaultWhere(undefined, overUnder, [])).toBe('trainer');
    expect(fileWhere()).toBe('outdoor');
  });
  it('a day shows the version it is ridden in: as sent, else as the plan says, else the trainer\'s', () => {
    expect(whereFor(entry('2026-11-14'), overUnder, [plan])).toBe('outdoor');
    expect(whereFor(entry('2026-11-17', { planId: undefined }), overUnder, [])).toBe('trainer');
    setPlanDays([plan]);
    expect(rideOn(entry('2026-11-14'), sweetSpot, 250).shown).toEqual({ where: 'outdoor', ftp: 250 });
    expect(rideOn(entry('2026-11-17'), sweetSpot, 250).shown).toEqual({ where: 'trainer', ftp: 250 });
    setPlanDays([]);
  });
  it('a finished ride is judged against the version it was ridden in', () => {
    expect(riddenWhere({ type: 'Ride', distanceM: 40000 })).toBe('outdoor');
    expect(riddenWhere({ type: 'VirtualRide', distanceM: 40000 })).toBe('trainer');
    expect(riddenWhere({ type: 'Ride', distanceM: 40000 }, { sentWhere: 'trainer' })).toBe('trainer');
    expect(riddenWhere({ type: 'Ride', distanceM: 40000 }, { sentWhere: 'outdoor' }, true)).toBe('trainer');
  });
  it("the rider's choice wins over the plan", () => {
    expect(whereFor(entry('2026-11-14', { where: 'trainer' }), overUnder, [plan])).toBe('trainer');
    expect(whereFor(entry('2026-11-17', { where: 'outdoor' }), overUnder, [plan])).toBe('outdoor');
  });
});

describe('every send goes through the entry’s choice', () => {
  it('the Calendar’s bulk send and the other screens call sendPlanned, never the sender directly', async () => {
    const sources = import.meta.glob('../ui/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    for (const [file, src] of Object.entries(sources)) expect(src, file).not.toMatch(/\bsendWorkout\(/);
  });
});
