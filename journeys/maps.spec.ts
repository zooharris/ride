import { expect, test, type Page } from '@playwright/test';
import { go, looksRight, setUp } from './rider';

/**
 * The maps (9 Dec 2026): every map is drawn from OpenFreeMap's tiles, here answered by the map stand-in (a made-up town,
 * journeys/mapStandin.ts), and nothing asks OpenStreetMap's own tile servers for anything. A calendar's small map
 * pictures are drawn once and kept: opened again, with the map service gone, they come from this device. A map that
 * cannot be reached shows the ride's line on a plain ground, with a sentence, and holds nothing else up.
 */

const ready = (page: Page) => page.locator('.route-thumb[data-map-picture="ready"]');
const lines = (page: Page) => page.locator('.route-thumb[data-map-picture="line"]');
const counts = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __antogoMapPictures: { drawn: number; kept: number; failed: number } }).__antogoMapPictures }));

/** The month before this one: every week of it has rides. */
async function busyMonth(page: Page): Promise<void> {
  await go(page, '#/calendar');
  await page.getByRole('button', { name: 'Previous month' }).click();
}

async function openRide(page: Page, name: RegExp): Promise<void> {
  await go(page, '#/rides');
  await page.locator('a[href*="#/rides/"]').filter({ hasText: name }).first().click();
  await expect(page.getByRole('heading', { name: 'The recording' })).toBeVisible({ timeout: 20_000 });
  await page.locator('.rec-map').scrollIntoViewIfNeeded();
}

test('the maps come from OpenFreeMap, with a readable credit; nothing asks the old map servers', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  await busyMonth(page);
  await expect.poll(async () => ready(page).count(), { timeout: 60_000 }).toBeGreaterThan(8);
  await looksRight(s, info, 'the calendar with its map pictures');
  // The short credit, on each picture with room for it (Activities' rows have it on every size of screen).
  await go(page, '#/rides');
  await expect.poll(async () => ready(page).count(), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(ready(page).first().locator('.rt-credit')).toHaveText(/©/);

  await openRide(page, /Long ride/);
  const map = page.locator('.route-map');
  await expect(map).toHaveAttribute('data-map-state', 'map', { timeout: 20_000 });
  // The full credit, open, about 11 points, at ordinary contrast, and inside the map.
  const credit = map.locator('.maplibregl-ctrl-attrib');
  await expect(credit).toContainText('OpenStreetMap');
  await expect(credit).toContainText('OpenMapTiles');
  await expect(credit).toContainText('OpenFreeMap');
  const look = await credit.evaluate((e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(), m = e.closest('.route-map')!.getBoundingClientRect(); return { size: parseFloat(c.fontSize), inside: r.left >= m.left - 1 && r.right <= m.right + 1 && r.bottom <= m.bottom + 1 && r.top >= m.top - 1, folded: e.classList.contains('maplibregl-compact') && !e.classList.contains('maplibregl-compact-show') }; });
  expect(look.size).toBeGreaterThanOrEqual(11);
  expect(look.inside).toBe(true);
  expect(look.folded).toBe(false);
  // The point that follows the chart's pointer shows on the map.
  if (!info.project.use.hasTouch) {
    const chart = page.locator('.rec-charts svg[aria-label$=" chart"]').first();
    const box = (await chart.boundingBox())!;
    await chart.hover({ position: { x: box.width * 0.4, y: box.height / 2 } });
    await expect(map.locator('.map-mark')).toBeVisible();
  }
  await looksRight(s, info, 'an activity with its map');
  expect(s.ledger.maps!.tiles).toBeGreaterThan(0);
  expect(s.ledger.maps!.glyphs).toBeGreaterThan(0);
  expect(s.ledger.maps!.old, 'requests to the old map servers').toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a small map picture is drawn once and kept: opened again, with the map service gone, it comes from this device', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  await busyMonth(page);
  // Every ride's picture is drawn, and only then counted.
  await expect.poll(async () => (await ready(page).count()) > 8 && (await lines(page).count()) === 0, { timeout: 90_000 }).toBe(true);
  const shown = await ready(page).count();
  await expect.poll(async () => (await counts(page)).drawn, { timeout: 30_000 }).toBeGreaterThanOrEqual(shown);
  const first = await counts(page);
  // Each ride's picture was drawn once, however many times the page drew itself.
  expect(first.drawn).toBeLessThanOrEqual(shown + 2);

  // The map service goes away, and the app is opened again.
  await page.unroute('https://tiles.openfreemap.org/**');
  const tilesBefore = s.ledger.maps!.tiles;
  await page.reload();
  await busyMonth(page);
  await expect.poll(async () => ready(page).count(), { timeout: 30_000 }).toBe(shown);
  const again = await counts(page);
  expect(again.drawn, 'pictures drawn again').toBe(0);
  expect(again.kept).toBeGreaterThanOrEqual(shown);
  expect(s.ledger.maps!.tiles).toBe(tilesBefore);
  await looksRight(s, info, 'the calendar from kept pictures');
  expect(s.ledger.maps!.old).toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a map that cannot be reached: the ride\'s line on a plain ground, a sentence, and the rest of the page', async ({ page }, info) => {
  test.setTimeout(240_000);
  // No map stand-in: every request for the map is refused, as with no connection.
  const s = await setUp(page, 'power', { gps: true });
  await busyMonth(page);
  // Each ride's small picture is its line on a plain ground, never an empty box.
  await expect.poll(async () => lines(page).count(), { timeout: 30_000 }).toBeGreaterThan(8);
  expect(await ready(page).count()).toBe(0);
  for (const t of await lines(page).all()) expect(await t.locator('polyline').count()).toBe(2);

  await openRide(page, /Endurance/);
  const map = page.locator('.route-map');
  await expect(map).toHaveAttribute('data-map-state', /away|none/, { timeout: 30_000 });
  await expect(map.locator('.map-note')).toHaveText(/could not be reached|cannot draw maps/);
  // The rest of the page did not wait: its charts and numbers are there.
  await expect(page.locator('.rec-charts svg').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Numbers' })).toBeVisible();
  // The line itself is drawn: a picture of the map box is not one plain color.
  const shot = await map.screenshot();
  const colors = new Set<number>();
  for (let i = 0; i < shot.length; i += 997) colors.add(shot[i]);
  expect(colors.size).toBeGreaterThan(3);
  await looksRight(s, info, 'an activity with no map');
  expect(s.problems).toEqual([]);
});
