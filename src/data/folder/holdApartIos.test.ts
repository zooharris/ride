import 'fake-indexeddb/auto';
import * as fs from 'node:fs';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A folder newly chosen on iPhone and iPad is held apart from the folder in use until it is taken up (18 Dec 2026), as
 * on the Mac. Before, the iPhone and iPad app's own side took the new folder at once, so a folder that failed its check
 * left a device that was in step holding no folder, and a round in the background could write to the new folder while
 * it was being checked.
 *
 * The pages reach the app's own side through the real adapter in src/shell.ts; the Swift side (AntogoFolder in
 * ios/App/App/SceneDelegate.swift) is stood in for here, over real folders on disk: one bookmark per hold, kept under
 * its own key, as UserDefaults keeps them; 'adopt' moves the 'next' bookmark to the folder in use and lets 'next' go.
 */
const defaults = new Map<string, string>();                     // key -> folder (a bookmark, resolved)
const KEYS: Record<string, string> = { main: 'antogo.devicesFolder.bookmark', next: 'antogo.devicesFolder.next.bookmark', probe: 'antogo.devicesFolder.check.bookmark' };
let pick: string | null = null;
let adoptAbsent = false;
const calls: string[] = [];
const keyOf = (o?: { slot?: string }) => KEYS[o?.slot === 'probe' || o?.slot === 'next' ? o.slot : 'main'];
const reject = (message: string, code: string) => Object.assign(new Error(message), { code });
const service = (p: string) => (p.includes('com~apple~CloudDocs') ? 'iCloud Drive' : /dropbox/i.test(p) ? 'Dropbox' : '');
const root = (o?: { slot?: string }) => { const r = defaults.get(keyOf(o)); if (!r) throw reject('You have not chosen your Antogo folder on this device yet.', 'unreachable'); return r; };
const swift = {
  addListener: async () => ({ remove: async () => undefined }),          // the Bluetooth bridge listens; nothing is said here
  async folderChoose(o: { slot?: string }) { calls.push(`choose:${o.slot ?? ''}`); if (!pick) return { chosen: false }; defaults.set(keyOf(o), pick); return { chosen: true, label: basename(pick), service: service(pick) }; },
  async folderHeld(o: { slot?: string }) { const r = defaults.get(keyOf(o)); return r ? { held: true, label: basename(r), service: service(r) } : { held: false }; },
  async folderForget(o: { slot?: string }) { calls.push(`forget:${o.slot ?? ''}`); defaults.delete(keyOf(o)); },
  get folderAdopt() {
    if (adoptAbsent) return undefined;
    return async () => {
      calls.push('adopt');
      const mark = defaults.get(KEYS.next);
      if (!mark) throw reject('The folder you chose is no longer available. Choose your Antogo folder again.', 'unreachable');
      defaults.set(KEYS.main, mark); defaults.delete(KEYS.next);
      return { held: true, label: basename(mark), service: service(mark) };
    };
  },
  async folderList(o: { dir: string; slot?: string }) { const d = join(root(o), o.dir); return { entries: fs.existsSync(d) ? fs.readdirSync(d).map((name) => ({ name })) : [] }; },
  async folderRead(o: { path: string; slot?: string }) { const f = join(root(o), o.path); return fs.existsSync(f) ? { found: true, text: fs.readFileSync(f, 'utf8') } : { found: false }; },
  async folderWrite(o: { path: string; text: string; slot?: string }) { calls.push(`write:${o.slot ?? ''}`); const f = join(root(o), o.path); mkdirSync(join(f, '..'), { recursive: true }); fs.writeFileSync(f, o.text); },
};
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => swift,
}));

const { db, getSetting } = await import('../db');
const { chooseFolder, heldFolder, notTakenUp, takeUpFolder } = await import('./hold');
const { appKind } = await import('../../shell');

let home: string;
const icloud = () => join(home, 'Mobile Documents/com~apple~CloudDocs/Antogo');
const dropbox = () => join(home, 'File Provider Storage/Dropbox/Antogo Rides');
beforeEach(async () => {
  await db.delete(); await db.open();
  defaults.clear(); calls.length = 0; adoptAbsent = false;
  home = mkdtempSync(join(tmpdir(), 'antogo-ios-'));
  mkdirSync(icloud(), { recursive: true }); mkdirSync(dropbox(), { recursive: true });
  vi.stubGlobal('window', {});
});

describe('a folder newly chosen on iPhone and iPad', () => {
  it('is the iPhone and iPad app talking', () => { expect(appKind()).toBe('ios'); });

  it('is held apart until taken up; then it is the folder in use, kept as before', async () => {
    pick = icloud();
    const first = await chooseFolder();
    expect(calls).toEqual(['choose:next']);
    expect(defaults.get(KEYS.main)).toBeUndefined();
    expect(defaults.get(KEYS.next)).toBe(icloud());
    expect(await heldFolder()).toBeNull();
    const store = await takeUpFolder(first!);
    expect(await store.label()).toBe('Antogo');
    expect(defaults.get(KEYS.main)).toBe(icloud());
    expect(defaults.has(KEYS.next)).toBe(false);
    // What this device keeps about the folder is in the shape it always had: build 451 reads it as before.
    expect(await getSetting('folderHold', null)).toEqual({ way: 'app', label: 'Antogo', service: 'iCloud Drive' });
    expect(await (await heldFolder())!.label()).toBe('Antogo');
  });

  it('not taken up (a failed check, no backup saved), it is let go: the device keeps the folder it had, and nothing reaches the new one', async () => {
    pick = icloud();
    await takeUpFolder((await chooseFolder())!);
    pick = dropbox();
    const other = await chooseFolder();
    expect(other!.service).toBe('Dropbox');
    // While the rider decides, the folder in use is still the one held: a round in the background writes to it only.
    expect(defaults.get(KEYS.main)).toBe(icloud());
    const during = await heldFolder();
    expect(await during!.label()).toBe('Antogo');
    await during!.write('devices/a.json', '{}');
    expect(fs.readdirSync(dropbox())).toEqual([]);
    await notTakenUp(other!);
    expect(defaults.get(KEYS.main)).toBe(icloud());
    expect(defaults.has(KEYS.next)).toBe(false);
    expect(calls).not.toContain('forget:');                    // the folder in use is never let go
    const held = await heldFolder();
    expect(await held!.label()).toBe('Antogo');
    await held!.write('x.json', '{}');
    expect(fs.existsSync(join(icloud(), 'x.json'))).toBe(true);
    expect(fs.readdirSync(dropbox())).toEqual([]);
  });

  it('the folder check reaches the new folder through its own hold, and the folder in use is untouched until taken up', async () => {
    pick = icloud();
    await takeUpFolder((await chooseFolder())!);
    pick = dropbox();
    const other = await chooseFolder();
    await other!.write('check.txt', 'x');
    expect(calls.filter((c) => c.startsWith('write'))).toEqual(['write:next']);
    expect(fs.existsSync(join(dropbox(), 'check.txt'))).toBe(true);
    expect(fs.existsSync(join(icloud(), 'check.txt'))).toBe(false);
    const now = await takeUpFolder(other!);
    expect(await now.label()).toBe('Antogo Rides');
    expect(defaults.get(KEYS.main)).toBe(dropbox());
    await now.write('y.json', '{}');
    expect(fs.existsSync(join(dropbox(), 'y.json'))).toBe(true);
  });

  it('closing Apple\'s Files window without choosing changes nothing', async () => {
    pick = icloud();
    await takeUpFolder((await chooseFolder())!);
    pick = null;
    expect(await chooseFolder()).toBeNull();
    expect(defaults.get(KEYS.main)).toBe(icloud());
    expect(await (await heldFolder())!.label()).toBe('Antogo');
  });

  it('a copy of the app\'s own side that cannot take the folder up refuses in words, and the folder in use stays', async () => {
    pick = icloud();
    await takeUpFolder((await chooseFolder())!);
    adoptAbsent = true;
    pick = dropbox();
    const other = await chooseFolder();
    await expect(takeUpFolder(other!)).rejects.toThrow(/Update/);
    expect(defaults.get(KEYS.main)).toBe(icloud());
    expect(await (await heldFolder())!.label()).toBe('Antogo');
  });
});
