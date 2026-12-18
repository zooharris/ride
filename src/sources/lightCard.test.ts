// One light card for every Bluetooth light, and the light with one control place (brief of 17 Dec, 9:55 pm). Pretend
// units only: every name here is made up.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MODE_CONFIRM, ModeTrial, extraRows, inLightSets, lightCard, modeColumns, rememberedCard } from './lightControl';
import { SL_EXTRAS, SL_IO, SL_MODES, SL_MODE_ORDER, SettingsLight, slAnswer, slRead, slSetExtra, slSetMode } from './settingsLight';
import { PretendSettingsLight, type PretendLightOptions } from './pretendSettingsLight';
import type { Timers } from './mlr';
import { cardLine, givesShown } from '../ui/devicesLogic';
import { suggestMode } from '../settings';

/** A clock moved by hand. */
class Clock implements Timers {
  t = 0;
  private q: Array<{ at: number; fn: () => void; id: number }> = [];
  private n = 0;
  now = () => this.t;
  after = (ms: number, fn: () => void) => { const id = this.n++; this.q.push({ at: this.t + ms, fn, id }); return () => { this.q = this.q.filter((x) => x.id !== id); }; };
  async run(ms: number): Promise<void> {
    const end = this.t + ms;
    while (this.t < end) {
      for (let i = 0; i < 6; i++) await Promise.resolve();
      this.t += 5;
      const due = this.q.filter((x) => x.at <= this.t).sort((a, b) => a.at - b.at);
      this.q = this.q.filter((x) => x.at > this.t);
      for (const d of due) d.fn();
    }
    for (let i = 0; i < 6; i++) await Promise.resolve();
  }
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');

describe('the three states of a light card', () => {
  it('shows mode buttons (A) where Cockpit can set the mode, or has not yet found it cannot', () => {
    expect(lightCard({ setting: 'known', reads: true })).toBe('set');
    expect(lightCard({ setting: 'trial', reads: true })).toBe('set');
    expect(lightCard({ setting: 'trial' })).toBe('set');
  });
  it('shows the mode in use in words (B) where Cockpit can read it but not set it', () => {
    expect(lightCard({ setting: 'fails', reads: true })).toBe('read');
  });
  it('shows only the line to change it on the light (C) where Cockpit can do neither', () => {
    expect(lightCard({ setting: 'fails', reads: false })).toBe('none');
    expect(lightCard({ setting: 'trial', silent: true })).toBe('none');
    expect(lightCard({})).toBe('none');
  });
  it('goes by what is remembered of a light while it is away; a light set on the unit itself is C', () => {
    expect(rememberedCard({ lightKind: 'unit' })).toBe('none');
    expect(rememberedCard({ lightKind: 'settings', modeSet: 'fails' })).toBe('read');
    expect(rememberedCard({ lightKind: 'trek' })).toBe('set');
  });
  it('puts only lights Cockpit can set in light sets and All off', () => {
    expect(inLightSets('set')).toBe(true);
    expect(inLightSets('read')).toBe(false);
    expect(inLightSets('none')).toBe(false);
  });
  it('lays extras out two to a row, a third full width, and only those the light has reported', () => {
    const rows = extraRows([{ key: 1, name: 'Brake light', on: true }, { key: 2, name: 'Quick alert', on: false }, { key: 3, name: 'Battery saver', on: false }, { key: 4, name: 'Unheard' }]);
    expect(rows.map((r) => r.map((x) => x.name))).toEqual([['Brake light', 'Quick alert'], ['Battery saver']]);
  });
  it('sets four modes two by two, others three to a row', () => {
    expect(modeColumns(4)).toBe(2);
    expect(modeColumns(5)).toBe(3);
    expect(modeColumns(6)).toBe(3);
  });
});

describe('a mode sent on trial (A falling back to B)', () => {
  it('is confirmed when the light reports the mode sent', async () => {
    const c = new Clock(), sent: number[] = [], done: boolean[] = [];
    const t = new ModeTrial(c, (m) => sent.push(m), (ok) => done.push(ok));
    t.ask(1);
    await c.run(800);
    t.heard(1);
    await c.run(8000);
    expect(sent).toEqual([1]);
    expect(done).toEqual([true]);
  });
  it('is sent twice, about 3 seconds apart, then given up with no error when no confirmation comes', async () => {
    const c = new Clock(), sent: Array<[number, number]> = [], done: boolean[] = [];
    const t = new ModeTrial(c, (m) => sent.push([m, c.t]), (ok) => done.push(ok));
    t.ask(3);
    await c.run(MODE_CONFIRM.waitMs - 100);
    expect(done).toEqual([]);
    await c.run(MODE_CONFIRM.waitMs * 2);
    expect(sent.map(([m]) => m)).toEqual([3, 3]);
    expect(sent[1][1] - sent[0][1]).toBeGreaterThanOrEqual(MODE_CONFIRM.waitMs);
    expect(done).toEqual([false]);
  });
  it('does not take another mode the light reports (its own button) as confirmation', async () => {
    const c = new Clock(), done: boolean[] = [];
    const t = new ModeTrial(c, () => undefined, (ok) => done.push(ok));
    t.ask(0);
    t.heard(2);
    await c.run(7000);
    expect(done).toEqual([false]);
  });
});

describe('the light with one control place: messages', () => {
  it('reads, sets and switches with the layouts seen in the capture', () => {
    expect(hex(slRead(0x03))).toBe('57 03 00');
    expect(hex(slSetMode(2))).toBe('57 03 82');
    expect(hex(slSetExtra(0x14, true))).toBe('57 14 81');
    expect(hex(slSetExtra(0x16, false))).toBe('57 16 80');
    expect(slAnswer(Uint8Array.from([0x57, 0x03, 0x00, 0x02]))).toEqual({ key: 3, value: 2 });
    // The unit's long description and anything not an answer are not taken.
    expect(slAnswer(Uint8Array.from([0x57, 0x30, 0x00, 0xa8, 0xa4]))).toBeUndefined();
    expect(slAnswer(Uint8Array.from([0x57, 0x03, 0x01, 0x02]))).toBeUndefined();
  });
  it('names its four modes in one place, in the order the unit steps through them (2, 3, 0, 1)', () => {
    expect(SL_MODE_ORDER).toEqual([2, 3, 0, 1]);
    expect(SL_MODES.map((m) => m.name).sort()).toEqual(['High flash', 'High steady', 'Low flash', 'Low steady']);
    expect(SL_MODES.some((m) => /^off$/i.test(m.name))).toBe(false);
  });
});

function session(o: PretendLightOptions) {
  const c = new Clock(), unit = new PretendSettingsLight(o);
  const ev = { modes: [] as number[], extras: [] as Array<[string, boolean]>, silent: 0 };
  const s = new SettingsLight(unit.port, c, { mode: (m) => ev.modes.push(m), extra: (x) => ev.extras.push([x.name, !!x.on]), silent: () => { ev.silent++; } });
  unit.deliver = (ch, b) => s.take(ch, b);
  return { c, unit, s, ev };
}

describe('the light with one control place: a pretend unit', () => {
  it('reads the mode and each extra on connecting, one after another', async () => {
    const { c, unit, s, ev } = session({ mode: 2, extras: { 0x14: true, 0x15: true, 0x16: false } });
    void s.start(); await c.run(5000);
    expect(unit.seen).toEqual(['57 03 00', '57 14 00', '57 15 00', '57 16 00']);
    expect(ev.modes).toEqual([2]);
    expect(ev.extras).toEqual([['Brake light', true], ['Quick alert', true], ['Battery saver', false]]);
    expect(ev.silent).toBe(0);
  });
  it('follows the unit\'s own announcements of its mode (its button)', async () => {
    const { c, unit, s, ev } = session({ mode: 2 });
    void s.start(); await c.run(5000);
    unit.press(SL_MODE_ORDER); unit.press(SL_MODE_ORDER);
    expect(ev.modes).toEqual([2, 3, 0]);
  });
  it('lets an extra\'s switch follow the unit\'s answer', async () => {
    const { c, unit, s, ev } = session({});
    void s.start(); await c.run(5000);
    ev.extras.length = 0;
    s.setExtra(0x14, false);
    s.setExtra(0x16, true);
    expect(unit.seen.slice(-2)).toEqual(['57 14 80', '57 16 81']);
    expect(ev.extras).toEqual([['Brake light', false], ['Battery saver', true]]);
  });
  it('says when the unit answers nothing (it can confirm nothing)', async () => {
    const { c, unit, s, ev } = session({ silent: true });
    void s.start(); await c.run(8000);
    expect(unit.seen.filter((x) => x === '57 03 00').length).toBe(2);
    expect(ev.silent).toBe(1);
    expect(ev.extras).toEqual([]);
  });
});

describe('suggested modes for a light named by brightness and flashing', () => {
  it('suggests High flash for Day, Low flash for Night, and nothing for Off (it has no Off)', () => {
    const name = (m?: number) => SL_MODES.find((x) => x.mode === m)?.name;
    expect(name(suggestMode('day', SL_MODES))).toBe('High flash');
    expect(name(suggestMode('night', SL_MODES))).toBe('Low flash');
    expect(suggestMode('off', SL_MODES)).toBeUndefined();
  });
});

// ── the hub, with pretend units ──
type HubT = typeof import('../hub')['hub'];
let hub: HubT;
beforeAll(async () => {
  vi.useFakeTimers();
  (globalThis as { window?: unknown }).window = globalThis;
  hub = (await import('../hub')).hub;
});
afterEach(() => { for (const id of [...hub.lights.keys()]) hub.lights.delete(id); hub.update({ sensors: [], lightSet: undefined }); });

/** A pretend light connected through the hub's own path, with a made-up name. */
async function connect(id: string, name: string, o: PretendLightOptions, known: Partial<import('../settings').KnownSensor> = {}) {
  hub.update({ sensors: [...hub.settings.sensors, { id, name, ...known }] });
  const unit = new PretendSettingsLight(o);
  const s = hub.settingsLight(id, unit.port);
  unit.deliver = (c, b) => s.take(c, b);
  await vi.advanceTimersByTimeAsync(5000);
  return unit;
}
const writes = (u: PretendSettingsLight, prefix: string) => u.seen.filter((x) => x.startsWith(prefix)).length;

describe('the hub: one card for every light', () => {
  it('shows a light whose mode setting is confirmed as A, and remembers that it works', async () => {
    const u = await connect('pl-a', 'Made-up Light A', { mode: 2, acceptsMode: true });
    expect(hub.lightCard('pl-a')).toBe('set');
    hub.setLight('pl-a', 0);
    await vi.advanceTimersByTimeAsync(100);
    expect(hub.lights.get('pl-a')).toMatchObject({ mode: 0, setting: 'known' });
    expect(hub.settings.sensors.find((k) => k.id === 'pl-a')?.modeSet).toBe('works');
    expect(writes(u, '57 03 80')).toBe(1);
  });
  it('falls back from A to B, with the mode the light reports, when no confirmation comes (sent twice)', async () => {
    const u = await connect('pl-b', 'Made-up Light B', { mode: 2 });
    expect(hub.lightCard('pl-b')).toBe('set');
    hub.setLight('pl-b', 1);
    expect(hub.lights.get('pl-b')?.mode).toBe(1);
    await vi.advanceTimersByTimeAsync(MODE_CONFIRM.waitMs * 2 + 200);
    expect(writes(u, '57 03 81')).toBe(2);
    expect(hub.lightCard('pl-b')).toBe('read');
    expect(hub.lights.get('pl-b')?.mode).toBe(2);
    expect(hub.settings.sensors.find((k) => k.id === 'pl-b')?.modeSet).toBe('fails');
    // Now left alone: nothing more is sent, and its button still changes what is shown.
    hub.setLight('pl-b', 3);
    await vi.advanceTimersByTimeAsync(7000);
    expect(writes(u, '57 03 8')).toBe(2);
    u.press(SL_MODE_ORDER);
    expect(hub.lights.get('pl-b')?.mode).toBe(3);
  });
  it('starts a light remembered as not settable in B, with no trial', async () => {
    const u = await connect('pl-r', 'Made-up Light R', { mode: 0 }, { modeSet: 'fails' });
    expect(hub.lightCard('pl-r')).toBe('read');
    hub.setLight('pl-r', 1);
    await vi.advanceTimersByTimeAsync(7000);
    expect(writes(u, '57 03 8')).toBe(0);
  });
  it('shows a light that answers nothing as C', async () => {
    await connect('pl-c', 'Made-up Light C', { silent: true });
    await vi.advanceTimersByTimeAsync(4000);
    expect(hub.lightCard('pl-c')).toBe('none');
  });
  it('lets the extras switches follow the unit', async () => {
    const u = await connect('pl-x', 'Made-up Light X', { extras: { 0x14: true, 0x15: false, 0x16: false } });
    expect(hub.lights.get('pl-x')?.extras?.map((x) => [x.name, x.on])).toEqual([['Brake light', true], ['Quick alert', false], ['Battery saver', false]]);
    hub.setExtra('pl-x', 0x15, true);
    await vi.advanceTimersByTimeAsync(10);
    expect(u.seen.at(-1)).toBe('57 15 81');
    expect(hub.lights.get('pl-x')?.extras?.find((x) => x.key === 0x15)?.on).toBe(true);
    expect(SL_EXTRAS.map((x) => x.name)).toEqual(['Brake light', 'Quick alert', 'Battery saver']);
  });
  it('sends a light set, and All off, only to lights Cockpit can set; B and C are skipped with no error', async () => {
    const a = await connect('pl-sa', 'Made-up Light SA', { mode: 2, acceptsMode: true }, { modeSet: 'works' });
    const b = await connect('pl-sb', 'Made-up Light SB', { mode: 2 }, { modeSet: 'fails' });
    const c = await connect('pl-sc', 'Made-up Light SC', { silent: true });
    await vi.advanceTimersByTimeAsync(4000);
    for (const id of ['pl-sa', 'pl-sb', 'pl-sc']) (hub as unknown as { linked: Set<string> }).linked.add(id);
    hub.update({ lightSets: [{ id: 'day', name: 'Day', icon: 'day', modes: {} }, { id: 'off', name: 'Off', icon: 'off', modes: {} }] });
    hub.useLightSet('day');
    await vi.advanceTimersByTimeAsync(100);
    expect(a.seen.filter((x) => x.startsWith('57 03 8'))).toEqual(['57 03 80']);
    expect(writes(b, '57 03 8') + writes(c, '57 03 8')).toBe(0);
    // All off: this light has no Off, and the others cannot be commanded, so nothing at all is sent.
    expect(() => hub.useLightSet('off')).not.toThrow();
    await vi.advanceTimersByTimeAsync(100);
    expect(writes(a, '57 03 8')).toBe(1);
    expect(writes(b, '57 03 8') + writes(c, '57 03 8')).toBe(0);
  });
  it('lists a light with this service as a light, never as a radar, and gives nothing but its battery beneath', async () => {
    await connect('pl-t', 'Made-up Radar Light', { mode: 2 });
    const h = hub as unknown as { linked: Set<string>; offers: Map<string, string[]>; batteries: Map<string, number> };
    h.linked.add('pl-t'); h.offers.set('pl-t', ['light']); h.batteries.set('pl-t', 100);
    const d = hub.sensors().find((x) => x.id === 'pl-t')!;
    expect(d.found).toContain('light');
    expect(d.found).not.toContain('radar');
    expect(d.kinds).not.toContain('radar');
    expect(givesShown(d.found)).toEqual([]);
    expect(cardLine({ found: d.found, battery: d.battery })).toBe('battery 100%');
    expect(hub.radarInUse()).toBe(false);
  });
});

it('the hub reads 8ce5cc02 as the control place', () => { expect(SL_IO).toBe('8ce5cc02-0a4d-11e9-ab14-d663bd873d93'); });
