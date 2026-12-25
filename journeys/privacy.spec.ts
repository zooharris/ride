import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { zipEntries, zipRead } from '../src/import/zip';
import { BACKUP_DOC } from '../src/data/backup';
import { COACH_RECEIVES } from '../src/ui/dataWords';
import { answers, backupFold, DEVICE_OPTION, firstRunOption, go, looksRight, makePlan, open, readFolderWhole, setUp, setUpByHand, type FolderRead } from './rider';
import { dayFrom, oneLine, putRows, settled, startAgain, table } from './says';
import { rider } from './standin';

/**
 * What the rider was promised about their data (25 Dec 2026; the privacy fixes of 24 Dec), as they would check it: a backup
 * made without keys has none and names what to enter again; the coach's page says what its provider receives, and a rider
 * who says no to sharing Apple Health sends none of it; numbers from Intervals.icu are asked about before they replace the
 * rider's; and readings removed from Apple Health stay removed.
 */
const COACH_KEY = 'made-up-coach-key-0123456789';
const question = (page: Page) => page.locator('.ask');

/** The coach's key typed and saved on its page, with a made-up provider answering; what the provider was sent, in full. */
async function withCoach(page: Page): Promise<string[]> {
  const sent: string[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const body = route.request().postData();
    if (body) sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body ? { content: [{ type: 'text', text: 'Ride easily today.' }], stop_reason: 'end_turn' } : { data: [{ id: 'claude-made-up-1' }] }) });
  });
  await go(page, '#/settings/connections/coach');
  await page.getByLabel('API key').fill(COACH_KEY);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('main')).toContainText('Key saved');
  return sent;
}
/** A backup, by its button: its file, and the text of the document inside. */
async function backup(page: Page, button: string): Promise<{ file: string; text: string }> {
  await backupFold(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  const file = (await d.path())!, zip = new Blob([readFileSync(file)]);
  const doc = (await zipEntries(zip)).find((e) => e.name === BACKUP_DOC)!;
  return { file, text: new TextDecoder().decode(await zipRead(zip, doc)) };
}

test('a backup without keys: no key is in it, everything else is; restored on a new device, it names the keys to enter again', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await makePlan(page);
  await withCoach(page);
  await backupFold(page);
  await expect(page.locator('main')).toContainText('Back up without keys leaves them out: after restoring that file on another device, you enter them again there.');
  const all = await backup(page, 'Back up everything'), without = await backup(page, 'Back up without keys');
  for (const key of ['made-up-key', COACH_KEY]) { expect(all.text).toContain(key); expect(without.text).not.toContain(key); }
  await looksRight(s, info, 'Backup and restore');
  const sessions = async (p: Page) => (await table<{ id: string; date: string; workoutId: string }>(p, 'planned')).map((x) => `${x.date} ${x.workoutId}`).sort();
  const mine = await sessions(page);

  const fresh = await browser.newContext({ serviceWorkers: 'block', baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? undefined, isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch, colorScheme: info.project.use.colorScheme });
  const two = await fresh.newPage(), s2 = await open(two, 'power', s.ledger);
  const asked: string[] = [];
  two.on('request', (r) => { if (/^https:\/\/intervals\.icu\//.test(r.url())) asked.push(r.url()); });
  await firstRunOption(two, DEVICE_OPTION);
  await two.getByLabel('Choose a backup file').setInputFiles(without.file);
  await expect(question(two)).toContainText('This backup was made on');
  await question(two).locator('.btn.primary').click();
  await expect(question(two)).toContainText('Enter your keys again', { timeout: 30_000 });
  await expect(question(two)).toContainText('This backup was made without your keys. Everything else in it is restored.');
  await expect(question(two)).toContainText(/Enter the keys for (your coach and Intervals\.icu|Intervals\.icu and your coach) in Settings, Connections\./);
  await looksRight(s2, info, 'Restored without keys');
  await question(two).locator('.btn.primary').click();
  await expect(two).toHaveURL(/#\/today/);
  await expect(two.locator('main')).toBeVisible();
  // The plan is there; neither service is connected, and nothing has been asked of Intervals.icu from this device.
  expect(await sessions(two)).toEqual(mine);
  await go(two, '#/settings/connections/coach');
  await expect(two.locator('.cx-lead')).toContainText('No key');
  await go(two, '#/settings/connections/intervals');
  await expect(two.getByRole('button', { name: 'Connect', exact: true })).toBeVisible();
  expect(asked).toEqual([]);
  await fresh.close();
});

test('what the coach’s provider receives: the page lists it, and a rider who said no to Apple Health sends none of it', async ({ page }, info) => {
  test.setTimeout(150_000);
  await answers(page);
  const s = await setUpByHand(page, { power: true, hr: true, ftp: 220, lthr: 162, maxHr: 184, weightLb: 160 });
  // Three weeks of mornings and a workout read from Apple Health, with figures nothing else here has.
  const HRV = 211, NAME = 'Made-up lunch spin';
  await putRows(page, 'readings', Array.from({ length: 21 }, (_, i) => ({ id: `${dayFrom(-i)}|health:Apple Watch`, date: dayFrom(-i), source: 'health:Apple Watch', values: { hrv: HRV } })));
  await putRows(page, 'wellness', Array.from({ length: 21 }, (_, i) => ({ date: dayFrom(-i), hrv: HRV, from: { hrv: 'health:Apple Watch' } })));
  await putRows(page, 'settings', [{ key: 'readingsSeeded', value: true }]);
  await putRows(page, 'rides', [
    { id: 'health-w1', date: dayFrom(-2), startTime: `${dayFrom(-2)}T12:00:00`, name: NAME, type: 'Ride', sport: 'ride', seconds: 3600, source: 'file', health: 'w1', averageHr: 133, tss: 45 },
    { id: 'file-own', date: dayFrom(-3), startTime: `${dayFrom(-3)}T08:00:00`, name: 'Made-up bridge loop', type: 'Ride', sport: 'ride', seconds: 5400, tss: 70, source: 'file' },
  ]);
  await startAgain(page);
  const sent = await withCoach(page);
  const sheet = page.getByRole('dialog', { name: 'Share your Apple Health readings with your coach?' });
  await sheet.getByRole('button', { name: 'Don’t share' }).click();
  await expect(sheet).toHaveCount(0);
  const card = page.locator('.cx-card', { has: page.getByRole('heading', { name: 'What the provider receives' }) });
  for (const line of COACH_RECEIVES) await expect(card).toContainText(line);
  await expect(card).toContainText('What comes from Apple Health is sent only if you say yes to it.');
  await card.scrollIntoViewIfNeeded();
  await looksRight(s, info, 'What the provider receives');

  /** Every page that asks the coach something by itself, and a question of the rider's own. */
  const ask = async () => {
    sent.length = 0;
    for (const at of ['#/today', '#/insights', '#/lab']) { await go(page, at); await settled(page, 'main'); }
    for (const [at, name] of [['#/today', /^Question/], ['#/insights', 'Ask the coach about this page']] as const) {
      await go(page, at);
      const n = sent.length, box = page.getByRole('textbox', { name });
      await box.fill('How is my recovery going?');
      await box.press('Enter');
      await expect.poll(() => sent.length, { message: `the question on ${at} is sent` }).toBeGreaterThan(n);
      await expect(page.locator('main')).toContainText('Ride easily today.');
    }
    return sent.join('\n');
  };
  const no = await ask();
  expect(no).toContain('Made-up bridge loop');
  expect(no).toContain('are withheld from you, as the rider chose');
  expect(no).not.toMatch(new RegExp(`\\b${HRV}\\b`));
  expect(no).not.toContain(NAME);
  expect(no).not.toContain(COACH_KEY);
  // The rider's own pages go on using them.
  await go(page, '#/today');
  await expect(page.locator('main')).toContainText(String(HRV));

  // Said yes to, on the coach's page, they are sent.
  await go(page, '#/settings/connections/coach');
  await page.getByRole('button', { name: 'Change' }).click();
  await sheet.getByRole('button', { name: 'Share with my coach' }).click();
  await expect(page.locator('main')).toContainText('shared with your coach');
  const yes = await ask();
  expect(yes).toMatch(new RegExp(`\\b${HRV}\\b`));
  expect(yes).toContain(NAME);
  expect(s.problems).toEqual([]);
});

test('Intervals.icu holds another FTP: asked before anything changes; kept, it is not asked again; a new one is asked, and used', async ({ page }, info) => {
  test.setTimeout(150_000);
  const s = await setUp(page, 'power');
  // What the rider's account there holds, and how often it has been read since that last changed.
  let there = 255, read = 0;
  await page.route(/^https:\/\/intervals\.icu\/api\/v1\/athlete\/[^/]+$/, (route) => {
    read++;
    const a = rider('power').athlete as { sportSettings: Array<Record<string, unknown>> };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...a, sportSettings: [{ ...a.sportSettings[0], ftp: there }] }) });
  });
  const ftp = async () => { await go(page, '#/settings?open=thresholds'); await page.getByRole('tab', { name: 'Power' }).click(); return page.locator('.field:has(> label:text-is("FTP (watts)")) input').first().inputValue(); };
  const button = page.getByRole('button', { name: 'Sync', exact: true });
  /** The FTP there is now `ftpThere`, and the rider presses Sync (or finds that the app has just looked by itself). */
  const sync = async (ftpThere: number) => {
    await go(page, '#/today');
    await expect(button).toBeEnabled({ timeout: 60_000 });
    there = ftpThere; read = 0;
    await expect(async () => { if (!read && !(await question(page).count())) await button.click({ timeout: 2000 }); }).toPass();
    await expect.poll(() => read, { timeout: 30_000 }).toBeGreaterThan(0);
  };
  await sync(271);
  await expect(question(page)).toContainText('Use the numbers from Intervals.icu?', { timeout: 30_000 });
  await expect(question(page)).toContainText('Your Intervals.icu account holds a number that differs from Antogo’s. Nothing here has changed.');
  await expect(question(page)).toContainText('FTP: 255 W in Antogo, 271 W in Intervals.icu.');
  await looksRight(s, info, 'Another FTP in Intervals.icu');
  const held = async () => (await table<{ ftp: number }>(page, 'profile'))[0].ftp;
  expect(await held()).toBe(255);
  await question(page).getByRole('button', { name: 'Keep mine' }).click();
  expect(await ftp()).toBe('255');

  // Not asked again about the same figure, after a sync or after the app opens again.
  await sync(271);
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await startAgain(page);
  await settled(page, 'main');
  await expect(question(page)).toHaveCount(0);
  expect(await ftp()).toBe('255');

  // Another one there is another question; "Use these" takes it.
  await sync(280);
  await expect(question(page)).toContainText('FTP: 255 W in Antogo, 280 W in Intervals.icu.', { timeout: 30_000 });
  expect(await held()).toBe(255);
  await question(page).getByRole('button', { name: 'Use these' }).click();
  await expect(page.getByText('The number from Intervals.icu is now Antogo’s too.')).toBeVisible();
  expect(await ftp()).toBe('280');
  expect(s.problems).toEqual([]);
});

/** A folder the browser keeps for the page (journeys/folder.spec.ts), and its files carried to another device as cloud storage would. */
async function withAFolder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = folder;
    (window as unknown as { __antogoFolderKeeper: unknown }).__antogoFolderKeeper = {
      put: async () => { localStorage.setItem('antogo-test-folder', '1'); },
      get: async () => (localStorage.getItem('antogo-test-folder') ? folder() : undefined),
      drop: async () => { localStorage.removeItem('antogo-test-folder'); },
    };
  });
}
type Files = Array<[string, string]>;
const readFolder = (page: Page) => readFolderWhole(() => page.evaluate(async (): Promise<FolderRead<Files>> => { try {
  const out: Files = [];
  const walk = async (d: FileSystemDirectoryHandle, pre: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, `${pre}${name}/`); else out.push([`${pre}${name}`, await (await (h as FileSystemFileHandle).getFile()).text()]); } };
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true }), '');
  return { got: out };
} catch (e) { return { notYet: String(e) }; } }));
const fillFolder = (page: Page, files: Files) => page.evaluate(async (all) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
  for (const [path, text] of all) {
    const at = path.split('/'); let d = root;
    for (const p of at.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(at[at.length - 1], { create: true })).createWritable(); await w.write(text); await w.close();
  }
}, files);

test('readings from Apple Health, removed: gone here after the app opens again, though another device’s file still holds them, and gone there next', async ({ page, browser, browserName }, info) => {
  test.skip(browserName === 'webkit', 'A page in Apple\'s web engine cannot hold a folder.');
  test.setTimeout(240_000);
  const folder = async (p: Page) => { await go(p, '#/settings/connections/folder'); return p.locator('.stepways'); };
  const join = async (p: Page, others: boolean) => {
    const ways = await folder(p);
    await ways.getByRole('radio', { name: 'Antogo folder' }).click();
    await ways.getByRole('button', { name: 'Choose your Antogo folder…' }).click();
    if (others) await ways.getByRole('button', { name: 'Keep this device in step' }).click();
    await expect(ways).toContainText('Connected to your Antogo folder: Antogo.');
  };
  const syncNow = async (p: Page) => { const b = (await folder(p)).getByRole('button', { name: 'Sync now' }); await b.click(); await expect(b).toBeEnabled(); await expect(p.locator('.stepways')).toContainText('Last combined'); };
  const fromHealth = async (p: Page) => (await table<{ source: string }>(p, 'readings')).filter((r) => r.source.startsWith('health')).length;
  const pill = (p: Page) => p.locator('.cx-lead .cx-pill');

  // One device has what an iPhone read, and a reading from Garmin; its folder brings both to a second.
  await withAFolder(page);
  const s = await setUp(page, 'new');
  const row = (n: number, source: string, values: Record<string, number>) => ({ id: `${dayFrom(-n)}|${source}`, date: dayFrom(-n), source, values });
  await putRows(page, 'readings', [row(0, 'health:Apple Watch', { restingHr: 37 }), row(3, 'health:Health app', { weightKg: 71 }), row(1, 'garmin', { hrv: 64 })]);
  await putRows(page, 'wellness', [{ date: dayFrom(0), restingHr: 37, from: { restingHr: 'health:Apple Watch' } }, { date: dayFrom(-3), weightKg: 71, from: { weightKg: 'health:Health app' } }, { date: dayFrom(-1), hrv: 64, from: { hrv: 'garmin' } }]);
  await putRows(page, 'settings', [{ key: 'readingsSeeded', value: true }]);
  await startAgain(page);
  await join(page, false);
  await expect.poll(async () => (await readFolder(page)).some(([f, t]) => f.startsWith('wellness/') && /health:Apple Watch/.test(t))).toBe(true);
  const old = await readFolder(page);

  const c = await browser.newContext({ serviceWorkers: 'block', baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? undefined, isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch, colorScheme: info.project.use.colorScheme });
  const two = await c.newPage();
  await withAFolder(two);
  const s2 = await setUp(two, 'new');
  await fillFolder(two, old);
  await join(two, true);
  await syncNow(two);
  await expect.poll(() => fromHealth(two), { timeout: 20_000 }).toBe(2);

  // Removed on the second.
  await go(two, '#/settings/connections/apple-health');
  await expect(pill(two)).toHaveText('On, from your iPhone');
  await two.getByRole('button', { name: 'Remove what was read' }).click();
  await expect(question(two)).toContainText('Remove what was read, and stop reading?');
  await expect(question(two)).toContainText('from your other devices the next time Antogo opens on each');
  await looksRight(s2, info, 'Remove what was read');
  await question(two).getByRole('button', { name: 'Remove and stop reading' }).click();
  await expect(two.getByText(/^Removed 2 days of readings/)).toBeVisible();
  await expect(pill(two)).toHaveText('Off');
  await expect(two.getByRole('button', { name: 'Remove what was read' })).toHaveCount(0);
  await looksRight(s2, info, 'Apple Health, removed');
  // The first device's file, with its copies, is still in the folder: opened again and in step again, they stay gone here.
  expect((await readFolder(two)).some(([f, t]) => f.startsWith('wellness/') && /health:Apple Watch/.test(t))).toBe(true);
  await startAgain(two);
  await syncNow(two);
  expect(await fromHealth(two)).toBe(0);
  await go(two, '#/settings/connections/apple-health');
  await expect(pill(two)).toHaveText('Off');
  await expect(two.locator('main')).toContainText('Nothing has arrived from Apple Health yet.');
  expect((await table<{ source: string; values: unknown }>(two, 'readings')).map((r) => [r.source, r.values])).toEqual([['garmin', { hrv: 64 }]]);

  // The first device hears of it through the folder: its copies go too, and Garmin's reading stays.
  await fillFolder(page, (await readFolder(two)).filter(([f]) => !old.some(([o]) => o === f)));
  await startAgain(page);
  await syncNow(page);
  await expect.poll(() => fromHealth(page), { timeout: 20_000 }).toBe(0);
  await go(page, '#/settings/connections/apple-health');
  await expect(pill(page)).toHaveText('Off');
  expect(oneLine(JSON.stringify(await table(page, 'readings')))).toContain('"hrv":64');
  await expect.poll(async () => { await syncNow(page); return (await readFolder(page)).some(([, t]) => /health:Apple Watch/.test(t)); }, { timeout: 30_000 }).toBe(false);
  expect([...s.problems, ...s2.problems]).toEqual([]);
  await c.close();
});
