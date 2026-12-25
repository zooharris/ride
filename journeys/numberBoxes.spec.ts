import { expect, test, type Locator, type Page } from '@playwright/test';
import { answers, go, looksRight, open, setUp } from './rider';
import { dayFrom, table } from './says';

/**
 * Boxes that take a number or a date (24 Dec 2026): what cannot be right (nothing at all, zero, a minus sign, letters, a
 * figure no rider has) is refused in plain words where it was typed, and never reaches the rider's record.
 */
const HELD = "Not used until it's corrected.";
const profileOf = async (page: Page) => (await table<Record<string, unknown>>(page, 'profile'))[0];
const field = (page: Page, label: string) => page.locator('.field', { has: page.locator(`label:text-is("${label}")`) }).first();

/** Types as a rider does, a key at a time, over what is there, and leaves the box. */
async function type(box: Locator, what: string): Promise<void> {
  await box.click();
  await box.fill('');
  await box.pressSequentially(what);
  await box.blur();
}

test('Settings: FTP, heart rates, weight, hours and birth year refuse what cannot be right, and Save keeps none of it', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(150_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await go(page, '#/settings');
  const before = await profileOf(page);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const boxes: Array<{ label: string; tab?: string; key: string; bad: string[]; says: RegExp }> = [
    { label: 'Resting heart rate', key: 'restingHr', bad: ['0', '5', '180', '400'], says: /Resting heart rate is usually between 25 and 120\.|It must be below your threshold heart rate/ },
    { label: 'Weight (lb)', key: 'weightKg', bad: ['0', '12', '9000'], says: /Weight in pounds is usually between 66 and 550\./ },
    { label: 'Hours per week', key: 'hoursPerWeek', bad: ['0', '168'], says: /Hours a week is usually between 0\.5 and 40\./ },
    { label: 'Birth year', key: 'birthYear', bad: ['0', '75', '1850', String(new Date().getFullYear())], says: /Birth year is usually between 1920 and \d{4}\./ },
    { label: 'FTP (watts)', tab: 'Power', key: 'ftp', bad: ['0', '9', '2500'], says: /FTP is usually between 50 and 600\./ },
    { label: 'Threshold heart rate (bpm)', tab: 'Heart rate', key: 'lthr', bad: ['0', '30', '999'], says: /Threshold heart rate is usually between 80 and 220\./ },
    { label: 'Max heart rate', tab: 'Heart rate', key: 'maxHr', bad: ['0', '50', '999'], says: /Max heart rate is usually between 100 and 230\.|It must be above your threshold/ },
  ];
  for (const b of boxes) {
    if (b.tab) await page.getByRole('tab', { name: b.tab }).click();
    const f = field(page, b.label), box = f.locator('input').first(), was = await box.inputValue();
    for (const v of b.bad) {
      await type(box, v);
      await expect(f, `${b.label}: ${v}`).toContainText(b.says);
      await expect(f, `${b.label}: ${v}`).toContainText(HELD);
      // What was typed stays to be corrected, and is not taken as a change to save.
      await expect(box).toHaveValue(v);
    }
    // Letters never get into the box at all; a minus sign stays to be seen, and the number is refused.
    await type(box, 'abc');
    await expect(box, `${b.label}: letters`).not.toHaveValue(/[a-z]/i);
    await type(box, '-45');
    await expect(box, `${b.label}: a minus sign`).toHaveValue('-45');
    await expect(f, `${b.label}: a minus sign`).toContainText(HELD);
    // The hardest case: what was typed passes through a figure that could be right ("250" on the way to "2500").
    await type(box, b.bad[b.bad.length - 1]);
    if (b.label === 'FTP (watts)') await looksRight(s, info, 'FTP, refused');
    // Whatever Save can be pressed for, it is not this.
    if (await save.isEnabled()) { await save.click(); await expect(save).toBeDisabled(); }
    expect((await profileOf(page))[b.key], b.label).toEqual(before[b.key]);
    await type(box, was);
    await expect(f, `${b.label}, put right`).not.toContainText(HELD);
  }
  // The page left and opened again shows the rider's own numbers.
  await go(page, '#/today');
  await go(page, '#/settings');
  await expect(field(page, 'Resting heart rate').locator('input')).toHaveValue('48');
  const now = await profileOf(page);
  expect(Math.abs((now.weightKg as number) - (before.weightKg as number)), 'the same weight, typed again in whole pounds').toBeLessThan(0.25);
  for (const k of ['ftp', 'lthr', 'maxHr', 'restingHr', 'hoursPerWeek', 'birthYear', 'powerZonePcts', 'hrZoneTops']) expect(now[k], k).toEqual(before[k]);
  expect(s.problems).toEqual([]);
});

test('setup: a number that cannot be right is refused, and is not what the rider starts with', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'the same boxes as in Settings');
  await open(page, 'new');
  await page.getByRole('button', { name: 'Start using Antogo' }).click();
  await page.getByRole('button', { name: 'A power meter or smart trainer' }).click();
  const boxes = page.locator('.ob-number');
  for (const [i, bad, says] of [[0, '2500', 'FTP is usually between 50 and 600.'], [1, '300', 'Threshold heart rate is usually between 80 and 220.'], [2, '20', 'Max heart rate is usually between 100 and 230.'], [3, '7', 'Weight in pounds is usually between 66 and 550.']] as const) {
    await type(boxes.nth(i).locator('input'), bad);
    await expect(boxes.nth(i)).toContainText(says);
    await expect(boxes.nth(i)).toContainText(HELD);
  }
  await page.getByRole('button', { name: '5 h', exact: true }).click();
  // Not one of them counts as an answer, so setup does not go on.
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  await expect(page.locator('main')).toContainText('Still to answer: FTP, threshold heart rate, max heart rate, weight');
  await type(boxes.nth(0).locator('input'), '230');
  for (const i of [1, 2, 3]) await boxes.nth(i).getByRole('button', { name: "I don't know" }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/#\/today/);
  const p = await profileOf(page) as { ftp: number; unsure: Record<string, unknown> };
  expect(p.ftp).toBe(230);
  expect(Object.keys(p.unsure).sort()).toEqual(['lthr', 'maxHr', 'weightKg']);
});

test('dates: a session is never put on a day that has gone, nor moved to one', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'the same boxes at every size');
  await answers(page);
  await setUp(page, 'new');
  await go(page, '#/workout/lib-z2-60?from=library');
  await page.getByRole('button', { name: 'Pick a date' }).click();
  const sheet = page.locator('.modal');
  await sheet.getByLabel('Date').fill(dayFrom(3));
  await sheet.getByRole('button', { name: /^Add to/ }).click();
  await expect(sheet).toContainText('Added to');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await go(page, `#/workout/lib-z2-60?from=calendar&date=${dayFrom(3)}`);
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const change = page.getByRole('dialog');
  for (const bad of [dayFrom(-1), '']) {
    await change.getByLabel('Date to move to').fill(bad);
    await expect(change.getByRole('button', { name: 'Move', exact: true })).toBeDisabled();
  }
  await change.getByRole('button', { name: 'Cancel' }).click();
  expect((await table<{ date: string }>(page, 'planned')).map((p) => p.date)).toEqual([dayFrom(3)]);
  // The same from a ride's page.
  await go(page, '#/workout/lib-z2-90?from=library');
  await page.getByRole('button', { name: 'Pick a date' }).click();
  await sheet.getByLabel('Date').fill(dayFrom(-5));
  await expect(sheet.getByRole('button', { name: /^Add to/ })).toBeDisabled();
  expect((await table<{ date: string; status: string }>(page, 'planned')).filter((p) => p.date < dayFrom(0))).toEqual([]);
});

test('the plan’s form: an event in the past, weeks and hours no one has, build no such plan', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'the same boxes at every size');
  test.setTimeout(120_000);
  await answers(page);
  await setUp(page, 'new');
  await go(page, '#/plan');
  const build = page.getByRole('button', { name: 'Build the plan' });
  const box = (label: string) => page.locator('.goal-box', { has: page.locator(`label:text-is("${label}")`) }).locator('input');
  const result = page.locator('#plan-result');
  const refuses = async (what: string) => {
    if (await build.isEnabled()) { await build.click(); await page.waitForTimeout(1500); }
    expect(await result.count(), what).toBe(0);
  };
  await box('Date').fill(dayFrom(-30));
  await expect(page.locator('.goal-box', { hasText: 'Date' }).first()).toContainText('That date has passed. Choose the date of an event still to come.');
  await refuses('an event a month ago');
  await box('Date').fill('');
  await expect(build).toBeDisabled();
  await box('Date').fill(dayFrom(84));
  await expect(build).toBeEnabled();
  await box('Distance').fill('-50');
  await expect(box('Distance')).not.toHaveValue('-50');
  await page.getByRole('radio', { name: /^General fitness/ }).click();
  await box('Length').fill('500');
  await refuses('a plan of 500 weeks');
  await box('Length').fill('8');
  await expect(build).toBeEnabled();
  // A day holds twelve hours at most, whatever is typed.
  await page.getByLabel('Hours on Mon').fill('100');
  await expect(page.getByLabel('Hours on Mon')).toHaveValue('12');
  await page.getByLabel('Hours on Mon').fill('-3');
  await expect(page.getByLabel('Hours on Mon')).toHaveValue('');
  expect(await result.count()).toBe(0);
});
