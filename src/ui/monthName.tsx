/**
 * A session's name in a day of the month (25 Dec 2026). A day is 45 points wide inside on an iPhone and about 67 on an
 * upright iPad, and a word wider than that was cut wherever the line ended ("Threshol / d", "Calfpastur / e"). A name goes
 * whole where it fits (global.css, .mi-name); a word too wide for the whole day is divided between two syllables, with a
 * hyphen, by a soft hyphen that shows only where the line does end there.
 */
/** The width of a letter in the app's typeface, as a share of the type's size. */
const EM: Record<string, number> = { f: .27, i: .23, j: .22, l: .23, r: .33, t: .3, m: .86, w: .72, c: .52, k: .51, s: .51, v: .5, x: .51, y: .5, z: .5, I: .27, L: .54, J: .56, M: .85, W: .92, G: .8, O: .79, Q: .79 };
const wide = (w: string) => [...w].reduce((s, c) => s + (EM[c] ?? (c >= 'A' && c <= 'Z' ? .7 : .56)), 0);
/** Wider than an upright iPad's day, and than an iPhone's or the smallest iPad's. */
const PAD = 5.5, PHONE = 4.5;
/** What the bar beside a session that is not a ride takes of the day (26 Dec 2026: "shoulders" was cut before its last letter). */
const BAR = .3;
const ENDING = /(burg|ville|town|wood|ford|field|pasture|head|lark|green|water|port|brook|ridge|land|chester|downe|mede|yard|back|market|haven|strings|weight|bells|fence|bend)\W*$/;
const VOWEL = /[aeiouy]/i, PAIR = /^(th|sh|ch|ck|ph|gh|wh|qu|[bcdfgpt]r|[bcfgp]l)$/i;

/** Where a word divides: before a well-known ending, else between syllables nearest its middle. At least three letters stay on each side. */
export function divides(word: string): number | undefined {
  const end = word.search(ENDING);
  if (end >= 3) return end;
  const n = word.replace(/\W+$/, '').length;
  let best: number | undefined;
  for (let i = 3; i <= n - 3; i++) {
    const a = word[i - 1], b = word[i], after = word[i + 1];
    // Before a consonant that begins a syllable, alone or as a pair said together ("pr"); such a pair is never parted.
    const begins = !VOWEL.test(b) && (VOWEL.test(after) || (PAIR.test(b + after) && VOWEL.test(word[i + 2] ?? '')));
    const between = begins && !PAIR.test(a + b) && (VOWEL.test(a) || VOWEL.test(word[i - 2]));
    if (between && (best == null || Math.abs(i - n / 2) < Math.abs(best - n / 2))) best = i;
  }
  return best;
}

export function MonthName({ name, bar = false }: { name: string; /** A session with a bar at its side: all but rides. */ bar?: boolean }) {
  // One piece inside its box: the box shows five lines at most, and would lay out each loose word as a row of its own.
  return <span class="mn-in">{name.split(/(\s+)/).map((w, k) => {
    const size = wide(w), at = size > PHONE - (bar ? BAR : 0) ? divides(w) : undefined;
    return at == null ? w : <span key={k}>{w.slice(0, at)}<i class={size > PAD ? 'shy' : 'shy narrow'}>{'\u00AD'}</i>{w.slice(at)}</span>;
  })}</span>;
}
