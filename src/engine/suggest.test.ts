import { describe, expect, it } from 'vitest';
import type { RideRecord } from './recorder';
import { suggestToday, type SuggestInput } from './suggest';

const day = '2026-12-04';
const at = (d: string, h = 9) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const ride = (d: string, min: number, intensity = 0.7, load = 60): RideRecord => ({ id: d, start: at(d), laps: [], samples: { t: [], lat: [], lon: [], alt: [], dist: [], spd: [], pw: [], hr: [], cad: [], mov: [] } as unknown as RideRecord['samples'],
  summary: { secs: min * 60, movSecs: min * 60, dist: min * 500, asc: 0, desc: 0, intensity, load, ftp: 250 } });
const base: SuggestInput = { day, rides: [], near: [], dayReads: [], onPhone: [], ftp: 250, hasFolder: true };

describe("today's suggestion", () => {
  it('with nothing to go on, an hour of endurance, said so', () => {
    const [c] = suggestToday(base);
    expect(c.who).toBe('cockpit'); expect(c.reason).toMatch(/little to go on/); expect(c.workout && Math.round(c.workout.blocks.length)).toBeTruthy();
  });
  it('a hard session tomorrow: easy and short today', () => {
    const [c] = suggestToday({ ...base, rides: [ride('2026-12-02', 90)], near: [{ date: '2026-12-05', family: 'threshold', minutes: 65, status: 'planned' }] });
    expect(c.title).toBe('Endurance ride'); expect(c.reason).toMatch(/tomorrow/);
  });
  it('hard yesterday: rest in words first, a recovery spin beside it', () => {
    const cards = suggestToday({ ...base, rides: [ride('2026-12-03', 75, 0.9, 95), ride('2026-11-30', 60)] });
    expect(cards[0].words).toBe(true); expect(cards[1].title).toBe('Recovery spin');
  });
  it('three days running: rest', () => {
    const cards = suggestToday({ ...base, rides: ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => ride(d, 60)) });
    expect(cards[0].reason).toMatch(/3 days running/);
  });
  it('no ride for three days: endurance at the usual length', () => {
    const [c] = suggestToday({ ...base, rides: [ride('2026-11-28', 100), ride('2026-11-26', 100)] });
    expect(c.reason).toMatch(/No ride in 3 days/); expect(c.workout!.name).toBe('Endurance ride');
  });
  it('an easy day behind, nothing hard tomorrow, last hard long ago: the kind of quality work the calendar shows', () => {
    const [c] = suggestToday({ ...base, rides: [ride('2026-12-03', 60, 0.6, 40), ride('2026-11-29', 80, 0.9, 95)], near: [{ date: '2026-11-29', family: 'threshold', minutes: 70, status: 'completed' }] });
    expect(c.workout!.family).toBe('threshold');
  });
  it("Antogo's read of today comes first", () => {
    const [c] = suggestToday({ ...base, dayReads: [{ date: day, at: '2026-12-04T06:00:00Z', session: { type: 'sweetspot', minutes: 75, reason: 'Fresh today.' } }] });
    expect(c.who).toBe('antogo'); expect(c.workout!.family).toBe('sweetspot'); expect(c.reason).toBe('Fresh today.');
  });
  it('a read of an unknown kind is passed over safely', () => {
    const [c] = suggestToday({ ...base, dayReads: [{ date: day, at: 'x', session: { type: 'mystery', minutes: 75 } }] });
    expect(c.who).toBe('cockpit');
  });
  it('by heart rate when there is no FTP', () => {
    expect(suggestToday({ ...base, ftp: 0 })[0].basis).toBe('hr');
  });
});
