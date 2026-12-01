import { describe, expect, it } from 'vitest';
import { LAB_FAMILIES } from '../../engine/lab';
import { LAB_CHARTS } from './charts';

// 30 Nov 2026: the Lab had two tiles named "Durability", a family of single measures and the page built for the subject.
describe('the Lab names each thing once', () => {
  it('no family and no page share a name, and none differs only by its capitals or a plural', () => {
    const plain = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const names = [...LAB_FAMILIES.map((f) => f.name), ...LAB_CHARTS.map((c) => c.name)];
    const seen = new Map<string, string>();
    for (const n of names) { const k = plain(n); expect(seen.get(k), `"${n}" and "${seen.get(k)}"`).toBeUndefined(); seen.set(k, n); }
  });
});
