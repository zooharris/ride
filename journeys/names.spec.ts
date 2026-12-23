import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, makePlan, setUp, simulatedTrainer } from './rider';

/** The full names of load and intensity wherever there is room, fitting the screen at every size (22 Dec 2026). */
const shot = async (page: Page, project: string, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/n-${name}-${project}.png` }); };
/** On one line, or wrapped between figures: never wider than the box it sits in. */
const fits = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1));

test('load and intensity are named in full on the pages with room', async ({ page }, info) => {
  const s = await setUp(page, 'power');
  await answers(page);
  const P = info.project.name;
  await simulatedTrainer(page);
  await go(page, '#/workout/lib-ss-3x12?from=library');
  if (!(await page.getByText(/Effective Load \d+ · Effective Intensity 0\.\d\d/).count())) {
    await go(page, '#/library');
    await page.locator('a[href*="#/workout/"]').nth(3).click();
  }
  await expect(page.getByText(/Effective Load \d+ · Effective Intensity 0\.\d\d/).first()).toBeVisible();
  await looksRight(s, info, 'A workout'); await shot(page, P, 'workout');
  const id = /workout\/([^?]+)/.exec(page.url())![1];
  await go(page, `#/build?copy=${id}`);
  await expect(page.getByText(/Effective Load \d+ · Effective Intensity 0\.\d\d/).first()).toBeVisible();
  await looksRight(s, info, 'The ride builder'); await shot(page, P, 'builder');
  await go(page, `#/play/workout/${id}`);
  await expect(page.locator('.pl-figures .caption').filter({ hasText: 'Effective Load' })).toBeVisible();
  await expect(page.locator('.pl-figures .caption').filter({ hasText: 'Effective Intensity' })).toBeVisible();
  await shot(page, P, 'player');
  expect(await fits(page, '.pl-figures > div'), 'the set-up page\'s figures fit').toBe(true);
  await makePlan(page);
  await go(page, '#/plan');
  await page.locator('a[href^="#/plan/"]').first().click();
  await expect(page.getByRole('heading', { name: 'Weekly Effective Load' })).toBeVisible();
  const week = page.locator('details.panel summary').first();
  await expect(week).toContainText(/Effective Load \d+/);
  await week.scrollIntoViewIfNeeded();
  await looksRight(s, info, 'A plan'); await shot(page, P, 'plan');
  await page.getByRole('link', { name: 'Print' }).click();
  await expect(page.getByText(/Effective Load, shown as “load”, is what a session costs you/).first()).toBeAttached();
  await page.goBack();
  const ride = page.locator('details.panel a[href*="planned"], details.panel a[href*="workout/"]').first();
  await ride.click();
  const replace = page.getByRole('button', { name: 'Replace', exact: true });
  if (await replace.count()) {
    await replace.click();
    // The list opens on the session's own kind, and which session comes first depends on the day of the week.
    await page.getByRole('dialog').getByRole('button', { name: 'Rides', exact: true }).click();
    await expect(page.locator('.cal-item .row-lines').filter({ hasText: /Effective Load \d+/ }).first()).toBeVisible();
    await shot(page, P, 'replace');
  }
});
