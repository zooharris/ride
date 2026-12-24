// Pictures for the brief of 14 Dec (sensors and lights by what they do, the fixes from the ride of 13 Dec): Sensors and
// Lights with a radar that is also a light, "Nearby, used before", the mid-ride "Found… Connect?" prompt, the lost strip,
// the Day turn band near a turn (and the band in every look), and the splash with the slogan in its new place. Each on
// the usual iPhone (16) and the smallest (SE), in every look where color matters.
// Run after `npm run build`:  node scripts/devicePictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'device-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, 16: { w: 393, h: 852, top: 59, bottom: 34 } };
const LOOKS = ['night', 'day', 'black', 'red'];
const server = await preview({ preview: { port: 4186, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];

// Made-up devices: nothing here names a real unit.
const KNOWN = [
  { id: 'dev-vue', name: 'Front camera light', label: 'Front camera light', kinds: ['light'], lightKind: 'camera', place: 'front', modes: [{ mode: 6, name: 'Off' }, { mode: 2, name: 'High' }] },
  { id: 'dev-h10', name: 'Heart strap', kinds: ['hr'] },
];

async function open(phone, look, splash = false) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: ${e}`));
  await page.addInitScript(({ look, P, KNOWN }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true, sensors: KNOWN }));
    const css = `.screen { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P, KNOWN });
  await page.goto(`http://localhost:4186/${splash ? '' : '?nosplash'}`);
  return { ctx, page, shot: (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` }) };
}

// Text cut short with dots, or running out of its box, anywhere on the screen.
const cut = (page) => page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => { const cs = getComputedStyle(e); return e.children.length === 0 && e.textContent.trim() && cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent.trim().slice(0, 40)));

for (const phone of Object.keys(PHONES)) {
  for (const look of LOOKS) {
    const { ctx, page, shot } = await open(phone, look);
    // A simulated ride, with a made-up route whose next turn is near and named from the map.
    await page.getByRole('button', { name: /^Menu/ }).click();
    await page.getByRole('button', { name: /Simulated ride/ }).click();
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      const h = window.antogoHub, lat0 = 38.95, lon0 = -77.35, n = 60;
      const lat = Array.from({ length: n }, (_, i) => lat0 + i * 0.0002), lon = Array.from({ length: n }, () => lon0), dist = lat.map((_, i) => i * 22.2);
      h.useRoute({ id: 'pic', name: 'Made-up loop', added: 0, lat, lon, ele: [], dist, length: dist[n - 1], ascent: 0, hasEle: false, cues: [], climbs: [] });
      const orig = h.reading.bind(h);
      h.reading = function () { const l = orig(); this.guide = { phase: 'onRoute', said: [] }; this.ahead = { ...(this.ahead ?? {}), along: 300, left: 1000, cue: { at: 420, kind: 'left', mapRoad: 'Glade Dr' }, cueIn: 120 }; return l; };
      h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; };
    });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const h = window.antogoHub; h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.moment = { ...h.moment, moment: 'none' }; h.tell(); });
    await page.waitForTimeout(500);
    await shot('turn-band');
    for (const t of await cut(page)) faults.push(`${phone} ${look} turn band: cut "${t}"`);
    // The mid-ride prompt for a known device switched on.
    await page.evaluate(() => { const h = window.antogoHub; h.stepFound = function () { this.foundAsk = 'dev-vue'; }; h.tell(); });
    await page.waitForTimeout(400);
    await shot('found');
    // The lost strip.
    await page.evaluate(() => { const h = window.antogoHub; h.stepFound = function () { this.foundAsk = undefined; }; h.foundAsk = undefined; h.stepAlerts = function () { this.alerts = [{ key: 'lost:dev-h10', level: 'amber', kind: 'sensor', word: 'HEART STRAP LOST', detail: 'Heart strap · trying to reconnect' }]; }; h.tell(); });
    await page.waitForTimeout(400);
    await shot('lost');
    await ctx.close();
  }
}

// Sensors and Lights: the pretend radar (which has a tail light) in both lists, and "Nearby, used before".
for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  const { ctx, page, shot } = await open(phone, look);
  // The simulated ride's pretend devices, shown without a ride on: the pretend radar has a tail light.
  await page.evaluate(() => {
    const h = window.antogoHub;
    h.lookNearby = () => {}; h.scan = async () => {};
    h.practice = true;
    h.lights.set('practice-radar', { kind: 'garmin', modes: [{ mode: 1, name: 'Max solid' }, { mode: 2, name: 'Peloton' }, { mode: 3, name: 'Night flash' }, { mode: 4, name: 'Day flash' }, { mode: 5, name: 'Off' }], mode: 2 });
    h.lights.set('practice-front', { kind: 'camera', modes: [{ mode: 6, name: 'Off' }, { mode: 1, name: 'High' }, { mode: 2, name: 'Medium' }, { mode: 3, name: 'Low' }, { mode: 4, name: 'Night flash' }, { mode: 5, name: 'Day flash' }], mode: 4 });
    h.found = [{ id: 'dev-vue', name: 'Front camera light', kinds: [] }, { id: 'dev-h10', name: 'Heart strap', kinds: ['hr'] }];
    h.tell();
  });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Sensors/ }).click();
  await page.waitForTimeout(500);
  await shot('sensors');
  for (const t of await cut(page)) faults.push(`${phone} ${look} sensors: cut "${t}"`);
  await page.locator('.screen').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await page.waitForTimeout(300);
  await shot('sensors-foot');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^Lights/ }).click();
  await page.waitForTimeout(500);
  await shot('lights');
  await page.locator('.screen').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await page.waitForTimeout(300);
  await shot('lights-foot');
  await ctx.close();
}

// The splash, with the slogan in its new place.
for (const phone of Object.keys(PHONES)) {
  const { ctx, page, shot } = await open(phone, 'night', true);
  await page.waitForTimeout(3200);
  await shot('splash');
  await ctx.close();
}
console.log(faults.length ? `FAULTS (${faults.length}):\n${faults.join('\n')}` : 'No faults.');
await browser.close();
await server.httpServer.close();
