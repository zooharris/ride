import { db, getSetting, setSetting, riderProfile } from './db';
import { deviceId } from './devicesync';
import { nameOf } from './folderRides';
import { HEALTH_REMOVED_APPLIED, HEALTH_REMOVED_FOLDER, removedAt, sinceRemoval } from './healthRemoved';
import { FolderFault, type FolderStore } from './folder/store';

/**
 * Activities read from Apple Health, through the folder (11 Dec 2026).
 *
 *   health/<name>              the file Antogo made from the workout (named from its contents, as in rides/)
 *   health/<device>.json       which of them this device put there, and the app or device that wrote each to Health
 *
 * They travel apart from rides/ on purpose: an older copy of Antogo takes in every file in rides/ and could give it
 * to its coach, whatever the rider answered about Apple Health. It never reads health/. A device on this version takes
 * each file in as "Add files" does (the duplicate rule decides whether it is new), and marks it as read from Apple
 * Health, with its writer, so the coach's gate and Sources see it for what it is.
 */
export const HEALTH_DIR = 'health';
const SEEN = 'folderHealth';
/** What stands in a removed workout's file: the folder offers no way to delete one. Shorter than any recording. */
const REMOVED = new TextEncoder().encode('This workout was removed in Antogo.');
interface Entry { name: string; writer: string; date: string }

export async function healthPass(store: FolderStore): Promise<{ put: number; taken: number; waiting: number }> {
  const me = await deviceId();
  const seen = new Set((await getSetting<{ seen: string[] } | null>(SEEN, null))?.seen ?? []);
  let put = 0, taken = 0, waiting = 0;
  const listed = (await store.list(HEALTH_DIR)).filter((e) => !e.dir);
  const there = new Set(listed.filter((e) => /\.json$/i.test(e.name) || e.size !== REMOVED.byteLength).map((e) => e.name));
  const removed = await removedAt(), applied = await getSetting<string | null>(HEALTH_REMOVED_APPLIED, null);
  // The other devices' lists, read once: those written since the removal that stands say which files are current.
  const lists: Entry[][] = [];
  let unread = 0;
  for (const name of [...there]) {
    if (!/\.json$/i.test(name) || name === `${me}.json`) continue;
    try {
      const doc = JSON.parse((await store.read(`${HEALTH_DIR}/${name}`)) ?? '{}') as { files?: Entry[]; healthRemoved?: string };
      if (sinceRemoval(doc.healthRemoved, removed)) lists.push(doc.files ?? []);
    } catch (e) { if (e instanceof FolderFault || e instanceof SyntaxError) { waiting++; unread++; continue; } throw e; }
  }
  // Once for each removal this device has carried out: the files made from the removed workouts are emptied.
  if (applied && !unread && ((await getSetting<string | null>(HEALTH_REMOVED_FOLDER, null)) ?? '') < applied) {
    // Not those another device has read since, nor this one's own.
    const own = await db.files.where('id').anyOf((await db.rides.filter((r) => !!r.health).primaryKeys()) as string[]).toArray();
    const current = new Set([...lists.flat().map((e) => e?.name), ...own.flatMap((f) => (f.bytes ? [nameOf(f.bytes)] : []))]);
    for (const name of [...there]) if (!/\.json$/i.test(name) && !current.has(name)) { await store.writeBytes(`${HEALTH_DIR}/${name}`, REMOVED); there.delete(name); }
    await setSetting(HEALTH_REMOVED_FOLDER, applied);
  }
  // ---- this device's ----
  const rides = await db.rides.filter((r) => !!r.health).toArray();
  const mine: Entry[] = [];
  for (const r of rides) {
    const f = await db.files.get(r.id);
    if (f?.status !== 'kept' || !f.bytes) continue;
    const name = nameOf(f.bytes);
    mine.push({ name, writer: r.health!, date: r.date });
    if (!there.has(name)) { await store.writeBytes(`${HEALTH_DIR}/${name}`, f.bytes); put++; }
    seen.add(name);
  }
  if (mine.length || there.has(`${me}.json`)) {
    const index = JSON.stringify({ app: 'Antogo', device: me, files: mine, ...(applied ? { healthRemoved: applied } : {}) });
    const was = await store.read(`${HEALTH_DIR}/${me}.json`).catch(() => null);
    if (was == null || JSON.stringify(JSON.parse(was).files) !== JSON.stringify(mine) || (JSON.parse(was).healthRemoved ?? null) !== applied) await store.write(`${HEALTH_DIR}/${me}.json`, JSON.stringify({ ...JSON.parse(index), at: new Date().toISOString() }));
  }
  // ---- the others' ----
  const { bringIn } = await import('../health');
  const profile = (await riderProfile()) ?? undefined;
  for (const entries of lists) {
    for (const en of entries.slice(0, 200)) {
      if (!en?.name || seen.has(en.name) || !there.has(en.name)) continue;
      let bytes: Uint8Array | null;
      try { bytes = await store.readBytes(`${HEALTH_DIR}/${en.name}`); }
      catch (e) { if (e instanceof FolderFault && e.kind === 'arriving') { waiting++; continue; } throw e; }
      if (!bytes) continue;
      const r = await bringIn(bytes, typeof en.writer === 'string' ? en.writer.slice(0, 40) : 'Health app', profile, true);
      if (r && r !== 'already') taken++;
      seen.add(en.name);
    }
  }
  await setSetting(SEEN, { seen: [...seen].slice(-20000) });
  return { put, taken, waiting };
}
