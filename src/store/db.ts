/** Rides kept on this phone, in the browser's own database. One entry per ride, and one for a ride still being recorded. */
import type { RideRecord } from '../engine/recorder';
import type { Route } from '../engine/route';
import type { Basis, Workout } from '../cycling/engine/types';

const NAME = 'antogo-ride', STORE = 'rides', ROUTES = 'routes', WORKOUTS = 'workouts', LIVE = 'live';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 3);
    req.onupgradeneeded = () => { for (const name of [STORE, ROUTES, WORKOUTS]) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const saveRide = (r: RideRecord) => run('readwrite', (s) => s.put(r));
export const deleteRide = (id: string) => run('readwrite', (s) => s.delete(id));
export const getRide = (id: string) => run<RideRecord | undefined>('readonly', (s) => s.get(id));
/** Every finished ride, newest first. */
export async function listRides(): Promise<RideRecord[]> {
  const all = await run<RideRecord[]>('readonly', (s) => s.getAll());
  return all.filter((r) => r.id !== LIVE).sort((a, b) => b.start - a.start);
}

/** The ride being recorded, written every little while so a flat battery or a crash does not lose it. */
export const saveLive = (r: RideRecord) => run('readwrite', (s) => s.put({ ...r, id: LIVE, name: r.id }));
export const clearLive = () => run('readwrite', (s) => s.delete(LIVE));
export async function getLive(): Promise<RideRecord | undefined> {
  const r = await getRide(LIVE);
  return r ? { ...r, id: r.name ?? `ride-${r.start}`, name: undefined } : undefined;
}

/** Routes kept on this phone, newest first. */
export const saveRoute = (r: Route) => run('readwrite', (s) => s.put(r), ROUTES);
export const deleteRoute = (id: string) => run('readwrite', (s) => s.delete(id), ROUTES);
export const getRoute = (id: string) => run<Route | undefined>('readonly', (s) => s.get(id), ROUTES);
export async function listRoutes(): Promise<Route[]> {
  return (await run<Route[]>('readonly', (s) => s.getAll(), ROUTES)).sort((a, b) => b.added - a.added);
}

/** A workout brought in as a file (.zwo, .erg, .mrc, .fit): kept on this phone until the rider deletes it. */
export interface StoredWorkout { id: string; added: number; fileName: string; workout: Workout; basis: Basis; notes?: string[] }
export const saveWorkout = (w: StoredWorkout) => run('readwrite', (s) => s.put(w), WORKOUTS);
export const deleteWorkout = (id: string) => run('readwrite', (s) => s.delete(id), WORKOUTS);
export async function listWorkouts(): Promise<StoredWorkout[]> {
  return (await run<StoredWorkout[]>('readonly', (s) => s.getAll(), WORKOUTS)).sort((a, b) => b.added - a.added);
}
