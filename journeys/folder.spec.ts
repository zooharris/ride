import { expect, test, type Page } from '@playwright/test';
import { go, looksRight, readFolderWhole, setUp, type FolderRead } from './rider';

/**
 * Keeping devices in step through a folder, as a rider meets it in Settings (2 Dec 2026). A browser's own window for
 * choosing a folder cannot be pressed by a test, so the folder here is one the browser keeps privately for the page;
 * it is held, listed, read and written exactly as a chosen folder is. What two and three devices do to one another
 * through a folder is acted out in the unit tests (src/data/folderSync.test.ts).
 */
async function withAFolder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = folder;
    // The test browser cannot take a private folder's hold back out of its store (it stops altogether), so the hold is
    // kept as a mark and the folder found again from it, which is what holding a folder across a fresh start amounts to.
    (window as unknown as { __antogoFolderKeeper: unknown }).__antogoFolderKeeper = {
      put: async () => { localStorage.setItem('antogo-test-folder', '1'); },
      get: async () => (localStorage.getItem('antogo-test-folder') ? folder() : undefined),
      drop: async () => { localStorage.removeItem('antogo-test-folder'); },
    };
  });
}
const section = async (page: Page) => { await go(page, '#/settings/connections/folder'); return page.locator('.stepways'); };
const files = (page: Page) => readFolderWhole(() => page.evaluate(async (): Promise<FolderRead<string[]>> => { try {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
  const out: string[] = [];
  const walk = async (d: FileSystemDirectoryHandle, pre: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, `${pre}${name}/`); else out.push(`${pre}${name}`); } };
  await walk(root, '');
  return { got: out.sort() };
} catch (e) { return { notYet: String(e) }; } }));

test('a folder is chosen, checked, backed up first, and this device is in step through it; then switched off', async ({ page, browserName }, info) => {
  // Apple's web engine cannot hold a folder from a page (the app says so there: the next journey). On iPhone and iPad
  // the folder is reached by the app's own side, which the app's self-test in Apple's simulator runs.
  test.skip(browserName === 'webkit', 'A page in Apple\'s web engine cannot hold a folder.');
  await withAFolder(page);
  const s = await setUp(page, 'power');
  const ways = await section(page);
  // One choice, with the three settings; the folder's own words say what it holds and what it never holds.
  await expect(ways.getByRole('radiogroup', { name: 'Keep my devices in step' })).toBeVisible();
  await ways.getByRole('radio', { name: 'Antogo folder' }).click();
  await expect(ways).toContainText('never your keys');
  // Which storage works where (10 Dec 2026): only what was tested. This browser is on neither a Mac nor an iPhone or iPad.
  await expect(ways).toContainText('iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad.');
  await expect(ways).toContainText('A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder.');
  await expect(ways).toContainText('a backup of this device is saved before anything is combined');
  const [backup] = await Promise.all([page.waitForEvent('download'), ways.getByRole('button', { name: 'Choose your Antogo folder…' }).click()]);
  // The backup's name carries the date and the time of day.
  expect(backup.suggestedFilename()).toMatch(/-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
  // The check, in plain words, each step passed.
  const check = ways.getByRole('status', { name: 'Folder check' });
  await expect(check).toContainText('A file was written to the folder you chose.');
  await expect(check).toContainText('It was read back unchanged.');
  await expect(check).toContainText('kept its access to the folder you chose');
  await expect(check.getByText('Failed:')).toHaveCount(0);
  await expect(ways).toContainText('Connected to your Antogo folder: Antogo.');
  await expect(ways).toContainText('A backup of this device was saved first.');
  // This device wrote only its own file, the folder's mark, and its check; no key is in any of them.
  const list = await files(page);
  expect(list.filter((f) => f.startsWith('devices/'))).toHaveLength(1);
  expect(list).toContain('antogo-folder.json');
  const text = await readFolderWhole(() => page.evaluate(async (): Promise<FolderRead<string>> => { try {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo');
    const dir = await root.getDirectoryHandle('devices');
    let all = '';
    for await (const [, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) all += await (await h.getFile()).text();
    return { got: all };
  } catch (e) { return { notYet: String(e) }; } }));
  expect(text).toContain('"workouts"');
  expect(text).not.toContain('made-up-key');
  expect(text).not.toContain('apiKey');
  // Wellness days follow through the same folder, in this device's own file.
  await expect.poll(async () => (await files(page)).filter((f) => f.startsWith('wellness/')).length).toBe(1);
  // The device has a plain name, which the rider can change; and another folder can be tried with the check alone.
  await expect(ways.getByLabel('This device is called')).toHaveValue(/Chrome on a/);
  await ways.getByRole('button', { name: 'Check another folder…' }).click();
  await expect(ways).toContainText('That was a check only.');
  await expect(ways).toContainText('Connected to your Antogo folder: Antogo.');
  await looksRight(s, info, 'Connected to your Antogo folder');
  // The saved copy in Intervals.icu is no longer offered alongside: one way at a time.
  await expect(ways.getByRole('button', { name: 'Keep this device separate' })).toHaveCount(0);
  // Sync now and the check again both work from what is held, with nothing to choose.
  await ways.getByRole('button', { name: 'Sync now' }).click();
  await expect(ways).toContainText('Last combined');
  // Two other devices have checked the folder (10 Dec 2026): one on an earlier version, whose check file has its code
  // only, and one that left the name its rider gave it. Each is named in words, never by its code.
  await page.evaluate(async () => {
    const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo')).getDirectoryHandle('checks', { create: true });
    const put = async (name: string, text: string) => { const f = await (await dir.getFileHandle(name, { create: true })).createWritable(); await f.write(text); await f.close(); };
    await put('Mac-l8ud.txt', 'Antogo folder check, Mac-l8ud, 2026-12-09T08:00:00.000Z');
    await put('iPhone-i8xm.txt', `Antogo folder check, iPhone-i8xm, 2026-12-10T08:00:00.000Z\n${JSON.stringify({ name: 'Road iPhone' })}`);
  });
  await ways.getByRole('button', { name: 'Check your Antogo folder' }).click();
  await expect(check.getByText('Failed:')).toHaveCount(0);
  await expect(check).toContainText('Seen here from your other devices: ');
  await expect(check).toContainText('a Mac or an iPad');
  await expect(check).toContainText('Road iPhone');
  await expect(check).not.toContainText('Mac-l8ud');
  await expect(check).not.toContainText('iPhone-i8xm');
  // Held across a fresh start of the app.
  await page.reload();
  await expect((await section(page))).toContainText('Connected to your Antogo folder: Antogo.');
  // The activities line is always there, and says so when nothing is left to move.
  await expect((await section(page))).toContainText('Your activities.');
  await expect((await section(page))).toContainText('Up to date.');
  // A workout sent to the bike computer without a day on the calendar. With no bike computer in the folder there is
  // no button at all (Todd's rule, 5 Dec 2026): a rider without Antogo Cockpit never sees it.
  await go(page, '#/library');
  const href = await page.locator('a[href^="#/workout/"]').first().getAttribute('href');
  await go(page, href!);
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Send to Antogo/ })).toHaveCount(0);
  // A copy of the bike computer joins the folder: after the next round, the button is there.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await (await root.getDirectoryHandle('Antogo')).getDirectoryHandle('devices');
    const f = await (await dir.getFileHandle('Cockpit-ab12.json', { create: true })).createWritable();
    await f.write(JSON.stringify({ app: 'Antogo Cycling', schema: 2, exportedAt: new Date().toISOString(), device: 'Cockpit-ab12', deviceName: 'Antogo Cockpit on iPhone', settings: [], workouts: [], planned: [], tombstones: [], sent: [], ridesRemoved: [] }));
    await f.close();
  });
  await (await section(page)).getByRole('button', { name: 'Sync now' }).click();
  await expect((await section(page))).toContainText('Antogo Cockpit on iPhone');
  await go(page, href!);
  const send = page.getByRole('button', { name: /^Send to Antogo/ });
  await send.click();
  await expect(page.getByRole('button', { name: /list · take it off$/ })).toBeVisible();
  // The app may be rewriting a file as it is read here: that is "not yet", and the poll asks again.
  await expect.poll(async () => page.evaluate(async (): Promise<boolean | string> => { try {
    const root = await navigator.storage.getDirectory();
    const dir = await (await root.getDirectoryHandle('Antogo')).getDirectoryHandle('devices');
    for await (const [, h] of (dir as unknown as { entries: () => AsyncIterable<[string, FileSystemFileHandle]> }).entries()) { const d = JSON.parse(await (await h.getFile()).text()); if ((d.sent ?? []).some((x: { gone?: boolean }) => !x.gone)) return true; }
    return false;
  } catch (e) { return `not yet: ${String(e)}`; } }), { timeout: 15000 }).toBe(true);
  await page.getByRole('button', { name: /list · take it off$/ }).click();
  await expect(page.getByRole('button', { name: /^Send to Antogo/ })).toBeVisible();
  // Switched off: said first, then this device stands alone, and the folder's files are left as they are.
  const again = await section(page);
  await again.getByRole('radio', { name: 'Off' }).click();
  await again.getByRole('button', { name: 'Stop using your Antogo folder' }).click();
  await expect(again).toContainText('now stands alone, with everything it holds');
  // Its own file stays where it is, beside the bike computer's.
  expect((await files(page)).filter((f) => f.startsWith('devices/') && !f.includes('Cockpit-'))).toHaveLength(1);
  expect(s.problems).toEqual([]);
});

test('where a folder cannot be held, the app says why and offers none', async ({ page }) => {
  await page.addInitScript(() => { delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }); });
  await setUp(page, 'power');
  const ways = await section(page);
  await ways.getByRole('radio', { name: 'Antogo folder' }).click();
  await expect(ways).toContainText('This browser cannot keep access to a folder');
  await expect(ways.getByRole('button', { name: 'Choose your Antogo folder…' })).toHaveCount(0);
});

/**
 * The iPhone and iPad app (18 Dec 2026): a folder newly chosen is held apart until the rider goes on with it, as on the
 * Mac. The app's own side is stood in for here as the Swift side keeps it (ios/App/App/SceneDelegate.swift): one
 * bookmark per hold ('main', 'next', 'probe'), kept on the device across a fresh start, and 'adopt' moving the 'next'
 * one to 'main'. Two folders are stood in, in iCloud Drive and in Dropbox; which one Apple's Files window gives, whether
 * one cannot be written to, and whether the share sheet saves the backup are set by the journey.
 */
async function asIPhoneApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const ls = localStorage;
    const places: Record<string, { label: string; service: string }> = { icloud: { label: 'Antogo', service: 'iCloud Drive' }, dropbox: { label: 'Antogo Rides', service: 'Dropbox' } };
    // The two folders' files are kept in the page's own database, one entry per file under "place/path" (18 Dec 2026).
    // Not in the browser's private folder: in Playwright's Apple engine a file there cannot be written (createWritable
    // fails with "unknown transient reason"), so the stand-in could not write and the journey never reached what it tests.
    // The page's database works in every engine the journeys run in; the app itself keeps everything there.
    type Entry = { data: string | Uint8Array; modified: number };
    const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('antogo-ios-standin', 1); r.onupgradeneeded = () => { r.result.createObjectStore('files'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const store = async <T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
      const db = await open();
      return new Promise<T>((ok, no) => { const t = db.transaction('files', mode); const r = ask(t.objectStore('files')); t.oncomplete = () => { db.close(); ok(r.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; });
    };
    const all = async (place: string) => {
      const db = await open();
      const got = await new Promise<Array<{ path: string; entry: Entry }>>((ok, no) => {
        const out: Array<{ path: string; entry: Entry }> = [];
        const t = db.transaction('files', 'readonly');
        const c = t.objectStore('files').openCursor();
        c.onsuccess = () => { const at = c.result; if (!at) return; out.push({ path: String(at.key), entry: at.value as Entry }); at.continue(); };
        t.oncomplete = () => { db.close(); ok(out); };
        t.onerror = t.onabort = () => { db.close(); no(t.error); };
      });
      return got.filter((x) => x.path.startsWith(`${place}/`)).map((x) => ({ path: x.path.slice(place.length + 1), entry: x.entry }));
    };
    const sizeOf = (d: string | Uint8Array) => (typeof d === 'string' ? new TextEncoder().encode(d).length : d.length);
    (window as unknown as { __antogoStandin: unknown }).__antogoStandin = { files: async (place: string) => (await all(place)).map((x) => x.path).sort() };
    const mark = (slot?: string) => `standin-bookmark-${slot === 'next' || slot === 'probe' ? slot : 'main'}`;
    const fail = (kind: string, message: string) => ({ ok: false, kind, message });
    const clean = (p: string) => String(p ?? '').split('/').filter(Boolean).join('/');
    const log = (what: string) => { const l = JSON.parse(ls.getItem('standin-log') ?? '[]'); l.push(what); ls.setItem('standin-log', JSON.stringify(l)); };
    (window as unknown as { antogoApp: unknown }).antogoApp = {
      kind: 'ios',
      shareFiles: async () => ls.getItem('standin-share') !== 'no',
      keyCan: async () => true, keyRead: async () => null, keySave: async (key: string) => ({ key, savedAt: new Date().toISOString() }), keyForget: async () => true,
      folder: async (what: string, a?: unknown, b?: unknown, slot?: string) => {
        if (what === 'choose') { const p = ls.getItem('standin-pick'); if (!p) return { ok: true, value: null }; ls.setItem(mark(slot), p); log(`choose:${slot ?? 'main'}`); return { ok: true, value: places[p] }; }
        if (what === 'held') { const p = ls.getItem(mark(slot)); return { ok: true, value: p ? places[p] : null }; }
        if (what === 'forget') { ls.removeItem(mark(slot)); log(`forget:${slot ?? 'main'}`); return { ok: true, value: true }; }
        if (what === 'adopt') { const p = ls.getItem(mark('next')); if (!p) return fail('unreachable', 'The folder you chose is no longer available. Choose your Antogo folder again.'); ls.setItem(mark('main'), p); ls.removeItem(mark('next')); log('adopt'); return { ok: true, value: places[p] }; }
        const place = ls.getItem(mark(slot));
        if (!place) return fail('unreachable', 'You have not chosen your Antogo folder on this device yet.');
        const path = clean(String(a ?? ''));
        if (what === 'list') {
          const pre = path ? `${path}/` : '';
          const out: Array<{ name: string; dir?: boolean; size?: number; modified?: number }> = [];
          const dirs = new Set<string>();
          for (const { path: p, entry } of await all(place)) {
            if (!p.startsWith(pre)) continue;
            const rest = p.slice(pre.length);
            const cut = rest.indexOf('/');
            if (cut >= 0) { const name = rest.slice(0, cut); if (!dirs.has(name)) { dirs.add(name); out.push({ name, dir: true }); } continue; }
            out.push({ name: rest, size: sizeOf(entry.data), modified: entry.modified });
          }
          return { ok: true, value: out };
        }
        if (what === 'read' || what === 'readBytes') {
          const e = (await store('readonly', (s) => s.get(`${place}/${path}`))) as Entry | undefined;
          if (!e) return { ok: true, value: null };
          if (what === 'read') return { ok: true, value: typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data) };
          return { ok: true, value: typeof e.data === 'string' ? new TextEncoder().encode(e.data) : new Uint8Array(e.data) };
        }
        if (ls.getItem('standin-readonly') === place) return fail('unwritable', 'Your Antogo folder could not be written to. You do not have permission.');
        const data = typeof b === 'string' ? b : new Uint8Array(b as Uint8Array);
        await store('readwrite', (s) => s.put({ data, modified: Date.now() } satisfies Entry, `${place}/${path}`));
        log(`write:${place}`);
        return { ok: true, value: true };
      },
    };
  });
}
const standIn = (page: Page) => page.evaluate(async () => {
  const listAll = (place: string) => (window as unknown as { __antogoStandin: { files(p: string): Promise<string[]> } }).__antogoStandin.files(place);
  return { main: localStorage.getItem('standin-bookmark-main'), next: localStorage.getItem('standin-bookmark-next'), icloud: await listAll('icloud'), dropbox: await listAll('dropbox'), log: JSON.parse(localStorage.getItem('standin-log') ?? '[]') as string[] };
});
const standInSet = (page: Page, key: string, value: string | null) => page.evaluate(([k, v]) => { if (v === null) localStorage.removeItem(k!); else localStorage.setItem(k!, v); }, [key, value]);

test('on iPhone and iPad, a folder that fails its check leaves a device in step on the folder it had, and nothing reaches the new one', async ({ page }) => {
  await asIPhoneApp(page);
  const s = await setUp(page, 'power');
  await standInSet(page, 'standin-pick', 'icloud');
  const ways = await section(page);
  await ways.getByRole('radio', { name: 'Antogo folder' }).click();
  await ways.getByRole('button', { name: 'Choose your Antogo folder…' }).click();
  await expect(ways).toContainText('Connected to your Antogo folder: Antogo.', { timeout: 30_000 });
  // The folder chosen was held apart, checked through its own hold, then taken up.
  let now = await standIn(page);
  expect(now.main).toBe('icloud');
  expect(now.next).toBeNull();
  expect(now.log.slice(0, 2)).toEqual(['choose:next', 'write:icloud']);
  expect(now.log).toContain('adopt');
  // A different folder, in Dropbox, that cannot be written to: its check fails.
  await standInSet(page, 'standin-pick', 'dropbox');
  await standInSet(page, 'standin-readonly', 'dropbox');
  await standInSet(page, 'standin-log', '[]');
  await ways.getByRole('button', { name: 'Choose a different folder…' }).click();
  await expect(ways).toContainText(/The folder you chose did not pass its check, so it was not used\. This (iPhone|iPad) is still kept in step through your Antogo folder: Antogo\. What failed is listed below\./);
  await expect(ways).not.toContainText('no longer holds a folder');
  await expect(ways).toContainText('Connected to your Antogo folder: Antogo.');
  now = await standIn(page);
  expect(now.main).toBe('icloud');
  expect(now.next).toBeNull();
  expect(now.log).not.toContain('forget:main');
  expect(now.log).not.toContain('adopt');
  expect(now.dropbox).toEqual([]);
  // Still in step: a round writes to the folder it had, and nothing to Dropbox.
  await standInSet(page, 'standin-readonly', null);
  await page.waitForTimeout(5_000);   // longer than the round a few seconds after a change
  await standInSet(page, 'standin-log', '[]');
  await ways.getByRole('button', { name: 'Sync now' }).click();
  // The round itself is waited for (25 Dec 2026). "Last combined" is on the page from the round before, so it says nothing of
  // this one, and the page was reloaded below while this one was still writing: Apple's engine then now and then never drew it.
  await expect.poll(async () => (await standIn(page)).log, { timeout: 30_000 }).toContain('write:icloud');
  await expect(ways.getByRole('button', { name: 'Sync now' })).toBeEnabled({ timeout: 30_000 });
  await expect(ways).not.toContainText('no longer has access to your Antogo folder');
  await expect(ways).toContainText('Last combined');
  now = await standIn(page);
  expect(now.icloud.some((f) => f.startsWith('devices/'))).toBe(true);
  expect(now.dropbox).toEqual([]);
  // Opened again, it is still the same folder.
  await page.reload();
  await expect(await section(page)).toContainText('Connected to your Antogo folder: Antogo.', { timeout: 30_000 });
  // And a folder that passes its check is taken up.
  await (await section(page)).getByRole('button', { name: 'Choose a different folder…' }).click();
  await expect(await section(page)).toContainText(/Connected to your Antogo folder: Antogo Rides\./, { timeout: 30_000 });
  now = await standIn(page);
  expect(now.main).toBe('dropbox');
  expect(now.next).toBeNull();
  expect(s.problems).toEqual([]);
});

test('on iPhone and iPad, a folder chosen when no backup is saved is let go, and nothing is switched on', async ({ page }) => {
  await asIPhoneApp(page);
  const s = await setUp(page, 'power');
  await standInSet(page, 'standin-pick', 'icloud');
  await standInSet(page, 'standin-share', 'no');
  const ways = await section(page);
  await ways.getByRole('radio', { name: 'Antogo folder' }).click();
  await ways.getByRole('button', { name: 'Choose your Antogo folder…' }).click();
  await expect(ways).toContainText(/A backup of this (iPhone|iPad) must be saved before your Antogo folder is first used, and it was not saved\. Nothing was switched on\./);
  const now = await standIn(page);
  expect(now.main).toBeNull();
  expect(now.next).toBeNull();
  // Only the folder check's own small file was written there.
  expect(now.icloud.every((f) => f.startsWith('checks/'))).toBe(true);
  await page.waitForTimeout(5_000);
  expect((await standIn(page)).icloud.every((f) => f.startsWith('checks/'))).toBe(true);
  await expect(ways.getByRole('button', { name: 'Choose your Antogo folder…' })).toBeVisible();
  expect(s.problems).toEqual([]);
});
