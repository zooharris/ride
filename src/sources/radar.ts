/**
 * Rear radar and lights over Bluetooth, written from other riders' published notes and from the rider's own device
 * logs; no maker's specification was used.
 *
 * A radar of the Varia family sends a plain stream every model has: one counter byte, then three bytes for each vehicle
 * behind: an id, its distance in metres, and a third byte whose meaning differs between models. Closing speed is worked
 * out here, from how each vehicle's distance changes, so one method serves every model. The newest model can also send a
 * fuller stream (RadarFull, below), once it has been asked in the way it expects (garmin.ts).
 */
import { RADAR } from '../engine/radarMoments';

export interface Vehicle {
  id: number;
  /** Metres behind. */ dist: number;
  /** Metres a second it is gaining; undefined until it is known. */ closing?: number;
  /** Seconds until it reaches the rider. */ eta?: number;
  /** Metres to the rider's right (negative: left), from the fuller stream only. */ side?: number;
  /** How large the radar judges it, from the fuller stream only. */ size?: 'small' | 'car' | 'large';
}

const order = (a: Vehicle, b: Vehicle) => (a.eta ?? a.dist / 8) - (b.eta ?? b.dist / 8);
/** Seconds until a vehicle reaches the rider (not the radar, which sits a little behind the rider). */
const etaOf = (dist: number, closing: number | undefined) => (closing != null && closing > 0.5 ? Math.max(0, dist - RADAR.radarBehindRiderM) / closing : undefined);

interface Track { dist: number; t: number; closing?: number; seen: number }

export class RadarDecoder {
  private tracks = new Map<number, Track>();
  /** When it last reported vehicles, or that there are none. Anything else it sends says nothing about the road. */
  reportedAt?: number;

  /** Take one packet; returns the vehicles now behind, the one that will arrive first leading. */
  packet(bytes: Uint8Array, now: number): Vehicle[] {
    const n = bytes.length - 1;
    if (n >= 0 && n % 3 === 0) this.reportedAt = now;
    if (n >= 3 && n % 3 === 0) {
      for (let i = 1; i + 2 < bytes.length; i += 3) {
        const raw = bytes[i], dist = bytes[i + 1];
        // A place in the packet holds a vehicle only when its top bit is set; 0xFD and a distance of 0xFF are fillers.
        if (raw < 0x80 || raw === 0xfd || dist === 0xff) continue;
        const id = raw & 0x7f;
        const was = this.tracks.get(id);
        let closing = was?.closing;
        if (was && now > was.t) {
          const dt = (now - was.t) / 1000;
          // A fresh track (the id was reused after a gap) starts again; otherwise the speed is smoothed, as readings are whole metres.
          if (dt < 3) { const v = (was.dist - dist) / dt; closing = closing == null ? v : closing + 0.35 * (v - closing); } else closing = undefined;
        }
        this.tracks.set(id, { dist, t: now, closing, seen: now });
      }
    } else if (n === 0) this.tracks.clear();
    return this.vehicles(now);
  }

  /** The vehicles still being reported. One not mentioned for a second and a half has passed or dropped back. */
  vehicles(now: number): Vehicle[] {
    for (const [id, t] of this.tracks) if (now - t.seen > 1500) this.tracks.delete(id);
    return [...this.tracks.entries()].map(([id, t]) => ({ id, dist: t.dist, closing: t.closing, eta: etaOf(t.dist, t.closing) })).sort(order);
  }
}

/**
 * The fuller stream of the newest radar. Each packet: two bytes of flags, then nine bytes for each vehicle: id, a size
 * class, three bytes packing its position (across the road in 11 bits, along it in 13, both in tenths of a metre),
 * a length and width, then its speed along and across the road in half metres a second. The radar measures the closing
 * speed itself, so it is known from the first packet.
 */
export class RadarFull {
  private tracks = new Map<number, Vehicle & { seen: number }>();
  /** The rider's own speed as the radar sees it, metres a second. */
  own?: number;
  /** When it last reported vehicles, or that there are none. Its own-speed packets say nothing about the road. */
  reportedAt?: number;
  /** Packets of vehicles taken so far. */
  taken = 0;

  packet(bytes: Uint8Array, now: number): Vehicle[] {
    if (bytes.length < 2) return this.vehicles(now);
    const flags = bytes[0] | (bytes[1] << 8);
    if (flags & 0x0004) { if (bytes.length === 6) this.own = bytes[5] * 0.25; return this.vehicles(now); }
    if (flags & 0x0001) return this.vehicles(now);
    this.taken++;
    if ((bytes.length - 2) % 9 === 0) this.reportedAt = now;
    for (let o = 2; o + 9 <= bytes.length; o += 9) {
      const id = bytes[o], cls = bytes[o + 1];
      const packed = bytes[o + 2] | (bytes[o + 3] << 8) | (bytes[o + 4] << 16);
      let x = packed & 0x7ff; if (x & 0x400) x -= 0x800;
      let y = (packed >> 11) & 0x1fff; if (y & 0x1000) y -= 0x2000;
      const along = y * 0.1, speed = ((bytes[o + 7] << 24) >> 24) * 0.5;
      // One that has gone by (now ahead of the rider) is no longer a vehicle behind.
      if (along <= 0) { this.tracks.delete(id); continue; }
      const closing = -speed;
      this.tracks.set(id, { id, dist: Math.round(along), closing, eta: etaOf(along, closing), side: x * 0.1, size: cls === 36 ? 'large' : cls === 16 || cls === 13 ? 'small' : 'car', seen: now });
    }
    return this.vehicles(now);
  }

  vehicles(now: number): Vehicle[] {
    for (const [id, t] of this.tracks) if (now - t.seen > 1500) this.tracks.delete(id);
    return [...this.tracks.values()].map(({ seen: _seen, ...v }) => v).sort(order);
  }
}

// ── lights ───────────────────────────────────────────────────────────────

export interface LightMode { /** The byte the light knows the mode by. */ mode: number; name: string }

/** Until a Trek light has listed its own modes: the two every one of them has. */
export const LIGHT_BASICS: LightMode[] = [{ mode: 0x00, name: 'Off' }, { mode: 0x01, name: 'High' }];
/** The camera light at the front (Varia Vue). */
export const VUE_MODES: LightMode[] = [{ mode: 6, name: 'Off' }, { mode: 1, name: 'High' }, { mode: 2, name: 'Medium' }, { mode: 3, name: 'Low' }, { mode: 4, name: 'Night flash' }, { mode: 5, name: 'Day flash' }];
/** The tail light built into the newest radar, as the simulated ride shows it: each mode by its place in the unit's
 *  own list (14 Dec; a real unit's list is read from it). */
export const TAIL_MODES: LightMode[] = [{ mode: 5, name: 'Off' }, { mode: 1, name: 'Max solid' }, { mode: 2, name: 'Peloton' }, { mode: 3, name: 'Night flash' }, { mode: 4, name: 'Day flash' }];

export const RADAR_SERVICE = '6a4e3200-667b-11e3-949a-0800200c9a66';
export const RADAR_STREAM = '6a4e3203-667b-11e3-949a-0800200c9a66';
export const RADAR_FULL = '6a4e3204-667b-11e3-949a-0800200c9a66';
/** On the older radar only: one place that can be read and written, of unknown purpose. */
export const RADAR_SETTING = '6a4e3205-667b-11e3-949a-0800200c9a66';
export const LIGHT_SERVICE = '71261000-3692-ae93-e711-472ba41689c9';
export const LIGHT_MODE = '71261001-3692-ae93-e711-472ba41689c9';

/** A Trek light lists its modes one to a place, 712611xx: the mode's byte, two more bytes, then its name in letters. */
export const isLightList = (c: string) => c.startsWith('712611') && c.endsWith('-3692-ae93-e711-472ba41689c9');
export function lightMode(bytes: Uint8Array): LightMode | undefined {
  if (bytes.length < 4) return undefined;
  const name = String.fromCharCode(...bytes.subarray(3)).replace(/[^\x20-\x7e]/g, '').trim();
  return name ? { mode: bytes[0], name: name.replace(/\bFlash\b/, 'flash') } : undefined;
}
/** Off first, then the steady modes, then the flashing ones, each in the order the light listed them. */
export const sortModes = (m: LightMode[]): LightMode[] => {
  const rank = (x: LightMode) => (x.mode === 0 ? 0 : /flash/i.test(x.name) ? 2 : 1);
  return m.map((x, i) => [x, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x);
};

/** Off is the last button on every light, whatever order the light lists its modes in; the others keep the light's own
 *  order (addendum of 14 Dec, part 8). */
export const offLast = (m: LightMode[]): LightMode[] => [...m.filter((x) => !/^off$/i.test(x.name)), ...m.filter((x) => /^off$/i.test(x.name))];
