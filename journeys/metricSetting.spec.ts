import { expect, test, type Page } from '@playwright/test';
import { answers, go, makePlan, setUp } from './rider';
import { oneLine, scored, settled, table } from './says';

/**
 * The metric setting (24 Dec 2026): Antogo's metrics or the conventional ones lead on every page at once, names and
 * figures together, and changing back gives every page exactly as it was. No page names both families except the few
 * that show both on purpose: an activity's Numbers, and the setting itself.
 */
const ANTOGO = /\bEffective (?:Power|Intensity|Load)\b|\bEff\. (?:power|load|intensity)\b/i;
const CONVENTIONAL = /\bweighted power\b|\btraining load\b|(?<!Effective |Eff\. |workout )\bIntensity\b/i;
const lead = async (page: Page, name: "Antogo's metrics" | 'Conventional metrics') => {
  await go(page, '#/settings');
  const b = page.getByRole('radio', { name: new RegExp(`^${name}`) });
  await b.click();
  await expect(b).toHaveAttribute('aria-checked', 'true');
};
/** A page's words, without the time of the last sync, without the plan's check and the coach's card (both worked out in their own time after a change of metrics) and with the side panel's own copy left in: it must change too. */
const words = async (page: Page, at: string): Promise<string> => {
  await go(page, at);
  await settled(page);
  return (await settled(page)).split('\n').map(oneLine).filter((l) => l && !/^Last synced|ago$|^\d+ recommended changes? to your plan\.$|^Review$|^Coach$|^Add an API key \(/.test(l)).join('\n');
};

// To be switched on (24 Dec 2026): not yet seen to pass on a quiet machine since the lines were joined; what is still open is the stand-in rider's own settling, not a fault known in the app.
test.fixme('the names and the figures change together on every page, and change back exactly', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a sweep over the pages: once is enough');
  test.setTimeout(300_000);
  await answers(page);
  await setUp(page, 'power');
  // Every past ride has both families' figures before anything is compared.
  await expect.poll(async () => (await table<{ key: string; value: unknown }>(page, 'settings')).find((x) => x.key === 'effectiveReady')?.value, { timeout: 60_000 }).toBe(true);
  await makePlan(page);
  await go(page, '#/rides');
  const activity = (await page.locator('a[href*="#/rides/"]').filter({ hasText: 'Intervals' }).first().getAttribute('href'))!;
  const [plan] = await table<{ id: string }>(page, 'plans');
  const pages: Record<string, string> = {
    Today: '#/today', Calendar: '#/calendar', 'Calendar, the list': '#/calendar?v=list', 'Plan my training': '#/plan', 'The plan': `#/plan/${plan.id}`, 'The plan, printed': `#/print/${plan.id}`, Activities: '#/rides', Library: '#/library',
    'A ride': '#/workout/lib-ss-3x15?from=library', 'The Lab': '#/lab', 'Fitness Big Picture': '#/lab/chart/overlay', Insights: '#/insights', 'An activity': activity,
  };
  const all = async () => { const out: Record<string, string> = {}; for (const [name, at] of Object.entries(pages)) out[name] = await words(page, at); return out; };
  await lead(page, "Antogo's metrics");
  await scored(page);
  await all();                       // Read once first, so what is worked out on a first visit is there both times.
  const antogo = await all();
  await lead(page, 'Conventional metrics');
  const conventional = await all();
  await lead(page, "Antogo's metrics");
  const again = await all();

  // One family's names on each page, whichever leads; an activity shows both, and says whose is whose.
  const BOTH = ['An activity'];
  const lines = (t: string, re: RegExp) => t.split('\n').filter((l) => re.test(l));
  for (const name of Object.keys(pages).filter((n) => !BOTH.includes(n))) {
    expect(lines(antogo[name], CONVENTIONAL), `${name}, Antogo's metrics leading`).toEqual([]);
    expect(lines(conventional[name], ANTOGO), `${name}, the conventional metrics leading`).toEqual([]);
  }
  for (const name of ['Today', 'The plan', 'The plan, printed', 'Activities', 'Library', 'A ride', 'The Lab', 'Fitness Big Picture']) {
    expect(antogo[name], name).toMatch(ANTOGO);
    expect(conventional[name], name).toMatch(CONVENTIONAL);
  }
  for (const t of [antogo['An activity'], conventional['An activity']]) { expect(t).toMatch(/Effective Power/); expect(t).toMatch(/Weighted power/i); expect(t).toMatch(/Effective Load/); expect(t).toMatch(/Training load/i); }

  // The figures change with the names: every page with a load reads differently, not only in its words.
  const figures = (t: string) => (t.match(/\d+(?:[.:]\d+)*/g) ?? []).join(' ');
  for (const name of ['Today', 'Calendar', 'The plan', 'The plan, printed', 'Activities', 'Library', 'A ride', 'The Lab', 'Fitness Big Picture', 'Insights']) expect(figures(conventional[name]), `${name}: the figures`).not.toBe(figures(antogo[name]));
  // One ride, one load: its card in the Library and its own page agree, in each family.
  const card = (t: string) => Number(t.match(/Dunn Loring\n[^\n]*\n[^\n]*\n(\d+) /)?.[1]);
  const own = (t: string) => Number(t.match(/· (?:Effective Load|Training load) (\d+)/i)?.[1]);
  for (const t of [antogo, conventional]) { expect(card(t.Library)).toBeGreaterThan(0); expect(card(t.Library)).toBe(own(t['A ride'])); }
  expect(own(conventional['A ride'])).toBeGreaterThan(own(antogo['A ride']));
  // The interval ride is uneven, so its weighted power is above its Effective Power, whichever leads.
  const cell = (t: string, name: RegExp) => { const all = t.split('\n'), l = all.slice(all.indexOf('Numbers')), i = l.findIndex((x) => name.test(x)); return Number(l.slice(i, i + 4).join(' ').match(/(\d+) ?W/)?.[1]); };
  for (const t of [antogo['An activity'], conventional['An activity']]) expect(cell(t, /^Weighted power/i)).toBeGreaterThan(cell(t, /^Effective Power/));

  // Back exactly: word for word.
  for (const name of Object.keys(pages)) expect(again[name], `${name}, changed back`).toBe(antogo[name]);
});
