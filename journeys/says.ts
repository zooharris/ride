import { expect, type Page } from '@playwright/test';
import { go } from './rider';

/**
 * Reading what a rider sees (24 Dec 2026), for the journeys that hold every page to the same rules: the steps a ride's
 * page lists, what a target may look like, the app's own store, and the pages a sweep goes through.
 */

/** One line of a ride's step table, a set's step once with how many times it is ridden. */
export interface Line { name: string; seconds: number; times: number; easy: boolean; cells: string[]; /** Shares of FTP, watts, beats a minute, breathing: each as shown, by its column's heading. */ by: Record<string, string>; rpm?: number }
export interface RidePage { id: string; name: string; subtitle: string; clock: string; trainer: Line[]; road?: Line[]; body: string }

/** Everything the ride's page (as it stands) lists as steps. */
export const stepLines = (page: Page): Promise<Line[]> => page.evaluate(() => (window as unknown as { __lines: () => Line[] }).__lines());

/** Puts the readers in the page. Called once for a page; a reload keeps them. */
export async function readers(page: Page): Promise<void> {
  const put = () => {
    const secs = (t: string) => { const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : NaN; };
    const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    (window as unknown as { __lines: () => Line[] }).__lines = () => {
      const rows = [...document.querySelectorAll<HTMLTableRowElement>('table.steps tr')];
      const heads = [...(rows[0]?.cells ?? [])].map(text);
      let times = 1;
      const out: Line[] = [];
      for (const r of rows.slice(1)) {
        const set = r.querySelector('td.set');
        if (set) { times = Number(text(set).match(/× (\d+)$/)?.[1] ?? 1); continue; }
        if (!r.classList.contains('in-set')) times = 1;
        const cells = [...r.cells].map(text), by: Record<string, string> = {};
        // A step with no target has one cell across the columns of watts and beats.
        let at = 0;
        for (const c of [...r.cells]) { for (let i = 0; i < c.colSpan; i++) by[heads[at + i]] = text(c); at += c.colSpan; }
        out.push({ name: cells[1], seconds: secs(cells[2]), times, easy: /^up to /.test(cells[3] ?? ''), cells, by, rpm: Number(cells[1].match(/· (\d+) rpm/)?.[1]) || undefined });
      }
      return out;
    };
  };
  await page.addInitScript(put);
  await page.evaluate(put);
}

/** Opens each ride's page in turn, the way a link does, and reads both versions from it. Quick: no page is loaded afresh. */
export async function ridePages(page: Page, ids: string[]): Promise<RidePage[]> {
  return page.evaluate(async (all) => {
    const w = window as unknown as { __lines: () => Line[] };
    const text = (s: string) => (document.querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const until = async (ok: () => boolean, what: string) => { for (let i = 0; i < 2000; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, i < 50 ? 2 : 10)); } throw new Error(`waited 20 seconds for ${what}`); };
    const out: RidePage[] = [];
    for (const id of all) {
      // Every ride has a name of its own, so the page is the next ride's once its name has changed.
      const was = document.querySelector('main table.steps') ? text('main h1') : '';
      if (location.hash.startsWith(`#/workout/${id}?`)) { location.hash = '#/notices'; await until(() => text('main h1') !== was, 'another page'); }
      location.hash = `#/workout/${id}?from=library`;
      await until(() => !!document.querySelector('main table.steps, main .stc-steps') && text('main h1') !== was, `the steps of ${id}`);
      const version = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('main [role="group"][aria-label="Version"] button')].find((b) => b.textContent === name);
      const pick = async (name: string) => { version(name)!.click(); await until(() => version(name)!.getAttribute('aria-pressed') === 'true', `${name} on ${id}`); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); return w.__lines(); };
      const two = !!version('Road');
      const trainer = two ? await pick('Trainer') : w.__lines();
      const page: RidePage = { id, name: text('main h1'), subtitle: text('main .row:has(> h1) + p'), clock: [...document.querySelectorAll('main p.muted.small')].map((p) => p.textContent ?? '').find((t) => / · .*\d/.test(t))?.replace(/ ·.*/, '') ?? '', trainer, body: document.querySelector<HTMLElement>('main')!.innerText };
      if (two) page.road = await pick('Road');
      out.push(page);
    }
    return out;
  }, ids);
}

/** Every ride in the Library, as the Library itself lists them. */
export async function libraryRides(page: Page): Promise<string[]> {
  await go(page, '#/library');
  await expect(page.locator('main')).toContainText(/\d+ rides/);
  const ids = await page.locator('main a.wcard-main[href*="#/workout/"], main a.ride-row-main[href*="#/workout/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!.match(/workout\/([^?]+)/)![1]));
  const said = Number((await page.locator('main').innerText()).match(/(\d+) rides/)![1]);
  expect(new Set(ids).size, 'the rides listed are the rides counted').toBe(said);
  return [...new Set(ids)];
}

const RANGE = /^(\d+)–(\d+) ?(W|bpm|%)?$/, CEILING = /^up to (\d+) ?(W|bpm|%)?$/;
/** A target as a rider may be shown one: a range, or "up to". */
export const isRange = (t: string): boolean => { const m = t.match(RANGE); return m ? Number(m[2]) > Number(m[1]) : CEILING.test(t); };
const GUIDE = /no target; about (\d+)–(\d+) W if your FTP is right$/;
export const widthOf = (t: string): number => { const m = t.match(RANGE) ?? t.match(GUIDE); return m ? Number(m[2]) - Number(m[1]) : 0; };
/** The longest step that may be all out, in seconds: the owner's rule, written here and not read from the app. */
const ALL_OUT = 15;

/** The shortest step heart rate can follow, in seconds: a shorter one is ridden by its watts, and says "by feel" for beats. */
const HR_LEAST = 180;
/** What is wrong with a ride's targets as listed, in words. */
export function targetFaults(where: string, lines: Line[]): string[] {
  const out: string[] = [];
  if (!lines.length) out.push(`${where}: no steps`);
  for (const l of lines) {
    const at = `${where}, ${l.name}`;
    if (!(l.seconds > 0)) out.push(`${at}: no length`);
    if (/all out/i.test(l.by['% of FTP'])) { if (l.seconds > ALL_OUT) out.push(`${at}: all out for ${l.seconds} seconds`); continue; }
    // The effort a test measures: no target at all, in any column. Where the FTP is known, what a right one gives stands beside it as a guide, itself a range (25 Dec 2026; the owner).
    const noTarget = (t: string) => { const m = t.match(/no target(?:; about (.+) if your FTP is right)?$/); return !!m && (!m[1] || (RANGE.test(m[1]) && isRange(m[1]))); };
    if (l.by['% of FTP'] === 'no target') { if (l.seconds < 1200 || Object.entries(l.by).some(([h, t]) => /Watts|Heart rate/.test(h) && !noTarget(t))) out.push(`${at}: no target for ${l.seconds} seconds`); continue; }
    const byFeel = (head: string, t: string) => /Heart rate/.test(head) && t === 'by feel' && l.seconds < HR_LEAST;
    for (const [head, t] of Object.entries(l.by)) if (/% of FTP|Watts|Heart rate/.test(head) && !isRange(t) && !byFeel(head, t)) out.push(`${at}: ${head} says "${t}"`);
    if (/up to/.test(l.cells.slice(3).join()) && !Object.entries(l.by).every(([h, t]) => !/% of FTP|Watts|Heart rate/.test(h) || CEILING.test(t) || byFeel(h, t))) out.push(`${at}: "up to" in one column and not in another`);
    // Easy riding is named as easy by its ceiling, 55% of FTP, and nothing that is a range starts from nothing.
    if (l.easy && l.by['% of FTP'] !== 'up to 55%') out.push(`${at}: easy, "${l.by['% of FTP']}"`);
    if (/^0–/.test(l.by.Watts ?? '')) out.push(`${at}: "${l.by.Watts}"`);
  }
  return out;
}
/** Words that put a single number with a tolerance about it ("200 ± 10 W"), or a power on its own as a target. */
export const plusOrMinus = (text: string): string[] => text.match(/[^\n]*(?:\d ?±|± ?\d+ ?(?:W|%|watts|bpm))[^\n]*/g) ?? [];
export const totalOf = (lines: Line[]): number => lines.reduce((t, l) => t + l.seconds * l.times, 0);
export const clockSeconds = (t: string): number => t.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);

type Row = Record<string, unknown>;
/** A table of the app's own store, for setting up what would take a journey days, and for seeing what was kept. */
export const table = <T = Row>(page: Page, name: string): Promise<T[]> => page.evaluate(async (t) => {
  const d = await new Promise<IDBDatabase>((ok, no) => { const q = indexedDB.open('ride'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  try { return await new Promise<never[]>((ok, no) => { const q = d.transaction(t).objectStore(t).getAll(); q.onsuccess = () => ok(q.result as never[]); q.onerror = () => no(q.error); }); } finally { d.close(); }
}, name) as Promise<T[]>;
export const setting = async <T = unknown>(page: Page, key: string): Promise<T | undefined> => (await table<{ key: string; value: T }>(page, 'settings')).find((s) => s.key === key)?.value;
/** Writes rows as they stand. The app reads them at its next start: reload after. */
export const putRows = (page: Page, name: string, rows: Row[]): Promise<void> => page.evaluate(async ([t, all]) => {
  const d = await new Promise<IDBDatabase>((ok, no) => { const q = indexedDB.open('ride'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  await new Promise<void>((ok, no) => { const x = d.transaction(t as string, 'readwrite'); for (const r of all as Row[]) x.objectStore(t as string).put(r); x.oncomplete = () => ok(); x.onerror = () => no(x.error); });
  d.close();
}, [name, rows] as const);
/** The app started again on the page it is on. */
export async function startAgain(page: Page): Promise<void> {
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('main[aria-busy]')).toHaveCount(0);
}
/** The page's text, once it has stopped changing. */
export async function settled(page: Page, where = 'body'): Promise<string> {
  let was = '';
  for (let i = 0; i < 40; i++) {
    const now = await page.locator(where).first().innerText();
    if (now === was && now.trim()) return now;
    was = now;
    await page.waitForTimeout(150);
  }
  return was;
}
/** The day `n` days from today, by the rider's own clock. */
export const dayFrom = (n: number): string => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The ride player opened on a ride, on the simulated trainer, before Start. */
export async function openPlayer(page: Page, id: string): Promise<void> {
  await go(page, `#/play/workout/${id}`);
  await page.locator('.pl-dev', { hasText: /Smart trainer/i }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible();
}
/** Every step's line before the ride: on a computer beside it, on an iPhone behind the chart, on an iPad beneath it. */
export async function stepsBefore(page: Page): Promise<string[]> {
  const beside = page.locator('.pl-pre .pl-step, .pp-padlist > div');
  if (await beside.count()) return (await beside.allInnerTexts()).map(oneLine);
  await page.getByRole('button', { name: 'See the steps' }).click();
  const behind = page.locator('.pp-sheet .pl-step');
  await expect(behind.first()).toBeVisible();
  const out = (await behind.allInnerTexts()).map(oneLine);
  await page.locator('.pp-sheet').getByRole('button', { name: 'Close' }).click();
  return out;
}
export const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim();
export interface Riding { step: string; target: string; cue: string; next: string; list: string }
/** What the ride screen says of the step being ridden and the one after it. */
export async function riding(page: Page): Promise<Riding> {
  const text = async (s: string) => { const l = page.locator(s); return (await l.count()) ? oneLine(await l.first().innerText()) : ''; };
  // On an iPhone or an iPad the steps are a list, the next one marked; on a computer the next two are named.
  return { step: await text('.rd-zone'), target: await text('.rd-target'), cue: await text('.rd-cue'), next: (await text('.rd-next > div')) || (await text('.rp-step.next')), list: await text('.rp-step.now') };
}
/** On to the next step, as the button does, and until the screen has it. */
export async function skipStep(page: Page): Promise<void> {
  const n = async () => (await page.locator('.player, body').first().innerText()).match(/STEP (\d+) OF/i)?.[1];
  const was = await n();
  await page.getByRole('button', { name: 'Skip this step ›' }).click();
  await expect.poll(n).not.toBe(was);
}
/** Leaves a ride without keeping it. */
export async function dropRide(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await expect(page.getByText(/^(Ride|Test) complete/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Discard ride…' }).first().click();
  await expect(page).toHaveURL(/#\/today/);
}
/**
 * A rider whose STC a test has measured (journeys/stc.spec.ts rides one; here its result is put in the app's own store,
 * as "Use these" leaves it), on the FTP they already have. Starts the app again.
 */
export async function measuredStc(page: Page, joules: number): Promise<void> {
  const [p] = await table<{ ftp: number }>(page, 'profile');
  const from = dayFrom(-7), ramp = dayFrom(-9);
  await putRows(page, 'settings', [{ key: 'stcHistory', updatedAt: new Date().toISOString(), value: { entries: [{ from, value: joules, source: 'stc', lo: joules - 1500, hi: joules + 1500, back: 0.6, fast: 0.36, rest: Math.round(p.ftp / 2), ftp: p.ftp, ftpLo: p.ftp - 5, ftpHi: p.ftp + 5, tested: from, rampDate: ramp, rampFtp: p.ftp + 4, at: `${from}T12:00:00.000Z` }] } }]);
  await startAgain(page);
}
/** Waits until the older rides have come in too and all are scored second by second: until then their figures still change of themselves, with pauses of several seconds between. */
export async function scored(page: Page): Promise<void> {
  const now = async () => JSON.stringify(await table(page, 'rides'));
  let was = await now(), since = Date.now();
  for (const t0 = Date.now(); Date.now() - t0 < 120_000 && Date.now() - since < 16_000;) { await new Promise((r) => setTimeout(r, 1000)); const x = await now(); if (x !== was) { was = x; since = Date.now(); } }
}
/** How many rides (or sessions) the open sheet or page says it lists. */
export const listed = async (page: Page, where = 'main'): Promise<number> => Number((await page.locator(where).locator('.sort-line').innerText()).match(/(\d+) (?:rides?|sessions?)/)![1]);
/**
 * Every page of the app but Help, found by its own links from the menu on: each page of a kind once (a few of the
 * workouts and activities, the first item of every list), and each tab that has an address. What each one says.
 */
export async function everyPage(page: Page, look?: (at: string) => Promise<void>): Promise<Map<string, string>> {
  const most: Record<string, number> = { workout: 5, rides: 6, play: 1, plan: 4, print: 2 };
  const kind = (at: string) => at.replace(/^#\//, '').split(/[/?]/)[0];
  const said = new Map<string, string>(), met = new Map<string, number>();
  const queue = ['#/today', '#/calendar', '#/calendar?v=list', '#/rides', '#/rides?v=month', '#/insights', '#/lab', ...['', '?tab=strength', '?tab=mobility', '?tab=walk', '?tab=run'].map((t) => `#/library${t}`),
    '#/plan', '#/export', '#/settings', '#/settings/connections', '#/build', '#/workout/lib-ramp?from=library', '#/workout/lib-lthr-30?from=library', '#/workout/lib-ss-3x15?from=library'];
  const listed = new Set(queue);
  while (queue.length) {
    const at = queue.shift()!;
    await page.evaluate((h) => { location.hash = h; }, at);
    said.set(at, await settled(page));
    await look?.(at);
    const links = await page.locator('main a[href^="#/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!));
    for (const l of links) {
      const k = kind(l);
      if (/^(help|notices|garmin-key)$/.test(k) || listed.has(l) || /copy=|play\//.test(l)) continue;
      const n = met.get(k) ?? 0;
      if (n >= (most[k] ?? 60)) continue;
      met.set(k, n + 1); listed.add(l); queue.push(l);
    }
  }
  return said;
}
/** What the calendar's list says of one day, `n` days from today. */
export async function dayOnCalendar(page: Page, n: number): Promise<string> {
  await go(page, `#/calendar?d=${dayFrom(n)}`);
  const day = page.locator(`#day-${dayFrom(n)} + .c`);
  await expect(day).toBeVisible();
  await settled(page);
  return oneLine(await day.innerText());
}
