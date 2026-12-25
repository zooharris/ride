import { db, getSetting, setSetting, riderProfile } from './db';
import { inBackground } from './background';
import { FolderFault, type FolderStore } from './folder/store';

/**
 * Activities through the folder (Build B, stage two, 2 Dec 2026).
 *
 * An activity travels as its original file: the .fit (or .tcx, .gpx) the device or app recorded. Each copy of Antogo
 * puts the files it keeps into the folder, once each, and takes in the files it has not seen:
 *
 *   rides/<year>/<name>          one file per activity
 *
 * A file Antogo puts there is named from its own contents (its size and a fingerprint), so two devices holding the
 * same recording write the same name and the same bytes, and nothing is stored twice. A file put there by anything
 * else, under any name (the rider, another app of the rider's, Antogo Cockpit), is taken in the same way.
 *
 * Taking a file in is the same act as "Add files" on Activities: the duplicate rule decides whether it is an activity
 * already here (its file is then kept with that one) or a new one, and Antogo works its numbers out from the
 * recording. So an activity fetched once, from anywhere, reaches every device, and is stored once on each.
 *
 * Only files travel. An activity this device knows only as a line from a service, with no file kept, stays where it
 * is; each device has those from the service itself.
 */
export const RIDES_DIR = 'rides';
const KEPT = 'folderRides';
/** How much one pass does before it lets the app breathe; the rest follows in further passes. */
const PER_PASS = 12;

interface Kept {
  /** The folder name of each kept file here, by the activity it belongs to, so it is not read again to be named. */
  names: Record<string, string>;
  /** Every file in the folder this device has dealt with: put there, or taken in, or looked at and found not to be an activity. */
  seen: string[];
}
export interface RidesProgress { toSend: number; toTake: number; sent: number; taken: number; waiting: number; running: boolean; fault?: string;
  /** Of those taken in, how many were activities this device did not have. */
  added?: number;
  /** The last time anything moved: kept on screen, so pressing Sync again does not wipe what the rider wanted to read. */
  last?: { sent: number; taken: number; added: number; at: string } }
let progress: RidesProgress = { toSend: 0, toTake: 0, sent: 0, taken: 0, waiting: 0, running: false };
export const ridesProgress = (): RidesProgress => progress;
const watchers = new Set<(p: RidesProgress) => void>();
/** Told as passes go by, for the line in Settings; screens that show activities are told only when some arrived. */
export function watchRides(fn: (p: RidesProgress) => void): () => void { watchers.add(fn); fn(progress); return () => { watchers.delete(fn); }; }
const say = () => watchers.forEach((w) => w(progress));

/** A short fingerprint of a file's bytes (FNV-1a over its start, its end and its length): the same recording gives the same name on every device. */
export function nameOf(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  const mix = (b: number) => { h ^= b; h = Math.imul(h, 0x01000193); };
  const n = bytes.byteLength, edge = 16384;
  for (let i = 0; i < Math.min(n, edge); i++) mix(bytes[i]);
  for (let i = Math.max(edge, n - edge); i < n; i++) mix(bytes[i]);
  const fit = n >= 12 && bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54;
  const gz = n >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  let ext = fit ? 'fit' : gz ? 'fit.gz' : 'bin';
  if (!fit && !gz) { const head = new TextDecoder().decode(bytes.subarray(0, 600)); ext = /<gpx/i.test(head) ? 'gpx' : /TrainingCenterDatabase/i.test(head) ? 'tcx' : 'bin'; }
  return `${n}-${(h >>> 0).toString(16).padStart(8, '0')}.${ext}`;
}

async function listAll(store: FolderStore): Promise<Map<string, string>> {
  const out = new Map<string, string>();                              // name -> path
  for (const y of await store.list(RIDES_DIR)) {
    if (!y.dir) { out.set(y.name, `${RIDES_DIR}/${y.name}`); continue; }
    for (const f of await store.list(`${RIDES_DIR}/${y.name}`)) if (!f.dir) out.set(f.name, `${RIDES_DIR}/${y.name}/${f.name}`);
  }
  return out;
}

let running: Promise<RidesProgress> | null = null;
/**
 * One pass: put up to a dozen of this device's kept files into the folder, and take in up to a dozen it has not seen.
 * Says how much is left; the caller runs it again until nothing is. Never throws.
 */
export function ridesPass(store: FolderStore, onChanged: () => void = () => {}): Promise<RidesProgress> {
  if (running) return running;
  running = (async () => {
    const kept = (await getSetting<Kept | null>(KEPT, null)) ?? { names: {}, seen: [] };
    const seen = new Set(kept.seen);
    let sent = 0, taken = 0, waiting = 0, handled = 0;
    try {
      const there = await listAll(store);
      // ---- put this device's files there ----
      // Only the files of activities that are still here (3 Dec 2026: files left behind by activities since deleted
      // were put in the folder, and the deleted activities came back on the rider's other devices).
      const here = new Set((await db.rides.toCollection().primaryKeys()) as string[]);
      // A file made from an Apple Health workout never goes here (11 Dec 2026): an older copy of Antogo would take it in
      // and could give it to its coach. Such files travel in health/, which only this version reads (folderHealth).
      const fromHealth = new Set([...((await db.rides.filter((r) => !!r.health).primaryKeys()) as string[]), ...((await db.files.filter((f) => !!f.health).primaryKeys()) as string[])]);
      const mine = ((await db.files.where('status').equals('kept').primaryKeys()) as string[]).filter((id) => here.has(id) && !fromHealth.has(id));
      const unnamed = mine.filter((id) => !kept.names[id]);
      const toName = unnamed.slice(0, PER_PASS * 3);
      for (const id of toName) {
        const f = await db.files.get(id);
        if (f?.bytes) kept.names[id] = nameOf(f.bytes);
      }
      const owed = mine.filter((id) => kept.names[id] && !there.has(kept.names[id]) && !seen.has(kept.names[id]));
      for (const id of owed.slice(0, PER_PASS)) {
        const f = await db.files.get(id);
        if (!f?.bytes) continue;
        const name = kept.names[id];
        await store.writeBytes(`${RIDES_DIR}/${(f.date || '').slice(0, 4) || 'undated'}/${name}`, f.bytes);
        seen.add(name); sent++;
      }
      // A file of ours that is already there (another device put the same recording) is dealt with.
      for (const id of mine) { const n = kept.names[id]; if (n && there.has(n)) seen.add(n); }
      // ---- take in what this device has not seen ----
      // The file of an activity the rider deleted is left where it is and never taken in.
      const { ridesRemoved, standing } = await import('./marks');
      const goneNames = new Set(standing(await ridesRemoved()).flatMap((g) => g.files ?? []));
      for (const [name] of there) if (goneNames.has(name)) seen.add(name);
      const fresh = [...there].filter(([name]) => !seen.has(name));
      const added: string[] = [];
      if (fresh.length) {
        const { readActivityFile, NOT_ACTIVITY } = await import('../import/readers');
        const { addActivity } = await import('../import/importer');
        const p = (await riderProfile()) ?? undefined;
        for (const [name, path] of fresh.slice(0, PER_PASS)) {
          let bytes: Uint8Array | null;
          try { bytes = await store.readBytes(path); }
          catch (e) { if (e instanceof FolderFault && e.kind === 'arriving') { waiting++; continue; } throw e; }
          if (!bytes) continue;
          handled++;
          // Whatever name it came under, its own name is now dealt with too, so this device never puts the same
          // recording there a second time under the name it would have given it.
          seen.add(nameOf(bytes));
          let parsed;
          try { parsed = await readActivityFile(name, bytes); } catch { parsed = undefined; }
          // Not an activity, or not readable: looked at once and left alone, never removed.
          if (!parsed || parsed === NOT_ACTIVITY) { seen.add(name); continue; }
          const r = await addActivity(parsed, bytes, p, { defer: true, fromFolder: true });
          if (r !== 'already') added.push(r.id);
          seen.add(name); taken++;
        }
      }
      await setSetting(KEPT, { names: kept.names, seen: [...seen] });
      if (added.length) {
        // Worked out and scored in the background, made one with any second copy, and only then matched to planned
        // sessions (24 Dec 2026): matched first, a second copy could complete another session planned that day.
        const { pairAdded, mergeFileCopies } = await import('../import/importer');
        const { startChangeOver } = await import('../sync/syncService');
        await mergeFileCopies().catch(() => undefined);
        await pairAdded(added).catch(() => undefined);
        inBackground(startChangeOver);
        onChanged();
      }
      const left = { toSend: Math.max(0, owed.length - sent) + Math.max(0, unnamed.length - toName.length), toTake: Math.max(0, fresh.length - handled - waiting) };
      progress = { ...progress, ...left, sent: progress.sent + sent, taken: progress.taken + taken, added: (progress.added ?? 0) + added.length, waiting, running: left.toSend + left.toTake > 0 };
    } catch (e) {
      await setSetting(KEPT, { names: kept.names, seen: [...seen] }).catch(() => undefined);
      progress = { ...progress, running: false, fault: (e as Error).message };
    } finally { running = null; }
    say();
    return progress;
  })();
  return running;
}

let pumping = false;
/** Passes one after another, with a breath between, until nothing is left to send or take. Started after each round through the folder. */
export async function ridesPump(store: FolderStore, onChanged: () => void = () => {}): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    progress = { ...progress, sent: 0, taken: 0, added: 0, fault: undefined };
    for (let i = 0; i < 400; i++) {
      const p = await ridesPass(store, onChanged);
      if (p.fault || p.toSend + p.toTake === 0) break;
      await new Promise((r) => setTimeout(r, 400));
    }
  } finally {
    pumping = false;
    const moved = progress.sent + progress.taken > 0;
    progress = { ...progress, running: false, ...(moved ? { last: { sent: progress.sent, taken: progress.taken, added: progress.added ?? 0, at: new Date().toISOString() } } : {}) };
    say();
  }
}

/** Forget what this device has dealt with in a folder: it has left it, or moved to another. Nothing in any folder is touched. */
export async function forgetRides(): Promise<void> { await setSetting(KEPT, null); progress = { toSend: 0, toTake: 0, sent: 0, taken: 0, waiting: 0, running: false }; say(); }
