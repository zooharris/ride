/** Words that have to fit a small place, held by reading (24 Dec 2026). scripts/everyScreen.mjs checks the drawn screens. */
import { describe, expect, it } from 'vitest';
import { FIELDS } from '../engine/fields';
import { basisWords } from '../engine/unknown';
import { REASON_CHARS, suggestToday, type SuggestInput } from '../engine/suggest';
import type { RideRecord } from '../engine/recorder';
import { tileLabel } from './tileLabel';

describe('a field\'s name on its tile', () => {
  it('takes at most two lines of a tile that shares its row, with no word too long for one', () => {
    const own = new Set(['rtNext', 'climb', 'wind', 'wxAhead', 'none']), bad: string[] = [];
    for (const across of [2, 3]) for (const f of FIELDS.filter((x) => !own.has(x.id))) {
      const l = tileLabel(f, across), lines: string[] = [], room = across === 3 ? 10 : 14;
      for (const w of l.split(' ')) { const last = lines[lines.length - 1]; if (last != null && `${last} ${w}`.length <= room) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
      if (lines.length > 2 || lines.some((w) => w.length > (across === 3 ? 11 : 15))) bad.push(`${across} across: ${lines.join(' | ')}`);
    }
    expect(bad).toEqual([]);
  });
  it('is the full name where it has the row to itself', () => { for (const f of FIELDS) if (f.id !== 'p3') expect(tileLabel(f, 1).replace('\u00a0', ' ')).toBe(f.label); });
});

describe('Home\'s suggestion', () => {
  const day = '2026-12-24', at = (n: number) => new Date(`2026-12-${24 - n}T09:00:00`).getTime();
  const rode = (n: number, intensity: number) => ({ id: `r${n}`, start: at(n), summary: { movSecs: 3600, secs: 3600, dist: 3e4, np: 200, ep: 200, intensity, eIntensity: intensity, load: 60, eLoad: 60, ftp: 250 }, samples: { t: [] }, laps: [] }) as unknown as RideRecord;
  const base: SuggestInput = { day, rides: [], near: [], dayReads: [], onPhone: [], ftp: 250, hasFolder: true, metrics: 'effective' };
  const near = (date: string, family: string, status: 'planned' | 'completed') => ({ date, family, minutes: 60, status }) as never;
  it('gives a reason that the card has room to say whole', () => {
    const phases = ['base', 'build', 'peak', 'taper', 'recovery'].map((phase) => ({ ...base, dayReads: [{ date: '2026-12-23', at: 'x', phase }] }));
    const kinds = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].flatMap((f) => [{ ...base, near: [near('2026-12-20', f, 'completed'), near('2026-12-23', 'endurance', 'completed')] }, { ...base, near: [near('2026-12-25', f, 'planned')] }]);
    const rides = [[rode(5, 0.6)], [rode(1, 0.6)], [rode(1, 0.6), rode(2, 0.95)], [rode(1, 0.95)]].map((r) => ({ ...base, rides: r }));
    const reasons = [...phases, ...kinds, ...rides, base, { ...base, dayReads: [{ date: day, at: 'x', stance: 'lighter' }] }].flatMap((i) => suggestToday(i as SuggestInput)).map((c) => c.reason).filter((r): r is string => !!r);
    expect(new Set(reasons).size).toBeGreaterThan(10);
    expect([...new Set(reasons)].filter((r) => r.length > REASON_CHARS)).toEqual([]);
  });
  it('says "by feel" while the number the targets rest on is not known', () => {
    expect(basisWords('power', { ftp: 0, lthr: 160 })).toBe('by feel'); expect(basisWords('hr', { ftp: 250, lthr: 0 })).toBe('by feel');
    expect(basisWords('power', { ftp: 250, lthr: 0 })).toBe('by power'); expect(basisWords('hr', { ftp: 0, lthr: 160 })).toBe('by heart rate');
  });
});
