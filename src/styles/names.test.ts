import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The Lab's sheet and the main sheet are loaded together, so a name used in both styles both places.
// On 29 Nov 2026 the Records page's "rb" turned the ride screen (also "rb") into a grid and pushed its buttons off a phone.
// A name may be shared only on purpose, by being listed here.
const SHARED = ['brand', 'btn', 'dot', 'fold-head', 'fold-sum', 'main', 'nav', 'nav-sep', 'num', 'off', 'on', 'page-head', 'plan', 'progress', 'r', 'seg', 'side', 'side-foot', 'sm', 'th-row', 'wait', 'wc-sub', 'wide'];

function names(file: string): Set<string> {
  const css = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = new Set<string>();
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    if (m[1].trim().startsWith('@')) continue;
    for (const c of m[1].matchAll(/\.([a-zA-Z][\w-]*)/g)) out.add(c[1]);
  }
  return out;
}

describe('style names', () => {
  it('the Lab sheet and the main sheet share only the names listed', () => {
    const lab = names('./lab.css'), main = names('./global.css');
    expect([...lab].filter((n) => main.has(n)).sort()).toEqual(SHARED);
  });
});
