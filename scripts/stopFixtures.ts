/**
 * Writes the four made-up one-hour rides of the survey of 21 Dec 2026 as Cockpit's own files, with the figures Cockpit
 * shows for each, for Antogo's test that both apps agree (its src/import/fixtures/cockpit-stops). Run with:
 *   npx vite-node scripts/stopFixtures.ts <folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { Recorder, powerSums, toRecord } from '../src/engine/recorder';
import { encodeFit } from '../src/export/fit';
import { effectivePower } from '../src/cycling/engine/ridePower';

const out = process.argv[2];
if (!out) throw new Error('Say which folder to write to.');
mkdirSync(out, { recursive: true });
const T0 = 1_700_000_000_000, all: Record<string, unknown> = {};
for (const [name, kind, stopS] of [['none', 'auto', 0], ['auto60', 'auto', 60], ['pause40', 'manual', 40], ['pause90', 'manual', 90]] as const) {
  const r = new Recorder({ ftp: 250, maxHr: 180, weightKg: 75, autoPause: true });
  let t = T0;
  r.start(t);
  for (let i = 0; i < 3600; i++) {
    t += 1000;
    const still = i % 600 >= 600 - stopS;
    if (kind === 'manual') { if (i % 600 === 600 - stopS) r.pause(t); if (i > 0 && i % 600 === 0 && r.state === 'paused') r.resume(t); }
    r.reading(t, { power: still ? 0 : i % 120 < 60 ? 300 : 150, cad: still ? 0 : 90, wheelSpd: still ? 0 : 9 });
  }
  if (r.state === 'paused') r.resume(t);
  r.stop(t + 1000);
  const rec = toRecord(r), s = rec.summary;
  writeFileSync(join(out, `${name}.fit.gz`), gzipSync(encodeFit(rec), { level: 9 }));
  all[name] = { moving: s.movSecs, average: s.pAvg, weighted: s.np, load: s.load, effective: effectivePower(powerSums(r.ride)) };
}
writeFileSync(join(out, 'cockpit.json'), JSON.stringify(all, null, 1) + '\n');
