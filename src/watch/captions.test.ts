/**
 * Every watch caption fits without dots on the smallest watch (11 Dec). Measured with the watch's own font (Barlow Semi
 * Condensed SemiBold, 19 board units with 1.5 of letter spacing, upper case), in the watch's board units, which scale
 * with the screen, so the same holds on every watch size.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { WATCH_FIELDS } from './pages';
import { fullCaption, shortCaption } from './captions';
import { loadSettings } from '../settings';

const font = opentype.loadSync(new URL('../../ios/App/Watch/Fonts/BarlowSemiCondensed-SemiBold.ttf', import.meta.url).pathname);
const width = (t: string) => font.getAdvanceWidth(t.toUpperCase(), 19) + 1.5 * (t.length - 1);
/** The narrowest place a caption goes: a cell of the four-field page (RidePages.swift, GridPage), less its margins. */
const BOARD = 396, SIDE = 30 + 10, GAP = 10, CELL_MARGIN = 14;
const NARROWEST = (BOARD - 2 * SIDE - GAP) / 2 - CELL_MARGIN;

describe('the watch captions', () => {
  for (const units of ['imperial', 'metric'] as const) {
    const s = { ...loadSettings(), units };
    it(`every field's short caption fits the narrowest place (${units})`, () => {
      const over = WATCH_FIELDS.map((f) => [f.id, shortCaption(f), Math.round(width(shortCaption(f)))] as const).filter(([, , w]) => w > NARROWEST);
      expect(over).toEqual([]);
    });
    it(`the full caption is used where it fits, the short one where it does not (${units})`, () => {
      const np = WATCH_FIELDS.find((f) => f.id === 'np')!;
      expect(width(fullCaption(np, s))).toBeGreaterThan(NARROWEST);
      expect(shortCaption(np)).toBe('Wtd power');
      const hr = WATCH_FIELDS.find((f) => f.id === 'hr')!;
      expect(shortCaption(hr)).toBe('HR');
    });
  }
  it('the watch never cuts a caption with dots: it picks the form that fits', () => {
    const rp = readFileSync(new URL('../../ios/App/Watch/RidePages.swift', import.meta.url), 'utf8');
    const cell = rp.slice(rp.indexOf('struct Cell: View'), rp.indexOf('// MARK: - Board 10'));
    expect(cell).toMatch(/ViewThatFits\(in: \.horizontal\)/);
    expect(cell).toMatch(/r\.short/);
    expect(readFileSync(new URL('../../ios/App/Watch/Style.swift', import.meta.url), 'utf8')).toMatch(/struct Caption[\s\S]*?\.minimumScaleFactor\(0\.7\)/);
  });
});
