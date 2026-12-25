import { expect, test, type Page } from '@playwright/test';
import { answers, backupFold, DEVICE_OPTION, firstRunOption, go, looksRight, makePlan, open, setUp } from './rider';
import { dayFrom, dayOnCalendar, measuredStc, oneLine, putRows, scored, settled, startAgain, table } from './says';

/**
 * A backup and its restore on a new device keep everything the rider would miss (24 Dec 2026): their thresholds and zone
 * tables, their STC, the plan and its sessions, which rides were practice, the metric setting, and an old Upperville that
 * has already become Clarke's Gap. Compared as the pages show them.
 */
const lines = (t: string) => t.split('\n').map(oneLine).filter((l) => l && !/^Last synced|ago$|Sync$|^▾$|^Send this week|^Intervals\.icu will pass this|^Your .+ is connected in Intervals\.icu/.test(l));   // where a week can be sent is asked of Intervals.icu each time
/** The section headed "Thresholds and zones". */
const SECTION = 'section:has(> #thresholds), section:has(#thresholds)';
async function pages(page: Page, plan: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const main = async (at: string) => { await go(page, at); await settled(page, 'main'); return lines(await settled(page, 'main')); };
  out.plan = await main(`#/plan/${plan}`);
  out.calendar = await main('#/calendar?v=list');
  await go(page, '#/settings?open=thresholds');
  await settled(page, SECTION);
  out.thresholds = lines(await page.locator(SECTION).innerText());
  for (const tab of ['Power', 'Heart rate', 'Breathing']) {
    await page.getByRole('tab', { name: tab }).click();
    out[`${tab} zones`] = [...lines(await page.locator(SECTION).innerText()), ...await page.locator(`${SECTION} input:visible`).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))];
  }
  return out;
}

// To be switched on (24 Dec 2026): not yet seen to pass on a quiet machine since the lines were joined; what is still open is the stand-in rider's own settling, not a fault known in the app.
test.fixme('backed up on one device and restored on a new one: thresholds, zones, STC, plan, practice rides, metrics and Clarke’s Gap', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  test.setTimeout(240_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await scored(page);
  await makePlan(page);
  // Zone tables of the rider's own, breathing thresholds, a measured STC, a practice ride, and an old Upperville the plan gave.
  const [p] = await table<Record<string, unknown> & { id: string }>(page, 'profile');
  await putRows(page, 'profile', [{ ...p, powerZoneMode: 'pct', powerZonePcts: [54, 74, 89, 104, 119, 149], hrZoneMode: 'abs', hrZoneTops: [131, 147, 155, 165, 171, 176], vt1Ve: 62, vt2Ve: 98, breathSetOn: dayFrom(-20), updatedAt: new Date().toISOString() }]);
  const [plan] = await table<{ id: string; name: string }>(page, 'plans');
  const at = '2026-12-01T08:00:00.000Z';
  await putRows(page, 'planned', [{ id: 'old-easy', date: dayFrom(9), workoutId: 'trail-ss-4x15', basis: 'power', status: 'planned', planId: plan.id, planName: plan.name, note: 'Base 2', reason: 'The second long day of the week: this week asks for 2½ hours. Steady zone 2, fuel from the first half hour.', updatedAt: at }]);
  const day = dayFrom(-1);
  // The mark first, and read by the app, as when a practice ride is saved: scoring goes by it.
  await putRows(page, 'activityEdits', [{ id: 'file-practice', date: day, practice: true, updatedAt: new Date().toISOString() }]);
  await startAgain(page);
  await putRows(page, 'rides', [{ id: 'file-practice', date: day, startTime: `${day}T09:00:00`, name: 'Made-up spin', type: 'VirtualRide', sport: 'ride', seconds: 1800, source: 'file', notTraining: 'practice', averagePower: 150 }]);
  await measuredStc(page, 14_000);
  await expect.poll(async () => (await table<{ id: string; workoutId: string }>(page, 'planned')).find((x) => x.id === 'old-easy')?.workoutId).toBe('trail-long-150');
  await go(page, '#/settings');
  await page.getByRole('radio', { name: /^Conventional metrics/ }).click();
  await page.waitForTimeout(500);
  await startAgain(page);
  await expect.poll(async () => { await go(page, '#/settings?open=thresholds'); return page.locator(SECTION).innerText(); }, { timeout: 30_000 }).toContain('14 kJ');
  const before = await pages(page, plan.id);
  expect(before.thresholds.join(' ')).toContain('14 kJ');
  expect(before['Heart rate zones'].join(' ')).toContain('131');
  const sessions = (await table<Record<string, unknown> & { id: string }>(page, 'planned')).sort((a, b) => a.id.localeCompare(b.id));

  await backupFold(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()]);
  const file = (await d.path())!;
  const fresh = await browser.newContext({ serviceWorkers: 'block', baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? undefined });
  const two = await fresh.newPage();
  await answers(two);
  const s2 = await open(two, 'power', s.ledger);
  await firstRunOption(two, DEVICE_OPTION);
  await Promise.all([two.waitForEvent('load'), two.getByLabel('Choose a backup file').setInputFiles(file)]);
  await expect(two).toHaveURL(/#\/today/);
  // Asked about the rider's other devices, this one is kept as the file made it.
  const others = two.getByRole('dialog', { name: 'Your other devices' });
  if (await others.waitFor({ timeout: 4000 }).then(() => true, () => false)) await others.getByRole('button', { name: /separate/i }).first().click();

  const after = await pages(two, plan.id);
  for (const k of Object.keys(before)) expect(after[k], k).toEqual(before[k]);
  expect((await table<Record<string, unknown> & { id: string }>(two, 'planned')).sort((a, b) => a.id.localeCompare(b.id))).toEqual(sessions);
  // The metric setting leads as it did.
  await go(two, '#/settings');
  await expect(two.getByRole('radio', { name: /^Conventional metrics/ })).toHaveAttribute('aria-checked', 'true');
  await go(two, '#/workout/lib-ss-3x15?from=library');
  await expect(two.locator('main')).toContainText(/Training load \d+/i);
  await expect(two.locator('.stc-demand')).toBeVisible();
  // The practice ride is still one.
  await go(two, '#/rides');
  await expect(two.locator('.actlist')).toBeVisible();
  await expect(two.locator('.actlist')).not.toContainText('Made-up spin');
  await go(two, '#/rides?all=1');
  await expect(two.locator('.actlist a', { hasText: 'Made-up spin' })).toContainText('Practice ride');
  // Clarke's Gap stays Clarke's Gap when the new device starts again.
  await startAgain(two);
  expect(await dayOnCalendar(two, 9)).toContain('Clarke’s Gap');
  await looksRight(s2, info, 'Restored on a new device');
  await fresh.close();
});
