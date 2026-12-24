import { expect, test, type Page } from '@playwright/test';
import { answers, go, setUp, simulatedTrainer } from './rider';

/**
 * 24 Dec 2026: Antogo open in two windows. A ride being recorded in one is that window's: the other says so and offers
 * nothing. When the window with the ride closes in the middle of it, the ride is offered to be saved, at once. A saved
 * ride's summary, left by its address, is gone. And an address opens its own page.
 */
const start = async (page: Page, address: string) => {
  await go(page, address);
  await page.getByRole('button', { name: /^Smart trainer|Choose your trainer/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
};

test('a ride in one window, seen from another; then the window closes in the middle of it', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  await setUp(page, 'new');
  await answers(page);
  await simulatedTrainer(page);
  await start(page, '#/play/free');
  await expect(page.getByRole('button', { name: 'End ride' })).toBeVisible();
  await page.waitForTimeout(12_000);                      // past the countdown and the first writing of the recording
  const other = await context.newPage();
  await other.goto('./');
  await expect(other.getByText('is being recorded in another window now')).toBeVisible();
  await expect(other.getByText('before the browser closed')).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Discard…' })).toHaveCount(0);
  await expect(other.getByRole('link', { name: 'Save it' })).toHaveCount(0);
  await page.close();
  await expect(other.getByText('before the browser closed')).toBeVisible({ timeout: 15_000 });
  await expect(other.getByText('is being recorded in another window now')).toHaveCount(0);
  await other.getByRole('link', { name: 'Save it' }).click();
  await other.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(other.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  await go(other, '#/today');
  await expect(other.getByText('before the browser closed')).toHaveCount(0);
});

test('a saved summary left by its address is gone; and an address opens its own page', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  await setUp(page, 'new');
  await answers(page);
  await simulatedTrainer(page);
  await start(page, '#/play/workout/lib-ramp');
  await expect(page.getByText('Before the ramp', { exact: true })).toBeVisible();      // never "of 62"
  await page.getByRole('button', { name: 'Keyboard keys' }).click();
  await expect(page.getByText('Pause or resume')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Pause or resume')).toHaveCount(0);
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  // Not by Done: straight to the next test's address.
  await go(page, '#/play/workout/lib-stc');
  await expect(page.getByRole('heading', { name: 'STC test' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save ride' })).toHaveCount(0);
  await go(page, '#/play/workout/lib-ramp');
  await expect(page.getByRole('button', { name: 'Save ride' })).toHaveCount(0);
  for (const [address, shows] of [['./#/help/library-ramp', 'Ride a ramp test'], ['./#/workout/lib-stc', 'STC test']]) {
    await page.goto('about:blank');
    await page.goto(address);
    await expect(page.getByRole('heading', { name: shows }).first()).toBeVisible();
  }
});

test('setup comes first at any address; then reloading a page stays on it', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  await setUp(page, 'new');
  const pages = ['today', 'calendar', 'plan', 'library', 'library?tab=strength', 'workout/lib-ramp', 'play/workout/lib-ramp', 'build', 'rides', 'insights', 'lab', 'lab/chart/overlay', 'help', 'help/plan-no-ftp', 'export', 'notices', 'garmin-key', 'settings', 'settings/connections', 'settings?open=thresholds'];
  for (const at of pages) {
    await go(page, `#/${at}`);
    const heading = await page.locator('h1, h2').first().innerText();
    const was = await page.evaluate(() => location.hash);
    await page.reload();
    await expect(page.locator('h1, h2').first(), at).toHaveText(heading);
    expect(await page.evaluate(() => location.hash), at).toBe(was);
  }
  // Someone who has not finished setup gets setup, whatever the address, and reloading in the middle of it does not pass it by.
  const fresh = await (await page.context().browser()!.newContext({ serviceWorkers: 'block' })).newPage();
  for (const at of ['workout/lib-ramp', 'settings', 'lab', 'play/workout/lib-ramp']) {
    await fresh.goto('about:blank');
    await fresh.goto(new URL(`./#/${at}`, page.url().split('#')[0]).href);
    await expect(fresh.getByRole('button', { name: 'Start using Antogo' })).toBeVisible();
    await fresh.reload();
    await expect(fresh.getByRole('button', { name: 'Start using Antogo' })).toBeVisible();
  }
  await fresh.context().close();
});
