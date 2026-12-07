/**
 * A small, general reader for FIT files (the format of Garmin and most bike computers): every data message, with its
 * fields by number. Normal and compressed-timestamp headers, either byte order, developer fields stepped over.
 * Written from the public FIT protocol description; used for workout files (type 5) and ride files (type 4).
 */

export type FitValue = number | string | number[];
/** `sizes`: the room, in bytes, each text field had in the file, so a reader can tell when a text may have been cut. */
export interface FitMessage { global: number; fields: Record<number, FitValue>; sizes?: Record<number, number> }

interface Def { global: number; little: boolean; fields: Array<{ num: number; size: number; type: number }>; devSize: number }

const FIT_EPOCH_S = 631065600;
/** FIT time (seconds since 31 December 1989, UTC) as milliseconds since 1970. */
export const fitMs = (t: number) => (t + FIT_EPOCH_S) * 1000;

export const isFit = (b: Uint8Array) => b.length >= 12 && b[8] === 0x2e && b[9] === 0x46 && b[10] === 0x49 && b[11] === 0x54;

/** One value of a base type, or undefined where the file marks it as having none. */
function one(v: DataView, at: number, type: number, little: boolean): number | undefined {
  switch (type & 0x1f) {
    case 0x00: case 0x02: case 0x0d: { const x = v.getUint8(at); return x === 0xff ? undefined : x; }
    case 0x01: { const x = v.getInt8(at); return x === 0x7f ? undefined : x; }
    case 0x0a: { const x = v.getUint8(at); return x === 0 ? undefined : x; }
    case 0x03: { const x = v.getInt16(at, little); return x === 0x7fff ? undefined : x; }
    case 0x04: { const x = v.getUint16(at, little); return x === 0xffff ? undefined : x; }
    case 0x0b: { const x = v.getUint16(at, little); return x === 0 ? undefined : x; }
    case 0x05: { const x = v.getInt32(at, little); return x === 0x7fffffff ? undefined : x; }
    case 0x06: { const x = v.getUint32(at, little); return x === 0xffffffff ? undefined : x; }
    case 0x0c: { const x = v.getUint32(at, little); return x === 0 ? undefined : x; }
    case 0x08: { if (v.getUint32(at, little) === 0xffffffff) return undefined; const x = v.getFloat32(at, little); return Number.isFinite(x) ? x : undefined; }
    case 0x09: { const x = v.getFloat64(at, little); return Number.isFinite(x) ? x : undefined; }
    default: return undefined;
  }
}
const SIZE: Record<number, number> = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1 };

/** Every data message in the file, in order. Throws, in plain words, if it is not a FIT file. */
export function readFit(file: Uint8Array): FitMessage[] {
  if (!isFit(file)) throw new Error('That is not a FIT file.');
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const headerSize = file[0];
  const dataSize = v.getUint32(4, true);
  const end = Math.min(file.length, headerSize + dataSize);
  const defs = new Map<number, Def>();
  const out: FitMessage[] = [];
  let at = headerSize, lastTime = 0;
  while (at < end) {
    const h = file[at++];
    if (h & 0x80) {
      // Compressed timestamp: the low five bits of the time ride in the header.
      const local = (h >> 5) & 0x03, offset = h & 0x1f;
      const d = defs.get(local);
      if (!d) throw new Error('The FIT file is damaged.');
      let t = (lastTime & ~0x1f) + offset;
      if (offset < (lastTime & 0x1f)) t += 0x20;
      lastTime = t;
      const m = readData(v, file, at, d);
      at = m.at;
      m.msg.fields[253] ??= t;
      out.push(m.msg);
      continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) {
      const hasDev = (h & 0x20) !== 0;
      at++; // reserved
      const little = file[at++] === 0;
      const global = little ? v.getUint16(at, true) : v.getUint16(at, false);
      at += 2;
      const n = file[at++];
      const fields: Def['fields'] = [];
      for (let i = 0; i < n; i++) { fields.push({ num: file[at], size: file[at + 1], type: file[at + 2] }); at += 3; }
      let devSize = 0;
      if (hasDev) { const k = file[at++]; for (let i = 0; i < k; i++) { devSize += file[at + 1]; at += 3; } }
      defs.set(local, { global, little, fields, devSize });
      continue;
    }
    const d = defs.get(local);
    if (!d) throw new Error('The FIT file is damaged.');
    const m = readData(v, file, at, d);
    at = m.at;
    if (typeof m.msg.fields[253] === 'number') lastTime = m.msg.fields[253] as number;
    out.push(m.msg);
  }
  return out;
}

function readData(v: DataView, file: Uint8Array, start: number, d: Def): { msg: FitMessage; at: number } {
  let at = start;
  const fields: Record<number, FitValue> = {};
  const sizes: Record<number, number> = {};
  for (const f of d.fields) {
    if (at + f.size > file.length) throw new Error('The FIT file is cut short.');
    const base = f.type & 0x1f;
    if (base === 0x07) {
      let e = at;
      while (e < at + f.size && file[e] !== 0) e++;
      const s = new TextDecoder().decode(file.subarray(at, e));
      if (s) { fields[f.num] = s; sizes[f.num] = f.size; }
    } else {
      const sz = SIZE[base] ?? f.size;
      if (f.size === sz) { const x = one(v, at, f.type, d.little); if (x != null) fields[f.num] = x; }
      else if (sz > 0 && f.size % sz === 0) {
        const arr: number[] = [];
        for (let i = 0; i < f.size / sz; i++) { const x = one(v, at + i * sz, f.type, d.little); if (x != null) arr.push(x); }
        if (arr.length) fields[f.num] = arr;
      }
    }
    at += f.size;
  }
  at += d.devSize;
  return { msg: { global: d.global, fields, ...(Object.keys(sizes).length ? { sizes } : {}) }, at };
}

export const num = (m: FitMessage, n: number): number | undefined => { const x = m.fields[n]; return typeof x === 'number' ? x : Array.isArray(x) ? x[0] : undefined; };
export const str = (m: FitMessage, n: number): string | undefined => { const x = m.fields[n]; return typeof x === 'string' ? x : undefined; };
