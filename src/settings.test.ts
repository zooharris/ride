import { describe, expect, it } from 'vitest';
import { FIELDS, field, fieldsIn } from './engine/fields';
import { defaults, loadSettings, saveSettings, switchProfile, withProfiles } from './settings';
import { SETUP_KEYS, readSetup, setupBody, withSetup } from './setupBackup';

describe('profiles', () => {
  it('turns a rider\'s existing pages into a profile called Road', () => {
    const s = withProfiles({ ...defaults(), profiles: [], profileId: '' });
    expect(s.profiles).toHaveLength(1);
    expect(s.profiles[0].name).toBe('Road');
    expect(s.profiles[0].pages).toBe(s.pages);
    expect(s.profileId).toBe(s.profiles[0].id);
  });
  it('keeps the profile in use in step with the pages on screen', () => {
    const a = withProfiles(defaults());
    const changed = withProfiles({ ...a, pages: a.pages.slice(0, 2) });
    expect(changed.profiles[0].pages).toHaveLength(2);
  });
  it('brings a profile\'s pages back exactly as they were left', () => {
    let s = withProfiles(defaults());
    const road = s.profileId;
    s = withProfiles({ ...s, profiles: [...s.profiles, { id: 'climb', name: 'Climbing day', pages: s.pages.slice(0, 1) }] });
    s = switchProfile(s, 'climb');
    expect(s.pages).toHaveLength(1);
    s = withProfiles({ ...s, pages: [{ ...s.pages[0], name: 'Changed' }] });
    s = switchProfile(s, road);
    expect(s.pages.length).toBeGreaterThan(1);
    s = switchProfile(s, 'climb');
    expect(s.pages[0].name).toBe('Changed');
  });
  it('ignores a profile that does not exist', () => {
    const s = withProfiles(defaults());
    expect(switchProfile(s, 'nope').profileId).toBe(s.profileId);
  });
});

describe('the field chooser\'s groups', () => {
  it('lists a lap average and a last-lap average under each of power, heart rate, speed and cadence', () => {
    for (const fam of ['Power', 'Heart rate', 'Speed', 'Cadence'] as const) {
      const shorts = fieldsIn(fam).map((f) => f.short);
      expect(shorts).toContain('Lap average');
      expect(shorts).toContain('Last lap average');
    }
  });
  it('no longer offers GPS accuracy, and every look a field offers has a name', () => {
    expect(FIELDS.some((f) => f.id === 'gpsAcc')).toBe(false);
    expect(field('heading').looks).toContain('compass');
    expect(field('clock').looks).toContain('clock');
    expect(field('grade').looks).toContain('tilt');
    expect(field('p3').looks).toContain('zonedial');
    expect(field('spd').looks).toContain('speedo');
  });
});

import { LAYOUTS, applyLayout, layoutEffect, layoutOf, TEMPLATES } from './settings';
import { looksFor } from './engine/fields';
const looks = (id: string | undefined, size: string) => looksFor(field(id), size);

describe('changing a page\'s layout', () => {
  const ring = () => ({ id: 'p', name: 'Ring', blocks: TEMPLATES.find((t) => t.name === 'Ring')!.make() });
  it('recognises the layout a page is in', () => {
    expect(layoutOf(ring())?.id).toBe('hero7');
  });
  it('moves fields across in order, drops the surplus, and brings them back on changing back', () => {
    const before = ring();
    const order = before.blocks.map((b) => b.field);
    const small = applyLayout(before, LAYOUTS.find((l) => l.id === 'hero3')!, looks);
    expect(small.blocks.map((b) => b.field)).toEqual(order.slice(0, 4));
    expect(small.spare).toHaveLength(4);
    const back = applyLayout(small, LAYOUTS.find((l) => l.id === 'hero7')!, looks);
    expect(back.blocks.map((b) => b.field)).toEqual(order);
    expect(back.spare).toBeUndefined();
  });
  it('fills places it has nothing for with fields the page does not already show', () => {
    const ten = applyLayout(ring(), LAYOUTS.find((l) => l.id === 'ten')!, looks);
    const ids = ten.blocks.map((b) => b.field);
    expect(ids).toHaveLength(10);
    expect(new Set(ids.slice(8)).size).toBe(2);
    expect(layoutEffect(ring(), LAYOUTS.find((l) => l.id === 'ten')!)).toEqual({ keeps: 8, drops: 0, adds: 2 });
  });
  it('gives up a look the new place is too small for', () => {
    const p = applyLayout(ring(), LAYOUTS.find((l) => l.id === 'eight')!, looks);
    expect(p.blocks[0].look).toBe('ring');
    const tiny = applyLayout({ ...ring(), blocks: [{ id: 'a', kind: 'field' as const, field: 'p3', look: 'ring' as const, size: 'XL' as const }] }, { id: 'x', name: 'x', places: [['field', 'S']] }, looks);
    expect(tiny.blocks[0].look).toBe('number');
  });
  it('adds the map when a layout has one, and leaves places empty for a page built from scratch', () => {
    const m = applyLayout(ring(), LAYOUTS.find((l) => l.id === 'map4')!, looks);
    expect(m.blocks[0].kind).toBe('map');
    const blank = applyLayout({ id: 'n', name: 'New', blocks: [] }, LAYOUTS.find((l) => l.id === 'six')!, looks, true);
    expect(blank.blocks.every((b) => b.field === 'none')).toBe(true);
  });
});

import { sunTimes } from './engine/sun';
describe('sunrise and sunset', () => {
  it('is within a few minutes of the almanac for Washington, DC on 2 December', () => {
    const s = sunTimes(38.9, -77.04, new Date(Date.UTC(2026, 11, 2, 17, 0)))!;
    // Almanac: sunrise about 12:08 UTC, sunset about 21:47 UTC.
    expect(Math.abs(s.rise.getTime() - Date.UTC(2026, 11, 2, 12, 8)) / 60000).toBeLessThan(6);
    expect(Math.abs(s.set.getTime() - Date.UTC(2026, 11, 2, 21, 47)) / 60000).toBeLessThan(6);
  });
});

import { OVER_PAGES_PX, ROW_GAP_PX, SMALLEST_PAGE_PX, SQUEEZE, fitsSmallest, pageMinPx, roomWith, rowMinCss, rowMinPx, rowsOf, squeezedRows, type OverPages } from './ui/layout';

describe('the ride screens fit the smallest iPhone', () => {
  it('every layout, every template and every built-in page fits without scrolling or small text', () => {
    const shapes = [
      ...LAYOUTS.map((l) => [l.name, l.places.map(([kind, size], i) => ({ id: `${i}`, kind, size }))] as const),
      ...TEMPLATES.map((t) => [t.name, t.make()] as const),
      ...defaults().pages.map((p) => [p.name, p.blocks] as const),
    ];
    for (const [name, blocks] of shapes) expect([name, pageMinPx(blocks as never) <= SMALLEST_PAGE_PX]).toEqual([name, true]);
    expect(fitsSmallest([])).toBe(true);
  });

  // Brief of 9 Dec, part 1: an alert strip on the SE and 13 mini cut off the busiest page's bottom row.
  it('every page fits with an alert strip, a car behind, or "Clear behind" and an alert, with the workout line or the turn line too', () => {
    const shapes = [
      ...LAYOUTS.map((l) => [l.name, l.places.map(([kind, size], i) => ({ id: `${i}`, kind, size }))] as const),
      ...TEMPLATES.map((t) => [t.name, t.make()] as const),
      ...defaults().pages.map((p) => [p.name, p.blocks] as const),
    ];
    // On the smallest phone the practice note shows only with nothing else over the pages (it gives way to a strip there).
    const strips: OverPages[][] = [[], ['alert'], ['carBehind'], ['clearBehind', 'alert'], ['practiceNote']];
    const steady: OverPages[][] = [[], ['workoutLine'], ['turnLine']];
    // The floor itself leaves room for a caption and a number of the least size, with the squeezed padding.
    expect(SQUEEZE.rowFloorPx).toBeGreaterThanOrEqual(SQUEEZE.paddingPx + SQUEEZE.captionPx + SQUEEZE.numberFloorPx);
    for (const [name, blocks] of shapes) {
      const rows = rowsOf(blocks as never);
      for (const over of strips.flatMap((a) => steady.map((b) => [...b, ...a]))) {
        const room = roomWith(over);
        const least = squeezedRows(blocks as never, room);
        const used = least.reduce((n, h) => n + h, 0) + ROW_GAP_PX * Math.max(0, rows.length - 1);
        // Nothing is pushed off the screen: the rows' least heights and their gaps fit the room left.
        expect([name, over.join('+'), used <= room + 0.01]).toEqual([name, over.join('+'), true]);
        // And every row of fields keeps a caption and a readable number.
        rows.forEach((r, i) => { if (r.some((b) => b.kind === 'field')) expect([name, over.join('+'), i, least[i] >= SQUEEZE.rowFloorPx]).toEqual([name, over.join('+'), i, true]); });
        // The hero row stays the tallest row of fields, so the main number stays the largest.
        const hero = rows.findIndex((r) => r.some((b) => b.kind === 'field' && (b.size === 'XL' || b.size === 'FULL')));
        if (hero >= 0) rows.forEach((r, i) => { if (r.some((b) => b.kind === 'field')) expect([name, over.join('+'), i, least[hero] >= least[i] - 0.01]).toEqual([name, over.join('+'), i, true]); });
      }
      // With nothing over the pages, no row gives up any height.
      expect(squeezedRows(blocks as never, SMALLEST_PAGE_PX)).toEqual(rows.map((r) => rowMinPx(r)));
    }
    // The alert strip and the car's band are counted at their measured heights.
    expect(roomWith(['alert'])).toBe(SMALLEST_PAGE_PX - OVER_PAGES_PX.alert - ROW_GAP_PX);
  });

  it('the CSS that sets a row\'s least height is the same rule as the fit check', () => {
    // CSS's min(), max() and calc(), for the forms rowMinCss writes, with 100cqh standing for the page's height.
    const evalCss = (css: string, page: number): number => {
      const e = css.replace(/100cqh/g, `${page}`).replace(/px/g, '').replace(/calc\(/g, '(').replace(/min\(/g, 'Math.min(').replace(/max\(/g, 'Math.max(');
      expect(e).toMatch(/^[\d.\s()+\-*,Mathminax]+$/);
      return Function(`return ${e}`)() as number;
    };
    for (const t of TEMPLATES) {
      const page = t.make(), rows = rowsOf(page);
      for (const over of [[], ['alert'], ['clearBehind', 'alert'], ['turnLine', 'clearBehind', 'alert']] as OverPages[][]) {
        const room = roomWith(over), least = squeezedRows(page, room);
        rows.forEach((row, i) => expect([t.name, i, evalCss(rowMinCss(row, page), room)]).toEqual([t.name, i, expect.closeTo(least[i], 2)]));
      }
    }
  });
});

describe('the 3D map setting (brief 1.7)', () => {
  const store = new Map<string, string>();
  const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
  const g = globalThis as unknown as { localStorage?: unknown };

  it('is off for a new rider', () => {
    expect(defaults().map3d).toBeFalsy();
    const was = g.localStorage; g.localStorage = ls; store.clear();
    try { expect(loadSettings().map3d).toBeFalsy(); } finally { g.localStorage = was; }
  });

  it('reads as off from a setup saved before it existed, and is kept once turned on', () => {
    const was = g.localStorage; g.localStorage = ls; store.clear();
    try {
      const old = { ...defaults() } as Record<string, unknown>; delete old.map3d;
      store.set('antogoRideSettings', JSON.stringify(old));
      expect(loadSettings().map3d).toBeFalsy();
      saveSettings({ ...loadSettings(), map3d: true });
      expect(loadSettings().map3d).toBe(true);
    } finally { g.localStorage = was; }
  });

  it('travels with the setup backup, and an older backup without it leaves it off', () => {
    expect(SETUP_KEYS).toContain('map3d');
    const f = readSetup(setupBody('a', 'Phone', { ...defaults(), map3d: true }))!;
    expect(withSetup(f).map3d).toBe(true);
    const older = readSetup(setupBody('a', 'Phone', defaults()))!;
    expect({ ...defaults(), ...withSetup(older) }.map3d).toBeFalsy();
  });
});
