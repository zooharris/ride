import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { go, setUp } from '../journeys/rider';
import { onTheDay, prepare, SAFE } from './shots';

/** Help as it opens in the window (not the whole length of a page): the side index, the menu, and a page of each shape. */
const OUT = process.env.PICTURES_OUT ?? '';
const PAGES = (process.env.HELP_PAGES ?? 'riding,riding-modes,riding-hr,riding-end,riding-two-recordings,stc').split(',');
test('Help in the window', async ({ page, context }, info) => {
  test.skip(!OUT || !process.env.HELP_LOOK, 'run on request');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const dir = join(OUT, info.project.name);
  mkdirSync(dir, { recursive: true });
  await prepare(context, app);
  await onTheDay(() => setUp(page, 'power'));
  if (SAFE[size]) await page.addStyleTag({ content: `:root{${SAFE[size]}}` });
  for (const p of PAGES) {
    await go(page, `#/help/${p}`);
    await expect(page.locator('.h-title')).toBeVisible();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), p).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(dir, `${p}.png`), animations: 'disabled' });
    await page.screenshot({ path: join(dir, `${p}--whole.png`), animations: 'disabled', fullPage: true });
    if (size === 'iphone') {
      await page.locator('.hx-menu summary').click();
      await page.screenshot({ path: join(dir, `${p}--menu.png`), animations: 'disabled' });
      await page.locator('.hx-menu summary').click();
    } else if (p === 'stc') {
      await page.locator('.hx-side .hx-secs a').nth(2).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(dir, `${p}--section.png`), animations: 'disabled' });
    }
  }
});
