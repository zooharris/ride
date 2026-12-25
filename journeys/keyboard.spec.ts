import { expect, test } from '@playwright/test';
import { go, makePlan, setUp } from './rider';

/**
 * Antogo from the keyboard (25 Dec 2026): a sheet, a menu and a picture each open from the keyboard, close on Escape and give
 * focus back to what opened them; Tab stays inside an open sheet; and a box is named by the words above it.
 */
test('sheets and menus close on Escape and give focus back, and boxes have names', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a keyboard is a computer’s: one size is enough');
  test.setTimeout(180_000);
  const s = await setUp(page, 'power');
  await makePlan(page);

  // A session's sheet, from Today, and the list of sessions opened from inside it.
  await go(page, '#/calendar?v=list');
  const change = page.getByRole('button', { name: /^(Change|Move, replace or remove)/ }).first();
  await change.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: /^Change / });
  await expect(sheet).toBeVisible();
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
  expect(await inside()).toBe(true);
  for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); expect(await inside(), 'Tab stays inside the sheet').toBe(true); }
  await sheet.getByRole('button', { name: /^Replace with another session/ }).click();
  await expect(page.getByRole('dialog', { name: /^Replace / })).toBeVisible();
  // A menu inside the sheet closes by itself; the next Escape closes the sheet.
  await page.getByRole('dialog').getByRole('button', { name: /^Any length/ }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: /^Replace / })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(change).toBeFocused();

  // A menu on a card in the Library.
  await go(page, '#/library');
  const schedule = page.getByRole('button', { name: /^Schedule/ }).first();
  await schedule.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(schedule).toBeFocused();

  // An explanation, opened by its "i".
  await go(page, '#/settings/connections');
  const why = page.getByRole('button', { name: 'What is Garmin?' });
  await why.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('note')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(why).toBeFocused();

  // A box is named by the words above it.
  await go(page, '#/settings');
  await expect(page.getByRole('textbox', { name: 'Resting heart rate' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Week starts on' })).toBeVisible();
  expect(s.problems).toEqual([]);
});
