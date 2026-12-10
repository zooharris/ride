import { expect, test, type Page } from '@playwright/test';
import { go, setUp } from './rider';

/**
 * Pictures of the maps (9 Dec 2026), for the build's report: at the six sizes, day and night, the activity page's map
 * zoomed to the whole ride and to a neighborhood, the calendar's month, its week list, Today with a done ride, and the
 * recording with the chart's pointer on the map. Drawn from the map stand-in's made-up town. Not a check: it runs only
 * when asked for (PICTURES=1), and writes into pictures/maps/.
 */
const SIZES: Array<{ name: string; w: number; h: number; touch?: boolean }> = [
  { name: 'iphone-upright', w: 390, h: 844, touch: true },
  { name: 'iphone-side', w: 844, h: 390, touch: true },
  { name: 'ipad-upright', w: 820, h: 1180, touch: true },
  { name: 'ipad-side', w: 1180, h: 820, touch: true },
  { name: 'mac-small', w: 1024, h: 680 },
  { name: 'mac-large', w: 1680, h: 1000 },
];
const only = process.env.PICTURE_SIZES?.split(',');

async function settle(page: Page, ms = 1800) { await page.waitForTimeout(ms); }

for (const look of ['day', 'night'] as const) {
  test(`map pictures, ${look}`, async ({ page }, info) => {
    test.skip(!process.env.PICTURES, 'pictures are taken only when asked for');
    test.skip(info.project.name !== 'laptop-day', 'pictured here, whatever the project');
    test.setTimeout(900_000);
    await page.emulateMedia({ colorScheme: look === 'day' ? 'light' : 'dark' });
    await setUp(page, 'power', { gps: true, maps: true, rideToday: true });
    const dir = `pictures/maps`;
    for (const size of SIZES.filter((s) => !only || only.includes(s.name))) {
      await page.setViewportSize({ width: size.w, height: size.h });
      const shot = async (name: string, full = false) => page.screenshot({ path: `${dir}/${size.name}-${look}-${name}.png`, fullPage: full });
      await go(page, '#/calendar');
      await page.getByRole('button', { name: 'Previous month' }).click();
      await expect.poll(async () => page.locator('.route-thumb[data-map-picture="line"]').count(), { timeout: 120_000 }).toBe(0);
      await settle(page, 600);
      await shot('calendar-month', true);
      await go(page, '#/calendar?v=list');
      await page.getByRole('button', { name: 'List', exact: true }).click().catch(() => {});
      await page.getByRole('button', { name: 'Previous week' }).click().catch(() => {});
      await settle(page);
      await expect.poll(async () => page.locator('.route-thumb[data-map-picture="line"]').count(), { timeout: 60_000 }).toBe(0);
      await shot('calendar-week');
      await go(page, '#/today');
      await settle(page, 2500);
      await shot('today', true);
      await go(page, '#/rides');
      await page.locator('a[href*="#/rides/"]').filter({ hasText: /Intervals/ }).first().click();
      await expect(page.getByRole('heading', { name: 'The recording' })).toBeVisible({ timeout: 20_000 });
      const map = page.locator('.route-map');
      await map.scrollIntoViewIfNeeded();
      await expect(map).toHaveAttribute('data-map-state', 'map', { timeout: 30_000 });
      await settle(page, 2500);
      await shot('activity-whole-ride');
      // The chart's pointer, shown on the map (a pointer where there is one; a touch elsewhere).
      const chart = page.locator('.rec-charts svg[aria-label$=" chart"]').nth(1);
      const box = (await chart.boundingBox())!;
      if (size.touch) await chart.click({ position: { x: box.width * 0.35, y: box.height / 2 }, timeout: 5000 }).catch(() => {});
      else await chart.hover({ position: { x: box.width * 0.35, y: box.height / 2 }, timeout: 5000 }).catch(() => {});
      await settle(page, 600);
      await shot('recording-with-pointer');
      // Zoomed to a neighborhood: three double-clicks beside the start.
      await map.scrollIntoViewIfNeeded();
      const start = (await map.locator('.map-dot.start').boundingBox())!;
      for (let k = 0; k < 3; k++) { await page.mouse.dblclick(start.x + 30, start.y - 30); await settle(page, 900); }
      await settle(page, 2500);
      await shot('activity-neighborhood');
    }
  });
}
