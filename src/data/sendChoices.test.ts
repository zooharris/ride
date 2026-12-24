import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSetting } from './db';
import { libraryById } from '../library/workouts';
import { defaultWhere, hasTwoVersions, REMEMBERED, sendWords, setRemembered, type PlanDays } from '../library/sendWhere';
import type { PlannedWorkout, Profile, Workout } from '../engine/types';
import playerSrc from '../ui/screens/Player.tsx?raw';
import workoutSrc from '../ui/screens/Workout.tsx?raw';
import todaySrc from '../ui/screens/Today.tsx?raw';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };

/** How a ride goes to the Garmin is chosen when it is sent, and in the player (10 Nov 2026 evening brief). */

const powerOnly = libraryById('lib-over-under')!;   // power only, with an outdoor version
/** The same ride as if it worked both ways: two kinds of target and two versions. */
const overUnder: Workout = { ...powerOnly, id: 'ou-both', bases: ['power', 'hr'] };
// A plan whose Saturdays are outdoor days. 2026-11-14 is a Saturday.
const plan: PlanDays = { id: 'p1', start: '2026-11-09', goalDate: '2027-01-31', availability: { outdoor: [true, false, false, false, false, false, true] } };
/** A ride the rider built, with quick alternating targets, so it has an outdoor version. */
const mine: Workout = { ...powerOnly, id: 'mine-ou', name: 'My over-unders', source: 'mine', tags: undefined };
const me = (basis: 'power' | 'hr') => ({ id: 'me', name: 'T', ftp: 250, lthr: 160, maxHr: 180, restingHr: 50, weightKg: 75, basis, masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 }) as unknown as Profile & { id: 'me' };
const putPlan = () => db.plans.put({ id: 'p1', start: plan.start, goalDate: plan.goalDate, availability: { outdoor: plan.availability.outdoor, hours: [1, 1, 1, 1, 1, 1, 1], equipment: ['bodyweight'] }, goal: { kind: 'general', weeks: 12 } } as never);

/** What a send carries to Intervals.icu, captured. */
function captureSends() {
  const bodies: Array<{ description: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && init.body) bodies.push(JSON.parse(init.body as string));
    return new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
  return bodies;
}

beforeEach(async () => { await db.delete(); await db.open(); setRemembered({}); });
afterEach(() => vi.unstubAllGlobals());

describe('nothing is set on a ride’s page or the calendar', () => {
  it('the ride page has no switches: no Ride by, Show as or Riding it', () => {
    expect(workoutSrc).not.toMatch(/'Ride by'|'Show as'|Riding it|setEntryBasis|setWhere/);
    expect(workoutSrc).toMatch(/<SendButton /);
  });
  it('Today has the same Send button, and no separate outdoor line', () => {
    expect(todaySrc).toMatch(/<SendButton /);
    expect(todaySrc).not.toMatch(/Goes to your Garmin/);
  });
  it('the player opens on the rider’s default, whatever the page or the send', () => {
    const line = playerSrc.split('\n').find((l) => l.includes('useState<Basis>('))!;
    expect(line).toMatch(/profile\.basis/);
    expect(line).not.toMatch(/planned|asked/);
    expect(workoutSrc).not.toMatch(/\?basis=/);
  });
});

describe('the main Send sends what its words say', () => {
  it('an unsent two-way ride goes with the rider’s default targets, and its plan’s version for that day', async () => {
    await db.profile.put(me('hr')); await putPlan();
    const bodies = captureSends();
    const { sendPlanned } = await import('../ui/planService');
    const e1: PlannedWorkout = { id: 'e1', date: '2026-11-14', workoutId: overUnder.id, basis: 'power', status: 'planned', planId: 'p1' };
    await db.planned.put(e1);
    const r = await sendPlanned({ athleteId: 'x', apiKey: 'y' }, e1, overUnder);
    expect(r.sent).toEqual({ basis: 'hr', where: 'outdoor' });
    expect(sendWords(r.sent)).toBe('by heart rate, road version');
    expect(bodies).toHaveLength(1);
    const after = await db.planned.get('e1');
    expect(after).toMatchObject({ status: 'sent', basis: 'hr', sentBasis: 'hr', sentWhere: 'outdoor' });
  });

  it('the arrow’s choice wins: by power, trainer version; and it is where the next such day starts', async () => {
    await db.profile.put(me('hr')); await putPlan();
    const bodies = captureSends();
    const { sendPlanned } = await import('../ui/planService');
    const r = await sendPlanned({ athleteId: 'x', apiKey: 'y' }, { id: 'e2', date: '2026-11-14', workoutId: overUnder.id, basis: 'hr', status: 'planned', planId: 'p1' }, overUnder, undefined, { basis: 'power', where: 'trainer' });
    expect(r.sent).toEqual({ basis: 'power', where: 'trainer' });
    expect(bodies[0].description).toMatch(/102-108%/);
    expect(await getSetting(REMEMBERED, {})).toEqual({ outdoor: 'trainer' });
    expect(defaultWhere({ date: '2026-11-15', planId: 'p1' }, overUnder, [plan])).toBe('trainer');
  });

  it('a one-way ride goes its one way whatever is asked', async () => {
    await db.profile.put(me('hr'));
    captureSends();
    const { sendPlanned } = await import('../ui/planService');
    const r = await sendPlanned({ athleteId: 'x', apiKey: 'y' }, { id: 'e3', date: '2026-11-17', workoutId: powerOnly.id, basis: 'power', status: 'planned' }, powerOnly, undefined, { basis: 'hr' });
    expect(powerOnly.bases).toEqual(['power']);
    expect(r.sent.basis).toBe('power');
  });

  it('a sent ride with no choice goes again as the Garmin has it (a re-send after new numbers)', async () => {
    await db.profile.put(me('power')); await putPlan();
    captureSends();
    const { sendPlanned } = await import('../ui/planService');
    const sent: PlannedWorkout = { id: 'e4', date: '2026-11-14', workoutId: overUnder.id, basis: 'hr', status: 'sent', icuEventId: 7, planId: 'p1', sentBasis: 'hr', sentWhere: 'trainer' };
    await db.planned.put(sent);
    const r = await sendPlanned({ athleteId: 'x', apiKey: 'y' }, sent, overUnder);
    expect(r.sent).toEqual({ basis: 'hr', where: 'trainer' });
  });
});

describe('a workout the rider built goes like any other, and is stored as it was typed', () => {
  it("the road version on a plan's outdoor weekday", () => {
    expect(hasTwoVersions(mine)).toBe(true);
    expect(defaultWhere({ date: '2026-11-14', planId: 'p1' }, mine, [plan])).toBe('outdoor');
    expect(defaultWhere({ date: '2026-11-14', planId: 'p1' }, overUnder, [plan])).toBe('outdoor');
  });
  it('on the road by default there, and in the trainer version when that is chosen', async () => {
    await db.profile.put(me('power')); await putPlan();
    const bodies = captureSends();
    const { sendPlanned } = await import('../ui/planService');
    const entry: PlannedWorkout = { id: 'e5', date: '2026-11-14', workoutId: mine.id, basis: 'power', status: 'planned', planId: 'p1' };
    expect((await sendPlanned({ athleteId: 'x', apiKey: 'y' }, entry, mine)).version).toBe('road');
    expect(bodies[0].description).toMatch(/100-110%/);
    expect((await sendPlanned({ athleteId: 'x', apiKey: 'y' }, entry, mine, undefined, { basis: 'power', where: 'trainer' })).version).toBe('trainer');
    expect(bodies[1].description).toMatch(/102-108%/);
  });
});

describe('the calendar row says how a ride went', () => {
  it('"Sent, by power, road" (13 Nov 2026: the app says sent, never "on your Garmin")', async () => {
    const { sentRowWord } = await import('../ui/SendButton');
    const e: PlannedWorkout = { id: 'e6', date: '2026-11-14', workoutId: overUnder.id, basis: 'power', status: 'sent', sentBasis: 'power', sentWhere: 'outdoor' };
    expect(sentRowWord(e, overUnder, [plan])).toBe('Sent, by power, road');
    expect(sentRowWord({ ...e, sentBasis: 'hr', sentWhere: 'trainer' }, overUnder, [plan])).toBe('Sent, by heart rate, trainer');
    expect(sentRowWord({ ...e, status: 'planned' }, overUnder, [plan])).toBeUndefined();
    expect(sentRowWord(e, { ...overUnder, kind: 'strength' }, [plan])).toBeUndefined();
  });
});

describe('the week’s send, tidied (10 Nov 2026)', () => {
  it('the line under a sent ride’s name is the phone-only kind, not a plain second line', async () => {
    const src = (await import('../ui/screens/Calendar.tsx?raw')).default;
    expect(src).toMatch(/class="t2 row-sent"/);
  });
  it('the sheet lists only rides with a choice; one such ride gets its own choices; none has no arrow, only where it goes', async () => {
    const src = (await import('../ui/SendButton.tsx?raw')).default;
    expect(src).toMatch(/choosers\.map\(/);
    expect(src).toMatch(/Plus \{rest\} other/);
    expect(src).toMatch(/choosers\.length > 0 && <button/);
    expect(src).toMatch(/<SendWhereLine state=\{dest\} date=\{first\} \/>/);
    expect(src).toMatch(/\{only\.w\.name\} by \{BASIS_WORD\[b\]\}/);
  });
});

describe('the Library on a phone (10 Nov 2026)', () => {
  it('rides show as one list of rows on a phone; the filters fold behind one button; no "How hard"', async () => {
    const lib = (await import('../ui/screens/Library.tsx?raw')).default;
    const bar = (await import('../ui/LibraryFilters.tsx?raw')).default;
    expect(lib).not.toMatch(/HEADINGS|ride-head/);
    expect(lib).toMatch(/useNarrow\(520\)/);
    expect(bar).toMatch(/Filters\{active \? ` · \$\{active\}` : ''\}/);
    expect(bar).not.toMatch(/title="How hard"/);
  });
  it('every Library ride has a ride purpose', async () => {
    const { LIBRARY } = await import('../library/workouts');
    const { tagsOf } = await import('../library/tags');
    const all = ['recovery', 'endurance', 'tempo', 'sweetspot', 'threshold', 'vo2', 'anaerobic', 'mixed', 'test'];
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) expect(all, w.id).toContain(tagsOf(w).purpose);
  });
});
