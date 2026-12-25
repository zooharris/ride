import type { BrowserContext, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the before-and-after pictures and those of single features share: the fixed day, a page where nothing happens by chance, and the camera. */
/** Wednesday 16 December 2026, midday, UTC. */
export const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
export const ONLY = process.env.PICTURES_ONLY ? new RegExp(process.env.PICTURES_ONLY) : undefined;

// The stand-in makes its history back from today, on this side of the browser: today is the fixed day here too.
const Real = Date;
class Fixed extends Real { constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(NOW); } static now(): number { return NOW; } }
// Only while the stand-in is being made: Playwright keeps its own time by the same clock.
export async function onTheDay<T>(make: () => Promise<T>): Promise<T> { globalThis.Date = Fixed as DateConstructor; try { return await make(); } finally { globalThis.Date = Real; } }

export const SAFE: Record<string, string> = { iphone: '--safe-t:47px;--safe-b:34px', ipad: '--safe-t:24px;--safe-b:20px' };

/** The page is told it is inside the installed app, and that nothing happens by chance. */
export async function prepare(context: BrowserContext, kind: string): Promise<void> {
  await context.addInitScript((k) => {
    const w = window as unknown as { antogoApp: unknown };
    w.antogoApp = {
      kind: k, garminFetch: async () => ({ status: 0, type: '', body: new Uint8Array() }),
      keyCan: async () => true, keyRead: async () => null, keySave: async () => ({}), keyForget: async () => true,
      onBluetooth: () => undefined, chooseBluetooth: async () => true, keepAwake: async () => undefined,
    };
    if (!('bluetooth' in navigator)) Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true });
    // The same run of "random" numbers every time, begun further on each time the page is opened again, so no two ids meet.
    const n = Number(sessionStorage.getItem('__opened') ?? 0) + 1;
    sessionStorage.setItem('__opened', String(n));
    // They only ever rise, so things made one after another keep that order wherever the app sorts them by id.
    let calls = 0;
    const next = () => ((n * 0.0317 + ++calls * 1e-5) % 0.8) + 0.1;
    Math.random = next;
    crypto.randomUUID = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(next() * 16).toString(16)) as ReturnType<Crypto['randomUUID']>;
  }, kind);
}

interface Shooter { /** `held`: the page's clock is stopped, so nothing on it is waited for. */ take(page: Page, name: string, held?: boolean): Promise<void>; missed: string[] }
export function shooter(folder: string, safe: string | undefined): Shooter {
  mkdirSync(folder, { recursive: true });
  const missed: string[] = [];
  return {
    missed,
    async take(page, name, held = false) {
      if (ONLY && !ONLY.test(name)) return;
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
      if (safe) await page.addStyleTag({ content: `:root{${safe}}` });
      // A page loads what is further down only when it comes into view.
      if (!held) await page.evaluate(async () => {
        await document.fonts.ready;
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => requestAnimationFrame(() => r(0))); }
        scrollTo(0, 0);
        await Promise.all(Array.from(document.images).map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
      }).catch(() => undefined);
      // A mouse left where it last clicked lights up whatever is now under it; and a list's small pictures come one by one.
      await page.mouse.move(0, 0);
      if (!held) await page.waitForFunction(() => !document.querySelector('.skeleton'), undefined, { timeout: 60_000 }).catch(() => { missed.push(`${name} (still loading)`); });
      const shoot = () => page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
      // Taken when two pictures in a row are the same: whatever was still loading or being worked out has settled.
      const tall = await page.evaluate(() => document.documentElement.scrollHeight);
      const scale = await page.evaluate(() => devicePixelRatio);
      if (tall * scale <= 15_000) {
        let was = await shoot(), settled = false;
        for (let k = 0; k < 12 && !settled; k++) { await page.waitForTimeout(350); const now = await shoot(); settled = now.equals(was); was = now; }
        if (!settled) missed.push(name);
        writeFileSync(join(folder, `${name}.png`), was);
        return;
      }
      // Chrome cannot take a picture this tall in one, so it is taken in parts.
      await page.waitForTimeout(1500);
      const part = Math.floor(14_000 / scale), width = page.viewportSize()!.width;
      for (let y = 0, k = 1; y < tall; y += part, k++) writeFileSync(join(folder, `${name}--${k}.png`), await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', clip: { x: 0, y, width, height: Math.min(part, tall - y) } }));
    },
  };
}
