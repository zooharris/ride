import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, makePlan, setUpByHand, type Answers } from './rider';
import { oneLine, readers, settled, stepLines, table } from './says';

/**
 * The first riding day of a new plan (24 Dec 2026). A rider whose targets rest on a number they do not know gets the test
 * that finds it on their first riding day, and easy rides by feel around it; a rider who knows the number gets no such test.
 */

/** The plan's rides in order, as its own page lists them week by week: the week, the day, the ride and why it is there. */
async function plannedRides(page: Page): Promise<Array<{ week: string; day: string; name: string; why: string }>> {
  const [plan] = await table<{ id: string }>(page, 'plans');
  await go(page, `#/plan/${plan.id}`);
  await expect(page.getByRole('heading', { name: 'Week by week' })).toBeVisible();
  const text = (await settled(page, 'main')).split('\n').map(oneLine).filter(Boolean);
  // "Ramp Test" and, under it, "Thu, Dec 24 · Ride · A test: …".
  let week = '';
  return text.flatMap((l, i) => { if (/^Week of /.test(l)) week = l; const m = l.match(/^([A-Z][a-z]{2}, [A-Z][a-z]{2} \d+) · Ride · (.*)$/); return m ? [{ week, day: m[1], name: text[i - 1], why: m[2] }] : []; });
}
/** By feel; a ride with a harder part in it says so, and says how to ride the rest. */
const EASY = /by feel(, (with .+ in it\. Ride the rest )?at a pace at which you could talk in full sentences| for the day after the long ride)/;

const CASES: Array<{ who: string; says: Answers; first: string; why: RegExp }> = [
  { who: 'rides with power and knows neither number', says: { power: true }, first: 'Ramp Test', why: /^The Ramp Test comes first, because it finds your FTP\. Your later rides take their targets from it\.$/ },
  { who: 'goes by heart rate and knows no threshold', says: { hr: true }, first: 'Threshold heart-rate test, 30 minutes', why: /^This test comes first, because it finds your threshold heart rate\. Your later rides take their targets from it\.$/ },
];
for (const c of CASES) {
  test(`a rider who ${c.who}: the first riding day is the test, and the rides around it are easy`, async ({ page }, info) => {
    test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
    await answers(page);
    const s = await setUpByHand(page, c.says);
    await makePlan(page);
    const rides = await plannedRides(page);
    expect(rides.length).toBeGreaterThan(3);
    expect(rides[0].name).toBe(c.first);
    expect(rides[0].why).toMatch(c.why);
    // The test is there once, and the other rides of its week are easy, by feel. (A week that is nearly over may have none.)
    expect(rides.slice(1).filter((r) => /\btest\b/i.test(r.name)).map((r) => `${r.day}: ${r.name}`)).toEqual([]);
    for (const r of rides.slice(1).filter((x) => x.week === rides[0].week)) expect(r.why, `${r.day}: ${r.name}`).toMatch(EASY);
    await looksRight(s, info, 'The plan, starting with its test');
    // Nobody is told a number of watts or beats they do not have, on the test's own page or on the next ride's.
    const plannedRows = (await table<{ workoutId: string; date: string }>(page, 'planned')).filter((p) => /^(lib|trail|in|b1|b2|b3|c|g)-/.test(p.workoutId)).sort((a, b) => a.date.localeCompare(b.date));
    await readers(page);
    await go(page, `#/workout/${plannedRows[1].workoutId}?from=calendar&date=${plannedRows[1].date}`);
    await expect(page.locator('table.steps')).toBeVisible();
    const lines = await stepLines(page);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) { expect(l.cells.join(' ')).not.toMatch(/\d ?W\b|bpm/); expect(l.by.Zone, 'an easy ride').toMatch(/^zone [12]$/); }
    expect(s.problems).toEqual([]);
  });
}

test('a rider who knows their numbers gets no test from this rule', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'the plan is the same at every size');
  await answers(page);
  await setUpByHand(page, { power: true, hr: true, ftp: 240, lthr: 162, maxHr: 184, weightLb: 160 });
  await makePlan(page);
  const rides = await plannedRides(page);
  expect(rides.length).toBeGreaterThan(3);
  expect(rides.filter((r) => /not known yet/.test(r.why))).toEqual([]);
  expect(rides.slice(0, 4).map((r) => r.why).join(' ')).not.toMatch(/by feel|comes first, because it finds/);
});

test('a rider with nothing to measure with: no test, and the plan says what would find the number', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'the plan is the same at every size');
  await answers(page);
  await setUpByHand(page, {});
  await go(page, '#/plan');
  await page.getByRole('button', { name: 'Build the plan' }).click();
  await expect(page.locator('#plan-result')).toContainText('No test is in this plan. Neither your FTP nor your threshold heart rate can be measured without a trainer, a power meter or a heart-rate sensor.');
  await page.getByRole('button', { name: 'Put it on the calendar' }).click();
  await expect(page).toHaveURL(/#\/calendar/, { timeout: 30_000 });
  const rides = await plannedRides(page);
  expect(rides.filter((r) => /\btest\b/i.test(r.name))).toEqual([]);
  for (const r of rides) expect(r.why, r.day).toMatch(EASY);
});
