import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOPICS, wordsOf, type Item } from './text';

/** The rules of Help that can be checked by reading (23 Dec 2026). The banned words are src/words.test.ts's. */
const both = (x: Item) => [...new Set([wordsOf(x, true), wordsOf(x, false)].filter((t): t is string => t != null))];
const every = TOPICS.flatMap((t) => t.items.flatMap(both).map((text) => ({ where: t.title, text })));
const pictures = TOPICS.flatMap((t) => t.items.flatMap((x) => (typeof x !== 'string' && 'picture' in x ? [x.picture] : [])));
const drawn = readFileSync(new URL('./pictures.tsx', import.meta.url), 'utf8');
const all = [...every.map((x) => x.text), drawn].join('\n');

describe('Help', () => {
  it('is written in whole sentences', () => {
    expect(every.filter((x) => !/^[A-Z“+0-9]/.test(x.text) || !(/[.?!]$/.test(x.text) || x.text.endsWith('openstreetmap.org/copyright'))).map((x) => x.text)).toEqual([]);
  });
  it('names Normalized Power once, with whose trademark it is', () => {
    expect(all.match(/Normalized/g)).toHaveLength(1);
    expect(all).toContain('Normalized Power (a trademark of TrainingPeaks)');
  });
  it('calls the folder "your Antogo folder", introduced once where it is set up', () => {
    const says = every.filter((x) => /folder/i.test(x.text));
    expect(says.filter((x) => /which is a folder you choose in your own cloud storage, such as iCloud Drive or Dropbox/.test(x.text)).map((x) => x.where)).toEqual(['Working with Antogo']);
    expect(all).not.toMatch(/(shared|one) folder|the folder|(?<!Antogo )your folder|an Antogo folder/i);
  });
  it('has at most four pictures, each once, with a caption that says what it shows', () => {
    expect(pictures.slice().sort()).toEqual(['effectivePower', 'stepSoFar', 'swipes', 'watch']);
    const captions = [...drawn.matchAll(/\n\s+\}\}>\n([\s\S]*?)<\/Picture>/g)].map((m) => m[1].trim());
    expect(captions).toHaveLength(pictures.length);
    for (const c of captions) { expect(c.length).toBeGreaterThan(30); expect(c).toMatch(/\.$/); }
  });
  it('speaks of Antogo\'s plan only to a rider who has connected it', () => {
    const alone = TOPICS.filter((t) => t.title !== 'Working with Antogo').flatMap((t) => t.items.map((x) => wordsOf(x, false) ?? ''));
    expect(alone.filter((t) => /Antogo has planned|send it to Antogo|from Antogo,/.test(t))).toEqual([]);
  });
});
