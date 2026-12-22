import { expect, test } from '@playwright/test';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { go, looksRight, setUp } from './rider';

/** Help's lessons (Build 1, Stage 5a): the way in from Help and from Settings, each lesson with its diagrams, and the ways on. */
test('Understand your numbers: from Help and Settings to each lesson, and on to the glossary', async ({ page }, info) => {
  const s = await setUp(page, 'power');
  await go(page, '#/settings');
  await page.locator('#metrics').getByRole('link', { name: 'Learn more' }).click();
  await expect(page.getByRole('heading', { level: 1, name: LESSONS[0].title })).toBeVisible();

  await go(page, '#/help');
  await page.getByRole('link', { name: /^Understand your numbers/ }).click();
  await expect(page.locator('.h-cards .h-card')).toHaveCount(LESSONS.length);
  for (const l of LESSONS) {
    await go(page, `#/help/${l.id}`);
    await expect(page.getByRole('heading', { level: 1, name: l.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What to do with this' })).toBeVisible();
    await looksRight(s, info, l.id);
    // Every word of a diagram is inside it, no two of its labels lie over one another, and none is too small to read.
    const faults = await page.evaluate(() => Array.from(document.querySelectorAll('.h-dia svg')).flatMap((svg) => {
      const box = svg.getBoundingClientRect(), out: string[] = [];
      const lines = Array.from(svg.querySelectorAll('text')).flatMap((t) => (t.querySelector('tspan') ? Array.from(t.querySelectorAll('tspan')) : [t])).map((e) => {
        const n = e as SVGTextContentElement, r = n.getBoundingClientRect();
        // A line's own ink: its box leaves room above and below that no letter fills.
        return { words: (n.textContent ?? '').trim(), left: r.left, right: r.right, top: r.top + r.height * 0.2, bottom: r.bottom - r.height * 0.2, size: parseFloat(getComputedStyle(n).fontSize) };
      });
      if (!lines.length) out.push('a diagram with no words');
      for (const [i, a] of lines.entries()) {
        if (a.left < box.left - 1 || a.right > box.right + 1 || a.top < box.top - 1 || a.bottom > box.bottom + 1) out.push(`outside: ${a.words}`);
        if (a.size < 12) out.push(`small: ${a.words}`);
        for (const b of lines.slice(i + 1)) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(`over one another: ${a.words} / ${b.words}`);
      }
      return out;
    }));
    expect(faults, l.id).toEqual([]);
  }
  await go(page, '#/help/stc');
  await page.locator('.h-terms').getByRole('link', { name: 'STC demand' }).click();
  await expect(page.locator('.h-detail[open]').getByText('STC demand', { exact: true })).toBeVisible();
  await go(page, '#/settings?open=thresholds');
  await page.getByRole('button', { name: 'What is STC?' }).click();
  await page.locator('.th-pop').getByRole('link', { name: 'Learn more' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^STC: the work/ })).toBeVisible();
});
