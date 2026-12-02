/**
 * Rear radar, read from the stream that radars of the Varia family send over Bluetooth, as described in public notes
 * (no maker's specification was used): one counter byte, then three bytes for each vehicle behind: an id, its distance
 * in metres, and a third byte whose meaning differs between models. Closing speed is therefore worked out here, from
 * how each vehicle's distance changes, so one method serves every model.
 */
export interface Vehicle { id: number; /** Metres behind. */ dist: number; /** Metres a second it is gaining; undefined until two readings. */ closing?: number; /** Seconds until it reaches the rider. */ eta?: number }

interface Track { dist: number; t: number; closing?: number; seen: number }

export class RadarDecoder {
  private tracks = new Map<number, Track>();

  /** Take one packet; returns the vehicles now behind, nearest first. */
  packet(bytes: Uint8Array, now: number): Vehicle[] {
    const n = bytes.length - 1;
    if (n >= 3 && n % 3 === 0) {
      for (let i = 1; i + 2 < bytes.length; i += 3) {
        const id = bytes[i], dist = bytes[i + 1];
        if (id === 0 && dist === 0) continue;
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
    return [...this.tracks.entries()]
      .map(([id, t]) => ({ id, dist: t.dist, closing: t.closing, eta: t.closing != null && t.closing > 0.5 ? t.dist / t.closing : undefined }))
      .sort((a, b) => (a.eta ?? a.dist / 8) - (b.eta ?? b.dist / 8));
  }
}

/** The modes a Bontrager RT light reports and accepts, as one byte, from public notes on the Ion 200 RT. */
export const LIGHT_MODES: Array<[number, string]> = [[0x00, 'Off'], [0x01, 'High'], [0x02, 'Medium'], [0x05, 'Low'], [0x3e, 'Night flash'], [0x3f, 'Day flash']];
export const RADAR_STREAM = '6a4e3203-667b-11e3-949a-0800200c9a66';
export const LIGHT_SERVICE = '71261000-3692-ae93-e711-472ba41689c9';
export const LIGHT_MODE = '71261001-3692-ae93-e711-472ba41689c9';
