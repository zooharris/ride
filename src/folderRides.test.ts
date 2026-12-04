import { describe, expect, it } from 'vitest';
import { MemoryFolder } from './cycling/data/folder/store';
import type { RideRecord, Totals } from './engine/recorder';
import { encodeFit } from './export/fit';
import { combineRemovals, localIso, nameOf, removalFor, removalMatches, rideFilePath, standing, type RideRemoval } from './folderRides';
import { readShared, writeOwn } from './link';

const totals = (start: number, secs: number): Totals => ({ start, secs, movSecs: secs, dist: secs * 8, pwSum: 0, pwN: 0, pwMax: 0, np4: 0, npN: 0, kj: 0, hrSum: 0, hrN: 0, hrMax: 0, cadSum: 0, cadN: 0, cadMax: 0, spdMax: 9, asc: 10, desc: 10 });
/** A small ride: an hour at a steady 200 W, 140 bpm and 8 m/s, with a lap at half time. */
export function aRide(start = Date.UTC(2026, 11, 3, 14, 0, 0), secs = 3600): RideRecord {
  const s = { t: [] as number[], lat: [] as number[], lon: [] as number[], alt: [] as number[], dist: [] as number[], spd: [] as number[], pw: [] as number[], hr: [] as number[], cad: [] as number[], mov: [] as number[] };
  for (let i = 0; i <= secs; i++) { s.t.push(i); s.lat.push(38.9 + i * 1e-5); s.lon.push(-77.3); s.alt.push(100); s.dist.push(i * 8); s.spd.push(8); s.pw.push(200); s.hr.push(140); s.cad.push(88); s.mov.push(1); }
  return { id: `ride-${start}`, start, laps: [totals(0, secs / 2), totals(secs / 2, secs / 2)], samples: s,
    summary: { secs, movSecs: secs, dist: secs * 8, asc: 10, desc: 10, pAvg: 200, pMax: 200, np: 200, intensity: 0.8, load: 64, kj: 720, hrAvg: 140, hrMax: 140, cadAvg: 88, spdAvg: 8, spdMax: 8, ftp: 250 } };
}

describe('a ride file for the folder', () => {
  it('is named as the platform names it: size, fingerprint, and .fit, the same every time', () => {
    const bytes = encodeFit(aRide());
    expect(nameOf(bytes)).toMatch(new RegExp(`^${bytes.byteLength}-[0-9a-f]{8}\\.fit$`));
    expect(nameOf(encodeFit(aRide()))).toBe(nameOf(bytes));
    expect(rideFilePath(aRide().start, 'x.fit')).toBe('rides/2026/x.fit');
  });
});

describe('rides deleted on purpose', () => {
  const r = { ...aRide(), folder: '123-abcdef01.fit' };
  const base: RideRemoval = { k: 'a1', at: '2026-12-03T20:00:00Z', sport: 'ride' };
  it('matches by file name outright', () => {
    expect(removalMatches({ ...base, files: ['123-abcdef01.fit'] }, r)).toBe(true);
  });
  it('otherwise needs the same sport, a start within two minutes and a length within a tenth', () => {
    const at = new Date(r.start + 90_000).toISOString();
    expect(removalMatches({ ...base, startUtc: at, seconds: 3500 }, r)).toBe(true);
    expect(removalMatches({ ...base, startUtc: new Date(r.start + 150_000).toISOString(), seconds: 3600 }, r)).toBe(false);
    expect(removalMatches({ ...base, startUtc: at, seconds: 3000 }, r)).toBe(false);
    expect(removalMatches({ ...base, sport: 'run', startUtc: at, seconds: 3600 }, r)).toBe(false);
    expect(removalMatches({ ...base, startTime: localIso(r.start), seconds: 3600 }, r)).toBe(true);
    expect(removalMatches({ ...base, seconds: 3600 }, r)).toBe(false);
    // An entry that names no kind names no ride, as in the platform.
    expect(removalMatches({ ...base, sport: undefined, startUtc: at, seconds: 3600 }, r)).toBe(false);
    // Like with like, any pair agreeing: another recorder's copy of the same ride counts its moving time its own way,
    // but lasted as long from start to finish.
    const stops = { ...r, summary: { ...r.summary, secs: 5000, movSecs: 3600 } };
    expect(removalMatches({ ...base, startUtc: at, seconds: 2800, elapsedSeconds: 5030 }, stops)).toBe(true);
    expect(removalMatches({ ...base, startUtc: at, seconds: 2800, movingSeconds: 2800, elapsedSeconds: 6000 }, stops)).toBe(false);
    expect(removalMatches({ ...base, startUtc: at, seconds: 5000 }, stops)).toBe(false);
  });
  it('combine by key, the later standing; one taken back no longer stands', () => {
    const all = combineRemovals([[{ ...base }], [{ ...base, at: '2026-12-04T08:00:00Z', back: true }], [{ ...base, k: 'b2' }]]);
    expect(standing(all).map((x) => x.k)).toEqual(['b2']);
  });
  it('the entry Cockpit writes names its own ride, and is read back as standing by every copy', async () => {
    const x = removalFor(r, r.folder, 'cockpit-1', '2026-12-03T21:00:00Z');
    expect(x).toMatchObject({ k: 'cockpit-1', sport: 'ride', files: [r.folder], seconds: 3600, elapsedSeconds: 3600, distanceM: 28800, startUtc: new Date(r.start).toISOString() });
    expect(removalMatches(x, r)).toBe(true);
    const f = new MemoryFolder();
    f.files.set('antogo-folder.json', JSON.stringify({ layout: 1 }));
    await writeOwn(f, 'Cockpit-aaaa', 'Antogo Cockpit on iPhone', { sent: [], ridesRemoved: [x] });
    const doc = JSON.parse(f.files.get('devices/Cockpit-aaaa.json')!);
    expect(doc.ridesRemoved).toEqual([x]);
    expect((await readShared(f, '2026-12-03', 'Cockpit-other')).removed.map((y) => y.k)).toEqual(['cockpit-1']);
    // This phone's own entries count when it reads, though its file is not read back.
    expect((await readShared(f, '2026-12-03', 'Cockpit-aaaa', [], [x])).removed.map((y) => y.k)).toEqual(['cockpit-1']);
  });
});
