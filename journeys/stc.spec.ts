import { expect, test, type Page } from '@playwright/test';
import { answers, backupFold, DEVICE_OPTION, firstRunOption, go, looksRight, open, readFolderWhole, setUp, simulatedTrainer, type FolderRead, type Session } from './rider';

/**
 * The STC test as a rider meets it (Build 1, Stage 3): a ramp test one day, the STC test on a later one, "Use these",
 * and the verified FTP, STC and recovery in Settings, on a second device through the folder, and after a restore. All on
 * the simulated trainer, whose rider gives out as a real one does. A rider who never takes the test sees nothing of it
 * but the test itself and an invitation.
 */
const DAY = 86_400_000;
const noon = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); })();

/** A folder the browser keeps for the page (journeys/folder.spec.ts). */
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
const readFolder = (page: Page) => readFolderWhole(() => page.evaluate(async (): Promise<FolderRead<Array<[string, string]>>> => { try {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
  const out: Array<[string, string]> = [];
  const walk = async (d: FileSystemDirectoryHandle, pre: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { if (h.kind === 'directory') { if (name === 'devices') await walk(h as FileSystemDirectoryHandle, `${pre}${name}/`); } else out.push([`${pre}${name}`, await (await (h as FileSystemFileHandle).getFile()).text()]); } };
  await walk(root, '');
  return { got: out };
} catch (e) { return { notYet: String(e) }; } }));
const fillFolder = (page: Page, files: Array<[string, string]>) => page.evaluate(async (all) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Antogo', { create: true });
  for (const [path, text] of all) {
    const at = path.split('/'); let d = root;
    for (const p of at.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(at[at.length - 1], { create: true })).createWritable(); await w.write(text); await w.close();
  }
}, files);

const ftpBox = (page: Page) => page.locator('.field:has(> label:text-is("FTP (watts)")) input');
async function typeFtp(page: Page, w: string): Promise<void> {
  await go(page, '#/settings');
  await ftpBox(page).fill(w); await ftpBox(page).blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  // "Saved." stays until it is closed while the page's clock is ours, and would lie over the player's Start.
  await page.locator('.toast button').first().click({ timeout: 3000 }).catch(() => undefined);
}
const connect = async (page: Page) => {
  await page.getByRole('button', { name: /^Smart trainer/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
};
const row = (page: Page, name: RegExp) => page.locator('.th-row.th-stc', { hasText: name });
async function verified(page: Page, ftp: string, stc: string, back: string): Promise<void> {
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^FTP/)).toContainText(ftp); await expect(row(page, /^FTP/)).toContainText('verified ·'); await expect(row(page, /^FTP/)).toContainText('range ');
  await expect(row(page, /^Supra-Threshold Capacity/)).toContainText(stc);
  await expect(row(page, /^Recovery/)).toContainText(back);
}

test('a ramp test, the STC test on a later day, "Use these", and the same numbers on a second device and after a restore', async ({ page, browser }, info) => {
  test.skip(!['phone-night', 'laptop-day'].includes(info.project.name), 'ridden on an iPhone and a laptop size');
  test.setTimeout(420_000);
  const phone = info.project.name.startsWith('phone');
  await withAFolder(page);
  page.setDefaultTimeout(15_000);
  await page.clock.install({ time: noon - 2 * DAY });
  const s: Session = await setUp(page, 'new');
  const asked: string[] = [];
  await answers(page, asked);
  await typeFtp(page, '240');
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^FTP/)).toContainText('entered by you');
  await expect(row(page, /^Supra-Threshold Capacity/)).toContainText('Take the STC test to measure this');
  // Without a ramp test the STC test says so, and offers one.
  await go(page, '#/workout/lib-stc');
  await expect(page.getByText('A ramp test shows your hardest minute.')).toBeVisible();
  await expect(page.locator('.stc-gate')).toContainText('Ride a ramp test first');
  await expect(page.locator('.stc-steps')).toContainText('until you can’t');
  await expect(page.locator('main')).not.toContainText(/20:00|44:00/);
  await expect(page.getByRole('link', { name: /Ride indoors on the trainer|Practice on/ })).toHaveCount(0);
  await looksRight(s, info, 'The STC test, before a ramp test');

  // The ramp test, on the simulated trainer.
  await simulatedTrainer(page);
  await go(page, '#/play/workout/lib-ramp');
  await connect(page);
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor((4 + 300 + 11 * 60) * 1000);
  await page.getByRole('button', { name: 'Stop the test' }).click();
  await page.clock.runFor(60_000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  if (phone) await page.locator('.rp-dots button', { hasText: 'Result' }).click();
  await expect(page.getByText('This FTP is not verified.')).toBeVisible();
  await page.getByRole('button', { name: /^Update my FTP to/ }).click();
  await expect(page.locator('.test-res').getByText('Updated').first()).toBeVisible();
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^FTP/)).toContainText('from ramp test');
  const rampFtp = (await row(page, /^FTP/).innerText()).match(/(\d+) W/)![1];

  // Two days later, the STC test.
  await page.clock.pauseAt(noon);
  await page.clock.resume();
  await go(page, '#/workout/lib-stc');
  await page.getByRole('link', { name: 'Ride indoors on the trainer' }).click();
  await connect(page);
  await expect(page.locator('.stc-steps').first()).toContainText(`${Math.round(Number(rampFtp) * 1.1)} W`);
  await looksRight(s, info, 'The STC test, ready');
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(60_000);
  if (phone) await page.locator('.rp-dots button', { hasText: 'Workout' }).click();
  await page.getByRole('button', { name: 'Skip this step ›' }).click();
  if (phone) await page.locator('.rp-dots button', { hasText: 'Ride' }).click();
  await page.clock.runFor(4 * 60_000);
  // An effort counts up, says it goes on until you can't, and has one way out.
  await expect(page.getByRole('button', { name: 'Stop the test' })).toBeVisible();
  await expect(page.locator(phone ? '.rb-ring-text' : '.rd-ring-text')).toContainText('until you can’t');
  await expect(page.locator(phone ? '.rb-ring-text' : '.rd-ring-text')).toContainText(/3:5\d|4:0\d/);
  await expect(page.locator(phone ? '.rb-ring-text' : '.rd-ring-text')).toContainText('held');
  await expect(page.getByRole('button', { name: 'Skip this step ›' })).toHaveCount(0);
  await expect(page.locator('.player')).not.toContainText(/STC [\d%]|kJ of STC/);
  await looksRight(s, info, 'The first effort');
  // The legs go by themselves, and the 3 easy minutes begin at once; then the second effort, and the cool-down.
  const step = (name: string) => page.locator('.rd-zone', { hasText: name });
  for (let i = 0; i < 60 && !(await step('Easy riding').isVisible()); i++) await page.clock.runFor(15_000);
  await expect(step('Easy riding')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop the test' })).toHaveCount(0);
  await looksRight(s, info, 'The easy minutes');
  for (let i = 0; i < 14 && !(await step('Second effort').isVisible()); i++) await page.clock.runFor(15_000);
  await expect(step('Second effort')).toBeVisible();
  for (let i = 0; i < 60 && !(await step('Cool down').isVisible()); i++) await page.clock.runFor(15_000);
  await expect(step('Cool down')).toBeVisible();
  await page.getByRole('button', { name: 'End ride' }).first().click();
  if (phone) await page.locator('.rp-dots button', { hasText: 'Result' }).click();
  const result = page.locator('.stc-res');
  await expect(result).toContainText('First effort:'); await expect(result).toContainText('Second effort:');
  await expect(result).not.toContainText('practice');
  const words = (await result.innerText()).replace(/\s+/g, ' ');
  const [, ftp, stc] = words.match(/Your FTP is (\d+ W), verified.*?\(STC\) is (\d+ kJ)/)!;
  const [, back] = words.match(/Your recovery: (\d+%)/)!;
  await looksRight(s, info, 'The result');
  // Nothing has changed until the rider says so.
  await page.getByRole('button', { name: 'Use these' }).click();
  await expect(result).toContainText('In use');
  expect(asked.some((q) => q.startsWith('Use the numbers from a practice ride?'))).toBe(false);
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();
  await page.clock.resume();

  await verified(page, ftp, stc, `${back} back`);
  await expect(page.getByRole('group', { name: 'Set my zones from' }).getByRole('button', { name: `Verified FTP (${ftp})` })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: /How long can I hold/ })).toBeVisible();
  await looksRight(s, info, 'Thresholds and zones');
  // The test's own page has the result, already in use, and the ride its Peak STC use.
  await go(page, '#/rides');
  await page.locator('a[href*="#/rides/"]', { hasText: 'STC test' }).first().click();
  await expect(page.locator('.stc-res')).toContainText('In use');
  await expect(page.getByRole('button', { name: 'Use these' })).toHaveCount(0);
  await expect(page.locator('.ng-cell', { hasText: 'Peak STC use' })).toContainText(/\d+%/);
  await looksRight(s, info, 'The test, afterwards');
  // The Library's hard rides say what they would ask, and the Lab has FTP over time.
  await go(page, '#/workout/lib-vo2-5x3');
  await expect(page.locator('.stc-demand')).toContainText(/STC demand( on the (trainer|road))?: (Low|Moderate|High|Very high|Beyond your STC)/);
  await page.getByRole('button', { name: /STC demand/ }).click();
  await expect(page.locator('.stc-demand')).toContainText('In use at the end of each effort:');
  await go(page, '#/lab/chart/ftp');
  await expect(page.locator('main')).toContainText(`Your FTP was verified at ${ftp}`);
  await looksRight(s, info, 'FTP over time');
  // Zones from the ramp test's FTP instead, and back; typed over, and back.
  await go(page, '#/settings?open=thresholds');
  const from = page.getByRole('group', { name: 'Set my zones from' });
  await from.getByRole('button', { name: `Ramp-test FTP (${rampFtp} W)` }).click();
  await expect(row(page, /^FTP/)).toContainText('from ramp test'); await expect(row(page, /^FTP/)).toContainText('Verified on');
  await from.getByRole('button', { name: /^Verified FTP/ }).click();
  await expect(row(page, /^FTP/)).toContainText('verified ·');
  await typeFtp(page, '240');
  await expect(row(page, /^FTP/)).toContainText('entered by you');
  await row(page, /^FTP/).getByRole('button', { name: `Use ${ftp} again` }).click();
  await expect(row(page, /^FTP/)).toContainText('verified ·');

  // A backup, and the folder, both carry it.
  await backupFold(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()]);
  const file = (await d.path())!;
  await go(page, '#/settings/connections/folder');
  const ways = page.locator('.stepways');
  await ways.getByRole('radio', { name: 'Antogo folder' }).click();
  await Promise.all([page.waitForEvent('download'), ways.getByRole('button', { name: 'Choose your Antogo folder…' }).click()]);
  await expect(ways).toContainText('Connected to your Antogo folder: Antogo.');
  const files = await readFolder(page);
  expect(files.some(([, t]) => t.includes('stcHistory'))).toBe(true);

  const device = async () => {
    const c = await browser.newContext({ serviceWorkers: 'block', baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? undefined, isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch });
    const p = await c.newPage();
    await withAFolder(p); await answers(p);
    return p;
  };
  const two = await device();
  await setUp(two, 'new');
  await fillFolder(two, files);
  await go(two, '#/settings/connections/folder');
  const theirs = two.locator('.stepways');
  await theirs.getByRole('radio', { name: 'Antogo folder' }).click();
  await theirs.getByRole('button', { name: 'Choose your Antogo folder…' }).click();
  await theirs.getByRole('button', { name: 'Keep this device in step' }).click();
  await expect(theirs).toContainText('Connected to your Antogo folder: Antogo.');
  await verified(two, ftp, stc, `${back} back`);
  await two.context().close();

  const three = await device();
  await open(three, 'new');
  await firstRunOption(three, DEVICE_OPTION);
  await Promise.all([three.waitForEvent('load'), three.getByLabel('Choose a backup file').setInputFiles(file)]);
  await expect(three.locator('main')).toBeVisible();
  await verified(three, ftp, stc, `${back} back`);
  await three.context().close();
  expect(s.problems).toEqual([]);
});

test('a rider who never takes the STC test sees the test, an invitation, and nothing else', async ({ page }, info) => {
  test.skip(!['phone-night', 'laptop-day'].includes(info.project.name), 'on an iPhone and a laptop size');
  const s = await setUp(page, 'power');
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^Supra-Threshold Capacity/)).toContainText('Take the STC test to measure this');
  await expect(row(page, /^Recovery/)).toContainText('Take the STC test to measure this');
  await expect(page.getByRole('group', { name: 'Set my zones from' })).toHaveCount(0);
  await expect(page.getByText(/How long can I hold/)).toHaveCount(0);
  await expect(page.locator('.zone-ed').first()).toContainText('Top (%)');
  await looksRight(s, info, 'Thresholds and zones, no STC test');
  await go(page, '#/workout/lib-vo2-5x3');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.stc-demand')).toHaveCount(0);
  await go(page, '#/library');
  await expect(page.locator('.stc-beyond')).toHaveCount(0);
  await go(page, '#/lab');
  await expect(page.locator('main')).toContainText('The power curve');
  await expect(page.locator('main')).not.toContainText('FTP over time');
  await go(page, '#/rides');
  await page.locator('a[href*="#/rides/"]').filter({ hasText: 'Intervals' }).first().click();
  await expect(page.locator('.ng-cell', { hasText: 'Effective Power' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/Peak STC use|reserve/);
  await looksRight(s, info, 'A ride, no STC test');
});

/** 24 Dec 2026: a rider who knows none of their numbers tries a ramp test on the simulated trainer. One set of watts, no number of theirs made up, and nothing kept from it. */
test('a practice ramp test, for a rider who knows none of their numbers', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough');
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  await page.clock.install({ time: noon });
  await setUp(page, 'new');
  const asked: string[] = [];
  await answers(page, asked);
  await simulatedTrainer(page, 'practice');
  await go(page, '#/play/workout/lib-ramp');
  await connect(page);
  await expect(page.locator('.pl-ramp')).toContainText('the first step is 100 W');
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(60_000);
  await expect(page.locator('.player')).toContainText('60 W');
  await expect(page.locator('.player')).not.toContainText(/FTP \d+ W/);
  await page.clock.runFor((4 * 60 + 10) * 1000);
  await expect(page.locator('.player')).toContainText('100 W');
  await page.clock.runFor(10 * 60_000);
  await page.getByRole('button', { name: 'Stop the test' }).click();
  await page.clock.runFor(30_000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.locator('.test-res')).toContainText('A practice ride on the simulated trainer');
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toContainText('practice ride');
  expect(asked.some((q) => q.startsWith('Use the numbers from a practice ride?'))).toBe(false);
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();
  await page.clock.resume();
  await go(page, '#/rides?all=1');
  await expect(page.locator('.actlist')).toContainText('Practice ride');
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^FTP/)).not.toContainText(/\d+ W/);
  await go(page, '#/today');
  await expect(page.locator('.readiness')).toContainText('Too early to say');
  await expect(page.locator('main')).not.toContainText('Not synced');
  // They may still use the number, after a question; Settings then says what it is, and never that it is verified or theirs.
  await go(page, '#/rides?all=1');
  await page.locator('.actlist a', { hasText: 'Practice ride' }).first().click();
  await page.getByRole('button', { name: /^Update my FTP to \d+ W$/ }).click();
  await expect.poll(() => asked.some((q) => q.startsWith('Use the numbers from a practice ride?'))).toBe(true);
  await go(page, '#/settings?open=thresholds');
  await expect(row(page, /^FTP/)).toContainText(/\d+ W/);
  await expect(row(page, /^FTP/)).toContainText('from a practice ride');
  await expect(row(page, /^FTP/)).not.toContainText(/verified|from ramp test/);
  // With no FTP the test had no load anywhere; now it has one figure on its card and on its page.
  await go(page, '#/workout/lib-ramp?from=library');
  const line = (await page.locator('main').innerText()).match(/About (\d+:\d\d) · Effective Load (\d+)/)!;
  await go(page, '#/library?q=ramp%20test');
  await expect(page.locator('.wcard', { hasText: 'Ramp Test' }).first()).toContainText(line[1]);
  await expect(page.locator('.wcard', { hasText: 'Ramp Test' }).first()).toContainText(`${line[2]} Effective Load`);
});
