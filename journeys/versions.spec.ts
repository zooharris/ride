import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { Decoder, Stream } from '@garmin/fitsdk';
import { answers, go, looksRight, makePlan, setUp } from './rider';
import { readers, ridePages, settled, table, type Line } from './says';

/**
 * The trainer version and the road version of a ride (24 Dec 2026; Build 2): the switch on its page, the choice asked for
 * when it is sent or saved as a file, and what is really in the file or sent: the ranges of the version chosen, read
 * back from the file itself.
 */

interface FileStep { name: string; seconds: number; low?: number; high?: number; times: number; rpm?: number }
/** The steps in a Garmin workout file, a set's steps once with how many times they are ridden. */
function fitSteps(path: string): FileStep[] {
  const d = new Decoder(Stream.fromByteArray(Array.from(readFileSync(path))));
  expect(d.checkIntegrity()).toBe(true);
  const { messages } = d.read();
  const out: FileStep[] = [], at: number[] = [];   // where each message's step is among the steps: a set's repeat is a message too
  for (const s of (messages.workoutStepMesgs ?? []) as unknown as Array<Record<string, unknown>>) {
    if (s.durationType === 'repeatUntilStepsCmplt') { at.push(out.length); for (const x of out.slice(at[Number(s.durationStep ?? s.durationValue)])) x.times = Number(s.repeatSteps ?? s.targetValue); continue; }
    at.push(out.length);
    out.push({ name: String(s.wktStepName ?? ''), seconds: Number(s.durationTime ?? s.durationValue), low: s.customTargetPowerLow as number | undefined, high: s.customTargetPowerHigh as number | undefined, times: 1, rpm: s.secondaryCustomTargetCadenceLow as number | undefined });
  }
  return out;
}
/** The power each step of a Zwift file holds, as a share of FTP, in the order ridden. */
const zwoSteps = (path: string) => [...readFileSync(path, 'utf8').matchAll(/<(SteadyState|FreeRide) Duration="(\d+)"(?: Power="([\d.]+)")?/g)].map((m) => ({ seconds: Number(m[2]), power: m[3] ? Number(m[3]) : undefined }));

/** The stand-in rider's FTP. */
const FTP = 255;
/** What a page's line and a file's step must agree on. */
function sameStep(l: Line, f: FileStep, where: string): void {
  expect({ seconds: f.seconds, times: f.times, rpm: f.rpm }, `${where}, ${l.name}`).toEqual({ seconds: l.seconds, times: l.times, rpm: l.rpm });
  const share = l.by['% of FTP'];
  if (/all out/.test(share)) { expect(f.low, `${where}, ${l.name}`).toBeUndefined(); return; }
  // The file holds whole percents of the rider's own watts, so each end is within a point of what the page says; the two
  // versions are two points apart or more at each end, so one can never pass for the other.
  const [, low, high] = l.by.Watts.match(/^(?:(\d+)–|up to )(\d+) W$/)!, at = (w: string) => (Number(w) / FTP) * 100, is = `${where}, ${l.name}: ${l.by.Watts}`;
  expect(Math.abs(f.high! - at(high)), `${is}, the file's upper end ${f.high}%`).toBeLessThanOrEqual(1);
  // "Up to" goes with a lower end far below any riding, since a file must have one.
  if (low) expect(Math.abs(f.low! - at(low)), `${is}, the file's lower end ${f.low}%`).toBeLessThanOrEqual(1);
  else expect(f.low, is).toBeLessThanOrEqual(10);
}

const sheet = (page: Page) => page.getByRole('dialog', { name: /^Download workout file/ });
async function save(page: Page, version: 'Road' | 'Trainer', format: string): Promise<string> {
  await page.getByRole('button', { name: 'Download workout file' }).first().click();
  const which = sheet(page).getByRole('group', { name: 'Version' });
  await sheet(page).getByText(format).click();
  await which.getByRole('button', { name: version }).click();
  await expect(which.getByRole('button', { name: version })).toHaveAttribute('aria-pressed', 'true');
  const [d] = await Promise.all([page.waitForEvent('download'), sheet(page).getByRole('button', { name: 'Download', exact: true }).click()]);
  await expect(sheet(page)).toHaveCount(0);
  return (await d.path())!;
}

test('the file saved holds the ranges of the version chosen, step for step', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(150_000);
  const s = await setUp(page, 'power');
  await readers(page);
  // One target ridden at two cadences; a fast start that the road joins to its effort; sprints; steps written for the road.
  const rides = await ridePages(page, ['lib-ss-3x15', 'lib-vo2-4x5', 'b2-sprint-tired', 'b2-ss-kicks']);
  const [dunn, rosslyn, , kicks] = rides;
  // Rosslyn on the road: each effort is one steady five minutes, and the page says why there are fewer steps.
  expect(rosslyn.trainer.filter((l) => /VO2max/.test(l.name)).map((l) => l.seconds)).toEqual([60, 240]);
  expect(rosslyn.road!.filter((l) => /VO2max/.test(l.name)).map((l) => l.seconds)).toEqual([300]);
  await go(page, '#/workout/lib-vo2-4x5?from=library');
  const versions = page.getByRole('group', { name: 'Version' });
  await versions.getByRole('button', { name: 'Trainer' }).click();
  await expect(page.locator('main')).toContainText('For a trainer: each range is at least 15 watts wide.');
  await versions.getByRole('button', { name: 'Road' }).click();
  await expect(page.locator('main')).toContainText('For riding outdoors: wider ranges, at least 20 watts');
  await expect(page.locator('main')).toContainText('Steps too close to tell apart on a road are joined');
  await looksRight(s, info, 'Rosslyn, on the road');
  // Dunn Loring keeps its steps, each one wider.
  expect(dunn.trainer.map((l) => l.name)).toEqual(dunn.road!.map((l) => l.name));
  expect(dunn.road!.map((l) => l.by.Watts)).not.toEqual(dunn.trainer.map((l) => l.by.Watts));
  // Chester Gap's pushes are 15 seconds on the trainer and a full minute on the road.
  expect(kicks.trainer.find((l) => l.name === 'Push')?.seconds).toBe(15);
  expect(kicks.road!.some((l) => l.seconds === 60 && l.times > 1 && !l.easy)).toBe(true);
  for (const r of rides) {
    await go(page, `#/workout/${r.id}?from=library`);
    for (const [version, lines] of [['Road', r.road!], ['Trainer', r.trainer]] as const) {
      const steps = fitSteps(await save(page, version, '.fit (Garmin and most bike computers)'));
      expect(steps.length, `${r.name}, ${version}`).toBe(lines.length);
      lines.forEach((l, i) => sameStep(l, steps[i], `${r.name}, ${version}`));
    }
  }
  // A Zwift file holds one number for each step, the middle of its range, and the sheet says so.
  await go(page, '#/workout/lib-vo2-4x5?from=library');
  await page.getByRole('button', { name: 'Download workout file' }).first().click();
  await sheet(page).getByText('.zwo (Zwift)').click();
  await expect(sheet(page)).toContainText('each target goes in as the middle of its range');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  for (const [version, lines] of [['Road', rosslyn.road!], ['Trainer', rosslyn.trainer]] as const) {
    const steps = zwoSteps(await save(page, version, '.zwo (Zwift)'));
    expect(steps.reduce((t, x) => t + x.seconds, 0)).toBe(lines.reduce((t, l) => t + l.seconds * l.times, 0));
    const effort = lines.find((l) => /VO2max/.test(l.name))!, [, low, high] = effort.by['% of FTP'].match(/(\d+)–(\d+)%/)!.map(Number);
    const held = steps.find((x) => x.seconds === effort.seconds && (x.power ?? 0) > 1)!.power! * 100;
    expect(held, `${version}: ${effort.by['% of FTP']}`).toBeGreaterThan(low); expect(held).toBeLessThan(high);
    expect(Math.abs(held - (low + high) / 2)).toBeLessThanOrEqual(1);
  }
  expect(s.problems).toEqual([]);
});

test('sending asks which version, sends that one, and starts on it next time', async ({ page }, info) => {
  test.skip(!['laptop-day', 'phone-night'].includes(info.project.name), 'a computer and a phone size');
  test.setTimeout(150_000);
  await answers(page);
  const s = await setUp(page, 'power');
  await readers(page);
  await makePlan(page);
  // A ride of the plan's on a day it is ridden outdoors.
  const planned = (await table<{ id: string; workoutId: string; date: string }>(page, 'planned')).filter((p) => /^(lib|trail|in|b1|b2|b3|c|g)-/.test(p.workoutId) && !/ramp|stc|20min|lthr/.test(p.workoutId)).sort((a, b) => a.date.localeCompare(b.date));
  const outdoors = planned.find((p) => [0, 6].includes(new Date(`${p.date}T12:00:00`).getDay()))!;
  await go(page, `#/workout/${outdoors.workoutId}?from=calendar&date=${outdoors.date}`);
  await expect(page.getByRole('group', { name: 'Version' }).getByRole('button', { name: 'Road' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Send to my devices by power, road version' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose how to send' }).click();
  const panel = page.getByRole('dialog', { name: 'How to send' });
  await expect(panel).toContainText(/Road \(wider ranges, for a road\) is your plan's choice for a (Saturday|Sunday)\./);
  await panel.getByRole('group', { name: 'Version' }).getByRole('button', { name: 'Trainer' }).click();
  await looksRight(s, info, 'How to send');
  const sent = () => s.ledger.events.filter((e) => String(e.start_date_local ?? '').startsWith(outdoors.date) && /\d%/.test(String(e.description ?? '')));
  const widths = () => [...String(sent().at(-1)!.description).matchAll(/ (\d+)-(\d+)%/g)].filter((m) => Number(m[1]) > 30).map((m) => Number(m[2]) - Number(m[1]));
  await panel.getByRole('button', { name: /^Send/ }).click();
  await expect(page.locator('main')).toContainText('By power, trainer version.');
  const trainer = widths();
  expect(trainer.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Choose how to send' }).click();
  await panel.getByRole('group', { name: 'Version' }).getByRole('button', { name: 'Road' }).click();
  await panel.getByRole('button', { name: /^Send/ }).click();
  await expect(page.locator('main')).toContainText('By power, road version.');
  await expect.poll(() => widths().every((w, i) => w > (trainer[i] ?? 0))).toBe(true);
  // The calendar says how it went.
  await go(page, '#/calendar');
  const list = page.getByRole('button', { name: 'List', exact: true });
  if (await list.isVisible()) await list.click();
  expect(await settled(page)).toMatch(/Sent, by power, road/);
  // The last choice for a day outdoors is where the next one starts.
  const next = planned.find((p) => p.date > outdoors.date && [0, 6].includes(new Date(`${p.date}T12:00:00`).getDay()))!;
  await go(page, `#/workout/${next.workoutId}?from=calendar&date=${next.date}`);
  await page.getByRole('button', { name: 'Choose how to send' }).click();
  await expect(panel).toContainText('Road (wider ranges, for a road) is what you chose last time.');
  expect(s.problems).toEqual([]);
});
