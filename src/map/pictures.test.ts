import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { askPicture, fingerprint, pictureCounts, pictureKey, pictureStore, VERSION } from './pictures';

// A page reloaded in place asks for its pictures and may be left before they arrive (24 Dec 2026).
describe('a kept picture asked for by a box that has gone', () => {
  it('is read from the device once, counted, and given from memory to the next box that asks', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:1', revokeObjectURL: () => undefined }));
    const route: Array<[number, number]> = [[-77.5, 39], [-77.4, 39.1]], key = pictureKey('r1', 'night', 'small');
    const s = await pictureStore();

    await s.pictures.put({ key, v: VERSION, fp: fingerprint(route), frame: { lng: 0, lat: 0, zoom: 1, w: 10, h: 10 }, data: new ArrayBuffer(4), type: 'image/jpeg' });
    const left = vi.fn(), next = vi.fn();
    askPicture('r1', 'night', 'small', route, () => true, left)();
    await vi.waitFor(() => expect(pictureCounts.kept).toBe(1));
    expect(left).not.toHaveBeenCalled();
    askPicture('r1', 'night', 'small', route, () => true, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(pictureCounts).toMatchObject({ kept: 1, drawn: 0 });
  });
});
