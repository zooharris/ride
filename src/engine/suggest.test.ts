import { describe, expect, it } from 'vitest';
import type { RideRecord } from './recorder';
import { suggestToday, type SuggestInput } from './suggest';

const day = '2026-12-04';
const at = (d: string, h = 9) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const ride = (d: string, min: number, intensity = 0.7, load = 60): RideRecord => ({ id: d, start: at(d), laps: [], samples: { t: [], lat: [], lon: [], alt: [], dist: [], spd: [], pw: [], hr: [], cad: [], mov: [] } as unknown as RideRecord['samples'],
  summary: { secs: min * 60, movSecs: min * 60, dist: min * 500, asc: 0, desc: 0, intensity, load, ftp: 250 } });
const base: SuggestInput = { day, rides: [], near: [], dayReads: [], onPhone: [], ftp: 250, hasFolder: true, metrics: 'conventional' };

describe("today's suggestion", () => {
  it('with nothing to go on, an hour of endurance, said so', () => {
    const [c] = suggestToday(base);
    expect(c.who).toBe('cockpit'); expect(c.reason).toMatch(/Few rides to go on/); expect(c.reason).not.toMatch(/antogo|cockpit/i); expect(c.workout && Math.round(c.workout.blocks.length)).toBeTruthy();
  });
  it('a hard session tomorrow: easy and short today', () => {
    const [c] = suggestToday({ ...base, rides: [ride('2026-12-02', 90)], near: [{ date: '2026-12-05', family: 'threshold', minutes: 65, status: 'planned' }] });
    expect(c.title).toBe('Endurance ride'); expect(c.reason).toMatch(/tomorrow/);
  });
  it('a ride is hard from 0.85 in conventional figures and from 0.75 in Antogo\'s, each read in its own', () => {
    const both = (intensity: number, eIntensity: number): RideRecord => { const r = ride('2026-12-03', 75, intensity, 60); return { ...r, summary: { ...r.summary, pAvg: 180, np: intensity * 250, ep: eIntensity * 250, eIntensity, eLoad: 45 } }; };
    const call = (r: RideRecord, metrics: SuggestInput['metrics']) => suggestToday({ ...base, rides: [r, both(0.6, 0.55)].map((x, i) => ({ ...x, id: `${i}`, start: at(i ? '2026-11-30' : '2026-12-03') })), metrics })[0].call;
    expect(call(both(0.84, 0.76), 'conventional')).toBeUndefined(); expect(call(both(0.84, 0.76), 'effective')).toMatch(/hard/);
    expect(call(both(0.86, 0.74), 'conventional')).toMatch(/hard/); expect(call(both(0.86, 0.74), 'effective')).toBeUndefined();
  });
  it('hard yesterday: only a recovery spin, if you ride; the call goes to the top line', () => {
    const cards = suggestToday({ ...base, rides: [ride('2026-12-03', 75, 0.9, 95), ride('2026-11-30', 60)] });
    expect(cards[0].title).toBe('Recovery spin'); expect(cards[0].ifRide).toBe(true); expect(cards[0].workout).toBeTruthy();
    expect(cards[0].reason).toBeUndefined(); expect(cards[0].call).toBe('Yesterday was hard. Rest, or ride easy.');
  });
  it('three days running: rest', () => {
    const cards = suggestToday({ ...base, rides: ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => ride(d, 60)) });
    expect(cards[0].call).toMatch(/3 days running/); expect(cards[0].ifRide).toBe(true);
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
  it("the coach's note never reaches a card (7 Dec)", () => {
    const note = 'Your overnight numbers came in low. '.repeat(20);
    for (const read of [
      { date: day, at: 'x', stance: 'rest', reasons: [note], session: null },
      { date: day, at: 'x', stance: 'easy', reasons: [note], session: null },
      { date: day, at: 'x', stance: 'lighter', reasons: [note], session: { type: 'endurance', minutes: 60 } },
    ]) {
      const cards = suggestToday({ ...base, dayReads: [read] });
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) { expect(c.workout).toBeTruthy(); expect(c.reason ?? '').not.toContain('overnight'); expect(c.workout!.purpose ?? '').not.toContain('overnight'); }
    }
    const [rest] = suggestToday({ ...base, dayReads: [{ date: day, at: 'x', stance: 'rest', reasons: [note], session: null }] });
    expect(rest.title).toBe('Recovery spin'); expect(rest.ifRide).toBe(true); expect(rest.who).toBe('antogo');
  });
  it('rest from Antogo with a session: the session, but only if you ride', () => {
    const [c] = suggestToday({ ...base, dayReads: [{ date: day, at: 'x', stance: 'rest', session: { type: 'sweetspot', minutes: 75 } }] });
    expect(c.who).toBe('antogo'); expect(c.ifRide).toBe(true);
  });
  it('lighter from Antogo with no session: steady and shorter, never hard work', () => {
    const [c] = suggestToday({ ...base, rides: [ride('2026-11-29', 80, 0.9, 95), ride('2026-11-27', 80)], dayReads: [{ date: day, at: 'x', stance: 'lighter', session: null }] });
    expect(c.workout!.family).toBe('endurance'); expect(c.reason).toMatch(/^Lighter today/);
  });
  it("Antogo's read of today stands over Cockpit's own call for rest", () => {
    const cards = suggestToday({ ...base, rides: [ride('2026-12-03', 75, 0.9, 95), ride('2026-11-30', 60)], dayReads: [{ date: day, at: 'x', stance: 'as planned', session: null }] });
    expect(cards[0].call).toBeUndefined(); expect(cards[0].ifRide).toBeUndefined();
  });
  it("'as of' names an earlier day, never today", () => {
    const [c] = suggestToday({ ...base, dayReads: [{ date: day, at: 'x', stance: 'as planned', phase: 'build', session: null }, { date: '2026-12-02', at: 'x', phase: 'base' }] });
    expect(c.asOf).toBe('2026-12-02'); expect(c.reason).toMatch(/base phase/);
  });
  it('a read of an unknown kind is passed over safely', () => {
    const [c] = suggestToday({ ...base, dayReads: [{ date: day, at: 'x', session: { type: 'mystery', minutes: 75 } }] });
    expect(c.who).toBe('cockpit');
  });
  it('by heart rate when there is no FTP', () => {
    expect(suggestToday({ ...base, ftp: 0 })[0].basis).toBe('hr');
  });
});
