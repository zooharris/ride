import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, setUp } from './rider';

/**
 * Settings › Connections (11 Dec 2026): the hub, each connection's page, Sources, Apple Health as a browser or a Mac
 * sees it, and the coach's question. A rider with nothing connected, as the web version has it; readings from other
 * sources are put into the app's own store as another device or the iPhone would have brought them.
 */

/** Readings as other routes would have left them: the app's own store, written directly, then the app opened again. */
async function seed(page: Page, rows: Array<{ date: string; source: string; values: Record<string, number> }>, settings: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(async ({ rows, settings }) => {
    const db: IDBDatabase = await new Promise((ok, no) => { const r = indexedDB.open('ride'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const tx = db.transaction(['readings', 'wellness', 'settings'], 'readwrite');
    const days = new Map<string, Record<string, unknown>>();
    for (const r of rows) {
      tx.objectStore('readings').put({ id: `${r.date}|${r.source}`, date: r.date, source: r.source, values: r.values });
      const d = days.get(r.date) ?? { date: r.date, from: {} };
      days.set(r.date, d);
    }
    for (const d of days.values()) tx.objectStore('wellness').put(d);
    tx.objectStore('settings').put({ key: 'readingsSeeded', value: true });
    for (const [key, value] of Object.entries(settings)) tx.objectStore('settings').put({ key, value });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  }, { rows, settings });
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
}
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('the hub: from Settings, every section in order, each row explained in place, each page one press away', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await go(page, '#/settings');
  await page.locator('a.settings-connections').click();
  await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  const main = page.locator('main');
  await expect(main).toContainText('Antogo works by itself.');
  await expect(main).toContainText('Your data stays yours.');
  const order = await page.locator('.cx-sec h2').allInnerTexts();
  expect(order).toEqual(['Bring your training in', 'Send your training out', 'Keep your devices in step', 'Your coach']);
  // Only what applies here: no Garmin key in a browser, no Cockpit when none has joined, nothing "coming soon".
  await expect(page.locator('.cx-row', { hasText: /^Garmin/ })).toContainText('Used in the Mac, iPhone and iPad apps');
  await expect(main).not.toContainText('Antogo Cockpit');
  await expect(main).not.toContainText(/coming soon|Wahoo connection/i);
  await expect(main).toContainText('All 7 readings are on Automatic.');
  await looksRight(s, info, 'Connections');
  // The "i" opens a short explanation in place, and closes it again.
  await page.getByRole('button', { name: 'What is Apple Health?' }).click();
  await expect(page.getByRole('note').filter({ hasText: 'The Health app on your iPhone collects' })).toBeVisible();
  await looksRight(s, info, 'Connections, Apple Health explained');
  await page.getByRole('button', { name: 'What is Apple Health?' }).click();
  await expect(page.getByRole('note').filter({ hasText: 'The Health app on your iPhone collects' })).toHaveCount(0);
  // Intervals.icu, in the same words wherever it is described (15 Dec 2026, Todd): "not affiliated with Antogo".
  await page.getByRole('button', { name: 'What is Intervals.icu?' }).click();
  await expect(page.getByRole('note').filter({ hasText: 'It is an independent service, not affiliated with Antogo.' })).toBeVisible();
  await looksRight(s, info, 'Connections, Intervals.icu explained');
  await page.getByRole('button', { name: 'What is Intervals.icu?' }).click();
  await expect(main).not.toContainText('not part of Antogo');
  // Each row's page, and back to the hub as it was.
  for (const [row, heading] of [['Apple Health', 'Apple Health'], ['Intervals.icu', 'Intervals.icu'], ['Bike computer or watch', 'Bike computer or watch'], ['A shared folder', 'Keep your devices in step'], ['An AI coach', 'Your coach']] as const) {
    await page.locator('.cx-row-name a', { hasText: row }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    if (heading === 'Intervals.icu') await expect(main).toContainText('Intervals.icu is an independent service, not affiliated with Antogo;');
    if (heading === 'Bike computer or watch') await expect(main).toContainText('Intervals.icu is an independent service, not affiliated with Antogo.');
    await looksRight(s, info, `Connections, ${heading}`);
    await page.locator('.ph-back').click();
    await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  }
  await page.locator('a.cx-link-card').click();
  await expect(page.getByRole('heading', { name: 'Sources', level: 1 })).toBeVisible();
  // Settings keeps backup and restore; the old sections have gone to the hub.
  await go(page, '#/settings');
  await expect(page.getByRole('button', { name: /^Backup and restore/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Across your devices/ })).toHaveCount(0);
  await expect(main).not.toContainText('Coach (optional)');
  expect(s.problems).toEqual([]);
});

test('Sources: one, two and three sources for a reading; a choice lists only those that hold it, and applies from today', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await seed(page, [{ date: day(1), source: 'intervals', values: { restingHr: 52 } }]);
  await go(page, '#/settings/connections/sources');
  const choice = page.locator('#src-restingHr');
  const wide = (await page.viewportSize())!.width > 700;
  const pick = wide ? choice : page.locator('#srcm-restingHr');
  await expect(pick.locator('option')).toHaveText(['Automatic', 'Intervals.icu']);
  // A reading no source holds offers nothing to choose.
  await expect((wide ? page.locator('#src-spO2') : page.locator('#srcm-spO2'))).toBeDisabled();
  await looksRight(s, info, 'Sources, one source');
  await seed(page, [
    { date: day(1), source: 'intervals', values: { restingHr: 52 } }, { date: day(1), source: 'garmin', values: { restingHr: 50 } },
  ]);
  await go(page, '#/settings/connections/sources');
  await expect(pick.locator('option')).toHaveText(['Automatic', 'Garmin', 'Intervals.icu']);
  await seed(page, [
    { date: day(1), source: 'intervals', values: { restingHr: 52 } }, { date: day(1), source: 'garmin', values: { restingHr: 50 } },
    { date: day(2), source: 'health:Apple Watch', values: { restingHr: 49, hrv: 41 } },
  ]);
  await go(page, '#/settings/connections/sources');
  await expect(pick.locator('option')).toHaveText(['Automatic', 'Garmin', 'Apple Health: Apple Watch', 'Intervals.icu']);
  await looksRight(s, info, 'Sources, three sources');
  await pick.selectOption({ label: 'Intervals.icu' });
  await expect(page.locator('.toasts')).toContainText('Resting heart rate: from Intervals.icu, from today.');
  await expect(pick).toHaveValue('intervals');
  await expect(page.locator('main')).toContainText(/Changed /);
  // The choice is kept with the rider's settings, so it reaches their other devices.
  const kept = await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('ride'); r.onsuccess = () => ok(r.result); });
    const v = await new Promise<{ value?: { changes?: unknown[] } }>((ok) => { const g = db.transaction('settings').objectStore('settings').get('readingSources'); g.onsuccess = () => ok(g.result); });
    db.close();
    return v?.value?.changes?.length ?? 0;
  });
  expect(kept).toBe(1);
  // HRV's two measures are said plainly.
  await expect(page.locator('main')).toContainText('Brands measure HRV in different ways');
  expect(s.problems).toEqual([]);
});

test('Apple Health in a browser: nothing to switch on here; what arrived from the iPhone, who wrote it, and the folder that brings it', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await go(page, '#/settings/connections/apple-health');
  await expect(page.locator('main')).toContainText('It is turned on there');
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.locator('.cx-lead .cx-pill')).toHaveText('Off');
  await expect(page.locator('main')).toContainText('A folder brings the readings here.');
  await looksRight(s, info, 'Apple Health, nothing yet');
  await seed(page, [{ date: day(0), source: 'health:Apple Watch', values: { restingHr: 49 } }, { date: day(3), source: 'health:Health app', values: { weightKg: 71 } }]);
  await go(page, '#/settings/connections/apple-health');
  await expect(page.locator('.cx-lead .cx-pill')).toHaveText('On, from your iPhone');
  await expect(page.locator('.cx-reading', { hasText: 'Resting heart rate' })).toContainText('Apple Watch');
  await expect(page.locator('.cx-reading', { hasText: 'Weight' })).toContainText('Health app, typed in');
  await looksRight(s, info, 'Apple Health, arrived through the folder');
  expect(s.problems).toEqual([]);
});

test('the coach’s question: asked once when a key and Apple Health are both there; neither answer chosen beforehand; changeable', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await answers(page);
  await seed(page, [{ date: day(0), source: 'health:Apple Watch', values: { restingHr: 49 } }], { coachKey: 'test-key', coachProvider: 'anthropic' });
  const sheet = page.getByRole('dialog', { name: 'Share your Apple Health readings with your coach?' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Your coach is Anthropic');
  await expect(sheet).toContainText('If you say no, Apple Health still works everywhere in Antogo, and your coach still advises you, without these readings.');
  await expect(sheet).toContainText('Antogo, the company, never receives them either way.');
  for (const b of ['Share with my coach', 'Don’t share']) await expect(sheet.getByRole('button', { name: b })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Share with my coach' })).not.toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Don’t share' })).not.toBeFocused();
  await looksRight(s, info, 'The coach’s question');
  await sheet.getByRole('button', { name: 'Don’t share' }).click();
  await expect(sheet).toHaveCount(0);
  // Not asked again, here or after the app opens again.
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(sheet).toHaveCount(0);
  await go(page, '#/settings/connections');
  await expect(page.locator('main')).toContainText('Apple Health readings: not shared.');
  await go(page, '#/settings/connections/coach');
  await expect(page.locator('main')).toContainText(/You said no on /);
  await page.getByRole('button', { name: 'Change' }).click();
  await sheet.getByRole('button', { name: 'Share with my coach' }).click();
  await expect(page.locator('main')).toContainText('shared with your coach');
  await looksRight(s, info, 'Your coach, Apple Health shared');
  expect(s.problems).toEqual([]);
});

test('a change of source is marked on the Lab\'s large charts as on Today: a thin dotted upright line, "its source changed"', async ({ page }, info) => {
  test.setTimeout(120_000);
  const s = await setUp(page, 'new');
  // HRV and resting heart rate each morning for five weeks: from Intervals.icu, then, from twelve days ago, from Garmin.
  const rows = Array.from({ length: 35 }, (_, k) => { const n = 35 - k; return { date: day(n), source: n > 12 ? 'intervals' : 'garmin', values: { hrv: 44 + (n % 5), restingHr: 50 + (n % 3) } }; });
  await seed(page, rows);
  // The days as Sources leaves them once resolved: each reading, with the source it came from.
  await page.evaluate(async (rows) => {
    const db: IDBDatabase = await new Promise((ok, no) => { const r = indexedDB.open('ride'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const tx = db.transaction(['wellness', 'rides'], 'readwrite');
    for (const r of rows) tx.objectStore('wellness').put({ date: r.date, ...r.values, from: { hrv: r.source, restingHr: r.source } });
    // A ride every few days, for the Fitness Big Picture, which needs training to draw.
    rows.forEach((r, k) => { if (k % 3 === 0) tx.objectStore('rides').put({ id: `file-src-${k}`, date: r.date, name: 'Endurance ride', sport: 'ride', type: 'Ride', seconds: 3600, tss: 55, source: 'file' }); });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  }, rows);
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
  // The measure opened large in the Lab.
  await go(page, '#/lab?big=hrv');
  const chart = page.locator('.lv-svg');
  await expect(chart).toBeVisible();
  await expect(chart).toHaveAttribute('data-source-marks', '1');
  await expect(chart.locator('line.lv-source')).toHaveCount(1);
  await expect(chart).toHaveAttribute('aria-label', /its source changed on /);
  await page.locator('.lv-about').getByRole('button', { name: /How to read this/ }).click();
  await expect(page.locator('.lv')).toContainText('A thin dotted upright line marks the day its source changed, as on Today');
  await looksRight(s, info, 'The Lab, HRV large across a change of source');
  // Resting heart rate laid over it: each measure marked in its own place.
  await page.getByRole('button', { name: `Close Heart-rate variability` }).click();
  // The designed charts that draw these readings: Recovery's lanes, and the Fitness Big Picture with HRV laid over.
  await go(page, '#/lab/chart/recovery');
  await expect(page.locator('line.lv-source')).toHaveCount(2);
  await looksRight(s, info, 'The Lab, Recovery across a change of source');
  await go(page, '#/lab/chart/overlay?on=hrv,fatigue,load&r=6w');
  await expect(page.locator('line.lv-source')).toHaveCount(1);
  await expect(page.locator('line.lv-source title')).toHaveText(/^HRV: its source changed, /);
  expect(s.problems).toEqual([]);
});
