/**
 * Open-source notices, made at every build from what that build actually ships (24 Nov 2026).
 *
 * The pages' own bundle is read for the packages it holds; to those are added what the bundle takes in by other
 * routes (the typeface, from the stylesheet; the offline support of the web version, with what it depends on), and the
 * packages already packed inside one of those (24 Dec 2026: MapLibre comes built, with some twenty others in it), read
 * from the source map each comes with. Each package's licence text,
 * and any NOTICE file it ships, go into notices.txt, which Settings, About and legal shows. The iPhone and iPad app's
 * shell and the Mac app's engine have their own files, notices-ios.txt and notices-mac.txt.
 *
 * The build stops if a shipped package has no licence file, or carries a licence that isn't on the list below:
 * copyleft licences (GPL, LGPL, AGPL and the like) sit badly with the App Store's terms and with Antogo's own.
 * (Garmin's FIT SDK is used only by Antogo's tests, to cross-check its own reader and writer of ride files; it is not
 * in the pages and so not here. Were it ever imported by the app, its licence is not on the list and the build stops.)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const ALLOWED = new Set(['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1']);
/** Taken into the pages other than through the bundle's imports. */
const ALSO_SHIPPED = ['@fontsource-variable/archivo', 'workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-expiration', 'workbox-cacheable-response', 'workbox-window'];

const NM = join(process.cwd(), 'node_modules');

export interface Pkg { name: string; version: string; licence: string; texts: Array<{ file: string; text: string }> }

/**
 * Packed inside another package's built file and not installed beside it, so its licence cannot be read here: the
 * licence it names in the npm registry (looked up 24 Dec 2026), with that licence's text from a package that is here.
 */
const NOT_INSTALLED: Record<string, { version: string; licence: string; textFrom: string; note: string }> = {
  'safari-14-idb-fix': { version: '3.0.0', licence: 'Apache-2.0', textFrom: 'dexie', note: 'Part of Dexie\'s built file. Its package names the Apache License 2.0, reproduced below.' },
};

/** `from`: the folder of the package that holds this one, which may carry its own version of it. */
function readPkg(name: string, from?: string): Pkg {
  const dir = dirOf(name, from), absent = NOT_INSTALLED[name];
  if (absent && !existsSync(join(dir, 'package.json'))) {
    const licence = readPkg(absent.textFrom).texts.find((t) => /^licen/i.test(t.file))!;
    return { name, version: absent.version, licence: absent.licence, texts: [{ file: licence.file, text: `${absent.note}\n\n${licence.text}` }] };
  }
  const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string | { type?: string } };
  const licence = typeof json.license === 'string' ? json.license : json.license?.type ?? '';
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|copyrightnotice)(\.(md|txt))?$/i.test(f)).sort();
  const texts = files.map((f) => ({ file: f, text: readFileSync(join(dir, f), 'utf8').trim() }));
  // A package that keeps its licence, in full, only in its README (murmurhash-js).
  if (!texts.some((t) => /^(licen[cs]e|copying)/i.test(t.file)) && existsSync(join(dir, 'README.md'))) {
    const said = /^#+\s*Licen[cs]e.*$[\s\S]*/im.exec(readFileSync(join(dir, 'README.md'), 'utf8'))?.[0] ?? '';
    if (/copyright/i.test(said) && /permission/i.test(said)) texts.push({ file: 'LICENSE, from its README', text: said.replace(/^#+.*\n/, '').trim() });
  }
  return { name, version: json.version, licence, texts };
}
const dirOf = (name: string, from?: string): string => { const own = from && join(from, 'node_modules', name); return own && existsSync(join(own, 'package.json')) ? own : join(NM, name); };
const last = (path: string): string | null => { const all = [...path.replace(/\\/g, '/').matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)]; return all.length ? all[all.length - 1][1] : null; };

/** The packages packed inside a package's own built file, by the source map beside it. */
function packedIn(dir: string): string[] {
  const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { main?: string; module?: string };
  const out = new Set<string>();
  for (const f of [json.module, json.main]) {
    const map = f && join(dir, `${f}.map`);
    if (!map || !existsSync(map)) continue;
    for (const s of (JSON.parse(readFileSync(map, 'utf8')) as { sources?: string[] }).sources ?? []) { const n = last(s); if (n) out.add(n); }
  }
  return [...out];
}

/** Every package that ships, from those the pages take in: with what each has packed inside it, and what the offline support depends on. */
export function shippedPackages(taken: Iterable<string>): Pkg[] {
  const out = new Map<string, Pkg>(), todo: Array<{ name: string; from?: string }> = [...taken].map((name) => ({ name }));
  while (todo.length) {
    const { name, from } = todo.pop()!, dir = dirOf(name, from), p = readPkg(name, from), id = `${p.name}@${p.version}`;
    if (out.has(id)) continue;
    out.set(id, p);
    if (!existsSync(join(dir, 'package.json'))) continue;
    todo.push(...packedIn(dir).filter((n) => n !== name).map((n) => ({ name: n, from: dir })));
    if (name.startsWith('workbox-')) todo.push(...Object.keys((JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { dependencies?: object }).dependencies ?? {}).filter((n) => !n.startsWith('@types/')).map((n) => ({ name: n, from: dir })));
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** The problems with one package's licence, in words; empty when it is fine to ship. */
export function licenceProblems(p: Pkg): string[] {
  const out: string[] = [];
  if (!p.texts.some((t) => /^(licen[cs]e|copying)/i.test(t.file))) out.push(`${p.name} ships no licence file`);
  const ids = p.licence.replace(/[()]/g, ' ').split(/\s+(?:OR|AND)\s+|\s+/).filter(Boolean);
  if (!ids.length || !ids.some((id) => ALLOWED.has(id))) out.push(`${p.name} is licensed "${p.licence || 'unstated'}", which is not on the list of licences Antogo may ship`);
  if (/GPL/i.test(p.licence)) out.push(`${p.name} carries a copyleft licence (${p.licence})`);
  return out;
}

function noticeText(title: string, intro: string, pkgs: Pkg[]): string {
  const rule = '='.repeat(72);
  return [title, '', intro, '', ...pkgs.flatMap((p) => [rule, `${p.name} ${p.version}`, `Licence: ${p.licence}`, '', ...p.texts.flatMap((t) => [t.text, ''])])].join('\n');
}

const pkgOf = (id: string): string | null => {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'));
  return m ? m[1] : null;
};

const APACHE_CORDOVA_NOTICE = `Apache Cordova
Copyright 2012 The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (http://www.apache.org/).`;

/** The packages whose notices the pages carry, from the modules a build put in them. */
export function pagePackages(moduleIds: Iterable<string>): Pkg[] {
  const names = new Set<string>(ALSO_SHIPPED.filter((n) => existsSync(join(NM, n, 'package.json'))));
  for (const id of moduleIds) { const n = pkgOf(id); if (n) names.add(n); }
  return shippedPackages(names);
}

export function noticesPlugin(): Plugin {
  return {
    name: 'antogo-notices',
    apply: 'build',
    generateBundle() {
      const pkgs = pagePackages(this.getModuleIds());
      const problems = pkgs.flatMap(licenceProblems);
      if (problems.length) this.error(`Open-source licence check failed:\n- ${problems.join('\n- ')}`);
      this.emitFile({
        type: 'asset', fileName: 'notices.txt',
        source: noticeText('Antogo: open-source and third-party notices', 'The pages of Antogo, in every version (in a browser, for the Mac, and for iPhone and iPad), include the following software, each under its own licence, reproduced below. The maps are drawn by MapLibre (below) from map tiles served by OpenFreeMap (openfreemap.org). The map data is © OpenStreetMap contributors, available under the Open Database Licence (openstreetmap.org/copyright); the tiles follow the OpenMapTiles schema, © OpenMapTiles (openmaptiles.org). The map\'s lettering is Noto Sans, under the SIL Open Font License, fetched with the map and not part of the app.', pkgs),
      });
      // iPhone and iPad: the shell the pages run in. Its Cordova-compatibility part comes from Apache Cordova.
      const ios = readPkg('@capacitor/ios');
      const dexie = readPkg('dexie');   // its LICENSE is the Apache License 2.0's full text
      const apache = dexie.texts.find((t) => /^licen/i.test(t.file))?.text ?? '';
      this.emitFile({
        type: 'asset', fileName: 'notices-ios.txt',
        source: [noticeText('Antogo for iPhone and iPad: the app\'s shell', 'The iPhone and iPad app runs Antogo\'s pages inside Capacitor, under its own licence, reproduced below.', [ios]), '='.repeat(72), 'CapacitorCordova (part of Capacitor) includes code from Apache Cordova, licensed under the Apache License 2.0:', '', APACHE_CORDOVA_NOTICE, '', apache].join('\n'),
      });
      const electron = readPkg('electron');
      this.emitFile({
        type: 'asset', fileName: 'notices-mac.txt',
        source: noticeText('Antogo for the Mac: the app\'s engine', 'The Mac app runs Antogo\'s pages inside Electron, which includes Chromium and Node.js. Electron\'s licence is reproduced below; the licences of Chromium and its many parts are in the full list the app opens from Settings, About and legal.', [electron]),
      });
    },
  };
}
