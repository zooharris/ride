import { describe, expect, it } from 'vitest';
import { Sources, devicesUsed } from './sources';

const order = ['strap', 'watch'];
describe('one source per measure', () => {
  it('never mixes two devices sending the same measure', () => {
    const s = new Sources(5000);
    let fromWatch = 0;
    for (let t = 0; t < 20000; t += 500) { s.offer('strap', 'hr', t, undefined, order); if (s.offer('watch', 'hr', t + 100, undefined, order)) fromWatch++; }
    expect(fromWatch).toBe(0);
    expect(s.now('hr', 20000)).toBe('strap');
  });
  it('takes the rider’s choice over the first added', () => {
    const s = new Sources(5000);
    s.offer('strap', 'hr', 0, 'watch', order);
    expect(s.offer('watch', 'hr', 100, 'watch', order)).toBe(true);
    expect(s.offer('strap', 'hr', 600, 'watch', order)).toBe(false);
  });
  it('falls back when the one in use goes silent, and returns to the chosen one', () => {
    const s = new Sources(5000);
    for (let t = 0; t <= 10000; t += 1000) { s.offer('strap', 'hr', t, undefined, order); s.offer('watch', 'hr', t + 1, undefined, order); }
    // The strap goes quiet at 10 s; the watch carries on.
    let took = false;
    for (let t = 11001; t <= 20001; t += 1000) took = s.offer('watch', 'hr', t, undefined, order);
    expect(took).toBe(true);
    expect(s.changes.at(-1)).toMatchObject({ m: 'hr', from: 'strap', to: 'watch', back: false });
    // The strap returns: as the first added it is the one to use again when it is the rider's choice.
    expect(s.offer('strap', 'hr', 21000, 'strap', order)).toBe(true);
    expect(s.changes.at(-1)).toMatchObject({ from: 'watch', to: 'strap', back: true });
    expect(s.offer('watch', 'hr', 21001, 'strap', order)).toBe(false);
  });
  it('reports a device lost outright, and the one that takes over', () => {
    const s = new Sources(5000);
    s.offer('strap', 'hr', 0, 'strap', order); s.offer('watch', 'hr', 1, 'strap', order);
    s.lost('strap');
    expect(s.offer('watch', 'hr', 1000, 'strap', order)).toBe(true);
    expect(s.changes.at(-1)).toMatchObject({ from: 'strap', to: 'watch', back: false });
  });
  it('keeps each measure separate: cadence from one device, power from another', () => {
    const s = new Sources(5000), o = ['crank', 'pedals'];
    expect(s.offer('pedals', 'power', 0, undefined, o)).toBe(true);
    expect(s.offer('crank', 'cadence', 0, undefined, o)).toBe(true);
    expect(s.offer('pedals', 'cadence', 1, undefined, o)).toBe(false);
    expect(s.offer('pedals', 'cadence', 2, 'pedals', o)).toBe(true);
  });
  it('lists the devices a ride used, with when a source changed', () => {
    const s = new Sources(5000), start = 0;
    for (let t = 0; t <= 41000; t += 1000) { s.offer('strap', 'hr', t, undefined, order); s.offer('pm', 'power', t, undefined, ['pm']); s.offer('pm', 'cadence', t, undefined, ['pm']); }
    for (let t = 47000; t <= 90000; t += 1000) { s.offer('watch', 'hr', t, undefined, order); s.offer('pm', 'power', t, undefined, ['pm']); }
    const names: Record<string, string> = { strap: 'Polar H10', watch: 'Forerunner 965', pm: 'Assioma Duo', radar: 'RearVue 820' };
    const clock = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
    const list = devicesUsed(s.used(), start, (id) => names[id], [{ id: 'radar', what: 'radar, tail light' }], clock);
    expect(list).toEqual([
      { name: 'Polar H10', what: 'heart rate · to 0:41' },
      { name: 'Assioma Duo', what: 'power, cadence' },
      { name: 'Forerunner 965', what: 'heart rate · from 0:47' },
      { name: 'RearVue 820', what: 'radar, tail light' },
    ]);
  });
});
