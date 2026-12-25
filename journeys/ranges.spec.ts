import { expect, test } from '@playwright/test';
import { answers, go, looksRight, makePlan, setUp, simulatedTrainer } from './rider';
import { clockSeconds, dropRide, isRange, libraryRides, openPlayer, plusOrMinus, readers, ridePages, riding, settled, skipStep, stepLines, stepsBefore, targetFaults, totalOf, widthOf } from './says';

/**
 * Every target is a range (24 Dec 2026; Build 2): on every ride's page, before a ride and during it, on Today, the
 * calendar, the plan and its print, and in what is sent. A range on the trainer, a wider one on the road, "up to" for easy
 * riding, and "all out" only for a sprint of 15 seconds or less. Never one number, and never a number plus or minus another.
 */

/** Ridden to watts the trainer holds exactly, and shown as one number: the ramp test, the STC test and Breathing Steps. */
const SET_WATTS = ['lib-ramp', 'lib-stc', 'lib-breath-steps'];

test('every ride in the Library: ranges in both versions, wider on the road, the same length', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'a sweep over the whole Library: once is enough');
  test.setTimeout(240_000);
  await setUp(page, 'power');
  await readers(page);
  const ids = await libraryRides(page);
  expect(ids.length).toBeGreaterThan(280);
  for (const id of SET_WATTS) expect(ids).toContain(id);
  const rides = await ridePages(page, ids.filter((id) => !SET_WATTS.includes(id)));
  const faults: string[] = [];
  let own = 0, joined = 0;
  for (const r of rides) {
    const at = (v: string) => `${r.name} (${v})`;
    faults.push(...targetFaults(at('Trainer'), r.trainer), ...plusOrMinus(r.body).map((l) => `${r.name}: "${l}"`));
    // A ride for the trainer only has one version, and its page says so.
    if (!r.road) { if (!/Trainer only:/.test(r.body)) faults.push(`${r.name}: no road version`); continue; }
    faults.push(...targetFaults(at('Road'), r.road));
    const length = clockSeconds(r.clock);
    if (totalOf(r.trainer) !== length || totalOf(r.road) !== length) faults.push(`${r.name}: ${r.clock} at its head, ${totalOf(r.trainer)} s of steps on the trainer, ${totalOf(r.road)} s on the road`);
    // The same step on the road is wider, in watts and in shares; one a rule or a hand has changed is another step.
    const same = r.trainer.length === r.road.length && r.trainer.every((l, i) => l.name === r.road![i].name && l.seconds === r.road![i].seconds && l.times === r.road![i].times);
    if (same) r.trainer.forEach((l, i) => { for (const h of ['% of FTP', 'Watts']) if (/–/.test(l.by[h]) && widthOf(r.road![i].by[h]) <= widthOf(l.by[h])) faults.push(`${r.name}, ${l.name}: ${l.by[h]} on the trainer and ${r.road![i].by[h]} on the road`); });
    else if (r.road.length < r.trainer.length) joined++;
    else own++;
    // No range narrower than 15 watts on the trainer or 20 on the road.
    for (const [v, lines, least] of [['Trainer', r.trainer, 15], ['Road', r.road, 20]] as const) for (const l of lines) if (/–/.test(l.by.Watts ?? '') && widthOf(l.by.Watts) < least) faults.push(`${at(v)}, ${l.name}: ${l.by.Watts}`);
  }
  expect(faults).toEqual([]);
  // The sweep met rides of each kind: some with steps joined for the road, some with steps written for it.
  expect(joined).toBeGreaterThan(0);
  expect(own).toBeGreaterThan(0);
});

/** Twenty rides across the kinds: easy, long, tempo, sweet spot, threshold, over-unders, VO2max, short efforts, sprints, races, skills. */
const TWENTY = ['lib-spin-30', 'lib-z2-90', 'trail-long-150', 'lib-tempo-3x15', 'lib-ss-3x15', 'in-ss-bursts', 'lib-thr-2x20', 'lib-over-under', 'b2-ou-crisscross', 'lib-vo2-4x5', 'b2-vo2-3015', 'b2-vo2-pyramid', 'lib-anaerobic-6x1',
  'lib-sprints', 'b2-sprint-flying', 'b1-mix-crit-70', 'b2-gravel', 'b2-z2-standing-80', 'g-back-bay-4', 'g-damascus-3'];

test('twenty rides across the kinds, on this size', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-night', 'the whole Library is read on a computer; here a phone, once');
  const s = await setUp(page, 'power');
  await readers(page);
  const rides = await ridePages(page, TWENTY);
  expect(rides.flatMap((r) => [...targetFaults(`${r.name} (Trainer)`, r.trainer), ...targetFaults(`${r.name} (Road)`, r.road!), ...plusOrMinus(r.body)])).toEqual([]);
  for (const r of rides) expect(totalOf(r.road!), r.name).toBe(totalOf(r.trainer));
  await looksRight(s, info, 'A ride with sprints, its steps on the road');
});

test('Today, the calendar, the plan, its print and what is sent: every target a range', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop-day', 'what is asked for and sent is the same at every size');
  test.setTimeout(150_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await readers(page);
  await makePlan(page);
  const seen: string[] = [];
  const look = async (hash: string) => { await go(page, hash); const text = await settled(page); expect(plusOrMinus(text), hash).toEqual([]); seen.push(hash); return text; };
  await look('#/calendar');
  // The first ride still to come that is no test, by its own page, on the day it is planned for.
  const plan = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('main a[href*="#/plan/"]')].map((a) => a.getAttribute('href')!)[0]);
  await look('#/plan');
  const open = plan ?? await page.getByRole('link', { name: 'Open', exact: true }).first().getAttribute('href');
  await look(open!);
  await look(open!.replace('#/plan/', '#/print/').replace(/\?.*/, ''));
  await look('#/calendar');
  const list = page.getByRole('button', { name: 'List', exact: true });
  if (await list.isVisible()) await list.click();
  const rides = await page.locator('main a[href*="#/workout/"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href')!))]);
  let sent = 0;
  for (const h of rides) {
    if (sent === 3) break;
    // From another page each time, so nothing of the last ride's is still open.
    await go(page, '#/plan');
    await go(page, h);
    await expect(page.locator('main h1').first()).toBeVisible();
    const send = page.getByRole('button', { name: /^Send to my devices by power/ });
    if (/\btest\b/i.test(await page.locator('main h1').first().innerText()) || !(await send.first().waitFor({ timeout: 2500 }).then(() => true, () => false))) continue;
    // Its page, on its own day.
    const name = await page.locator('main h1').first().innerText();
    expect(targetFaults(name, await stepLines(page))).toEqual([]);
    // What its page says is sent, line by line, and what the data service was sent.
    await page.getByRole('button', { name: 'Show what is sent to your devices' }).click();
    const text = await page.locator('main .sent-steps').innerText();
    const before = s.ledger.events.length;
    await send.first().click();
    await expect.poll(() => s.ledger.events.length).toBeGreaterThan(before);
    // The page says it in words, the data service gets it in its own: every step a range, "up to", or free, in both.
    for (const [words, step, target] of [[text, /: \d+ (?:second|minute|hour)/, /, (?:\d+–\d+% of FTP|up to \d+% of FTP|all out, with no target|no target)/], [String(s.ledger.events[s.ledger.events.length - 1].description), /^\s*- .*\d+(?:m|s|h)/, /\d+-\d+%|freeride/]] as Array<[string, RegExp, RegExp]>) {
      const steps = words.split('\n').filter((l) => step.test(l));
      expect(steps.length, words).toBeGreaterThan(2);
      for (const l of steps) expect(l, name).toMatch(target);
      expect(plusOrMinus(words)).toEqual([]);
    }
    sent++;
  }
  expect(sent, 'rides sent').toBe(3);
});

test('the ride player: before the ride, in every step, and in what comes next', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(180_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await simulatedTrainer(page);
  await openPlayer(page, 'b2-sprint-tired');
  const before = await stepsBefore(page);
  expect(before.length).toBeGreaterThan(6);
  for (const l of before) expect(l).toMatch(/\d+–\d+ W$|up to \d+ W$|10 ?s All out$|0:10 · All out$|^Sprint, all out All out$/);
  await page.getByRole('button', { name: 'Start ride' }).click();
  await expect(page.getByRole('button', { name: 'End ride' }).first()).toBeVisible();
  await expect(page.locator('.rd-target').first()).toBeVisible({ timeout: 15_000 });
  let sprints = 0, next = '';
  for (let i = 0; i < 11; i++) {
    const r = await riding(page);
    if (next) expect(next).toContain(r.step.replace(/^Zone \d · /, ''));
    if (/all out/i.test(r.step)) {
      sprints++;
      expect(r.target).toMatch(/^All out\. No number to hit/);
      expect(await page.locator('body').innerText()).toMatch(/of 0:10/);
    } else expect(r.target, r.step).toMatch(/^Target (\d+–\d+ W|up to \d+ W)( |$)/);
    expect(plusOrMinus(await page.locator('body').innerText())).toEqual([]);
    // On a computer the next step's target is named with it.
    if (await page.locator('.rd-next').count()) expect(r.next).toMatch(/\d+–\d+ W$|up to \d+ W$|0:10 · All out$/);
    else expect(r.list, r.step).toMatch(/Now · (\d+–\d+ W|up to \d+ W|All out)/);
    if (i === 8) await looksRight(s, info, 'A sprint');
    next = r.next;
    await page.waitForTimeout(1200);                      // a step left within its first second has nothing to list afterwards
    await skipStep(page);
  }
  expect(sprints).toBe(2);
  // Afterwards a sprint has its power, and no share of time on a target it never had.
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  const dots = page.locator('.rp-dots button', { hasText: 'Efforts' });
  if (await dots.count()) await dots.first().click();
  const efforts = page.locator('.rd-table tbody tr');
  await expect(efforts.first()).toBeVisible();
  const rows = (await efforts.allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  const mine = rows.filter((t) => /^Sprint, all out/.test(t));
  expect(mine.length).toBeGreaterThan(0);
  for (const t of mine) expect(t).not.toMatch(/\d%/);
  expect(rows.some((t) => /^Sweet spot.*\d%/.test(t))).toBe(true);
});

test('a step whose only change is its cadence says so, wherever the step is named', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(180_000);
  await answers(page);
  await setUp(page, 'power');
  await readers(page);
  await simulatedTrainer(page);
  // Dunn Loring, Occoquan and Catoctin Creek: one target throughout, ridden at one cadence and then another.
  for (const [id, rpms] of [['lib-ss-3x15', [80, 95]], ['b1-z2-tiers-75', [80, 90, 100]], ['b2-z2-65', [90, 80, 100]]] as const) {
    const [ride] = await ridePages(page, [id]);
    for (const [v, lines] of [['Trainer', ride.trainer], ['Road', ride.road!]] as const) {
      const at = lines.filter((l) => l.rpm), targets = new Set(at.map((l) => l.by.Watts));
      expect(targets.size, `${ride.name}, ${v}: one target`).toBe(1);
      expect(at.slice(0, rpms.length).map((l) => l.rpm), `${ride.name}, ${v}`).toEqual([...rpms]);
      for (const l of at) expect(isRange(l.by.Watts)).toBe(true);
    }
    await openPlayer(page, id);
    const before = await stepsBefore(page);
    for (const rpm of rpms) expect(before.join('\n'), `${ride.name}, before the ride`).toContain(`· ${rpm} rpm`);
    await page.getByRole('button', { name: 'Start ride' }).click();
    await expect(page.locator('.rd-target').first()).toBeVisible({ timeout: 15_000 });
    await skipStep(page);
    for (let i = 0; i < rpms.length; i++) {
      await expect(page.locator('body'), `${ride.name}, step ${i + 1}`).toContainText(`Target ${rpms[i]}`);
      const r = await riding(page);
      if (i + 1 < rpms.length) { expect(r.next, `${ride.name}, what comes next`).toContain(`${rpms[i + 1]} rpm`); await skipStep(page); }
    }
    await dropRide(page);
  }
});
