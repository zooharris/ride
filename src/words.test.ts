import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The word check in the suite (Build 1, Stage 0; tools/words.cjs). It REPORTS how many passages still use a word
 * Antogo no longer uses, and fails only if the check itself stops working. Stage 2 brings the count to zero: set
 * MUST_BE_ZERO to true then, and it fails on any that is left or comes back.
 */
const MUST_BE_ZERO = false;
interface Found { file: string; line: number; words: string[]; text: string }
const { scan, count, say } = createRequire(import.meta.url)('../tools/words.cjs') as { scan(root: string): Found[]; count(f: Found[]): { passages: number; words: Record<string, number> }; say(c: unknown): string };

describe('the word check', () => {
  it('reports the passages that use a word Antogo no longer uses', () => {
    const found = scan(fileURLToPath(new URL('.', import.meta.url))), c = count(found);
    console.log(say(c));
    if (MUST_BE_ZERO) expect(found.map((x) => `${x.file}:${x.line} [${x.words.join(', ')}] ${x.text}`)).toEqual([]);
  }, 60_000);
  it('finds each word on a screen, and leaves alone code names, comments and exercise wording', () => {
    const found = scan(fileURLToPath(new URL('../tools/words-sample', import.meta.url)));
    expect(count(found).words).toEqual({ TSS: 1, Normalized: 1, NP: 1, IF: 1, 'Intensity Factor': 1, 'Training Stress': 1, 'Efficiency factor': 1, 'W′': 1, 'estimated (in a label)': 1, strap: 1 });
    expect(found).toHaveLength(10);
  });
});
