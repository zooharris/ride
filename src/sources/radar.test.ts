import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cameraLightCommand, G, hex, openCameraLight, openRadar, tailLightCommand, type Link } from './garmin';
import { RADAR_FULL, RADAR_SERVICE, RADAR_STREAM, RadarDecoder, RadarFull, isLightList, lightMode, sortModes } from './radar';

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
  it('words the Garmin lights\' commands', () => {
    expect([...cameraLightCommand(5)]).toEqual([0x07, 0x00, 0x05]);
    expect([...tailLightCommand(0x13)]).toEqual([0x06, 0x09, 0x01, 0x13]);
  });
});

/** A pretend device that answers the exchange as the published recordings show the real one does. */
function pretend(kind: 'radar' | 'camera') {
  const log: string[] = [];
  const waiting: Array<{ c: string; b: Uint8Array }> = [];
  const rx = G(kind === 'radar' ? '2811' : '2810');
  const say = (h: string) => waiting.push({ c: rx, b: hex(h) });
  const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const link: Link = {
    write: async (_s, c, b) => {
      const h = toHex(b);
      log.push(`write ${c.slice(4, 8)} ${h}`);
      if (h === '00050000000000414d560000') say('0006');
      if (h === '00000000000000414d56040000') say('00010000000000414d560400002a');
      if (h === '00000000000000414d56160000') { say('00010000000000414d5616000031'); say(`e0${'00'.repeat(24)}`); }
      if (h.endsWith('414d561802') || h.endsWith('414d561882')) say('0001000000000000414d561800');
    },
    listen: async (_s, c) => { log.push(`listen ${c.length > 8 ? c.slice(4, 8) : c}`); if (c === RADAR_FULL) waiting.push({ c, b: hex('0200') }); },
    read: async (_s, c) => { log.push(`read ${c}`); },
    wait: async () => undefined,
    reply: async (c, test) => { const i = waiting.findIndex((p) => p.c === c && test(p.b)); return i >= 0 ? waiting.splice(i, 1)[0].b : undefined; },
  };
  return { link, log };
}

describe('opening a Garmin device', () => {
  it('asks the radar for its fuller stream in the order it expects, and never listens to the plain stream', async () => {
    const { link, log } = pretend('radar');
    expect(await openRadar(link, RADAR_FULL, RADAR_SERVICE)).toBe(true);
    const at = (line: string) => { const i = log.findIndex((l) => l.startsWith(line)); expect(i, line).toBeGreaterThanOrEqual(0); return i; };
    // The battery is read and listened to before the session opens; the fuller stream is asked for only at the end.
    expect(at('read 2a19')).toBeLessThan(at('listen 2a19'));
    expect(at('listen 2a19')).toBeLessThan(at('write 2821 00050000000000414d560000'));
    expect(at('write 2821 2a00')).toBeLessThan(at('write 2821 2a04'));
    expect(at('write 2821 310119000000')).toBeLessThan(at('write 2821 e04000023f'));
    expect(at('write 2821 e144000211')).toBeLessThan(at('listen 3204'));
    expect(at('read 2a24')).toBeLessThan(at('listen 3204'));
    expect(log.some((l) => l.includes(RADAR_STREAM.slice(4, 8)))).toBe(false);
    // The app names itself in the first of the five closing frames.
    const named = log[at('write 2821 e04000023f')];
    expect(named).toContain(Array.from('Antogo Cockpit', (ch) => ch.charCodeAt(0).toString(16)).join(''));
    expect(named.endsWith('01148400')).toBe(true);
  });
  it('gives up cleanly when the radar does not answer', async () => {
    const { link } = pretend('radar');
    expect(await openRadar({ ...link, reply: async () => undefined }, RADAR_FULL, RADAR_SERVICE)).toBe(false);
  });
  it('opens the camera light on its own pair of channels', async () => {
    const { link, log } = pretend('camera');
    expect(await openCameraLight(link)).toBe(true);
    expect(log.filter((l) => l.startsWith('write 2820')).length).toBe(10);
    expect(log.some((l) => l.startsWith('write 2821'))).toBe(false);
    expect(log[log.length - 1]).toBe('listen 2f14');
  });
});
