import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, setUpByHand } from './rider';
import { LIBRARY } from '../src/library/workouts';
import { NOT_PROPOSED } from '../src/library/batch4';
import { dayFrom, dayOnCalendar, libraryRides, listed, measuredStc, startAgain } from './says';

/**
 * Nothing above three quarters of a measured STC is proposed (24 Dec 2026; Build 2, Stage C): the Replace list leaves
 * those rides out and says so, a ride already on the calendar stays and its explanation says why, and a rider whose STC
 * has not been measured is offered what they always were.
 */
const MOST = 75;
const STAYS = 'Your plan placed this ride before your STC was measured, or you chose it yourself. It stays unless you change it.';
/** Hard efforts that would use four fifths of this rider's STC, in either version. */
const HARD = 'lib-vo2-hr-45', HARD_NAME = 'Jones Point';

const replace = (page: Page) => page.getByRole('dialog', { name: /^Replace / });
async function openReplace(page: Page): Promise<void> {
  await go(page, `#/workout/${HARD}?from=calendar&date=${dayFrom(0)}`);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(replace(page).locator('.sort-line')).toBeVisible();
}
const offered = async (page: Page): Promise<string[]> => (await replace(page).locator('button.cal-item b').allInnerTexts()).map((t) => t.trim());

test('the Replace list, before the STC is measured and after; a hard ride already on the calendar stays, and says why', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(180_000);
  await answers(page);
  const s = await setUpByHand(page, { power: true, hr: true, ftp: 200, lthr: 162, maxHr: 184, weightLb: 160 });
  await go(page, '#/library');
  await expect(page.locator('main')).toContainText(/\d+ rides/);
  // The rides of batch 4 are in the Library, and the app proposes none of them until its switch is on.
  const library = -NOT_PROPOSED.size + Number((await page.locator('main').innerText()).match(/(\d+) rides/)![1]);
  await go(page, `#/workout/${HARD}?from=library`);
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);

  // No STC measured: the whole Library, no line about it, and nothing about STC on the ride's page.
  await openReplace(page);
  expect(await listed(page, '[role="dialog"]')).toBe(library);
  await expect(replace(page)).not.toContainText('STC are left out');
  const all = await offered(page);
  expect(all).toHaveLength(library);
  expect(all).toContain(HARD_NAME);
  await replace(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.stc-demand')).toHaveCount(0);
  // Started again it is the same: the rule alone changes nothing for this rider.
  await startAgain(page);
  await openReplace(page);
  expect(await offered(page)).toEqual(all);

  await measuredStc(page, 14_000);
  await openReplace(page);
  const now = await offered(page);
  expect(now.length).toBeLessThan(all.length);
  expect(await listed(page, '[role="dialog"]')).toBe(now.length);
  expect(now.length).toBeGreaterThan(100);
  expect(all).toEqual(expect.arrayContaining(now));
  await expect(replace(page)).toContainText(`Rides that would use more than ${MOST}% of your STC are left out. Search for one by name to see it.`);
  expect(now).not.toContain(HARD_NAME);
  await looksRight(s, info, 'Replace, with the STC measured');
  // A rider who looks for one finds it.
  await replace(page).getByRole('searchbox').or(replace(page).getByPlaceholder(/search/i)).first().fill(HARD_NAME);
  await expect.poll(() => offered(page)).toEqual([HARD_NAME]);
  await replace(page).getByRole('button', { name: 'Cancel' }).click();

  // The ride itself is still on the calendar, and its explanation ends with why.
  await page.locator('.stc-demand').getByRole('button', { name: /STC demand/ }).click();
  await expect(page.locator('.stc-demand')).toContainText(STAYS);
  expect((await page.locator('.stc-demand').innerText()).trim().endsWith(STAYS)).toBe(true);
  await looksRight(s, info, 'Why a ride above the limit is there');
  expect(await dayOnCalendar(page, 0)).toContain(HARD_NAME);
  // The same ride opened from the Library, for a day it is not on, says nothing of a plan.
  await go(page, '#/workout/lib-vo2-5x3?from=library');
  await page.locator('.stc-demand').getByRole('button', { name: /STC demand/ }).click();
  await expect(page.locator('.stc-demand')).not.toContainText('Your plan placed this ride');
  expect(s.problems).toEqual([]);
});

test('no ride offered reads above three quarters of the STC, and every ride left out does', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a sweep over the whole Library: once is enough');
  test.setTimeout(240_000);
  await answers(page);
  await setUpByHand(page, { power: true, hr: true, ftp: 200, lthr: 162, maxHr: 184, weightLb: 160 });
  await go(page, `#/workout/${HARD}?from=library`);
  await page.getByRole('button', { name: 'Ride today' }).click();
  await measuredStc(page, 14_000);
  await openReplace(page);
  const now = new Set(await offered(page));
  await replace(page).getByRole('button', { name: 'Cancel' }).click();
  // Each ride's own page, in the trainer's version, with its explanation open: the most it says is in use.
  const ids = (await libraryRides(page)).filter((id) => !/^lib-(ramp|stc|breath-steps|20min|lthr-30)$|20min-test/.test(id));
  const says = await page.evaluate(async (all) => {
    const until = async (ok: () => boolean, what: string) => { for (let i = 0; i < 2000; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, i < 50 ? 2 : 10)); } throw new Error(what); };
    const h1 = () => document.querySelector('main h1')?.textContent?.trim() ?? '';
    const out: Array<{ name: string; word: string; most: number }> = [];
    for (const id of all) {
      const was = document.querySelector('main table.steps') ? h1() : '';
      location.hash = `#/workout/${id}?from=library`;
      await until(() => !!document.querySelector('main table.steps') && h1() !== was, id);
      const v = [...document.querySelectorAll<HTMLButtonElement>('main [aria-label="Version"] button')].find((b) => b.textContent === 'Trainer');
      if (v && v.getAttribute('aria-pressed') !== 'true') { v.click(); await until(() => v.getAttribute('aria-pressed') === 'true', id); }
      const box = document.querySelector<HTMLElement>('main .stc-demand');
      if (!box) { out.push({ name: h1(), word: '', most: 0 }); continue; }
      if (!/How much of your/.test(box.textContent ?? '')) { box.querySelector('button')!.click(); await until(() => /How much of your/.test(box.textContent ?? ''), id); }
      const t = box.textContent ?? '';
      const most = t.match(/the most in use is (\d+)%/) ?? undefined;
      const each = [...(t.match(/uses (\d+)% of your STC|In use at the end of each effort: ([\d%, ]+)/)?.[0] ?? '').matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
      out.push({ name: h1(), word: t.match(/STC demand: (Beyond your STC|Very high|High|Moderate|Low)/)?.[1] ?? '', most: most ? Number(most[1]) : Math.max(0, ...each) });
    }
    return out;
  }, ids);
  expect(says.length).toBeGreaterThan(270);
  const held = new Set(LIBRARY.filter((w) => NOT_PROPOSED.has(w.id)).map((w) => w.name));
  expect(says.filter((r) => held.has(r.name) && now.has(r.name))).toEqual([]);
  const wrong = says.filter((r) => !held.has(r.name)).filter((r) => (r.word === 'Beyond your STC' || r.most > MOST) === now.has(r.name));
  expect(wrong).toEqual([]);
  expect(says.filter((r) => !now.has(r.name)).length).toBeGreaterThan(10);
});
