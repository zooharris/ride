import { expect, type Page, type TestInfo } from '@playwright/test';
import { standIn, watchProblems, type Ledger, type RiderKind, type StandInOptions } from './standin';

/**
 * The three made-up riders, set up through the first-run setup as a rider would (13 Nov 2026):
 *  - new: no account, no history, no sensors, "I don't know" to every number;
 *  - hr: trains by heart rate, three months of history, a Wahoo connected in Intervals.icu;
 *  - power: a power meter, a year of history, a Garmin and a Wahoo (and a Coros with uploads off).
 */

export interface Session { page: Page; ledger: Ledger; problems: string[] }

export async function open(page: Page, kind: RiderKind, shared?: Ledger, opts?: StandInOptions): Promise<Session> {
  const problems = watchProblems(page);
  const ledger = await standIn(page, kind, shared, opts);
  await page.goto('./');
  return { page, ledger, problems };
}

/**
 * The app's own yes-or-no questions (27 Nov 2026) are answered OK as they appear, as the browser's pop-ups were, and
 * their words are kept for a journey that checks what was asked.
 */
const sinks = new WeakMap<Page, string[][]>();
export async function answers(page: Page, asked?: string[]): Promise<void> {
  const had = sinks.get(page);
  if (had) { if (asked) had.push(asked); return; }
  const mine: string[][] = asked ? [asked] : [];
  sinks.set(page, mine);
  const heard = (words: string) => { for (const a of mine) a.push(words); };
  page.on('dialog', (d) => void d.accept());
  await page.exposeFunction('__asked', heard);
  // Answered from inside the page, so that a journey waiting on a reload or a download is not left waiting on the question...
  const watch = () => {
    setInterval(() => {
      const q = document.querySelector<HTMLElement>('.ask');
      if (!q || q.dataset.seen) return;
      q.dataset.seen = '1';
      void (window as unknown as { __asked?: (w: string) => void }).__asked?.(q.dataset.words ?? '');
      q.querySelector<HTMLButtonElement>('.ask-btns .btn.primary')?.click();
    }, 120);
  };
  await page.addInitScript(watch);
  await page.evaluate(watch).catch(() => undefined);
  // ...and from outside it, for a journey that holds the page's clock still.
  // The two can meet at the same question: whichever comes second finds it gone, and lets it be.
  await page.addLocatorHandler(page.locator('.ask'), async (q) => {
    const quick = { timeout: 600 };
    const seen = await q.getAttribute('data-seen', quick).catch(() => '1');
    if (!seen) {
      const words = await q.getAttribute('data-words', quick).catch(() => null);
      await q.evaluate((el) => { (el as HTMLElement).dataset.seen = '1'; }, undefined, quick).catch(() => undefined);
      if (words != null) heard(words);
    }
    await q.locator('.ask-btns .btn.primary').click(quick).catch(() => undefined);
  }, { noWaitAfter: true });
}

/**
 * The first screen's optional ways in (11 Dec 2026, board 9): each is a row that opens in place. Opens the one named,
 * if it is not open already.
 */
export async function firstRunOption(page: Page, name: RegExp): Promise<void> {
  const b = page.getByRole('button', { name });
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}
export const INTERVALS_OPTION = /^Intervals\.icu/;
export const DEVICE_OPTION = /^I have Antogo on another device/;
/** Settings' backup and restore, opened. */
export async function backupFold(page: Page): Promise<void> {
  await go(page, '#/settings?open=backup');
  const f = page.getByRole('button', { name: /^Backup and restore/ });
  if ((await f.getAttribute('aria-expanded')) !== 'true') await f.click();
}

/** First-run setup, through to Today. */
export async function setUp(page: Page, kind: RiderKind, opts?: StandInOptions): Promise<Session> {
  const s = await open(page, kind, undefined, opts);
  if (kind === 'new') {
    await page.getByRole('button', { name: 'Start using Antogo' }).click();
    await page.getByLabel('Name').fill('Nova Example');
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: "I don't know" }).first().click();
    await page.getByRole('button', { name: '5 h', exact: true }).click();
    await expect(page.getByText('You ride by feel')).toBeVisible();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
  } else {
    await firstRunOption(page, INTERVALS_OPTION);
    await page.getByRole('button', { name: 'Connect Intervals.icu' }).click();
    // On the Apple engine under load a field filled the instant the form appears can lose what was typed, and
    // Connect stays grey (30 Nov 2026). The fields are filled until the form has taken them, as a rider would retype.
    const connect = page.getByRole('button', { name: 'Connect', exact: true });
    for (let go = 0; go < 6; go++) {
      await page.getByLabel('Athlete ID').fill(kind === 'hr' ? 'i900001' : 'i900002');
      await page.getByLabel('API key').fill('made-up-key');
      if (await connect.isEnabled().catch(() => false)) break;
      await page.waitForTimeout(500);
    }
    await connect.click();
    await expect(page.getByRole('heading', { name: 'Your numbers' })).toBeVisible();
    // Already on for a rider whose history has power: pressed again it would be taken off, and the rider would have said they have none.
    const have = page.getByRole('button', { name: kind === 'hr' ? 'A heart-rate sensor or a watch that reads heart rate' : 'A power meter or smart trainer' });
    if ((await have.getAttribute('aria-pressed')) !== 'true') await have.click();
    // What Intervals.icu doesn't hold, the rider doesn't know.
    for (const box of await page.locator('.ob-number').all()) {
      const input = box.locator('input');
      if (await input.count() && !(await input.inputValue())) await box.getByRole('button', { name: "I don't know" }).click();
    }
    await page.getByRole('button', { name: /^Use \d/ }).click();
    await expect(page.getByText(opts?.noNumbers ? 'You ride by feel' : kind === 'hr' ? 'Targets start on heart rate.' : 'Targets start on power.')).toBeVisible();
    await page.getByRole('button', { name: 'Start and pull my rides' }).click();
  }
  await expect(page).toHaveURL(/#\/today/);
  await expect(page.locator('main')).toBeVisible();
  return s;
}

/** Plan my training with the form's defaults, and put it on the calendar. */
export async function makePlan(page: Page, opts: { strength?: boolean } = {}): Promise<void> {
  await go(page, '#/plan');
  if (opts.strength) {
    // Let the plan schedule strength, so a strength session is on the calendar.
    const chip = page.locator('button.chip[aria-pressed]', { hasText: /^Strength$/ }).first();
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
  }
  await page.getByRole('button', { name: 'Build the plan' }).click();
  await page.getByRole('button', { name: 'Put it on the calendar' }).click();
  // Placing ends on the Calendar.
  await expect(page).toHaveURL(/#\/calendar/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
}

/** What every step of every journey checks: a page with something on it, no errors, nothing wider than the screen. */
export async function looksRight(s: Session, info: TestInfo, where: string): Promise<void> {
  const { page } = s;
  await page.waitForLoadState('networkidle').catch(() => {});
  const text = (await page.locator('body').innerText()).trim();
  expect(text.length, `${where}: the page is blank`).toBeGreaterThan(40);
  // A page that settles within two seconds is fine; one that stays wider than the screen is not.
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  try {
    await expect.poll(sideways, { timeout: 2_000 }).toBeLessThanOrEqual(1);
  } catch {
    // Name what sticks out, so a failure on the publish's machine can be fixed without seeing it.
    const wide = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll('body *')).filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > W + 1 && !(el.parentElement && el.parentElement.getBoundingClientRect().right > W + 1); })
        .slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className?.baseVal ?? (el as HTMLElement).className).trim().replace(/\s+/g, '.')} (${Math.round(el.getBoundingClientRect().right)}px) "${(el.textContent ?? '').trim().slice(0, 40)}"`);
    });
    throw new Error(`${where}: the page scrolls sideways by ${await sideways()}px. Sticking out: ${wide.join('; ')}`);
  }
  expect(s.problems, `${where}: errors on the page`).toEqual([]);
  const shot = await page.screenshot({ fullPage: !!process.env.SHOTS });
  await info.attach(where, { body: shot, contentType: 'image/png' });
  // SHOTS=<folder> keeps every step's picture, for looking at by eye.
  if (process.env.SHOTS) {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(process.env.SHOTS, { recursive: true });
    writeFileSync(`${process.env.SHOTS}/${info.project.name}--${info.title.slice(0, 40).replace(/\W+/g, '-')}--${where.replace(/\W+/g, '-')}.png`, shot);
  }
}

/** Go to a screen the way the app's own links do. */
export async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await expect(page).toHaveURL(new RegExp(`${hash.replace(/[/?]/g, (c) => `\\${c}`)}`));
  await page.waitForTimeout(250);
  // A screen that sends the rider elsewhere when it finishes (Save, Put it on the calendar) can land just after: go again.
  if (!page.url().includes(hash)) await page.evaluate((h) => { location.hash = h; }, hash);
}

/**
 * Settings, Ride player: practise with a simulated trainer. A ride on it is a practice ride, which counts toward nothing
 * (24 Dec 2026); so unless a journey is about practice itself, the simulated trainer stands for a real one (player/hub, madeUp).
 */
export async function simulatedTrainer(page: Page, as: 'real' | 'practice' = 'real'): Promise<void> {
  await page.evaluate((v) => localStorage.setItem('antogo-journeys-real-rider', v), as === 'real' ? '1' : '0');
  await go(page, '#/settings');
  await page.getByRole('button', { name: 'Ride player' }).click();
  const field = page.locator('.field', { hasText: 'Practice with a simulated trainer' });
  await field.getByRole('button', { name: 'On', exact: true }).click();
  await expect(field.getByRole('button', { name: 'On', exact: true })).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Open the first session on the calendar that is a ride for the trainer. Which session comes first depends on the day
 * of the week the journey runs (on a Monday the plan opens with a mobility session), so the first link is not assumed
 * to be a ride, nor the first ride to be an ordinary one (23 Nov 2026).
 */
export async function openFirstRide(page: Page, notDone: boolean): Promise<void> {
  const links = page.locator('a[href*="#/workout/"]');
  await expect(links.first()).toBeVisible();
  const all = notDone ? links.filter({ hasNot: page.locator('.done') }) : links;
  const hrefs = [...new Set(await all.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href') ?? '')))].filter(Boolean);
  for (const h of hrefs.slice(0, 12)) {
    await go(page, h);
    const ride = page.getByRole('link', { name: 'Ride indoors on the trainer' }).first();
    // Give the session's page time to appear: on a busy machine a ride's page that was slow to draw was passed over
    // for a later session, which could be one the simulated trainer is not offered for (23 Nov 2026).
    await ride.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
    if (!(await ride.isVisible().catch(() => false))) continue;
    // A test (the ramp test, say) is ridden differently and asks for a power meter by name: these journeys ride an
    // ordinary session, so a test is passed over. On a Monday the plan's first ride is its test (23 Nov 2026).
    if (/\btest\b/i.test(await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => ''))) continue;
    return;
  }
  throw new Error('No ride for the trainer among the first sessions on the calendar.');
}

/** What a page gives back when it reads a folder the app may be writing to: what it read, or why it could not yet. */
export type FolderRead<T> = { got: T } | { notYet: string };
/**
 * Read a folder the app keeps in step (23 Dec 2026). The app may be rewriting a file at the very moment the page reads
 * it, and the browser then says the file is not there. `read` catches that inside the page and says "not yet", and it is
 * read again until it is read whole. One that never can be fails here, with the browser's last reason.
 */
export async function readFolderWhole<T>(read: () => Promise<FolderRead<T>>): Promise<T> {
  const whole: T[] = [];
  await expect.poll(async () => { const r = await read(); if (!('got' in r)) return r.notYet; whole.push(r.got); return 'read'; }, { message: 'the folder can be read' }).toBe('read');
  return whole[whole.length - 1];
}

/** What a rider says at setup (24 Dec 2026): what they ride with, and the numbers they know. A number left out is "I don't know". */
export interface Answers { power?: boolean; hr?: boolean; ftp?: number; lthr?: number; maxHr?: number; weightLb?: number; /** Hours a week, as its button says; 5 when left out. */ hours?: 5 | 8 }
/** First-run setup answered by hand, with nothing connected, through to Today. */
export async function setUpByHand(page: Page, a: Answers, opts?: StandInOptions): Promise<Session> {
  const s = await open(page, 'new', undefined, opts);
  await page.getByRole('button', { name: 'Start using Antogo' }).click();
  await page.getByLabel('Name').fill('Nova Example');
  if (a.power) await page.getByRole('button', { name: 'A power meter or smart trainer' }).click();
  if (a.hr) await page.getByRole('button', { name: 'A heart-rate sensor or a watch that reads heart rate' }).click();
  const boxes = page.locator('.ob-number');
  for (const [i, v] of [a.ftp, a.lthr, a.maxHr, a.weightLb].entries()) {
    if (v == null) await boxes.nth(i).getByRole('button', { name: "I don't know" }).click();
    else { await boxes.nth(i).locator('input').fill(String(v)); await boxes.nth(i).locator('input').blur(); }
  }
  await page.getByRole('button', { name: `${a.hours ?? 5} h`, exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/#\/today/);
  await expect(page.locator('main')).toBeVisible();
  return s;
}
