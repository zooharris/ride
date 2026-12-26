import { expect, test } from '@playwright/test';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { go, makePlan, setUp } from './rider';

/**
 * On a phone the menu stands over the foot of every page (26 Dec 2026). Each page scrolls until its last line is above it,
 * and whatever is brought into view, by the keyboard, VoiceOver or the app itself, stops above it too and can be pressed.
 */
const LAB = ['overlay', 'fitness', 'power', 'records', 'zones', 'heart', 'compare', 'breathing', 'durability', 'year', 'recovery', 'weight', 'pedal', 'weekload', 'aerobic', 'totals', 'key', 'tests'];
const PAGES = ['#/today', '#/calendar', '#/calendar?v=list', '#/rides', '#/insights', '#/library', '#/plan', '#/settings', '#/settings?open=thresholds', '#/settings?open=backup', '#/settings/connections', '#/settings/connections/sources', '#/settings/connections/apple-health', '#/settings/connections/intervals', '#/settings/connections/garmin', '#/settings/connections/folder', '#/settings/connections/coach', '#/settings/connections/devices', '#/help', '#/help/t-numbers', ...LESSONS.slice(0, 3).map((l) => `#/help/${l.id}`), '#/export', '#/lab', '#/lab/zones', ...LAB.map((c) => `#/lab/chart/${c}`)];

test('on a phone, nothing on a page stays under the menu at the foot of the screen', async ({ page }, info) => {
  test.skip(!/^(phone|iphone)/.test(info.project.name), 'the menu is at the side on wider screens');
  test.setTimeout(420_000);
  await setUp(page, 'power');
  await makePlan(page);
  const problems: string[] = [];
  const look = async (id: string) => problems.push(...(await page.evaluate(async () => {
    const out: string[] = [], nav = document.querySelector('.nav')!;
    const top = () => nav.getBoundingClientRect().top;
    const words = (e: Element) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40);
    // In a list that scrolls by itself, or in one that is closed, an item is where its list puts it.
    const inList = (e: Element) => { for (let p = e.parentElement; p && p.tagName !== 'MAIN'; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return true; if (p instanceof HTMLDetailsElement && !p.open && !p.querySelector(':scope > summary')?.contains(e)) return true; } return false; };
    const shows = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !inList(e); };
    // At its foot once it has stopped growing: a chart still being drawn made the page longer after the scroll.
    for (let still = 0, was = -1, n = 0; still < 5 && n < 100; n++) {
      const tall = document.documentElement.scrollHeight;
      still = tall === was ? still + 1 : 0; was = tall;
      scrollTo(0, tall);
      await new Promise((d) => setTimeout(d, 100));
    }
    let low = 0, last = '';
    for (const e of Array.from(document.querySelectorAll('main *'))) if (shows(e) && !e.closest('svg, .toasts')) { const b = e.getBoundingClientRect().bottom; if (b > low) { low = b; last = words(e); } }
    if (low > top() + 1) out.push(`the page ends ${Math.round(low - top())} under the menu: "${last}"`);
    // Each thing to press, brought to the nearest edge as the keyboard does: from above, so that edge is the foot.
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('main a[href], main button:not([disabled]), main input, main select, main summary, main tr[role=button], main [tabindex="0"]'))) {
      if (!shows(e) || e.getBoundingClientRect().height > innerHeight / 2) continue;
      scrollTo(0, 0);
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      if (r.bottom > top() + 1 && r.top < innerHeight) out.push(`brought into view ${Math.round(r.bottom - top())} under the menu: "${words(e)}"`);
    }
    return out.slice(0, 6);
  })).map((p) => `${id}: ${p}`));
  const extra = await page.evaluate(() => { const a = Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href*="#/workout/"]'))[0]; return a ? [new URL(a.href).hash] : []; });
  for (const id of [...PAGES, ...extra]) {
    await go(page, id);
    // The room the home bar takes, which a desktop browser does not have.
    await page.addStyleTag({ content: ':root{--safe-t:47px;--safe-b:34px}' });
    await page.waitForTimeout(500);
    await look(id);
  }
  expect(problems).toEqual([]);
});
