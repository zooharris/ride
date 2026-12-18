import { appFolder, appKind, type FolderSlot, type HeldFolder } from '../../shell';
import { getSetting, setSetting } from '../db';
import { FolderFault, type FaultKind, type FolderEntry, type FolderStore } from './store';

/**
 * This device's hold on the folder the rider chose (2 Dec 2026). Three ways, one per kind of device:
 *
 * - The Mac app and the iPhone and iPad app: the app's own side chooses the folder in the system's own window and
 *   keeps hold of it.
 * - A browser on a computer that can hold a folder (Chrome, Edge): the browser's own hold, kept in this device's
 *   store. The browser may ask the rider to allow it again when the app is next opened.
 * - Any other browser (Safari, Firefox, every browser on a phone): it cannot hold a folder, and the app says so.
 */
export type FolderWay = 'app' | 'browser' | 'none';
export function folderWay(): FolderWay {
  if (appFolder()) return 'app';
  if (appKind()) return 'none';                                    // an installed copy from before the folder
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function' ? 'browser' : 'none';
}
/** Why a folder is not offered here, in words for the page; undefined where it is. */
export function whyNoFolder(): string | undefined {
  const way = folderWay();
  if (way !== 'none') return undefined;
  if (appKind()) return 'This copy of the app is from before folders. Update it, and the choice appears here.';
  return 'This browser cannot keep hold of a folder, so a folder cannot be offered here. Chrome and Edge on a computer can; so can the Antogo apps for Mac, iPhone and iPad.';
}

const HOLD = 'folderHold';
const FAULTS = new Set<FaultKind>(['unreachable', 'permission', 'arriving', 'unreadable', 'unwritable']);
const fault = (kind: string, message: string) => new FolderFault(FAULTS.has(kind as FaultKind) ? kind as FaultKind : 'unreachable', message);

// ---- the installed apps --------------------------------------------------------------------------------------------

function appStore(held: HeldFolder, slot: FolderSlot = 'main'): FolderStore {
  const ask = appFolder()!;
  const value = async <T>(p: Promise<{ ok: true; value: T } | { ok: false; kind: string; message: string }>): Promise<T> => { const r = await p; if (!r.ok) throw fault(r.kind, r.message); return r.value; };
  let name = held.label;
  return {
    service: (['iCloud Drive', 'Dropbox', 'OneDrive', 'Google Drive', 'none', 'unknown'] as unknown[]).includes(held.service) ? held.service : undefined,
    label: async () => name,
    list: (dir) => value(ask('list', dir, undefined, slot)) as Promise<FolderEntry[]>,
    read: (path) => value(ask('read', path, undefined, slot)),
    write: async (path, text) => { await value(ask('write', path, text, slot)); },
    readBytes: async (path) => { const b = await value(ask('readBytes', path, undefined, slot)); return b ? new Uint8Array(b) : null; },
    writeBytes: async (path, bytes) => { await value(ask('writeBytes', path, bytes, slot)); },
    reopen: async () => { const again = await value(ask('held', undefined, undefined, slot)); if (!again) throw fault('unreachable', 'The folder is no longer held.'); name = again.label; },
  };
}

// ---- a browser that can hold a folder ------------------------------------------------------------------------------

interface DirHandle {
  name: string;
  queryPermission(o: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission(o: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(t: string): Promise<void>; close(): Promise<void> }> }>;
  values(): AsyncIterable<{ kind: 'file' | 'directory'; name: string; getFile?: () => Promise<File> }>;
}
const missing = (e: unknown) => (e as { name?: string }).name === 'NotFoundError';
const parts = (path: string) => path.split('/').filter(Boolean);

function browserStore(first: DirHandle, probe = false): FolderStore {
  let root = first;
  const allowed = async () => {
    let p: string;
    try { p = await root.queryPermission({ mode: 'readwrite' }); } catch { throw fault('unreachable', 'The folder cannot be found. It may have been moved or renamed.'); }
    if (p !== 'granted') throw fault('permission', 'This browser must be allowed into the folder again.');
  };
  const dirOf = async (segs: string[], create: boolean): Promise<DirHandle | null> => {
    let d = root;
    for (const s of segs) {
      try { d = await d.getDirectoryHandle(s, { create }); } catch (e) { if (missing(e)) return null; throw fault(create ? 'unwritable' : 'unreachable', (e as Error).message); }
    }
    return d;
  };
  return {
    label: async () => root.name,
    async list(dir) {
      await allowed();
      const d = await dirOf(parts(dir), false);
      if (!d) return [];
      const out: FolderEntry[] = [];
      try {
        for await (const e of d.values()) {
          if (e.name.startsWith('.') || e.name.endsWith('.tmp') || e.name.endsWith('.crswap')) continue;
          if (e.kind === 'directory') { out.push({ name: e.name, dir: true }); continue; }
          const f = await e.getFile?.().catch(() => null);
          out.push({ name: e.name, ...(f ? { size: f.size, modified: f.lastModified } : {}) });
        }
      } catch (e) { throw fault('unreachable', `The folder's files cannot be listed: ${(e as Error).message}`); }
      return out;
    },
    async read(path) {
      await allowed();
      const segs = parts(path), name = segs.pop()!;
      const d = await dirOf(segs, false);
      if (!d) return null;
      try { return await (await (await d.getFileHandle(name)).getFile()).text(); }
      catch (e) { if (missing(e)) return null; throw fault('arriving', `This file cannot be read yet: ${(e as Error).message}`); }
    },
    async write(path, text) {
      await allowed();
      const segs = parts(path), name = segs.pop()!;
      const d = await dirOf(segs, true);
      try { const w = await (await d!.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); }
      catch (e) { throw fault('unwritable', `The folder cannot be written to: ${(e as Error).message}`); }
    },
    async readBytes(path) {
      await allowed();
      const segs = parts(path), name = segs.pop()!;
      const d = await dirOf(segs, false);
      if (!d) return null;
      try { return new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer()); }
      catch (e) { if (missing(e)) return null; throw fault('arriving', `This file cannot be read yet: ${(e as Error).message}`); }
    },
    async writeBytes(path, bytes) {
      await allowed();
      const segs = parts(path), name = segs.pop()!;
      const d = await dirOf(segs, true);
      try { const w = await (await d!.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes as unknown as string); await w.close(); }
      catch (e) { throw fault('unwritable', `The folder cannot be written to: ${(e as Error).message}`); }
    },
    async reopen() {
      // A folder only being checked is not kept: whether the browser can keep a hold is shown by the folder in use.
      if (probe) { await allowed(); return; }
      const kept = await keptHandle();
      if (!kept) throw fault('unreachable', 'The folder is no longer held.');
      root = kept;
      await allowed();
    },
  };
}

/**
 * A browser's hold on a folder is kept in a small store of its own, beside the app's: it is the browser's own object,
 * not data, and is put away and taken out whole, never read into or compared (2 Dec 2026).
 */
const KEEP_DB = 'antogo-folder';
function keepStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((done, fail) => {
    const open = indexedDB.open(KEEP_DB, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('hold'); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction('hold', mode);
      const r = work(t.objectStore('hold'));
      t.oncomplete = () => { open.result.close(); done(r ? r.result : undefined); };
      t.onerror = () => { open.result.close(); fail(t.error); };
    };
  });
}
/**
 * For the app's own journeys only: the test browser stands a private folder in for a chosen one, and that browser
 * cannot take such a hold back out of its store. A journey may supply its own keeper; nothing else ever does.
 */
interface Keeper { put(h: DirHandle): Promise<void>; get(): Promise<DirHandle | undefined>; drop(): Promise<void> }
const testKeeper = (): Keeper | undefined => (globalThis as unknown as { __antogoFolderKeeper?: Keeper }).__antogoFolderKeeper;
const keepHandle = async (h: DirHandle) => { const k = testKeeper(); if (k) return k.put(h); await keepStore('readwrite', (s) => { s.put(h, 'folder'); }); };
const keptHandle = async () => { const k = testKeeper(); if (k) return k.get(); return keepStore<DirHandle>('readonly', (s) => s.get('folder') as IDBRequest<DirHandle>).catch(() => undefined); };
const dropHandle = async () => { const k = testKeeper(); if (k) return k.drop(); await keepStore('readwrite', (s) => { s.delete('folder'); }).catch(() => undefined); };

// ---- choosing, holding, letting go ---------------------------------------------------------------------------------

/**
 * A folder newly chosen, held apart from the one in use until it is taken up (15 Dec 2026): in the Mac app, by the app's
 * own side ('next'); in a browser, by this page. The iPhone and iPad app's own side has no such hold yet: there the
 * folder chosen is held at once, as before.
 */
const chosen = new WeakMap<FolderStore, { way: 'app' } | { way: 'browser'; handle: DirHandle }>();

/**
 * Ask the rider to choose the folder, in the system's own window. Null when they close it without choosing. On the Mac
 * and in a browser the folder in use is left as it is until `takeUpFolder`; `notTakenUp` lets the new one go.
 */
export async function chooseFolder(): Promise<FolderStore | null> {
  const way = folderWay();
  if (way === 'app') {
    const apart = appKind() === 'mac';
    const r = await appFolder()!('choose', undefined, undefined, apart ? 'next' : 'main');
    if (!r.ok) throw fault(r.kind, r.message);
    if (!r.value) return null;
    if (!apart) { await setSetting(HOLD, { way: 'app', label: r.value.label, ...(r.value.service ? { service: r.value.service } : {}) }); return appStore(r.value); }
    const store = appStore(r.value, 'next');
    chosen.set(store, { way: 'app' });
    return store;
  }
  if (way === 'browser') {
    let handle: DirHandle;
    try { handle = await (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'antogo-devices' }); }
    catch (e) { if ((e as { name?: string }).name === 'AbortError') return null; throw fault('unreachable', (e as Error).message); }
    const store = browserStore(handle, true);
    chosen.set(store, { way: 'browser', handle });
    return store;
  }
  throw fault('unreachable', whyNoFolder() ?? 'A folder cannot be held here.');
}

/** The folder newly chosen becomes the one this device holds. Returns the store to use from now on. */
export async function takeUpFolder(store: FolderStore): Promise<FolderStore> {
  const c = chosen.get(store);
  if (!c) return store;                                            // already held (the iPhone and iPad app)
  chosen.delete(store);
  if (c.way === 'app') {
    const r = await appFolder()!('adopt');
    if (!r.ok) throw fault(r.kind, r.message);
    await setSetting(HOLD, { way: 'app', label: r.value.label, ...(r.value.service ? { service: r.value.service } : {}) });
    return appStore(r.value);
  }
  await keepHandle(c.handle);
  await setSetting(HOLD, { way: 'browser', label: c.handle.name });
  return browserStore(c.handle);
}

/**
 * A folder newly chosen and not taken up (the rider said "Not now", or it failed its check, or no backup was saved): let
 * it go. The folder in use, if any, is left as it was. True when the device still holds the folder it had; false where
 * the folder chosen had already replaced it (the iPhone and iPad app), which is then let go as well.
 */
export async function notTakenUp(store: FolderStore): Promise<boolean> {
  const c = chosen.get(store);
  if (!c) { await forgetFolder(); return false; }
  chosen.delete(store);
  if (c.way === 'app') await appFolder()?.('forget', undefined, undefined, 'next').catch(() => undefined);
  return true;
}

/**
 * Ask for another folder to be checked only (2 Dec 2026): nothing about the folder in use changes, and nothing but
 * the check's own small file is written there. For trying a storage service before trusting it with anything.
 */
export async function chooseFolderToCheck(): Promise<FolderStore | null> {
  const way = folderWay();
  if (way === 'app') {
    const r = await appFolder()!('choose', undefined, undefined, 'probe');
    if (!r.ok) throw fault(r.kind, r.message);
    return r.value ? appStore(r.value, 'probe') : null;
  }
  if (way === 'browser') {
    try { return browserStore(await (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'antogo-check' }), true); }
    catch (e) { if ((e as { name?: string }).name === 'AbortError') return null; throw fault('unreachable', (e as Error).message); }
  }
  throw fault('unreachable', whyNoFolder() ?? 'A folder cannot be held here.');
}

/** The folder this device already holds, or null when none is chosen. Says nothing to the rider. */
export async function heldFolder(): Promise<FolderStore | null> {
  const kept = await getSetting<{ way: 'app' | 'browser'; label: string; service?: HeldFolder['service'] } | null>(HOLD, null);
  if (!kept) return null;
  if (kept.way === 'app') return appFolder() ? appStore({ label: kept.label, service: kept.service }) : null;
  const handle = folderWay() === 'browser' ? await keptHandle() : undefined;
  return handle ? browserStore(handle) : null;
}

/** A browser asks again each time it is opened: this, from a press by the rider, has it ask. True when allowed. */
export async function allowAgain(): Promise<boolean> {
  const kept = await getSetting<{ way: string } | null>(HOLD, null);
  const handle = kept?.way === 'browser' ? await keptHandle() : undefined;
  if (!handle) return true;
  try { return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch { return false; }
}

/** Let go of the folder on this device. Nothing in the folder is touched. */
export async function forgetFolder(): Promise<void> {
  const kept = await getSetting<{ way: string } | null>(HOLD, null);
  if (kept?.way === 'app') await appFolder()?.('forget').catch(() => undefined);
  if (kept?.way === 'browser') await dropHandle();
  await setSetting(HOLD, null);
}
