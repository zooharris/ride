import { expect, test } from '@playwright/test';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { go, looksRight, makePlan, setUp } from './rider';

/**
 * Every page at six sizes, on every build (decided by Todd, 29 Nov 2026, after formatting faults kept reaching him):
 * an iPhone upright and on its side, an iPad upright and on its side, a small Mac window and a large one. At each,
 * no page may scroll sideways, no chart may draw its words outside its own frame, and nothing with text may sit
 * wholly or partly beyond the edge of the screen. The phone on its side and both iPads carry the room the notch, the
 * home bar and the rounded corners take, which a desktop browser does not have on its own.
 */
const SIZES: Array<{ name: string; w: number; h: number; safe?: string }> = [
  { name: 'iPhone upright', w: 390, h: 844, safe: '--safe-t:47px;--safe-b:34px' },
  { name: 'iPhone on its side', w: 844, h: 390, safe: '--safe-l:47px;--safe-r:47px;--safe-b:21px' },
  { name: 'iPad upright', w: 820, h: 1180, safe: '--safe-t:24px;--safe-b:20px' },
  { name: 'iPad on its side', w: 1180, h: 820, safe: '--safe-t:24px;--safe-b:20px' },
  { name: 'a small Mac window', w: 1024, h: 680 },
  { name: 'a large Mac window', w: 1680, h: 1000 },
];
const LAB = ['overlay', 'fitness', 'power', 'records', 'zones', 'heart', 'compare', 'breathing', 'durability', 'year', 'recovery', 'weight', 'pedal', 'weekload', 'aerobic', 'totals', 'key', 'tests'];
const PAGES = ['#/today', '#/calendar', '#/rides', '#/insights', '#/library', '#/plan', '#/settings', '#/settings/connections', '#/settings/connections/sources', '#/settings/connections/apple-health', '#/settings/connections/intervals', '#/settings/connections/garmin', '#/settings/connections/folder', '#/settings/connections/coach', '#/settings/connections/devices', '#/help', '#/help/t-numbers', ...LESSONS.map((l) => `#/help/${l.id}`), '#/export', '#/lab', '#/lab/zones', ...LAB.map((c) => `#/lab/chart/${c}`)];

/** Words a chart draws outside its own frame, and text that sits beyond the screen's edge. */
async function strays(page: import('@playwright/test').Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [], W = document.documentElement.clientWidth;
    for (const svg of Array.from(document.querySelectorAll('main svg, .app svg'))) {
      const box = svg.getBoundingClientRect();
      if (box.width < 120) continue;                                   // icons
      for (const t of Array.from(svg.querySelectorAll('text'))) {
        const r = t.getBoundingClientRect();
        if (!r.width || !(t.textContent ?? '').trim()) continue;
        if (r.left < box.left - 2 || r.right > box.right + 2) out.push(`chart words outside the chart: "${(t.textContent ?? '').trim().slice(0, 30)}" (${Math.round(r.left - box.left)} to ${Math.round(r.right - box.left)} of ${Math.round(box.width)})`);
      }
    }
    for (const el of Array.from(document.querySelectorAll('main h1, main h2, main h3, main p, main button, main a.btn, main td, main th, main li'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // Inside something that scrolls sideways on purpose (a wide table) it is reached by scrolling, not lost.
      let p = el.parentElement, scrolls = false;
      for (; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') { scrolls = true; break; } }
      if (!scrolls && (r.right > W + 1 || r.left < -1)) out.push(`beyond the screen's edge: ${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" (${Math.round(r.left)} to ${Math.round(r.right)} of ${W})`);
    }
    return out.slice(0, 8);
  });
}

for (const size of SIZES) {
  test(`every page fits ${size.name} (${size.w} by ${size.h})`, async ({ page }, info) => {
    // One browser does all six sizes; the other projects would only repeat it.
    test.skip(info.project.name !== 'laptop-day', 'sized here, whatever the project');
    test.setTimeout(420_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const s = await setUp(page, 'power');
    await makePlan(page);
    await page.setViewportSize({ width: size.w, height: size.h });
    const safe = size.safe ? `:root{${size.safe}}` : '';
    const problems: string[] = [];
    let menuWidth: number | undefined;
    for (const id of PAGES) {
      await go(page, id);
      if (safe) await page.addStyleTag({ content: safe });
      await page.waitForTimeout(700);
      await looksRight(s, info, `${size.name}, ${id}`);
      for (const p of await strays(page)) problems.push(`${id}: ${p}`);
      // No empty band beside the menu or the page: the first thing on the page begins where the side room ends.
      const band = await page.evaluate(() => { const room = parseFloat(getComputedStyle(document.body).paddingLeft) || 0; const first = Math.min(...Array.from(document.querySelectorAll('.nav, .main')).map((e) => e.getBoundingClientRect().left)); return Math.round(first - room); });
      if (band > 1) problems.push(`${id}: an empty band ${band} wide at the left edge`);
      // The side menu is the same width on every page, and each of its names fits inside it.
      const menu = await page.evaluate(() => { const nav = document.querySelector('.nav') as HTMLElement | null; if (!nav || getComputedStyle(nav).position !== 'sticky') return null; const box = nav.getBoundingClientRect(); const out = Array.from(nav.querySelectorAll('a')).filter((a) => { const r = a.getBoundingClientRect(); return r.width > 0 && (a.scrollWidth > a.clientWidth + 1 || r.left < box.left - 1 || r.right > box.right + 1); }).map((a) => (a.textContent ?? '').trim()); return { w: Math.round(box.width), out }; });
      if (menu) { menuWidth ??= menu.w; if (menu.w !== menuWidth) problems.push(`${id}: the side menu is ${menu.w} wide here and ${menuWidth} on the first page`); if (menu.out.length) problems.push(`${id}: side menu names that do not fit: ${menu.out.join(', ')}`); }
    }
    expect(problems, `${size.name}: things that do not fit`).toEqual([]);
  });
}
