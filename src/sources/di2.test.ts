import { describe, expect, it } from 'vitest';
import { Di2Decoder } from './di2';

const b = (...x: number[]) => new Uint8Array(x);

describe('Di2 buttons', () => {
  it('ignores the first report, then reads each new press once', () => {
    const d = new Di2Decoder();
    expect(d.packet(b(7, 0x13, 0x10, 0xf0, 0xf0))).toEqual([]); // the last press from before connecting
    expect(d.packet(b(8, 0x14, 0x10, 0xf0, 0xf0))).toEqual([{ ch: 1, press: 'short' }]);
    expect(d.packet(b(8, 0x14, 0x10, 0xf0, 0xf0))).toEqual([]); // the same report again
    expect(d.packet(b(9, 0x14, 0x21, 0xf0, 0xf0))).toEqual([{ ch: 2, press: 'long' }]);
    expect(d.packet(b(10, 0x45, 0x21, 0xf0, 0xf0))).toEqual([{ ch: 1, press: 'double' }]);
  });
  it('passes over channels with no button, and short reports', () => {
    const d = new Di2Decoder();
    d.packet(b(1, 0xf0, 0xf0, 0xf0, 0xf0));
    expect(d.packet(b(2, 0xf0, 0xf0, 0xf0, 0xf0))).toEqual([]);
    expect(d.packet(b(3, 0xf0))).toEqual([]);
  });
});
