// Publishing without the watch-face tile (11 Dec 2026): run on the publishing machine only when asked
// (publish.yml, input "without_tile"). It takes the tile out of the watch app's build (its embedding and its place among
// the watch app's dependencies) and the App Group out of the watch app's entitlements, which gives the signing that
// build 59 had. The tile's own files stay in the project, unbuilt; nothing in the repository is changed by a run.
import { readFileSync, writeFileSync } from 'node:fs';

/** The project and entitlements without the tile. Pure, for the tests. */
export function withoutTile(pbxproj, entitlements) {
  const project = pbxproj
    .split('\n')
    .filter((l) => !/^\t{4}[0-9A-F]{24} \/\* (Embed Foundation Extensions|PBXTargetDependency) \*\/,$/.test(l) || !isTileLine(pbxproj, l))
    .join('\n');
  const ent = entitlements.replace(/\s*<key>com\.apple\.security\.application-groups<\/key>\s*<array>[\s\S]*?<\/array>/, '');
  return { project, ent };
}

/** A list line naming the tile's embedding phase or its dependency (the dependency whose target is CockpitTile). */
function isTileLine(pbxproj, line) {
  const id = line.trim().slice(0, 24);
  if (line.includes('Embed Foundation Extensions')) return true;
  const dep = new RegExp(`\\t\\t${id} /\\* PBXTargetDependency \\*/ = \\{[^}]*target = [0-9A-F]{24} /\\* CockpitTile \\*/`);
  return dep.test(pbxproj);
}

if (process.argv[1] && process.argv[1].endsWith('withoutTile.mjs')) {
  const p = 'ios/App/App.xcodeproj/project.pbxproj', e = 'ios/App/Watch/Watch.entitlements';
  const out = withoutTile(readFileSync(p, 'utf8'), readFileSync(e, 'utf8'));
  writeFileSync(p, out.project);
  writeFileSync(e, out.ent);
  console.log('The watch-face tile is left out of this build, and the App Group with it.');
}
