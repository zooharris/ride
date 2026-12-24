// Pictures and checks for Todd's changes of 14 Dec, 11:40 pm: a lone heart-rate device titled "Heart rate"; the Apple
// Watch with a card on Sensors like any sensor; the chooser only while two or more devices giving a measure are connected.
// The simulated ride's pretend units stand in for real ones; outside a ride, the real watch's link and a made-up strap are
// set by hand (a browser has no watch and no Bluetooth). Usual iPhone (16) and the smallest (SE), Night and Day.
// Run after `npm run build`:  node scripts/hrWatchPictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'hr-watch-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, 16: { w: 393, h: 852, top: 59, bottom: 34 } };
const server = await preview({ preview: { port: 4190, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const KNOWN = [{ id: 'dev-c', name: 'Chest strap', kinds: ['hr'] }, { id: 'dev-b', name: 'Crank meter', kinds: ['power', 'cadence'] }];

async function open(phone, look, known = false) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P, known, KNOWN }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true, ...(known ? { sensors: KNOWN } : {}) }));
    const css = `.screen, .rm-page { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P, known, KNOWN });
  await page.goto('http://localhost:4190/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  return { ctx, page, shot, where: `${phone} ${look}` };
}
const still = (page) => page.evaluate(() => { const h = window.antogoHub; h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.moment = { ...h.moment, moment: 'none' }; h.stepAlerts = function () { this.alerts = []; }; h.alerts = []; h.tell(); });
async function rideSensors(page, quiet) {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  if (quiet) await page.evaluate((q) => { window.antogoHub.practiceQuiet = q; }, quiet);
  await page.waitForTimeout(3500); await still(page); await page.waitForTimeout(300);
  await page.locator('.sr-only[aria-label="Open the ride menu: end and more"]').dispatchEvent('click');
  await page.getByRole('button', { name: /^More/ }).click();
  await page.getByRole('button', { name: /^Sensors/ }).click();
  await page.waitForTimeout(600);
}
/** What the Sensors tab shows: the chooser's groups and rows, the cards' titles and lines, and any text cut. */
const read = (page) => page.evaluate(() => ({
  groups: [...document.querySelectorAll('.src-group')].map((g) => ({ cap: g.querySelector('.src-cap')?.textContent, rows: [...g.querySelectorAll('.src-name')].map((r) => r.textContent) })),
  sentence: !!document.querySelector('.src-choice p'),
  cards: [...document.querySelectorAll('.tz-card.sensor')].map((c) => `${c.querySelector('b').textContent} | ${c.querySelector('small').textContent} | ${c.querySelector('.tz-read')?.textContent ?? ''}`),
  cut: [...document.querySelectorAll('.tz *, .src-choice *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim()),
  dots: [...document.querySelectorAll('.tz *')].filter((e) => e.children.length === 0 && /…|\.\.\./.test(e.textContent)).map((e) => e.textContent),
}));
const foot = async (page) => { await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200); };
const expect = (where, ok, what, got) => { if (!ok) faults.push(`${where}: ${what} (${JSON.stringify(got)})`); };
const seen = {};

for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  // From a ride: the pretend strap and the pretend watch both connected: the chooser, each by its name.
  let { ctx, page, shot, where } = await open(phone, look);
  await rideSensors(page);
  let r = await read(page); seen[`${where} ride two`] = r;
  expect(where, r.groups.length === 1 && r.groups[0].rows.join() === 'Pretend heart strap,Pretend watch' && r.sentence, 'ride, two: chooser for heart rate with the strap and the watch', r.groups);
  expect(where, r.cards.some((c) => c.startsWith('Pretend watch | Heart rate · standing by · battery 60%')), 'ride, two: the watch card standing by', r.cards);
  expect(where, !r.cut.length && !r.dots.length, 'ride, two: text cut', [r.cut, r.dots]);
  await shot('ride-two'); await foot(page); await shot('ride-two-foot');
  // The watch chosen: in use, with its reading at the right.
  await page.evaluate(() => { const h = window.antogoHub; h.update({ sources: { ...h.settings.sources, hr: 'practice-watch' } }); });
  await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, 0)); await page.waitForTimeout(2500);
  r = await read(page); seen[`${where} ride watch in use`] = r;
  expect(where, r.cards.some((c) => /^Pretend watch \| Heart rate · in use · battery 60% \| \d+bpm$/.test(c)), 'ride: the watch in use with its reading', r.cards);
  await shot('ride-watch-inuse');
  await ctx.close();

  // From a ride: the watch silent, so one heart-rate device: "Heart rate", and no chooser at all.
  ({ ctx, page, shot, where } = await open(phone, look));
  await rideSensors(page, 'practice-watch');
  r = await read(page); seen[`${where} ride one`] = r;
  expect(where, !r.groups.length && !r.sentence, 'ride, one: no chooser and no sentence', r);
  expect(where, r.cards.some((c) => c.startsWith('Heart rate | Heart rate · battery 90%')) && !r.cards.some((c) => c.includes('watch')), 'ride, one: the strap titled Heart rate, no watch card', r.cards);
  await shot('ride-one'); await foot(page); await shot('ride-one-foot');
  await ctx.close();

  // From the main Menu, outside a ride: the real watch's link set by hand. A strap known but not connected is not counted.
  ({ ctx, page, shot, where } = await open(phone, look, true));
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.evaluate(() => { const h = window.antogoHub; h.watch.status = { supported: true, paired: true, installed: true, reachable: true }; h.tell(); });
  await page.waitForTimeout(300);
  await shot('menu-tile-one');
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(500);
  r = await read(page); seen[`${where} menu one`] = r;
  expect(where, !r.groups.length && !r.sentence, 'menu, watch alone (strap known, away): no chooser', r);
  expect(where, r.cards.join() === 'Heart rate | Heart rate · standing by | ', 'menu, watch alone: one card, Heart rate, standing by', r.cards);
  await shot('menu-one');
  // The made-up strap connects too, and the watch is the one in use: the chooser, the watch by its name with its reading.
  await page.evaluate(() => { const h = window.antogoHub; h.linked.add('dev-c'); h.update({ sources: { ...h.settings.sources, hr: 'apple-watch' } }); });
  // The watch's heart rate comes in by the link's own path, as from the phone's side.
  for (let i = 0; i < 4; i++) { await page.evaluate(() => { const h = window.antogoHub; h.watch.take({ t: Date.now(), k: 'hr', bpm: 117 }); h.tell(); }); await page.waitForTimeout(250); }
  await page.waitForTimeout(300);
  r = await read(page); seen[`${where} menu two`] = r;
  expect(where, r.groups.length === 1 && r.groups[0].rows.join() === 'Chest strap,Apple Watch' && r.sentence, 'menu, two: chooser with the strap and the watch', r.groups);
  expect(where, r.cards.includes('Apple Watch | Heart rate · in use | 117bpm') && r.cards.some((c) => c.startsWith('Chest strap | Heart rate')), 'menu, two: both by name, the watch in use', r.cards);
  expect(where, !r.cut.length && !r.dots.length, 'menu, two: text cut', [r.cut, r.dots]);
  await shot('menu-two');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(300);
  await shot('menu-tile-two');
  await ctx.close();
}

await browser.close(); server.httpServer.close();
console.log(JSON.stringify(seen['16 night ride two'], null, 1), JSON.stringify(seen['se day menu two'], null, 1));
console.log(faults.length ? `FAULTS:\n${faults.join('\n')}` : 'No faults.');
process.exit(0);
