/**
 * The ride recorder. It is driven only by what it is told and when (every input carries its own time), never by the
 * clock on the wall, so a ride recorded live and the same ride replayed after the phone slept come out the same.
 *
 * Each whole second it takes the latest readings, works out speed, distance and climbing, and (while a ride is on)
 * keeps one sample and adds to the ride's and the lap's totals.
 */
import { stepSensorGrade, type SensorGrade } from './climb';
import { hrZone, powerZone } from './zones';
import { FirstSeconds, PowerRun, START_S, averagePower, effectivePower, intensityOf, loadOf, weightedPower, WINDOW_S, type PowerSums } from '../cycling/engine/ridePower';

/** The rider's numbers a ride is read with; 0 while not known (engine/unknown). The heart-rate zones come from `lthr`. */
export interface RiderConfig { ftp: number; maxHr: number; lthr?: number; weightKg: number; autoPause: boolean }

export interface Fix { lat: number; lon: number; alt?: number; acc: number; vacc?: number; spd?: number; crs?: number }
export interface Reading { power?: number; hr?: number; cad?: number; wheelSpd?: number; balance?: number }

interface Timed { v: number; t: number }

/** Totals for the ride or for a lap. */
export interface Totals {
  start: number; secs: number; movSecs: number; dist: number;
  pwSum: number; pwN: number; pwMax: number; np4: number; npN: number; kj: number;
  /** The average's beats and seconds leave stopped time out (23 Dec 2026), as power's do; the maximum is over every second recorded. */
  hrSum: number; hrN: number; hrMax: number;
  cadSum: number; cadN: number; cadMax: number;
  spdMax: number; asc: number; desc: number;
  /** The squares of the 60-second delayed power added up (Effective Power), over `pwN` seconds. Rides saved before Build 1 have none (engine/figures works it out for them). */
  pw2?: number;
}
const newTotals = (start: number): Totals => ({ start, secs: 0, movSecs: 0, dist: 0, pwSum: 0, pwN: 0, pwMax: 0, np4: 0, npN: 0, kj: 0, hrSum: 0, hrN: 0, hrMax: 0, cadSum: 0, cadN: 0, cadMax: 0, spdMax: 0, asc: 0, desc: 0, pw2: 0 });

/** Two laps, one after the other, as one. */
export function mergeTotals(a: Totals, b: Totals): Totals {
  return {
    start: a.start, secs: a.secs + b.secs, movSecs: a.movSecs + b.movSecs, dist: a.dist + b.dist,
    pwSum: a.pwSum + b.pwSum, pwN: a.pwN + b.pwN, pwMax: Math.max(a.pwMax, b.pwMax), np4: a.np4 + b.np4, npN: a.npN + b.npN, kj: a.kj + b.kj,
    hrSum: a.hrSum + b.hrSum, hrN: a.hrN + b.hrN, hrMax: Math.max(a.hrMax, b.hrMax),
    cadSum: a.cadSum + b.cadSum, cadN: a.cadN + b.cadN, cadMax: Math.max(a.cadMax, b.cadMax),
    spdMax: Math.max(a.spdMax, b.spdMax), asc: a.asc + b.asc, desc: a.desc + b.desc, pw2: (a.pw2 ?? 0) + (b.pw2 ?? 0),
  };
}
/** The power part of the totals, as the calculation shared with Antogo Cycling holds it (cycling/engine/ridePower). */
export const powerSums = (a: Totals): PowerSums => ({ n: a.pwN, sum: a.pwSum, qN: a.npN, q4: a.np4, e2: a.pw2 ?? 0 });
export const avgPower = (a: Totals) => averagePower(powerSums(a));
/** Weighted power: the fourth-power mean of 30-second average power, which weights hard efforts as the body feels them. Under 30 seconds, the average. */
export const normPower = (a: Totals) => weightedPower(powerSums(a));
/** Effective Power: the power as the body follows it, a 60-second delay behind, which runs on from lap to lap. */
export const effPower = (a: Totals) => (a.pw2 == null ? undefined : effectivePower(powerSums(a)));
/** Weighted power as the screens show it while riding: nothing until a 30-second window is full, and a new lap's from its first second. */
const liveWeighted = (a: Totals) => (a.npN ? (a.np4 / a.npN) ** 0.25 : undefined);
export const avgHr = (a: Totals) => (a.hrN ? a.hrSum / a.hrN : undefined);
export const avgCad = (a: Totals) => (a.cadN ? a.cadSum / a.cadN : undefined);
export const avgSpeed = (a: Totals) => (a.movSecs > 0 && a.dist > 0 ? a.dist / a.movSecs : undefined);

/** One number a second, for the whole ride. Missing readings are NaN so the columns stay plain number arrays. */
export interface Samples { t: number[]; lat: number[]; lon: number[]; alt: number[]; dist: number[]; spd: number[]; pw: number[]; hr: number[]; cad: number[]; mov: number[] }
const newSamples = (): Samples => ({ t: [], lat: [], lon: [], alt: [], dist: [], spd: [], pw: [], hr: [], cad: [], mov: [] });

/** Everything a data field can show, as plain numbers. Undefined means "nothing to show yet". */
export interface Live {
  state: 'idle' | 'recording' | 'paused';
  /** From a rear radar, filled in by the hub: seconds until the first vehicle arrives, how many are behind, how far the nearest is (metres), and how fast it is gaining (metres a second). */
  rdEta?: number; rdCount?: number; rdDist?: number; rdClosing?: number;
  /** From the route being followed, filled in by the hub (metres, and per cent for the gradient ahead): what is left of it, climbing left, the next turn, the next climb, and what is left of the climb the rider is on. */
  /** From the workout being followed, filled in by the hub: the target's low and high (watts or beats), seconds left in the step and in the workout. */
  wkLow?: number; wkHigh?: number; wkLeft?: number; wkTotalLeft?: number; wkAvg?: number;
  rtLeft?: number; rtAscLeft?: number; /** Time left to the route's end, and the clock time of arriving (minutes past midnight). */ rtTimeLeft?: number; rtEta?: number; rtTurnIn?: number; rtGrade?: number; clIn?: number; clLeft?: number; clGainLeft?: number;
  /** The climb under way: climbed so far, seconds on it, its average gradient so far. */ clClimbed?: number; clSecs?: number; clAvg?: number;
  moving: boolean;
  power?: number; p3?: number; p5?: number; p10?: number; p30?: number; pAvg?: number; pMax?: number; np?: number;
  /** Antogo's metrics: Effective Power, Effective Intensity and Effective Load, for the ride, the lap and the last lap. */
  ep?: number; eIntensity?: number; eLoad?: number; lapEp?: number; lapEIntensity?: number; lapELoad?: number; lastLapEp?: number;
  intensity?: number; pctFtp?: number; pZone?: number; wkg?: number; kj?: number; load?: number;
  lapP?: number; lapNp?: number; lapIntensity?: number; lapLoad?: number; lastLapNp?: number; lapPMax?: number; lastLapP?: number; balance?: number;
  hr?: number; hrAvg?: number; hrMax?: number; hrPct?: number; hrZone?: number; lapHr?: number; lastLapHr?: number;
  spd?: number; spdAvg?: number; spdMax?: number; lapSpd?: number; lastLapSpd?: number;
  cad?: number; cadAvg?: number; cadMax?: number; lapCad?: number; lastLapCad?: number;
  dist: number; lapDist: number; movSecs: number; elapsed: number; lapSecs: number; lapN: number;
  alt?: number; asc: number; desc: number; grade?: number; vam?: number;
  heading?: number; kcal?: number; gpsAcc?: number; lat?: number; lon?: number;
  /** From the kept forecast, filled in by the hub: temperature and feels-like (Celsius), wind and gusts (metres a second),
   *  where the wind comes from against the way the rider faces (degrees, negative from the left), how much of it is against
   *  the rider (metres a second, negative when it helps), and the chance of rain this hour (0 to 1). */
  wxTempC?: number; wxFeelsC?: number; wxWindMs?: number; wxGustMs?: number; wxRel?: number; wxHeadMs?: number; wxRain?: number;
}

const RECENT = 300;
const FRESH_MS = { power: 4000, hr: 8000, cad: 4000, wheel: 4000, fix: 5000 };
const nan = (v: number | undefined) => (v == null ? NaN : v);
const mean = (a: number[], n: number): number | undefined => {
  let s = 0, c = 0;
  for (let i = Math.max(0, a.length - n); i < a.length; i++) if (!Number.isNaN(a[i])) { s += a[i]; c++; }
  return c ? s / c : undefined;
};

export class Recorder {
  state: 'idle' | 'recording' | 'paused' = 'idle';
  startMs = 0;
  samples = newSamples();
  ride = newTotals(0);
  lap = newTotals(0);
  laps: Totals[] = [];
  /** The last five minutes, a value a second, for the small trend pictures. */
  recent: { pw: number[]; hr: number[]; spd: number[]; cad: number[]; alt: number[] } = { pw: [], hr: [], spd: [], cad: [], alt: [] };

  private cur: { power?: Timed; hr?: Timed; cad?: Timed; wheel?: Timed; balance?: Timed } = {};
  private fixAt = 0;
  private lastFix?: Fix;
  private baroRel?: number;
  private baroOffset?: number;
  private baroN = 0;
  private gpsAlt?: number;
  private alt?: number;
  private altMark?: number;
  private clock = 0; // the last whole second handled, ms
  private moving = true;
  private stillFor = 0;
  private run = new PowerRun();
  /** Which lap each of the ride's first seconds was ridden in, until Effective Power's delay has its start (cycling/engine/ridePower). */
  private first = new FirstSeconds<Totals>();
  /** A ride read from a file that records its own stops: whether the timer was running, in place of the recorder's own judgement. */
  timerRunning?: boolean;
  private sensorGrade: SensorGrade = { ring: [] };
  private get grade(): number | undefined { return this.sensorGrade.grade; }
  private vamRing: number[] = [];
  private totalDist = 0; // runs even before a ride starts, for gradient
  private pausedMs = 0;
  private pausedAt = 0;

  constructor(public cfg: RiderConfig) {}

  // ── what the recorder is told ────────────────────────────────────────────

  reading(t: number, r: Reading): void {
    this.advanceTo(t);
    if (r.power != null) this.cur.power = { v: Math.max(0, r.power), t };
    if (r.hr != null && r.hr > 0) this.cur.hr = { v: r.hr, t };
    if (r.cad != null) this.cur.cad = { v: Math.max(0, r.cad), t };
    if (r.wheelSpd != null) this.cur.wheel = { v: Math.max(0, r.wheelSpd), t };
    if (r.balance != null) this.cur.balance = { v: r.balance, t };
  }

  fix(t: number, f: Fix): void {
    this.advanceTo(t);
    // A fix the phone itself calls poor is not a position worth drawing or measuring from.
    if (!(f.acc >= 0) || f.acc > 65) return;
    this.lastFix = f;
    this.fixAt = t;
    if (f.alt != null && f.vacc != null && f.vacc > 0 && f.vacc <= 25) {
      this.gpsAlt = this.gpsAlt == null ? f.alt : this.gpsAlt + 0.2 * (f.alt - this.gpsAlt);
      if (this.baroRel != null) {
        // The barometer follows changes well but does not know the true height: the GPS height, averaged slowly, sets it.
        const off = f.alt - this.baroRel;
        this.baroN = Math.min(this.baroN + 1, 240);
        this.baroOffset = this.baroOffset == null ? off : this.baroOffset + (off - this.baroOffset) / this.baroN;
      }
    }
  }

  baro(t: number, rel: number): void {
    this.advanceTo(t);
    this.baroRel = rel;
  }

  start(t: number): void {
    this.advanceTo(t);
    this.state = 'recording';
    this.startMs = t;
    this.samples = newSamples();
    this.ride = newTotals(0);
    this.lap = newTotals(0);
    this.laps = [];
    this.run = new PowerRun();
    this.first = new FirstSeconds();
    this.altMark = undefined;
    this.pausedMs = 0;
    this.moving = true;
    this.clock = Math.floor(t / 1000) * 1000;
  }
  pause(t: number): void { this.advanceTo(t); if (this.state === 'recording') { this.state = 'paused'; this.pausedAt = t; this.run.stop(); } }
  /** Power went missing for too long to be bridged (a gap in a file read in): no reading is held over it. */
  powerLost(t: number): void { this.advanceTo(t); this.cur.power = undefined; this.run.stop(); }
  resume(t: number): void { this.advanceTo(t); if (this.state === 'paused') { this.state = 'recording'; this.pausedMs += t - this.pausedAt; this.clock = Math.floor(t / 1000) * 1000; } }
  markLap(t: number): void {
    this.advanceTo(t);
    if (this.state === 'idle') return;
    this.laps.push(this.lap);
    this.lap = newTotals(this.ride.secs);
  }
  /** Undo the lap just marked: the lap before it and the one since become one lap again (brief of 5 Dec, the lap strip). */
  undoLap(t: number): boolean {
    this.advanceTo(t);
    const prev = this.laps.pop();
    if (!prev) return false;
    const since = this.lap;
    this.lap = mergeTotals(prev, since);
    this.first.joined([prev, since], this.lap);
    return true;
  }
  /** The ride is over: the last lap is closed and nothing more is kept. */
  stop(t: number): void {
    this.advanceTo(t);
    if (this.state === 'idle') return;
    if (this.lap.secs > 0 || !this.laps.length) this.laps.push(this.lap);
    this.state = 'idle';
    // A ride over before the delay had its start: each lap's Effective Power is its average, as the ride's is.
    if (this.ride.pwN < START_S) for (const l of this.laps) l.pw2 = l.pwN ? l.pwSum ** 2 / l.pwN : 0;
  }

  /** Handle every whole second up to this time. Called with each input's time, and once more after the newest input. */
  advanceTo(t: number): void {
    if (!this.clock) { this.clock = Math.floor(t / 1000) * 1000; return; }
    // A long silence (the phone slept with nothing arriving) is not walked through second by second without data.
    if (t - this.clock > 6 * 3600 * 1000) this.clock = Math.floor(t / 1000) * 1000 - 1000;
    while (this.clock + 1000 <= t) {
      this.clock += 1000;
      this.second(this.clock);
    }
  }

  // ── one second ───────────────────────────────────────────────────────────

  private fresh(x: Timed | undefined, now: number, ms: number): number | undefined {
    return x && now - x.t <= ms ? x.v : undefined;
  }

  private second(now: number): void {
    const power = this.fresh(this.cur.power, now, FRESH_MS.power);
    const hr = this.fresh(this.cur.hr, now, FRESH_MS.hr);
    const cad = this.fresh(this.cur.cad, now, FRESH_MS.cad);
    const wheel = this.fresh(this.cur.wheel, now, FRESH_MS.wheel);
    const fix = this.lastFix && now - this.fixAt <= FRESH_MS.fix ? this.lastFix : undefined;
    const gpsSpd = fix && fix.spd != null && fix.spd >= 0 ? fix.spd : undefined;
    const spd = wheel ?? gpsSpd;

    // Moving or stopped. With no speed to go by, pedalling counts as moving; with nothing at all, the timer runs.
    if (this.timerRunning != null) this.moving = this.timerRunning;
    else if (!this.cfg.autoPause) this.moving = true;
    else if (spd != null) {
      if (spd >= 1.1) { this.moving = true; this.stillFor = 0; }
      else if (spd < 0.6) { this.stillFor++; if (this.stillFor >= 2) this.moving = false; }
    } else if (power != null || cad != null) this.moving = (power ?? 0) > 0 || (cad ?? 0) > 0;
    else this.moving = true;

    const step = this.moving && spd != null ? spd : 0;
    this.totalDist += step;

    // Height: the barometer set against GPS where the phone has one, otherwise GPS smoothed.
    const alt = this.baroRel != null && this.baroOffset != null ? this.baroOffset + this.baroRel : this.gpsAlt;
    this.alt = alt;

    // Gradient from the last stretch of road, once there is enough of it to trust (steadied in climb.ts).
    if (alt != null) {
      this.sensorGrade = this.moving ? stepSensorGrade(this.sensorGrade, this.totalDist, alt, spd) : { ring: this.sensorGrade.ring, grade: undefined };
      this.vamRing.push(alt);
      if (this.vamRing.length > 31) this.vamRing.shift();
    }

    const r = this.recent;
    r.pw.push(nan(power)); r.hr.push(nan(hr)); r.spd.push(nan(spd)); r.cad.push(nan(cad)); r.alt.push(nan(alt));
    for (const a of [r.pw, r.hr, r.spd, r.cad, r.alt]) if (a.length > RECENT) a.shift();

    if (this.state !== 'recording') return;

    const s = this.samples;
    s.t.push(Math.round((now - this.startMs) / 1000));
    s.lat.push(nan(fix?.lat)); s.lon.push(nan(fix?.lon)); s.alt.push(nan(alt));
    s.spd.push(nan(spd)); s.pw.push(nan(power)); s.hr.push(nan(hr)); s.cad.push(nan(cad)); s.mov.push(this.moving ? 1 : 0);

    // Climbing counts once the height has moved by more than the reading's own wobble.
    let up = 0, down = 0;
    if (alt != null) {
      if (this.altMark == null) this.altMark = alt;
      const need = this.baroRel != null ? 1 : 3;
      const d = alt - this.altMark;
      if (d >= need) { up = d; this.altMark = alt; } else if (d <= -need) { down = -d; this.altMark = alt; }
    }

    // Power by the calculation shared with Antogo Cycling: stopped seconds are left out, and never bridged over.
    if (!this.moving) this.run.stop();
    const got = this.moving && power != null ? this.run.second(s.t[s.t.length - 1], power) : undefined, pw = got?.sums;
    // The first 30 seconds are put right once the delay has its start, each in the lap it was ridden in.
    if (got) for (const owed of this.first.told(got, this.lap)) for (const a of [this.ride, owed.stretch]) a.pw2 = (a.pw2 ?? 0) + owed.e2;

    for (const a of [this.ride, this.lap]) {
      a.secs++;
      a.asc += up; a.desc += down;
      // The highest heart rate often comes just after stopping, so it is read over every second recorded. The average is
      // not: like power, it leaves out the seconds the timer was stopped, and only those (Antogo's rule, 23 Dec 2026).
      if (hr != null && hr > a.hrMax) a.hrMax = hr;
      if (!this.moving) continue;
      if (hr != null) { a.hrSum += hr; a.hrN++; }
      a.movSecs++;
      a.dist += step;
      if (spd != null && spd > a.spdMax) a.spdMax = spd;
      if (power != null && power > a.pwMax) a.pwMax = power;
      if (pw) { a.pwSum += pw.sum; a.pwN += pw.n; a.kj += pw.sum / 1000; a.np4 += pw.q4; a.npN += pw.qN; a.pw2 = (a.pw2 ?? 0) + pw.e2; }
      // Cadence averages leave out coasting, as riders expect.
      if (cad != null && cad > 0) { a.cadSum += cad; a.cadN++; if (cad > a.cadMax) a.cadMax = cad; }
    }
    s.dist.push(this.ride.dist);
  }

  // ── what the fields read ─────────────────────────────────────────────────

  live(now: number): Live {
    const { ftp, maxHr, lthr = 0, weightKg } = this.cfg;
    const power = this.fresh(this.cur.power, now, FRESH_MS.power);
    const hr = this.fresh(this.cur.hr, now, FRESH_MS.hr);
    const cad = this.fresh(this.cur.cad, now, FRESH_MS.cad);
    const wheel = this.fresh(this.cur.wheel, now, FRESH_MS.wheel);
    const fix = this.lastFix && now - this.fixAt <= FRESH_MS.fix ? this.lastFix : undefined;
    const spd = wheel ?? (fix && fix.spd != null && fix.spd >= 0 ? fix.spd : undefined);
    const r = this.recent;
    const hasPower = this.cur.power != null && power != null;
    const p3 = hasPower ? mean(r.pw, 3) ?? power : undefined;
    const np = this.ride.pwN >= WINDOW_S ? normPower(this.ride) : undefined;
    const intensity = intensityOf(np, ftp);
    const ep = effPower(this.ride), lapNp = liveWeighted(this.lap);
    // For the ride's first 30 seconds there is no delay yet, and both show the plain average.
    const lapEp = this.ride.pwN < START_S ? avgPower(this.lap) : effPower(this.lap);
    const last = this.laps[this.laps.length - 1];
    let vam: number | undefined;
    if (this.vamRing.length >= 20 && this.moving) {
      const d = this.vamRing[this.vamRing.length - 1] - this.vamRing[0];
      vam = d > 0.5 ? (d / (this.vamRing.length - 1)) * 3600 : 0;
    }
    const on = this.state !== 'idle';
    return {
      state: this.state, moving: this.moving,
      power, p3, p5: hasPower ? mean(r.pw, 5) : undefined, p10: hasPower ? mean(r.pw, 10) : undefined, p30: hasPower ? mean(r.pw, 30) : undefined,
      pAvg: avgPower(this.ride), pMax: this.ride.pwN ? this.ride.pwMax : undefined, np,
      intensity, pctFtp: p3 != null && ftp > 0 ? (p3 / ftp) * 100 : undefined, pZone: powerZone(p3, ftp),
      wkg: p3 != null && weightKg > 0 ? p3 / weightKg : undefined, kj: this.ride.pwN ? this.ride.kj : undefined,
      load: loadOf(this.ride.movSecs, np, ftp),
      ep, eIntensity: intensityOf(ep, ftp), eLoad: loadOf(this.ride.movSecs, ep, ftp),
      lapEp, lapEIntensity: intensityOf(lapEp, ftp), lapELoad: loadOf(this.lap.movSecs, lapEp, ftp), lastLapEp: last && effPower(last),
      lapIntensity: intensityOf(lapNp, ftp), lapLoad: loadOf(this.lap.movSecs, lapNp, ftp), lastLapNp: last && normPower(last),
      lapP: avgPower(this.lap), lapNp, lapPMax: this.lap.pwN ? this.lap.pwMax : undefined, lastLapP: last ? avgPower(last) : undefined,
      balance: this.fresh(this.cur.balance, now, FRESH_MS.power),
      hr, hrAvg: avgHr(this.ride), hrMax: this.ride.hrMax || undefined, hrPct: hr != null && maxHr > 0 ? (hr / maxHr) * 100 : undefined, hrZone: hrZone(hr, lthr), lapHr: avgHr(this.lap), lastLapHr: last ? avgHr(last) : undefined,
      spd, spdAvg: avgSpeed(this.ride), spdMax: this.ride.spdMax > 0 ? this.ride.spdMax : undefined, lapSpd: avgSpeed(this.lap), lastLapSpd: last ? avgSpeed(last) : undefined,
      cad, cadAvg: avgCad(this.ride), cadMax: this.ride.cadN ? this.ride.cadMax : undefined, lapCad: avgCad(this.lap), lastLapCad: last ? avgCad(last) : undefined,
      dist: this.ride.dist, lapDist: this.lap.dist, movSecs: this.ride.movSecs,
      elapsed: on ? Math.max(0, Math.round((now - this.startMs) / 1000)) : 0, lapSecs: this.lap.movSecs, lapN: this.laps.length + 1,
      alt: this.alt, asc: this.ride.asc, desc: this.ride.desc, grade: this.grade, vam,
      heading: fix && fix.crs != null && fix.crs >= 0 && (spd ?? 0) > 1 ? fix.crs : undefined,
      kcal: this.ride.pwN ? this.ride.kj : undefined, gpsAcc: fix?.acc, lat: fix?.lat, lon: fix?.lon,
    };
  }
}

/** What is kept of a finished ride. */
export interface RideSummary {
  secs: number; movSecs: number; dist: number; asc: number; desc: number;
  pAvg?: number; pMax?: number; np?: number; intensity?: number; load?: number; kj?: number;
  /** Effective Power, Effective Intensity and Effective Load. Read them through engine/figures: rides saved before Build 1 have none. */
  ep?: number; eIntensity?: number; eLoad?: number;
  hrAvg?: number; hrMax?: number; cadAvg?: number; spdAvg?: number; spdMax?: number;
  /** The FTP the ride was scored with; 0 when it was not known, and the ride then has no intensity or load. */
  ftp: number;
}
export interface RideRecord {
  id: string; start: number; summary: RideSummary; laps: Totals[]; samples: Samples; name?: string;
  /** Owed to Antogo: to be put in the Antogo folder when it can be reached (every ride saved from 3 Dec 2026, and older ones the rider sends). */
  toAntogo?: boolean;
  /** The ride's file name in the Antogo folder, once it is there. Written once; never rewritten. */
  folder?: string;
  /** The workout followed and the route ridden, by name, when there were any. */
  workout?: string; route?: string;
  /** Its second-by-second detail was cleared from the phone after the months chosen (it is safely in the folder). */
  trimmed?: boolean;
  /** Brought in as a file rather than recorded on this phone. */
  from?: 'file';
  /** What each climb took, from its foot to the top (5 Dec). */
  climbs?: import('./climb').ClimbResult[];
  /** The devices the ride used and what each provided (board 267), the iPhone last. Rides before 6 Dec have none. */
  devices?: Array<{ name: string; what: string }>;
  /** How the ride stands with Apple Health (9 Dec): written there, or not added. Absent when it was never due. */
  health?: import('../health').HealthMark;
  /** Diagnostics (10 Dec, to be removed before public release): how often Cockpit's screens were paused while the ride
   *  ran, and the longest pause in seconds. */
  diag?: { n: number; s: number };
}

export function summarise(rec: Recorder): RideSummary {
  const a = rec.ride, { ftp } = rec.cfg;
  const np = normPower(a);
  const intensity = intensityOf(np, ftp), ep = effPower(a);
  const n = rec.samples.t.length;
  return {
    secs: n ? rec.samples.t[n - 1] : 0, movSecs: a.movSecs, dist: a.dist, asc: a.asc, desc: a.desc,
    pAvg: avgPower(a), pMax: a.pwN ? a.pwMax : undefined, np, intensity,
    load: loadOf(a.movSecs, np, ftp), ep, eIntensity: intensityOf(ep, ftp), eLoad: loadOf(a.movSecs, ep, ftp), kj: a.pwN ? a.kj : undefined,
    hrAvg: avgHr(a), hrMax: a.hrMax || undefined, cadAvg: avgCad(a), spdAvg: avgSpeed(a), spdMax: a.spdMax || undefined, ftp,
  };
}

export function toRecord(rec: Recorder): RideRecord {
  const laps = (rec.state === 'idle' ? rec.laps : [...rec.laps, rec.lap]).map((lap) => ({ ...lap }));
  return { id: `ride-${rec.startMs}`, start: rec.startMs, summary: summarise(rec), laps, samples: rec.samples };
}
