/**
 * From a sensor's bytes to readings. One decoder per sensor, because turning revolution counts into cadence and speed
 * needs the sensor's previous packet. Only the three standard measurements are read; nothing is specific to a maker.
 */
import type { Reading } from '../engine/recorder';
import { cpsWheelRate, crankRate, cscWheelRate, parseCsc, parseCyclingPower, parseHeartRate, type RevRate } from './parse';

export type SensorKind = 'power' | 'hr' | 'cadence' | 'speed';
const short = (uuid: string) => (uuid.length > 8 ? uuid.slice(4, 8) : uuid).toLowerCase();

export class SensorDecoder {
  kinds = new Set<SensorKind>();
  last: Reading = {};
  private crank?: RevRate;
  private wheel?: RevRate;
  private cscCrank?: RevRate;
  private cscWheel?: RevRate;

  /** `wheelM`: the wheel's circumference in metres. */
  decode(characteristic: string, bytes: Uint8Array, now: number, wheelM: number): Reading {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out: Reading = {};
    try {
      const c = short(characteristic);
      if (c === '2a37') {
        out.hr = parseHeartRate(v);
        this.kinds.add('hr');
      } else if (c === '2a63') {
        const m = parseCyclingPower(v);
        out.power = m.watts;
        this.kinds.add('power');
        if (m.leftPct != null) out.balance = m.leftPct;
        if (m.crank) { out.cad = (this.crank ??= crankRate()).update(m.crank.revs, m.crank.time, now) * 60; this.kinds.add('cadence'); }
        if (m.wheel) { out.wheelSpd = (this.wheel ??= cpsWheelRate()).update(m.wheel.revs, m.wheel.time, now) * wheelM; this.kinds.add('speed'); }
      } else if (c === '2a5b') {
        const m = parseCsc(v);
        if (m.crank) { out.cad = (this.cscCrank ??= crankRate()).update(m.crank.revs, m.crank.time, now) * 60; this.kinds.add('cadence'); }
        if (m.wheel) { out.wheelSpd = (this.cscWheel ??= cscWheelRate()).update(m.wheel.revs, m.wheel.time, now) * wheelM; this.kinds.add('speed'); }
      }
    } catch { /* a packet shorter than its flags promise is left out */ }
    // A cadence no rider turns is a counter glitch, not a reading.
    if (out.cad != null && out.cad > 220) delete out.cad;
    if (out.wheelSpd != null && out.wheelSpd > 40) delete out.wheelSpd;
    this.last = { ...this.last, ...out };
    return out;
  }
}
