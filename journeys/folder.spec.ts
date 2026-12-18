import { expect, test, type Page } from '@playwright/test';
import { go, looksRight, setUp } from './rider';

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
const files = (page: Page) => page.evaluate(async () => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
  const out: string[] = [];
  const walk = async (d: FileSystemDirectoryHandle, pre: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, `${pre}${name}/`); else out.push(`${pre}${name}`); } };
  await walk(root, '');
  return out.sort();
});

test('a folder is chosen, checked, backed up first, and this device is in step through it; then switched off', async ({ page, browserName }, info) => {
  // Apple's web engine cannot hold a folder from a page (the app says so there: the next journey). On iPhone and iPad
  // the folder is reached by the app's own side, which the app's self-test in Apple's simulator runs.
  test.skip(browserName === 'webkit', 'A page in Apple\'s web engine cannot hold a folder.');
  await withAFolder(page);
  const s = await setUp(page, 'power');
  const ways = await section(page);
  // One choice, with the three settings; the folder's own words say what it holds and what it never holds.
  await expect(ways.getByRole('radiogroup', { name: 'Keep my devices in step' })).toBeVisible();
  await ways.getByRole('radio', { name: 'Through a folder' }).click();
  await expect(ways).toContainText('never your keys');
  // Which storage works where (10 Dec 2026): only what was tested. This browser is on neither a Mac nor an iPhone or iPad.
  await expect(ways).toContainText('iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad.');
  await expect(ways).toContainText('OneDrive and Google Drive work on a Mac only, because their iPhone and iPad apps do not let other apps choose a folder.');
  await expect(ways).toContainText('a backup of this device is saved before anything is combined');
  const [backup] = await Promise.all([page.waitForEvent('download'), ways.getByRole('button', { name: 'Choose the folder…' }).click()]);
  // The backup's name carries the date and the time of day.
  expect(backup.suggestedFilename()).toMatch(/-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
  // The check, in plain words, each step passed.
  const check = ways.getByRole('status', { name: 'The folder check' });
  await expect(check).toContainText('A file was written to the folder.');
  await expect(check).toContainText('It was read back unchanged.');
  await expect(check).toContainText('kept hold of the folder');
  await expect(check.getByText('Failed:')).toHaveCount(0);
  await expect(ways).toContainText('In step through Antogo.');
  await expect(ways).toContainText('A backup of this device was saved first.');
  // This device wrote only its own file, the folder's mark, and its check; no key is in any of them.
  const list = await files(page);
  expect(list.filter((f) => f.startsWith('devices/'))).toHaveLength(1);
  expect(list).toContain('antogo-folder.json');
  const text = await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo');
    const dir = await root.getDirectoryHandle('devices');
    let all = '';
    for await (const [, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) all += await (await h.getFile()).text();
    return all;
  });
  expect(text).toContain('"workouts"');
  expect(text).not.toContain('made-up-key');
  expect(text).not.toContain('apiKey');
  // Wellness days follow through the same folder, in this device's own file.
  await expect.poll(async () => (await files(page)).filter((f) => f.startsWith('wellness/')).length).toBe(1);
  // The device has a plain name, which the rider can change; and another folder can be tried with the check alone.
  await expect(ways.getByLabel('This device is called')).toHaveValue(/Chrome on a/);
  await ways.getByRole('button', { name: 'Check another folder…' }).click();
  await expect(ways).toContainText('That was a check only.');
  await expect(ways).toContainText('In step through Antogo.');
  await looksRight(s, info, 'In step through a folder');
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
  await ways.getByRole('button', { name: 'Check this folder' }).click();
  await expect(check.getByText('Failed:')).toHaveCount(0);
  await expect(check).toContainText('Seen here from your other devices: ');
  await expect(check).toContainText('a Mac or an iPad');
  await expect(check).toContainText('Road iPhone');
  await expect(check).not.toContainText('Mac-l8ud');
  await expect(check).not.toContainText('iPhone-i8xm');
  // Held across a fresh start of the app.
  await page.reload();
  await expect((await section(page))).toContainText('In step through Antogo.');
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
  await expect.poll(async () => page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await (await root.getDirectoryHandle('Antogo')).getDirectoryHandle('devices');
    for await (const [, h] of (dir as unknown as { entries: () => AsyncIterable<[string, FileSystemFileHandle]> }).entries()) { const d = JSON.parse(await (await h.getFile()).text()); if ((d.sent ?? []).some((x: { gone?: boolean }) => !x.gone)) return true; }
    return false;
  }), { timeout: 15000 }).toBe(true);
  await page.getByRole('button', { name: /list · take it off$/ }).click();
  await expect(page.getByRole('button', { name: /^Send to Antogo/ })).toBeVisible();
  // Switched off: said first, then this device stands alone, and the folder's files are left as they are.
  const again = await section(page);
  await again.getByRole('radio', { name: 'Off' }).click();
  await again.getByRole('button', { name: 'Switch off on this device' }).click();
  await expect(again).toContainText('now stands alone, with everything it holds');
  // Its own file stays where it is, beside the bike computer's.
  expect((await files(page)).filter((f) => f.startsWith('devices/') && !f.includes('Cockpit-'))).toHaveLength(1);
  expect(s.problems).toEqual([]);
});

test('where a folder cannot be held, the app says why and offers none', async ({ page }) => {
  await page.addInitScript(() => { delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }); });
  await setUp(page, 'power');
  const ways = await section(page);
  await ways.getByRole('radio', { name: 'Through a folder' }).click();
  await expect(ways).toContainText('This browser cannot keep hold of a folder');
  await expect(ways.getByRole('button', { name: 'Choose the folder…' })).toHaveCount(0);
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
    const top = async (place: string) => (await (await navigator.storage.getDirectory()).getDirectoryHandle('ios-standin', { create: true })).getDirectoryHandle(place, { create: true });
    const mark = (slot?: string) => `standin-bookmark-${slot === 'next' || slot === 'probe' ? slot : 'main'}`;
    const fail = (kind: string, message: string) => ({ ok: false, kind, message });
    const dirOf = async (place: string, segs: string[], create: boolean) => { let d = await top(place); for (const s of segs) { try { d = await d.getDirectoryHandle(s, { create }); } catch { return null; } } return d; };
    const split = (p: string) => { const segs = p.split('/').filter(Boolean); const name = segs.pop()!; return { segs, name }; };
    const log = (what: string) => { const l = JSON.parse(ls.getItem('standin-log') ?? '[]'); l.push(what); ls.setItem('standin-log', JSON.stringify(l)); };
    (window as unknown as { antogoApp: unknown }).antogoApp = {
      kind: 'ios',
      shareFiles: async () => ls.getItem('standin-share') !== 'no',
      keyCan: async () => true, keyRead: async () => null, keySave: async (key: string) => ({ key, savedAt: new Date().toISOString() }), keyForget: async () => true,
      folder: async (what: string, a?: unknown, b?: unknown, slot?: string) => {
        if (what === 'choose') { const p = ls.getItem('standin-pick'); if (!p) return { ok: true, value: null }; ls.setItem(mark(slot), p); log(`choose:${slot ?? 'main'}`); return { ok: true, value: places[p] }; }
        if (what === 'held') { const p = ls.getItem(mark(slot)); return { ok: true, value: p ? places[p] : null }; }
        if (what === 'forget') { ls.removeItem(mark(slot)); log(`forget:${slot ?? 'main'}`); return { ok: true, value: true }; }
        if (what === 'adopt') { const p = ls.getItem(mark('next')); if (!p) return fail('unreachable', 'No folder is waiting to be used.'); ls.setItem(mark('main'), p); ls.removeItem(mark('next')); log('adopt'); return { ok: true, value: places[p] }; }
        const place = ls.getItem(mark(slot));
        if (!place) return fail('unreachable', 'No folder is chosen on this device.');
        if (what === 'list') {
          const d = await dirOf(place, String(a ?? '').split('/').filter(Boolean), false);
          const out: unknown[] = [];
          if (d) for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
            if (h.kind === 'directory') { out.push({ name, dir: true }); continue; }
            const f = await (h as FileSystemFileHandle).getFile(); out.push({ name, size: f.size, modified: f.lastModified });
          }
          return { ok: true, value: out };
        }
        const { segs, name } = split(String(a));
        if (what === 'read' || what === 'readBytes') {
          const d = await dirOf(place, segs, false);
          const f = d ? await d.getFileHandle(name).then((h) => h.getFile()).catch(() => null) : null;
          if (!f) return { ok: true, value: null };
          return { ok: true, value: what === 'read' ? await f.text() : new Uint8Array(await f.arrayBuffer()) };
        }
        if (ls.getItem('standin-readonly') === place) return fail('unwritable', 'The folder cannot be written to: you do not have permission.');
        const d = await dirOf(place, segs, true);
        const w = await (await d!.getFileHandle(name, { create: true })).createWritable(); await w.write(b as string); await w.close();
        log(`write:${place}`);
        return { ok: true, value: true };
      },
    };
  });
}
const standIn = (page: Page) => page.evaluate(async () => {
  const listAll = async (place: string) => {
    const out: string[] = [];
    const root = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('ios-standin', { create: true })).getDirectoryHandle(place, { create: true });
    const walk = async (d: FileSystemDirectoryHandle, pre: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, `${pre}${name}/`); else out.push(`${pre}${name}`); } };
    await walk(root, '');
    return out.sort();
  };
  return { main: localStorage.getItem('standin-bookmark-main'), next: localStorage.getItem('standin-bookmark-next'), icloud: await listAll('icloud'), dropbox: await listAll('dropbox'), log: JSON.parse(localStorage.getItem('standin-log') ?? '[]') as string[] };
});
const standInSet = (page: Page, key: string, value: string | null) => page.evaluate(([k, v]) => { if (v === null) localStorage.removeItem(k!); else localStorage.setItem(k!, v); }, [key, value]);

test('on iPhone and iPad, a folder that fails its check leaves a device in step on the folder it had, and nothing reaches the new one', async ({ page }) => {
  await asIPhoneApp(page);
  const s = await setUp(page, 'power');
  await standInSet(page, 'standin-pick', 'icloud');
  const ways = await section(page);
  await ways.getByRole('radio', { name: 'Through a folder' }).click();
  await ways.getByRole('button', { name: 'Choose the folder…' }).click();
  await expect(ways).toContainText('In step through Antogo.', { timeout: 30_000 });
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
  await expect(ways).toContainText(/That folder did not pass its check, so it was not used\. This (iPhone|iPad) is still kept in step through Antogo\. What failed is listed below\./);
  await expect(ways).not.toContainText('no longer holds a folder');
  await expect(ways).toContainText('In step through Antogo.');
  now = await standIn(page);
  expect(now.main).toBe('icloud');
  expect(now.next).toBeNull();
  expect(now.log).not.toContain('forget:main');
  expect(now.log).not.toContain('adopt');
  expect(now.dropbox).toEqual([]);
  // Still in step: a round writes to the folder it had, and nothing to Dropbox.
  await standInSet(page, 'standin-readonly', null);
  await page.waitForTimeout(5_000);   // longer than the round a few seconds after a change
  await ways.getByRole('button', { name: 'Sync now' }).click();
  await expect(ways).not.toContainText('No folder is held on this device');
  await expect(ways).toContainText('Last combined');
  now = await standIn(page);
  expect(now.icloud.some((f) => f.startsWith('devices/'))).toBe(true);
  expect(now.dropbox).toEqual([]);
  // Opened again, it is still the same folder.
  await page.reload();
  await expect(await section(page)).toContainText('In step through Antogo.', { timeout: 30_000 });
  // And a folder that passes its check is taken up.
  await (await section(page)).getByRole('button', { name: 'Choose a different folder…' }).click();
  await expect(await section(page)).toContainText(/In step through Antogo Rides\./, { timeout: 30_000 });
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
  await ways.getByRole('radio', { name: 'Through a folder' }).click();
  await ways.getByRole('button', { name: 'Choose the folder…' }).click();
  await expect(ways).toContainText(/A backup of this (iPhone|iPad) is saved before a folder is first used, and it was not saved\. Nothing was switched on\./);
  const now = await standIn(page);
  expect(now.main).toBeNull();
  expect(now.next).toBeNull();
  // Only the folder check's own small file was written there.
  expect(now.icloud.every((f) => f.startsWith('checks/'))).toBe(true);
  await page.waitForTimeout(5_000);
  expect((await standIn(page)).icloud.every((f) => f.startsWith('checks/'))).toBe(true);
  await expect(ways.getByRole('button', { name: 'Choose the folder…' })).toBeVisible();
  expect(s.problems).toEqual([]);
});
