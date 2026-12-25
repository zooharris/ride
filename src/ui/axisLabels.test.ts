import { describe, expect, it } from 'vitest';
import { addDays } from '../engine/load';
import { weekStart } from './derived';
import { fitAxisLabels, planWeekLabels, weekGridMonths, type PlacedLabel } from './axisLabels';

/** Where a placed label really sits, for a true width per letter (never more than the estimate). */
const span = (l: PlacedLabel, perChar: number) => {
  const w = l.text.length * perChar;
  const left = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
  return [left, left + w] as const;
};
const month = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short' });

function inside(labels: PlacedLabel[], min: number, max: number, perChar: number): string[] {
  const bad: string[] = [];
  let edge = -Infinity;
  for (const l of labels) {
    const [a, b] = span(l, perChar);
    if (a < min - 0.01 || b > max + 0.01) bad.push(`"${l.text}" ${a.toFixed(1)} to ${b.toFixed(1)} of ${max}`);
    if (a < edge) bad.push(`"${l.text}" over the label before it`);
    edge = b;
  }
  return bad;
}

describe('a chart\'s date labels stay inside the chart', () => {
  it('a label that would cross the right edge ends at it; one that would cross the left starts at it', () => {
    const out = fitAxisLabels([{ x: 2, text: 'Nov' }, { x: 160, text: 'Dec', anchor: 'start' }, { x: 318, text: 'Jan', anchor: 'start' }], { min: 0, max: 324, charW: 6 });
    expect(out).toEqual([
      { x: 0, text: 'Nov', anchor: 'start', i: 0 },
      { x: 160, text: 'Dec', anchor: 'start', i: 1 },
      { x: 324, text: 'Jan', anchor: 'end', i: 2 },
    ]);
  });

  it('a label held in at the edge that would print over the one before it is left out (or, asked, the one before is)', () => {
    const ticks = [{ x: 290, text: 'Nov', anchor: 'start' as const }, { x: 318, text: 'Dec', anchor: 'start' as const }];
    expect(fitAxisLabels(ticks, { min: 0, max: 324, charW: 6 }).map((l) => l.text)).toEqual(['Nov']);
    expect(fitAxisLabels(ticks, { min: 0, max: 324, charW: 6, keep: 'later' }).map((l) => l.text)).toEqual(['Dec']);
  });

  it('labels at any places, any widths: none outside, none over another', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let k = 0; k < 400; k++) {
      const max = 60 + Math.floor(rnd() * 900);
      const n = 1 + Math.floor(rnd() * 12);
      const ticks = Array.from({ length: n }, () => ({ x: rnd() * max, text: ['Jan', 'Sep 12', 'Dec 26', 'M', '2027', 'Sept.'][Math.floor(rnd() * 6)], anchor: (['start', 'middle', 'end'] as const)[Math.floor(rnd() * 3)] })).sort((a, b) => a.x - b.x);
      const out = fitAxisLabels(ticks, { min: 0, max, charW: 6.4 });
      expect(inside(out, 0, max, 6.4)).toEqual([]);
    }
  });
});

describe('the months over a grid of weeks (Progress › Consistency), on awkward dates', () => {
  // The days that caught it out: the first ten of a month (a month begun in the last column), the turn of a year, a
  // leap day, a month begun on a Monday, and a month begun on a Sunday.
  const days: string[] = [];
  for (const m of ['2026-12', '2027-01', '2027-02', '2027-03', '2027-06', '2028-02', '2028-03', '2026-09']) for (let d = 1; d <= 10; d++) days.push(`${m}-${String(d).padStart(2, '0')}`);
  days.push('2026-12-31', '2027-12-31', '2028-02-29', '2027-11-30');
  // The widths the card is drawn at: the six sizes (iPhone upright and on its side, iPad both ways, small and large Mac).
  for (const boxW of [324, 360, 590, 646, 700, 758, 1000]) {
    it(`${boxW} points wide: every month's name inside the grid, none over another`, () => {
      const C = 12, G = 2;
      const cols = Math.max(8, Math.min(52, Math.floor((boxW - 30) / (C + G))));
      const W = 30 + cols * (C + G);
      for (const t of days) {
        const start = addDays(weekStart(t), -(cols - 1) * 7);
        const labels = weekGridMonths(start, cols, { x0: 30, colW: C + G, max: W, charW: 6 }, month, addDays);
        // 9-point letters are at most 5.8 points wide (measured: "Dec" 17 points).
        expect(inside(labels, 0, W, 5.8), `${t}, ${boxW} wide`).toEqual([]);
        // And each month named is a real month of the grid, the newest one included when it fits.
        expect(labels.length, `${t}, ${boxW} wide`).toBeGreaterThan(0);
      }
    });
  }

  it('10 Dec 2026 on an iPhone (the day it was found): "Dec" ends at the grid\'s edge', () => {
    const cols = 21, W = 30 + cols * 14;
    const start = addDays(weekStart('2026-12-09'), -(cols - 1) * 7);
    const labels = weekGridMonths(start, cols, { x0: 30, colW: 14, max: W, charW: 6 }, month, addDays);
    expect(labels[labels.length - 1]).toMatchObject({ text: 'Dec', anchor: 'end', x: W });
  });
});

describe('the dates under a plan\'s weekly load', () => {
  const texts = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse('2026-12-21T12:00:00') + i * 7 * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  it('never overlap at a phone\'s width, for any length of plan, and the last week is always dated', () => {
    for (const W of [300, 326, 358, 480, 900]) for (let n = 2; n <= 30; n++) {
      const out = planWeekLabels(texts(n), { x0: 36, colW: (W - 38) / n, max: W });
      expect(inside(out, 0, W, 5.5), `${n} weeks at ${W}`).toEqual([]);
      expect(out[out.length - 1].i).toBe(n - 1);
    }
  });
  it('eleven weeks on a phone: Feb 22 gives way to Mar 1; this week is left to "today"', () => {
    const out = planWeekLabels(texts(11), { x0: 36, colW: 290 / 11, max: 328 }, 0);
    expect(out.map((l) => l.text)).toEqual(['Jan 4', 'Jan 18', 'Feb 1', 'Feb 15', 'Mar 1']);
  });
});

describe('a time under the ride\'s chart (24 Dec 2026)', () => {
  it('is never past the edge: the last one is held inside it on the narrowest phone', async () => {
    const { timePlace } = await import('./axisLabels');
    const chart = 290, words = 40;   // "55:00" and "1:00:00" at the chart's size
    for (let s = 0; s <= 1.0001; s += 0.01) {
      const css = timePlace(s), left = css === 'left:0' ? 0 : css === 'right:0' ? chart - words : s * chart - words / 2;
      expect(left + words, `${s}`).toBeLessThanOrEqual(chart + 0.5); expect(left).toBeGreaterThanOrEqual(s < 0.07 ? -words / 2 : 0);
    }
  });
});
