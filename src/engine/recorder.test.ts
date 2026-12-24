import { describe, expect, it } from 'vitest';
import { Recorder, avgPower, normPower, summarise, toRecord } from './recorder';
import { hrZone, powerZone } from './zones';
import { encodeFit } from '../export/fit';
import { fitCrc } from '../export/crc';
import { SensorDecoder } from '../sources/decode';
import { rowsOf } from '../ui/layout';
import { TEMPLATES } from '../settings';
import { FIELDS } from './fields';

const cfg = { ftp: 250, maxHr: 185, weightKg: 75, autoPause: true };
const T0 = 1_800_000_000_000;

/** A steady ride: one reading and one position a second, for `secs` seconds. */
function ride(rec: Recorder, from: number, secs: number, power: number, spd: number, alt = 100) {
  for (let i = 0; i < secs; i++) {
    const t = from + i * 1000;
    rec.reading(t, { power, hr: 140, cad: 90 });
    rec.fix(t, { lat: 38.9 + i * 1e-5, lon: -77.3, alt, acc: 5, vacc: 5, spd, crs: 0 });
  }
  rec.advanceTo(from + secs * 1000);
}

describe('the recorder', () => {
  it('keeps one sample a second and adds up time, distance and power', () => {
    const rec = new Recorder(cfg);
    ride(rec, T0, 5, 200, 8);
    rec.start(T0 + 5000);
    ride(rec, T0 + 5000, 600, 200, 8);
    const l = rec.live(T0 + 605000);
    expect(rec.samples.t.length).toBe(600);
    expect(l.movSecs).toBe(600);
    expect(l.dist).toBeCloseTo(4800, 0);
    expect(l.pAvg).toBeCloseTo(200, 5);
    expect(l.np).toBeCloseTo(200, 5);
    expect(l.intensity).toBeCloseTo(0.8, 5);
    expect(l.kj).toBeCloseTo(120, 3);
    // An hour at FTP is a load of 100: ten minutes at 0.8 is 100 × (1/6) × 0.64.
    expect(l.load).toBeCloseTo((100 / 6) * 0.64, 3);
    expect(l.spdAvg).toBeCloseTo(8, 5);
    expect(l.pZone).toBe(3);
  });

  it('stops the timer when the rider stops, and starts it again when they move', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    ride(rec, T0, 60, 180, 7);
    ride(rec, T0 + 60000, 30, 0, 0);
    ride(rec, T0 + 90000, 60, 180, 7);
    const l = rec.live(T0 + 150000);
    expect(l.elapsed).toBe(150);
    expect(l.movSecs).toBeGreaterThanOrEqual(120);
    expect(l.movSecs).toBeLessThanOrEqual(124);
    // Standing still adds next to nothing to the average power (the two seconds it takes to be sure the rider has stopped).
    expect(l.pAvg).toBeGreaterThan(177);
  });

  it('with auto-pause off, the timer runs while stopped', () => {
    const rec = new Recorder({ ...cfg, autoPause: false });
    rec.start(T0);
    ride(rec, T0, 30, 0, 0);
    expect(rec.live(T0 + 30000).movSecs).toBe(30);
  });

  it('a manual pause keeps nothing until the rider resumes', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    ride(rec, T0, 60, 200, 8);
    rec.pause(T0 + 60000);
    ride(rec, T0 + 60000, 120, 200, 8);
    rec.resume(T0 + 180000);
    ride(rec, T0 + 180000, 60, 200, 8);
    expect(rec.samples.t.length).toBe(120);
    expect(rec.live(T0 + 240000).movSecs).toBe(120);
  });

  it('gives the same ride whether readings arrive live or all at once afterwards', () => {
    const live = new Recorder(cfg), late = new Recorder(cfg);
    live.start(T0); late.start(T0);
    const events: Array<[number, number]> = [];
    for (let i = 0; i < 900; i++) events.push([T0 + i * 1000 + 200, 150 + (i % 60)]);
    for (const [t, p] of events) { live.reading(t, { power: p }); live.advanceTo(t + 300); }
    // The phone slept: nothing was handled until every reading was handed over together.
    for (const [t, p] of events) late.reading(t, { power: p });
    late.advanceTo(events[events.length - 1][0] + 300);
    expect(late.samples.pw).toEqual(live.samples.pw);
    expect(normPower(late.ride)).toBeCloseTo(normPower(live.ride)!, 9);
  });

  it('counts climbing from the barometer, set against GPS height', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    for (let i = 0; i < 300; i++) {
      const t = T0 + i * 1000;
      rec.baro(t, i * 0.2);
      rec.fix(t, { lat: 38.9, lon: -77.3 + i * 1e-4, alt: 100 + i * 0.2, acc: 5, vacc: 4, spd: 5 });
      rec.reading(t, { power: 250 });
    }
    rec.advanceTo(T0 + 300000);
    const l = rec.live(T0 + 300000);
    expect(l.asc).toBeGreaterThan(55);
    expect(l.asc).toBeLessThan(61);
    expect(l.grade).toBeGreaterThan(3);
    expect(l.grade).toBeLessThan(5);
    expect(l.alt).toBeGreaterThan(155);
  });

  it('laps carry their own totals, and the last lap is closed when the ride ends', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    ride(rec, T0, 120, 150, 7);
    rec.markLap(T0 + 120000);
    ride(rec, T0 + 120000, 60, 300, 9);
    expect(rec.live(T0 + 180000).lapP).toBeCloseTo(300, 5);
    expect(rec.live(T0 + 180000).lastLapP).toBeCloseTo(150, 5);
    rec.stop(T0 + 180000);
    expect(rec.laps.length).toBe(2);
    expect(avgPower(rec.laps[0])).toBeCloseTo(150, 5);
    expect(rec.laps[1].movSecs).toBe(60);
    expect(summarise(rec).movSecs).toBe(180);
  });

  it('a reading that stops arriving is shown as missing, not as its last value', () => {
    const rec = new Recorder(cfg);
    rec.reading(T0, { power: 200, hr: 150 });
    expect(rec.live(T0 + 2000).power).toBe(200);
    expect(rec.live(T0 + 6000).power).toBeUndefined();
    expect(rec.live(T0 + 6000).hr).toBe(150);
    expect(rec.live(T0 + 12000).hr).toBeUndefined();
  });

  it('a poor position fix is left out', () => {
    const rec = new Recorder(cfg);
    rec.fix(T0, { lat: 1, lon: 1, acc: 500, spd: 3 });
    expect(rec.live(T0 + 500).lat).toBeUndefined();
  });
});

describe('zones', () => {
  it('place power and heart rate in the classic zones', () => {
    expect(powerZone(100, 250)).toBe(1);
    expect(powerZone(180, 250)).toBe(2);
    expect(powerZone(250, 250)).toBe(4);
    expect(powerZone(400, 250)).toBe(7);
    expect(powerZone(undefined, 250)).toBeUndefined();
    // Seven heart-rate zones, set from the threshold heart rate; none while it is not known.
    expect(hrZone(100, 166)).toBe(1);
    expect(hrZone(160, 166)).toBe(4);
    expect(hrZone(180, 166)).toBe(6);
    expect(hrZone(184, 166)).toBe(7);
    expect(hrZone(160, 0)).toBeUndefined();
  });
});

describe('the ride file', () => {
  it('is a well-formed FIT file whose check values agree', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    ride(rec, T0, 90, 220, 8);
    rec.markLap(T0 + 90000);
    ride(rec, T0 + 90000, 30, 260, 9);
    rec.stop(T0 + 120000);
    const file = encodeFit(toRecord(rec));
    const view = new DataView(file.buffer);
    expect(file[0]).toBe(14);
    expect(String.fromCharCode(...file.subarray(8, 12))).toBe('.FIT');
    expect(view.getUint32(4, true)).toBe(file.length - 16);
    expect(fitCrc(file, 0, 12)).toBe(view.getUint16(12, true));
    // The CRC of a whole file, including its own CRC, comes to zero.
    expect(fitCrc(file)).toBe(0);
  });
});

describe('sensor packets', () => {
  it('reads heart rate, and power with cadence from crank revolutions', () => {
    const d = new SensorDecoder();
    expect(d.decode('2a37', Uint8Array.of(0x00, 147), T0, 2.105).hr).toBe(147);
    // Cycling power: flags 0x0020 (crank data), 250 W, then crank revolutions and the time of the last, in 1/1024 s.
    const pkt = (revs: number, time: number) => Uint8Array.of(0x20, 0x00, 250, 0, revs & 0xff, revs >> 8, time & 0xff, time >> 8);
    d.decode('2a63', pkt(10, 1024), T0, 2.105);
    const r = d.decode('2a63', pkt(13, 3072), T0 + 2000, 2.105);
    expect(r.power).toBe(250);
    expect(r.cad).toBeCloseTo(90, 5);
    expect([...d.kinds].sort()).toEqual(['cadence', 'hr', 'power']);
  });
  it('reads speed from a wheel sensor', () => {
    const d = new SensorDecoder();
    const pkt = (revs: number, time: number) => Uint8Array.of(0x01, revs & 0xff, (revs >> 8) & 0xff, 0, 0, time & 0xff, time >> 8);
    d.decode('2a5b', pkt(100, 0), T0, 2.105);
    expect(d.decode('2a5b', pkt(104, 1024), T0 + 1000, 2.105).wheelSpd).toBeCloseTo(8.42, 2);
  });
});

describe('pages and fields', () => {
  it('every template names fields that exist, in looks those fields offer', () => {
    const ids = new Map(FIELDS.map((f) => [f.id, f]));
    for (const t of TEMPLATES) for (const b of t.make()) {
      if (b.kind !== 'field') continue;
      expect(ids.has(b.field!), `${t.name}: ${b.field}`).toBe(true);
      expect(ids.get(b.field!)!.looks, `${t.name}: ${b.field} as ${b.look}`).toContain(b.look);
    }
  });
  it('field ids are unique', () => {
    expect(new Set(FIELDS.map((f) => f.id)).size).toBe(FIELDS.length);
  });
  it('packs blocks into rows no wider than the page', () => {
    const rows = rowsOf(TEMPLATES.find((t) => t.name === 'Power')!.make());
    expect(rows.map((r) => r.length)).toEqual([1, 2, 2, 3]);
  });
});

describe('last lap averages', () => {
  it('gives the lap just finished for heart rate, speed and cadence as well as power', () => {
    const r = new Recorder({ ftp: 250, maxHr: 180, weightKg: 70, autoPause: false });
    const t0 = 1_700_000_000_000;
    r.start(t0);
    for (let i = 1; i <= 60; i++) r.reading(t0 + i * 1000, { power: 200, hr: 140, cad: 85 });
    r.markLap(t0 + 60_000);
    for (let i = 61; i <= 90; i++) r.reading(t0 + i * 1000, { power: 300, hr: 165, cad: 95 });
    const l = r.live(t0 + 90_000);
    expect(l.lastLapP).toBeCloseTo(200, 0);
    expect(l.lastLapHr).toBeCloseTo(140, 0);
    expect(l.lastLapCad).toBeCloseTo(85, 0);
    expect(l.lapHr).toBeGreaterThan(160);
  });
});

describe('undoing a lap', () => {
  it('joins the lap just marked to the one before, as if it had never been marked', () => {
    const rec = new Recorder(cfg);
    rec.start(T0);
    ride(rec, T0, 120, 200, 8);
    rec.markLap(T0 + 120000);
    ride(rec, T0 + 120000, 4, 300, 8);
    expect(rec.live(T0 + 124000).lapN).toBe(2);
    expect(rec.undoLap(T0 + 124000)).toBe(true);
    const l = rec.live(T0 + 124000);
    expect(l.lapN).toBe(1);
    expect(l.lapSecs).toBe(124);
    expect(l.lapDist).toBeCloseTo(992, 0);
    expect(rec.undoLap(T0 + 124000)).toBe(false);
  });
});
