/**
 * A data color, as the color of words (25 Dec 2026). The colors of the charts are chosen to be seen as lines, bars and
 * tints, which need less contrast than letters do. Where words take one of them they take its text version: the same
 * color, moved the smallest step that reads at 4.5 to 1 (global.css, lab.css and season.ts hold them). Where a color
 * reads as it is, it has no text version and is used unchanged.
 */
const version = (c: string, v: 't' | 'w' | 's'): string => c.replace(/^var\((--[\w-]+)\)$/, `var($1-${v}, var($1))`);
/** Words on a panel or on a chart's own ground. */
export const asText = (c: string): string => version(c, 't');
/** Words on a pale wash of the same color: a pill, a tag. */
export const onWash = (c: string): string => version(c, 'w');
/** Words on a band of the same color: a zone across a chart. */
export const onBand = (c: string): string => version(c, 's');
