import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { mapStyle } from './style';

describe("Antogo's map style", () => {
  it('is a valid map style in every theme', () => {
    for (const theme of ['night', 'day', 'black', 'red'] as const) expect(validateStyleMin(mapStyle(theme)).map((e) => e.message)).toEqual([]);
  });
});
