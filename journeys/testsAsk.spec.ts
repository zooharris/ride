import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { go, looksRight, setUpByHand, simulatedTrainer, type Session } from './rider';
import { settled, table } from './says';

/**
 * A fitness test finds a number, and the rider decides whether it becomes theirs (25 Dec 2026): the ramp test, both
 * 20-minute tests and the threshold heart-rate test, each ridden to its result at every size. Nothing changes until the
 * button is pressed, and discarding the ride offers to put the old numbers back. The trainer lets go for the effort a test
 * measures. (Here the simulated trainer stands for a real one. A practice test: journeys/ftpTest.spec.ts and stc.spec.ts.)
 */
const FTP = 230, LTHR = 160;
interface Numbers { ftp: number; lthr: number }
/** The rider's numbers as the app holds them, without leaving the ride's summary. */
const held = async (page: Page): Promise<Numbers> => { const [p] = await table<Numbers & Record<string, unknown>>(page, 'profile'); return { ftp: p.ftp, lthr: p.lthr }; };
/** And as Settings shows them. */
async function inSettings(page: Page): Promise<Numbers> {
  await go(page, '#/settings?open=thresholds');
  const box = async (tab: string, label: string) => { await page.getByRole('tab', { name: tab }).click(); return Number(await page.locator(`.field:has(> label:text-is("${label}")) input`).first().inputValue()); };
  return { ftp: await box('Power', 'FTP (watts)'), lthr: await box('Heart rate', 'Threshold heart rate (bpm)') };
}
/** The iPhone's player has pages; on the other sizes everything is on one. */
async function pageOf(page: Page, name: 'Ride' | 'Workout' | 'Result'): Promise<void> {
  const dot = page.locator('.rp-dots button', { hasText: name });
  if (await dot.count()) await dot.first().click();
}
/** The test opened from its page in the Library, on the trainer (and with a heart-rate sensor where it needs one), and started. */
async function start(page: Page, id: string, heart?: boolean): Promise<Session> {
  await page.clock.install({ time: new Date().setHours(9, 0, 0, 0) });
  const s = await setUpByHand(page, { power: true, hr: true, ftp: FTP, lthr: LTHR, maxHr: 184, weightLb: 160 });
  await simulatedTrainer(page);
  await go(page, `#/play/workout/${id}`);
  const box = async (name: RegExp, choice: RegExp) => { await page.locator('.pl-dev', { hasText: name }).first().click(); await page.getByRole('menuitem', { name: choice }).click(); };
  await box(/Smart trainer/i, /Simulated smart trainer/i);
  if (heart) await box(/Heart rate/i, /Simulated heart/i);
  await page.getByRole('button', { name: 'Start ride' }).click();
  await page.clock.runFor(10_000);
  return s;
}
const question = (page: Page) => page.locator('.ask');
/** Ends the ride, as its own question asks, and turns to the result. */
async function end(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(question(page)).toContainText('End the ride?');
  await question(page).locator('.btn.primary').click();
  await expect(page.getByText(/^(Ride|Test) complete/).first()).toBeVisible();
  await pageOf(page, 'Result');
}
/** Discards the ride, as its own question asks. */
async function discard(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Discard ride…' }).first().click();
  await expect(question(page)).toContainText('Discard this ride?');
  await question(page).locator('.btn.primary').click();
}
const result = (page: Page) => page.locator('.test-res').first();

/** The result is offered, and nothing has changed; the rider keeps theirs, thinks again and takes it, then discards the ride. */
async function offeredThenPutBack(s: Session, info: TestInfo, what: 'ftp' | 'lthr'): Promise<void> {
  const { page } = s, unit = what === 'ftp' ? 'W' : 'bpm', was = { ftp: FTP, lthr: LTHR };
  const offer = result(page).getByRole('button', { name: what === 'ftp' ? /^Update my FTP to \d+ W$/ : /^Update my threshold heart rate to \d+ bpm$/ });
  await expect(offer).toBeVisible();
  const found = Number((await offer.innerText()).match(/\d+/)![0]);
  expect(found).not.toBe(was[what]);
  await expect(result(page)).toContainText(what === 'ftp' ? `Your FTP is currently ${FTP} W` : `Yours is currently ${LTHR} bpm`);
  await looksRight(s, info, 'The result, offered');
  expect(await held(page)).toEqual(was);
  await result(page).getByRole('button', { name: `Keep ${was[what]} ${unit}` }).click();
  await expect(result(page)).toContainText('You kept it.');
  expect(await held(page)).toEqual(was);
  await offer.click();
  await expect(result(page).getByText('Updated').first()).toBeVisible();
  expect(await held(page)).toEqual({ ...was, [what]: found });

  await discard(page);
  await expect(question(page)).toContainText('Put your numbers back as they were?');
  await expect(question(page)).toContainText(what === 'ftp' ? `FTP: ${found} W from this ride, ${FTP} W before it.` : `Threshold heart rate: ${found} bpm from this ride, ${LTHR} bpm before it.`);
  for (const b of ['Put them back', 'Keep the new ones']) await expect(question(page).getByRole('button', { name: b })).toBeVisible();
  await looksRight(s, info, 'Discarding the ride');
  await question(page).getByRole('button', { name: 'Put them back' }).click();
  await expect(page).toHaveURL(/#\/today/);
  expect(await inSettings(page)).toEqual(was);
  // The ride is gone with its number: nothing of it is among the activities.
  await go(page, '#/rides');
  await expect(page.locator('main')).toBeVisible();
  expect(await table(page, 'rides')).toEqual([]);
  expect(s.problems).toEqual([]);
}

/** Each of these rides takes the machine about a minute: the two that repeat most of another are ridden at two sizes. */
const TWO_SIZES = ['phone-night', 'laptop-day'];

test('the ramp test: its FTP is offered, taken, and put back when the ride is discarded', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await start(page, 'lib-ramp');
  // The ramp ends by itself, when the legs give out; the cool-down follows.
  for (let i = 0; i < 40 && !(await page.locator('.rd-zone', { hasText: /cool down/i }).count()); i++) await page.clock.runFor(60_000);
  await end(page);
  await offeredThenPutBack(s, info, 'ftp');
});

for (const [id, name] of [['lib-20min', 'the 20-minute test'], ['trail-20min-test', 'the 20-minute retest']] as const) {
  test(`${name}: the trainer lets go for the effort, and its FTP is offered, taken and put back`, async ({ page }, info) => {
    test.skip(id === 'trail-20min-test' && !TWO_SIZES.includes(info.project.name), 'the retest is the same player with another warm-up: two sizes are enough');
    test.setTimeout(240_000);
    const s = await start(page, id);
    await toTheEffort(page);
    await expect(page.locator('.rd-target').first()).toHaveText(new RegExp(`^No target\\. Ride the highest power you can hold evenly for the whole 20 minutes\\. If your FTP is right, that is about (\\d+)–(\\d+) W\\. The trainer has let go: use your gears\\.$`));
    // The one figure beside it is what that effort is about for the FTP in use, 102% to 108% of it (the owner's choice, 25 Dec 2026): no target, and nothing held.
    const about = (await page.locator('.rd-target').first().innerText()).match(/about (\d+)–(\d+) W/)!.slice(1).map((n) => Number(n) / FTP);
    expect(about[0]).toBeCloseTo(1.02, 1); expect(about[1]).toBeCloseTo(1.08, 1);
    await looksRight(s, info, 'The effort');
    await page.clock.runFor(20 * 60_000 + 5000);
    // The step after it has a target again.
    await expect(page.locator('.rd-target').first()).toContainText(/Target ?(\d+–\d+|up to \d+) W/);
    await end(page);
    await expect(result(page)).toContainText(/You averaged \d+ W over the twenty minutes\./);
    await expect(result(page)).not.toContainText('measures the trainer and not you');
    await offeredThenPutBack(s, info, 'ftp');
  });
}

test('the threshold heart-rate test: the rider sets the effort, and its heart rate is offered, taken and put back', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await start(page, 'lib-lthr-30', true);
  await toTheEffort(page);
  await expect(page.locator('.rd-target').first()).toContainText('No target. Ride the hardest effort you can hold evenly for the whole 30 minutes.');
  await expect(page.locator('.rd-target').first()).not.toContainText(/\d+ (W|bpm)|holds/);
  await looksRight(s, info, 'The effort');
  await page.clock.runFor(30 * 60_000 + 5000);
  await end(page);
  await expect(result(page)).toContainText(/Your heart rate over the last twenty minutes of the test averaged \d+ bpm\./);
  await expect(result(page)).toContainText('This test does not measure your FTP.');
  await offeredThenPutBack(s, info, 'lthr');
});

test('a test whose number was not taken: discarding the ride asks nothing about numbers, and leaves them as they are', async ({ page }, info) => {
  test.skip(!TWO_SIZES.includes(info.project.name), 'two sizes are enough: the question is the same at every size');
  test.setTimeout(240_000);
  const s = await start(page, 'lib-20min');
  await toTheEffort(page);
  await page.clock.runFor(20 * 60_000 + 5000);
  await end(page);
  await expect(result(page).getByRole('button', { name: /^Update my FTP to/ })).toBeVisible();
  await discard(page);
  await expect(page).toHaveURL(/#\/today/);
  await expect(question(page)).toHaveCount(0);
  expect(await inSettings(page)).toEqual({ ftp: FTP, lthr: LTHR });
  expect(s.problems).toEqual([]);
});

/** Past the warm-up, a step at a time, to the effort the test measures. */
async function toTheEffort(page: Page): Promise<void> {
  const step = async () => (await settled(page, '.player')).match(/STEP (\d+) OF/i)?.[1];
  await pageOf(page, 'Workout');
  for (let i = 0; i < 12; i++) {
    await pageOf(page, 'Ride');
    if (/No target\./.test(await page.locator('.rd-target').first().innerText())) return;
    await pageOf(page, 'Workout');
    const was = await step();
    await page.getByRole('button', { name: 'Skip this step ›' }).click();
    await page.clock.runFor(2000);
    await expect.poll(step).not.toBe(was);
  }
  throw new Error('the effort the test measures never came');
}
