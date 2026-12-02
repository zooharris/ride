/**
 * A practice ride: pretend sensors and a pretend road, so the screens can be looked at on the sofa and in a browser.
 * It produces the same kind of events the phone does, with their times, and nothing from it is ever mixed with a real ride.
 */
import type { Fix, Reading } from '../engine/recorder';

export interface SimStep { t: number; reading: Reading; fix: Fix; baro: number }

/** A loop of rolling road. Position, height and effort all follow from how far round the loop the rider is. */
export class PracticeRide {
  private dist = 0;
  private at = 0;
  private hr = 95;
  private spd = 0;
  /** Any starting point serves; the default is only somewhere for the map to open. */
  constructor(private readonly ftp: number, private readonly lat0 = 38.95, private readonly lon0 = -77.35) {}

  private height(d: number): number {
    return 90 + 38 * Math.sin(d / 900) + 12 * Math.sin(d / 330 + 1);
  }

  step(t: number): SimStep {
    const dt = this.at ? Math.min(2, (t - this.at) / 1000) : 0;
    this.at = t;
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
    const lat = this.lat0 + north / 111320;
    const lon = this.lon0 + east / (111320 * Math.cos((this.lat0 * Math.PI) / 180));
    const crs = ((Math.atan2(Math.sin(a) + 0.2 * Math.cos(2 * a), Math.cos(a) + 0.24 * Math.cos(3 * a)) * 180) / Math.PI + 360) % 360;
    const alt = this.height(this.dist);
    return {
      t,
      reading: { power: Math.round(power), hr: Math.round(this.hr), cad: Math.max(0, Math.round(cad)), balance: 49 + Math.sin(t / 9000) },
      fix: { lat, lon, alt, acc: 5, vacc: 6, spd: this.spd, crs },
      baro: alt - 90,
    };
  }
}
