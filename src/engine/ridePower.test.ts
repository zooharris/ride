import { describe, expect, it } from 'vitest';
import { FirstSeconds, PowerRun, START_S, add, addWhole, averagePower, effectivePower, intensityOf, joinPower, loadOf, noPower, powerOfSeconds, ridePower, takePower, weightedPower, type PowerSums } from './ridePower';

/** The same file in both apps, like the calculation it tests. Every rider and ride here is made up. */
const FTP = 250;
const secs = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
const T = (n: number) => secs(n, (i) => i);
const figures = (s: PowerSums) => [averagePower(s)!, weightedPower(s)!, effectivePower(s)!];
const close = (a: PowerSums, b: PowerSums) => { expect(a.n).toBe(b.n); expect(a.qN).toBe(b.qN); figures(a).forEach((x, i) => expect(x).toBeCloseTo(figures(b)[i], 6)); };
/** Written out the long way from the definitions, to check the running calculation against. */
function byHand(w: number[]) {
  let y = w.slice(0, 30).reduce((a, b) => a + b, 0) / 30, e2 = 0, q4 = 0, q = 0;
  for (let i = 0; i < w.length; i++) {
    y = y + (w[i] - y) * (1 - Math.exp(-1 / 60)); e2 += y * y;
    if (i >= 29) { let s = 0; for (let k = i - 29; k <= i; k++) s += w[k]; q4 += Math.pow(s / 30, 4); q++; }
  }
  return { weighted: Math.pow(q4 / q, 0.25), effective: Math.sqrt(e2 / w.length) };
}
const uneven = (i: number) => 180 + 90 * Math.sin(i / 37) + (i % 300 < 40 ? 160 : 0);
/** Twelve 30-second sprints at 600 W with four and a half minutes at 130 W after each, between ten easy minutes. */
const sprints = [...secs(600, () => 130), ...Array.from({ length: 12 }, () => [...secs(30, () => 600), ...secs(270, () => 130)]).flat(), ...secs(600, () => 130)];

describe('the figures', () => {
  it('steady power gives Weighted = Effective = average', () => {
    for (const x of figures(powerOfSeconds(secs(3600, () => 200)))) expect(x).toBeCloseTo(200, 9);
  });
  it('five steady minutes at FTP is an intensity of 1.00 in both families', () => {
    const s = powerOfSeconds(secs(300, () => FTP));
    expect(intensityOf(weightedPower(s), FTP)).toBeCloseTo(1, 9);
    expect(intensityOf(effectivePower(s), FTP)).toBeCloseTo(1, 9);
  });
  it('an hour at FTP is a load of 100', () => {
    expect(loadOf(3600, FTP, FTP)).toBeCloseTo(100, 9);
    expect(loadOf(3600, FTP, 0)).toBeUndefined();
    expect(loadOf(3600, undefined, FTP)).toBeUndefined();
  });
  it('a ride of 12 x 30-second sprints: average 170 W, Weighted far above Effective, both as worked out by hand', () => {
    const s = powerOfSeconds(sprints), h = byHand(sprints);
    expect(weightedPower(s)).toBeCloseTo(h.weighted, 6);
    expect(effectivePower(s)).toBeCloseTo(h.effective, 6);
    expect(averagePower(s)!).toBeCloseTo((12 * 30 * 600 + (4800 - 360) * 130) / 4800, 6);
    expect(Math.round(weightedPower(s)!)).toBeGreaterThan(Math.round(effectivePower(s)!) + 40);
    expect(effectivePower(s)!).toBeGreaterThan(averagePower(s)!);
  });
  it('an uneven ride agrees with the definitions written out by hand', () => {
    const w = secs(5000, uneven), s = powerOfSeconds(w), h = byHand(w);
    expect(weightedPower(s)).toBeCloseTo(h.weighted, 6);
    expect(effectivePower(s)).toBeCloseTo(h.effective, 6);
  });
  it('under 30 seconds, Weighted is the average; nothing at all has no figures', () => {
    const s = powerOfSeconds(secs(29, (i) => i * 10));
    expect(weightedPower(s)).toBe(averagePower(s));
    expect(averagePower(noPower())).toBeUndefined(); expect(weightedPower(noPower())).toBeUndefined(); expect(effectivePower(noPower())).toBeUndefined();
  });
});

describe('where the delay starts (23 Dec 2026)', () => {
  const after = (first: number, n = 3600) => powerOfSeconds([first, ...secs(n - 1, () => 180)]);
  it('one odd first second no longer moves the ride: a steady hour at 180 W is 180 W', () => {
    // By the old rule, begun at the first reading: 188 W after a push-off at 500 W, 178 W from a standstill; for 20 minutes, 202 and 173.
    for (const odd of [0, 180, 500]) { expect(Math.round(effectivePower(after(odd))!)).toBe(180); expect(Math.abs(effectivePower(after(odd, 1200))! - 180)).toBeLessThan(1); }
    expect(loadOf(3600, effectivePower(after(500)), FTP)).toBe(loadOf(3600, 180, FTP));
  });
  it('it is the average of the first 30 seconds, and those seconds are followed from there', () => {
    const w = [...secs(START_S, (i) => i * 10), ...secs(300, () => 200)];
    let d = 145, e2 = 0;
    for (const x of w) { d += (x - d) * (1 - Math.exp(-1 / 60)); e2 += d * d; }
    expect(effectivePower(powerOfSeconds(w))).toBeCloseTo(Math.sqrt(e2 / w.length), 9);
  });
  it('a ride of under 30 seconds is its average, and so is each part of it', () => {
    const w = secs(29, (i) => (i < 5 ? 500 : 100)), r = ridePower({ time: T(29), watts: w }, [{ from: 0, to: 4 }, { from: 5, to: 28 }]);
    expect(effectivePower(r.ride)).toBeCloseTo(averagePower(r.ride)!, 9);
    expect(r.parts.map((p) => effectivePower(p))).toEqual([500, 100]);
  });
  it('the first 30 seconds are seconds ridden: a stop among them is left out', () => {
    const w = secs(900, (i) => (i < 40 ? 300 - i * 5 : 200));
    const whole = powerOfSeconds(w), stopped = ridePower({ time: w.map((_, i) => (i < 10 ? i : i + 100)), watts: w, stops: [[9, 110]] }).ride;
    expect(effectivePower(stopped)).toBeCloseTo(effectivePower(whole)!, 9);
  });
  it('told second by second it is the average so far until then, with a first gap bridged across the 30 seconds', () => {
    const run = new PowerRun(), ride = noPower();
    for (let t = 0; t < 29; t++) { addWhole(ride, run.second(t, t % 2 ? 300 : 0)!); expect(effectivePower(ride)).toBeCloseTo(averagePower(ride)!, 9); }
    addWhole(ride, run.second(33, 200)!);   // four seconds bridged, so the delay starts inside this reading
    const w = [...secs(29, (t) => (t % 2 ? 300 : 0)), 0, 0, 0, 0, 200];
    expect(effectivePower(ride)).toBeCloseTo(byHand(w).effective, 9);
  });
});

describe('stops', () => {
  const w = secs(1800, uneven);
  it('a ride stopped in the middle is the ride without the stop, whether the device went on recording or not', () => {
    const plain = powerOfSeconds(w);
    // Not recording: 600 seconds missing. The timer stopped at the last second ridden and started at the next one.
    const quiet = ridePower({ time: w.map((_, i) => (i < 900 ? i : i + 600)), watts: w, stops: [[899, 1500]] }).ride;
    close(quiet, plain);
    // Recording zeros all through it.
    const loud = ridePower({ time: T(2400), watts: [...w.slice(0, 900), ...secs(600, () => 0), ...w.slice(900)], stops: [[899, 1500]] });
    close(loud.ride, plain);
    expect(loud.seconds.filter((x) => x != null)).toHaveLength(1800);
    expect(loud.seconds[1000]).toBeUndefined();
  });
  it('a recorded stop is left out however short it is, not bridged', () => {
    const time = [...T(100), ...secs(100, (i) => 103 + i)], watts = secs(200, () => 200);
    expect(ridePower({ time, watts, stops: [[99, 103]] }).ride.n).toBe(200);
    expect(ridePower({ time, watts }).ride.n).toBe(203);
  });
  it('one ridden second between two stops counts, and coasting while moving is zero power', () => {
    expect(ridePower({ time: T(20), watts: secs(20, () => 100), stops: [[4, 10], [10, 15]] }).ride.n).toBe(5 + 1 + 5);
    const s = powerOfSeconds(secs(600, (i) => (i < 300 ? 200 : 0)));
    expect(s.n).toBe(600); expect(averagePower(s)).toBe(100);
  });
});

describe('gaps with no stop recorded', () => {
  const at = (gap: number) => ridePower({ time: [...T(100), ...secs(100, (i) => 99 + gap + i)], watts: secs(200, (i) => (i < 100 ? 200 : 300)) });
  it('up to 5 seconds holds the last power; longer is a stop', () => {
    expect(at(5).ride.n).toBe(204);
    expect(at(5).ride.sum).toBe(100 * 200 + 4 * 200 + 100 * 300);
    expect(at(5).seconds.slice(98, 105)).toEqual([200, 200, 200, 200, 200, 200, 300]);
    expect(at(6).ride.n).toBe(200);
    close(at(6).ride, at(600).ride);
  });
  it('a power reading missing while the rest records is the same gap', () => {
    const w = (miss: number) => secs(200, (i) => (i >= 100 && i < 100 + miss ? NaN : 200));
    expect(ridePower({ time: T(200), watts: w(4) }).ride.n).toBe(200);
    expect(ridePower({ time: T(200), watts: w(5) }).ride.n).toBe(195);
  });
});

describe('a device that writes a record only now and then', () => {
  /** An hour of a minute at 300 W and a minute at 150 W, with a record every `step` seconds. */
  const every = (step: number, stops?: Array<[number, number]>) => { const time = secs(Math.floor(3600 / step) + 1, (i) => i * step); return ridePower({ time, watts: time.map((t) => (Math.floor(t / 60) % 2 ? 150 : 300)), stops }).ride; };
  it('where the file records its timer and shows no stop, the last power is held: a record every 8 seconds gives the ride', () => {
    const s = every(8, []);
    expect(s.n).toBe(3601);
    expect(Math.round(weightedPower(s)!)).toBe(251);
    // Within 3% of the same ride recorded every second (a record can come up to 7 seconds after the change of power).
    figures(s).forEach((x, i) => expect(Math.abs(x / figures(every(1, []))[i] - 1)).toBeLessThan(0.03));
  });
  it('with nothing said about the timer, the 5-second rule stands', () => {
    expect(every(8).n).toBe(451);
    expect(every(4).n).toBe(3601);
  });
  it('up to 60 seconds, never across a stop, and never over records that carry no power', () => {
    const time = [...T(100), ...secs(100, (i) => 159 + i)], watts = secs(200, () => 200);
    expect(ridePower({ time, watts, stops: [] }).ride.n).toBe(259);
    expect(ridePower({ time: time.map((t, i) => (i < 100 ? t : t + 1)), watts, stops: [] }).ride.n).toBe(200);
    expect(ridePower({ time, watts, stops: [[110, 120]] }).ride.n).toBe(200);
    expect(ridePower({ time: T(200), watts: secs(200, (i) => (i >= 100 && i < 120 ? NaN : 200)), stops: [] }).ride.n).toBe(180);
  });
});

describe('laps, steps and parts', () => {
  const w = secs(3600, uneven), rec = { time: T(3600), watts: w };
  it('laps joined again are the whole, and one taken away leaves the other', () => {
    const { ride, parts: [a, b, c] } = ridePower(rec, [{ from: 0, to: 699 }, { from: 700, to: 712 }, { from: 713, to: 3599 }]);
    close(joinPower(joinPower(a, b), c), ride);
    close(takePower(joinPower(a, b), b), a);
    // A lap under 30 seconds shows its average, yet loses nothing of the whole when joined.
    expect(weightedPower(b)).toBe(averagePower(b));
  });
  it('a lap takes the running delay and window from the ride', () => {
    const x = ridePower({ time: T(900), watts: secs(900, (i) => (i < 600 ? 100 : 300)) }, [{ from: 600, to: 899 }]).parts[0];
    const alone = powerOfSeconds(secs(300, () => 300));
    expect(effectivePower(alone)).toBeCloseTo(300, 9);
    expect(effectivePower(x)!).toBeLessThan(290);
    expect(weightedPower(x)!).toBeLessThan(299);
    // And a second into a steady lap it is not near zero.
    expect(effectivePower(ridePower(rec, [{ from: 1000, to: 1000 }]).parts[0])!).toBeGreaterThan(100);
  });
  it('second by second gives what the whole recording gives, laps, stops and gaps included', () => {
    const watts = w.map((x, i) => (i % 411 === 0 || (i > 2000 && i < 2020) ? NaN : x)), stops: Array<[number, number]> = [[500, 560], [1800, 1804]];
    const cuts = [0, 12, 1200, 1210, 2600, 3600];   // the first lap is pressed before the delay has its start
    const batch = ridePower({ time: T(3600), watts, stops }, cuts.slice(1).map((c, i) => ({ from: cuts[i], to: c - 1 })));
    const run = new PowerRun(), first = new FirstSeconds<PowerSums>(), ride = noPower(), laps = [noPower()];
    let lap = 0;
    for (let t = 0; t < 3600; t++) {
      if (t === cuts[lap + 1]) { lap++; laps.push(noPower()); }
      if (stops.some(([a, b]) => t > a && t < b)) { run.stop(); continue; }
      const got = run.second(t, watts[t]);
      if (got) { addWhole(ride, got); add(laps[lap], got.sums); for (const x of first.told(got, laps[lap])) x.stretch.e2 += x.e2; }
    }
    expect(ride).toEqual(batch.ride);
    expect(laps).toEqual(batch.parts);
  });
  it('two readings in one second count once, the later one', () => {
    const s = ridePower({ time: [0, 1, 1, 2], watts: [100, 900, 100, 100] }).ride;
    expect(s.n).toBe(3); expect(s.sum).toBe(300);
  });
});
