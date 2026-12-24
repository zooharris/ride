/**
 * A ride as a FIT activity file: the format Garmin, Strava, Intervals.icu, TrainingPeaks and Antogo all read.
 * One record a second, a lap message per lap, then the ride's totals: the conventional figures in the format's usual
 * places, whichever family leads in Cockpit, and Antogo's metrics beside them in Antogo's own added fields. Written from the public FIT protocol description.
 */
import { avgCad, avgHr, avgPower, effPower, normPower, type RideRecord, type Totals } from '../engine/recorder';
import { withEffective as withFigures } from '../engine/figures';
import { intensityOf, loadOf } from '../cycling/engine/ridePower';
import { ANTOGO_APP_ID, EFFECTIVE_FIELDS, effectiveValues, withEffective, type EffectiveFigures } from '../cycling/export/ownFields';
import { BYTES, ENUM, FILE_ID, FLOAT32, FitWriter, MANUFACTURER_DEVELOPMENT, SINT32, STRING, UINT16, UINT32, UINT8, fitTime, type MesgDef } from './fitWriter';

const SEMI = 2 ** 31 / 180;
const RECORD: MesgDef = { global: 20, local: 3, fields: [
  { num: 253, type: UINT32 }, { num: 0, type: SINT32 }, { num: 1, type: SINT32 }, { num: 2, type: UINT16 }, { num: 3, type: UINT8 },
  { num: 4, type: UINT8 }, { num: 5, type: UINT32 }, { num: 6, type: UINT16 }, { num: 7, type: UINT16 }] };
/** Device information (global 23), one for each device the ride used (board 267): its index, a Bluetooth source, its
 *  name as the product name, and what it provided as the descriptor. Index 0 is the phone that made the file. */
const DEVICE_INFO: MesgDef = { global: 23, local: 10, fields: [{ num: 253, type: UINT32 }, { num: 0, type: UINT8 }, { num: 25, type: ENUM }, { num: 2, type: UINT16 }, { num: 27, type: STRING(32) }, { num: 19, type: STRING(48) }] };
const EVENT: MesgDef = { global: 21, local: 1, fields: [{ num: 253, type: UINT32 }, { num: 0, type: ENUM }, { num: 1, type: ENUM }] };
const LAP: MesgDef = { global: 19, local: 7, fields: [
  { num: 254, type: UINT16 }, { num: 253, type: UINT32 }, { num: 0, type: ENUM }, { num: 1, type: ENUM }, { num: 2, type: UINT32 },
  { num: 7, type: UINT32 }, { num: 8, type: UINT32 }, { num: 9, type: UINT32 }, { num: 15, type: UINT8 }, { num: 16, type: UINT8 },
  { num: 17, type: UINT8 }, { num: 19, type: UINT16 }, { num: 20, type: UINT16 }, { num: 24, type: ENUM }, { num: 25, type: ENUM }, { num: 33, type: UINT16 }] };
const SESSION: MesgDef = { global: 18, local: 8, fields: [
  { num: 254, type: UINT16 }, { num: 253, type: UINT32 }, { num: 0, type: ENUM }, { num: 1, type: ENUM }, { num: 2, type: UINT32 },
  { num: 5, type: ENUM }, { num: 6, type: ENUM }, { num: 7, type: UINT32 }, { num: 8, type: UINT32 }, { num: 9, type: UINT32 },
  { num: 11, type: UINT16 }, { num: 16, type: UINT8 }, { num: 17, type: UINT8 }, { num: 18, type: UINT8 }, { num: 20, type: UINT16 },
  { num: 21, type: UINT16 }, { num: 22, type: UINT16 }, { num: 23, type: UINT16 }, { num: 25, type: UINT16 }, { num: 26, type: UINT16 }, { num: 28, type: ENUM }, { num: 34, type: UINT16 },
  { num: 35, type: UINT16 }, { num: 36, type: UINT16 }, { num: 45, type: UINT16 }] };
const ACTIVITY: MesgDef = { global: 34, local: 9, fields: [{ num: 253, type: UINT32 }, { num: 0, type: UINT32 }, { num: 1, type: UINT16 }, { num: 2, type: ENUM }, { num: 3, type: ENUM }, { num: 4, type: ENUM }, { num: 5, type: UINT32 }] };

/** Antogo's metrics as added fields, written exactly as Antogo's own files have them (its export/ownFields): who made the fields, and what each is. */
const DEV_DATA_ID: MesgDef = { global: 207, local: 5, fields: [{ num: 1, type: BYTES(16) }, { num: 3, type: UINT8 }] };
const FIELD_DESC: MesgDef = { global: 206, local: 6, fields: [{ num: 0, type: UINT8 }, { num: 1, type: UINT8 }, { num: 2, type: UINT8 }, { num: 3, type: STRING(32) }, { num: 8, type: STRING(16) }] };
const OWN = 0;
const hexBytes = (hex: string) => new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
const effective = (watts: number | undefined, seconds: number, ftp: number): EffectiveFigures | undefined =>
  (watts ? { power: Math.round(watts), intensity: intensityOf(watts, ftp), load: loadOf(seconds, watts, ftp) } : undefined);

const ok = (v: number | undefined): number | undefined => (v == null || Number.isNaN(v) ? undefined : v);
const SPORT_CYCLING = 2;

export function encodeFit(ride: RideRecord): Uint8Array {
  const r = withFigures(ride);
  const s = r.samples, n = s.t.length;
  const at = (sec: number) => fitTime(r.start + sec * 1000);
  const end = n ? s.t[n - 1] : 0;
  const f = new FitWriter();
  f.write(FILE_ID, { 0: 4, 1: MANUFACTURER_DEVELOPMENT, 2: 0, 3: (r.start / 1000) >>> 0, 4: at(0), 8: 'Antogo Cockpit' });
  f.write(EVENT, { 253: at(0), 0: 0, 1: 0 });
  const own = r.summary.ep != null;
  if (own) {
    f.write(DEV_DATA_ID, { 1: hexBytes(ANTOGO_APP_ID), 3: OWN });
    for (const x of EFFECTIVE_FIELDS) f.write(FIELD_DESC, { 0: OWN, 1: x.num, 2: FLOAT32, 3: x.name, 8: x.units });
  }
  const lapDef = own ? withEffective(LAP, OWN) : LAP, sessionDef = own ? withEffective(SESSION, OWN) : SESSION;
  // Bluetooth low energy is source type 3; the phone itself, index 0, is "local" (5).
  (r.devices ?? []).forEach((d, i) => {
    const phone = d.name === 'iPhone';
    f.write(DEVICE_INFO, { 253: at(0), 0: phone ? 0 : i + 1, 25: phone ? 5 : 3, 2: MANUFACTURER_DEVELOPMENT, 27: phone ? 'Antogo Cockpit (iPhone)' : d.name, 19: d.what });
  });
  // The timer's own stops and starts (Build 1, Stage 0): the rider's pauses, which record nothing, and the seconds
  // auto-pause left out, which are recorded. Each stop is at the last second ridden and each start at the next one
  // ridden, so a reader leaves out exactly the seconds Cockpit did. A ride that began standing still stops at once,
  // before its first record; one that ended standing still is not started again.
  let running = true;
  for (let i = 0; i < n; i++) {
    const still = s.mov[i] === 0;
    if (running && (still || (i > 0 && s.t[i] - s.t[i - 1] > 1))) { f.write(EVENT, { 253: at(s.t[Math.max(0, i - 1)]), 0: 0, 1: 4 }); running = false; }
    if (!running && !still) { f.write(EVENT, { 253: at(s.t[i]), 0: 0, 1: 0 }); running = true; }
    const lat = ok(s.lat[i]), lon = ok(s.lon[i]), alt = ok(s.alt[i]), spd = ok(s.spd[i]);
    f.write(RECORD, {
      253: at(s.t[i]), 0: lat != null && lon != null ? lat * SEMI : undefined, 1: lat != null && lon != null ? lon * SEMI : undefined,
      2: alt != null ? (alt + 500) * 5 : undefined, 3: ok(s.hr[i]), 4: ok(s.cad[i]), 5: s.dist[i] * 100,
      6: spd != null ? spd * 1000 : undefined, 7: ok(s.pw[i]),
    });
  }
  f.write(EVENT, { 253: at(end), 0: 0, 1: 4 });
  // A lap knows how many recorded seconds came before it. Where that is in the ride's own time is read from those seconds,
  // so the time a pause took, which records nothing, is counted (before 22 Dec 2026 later laps were written too early by it).
  const when = (recorded: number) => (recorded <= 0 ? 0 : s.t[Math.min(recorded, n) - 1] ?? recorded);
  const ftp = r.summary.ftp;
  const lap = (a: Totals, i: number, last: boolean) => {
    const from = when(a.start), to = last ? end : when(a.start + a.secs);
    f.write(lapDef, {
      254: i, 253: at(to), 0: 9, 1: 1, 2: at(from), 7: (to - from) * 1000, 8: a.movSecs * 1000, 9: a.dist * 100,
      15: avgHr(a), 16: a.hrMax || undefined, 17: avgCad(a), 19: avgPower(a), 20: a.pwN ? a.pwMax : undefined, 24: last ? 7 : 0, 25: SPORT_CYCLING, 33: normPower(a),
    }, own ? effectiveValues(effective(effPower(a), a.movSecs, ftp)) : []);
  };
  r.laps.forEach((a, i) => lap(a, i, i === r.laps.length - 1));
  const m = r.summary;
  f.write(sessionDef, {
    254: 0, 253: at(end), 0: 8, 1: 1, 2: at(0), 5: SPORT_CYCLING, 6: 0, 7: end * 1000, 8: m.movSecs * 1000, 9: m.dist * 100,
    11: m.kj, 16: m.hrAvg, 17: m.hrMax, 18: m.cadAvg, 20: m.pAvg, 21: m.pMax, 22: m.asc, 23: m.desc, 25: 0, 26: Math.max(1, r.laps.length), 28: 0,
    34: m.np, 35: m.load != null ? m.load * 10 : undefined, 36: m.intensity != null ? m.intensity * 1000 : undefined, 45: m.ftp > 0 ? m.ftp : undefined,
  }, own ? effectiveValues(effective(m.ep, m.movSecs, ftp)) : []);
  const offset = -new Date(r.start).getTimezoneOffset() * 60;
  f.write(ACTIVITY, { 253: at(end), 0: m.movSecs * 1000, 1: 1, 2: 0, 3: 26, 4: 1, 5: at(end) + offset });
  return f.finish();
}

/** A file name that sorts by date and says what it is. */
export function fitName(r: RideRecord): string {
  const d = new Date(r.start);
  const p = (x: number) => String(x).padStart(2, '0');
  return `Antogo ride ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.fit`;
}
