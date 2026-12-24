import { db, getSetting, setSetting, riderProfile } from './db';
import { deviceId } from './devicesync';
import { nameOf } from './folderRides';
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
interface Entry { name: string; writer: string; date: string }

export async function healthPass(store: FolderStore): Promise<{ put: number; taken: number; waiting: number }> {
  const me = await deviceId();
  const seen = new Set((await getSetting<{ seen: string[] } | null>(SEEN, null))?.seen ?? []);
  let put = 0, taken = 0, waiting = 0;
  const there = new Set((await store.list(HEALTH_DIR)).filter((e) => !e.dir).map((e) => e.name));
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
  if (mine.length) {
    const index = JSON.stringify({ app: 'Antogo', device: me, files: mine });
    const was = await store.read(`${HEALTH_DIR}/${me}.json`).catch(() => null);
    if (was == null || JSON.stringify(JSON.parse(was).files) !== JSON.stringify(mine)) await store.write(`${HEALTH_DIR}/${me}.json`, JSON.stringify({ ...JSON.parse(index), at: new Date().toISOString() }));
  }
  // ---- the others' ----
  const { bringIn } = await import('../health');
  const profile = (await riderProfile()) ?? undefined;
  for (const name of there) {
    if (!/\.json$/i.test(name) || name === `${me}.json`) continue;
    let entries: Entry[];
    try { entries = (JSON.parse((await store.read(`${HEALTH_DIR}/${name}`)) ?? '{}') as { files?: Entry[] }).files ?? []; }
    catch (e) { if (e instanceof FolderFault || e instanceof SyntaxError) { waiting++; continue; } throw e; }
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
