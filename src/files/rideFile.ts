/**
 * A ride brought in as a FIT file (from another bike computer, a watch, or Antogo Cockpit itself). The file's records
 * are played through the same recorder a live ride uses, second by second, so a ride brought in is measured exactly as
 * one recorded here: the same distance, climbing, weighted power and laps.
 */
import { Recorder, toRecord, type RiderConfig, type RideRecord } from '../engine/recorder';
import { fitMs, num, readFit } from './fitRead';

/** A gap longer than this in the file is a pause, not riding. */
export const PAUSE_GAP_S = 10;
const SEMI = 180 / 2 ** 31;

export function readRideFile(bytes: Uint8Array, cfg: RiderConfig): RideRecord {
  const msgs = readFit(bytes);
  const fileId = msgs.find((m) => m.global === 0);
  const type = fileId ? num(fileId, 0) : undefined;
  if (type === 5) throw new Error('That is a workout, not a ride. Add it under Workouts.');
  if (type != null && type !== 4) throw new Error('That FIT file holds no ride.');
  const session = msgs.find((m) => m.global === 18);
  const sport = session ? num(session, 5) : undefined;
  if (sport != null && sport !== 2 && sport !== 0) throw new Error('That activity is not a bike ride.');
  const records = msgs.filter((m) => m.global === 20 && num(m, 253) != null);
  if (records.length < 2) throw new Error('There is no ride recorded in that file.');
  const lapEnds = msgs.filter((m) => m.global === 19).map((m) => num(m, 253)).filter((t): t is number => t != null).sort((a, b) => a - b);

  const rec = new Recorder(cfg);
  // The ride starts when the file says it did (its first record usually comes a second later).
  const first = fitMs(num(records[0], 253)!), said = session ? num(session, 2) : undefined;
  const t0 = said != null && fitMs(said) <= first && first - fitMs(said) < 60000 ? fitMs(said) : first;
  rec.start(t0);
  let prev = t0, lap = 0;
  for (const m of records) {
    const t = fitMs(num(m, 253)!);
    if (t < prev) continue;
    if (t - prev > PAUSE_GAP_S * 1000) { rec.pause(prev + 1000); rec.resume(t); }
    // A lap that ended before this record is marked where it ended (the last lap is closed by the end of the ride).
    while (lap < lapEnds.length - 1 && fitMs(lapEnds[lap]) <= t) { rec.markLap(Math.max(prev, fitMs(lapEnds[lap]))); lap++; }
    const spd = num(m, 73) ?? num(m, 6);
    const alt = num(m, 78) ?? num(m, 2);
    rec.reading(t, { power: num(m, 7), hr: num(m, 3), cad: num(m, 4), wheelSpd: spd != null ? spd / 1000 : undefined });
    const la = num(m, 0), lo = num(m, 1);
    if (la != null && lo != null) rec.fix(t, { lat: la * SEMI, lon: lo * SEMI, alt: alt != null ? alt / 5 - 500 : undefined, acc: 5, vacc: 5, spd: spd != null ? spd / 1000 : undefined });
    prev = t;
  }
  rec.stop(prev + 1000);
  return { ...toRecord(rec), from: 'file' };
}
