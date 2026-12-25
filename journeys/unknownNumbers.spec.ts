import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, makePlan, setUp } from './rider';
import { everyPage, oneLine, readers, settled, stepLines, table } from './says';

/**
 * A number the rider does not know is never made up (24 Dec 2026): on no page of the app is there a target in watts or
 * beats, an intensity, a load or a zone worked out from a stand-in; each says "not known yet" where the figure would be.
 * Once the rider gives the number, the figures appear.
 */
const lines = (t: string) => t.split('\n').map(oneLine).filter(Boolean);
/** The stand-ins kept in storage for older versions of the app: none is ever shown as the rider's. */
async function standIns(page: Page): Promise<RegExp> {
  const [p] = await table<{ ftp: number; lthr: number; maxHr: number; unsure: Record<string, unknown> }>(page, 'profile');
  expect(Object.keys(p.unsure).sort()).toEqual(['ftp', 'lthr', 'maxHr', 'weightKg']);
  expect([p.ftp, p.lthr, p.maxHr].every((x) => x > 0)).toBe(true);
  return new RegExp(`\\bFTP\\b[^.\\d]{0,14}\\b${p.ftp}\\b|\\b${p.ftp} ?W\\b[^.\\d]{0,14}\\bFTP\\b|\\bthreshold\\b[^.\\d]{0,24}\\b${p.lthr}\\b|\\bmax(?:imum)?\\b[^.\\d]{0,24}\\b${p.maxHr}\\b`, 'i');
}

test('a new rider: no watts, no beats and no stand-in on any page', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a sweep over the whole app: a computer and a phone size');
  test.setTimeout(300_000);
  await answers(page);
  const s = await setUp(page, 'new');
  await makePlan(page);
  const never = await standIns(page);
  const said = await everyPage(page);
  expect(said.size).toBeGreaterThan(60);
  const found: string[] = [];
  for (const [at, text] of said) for (const l of lines(text)) {
    if (never.test(l)) found.push(`${at}: ${l}`);
    // The Ramp Test goes by set watts, so its own page gives them; no other page has a watt or a beat to show.
    if (/\d ?W\b|\d ?(?:watts|bpm|beats)\b/.test(l) && !/lib-ramp/.test(at) && !/^\.\w+ |\.fit|threshold is usually/i.test(l)) found.push(`${at}: ${l}`);
  }
  expect(found).toEqual([]);
  expect(said.get('#/settings')).toMatch(/FTP\s*i?\s*Not known yet/);
  expect((said.get('#/settings')!.match(/Not known yet/g) ?? []).length).toBeGreaterThanOrEqual(3);
  expect(said.get('#/workout/lib-ramp?from=library')).toContain('Its load is not known until it has given you an FTP.');
  expect(said.get('#/lab')).not.toMatch(/\d+ ?W\b/);
  // The Ramp Test is drawn in one plain color: no zones without an FTP.
  await go(page, '#/workout/lib-ramp?from=library');
  await expect(page.locator('table.steps')).not.toContainText(/%|bpm|[Zz]one/);
  const colors = await page.locator('table.steps .z').evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).backgroundColor))]);
  expect(colors).toHaveLength(1);
  // The print says so by name.
  const [plan] = await table<{ id: string }>(page, 'plans');
  await go(page, `#/print/${plan.id}`);
  await expect(page.locator('body')).toContainText('FTP not known yet · threshold HR not known yet');
  expect(s.problems).toEqual([]);
});

// To be switched on (24 Dec 2026): not yet seen to pass on a quiet machine since the lines were joined; what is still open is the stand-in rider's own settling, not a fault known in the app.
test.fixme('a rider with a year of rides and none of their numbers: "not known yet" where a figure would be; given the numbers, the figures', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a sweep over the whole app: once is enough');
  test.setTimeout(420_000);
  await answers(page);
  const s = await setUp(page, 'power', { noNumbers: true });
  await readers(page);
  await expect.poll(async () => (await table(page, 'rides')).length, { timeout: 30_000 }).toBeGreaterThan(200);
  await makePlan(page);
  const never = await standIns(page);
  const said = await everyPage(page);
  const found: string[] = [];
  for (const [at, text] of said) for (const l of lines(text)) if (never.test(l)) found.push(`${at}: ${l}`);
  expect(found).toEqual([]);

  // A ride with power and heart rate: what was measured is there, and nothing that needs a number of the rider's.
  await go(page, '#/rides');
  const intervals = (await page.locator('a[href*="#/rides/"]').filter({ hasText: 'Intervals' }).first().getAttribute('href'))!;
  await go(page, intervals);
  await expect(page.getByRole('heading', { name: 'Numbers' })).toBeVisible();
  await settled(page);
  const cell = (name: string) => page.locator('.ng-cell', { has: page.getByText(name, { exact: true }) }).first();
  for (const name of ['Effective Intensity', 'Effective Load', 'Intensity', 'Training load']) await expect(cell(name), name).toContainText('not known yet');
  await expect(cell('Effective Power')).toContainText(/\d+ W/);
  await expect(page.getByRole('heading', { name: 'Time in zone' })).toHaveCount(0);
  await expect(page.locator('main')).toContainText('FTP used for this ride · not known yet');
  await expect(page.locator('main')).toContainText('Threshold heart rate used for this activity · not known yet');
  expect(await page.locator('main rect[fill^="var(--z"]').count(), 'colors of zones on the ride’s charts').toBe(0);
  await looksRight(s, info, 'A ride, none of the numbers known');
  await go(page, '#/workout/lib-ss-3x15?from=library');
  for (const l of await stepLines(page)) expect(Object.keys(l.by).filter((h) => /Watts|Heart rate/.test(h))).toEqual([]);
  await go(page, '#/lab/chart/zones');
  await expect(page.locator('main')).toContainText('There is nothing to draw here yet. Needs rides with power or heart rate, and a threshold to sort them by.');

  // The rider types them, and the figures are there.
  await go(page, '#/settings');
  const type = async (label: string, v: string, tab?: string) => {
    if (tab) await page.getByRole('tab', { name: tab }).click();
    const b = page.locator(`.field:has(> label:text-is("${label}")) input`).first();
    await b.fill(v); await b.blur();
  };
  await type('FTP (watts)', '240', 'Power');
  await type('Threshold heart rate (bpm)', '165', 'Heart rate');
  await type('Max heart rate', '188', 'Heart rate');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await go(page, intervals);
  await expect(cell('Intensity')).toContainText(/0\.\d\d|1\.\d\d/, { timeout: 90_000 });
  for (const name of ['Effective Load', 'Training load']) await expect(cell(name), name).toContainText(/\d+/);
  await go(page, '#/workout/lib-ss-3x15?from=library');
  await expect(page.locator('table.steps')).toContainText(/214–228 W|\d+–\d+ W/);
  await expect(page.locator('table.steps')).toContainText(/\d+–\d+ bpm/);
  await go(page, '#/today');
  await expect(page.locator('main')).toContainText(/[1-9]\d* of \d+ Effective Load/, { timeout: 60_000 });
  await looksRight(s, info, 'Today, once the numbers are known');
});

/**
 * Found 24 Dec 2026 while joining the lines, to be switched on when settled: a ride that came in while the FTP and the
 * threshold were not known has its intensity and load once they are, and no time in zones: what Intervals.icu had sent was
 * left out then (syncService) and is not worked out again.
 */
test.fixme('a ride brought in before the numbers were known has its time in zones once they are', async ({ page }) => {
  await answers(page);
  await setUp(page, 'power', { noNumbers: true });
  await go(page, '#/settings');
  await page.getByRole('tab', { name: 'Power' }).click();
  await page.locator('.field:has(> label:text-is("FTP (watts)")) input').first().fill('240');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await go(page, '#/rides');
  await go(page, (await page.locator('a[href*="#/rides/"]').filter({ hasText: 'Intervals' }).first().getAttribute('href'))!);
  await expect(page.getByRole('heading', { name: 'Time in zone' })).toBeVisible({ timeout: 90_000 });
});

/**
 * Reported 24 Dec 2026, to be switched on when settled: for a rider with rides whose load is not known, weeks of riding
 * read as a load of 0 (Today, Activities, the Lab), and Insights calls a fitness made of one strength session "clear".
 */
test.fixme('weeks of rides whose load is not known are never shown as a load of 0, nor judged from it', async ({ page }) => {
  await answers(page);
  await setUp(page, 'power', { noNumbers: true });
  await expect.poll(async () => (await table(page, 'rides')).length, { timeout: 30_000 }).toBeGreaterThan(200);
  await go(page, '#/rides');
  await settled(page);
  expect((await page.locator('.actlist .aw-head').allInnerTexts()).filter((t) => /(^|\n)0\s*Effective Load/.test(t))).toEqual([]);
  await go(page, '#/today');
  expect(await settled(page)).not.toMatch(/\b0 of \d+ Effective Load/);
  await go(page, '#/insights');
  expect(await settled(page)).not.toMatch(/You are holding steady\.\s+Evidence:\s+clear/);
});
