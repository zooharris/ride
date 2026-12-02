import { describe, expect, it } from 'vitest';
import { RadarDecoder } from './radar';

describe('rear radar', () => {
  it('reads each vehicle\'s distance and works out how fast it is closing', () => {
    const r = new RadarDecoder();
    let t = 1_000_000;
    // One vehicle, id 0xA0, coming from 100 m at 10 m/s, reported four times a second.
    let out = r.packet(Uint8Array.from([0x22, 0xa0, 100, 0]), t);
    expect(out).toHaveLength(1);
    expect(out[0].closing).toBeUndefined();
    for (let i = 1; i <= 20; i++) { t += 250; out = r.packet(Uint8Array.from([0x22, 0xa0, Math.round(100 - 2.5 * i), 0]), t); }
    expect(out[0].dist).toBe(50);
    expect(out[0].closing!).toBeGreaterThan(8);
    expect(out[0].closing!).toBeLessThan(12);
    expect(out[0].eta!).toBeGreaterThan(4);
    expect(out[0].eta!).toBeLessThan(6.5);
  });
  it('puts the vehicle that will arrive first at the front', () => {
    const r = new RadarDecoder();
    let t = 5_000_000;
    for (let i = 0; i <= 12; i++) { r.packet(Uint8Array.from([0x30, 1, 120 - i, 0, 2, 60 - 3 * i, 0]), t); t += 250; }
    const out = r.vehicles(t);
    expect(out.map((v) => v.id)).toEqual([2, 1]);
  });
  it('clears when the radar says the road is empty, or stops mentioning a vehicle', () => {
    const r = new RadarDecoder();
    r.packet(Uint8Array.from([0x10, 7, 40, 0]), 1000);
    expect(r.packet(Uint8Array.from([0x11]), 1250)).toHaveLength(0);
    r.packet(Uint8Array.from([0x12, 7, 40, 0]), 2000);
    expect(r.vehicles(4000)).toHaveLength(0);
  });
  it('ignores packets of a shape it does not know', () => {
    const r = new RadarDecoder();
    expect(r.packet(Uint8Array.from([1, 2, 3]), 1000)).toHaveLength(0);
  });
});
