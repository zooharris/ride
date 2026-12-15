/**
 * Garmin's device messages ("GFDI"), as they travel inside Garmin's multi-link channel (brief of 14 Dec, part 7).
 * Written from what Garmin's own Varia app was seen to send to the rider's units, and from the public write-up of the
 * protocol (gadgetbridge.org, "Garmin protocol"), read for facts only; the code is Antogo's own.
 *
 * A message is: its length (2 bytes, the whole message including the check), its type (2 bytes), its body, and a
 * 16-bit check (the same check as a FIT file's). A type with its top bit set carries a message number in its second
 * byte: 0x8000 | number << 8 | (type - 5000). On the air each message is COBS-coded between two zero bytes.
 */
import { fitCrc } from '../export/crc';

export const MSG = {
  RESPONSE: 5000, DEVICE_INFO: 5024, SYNC: 5030, CONFIGURATION: 5050, PROTOBUF_REQUEST: 5043, PROTOBUF_RESPONSE: 5044, TIME: 5052,
} as const;

/** Seconds between the Unix epoch and Garmin's (31 Dec 1989, 00:00 UTC). */
export const GARMIN_EPOCH_S = 631065600;
export const garminTime = (ms: number) => Math.floor(ms / 1000) - GARMIN_EPOCH_S;

// ── COBS ──

/** Code bytes so that no zero remains, with a zero before and after. */
export function cobsEncode(data: Uint8Array): Uint8Array {
  const out: number[] = [0];
  let code = 1, at = out.length;
  out.push(0);
  for (const b of data) {
    if (b === 0) { out[at] = code; code = 1; at = out.length; out.push(0); continue; }
    out.push(b); code++;
    if (code === 0xff) { out[at] = code; code = 1; at = out.length; out.push(0); }
  }
  out[at] = code;
  out.push(0);
  return Uint8Array.from(out);
}
/** The bytes between the two zeros, decoded. */
export function cobsDecode(coded: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < coded.length) {
    const code = coded[i++];
    if (code === 0) break;
    for (let k = 1; k < code && i < coded.length; k++) out.push(coded[i++]);
    if (code < 0xff && i < coded.length && coded[i] !== 0) out.push(0);
  }
  return Uint8Array.from(out);
}

// ── messages ──

export interface Message { type: number; /** The message number, for a type sent in the numbered form. */ num?: number; body: Uint8Array }

export function encodeMessage(m: Message): Uint8Array {
  const len = 4 + m.body.length + 2;
  const raw = m.num != null ? 0x8000 | ((m.num & 0x7f) << 8) | ((m.type - 5000) & 0xff) : m.type;
  const b = new Uint8Array(len);
  b[0] = len & 0xff; b[1] = len >> 8; b[2] = raw & 0xff; b[3] = raw >> 8;
  b.set(m.body, 4);
  const crc = fitCrc(b, 0, len - 2);
  b[len - 2] = crc & 0xff; b[len - 1] = crc >> 8;
  return b;
}
/** A message from its bytes, or undefined if its length or check is wrong. */
export function decodeMessage(b: Uint8Array): Message | undefined {
  if (b.length < 6) return undefined;
  const len = b[0] | (b[1] << 8);
  if (len !== b.length) return undefined;
  const crc = b[len - 2] | (b[len - 1] << 8);
  if (fitCrc(b, 0, len - 2) !== crc) return undefined;
  const raw = b[2] | (b[3] << 8);
  const body = b.slice(4, len - 2);
  return raw & 0x8000 ? { type: (raw & 0xff) + 5000, num: (raw >> 8) & 0x7f, body } : { type: raw, body };
}

// ── little bytes ──

export const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
export const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
export const rd16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
export const rd32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const text = (s: string) => { const t = s.replace(/[^\x20-\x7e]/g, '').slice(0, 40); return [t.length, ...Array.from(t, (c) => c.charCodeAt(0))]; };

/** The reply to a message: its type, a status of 0 (accepted), and anything more. Numbered as the message was. */
export const response = (to: Message, more: number[] = []): Message => ({ type: MSG.RESPONSE, num: to.num, body: Uint8Array.from([...u16(to.type), 0, ...more]) });

/** What the unit says about itself (type 5024): enough to log and to answer it. */
export interface UnitInfo { protocol: number; product: number; unit: number; software: number; maxPacket: number; names: string[] }
export function readUnitInfo(b: Uint8Array): UnitInfo | undefined {
  if (b.length < 12) return undefined;
  const names: string[] = [];
  let o = 12;
  while (o < b.length && names.length < 3) { const n = b[o++]; names.push(String.fromCharCode(...b.subarray(o, o + n))); o += n; }
  return { protocol: rd16(b, 0), product: rd16(b, 2), unit: rd32(b, 4), software: rd16(b, 8), maxPacket: rd16(b, 10), names };
}

/** The phone's answer to the unit's 5024, as Garmin's app answers it, naming this app as it does today. */
export function infoResponse(to: Message, who: { name: string; maker: string; model: string }): Message {
  return response(to, [...u16(150), ...u16(0xffff), ...u32(0xffffffff), ...u16(6), ...u16(0xffff), ...text(who.name), ...text(who.maker), ...text(who.model), 1]);
}

/** The phone's own configuration (5050), as Garmin's app sends it: twelve bytes of capabilities. */
export const PHONE_CONFIGURATION = Uint8Array.from([0x0c, 0x08, 0, 0, 0, 0, 0, 0, 0, 0x80, 0x14, 0, 0x84]);

/** A protobuf request or reply (5043, 5044): request id, offset 0, the length twice, and the protobuf. */
export function protobufMessage(type: number, id: number, data: Uint8Array): Uint8Array {
  return Uint8Array.from([...u16(id), ...u32(0), ...u32(data.length), ...u32(data.length), ...data]);
}
export function readProtobufMessage(b: Uint8Array): { id: number; data: Uint8Array } | undefined {
  if (b.length < 14) return undefined;
  const id = rd16(b, 0), total = rd32(b, 6), n = rd32(b, 10);
  return n <= b.length - 14 && total >= n ? { id, data: b.slice(14, 14 + n) } : undefined;
}
/** The reply to a protobuf message: its request id, offset 0, and two zero status bytes. */
export const protobufAck = (to: Message, id: number) => response(to, [...u16(id), ...u32(0), 0, 0]);

// ── protobuf, just enough ──

export interface Field { f: number; wire: number; v: number | Uint8Array }
export function readFields(b: Uint8Array): Field[] | undefined {
  const out: Field[] = [];
  let i = 0;
  const varint = () => { let v = 0, s = 0; for (;;) { if (i >= b.length || s > 49) throw new Error('short'); const x = b[i++]; v += (x & 0x7f) * 2 ** s; s += 7; if (x < 0x80) return v; } };
  try {
    while (i < b.length) {
      const k = varint(), f = Math.floor(k / 8), wire = k & 7;
      if (wire === 0) out.push({ f, wire, v: varint() });
      else if (wire === 1) { out.push({ f, wire, v: b.slice(i, i + 8) }); i += 8; }
      else if (wire === 5) { out.push({ f, wire, v: b.slice(i, i + 4) }); i += 4; }
      else if (wire === 2) { const n = varint(); out.push({ f, wire, v: b.slice(i, i + n) }); i += n; }
      else return undefined;
      if (i > b.length) return undefined;
    }
  } catch { return undefined; }
  return out;
}
/** The bytes at a path of length-delimited fields (43, 10, 4, 1 …), if they are there. */
export function fieldAt(b: Uint8Array, path: number[]): Uint8Array | undefined {
  let cur: Uint8Array | undefined = b;
  for (const f of path) { const fs: Field[] | undefined = cur ? readFields(cur) : undefined; const hit: Field | undefined = fs?.find((x) => x.f === f && x.wire === 2); cur = hit ? (hit.v as Uint8Array) : undefined; }
  return cur;
}
const varintBytes = (v: number) => { const o: number[] = []; do { let x = v % 128; v = Math.floor(v / 128); if (v) x |= 0x80; o.push(x); } while (v); return o; };
export const pbBytes = (f: number, data: number[] | Uint8Array) => [...varintBytes(f * 8 + 2), ...varintBytes(data.length), ...data];
export const pbInt = (f: number, v: number) => [...varintBytes(f * 8), ...varintBytes(v)];

/** The protobuf requests Garmin's app makes at connection, in order. The third names the unit by the id it gave in its
 *  answer to the second (field 43, 10, 4, 1), so it is built from what the unit said. */
export const FIRST_REQUEST = Uint8Array.from(pbBytes(13, pbBytes(8, pbBytes(16, []))));
export const SECOND_REQUEST = Uint8Array.from(pbBytes(43, pbBytes(9, pbBytes(6, pbInt(1, 3)))));
export const thirdRequest = (unitId: Uint8Array) => Uint8Array.from(pbBytes(43, pbBytes(1, [...pbBytes(1, pbBytes(1, unitId)), ...pbInt(2, 1), ...pbInt(3, 0), ...pbInt(4, 0)])));

// ── the time ──

/** The next two changes of the phone's clock between summer and winter time after `ms` (as Garmin times), or 0 where
 *  the place has none. Found by watching the time-zone offset, hour by hour, then minute by minute. */
export function clockChanges(ms: number, offsetAt: (ms: number) => number = (t) => -new Date(t).getTimezoneOffset()): [number, number] {
  const found: number[] = [];
  const H = 3600_000;
  let t = ms, was = offsetAt(t);
  for (let h = 0; h < 24 * 800 && found.length < 2; h++) {
    const next = t + H, o = offsetAt(next);
    if (o !== was) {
      // The first whole minute with the new offset.
      let lo = Math.floor(t / 60_000), hi = Math.ceil(next / 60_000);
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (offsetAt(mid * 60_000) === was) lo = mid; else hi = mid; }
      found.push(garminTime(hi * 60_000));
      was = o;
    }
    t = next;
  }
  return [found[0] ?? 0, found[1] ?? 0];
}
/** The answer to the unit's time request (5052): its own reference back, the phone's time, the offset from UTC in
 *  seconds, and the next two changes of the clock. */
export function timeResponse(to: Message, ms: number, offsetAt?: (ms: number) => number): Message {
  const ref = to.body.subarray(0, 4);
  const off = (offsetAt ?? ((t: number) => -new Date(t).getTimezoneOffset()))(ms) * 60;
  const [a, b] = clockChanges(ms, offsetAt);
  return response(to, [...ref, ...u32(garminTime(ms)), ...u32(off >>> 0), ...u32(a), ...u32(b)]);
}
