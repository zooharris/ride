/**
 * A ride's figures as every screen shows them (24 Dec 2026): on the ride screen, on the summary when it ends, and on its
 * activity once it is saved. Its power comes from the one shared calculation (summary.totals), and its load from the one
 * rule that scores every activity (syncService.scoreActivity), with the numbers in force on the ride's day. Before this
 * the ride screen used the FTP in Settings, the summary the FTP the ride was built on, and the activity the day's own,
 * so one ride had three loads. Nothing is worked out on an FTP or a threshold heart rate the rider does not have: the
 * load is then absent, and `waiting` says that it comes with the first one.
 */
import type { Profile, Ride } from '../engine/types';
import { rideLoad, ridePowerIntensity, rideWatts } from '../engine/metrics';
import { onlyKnown, rideFtp } from '../engine/known';
import { scoreActivity } from '../sync/syncService';
import { loadNameOf } from '../ui/activityNumbers';
import { stopsOf, totals, type Totals } from './summary';
import type { Recording } from './types';

export interface Figures extends Omit<Totals, 'tss' | 'intensity' | 'effective'> {
  load?: number;
  /** The load's full name: the leading family's for a ride with power, or the one load's. */
  loadName: string;
  /** Recorded, but there is no FTP or threshold heart rate to score it with yet. */
  waiting?: boolean;
  intensity?: number;
}

/** `live`: still being ridden, so it is not judged too short to count. */
export function rideFigures(rec: Pick<Recording, 'samples' | 'date' | 'events'> & Partial<Pick<Recording, 'id' | 'startedAt' | 'simulated'>>, rider: Profile, o: { live?: boolean } = {}): Figures {
  const profile = onlyKnown(rider);
  const { tss: _tss, intensity: _intensity, effective, ...t } = totals(rec.samples, 0, 0, undefined, 'power', stopsOf(rec.events));
  const powered = rec.samples.reduce((n, s) => n + (s.w != null ? 1 : 0), 0);
  const r = {
    id: rec.id ? `file-${rec.id}` : '', date: rec.date, startTime: rec.startedAt ?? '', name: '', type: 'VirtualRide', sport: 'ride', source: 'file', ownNumbers: true,
    seconds: t.seconds, movingSeconds: t.seconds, elapsedSeconds: t.seconds, distanceM: t.distanceM,
    averagePower: t.avgPower, normalizedPower: t.np, averageHr: t.avgHr, maxHr: t.maxHr,
    ...(effective ? { effectivePower: effective.power, effectiveFrom: 'recording' } : {}),
    ...(powered && t.seconds ? { powerCoverage: Math.round((powered / t.seconds) * 100) / 100 } : {}),
  } as Ride;
  scoreActivity(r, profile, { handMatched: o.live });
  const ftp = rideFtp(r, profile);
  if (ftp > 0 && r.normalizedPower) { r.intensityFactor = r.normalizedPower / ftp; if (r.effectivePower) r.effectiveIntensity = r.effectivePower / ftp; }
  else { delete r.intensityFactor; delete r.effectiveIntensity; }
  // A practice ride counts toward nothing (engine/practice): its summary says 0, as its activity does.
  const load = !t.seconds || (rec.simulated && !o.live) ? 0 : rideLoad(r);
  return { ...t, np: rideWatts(r), load, loadName: loadNameOf(r), intensity: ridePowerIntensity(r), ...(load == null ? { waiting: true } : {}) };
}
