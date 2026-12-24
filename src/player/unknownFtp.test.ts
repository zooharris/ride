import { describe, expect, it } from 'vitest';
import { buildTimeline, ergWatts, laidOut, rampRef, targetBand } from './timeline';
import { flattenSteps } from '../engine/workout';
import { LIBRARY } from '../library/workouts';
import { onlyKnown } from '../engine/known';
import { DEFAULT_PROFILE } from '../data/db';
import { encodeFit } from './fit';
import { readActivityFile, NOT_ACTIVITY } from '../import/readers';
import { totals } from './summary';
import type { Recording } from './types';

const ramp = LIBRARY.find((w) => w.test === 'ramp')!;
/** The profile as it is stored for a rider who does not know their FTP: with the stand-in. */
const casey = { ...DEFAULT_PROFILE, ftp: 185, lthr: 162, maxHr: 180, unsure: { ftp: {}, lthr: {}, maxHr: {} } };

describe('a ramp test ridden with no FTP has one set of watts (24 Dec 2026)', () => {
  const rider = onlyKnown(casey), ref = rampRef(0);
  const tl = buildTimeline(ramp, rider, { rampStep: 20 });
  it('warm-up 60 W, then 100, 120, 140: before the ride, on the screen and at the trainer', () => {
    const page = flattenSteps(laidOut(ramp, rider.ftp, 20).blocks).slice(0, 5).map((s) => Math.round(s.intensity * ref));
    const screen = tl.slice(0, 5).map((s) => targetBand(s, 'power', { ...rider, ftp: ref }).mid);
    const trainer = tl.slice(0, 5).map((s) => ergWatts(s, ref));
    expect(page).toEqual([60, 100, 120, 140, 160]);
    expect(screen).toEqual(page);
    expect(trainer).toEqual(page);
  });
  it('does not depend on the stand-in kept in storage', () => {
    const other = buildTimeline(ramp, onlyKnown({ ...casey, ftp: 240 }), { rampStep: 20 });
    expect(other.map((s) => s.low)).toEqual(tl.map((s) => s.low));
  });
  it('and its file carries no FTP', async () => {
    const samples = Array.from({ length: 400 }, (_, t) => ({ t, p: t, w: 150 }));
    const rec = { id: 'x', name: 'Ramp', status: 'finished', startedAt: '2026-12-24T09:00:00', startMs: Date.parse('2026-12-24T09:00:00Z'), date: '2026-12-24', basis: 'power', ftp: 0, lthr: 0, samples, laps: [], events: [], timerSeconds: 400, distanceM: 0, savedMs: 0 } as unknown as Recording;
    const parsed = await readActivityFile('x.fit', encodeFit(rec, totals(samples as never, 0, 0)));
    expect(parsed && parsed !== NOT_ACTIVITY ? parsed.ftp : 'unread').toBeUndefined();
  });
});
