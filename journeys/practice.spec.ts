import { expect, test, type Page } from '@playwright/test';
import { LIBRARY } from '../src/library/workouts';
import { answers, go, looksRight, makePlan, openFirstRide, setUp, setUpByHand, simulatedTrainer } from './rider';
import { dayFrom, oneLine, putRows, scored, settled, startAgain, table } from './says';

/**
 * A practice ride on the simulated trainer (24 Dec 2026): named as one wherever it is shown, left out of load, fitness,
 * records and Insights, and never the planned session done. (A practice test and its numbers: journeys/stc.spec.ts.)
 */
/** What counts, as the rider reads it: the week and the fitness on Today, the Lab's front page, its records, and Insights. */
async function whatCounts(page: Page): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const at of ['#/today', '#/lab', '#/lab/chart/records', '#/insights', '#/plan']) {
    await go(page, at);
    await settled(page, 'main');
    out[at] = (await settled(page, 'main')).split('\n').map(oneLine).filter((l) => l && !/^(Last synced|Good (morning|afternoon|evening))|ago$/.test(l)).join('\n');
  }
  return out;
}

// To be switched on (24 Dec 2026): not yet seen to pass on a quiet machine since the lines were joined; what is still open is the stand-in rider's own settling, not a fault known in the app.
test.fixme('a planned ride ridden for practice: kept and named, counted toward nothing, and the session still to do', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(300_000);
  await answers(page);
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  await page.clock.install({ time: noon });
  const s = await setUp(page, 'power');
  await expect.poll(async () => (await table<{ key: string; value: unknown }>(page, 'settings')).find((x) => x.key === 'effectiveReady')?.value, { timeout: 60_000 }).toBe(true);
  await scored(page);
  await makePlan(page);
  await simulatedTrainer(page, 'practice');
  await whatCounts(page);
  const before = await whatCounts(page);
  await go(page, '#/calendar?v=list');
  await openFirstRide(page, true);
  const name = (await page.locator('main h1').first().innerText()).trim(), href = await page.evaluate(() => location.hash);
  await page.getByRole('link', { name: 'Ride indoors on the trainer' }).first().click();
  await page.getByRole('button', { name: 'Choose your trainer' }).click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  const seconds = await page.locator('.pl-figures .pl-fig').first().innerText().then((t) => t.split(':').map(Number).reduce((a, b) => a * 60 + b, 0));
  await page.getByRole('button', { name: 'Start ride' }).click();
  // Long enough that a real ride would have been the session done (five minutes, and a fifth of it; journeys/ride.spec.ts).
  await page.clock.runFor(Math.max(6 * 60, seconds / 5 + 60) * 1000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.locator('body')).toContainText('Practice ride');
  await expect(page.locator('body')).not.toContainText("Today's planned session");
  await looksRight(s, info, 'A practice ride, finished');
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toContainText('Saved as a practice ride. It counts toward nothing, and the session is still to do.', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();
  await page.clock.resume();

  // Nothing went to the data service, and nothing that counts has moved.
  expect(s.ledger.requests.filter((r) => /^uploaded|POST .*activities/.test(r))).toEqual([]);
  const after = await whatCounts(page);
  for (const at of Object.keys(before)) expect(after[at], at).toBe(before[at]);
  // The session is still to do, on its page.
  await go(page, href);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ride indoors on the trainer' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Done', exact: true })).toHaveCount(0);
  // Not in the list of activities until asked for; then named, on its row and on its own page.
  await go(page, '#/rides');
  await expect(page.locator('main')).toContainText(/activit/);
  await expect(page.locator('.actlist')).not.toContainText('Practice ride');
  await go(page, '#/rides?all=1');
  const row = page.locator('.actlist a', { hasText: 'Practice ride' });
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page.locator('main')).toContainText('A practice ride on a simulated trainer: its numbers are a made-up rider’s, so it counts toward nothing.');
  await expect(page.locator('main')).not.toContainText(`against ${name}`);
  await looksRight(s, info, 'A practice ride, its page');
  // The rider's own numbers are as they were.
  const [p] = await table<Record<string, unknown>>(page, 'profile');
  expect({ ftp: p.ftp, lthr: p.lthr, maxHr: p.maxHr }).toEqual({ ftp: 255, lthr: 166, maxHr: 186 });
  expect(s.problems).toEqual([]);
});

test('with the simulated trainer on, a ride says it is practice before it starts, and a new rider’s first ride for practice leaves nothing on record', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  test.setTimeout(180_000);
  await answers(page);
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  await page.clock.install({ time: noon });
  await setUp(page, 'new');
  await simulatedTrainer(page, 'practice');
  await go(page, '#/play/free');
  await page.getByRole('button', { name: /^Smart trainer/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(8 * 60_000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toContainText('Saved as a practice ride. It counts toward nothing.', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();
  await page.clock.resume();
  await go(page, '#/today');
  await expect(page.locator('.readiness')).toContainText('No days of training count toward your fitness so far.');
  await go(page, '#/insights');
  await expect(page.locator('main')).toContainText('You have no activities yet.');
  await go(page, '#/lab');
  await expect(page.locator('main')).toContainText('Needs a ride');
});

/**
 * The same with a rider whose data stands still (25 Dec 2026): nothing connected, two weeks of rides of their own, and a
 * ride planned for today. It is ridden for practice, long enough that a real one would have been the session done.
 */
test('today’s ride tried on the simulated trainer: labeled practice, nothing that counts has moved, and the session is still to do', async ({ page }, info) => {
  test.setTimeout(240_000);
  await answers(page);
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  await page.clock.install({ time: noon });
  const s = await setUpByHand(page, { power: true, hr: true, ftp: 220, lthr: 162, maxHr: 184, weightLb: 160 });
  await putRows(page, 'rides', [1, 3, 5, 8, 10, 12].map((n) => ({ id: `file-own-${n}`, date: dayFrom(-n), startTime: `${dayFrom(-n)}T08:00:00`, name: 'Made-up bridge loop', type: 'Ride', sport: 'ride', seconds: 5400, tss: 70, source: 'file' })));
  await startAgain(page);
  const RIDE = 'lib-ss-3x15', name = LIBRARY.find((w) => w.id === RIDE)!.name;
  await go(page, `#/workout/${RIDE}?from=library`);
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);
  await simulatedTrainer(page, 'practice');
  await whatCounts(page);
  const before = await whatCounts(page), session = await table<{ id: string }>(page, 'planned');
  expect(before['#/today']).toContain(name);

  const href = `#/workout/${RIDE}?from=calendar&date=${dayFrom(0)}`;
  await go(page, href);
  // The browser on an iPhone has no Bluetooth, so a session there offers no ride on the trainer (player/platform); its player is opened by its address.
  const offered = info.project.name !== 'iphone-apple-engine', indoors = page.getByRole('link', { name: 'Ride indoors on the trainer' });
  if (offered) await indoors.first().click();
  else { await expect(page.getByRole('button', { name: 'Ride today' })).toBeVisible(); await expect(indoors).toHaveCount(0); await go(page, `#/play/planned/${session[0].id}`); }
  await page.locator('.pl-dev', { hasText: /Smart trainer/i }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(20 * 60_000);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.locator('body')).toContainText('Practice ride');
  // Said before it is saved, at every size (25 Dec 2026: until then on a computer only).
  await expect(page.getByText(/^A practice ride is kept on .+ when you save it, and counts toward nothing\.$/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText("Today's planned session");
  await looksRight(s, info, 'Practice, finished');
  await page.getByRole('button', { name: 'Save ride' }).first().click();
  await expect(page.locator('.rd-saved').first()).toContainText('Saved as a practice ride. It counts toward nothing, and the session is still to do.', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).first().click();

  const after = await whatCounts(page);
  for (const at of Object.keys(before)) expect(after[at], at).toBe(before[at]);
  expect(await table(page, 'planned')).toEqual(session);
  await go(page, href);
  if (offered) await expect(indoors.first()).toBeVisible();
  else await expect(page.getByRole('button', { name: 'Ride today' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Done', exact: true })).toHaveCount(0);
  // Listed only when asked for, and then by what it is.
  await go(page, '#/rides');
  await expect(page.locator('.actlist')).toContainText('Made-up bridge loop');
  await expect(page.locator('.actlist')).not.toContainText('Practice ride');
  await go(page, '#/rides?all=1');
  const row = page.locator('.actlist a', { hasText: 'Practice ride' });
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page.locator('main')).toContainText('A practice ride on a simulated trainer: its numbers are a made-up rider’s, so it counts toward nothing.');
  await looksRight(s, info, 'Practice, its page');
  expect(s.problems).toEqual([]);
});
