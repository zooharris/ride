/**
 * A simulated ride (called the practice ride before 10 Dec): pretend sensors and a pretend road, so the screens can be looked at on the sofa and in a browser.
 * It produces the same kind of events the phone does, with their times, and nothing from it is ever mixed with a real ride.
 */
import type { Fix, Reading } from '../engine/recorder';

/** A route for the practice ride to follow: the points, their distance from the start, and heights if any. */
export interface SimPath { lat: number[]; lon: number[]; dist: number[]; ele: number[]; hasEle: boolean; length: number }
/** With a route, the pretend rider begins this far from its start (to the south-west) and rides to it, so the way to the start is shown too. */
export const SIM_APPROACH_M = 600;

export interface SimStep { t: number; reading: Reading; fix: Fix; baro: number }

/** A loop of rolling road. Position, height and effort all follow from how far round the loop the rider is. */
export class PracticeRide {
  private dist = 0;
  private at = 0;
  private hr = 95;
  private spd = 0;
  /** Any starting point serves; the default is only somewhere for the map to open. */
  constructor(private readonly ftp: number, private readonly lat0 = 38.95, private readonly lon0 = -77.35, private readonly path?: SimPath) {}

  /** Where the pretend rider is with a route: first on the way to its start, then along it, round again at its end. */
  private onPath(d: number): { lat: number; lon: number; alt: number; crs: number } {
    const p = this.path!, k = 111320, cos = Math.cos((p.lat[0] * Math.PI) / 180);
    const fromLat = p.lat[0] - (SIM_APPROACH_M * 0.7) / k, fromLon = p.lon[0] - (SIM_APPROACH_M * 0.7) / (k * cos);
    const at = (along: number) => {
      let lo = 0, hi = p.dist.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (p.dist[m] < along) lo = m + 1; else hi = m; }
      const i = Math.max(1, lo), f = p.dist[i] > p.dist[i - 1] ? (along - p.dist[i - 1]) / (p.dist[i] - p.dist[i - 1]) : 0;
      return { lat: p.lat[i - 1] + f * (p.lat[i] - p.lat[i - 1]), lon: p.lon[i - 1] + f * (p.lon[i] - p.lon[i - 1]), alt: p.hasEle ? p.ele[i - 1] + f * (p.ele[i] - p.ele[i - 1]) : this.height(along) };
    };
    const crsOf = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => ((Math.atan2((b.lon - a.lon) * cos, b.lat - a.lat) * 180) / Math.PI + 360) % 360;
    if (d < SIM_APPROACH_M) {
      const f = d / SIM_APPROACH_M, here = { lat: fromLat + f * (p.lat[0] - fromLat), lon: fromLon + f * (p.lon[0] - fromLon) };
      return { ...here, alt: (p.hasEle ? p.ele[0] : this.height(0)), crs: crsOf({ lat: fromLat, lon: fromLon }, { lat: p.lat[0], lon: p.lon[0] }) };
    }
    const along = (d - SIM_APPROACH_M) % Math.max(1, p.length);
    const here = at(along), next = at(Math.min(p.length, along + 15));
    return { ...here, crs: crsOf(here, next) };
  }

  private height(d: number): number {
    if (this.path?.hasEle) { const a = Math.max(0, d - SIM_APPROACH_M) % Math.max(1, this.path.length); return this.onPath(a + SIM_APPROACH_M).alt; }
    return 90 + 38 * Math.sin(d / 900) + 12 * Math.sin(d / 330 + 1);
  }

  /** One moment of the ride. While the ride is paused (`paused`), the pretend rider stops as a real one would: no
   *  power, no cadence, speed falling to nothing, the road standing still; it rides on when the ride resumes. */
  step(t: number, paused = false): SimStep {
    const dt = this.at ? Math.min(2, (t - this.at) / 1000) : 0;
    this.at = t;
    if (paused) {
      this.spd = Math.max(0, this.spd - this.spd * Math.min(1, dt * 1.5) - dt * 0.5);
      this.dist += this.spd * dt;
      this.hr += (75 - this.hr) * Math.min(1, dt * 0.03);
      const here = this.path ? this.onPath(this.dist) : undefined;
      const a = (this.dist / 5200) * 2 * Math.PI, r = 5200 / (2 * Math.PI);
      const lat = here?.lat ?? this.lat0 + (r * Math.sin(a) + 140 * Math.sin(3 * a)) / 111320;
      const lon = here?.lon ?? this.lon0 + (r * (1 - Math.cos(a)) + 180 * Math.sin(2 * a)) / (111320 * Math.cos((this.lat0 * Math.PI) / 180));
      const alt = here?.alt ?? this.height(this.dist);
      return { t, reading: { power: 0, hr: Math.round(this.hr), cad: 0, balance: 50 }, fix: { lat, lon, alt, acc: 5, vacc: 6, spd: this.spd, crs: here?.crs }, baro: alt - 90 };
    }
    const slope = (this.height(this.dist + 8) - this.height(this.dist - 8)) / 16;
    // Effort rises on the climbs and eases on the way down, with a harder block every few minutes.
    const block = Math.sin(t / 97000) > 0.55 ? 0.25 : 0;
    const wobble = Math.sin(t / 2300) * 0.04 + Math.sin(t / 700) * 0.03;
    const power = Math.max(0, this.ftp * Math.min(1.3, 0.7 + block + slope * 3.2 + wobble));
    // Speed from power against gravity, air and tyres, eased toward so it never jumps.
    const mass = 85, g = 9.81;
    const drag = (v: number) => 0.5 * 1.2 * 0.32 * v * v * v + mass * g * (0.005 + slope) * v;
    let target = 1;
    for (let v = 1; v < 22; v += 0.25) { if (drag(v) > power) break; target = v; }
    this.spd += (target - this.spd) * Math.min(1, dt * 0.35);
    this.dist += this.spd * dt;
    this.hr += ((95 + (power / this.ftp) * 72) - this.hr) * Math.min(1, dt * 0.04);
    const cad = power < 20 ? 0 : 84 + Math.sin(t / 4100) * 6 - slope * 120;
    // Round a loop about five kilometres long.
    const a = (this.dist / 5200) * 2 * Math.PI;
    const r = 5200 / (2 * Math.PI);
    const north = r * Math.sin(a) + 140 * Math.sin(3 * a);
    const east = r * (1 - Math.cos(a)) + 180 * Math.sin(2 * a);
    let lat = this.lat0 + north / 111320;
    let lon = this.lon0 + east / (111320 * Math.cos((this.lat0 * Math.PI) / 180));
    let crs = ((Math.atan2(Math.sin(a) + 0.2 * Math.cos(2 * a), Math.cos(a) + 0.24 * Math.cos(3 * a)) * 180) / Math.PI + 360) % 360;
    let alt = this.height(this.dist);
    if (this.path) ({ lat, lon, alt, crs } = this.onPath(this.dist));
    return {
      t,
      reading: { power: Math.round(power), hr: Math.round(this.hr), cad: Math.max(0, Math.round(cad)), balance: 49 + Math.sin(t / 9000) },
      fix: { lat, lon, alt, acc: 5, vacc: 6, spd: this.spd, crs },
      baro: alt - 90,
    };
  }
}
