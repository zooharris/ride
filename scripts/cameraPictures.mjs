// Pictures for the addendum of 14 Dec, night: the swipe-down menu's camera section (idle, keeping a clip, recording),
// the camera settings sheet (top and scrolled), the rear light's card with Brake light (Lights and Each light), a light
// card with Off last, and the phone splash with the new slogan. The simulated ride's pretend camera light and pretend
// radar stand in for real units. Usual iPhone (16) and the smallest (SE); every look for the menu.
// Run after `npm run build`:  node scripts/cameraPictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'camera-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, 16: { w: 393, h: 852, top: 59, bottom: 34 } };
const LOOKS = ['night', 'day', 'black', 'red'];
const server = await preview({ preview: { port: 4187, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const notes = [];

async function open(phone, look, splash = false) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: ${e}`));
  await page.addInitScript(({ look, P }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, welcomed: true, setupDone: true, swipeHintSeen: true }));
    const css = `.screen, .rm-page { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P });
  await page.goto(`http://localhost:4187/${splash ? '' : '?nosplash'}`);
  return { ctx, page, shot: (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` }) };
}
const cut = (page) => page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => { const cs = getComputedStyle(e); return e.children.length === 0 && e.textContent.trim() && (cs.textOverflow === 'ellipsis' || cs.whiteSpace === 'nowrap') && e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent.trim().slice(0, 40)));
const quiet = (page) => page.evaluate(() => { const h = window.antogoHub; h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.moment = { ...h.moment, moment: 'none' }; h.tell(); });
const menu = (page) => page.locator('.sr-only[aria-label="Open lights, sound and lock"]').dispatchEvent('click');

for (const phone of Object.keys(PHONES)) for (const look of LOOKS) {
  const { ctx, page, shot } = await open(phone, look);
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  await page.waitForTimeout(4000);
  await quiet(page);
  await menu(page);
  await page.waitForTimeout(500);
  await shot('menu-idle');
  const fit = await page.locator('.rm-sheet.top').evaluate((e) => ({ scroll: e.scrollHeight, client: e.clientHeight }));
  notes.push(`${phone} ${look}: swipe-down menu ${fit.scroll <= fit.client + 1 ? 'fits without scrolling' : `scrolls (${fit.scroll} of ${fit.client})`}`);
  for (const t of await cut(page)) faults.push(`${phone} ${look} menu: cut "${t}"`);
  await page.evaluate(() => window.antogoHub.cameraClip());
  await page.waitForTimeout(500);
  await shot('menu-clip');
  await page.evaluate(() => window.antogoHub.cameraClip());
  await page.waitForTimeout(400);
  // Recording because of the radar, as the unit reports it (the pretend camera in On radar activity with a car behind).
  await page.evaluate(() => { const c = window.antogoHub.camera().camera; c.state = { ...c.state, values: { ...c.state.values, mode: 2 }, radarRecording: true }; window.antogoHub.tell(); });
  await page.waitForTimeout(300);
  await shot('menu-recording');
  await page.evaluate(() => { const c = window.antogoHub.camera().camera; c.state = { ...c.state, values: { ...c.state.values, mode: 0 }, radarRecording: false }; window.antogoHub.tell(); });
  if (look === 'night' || look === 'day') {
    await page.getByRole('button', { name: /Camera settings/ }).click();
    await page.waitForTimeout(500);
    await shot('camera-settings');
    for (const t of await cut(page)) faults.push(`${phone} ${look} settings: cut "${t}"`);
    await page.locator('.cam-list').evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await page.waitForTimeout(300);
    await shot('camera-settings-foot');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Each light/ }).click();
    await page.waitForTimeout(400);
    await shot('each-light');
    for (const t of await cut(page)) faults.push(`${phone} ${look} each light: cut "${t}"`);
  }
  await ctx.close();
}

// Lights: the pretend radar's tail light with Brake light, and Off last on both lights.
for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  const { ctx, page, shot } = await open(phone, look);
  await page.evaluate(() => {
    const h = window.antogoHub;
    h.lookNearby = () => {}; h.scan = async () => {};
    h.practice = true;
    h.lights.set('practice-radar', { kind: 'garmin', modes: [{ mode: 1, name: 'Max solid' }, { mode: 2, name: 'Peloton' }, { mode: 3, name: 'Night flash' }, { mode: 4, name: 'Day flash' }, { mode: 5, name: 'Off' }], mode: 2 });
    h.lights.set('practice-front', { kind: 'garmin', modes: [{ mode: 6, name: 'Off' }, { mode: 1, name: 'High' }, { mode: 2, name: 'Medium' }, { mode: 3, name: 'Low' }, { mode: 4, name: 'Night flash' }, { mode: 5, name: 'Day flash' }], mode: 4 });
    h.brakes.set('practice-radar', 'flashing');
    h.tell();
  });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Lights/ }).click();
  await page.waitForTimeout(500);
  await shot('lights');
  for (const t of await cut(page)) faults.push(`${phone} ${look} lights: cut "${t}"`);
  await ctx.close();
}

for (const phone of Object.keys(PHONES)) {
  const { ctx, page, shot } = await open(phone, 'night', true);
  await page.waitForTimeout(3200);
  await shot('splash');
  await ctx.close();
}
console.log(notes.join('\n'));
console.log(faults.length ? `FAULTS (${faults.length}):\n${faults.join('\n')}` : 'No faults.');
await browser.close();
await server.httpServer.close();
