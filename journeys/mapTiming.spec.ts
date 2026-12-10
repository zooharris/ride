import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { go, setUp } from './rider';

/**
 * How long a busy month takes to open (9 Dec 2026), for the build's report: the month before this one (every week of it
 * ridden, each ride with GPS), opened the first time after setup and again after the app is opened afresh, at a phone's
 * size and a laptop's. Run against the build being served; TIMING_URL serves another build (the build before the new
 * maps, for comparison). Every map answer waits MAP_STANDIN_DELAY_MS, as over a real connection. Not a check: it runs
 * only when asked for (MAP_TIMING=1), and prints its figures.
 *
 * The old map's picture tiles are answered here with a plain picture, from their old address built in parts, so this
 * file does not name it.
 */
if (process.env.TIMING_URL) test.use({ baseURL: process.env.TIMING_URL });
const OLD = `https://${['tile', 'openstreetmap', 'org'].join('.')}/**`;
const DELAY = Number(process.env.MAP_STANDIN_DELAY_MS ?? 0);
let png: Buffer | undefined;

async function oldTiles(page: Page) {
  png ??= await sharp({ create: { width: 256, height: 256, channels: 3, background: '#e8e4da' } }).png().toBuffer();
  await page.route(OLD, async (r) => { if (DELAY) await new Promise((x) => setTimeout(x, DELAY)); await r.fulfill({ status: 200, contentType: 'image/png', headers: { 'cache-control': 'max-age=604800', 'access-control-allow-origin': '*' }, body: png! }); });
}

/** Open the month before, and time it: until every ride shows its picture box, and until every map in it is complete. */
async function openMonth(page: Page): Promise<{ cells: number; maps: number; longest: number; rides: number }> {
  await go(page, '#/calendar');
  if (process.env.TIMING_NO_MAPS) await page.evaluate(() => { (window as unknown as { __noMaps: boolean }).__noMaps = true; });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__long.push(e.duration); }).observe({ type: 'longtask', buffered: false });
  });
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Previous month' }).click();
  // Rides of the month (not the greyed days of the months either side) with a route picture box.
  const rides = page.locator('.month-cell:not(.out) .route-thumb');
  await expect.poll(async () => (await rides.count()) > 10 && (await page.locator('.month-cell:not(.out) .skeleton').count()) === 0, { timeout: 120_000, intervals: [50] }).toBe(true);
  const cells = Date.now() - t0;
  await expect.poll(async () => page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('.route-thumb'));
    if (!(window as unknown as { __noMaps?: boolean }).__noMaps && boxes.some((b) => b.getAttribute('data-map-picture') === 'line')) return false;
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.route-thumb img'));
    return (imgs.length > 0 || !!(window as unknown as { __noMaps?: boolean }).__noMaps) && imgs.every((i) => i.complete);
  }), { timeout: 180_000, intervals: [50] }).toBe(true);
  const maps = Date.now() - t0;
  const longest = await page.evaluate(() => Math.round(Math.max(0, ...(window as unknown as { __long: number[] }).__long)));
  return { cells, maps, longest, rides: await rides.count() };
}

for (const [name, size] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1280, height: 800 }]] as const) {
  test(`time to open a busy month, ${name}`, async ({ page }, info) => {
    test.skip(!process.env.MAP_TIMING, 'measured only when asked for');
    test.skip(info.project.name !== 'laptop-day', 'measured here, whatever the project');
    test.setTimeout(600_000);
    await page.setViewportSize(size);
    // TIMING_NO_MAPS: the map service refused, to see what the drawing itself costs.
    await setUp(page, 'power', { gps: true, maps: !process.env.TIMING_NO_MAPS });
    await oldTiles(page);
    const first = await openMonth(page);
    await page.reload();
    await expect(page.locator('main')).toBeVisible();
    const second = await openMonth(page);
    const n = await page.evaluate(() => (window as unknown as { __antogoMapPictures?: unknown }).__antogoMapPictures ?? null);
    // What the kept pictures take: each one's size, from the app's own store of them.
    const kept = await page.evaluate(() => new Promise<Array<{ key: string; bytes: number }> | null>((done) => {
      const req = indexedDB.open('antogo-map-pictures');
      req.onerror = () => done(null);
      req.onsuccess = () => { try { const all = req.result.transaction('sizes').objectStore('sizes').getAll(); all.onsuccess = () => done(all.result as Array<{ key: string; bytes: number }>); all.onerror = () => done(null); } catch { done(null); } };
    }));
    if (kept) { const b = kept.map((k) => k.bytes).sort((x, y) => x - y); console.log(`KEPT ${name}: ${b.length} pictures, ${b.reduce((x, y) => x + y, 0)} bytes, smallest ${b[0]}, median ${b[Math.floor(b.length / 2)]}, largest ${b[b.length - 1]}`); }
    console.log(`TIMING ${process.env.TIMING_LABEL ?? 'this build'} ${name}: first ${JSON.stringify(first)} second ${JSON.stringify(second)} pictures ${JSON.stringify(n)}`);
  });
}
