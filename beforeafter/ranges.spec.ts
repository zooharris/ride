import { test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { answers, go, setUp } from '../journeys/rider';
import { NOW, onTheDay, prepare, SAFE, shooter } from './shots';

/**
 * Every power target is a range (Build 2, 23 Dec 2026): a ride's page in its trainer version and its road version, for
 * rides of each kind, with the send and download choices. Run with `npm run pictures -- <folder> --only ranges`, for
 * looking over the Library's rides as they are rewritten; the full set of pictures leaves these out.
 */
const OUT = process.env.PICTURES_OUT ?? '';
const RIDES = (process.env.PICTURES_RIDES ?? 'lib-over-under,lib-ss-3x15,lib-vo2-30-30,lib-spin-45,b2-vo2-pyramid').split(',');

test('rides in both versions', async ({ page, context }, info) => {
  test.skip(!OUT || !/ranges/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only ranges');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const folder = join(OUT, info.project.name), at = shooter(folder, SAFE[size]);
  mkdirSync(folder, { recursive: true });
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  for (const id of RIDES) {
    await go(page, `#/workout/${id}`);
    const version = (name: string) => page.locator('.section').getByRole('group', { name: 'Version' }).first().getByRole('button', { name, exact: true });
    for (const name of ['Trainer', 'Road']) { await version(name).click(); await at.take(page, `ranges-${id}-${name.toLowerCase()}`); }
  }
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(folder, 'ranges-download.png') });
  await page.getByRole('dialog').getByText(/Zwift/).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(folder, 'ranges-download-zwift.png') });
  writeFileSync(join(folder, 'not-settled-ranges.txt'), at.missed.join('\n'));
});
