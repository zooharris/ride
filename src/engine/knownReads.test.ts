import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * The stored profile keeps a stand-in for each number the rider does not know, for devices on older versions and for
 * putting two devices' copies together. Everything else gets the profile through onlyKnown (loadProfile, riderProfile),
 * where such a number is 0. A screen or a sum that reads the stored record itself would show the stand-in as the
 * rider's own again (24 Dec 2026), so only these files may, and each is there for a reason that needs the record.
 */
const MAY: Record<string, string> = {
  'src/data/db.ts': 'where the profile is read and saved',
  'src/data/devicesync.ts': 'copies the record between devices',
  'src/data/backup.ts': 'copies the record into and out of a backup',
  'src/data/thresholds.ts': 'the breathing thresholds, which have no stand-in, and the first entry of each history, which leaves out a number not known',
  'src/data/metrics.ts': 'only whether there is a rider',
  'src/ui/Metrics.tsx': 'only whether there is a rider',
  'src/ui/help/whatsNew.tsx': 'only whether there is a rider',
  'src/tourIos.ts': 'the made-up rider of the picture tour',
};
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
const code = files('src').map((f) => ({ f, s: readFileSync(f, 'utf8') }));

describe('the rider’s numbers', () => {
  it('are read from the stored record only by what copies or keeps it', () => {
    const read = code.filter(({ s }) => /\bdb\.profile\.(get|toArray|each|where|toCollection|orderBy)\b|table\('profile'\)/.test(s)).map(({ f }) => f);
    expect(read.filter((f) => !MAY[f])).toEqual([]);
  });
  it('have no stand-in written into a screen or a sum: a missing number is said to be missing', () => {
    // "ftp || 200", "lthr ?? 162", "restingHr || 55": a made-up number in place of one the rider does not know.
    const made = code.flatMap(({ f, s }) => s.split('\n').flatMap((l, i) => (!/^\s*(\*|\/\/|\/\*)/.test(l) && /\b(ftp|lthr|maxHr|restingHr)\)?\s*(\|\||\?\?)\s*[1-9]\d+/i.test(l) ? [`${f}:${i + 1} ${l.trim().slice(0, 160)}`] : [])));
    expect(made).toEqual([]);
  });
  it('are filled in with stand-ins only where setup makes the record', () => {
    const uses = code.filter(({ f, s }) => f !== 'src/engine/known.ts' && /\bstandIns\(/.test(s)).map(({ f }) => f).sort();
    expect(uses).toEqual(['src/ui/screens/Onboarding.tsx']);
  });
});
