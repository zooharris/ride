// The corrections of 10 Dec, items 3 and 6: on the four supported iPhones in the four looks, the workout page with a
// route (no map, the workout's own fields, the turn sign when a turn is near, none when it is far), and the Watch page
// (the picture of the watch, the strip, the card, Move, Hide and Delete, Watch look) fit with nothing cut off and no
// scrolling. In a browser there is no watch app to draw the picture, so its place is held by the stand-in of the same
// size. Run after `npm run build`:  node scripts/watchPhones.mjs [out] [phone…]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'watch-phones';
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0, stTop: 20 }, mini: { w: 375, h: 812, top: 50, bottom: 34 }, 16: { w: 393, h: 852, top: 59, bottom: 34 }, max: { w: 440, h: 956, top: 62, bottom: 34 } };
const pick = process.argv.slice(3);
const phones = Object.entries(PHONES).filter(([k]) => !pick.length || pick.includes(k));
const LOOKS = ['night', 'day', 'black', 'red'];
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4184, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const ZWO = '<workout_file><name>Sweet spot 3x10</name><sportType>bike</sportType><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/><SteadyState Duration="600" Power="0.9"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="600" Power="0.9"/><Cooldown Duration="600" PowerLow="0.7" PowerHigh="0.45"/></workout></workout_file>';

for (const [phone, P] of phones) for (const look of LOOKS) {
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true }));
    // On a ride the status strip is hidden; elsewhere every phone keeps it (the SE's is 20 points).
    const css = `.screen { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; } .screen:not(.ride) { padding-top: ${(P.stTop ?? P.top) + 10}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P });
  await page.goto('http://localhost:4184/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  const fits = (what) => page.evaluate((what) => {
    const bad = [], s = document.querySelector('.screen');
    if (s.scrollHeight > s.clientHeight + 1) bad.push(`${what}: scrolls (${s.scrollHeight} > ${s.clientHeight})`);
    for (const el of s.querySelectorAll('b, small, span, button, h1, p')) {
      if (getComputedStyle(el).display === 'none' || el.closest('.wp2-strip, .wp2-stand')) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') bad.push(`${what}: cut "${el.textContent.trim().slice(0, 30)}"`);
      const b = el.getBoundingClientRect();
      if (b.width && (b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5)) bad.push(`${what}: off the screen "${el.textContent.trim().slice(0, 30)}"`);
    }
    return bad;
  }, what);

  // The Watch page, as when the watch app is installed.
  await page.evaluate(() => { const h = window.antogoHub; h.watch.status = { ...h.watch.status, supported: true, paired: true, installed: true }; h.tell(); });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Watch/ }).click();
  await page.waitForTimeout(300);
  for (const f of await fits('watch page')) faults.push(`${phone} ${look}: ${f}`);
  const pic = await page.locator('.wp2-watch').boundingBox();
  if (!pic || pic.height < 150) faults.push(`${phone} ${look}: the watch picture is only ${pic?.height} points high`);
  await shot('watch-page');
  await page.getByRole('button', { name: /Four fields/ }).first().click();
  await page.locator('.wp2-stand button').nth(1).click();
  await page.waitForTimeout(200);
  for (const f of await fits('watch page, four fields')) faults.push(`${phone} ${look}: ${f}`);
  await shot('watch-page-four');
  await page.getByRole('button', { name: 'MOVE' }).click();
  await page.waitForTimeout(200);
  for (const f of await fits('watch page, moving')) faults.push(`${phone} ${look}: ${f}`);
  await shot('watch-page-moving');
  await page.getByRole('button', { name: 'DONE' }).click();
  await page.getByRole('button', { name: /WATCH LOOK/ }).click();
  await page.waitForTimeout(200);
  await shot('watch-look');
  await page.locator('.sheet .src-row').first().click();
  await page.locator('.wp2-head button').first().click();
  await page.waitForTimeout(200);

  // The workout page with a route: load a workout and a route, then ride.
  await page.getByRole('button', { name: 'Back' }).click().catch(() => undefined);
  await page.goto('http://localhost:4184/?nosplash');
  await page.getByRole('button', { name: /^Workouts/ }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'Sweet spot.zwo', mimeType: 'application/xml', buffer: Buffer.from(ZWO) });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const h = window.antogoHub;
    h.useWorkout({ workout: h.fileWorkouts[0].workout, basis: 'power' });
    const n = 60, lat = [], lon = [], dist = [], ele = [];
    for (let i = 0; i < n; i++) { lat.push(38.95 + i * 0.0009); lon.push(-77.35 + (i > 30 ? (i - 30) * 0.0011 : 0)); dist.push(i * 100); ele.push(90); }
    h.useRoute({ id: 'r1', name: 'River loop', added: Date.now(), lat, lon, ele, dist, length: 5900, ascent: 0, hasEle: false, cues: [{ at: 3000, kind: 'right', text: 'Right onto Main Street' }], climbs: [] });
  });
  await page.getByRole('button', { name: 'Back' }).click().catch(() => undefined);
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  await page.waitForTimeout(2500);
  for (const car of [false, true]) for (const [name0, cueIn, phase] of [['far', 2000, 'onRoute'], ['near', 250, 'onRoute'], ['off', 2000, 'off']]) {
    const name = `${name0}${car ? '-car' : ''}`;
    await page.evaluate(({ cueIn, phase, car }) => {
      const h = window.antogoHub;
      // A car behind held still (or none), so each state can be looked at.
      h.setVehicles = () => undefined;
      h.stepMoment = function () { this.moment = { ...this.moment, moment: car ? 'closing' : 'none' }; };
      h.vehicles = car ? [{ id: 1, dist: 48, speed: 9, eta: 6 }] : [];
      h.moment = { ...h.moment, moment: car ? 'closing' : 'none' };
      const a = { along: 1000, off: 0, offRoute: phase === 'off', left: 4900, ascentLeft: 0, cue: { at: 1000 + cueIn, kind: 'right', text: 'Right onto Main Street' }, cueIn, onClimb: false };
      Object.defineProperty(h, 'ahead', { configurable: true, get: () => a, set: () => undefined });
      h.routePhase = () => phase;
      h.pointer = phase === 'off' ? { lat: 38.95, lon: -77.35, dist: 120, bearing: 40 } : undefined;
      h.tell();
    }, { cueIn, phase, car });
    await page.getByRole('tab').first().click();
    await page.waitForTimeout(2200);
    const r = await page.evaluate(() => {
      const w = document.querySelector('.strip-page:not([aria-hidden]) .wk-fields');
      const band = document.querySelector('.turn-band');
      const map = document.querySelector('.strip-page:not([aria-hidden]) .maplibregl-map, .strip-page:not([aria-hidden]) .map');
      const nums = [...(w?.querySelectorAll('.num:not(.empty)') ?? [])].filter((n) => n.getBoundingClientRect().height > 0).map((n) => parseFloat(getComputedStyle(n).fontSize));
      window.__nums = [...(w?.querySelectorAll('.num:not(.empty)') ?? [])].map((n) => `${n.textContent}:${getComputedStyle(n).fontSize}:${n.getBoundingClientRect().height}:${n.closest('.tile')?.className}`);
      const cut = [...(w?.querySelectorAll('.tcap, .tunit') ?? [])].filter((e) => getComputedStyle(e).display !== 'none' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
      const strip = document.querySelector('.strip')?.getBoundingClientRect();
      const over = band && strip ? band.getBoundingClientRect().top < strip.bottom - 0.5 : false;
      return { fields: !!w, band: !!band, map: !!map, small: nums.filter((f) => f < 27.5).length, cut, over };
    });
    if (!r.fields) faults.push(`${phone} ${look} workout ${name}: no workout fields`);
    if (r.map) faults.push(`${phone} ${look} workout ${name}: a map on the workout page`);
    if (r.small) faults.push(`${phone} ${look} workout ${name}: ${r.small} numbers below the normal size ${await page.evaluate(() => window.__nums.join(' | '))}`);
    if (r.cut.length) faults.push(`${phone} ${look} workout ${name}: cut ${r.cut.join(', ')}`);
    if (r.over) faults.push(`${phone} ${look} workout ${name}: the turn sign covers the fields`);
    if (r.band !== (name0 !== 'far')) faults.push(`${phone} ${look} workout ${name}: turn sign ${r.band ? 'shown' : 'not shown'}`);
    await shot(`workout-route-${name}`);
  }
  await page.evaluate(() => window.antogoHub.endRide(false));
  await ctx.close();
}
console.log(faults.length ? `FAULTS (${faults.length}):\n${faults.join('\n')}` : 'All fit; no faults.');
await browser.close();
await server.httpServer.close();
