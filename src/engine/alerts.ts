/**
 * The alert strip's alerts (4 Dec, night): one place and one look for everything the rider should notice during a ride.
 * Pure: given what the hub knows each moment, it keeps track of what has gone wrong and for how long, and says which
 * alerts to show. Off route keeps its own band (it carries the arrow back) and the radar keeps the whole page.
 * Every threshold is in ALERT.
 */

export const ALERT = {
  /** A sensor that has been gone this long (seconds) during a ride is called lost. */
  sensorLostSec: 10,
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
export interface Alert { key: string; level: AlertLevel; word: string; detail: string; kind: 'sensor' | 'battery' | 'gps' | 'rain' }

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
}
export interface AlertState {
  lostSince: Record<string, number>;
  batteryAt: Record<string, number>;
  gpsBadSince?: number; hadGoodFix: boolean;
  rainAt?: number; rain?: { line: string; sub: string };
  dismissed: Record<string, true>;
  /** The devices seen connected on this ride: only these can be called lost (Todd, 5 Dec: never a device not brought today). */
  seen: Record<string, true>;
}
export const startAlerts = (): AlertState => ({ lostSince: {}, batteryAt: {}, hadGoodFix: false, dismissed: {}, seen: {} });

const lostWords = (title: string) => `${title} · trying to reconnect`;

export function stepAlerts(st: AlertState, i: AlertInput): { state: AlertState; alerts: Alert[] } {
  if (!i.riding) return { state: startAlerts(), alerts: [] };
  const s: AlertState = { ...st, lostSince: { ...st.lostSince }, batteryAt: { ...st.batteryAt }, dismissed: { ...st.dismissed }, seen: { ...(st.seen ?? {}) } };
  const out: Alert[] = [];
  const settled = i.rideSecs >= ALERT.settleSec;
  for (const d of i.sensors) {
    if (d.connected) { s.seen[d.id] = true; delete s.lostSince[d.id]; delete s.dismissed[`lost:${d.id}`]; }
    else if (s.seen[d.id]) s.lostSince[d.id] ??= i.now;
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
  // Red before amber; among equals, a lost sensor first, then rain, GPS and battery.
  const rank = { sensor: 0, rain: 1, gps: 2, battery: 3 };
  out.sort((a, b) => (a.level === b.level ? rank[a.kind] - rank[b.kind] : a.level === 'red' ? -1 : 1));
  return { state: s, alerts: out };
}

/** A tap on an alert clears it until its cause comes back. */
export function dismissAlert(st: AlertState, key: string): AlertState {
  return { ...st, dismissed: { ...st.dismissed, [key]: true } };
}
