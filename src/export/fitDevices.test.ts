import { describe, expect, it } from 'vitest';
import { Recorder, toRecord } from '../engine/recorder';
import { readFit, str, num } from '../files/fitRead';
import { encodeFit } from './fit';

/** Board 267: the devices a ride used go into its file as device information, and the file still reads whole. */
describe('the devices a ride used, in the ride file', () => {
  it('writes one device information message for each, readable with the rest of the ride', () => {
    const t0 = 1_800_000_000_000, rec = new Recorder({ ftp: 250, maxHr: 185, weightKg: 75, wheelM: 2.105 } as never);
    rec.start(t0);
    for (let i = 1; i <= 120; i++) { rec.reading(t0 + i * 1000, { power: 200, hr: 140, cad: 90 }); rec.fix(t0 + i * 1000, { lat: 39 + i * 1e-5, lon: -77.5, acc: 5, spd: 8 } as never); }
    rec.stop(t0 + 121_000);
    const r = { ...toRecord(rec), devices: [{ name: 'Polar H10', what: 'heart rate · to 0:41' }, { name: 'Assioma Duo', what: 'power, cadence' }, { name: 'iPhone', what: 'position, speed, height' }] };
    const msgs = readFit(encodeFit(r));
    const dev = msgs.filter((m) => m.global === 23);
    expect(dev.map((m) => str(m, 27))).toEqual(['Polar H10', 'Assioma Duo', 'Antogo Cockpit (iPhone)']);
    expect(dev.map((m) => str(m, 19))).toEqual(['heart rate · to 0:41', 'power, cadence', 'position, speed, height']);
    expect(dev.map((m) => num(m, 0))).toEqual([1, 2, 0]);
    expect(msgs.filter((m) => m.global === 20).length).toBeGreaterThan(100);
    expect(msgs.some((m) => m.global === 18)).toBe(true);
  });
});
