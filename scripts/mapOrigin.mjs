#!/usr/bin/env node
/**
 * The maps' origin in a built site (10 Dec 2026): a build for riders must fetch its maps from OpenFreeMap only. The
 * journeys build a second copy of the site (dist-journeys) whose maps come from their stand-in on the test machine;
 * this check fails if anything of that kind, or any other map address, is in the build given (dist by default).
 *
 *   node scripts/mapOrigin.mjs [dir]       exits 1, naming what it found, when the build is not clean
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const ALLOWED = 'https://tiles.openfreemap.org';

/** Every origin the build's code fetches map descriptions or lettering from, and whether the stand-in's marks are in it. */
export function mapOrigins(dir) {
  const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((n) => walk(join(p, n))) : /\.(js|mjs|html|json|webmanifest)$/.test(p) ? [p] : []);
  const origins = new Set();
  const marks = [];
  for (const f of walk(dir)) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/(https?:\/\/[A-Za-z0-9.\-:[\]]+)\/(?:planet\b|fonts\/\{fontstack\})/g)) origins.add(m[1]);
    for (const mark of ['VITE_MAP_ORIGIN', '/planet/standin', 'map stand-in', 'antogo-journeys-map', 'antogo-journeys-real-rider']) if (text.includes(mark)) marks.push(`${f.slice(dir.length + 1)}: "${mark}"`);
    // An address on the machine itself, written out (the journeys' stand-in is one): never in a build for riders.
    for (const m of text.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=["'`\/])/g)) marks.push(`${f.slice(dir.length + 1)}: "${m[0]}"`);
  }
  return { origins: [...origins].sort(), marks };
}

/** What is wrong with a build for riders, if anything. */
export function problems(dir) {
  const { origins, marks } = mapOrigins(dir);
  const out = [];
  if (!origins.includes(ALLOWED)) out.push(`no map address from ${ALLOWED} found`);
  for (const o of origins) if (o !== ALLOWED) out.push(`a map address other than OpenFreeMap: ${o}`);
  for (const m of marks) out.push(`a mark of the journeys' map stand-in: ${m}`);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? 'dist';
  const found = problems(dir);
  if (found.length) { console.error(`The maps in ${dir} are not a build for riders:\n  ${found.join('\n  ')}`); process.exit(1); }
  console.log(`The maps in ${dir} come from ${ALLOWED} only.`);
}
