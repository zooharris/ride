import { expect, test, type Page } from '@playwright/test';
import { answers, backupFold, go, looksRight, setUp } from './rider';

/**
 * Breathing thresholds are never lost by accident, and can be put back (22 Dec 2026): a rider whose thresholds went
 * before the history existed finds the coach's suggestion they had taken, puts it back, saves another page's number,
 * and restores a backup from before they had any.
 */
const put = (page: Page, table: string, row: object) => page.evaluate(([t, r]) => new Promise<void>((done, fail) => {
  const open = indexedDB.open('ride');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => { const tx = open.result.transaction(t as string, 'readwrite'); tx.objectStore(t as string).put(r); tx.oncomplete = () => { open.result.close(); done(); }; tx.onerror = () => fail(tx.error); };
}), [table, row] as const);

test('breathing thresholds lost earlier are put back from their history, and stay through a save and an older backup', async ({ page }, info) => {
  const asked: string[] = [];
  const s = await setUp(page, 'power');
  await answers(page, asked);
  // A backup from before there were any.
  await backupFold(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()]);
  const older = await dl.path();
  await put(page, 'settings', { key: 'thresholdAdvice:zones', value: { date: '2026-10-09', choice: 'applied', advice: { mode: 'zones', breathTops: [43, 51, 72.5, 85.5], why: [] } }, updatedAt: '2026-10-09T10:00:00.000Z' });
  await page.reload();
  await go(page, '#/settings?open=thresholds');
  const table = page.getByRole('table', { name: 'Your thresholds' });
  const row = (name: string) => table.getByRole('row').filter({ hasText: name });
  await expect(row('First breathing threshold')).toContainText('Not set yet');
  await expect(row('First breathing threshold')).toContainText('earlier values are kept');
  // Brought to the middle of the page first: near the foot of a phone's screen it can stand under the menu.
  const middle = (name: string) => row(name).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await middle('Second breathing threshold');
  await row('Second breathing threshold').click();
  const list = page.locator('details.th-breath');
  await expect(list).toContainText('First 51, second 72.5 L/min');
  await list.scrollIntoViewIfNeeded();
  await looksRight(s, info, 'Breathing history, nothing set');
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/a-${info.project.name}.png` });
  await list.getByRole('button', { name: /^Put back/ }).click();
  const there = async () => {
    await expect(row('First breathing threshold')).toContainText('51 L/min');
    await expect(row('Second breathing threshold')).toContainText('72.5 L/min');
    await expect(row('Breathing zones')).toContainText('43 · 51 · 72.5 · 85.5');
  };
  await there();
  expect(asked.some((w) => /Put these breathing numbers back\?/.test(w))).toBe(true);
  await expect(list).toContainText('In use');
  await expect(page.getByText('Breathing zones', { exact: true })).toBeVisible();
  await page.evaluate(() => document.getElementById('thresholds')?.scrollIntoView({ block: 'start' }));
  await looksRight(s, info, 'Breathing thresholds and zones');
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/b-${info.project.name}.png` });
  // Another number saved from the same page.
  await page.locator('.field:has(> label:text-is("Hours per week")) input').fill('9');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.reload();
  await go(page, '#/settings?open=thresholds');
  await there();
  // The older backup, which has none of them.
  await backupFold(page);
  // The app opens itself again 0.8 seconds after a restore: watched for from before it, or it can pass unseen on a slow machine.
  const again = page.waitForEvent('load', { timeout: 40_000 });
  await page.getByLabel('Put everything back as it was').setInputFiles(older!);
  await expect.poll(() => asked.find((w) => /numbers were kept/.test(w)) ?? '', { timeout: 20_000 }).toMatch(/first breathing threshold.*breathing zones/);
  await again;
  await expect(page.locator('main')).toBeVisible();
  await go(page, '#/settings?open=thresholds');
  await there();
  // Cleared by the rider: gone, and still in the list.
  await middle('First breathing threshold');
  await row('First breathing threshold').click();
  const vt1 = page.locator('.field:has(> label:text-is("First threshold, VT1 (L/min)")) input');
  await vt1.fill(''); await vt1.blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row('First breathing threshold')).toContainText('Not set yet');
  await expect(row('Second breathing threshold')).toContainText('72.5 L/min');
  await expect(list).toContainText('First 51, second 72.5 L/min');
});
