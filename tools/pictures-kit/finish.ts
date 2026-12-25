/**
 * Finishes and checks returned pictures (25 Dec 2026):
 *   node tools/pictures-kit/run.mjs finish <kit folder> [--from accepted|returned|<folder>] [--to <folder>] [exercise …]
 * Writes into <kit>/finished: <name>.png (1024, clear background, every moment of an exercise lined up), app/<name>.webp (768)
 * and app/<name>-s.webp (384, for lists), compare.png (guide beside result) and check.md (what to look at).
 */
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PILOT, moments } from './poses';
import { LETTER, SAID } from './words';
import { clearFloorLine, clearPatches, compare, cutOut, fit, HERE, overlap, placed, solid, steady, joinPlaces, type Look, type Mask, type Pic, type Place } from './picture';

const args = process.argv.slice(2), kit = resolve(args.shift()!), take = (n: string) => { const i = args.indexOf(n); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const from = take('--from') ?? 'accepted', src = existsSync(join(kit, from)) ? join(kit, from) : resolve(from), out = join(kit, take('--to') ?? 'finished'), DATA = resolve('tools/pictures-kit/data');
mkdirSync(join(out, 'app'), { recursive: true });
const joints = JSON.parse(readFileSync(join(DATA, 'joints.json'), 'utf8'));
const read = async (f: string): Promise<Pic> => { const { data, info } = await sharp(f).toColorspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, d: data }; };
const mask = async (n: string): Promise<Mask> => Uint8Array.from(await sharp(join(DATA, `${n}.png`)).toColourspace('b-w').raw().toBuffer(), (v) => (v > 60 ? 1 : 0));
const img = (p: Pic) => sharp(Buffer.from(p.d.buffer, p.d.byteOffset, p.d.byteLength), { raw: { width: p.w, height: p.h, channels: 4 } });
const T = 300, tile = async (input: Buffer | string, bg: string) => sharp({ create: { width: T, height: T, channels: 3, background: bg } }).composite([{ input: await sharp(input).resize(T, T).png().toBuffer() }]).png().toBuffer();
const label = (t: string, w = T) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="22"><text x="3" y="16" font-family="Arial" font-size="14" fill="#14181F">${t}</text></svg>`);
const WORD = { good: 'Matches its guide', look: 'Look closely', wrong: 'Probably wrong' }, md: string[] = [], layers: sharp.OverlayOptions[] = [], sizes: Array<[string, number, number]> = [];
let row = 0;
for (const p of PILOT) {
  if (args.length && !args.includes(p.id)) continue;
  const there = moments(p).map((m) => ({ m, name: `${p.id}-${LETTER[m]}`, file: ['png', 'webp', 'jpg'].map((x) => join(src, `${p.id}-${LETTER[m]}.${x}`)).find(existsSync) })).filter((x) => x.file);
  if (!there.length) continue;
  let first: Pic | undefined; const still = await mask(`${p.id}-still`);
  md.push(`## ${SAID[p.id].name}`, '');
  for (const { m, name, file } of there) {
    const guide = await mask(`${p.id}-${m}`), { pic, way } = cutOut(await read(file!)), line2 = way !== 'unknown' && clearFloorLine(pic), f = fit(guide, solid(pic)); let at: Place = f, moved = '';
    let done = placed(pic, at, 1024);
    if (first) { const s = steady(first, done, still), next = joinPlaces(at, s), m0 = solid(pic); if (s.after < s.before && overlap(guide, m0, next) > overlap(guide, m0, at) - 0.03) { at = next; done = placed(pic, at, 1024); moved = `, then moved ${Math.round(Math.hypot(s.x, s.y) * 1024)} pixels so that what stands still stays still`; } }
    const patches = way === 'white' || way === 'transparent' ? clearPatches(done, guide, ['ankleR', 'ankleL', 'toeR', 'toeL'].map((j) => joints[`${p.id}-${m}`].joints[j])) : 0; first ??= done;
    const look: Look = compare(done, guide, joints[`${p.id}-${m}`].joints, pic);
    const png = await img(done).png().toBuffer(); writeFileSync(join(out, `${name}.png`), png);
    await sharp(png).resize(768, 768, { kernel: 'lanczos3' }).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(join(out, 'app', `${name}.webp`)); await sharp(png).resize(384, 384, { kernel: 'lanczos3' }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(join(out, 'app', `${name}-s.webp`));
    const avif = (await sharp(png).resize(768, 768, { kernel: 'lanczos3' }).avif({ quality: 60, effort: 4 }).toBuffer()).length; sizes.push([name, statSync(join(out, 'app', `${name}.webp`)).size, avif]);
    md.push(`### ${name}: ${WORD[look.verdict]}`, '', `- It covers ${Math.round(look.match * 100)}% of the same area as its guide. Background: ${way}${patches ? `, and ${patches} shut-in white patch${patches > 1 ? 'es' : ''} cleared` : ''}${line2 ? ', and a copied floor line taken out' : ''}. Drawn ${Math.round(100 / at.s)}% of the size it came in${moved}.`, ...look.notes.map((n) => `- **${n}**`), ...(way === 'unknown' ? ['- **The background is not one plain color, so it was not removed.**'] : []), '', 'To look at by eye:', ...[...SAID[p.id].at[m]!, ...SAID[p.id].always, 'four fingers and a thumb on each hand, closed around what it holds', 'the same face, hair and clothes as on the character sheet'].map((x) => `- [ ] ${x}`), '');
    // Guide, result on the tile of the light look and of the dark look, and the guide's outline over the result.
    const line = new Uint8Array(256 * 256 * 4); for (let i = 257; i < 256 * 255; i++) if (guide[i] && !(guide[i - 1] && guide[i + 1] && guide[i - 256] && guide[i + 256])) line.set([214, 30, 90, 255], i * 4);
    const over = await sharp(await tile(png, '#EEF2F7')).composite([{ input: await sharp(line, { raw: { width: 256, height: 256, channels: 4 } }).resize(T, T).png().toBuffer() }]).png().toBuffer(), g = join(kit, 'pose', `${p.id}-${m}.png`), y = row * (T + 26);
    layers.push({ input: label(`${name}: ${WORD[look.verdict]}, ${Math.round(look.match * 100)}%`, 900), left: 4, top: y }, { input: await tile(g, '#fff'), left: 4, top: y + 22 }, { input: await tile(png, '#EEF2F7'), left: T + 10, top: y + 22 }, { input: await tile(png, '#D7DEE8'), left: 2 * T + 16, top: y + 22 }, { input: over, left: 3 * T + 22, top: y + 22 }); row++;
    console.log(`${name.padEnd(26)} ${look.verdict.padEnd(6)} match ${look.match.toFixed(2)} extra ${look.extra.toFixed(2)} missing ${look.missing.toFixed(2)} ${way} patches ${patches} blue ${look.blue} scale ${(1 / at.s).toFixed(2)}${moved}`);
  }
}
if (!row) { console.log(`No pictures found in ${src}`); process.exit(1); }
const mean = (k: 1 | 2) => sizes.reduce((s, x) => s + x[k], 0) / sizes.length, kb = (b: number) => (b / 1024).toFixed(0);
const per = `One picture at 768 pixels: ${kb(mean(1))} KB as WebP, ${kb(mean(2))} KB as AVIF. An exercise with three: ${kb(mean(1) * 3)} KB. All 187 exercises (136 with three pictures, 51 with one: 459 pictures): ${(mean(1) * 459 / 1048576).toFixed(1)} MB.`;
writeFileSync(join(out, 'check.md'), ['# Returned pictures against their pose guides', '', 'The computer compares outlines. It finds a wrong pose, a missing part, a turned view and a wrong blue. It cannot judge a hand or a face: the lists below are for that.', '', per, '', ...md].join('\n'));
const cap = ['Pose guide', 'Result, tile in light mode', 'Result, tile in dark mode', 'Guide drawn over the result'];
await sharp({ create: { width: 4 * T + 26, height: row * (T + 26) + 24, channels: 3, background: '#D7DBE2' } }).composite([...cap.map((t, i) => ({ input: label(t), left: 4 + i * (T + 6), top: 2 })), ...layers.map((l) => ({ ...l, top: l.top! + 22 }))]).png().toFile(join(out, 'compare.png'));
console.log(per);
