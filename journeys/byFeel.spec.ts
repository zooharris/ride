import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, setUp, simulatedTrainer } from './rider';
import { table } from './says';

/**
 * A rider with none of their numbers and nothing connected (the third tester's faults 1, 2, 3 and 38, 25 Dec 2026): an
 * ordinary ride starts, each step says how it should feel, and the ride counts; so does a session logged by hand.
 */
const text = (page: Page) => page.locator('body').innerText();

test('a ride by feel, from the first screen to the record', async ({ page }, info) => {
  test.setTimeout(240_000);
  await answers(page);
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  await page.clock.install({ time: noon });
  const s = await setUp(page, 'new');
  await simulatedTrainer(page);
  await go(page, '#/play/workout/lib-ss-3x15');
  await expect(page.locator('body')).toContainText('each step says how hard it should feel. Nothing is connected, so the ride records its time and nothing else.');
  await looksRight(s, info, 'Before a ride by feel');
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(20_000);
  await expect(page.locator('body')).toContainText('By feel: ');
  expect(await text(page)).not.toMatch(/Zone 7|a sprint/);
  await looksRight(s, info, 'Riding by feel');
  await page.clock.runFor(30 * 60_000);
  expect(await text(page)).not.toMatch(/Zone 7|a sprint|0%|Below the zone|Above the zone|Reduce intensity/);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.getByRole('button', { name: 'Save ride' }).first()).toBeVisible();
  expect(await text(page)).not.toMatch(/\b0%/);
  await looksRight(s, info, 'A ride by feel, finished');
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect.poll(async () => (await table(page, 'rides')).length, { timeout: 20_000 }).toBe(1);
});

test('the threshold heart-rate test asks for a heart-rate monitor, and its warm-up is said in words', async ({ page }, info) => {
  test.setTimeout(180_000);
  await answers(page);
  const s = await setUp(page, 'new');
  await simulatedTrainer(page);
  await go(page, '#/play/workout/lib-lthr-30');
  await expect(page.locator('.pl-blocked')).toContainText('Connect a heart-rate monitor');
  await page.locator('.pl-blocked').getByRole('button', { name: 'Choose heart rate' }).click();
  await page.getByRole('menuitem', { name: /Simulated heart/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
  await expect(page.locator('body')).toContainText('By feel: ', { timeout: 15_000 });
  await page.waitForTimeout(3_000);
  expect(await text(page)).not.toMatch(/Zone 7|a sprint|Time in target zone|In zone/);
  await looksRight(s, info, 'The threshold heart-rate test, warming up');
});

test('sessions logged by hand are activities, and count', async ({ page }, info) => {
  await answers(page);
  const s = await setUp(page, 'new');
  await go(page, '#/workout/lib-z2-60?from=library');
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);
  // A ride's page promises nothing that this rider does not have (faults 20, 35 and 39).
  await go(page, '#/workout/lib-ss-3x15?from=library');
  await page.getByRole('button', { name: /^Road/ }).click();
  await expect(page.locator('main')).toContainText('For riding outdoors: your average over each step is what counts.');
  await expect(page.locator('main')).toContainText('If you have no cadence sensor');
  expect(await page.locator('main').innerText()).not.toMatch(/wider ranges|A test finds/);
  await expect.poll(async () => (await table(page, 'planned')).length).toBe(1);
  const [p] = await table<{ date: string; workoutId: string }>(page, 'planned');
  const at = `#/workout/${p.workoutId}?from=calendar&date=${p.date}`;
  await go(page, at);
  await page.locator('.chips').getByRole('button', { name: '3', exact: true }).click();   // the rider says how hard it was: nothing is filled in for them
  await page.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.locator('body')).toContainText('Done, logged by hand');
  await go(page, '#/rides');
  const row = page.locator('.actlist .act');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/logged.by.hand/);
  await expect(row.locator('.act-load')).toContainText(/[1-9]\d*/);
  await looksRight(s, info, 'Activities, a session logged by hand');
  // Its page is the session's own: there is no recording to open.
  await row.click();
  await expect(page.locator('body')).toContainText('Undo: not done yet');
  await page.goBack();
  await expect(row).toHaveCount(1);
});
