import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { setFamily } from '../engine/metrics';
import { effectivePower, ridePower } from '../engine/ridePower';
import type { Ride } from '../engine/types';
import { encodeFit } from '../player/fit';
import { readFitActivity } from '../player/fitRecording';
import { readFitBreathing } from '../player/fitRead';
import { stopsOf, totals } from '../player/summary';
import type { Recording, Sample } from '../player/types';
import { readActivityFile, NOT_ACTIVITY } from '../import/readers';
import { encodeFitActivity } from './activityFiles';
import { summaryText } from './activity';
import { csv } from './bulk';
import { ANTOGO_APP_ID, EFFECTIVE_FIELDS } from './ownFields';
// Garmin's own reader, for checking the files.
import { Decoder, Stream } from '@garmin/fitsdk';

/** Ride files hold the conventional figures where every app looks, and Antogo's beside them (Build 1, Stage 2). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
afterEach(() => setFamily('conventional'));
type Mesg = Record<string, unknown> & { developerFields?: Record<number, number> };
function garminReads(bytes: Uint8Array): { session: Mesg; laps: Mesg[]; names: string[]; errors: unknown[] } {
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  expect(d.checkIntegrity()).toBe(true);
  const { messages, errors } = d.read({ mergeHeartRates: false }) as unknown as { messages: Record<string, Mesg[] | undefined>; errors: unknown[] };
  return { session: messages.sessionMesgs![0], laps: messages.lapMesgs!, names: (messages.fieldDescriptionMesgs ?? []).map((m: Mesg) => String(Array.isArray(m.fieldName) ? m.fieldName[0] : m.fieldName)), errors };
}
const own = (m: Mesg, first = 0) => { const v = Object.values(m.developerFields ?? {}).map(Number); return { power: v[first], intensity: v[first + 1], load: v[first + 2] }; };

const w = (t: number) => (t % 240 < 60 ? 340 : 120);
function rec(o: Partial<Recording> = {}, breathing = false): Recording {
  const samples: Sample[] = Array.from({ length: 1800 }, (_, t) => ({ t, w: w(t), hr: 140, cad: 90, spd: 30, d: t * 8, ...(breathing ? { ve: 60, br: 25, tv: 2, ie: 0.8 } : {}) }));
  return { id: 'r', status: 'finished', startedAt: '2026-12-20T10:00:00', startMs: Date.UTC(2026, 11, 20, 10), date: '2026-12-20', name: 'x', basis: 'power', ftp: 250, lthr: 160, samples, laps: [{ start: 0, end: 600 }, { start: 600, end: 1800 }], events: [{ t: 0, type: 'start' }], timerSeconds: 1800, distanceM: 1, savedMs: 0, ...o } as Recording;
}
const fileOf = (r: Recording) => { const t = totals(r.samples, r.ftp, r.lthr, undefined, r.basis, stopsOf(r.events)); return { t, bytes: encodeFit(r, t) }; };

describe('the player\'s ride file', () => {
  it('holds the conventional figures in the usual places and Antogo\'s in fields of its own, whichever leads', () => {
    for (const f of ['effective', 'conventional'] as const) {
      setFamily(f);
      const { t, bytes } = fileOf(rec()), g = garminReads(bytes);
      expect(g.errors).toEqual([]);
      expect(g.session).toMatchObject({ normalizedPower: t.np, trainingStressScore: t.tss, thresholdPower: 250 });
      expect(g.session.intensityFactor as number).toBeCloseTo(t.intensity!, 3);
      expect(g.names).toEqual(EFFECTIVE_FIELDS.map((x) => x.name));
      expect(own(g.session).power).toBe(t.effective!.power); expect(own(g.session).load).toBeCloseTo(t.effective!.load, 3); expect(own(g.session).intensity).toBeCloseTo(t.effective!.intensity!, 5);
      expect(t.effective!.load).toBeLessThan(t.tss);
    }
  });
  it('each lap carries its own, the running delay taken in from the ride', () => {
    const r = rec(), { bytes } = fileOf(r), { laps } = garminReads(bytes);
    const parts = ridePower({ time: r.samples.map((s) => s.t), watts: r.samples.map((s) => s.w) }, [{ from: 0, to: 599 }, { from: 600, to: 1799 }]).parts;
    expect(laps.map((l) => own(l).power)).toEqual(parts.map((p) => Math.round(effectivePower(p)!)));
    expect(own(laps[1]).load).toBeCloseTo((1200 * (own(laps[1]).power / 250) ** 2) / 36, 2);
  });
  it('is read back: the figures it states, and the same recording as before', () => {
    const { t, bytes } = fileOf(rec()), { streams, summary } = readFitActivity(bytes);
    expect(summary.effective!.power).toBe(t.effective!.power); expect(summary.effective!.load).toBeCloseTo(t.effective!.load, 3); expect(summary.thresholdPower).toBe(250);
    expect(streams!.watts!.slice(0, 1800)).toEqual(rec().samples.map((s) => s.w)); expect(streams!.intervals).toHaveLength(2);
  });
  it('with breathing in it too, both makers\' fields are read as their own', () => {
    const { t, bytes } = fileOf(rec({ breathing: true }, true)), b = readFitBreathing(bytes);
    expect(b.records).toHaveLength(1800); expect(b.records[5]).toMatchObject({ ve: 60, br: 25 });
    expect(readFitActivity(bytes).summary.effective!.power).toBe(t.effective!.power);
    expect(garminReads(bytes).errors).toEqual([]);
  });
  it('a ride by heart rate keeps its heart-rate load in the usual place, as before; one with no power has no added fields', () => {
    const { t, bytes } = fileOf(rec({ basis: 'hr' }));
    expect(garminReads(bytes).session.trainingStressScore).toBe(t.tss); expect(t.effective!.load).toBe(t.tss);
    const none = rec(); none.samples = none.samples.map(({ w: _w, ...s }) => s);
    const g = garminReads(fileOf(none).bytes);
    expect(g.names).toEqual([]); expect(readFitActivity(fileOf(none).bytes).summary.effective).toBeUndefined();
  });
  it('another maker\'s added fields are never taken for Antogo\'s', () => {
    const { bytes } = fileOf(rec()), id = ANTOGO_APP_ID.match(/../g)!.map((h) => parseInt(h, 16));
    const at = bytes.findIndex((_, i) => id.every((x, k) => bytes[i + k] === x));
    expect(at).toBeGreaterThan(0);
    const other = bytes.slice(); other[at] ^= 0xff;
    expect(readFitActivity(other).summary.effective).toBeUndefined();
  });
});

const ride = (o: Partial<Ride> = {}): Ride => ({ id: 'a', date: '2026-12-20', startTime: '2026-12-20T08:00:00', name: 'Hills', type: 'Ride', sport: 'ride', seconds: 3600, elapsedSeconds: 3600, averagePower: 170, normalizedPower: 220, intensityFactor: 0.88, tss: 77, effectivePower: 190, effectiveIntensity: 0.76, effectiveLoad: 58, effectiveFrom: 'recording', ftpAtRide: 250, tssBasis: 'power', ...o });
const streams = { time: Array.from({ length: 300 }, (_, i) => i), watts: Array.from({ length: 300 }, (_, i) => w(i)) };

describe('a file rebuilt from a recording, the summary and the list', () => {
  it('the usual places are conventional, Intensity among them, and Antogo\'s are its own', async () => {
    setFamily('effective');
    const bytes = encodeFitActivity(ride(), streams), g = garminReads(bytes);
    expect(g.errors).toEqual([]);
    expect(g.session).toMatchObject({ normalizedPower: 220, trainingStressScore: 77, intensityFactor: 0.88, thresholdPower: 250 });
    expect(own(g.session)).toMatchObject({ power: 190, load: 58 }); expect(own(g.laps[0]).power).toBe(190);
    const p = await readActivityFile('x.fit', bytes);
    expect(p && p !== NOT_ACTIVITY && p.effective!.load).toBe(58);
  });
  it('an activity left out of training load carries what it would have counted; one with one load has it in the usual place alone', () => {
    const left = garminReads(encodeFitActivity(ride({ tss: 0, uncountedTss: 77, effectiveLoad: 0, uncountedEffective: 58 }), streams)).session;
    expect(left.trainingStressScore).toBe(77); expect(own(left).load).toBe(58);
    const walk = garminReads(encodeFitActivity(ride({ sport: 'walk', type: 'Walk', tss: 20, normalizedPower: undefined, averagePower: undefined, intensityFactor: undefined, effectivePower: undefined, effectiveIntensity: undefined, effectiveLoad: undefined }), { time: streams.time, heartrate: streams.time.map(() => 100) }));
    expect(walk.session.trainingStressScore).toBe(20); expect(walk.names).toEqual([]);
  });
  it('the summary and the spreadsheet name both families', () => {
    const t = summaryText(ride(), { source: 'Garmin' } as never);
    for (const line of ['Effective Power: 190 W', 'Effective Intensity: 0.76', 'Effective Load: 58', 'Weighted power: 220 W', 'Intensity: 0.88', 'Training load: 77']) expect(t).toContain(line);
    const rows = csv([{ date: 'd', name: 'n', kind: 'Ride', length: '1:00:00', figures: { load: 77, power: 220, intensity: 0.88, effectiveLoad: 58, effectivePower: 190, effectiveIntensity: 0.76 }, from: 'Garmin', file: 'x.fit', how: 'original' }]).split('\r\n');
    expect(rows[0]).toBe('Date,Name,Kind,Length,Training load,Weighted power (W),Intensity,Effective Load,Effective Power (W),Effective Intensity,Came from,File,How the file was made');
    expect(rows[1]).toBe('d,n,Ride,1:00:00,77,220,0.88,58,190,0.76,Garmin,x.fit,original');
  });
});
