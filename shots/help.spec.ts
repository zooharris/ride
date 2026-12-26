import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import sharp from 'sharp';
import { join } from 'node:path';
import { go, open, setUp } from '../journeys/rider';
import { PICTURE_TIME, season, spring } from './season';

/**
 * Makes Help's pictures: one made-up rider's app, as the Mac app and as the iPhone and iPad app, each screen saved
 * for Help to show on that kind of device, once light and once dark. Devices in the pictures are simulated or made up;
 * nothing is anyone's own.
 *
 * The pictures are meant to be looked at with pleasure as well as to be right (Todd, 22 Dec 2026): the rider has a real
 * training year behind them (shots/season.ts), a hard ride and strength work on today, and rides that ride, whole, in
 * the player. The page's clock is run forward for it, so the app rides every second of it as it would on the day.
 */
const OUT = join(process.cwd(), 'public', 'help');
// The journeys' own copy of the site: only there may the simulated trainer stand for a real one, so that the ride pictured
// counts, as a rider's would, and is not marked as practice (player/hub madeUp).
test.use({ baseURL: `http://localhost:${process.env.SHOTS_MAP_PORT ?? 4175}/ride/` });
/** Today's two sessions, from the Library: a pyramid of threshold efforts, and strength for the upper body. */
const RIDE = { id: 'b2-thr-pyramid', name: 'Hawksbill' };
const STRENGTH = 'lib-str-upper-back';

/** The page is told it is inside the installed app of this kind, so every picture carries that version's own words. */
async function asApp(context: BrowserContext, kind: string): Promise<void> {
  await context.addInitScript((k) => {
    localStorage.setItem('antogo-journeys-real-rider', '1');
    const w = window as unknown as { antogoApp: unknown; __found?: (list: unknown[]) => void };
    w.antogoApp = {
      kind: k,
      garminFetch: async () => ({ status: 0, type: '', body: new Uint8Array() }),
      keyCan: async () => true, keyRead: async () => null, keySave: async () => ({}), keyForget: async () => true,
      onBluetooth: (fn: (list: unknown[]) => void) => { w.__found = fn; },
      chooseBluetooth: async () => true,
      keepAwake: async () => undefined,
    };
    // The apps have Bluetooth of their own; the machine making the pictures has none, and the player must not say so in them.
    if (!('bluetooth' in navigator)) Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true });
  }, kind);
}

test('the pictures in Help', async ({ page, context, browser }, info) => {
  const version = info.project.name;
  const { app, width } = info.project.metadata as { app: string; width: number };
  const iPhone = version.startsWith('iphone'), iPad = version.startsWith('ipad');
  await asApp(context, app);
  // Words the app gave up (they belong to others, or were never right): none may be on a page that is pictured.
  const old: string[] = [];
  const read = async (p: Page, name: string) => {
    const text = await p.evaluate(() => { const b = document.body.cloneNode(true) as HTMLElement; b.querySelectorAll('script, style').forEach((e) => e.remove()); return b.textContent ?? ''; });
    for (const m of text.matchAll(/.{0,30}(\bTSS\b|[Nn]ormalized|\bNP\b|\bIF\b|[Ii]ntensity [Ff]actor|[Tt]raining [Ss]tress|[Ee]fficiency [Ff]actor|\b[Ss]traps?\b).{0,30}/g)) old.push(`${name}: ${m[0]}`);
  };
  const shot = async (p: Page, name: string) => {
    await read(p, name);
    await p.mouse.move(0, 0);   // left where it last clicked, it would light up whatever is under it now
    await p.waitForLoadState('networkidle').catch(() => undefined);
    await p.waitForTimeout(700);
    const png = await p.screenshot({ animations: 'disabled' });
    await sharp(png).resize({ width, withoutEnlargement: true }).webp({ quality: 76 }).toFile(join(OUT, `${name}-${version}.webp`));
  };
  /** A close-up: the part of the screen that holds these, with a little room around it. */
  const closeUp = async (p: Page, name: string, parts: Array<ReturnType<Page['locator']>>, pad = 14, wide = false, clear = 130) => {
    await read(p, name);
    // The first part is brought near the top, so what follows it is on screen too.
    await parts[0].evaluate((el, r) => { window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - r)); }, clear);
    await p.waitForTimeout(500);
    const boxes = (await Promise.all(parts.map((l) => l.boundingBox()))).filter((b): b is NonNullable<typeof b> => !!b);
    const vp = p.viewportSize()!;
    const main = wide ? await p.locator('main').boundingBox() : null;
    const x0 = Math.max(0, (main ? main.x : Math.min(...boxes.map((b) => b.x))) - (main ? 0 : pad)), y0 = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const x1 = Math.min(vp.width, (main ? main.x + main.width : Math.max(...boxes.map((b) => b.x + b.width))) + (main ? 0 : pad)), y1 = Math.min(vp.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
    const png = await p.screenshot({ animations: 'disabled', clip: { x: x0, y: y0, width: x1 - x0, height: Math.max(40, y1 - y0) } });
    await sharp(png).resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(OUT, `${name}-${version}.webp`));
  };
  const top = (p: Page) => p.evaluate(() => window.scrollTo(0, 0));
  /** The page scrolled so that this stands a little below the top bar. */
  const from = async (p: Page, l: ReturnType<Page['locator']>, room = 90) => {
    await l.evaluate((el, r) => { window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - r)); }, room);
    await p.waitForTimeout(300);
  };
  // The app's own questions ("End the ride?") are answered where they come up, below; a browser's pop-up is accepted.
  page.on('dialog', (d) => void d.accept());
  const year = season();
  const today = PICTURE_TIME.slice(0, 10);
  /** Every page's clock starts at the same made-up morning, and runs on from there. */
  const morning = (p: Page) => p.clock.install({ time: new Date(PICTURE_TIME) });
  const fresh = async () => {
    const c = await browser.newContext({ ...info.project.use, baseURL: `http://localhost:${process.env.SHOTS_MAP_PORT ?? 4175}/ride/`, serviceWorkers: 'block' });
    await asApp(c, app);
    const p = await c.newPage();
    await morning(p);
    p.on('dialog', (d) => void d.accept());
    return p;
  };
  await morning(page);

  // The first screen, before anything is set up.
  const first = await fresh();
  await open(first, 'new');
  await expect(first.getByRole('button', { name: 'Start using Antogo' })).toBeVisible();
  await shot(first, 'welcome');
  await first.getByRole('button', { name: 'Start using Antogo' }).click();
  await first.waitForTimeout(800);
  await shot(first, 'setup-you');
  await first.context().close();

  // A rider with a year of history, and today's ride chosen as a rider would: from its page in the Library.
  const s = await setUp(page, 'power', { history: year });
  // The older months of the year arrive after the first ones, and fitness moves as they do: every picture waits for the
  // year to be in, so that one fitness is shown throughout. It is in when the chart has not changed for half a minute.
  await go(page, '#/progress');
  for (let was = '', since = Date.now(); Date.now() - since < 30_000;) {
    const now = await page.locator('main').innerText();
    if (now !== was) { was = now; since = Date.now(); }
    await page.waitForTimeout(500);
  }
  await go(page, `#/workout/${RIDE.id}`);
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);

  await go(page, '#/plan');
  await spring(page);
  await from(page, page.getByRole('heading', { name: 'Goal' }), iPhone ? 20 : 150);
  await shot(page, 'plan-new');
  await top(page);
  await page.getByRole('button', { name: 'Build the plan' }).click();
  const place = page.getByRole('button', { name: 'Put it on the calendar' });
  await expect(place).toBeVisible();
  await page.waitForTimeout(800);
  // The window is a little taller for this one, and a computer's for Today: a whole screenful of either is more than it holds.
  const vp = page.viewportSize()!;
  const taller = async () => { if (!iPad) await page.setViewportSize({ width: vp.width, height: 1090 }); };
  await taller();
  // The plan as it is read before it is placed: how fitness should go, and each week's load.
  await closeUp(page, 'plan', [page.getByRole('heading', { name: 'Fitness projection' }), page.locator('section', { has: page.getByRole('heading', { name: /^Weekly / }) }).last()], 10, true, 160);
  await page.setViewportSize(vp);
  await place.click();
  await expect(page).toHaveURL(/#\/calendar/, { timeout: 30_000 });
  // The plan's own sessions for today are taken off, and the strength work put on, from its page in the Library.
  await go(page, '#/today');
  for (;;) {
    const theirs = (await page.locator('main a[href*="from=today"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!))).filter((h) => h.includes(`date=${today}`) && !h.includes(`/${RIDE.id}?`));
    if (!theirs.length) break;
    await go(page, theirs[0]);
    await page.getByRole('button', { name: 'Remove from the calendar' }).click();
    await page.locator('.ask .btn.primary').click({ timeout: 1500 }).catch(() => undefined);
    // The message that offers Undo is over Today's second session until it is closed.
    await page.locator('.toasts').getByRole('button', { name: 'Close' }).first().click({ timeout: 3000 }).catch(() => undefined);
    await go(page, '#/today');
    await page.waitForTimeout(500);
  }
  await go(page, `#/workout/${STRENGTH}`);
  await page.getByRole('button', { name: 'Add to a date' }).click();
  await page.getByRole('button', { name: 'Add to today' }).click();
  await expect(page.getByText(/^Added to/)).toBeVisible();
  await page.locator('.modal').getByRole('button', { name: 'Close' }).click();
  await go(page, '#/today');
  await page.getByRole('button', { name: 'Dismiss' }).first().click({ timeout: 3000 }).catch(() => undefined);
  await expect(page.locator('main')).toContainText(RIDE.name);
  await expect(page.locator('main')).toContainText('Also today');
  await top(page);
  if (!iPhone) await taller();   // so that Also today is in the picture, under the ride
  await shot(page, 'today');
  await page.setViewportSize(vp);
  await go(page, '#/calendar');
  await page.waitForTimeout(2500);   // the small pictures of the rides already done fill in
  await shot(page, 'calendar');

  await go(page, '#/library');
  await shot(page, 'library');
  // Today's ride: its page has Send to my devices and Ride indoors on the trainer.
  await go(page, `#/workout/${RIDE.id}?from=calendar&date=${today}`);
  const send = page.getByRole('button', { name: /Send to my devices/ }).first();
  await expect(send).toBeVisible();
  await expect(page.getByText('Ride indoors on the trainer').first()).toBeVisible();
  await top(page);
  await shot(page, 'workout');
  await closeUp(page, 'send', [send.locator('xpath=ancestor::p[1]')], 10, true);

  await go(page, '#/rides');
  await page.waitForTimeout(2500);
  await shot(page, 'activities');

  await go(page, '#/progress');
  await page.waitForTimeout(1500);
  await top(page);
  await shot(page, 'progress');
  await go(page, '#/insights?here=1');
  await page.waitForTimeout(1200);
  await top(page);
  await shot(page, 'insights');
  await go(page, '#/lab');
  await page.waitForTimeout(1500);
  await top(page);
  if (iPhone) await from(page, page.getByRole('heading', { name: /^Charts/ }), 24);
  await shot(page, 'lab');

  // Settings: how this device stands with the rider's others, and backup.
  await go(page, '#/settings');
  await top(page);
  await shot(page, 'settings');
  // Connections (11 Dec 2026): Intervals.icu's page, then how this device stands with the others, on their own pages;
  // backup and restore stay in Settings.
  await go(page, '#/settings/connections/intervals');
  await top(page);
  await shot(page, 'settings-intervals');
  await go(page, '#/settings/connections/folder');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('main')).toContainText('Last merged');
  await page.locator('.toast button, [role=status] button').first().click({ timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  await top(page);
  await shot(page, 'settings-devices');
  await go(page, '#/settings?open=backup');
  const fold = page.getByRole('button', { name: /^Backup and restore/ });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  const backup = page.getByRole('button', { name: 'Back up everything' });
  await closeUp(page, 'restore', [backup, page.getByText('For undoing a mistake', { exact: false }).last()], 10, true);
  await go(page, '#/garmin-key');
  await shot(page, 'garmin-key');
  await go(page, '#/help/check');
  await page.getByRole('button', { name: 'Check my setup' }).click();
  await expect(page.locator('.setup-lines')).toBeVisible();
  await page.waitForTimeout(1500);
  await closeUp(page, 'check', [page.locator('.setup-check')]);

  // Another of the rider's devices, finding the saved copy at first run.
  const other = await fresh();
  await open(other, 'power', s.ledger, { history: year });
  await other.getByRole('button', { name: /^Intervals\.icu/ }).click();
  await other.getByRole('button', { name: 'Connect Intervals.icu' }).click();
  await other.getByLabel('Athlete ID').fill('i900002');
  await other.getByLabel('API key').fill('made-up-key');
  await other.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(other.getByRole('heading', { name: 'Your other devices' })).toBeVisible();
  await other.getByRole('heading', { name: 'Your other devices' }).evaluate((el) => { window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 24)); });
  await shot(other, 'other-devices');
  await other.context().close();

  // The ride player, with simulated devices.
  await go(page, '#/settings');
  await page.getByRole('button', { name: /^Ride player/ }).click();
  await page.getByText('Practice with a simulated trainer', { exact: true }).locator('..').getByRole('button', { name: 'On', exact: true }).click();
  // Today's ride, from its page on the calendar, as a rider would.
  await go(page, `#/workout/${RIDE.id}?from=calendar&date=${today}`);
  await page.getByRole('link', { name: 'Ride indoors on the trainer' }).first().click();
  await expect(page.getByRole('heading', { name: RIDE.name })).toBeVisible();
  for (const box of [/smart trainer/i, /heart rate/i]) {
    await page.locator('button.pl-dev', { hasText: box }).first().click();
    await page.getByRole('menuitem', { name: /Simulated/ }).click();
    await page.waitForTimeout(900);
  }
  await page.waitForTimeout(2500);
  await expect(page.getByText('All set').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Start ride/ })).toBeInViewport();
  await top(page);
  await shot(page, 'player-devices');
  await closeUp(page, 'device-boxes', [page.locator('button.pl-dev').first(), page.locator('button.pl-dev').last()], 7);
  await top(page);

  // The app's own list of devices found nearby (made-up names).
  await page.evaluate(() => (window as unknown as { __found: (l: unknown[]) => void }).__found([{ id: 'a', name: 'Smart trainer 2A7F' }, { id: 'b', name: 'Smart trainer 91C0' }]));
  await expect(page.getByRole('dialog', { name: 'Choose a device' })).toBeVisible();
  await closeUp(page, 'choose-device', [page.getByRole('dialog', { name: 'Choose a device' })], 24);
  await page.getByRole('dialog', { name: 'Choose a device' }).getByRole('button', { name: 'Cancel' }).click();

  // The ride itself, every second of it: the page's clock is run forward, and the app's own ride player, simulated
  // trainer and simulated heart do what they would have done in that time. Half way is in the pyramid's longest effort.
  await page.getByRole('button', { name: /Start ride/ }).click();
  await page.clock.runFor((34 * 60 + 20) * 1000);
  await expect(page.getByRole('button', { name: /End ride/ }).first()).toBeVisible();
  // An iPhone has the ride on two pages: Workout is the one with the profile and the ride drawn over it.
  if (iPhone) { await page.locator('.rp-dots button', { hasText: 'Workout' }).click(); await page.waitForTimeout(400); }
  await top(page);
  await page.waitForTimeout(500);
  await shot(page, 'riding');
  // On to the end of the workout, then End ride and OK, as the rider does it.
  await page.clock.runFor(31 * 60_000);
  await page.getByRole('button', { name: /End ride/ }).first().click();
  await page.locator('.ask .btn.primary').click();
  await expect(page.getByRole('button', { name: 'Save ride' }).first()).toBeVisible();
  await page.waitForTimeout(1200);
  await page.locator('.toast button, [role=status] button').first().click({ timeout: 2000 }).catch(() => undefined);
  await top(page);
  if (app === 'mac') await page.setViewportSize({ width: vp.width, height: 900 });   // the efforts whole, and Save ride
  await shot(page, 'ride-summary');
  await page.setViewportSize(vp);

  // The same ride, saved: its page in Activities, with what was planned drawn under what was ridden.
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  await go(page, '#/rides');
  await page.locator('a[href*="#/rides/"]').filter({ hasText: RIDE.name }).first().click();
  await expect(page.getByRole('heading', { name: 'The recording' })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.locator('.toast button, [role=status] button').first().click({ timeout: 2000 }).catch(() => undefined);
  await top(page);
  // On an iPhone the charts are further down than the first screenful: from how it went against the plan, on.
  if (iPhone) await from(page, page.getByText(/^As planned/).first(), 40);
  await shot(page, 'activity');
  expect(old, 'words the app no longer uses, on a page in Help').toEqual([]);
});
