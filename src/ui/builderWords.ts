/** What a builder says when Save is pressed too soon (25 Dec 2026: its Save was gray, with no word that a name was needed). */
export function missingWords(what: 'workout' | 'run' | 'session', name: string, step?: 'a step' | 'an exercise' | 'a stretch'): string | undefined {
  const needs = [!name.trim() && 'a name', step].filter(Boolean);
  return needs.length ? `Not saved yet: this ${what} needs ${needs.join(' and ')}.` : undefined;
}
