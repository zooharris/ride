import { expect, test, type Page } from '@playwright/test';
import { go, setUp } from './rider';

/**
 * Inside every chart, on every build (decided with Todd, 30 Nov 2026). The six-size check looks at pages; it never
 * looked inside a chart, and so weekly bars that ran out past both ends of their axes, dates printed over one
 * another, and a list whose numbers did not sit under their headings all reached him. Here every measure in the Lab
 * is opened large at every range, and every page built for a subject is opened at every period, and each is held to
 * the same rules: nothing drawn outside its axes, no words outside the chart, and no words printed over other words.
 */

const LAB = ['overlay', 'fitness', 'power', 'records', 'zones', 'heart', 'compare', 'breathing', 'durability', 'year', 'recovery', 'weight', 'pedal', 'weekload', 'aerobic', 'totals', 'key', 'tests'];
const FAMILIES = ['load', 'power', 'zones', 'heart', 'breathing', 'durability', 'volume', 'body', 'estimates', 'pedalling'];

/** The large view's faults, read from the page. */
async function largeFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const svg = document.querySelector('.lv-svg');
    if (!svg) return out;                                              // too few readings: a list stands in for the chart
    const box = svg.getBoundingClientRect();
    // 0. Readings in the range are drawn: something to see, and two or more joined or dotted, never a blank chart
    //    (1 Dec 2026: weekly lines drew nothing at all, and a check of what lies outside the axes cannot see nothing).
    const readings = Number(svg.getAttribute('data-readings') ?? 0);
    const seen = Array.from(svg.querySelectorAll('.lv-data rect, .lv-data circle, .lv-data path')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1.5 || r.height > 1.5; }).length;
    if (readings > 0 && !seen) out.push(`a blank chart with readings in the range`);
    if (readings > 1 && seen < 2 && !Array.from(svg.querySelectorAll('.lv-data path')).some((e) => e.getBoundingClientRect().width > 3)) out.push(`readings in the range and only one mark drawn`);
    const plots = Array.from(svg.querySelectorAll('.lv-plot')).map((p) => p.getBoundingClientRect());
    const L = Math.min(...plots.map((p) => p.left)), R = Math.max(...plots.map((p) => p.right));
    // 1. Everything drawn from the data sits inside the axes (a dot may overhang by its own radius).
    for (const el of Array.from(svg.querySelectorAll('.lv-data rect, .lv-data circle, .lv-data path'))) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const slack = el.tagName === 'circle' ? 5 : 1.5;
      // Its own lane is the one its middle falls in.
      const mid = (r.top + r.bottom) / 2, lane = plots.find((q) => mid >= q.top - 6 && mid <= q.bottom + 6) ?? plots[0];
      const T = lane.top, B = lane.bottom;
      if (r.left < L - slack || r.right > R + slack || r.top < T - slack || r.bottom > B + slack)
        out.push(`${el.tagName} outside the axes: ${Math.round(r.left - L)} to ${Math.round(r.right - L)} of ${Math.round(R - L)} across, ${Math.round(r.top - T)} to ${Math.round(r.bottom - T)} of ${Math.round(B - T)} down`);
    }
    // 2. Words inside the picture, and never over other words or under the data.
    const texts = Array.from(svg.querySelectorAll('text')).filter((t) => (t.textContent ?? '').trim()).map((t) => ({ w: (t.textContent ?? '').trim(), r: t.getBoundingClientRect() }));
    for (const t of texts) if (t.r.left < box.left - 1 || t.r.right > box.right + 1) out.push(`words outside the chart: "${t.w}"`);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i].r, b = texts[j].r;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`words over words: "${texts[i].w}" and "${texts[j].w}"`);
    }
    for (const t of texts) {
      const inside = plots.some((q) => Math.min(t.r.right, q.right) - Math.max(t.r.left, q.left) > 1 && Math.min(t.r.bottom, q.bottom) - Math.max(t.r.top, q.top) > 1);
      if (inside) out.push(`words inside the axes, where the data is drawn: "${t.w}"`);
    }
    // 3. The strip of all history keeps its line inside its own frame.
    const strip = document.querySelector('.lv-strip');
    if (strip) {
      const frame = strip.querySelector('rect')!.getBoundingClientRect(), line = strip.querySelector('path')!.getBoundingClientRect();
      if (line.width && (line.left < frame.left - 1.5 || line.right > frame.right + 1.5)) out.push(`the history strip's line outside its frame: ${Math.round(line.left - frame.left)} to ${Math.round(line.right - frame.left)} of ${Math.round(frame.width)}`);
    }
    return [...new Set(out)].slice(0, 6);
  });
}

/** A built page's faults: words outside their chart or over other words, and anything drawn outside its picture. */
async function pageFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const svg of Array.from(document.querySelectorAll('main svg'))) {
      const box = svg.getBoundingClientRect();
      if (box.width < 120 || !box.height) continue;                    // icons, and charts folded away
      const texts = Array.from(svg.querySelectorAll('text')).filter((t) => (t.textContent ?? '').trim() && t.getBoundingClientRect().width).map((t) => ({ w: (t.textContent ?? '').trim(), r: t.getBoundingClientRect() }));
      for (const t of texts) if (t.r.left < box.left - 2 || t.r.right > box.right + 2 || t.r.top < box.top - 2 || t.r.bottom > box.bottom + 2) out.push(`words outside the chart: "${t.w.slice(0, 30)}"`);
      for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i].r, b = texts[j].r;
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`words over words: "${texts[i].w.slice(0, 24)}" and "${texts[j].w.slice(0, 24)}"`);
      }
      for (const el of Array.from(svg.querySelectorAll('rect, circle, path, line, polyline'))) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        const st = getComputedStyle(el);
        if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0' || (el.getAttribute('fill') === 'transparent' && !el.getAttribute('stroke'))) continue;
        if (r.left < box.left - 3 || r.right > box.right + 3 || r.top < box.top - 3 || r.bottom > box.bottom + 3)
          out.push(`${el.tagName} drawn outside its chart by ${Math.round(Math.max(box.left - r.left, r.right - box.right, box.top - r.top, r.bottom - box.bottom))} px`);
      }
    }
    // Whatever sits in a box stays inside the box: the nearest bordered thing around it (a panel, a card, a tile),
    // whatever it is called (1 Dec 2026: the check knew panels by name, and a row of bars in an unnamed box ran out of it).
    for (const el of Array.from(document.querySelectorAll('main b, main em, main span, main small, main p, main button, main li, main i, main a, main svg, main td, main th'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const own = getComputedStyle(el);
      if (own.visibility === 'hidden' || own.position === 'absolute' || own.position === 'fixed') continue;
      let p = el.parentElement, box: Element | null = null, skip = false;
      for (; p && p.tagName !== 'MAIN'; p = p.parentElement) {
        const st = getComputedStyle(p);
        if (st.position === 'absolute' || st.position === 'fixed' || st.overflowX === 'auto' || st.overflowX === 'scroll' || st.overflowX === 'hidden' || st.overflowX === 'clip') { skip = true; break; }
        if (parseFloat(st.borderLeftWidth) > 0 && parseFloat(st.borderRightWidth) > 0 && st.borderLeftStyle !== 'none') { box = p; break; }
      }
      if (skip || !box) continue;
      const pb = box.getBoundingClientRect();
      if (r.right > pb.right + 1.5 || r.left < pb.left - 1.5) out.push(`outside its box (${(box.className || box.tagName).toString().slice(0, 24)}): ${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" by ${Math.round(Math.max(r.right - pb.right, pb.left - r.left))} px`);
    }
    return [...new Set(out)].slice(0, 6);
  });
}

test('every measure in the Lab, opened large at every range: nothing outside its axes, no words over words', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'checked once, at two widths');
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUp(page, 'power');
  const problems: string[] = [];
  let opened = 0;
  for (const size of [{ w: 1280, h: 800 }, { w: 820, h: 1180 }, { w: 390, h: 844 }]) {
    await page.setViewportSize({ width: size.w, height: size.h });
    for (const fam of FAMILIES) {
      await go(page, `#/lab/family/${fam}`);
      const ids = await page.locator('.lb-row[data-measure]:not(.wait)').evaluateAll((els) => els.map((e) => e.getAttribute('data-measure')!));
      for (const id of ids) {
        await page.locator(`.lb-row[data-measure="${id}"]`).click();
        await expect(page.locator('.lv-read')).toBeVisible();
        opened++;
        // "How to read this" stands on every chart (Todd, 1 Dec 2026).
        if (!(await page.locator('.lv button', { hasText: 'How to read this' }).count())) problems.push(`${size.w} wide, ${fam} › ${id}: no "How to read this"`);
        for (const range of ['6 wk', '3 mo', '6 mo', '1 yr', 'All']) {
          await page.getByRole('button', { name: range, exact: true }).first().click();
          for (const show of ['Together', 'Stacked']) {
            const b = page.getByRole('button', { name: show, exact: true });
            if (await b.count()) await b.first().click();
            for (const f of await largeFaults(page)) problems.push(`${size.w} wide, ${fam} › ${id}, ${range}, ${show.toLowerCase()}: ${f}`);
            if (!(await b.count())) break;
          }
        }
        // With other measures laid over it, together on one chart and stacked in lanes.
        const chips = page.locator('[aria-label="Overlay"] > button.chip:not([disabled])');
        const laid = Math.min(2, await chips.count());
        for (let k = 0; k < laid; k++) await chips.nth(k).click();
        if (laid) {
          for (const range of ['3 mo', 'All']) {
            await page.getByRole('button', { name: range, exact: true }).first().click();
            for (const show of ['Together', 'Stacked']) {
              await page.getByRole('button', { name: show, exact: true }).first().click();
              for (const f of await largeFaults(page)) problems.push(`${size.w} wide, ${fam} › ${id} with ${laid} laid over, ${range}, ${show.toLowerCase()}: ${f}`);
            }
          }
          await page.getByRole('button', { name: 'Together', exact: true }).first().click();
          for (let k = laid - 1; k >= 0; k--) await chips.nth(k).click();
        }
        await page.locator('.lv-close').click();
        await expect(page.locator('.lv-read')).toHaveCount(0);
      }
    }
  }
  expect(opened, 'measures opened').toBeGreaterThan(60);
  // One of each kind of fault first, so a fault repeated on every measure does not hide the others.
  const kinds = new Map<string, string>();
  for (const q of problems) { const k = q.slice(q.lastIndexOf(': ') + 2).replace(/[0-9.-]+/g, '#').replace(/"[^"]*"/g, '""'); if (!kinds.has(k)) kinds.set(k, q); }
  const shown = [...kinds.values(), `${problems.length} in all`].slice(0, 40);
  expect(problems.length ? shown : [], shown.join('\n')).toEqual([]);
});

test('every page built in the Lab, at every period: nothing outside its chart or its panel, no words over words', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'checked once, at three widths');
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUp(page, 'power');
  const problems: string[] = [];
  for (const size of [{ w: 1280, h: 800 }, { w: 1150, h: 760 }, { w: 390, h: 844 }]) {
    await page.setViewportSize({ width: size.w, height: size.h });
    for (const id of LAB) {
      await go(page, `#/lab/chart/${id}`);
      // The page is given time to come (the first one opened, on a busy machine, can take a moment), then checked.
      await page.locator('main button', { hasText: 'How to read this' }).or(page.locator('main', { hasText: 'There is nothing to draw here yet' })).first().waitFor({ timeout: 10_000 }).catch(() => {});
      if (!(await page.locator('main button', { hasText: 'How to read this' }).count()) && !(await page.locator('main', { hasText: 'There is nothing to draw here yet' }).count())) problems.push(`${size.w} wide, ${id}: no "How to read this"`);
      const picker = page.locator('.lb-period .seg button');
      const periods = (await picker.count()) ? ['4 wk', '3 mo', '6 mo', '1 yr', 'All'] : [''];
      for (const p of periods) {
        if (p) { await picker.filter({ hasText: new RegExp(`^${p}$`) }).first().click(); await page.waitForTimeout(120); }
        for (const f of await pageFaults(page)) problems.push(`${size.w} wide, ${id}${p ? `, ${p}` : ''}: ${f}`);
      }
    }
  }
  expect(problems.slice(0, 40), problems.slice(0, 40).join('\n')).toEqual([]);
});

test('Have I improved?: Before, Now and Change sit in the same columns on every row, under their headings', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'checked once, at two widths');
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUp(page, 'power');
  for (const w of [1440, 1680, 1920]) {
    await page.setViewportSize({ width: w, height: 800 });
    await go(page, '#/lab/chart/compare');
    for (const p of ['3 mo', '6 mo', '1 yr']) {
      await page.locator('.lb-period .seg button').filter({ hasText: new RegExp(`^${p}$`) }).first().click();
      await expect(page.locator('button.hv-row').first()).toBeVisible();
      const cols = await page.evaluate(() => {
        const edge = (el: Element) => Math.round(el.getBoundingClientRect().right);
        const heads = Array.from(document.querySelectorAll('.hv-row.head b')).map(edge);
        const rows = Array.from(document.querySelectorAll('button.hv-row')).map((r) => ({ v: Array.from(r.querySelectorAll('.hv-v > b')).map(edge), chip: Math.round(r.querySelector('.hv-chip')!.getBoundingClientRect().left) }));
        return { heads, rows };
      });
      expect(cols.heads, `${w} wide, ${p}`).toHaveLength(3);
      const withFigures = cols.rows.filter((r) => r.v.length === 3);
      if (p === '3 mo') expect(withFigures.length, `${w} wide: rows with figures at 3 months`).toBeGreaterThan(0);
      for (const r of withFigures) for (let i = 0; i < 3; i++) expect(Math.abs(r.v[i] - cols.heads[i]), `${w} wide, ${p}: column ${i + 1} of ${JSON.stringify(cols)}`).toBeLessThanOrEqual(1);
      for (const r of cols.rows) expect(Math.abs(r.chip - cols.rows[0].chip), `${w} wide, ${p}: the labels of ${JSON.stringify(cols)}`).toBeLessThanOrEqual(1);
      // The power row's line of lengths ends at the row's right edge, under the label (approved 1 Dec 2026), and a
      // length pressed is the one the figures name.
      const under = page.locator('.hv-under .hv-mini button');
      if (await under.count()) {
        const ends = await page.evaluate(() => ({ line: Math.round(document.querySelector('.hv-under .hv-mini button:last-child')!.getBoundingClientRect().right), chip: Math.round(document.querySelector('button.hv-row:not(.head)')!.getBoundingClientRect().right) - 10 }));
        expect(Math.abs(ends.line - ends.chip), `${w} wide, ${p}: the lengths end ${JSON.stringify(ends)}`).toBeLessThanOrEqual(8);
        await under.first().click();
        await expect(under.first()).toHaveAttribute('aria-pressed', 'true');
        const first = (await under.first().innerText()).split(' ').slice(0, 2).join(' ');
        await expect(page.locator('button.hv-row').first().locator('.hv-v small')).toContainText(first.startsWith('5 s') ? '5 seconds' : first.replace('min', 'minute').replace(/ s$/, ' seconds').split(' ')[0]);
      }
    }
  }
});
