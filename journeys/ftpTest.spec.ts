import { expect, test, type Page } from '@playwright/test';
import { answers, go, setUp, simulatedTrainer } from './rider';

/**
 * The 20-minute FTP test on a trainer, as a new rider meets it (24 Dec 2026): the trainer lets go for the twenty minutes, a
 * made-up rider's numbers are asked about before they are used, and discarding the ride puts the rider's own back. And the
 * player on the smallest iPhone: nothing squeezed, nothing over anything else.
 */
const connect = async (page: Page) => {
  await page.getByRole('button', { name: /^Smart trainer/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
};
const box = (page: Page, label: string) => page.locator(`.field:has(> label:text-is("${label}")) input`).first();

test('the 20-minute test measures the rider, asks before a practice number is used, and gives it back', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'once, where a step can be skipped beside the big number');
  test.setTimeout(300_000);
  await page.clock.install({ time: new Date().setHours(9, 0, 0, 0) });
  await setUp(page, 'new');
  const asked: string[] = [];
  await answers(page, asked);
  await go(page, '#/settings');
  await box(page, 'FTP (watts)').fill('230'); await box(page, 'FTP (watts)').blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.locator('.toast button').first().click({ timeout: 3000 }).catch(() => undefined);
  await go(page, '#/workout/lib-20min');
  await expect(page.locator('table.steps')).toContainText('Your best even effort');
  await simulatedTrainer(page, 'practice');
  await go(page, '#/play/workout/lib-20min');
  await connect(page);
  await expect(page.locator('.player')).toContainText('For the 20-minute test the trainer lets go');
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(10_000);
  for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: /^Skip this step/ }).click(); await page.clock.runFor(2000); }
  await expect(page.locator('.rd-hero')).toContainText('The trainer has let go');
  await expect(page.locator('.rd-hero .rd-target')).not.toContainText(/holds/);
  await page.clock.runFor(20 * 60_000);
  await expect(page.locator('.rd-hero')).toContainText(/up to \d+ W/);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.locator('.test-res')).toContainText('A practice ride on the simulated trainer');
  const offer = page.getByRole('button', { name: /^Update my FTP to \d+ W$/ });
  expect((await offer.innerText()).match(/\d+/)![0]).not.toBe('218');
  await offer.click();
  await expect(page.locator('.test-res').getByText('Updated').first()).toBeVisible();
  expect(asked.some((q) => q.startsWith('Use the numbers from a practice ride?'))).toBe(true);
  await page.getByRole('button', { name: 'Discard ride…' }).first().click();
  await expect.poll(() => asked.some((q) => q.startsWith('Put your numbers back as they were?'))).toBe(true);
  await expect(page.getByText('Your numbers are as they were before this ride.')).toBeVisible();
  await expect(page).toHaveURL(/#\/today/);
  await go(page, '#/settings');
  await expect(box(page, 'FTP (watts)')).toHaveValue('230');
});

test('the player and the page before it on the smallest iPhone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-night', 'its own size');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install({ time: new Date().setHours(9, 0, 0, 0) });
  await setUp(page, 'new');
  await simulatedTrainer(page, 'practice');
  await go(page, '#/settings');
  await box(page, 'FTP (watts)').fill('230'); await box(page, 'FTP (watts)').blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.toast button').first().click({ timeout: 3000 }).catch(() => undefined);
  await go(page, '#/play/workout/lib-ss-3x15');
  // The four figures' names do not run into each other.
  const clash = () => page.evaluate(() => { const r = [...document.querySelectorAll('.pp .pl-figures .caption')].map((e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }); return r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
  expect(await clash()).toBe(false);
  await info.attach('before', { body: await page.screenshot(process.env.T1 ? { path: `/tmp/t1-${Math.random()}.png` } : {}), contentType: 'image/png' });
  // Nothing passes the edge of the page before the ride, before and after a trainer is connected, or on the player's short messages.
  const past = () => page.evaluate(() => [...document.querySelectorAll('.player *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest('svg, .pl-pick, .rp-pages'); }).map((e) => `${e.className} ${Math.round(e.getBoundingClientRect().right)}`).slice(0, 5));
  const cut = () => page.evaluate(() => [...document.querySelectorAll('.pp .pl-blocked, .pp .pp-runs, .pp .pl-start')].filter((e) => e.scrollHeight > e.clientHeight + 2).map((e) => e.className));
  expect(await past()).toEqual([]);
  expect(await cut()).toEqual([]);
  await connect(page);
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible();
  expect(await past()).toEqual([]);
  expect(await cut()).toEqual([]);
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(64_000);
  await info.attach('ride', { body: await page.screenshot(process.env.T1 ? { path: `/tmp/t1-${Math.random()}.png` } : {}), contentType: 'image/png' });
  const cards = await page.locator('.rb-card').evaluateAll((all) => all.map((e) => ({ h: e.clientHeight, need: e.scrollHeight })));
  expect(cards.length).toBeGreaterThan(2);
  for (const c of cards) { expect(c.h).toBeGreaterThanOrEqual(26); expect(c.need).toBeLessThanOrEqual(c.h + 1); }
  await page.locator('.rp-dots button', { hasText: 'Workout' }).click();
  await page.clock.runFor(1200);
  await info.attach('workout', { body: await page.screenshot(process.env.T1 ? { path: `/tmp/t1-${Math.random()}.png` } : {}), contentType: 'image/png' });
  const [axis, card, list] = await Promise.all(['.rp-workout .rd-chart-x', '.rp-workout .rd-chartcard', '.rp-workout .rb-list'].map((s) => page.locator(s).boundingBox()));
  expect(axis!.y + axis!.height).toBeLessThanOrEqual(card!.y + card!.height + 1);
  expect(card!.y + card!.height).toBeLessThanOrEqual(list!.y + 1);
  await expect(page.locator('.rp-step.next')).toContainText(/Next · \d+–\d+ W/);
  await page.goto('about:blank');
  await page.goto('./#/today');
  await expect(page.locator('.ride-notice')).toBeVisible({ timeout: 30_000 });   // the app is up again, and has found the ride the closing ended
  await page.evaluate(() => { location.hash = '#/play/workout/none'; });
  await expect(page.locator('.pl-empty')).toBeVisible({ timeout: 20_000 });
  expect(await past()).toEqual([]);
});
