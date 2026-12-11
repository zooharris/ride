/**
 * Saving rides to Apple Health (brief of 9 Dec 2026, part 4). Off for every rider until they turn it on in Settings.
 * Apple's permission prompt appears only then, and asks to write only: a cycling workout with its distance, its energy
 * where Cockpit has power, heart rate, and the route. Nothing is read from Health.
 *
 * A ride is written once, when it is saved (never when it is discarded, never for a practice ride), and its record on the
 * phone then carries `health`, so saving it again or changing it never writes it twice. If writing fails, the ride is
 * kept in Cockpit as always, and the activity page offers to try again.
 *
 * Each workout Cockpit writes carries the ride's id (Apple's "external id" and Antogo's own key) and the name of its file
 * in the Antogo folder, so Antogo can tell that a ride in Health and a ride in the folder are the same ride.
 *
 * One device writes a ride (for the watch app to come): `HEALTH_WRITER` is the device that does, today the iPhone. The
 * rule that would pass the job to a watch goes in `healthDue`, beside it.
 */
import type { RideRecord } from './engine/recorder';
import { THRESHOLDS } from './engine/thresholds';

export type HealthAllowed = 'allowed' | 'denied' | 'notAsked' | 'unavailable';
/** What the iPhone's own side offers (ios/App/App/SceneDelegate.swift, RideHealth). In a browser there is none. */
export interface HealthPort {
  /** Whether Cockpit may write workouts to Health now; never shows Apple's prompt. */
  healthState(): Promise<{ allowed: HealthAllowed }>;
  /** Shows Apple's prompt if the rider has not been asked, then says whether Cockpit may write workouts. */
  healthAllow(): Promise<{ allowed: HealthAllowed }>;
  /** Writes one ride, given as JSON (HealthRide). */
  healthSave(o: { ride: string }): Promise<{ saved: boolean; already?: boolean; uuid?: string; why?: string }>;
}
/** How a ride stands with Health, kept on its record: in Health, or not added (and why, for the log). */
export interface HealthMark { ok: boolean; at: number; why?: string }

/** The device that writes rides to Health. Only one may; a watch would take the job for the rides it records. */
export const HEALTH_WRITER = 'phone' as const;

/** One ride as the iPhone's side writes it. Times are milliseconds since 1970. */
export interface HealthRide {
  id: string; start: number; end: number; distanceM: number; energyKcal?: number;
  /** Heart rate: [time, beats a minute]. */
  hr: Array<[number, number]>;
  /** Distance in pieces: [from, to, metres]. */
  dist: Array<[number, number, number]>;
  /** The route: [time, latitude, longitude, height in metres or null]. Empty with no GPS. */
  route: Array<[number, number, number, number | null]>;
  /** Pauses, and stops of at least THRESHOLDS.healthPauseMinS: [from, to]. */
  pauses: Array<[number, number]>;
  /** The ride's file name in the Antogo folder (the same name the folder gives it), for Antogo to match the two. */
  file?: string;
}

const fin = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Whether a ride is to be written to Health now. */
export function healthDue(r: RideRecord | undefined, o: { on: boolean; practice?: boolean; writer?: string }): boolean {
  if (!r || !o.on || o.practice) return false;
  if ((o.writer ?? HEALTH_WRITER) !== HEALTH_WRITER) return false;
  // A ride brought in as a file was recorded by another device, which keeps its own record of it.
  if (r.from === 'file' || r.name === 'Simulated ride' || r.name === 'Practice ride') return false;
  if (r.health?.ok) return false;
  const n = r.samples?.t?.length ?? 0;
  return !r.trimmed && n > 1 && r.samples.t[n - 1] > 0;
}

/** The ride as Health takes it: start and end, the stops, heart rate, distance in pieces, the route. */
export function healthRide(r: RideRecord, file?: string): HealthRide {
  const s = r.samples, n = s.t.length, at = (sec: number) => r.start + sec * 1000;
  const end = at(s.t[n - 1]);
  // Stops: the time between two seconds recorded (a pause), and runs of seconds standing still (auto-pause).
  const stops: Array<[number, number]> = [];
  for (let i = 1; i < n; i++) if (s.t[i] - s.t[i - 1] > 1) stops.push([at(s.t[i - 1] + 1), at(s.t[i])]);
  for (let i = 0; i < n; i++) {
    if (s.mov[i]) continue;
    let j = i;
    while (j + 1 < n && !s.mov[j + 1] && s.t[j + 1] - s.t[j] <= 1) j++;
    stops.push([at(s.t[i]), j + 1 < n ? at(s.t[j + 1]) : end]);
    i = j;
  }
  stops.sort((a, b) => a[0] - b[0]);
  const pauses: Array<[number, number]> = [];
  for (const [a, b] of stops) {
    const last = pauses[pauses.length - 1];
    if (last && a <= last[1] + 1000) last[1] = Math.max(last[1], b);
    else pauses.push([a, b]);
  }
  const minMs = THRESHOLDS.healthPauseMinS * 1000;
  const kept = pauses.map(([a, b]): [number, number] => [Math.max(a, r.start), Math.min(b, end)]).filter(([a, b]) => b - a >= minMs);

  const hr: Array<[number, number]> = [];
  let lastHr = -Infinity;
  for (let i = 0; i < n; i++) if (fin(s.hr[i]) && s.hr[i] > 0 && s.t[i] - lastHr >= THRESHOLDS.healthHrEveryS) { hr.push([at(s.t[i]), Math.round(s.hr[i])]); lastHr = s.t[i]; }

  const dist: Array<[number, number, number]> = [];
  let from = 0;
  for (let i = 1; i < n; i++) {
    const piece = s.t[i] - s.t[from] >= THRESHOLDS.healthDistEveryS || i === n - 1;
    if (!piece) continue;
    const d = (fin(s.dist[i]) ? s.dist[i] : 0) - (fin(s.dist[from]) ? s.dist[from] : 0);
    if (d > 0) dist.push([at(s.t[from]), at(s.t[i]), Math.round(d * 10) / 10]);
    from = i;
  }

  const route: HealthRide['route'] = [];
  for (let i = 0; i < n; i++) if (fin(s.lat[i]) && fin(s.lon[i])) route.push([at(s.t[i]), s.lat[i], s.lon[i], fin(s.alt[i]) ? Math.round(s.alt[i] * 10) / 10 : null]);

  // Work in kilojoules is, by long custom, taken as the food energy spent in kilocalories (a rider is about a quarter
  // efficient, and a kilocalorie is about four kilojoules).
  const kj = r.summary.kj;
  return { id: r.id, start: r.start, end, distanceM: Math.round(r.summary.dist), ...(fin(kj) && kj > 0 ? { energyKcal: Math.round(kj) } : {}), hr, dist, route, pauses: kept, ...(file ? { file } : {}) };
}

/** The line Settings shows after Apple's prompt, when the switch could not be turned on. */
export const HEALTH_WORDS = {
  denied: 'Apple Health did not allow it. To allow it later: in the iPhone\'s Settings, open Health (under Apps on recent versions of iOS), then Data Access & Devices, then Antogo Cockpit, and turn on Workouts. Then turn this on again.',
  unavailable: 'Apple Health is not available on this device.',
  noApp: 'Apple Health is only in the iPhone app.',
} as const;

/** Where rides are kept on the phone, as the saver needs it: a ride, and a change to the ride as it is when the change is
 *  made (so nothing written to it meanwhile, such as its place in the folder, is lost). */
export interface RideStore { get(id: string): Promise<RideRecord | undefined>; patch(id: string, p: Partial<RideRecord>): Promise<void> }

/**
 * The switch and the writing. `port` is the iPhone's side (undefined in a browser); `on` reads the switch.
 */
export class HealthSaver {
  private busy = new Set<string>();
  constructor(private port: HealthPort | undefined, private store: RideStore, private on: () => boolean, private file: (r: RideRecord) => string | undefined = () => undefined) {}

  /** The rider turned the switch on: Apple's prompt, if they have not been asked. True when Cockpit may write. */
  async turnOn(): Promise<{ on: boolean; said?: string }> {
    if (!this.port) return { on: false, said: HEALTH_WORDS.noApp };
    let allowed: HealthAllowed;
    try { allowed = (await this.port.healthAllow()).allowed; } catch { allowed = 'unavailable'; }
    if (allowed === 'allowed') return { on: true };
    return { on: false, said: allowed === 'unavailable' ? HEALTH_WORDS.unavailable : HEALTH_WORDS.denied };
  }

  /** A ride was saved (or the rider asked to try again): written to Health once, if it is due. */
  async saved(id: string, o: { practice?: boolean } = {}): Promise<'saved' | 'failed' | 'skipped'> {
    if (!this.port || this.busy.has(id)) return 'skipped';
    this.busy.add(id);
    try {
      const r = await this.store.get(id);
      if (!healthDue(r, { on: this.on(), practice: o.practice })) return 'skipped';
      let mark: HealthMark;
      try {
        const out = await this.port.healthSave({ ride: JSON.stringify(healthRide(r!, this.file(r!))) });
        mark = out.saved ? { ok: true, at: Date.now() } : { ok: false, at: Date.now(), why: out.why ?? 'not saved' };
      } catch (e) {
        mark = { ok: false, at: Date.now(), why: (e as Error)?.message || 'not saved' };
      }
      await this.store.patch(id, { health: mark });
      return mark.ok ? 'saved' : 'failed';
    } finally {
      this.busy.delete(id);
    }
  }
}
