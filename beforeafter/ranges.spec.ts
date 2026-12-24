import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { answers, go, setUp } from '../journeys/rider';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { NOW, onTheDay, prepare, SAFE, shooter } from './shots';

/**
 * Every power target is a range (Build 2, 23 Dec 2026): a ride's page in its trainer version and its road version, for
 * rides of each kind, with the send and download choices. Run with `npm run pictures -- <folder> --only ranges`, for
 * looking over the Library's rides as they are rewritten; the full set of pictures leaves these out.
 */
const OUT = process.env.PICTURES_OUT ?? '';
const RIDES = (process.env.PICTURES_RIDES ?? 'lib-ss-3x15,lib-tempo-3x15,lib-vo2-4x5,lib-long-150,b1-z2-rolling-60,b2-ou-3x12,b2-ou-4x8,b2-thr-progressive,b2-vo2-pyramid,b2-tempo-surges,b2-breakaway,g-damascus-2,trail-ss-4x15,b2-ou-2x20-long,lib-spin-45,lib-sprints,c-vo2-30-30,c-sprint-8x6,c-vo2-long-150').split(',');

test('rides in both versions', async ({ page, context }, info) => {
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const folder = join(OUT, info.project.name), at = shooter(folder, SAFE[size]);
  mkdirSync(folder, { recursive: true });
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  for (const id of RIDES) {
    await go(page, `#/workout/${id}`);
    const version = (name: string) => page.locator('.section').getByRole('group', { name: 'Version' }).first().getByRole('button', { name, exact: true });
    for (const name of ['Trainer', 'Road']) { await version(name).click(); await at.take(page, `ranges-${id}-${name.toLowerCase()}`); }
  }
  await page.getByRole('button', { name: /^Download/ }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(folder, 'ranges-download.png') });
  await page.getByRole('dialog').getByText(/Zwift/).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(folder, 'ranges-download-zwift.png') });
  await page.getByRole('dialog').getByRole('button', { name: /Cancel|Close/ }).first().click();
  // On today's calendar: Today, the calendar, the choices when it is sent, and once sent.
  await go(page, '#/workout/lib-ss-3x15');
  await page.getByRole('button', { name: 'Ride today', exact: true }).click();
  await page.waitForTimeout(1500);
  await go(page, '#/today'); await at.take(page, 'ranges-day-today');
  await page.getByRole('button', { name: /steps/i }).first().click({ timeout: 4000 }).then(() => at.take(page, 'ranges-day-today-steps'), () => undefined);
  await go(page, '#/calendar?v=list'); await at.take(page, 'ranges-day-calendar-list');
  await go(page, '#/calendar'); await at.take(page, 'ranges-day-calendar');
  await go(page, '#/today');
  const arrow = page.locator('.split-arrow').first();
  await arrow.click({ timeout: 4000 }).then(async () => { await page.waitForTimeout(400); await page.screenshot({ path: join(folder, 'ranges-day-send.png') }); }, () => at.missed.push('the send panel'));
  await go(page, '#/export');
  await page.getByRole('button', { name: 'Workouts to ride', exact: true }).click(); await at.take(page, 'ranges-day-export');
  writeFileSync(join(folder, 'not-settled-ranges.txt'), at.missed.join('\n'));
});

/** The player at one step of a ride: the clock is the test's own, so the ride is the same second for second. */
async function rideTo(page: Page, id: string, skips: number, seconds: number): Promise<void> {
  await go(page, `#/play/workout/${id}`);
  await page.getByRole('button', { name: /^(Choose your trainer|Smart trainer)/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.waitForTimeout(900);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.getByRole('button', { name: /Start ride/ }).click();
  await page.clock.runFor(5000);
  const tab = (name: string) => page.locator('.rp-dots button', { hasText: name });
  if (await tab('Workout').isVisible().catch(() => false)) { await tab('Workout').click(); await page.clock.runFor(500); }
  for (let k = 0; k < skips; k++) { await page.getByRole('button', { name: /^Skip/ }).first().click(); await page.clock.runFor(1500); }
  await page.clock.runFor(seconds * 1000);
}
for (const [name, id, skips, seconds] of [['cadence', 'lib-ss-3x15', 1, 532], ['cadence-after', 'lib-ss-3x15', 2, 10], ['ranges', 'b2-ou-3x12', 4, 113], ['sprint', 'lib-sprints', 1, 4]] as const) test(`the player: ${name}`, async ({ page, context }, info) => {
  test.setTimeout(300_000);
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.install({ time: NOW - 30 * 60_000 });
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  await go(page, '#/settings');
  await page.getByRole('button', { name: /^Ride player/ }).click();
  await page.getByText('Practice with a simulated trainer', { exact: true }).locator('..').getByRole('button', { name: 'On', exact: true }).click();
  await rideTo(page, id, skips, seconds);
  await at.take(page, `ranges-player-${name}-workout`, true);
  const ride = page.locator('.rp-dots button', { hasText: 'Ride' });
  if (await ride.isVisible().catch(() => false)) { await ride.click(); await page.clock.runFor(500); await at.take(page, `ranges-player-${name}`, true); }
});

/** The Replace list for a rider with no measured STC and for one with a small one (Stage C): 200 W, 7 kJ, 45% back. */
test('the Replace list, without and with a measured STC', async ({ page, context }, info) => {
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  const put = async (rows: Array<{ key: string; value: unknown }>, profile: object) => {
    await page.goto('./web-version.json');
    await page.evaluate(({ rows, profile }) => new Promise<void>((done, fail) => {
      const open = indexedDB.open('ride');
      open.onsuccess = () => {
        const tx = open.result.transaction(['settings', 'profile'], 'readwrite');
        for (const r of rows) tx.objectStore('settings').put({ ...r, updatedAt: '2026-12-07T19:00:00.000Z' });
        const get = tx.objectStore('profile').get('me'); get.onsuccess = () => tx.objectStore('profile').put({ ...get.result, ...profile });
        tx.oncomplete = () => { open.result.close(); done(); }; tx.onerror = () => fail(tx.error);
      };
    }), { rows, profile });
    await page.goto('./');
    await page.locator('main').waitFor();
  };
  const list = async (name: string) => {
    await go(page, '#/calendar?v=list');
    await go(page, '#/workout/lib-vo2-4x5?from=calendar&date=2026-12-16');
    await page.getByRole('button', { name: 'Replace', exact: true }).first().click();
    await page.getByRole('dialog').or(page.locator('.modal')).first().waitFor();
    const fold = page.locator('.modal').getByRole('button', { name: /^Filters/ });
    if (await fold.isVisible()) await fold.click();
    await page.locator('.modal').getByRole('button', { name: 'VO2max', exact: true }).first().click();
    const done = page.locator('.modal').getByRole('button', { name: 'Done', exact: true });
    if (await done.isVisible()) await done.click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(OUT, info.project.name, `ranges-replace-${name}.png`) });
  };
  // As a rider sets it, a minute after the setup: with the clock held still the two would be changes of the same moment.
  await page.clock.setFixedTime(NOW + 60_000);
  await go(page, '#/settings');
  const box = page.locator('.field:has(> label:text-is("FTP (watts)")) input');
  await box.fill('200'); await box.blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await go(page, '#/workout/lib-vo2-4x5');
  await page.getByRole('button', { name: 'Ride today', exact: true }).click();
  await page.waitForTimeout(1500);
  await list('no-stc');
  await page.locator('.modal').getByRole('button', { name: 'Cancel', exact: true }).click();
  const tested = '2026-12-07', stamp = `${tested}T19:00:00.000Z`;
  await put([{ key: 'ftpHistory', value: { entries: [{ from: tested, value: 200, source: 'stc', tested, at: stamp }] } },
    { key: 'stcHistory', value: { entries: [{ from: tested, value: 7000, source: 'stc', lo: 6000, hi: 8000, back: 0.45, fast: 0.355, ftp: 200, ftpLo: 196, ftpHi: 204, tested, rampDate: '2026-12-01', rampFtp: 200, rideFtp: 200, at: stamp }] } }], {});
  await list('small-stc');
  await page.locator('.modal').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('main')).toContainText('FTP 200');
  await go(page, '#/workout/lib-vo2-4x5'); await at.take(page, 'ranges-small-stc-page');
  await page.getByRole('button', { name: /STC demand/ }).first().click(); await at.take(page, 'ranges-small-stc-placed');
});

/** A rider whose FTP is not known: a ride's targets are shares of it, never watts; the Ramp Test is watts and nothing else. */
test('a rider with no FTP', async ({ page, context }, info) => {
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'new'));
  await go(page, '#/workout/lib-ss-3x15'); await at.take(page, 'ranges-no-ftp-page');
  await go(page, '#/workout/lib-ramp'); await at.take(page, 'ranges-no-ftp-ramp');
  await go(page, '#/play/workout/lib-ss-3x15'); await at.take(page, 'ranges-no-ftp-player');
  await go(page, '#/play/workout/lib-ramp'); await at.take(page, 'ranges-no-ftp-player-ramp');
  await go(page, '#/library'); await page.waitForTimeout(500); await page.screenshot({ path: join(OUT, info.project.name, 'ranges-no-ftp-library.png') });
});

/** Help's pages on ranges, versions and the plan's STC limit (Stage D), and the lesson on STC demand. */
test('Help on ranges', async ({ page, context }, info) => {
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  for (const id of ['library-ranges', 'library-easy', 'library-steps', 'plan-stc-limit', 'sending-version', LESSONS.find((l) => l.lesson === 13)!.id]) { await go(page, `#/help/${id}`); await at.take(page, `ranges-help-${id}`); }
});
