import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The word check in the suite (Build 1; tools/words.cjs). Stage 2 brought the count to zero: it fails on any passage
 * that uses a word Antogo no longer uses.
 */
const MUST_BE_ZERO = true;
interface Found { file: string; line: number; words: string[]; text: string }
const { scan, count, say, wordsIn, ACKNOWLEDGED } = createRequire(import.meta.url)('../tools/words.cjs') as { scan(root: string): Found[]; count(f: Found[]): { passages: number; words: Record<string, number> }; say(c: unknown): string; wordsIn(t: string): string[]; ACKNOWLEDGED: string };

describe('the word check', () => {
  it('finds no passage that uses a word Antogo no longer uses', () => {
    const found = scan(fileURLToPath(new URL('.', import.meta.url))), c = count(found);
    console.log(say(c));
    if (MUST_BE_ZERO) expect(found.map((x) => `${x.file}:${x.line} [${x.words.join(', ')}] ${x.text}`)).toEqual([]);
  }, 60_000);
  it('allows the one acknowledgement of the TrainingPeaks trademark, once', () => {
    const src = readFileSync(fileURLToPath(new URL('./ui/help/lessons/lessons.tsx', import.meta.url)), 'utf8');
    expect(src.split(ACKNOWLEDGED)).toHaveLength(2);
    expect(src.match(/normali[sz]ed/gi)).toHaveLength(1);
    expect(wordsIn(`It is ${ACKNOWLEDGED}.`)).toEqual([]);
    expect(wordsIn(`It is ${ACKNOWLEDGED}. Your Normalized Power was high.`)).toEqual(['Normalized']);
    expect(wordsIn('TrainingPeaks calls it Normalized Power®.')).toEqual(['Normalized']);
  });
  it('finds each word on a screen, and leaves alone code names, comments and exercise wording', () => {
    const found = scan(fileURLToPath(new URL('../tools/words-sample', import.meta.url)));
    expect(count(found).words).toEqual({ 'British spelling': 1, TSS: 1, Normalized: 1, NP: 1, IF: 1, 'Intensity Factor': 1, 'Training Stress': 1, 'Efficiency factor': 1, 'W′': 1, 'estimated (in a label)': 1, strap: 1 });
    expect(found).toHaveLength(11);
  });
});
