import { describe, expect, it } from 'vitest';
import { Recorder, normPower, powerSums, summarise, toRecord } from './recorder';
import { readAgain } from './figures';
import { encodeFit } from '../export/fit';
import { FILE_ID, FitWriter, UINT16, UINT32, UINT8, fitTime, type MesgDef } from '../export/fitWriter';
import { readRideFile, timerStops } from '../files/rideFile';
import { readFit } from '../files/fitRead';
import { averagePower, effectivePower, joinPower, ridePower, weightedPower } from '../cycling/engine/ridePower';

/** Cockpit's live figures against its own ride file, for the four rides of the survey of 21 Dec 2026. A made-up rider. */
const cfg = { ftp: 250, maxHr: 180, weightKg: 75, autoPause: true };
const T0 = 1_700_000_000_000;
type Kind = 'auto' | 'manual';
function rideOf(kind: Kind, stopS: number, secs = 3600, laps: number[] = []): Recorder {
  const r = new Recorder(cfg);
  let t = T0;
  r.start(t);
  for (let i = 0; i < secs; i++) {
    t += 1000;
    const still = i % 600 >= 600 - stopS;
    if (kind === 'manual') { if (stopS && i % 600 === 600 - stopS) r.pause(t); if (i > 0 && i % 600 === 0 && r.state === 'paused') r.resume(t); }
    if (laps.includes(i)) r.markLap(t);
    r.reading(t, { power: still ? 0 : i % 120 < 60 ? 300 : 150, cad: still ? 0 : 90, wheelSpd: still ? 0 : 9 });
  }
  if (r.state === 'paused') r.resume(t);
  r.stop(t + 1000);
  return r;
}
const cases: Array<[string, Kind, number]> = [['no stops', 'auto', 0], ['a 60-second stop every 10 minutes, auto-pause', 'auto', 60], ['Pause for 40 seconds every 10 minutes', 'manual', 40], ['Pause for 90 seconds every 10 minutes', 'manual', 90]];
/** The file read the plain way: its records and its timer's stops through the shared calculation, as Antogo does. */
function fromFile(bytes: Uint8Array) {
  const msgs = readFit(bytes), recs = msgs.filter((m) => m.global === 20), t0 = recs[0].fields[253] as number;
  return ridePower({ time: recs.map((m) => (m.fields[253] as number) - t0), watts: recs.map((m) => m.fields[7] as number | undefined), stops: msgs.some((m) => m.global === 21) ? timerStops(msgs).map(([a, b]) => [a - t0, b - t0]) : undefined }).ride;
}

describe('the ride file says what the ride said', () => {
  for (const [name, kind, stopS] of cases) it(name, () => {
    const r = rideOf(kind, stopS), s = summarise(r), bytes = encodeFit(toRecord(r)), f = fromFile(bytes);
    expect(f.n).toBe(r.ride.pwN);
    expect(averagePower(f)).toBeCloseTo(s.pAvg!, 6);
    expect(weightedPower(f)).toBeCloseTo(s.np!, 6);
    expect(effectivePower(f)).toBeCloseTo(effectivePower(powerSums(r.ride))!, 6);
    // Brought back into Cockpit, it is the same ride (the file's first second has no reading yet, and counts as riding).
    const back = readRideFile(bytes, cfg).summary;
    expect(back.np).toBeCloseTo(s.np!, 6);
    expect(back.pAvg).toBeCloseTo(s.pAvg!, 6);
    expect(Math.abs(back.movSecs - s.movSecs)).toBeLessThanOrEqual(1);
  });
  it('a ride that begins and ends standing still leaves both out', () => {
    const r = new Recorder(cfg);
    let t = T0; r.start(t);
    for (let i = 0; i < 400; i++) { t += 1000; const still = i < 50 || i >= 350; r.reading(t, { power: still ? 0 : 200, cad: still ? 0 : 90 }); }
    r.stop(t + 1000);
    const s = summarise(r), f = fromFile(encodeFit(toRecord(r)));
    expect(s.pAvg).toBe(200);
    expect(f.n).toBe(r.ride.pwN);
    expect(averagePower(f)).toBe(200);
  });
  it('a ride with no stops has only its start and its end, as before', () => {
    const events = readFit(encodeFit(toRecord(rideOf('auto', 0, 300)))).filter((m) => m.global === 21).map((m) => m.fields[1]);
    expect(events).toEqual([0, 4]);
  });
  it('a gap in another device\'s file: up to 5 seconds is bridged, six to ten holds no power over it though the ride goes on', () => {
    const REC: MesgDef = { global: 20, local: 3, fields: [{ num: 253, type: UINT32 }, { num: 4, type: UINT8 }, { num: 6, type: UINT16 }, { num: 7, type: UINT16 }] };
    const file = (gap: number) => {
      const f = new FitWriter();
      f.write(FILE_ID, { 0: 4, 1: 1, 2: 0, 3: 1, 4: fitTime(T0), 8: 'Made up' });
      for (let i = 0; i < 600; i++) f.write(REC, { 253: fitTime(T0 + (i < 300 ? i : i - 1 + gap) * 1000), 4: 90, 6: 9000, 7: i % 120 < 60 ? 300 : 150 });
      return f.finish();
    };
    for (const gap of [1, 5, 6, 8, 10, 11]) {
      const bytes = file(gap), plain = fromFile(bytes), back = readRideFile(bytes, cfg);
      expect(plain.n, `gap ${gap}`).toBe(gap <= 5 ? 599 + gap : 600);
      expect(back.summary.pAvg, `gap ${gap}`).toBeCloseTo(averagePower(plain)!, 6);
      expect(back.summary.np, `gap ${gap}`).toBeCloseTo(weightedPower(plain)!, 6);
    }
  });
});

describe('a device that writes a record only now and then', () => {
  const REC: MesgDef = { global: 20, local: 3, fields: [{ num: 253, type: UINT32 }, { num: 4, type: UINT8 }, { num: 6, type: UINT16 }, { num: 7, type: UINT16 }] };
  const EVENT: MesgDef = { global: 21, local: 4, fields: [{ num: 253, type: UINT32 }, { num: 0, type: UINT8 }, { num: 1, type: UINT8 }] };
  const file = (step: number, timer: boolean) => {
    const f = new FitWriter();
    f.write(FILE_ID, { 0: 4, 1: 1, 2: 0, 3: 1, 4: fitTime(T0), 8: 'Made up' });
    if (timer) f.write(EVENT, { 253: fitTime(T0), 0: 0, 1: 0 });
    for (let t = 0; t <= 3600; t += step) f.write(REC, { 253: fitTime(T0 + t * 1000), 4: 90, 6: 9000, 7: t % 120 < 60 ? 300 : 150 });
    if (timer) f.write(EVENT, { 253: fitTime(T0 + 3600_000), 0: 0, 1: 4 });
    return f.finish();
  };
  it('with its timer in the file, the last power is held between records, and Cockpit gives what the shared calculation gives', () => {
    for (const step of [2, 5, 8, 20]) {
      const bytes = file(step, true), msgs = readFit(bytes), recs = msgs.filter((m) => m.global === 20), t0 = recs[0].fields[253] as number;
      const plain = ridePower({ time: recs.map((m) => (m.fields[253] as number) - t0), watts: recs.map((m) => m.fields[7] as number), stops: [] }).ride, back = readRideFile(bytes, cfg).summary;
      expect(plain.n, `every ${step}`).toBe(3601);
      expect(back.np!, `every ${step}`).toBeCloseTo(weightedPower(plain)!, 0);
      expect(back.pAvg!, `every ${step}`).toBeCloseTo(averagePower(plain)!, 0);
      if (step === 8) expect(Math.round(back.np!)).toBe(251);
    }
  });
});

describe('laps in the recorder', () => {
  it('joined again they are the ride, in both families, and a lap undone is as if never marked', () => {
    const r = rideOf('auto', 60, 3600, [500, 515, 1900]), plain = rideOf('auto', 60);
    const all = r.laps.map(powerSums).reduce((a, b) => ({ n: a.n + b.n, sum: a.sum + b.sum, qN: a.qN + b.qN, q4: a.q4 + b.q4, e2: a.e2 + b.e2 }));
    expect(weightedPower(all)).toBeCloseTo(normPower(plain.ride)!, 6);
    expect(effectivePower(all)).toBeCloseTo(effectivePower(powerSums(plain.ride))!, 6);
    const u = new Recorder(cfg);
    u.start(T0);
    for (let i = 1; i <= 200; i++) { if (i === 120) u.markLap(T0 + i * 1000); u.reading(T0 + i * 1000, { power: 100 + i, cad: 90 }); }
    u.advanceTo(T0 + 201_000); u.undoLap(T0 + 201_000);
    expect(effectivePower(powerSums(u.lap))).toBeCloseTo(effectivePower(powerSums(u.ride))!, 9);
    expect(normPower(u.lap)).toBeCloseTo(normPower(u.ride)!, 9);
  });
  it('Effective figures are kept with the ride and each lap', () => {
    const rec = toRecord(rideOf('auto', 0, 1200, [600]));
    expect(rec.laps.every((l) => l.pw2! > 0)).toBe(true);
    expect(rec.summary.ep).toBeCloseTo(effectivePower(rec.laps.map(powerSums).reduce(joinPower))!, 9);
  });
});

describe('where Effective Power\'s delay starts (23 Dec 2026)', () => {
  const ride = (watts: (i: number) => number, secs: number, laps: number[] = [], undo?: number): Recorder => {
    const r = new Recorder(cfg);
    r.start(T0);
    for (let i = 1; i <= secs; i++) { if (laps.includes(i)) r.markLap(T0 + i * 1000); if (i === undo) r.undoLap(T0 + i * 1000); r.reading(T0 + i * 1000, { power: watts(i), cad: 90 }); }
    r.advanceTo(T0 + secs * 1000 + 999);
    return r;
  };
  const ups = (i: number) => (i < 4 ? 600 : i % 90 < 30 ? 320 : 140);
  it('a hard push-off no longer lifts the whole ride: a steady hour at 180 W is 180 W', () => {
    const r = ride((i) => (i === 1 ? 500 : 180), 3600);
    expect(Math.round(summarise(r).ep!)).toBe(180);   // 188 with the delay begun at the first reading
  });
  it('for the first 30 seconds the ride and the lap show the plain average, then Effective Power, with no jump', () => {
    const r = new Recorder(cfg);
    r.start(T0);
    let before = 0;
    for (let i = 1; i <= 40; i++) {
      if (i === 10) r.markLap(T0 + i * 1000 - 1);
      r.reading(T0 + i * 1000 - 1, { power: ups(i), cad: 90 });
      const l = r.live(T0 + i * 1000);
      if (!r.ride.pwN) continue;
      if (r.ride.pwN < 30) { expect(l.ep!).toBeCloseTo(l.pAvg!, 9); if (r.lap.pwN) expect(l.lapEp!).toBeCloseTo(l.lapP!, 9); before = l.ep!; }
      else if (r.ride.pwN === 30) expect(Math.abs(l.ep! - before)).toBeLessThan(12);
    }
  });
  it('a lap pressed, or undone, in the first 30 seconds: each lap is what the shared calculation gives it, live and read again', () => {
    for (const [laps, undo] of [[[12], undefined], [[8, 21], undefined], [[12, 20], 25]] as Array<[number[], number | undefined]>) {
      const r = ride(ups, 600, laps, undo), rec = toRecord(r);
      let at = 0;
      const parts = rec.laps.map((l) => { const from = at; at += l.secs; return { from, to: at - 1 }; });
      const plain = ridePower({ time: rec.samples.pw.map((_, i) => i), watts: rec.samples.pw }, parts), again = readAgain(rec.samples, rec.laps);
      rec.laps.forEach((l, i) => { expect(effectivePower(powerSums(l))).toBeCloseTo(effectivePower(plain.parts[i])!, 6); expect(again.laps[i].e2).toBeCloseTo(l.pw2!, 4); });
      expect(rec.summary.ep).toBeCloseTo(effectivePower(plain.ride)!, 6); expect(again.ride.e2).toBeCloseTo(r.ride.pw2!, 4);
    }
  });
  it('a ride of under 30 seconds is its average, and so is each of its laps', () => {
    const r = ride(ups, 20, [8]); r.stop(T0 + 20_999);
    const rec = toRecord(r);
    expect(rec.summary.ep).toBeCloseTo(rec.summary.pAvg!, 9);
    for (const l of rec.laps) expect(effectivePower(powerSums(l))).toBeCloseTo(averagePower(powerSums(l))!, 9);
  });
});

describe('while riding', () => {
  it('shows no weighted power until 30 seconds are ridden, as before; a ride that short is given its average at the end', () => {
    const r = new Recorder(cfg);
    r.start(T0);
    for (let i = 1; i <= 20; i++) r.reading(T0 + i * 1000, { power: 200, cad: 90 });
    expect(r.live(T0 + 20_000).np).toBeUndefined();
    expect(r.live(T0 + 20_000).load).toBeUndefined();
    r.stop(T0 + 21_000);
    expect(summarise(r).np).toBe(200);
  });
});
