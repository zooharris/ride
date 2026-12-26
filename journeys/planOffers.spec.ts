import { expect, test, type Page } from '@playwright/test';
import { answers, go, looksRight, setUpByHand, type Answers, type Session } from './rider';
import { LIBRARY } from '../src/library/workouts';
import { NOT_PROPOSED } from '../src/library/batch4';
import { libraryRides, measuredStc, oneLine, putRows, settled, startAgain, table } from './says';

/**
 * Which rides a plan offers, as a rider meets them (25 Dec 2026; Build 2): a rider getting ready for a fast group ride in
 * twelve weeks' time, who then falls behind. Once their STC is measured nothing above 75% of it is offered, by a new plan,
 * by Check the plan or by the Replace list; before that nothing changes. The Library's 61 newest rides can be chosen and are
 * placed by no plan. And Check the plan leaves a hard ride alone when the best one is hardly better.
 *
 * The plan starts on a Monday, whatever day the journey runs: a plan depends on the day of the week it starts.
 */
const RIDER: Answers = { power: true, hr: true, ftp: 200, lthr: 162, maxHr: 184, weightLb: 160, hours: 8 };
const MOST = 75, SEVEN_WEEKS = 49;
const monday = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); return d; })();
/** Midday, `n` days after the plan's Monday. */
const at = (n: number): Date => { const d = new Date(monday); d.setDate(d.getDate() + n); return d; };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface Placed { id: string; date: string; workoutId: string }
const rideOf = new Map(LIBRARY.filter((w) => w.kind === 'ride').map((w) => [w.id, w])), named = new Map([...rideOf.values()].map((w) => [w.name, w]));
/** The rides on the calendar, in order of day. */
const ridesPlaced = async (page: Page): Promise<Placed[]> => (await table<Placed & Record<string, unknown>>(page, 'planned')).filter((p) => rideOf.has(p.workoutId)).map(({ id, date, workoutId }) => ({ id, date, workoutId })).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

async function begin(page: Page): Promise<Session> {
  await answers(page);
  await page.clock.install({ time: monday });
  return setUpByHand(page, RIDER);
}
/** Later on, with nothing ridden since. */
async function later(page: Page, days: number): Promise<void> {
  await page.clock.setSystemTime(at(days));
  await startAgain(page);
}
/** Builds a plan, and reads every ride of every week from it, as the page lists them. */
async function build(page: Page, goal: RegExp, event?: { kind: string; miles: number }, least = 20): Promise<string[]> {
  await go(page, '#/plan');
  const last = page.getByRole('button', { name: 'Discard', exact: true });
  if (await last.count()) { await last.click(); await expect(last).toHaveCount(0); }
  await page.getByRole('radio', { name: goal }).click();
  if (event) {
    await page.locator('.goal-box', { hasText: 'Kind of event' }).locator('select').selectOption({ label: event.kind });
    await page.locator('.goal-box', { hasText: 'Distance' }).locator('input').fill(String(event.miles));
  }
  await page.getByRole('button', { name: 'Build the plan' }).click();
  const weeks = page.locator('button.plan-week');
  await expect(weeks.first()).toBeVisible();
  const out: string[] = [];
  for (let i = 0; i < await weeks.count(); i++) {
    const week = page.locator('.panel', { has: page.locator('button.plan-week') }).nth(i), inside = week.locator('.stack');
    await expect(async () => { if (!(await inside.count())) await weeks.nth(i).click(); await expect(inside).toHaveCount(1, { timeout: 1000 }); }).toPass();   // one is open already, and only one at a time
    const all = inside.locator('.cal-item .t > b');            // none in the event's own week, when that is its first day
    out.push(...(await all.allInnerTexts()).map((t) => oneLine(t).replace(/ · [^·]*$/, '')).filter((t) => named.has(t)));
  }
  expect(out.length, 'the rides of the plan').toBeGreaterThan(least);
  return out;
}
const groupRide = (page: Page, least?: number) => build(page, /^An event on a date/, { kind: 'Fast group ride or race', miles: 50 }, least);
async function place(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Put it on the calendar' }).click();
  await expect(page).toHaveURL(/#\/calendar/, { timeout: 30_000 });
}

interface Offer { day: string; was: string; now: string }
/** Check the plan, pressed; the changes of ride it recommends, as listed. */
async function check(page: Page): Promise<Offer[]> {
  await go(page, '#/plan');
  await page.getByRole('button', { name: 'Check the plan' }).click();
  const panel = page.locator('.panel', { has: page.getByRole('button', { name: 'Check the plan' }) }).first();
  await expect(panel).toContainText(/Recommended changes|No changes recommended/);
  const more = panel.getByRole('button', { name: /^Show all/ });
  if (await more.count()) await more.click();
  const lines = (await settled(page, '.panel.accent')).split('\n').map(oneLine);
  return lines.flatMap((l) => { const m = l.match(/^(\w{3}, \w{3} \d+) · (.+) → (.+)$/); if (!m) return []; const name = (t: string) => t.split(' · ')[0]; return named.has(name(m[3])) ? [{ day: m[1], was: name(m[2]), now: name(m[3]) }] : []; });
}
const dayWords = (n: number) => at(n).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** The most of the STC a ride uses, as its own page says, in the version of the day it is on; undefined where the page says nothing of STC. */
async function mostOfStc(page: Page, name: string, date?: string): Promise<number | undefined> {
  await go(page, `#/workout/${named.get(name)!.id}?${date ? `from=calendar&date=${date}` : 'from=library'}`);
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  await settled(page, 'main');
  const box = page.locator('main .stc-demand');
  if (!(await box.count())) return undefined;
  if (!/How much of your/.test(await box.innerText())) await box.getByRole('button', { name: /STC demand/ }).click();
  await expect(box).toContainText('How much of your');
  const t = oneLine(await box.innerText());
  if (/uses none of your STC/.test(t)) return 0;
  const said = t.match(/the most in use is (\d+)%|effort above FTP uses (\d+)%|In use at the end of each effort: ([\d%, ]+)/);
  expect(said, t).not.toBeNull();
  return Math.max(...(said![1] ?? said![2] ?? said![3]).match(/\d+/g)!.map(Number));
}

test('a rider\'s STC, measured seven weeks into their plan: until then nothing says STC, and from then on nothing above 75% of it is offered', async ({ page }, info) => {
  test.setTimeout(300_000);
  const s = await begin(page);
  const first = await groupRide(page);
  expect(await groupRide(page), 'the same plan, built again').toEqual(first);
  await expect(page.locator('main')).not.toContainText('of your STC');
  await place(page);
  const calendar = await ridesPlaced(page);

  // Seven weeks later nothing has been ridden, and the check offers other rides, one of them above the limit. (Until the
  // Library's changes of 25 Dec 2026 it did so after ten days; since them it offers nothing then.)
  await later(page, SEVEN_WEEKS);
  const before = await check(page);
  expect(before.length, 'rides offered with no STC measured').toBeGreaterThan(0);
  expect(await mostOfStc(page, before[0].now), 'a page with no STC measured').toBeUndefined();

  await measuredStc(page, 11_000);
  // What the calendar has stays, those above the limit too.
  expect(await ridesPlaced(page)).toEqual(calendar);
  const now = await check(page);
  await looksRight(s, info, 'Check the plan, with the STC measured');
  expect(now.length, 'rides offered with the STC measured').toBeGreaterThan(0);
  for (const o of now) expect(await mostOfStc(page, o.now) ?? 0, `${o.now}, offered`).toBeLessThanOrEqual(MOST);
  const over: string[] = [];
  for (const o of before) if ((await mostOfStc(page, o.now) ?? 0) > MOST) over.push(o.now);
  expect(over.length, 'rides offered before that are above the limit').toBeGreaterThan(0);
  for (const name of over) expect(now.map((o) => o.now)).not.toContain(name);
  expect(await ridesPlaced(page)).toEqual(calendar);
  await looksRight(s, info, 'A ride above the limit, from the Library');

  // The Replace list of a hard day leaves the same rides out.
  const hard = calendar.find((p) => p.date > iso(at(SEVEN_WEEKS)) && /^(vo2max|threshold|anaerobic|sweetspot|tempo)$/.test(rideOf.get(p.workoutId)!.family))!;
  await go(page, `#/workout/${hard.workoutId}?from=calendar&date=${hard.date}`);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  const list = page.getByRole('dialog', { name: /^Replace / });
  await expect(list).toContainText(`Rides that would use more than ${MOST}% of your STC are left out. Search for one by name to see it.`);
  const offered = (await list.locator('button.cal-item b').allInnerTexts()).map((t) => t.trim());
  expect(offered.length).toBeGreaterThan(100);
  for (const name of over) expect(offered).not.toContain(name);
  await list.getByRole('button', { name: 'Cancel' }).click();

  // A new plan in its place: every ride of it within the limit, each read from its own page on its own day.
  await go(page, '#/plan');
  await page.getByRole('button', { name: 'Cancel plan' }).click();
  await expect(page.getByRole('button', { name: 'Cancel plan' })).toHaveCount(0);
  await groupRide(page, 12);   // the event is five weeks away by now, so it has fewer rides
  await place(page);
  const seen = new Set<string>(), above: string[] = [];
  let used = 0;
  // From today on: the days that the first plan had before it stay on the calendar as they were, unridden.
  for (const p of (await ridesPlaced(page)).filter((x) => x.date >= iso(at(SEVEN_WEEKS)))) {
    const w = rideOf.get(p.workoutId)!, once = `${w.id} ${new Date(`${p.date}T12:00`).getDay() % 6 === 0}`;
    if (seen.has(once)) continue;
    seen.add(once);
    const most = await mostOfStc(page, w.name, p.date) ?? 0;
    used = Math.max(used, most);
    if (most > MOST) above.push(`${w.name} on ${p.date}: ${most}%`);
  }
  expect(above).toEqual([]);
  // Hard enough, and not too hard: its hardest ride still uses a good part of the STC.
  expect(used).toBeGreaterThan(50);
  expect(s.problems).toEqual([]);
});

test('Check the plan leaves a hard ride alone when the best one is hardly better, and offers another for one that is not', async ({ page }, info) => {
  test.setTimeout(180_000);
  const s = await begin(page);
  await groupRide(page);
  await place(page);
  // The Thursday of the fifth week has a threshold ride. OFFERED is the best of its kind for that day once the weeks before
  // it have passed; NEARLY is within the four points by which a ride on the calendar stays, and WORSE is not.
  const THURSDAY = 31, GIVEN = 'Broad Run', OFFERED = 'Signal Hill', NEARLY = 'Mill Mountain', WORSE = 'Vesuvius';
  const day = (await ridesPlaced(page)).find((p) => p.date === iso(at(THURSDAY)))!;
  expect(rideOf.get(day.workoutId)!.name, 'the ride the plan gives that Thursday').toBe(GIVEN);
  for (const n of [OFFERED, NEARLY, WORSE]) expect(named.get(n)!.family).toBe(named.get(GIVEN)!.family);
  /** The same plan, placed with another ride of the kind on that day. */
  const placedWith = async (name: string) => {
    const row = (await table<Record<string, unknown>>(page, 'planned')).find((p) => p.id === day.id)!;
    await putRows(page, 'planned', [{ ...row, workoutId: named.get(name)!.id }]);
    await startAgain(page);
  };
  await later(page, 24);
  // Nothing has been ridden for 24 days: the check offers to build the weeks ahead again (26 Dec 2026), and says so.
  const calendar = await ridesPlaced(page);
  expect((await check(page)).length, 'rides of the weeks built again').toBeGreaterThan(0);
  const plan = page.locator('.panel.accent').first();
  await expect(plan).toContainText('These changes build the weeks ahead again from the fitness you have today. Nothing changes until you accept it.');
  await expect(plan).toContainText(/hard rides?/);
  await looksRight(s, info, 'Check the plan after a long break');
  // Turned down as a whole, it changes nothing, and from then on the check is the ordinary one, which this journey is about.
  await plan.getByRole('button', { name: 'Reject all' }).click();
  await expect(plan).toContainText('No changes recommended');
  expect(await ridesPlaced(page)).toEqual(calendar);
  await check(page);
  await expect(plan).not.toContainText('build the weeks ahead again');
  await placedWith(NEARLY);
  expect((await check(page)).filter((o) => o.day === dayWords(THURSDAY)), `${NEARLY} stays`).toEqual([]);
  await looksRight(s, info, 'Check the plan, the ride kept');
  await placedWith(WORSE);
  expect((await check(page)).filter((o) => o.day === dayWords(THURSDAY)), `another ride in place of ${WORSE}`).toEqual([{ day: dayWords(THURSDAY), was: WORSE, now: OFFERED }]);
  await looksRight(s, info, 'Check the plan, another ride offered');
  // Accepted, it is on the calendar, and the check has nothing more to say about that day.
  await page.locator('.panel.accent .stack > div', { hasText: `${WORSE}` }).last().getByRole('button', { name: 'Accept' }).first().click();
  // The one replaced and the new one change places in one step (26 Dec 2026): the page is only given time to make it.
  await expect.poll(async () => rideOf.get((await ridesPlaced(page)).find((p) => p.date === iso(at(THURSDAY)))?.workoutId ?? '')?.name).toBe(OFFERED);
  expect((await check(page)).filter((o) => o.day === dayWords(THURSDAY))).toEqual([]);
  expect(s.problems).toEqual([]);
});

test('the 61 newest rides: each is in the Library, one is chosen and put on the calendar, and no plan places any', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await begin(page);
  const newest = [...NOT_PROPOSED].map((id) => rideOf.get(id)!);
  expect(newest).toHaveLength(61);
  expect(await libraryRides(page)).toEqual(expect.arrayContaining(newest.map((w) => w.id)));
  // One of them, found by its name, opened, and put on today.
  const one = newest.find((w) => !w.trainerOnly && w.bases.includes('power'))!;
  const search = page.getByPlaceholder(/search/i).or(page.getByRole('searchbox')).first();
  await search.fill(one.name);
  await page.locator(`main a[href*="#/workout/${one.id}"]`).first().click();
  await expect(page.getByRole('heading', { level: 1, name: one.name, exact: true })).toBeVisible();
  await looksRight(s, info, 'One of the newest rides');
  await page.getByRole('button', { name: 'Ride today' }).click();
  await expect(page).toHaveURL(/#\/calendar/);
  expect((await ridesPlaced(page)).map((p) => p.workoutId)).toEqual([one.id]);

  // Plans for four goals, and one more once the STC is known: none of the 61 in any.
  const names = new Set(newest.map((w) => w.name));
  const none = (plan: string[], what: string) => expect(plan.filter((n) => names.has(n)), what).toEqual([]);
  none(await build(page, /^Raise FTP/), 'to raise the FTP');
  none(await build(page, /^Raise VO2max/), 'to raise VO2max');
  none(await build(page, /^General fitness/), 'general fitness');
  none(await groupRide(page), 'a fast group ride');
  await measuredStc(page, 11_000);
  none(await groupRide(page), 'a fast group ride, with the STC measured');
  await place(page);
  // The one the rider chose is still there; the Replace list shows one of the others only to a rider who looks for it.
  const placed = await ridesPlaced(page);
  expect(placed.filter((p) => NOT_PROPOSED.has(p.workoutId)).map((p) => p.workoutId)).toEqual([one.id]);
  const other = newest.find((w) => w.id !== one.id && !w.trainerOnly && w.bases.includes('power'))!;
  await go(page, `#/workout/${one.id}?from=calendar&date=${iso(monday)}`);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  const list = page.getByRole('dialog', { name: /^Replace / });
  await expect(list.locator('.sort-line')).toBeVisible();
  const offered = async () => (await list.locator('button.cal-item b').allInnerTexts()).map((t) => t.trim());
  none(await offered(), 'the Replace list');
  await list.getByRole('searchbox').or(list.getByPlaceholder(/search/i)).first().fill(other.name);
  await expect.poll(offered).toContain(other.name);
  await list.getByRole('button', { name: 'Cancel' }).click();
  expect(s.problems).toEqual([]);
});
