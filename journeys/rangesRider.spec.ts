import { expect, test } from '@playwright/test';
import { answers, go, looksRight, setUpByHand, simulatedTrainer } from './rider';
import { dropRide, openPlayer, plusOrMinus, readers, riding, settled, skipStep, stepLines, stepsBefore, targetFaults, widthOf, type Line } from './says';

/**
 * One ride from the Library, as a rider meets it at every size (25 Dec 2026): its targets are ranges on its page, narrower
 * on the trainer and wider on the road, and the player says the same range for the step being ridden. And a rider who has
 * no FTP: no watts anywhere, the zones by feel, and a ride that says what it waits for. (Every ride in the Library:
 * journeys/ranges.spec.ts.)
 */
const RIDE = 'lib-ss-3x15';

test('a ride from the Library on the trainer and on the road, then ridden: every target the same range throughout', async ({ page }, info) => {
  test.setTimeout(150_000);
  await answers(page);
  const s = await setUpByHand(page, { power: true, hr: true, ftp: 240, lthr: 162, maxHr: 184, weightLb: 160 });
  await readers(page);
  await go(page, `#/workout/${RIDE}?from=library`);
  await expect(page.locator('table.steps')).toBeVisible();
  const version = page.getByRole('group', { name: 'Version' });
  const pick = async (name: 'Trainer' | 'Road'): Promise<Line[]> => {
    await version.getByRole('button', { name, exact: true }).click();
    await expect(version.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    return stepLines(page);
  };
  const road = await pick('Road');
  await looksRight(s, info, 'The road version');
  const trainer = await pick('Trainer');
  await looksRight(s, info, 'The trainer version');
  expect([...targetFaults('Trainer', trainer), ...targetFaults('Road', road), ...plusOrMinus(await page.locator('main').innerText())]).toEqual([]);
  expect(trainer.map((l) => [l.name, l.seconds, l.times])).toEqual(road.map((l) => [l.name, l.seconds, l.times]));
  const ranged = trainer.filter((l) => /–/.test(l.by.Watts));
  expect(ranged.length).toBeGreaterThan(1);
  trainer.forEach((l, i) => { if (/–/.test(l.by.Watts)) expect(widthOf(road[i].by.Watts), `${l.name}: ${l.by.Watts} on the trainer, ${road[i].by.Watts} on the road`).toBeGreaterThan(widthOf(l.by.Watts)); });
  // The easy steps have a ceiling and no floor.
  expect(trainer.filter((l) => l.easy).map((l) => l.by.Watts)).toEqual(expect.arrayContaining(['up to 132 W']));

  // In the player: before the ride, then step by step, the trainer version's own ranges.
  await simulatedTrainer(page);
  await openPlayer(page, RIDE);
  const watts = new Set(trainer.map((l) => l.by.Watts));
  for (const l of await stepsBefore(page)) expect([...watts].some((w) => l.endsWith(w)), l).toBe(true);
  await page.getByRole('button', { name: 'Start ride' }).click();
  await expect(page.locator('.rd-target').first()).toBeVisible({ timeout: 15_000 });
  const met = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const r = await riding(page), said = r.target.match(/^Target (\d+–\d+ W|up to \d+ W)( |$)/)?.[1];
    expect(said, `${r.step}: ${r.target}`).toBeDefined();
    expect([...watts], r.step).toContain(said);
    met.add(said!);
    expect(plusOrMinus(await page.locator('body').innerText())).toEqual([]);
    if (i === 1) await looksRight(s, info, 'Riding a step');
    if (i < 3) await skipStep(page);
  }
  expect([...met].filter((t) => /–/.test(t)).length).toBeGreaterThan(0);
  await dropRide(page);
  expect(s.problems).toEqual([]);
});

test('a rider who does not know their FTP: zones by feel, no watts made up, and a ride that says what it waits for', async ({ page }, info) => {
  test.setTimeout(120_000);
  await answers(page);
  const s = await setUpByHand(page, { power: true });
  await readers(page);
  await go(page, `#/workout/${RIDE}?from=library`);
  await expect(page.locator('main')).toContainText('Your FTP and threshold heart rate are not known yet, so there are no watts or beats per minute: ride each zone by feel');
  const steps = await stepLines(page);
  expect(steps.length).toBeGreaterThan(3);
  for (const l of steps) { expect(Object.keys(l.by).filter((h) => /Watts|Heart rate|FTP/.test(h)), l.name).toEqual([]); expect(l.by.Zone, l.name).toMatch(/^zone \d$/); }
  const number = /\d ?W\b|\d ?(?:watts|bpm)\b/;
  expect(await settled(page, 'main')).not.toMatch(number);
  await looksRight(s, info, 'A ride, no FTP');

  await simulatedTrainer(page);
  await go(page, `#/play/workout/${RIDE}`);
  await page.locator('.pl-dev', { hasText: /Smart trainer/i }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  // The player opens this rider's rides by power, as their plan's test finds the FTP. The ride starts, by feel: no watts, and nothing held (25 Dec 2026).
  await expect(page.getByRole('button', { name: 'Power', exact: true }).first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.player')).toContainText('You ride by feel, with your gears: each step says how hard it should feel.');
  await expect(page.locator('.player')).not.toContainText(/threshold heart rate/i);
  expect(await settled(page, '.player')).not.toMatch(number);
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible();
  await looksRight(s, info, 'The player, no FTP');
  // The rider types the FTP they learn, and the same page has its watts.
  await go(page, '#/settings');
  const ftp = page.locator('.field:has(> label:text-is("FTP (watts)")) input').first();
  await expect(ftp).toHaveValue('');
  await ftp.fill('240'); await ftp.blur();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await go(page, `#/workout/${RIDE}?from=library`);
  await expect(page.locator('table.steps')).toContainText(/\d+–\d+ W/);
  const known = await stepLines(page);
  expect(known.every((l) => /^(\d+–\d+|up to \d+) W$/.test(l.by.Watts))).toBe(true);
  expect(known.every((l) => !Object.keys(l.by).some((h) => /Heart rate/.test(h)))).toBe(true);
  expect(s.problems).toEqual([]);
});
