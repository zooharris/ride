import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Third tester, fault 31 (25 Dec 2026): a number typed in Settings was lost without a word when another page was opened.
 * The router over a small stand-in for the browser's history: entries, back and forward, and the event each one sends.
 */
const win = new EventTarget() as EventTarget & Record<string, unknown>;
let entries: Array<{ hash: string; state: unknown }> = [], at = 0;
const tell = () => win.dispatchEvent(new Event('hashchange'));
const loc = { pathname: '/', search: '', get href() { return entries[at].hash; }, get hash() { return entries[at].hash; }, set hash(h: string) { h = h.startsWith('#') ? h : `#${h}`; if (h === entries[at].hash) return; entries = [...entries.slice(0, at + 1), { hash: h, state: null }]; at++; tell(); } };
const hist = { get state() { return entries[at].state; }, replaceState(s: unknown, _t: string, url: string) { entries[at] = { state: s, hash: url.slice(url.indexOf('#')) }; }, go(n: number) { at += n; tell(); }, back() { this.go(-1); } };
Object.assign(win, { scrollY: 0 });
vi.stubGlobal('window', win); vi.stubGlobal('location', loc); vi.stubGlobal('history', hist);
vi.stubGlobal('addEventListener', win.addEventListener.bind(win)); vi.stubGlobal('dispatchEvent', win.dispatchEvent.bind(win));
vi.stubGlobal('HashChangeEvent', Event);
const r = await import('./router');
afterAll(() => vi.unstubAllGlobals());

/** The pages a screen would have been shown. */
let shown: string[] = [];
win.addEventListener('hashchange', () => shown.push(loc.hash));
let answer: (yes: boolean) => Promise<void> = async () => undefined, asked = 0;
const asks = () => { asked++; return new Promise<boolean>((ok) => { answer = async (y) => { ok(y); await new Promise((d) => setTimeout(d)); }; }); };
let stop = () => {};
beforeEach(() => { stop(); entries = [{ hash: '#/today', state: null }]; at = 0; r.startHistory(); r.go('settings'); shown = []; asked = 0; });

describe('leaving a page with changes that are not saved', () => {
  it('asks, and shows no other page until the rider has answered', async () => {
    stop = r.askBeforeLeaving(asks);
    r.go('today');
    expect([asked, shown]).toEqual([1, []]);
    await answer(false);
    expect([shown, loc.hash, at]).toEqual([[], '#/settings', 1]);
    r.go('plan'); expect(asked).toBe(2);
    await answer(true);
    expect([shown, loc.hash, r.arrival().nav, r.canGoBack()]).toEqual([['#/plan'], '#/plan', 'push', true]);
    r.go('library'); expect(asked).toBe(2);
  });
  it('asks for the browser’s Back too, and stays on the same place in the visit', async () => {
    stop = r.askBeforeLeaving(asks);
    hist.back(); expect([asked, shown]).toEqual([1, []]);
    await answer(false);
    expect([loc.hash, at]).toEqual(['#/settings', 1]);
    hist.back(); await answer(true);
    expect([shown, r.arrival().nav, r.canGoBack()]).toEqual([['#/today'], 'back', false]);
  });
  it('asks once when Back is pressed twice, and still returns to the page', async () => {
    r.go('library'); r.go('settings'); shown = [];
    stop = r.askBeforeLeaving(asks);
    hist.back(); hist.back(); expect(asked).toBe(1);
    await answer(false);
    expect([shown, loc.hash, at]).toEqual([[], '#/settings', 3]);
  });
  it('does not ask for a change of view on the same page, after a save, or once nothing is unsaved', () => {
    stop = r.askBeforeLeaving(asks);
    r.go('settings?open=backup'); expect(asked).toBe(0);
    r.leaveFreely(); r.go('today'); expect([asked, shown.at(-1)]).toEqual([0, '#/today']);
    r.askBeforeLeaving(asks)(); r.go('plan'); expect(asked).toBe(0);
  });
  it('is used by every page with a Save of its own', () => {
    for (const f of ['screens/Settings', 'screens/Builder', 'screens/RunBuilder', 'screens/SessionBuilder', 'screens/PlanPage', 'connect/CoachPage']) expect([f, /useUnsaved\(/.test(readFileSync(`src/ui/${f}.tsx`, 'utf8'))]).toEqual([f, true]);
  });
});
