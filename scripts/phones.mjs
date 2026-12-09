// The four supported iPhones in the four looks (9 Dec): every ride page is checked to fit with nothing over it, with an
// alert strip, with a car behind, and with "Clear behind" and an alert together; pictures are taken of the busiest pages
// in those states, the map with its credit, Help's Map data, the notices, Home and Workouts with Antogo connected, and
// Settings with the Apple Health switch.
// Run after `npm run build`:  node scripts/phones.mjs [out] [phone…]   (phones: se mini 16 max; all by default)
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'phones';
// Points, with the room iOS keeps at the top and bottom while riding (the status strip is hidden on a ride, so the SE
// keeps none; the others keep their sensor housing and home bar).
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, mini: { w: 375, h: 812, top: 50, bottom: 34 }, 16: { w: 393, h: 852, top: 59, bottom: 34 }, max: { w: 440, h: 956, top: 62, bottom: 34 } };
const pick = process.argv.slice(3);
const phones = Object.entries(PHONES).filter(([k]) => !pick.length || pick.includes(k));
const LOOKS = ['night', 'day', 'black', 'red'];
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4183, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const ZWO = '<workout_file><name>Sweet spot 3x10</name><sportType>bike</sportType><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/><SteadyState Duration="600" Power="0.9"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="600" Power="0.9"/><Cooldown Duration="600" PowerLow="0.7" PowerHigh="0.45"/></workout></workout_file>';

for (const [phone, P] of phones) for (const look of LOOKS) {
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, welcomed: true, setupDone: true, swipeHintSeen: true }));
    const css = `.screen { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P });
  await page.goto('http://localhost:4183/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Practice ride/ }).click();
  await page.waitForTimeout(3000);
  // What is over the pages, set by hand so each state can be held still.
  const setOver = (alert, moment) => page.evaluate(({ alert, moment }) => {
    const h = window.antogoHub;
    h.stepAlerts = function () { this.alerts = alert ? [{ key: 'x', level: 'amber', word: 'Heart strap lost', detail: 'Pretend strap · since 0:42', kind: 'sensor' }] : []; };
    h.stepMoment = function () { this.moment = { ...this.moment, moment }; };
    h.vehicles = moment === 'closing' ? [{ id: 1, dist: 48, speed: 9, eta: 6 }] : [];
    h.moment = { ...h.moment, moment };
    h.tell();
  }, { alert, moment });
  const check = (state, i) => page.evaluate(({ state, i }) => {
    const shown = [...document.querySelectorAll('.strip-page')].find((p) => p.getAttribute('aria-hidden') !== 'true');
    const strip = document.querySelector('.strip').getBoundingClientRect();
    const bad = [];
    if (!shown) return ['no page in view'];
    for (const row of shown.querySelectorAll('.row')) { const b = row.getBoundingClientRect(); if (b.bottom > strip.bottom + 0.5 || b.top < strip.top - 0.5) bad.push(`row ${Math.round(b.top)}–${Math.round(b.bottom)} outside ${Math.round(strip.top)}–${Math.round(strip.bottom)}`); }
    for (const el of shown.querySelectorAll('.tile:not(.map) .tl .tcap, .tile:not(.map) .tu-in, .tile .tunit')) {
      if (getComputedStyle(el).display === 'none') continue;
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`cut: "${el.textContent}"`);
    }
    for (const n of shown.querySelectorAll('.tile:not(.map) .num:not(.empty)')) { const f = parseFloat(getComputedStyle(n).fontSize); if (n.textContent.trim().length && f < 27.5) bad.push(`small number ${f.toFixed(1)}: "${n.textContent}"`); }
    return bad.map((x) => `page ${i + 1}, ${state}: ${x}`);
  }, { state, i });
  // A real ride has no practice note: it is hidden for the checks, which stand for a real ride.
  await page.addStyleTag({ content: '.practice-note { display: none !important; }' });
  const tabs = page.getByRole('tab');
  const n = await tabs.count();
  const states = [['none', false, 'none'], ['alert', true, 'none'], ['car', false, 'closing'], ['clear+alert', true, 'clear']];
  for (const [state, alert, moment] of states) {
    await setOver(alert, moment);
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click(); await page.waitForTimeout(350);
      for (const f of await check(state, i)) faults.push(`${phone} ${look}: ${f}`);
      // The busiest starter pages (the first two), and the map page, in each state.
      if (i < 2 && state !== 'none') await shot(`ride${i + 1}-${state}`);
    }
  }
  await setOver(false, 'none');
  // The map page, with its credit.
  for (let i = 0; i < n; i++) { await tabs.nth(i).click(); await page.waitForTimeout(300); if (await page.locator('.strip-page:not([aria-hidden]) .map-credit').count()) { await page.waitForTimeout(800); await shot('map-credit'); const c = await page.locator('.strip-page:not([aria-hidden]) .map-credit').evaluate((e) => { e.style.pointerEvents = 'auto'; const b = e.getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(e).fontSize), cut: e.scrollWidth > e.clientWidth + 1, w: b.width, top: document.elementFromPoint(b.left + 4, b.top + b.height / 2) === e, over: (() => { const x = document.elementFromPoint(b.left + 4, b.top + b.height / 2); return x ? `${x.tagName}.${x.className}` : ''; })() }; }); if (c.fs < 11 || c.cut || !c.top) faults.push(`${phone} ${look}: map credit ${JSON.stringify(c)}`); break; } }
  // End the practice ride.
  await page.evaluate(() => window.antogoHub.endRide(false));
  await page.goto('http://localhost:4183/?nosplash');
  // Help: Map data, and the notices.
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Help/ }).click();
  await page.getByRole('button', { name: /^Map data/ }).click();
  await shot('help-map-data');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^Open-source notices/ }).click();
  await page.waitForTimeout(300);
  await shot('notices');
  if (!(await page.locator('.notices-text').innerText()).includes('maplibre-gl')) faults.push(`${phone} ${look}: notices without maplibre-gl`);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  // Settings, with the Apple Health switch, turned on in a browser (no iPhone side): it stays off and says why.
  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('switch', { name: /Save rides to Apple Health/ }).scrollIntoViewIfNeeded();
  await shot('settings-health');
  await page.getByRole('switch', { name: /Save rides to Apple Health/ }).click();
  await page.waitForTimeout(200);
  if ((await page.getByRole('switch', { name: /Save rides to Apple Health/ }).getAttribute('aria-checked')) !== 'false') faults.push(`${phone} ${look}: Health switch turned on without an iPhone side`);
  await page.locator('.st-note').scrollIntoViewIfNeeded();
  await shot('settings-health-browser');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  // A ride saved, as it shows when it is in Apple Health, and when it could not be added (with the switch on).
  // (A practice ride's road, kept as if it were a ride, so the page has its map, chart and figures.)
  await page.evaluate(async () => { const h = window.antogoHub; h.startRide(true); await new Promise((r) => setTimeout(r, 25000)); const r = await h.endRide(false); const kept = { ...r, id: `ride-${r.start}`, name: undefined }; await h.keepRide(kept); await h.patchRide(kept.id, { health: { ok: true, at: Date.now() } }); window.__ride = kept.id; });
  await page.getByRole('button', { name: /^Activities/ }).click();
  await page.locator('.act-row').first().click();
  await page.waitForTimeout(600);
  await shot('activity-in-health');
  const fit = await page.evaluate(() => { const s = document.querySelector('.screen'); return s.scrollHeight <= s.clientHeight + 1 && [...document.querySelectorAll('.sum-health, .sum-sub span')].every((e) => e.scrollWidth <= e.clientWidth + 1); });
  if (!fit) faults.push(`${phone} ${look}: activity page with the Health line does not fit`);
  await page.evaluate(async () => { const h = window.antogoHub; h.update({ healthSave: true }); await h.patchRide(window.__ride, { health: { ok: false, at: Date.now(), why: 'test' } }); h.tell(); });
  await page.waitForTimeout(400);
  await shot('activity-not-in-health');
  await page.evaluate(() => window.antogoHub.update({ healthSave: false }));
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  // Antogo connected (a pretend folder): Home's Today tile and line, and Workouts' rows and chips, without source labels.
  await page.getByRole('button', { name: /^Workouts/ }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'Sweet spot.zwo', mimeType: 'application/xml', buffer: Buffer.from(ZWO) });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const h = window.antogoHub, w = h.fileWorkouts[0].workout, d = new Date(), day = (n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    h.shared = { at: Date.now(), label: 'Antogo', coming: [{ id: 'c1', date: day(0), workout: w, basis: 'power', status: 'planned' }, { id: 'c2', date: day(2), workout: { ...w, name: 'Endurance 90' }, basis: 'power', status: 'planned' }], sent: [{ id: 's1', at: new Date(Date.now() - 86400e3).toISOString(), workout: { ...w, name: 'Over-unders' }, basis: 'power' }], removed: [], devices: ['Mac'], arriving: [], near: [], dayReads: [{ date: day(0), at: 'x', stance: 'easy', reasons: ['Sleep was short'] }] };
    h.update({ folder: 'Antogo' });
  });
  await page.waitForTimeout(300);
  await shot('workouts-linked');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForTimeout(400);
  await shot('home-linked');
  const words = await page.evaluate(() => document.body.innerText);
  for (const bad of [/from Antogo/i, /from Cockpit/i, /suggested by/i, /Antogo:/, /Cockpit:/, /· by (Antogo|Cockpit)/i]) if (bad.test(words)) faults.push(`${phone} ${look}: Home says ${bad}`);
  await ctx.close();
}
console.log(faults.length ? `FAULTS (${faults.length}):\n${faults.join('\n')}` : 'All pages fit; no faults.');
await browser.close();
await server.httpServer.close();
