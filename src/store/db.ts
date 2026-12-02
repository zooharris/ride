/** Rides kept on this phone, in the browser's own database. One entry per ride, and one for a ride still being recorded. */
import type { RideRecord } from '../engine/recorder';

const NAME = 'antogo-ride', STORE = 'rides', LIVE = 'live';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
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
