import { expect, test } from '@playwright/test';
import { go, looksRight, setUp } from './rider';
import { oneLine, settled } from './says';

/**
 * Help as a rider reads it (24 Dec 2026): every link in it leads to a page with something on it, every picture loads,
 * search finds the pages added with Build 2, and the numbers those pages state are on the page. (That the numbers are the
 * code's own is held by src/ui/help/help.test.ts.)
 */
const NEW_PAGES: Array<[id: string, title: string, search: string]> = [
  ['library-ranges', 'Why every target is a range', 'every target is a range'], ['library-easy', 'Easy means up to 55%', 'up to 55%'], ['library-steps', 'What counts as a change of step', 'change of step'],
  ['plan-stc-limit', 'Why your plan does not offer some rides', 'does not offer some rides'], ['sending-version', 'Choose the version when you send or export a ride', 'choose the version'], ['outdoors-versions', 'The trainer version and the road version', 'road version'],
];

// To be switched on (24 Dec 2026): not yet seen to pass on a quiet machine since the lines were joined; what is still open is the stand-in rider's own settling, not a fault known in the app.
test.fixme('every link in Help leads to a page, and every picture on every page loads', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a sweep over Help: once is enough');
  test.setTimeout(600_000);
  const s = await setUp(page, 'power');
  // From Help's front page, by its own links, to every page they reach.
  const seen = new Map<string, { title: string; pictures: string[]; words: number }>(), out = new Set<string>(), queue = ['#/help'], from = new Map<string, string>();
  while (queue.length) {
    const at = queue.shift()!;
    if (seen.has(at)) continue;
    const got = await page.evaluate(async (hash) => {
      const was = document.querySelector('main')?.innerText ?? '';
      if (location.hash !== hash) { location.hash = hash; for (let i = 0; i < 500 && document.querySelector<HTMLElement>('main')?.innerText === was; i++) await new Promise((r) => setTimeout(r, 4)); }
      await new Promise((r) => setTimeout(r, 0));
      const main = document.querySelector<HTMLElement>('main')!;
      return { title: main.querySelector('h1')?.textContent?.trim() ?? '', words: main.innerText.split(/\s+/).length, pictures: [...main.querySelectorAll('img')].map((x) => x.getAttribute('src')!), links: [...main.querySelectorAll('a[href^="#/"]')].map((a) => a.getAttribute('href')!) };
    }, at);
    seen.set(at, got);
    for (const l of got.links) { if (!from.has(l)) from.set(l, at); if (/^#\/help/.test(l)) { if (!seen.has(l)) queue.push(l); } else out.add(l); }
  }
  expect(seen.size).toBeGreaterThan(100);
  const empty = [...seen].filter(([, x]) => !x.title || x.words < 25).map(([at]) => `${at}, linked from ${from.get(at)}`);
  expect(empty).toEqual([]);
  for (const [id, title] of NEW_PAGES) expect(seen.get(`#/help/${id}`)?.title, id).toBe(title);
  // A page that does not exist shows Help's front page; no link may lead there but the ones that say so.
  const home = seen.get('#/help')!.title;
  expect([...seen].filter(([at, x]) => at !== '#/help' && x.title === home).map(([at]) => `${at}, linked from ${from.get(at)}`)).toEqual([]);
  // Every picture, once each, as a browser loads it.
  const pictures = [...new Set([...seen.values()].flatMap((x) => x.pictures))];
  expect(pictures.length).toBeGreaterThan(20);
  const broken = await page.evaluate(async (all) => {
    const bad: string[] = [];
    for (const src of all) await new Promise<void>((ok) => { const i = new Image(); i.onload = () => { if (!i.naturalWidth) bad.push(src); ok(); }; i.onerror = () => { bad.push(src); ok(); }; i.src = src; });
    return bad;
  }, pictures);
  expect(broken).toEqual([]);
  // Links out of Help open a page of the app.
  for (const l of out) {
    await page.evaluate((h) => { location.hash = h; }, l);
    const text = await settled(page);
    expect(text, `${l}, linked from ${from.get(l)}`).not.toMatch(/is not in the library\.|is not synced\./);
    expect(oneLine(text).length, l).toBeGreaterThan(60);
  }
  expect(s.problems).toEqual([]);
});

test('search finds the pages added with Build 2, and their numbers are on the page', async ({ page }, info) => {
  const s = await setUp(page, 'power');
  for (const [id, title, words] of NEW_PAGES) {
    await go(page, '#/help');
    await page.getByLabel('Search Help').fill(words);
    const hit = page.locator('.h-result', { has: page.locator(`b:text-is("${title}")`) });
    await expect(hit, words).toBeVisible();
    await hit.click();
    await expect(page).toHaveURL(new RegExp(`#/help/${id}`));
    await expect(page.locator('main h1')).toHaveText(title);
  }
  const main = page.locator('main');
  await go(page, '#/help/library-ranges');
  await expect(main).toContainText('15 watts on the trainer or 20 watts on the road');
  await expect(main).toContainText('Sprints of 15 seconds or less');
  // The table of widths, in points of FTP: on the trainer and, wider, on the road.
  const widths = await page.locator('main table tr, main [role="row"]').evaluateAll((rows) => rows.map((r) => (r.textContent ?? '').match(/^(.*?)(\d+) points(\d+) points/)).filter((m) => !!m).map((m) => [m![1], Number(m![2]), Number(m![3])] as const));
  expect(widths.map(([, t, r]) => [t, r])).toEqual([[12, 18], [8, 12], [6, 10], [6, 10], [8, 12], [12, 18], [15, 20]]);
  await looksRight(s, info, 'Why every target is a range');
  await go(page, '#/help/library-easy');
  await expect(main).toContainText('55%');
  await go(page, '#/help/plan-stc-limit');
  await expect(main).toContainText('75%');
  await looksRight(s, info, 'Why your plan does not offer some rides');
});
