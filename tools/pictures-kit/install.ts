/** Puts finished, accepted pictures into the app:  node tools/pictures-kit/run.mjs install <kit folder> [exercise …]. They show only when the switch in src/art/moving/on.ts is on. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PILOT, moments } from './poses';
import { LETTER } from './words';
const [, , kit, ...only] = process.argv, app = join(resolve(kit), 'finished', 'app'), to = 'public/art/moves', file = 'src/art/moving/list.json', list = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string[]>;
mkdirSync(to, { recursive: true });
for (const p of PILOT) {
  if (only.length && !only.includes(p.id)) continue;
  const all = moments(p).map((m) => LETTER[m]), missing = all.filter((x) => !existsSync(join(app, `${p.id}-${x}.webp`)));
  // An exercise goes in whole or not at all.
  if (missing.length) { console.log(`${p.id}: left out, without ${missing.join(', ')}`); continue; }
  for (const x of all) copyFileSync(join(app, `${p.id}-${x}.webp`), join(to, `${p.id}-${x}.webp`));
  copyFileSync(join(app, `${p.id}-a-s.webp`), join(to, `${p.id}-a-s.webp`)); list[p.id] = all; console.log(`${p.id}: in the app`);
}
writeFileSync(file, `${JSON.stringify(list, null, 1)}\n`);
