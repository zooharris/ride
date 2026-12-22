import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { powerTss } from '../engine/load';
import { ownNumbers } from '../engine/ownNumbers';
import { effectivePower, ridePower } from '../engine/ridePower';
import { HR_ZONES, POWER_ZONES } from '../engine/zones';
import { trimRecording } from '../engine/corrections';
import { readFitActivity } from '../player/fitRecording';
import { stopsOf, totals } from '../player/summary';
import { encodeFit } from '../player/fit';
import type { Recording, Sample } from '../player/types';
import { readActivityFile, type ParsedActivity } from './readers';

/**
 * Both apps give the same figures for the same ride (Build 1, Stage 0). The files are Cockpit's own, of four made-up
 * one-hour rides, and cockpit.json holds what Cockpit shows for each (its scripts/stopFixtures.ts writes them).
 */
const dir = new URL('./fixtures/cockpit-stops/', import.meta.url);
const said = JSON.parse(readFileSync(new URL('cockpit.json', dir), 'utf8')) as Record<string, { moving: number; average: number; weighted: number; load: number; effective: number }>;
const ctx = { sport: 'ride' as const, ftp: 250, lthr: 165, powerZones: POWER_ZONES, hrZones: HR_ZONES, has: {} };

describe('a Cockpit ride with stops', () => {
  for (const [name, c] of Object.entries(said)) it(name, async () => {
    const p = (await readActivityFile('x.fit', new Uint8Array(readFileSync(new URL(`${name}.fit.gz`, dir))))) as ParsedActivity;
    const o = ownNumbers(p.streams!, ctx);
    expect(p.movingS).toBe(c.moving);
    expect(o.averagePower).toBe(Math.round(c.average));
    expect(o.normalizedPower).toBe(Math.round(c.weighted));
    expect(o.intensityFactor).toBe(Math.round((c.weighted / 250) * 100) / 100);
    expect(powerTss(p.movingS!, o.normalizedPower!, 250)).toBe(Math.round(c.load));
    expect(effectivePower(ridePower({ time: p.streams!.time, watts: p.streams!.watts!, stops: p.streams!.pauses }).ride)).toBeCloseTo(c.effective, 6);
    expect(o.powerCoverage).toBe(1);
  });
  it('kept only in part, a stop the part begins inside is still left out', () => {
    const { streams } = readFitActivity(new Uint8Array(gunzipSync(readFileSync(new URL('auto60.fit.gz', dir)))));
    const [a, b] = streams!.pauses![0];
    const part = trimRecording(streams!, a + 10, a + 900);
    const first = ridePower({ time: part.time, watts: part.watts!, stops: part.pauses }).seconds.findIndex((x) => x != null);
    expect(first).toBe(b - (a + 10));
  });
});

describe('Antogo\'s player and its own ride file', () => {
  it('give the same figures through a pause and missing seconds', () => {
    const samples: Sample[] = [];
    for (let t = 1; t <= 1500; t++) if (!(t > 600 && t < 604) && !(t > 900 && t < 1000) && !(t > 1200 && t < 1204)) samples.push({ t, w: t % 120 < 60 ? 300 : 150, cad: 90, spd: 30, d: t * 8 });
    // The short hole at 601 is a pause; the one at 1201 is not.
    const events = [{ t: 0, type: 'start' as const }, { t: 600, type: 'pause' as const }, { t: 604, type: 'resume' as const }, { t: 900, type: 'pause' as const }, { t: 1000, type: 'resume' as const }];
    const rec = { id: 'r', status: 'finished', startMs: 1_700_000_000_000, samples, events, laps: [{ start: 1, end: 1501 }], ftp: 250, lthr: 165, basis: 'power' } as unknown as Recording;
    const t = totals(samples, 250, 165, undefined, 'power', stopsOf(events));
    const { streams } = readFitActivity(encodeFit(rec, t)), o = ownNumbers(streams!, ctx);
    expect(ridePower({ time: streams!.time, watts: streams!.watts!, stops: streams!.pauses }).ride.n).toBe(samples.length + 3);
    expect([o.averagePower, o.normalizedPower]).toEqual([t.avgPower, t.np]);
    expect(powerTss(t.seconds, o.normalizedPower!, 250)).toBe(t.tss);
  });
});
