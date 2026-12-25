/**
 * Before-and-after pictures of the app (Build 1, Stage 0).
 *
 *   npm run pictures -- <folder> [--app <copy of the code>] [--only <words>] [--size mac|ipad|iphone] [--light light|dark] [--metrics conventional]
 *       pictures of every page into <folder>, one folder inside it for each size and light
 *   npm run pictures:compare -- <before> <after> [<sheets>]
 *       a sheet for every page, before on the left and after on the right, and a list of the pages that differ
 *
 * --app takes the pictures of another copy of the code (an earlier build) with this copy's tool. It needs its own
 * node_modules. Pictures are taken in Chrome; APPLE_ENGINE=1 draws the iPad and iPhone ones in Apple's engine where it
 * is installed (the build machine).
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [what, ...rest] = process.argv.slice(2);
const named = {}, plain = [];
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) named[rest[i].slice(2)] = rest[++i]; else plain.push(rest[i]);
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

if (what === 'take' && plain[0]) await take(resolve(plain[0]));
else if (what === 'compare' && plain[1]) await compare(resolve(plain[0]), resolve(plain[1]), resolve(plain[2] ?? `${plain[1]}-against-before`));
else { console.log('npm run pictures -- <folder>\nnpm run pictures:compare -- <before> <after> [<sheets>]'); process.exit(1); }

async function take(out) {
  const app = resolve(named.app ?? HERE), port = process.env.PICTURES_PORT ?? '4183';
  const vite = join(app, 'node_modules', 'vite', 'bin', 'vite.js');
  mkdirSync(out, { recursive: true });
  // The journeys' own build of the site: the same app, with its maps from the map stand-in.
  const mapPort = process.env.MAP_STANDIN_PORT ?? '4175';
  const env = { ...process.env, TZ: 'UTC', MAP_STANDIN_PORT: mapPort, VITE_MAP_ORIGIN: `http://localhost:${mapPort}` };
  execFileSync(process.execPath, [vite, 'build', '--outDir', 'dist-journeys', '--emptyOutDir', '--logLevel', 'error'], { cwd: app, env, stdio: 'inherit' });
  // The build's own time is shown in Settings and Help: every set of pictures says the same one.
  const dist = join(app, 'dist-journeys'), built = JSON.parse(readFileSync(join(dist, 'web-version.json'), 'utf8')).build;
  for (const f of walk(dist).filter((p) => /\.(js|json|html)$/.test(p))) { const s = readFileSync(f, 'utf8'); if (s.includes(built)) writeFileSync(f, s.replaceAll(built, '2026-12-16T09:00:00.000Z')); }
  const server = spawn(process.execPath, [vite, 'preview', '--outDir', 'dist-journeys', '--port', port, '--strictPort'], { cwd: app, env, stdio: 'ignore' });
  let code = 1;
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${port}/ride/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }
    const projects = ['mac', 'ipad', 'iphone'].filter((s) => !named.size || s === named.size).flatMap((s) => ['light', 'dark'].filter((l) => !named.light || l === named.light).map((l) => `--project=${s}-${l}`));
    code = await new Promise((done) => spawn(process.execPath, [join(HERE, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', '-c', 'playwright.pictures.config.ts', ...(['stc', 'ranges'].includes(named.only) ? [`${named.only}.spec`] : []), ...projects],
      { cwd: HERE, env: { ...env, PICTURES_OUT: out, PICTURES_PORT: port, ...(named.only ? { PICTURES_ONLY: named.only } : {}), ...(named.metrics ? { PICTURES_METRICS: named.metrics } : {}) }, stdio: 'inherit' }).on('close', done));
  } finally { server.kill(); }
  const n = walk(out).filter((p) => p.endsWith('.png')).length;
  let commit = '';
  try { commit = execFileSync('git', ['-C', app, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() + (execFileSync('git', ['-C', app, 'status', '--porcelain', '--', 'src'], { encoding: 'utf8' }).trim() ? ', with changes not committed' : ''); } catch { /* not a repository */ }
  writeFileSync(join(out, 'about.txt'), `${n} pictures of the code at ${commit || app}. Made-up rider, 16 December 2026, midday.${named.metrics === 'conventional' ? ' Conventional metrics chosen in Settings.' : ''}\n`);
  console.log(`${n} pictures in ${out}`);
  process.exit(code);
}
async function compare(before, after, out) {
  const { default: sharp } = await import('sharp');
  for (const d of [before, after]) if (!existsSync(d)) throw new Error(`There is no folder ${d}`);
  rmSync(join(out, 'sheets'), { recursive: true, force: true });
  const pngs = (d) => new Set(walk(d).filter((p) => p.endsWith('.png')).map((p) => relative(d, p)));
  const a = pngs(before), b = pngs(after), rows = [];
  const GAP = 24, HEAD = 56;
  const words = (w, title, l, r) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${HEAD}"><rect width="100%" height="100%" fill="#ffffff"/><text x="12" y="22" font-family="sans-serif" font-size="17" font-weight="700" fill="#111">${title}</text><text x="12" y="46" font-family="sans-serif" font-size="15" fill="#444">Before${l}</text><text x="${r}" y="46" font-family="sans-serif" font-size="15" fill="#444">After</text></svg>`);
  for (const f of [...new Set([...a, ...b])].sort()) {
    const has = [a.has(f), b.has(f)];
    const load = async (d) => sharp(join(d, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const [x, y] = await Promise.all([has[0] ? load(before) : null, has[1] ? load(after) : null]);
    let state = 'same', pixels = 0;
    if (!x) state = 'new'; else if (!y) state = 'gone';
    else if (x.info.width !== y.info.width || x.info.height !== y.info.height) state = 'different size';
    else if (!x.data.equals(y.data)) {
      for (let i = 0; i < x.data.length; i += 3) if (Math.abs(x.data[i] - y.data[i]) > 6 || Math.abs(x.data[i + 1] - y.data[i + 1]) > 6 || Math.abs(x.data[i + 2] - y.data[i + 2]) > 6) pixels++;
      if (pixels) state = 'different';
    }
    rows.push({ f, state, pixels });
    // The sheet: before on the left, after on the right.
    const w0 = x?.info.width ?? y.info.width, w1 = y?.info.width ?? w0, h = Math.max(x?.info.height ?? 0, y?.info.height ?? 0);
    const total = w0 + GAP + w1, title = `${f.replace(/\.png$/, '').replace('/', ' · ').replace(/&/g, '&amp;')} · ${state}`;
    const sheet = join(out, 'sheets', f.replace(/\.png$/, '.jpg'));
    mkdirSync(dirname(sheet), { recursive: true });
    const layers = [{ input: words(total, title, x ? '' : ': no picture', w0 + GAP), left: 0, top: 0 }];
    if (x) layers.push({ input: join(before, f), left: 0, top: HEAD });
    if (y) layers.push({ input: join(after, f), left: w0 + GAP, top: HEAD });
    await sharp({ create: { width: total, height: h + HEAD, channels: 3, background: '#8a8f99' }, limitInputPixels: false }).composite(layers).jpeg({ quality: 82 }).toFile(sheet);
  }
  if (!rows.length) throw new Error('There are no pictures in those folders.');
  const differ = rows.filter((r) => r.state !== 'same');
  const line = (r) => `${r.f.replace(/\.png$/, '')}: ${r.state}${r.pixels ? ` (${r.pixels.toLocaleString('en-US')} pixels)` : ''}`;
  writeFileSync(join(out, 'differ.txt'), `${differ.length} of ${rows.length} pictures differ.\n${differ.map(line).join('\n')}\n`);
  const item = (r) => `<li><a href="sheets/${r.f.replace(/\.png$/, '.jpg')}">${line(r)}</a></li>`;
  writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Before and after</title><style>body{font:16px/1.5 sans-serif;max-width:900px;margin:32px auto;padding:0 16px}</style><h1>Before and after</h1><p>${differ.length} of ${rows.length} pictures differ.</p><h2>Different</h2><ul>${differ.map(item).join('')}</ul><h2>The same</h2><ul>${rows.filter((r) => r.state === 'same').map(item).join('')}</ul>`);
  console.log(readFileSync(join(out, 'differ.txt'), 'utf8') + `Sheets: ${out}`);
}
