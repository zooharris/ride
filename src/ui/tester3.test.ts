import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { C, ZC } from './lab/look';
import { ZONE_VAR } from './Profile';
import { divides, MonthName } from './monthName';
import { rowZone } from './screens/Builder';
import { toggled, chosen } from './PlanForm';
import { db, DEFAULT_PROFILE } from '../data/db';
import { ensureHistories, readHistory } from '../data/thresholds';
import { LTHR_HISTORY } from '../engine/thresholdCtx';
import { sorted, sourceWords } from '../engine/thresholdHistory';

/** The third tester's faults in layout and wording (25 Dec 2026), each by its number. */
const read = (f: string) => readFileSync(f, 'utf8');

describe('46: a zone has one color, for power and for heart rate', () => {
  it('seven zones, seven colors, in the order the rest of the app has', () => {
    expect(new Set(ZC).size).toBe(7); expect(ZC).toHaveLength(ZONE_VAR.length);
    expect(ZC.slice(4)).toEqual([C.vo2, C.sprint, C.purple]);
  });
  it('and no page of the Lab has a list of its own', () => {
    for (const f of readdirSync('src/ui/lab')) expect(read(`src/ui/lab/${f}`), f).not.toMatch(/\bHZC\b|\[C\.rec, C\.end(?![^\]]*C\.vo2)/);
  });
});

it('45: the parts of the Zones page are counted as they are shown', () => {
  // The third part is there only for a rider with power; the last is then the fourth, and otherwise the third.
  expect(read('src/ui/lab/chartsB.tsx')).toContain('{hasPower ? 4 : 3} · What made up this time');
});

describe('52: a builder row has the color of its bar', () => {
  it('by the middle of its range, not its foot', () => {
    expect(rowZone({ minutes: 10, pct: 88, pctHigh: 93, label: '' }, 250)).toBe(4);
    expect(rowZone({ minutes: 10, pct: 70, label: '' }, 250)).toBe(2);
    expect(rowZone({ minutes: 10, pct: 88, pctHigh: 93, label: '' }, 0)).toBe(4);
  });
});

describe('51: "Bodyweight only" is not chosen beside something to lift', () => {
  it('and the list a plan is built from does not change by what is shown', () => {
    expect(chosen(['bodyweight', 'trainer'], 'bodyweight')).toBe(true);
    const more = toggled(['bodyweight', 'trainer'], 'dumbbells');
    expect(more).toEqual(['bodyweight', 'trainer', 'dumbbells']);
    expect([chosen(more, 'bodyweight'), chosen(more, 'dumbbells')]).toEqual([false, true]);
  });
  it('choosing it puts the things to lift away, and nothing else', () => {
    expect(toggled(['bodyweight', 'dumbbells', 'bench', 'trainer', 'outdoor-walk'], 'bodyweight')).toEqual(['bodyweight', 'trainer', 'outdoor-walk']);
  });
});

describe('50: a threshold heart rate typed at set-up', () => {
  beforeEach(async () => { for (const t of db.tables) await t.clear(); });
  it('is entered by the rider, as the FTP typed beside it is', async () => {
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', lthr: 165, ftp: 250 } as never);
    await ensureHistories(true);
    expect(sorted(await readHistory(LTHR_HISTORY)).map((e) => [e.value, sourceWords(e)])).toEqual([[165, 'entered by you']]);
  });
  it('one found on a device when the list began keeps its words, and one not known makes no entry', async () => {
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', lthr: 165 } as never);
    await ensureHistories();
    expect(sorted(await readHistory(LTHR_HISTORY)).map((e) => e.source)).toEqual(['start']);
    for (const t of db.tables) await t.clear();
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', unsure: { lthr: {}, ftp: {} } } as never);
    await ensureHistories(true);
    expect(sorted(await readHistory(LTHR_HISTORY))).toEqual([]);
  });
});

it('49: a phone shows one "?", the bar at the top, and it opens the page’s own section', () => {
  const css = read('src/styles/global.css');
  expect(css).toMatch(/@media \(max-width: 699px\) \{ \.ph-actions > \.ph-help, \.ph-actions\.only-help \{ display: none; \} \}/);
  expect(css).toMatch(/@media \(min-width: 700px\) \{ \.topbar \{ display: none; \} \}/);
  expect(read('src/ui/App.tsx')).toContain('<BarHelp />');
});

it('44: a name in the month goes under its marks rather than being broken', () => {
  const css = read('src/styles/global.css');
  expect(css).toMatch(/\.month-item \.mi-top \.mi-name \{ flex: 1 1 min-content; \}/);
  expect(css).not.toMatch(/\.month-item \.mi-name \{[^}]*hyphens: auto/);
});

it('44: a word too wide for a day is divided between syllables, and only such a word', () => {
  const at = (w: string) => { const i = divides(w); return i == null ? w : `${w.slice(0, i)}-${w.slice(i)}`; };
  expect(['Calfpasture', 'Harrisonburg', 'Fountainhead', 'Rappahannock', 'Chickahominy', 'Massanutten', 'Shenandoah', 'Progression', 'Wachapreague', 'Chincoteague'].map(at))
    .toEqual(['Calf-pasture', 'Harrison-burg', 'Fountain-head', 'Rappa-hannock', 'Chicka-hominy', 'Massa-nutten', 'Shenan-doah', 'Progres-sion', 'Wacha-preague', 'Chinco-teague']);
  const drawn = (name: string) => JSON.stringify(MonthName({ name }));
  // A session with a bar at its side has less room: "shoulders" divides there, and not beside a ride (26 Dec 2026).
  expect([at('shoulders'), JSON.stringify(MonthName({ name: 'Back and shoulders', bar: true })).includes('\u00AD'), drawn('Back and shoulders').includes('\u00AD')]).toEqual(['shoul-ders', true, false]);
  for (const short of ['Mobility', 'Leesburg', 'Flint Hill']) expect(drawn(short)).not.toContain('\u00ad');
  expect(drawn('Fountainhead')).toContain('"class":"shy"'); expect(drawn('Calfpasture')).toContain('"class":"shy narrow"');
});
