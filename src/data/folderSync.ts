import { RIDE_TABLES } from './marks';
import { BIKE_COMPUTER_NAME, isBikeComputer } from '../appName';
import { db, getSetting, setSetting } from './db';
import { DEVICE_VIA, deviceId, deviceName, localDoc, mergeRemote, newTally, tellDeviceSync, type SyncDoc, type Tally } from './devicesync';
import { checkName, checkText, devicesWords, type KnownDevice } from './deviceWords';
import { APP_NAME } from '../appName';
import { FolderFault, type FaultKind, type FolderStore } from './folder/store';

/**
 * Keeping the rider's devices in step through a folder (Build B, stage one, 2 Dec 2026).
 *
 * The rider picks a folder in cloud storage they already have; each of their devices picks the same one. In it:
 *
 *   antogo-folder.json         says the folder is Antogo's, and which layout it uses
 *   devices/<device>.json      one file per device: that device's plan, calendar, settings, corrections and thresholds
 *   checks/<device>.txt        the folder check's own small file
 *
 * A device writes only its own file and reads the others'. So the storage service never holds two versions of one
 * file to reconcile; the combining is done here, by the same rule the note used (the later change to any one thing
 * wins, a deletion travels as a marker), which is tested. Every device keeps its complete store: the folder is one
 * more copy, never the only one. Keys never go into the folder.
 */
export const LAYOUT = 1;
export const MARK_FILE = 'antogo-folder.json';
export const DEVICES_DIR = 'devices';
export const CHECKS_DIR = 'checks';
/** More removals than this in one round, and the round stops and asks before removing anything. */
export const REMOVALS_ASKED_ABOVE = 5;

export interface FolderProblem { file: string; kind: FaultKind | 'conflict'; device?: string }
export interface Preview {
  /** The devices whose files are in the folder, and when each last wrote. */
  devices: Array<{ id: string; name?: string; at: string }>;
  /** What joining would add here, change here and remove here, by kind of thing; and whether this device has anything the folder lacks. */
  added: Record<string, number>; changed: Record<string, number>; removed: Record<string, number>;
  adds: boolean;
}
export interface FolderState {
  /** The folder's name, as the rider knows it. */
  label?: string;
  /** When this device joined the folder (combined with what it held, or found it empty). */
  joined?: string;
  last?: string; pushed?: string;
  /** A fingerprint of what this device last wrote, so nothing is written when nothing changed. */
  wrote?: string;
  devices?: Array<{ id: string; name?: string; at: string }>;
  /** A fault with the folder itself, in a kind the app has words for. */
  fault?: { kind: FaultKind; at: string; message: string };
  /** Files that could not be used this round; the round carried on without them. */
  problems?: FolderProblem[];
  /** The folder holds other devices' data and the rider has not yet said whether this device joins it. */
  waiting?: Preview;
  /** Other devices' files are listed in the folder but have not arrived here, and this device has not joined: it waits, so the rider sees what joining would do. */
  arriving?: string[];
  /** A round would have removed more than a few things here; nothing was removed, and the rider is asked. */
  held?: { removed: Record<string, number>; at: string };
}
export const FOLDER_STATE = 'folderSync';
export const folderState = async (): Promise<FolderState> => (await getSetting<FolderState | null>(FOLDER_STATE, null)) ?? {};

const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
/** A short fingerprint of a text (FNV-1a), enough to tell "the same as I last wrote" from "changed". */
function print(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${text.length}:${(h >>> 0).toString(16)}`;
}
/** A device's file name. Anything else in the devices folder that still reads as a device's data is a copy the storage service made. */
const fileOf = (id: string) => `${id}.json`;
const isOwnName = (name: string) => /^[A-Za-z]+-[a-z0-9]{4}\.json$/.test(name);

function parseDoc(text: string, file: string): SyncDoc {
  let doc: SyncDoc;
  try { doc = JSON.parse(text) as SyncDoc; } catch { throw new FolderFault('arriving', 'This file is not whole yet.', file); }
  if (!doc || typeof doc !== 'object' || doc.app !== APP_NAME) throw new FolderFault('unreadable', 'This file is not one of Antogo\'s.', file);
  // A copy that keeps less than this one (the bike computer holds no calendar of its own) says nothing about the
  // parts it lacks: they read as empty, which combines as "nothing to add", never as "remove".
  for (const part of ['settings', 'workouts', 'planned'] as const) if (!Array.isArray(doc[part])) (doc as unknown as Record<string, unknown>)[part] = [];
  if (!doc.tombstones) doc.tombstones = [];
  return doc;
}

/** Every other device's data in the folder, with whatever could not be read set aside and named. */
async function readOthers(store: FolderStore, me: string): Promise<{ docs: SyncDoc[]; problems: FolderProblem[]; mineThere: boolean }> {
  const docs: SyncDoc[] = [], problems: FolderProblem[] = [];
  const entries = (await store.list(DEVICES_DIR)).filter((e) => !e.dir && /\.json$/i.test(e.name));
  for (const e of entries) {
    if (e.name === fileOf(me)) continue;
    const file = `${DEVICES_DIR}/${e.name}`;
    try {
      const text = await store.read(file);
      if (text == null) continue;
      const doc = parseDoc(text, file);
      // A copy the storage service made of this device's own file (two versions it could not reconcile): read like any
      // other, since the later change to each thing wins whichever file holds it, and named so the rider can clear it.
      if (!isOwnName(e.name) || (doc.device && fileOf(doc.device) !== e.name)) problems.push({ file: e.name, kind: 'conflict', device: doc.device });
      if (doc.device === me && isOwnName(e.name)) continue;
      docs.push(doc);
    } catch (err) {
      if (err instanceof FolderFault && (err.kind === 'arriving' || err.kind === 'unreadable')) problems.push({ file: e.name, kind: err.kind });
      else throw err;
    }
  }
  return { docs, problems, mineThere: entries.some((e) => e.name === fileOf(me)) };
}

class Undo extends Error {}
const TABLES = () => [db.profile, db.settings, db.workouts, db.planned, db.dayNotes, db.plans, db.activityEdits, db.tombstones, ...RIDE_TABLES()];
/**
 * Combine the other devices' data with this one's, as one step that can be taken back: `keep` sees what the combine
 * did and says whether it stands. Used three ways: to preview a first join (never kept), to guard removals (kept
 * unless too many), and for the ordinary round (kept).
 */
async function combine(docs: SyncDoc[], keep: (t: Tally) => boolean): Promise<{ tally: Tally; kept: boolean; localNewer: boolean }> {
  const tally = newTally();
  let localNewer = docs.length === 0, kept = true;
  try {
    await db.transaction('rw', TABLES(), async () => {
      for (const d of docs) { const r = await mergeRemote(d, tally); if (r.localNewer) localNewer = true; }
      if (!keep(tally)) throw new Undo();
    });
  } catch (e) { if (e instanceof Undo) kept = false; else throw e; }
  return { tally, kept, localNewer };
}

const devicesOf = (docs: SyncDoc[]): Array<{ id: string; name?: string; at: string }> => docs.filter((d) => d.device).map((d) => ({ id: d.device!, ...(d.deviceName ? { name: d.deviceName } : isBikeComputer(d.device) ? { name: BIKE_COMPUTER_NAME } : {}), at: d.exportedAt })).sort((a, b) => b.at.localeCompare(a.at));

async function writeMine(store: FolderStore, prev: FolderState, mineThere: boolean): Promise<{ wrote: string; pushed: boolean }> {
  const doc = await localDoc();
  const { exportedAt: _at, ...body } = doc;
  const fp = print(JSON.stringify(body));
  if (fp === prev.wrote && mineThere) return { wrote: fp, pushed: false };
  if (!(await store.list('')).some((e) => e.name === MARK_FILE)) await store.write(MARK_FILE, JSON.stringify({ app: APP_NAME, layout: LAYOUT, made: new Date().toISOString(), about: 'Antogo keeps your devices in step through this folder. Each device writes only its own file in "devices". Nothing here is a key or a password.' }, null, 1));
  await store.write(`${DEVICES_DIR}/${fileOf(doc.device!)}`, JSON.stringify(doc));
  return { wrote: fp, pushed: true };
}

let running: Promise<FolderState> | null = null;
/**
 * One round through the folder: read the other devices' files, combine, and write this device's own when it has
 * changed. Never throws: what happened is kept under `folderSync` for Today and Settings to say.
 *
 * `join`: the rider has answered the preview (or the folder was empty), so a first combine may go ahead.
 * `allowRemovals`: the rider has seen what would be removed and said yes.
 */
export function folderRound(store: FolderStore, opts: { join?: boolean; allowRemovals?: boolean } = {}): Promise<FolderState> {
  if (running) return running;
  running = (async () => {
    const prev = await folderState();
    const now = new Date().toISOString();
    try {
      if ((await getSetting<string | null>(DEVICE_VIA, null)) !== 'folder' && !opts.join) return prev;
      const me = await deviceId();
      const label = await store.label();
      const { docs, problems, mineThere } = await readOthers(store, me);
      // A device that has not joined, finding other devices' data: nothing is combined until the rider has seen
      // what it would do and said so.
      if (!prev.joined && !opts.join && docs.length) {
        const dry = await combine(docs, () => false);
        const state: FolderState = { ...prev, label, fault: undefined, arriving: undefined, problems, devices: devicesOf(docs), waiting: { devices: devicesOf(docs), added: dry.tally.added, changed: dry.tally.changed, removed: dry.tally.removed, adds: dry.localNewer } };
        await setSetting(FOLDER_STATE, state);
        tellDeviceSync();
        return state;
      }
      // A device that has not joined, with another device's file listed but not yet delivered by the storage service
      // (2 Dec 2026: an iPhone joined as if the folder were empty, and its rider never saw what joining would do).
      // It waits, says so, and looks again; the file has been asked for, so it is usually here within a minute.
      const notHere = problems.filter((p) => p.kind === 'arriving').map((p) => p.file);
      if (!prev.joined && !opts.join && notHere.length) {
        const state: FolderState = { ...prev, label, fault: undefined, problems, devices: [], waiting: undefined, arriving: notHere };
        await setSetting(FOLDER_STATE, state);
        tellDeviceSync();
        return state;
      }
      const first = !prev.joined;
      // Removals are guarded: more than a few in one round, and nothing is removed until the rider has said so. A
      // first join is never held here; its preview has already shown what it removes.
      const r = await combine(docs, (t) => first || !!opts.allowRemovals || total(t.removed) <= REMOVALS_ASKED_ABOVE);
      if (!r.kept) {
        const state: FolderState = { ...prev, label, last: now, fault: undefined, arriving: undefined, problems, devices: devicesOf(docs), held: { removed: r.tally.removed, at: now } };
        await setSetting(FOLDER_STATE, state);
        tellDeviceSync();
        return state;
      }
      const w = await writeMine(store, prev, mineThere);
      const state: FolderState = { label, joined: prev.joined ?? now, last: now, pushed: w.pushed ? now : prev.pushed, wrote: w.wrote, devices: devicesOf(docs), ...(problems.length ? { problems } : {}) };
      await setSetting(FOLDER_STATE, state);
      if (total(r.tally.added) + total(r.tally.changed) + total(r.tally.removed) || prev.waiting || prev.held || prev.fault || first) tellDeviceSync();
      return state;
    } catch (e) {
      const kind: FaultKind = e instanceof FolderFault ? e.kind : 'unreachable';
      const state: FolderState = { ...prev, fault: { kind, at: now, message: (e as Error).message } };
      await setSetting(FOLDER_STATE, state).catch(() => {});
      if (!prev.fault || prev.fault.kind !== kind) tellDeviceSync();
      return state;
    } finally { running = null; }
  })();
  return running;
}

/** Leave the folder: this device stands alone with everything it holds. Its file stays in the folder for the others. */
export async function leaveFolder(): Promise<void> {
  await setSetting(FOLDER_STATE, {});
  tellDeviceSync();
}

// ---- the folder check ----------------------------------------------------------------------------------------------

export interface CheckStep { step: 'write' | 'read' | 'list' | 'hold' | 'others'; ok: boolean; words: string }
/**
 * A short check of a folder, run when one is chosen and whenever the rider asks: can this device write a file there,
 * read it back, see it listed, keep hold of the folder as a fresh start of the app would, and see the files other
 * devices left by the same check. This is how any rider finds out whether their storage works with Antogo on this
 * device, in plain words, before trusting it with anything.
 *
 * The other devices are named as their riders named them (10 Dec 2026): from the name each leaves in its check file,
 * or else the name in its file of data, as this device last read it; never by their codes (see deviceWords).
 */
export async function folderCheck(store: FolderStore): Promise<CheckStep[]> {
  const out: CheckStep[] = [];
  const me = await deviceId();
  const file = `${CHECKS_DIR}/${me}.txt`;
  const text = checkText(me, await deviceName());
  const say = (step: CheckStep['step'], ok: boolean, words: string) => { out.push({ step, ok, words }); return ok; };
  const why = (e: unknown) => (e as Error).message || 'No reason was given.';
  try { await store.write(file, text); say('write', true, 'A file was written to the folder you chose.'); }
  catch (e) { say('write', false, `A file could not be written to the folder you chose. ${why(e)}`); return out; }
  try { say('read', (await store.read(file)) === text, (await store.read(file)) === text ? 'It was read back unchanged.' : 'It read back differently from what was written.'); }
  catch (e) { say('read', false, `It could not be read back: ${why(e)}`); }
  let listed: string[] = [];
  try { listed = (await store.list(CHECKS_DIR)).map((e) => e.name); say('list', listed.includes(`${me}.txt`), listed.includes(`${me}.txt`) ? 'It is in the list of files in the folder you chose.' : 'It is not in the list of files in the folder you chose.'); }
  catch (e) { say('list', false, `The files in the folder you chose could not be listed. ${why(e)}`); }
  if (store.reopen) {
    try { await store.reopen(); say('hold', (await store.read(file)) === text, 'This device kept its access to the folder you chose, as it must between one opening of the app and the next.'); }
    catch (e) { say('hold', false, `This device could not open the folder you chose a second time. ${why(e)} You would have to choose it each time the app opens.`); }
  }
  const others = listed.filter((n) => n !== `${me}.txt` && /\.txt$/.test(n)).map((n) => n.replace(/\.txt$/, ''));
  const known = new Map(((await folderState()).devices ?? []).map((d) => [d.id, d.name]));
  const named: KnownDevice[] = [];
  for (const id of others) {
    let name: string | undefined;
    try { name = checkName(await store.read(`${CHECKS_DIR}/${id}.txt`)); } catch { /* not here yet: named as last known */ }
    named.push({ id, name: name ?? known.get(id) });
  }
  say('others', true, others.length ? `Seen here from your other devices: ${devicesWords(named)}.` : 'No other device has checked the folder you chose yet. Run the check on another device too, and then here again, so that each shows the other.');
  return out;
}
