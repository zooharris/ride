import { execSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { DAYS_NOTE } from './dataWords';

/** Fault 37: Settings said that a plan does not use these days, only when none was chosen; Help said that rides are planned only on them. */
it('the days a rider can ride are used by nothing, as Settings and Help say', () => {
  expect(DAYS_NOTE).toMatch(/nothing in Antogo uses them/);
  const uses = execSync(String.raw`grep -rlE "\b(p|profile|rider|q)\??\.rideDays" src --include=*.ts --include=*.tsx`).toString().trim().split('\n').filter((f) => !/\.test\./.test(f)).sort();
  // Settings shows them; known.ts clears days that Antogo itself had once filled in; planner input of the same name is the days in the plan's own week.
  expect(uses).toEqual(['src/engine/known.ts', 'src/ui/screens/Settings.tsx']);
});
