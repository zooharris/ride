/**
 * Writes the four made-up one-hour rides of the survey of 21 Dec 2026 as Cockpit's own files, with the figures Cockpit
 * shows for each in both families, and for each of its laps, for Antogo's test that both apps agree (its
 * src/import/fixtures/cockpit-stops). A fifth, `longpause`, has a lap pressed 500 seconds in, after a 300-second Pause. Run with:
 *   npx vite-node scripts/stopFixtures.ts <folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { Recorder, effPower, toRecord } from '../src/engine/recorder';
import { encodeFit } from '../src/export/fit';

const out = process.argv[2];
if (!out) throw new Error('Say which folder to write to.');
mkdirSync(out, { recursive: true });
const T0 = 1_700_000_000_000, all: Record<string, unknown> = {};
const CASES: Array<[string, 'auto' | 'manual', (i: number) => boolean, number[]]> = [
  ['none', 'auto', () => false, [600, 1810]],
  ['auto60', 'auto', (i) => i % 600 >= 540, [700, 1810]],
  ['pause40', 'manual', (i) => i % 600 >= 560, [700, 1810]],
  ['pause90', 'manual', (i) => i % 600 >= 510, [700, 1810]],
  ['longpause', 'manual', (i) => i >= 100 && i < 400, [500]],
];
for (const [name, kind, stopped, laps] of CASES) {
  const r = new Recorder({ ftp: 250, maxHr: 180, weightKg: 75, autoPause: true });
  let t = T0;
  r.start(t);
  for (let i = 0; i < 3600; i++) {
    t += 1000;
    const still = stopped(i);
    if (kind === 'manual') { if (still && r.state === 'recording') r.pause(t); if (!still && r.state === 'paused') r.resume(t); }
    if (laps.includes(i)) r.markLap(t);
    r.reading(t, { power: still ? 0 : i % 120 < 60 ? 300 : 150, cad: still ? 0 : 90, wheelSpd: still ? 0 : 9 });
  }
  if (r.state === 'paused') r.resume(t);
  r.stop(t + 1000);
  const rec = toRecord(r), s = rec.summary;
  writeFileSync(join(out, `${name}.fit.gz`), gzipSync(encodeFit(rec), { level: 9 }));
  all[name] = { moving: s.movSecs, average: s.pAvg, weighted: s.np, intensity: s.intensity, load: s.load, effective: s.ep, effectiveIntensity: s.eIntensity, effectiveLoad: s.eLoad,
    laps: rec.laps.map((l, i) => ({ endsAt: i < laps.length ? laps[i] + 1 : 3601, moving: l.movSecs, effective: effPower(l) })) };
}
writeFileSync(join(out, 'cockpit.json'), JSON.stringify(all, null, 1) + '\n');
