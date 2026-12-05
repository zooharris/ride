import { describe, expect, it } from 'vitest';
import { autoLookFor } from './autoLook';

describe('the Auto look', () => {
  it('is Daylight between sunrise and sunset where the rider is', () => {
    // Purcellville, Virginia, 4 Dec: sunrise about 7:15, sunset about 4:47 in the afternoon (local).
    expect(autoLookFor(new Date('2026-12-04T17:00:00Z'), 39.14, -77.71)).toBe('day'); // noon local
    expect(autoLookFor(new Date('2026-12-04T22:30:00Z'), 39.14, -77.71)).toBe('night'); // 5:30 pm local
    expect(autoLookFor(new Date('2026-12-04T11:30:00Z'), 39.14, -77.71)).toBe('night'); // 6:30 am local
  });
  it('falls back to the clock with no position', () => {
    expect(autoLookFor(new Date(2026, 11, 4, 12))).toBe('day');
    expect(autoLookFor(new Date(2026, 11, 4, 20))).toBe('night');
  });
});
