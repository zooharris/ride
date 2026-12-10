import { describe, expect, it } from 'vitest';
import { MAP_NOTICE, licenceProblems, noticesText, pkgOf, watchNotice } from './noticesPlugin';
import { readFileSync } from 'node:fs';

const pkg = (licence: string, files = ['LICENSE'], name = 'x') => ({ name, version: '1.0.0', licence, texts: files.map((file) => ({ file, text: `${name} license text` })) });

describe('which licenses Cockpit may ship', () => {
  it('the permissive ones pass', () => {
    for (const l of ['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1', '(MIT OR Apache-2.0)']) expect(licenceProblems(pkg(l)), l).toEqual([]);
  });
  it('copyleft, unknown and unstated licenses stop the build', () => {
    for (const l of ['GPL-3.0', 'LGPL-2.1', 'AGPL-3.0-only', 'GPL-2.0-or-later', 'SEE LICENSE IN LICENSE.txt', 'UNLICENSED', '']) expect(licenceProblems(pkg(l)).length, l).toBeGreaterThan(0);
  });
  it('a package with no license file stops the build, whatever it says of itself', () => {
    expect(licenceProblems(pkg('MIT', []))[0]).toMatch(/no license file/);
    expect(licenceProblems(pkg('MIT', ['NOTICE']))[0]).toMatch(/no license file/);
  });
});

describe('the notices text', () => {
  it('finds the package of a module in the bundle, scoped or not', () => {
    expect(pkgOf('/a/node_modules/maplibre-gl/dist/maplibre-gl.js')).toBe('maplibre-gl');
    expect(pkgOf('C:\\a\\node_modules\\@capacitor\\core\\dist\\index.js')).toBe('@capacitor/core');
    expect(pkgOf('/a/src/main.tsx')).toBeNull();
  });
  it('holds every package shipped, the shell with Cordova\'s notice, and the map\'s credits', () => {
    const text = noticesText([pkg('BSD-3-Clause', ['LICENSE.txt'], 'maplibre-gl'), pkg('MIT', ['LICENSE'], 'preact')], pkg('MIT', ['LICENSE'], '@capacitor/ios'), 'Apache License Version 2.0');
    for (const s of ['maplibre-gl 1.0.0', 'maplibre-gl license text', 'preact license text', '@capacitor/ios license text', 'Apache Cordova', 'Apache License Version 2.0', MAP_NOTICE]) expect(text).toContain(s);
    expect(MAP_NOTICE).toMatch(/OpenStreetMap contributors[\s\S]*Open Database License[\s\S]*openstreetmap\.org\/copyright/);
    expect(MAP_NOTICE).toMatch(/OpenMapTiles/);
    expect(MAP_NOTICE).toMatch(/OpenFreeMap/);
  });
});

describe('the Apple Watch app in the notices (10 Dec)', () => {
  it('credits the typeface the watch app carries, with its license, before the map', () => {
    const ofl = readFileSync('ios/App/Watch/Fonts/BarlowSemiCondensed-OFL.txt', 'utf8');
    expect(ofl).toContain('SIL Open Font License');
    const text = noticesText([], undefined, '', watchNotice(ofl));
    expect(text).toContain('The Apple Watch app includes the Barlow Semi Condensed typeface');
    expect(text.indexOf('The Apple Watch app')).toBeLessThan(text.indexOf(MAP_NOTICE));
    expect(noticesText([], undefined, '')).not.toContain('Apple Watch');
  });
});
