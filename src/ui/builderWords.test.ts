import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { missingWords } from './builderWords';

/** Fault 43: the builders' Save was gray, with no word that a name was needed. */
it('a builder whose Save is pressed too soon says what is missing', () => {
  expect(missingWords('run', '  ')).toBe('Not saved yet: this run needs a name.');
  expect(missingWords('session', '', 'an exercise')).toBe('Not saved yet: this session needs a name and an exercise.');
  expect(missingWords('workout', 'Hills')).toBeUndefined();
  for (const f of ['Builder', 'RunBuilder', 'SessionBuilder']) expect(readFileSync(`src/ui/screens/${f}.tsx`, 'utf8')).not.toMatch(/disabled=\{[^}]*name\.trim/);
});
