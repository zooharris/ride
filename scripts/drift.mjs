// Lists the files copied from Antogo Cockpit (src/cockpit) that no longer match Cockpit's own, on the bike computer's
// line (9 Dec 2026). The mirror of Cockpit's own scripts/drift.mjs, which checks its copies of this app's files.
//
// Run with: npm run drift   (after `git fetch origin ride-computer`). Exits 1 when any differ, or when Cockpit's line
// cannot be found. Cockpit's line is taken from COCKPIT_REF if set, else origin/ride-computer, else ride-computer.
//
// Shared, byte for byte: every .ts and .tsx file under src/cockpit, at the same path under src/ on Cockpit's line
// (src/cockpit/map/style.ts is Cockpit's src/map/style.ts, with its test). One exception, compared value by value:
// src/cockpit/engine/thresholds.ts carries only the map's numbers from Cockpit's src/engine/thresholds.ts, and each
// must equal Cockpit's.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';

const root = 'src/cockpit';
const PIECES = new Set(['engine/thresholds.ts']);
const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
const has = (ref) => { try { git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]); return true; } catch { return false; } };
const ref = [process.env.COCKPIT_REF, 'origin/ride-computer', 'ride-computer'].filter(Boolean).find(has);
if (!ref) { console.log("Antogo Cockpit's line (ride-computer) was not found: run `git fetch origin ride-computer` first."); process.exit(1); }
const theirs = (path) => { try { return git(['show', `${ref}:${path}`]); } catch { return null; } };

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let differ = 0;
for (const f of walk(root).filter((p) => /\.tsx?$/.test(p))) {
  const rel = relative(root, f).replace(/\\/g, '/');
  if (PIECES.has(rel)) continue;
  const t = theirs(`src/${rel}`);
  if (t !== readFileSync(f, 'utf8')) { differ++; console.log(`${t == null ? 'removed in Cockpit' : 'changed in Cockpit'}: ${rel}`); }
}

// The map's numbers, one by one: each carried here must be in Cockpit's table with the same value.
const scratch = mkdtempSync(join(tmpdir(), 'antogo-drift-'));
async function table(text, name) {
  const { code } = await transform(text, { loader: 'ts', format: 'esm' });
  const file = join(scratch, `${name}.mjs`);
  writeFileSync(file, code);
  return (await import(pathToFileURL(file).href)).THRESHOLDS;
}
try {
  const cockpitText = theirs('src/engine/thresholds.ts');
  if (cockpitText == null) { differ++; console.log('removed in Cockpit: engine/thresholds.ts'); }
  else {
    const mine = await table(readFileSync(join(root, 'engine/thresholds.ts'), 'utf8'), 'mine');
    const cockpit = await table(cockpitText, 'cockpit');
    for (const [k, v] of Object.entries(mine)) {
      if (!(k in cockpit)) { differ++; console.log(`removed in Cockpit: THRESHOLDS.${k} (engine/thresholds.ts)`); }
      else if (JSON.stringify(cockpit[k]) !== JSON.stringify(v)) { differ++; console.log(`changed in Cockpit: THRESHOLDS.${k} is ${JSON.stringify(cockpit[k])} there, ${JSON.stringify(v)} here (engine/thresholds.ts)`); }
    }
  }
} finally { rmSync(scratch, { recursive: true, force: true }); }

console.log(differ ? `${differ} shared file(s) or number(s) differ from Antogo Cockpit (${ref}).` : `All shared files match Antogo Cockpit (${ref}).`);
process.exit(differ ? 1 : 0);
