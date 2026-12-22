// Lists the files copied from Antogo Cycling (src/cycling) that no longer match Cycling's own on the main line.
// Run with: node scripts/drift.mjs   (after `git fetch origin main`). Exits 1 when any differ.
// CYCLING_REF=<branch> compares with another line of Cycling, for work the main line does not have yet.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const ref = process.env.CYCLING_REF || 'origin/main';
const root = 'src/cycling';
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let differ = 0;
for (const f of walk(root).filter((p) => /\.tsx?$/.test(p))) {
  const rel = relative(root, f);
  let theirs = null;
  try { theirs = execFileSync('git', ['show', `${ref}:src/${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); } catch { /* gone from Cycling */ }
  if (theirs !== readFileSync(f, 'utf8')) { differ++; console.log(`${theirs == null ? 'removed in Cycling' : 'changed in Cycling'}: ${rel}`); }
}
// The word check is Antogo's own file, kept beside the scripts.
{
  let theirs = null;
  try { theirs = execFileSync('git', ['show', `${ref}:tools/words.cjs`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* gone */ }
  if (theirs !== readFileSync('scripts/words.cjs', 'utf8')) { differ++; console.log('changed in Cycling: tools/words.cjs'); }
}
// Pieces copied into Cockpit's own files: one function each, compared with the platform's.
const fnText = (src, name) => { const m = src.match(new RegExp(`export function ${name}\\([\\s\\S]*?\\n}\\n`)); return m ? m[0] : null; };
for (const [mine, theirsPath, fn] of [['src/folderRides.ts', 'src/data/folderRides.ts', 'nameOf']]) {
  let theirs = null;
  try { theirs = execFileSync('git', ['show', `${ref}:${theirsPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* gone */ }
  const a = theirs && fnText(theirs, fn), b = fnText(readFileSync(mine, 'utf8'), fn);
  if (!a || a !== b) { differ++; console.log(`${a ? 'changed in Cycling' : 'removed in Cycling'}: ${fn} (${theirsPath})`); }
}
console.log(differ ? `${differ} file(s) differ from Antogo Cycling.` : 'All shared files match Antogo Cycling.');
process.exit(differ ? 1 : 0);
