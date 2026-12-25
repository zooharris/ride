import { expect, test } from '@playwright/test';
import { answers, go, makePlan, setUp, simulatedTrainer } from './rider';
import { oneLine, settled, table } from './says';

/**
 * Every page by its own address (24 Dec 2026): opened by a link, reloaded, opened afresh, and left by Back. The pages that
 * need nothing on record are in journeys/windows.spec.ts; these are the ones about something the rider has: a plan and
 * its print, an activity, a question in Insights, a page of the Lab, each connection, each way to build a workout.
 */
const head = async (page: import('@playwright/test').Page) => oneLine(await page.locator('main h1, main h2, .print-page h1, h1, h2').first().innerText());

test('every page reloads to itself, opens afresh at its address, and Back returns to the page before', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  test.setTimeout(300_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await expect.poll(async () => (await table(page, 'rides')).length, { timeout: 30_000 }).toBeGreaterThan(200);
  await makePlan(page);
  const [plan] = await table<{ id: string }>(page, 'plans');
  const links = async (at: string, like: string) => { await go(page, at); await settled(page); return page.locator(`main a[href*="${like}"]`).evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href')!))]); };
  const rides = await links('#/rides', '#/rides/'), questions = await links('#/insights', '#/insights/'), charts = await links('#/lab', '#/lab/chart/'), families = await links('#/lab', '#/lab/family/');
  expect(rides.length).toBeGreaterThan(10); expect(questions.length).toBeGreaterThan(4); expect(charts.length).toBeGreaterThan(10); expect(families.length).toBeGreaterThan(5);
  const pages = [`#/plan/${plan.id}`, `#/plan/${plan.id}/edit`, `#/print/${plan.id}`, rides[0], rides[3], questions[0], questions.at(-1)!, charts[1], charts.at(-1)!, families[0],
    ...['', '/garmin', '/apple-health', '/intervals', '/sources', '/folder', '/coach', '/devices'].map((x) => `#/settings/connections${x}`),
    ...['', '?kind=ride', '?kind=run', '?kind=strength', '?kind=mobility', '?kind=walk', '?copy=lib-ss-3x15'].map((x) => `#/build${x}`), '#/calendar?v=list', '#/rides?v=month', '#/library?q=dunn'];
  const wrong: string[] = [];
  let last = { at: '#/today', head: '' };
  await go(page, last.at);
  last.head = await head(page);
  for (const at of pages) {
    await page.evaluate((h) => { location.hash = h; }, at);
    await settled(page);
    const says = await head(page), is = await page.evaluate(() => location.hash);
    if (is !== at) wrong.push(`${at} became ${is}`);
    await page.goBack();
    await settled(page);
    if ((await page.evaluate(() => location.hash)) !== last.at) wrong.push(`Back from ${at} went to ${await page.evaluate(() => location.hash)}, not ${last.at}`);
    else if ((await head(page)) !== last.head) wrong.push(`Back from ${at}: "${await head(page)}", not "${last.head}"`);
    await page.goForward();
    await settled(page);
    await page.reload();
    await settled(page);
    if ((await head(page)) !== says || (await page.evaluate(() => location.hash)) !== at) wrong.push(`${at} reloaded: "${await head(page)}" at ${await page.evaluate(() => location.hash)}, was "${says}"`);
    last = { at, head: says };
  }
  // Opened afresh, as from a bookmark.
  for (const at of [`#/plan/${plan.id}`, rides[0], questions[0], charts[1]]) {
    await page.goto('about:blank');
    await page.goto(`./${at}`);
    await settled(page);
    expect(await page.evaluate(() => location.hash)).toBe(at);
    await expect(page.locator('main')).toBeVisible();
  }
  // An address with nothing at it says so, and leads somewhere.
  await go(page, '#/workout/no-such-ride');
  await expect(page.getByText('That workout is not in the library.')).toBeVisible();
  await go(page, '#/rides/no-such-activity');
  await expect(page.getByRole('link', { name: 'All activities' })).toBeVisible();
  expect(wrong).toEqual([]);
  expect(s.problems).toEqual([]);
});

test('reloading in the middle of a ride: what was ridden is kept, offered on Today, and saved as one ride', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(150_000);
  await answers(page);
  await setUp(page, 'new');
  await simulatedTrainer(page);
  await go(page, '#/play/free');
  await page.locator('.pl-dev', { hasText: /Smart trainer/i }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
  await expect(page.getByRole('button', { name: 'End ride' }).first()).toBeVisible();
  await page.waitForTimeout(12_000);                      // past the countdown and the first writing of the recording
  await page.reload();
  // The ride does not carry on by itself, and nothing says that it is still being recorded.
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await go(page, '#/today');
  const notice = page.locator('.ride-notice');
  await expect(notice).toContainText('You were recording Free ride', { timeout: 20_000 });
  await expect(notice).toContainText('The page was closed or loaded again, which ends a ride');
  await expect(notice).not.toContainText('in another window');
  await notice.getByRole('link', { name: 'Save it' }).click();
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toBeVisible({ timeout: 20_000 });
  await go(page, '#/today');
  await expect(page.locator('.ride-notice')).toHaveCount(0);
  expect((await table<{ status: string }>(page, 'recordings')).length).toBe(1);
});

/**
 * An address that changes in the instant between the app's first drawing and its listening for changes (25 Dec 2026): the
 * app then stood on Today for good, with the new address above it. A page opened in the first moment, in Apple's engine
 * above all, met this: the journey of the folder that fails its check (folder.spec), four runs on GitHub's machines.
 */
test('an address changed the moment the app is first drawn is followed', async ({ page }, info) => {
  test.skip(!['laptop-day', 'iphone-apple-engine'].includes(info.project.name), 'one size in each engine is enough: nothing here depends on it');
  const s = await setUp(page, 'new');
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      if (!document.getElementById('app')?.firstElementChild) return;
      seen.disconnect();
      location.hash = '#/settings/connections/folder';
    });
    seen.observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(page).toHaveURL(/#\/settings\/connections\/folder/);
  await expect(page.locator('.stepways')).toBeVisible();
  expect(s.problems).toEqual([]);
});

/**
 * "Leave without saving?" is for what is not saved (25 Dec 2026). A rider who left Settings as soon as it was saved was asked
 * all the same, and until they answered, the page they had gone to did not appear: restore.spec, in Apple's engine.
 */
test('Settings left in the very moment it is saved asks nothing; left with a change, it asks', async ({ page }, info) => {
  test.skip(!['laptop-day', 'iphone-apple-engine'].includes(info.project.name), 'one size in each engine is enough: nothing here depends on it');
  const s = await setUp(page, 'new');
  const hours = page.locator('.field:has(> label:text-is("Hours per week")) input'), save = page.getByRole('button', { name: 'Save', exact: true }), question = page.locator('.ask');
  const change = async (to: string) => { await go(page, '#/settings'); await hours.fill(to); await hours.blur(); await expect(save).toBeEnabled(); };
  /** Presses Save, and goes to the plan at once, or in the instant that Save has gone gray. */
  const leave = (when: 'at once' | 'when gray') => page.evaluate((w) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Save')!, away = () => { location.hash = '#/plan'; };
    if (w === 'when gray') { const o = new MutationObserver(() => { if (b.disabled) { o.disconnect(); away(); } }); o.observe(b, { attributes: true }); }
    b.click();
    if (w === 'at once') setTimeout(away, 0);
  }, when);
  for (const [when, to] of [['when gray', '7'], ['at once', '8']] as const) {
    await change(to);
    await leave(when);
    await expect(page.getByRole('button', { name: 'Build the plan' }), when).toBeVisible();
    await expect(question).toHaveCount(0);
    await go(page, '#/settings');
    await expect(hours).toHaveValue(to);
  }
  await change('9');
  await go(page, '#/plan');
  await expect(question).toContainText('Leave without saving?');
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(hours).toHaveValue('9');
  await expect(page).toHaveURL(/#\/settings/);
  expect(s.problems).toEqual([]);
});
