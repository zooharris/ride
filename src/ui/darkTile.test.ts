import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ZONE_COLOURS, zoneInk } from '../engine/zones';
import { BAND_COLOURS, bandInk } from '../engine/climb';

// While a car is behind, every field is dark, whatever look the rider has chosen, so it takes its colors from one set made
// for a dark tile (styles.css, "The dark-tile colors"). This keeps that set whole, without a browser; the real screens
// are measured by scripts/readable.mjs (npm run readable).
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const names = (body: string) => Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), vars: names(`${m[2]};`) }));
const dark = blocks.find((b) => b.sel.includes('.ride.car .tile') && b.vars['--ink'])!.vars;
const day = Object.assign({}, ...blocks.filter((b) => b.sel === "[data-theme='day']").map((b) => b.vars)) as Record<string, string>;

/** What the set leaves alone, and why: the page itself, not a field, or not a color of anything drawn in one. */
const NOT_IN_A_FIELD = ['--lk-page', '--lk-sh', '--lk-dot', '--lk-dot-on', '--lk-rec', '--map-filter', '--shade', '--as-amber', '--as-amber-bg', '--as-red', '--as-red-bg', '--as-ink'];
/** The palest a field's dark ground gets, at the top of the page under the band (read off the pictures, and a little over). */
const GROUND = '#4a130e';
const lum = (hex: string) => { const f = (i: number) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe('the colors of a field while a car is behind', () => {
  it('has every color name the Day look gives a field', () => {
    expect(Object.keys(day).filter((k) => !(k in dark) && !NOT_IN_A_FIELD.includes(k))).toEqual([]);
  });
  it('reads at 4.5 to 1 on the dark tile, for words and for the colors that mean something', () => {
    // Grounds, inks for a filled patch, edges and the unfilled part of a scale are not read on the tile itself.
    const read = Object.entries(dark).filter(([k, v]) => /^#/.test(v) && !/-ink$|^--(bg|panel|panel2|line|wx-edge|cb-ridden)$/.test(k));
    expect(read.length).toBeGreaterThan(30);
    expect(read.filter(([, v]) => contrast(v, GROUND) < 4.5).map(([k, v]) => `${k} ${v} ${contrast(v, GROUND).toFixed(2)}`)).toEqual([]);
  });
  it('gives every zone and every steepness of a climb a color, and keeps the look’s own when no car is behind', () => {
    zoneInk('day').forEach((c, i) => { expect(c).toBe(`var(--zc${i + 1}, ${ZONE_COLOURS.light[i]})`); expect(dark[`--zc${i + 1}`]).toMatch(/^#/); });
    const b = bandInk('day');
    b.bands.forEach((c, i) => { expect(c).toBe(`var(--cb${i}, ${BAND_COLOURS.day.bands[i]})`); expect(dark[`--cb${i}`]).toMatch(/^#/); });
    expect([dark['--cb-ridden'], dark['--cb-down']].every((x) => /^#/.test(x))).toBe(true);
    expect(blocks.filter((x) => Object.keys(x.vars).some((k) => /^--(zc|cb)/.test(k))).length).toBe(1);
  });
});
