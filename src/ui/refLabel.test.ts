import { afterEach, describe, expect, it, vi } from 'vitest';

/** "goal needs 62" on a plan's fitness projection sat on the lines (23 Dec 2026). The chart is drawn here as the page draws it, and what it drew is measured. */
let width = 340;
vi.mock('preact/hooks', async (real) => ({ ...(await real<object>()), useState: (v: unknown) => [v, () => undefined], useRef: (v: unknown) => ({ current: v }) }));
vi.mock('./useWidth', () => ({ useWidth: () => [{ current: null }, width] }));
const { LineChart, formBands } = await import('./LineChart');
const { clearSpot, crosses, wordsBox } = await import('./refLabel');
afterEach(() => { width = 340; });

type Node = { type: unknown; props: Record<string, any> };
function all(n: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(n)) n.forEach((x) => all(x, out));
  else if (n && typeof n === 'object' && 'props' in n) { out.push(n as Node); all((n as Node).props.children, out); }
  return out;
}
const words = (n: unknown): string => (Array.isArray(n) ? n.map(words).join('') : n && typeof n === 'object' && 'props' in n ? words((n as Node).props.children) : n == null || typeof n === 'boolean' ? '' : String(n));

/** A plan's projection: three weeks building and one easy, then a taper. */
function projection(days: number, start: number, rise: number) {
  let ctl = start, atl = start;
  const f: Array<{ ctl: number; atl: number; tsb: number }> = [];
  for (let d = 0; d < days; d++) {
    const week = Math.floor(d / 7), easy = week % 4 === 3 || d > days - 10;
    const load = [0, 1.3, 0.7, 1.4, 0.4, 1.9, 1.3][d % 7] * (start + rise * (d / days) * 1.6 + 8) * (easy ? 0.55 : 1);
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
    f.push({ ctl, atl, tsb: ctl - atl });
  }
  return f;
}
function draw(days: number, start: number, rise: number, required: number) {
  const f = projection(days, start, rise);
  return all(LineChart({
    series: [
      { name: 'fitness', color: 'a', values: f.map((x) => Math.round(x.ctl)) },
      { name: 'fatigue', color: 'b', values: f.map((x) => Math.round(x.atl)) },
      { name: 'form', color: 'c', values: f.map((x) => Math.round(x.tsb)) },
    ],
    xLabels: f.map((_, i) => String(i)), xTick: () => null, yTitle: 'load points',
    refLines: [{ value: required, label: `goal needs ${required}`, clear: true }],
    markers: [{ index: days - 10, label: 'taper starts' }], bands: formBands(),
  }));
}

describe('what a plan\'s fitness line is called on the chart', () => {
  // iPhone, iPad and Mac widths of the chart.
  const plans = [300, 326, 358, 520, 700, 780, 900, 1100].flatMap((w) => [28, 56, 84, 140].flatMap((days) => [[25, 15], [45, 25], [70, 20]].flatMap(([start, rise]) => [-15, 0, 6, 12, 25].map((off) => ({ w, days, start, rise, required: start + off })))));
  it('is on no line and no other label, at an iPhone\'s, an iPad\'s and a Mac\'s width, or else is said under the chart', () => {
    let onWide = 0, wide = 0;
    for (const p of plans) {
      width = p.w;
      const nodes = draw(p.days, p.start, p.rise, p.required), name = `goal needs ${p.required}`;
      const texts = nodes.filter((n) => n.type === 'text');
      const mine = texts.filter((n) => words(n) === name);
      const legend = nodes.filter((n) => n.type === 'span' && words(n) === name);
      expect(mine.length + legend.length, JSON.stringify(p)).toBe(1);
      if (p.w >= 700) wide++;
      if (!mine.length) continue;
      if (p.w >= 700) onWide++;
      const box = wordsBox(name, mine[0].props.x, mine[0].props.y, 'end');
      expect(box.left).toBeGreaterThan(24); expect(box.right).toBeLessThanOrEqual(p.w); expect(box.top).toBeGreaterThanOrEqual(0);
      const paths = nodes.filter((n) => n.type === 'path');
      expect(paths).toHaveLength(3);
      for (const path of paths) {
        const pts = [...String(path.props.d).matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
        let hit = '';
        for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 20; k++) {
          const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * (k / 20), y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (k / 20);
          if (x > box.left && x < box.right && y > box.top && y < box.bottom) hit = `${JSON.stringify(p)} line at ${x},${y}`;
        }
        expect(hit).toBe('');
      }
      for (const t of texts) {
        if (t === mine[0] || t.props.transform) continue;
        const b = wordsBox(words(t), t.props.x, t.props.y, t.props['text-anchor'] === 'end' ? 'end' : 'start');
        expect(b.left < box.right && box.left < b.right && b.top < box.bottom && box.top < b.bottom, `${JSON.stringify(p)} on "${words(t)}"`).toBe(false);
      }
    }
    // On an iPad and a Mac, under the chart is the exception. On an iPhone the lines of a rising plan often fill the space.
    expect(onWide / wide).toBeGreaterThan(0.95);
  });
  it('stays where it was on every other chart', () => {
    const nodes = all(LineChart({ series: [{ name: 'a', color: 'a', values: [200, 250, 240] }], xLabels: ['1', '2', '3'], yTitle: 'W', refLines: [{ value: 100, label: 'FTP 100' }] }));
    const line = nodes.find((n) => n.type === 'line' && n.props['stroke-dasharray'] === '4 4')!, t = nodes.find((n) => words(n) === 'FTP 100' && n.type === 'text')!;
    expect([t.props.x, t.props.y]).toEqual([340 - 10 - 2, line.props.y1 - 3]);
  });
  it('finds no place where there is none', () => {
    expect(clearSpot('goal', 50, { left: 0, right: 100, top: 0, bottom: 100 }, [], [{ left: 0, right: 100, top: 0, bottom: 100 }])).toBeUndefined();
    expect(crosses([0, 0, 10, 10], { left: 4, right: 6, top: 4, bottom: 6 })).toBe(true);
    expect(crosses([0, 0, 10, 0], { left: 4, right: 6, top: 4, bottom: 6 })).toBe(false);
  });
});

describe('a threshold\'s name on an activity\'s chart (24 Dec 2026)', () => {
  it('stands clear of the ride\'s line on an iPhone, and of the other names', async () => {
    const { clearSpots } = await import('./refLabel');
    const W = 330, plot = { left: 34, right: W - 6, top: 0, bottom: 62 };
    // An hour of intervals: up through the threshold and down again, ending hard.
    const pts = Array.from({ length: 241 }, (_, i): [number, number] => [34 + (i / 240) * (W - 40), Math.floor(i / 60) % 2 ? 14 + (i % 3) : 42 + (i % 4)]);
    const segs = pts.slice(1).map((p, i): [number, number, number, number] => [...pts[i], ...p]);
    const refs = [{ label: 'FTP 255', y: 22 }, { label: 'VT1 190', y: 33 }], at = clearSpots(refs, plot, segs);
    const boxes = at.map((a, i) => { expect(a, refs[i].label).toBeDefined(); return wordsBox(refs[i].label, a!.x, a!.y, 'end'); });
    for (const b of boxes) expect(segs.some((s) => crosses(s, b))).toBe(false);
    expect(boxes[0].left >= boxes[1].right || boxes[1].left >= boxes[0].right || boxes[0].bottom <= boxes[1].top || boxes[1].bottom <= boxes[0].top).toBe(true);
  });
  it('a chart with no clear place says so, and the chart keeps the side the ride\'s end leaves free', async () => {
    const { clearSpots } = await import('./refLabel');
    const segs = Array.from({ length: 300 }, (_, i): [number, number, number, number] => [34 + i, i % 2 ? 2 : 60, 35 + i, i % 2 ? 60 : 2]);
    expect(clearSpots([{ label: 'FTP 255', y: 30 }], { left: 34, right: 324, top: 0, bottom: 62 }, segs)).toEqual([undefined]);
  });
});
