import { expect, test, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { join } from 'node:path';
import { go, setUp } from '../journeys/rider';
import { GRID, TOWN, useMapStandIn } from '../journeys/mapStandin';
import { PICTURE_TIME, season, spring } from './season';

/**
 * More of Help's pictures (23 Dec 2026), for the pages that had none: a ride's map, a figure explained, Export, the
 * coach, and Sources. The same made-up rider, year and day as shots/help.spec.ts, in a run of their own, so that either
 * can be retaken without the other (this one: `npx playwright test -c playwright.shots.config.ts more`).
 *
 * The maps come from the journeys' made-up town (journeys/mapStandin.ts), so this run opens the copy of the site that
 * asks it for them (playwright.shots.config.ts), and the outdoor rides are given a route along that town's roads.
 */
const OUT = join(process.cwd(), 'public', 'help');
test.use({ baseURL: `http://localhost:${process.env.SHOTS_MAP_PORT ?? 4175}/ride/` });

/** Five laps on the made-up town's own roads: its streets, past the park, and home on the Creek Trail. */
function laps(distance: number[]): { data: number[]; data2: number[] } {
  const u = GRID.step, trail: Array<[number, number]> = [];
  const creek = (x: number): [number, number] => [x, -0.0131 + 0.0025 * Math.sin((x + 0.3) / 0.0038 / 6) + 0.0006];
  for (let x = -14 * u; x < 14 * u; x += u / 2) trail.push(creek(x));
  const streets: Array<[number, number]> = [[0, 0], [9, 0], [9, 6], [3, 6], [3, 11], [-12, 11], [-12, 5], [-17, 5], [-17, -4], [-14, -4]];
  const pts: Array<[number, number]> = [...streets.map(([x, y]): [number, number] => [x * u, y * u]), ...trail, creek(14 * u), [14 * u, -3 * u], [0, -3 * u], [0, 0]];
  const far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * Math.cos((TOWN.lat * Math.PI) / 180), pts[i][1] - pts[i - 1][1]));
  const lap = far[far.length - 1], whole = distance[distance.length - 1] || 1, data: number[] = [], data2: number[] = [];
  for (const d of distance) {
    const at = ((d / whole) * 5 * lap) % lap;
    let k = 1;
    while (k < pts.length - 1 && at > far[k]) k++;
    const f = Math.min(1, (at - far[k - 1]) / (far[k] - far[k - 1] || 1));
    data.push(+(TOWN.lat + pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f).toFixed(6));
    data2.push(+(TOWN.lng + pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f).toFixed(6));
  }
  return { data, data2 };
}

test('more pictures in Help', async ({ page, context }, info) => {
  const version = info.project.name, { app, width } = info.project.metadata as { app: string; width: number };
  const iPhone = version.startsWith('iphone');
  // Inside the installed app of this kind, as in help.spec.ts.
  await context.addInitScript((k) => {
    (window as unknown as { antogoApp: unknown }).antogoApp = {
      kind: k, garminFetch: async () => ({ status: 0, type: '', body: new Uint8Array() }),
      keyCan: async () => true, keyRead: async () => null, keySave: async () => ({}), keyForget: async () => true,
      onBluetooth: () => undefined, chooseBluetooth: async () => true, keepAwake: async () => undefined,
    };
  }, app);
  /** Room for the page's own title, which stays at the top as the page scrolls. */
  const head = version.startsWith('computer') ? 150 : iPhone ? 100 : 130;
  const shot = async (name: string) => {
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(700);
    // A card in Help shows the top of its picture. An iPhone's is wide and low, so there the picture starts under the
    // page's own title, with what it is about at the top.
    await page.mouse.move(0, 0);
    const vp = page.viewportSize()!, y = iPhone ? head - 8 : 0;
    const png = await page.screenshot({ animations: 'disabled', clip: { x: 0, y, width: vp.width, height: vp.height - y } });
    await sharp(png).resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toFile(join(OUT, `${name}-${version}.webp`));
  };
  /** The page scrolled so that this stands `room` below the top of the window. */
  const from = async (l: Locator, room: number) => {
    await l.evaluate((el, r) => { window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - r)); }, room);
    await page.waitForTimeout(300);
  };
  const quiet = () => page.locator('.toast button, [role=status] button').first().click({ timeout: 1500 }).catch(() => undefined);

  await page.clock.install({ time: new Date(PICTURE_TIME) });
  const year = season();
  // What each ride was recorded on, as the service says it, so that Export can name where a ride came from.
  for (const a of year.activities) a.device_name = 'Garmin Edge 850';
  const s = await setUp(page, 'power', { maps: true, history: { ...year, streams: (a) => {
    const own = year.streams(a);
    return own && a.type === 'Ride' ? [...own, { type: 'latlng', ...laps(own.find((x) => x.type === 'distance')!.data) }] : own;
  } } });
  await useMapStandIn(page, s.ledger.maps!);
  await page.reload();
  // The app opens on Today when it has read its data; only then is it taken anywhere else.
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  await page.waitForTimeout(2500);
  // Today's ride is the one the other pictures have.
  await go(page, '#/workout/b2-thr-pyramid');
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);
  // And the plan they follow, so that the week beside every page is the same week.
  await go(page, '#/plan');
  await spring(page);
  await page.getByRole('button', { name: 'Build the plan' }).click();
  await page.getByRole('button', { name: 'Put it on the calendar' }).click();
  await expect(page).toHaveURL(/#\/calendar/, { timeout: 30_000 });
  // The plan's own ride for today comes off, as in help.spec.ts, so that the ride named beside every page is the same one.
  const today = PICTURE_TIME.slice(0, 10);
  for (let n = 0; n < 4; n++) {
    await go(page, '#/today');
    // The day's rides are read a moment after the page opens: until they are there, nothing would be found to take off.
    await expect(page.locator('main a[href*="/b2-thr-pyramid?from=today"]').first()).toBeVisible();
    await page.waitForTimeout(1500);
    const theirs = (await page.locator('main a[href*="from=today"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!))).filter((h) => h.includes(`date=${today}`) && !h.includes('/b2-thr-pyramid?'));
    if (!theirs.length) break;
    await go(page, theirs[0]);
    await page.getByRole('button', { name: 'Remove from the calendar' }).click();
    await page.locator('.ask .btn.primary').click({ timeout: 1500 }).catch(() => undefined);
    await quiet();
  }
  await go(page, '#/rides');
  await expect(page.locator('main')).toContainText('Group ride');
  await page.waitForTimeout(8000);   // the older months of the year arrive

  // A ride's own page: its map, with the line of the ride.
  await page.locator('a[href*="#/rides/"]').filter({ hasText: 'Group ride' }).first().click();
  const map = page.locator('.route-map').first();
  await expect(map).toHaveAttribute('data-map-state', 'map', { timeout: 40_000 });
  await page.waitForTimeout(3000);
  await quiet();
  await from(map, iPhone ? head - 3 : head + 40);
  await shot('map');

  // The ride's numbers, with one figure explained.
  const numbers = page.locator('.numgrid');
  await numbers.getByRole('button', { name: 'What effective load means' }).click();
  await expect(page.getByRole('note')).toBeVisible();
  await from(page.getByRole('heading', { name: 'Numbers' }), head);
  await shot('numbers');

  await go(page, '#/rides');
  await page.getByRole('link', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Export', level: 1 })).toBeVisible();
  if (iPhone) await from(page.getByRole('heading', { name: 'Finished activities' }), head); else await page.evaluate(() => window.scrollTo(0, 0));
  await shot('export');

  // The coach, set up as a rider sets it up (a made-up key; no provider is reached, and no answer of the coach's is made up).
  await go(page, '#/settings/connections/coach');
  await page.locator('#cx-key').fill('made-up-key-for-the-pictures');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await quiet();
  await expect(page.locator('main')).toContainText('Key saved');
  await page.waitForTimeout(1200);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  if (iPhone) await from(page.getByRole('heading', { name: 'What the coach does' }), head + 18);
  await shot('coach');
  await from(page.getByRole('heading', { name: 'Provider and key' }), head + (iPhone ? 18 : 20));
  await shot('coach-key');
  await page.locator('#cx-key').fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await quiet();

  // Readings from a watch, from a ring through Apple Health, and from Intervals.icu, so there is something to choose.
  await page.evaluate(async (mornings) => {
    const db: IDBDatabase = await new Promise((ok, no) => { const r = indexedDB.open('ride'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const tx = db.transaction(['readings', 'wellness'], 'readwrite');
    for (const w of mornings) {
      const garmin = { restingHr: w.restingHR, sleepSeconds: w.sleepSecs, hrv: w.hrv };
      tx.objectStore('readings').put({ id: `${w.id}|garmin`, date: w.id, source: 'garmin', values: garmin });
      tx.objectStore('readings').put({ id: `${w.id}|health:Oura`, date: w.id, source: 'health:Oura', values: { restingHr: w.restingHR - 1, sleepSeconds: w.sleepSecs + 300, hrv: w.hrv + 5 } });
      // As Automatic would have it: the copy straight from the maker.
      const got = tx.objectStore('wellness').get(w.id);
      got.onsuccess = () => tx.objectStore('wellness').put({ ...got.result, date: w.id, ...garmin, from: { ...got.result?.from, sleep: 'garmin', restingHr: 'garmin', hrv: 'garmin' } });
    }
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  }, year.wellness.slice(-14) as Array<{ id: string; restingHR: number; sleepSecs: number; hrv: number }>);
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
  await page.waitForTimeout(2500);
  await go(page, '#/settings/connections/sources');
  const narrow = page.viewportSize()!.width <= 700;
  await expect(page.locator(narrow ? '.cx-src-cards' : '.cx-table')).toBeVisible();
  await page.locator(narrow ? '#srcm-sleep' : '#src-sleep').selectOption({ label: 'Apple Health: Oura' });
  await quiet();
  await page.waitForTimeout(500);
  if (narrow) await from(page.locator('.cx-src-cards'), head); else await page.evaluate(() => window.scrollTo(0, 0));
  await shot('sources');
});
