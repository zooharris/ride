import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The word check in Cockpit's suite (Build 1, Stage 4): no text a rider can read uses a word Antogo no longer uses. The
 * check itself is Antogo's own (scripts/words.cjs, the same file as its tools/words.cjs; scripts/drift.mjs compares
 * them). The watch app, its tile and the iPhone's own side are Swift, so their quoted texts are read here.
 */
interface Found { file: string; line: number; words: string[]; text: string }
const { scan, wordsIn } = createRequire(import.meta.url)('../scripts/words.cjs') as { scan(root: string): Found[]; wordsIn(text: string): string[] };
const filesIn = (d: string, ext: RegExp): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? filesIn(p, ext) : ext.test(p) ? [p] : []; });
/** The quoted texts of a Swift file, with its comments taken out. */
export const swiftTexts = (src: string): string[] => [...src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"])\/\/.*$/gm, '$1').matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1]);

describe('the word check', () => {
  it('finds no banned word in Cockpit\'s screens, Help and shared code', () => {
    expect(scan('src').map((x) => `${x.file}:${x.line} [${x.words.join(', ')}] ${x.text}`)).toEqual([]);
  }, 60_000);
  it('nor in the Swift code of the watch app, its tile and the iPhone\'s own side, nor in what iOS asks the rider', () => {
    const swift = ['Watch', 'Tile', 'App'].flatMap((d) => filesIn(`ios/App/${d}`, /\.swift$/));
    expect(swift.length).toBeGreaterThan(15);
    const bad = swift.flatMap((f) => swiftTexts(readFileSync(f, 'utf8')).flatMap((t) => { const w = wordsIn(t); return w.length ? [`${f} [${w.join(', ')}] ${t}`] : []; }));
    const asked = filesIn('ios/App', /Info\.plist$/).filter((f) => !f.includes('/public/')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<string>([^<]*)<\/string>/g)].filter((m) => wordsIn(m[1]).length).map((m) => `${f} ${m[1]}`));
    expect([...bad, ...asked]).toEqual([]);
  });
  it('would find one in either', () => {
    expect(swiftTexts('Text("Your NP") // "IF"\n/* "TSS" */ let u = "https://a.b"')).toEqual(['Your NP', 'https://a.b']);
    expect(wordsIn('Your NP')).toEqual(['NP']); expect(wordsIn('IF')).toEqual(['IF']); expect(wordsIn('Int.')).toEqual([]);
  });
});
