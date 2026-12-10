/**
 * Antogo Cockpit's open-source notices, made at every build from what that build actually ships (9 Dec 2026, brief part 2;
 * the same way as the Antogo platform's, scripts/noticesPlugin.ts on its main line, 24 Nov).
 *
 * The pages' own bundle is read for the packages it holds; to those are added what reaches the pages by other routes
 * (the typefaces, from the stylesheet) and the iPhone app's shell (Capacitor, whose Cordova part comes from Apache
 * Cordova). Each package's licence text, and any NOTICE file it ships, go into notices.txt, which the Open-source notices
 * page shows (Help and Settings). The map's data and the typeface the map draws its names in are not shipped in the app:
 * they are fetched while the map is used, and are credited in their own section.
 *
 * The build stops if a shipped package has no licence file, or carries a licence that isn't on the list below: copyleft
 * licences (GPL, LGPL, AGPL and the like) sit badly with the App Store's terms and with Antogo's own.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const ALLOWED = new Set(['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1']);
/** Taken into the pages other than through the bundle's script imports (the typefaces come in through the stylesheet). */
const ALSO_SHIPPED = ['@fontsource-variable/inter', '@fontsource/barlow-semi-condensed'];
/** The iPhone app's shell, which the pages run inside. */
const SHELL = '@capacitor/ios';

const NM = join(process.cwd(), 'node_modules');

export interface Pkg { name: string; version: string; licence: string; texts: Array<{ file: string; text: string }> }

function readPkg(name: string): Pkg {
  const dir = join(NM, name);
  const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string | { type?: string } };
  const licence = typeof json.license === 'string' ? json.license : json.license?.type ?? '';
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|copyrightnotice)(\.(md|txt))?$/i.test(f)).sort();
  return { name, version: json.version, licence, texts: files.map((f) => ({ file: f, text: readFileSync(join(dir, f), 'utf8').trim() })) };
}

/** The problems with one package's licence, in words; empty when it is fine to ship. */
export function licenceProblems(p: Pkg): string[] {
  const out: string[] = [];
  if (!p.texts.some((t) => /^(licen[cs]e|copying)/i.test(t.file))) out.push(`${p.name} ships no license file`);
  const ids = p.licence.replace(/[()]/g, ' ').split(/\s+(?:OR|AND)\s+|\s+/).filter(Boolean);
  if (!ids.length || !ids.some((id) => ALLOWED.has(id))) out.push(`${p.name} is licensed "${p.licence || 'unstated'}", which is not on the list of licenses Antogo may ship`);
  if (/GPL/i.test(p.licence)) out.push(`${p.name} carries a copyleft license (${p.licence})`);
  return out;
}

/** The package a module of the bundle belongs to, from its path ("…/node_modules/@scope/name/…"). */
export const pkgOf = (id: string): string | null => {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'));
  return m ? m[1] : null;
};

/** A rule between packages, short enough to stay on one line on the narrowest phone. */
const RULE = '='.repeat(30);
const section = (pkgs: Pkg[]) => pkgs.flatMap((p) => [RULE, `${p.name} ${p.version}`, `License: ${p.licence}`, '', ...p.texts.flatMap((t) => [t.text, ''])]);

const APACHE_CORDOVA_NOTICE = `Apache Cordova
Copyright 2012 The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (http://www.apache.org/).`;

/** The map's data and the typeface its names are drawn in: fetched while the map is used, credited as their terms ask. */
export const MAP_NOTICE = [
  RULE,
  'Map data and map tiles (fetched while a map is shown; not part of the app)',
  '',
  'Map data © OpenStreetMap contributors. The data is available under the Open Database License (ODbL) 1.0:',
  'https://www.openstreetmap.org/copyright',
  '',
  'The map tiles follow the OpenMapTiles schema. © OpenMapTiles (https://openmaptiles.org), used under CC-BY 4.0.',
  '',
  'The map tiles and the typeface of the map\'s names are served by OpenFreeMap (https://openfreemap.org).',
  'The map\'s names are drawn in Noto Sans, © The Noto Project Authors, under the SIL Open Font License 1.1.',
  '',
].join('\n');

/** The whole notices text, from the packages the pages ship, the shell and the Apache License's text for Cordova's part. */
/** The Apple Watch app (10 Dec): the typeface files it carries, with their license. */
export const watchNotice = (ofl: string) => [
  RULE, 'The Apple Watch app', '',
  'The Apple Watch app includes the Barlow Semi Condensed typeface (Medium, SemiBold and Bold), © 2017 The Barlow Project Authors (https://github.com/jpt/barlow), under the SIL Open Font License 1.1, reproduced below.', '',
  ofl.trim(), '',
].join('\n');

export function noticesText(pkgs: Pkg[], shell: Pkg | undefined, apache: string, watch?: string): string {
  return [
    'Antogo Cockpit: open-source and third-party notices',
    '',
    'Antogo Cockpit includes the following software, each under its own license, reproduced below.',
    '',
    ...section(pkgs),
    ...(shell ? [
      RULE, 'The iPhone app\'s shell', '',
      'The app runs its pages inside Capacitor, under its own license, reproduced below. CapacitorCordova (part of Capacitor) includes code from Apache Cordova, licensed under the Apache License 2.0.', '',
      ...section([shell]),
      APACHE_CORDOVA_NOTICE, '', apache, '',
    ] : []),
    ...(watch ? [watch] : []),
    MAP_NOTICE,
  ].join('\n');
}

export function noticesPlugin(): Plugin {
  return {
    name: 'antogo-cockpit-notices',
    apply: 'build',
    generateBundle() {
      const names = new Set<string>(ALSO_SHIPPED.filter((n) => existsSync(join(NM, n, 'package.json'))));
      for (const id of this.getModuleIds()) { const n = pkgOf(id); if (n) names.add(n); }
      const pkgs = [...names].sort().map(readPkg);
      const shell = existsSync(join(NM, SHELL, 'package.json')) ? readPkg(SHELL) : undefined;
      const problems = [...pkgs, ...(shell ? [shell] : [])].flatMap(licenceProblems);
      if (problems.length) this.error(`Open-source license check failed:\n- ${problems.join('\n- ')}`);
      // The Apache License 2.0's full text, for Cordova's part of the shell: taken from a package that ships it whole
      // (TypeScript, used to build the app; it is not itself in the app).
      const ts = existsSync(join(NM, 'typescript', 'package.json')) ? readPkg('typescript') : undefined;
      const apache = ts?.texts.find((t) => /^licen/i.test(t.file))?.text ?? '';
      if (shell && !/Apache License/i.test(apache)) this.error('Open-source notices: the Apache License text for Capacitor\'s Cordova part could not be found.');
      const ofl = join(process.cwd(), 'ios/App/Watch/Fonts/BarlowSemiCondensed-OFL.txt');
      const watch = existsSync(ofl) ? watchNotice(readFileSync(ofl, 'utf8')) : undefined;
      this.emitFile({ type: 'asset', fileName: 'notices.txt', source: noticesText(pkgs, shell, apache, watch) });
    },
  };
}
