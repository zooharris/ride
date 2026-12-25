import { useEffect, useRef, useState } from 'preact/hooks';
import { db, getSetting } from '../data/db';
import { later, type Later } from '../data/background';
import type { AssessmentInput, PowerCurve as Efforts } from '../engine/assessment';
import { hasRidePower } from '../engine/metrics';
import type { Ride } from '../engine/types';
import { addDays, today } from '../engine/load';
import { BESTS_DAYS } from '../engine/bests';
import { buildPowerCurves, curveContext, curvesRunning, mayHoldSpike } from './powerCurves';
import { findWorkout, notify, type AppData } from './store';

/**
 * The rider's best efforts as every screen and the plan read them (24 Dec 2026): Antogo's own record of each ride,
 * kept up to date as rides arrive by whatever way (engine/bests), and what Intervals.icu works out only until every recent
 * ride has been read.
 */
export type Bests = Pick<AssessmentInput, 'record' | 'powerCurve' | 'reading'>;

export async function readBests(): Promise<Bests> {
  const [record, service] = await Promise.all([db.powerCurves.toArray(), getSetting<{ curve: Efforts } | null>('powerCurve', null)]);
  return { record, ...(service?.curve ? { powerCurve: service.curve } : {}), ...(curvesRunning() ? { reading: true } : {}) };
}

/** Rides looked for once in this visit that had no recording to read: not looked for again until the app opens next. */
const tried = new Set<string>();
const asIs = (r: Ride) => `${r.id}|${hasRidePower(r) ? 'power' : ''}`;
const unread = async (data: AppData, from = ''): Promise<Ride[]> => {
  const record = new Map((await db.powerCurves.toArray()).map((c) => [c.id, c])), read = new Map([...record].map(([id, c]) => [id, c.w.length > 0]));
  // One read before readings no rider made were left out of the bests, and that could hold one, is not read yet (powerCurves).
  const spiky = (r: Ride) => { const c = record.get(r.id); return !!c && !!data.profile && mayHoldSpike(r, c, data.profile); };
  // A ride read before its figures were worked out was not yet known to have power, and is read again.
  return data.rides.filter((r) => r.sport === 'ride' && r.date >= from && !tried.has(asIs(r)) && (hasRidePower(r) ? !read.get(r.id) || spiky(r) : !read.has(r.id)));
};
/**
 * Read the rides that have arrived and are not in the record yet, each looked for once a visit. Ends when they are read,
 * or when no more can be.
 */
export async function keepBests(data: AppData): Promise<void> {
  if (!data.profile) return;
  // A read already under way may have begun before these rides arrived: it ends first.
  await curvesRunning()?.catch(() => undefined);
  const missing = await unread(data);
  if (!missing.length) return;
  const stop = buildPowerCurves(data.rides, () => {}, curveContext(data.profile, data.planned, (id) => findWorkout(data.mine, id)));
  try { await curvesRunning(); } finally { stop(); }
  const asked = new Set(missing.map(asIs));
  for (const r of await unread(data)) if (asked.has(asIs(r))) tried.add(asIs(r));
  notify();
}

/** How long a plan being built waits for rides still being read. The newest are read first. */
const WAIT_MS = 15_000;
/** The best efforts for a plan about to be built: rides that have just arrived are read first. */
export async function bestsForPlan(data: AppData): Promise<Bests> {
  const from = addDays(today(), -BESTS_DAYS), until = performance.now() + WAIT_MS;
  if ((await unread(data, from)).length) {
    let ended = false;
    void keepBests(data).catch(() => undefined).finally(() => { ended = true; });
    while (!ended && performance.now() < until && (await unread(data, from)).length) await new Promise((r) => setTimeout(r, 100));
  }
  return readBests();
}

/** The same, for a screen: read again as rides are read. */
export function useBests(data: AppData): Bests {
  const [bests, setBests] = useState<Bests>({});
  useEffect(() => {
    let alive = true;
    const load = (): void => {
      void readBests().then((b) => { if (alive) setBests(b); }).catch(() => {});
      void curvesRunning()?.finally(() => { if (alive) load(); }).catch(() => {});
    };
    load();
    return () => { alive = false; };
  }, [data.rides]);
  return bests;
}

/** Rides are read soon after they arrive, however they came: the app's one place that watches for them. */
export function useKeepBests(data: AppData): void {
  const waiting = useRef<Later | null>(null);
  useEffect(() => {
    if (!data.loaded || !data.profile || !data.rides.length) return;
    waiting.current?.cancel();
    waiting.current = later(() => keepBests(data), 2500);
    return () => waiting.current?.cancel();
  }, [data.rides, data.loaded, !!data.profile]);
}
