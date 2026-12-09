import { describe, expect, it } from 'vitest';
import { HEALTH_WORDS, HealthSaver, healthDue, healthRide, type HealthAllowed, type HealthPort } from './health';
import type { RideRecord } from './engine/recorder';
import { SETUP_KEYS } from './setupBackup';
import { defaults, loadSettings } from './settings';
import { THRESHOLDS } from './engine/thresholds';

/** A ride of `secs` seconds, one sample a second, with a pause and a stop if asked. */
function ride(id: string, secs = 600, o: { gapAt?: number; gapS?: number; stopAt?: number; stopS?: number } = {}): RideRecord {
  const s = { t: [] as number[], lat: [] as number[], lon: [] as number[], alt: [] as number[], dist: [] as number[], spd: [] as number[], pw: [] as number[], hr: [] as number[], cad: [] as number[], mov: [] as number[] };
  let d = 0;
  for (let k = 0, t = 0; k < secs; k++, t++) {
    if (o.gapAt != null && k === o.gapAt) t += o.gapS ?? 0;
    const still = o.stopAt != null && k >= o.stopAt && k < o.stopAt + (o.stopS ?? 0);
    if (!still) d += 8;
    s.t.push(t); s.lat.push(38.95 + k * 1e-5); s.lon.push(-77.35); s.alt.push(100 + k * 0.01); s.dist.push(d); s.spd.push(still ? 0 : 8); s.pw.push(200); s.hr.push(140); s.cad.push(90); s.mov.push(still ? 0 : 1);
  }
  return { id, start: Date.UTC(2026, 11, 9, 14), samples: s, laps: [], summary: { secs: s.t[s.t.length - 1], movSecs: secs, dist: d, asc: 0, desc: 0, kj: 120, ftp: 250 } };
}

/** A pretend iPhone side, counting what was asked of it. */
function port(answer: HealthAllowed = 'allowed', fail = 0) {
  const calls = { state: 0, allow: 0, save: [] as string[] };
  let fails = fail;
  const p: HealthPort = {
    healthState: async () => { calls.state++; return { allowed: answer }; },
    healthAllow: async () => { calls.allow++; return { allowed: answer }; },
    healthSave: async ({ ride: json }) => { calls.save.push(JSON.parse(json).id); if (fails > 0) { fails--; throw new Error('The operation couldn’t be completed.'); } return { saved: true, uuid: 'U' }; },
  };
  return { p, calls };
}
function store(rides: RideRecord[]) {
  const m = new Map(rides.map((r) => [r.id, r]));
  return { m, s: { get: async (id: string) => m.get(id), patch: async (id: string, p: Partial<RideRecord>) => { const r = m.get(id); if (r) m.set(id, { ...r, ...p }); } } };
}

describe('Save rides to Apple Health (brief of 9 Dec, part 4)', () => {
  it('is off for every rider until they turn it on, new and existing alike, and stays on this phone', () => {
    expect(defaults().healthSave).toBeFalsy();
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    const was = g.localStorage;
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() };
    try {
      expect(loadSettings().healthSave).toBeFalsy();
      const old = { ...defaults() } as Record<string, unknown>; delete old.healthSave;
      mem.set('antogoRideSettings', JSON.stringify(old));
      expect(loadSettings().healthSave).toBeFalsy();
    } finally { g.localStorage = was; }
    // Apple's permission is given phone by phone, so the switch is not part of the setup backup.
    expect(SETUP_KEYS as readonly string[]).not.toContain('healthSave');
  });

  it('asks Apple nothing until the switch is turned on', async () => {
    const { p, calls } = port();
    let on = false;
    const { s } = store([ride('a')]);
    const saver = new HealthSaver(p, s, () => on);
    // A ride saved with the switch off: no prompt, no write.
    expect(await saver.saved('a')).toBe('skipped');
    expect(calls).toEqual({ state: 0, allow: 0, save: [] });
    // Turning it on is the one moment Apple's prompt may appear.
    expect(await saver.turnOn()).toEqual({ on: true });
    expect(calls.allow).toBe(1);
    on = true;
    expect(await saver.saved('a')).toBe('saved');
    expect(calls.allow).toBe(1);
  });

  it('a declined prompt leaves the switch off, with one line saying how to allow it later', async () => {
    const { p } = port('denied');
    const saver = new HealthSaver(p, store([]).s, () => false);
    const r = await saver.turnOn();
    expect(r.on).toBe(false);
    expect(r.said).toBe(HEALTH_WORDS.denied);
    expect(r.said).toMatch(/Settings[\s\S]*Health[\s\S]*Antogo Cockpit/);
    expect(r.said).not.toMatch(/licence|colour|centre|favour/);
    // No iPhone side (a browser, the pictures): nothing to ask, and the switch stays off.
    expect(await new HealthSaver(undefined, store([]).s, () => true).turnOn()).toEqual({ on: false, said: HEALTH_WORDS.noApp });
    expect(await new HealthSaver(undefined, store([ride('a')]).s, () => true).saved('a')).toBe('skipped');
  });

  it('writes a saved ride once: again, at the same time, or after it is changed, it is never written twice', async () => {
    const { p, calls } = port();
    const { m, s } = store([ride('a')]);
    const saver = new HealthSaver(p, s, () => true, () => '123-abc.fit');
    const both = await Promise.all([saver.saved('a'), saver.saved('a')]);
    expect(both.sort()).toEqual(['saved', 'skipped']);
    expect(await saver.saved('a')).toBe('skipped');
    // Changed later (its place in the folder), and saved again: still once.
    await s.patch('a', { folder: '123-abc.fit' });
    expect(await saver.saved('a')).toBe('skipped');
    expect(calls.save).toEqual(['a']);
    expect(m.get('a')!.health?.ok).toBe(true);
    expect(m.get('a')!.folder).toBe('123-abc.fit');
  });

  it('never writes a discarded ride, a practice ride, or a ride brought in as a file', async () => {
    const { p, calls } = port();
    const practice = { ...ride('p'), name: 'Practice ride' };
    const file = { ...ride('f'), from: 'file' as const };
    const saver = new HealthSaver(p, store([practice, file, ride('k')]).s, () => true);
    // Discarded: the ride was never kept, so there is nothing to write.
    expect(await saver.saved('discarded')).toBe('skipped');
    expect(await saver.saved('p')).toBe('skipped');
    expect(await saver.saved('k', { practice: true })).toBe('skipped');
    expect(await saver.saved('f')).toBe('skipped');
    expect(calls.save).toEqual([]);
    expect(healthDue(ride('x'), { on: true, writer: 'watch' })).toBe(false);
  });

  it('a write that fails keeps the ride, marks it not added, and can be tried again', async () => {
    const { p, calls } = port('allowed', 1);
    const { m, s } = store([ride('a')]);
    const saver = new HealthSaver(p, s, () => true);
    expect(await saver.saved('a')).toBe('failed');
    expect(m.get('a')).toBeTruthy();
    expect(m.get('a')!.health).toMatchObject({ ok: false });
    expect(await saver.saved('a')).toBe('saved');
    expect(m.get('a')!.health?.ok).toBe(true);
    expect(calls.save).toEqual(['a', 'a']);
  });
});

describe('the ride as Health takes it', () => {
  it('start, end, pauses and stops, heart rate, distance in pieces, the route and the folder file', () => {
    const r = ride('a', 600, { gapAt: 200, gapS: 60, stopAt: 400, stopS: 20 });
    const h = healthRide(r, '9-x.fit');
    const at = (sec: number) => r.start + sec * 1000;
    expect(h.start).toBe(r.start);
    expect(h.end).toBe(at(r.samples.t[599]));
    // The pause between two recorded seconds, and the stop where the rider stood still, in order and apart.
    expect(h.pauses).toEqual([[at(200), at(260)], [at(460), at(480)]]);
    for (const [a, b] of h.pauses) { expect(b).toBeGreaterThan(a); expect(a).toBeGreaterThanOrEqual(h.start); expect(b).toBeLessThanOrEqual(h.end); }
    // Heart rate no more often than the table says.
    for (let i = 1; i < h.hr.length; i++) expect(h.hr[i][0] - h.hr[i - 1][0]).toBeGreaterThanOrEqual(THRESHOLDS.healthHrEveryS * 1000);
    // The pieces of distance add up to the ride's distance.
    expect(h.dist.reduce((n, d) => n + d[2], 0)).toBeCloseTo(r.summary.dist - 8, 0);
    expect(h.route.length).toBe(600);
    expect(h.energyKcal).toBe(120);
    expect(h.file).toBe('9-x.fit');
    expect(h.id).toBe('a');
  });
  it('a short stop is not a pause, and a ride with no GPS has no route', () => {
    const r = ride('a', 120, { stopAt: 50, stopS: THRESHOLDS.healthPauseMinS - 2 });
    for (let i = 0; i < 120; i++) { r.samples.lat[i] = NaN; r.samples.lon[i] = NaN; }
    const h = healthRide(r);
    expect(h.pauses).toEqual([]);
    expect(h.route).toEqual([]);
    expect(h.file).toBeUndefined();
  });
});
