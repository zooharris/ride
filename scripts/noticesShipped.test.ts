// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build as esbuild } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { licenceProblems, pagePackages } from './noticesPlugin';

/**
 * Everything that ships has its notice (24 Dec 2026). The list is taken from a build of the pages: the modules in their
 * files, the modules inside each package that comes ready built (its source map), and the modules in the offline
 * support the web version's build makes. One with no notice fails here.
 */
const pkgIn = (id: string): string | undefined => [...id.replace(/\\/g, '/').matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].pop()?.[1];

describe('the open-source notices', () => {
  it('name every package in the pages, inside the map software, and in the offline support', async () => {
    const out = await esbuild({ entryPoints: ['src/main.tsx'], bundle: true, write: false, metafile: true, splitting: true, format: 'esm', outdir: 'out', logLevel: 'silent', jsx: 'automatic', jsxImportSource: 'preact', external: ['virtual:pwa-register', '/ride/*'], loader: { '.woff2': 'file', '.woff': 'file', '.svg': 'file', '.png': 'file', '.webp': 'file' }, define: { 'import.meta.env.BASE_URL': '"/ride/"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}', __BUILD__: '"test"' } });
    const notices = pagePackages(Object.keys(out.metafile.inputs)).map((p) => ({ title: `${p.name} ${p.version}`, name: p.name, text: p.texts.map((t) => t.text).join('\n'), wrong: licenceProblems(p) }));
    const shipped = new Map<string, string>();
    const add = (name: string | undefined, where: string) => { if (name && !shipped.has(name)) shipped.set(name, where); };
    for (const o of Object.values(out.metafile.outputs)) for (const [id, m] of Object.entries(o.inputs)) if (m.bytesInOutput) {
      add(pkgIn(id), 'the pages');
      const map = `${id}.map`;
      if (/node_modules/.test(id) && existsSync(map)) for (const s of (JSON.parse(readFileSync(map, 'utf8')) as { sources: string[] }).sources) add(pkgIn(s), `inside ${pkgIn(id)}`);
    }
    // The offline support, made as the web version's build makes it (vite.config, workbox), with a map of what is in it.
    const dir = mkdtempSync(join(tmpdir(), 'antogo-sw-'));
    try {
      writeFileSync(join(dir, 'index.html'), '<p>');
      const { generateSW } = await import('workbox-build' as string) as { generateSW: (o: object) => Promise<unknown> };
      await generateSW({ globDirectory: dir, globPatterns: ['*.html'], swDest: join(dir, 'sw.js'), mode: 'production', sourcemap: true, navigateFallback: '/ride/index.html', cleanupOutdatedCaches: true,
        runtimeCaching: [{ urlPattern: /x/, handler: 'CacheFirst', options: { cacheName: 'help-pictures', expiration: { maxEntries: 60, maxAgeSeconds: 60 } } }] });
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.map'))) for (const s of (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { sources: string[] }).sources) add(pkgIn(s), 'the offline support');
    } finally { rmSync(dir, { recursive: true, force: true }); }

    // The build was read: what is known to be in each of the three is in the list.
    expect([...shipped.keys()]).toEqual(expect.arrayContaining(['preact', 'dexie', 'maplibre-gl', 'earcut', 'pbf', 'idb', 'workbox-expiration', '@fontsource-variable/archivo']));
    const named = new Set(notices.map((n) => n.name));
    expect([...shipped].filter(([name]) => !named.has(name)).map(([name, where]) => `${name} (in ${where})`)).toEqual([]);
    // Each with its licence's own text, and one Antogo may ship.
    for (const n of notices) { expect(n.wrong, n.title).toEqual([]); expect(n.text, n.title).toMatch(/copyright|permission|license/i); }
  }, 180_000);
});
