import { test } from '@playwright/test';
import { go, makePlan, setUp } from './rider';
import type { RiderKind } from './standin';

/**
 * Pictures of Insights and the Lab for the three made-up riders (27 Nov 2026), for the build's report. Not a check:
 * it runs only when asked for (PICTURES=1), and writes into pictures/.
 */
const PAGES: Array<[string, string]> = (process.env.PICTURE_PAGES ?? 'lab').split(',').map((p) => [p.replace(/[^a-z0-9]+/gi, '-'), `#/${p}`]);

for (const kind of ['power', 'hr', 'new'] as RiderKind[]) {
  test(`pictures: ${kind}`, async ({ page }, info) => {
    test.skip(!process.env.PICTURES, 'pictures are taken only when asked for');
    test.setTimeout(240_000);
    await setUp(page, kind);
    if (process.env.PICTURE_VIEW) { const [w, h] = process.env.PICTURE_VIEW.split('x').map(Number); await page.setViewportSize({ width: w, height: h }); }
    if (kind === 'power' && process.env.PICTURE_PLAN) await makePlan(page);
    for (const [name, hash] of PAGES) {
      // "plan/PLANID/edit" opens the made-up rider's own plan, whatever it was called.
      let to = hash;
      if (to.includes('PLANID')) { await go(page, '#/plan'); const href = await page.locator('a[href*="#/plan/"]').first().getAttribute('href').catch(() => null); to = to.replace('PLANID', /#\/plan\/([^/?]+)/.exec(href ?? '')?.[1] ?? ''); }
      await go(page, to);
      if (process.env.PICTURE_MEASURE) { await page.waitForTimeout(900); const m = await page.evaluate(() => { const de = document.documentElement; const wide = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }); const outer = wide.filter((e) => !wide.includes(e.parentElement as Element)).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute('class') ?? '').split(' ').slice(0, 2).join('.')}→${Math.round(e.getBoundingClientRect().right)}`); return `${innerWidth}x${innerHeight} page ${de.scrollWidth}x${de.scrollHeight}${de.scrollWidth > innerWidth + 1 ? ' WIDER: ' + outer.join(', ') : ''}`; }); console.log(`MEASURE ${name}: ${m}`); }
      if (process.env.PICTURE_CSS) await page.addStyleTag({ content: process.env.PICTURE_CSS });
      await page.waitForTimeout(Number(process.env.PICTURE_WAIT ?? 1500));
      await page.screenshot({ path: `pictures/${info.project.name}/${kind}-${name}${process.env.PICTURE_TAG ?? ''}.png`, fullPage: true });
    }
  });
}
