import 'fake-indexeddb/auto';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { chooseFolder, heldFolder, notTakenUp, takeUpFolder } from './hold';

/**
 * A folder newly chosen on the Mac is held apart from the folder in use until it is taken up (15 Dec 2026). Before, the
 * Mac's own side took the new folder at once, and "Not now" after the OneDrive or Google Drive warning let it go,
 * leaving a Mac that was in step holding no folder. Here the Mac app's own side (desktop/folder.cjs, as main.cjs wires
 * it) answers the pages, over real folders on disk.
 */
const require = createRequire(import.meta.url);
const { createFolder } = require('../../../desktop/folder.cjs') as { createFolder: (o: object) => Record<string, (...a: unknown[]) => unknown> };

let pick: string | null = null;
let data: string, home: string;
const kept = (name: string) => { try { return JSON.parse(fs.readFileSync(join(data, name), 'utf8')).root as string; } catch { return null; } };

function macSide(kind: 'mac' | 'ios') {
  const make = (file: string) => createFolder({ fs, keptFile: join(data, file), choose: async () => pick, download: () => {} });
  const folders = { main: make('devices-folder'), next: make('devices-folder-next'), probe: make('devices-folder-check') };
  const slot = (s?: string) => (s === 'probe' ? folders.probe : s === 'next' ? folders.next : folders.main);
  const guarded = async (fn: () => unknown) => { try { return { ok: true, value: await fn() }; } catch (e) { return { ok: false, kind: (e as { kind?: string }).kind ?? 'unreachable', message: (e as Error).message }; } };
  return {
    kind,
    folder: (what: string, a?: unknown, b?: unknown, s?: string) => guarded(() => {
      if (what === 'adopt') return (folders.main.adopt as (f: unknown) => unknown)(folders.next);
      // The iPhone and iPad app's own side knows only the folder in use and the one being checked.
      const at = kind === 'ios' && s === 'next' ? 'main' : s;
      return (slot(at)[what] as (...x: unknown[]) => unknown)(a, b);
    }),
  };
}

beforeEach(async () => {
  await db.delete(); await db.open();
  data = mkdtempSync(join(tmpdir(), 'antogo-data-'));
  home = mkdtempSync(join(tmpdir(), 'antogo-home-'));
  for (const d of ['Library/CloudStorage/Dropbox/Antogo', 'Library/CloudStorage/OneDrive-Personal/Antogo']) mkdirSync(join(home, d), { recursive: true });
});
afterEach(() => { delete (globalThis as { window?: unknown }).window; });

const dropbox = () => join(home, 'Library/CloudStorage/Dropbox/Antogo');
const onedrive = () => join(home, 'Library/CloudStorage/OneDrive-Personal/Antogo');

describe('a folder newly chosen on the Mac', () => {
  beforeEach(() => { (globalThis as { window?: unknown }).window = { antogoApp: macSide('mac') }; });

  it('is held apart until taken up; then it is the folder in use', async () => {
    pick = dropbox();
    const first = await chooseFolder();
    expect(kept('devices-folder')).toBeNull();
    expect(kept('devices-folder-next')).toBe(dropbox());
    expect(await heldFolder()).toBeNull();
    const store = await takeUpFolder(first!);
    expect(await store.label()).toBe('Antogo, in Dropbox');
    expect(kept('devices-folder')).toBe(dropbox());
    expect(kept('devices-folder-next')).toBeNull();
    expect(await (await heldFolder())!.label()).toBe('Antogo, in Dropbox');
  });

  it('not taken up ("Not now", a failed check), it is let go and the folder in use stays as it was', async () => {
    pick = dropbox();
    await takeUpFolder((await chooseFolder())!);
    pick = onedrive();
    const other = await chooseFolder();
    expect(other!.service).toBe('OneDrive');
    // While the rider decides, the folder in use is still the one held: a round in the background writes nowhere new.
    expect(kept('devices-folder')).toBe(dropbox());
    expect(await (await heldFolder())!.label()).toBe('Antogo, in Dropbox');
    expect(await notTakenUp(other!)).toBe(true);
    expect(kept('devices-folder')).toBe(dropbox());
    expect(kept('devices-folder-next')).toBeNull();
    const held = await heldFolder();
    expect(await held!.label()).toBe('Antogo, in Dropbox');
    await held!.write('x.json', '{}');
    expect(fs.existsSync(join(dropbox(), 'x.json'))).toBe(true);
    expect(fs.readdirSync(onedrive())).toEqual([]);
  });

  it('closing the system window without choosing changes nothing', async () => {
    pick = dropbox();
    await takeUpFolder((await chooseFolder())!);
    pick = null;
    expect(await chooseFolder()).toBeNull();
    expect(kept('devices-folder')).toBe(dropbox());
  });
});

describe('the iPhone and iPad app, whose own side has no such hold yet', () => {
  beforeEach(() => { (globalThis as { window?: unknown }).window = { antogoApp: macSide('ios') }; });
  it('holds the folder chosen at once, as before; not taken up, it is let go and the device says it holds none', async () => {
    pick = dropbox();
    const store = await chooseFolder();
    expect(kept('devices-folder')).toBe(dropbox());
    expect(await notTakenUp(store!)).toBe(false);
    expect(kept('devices-folder')).toBeNull();
    expect(await heldFolder()).toBeNull();
  });
});
