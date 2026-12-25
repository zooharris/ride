import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dropSetup, keepSetup, keptSetup, type SetupKept } from './setupKept';
import { takeAfterReload, toastAfterReload } from './Toast';
import { restoreDone } from '../data/restoreWords';

const store = new Map<string, string>();
vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
beforeEach(() => store.clear());

/** Third tester, fault 41 (25 Dec 2026): a reload during set-up emptied the page and went back to the first screen. */
describe('set-up, loaded again', () => {
  const typed = { step: 'review', p: { name: 'Dan', birthYear: 1980 }, boxes: { ftp: { value: 250, source: 'typed' } }, answered: { ftp: true }, hours: 6, hasPower: true, found: null, hints: null } as unknown as SetupKept;
  it('opens as it was left', () => { keepSetup(typed); expect(keptSetup()).toEqual(typed); });
  it('keeps nothing but the answers: a key on the page never goes with them', () => {
    keepSetup({ ...typed, creds: { apiKey: 'secret' } } as never);
    expect([...store.values()].join()).not.toContain('secret');
    expect(readFileSync('src/ui/screens/Onboarding.tsx', 'utf8')).not.toMatch(/keepSetup\([^;]*creds/);
  });
  it('is forgotten once set-up is over, and nothing kept that cannot be read stops it', () => {
    keepSetup(typed); dropSetup(); keepSetup(typed); expect([store.size, keptSetup()]).toEqual([0, null]);
    store.set('antogo.setup.1', '{'); expect(keptSetup()).toBeNull();
  });
  it('is used by set-up, and let go when it finishes and when a backup is restored instead', () => {
    const src = readFileSync('src/ui/screens/Onboarding.tsx', 'utf8');
    expect(src).toContain('useState(keptSetup)');
    expect(src.match(/dropSetup\(\);/g)).toHaveLength(3);
  });
});

/** Fault 42: a backup and a restore both worked, and nothing said so: the message went with the page it was on. */
describe('what is said once a restore has finished', () => {
  it('is said after the page has loaded again, once', () => {
    toastAfterReload({ ok: true, text: restoreDone({ workouts: 1, planned: 40 }) });
    expect(takeAfterReload()).toEqual({ ok: true, text: 'The restore is finished: 1 workout and 40 planned sessions are back.' });
    expect(takeAfterReload()).toBeNull();
    expect(restoreDone({ workouts: 0, planned: 0 })).toBe('The restore is finished.');
  });
  it('and every restore that loads the page again leaves one', () => {
    for (const f of ['Settings', 'Onboarding']) expect(readFileSync(`src/ui/screens/${f}.tsx`, 'utf8')).toMatch(/toastAfterReload\(\{ ok: true, text: restoreDone\(/);
  });
});
