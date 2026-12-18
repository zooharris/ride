import { expect, test, type Page } from '@playwright/test';
import { answers, setUp, simulatedTrainer } from './rider';
import { phoneFaults } from '../src/ui/phoneFit';

/**
 * The ride player's head (17 Dec 2026): during the Ramp Test an iPhone's head holds the ride's name and three buttons,
 * Stop the test, End ride and Pause. With a long name the name was squeezed to one letter a line. At each of the six
 * sizes, with a short and a long name, during an ordinary ride and during a test: the name is never broken inside a word,
 * stays readable, and all three buttons are there to press, inside the screen.
 */
const SIZES = [
  { name: 'iPhone upright', w: 390, h: 844 }, { name: 'iPhone on its side', w: 844, h: 390 },
  { name: 'iPad upright', w: 820, h: 1180 }, { name: 'iPad on its side', w: 1180, h: 820 },
  { name: 'small Mac window', w: 1024, h: 680 }, { name: 'large Mac window', w: 1680, h: 1000 },
];
const PHONES = [
  { name: 'iPhone 16 Pro', w: 402, h: 874, top: 62, bottom: 34, side: 62, low: 21 },
  { name: 'iPhone 16', w: 393, h: 852, top: 59, bottom: 34, side: 59, low: 21 },
  { name: 'iPhone 16 Pro Max', w: 440, h: 956, top: 62, bottom: 34, side: 62, low: 21 },
  { name: 'iPhone SE', w: 375, h: 667, top: 20, bottom: 0, side: 0, low: 0 },
];
const NAMES = ['Ramp Test', 'Cowpasture and Taylorstown long climbing intervals'];

/** What is wrong with the head as it stands, in words. */
async function headFaults(page: Page, testing: boolean): Promise<string[]> {
  return page.evaluate((testing) => {
    const out: string[] = [];
    const W = innerWidth;
    const head = document.querySelector('.rp-bar, .pl-head');
    if (!head) return ['no head'];
    const name = head.querySelector<HTMLElement>('.rp-name, .rd-name');
    if (!name) return ['no name'];
    const r = name.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(name).lineHeight) || parseFloat(getComputedStyle(name).fontSize) * 1.2;
    const lines = Math.round(r.height / lh);
    const words = (name.textContent ?? '').trim().split(/\s+/);
    // Broken inside a word: more lines than words, or the box narrower than its longest word needs.
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(name).font};letter-spacing:${getComputedStyle(name).letterSpacing}`;
    document.body.appendChild(probe);
    const widest = Math.max(...words.map((w) => { probe.textContent = w; return probe.getBoundingClientRect().width; }));
    probe.remove();
    if (lines > words.length) out.push(`the name takes ${lines} lines for ${words.length} words`);
    if (r.width + 1 < Math.min(widest, W - 24)) out.push(`the name's box (${Math.round(r.width)}px) is narrower than its longest word (${Math.round(widest)}px)`);
    if (name.scrollWidth > name.clientWidth + 1) out.push('the name runs out of its box');
    for (const label of ['Stop the test', 'End ride', 'Pause']) {
      const b = [...head.querySelectorAll('button')].find((x) => x.textContent?.trim() === label);
      if (!b) { if (label !== 'Stop the test' || testing) out.push(`no ${label} button`); continue; }
      const br = b.getBoundingClientRect();
      if (br.width < 40 || br.height < 40) out.push(`${label} is too small to press (${Math.round(br.width)}x${Math.round(br.height)})`);
      if (br.left < 0 || br.right > W + 1) out.push(`${label} is off the screen`);
      if (b.scrollWidth > b.clientWidth + 1) out.push(`${label}'s words run out of the button`);
    }
    return out;
  }, testing);
}

async function startRide(page: Page, workout: string): Promise<void> {
  await page.evaluate((h) => { location.hash = h; }, `#/play/workout/${workout}`);
  await page.locator('.pl-dev', { hasText: /Smart trainer/i }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.getByRole('button', { name: 'Start ride' }).click();
  await expect(page.getByRole('button', { name: 'End ride' }).first()).toBeVisible();
}

for (const [kind, workout] of [['during the Ramp Test', 'lib-ramp'], ['during an ordinary ride', 'lib-z2-60']] as const) {
  test(`the player's head ${kind}: the name whole, three buttons to press, at all six sizes`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-night' && info.project.name !== 'laptop-day', 'the six sizes are set here: the Mac windows on the computer, the iPhone and iPad on the touch screen');
    test.setTimeout(180_000);
    await answers(page);
    // The page's clock is the journey's, so the test's warm-up can be passed at once.
    const noon = new Date(); noon.setHours(12, 0, 0, 0);
    await page.clock.install({ time: noon });
    await setUp(page, 'power');
    await simulatedTrainer(page);
    await startRide(page, workout);
    // Past the warm-up, into the ramp itself, where Stop the test joins the head.
    await page.clock.runFor(6 * 60_000);
    if (workout === 'lib-ramp') await expect(page.getByRole('button', { name: 'Stop the test' }).first()).toBeVisible();
    const wrong: string[] = [];
    // A computer's window on the computer's own project; an iPhone and an iPad on the touch screen's, where the player
    // takes the touch screens' layouts.
    for (const s of SIZES.filter((x) => (info.project.name === 'laptop-day') === /Mac/.test(x.name))) {
      await page.setViewportSize({ width: s.w, height: s.h });
      await page.clock.runFor(600);
      await page.waitForTimeout(150);
      for (const n of NAMES) {
        await page.evaluate((t) => { for (const el of document.querySelectorAll('.rp-name, .pl-head .rd-name')) el.textContent = t; }, n);
        await page.waitForTimeout(50);
        for (const f of await headFaults(page, workout === 'lib-ramp')) wrong.push(`${s.name}, "${n}": ${f}`);
        if (process.env.HEAD_SHOTS) await page.screenshot({ path: `${process.env.HEAD_SHOTS}/${info.project.name}-${workout}-${s.name.replace(/ /g, '-')}-${n.length > 12 ? 'long' : 'short'}.png` });
      }
    }
    // On every iPhone, upright and on its side, with the room the clock, the notch and the home bar leave (as the phone
    // journey stands them in): the head on two lines still leaves the Ride page whole on one screen.
    if (info.project.name === 'phone-night') {
      for (const p of PHONES) for (const side of [false, true]) {
        const room = side ? { t: 0, b: p.low, l: p.side, r: p.side } : { t: p.top, b: p.bottom, l: 0, r: 0 };
        await page.setViewportSize(side ? { width: p.h, height: p.w } : { width: p.w, height: p.h });
        await page.evaluate((m) => {
          let el = document.getElementById('stand-in-room');
          if (!el) { el = document.createElement('style'); el.id = 'stand-in-room'; document.head.appendChild(el); }
          el.textContent = `:root { --safe-t: ${m.t}px !important; --safe-b: ${m.b}px !important; --safe-l: ${m.l}px !important; --safe-r: ${m.r}px !important; }`;
        }, room);
        for (const n of NAMES) {
          await page.evaluate((t) => { for (const el of document.querySelectorAll('.rp-name')) el.textContent = t; }, n);
          await page.clock.runFor(600);
          await page.waitForTimeout(150);
          for (const f of await page.evaluate(phoneFaults, { room, side })) wrong.push(`${p.name} ${side ? 'on its side' : 'upright'}, "${n}": ${f}`);
          for (const f of await headFaults(page, workout === 'lib-ramp')) wrong.push(`${p.name} ${side ? 'on its side' : 'upright'}, "${n}": ${f}`);
        }
      }
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
  });
}
