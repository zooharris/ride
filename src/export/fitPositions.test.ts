import { describe, expect, it } from 'vitest';
import { Recorder, toRecord } from '../engine/recorder';
import { encodeFit } from './fit';

/**
 * Brief of 5 Dec, section 13.3: rides from Cockpit showed no map in Antogo. This checks Cockpit's side: a ride recorded
 * as the phone really delivers it (positions a little under or over a second apart, readings four times a second, a
 * pause in the middle) goes into its .fit file with a position on every recorded second.
 */
const T0 = 1_800_000_000_000;
const SEMI = 2 ** 31 / 180;

/** The record messages of a FIT file: their timestamps and positions (a small reader for this test alone). */
function records(bytes: Uint8Array): Array<{ t?: number; lat?: number; lon?: number }> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0], dataSize = dv.getUint32(4, true);
  const defs = new Map<number, { global: number; little: boolean; fields: Array<{ num: number; size: number }>; added: number }>();
  const out: Array<{ t?: number; lat?: number; lon?: number }> = [];
  let p = headerSize; const end = headerSize + dataSize;
  while (p < end) {
    const h = bytes[p++];
    if (h & 0x80) throw new Error('compressed timestamps are not expected');
    const local = h & 0x0f;
    if (h & 0x40) {
      const little = bytes[p + 1] === 0, global = little ? dv.getUint16(p + 2, true) : dv.getUint16(p + 2, false), n = bytes[p + 4];
      const fields = []; p += 5;
      for (let i = 0; i < n; i++) { fields.push({ num: bytes[p], size: bytes[p + 1] }); p += 3; }
      let added = 0;
      if (h & 0x20) { const dn = bytes[p++]; for (let i = 0; i < dn; i++) { added += bytes[p + 1]; p += 3; } }
      defs.set(local, { global, little, fields, added });
      continue;
    }
    const d = defs.get(local)!;
    const rec: { t?: number; lat?: number; lon?: number } = {};
    for (const f of d.fields) {
      if (d.global === 20 && f.size === 4) {
        const u = dv.getUint32(p, d.little), s = dv.getInt32(p, d.little);
        if (f.num === 253) rec.t = u;
        if (f.num === 0 && s !== 0x7fffffff) rec.lat = s / SEMI;
        if (f.num === 1 && s !== 0x7fffffff) rec.lon = s / SEMI;
      }
      p += f.size;
    }
    p += d.added;
    if (d.global === 20) out.push(rec);
  }
  return out;
}

describe('a ride file from Cockpit', () => {
  it('has a position on every recorded second, as the phone delivers them, pause included', () => {
    const rec = new Recorder({ ftp: 250, maxHr: 185, weightKg: 75, autoPause: false });
    let t = T0, nextFix = T0, lat = 38.9;
    const run = (ms: number) => {
      for (const stop = t + ms; t < stop; t += 250) {
        rec.reading(t, { power: 200, hr: 140, cad: 90 });
        if (t >= nextFix) {
          lat += 4e-5;
          rec.fix(t, { lat, lon: -77.3, alt: 100, acc: 6, vacc: 8, spd: 8, crs: 0 });
          nextFix = t + 850 + ((t / 250) % 5) * 90; // 0.85 to 1.21 seconds apart
        }
      }
    };
    run(3000);
    rec.start(t);
    run(20 * 60 * 1000);
    rec.pause(t); run(60 * 1000); rec.resume(t);
    run(20 * 60 * 1000);
    rec.stop(t);
    const r = toRecord(rec);
    const rs = records(encodeFit(r));
    expect(rs.length).toBe(r.samples.t.length);
    expect(rs.length).toBeGreaterThan(2390);
    const placed = rs.filter((x) => x.lat != null && x.lon != null);
    expect(placed.length).toBe(rs.length);
    expect(placed[0].lat).toBeGreaterThan(38.9);
    expect(Math.abs(placed[placed.length - 1].lon! + 77.3)).toBeLessThan(1e-6);
  });
});
