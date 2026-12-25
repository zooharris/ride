/**
 * Help's picture of Antogo Cockpit (23 Dec 2026): three of its ready-made ride pages (Flight deck, Main and Ride chart),
 * on its own simulated ride, forty-two minutes in, side by side so that a wide, low card in Help shows whole numbers. They
 * are in Cockpit's Day look for a light picture and its Night look for a dark one; the
 * line that says the ride is simulated is Cockpit's, and stays. Cockpit is an iPhone app, so the one picture serves all
 * three versions of Help. Cockpit is a project of its own: build it there, serve it, and give its address here:
 *   npx vite build && npx vite preview --port 4188        (in Cockpit's folder)
 *   node shots/cockpit.mjs http://localhost:4188          (here; about five minutes)
 * A copy of this file run in Cockpit's folder, with this project's public/help as the second argument, takes half a minute.
 */
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { join } from 'node:path';

const at = process.argv[2] ?? 'http://localhost:4188', OUT = process.argv[3] ?? join(process.cwd(), 'public', 'help');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const f = (field, size, look = 'number') => ({ id: `help-${field}`, kind: 'field', field, look, size });
const pages = [
  { id: 'help-deck', name: 'Flight deck', blocks: [f('p3', 'XL', 'tape'), f('hr', 'L', 'tape'), f('spd', 'S'), f('cad', 'S'), f('grade', 'S'), f('ep', 'S'), f('ei', 'S'), f('dist', 'S')] },
  { id: 'help-main', name: 'Main', blocks: [f('p3', 'XL'), f('hr', 'M'), f('cad', 'M'), f('spd', 'M'), f('dist', 'M')] },
  { id: 'help-chart', name: 'Ride chart', blocks: [{ id: 'help-c', kind: 'chart', size: 'XL' }, f('p3', 'L'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('ep', 'S'), f('el', 'S'), f('asc', 'S')] },
];
const TOP = 59, BOTTOM = 34;   // the room iOS keeps on this iPhone; the empty strip at the top is left out of the picture
for (const [look, theme] of [['light', 'day'], ['dark', 'night']]) {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.clock.install({ time: new Date('2026-12-17T10:05:00') });
  await page.addInitScript(({ theme, pages, TOP, BOTTOM }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ version: 3, pages, metrics: 'effective', climbShow: 'off', theme, autoLook: false, autoLookSet: true, ftp: 255, maxHr: 186, welcomed: true, setupDone: true, swipeHintSeen: true }));
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `.screen { padding-top: ${TOP + 10}px !important; padding-bottom: ${BOTTOM + 12}px !important; }`; document.head.appendChild(s); });
  }, { theme, pages, TOP, BOTTOM });
  await page.goto(`${at}/?nosplash`);
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  await page.waitForTimeout(500);
  // The simulated ride's pretend car would be over the page at some moments; it is kept off the road, and so
  // are the alerts the clock's jump sets off.
  await page.evaluate(() => { const h = window.antogoHub; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.setVehicles = function () { this.vehicles = []; }; h.stepAlerts = function () { this.alerts = []; }; });
  await page.clock.runFor(42 * 60_000);
  const W = 330, GAP = 27, screens = [];
  for (const i of [0, 1, 2]) {
    await page.getByRole('tab').nth(i).evaluate((el) => el.click());
    await page.waitForTimeout(900);
    const png = await page.screenshot({ clip: { x: 0, y: TOP - 2, width: 393, height: 852 - TOP + 2 - BOTTOM } });
    screens.push(await sharp(png).resize({ width: W }).png().toBuffer());
  }
  const { height } = await sharp(screens[0]).metadata();
  const round = Buffer.from(`<svg width="${W}" height="${height}"><rect width="${W}" height="${height}" rx="22"/></svg>`);
  const cut = await Promise.all(screens.map((x) => sharp(x).composite([{ input: round, blend: 'dest-in' }]).png().toBuffer()));
  const whole = await sharp({ create: { width: 1100, height: height + 2 * GAP, channels: 3, background: look === 'light' ? '#c3cbe0' : '#05070d' } })
    .composite(cut.map((input, i) => ({ input, left: GAP + 1 + i * (W + GAP), top: GAP }))).png().toBuffer();
  for (const v of ['computer', 'iphone', 'ipad']) await sharp(whole).webp({ quality: 80 }).toFile(join(OUT, `cockpit-${v}-${look}.webp`));
}
await browser.close();
