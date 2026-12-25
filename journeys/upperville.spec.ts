import { expect, test } from '@playwright/test';
import { answers, go, makePlan, setUpByHand } from './rider';
import { dayFrom, dayOnCalendar, putRows, startAgain, table } from './says';

/**
 * The Library's Upperville was missing its set until 23 Dec 2026, and was step for step the steady ride Clarke's Gap. An
 * easy day a plan gave it becomes Clarke's Gap when the app next starts. A ride the rider put there, one already done and
 * everything else on the calendar stay as they are, and starting again changes nothing more.
 */
type Entry = Record<string, unknown> & { id: string; date: string; workoutId: string };
const EASY = 'The second long day of the week: this week asks for 2½ hours. Steady zone 2, fuel from the first half hour.';

test('an old Upperville a plan placed becomes Clarke’s Gap once; the rider’s own and a done one stay; nothing else moves', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'one size is enough: nothing here depends on it');
  await answers(page);
  await setUpByHand(page, { power: true, hr: true, ftp: 240, lthr: 162, maxHr: 184, weightLb: 160 });
  await makePlan(page);
  const [plan] = await table<{ id: string; name: string }>(page, 'plans');
  const at = '2026-12-01T08:00:00.000Z';
  const mk = (id: string, date: string, over: Record<string, unknown> = {}): Entry => ({ id, date, workoutId: 'trail-ss-4x15', basis: 'power', status: 'planned', planId: plan.id, planName: plan.name, note: 'Base 2', reason: EASY, updatedAt: at, ...over });
  const chosen = { planId: undefined, planName: undefined, note: undefined, reason: undefined };
  await putRows(page, 'planned', [
    mk('old-easy', dayFrom(9)), mk('old-later', dayFrom(16)),
    mk('by-hand', dayFrom(10), chosen),
    mk('sweet-spot-day', dayFrom(11), { reason: 'Sweet spot: this week asks for 55 minutes just under FTP.' }),
    mk('done', dayFrom(-2), { status: 'completed', loggedSeconds: 9000, userEdited: true, replacedAt: at }),
  ]);
  const before = await table<Entry>(page, 'planned');
  await startAgain(page);
  const byId = (rows: Entry[]) => new Map(rows.map((r) => [r.id, r]));
  await expect.poll(async () => byId(await table<Entry>(page, 'planned')).get('old-later')?.workoutId).toBe('trail-long-150');
  await page.waitForTimeout(1500);
  const after = byId(await table<Entry>(page, 'planned'));
  expect([...after.keys()].sort()).toEqual(before.map((r) => r.id).sort());
  for (const r of before) expect(after.get(r.id), r.id).toEqual(/^old-/.test(r.id) ? { ...r, workoutId: 'trail-long-150', updatedAt: '2026-12-01T08:00:00.001Z' } : r);

  // What the rider sees on each of those days, by the calendar's own list.
  const shows = (offset: number) => dayOnCalendar(page, offset);
  expect(await shows(9)).toContain('Clarke’s Gap'); expect(await shows(9)).not.toContain('Upperville');
  expect(await shows(16)).toContain('Clarke’s Gap');
  expect(await shows(10)).toContain('Upperville');
  expect(await shows(11)).toContain('Upperville');
  await go(page, `#/workout/trail-long-150?from=calendar&date=${dayFrom(9)}`);
  await expect(page.getByRole('heading', { name: 'Clarke’s Gap' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Ride it at a steady, easy pace in zone 2, and eat from the first half hour on.');

  // Started again, twice: nothing more changes, the time each was last changed included.
  for (let i = 0; i < 2; i++) { await startAgain(page); await page.waitForTimeout(2000); }
  expect(byId(await table<Entry>(page, 'planned'))).toEqual(after);
});
