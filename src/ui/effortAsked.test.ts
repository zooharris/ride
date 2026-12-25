import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Third tester, fault 27 (25 Dec 2026): every ride opened on an effort of 3, so one press recorded a rating nobody gave. */
it('the effort of a session logged by hand starts empty, and Mark done records nothing until it is chosen', () => {
  const src = readFileSync('src/ui/SessionLog.tsx', 'utf8');
  expect(src).toMatch(/\[rpe, setRpe\] = useState<number \| undefined>\(undefined\)/);
  expect(src).toMatch(/async function done\(\) \{\s*if \(!rpe\) \{ setMsg\(EFFORT_MISSING\); return; \}/);
});
