import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const hex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
import { RadarDecoder, RadarFull, isLightList, lightMode, sortModes } from './radar';

describe('rear radar, plain stream', () => {
  it('reads each vehicle\'s distance and works out how fast it is closing', () => {
    const r = new RadarDecoder();
    let t = 1_000_000;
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
    for (let i = 0; i <= 12; i++) { r.packet(Uint8Array.from([0x30, 0x81, 120 - i, 0, 0x82, 60 - 3 * i, 0]), t); t += 250; }
    expect(r.vehicles(t).map((v) => v.id)).toEqual([2, 1]);
  });
  it('clears when the radar says the road is empty, or stops mentioning a vehicle', () => {
    const r = new RadarDecoder();
    r.packet(Uint8Array.from([0x10, 0x87, 40, 0]), 1000);
    expect(r.packet(Uint8Array.from([0x11]), 1250)).toHaveLength(0);
    r.packet(Uint8Array.from([0x12, 0x87, 40, 0]), 2000);
    expect(r.vehicles(4000)).toHaveLength(0);
  });
  it('passes over the places in a packet that hold no vehicle', () => {
    const r = new RadarDecoder();
    // An id without its top bit, the filler 0xFD, and a distance of 0xFF are not vehicles; the one real vehicle is.
    const out = r.packet(Uint8Array.from([0x42, 0x05, 30, 0, 0xfd, 20, 0, 0x90, 0xff, 0, 0x98, 77, 0]), 1000);
    expect(out.map((v) => [v.id, v.dist])).toEqual([[0x18, 77]]);
    expect(r.packet(Uint8Array.from([1, 2, 3]), 1100)).toHaveLength(1);
  });
});

describe('rear radar, fuller stream', () => {
  const target = (id: number, cls: number, acrossM: number, alongM: number, speed: number) => {
    const packed = ((Math.round(acrossM * 10) & 0x7ff) | ((Math.round(alongM * 10) & 0x1fff) << 11)) >>> 0;
    return [id, cls, packed & 0xff, (packed >> 8) & 0xff, (packed >> 16) & 0xff, 16, 7, (speed * 2) & 0xff, 0x80];
  };
  it('reads position, size and the radar\'s own measure of closing speed', () => {
    const r = new RadarFull();
    const out = r.packet(Uint8Array.from([0x02, 0x00, ...target(7, 36, -1.5, 80, -10), ...target(9, 16, 0.4, 30, -2)]), 1000);
    expect(out.map((v) => v.id)).toEqual([7, 9]);
    // Seconds to the rider, who rides a metre ahead of the radar.
    expect(out[0]).toMatchObject({ dist: 80, closing: 10, eta: 7.9, size: 'large' });
    expect(out[0].side!).toBeCloseTo(-1.5);
    expect(out[1]).toMatchObject({ dist: 30, closing: 2, eta: 14.5, size: 'small' });
  });
  it('drops a vehicle once it has gone by, and reads the rider\'s own speed', () => {
    const r = new RadarFull();
    r.packet(Uint8Array.from([0x02, 0x00, ...target(7, 23, 0, 4, -6)]), 1000);
    expect(r.packet(Uint8Array.from([0x02, 0x00, ...target(7, 23, 1, -3, -6)]), 1100)).toHaveLength(0);
    r.packet(hex('06800500001e'), 1200);
    expect(r.own).toBeCloseTo(7.5);
    expect(r.taken).toBe(2);
  });
  it('follows a real overtake from a published recording', () => {
    const r = new RadarFull();
    let most = 0, nearest = 999, withEta = 0;
    for (const line of readFileSync(new URL('./fixtures/radar-full-overtake.txt', import.meta.url), 'utf8').trim().split('\n')) {
      const [t, bytes] = line.split(' ');
      const out = r.packet(hex(bytes), Number(t));
      most = Math.max(most, out.length);
      for (const v of out) { nearest = Math.min(nearest, v.dist); expect(v.dist).toBeLessThan(260); if (v.eta != null) withEta++; }
    }
    expect(most).toBeGreaterThanOrEqual(2);
    expect(nearest).toBeLessThan(10);
    expect(withEta).toBeGreaterThan(100);
    expect(r.own).toBeGreaterThan(1);
  });
});

describe('lights', () => {
  it('reads a Trek light\'s own list of modes, by its own names', () => {
    expect(isLightList('71261107-3692-ae93-e711-472ba41689c9')).toBe(true);
    expect(isLightList('71261001-3692-ae93-e711-472ba41689c9')).toBe(false);
    // As Todd's Flare RT listed them.
    const listed = ['07020d44617920466c617368', '080104416c6c2044617920466c617368', '3f000f4e6967687420466c617368', '0100aa48696768', '05005f4c6f77', '0000004f6666']
      .map((h) => lightMode(hex(h.replace(/ /g, '')))!);
    expect(sortModes(listed).map((m) => [m.mode, m.name])).toEqual([[0, 'Off'], [1, 'High'], [5, 'Low'], [7, 'Day flash'], [8, 'All Day flash'], [0x3f, 'Night flash']]);
  });
});
