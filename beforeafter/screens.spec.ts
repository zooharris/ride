import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answers, go, makePlan, open, setUp } from '../journeys/rider';

/**
 * The before-and-after pictures (Build 1, Stage 0): every page of the app for one made-up rider, on one fixed day, with
 * the same made-up data every time, so that two sets of pictures differ only where the app does. Run through
 * tools/pictures.mjs (npm run pictures), which builds the app and says where the pictures go; compared by
 * npm run pictures:compare.
 *
 * What holds still: the date and time in the page and in the stand-in for the data service (a Wednesday at midday), the
 * time zone and language, anything the app draws by chance, and the app's build time (tools/pictures.mjs).
 */
const OUT = process.env.PICTURES_OUT ?? '';
/** Wednesday 16 December 2026, midday, UTC. */
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
const ONLY = process.env.PICTURES_ONLY ? new RegExp(process.env.PICTURES_ONLY) : undefined;

// The stand-in makes its history back from today, on this side of the browser: today is the fixed day here too.
const Real = Date;
class Fixed extends Real { constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(NOW); } static now(): number { return NOW; } }
// Only while the stand-in is being made: Playwright keeps its own time by the same clock.
async function onTheDay<T>(make: () => Promise<T>): Promise<T> { globalThis.Date = Fixed as DateConstructor; try { return await make(); } finally { globalThis.Date = Real; } }

const LAB = ['overlay', 'fitness', 'power', 'records', 'hrrecords', 'zones', 'heart', 'compare', 'breathing', 'durability', 'year', 'recovery', 'weight', 'pedal', 'weekload', 'aerobic', 'totals', 'key', 'tests'];
const CONNECTIONS = ['sources', 'apple-health', 'intervals', 'garmin', 'folder', 'coach', 'devices'];
const HELP = ['start', 'first-run', 'first-week', 'connections', 'connect-intervals', 'today', 'plan', 'changing', 'calendar', 'library', 'coach', 'trainer', 'riding', 'sending', 'outdoors', 'activities', 'map-data', 'progress', 'insights', 'numbers', 'export', 'devices', 'folder-holds', 'folder-where', 'backup', 'new-device', 'settings', 'garmin-key', 'fix-bluetooth', 'fix-trainer-busy', 'fix-garmin-key', 'fix-intervals', 'fix-ai-key', 'fix-restore', 'two-sources', 'fix-in-step', 'trouble', 'check', 'new', 'contact'];
const PAGES: Array<[name: string, hash: string]> = [
  ['today', '#/today'], ['calendar', '#/calendar'], ['activities', '#/rides'], ['insights', '#/insights?here=1'], ['library', '#/library'], ['plan', '#/plan'],
  ['settings', '#/settings'], ['settings-backup', '#/settings?open=backup'], ['connections', '#/settings/connections'], ...CONNECTIONS.map((c): [string, string] => [`connections-${c}`, `#/settings/connections/${c}`]),
  ['lab', '#/lab'], ...LAB.map((c): [string, string] => [`lab-${c}`, `#/lab/chart/${c}`]),
  ['build', '#/build'], ['build-ride', '#/build?kind=ride'], ['build-strength', '#/build?kind=strength'], ['build-run', '#/build?kind=run'],
  ['export', '#/export'], ['garmin-key', '#/garmin-key'], ['notices', '#/notices'], ['print', '#/print'],
  ['help', '#/help'], ...HELP.map((h): [string, string] => [`help-${h}`, `#/help/${h}`]),
];
const SAFE: Record<string, string> = { iphone: '--safe-t:47px;--safe-b:34px', ipad: '--safe-t:24px;--safe-b:20px' };

/** The page is told it is inside the installed app, and that nothing happens by chance. */
async function prepare(context: BrowserContext, kind: string): Promise<void> {
  await context.addInitScript((k) => {
    const w = window as unknown as { antogoApp: unknown };
    w.antogoApp = {
      kind: k, garminFetch: async () => ({ status: 0, type: '', body: new Uint8Array() }),
      keyCan: async () => true, keyRead: async () => null, keySave: async () => ({}), keyForget: async () => true,
      onBluetooth: () => undefined, chooseBluetooth: async () => true, keepAwake: async () => undefined,
    };
    if (!('bluetooth' in navigator)) Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true });
    // The same run of "random" numbers every time, begun further on each time the page is opened again, so no two ids meet.
    const n = Number(sessionStorage.getItem('__opened') ?? 0) + 1;
    sessionStorage.setItem('__opened', String(n));
    // They only ever rise, so things made one after another keep that order wherever the app sorts them by id.
    let calls = 0;
    const next = () => ((n * 0.0317 + ++calls * 1e-5) % 0.8) + 0.1;
    Math.random = next;
    crypto.randomUUID = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(next() * 16).toString(16)) as ReturnType<Crypto['randomUUID']>;
  }, kind);
}

interface Shooter { /** `held`: the page's clock is stopped, so nothing on it is waited for. */ take(page: Page, name: string, held?: boolean): Promise<void>; missed: string[] }
function shooter(folder: string, safe: string | undefined): Shooter {
  mkdirSync(folder, { recursive: true });
  const missed: string[] = [];
  return {
    missed,
    async take(page, name, held = false) {
      if (ONLY && !ONLY.test(name)) return;
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
      if (safe) await page.addStyleTag({ content: `:root{${safe}}` });
      // A page loads what is further down only when it comes into view.
      if (!held) await page.evaluate(async () => {
        await document.fonts.ready;
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => requestAnimationFrame(() => r(0))); }
        scrollTo(0, 0);
        await Promise.all(Array.from(document.images).map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
      }).catch(() => undefined);
      // A mouse left where it last clicked lights up whatever is now under it; and a list's small pictures come one by one.
      await page.mouse.move(0, 0);
      if (!held) await page.waitForFunction(() => !document.querySelector('.skeleton'), undefined, { timeout: 60_000 }).catch(() => { missed.push(`${name} (still loading)`); });
      const shoot = () => page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
      // Taken when two pictures in a row are the same: whatever was still loading or being worked out has settled.
      const tall = await page.evaluate(() => document.documentElement.scrollHeight);
      const scale = await page.evaluate(() => devicePixelRatio);
      if (tall * scale <= 15_000) {
        let was = await shoot(), settled = false;
        for (let k = 0; k < 12 && !settled; k++) { await page.waitForTimeout(350); const now = await shoot(); settled = now.equals(was); was = now; }
        if (!settled) missed.push(name);
        writeFileSync(join(folder, `${name}.png`), was);
        return;
      }
      // Chrome cannot take a picture this tall in one, so it is taken in parts.
      await page.waitForTimeout(1500);
      const part = Math.floor(14_000 / scale), width = page.viewportSize()!.width;
      for (let y = 0, k = 1; y < tall; y += part, k++) writeFileSync(join(folder, `${name}--${k}.png`), await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', clip: { x: 0, y, width, height: Math.min(part, tall - y) } }));
    },
  };
}
const inPage = (page: Page) => page.evaluate(() => scrollTo(0, 0)).catch(() => undefined);

test('every page', async ({ page, context, browser }, info) => {
  test.skip(!OUT, 'run through npm run pictures');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);

  // The first screen, before anything is set up.
  const c = await browser.newContext({ ...info.project.use, serviceWorkers: 'block' });
  await prepare(c, app);
  const first = await c.newPage();
  await first.clock.setFixedTime(NOW);
  await onTheDay(() => open(first, 'new'));
  await expect(first.getByRole('button', { name: 'Start using Antogo' })).toBeVisible();
  await at.take(first, 'welcome');
  await first.getByRole('button', { name: 'Start using Antogo' }).click();
  await first.waitForTimeout(500);
  await at.take(first, 'setup-you');
  await c.close();

  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  await go(page, '#/plan');
  await at.take(page, 'plan-new');
  await makePlan(page);
  // Opening an activity brings its recording, so each kind is opened before the lists and the Lab are pictured.
  await go(page, '#/rides');
  await page.locator('a[href^="#/rides/"]').first().waitFor();
  const ids: Array<[string, string]> = [['activity-intervals', 'Intervals'], ['activity-endurance', 'Endurance'], ['activity-long', 'Long ride'], ['activity-walk', 'Evening walk'], ['activity-strength', 'Strength']];
  const found: Array<[string, string]> = [];
  for (const [name, words] of ids) {
    const href = await page.locator('a[href^="#/rides/"]').filter({ hasText: words }).first().getAttribute('href', { timeout: 4000 }).catch(() => null);
    if (href) found.push([name, href]); else at.missed.push(`${name} (not in the list)`);
  }
  await go(page, '#/calendar');
  const planned = await page.locator('a[href^="#/workout/"][href*="from="]').first().getAttribute('href', { timeout: 6000 }).catch(() => null);
  if (planned) found.push(['workout-planned', planned]); else at.missed.push('workout-planned (none on the calendar)');
  await go(page, '#/library');
  const inLibrary = await page.locator('a[href^="#/workout/"]').first().getAttribute('href', { timeout: 6000 }).catch(() => null);
  if (inLibrary) found.push(['workout-library', inLibrary]); else at.missed.push('workout-library (none listed)');
  await go(page, '#/plan');
  const plan = await page.locator('a[href*="#/plan/"]').first().getAttribute('href', { timeout: 4000 }).catch(() => null);
  if (plan) found.push(['plan-page', plan.replace(/\/edit$/, '')], ['plan-edit', `${plan.replace(/\/edit$/, '')}/edit`]);
  for (const [, href] of found.filter(([n]) => n.startsWith('activity'))) { await go(page, href); await page.waitForLoadState('networkidle').catch(() => undefined); await page.waitForTimeout(600); }

  // Reading every ride's recording goes on behind the pages the first time; it is let finish before any is pictured.
  for (const hash of ['#/rides', '#/insights?here=1', '#/lab', '#/lab/chart/power', '#/lab/chart/durability']) {
    await go(page, hash).catch(() => undefined);
    await page.waitForFunction(() => !document.querySelector('.skeleton'), undefined, { timeout: 90_000 }).catch(() => undefined);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(3000);
  }

  for (const [name, hash] of [...found, ...PAGES]) {
    if (ONLY && !ONLY.test(name)) continue;
    await go(page, hash).catch(() => undefined);
    await inPage(page);
    await at.take(page, name);
  }
  writeFileSync(join(OUT, info.project.name, 'not-settled.txt'), at.missed.join('\n'));
});

test('the ride player', async ({ page, context }, info) => {
  test.setTimeout(420_000);
  test.skip(!OUT, 'run through npm run pictures');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.install({ time: NOW - 30 * 60_000 });
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  await go(page, '#/settings');
  await page.getByRole('button', { name: /^Ride player/ }).click();
  await page.getByText('Practice with a simulated trainer', { exact: true }).locator('..').getByRole('button', { name: 'On', exact: true }).click();
  // One of the Library's own rides, always the same one.
  await go(page, '#/play/workout/lib-ss-3x10');
  await page.getByRole('button', { name: 'Choose your trainer' }).click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.waitForTimeout(900);
  const heart = page.locator('button.pl-dev', { hasText: /heart rate/i }).first();
  if (await heart.waitFor({ timeout: 5000 }).then(() => true, () => false)) { await heart.click(); await page.getByRole('menuitem', { name: /Simulated/ }).click(); await page.waitForTimeout(900); }
  // From here the page's clock is ours: it moves only when told to, so the ride is the same second for second.
  await page.clock.pauseAt(NOW);
  await at.take(page, 'player-ready', true);
  await page.getByRole('button', { name: /Start ride/ }).click();
  await page.clock.runFor(7 * 60_000);
  await at.take(page, 'player-riding', true);
  const workoutPage = page.locator('.rp-dots button', { hasText: 'Workout' });
  if (await workoutPage.isVisible().catch(() => false)) { await workoutPage.click(); await page.clock.runFor(1000); await at.take(page, 'player-riding-workout', true); }
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await page.clock.runFor(1000);
  await at.take(page, 'player-paused', true);
  await page.locator('.rd-overlay').getByRole('button', { name: 'End ride' }).click();
  await page.clock.runFor(1500);
  await at.take(page, 'player-summary', true);
  writeFileSync(join(OUT, info.project.name, 'not-settled-player.txt'), at.missed.join('\n'));
});
