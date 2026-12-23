/**
 * Which figures lead in Cockpit (Build 1, Stage 4, 22 Dec 2026), and a ride's figures in them. The choice is Cockpit's
 * own (Settings, Metrics), never taken from the Antogo folder. It decides the ready-made pages, the ride summary, the
 * activity list, a planned workout's load, Home's suggestion and the workout page's "Step so far". Every field of both
 * families can always be put on a page, whatever is chosen here.
 *
 * Rides saved before Cockpit kept Effective Power have none: it is worked out from their second-by-second power, through
 * the same calculation; or, once that detail has been cleared from the phone, from the ride's two totals, as Antogo does.
 */
import type { MetricFamily } from '../cycling/engine/metrics';
import { summaryEffective } from '../cycling/engine/metrics';
import { FirstSeconds, PowerRun, add, addWhole, averageOnly, effectivePower, intensityOf, loadOf, noPower, START_S, type PowerSums } from '../cycling/engine/ridePower';
import type { RideRecord, Samples, Totals } from './recorder';

export type { MetricFamily };
/** The family the rider chose; Antogo's metrics until they choose. */
export const metricsOf = (s: { metrics?: MetricFamily }): MetricFamily => (s.metrics === 'conventional' ? 'conventional' : 'effective');

export interface Figures { power?: number; intensity?: number; load?: number; /** Effective Power worked out from the ride's totals, not its seconds. */ fromTotals?: boolean }
/** The word after a ride's watts, for the figure that leads. */
export const WATTS_WORD: Record<MetricFamily, string> = { effective: 'effective', conventional: 'weighted' };

/** A ride's power read again from its seconds, as the recorder adds it up: the whole ride, and each lap. */
export function readAgain(s: Pick<Samples, 't' | 'pw' | 'mov'>, laps: Array<Pick<Totals, 'start' | 'secs'>>): { ride: PowerSums; laps: PowerSums[] } {
  const run = new PowerRun(), first = new FirstSeconds<PowerSums | undefined>(), ride = noPower(), out = laps.map(noPower);
  let k = 0;
  for (let i = 0; i < s.t.length; i++) {
    if (!s.mov[i] || (i > 0 && s.t[i] - s.t[i - 1] > 1)) run.stop();
    while (k < laps.length - 1 && i >= laps[k].start + laps[k].secs) k++;
    if (!s.mov[i] || s.pw[i] == null || Number.isNaN(s.pw[i])) continue;
    const got = run.second(s.t[i], s.pw[i]);
    if (!got) continue;
    addWhole(ride, got);
    if (out[k]) add(out[k], got.sums);
    for (const owed of first.told(got, out[k])) if (owed.stretch) owed.stretch.e2 += owed.e2;
  }
  if (ride.n < START_S) out.forEach(averageOnly);
  return { ride, laps: out };
}

/** A ride with its Effective figures, and each lap's: the same ride back when it has them, or has no power. */
export function withEffective(r: RideRecord): RideRecord {
  const m = r.summary;
  if (m.ep != null || m.np == null) return r;
  const read = r.samples.t.length ? readAgain(r.samples, r.laps) : undefined, ep = read && effectivePower(read.ride);
  if (!ep) return r;
  return {
    ...r, summary: { ...m, ep, eIntensity: intensityOf(ep, m.ftp), eLoad: loadOf(m.movSecs, ep, m.ftp) },
    laps: r.laps.map((l, i) => (l.pw2 != null ? l : { ...l, pw2: read!.laps[i].e2 })),
  };
}

const worked = new Map<string, Figures>();
/** A ride's power, intensity and load in a family. All empty for a ride with no power. */
export function figuresOf(r: RideRecord, family: MetricFamily): Figures {
  const m = r.summary;
  if (family === 'conventional') return { power: m.np, intensity: m.intensity, load: m.load };
  if (m.ep != null) return { power: m.ep, intensity: m.eIntensity, load: m.eLoad };
  if (m.np == null) return {};
  // Worked out once each time the app is open, since the lists ask for it often.
  const key = `${r.id}|${r.samples.t.length}|${m.ftp}`, had = worked.get(key);
  if (had) return had;
  const now = withEffective(r).summary;
  let out: Figures;
  if (now.ep != null) out = { power: now.ep, intensity: now.eIntensity, load: now.eLoad };
  else if (m.pAvg) { const p = summaryEffective(m.pAvg, m.np); out = { power: p, intensity: intensityOf(p, m.ftp), load: loadOf(m.movSecs, p, m.ftp), fromTotals: true }; }
  else out = {};
  worked.set(key, out);
  return out;
}
