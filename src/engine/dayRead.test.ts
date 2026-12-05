import { describe, expect, it } from 'vitest';
import { DAY_READ, dayReadOf, phaseOn, withRead, type DayReadInput } from './dayRead';
import { generateSession } from './generate';

const D = '2026-12-05';
const ride = (date: string, minutes: number, intensityFactor?: number) => ({ date, seconds: minutes * 60, ...(intensityFactor != null ? { intensityFactor } : {}) });
const base = (o: Partial<DayReadInput> = {}): DayReadInput => ({
  date: D, at: '2026-12-05T08:00:00.000Z', stance: 'as planned', band: 'go', reasons: ['this morning\'s numbers are within your normal'],
  inPlan: false, plannedRideToday: false, rodeToday: false, qualityTomorrow: false,
  recentRides: [ride('2026-12-01', 60, 0.7), ride('2026-12-02', 90, 0.65), ride('2026-12-03', 75, 0.7)], ...o,
});

describe('the day\'s read', () => {
  it('an unplanned day gets a session the bike computer can build with the generator', () => {
    const r = dayReadOf(base());
    expect(r.session).not.toBeNull();
    expect(r.session!.minutes).toBe(75);
    expect(r.reasons).toEqual(['This morning\'s numbers are within your normal.']);
    const w = generateSession({ type: r.session!.type, minutes: r.session!.minutes, progression: r.session!.progression, outdoor: true, reason: r.session!.reason });
    expect(w.blocks.length).toBeGreaterThan(0);
  });

  it('a planned day gets no session but keeps its stance, reasons and phase', () => {
    const r = dayReadOf(base({ plannedRideToday: true, stance: 'lighter', phase: 'build', progression: 0.5, inPlan: true }));
    expect(r.session).toBeNull();
    expect(r.stance).toBe('lighter');
    expect(r.phase).toBe('build');
    expect(r.reasons.length).toBe(1);
  });

  it('a rest day gets a stance and no session', () => {
    const r = dayReadOf(base({ stance: 'rest', band: 'rest', reasons: ['this morning\'s HRV is worse than your normal'] }));
    expect(r.session).toBeNull();
    expect(r.stance).toBe('rest');
    expect(r.reasons[0]).toBe('This morning\'s HRV is worse than your normal.');
  });

  it('an easy day suggests a short recovery spin; a lighter day shorter endurance', () => {
    expect(dayReadOf(base({ stance: 'easy' })).session).toMatchObject({ type: 'recovery', minutes: 45 });
    expect(dayReadOf(base({ stance: 'lighter' })).session).toMatchObject({ type: 'endurance', minutes: 56 });
  });

  it('a day already ridden gets no session', () => {
    expect(dayReadOf(base({ rodeToday: true })).session).toBeNull();
  });

  it('a free day inside a plan stays steady, and shorter before a hard day', () => {
    expect(dayReadOf(base({ inPlan: true })).session).toMatchObject({ type: 'endurance', minutes: 75 });
    expect(dayReadOf(base({ inPlan: true, qualityTomorrow: true })).session).toMatchObject({ type: 'endurance', minutes: 56 });
  });

  it('with no plan, a quality ride only after days without a hard one', () => {
    expect(dayReadOf(base()).session!.type).toBe('sweetspot');
    expect(dayReadOf(base({ recentRides: [ride('2026-12-04', 60, 0.9)] })).session!.type).toBe('endurance');
  });

  it('the plan\'s hours for the day cap the length; no history gives a steady hour', () => {
    expect(dayReadOf(base({ inPlan: true, hoursToday: 0.5 })).session!.minutes).toBe(30);
    expect(dayReadOf(base({ recentRides: [] })).session).toMatchObject({ type: 'endurance', minutes: DAY_READ.defaultMinutes });
  });
});

describe('the kept list', () => {
  const read = (date: string, stance: 'as planned' | 'rest' = 'as planned', at = `${date}T08:00:00.000Z`) => dayReadOf(base({ date, stance, at }));

  it('is unchanged when the read is unchanged, even though it was worked out again later', () => {
    const first = withRead([], read(D), D);
    expect(first.changed).toBe(true);
    const again = withRead(first.list, read(D, 'as planned', '2026-12-05T11:00:00.000Z'), D);
    expect(again.changed).toBe(false);
    expect(again.list[0].at).toBe('2026-12-05T08:00:00.000Z');
  });

  it('takes a changed read, with its new time', () => {
    const first = withRead([], read(D), D);
    const next = withRead(first.list, read(D, 'rest', '2026-12-05T11:00:00.000Z'), D);
    expect(next.changed).toBe(true);
    expect(next.list.map((r) => [r.stance, r.at])).toEqual([['rest', '2026-12-05T11:00:00.000Z']]);
  });

  it('keeps the last seven days only', () => {
    let list = [] as ReturnType<typeof read>[];
    for (let i = 0; i < 12; i++) { const d = `2026-11-${String(24 + i).padStart(2, '0')}`; if (i >= 7) break; list = withRead(list, read(d), d).list; }
    for (let i = 1; i <= 5; i++) { const d = `2026-12-0${i}`; list = withRead(list, read(d), d).list; }
    expect(list.length).toBe(7);
    expect(list[0].date).toBe('2026-11-29');
    expect(list[6].date).toBe('2026-12-05');
  });
});

describe('the plan\'s phase', () => {
  const weeks = [{ start: '2026-11-02', phase: 'base' }, { start: '2026-11-09', phase: 'base' }, { start: '2026-11-16', phase: 'base' }, { start: '2026-11-23', phase: 'recovery' }, { start: '2026-11-30', phase: 'build' }];
  it('is named, with where in its run of weeks the day falls', () => {
    expect(phaseOn(weeks, '2026-11-10')).toEqual({ phase: 'base', progression: 0.5 });
    expect(phaseOn(weeks, '2026-11-18')).toEqual({ phase: 'base', progression: 1 });
    expect(phaseOn(weeks, '2026-12-05')).toEqual({ phase: 'build', progression: DAY_READ.progression });
    expect(phaseOn(weeks, '2027-01-05')).toEqual({});
  });
});
