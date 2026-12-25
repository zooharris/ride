/**
 * The alert strip's alerts (4 Dec, night): one place and one look for everything the rider should notice during a ride.
 * Pure: given what the hub knows each moment, it keeps track of what has gone wrong and for how long, and says which
 * alerts to show. Off route keeps its own band (it carries the arrow back) and the radar keeps the whole page.
 * Every threshold is in ALERT, except the battery saver's offer, which goes by THRESHOLDS.saverBelow and saverOfferS.
 */
import { THRESHOLDS } from './thresholds';

export const ALERT = {
  /** A sensor that has been gone this long (seconds) during a ride is called lost. */
  sensorLostSec: 10,
  /** A device is "in use" on a ride only once it has stayed connected this long (seconds) in a row while the ride is
   *  on (14 Dec): only an in-use device can be called lost. A device that is near when the ride starts and drops as the
   *  rider rides away (lights left at home) never is. */
  inUseSec: 30,
  /** A sensor's battery at or under this (per cent) is called low, once per ride. */
  batteryLowPct: 15,
  /** How long the low-battery and rain alerts stay up by themselves (seconds); a tap clears them sooner. */
  batteryShowSec: 30, rainShowSec: 60,
  /** GPS worse than this (metres) for this long (seconds) is called weak, once the ride has had a good fix. */
  gpsWeakM: 25, gpsWeakSec: 20,
  /** Nothing is called lost or weak in a ride's first seconds, while everything is still finding itself. */
  settleSec: 20,
} as const;

export type AlertLevel = 'amber' | 'red';
export interface Alert {
  key: string; level: AlertLevel; word: string; detail: string; kind: 'sensor' | 'battery' | 'gps' | 'rain' | 'saver';
  /** An alert that offers something to do, with the words on its button: only the battery saver's offer. */
  action?: { job: 'saverOn'; label: string };
}

export interface AlertSensor { id: string; title: string; connected: boolean; battery?: number }
export interface AlertInput {
  now: number;
  /** A ride is on (recording or paused), and how long it has been on (seconds). */
  riding: boolean; rideSecs: number;
  sensors: AlertSensor[];
  /** The GPS fix's accuracy in metres, if there is a fix. */
  gpsAcc?: number;
  /** A rain alert given just now (by the weather ahead), in its own words. */
  rain?: { line: string; sub: string };
  /** The phone itself: its battery (0 to 1), whether it is plugged in, and whether the rider has the battery saver on. */
  phone?: { battery?: number; charging: boolean; saverOn: boolean };
  /** The alert strip cannot be seen now: another strip has its place (Paused, Lap, a source note, a car behind) or the
   *  off-route band does. The battery saver's offer waits, its time untouched, until the strip can be seen. */
  stripHidden?: boolean;
}
export interface AlertState {
  lostSince: Record<string, number>;
  batteryAt: Record<string, number>;
  gpsBadSince?: number; hadGoodFix: boolean;
  rainAt?: number; rain?: { line: string; sub: string };
  dismissed: Record<string, true>;
  /** The devices in use on this ride (connected inUseSec in a row while it was on): only these can be called lost
   *  (Todd, 5 Dec: never a device not brought today; 14 Dec: not one that was only near at the start). */
  seen: Record<string, true>;
  /** Since when each device has been connected without a break on this ride. */
  upSince?: Record<string, number>;
  /** The battery saver's offer (brief of 9 Dec): made at most once a ride. How long it has left to show (ms), and when
   *  that was last counted, and whether it was seen then; once made it is never made again on the same ride. */
  saver?: { leftMs: number; at: number; seen?: boolean };
}
export const startAlerts = (): AlertState => ({ lostSince: {}, batteryAt: {}, hadGoodFix: false, dismissed: {}, seen: {}, upSince: {} });

const rank = { sensor: 0, rain: 1, gps: 2, battery: 3, saver: 4 };
/** Whether alert a is shown ahead of alert b. */
const before = (a: Alert, b: Alert) => (a.level === b.level ? rank[a.kind] < rank[b.kind] : a.level === 'red');

export const lostWords = (title: string) => `${title} · trying to reconnect`;

export function stepAlerts(st: AlertState, i: AlertInput): { state: AlertState; alerts: Alert[] } {
  if (!i.riding) return { state: startAlerts(), alerts: [] };
  const s: AlertState = { ...st, lostSince: { ...st.lostSince }, batteryAt: { ...st.batteryAt }, dismissed: { ...st.dismissed }, seen: { ...(st.seen ?? {}) }, upSince: { ...(st.upSince ?? {}) } };
  const out: Alert[] = [];
  const settled = i.rideSecs >= ALERT.settleSec;
  for (const d of i.sensors) {
    if (d.connected) {
      s.upSince![d.id] ??= i.now;
      if (i.now - s.upSince![d.id] >= ALERT.inUseSec * 1000) s.seen[d.id] = true;
      delete s.lostSince[d.id];
      // Back again: a later loss may be told again.
      if (s.seen[d.id]) delete s.dismissed[`lost:${d.id}`];
    } else {
      delete s.upSince![d.id];
      if (s.seen[d.id]) s.lostSince[d.id] ??= i.now;
    }
    const since = s.lostSince[d.id];
    if (settled && since != null && i.now - since >= ALERT.sensorLostSec * 1000 && !s.dismissed[`lost:${d.id}`]) out.push({ key: `lost:${d.id}`, level: 'amber', kind: 'sensor', word: `${d.title} lost`.toUpperCase(), detail: lostWords(d.title) });
    if (d.connected && d.battery != null && d.battery <= ALERT.batteryLowPct) {
      s.batteryAt[d.id] ??= i.now;
      if (i.now - s.batteryAt[d.id] < ALERT.batteryShowSec * 1000 && !s.dismissed[`batt:${d.id}`]) out.push({ key: `batt:${d.id}`, level: 'amber', kind: 'battery', word: 'SENSOR BATTERY LOW', detail: `${d.title} · about ${Math.round(d.battery)}% left` });
    }
  }
  if (i.gpsAcc != null && i.gpsAcc <= ALERT.gpsWeakM) { s.hadGoodFix = true; s.gpsBadSince = undefined; delete s.dismissed.gps; }
  else if (s.hadGoodFix) s.gpsBadSince ??= i.now;
  if (settled && s.gpsBadSince != null && i.now - s.gpsBadSince >= ALERT.gpsWeakSec * 1000 && !s.dismissed.gps) out.push({ key: 'gps', level: 'amber', kind: 'gps', word: 'GPS WEAK', detail: 'Speed and distance may drift' });
  if (i.rain) { s.rainAt = i.now; s.rain = i.rain; delete s.dismissed.rain; }
  if (s.rain && s.rainAt != null && i.now - s.rainAt < ALERT.rainShowSec * 1000 && !s.dismissed.rain) out.push({ key: 'rain', level: 'amber', kind: 'rain', word: s.rain.line.toUpperCase(), detail: s.rain.sub });
  // The battery saver is offered, never imposed (brief of 9 Dec): the first time on a ride that the phone, unplugged, is
  // under saverBelow with the saver off, once the ride has settled. Its time runs only while the rider can see it: the
  // strip is not hidden and the offer is its first row (not queued behind another alert as "1 more"). Ignored, it goes
  // when that time is up and changes nothing; it is not made again on this ride. Plugging in, turning the saver on or
  // Not now ends it; an unknown battery reading, or a reading back at or over the threshold, only pauses it.
  const p = i.phone;
  const under = !!p && p.battery != null && p.battery < THRESHOLDS.saverBelow && !p.charging;
  const low = under && !p!.saverOn;
  // A rider who already has the saver on when the battery is under the threshold has made the choice: turning it off
  // later on this ride is not answered with the offer.
  if (!s.saver && under && p!.saverOn) s.saver = { leftMs: 0, at: i.now };
  if (!s.saver && low && settled) s.saver = { leftMs: THRESHOLDS.saverOfferS * 1000, at: i.now };
  if (s.saver && s.saver.leftMs > 0) {
    const ended = !!p && (p.charging || p.saverOn) || !!s.dismissed.saver;
    const offer: Alert = { key: 'saver', level: 'amber', kind: 'saver', word: low ? `${Math.round(p!.battery! * 100)}%` : '', detail: 'Phone battery', action: { job: 'saverOn', label: 'Turn on battery saver' } };
    const shows = low && !i.stripHidden;
    const seen = shows && out.every((a) => before(offer, a));
    // Only time it was seen through (seen when last counted and now) is taken off.
    const leftMs = ended ? 0 : s.saver.leftMs - (seen && s.saver.seen ? Math.max(0, i.now - s.saver.at) : 0);
    s.saver = { leftMs, at: i.now, seen };
    if (leftMs > 0 && shows) out.push(offer);
  }
  // Red before amber; among equals, a lost sensor first, then rain, GPS, a sensor's battery and the battery saver's offer.
  out.sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  return { state: s, alerts: out };
}

/** A tap on an alert clears it until its cause comes back. */
export function dismissAlert(st: AlertState, key: string): AlertState {
  return { ...st, dismissed: { ...st.dismissed, [key]: true } };
}
