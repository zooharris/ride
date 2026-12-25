import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Third tester, fault 29 (25 Dec 2026): "Cancel 'Club Century'?" had the buttons "Cancel" and "OK", and pressing Cancel
 * kept the plan. Every question the app asks names what its button does.
 */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(dir, f.name)] : []));
const asked = files('src').filter((f) => !f.endsWith('ask.tsx')).flatMap((f) => {
  const src = readFileSync(f, 'utf8');
  if (!/from '[^']*\/ask'/.test(src)) return [];
  // Up to the end of the statement: the question, then the words of its buttons.
  return [...src.matchAll(/await ask\((.*)$/gm)].map((m) => ({ at: `${f}: ${m[1].slice(0, 60)}`, text: m[1] }));
});

describe('the questions the app asks', () => {
  it('are found', () => expect(asked.length).toBeGreaterThan(30));
  it('each name the button that goes ahead, and never call it OK', () => {
    expect(asked.filter((q) => !/\{ ok: /.test(q.text) || /ok: ['"`]OK\b/.test(q.text)).map((q) => q.at)).toEqual([]);
  });
  it('about cancelling something never have a button that says only Cancel', () => {
    const cancelling = asked.filter((q) => /^['"`]Cancel/.test(q.text));
    expect(cancelling).toHaveLength(2);
    expect(cancelling.filter((q) => !/cancel: 'Keep the plan'/.test(q.text)).map((q) => q.at)).toEqual([]);
  });
});
