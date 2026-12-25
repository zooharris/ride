#!/usr/bin/env node
/** Runs one of the kit's TypeScript tools:  node tools/pictures-kit/run.mjs guides|prompts|finish|install <arguments> */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..'), [, , tool, ...rest] = process.argv;
const tmp = mkdtempSync(join(here, '.run-'));
try {
  await build({ entryPoints: [join(here, `${tool}.ts`)], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: join(tmp, 'tool.mjs'), logLevel: 'error' });
  process.exitCode = spawnSync(process.execPath, [join(tmp, 'tool.mjs'), ...rest], { stdio: 'inherit', cwd: root }).status ?? 1;
} finally { rmSync(tmp, { recursive: true, force: true }); }
