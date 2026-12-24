// Pictures and checks for the brief of 14 Dec, 10:50 pm (the swipe-down menu with tabs, one Devices screen, one button
// size, the fixes from build 64). The simulated ride's pretend units stand in for real ones; everything else shown is
// made up here and names no real unit. Usual iPhone (16) and the smallest (SE).
//  - the menu on Screen, Lights and Camera in all four looks; with a clip being kept; with no camera; with neither;
//  - Devices on each tab (Night and Day; Lights in Black and Red), from a ride and from the main Menu;
//  - Add a device with more units than fit (top and scrolled), with a name cut short made whole;
//  - every other screen that lists or controls a sensor or a light.
// Checks: the menu fits without scrolling on every phone and tab; the Camera tab of Devices fits the usual iPhone;
// no text is cut or runs out of its box; every button on these screens is one height; the text on the lighter panel and
// on yellow reaches 4.5 to 1 in all four looks.
// Run after `npm run build`:  node scripts/tabsPictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'tabs-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, 16: { w: 393, h: 852, top: 59, bottom: 34 } };
const LOOKS = ['night', 'day', 'black', 'red'];
const server = await preview({ preview: { port: 4189, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [], notes = [];

// Made-up devices, for the screens that need devices added before.
const KNOWN = [
  { id: 'dev-a', name: 'TailRadar 900 rear', kinds: ['radar', 'light'] },
  { id: 'dev-b', name: 'Crank meter', kinds: ['power', 'cadence'] },
  { id: 'dev-c', name: 'Chest strap', kinds: ['hr'] },
];

async function open(phone, look, known = false) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P, known, KNOWN }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true, ...(known ? { sensors: KNOWN } : {}) }));
    const css = `.screen, .rm-page { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; } .rm-sheet.top { padding-top: ${P.top + 14}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P, known, KNOWN });
  await page.goto('http://localhost:4189/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  return { ctx, page, shot, where: `${phone} ${look}` };
}

// A simulated ride, held still (no car behind, no alert), so each state can be pictured.
async function ride(page) {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  await page.waitForTimeout(3500);
  await page.evaluate(() => { const h = window.antogoHub; h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.moment = { ...h.moment, moment: 'none' }; h.stepAlerts = function () { this.alerts = []; }; h.alerts = []; h.tell(); });
  await page.waitForTimeout(300);
}
const menu = async (page) => { await page.locator('.sr-only[aria-label="Open lights, sound and lock"]').dispatchEvent('click'); await page.waitForTimeout(350); };
const tab = async (page, name) => { await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click(); await page.waitForTimeout(250); };

/** Faults on the screen now: text cut or out of its box; a button on these screens not 48 high; the menu below the screen. */
async function check(page, where) {
  const r = await page.evaluate(() => {
    const cut = [...document.querySelectorAll('.tz *, .ad-row *')].filter((e) => !e.closest('.sr-only') && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim().slice(0, 30));
    const over = [...document.querySelectorAll('.tz-b, .tz-tabs button, .tz-lk')].filter((b) => { const p = b.getBoundingClientRect(); return [...b.querySelectorAll('span, b')].some((s) => { const q = s.getBoundingClientRect(); return q.width && (q.right > p.right - 1 || q.left < p.left + 1); }) || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.textContent.trim().slice(0, 30));
    for (const b of document.querySelectorAll('.tz-b.st')) { const t = b.querySelector('span'), w = b.querySelector('.sw2'); const range = document.createRange(); range.selectNodeContents(t); if (range.getBoundingClientRect().right > w.getBoundingClientRect().left - 2) over.push(`${t.textContent} (into its switch)`); }
    const sizes = [...new Set([...document.querySelectorAll('.tz-panel .tz-b, .tz-bare .tz-b')].map((b) => Math.round(b.getBoundingClientRect().height)))];
    const sheet = document.querySelector('.rm-sheet.top');
    const below = sheet ? sheet.getBoundingClientRect().bottom > innerHeight + 0.5 || sheet.scrollHeight > sheet.clientHeight + 1 : false;
    return { cut, over, sizes, below };
  });
  for (const t of r.cut) faults.push(`${where}: text cut "${t}"`);
  for (const t of r.over) faults.push(`${where}: text runs out of its button "${t}"`);
  if (r.sizes.length > 1 || (r.sizes.length && r.sizes[0] !== 48)) faults.push(`${where}: button heights ${r.sizes.join(', ')}`);
  if (r.below) faults.push(`${where}: the menu does not fit without scrolling`);
}

/** Text on the lighter panel, its tabs and on yellow, measured against the ground actually behind it (translucent
 *  layers laid over the sheet; a gradient counted at each of its colors, the worst kept). */
const contrast = (page, where) => page.evaluate((where) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const grounds = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p), c = parse(cs.backgroundColor);
      const img = cs.backgroundImage !== 'none' ? (cs.backgroundImage.match(/rgba?\([^)]+\)|#[0-9a-f]{3,6}/gi) ?? []).map(parse).filter(Boolean) : [];
      if (img.length) { layers.push(img); if (img.every((x) => x.a === 1)) break; }
      if (c && c.a > 0) { layers.push([c]); if (c.a === 1) break; }
    }
    let base = [{ r: 0, g: 0, b: 0, a: 1 }];
    for (const l of layers.reverse()) base = base.flatMap((u) => l.map((t) => over(t, u)));
    return base;
  };
  const out = [];
  for (const el of document.querySelectorAll('.tz-panel *, .tz-tabs button, .tz-bare *')) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!text || !el.getBoundingClientRect().width) continue;
    const fg = parse(getComputedStyle(el).color);
    for (const g of grounds(el)) { const r = ratio(over(fg, g), g); if (r < 4.5) { out.push(`${where}: "${text.slice(0, 24)}" ${r.toFixed(2)} to 1`); break; } }
  }
  return out;
}, where);

const cam = (page, f) => page.evaluate(f);
const clipOn = () => window.antogoHub.cameraClip();
const noCamera = () => { const h = window.antogoHub; h.cameras.delete('practice-front'); h.tell(); };
const noLights = () => { const h = window.antogoHub; h.cameras.delete('practice-front'); h.lights.clear(); h.tell(); };

// ── The swipe-down menu: three tabs in four looks, on both phones; a clip being kept; no camera; neither ──
for (const phone of Object.keys(PHONES)) for (const look of LOOKS) {
  const { ctx, page, shot, where } = await open(phone, look);
  await ride(page);
  await menu(page);
  const opened = await page.locator('.tz-tabs button.cur').textContent();
  if (opened !== 'Screen') faults.push(`${where}: the menu opened on ${opened}`);
  await shot('menu-screen'); await check(page, `${where} menu Screen`); faults.push(...await contrast(page, `${where} menu Screen`));
  await tab(page, 'Lights'); await shot('menu-lights'); await check(page, `${where} menu Lights`); faults.push(...await contrast(page, `${where} menu Lights`));
  await tab(page, 'Camera'); await shot('menu-camera'); await check(page, `${where} menu Camera`); faults.push(...await contrast(page, `${where} menu Camera`));
  await cam(page, clipOn); await page.waitForTimeout(500);
  await shot('menu-clip'); await check(page, `${where} menu clip`); faults.push(...await contrast(page, `${where} menu clip`));
  const word = await page.locator('.tz-panel .tz-cap-r').textContent().catch(() => '');
  const dot = await page.locator('.tz-tabs button.cur .tz-dot').count();
  if (!/Recording/.test(word) || !dot) faults.push(`${where}: while a clip is kept, the word "${word}" and ${dot} dot`);
  await cam(page, clipOn); await page.waitForTimeout(300);
  // Closed and opened again: back on Screen.
  await page.locator('.rm-grab').click(); await page.waitForTimeout(200); await menu(page);
  const again = await page.locator('.tz-tabs button.cur').textContent();
  if (again !== 'Screen') faults.push(`${where}: opened again on ${again}`);
  await cam(page, noCamera); await page.waitForTimeout(200);
  const tabsNoCam = await page.locator('.tz-tabs button').allTextContents();
  if (tabsNoCam.join() !== 'Screen,Lights') faults.push(`${where}: with no camera the tabs are ${tabsNoCam.join()}`);
  await shot('menu-nocamera'); await check(page, `${where} menu, no camera`);
  await cam(page, noLights); await page.waitForTimeout(200);
  if (await page.locator('.tz-tabs').count()) faults.push(`${where}: a tab strip with no light and no camera`);
  await shot('menu-bare'); await check(page, `${where} menu, neither`); faults.push(...await contrast(page, `${where} menu, neither`));
  await ctx.close();
}

// ── Devices from a ride: each tab, Night and Day on both phones; Lights also in Black and Red ──
for (const phone of Object.keys(PHONES)) for (const look of LOOKS) {
  const { ctx, page, shot, where } = await open(phone, look);
  await ride(page);
  // The ride menu's Sensors (swipe up, More, Sensors): Devices on Sensors.
  await page.locator('.sr-only[aria-label="Open the ride menu: end and more"]').dispatchEvent('click');
  await page.getByRole('button', { name: /^More/ }).click();
  await page.getByRole('button', { name: /^Sensors/ }).click();
  await page.waitForTimeout(400);
  const on = await page.locator('.tz-tabs button.cur').textContent();
  if (on !== 'Sensors') faults.push(`${where}: ride Sensors opened Devices on ${on}`);
  if (look === 'night' || look === 'day') {
    await shot('devices-sensors'); await check(page, `${where} Devices Sensors`); faults.push(...await contrast(page, `${where} Devices Sensors`));
    await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200);
    await shot('devices-sensors-foot');
  }
  await tab(page, 'Lights');
  await shot('devices-lights'); await check(page, `${where} Devices Lights`); faults.push(...await contrast(page, `${where} Devices Lights`));
  if (await page.getByRole('button', { name: /More$/ }).count()) faults.push(`${where}: a More button on Lights`);
  if (look === 'night' || look === 'day') {
    await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200);
    await shot('devices-lights-foot');
    await tab(page, 'Camera');
    await shot('devices-camera'); await check(page, `${where} Devices Camera`); faults.push(...await contrast(page, `${where} Devices Camera`));
    const fit = await page.locator('.tz-panel').evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
    notes.push(`${where}: Devices Camera ${fit ? 'fits without scrolling' : 'scrolls'}`);
    if (phone === '16' && !fit) faults.push(`${where}: Devices Camera needs scrolling on the usual iPhone`);
    await cam(page, clipOn); await page.waitForTimeout(500);
    await shot('devices-camera-clip');
    await cam(page, clipOn);
  }
  await ctx.close();
}

// ── The other ways in: "Each light" (Lights) and "All camera settings" (Camera) from the menu, and back to the menu ──
for (const phone of Object.keys(PHONES)) {
  const { ctx, page, shot, where } = await open(phone, 'night');
  await ride(page);
  await menu(page); await tab(page, 'Lights');
  await page.getByRole('button', { name: /^Each light/ }).click(); await page.waitForTimeout(400);
  let on = await page.locator('.tz-tabs button.cur').textContent();
  if (on !== 'Lights') faults.push(`${where}: Each light opened Devices on ${on}`);
  await shot('way-eachlight');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(300);
  if (!(await page.locator('.rm-sheet.top').count())) faults.push(`${where}: Back from Devices did not return to the menu`);
  await tab(page, 'Camera');
  await page.getByRole('button', { name: /^All camera settings/ }).click(); await page.waitForTimeout(400);
  on = await page.locator('.tz-tabs button.cur').textContent();
  if (on !== 'Camera') faults.push(`${where}: All camera settings opened Devices on ${on}`);
  await shot('way-camera');
  await ctx.close();
}

// ── Outside a ride: the main Menu's Sensors and Lights open the same screen on their tab ──
for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  const { ctx, page, shot, where } = await open(phone, look, true);
  await page.getByRole('button', { name: /^Menu/ }).click();
  // The pretend units, switched on with the Menu on screen (a simulated ride's devices, without its ride screen).
  await page.evaluate(() => { const h = window.antogoHub; h.startRide(true); h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.tell(); });
  await page.waitForTimeout(1500);
  await shot('main-menu');
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(400);
  let on = await page.locator('.tz-tabs button.cur').textContent();
  if (on !== 'Sensors') faults.push(`${where}: main Menu Sensors opened Devices on ${on}`);
  await shot('menu-way-sensors');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Lights/ }).click(); await page.waitForTimeout(400);
  on = await page.locator('.tz-tabs button.cur').textContent();
  if (on !== 'Lights') faults.push(`${where}: main Menu Lights opened Devices on ${on}`);
  await shot('menu-way-lights');
  // Light sets, one tap further.
  await page.getByRole('button', { name: /^Edit light sets/ }).click(); await page.waitForTimeout(400);
  await shot('light-sets');
  await ctx.close();
}

// ── Add a device with more units than fit; a name cut short in the announcement shown whole, as remembered ──
for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  const { ctx, page, shot, where } = await open(phone, look, true);
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Add a device/ }).click(); await page.waitForTimeout(300);
  await page.evaluate(() => {
    const h = window.antogoHub;
    const kinds = [['power', 'cadence'], ['hr'], ['speed'], ['cadence'], ['radar', 'light'], ['light'], ['hr'], ['power'], ['light'], ['speed'], ['hr'], ['power', 'cadence']];
    const names = ['Crank meter', 'Chest strap', 'Hub speed', 'Crank cadence', 'TailRadar9', 'Bar light', 'Arm band', 'Pedal meter', 'Seatpost light', 'Wheel speed', 'Second strap', 'Spider meter'];
    h.found = names.map((n, i) => ({ id: i === 4 ? 'dev-a' : i === 0 ? 'dev-b' : `near-${i}`, name: n, kinds: kinds[i] }));
    h.tell();
  });
  await page.waitForTimeout(300);
  await shot('add-top');
  const scrolls = await page.locator('.ad-scroll').evaluate((e) => e.scrollHeight > e.clientHeight + 1);
  if (!scrolls) faults.push(`${where}: Add a device list does not scroll with twelve units`);
  const whole = await page.getByText('TailRadar 900 rear').count();
  if (!whole) faults.push(`${where}: the name cut short was not shown whole`);
  await page.locator('.ad-scroll').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200);
  const reach = await page.locator('.ad-row').last().evaluate((e) => { const r = e.getBoundingClientRect(), p = e.closest('.ad-scroll').getBoundingClientRect(); return r.bottom <= p.bottom + 1; });
  if (!reach) faults.push(`${where}: the last unit cannot be reached by scrolling`);
  await shot('add-scrolled');
  await check(page, `${where} Add a device`);
  if (phone === '16' && look === 'night') {
    await page.getByRole('button', { name: /^Forget a device/ }).click(); await page.waitForTimeout(300);
    await shot('forget');
  }
  await ctx.close();
}

// ── A unit's own page, a device lost on this ride, "Nearby, used before", and Di2 buttons ──
for (const phone of Object.keys(PHONES)) {
  const look = 'night';
  const { ctx, page, shot, where } = await open(phone, look, true);
  await page.evaluate(() => {
    const h = window.antogoHub;
    h.linked.add('dev-b'); h.batteries.set('dev-b', 77);
    h.seenThisRide = (id) => id === 'dev-c' || id === 'dev-a';
    h.nearbyUsed = () => [{ id: 'dev-a', name: 'TailRadar9', kinds: ['radar', 'light'] }];
    h.lookNearby = () => {};
    h.tell();
  });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(300);
  await shot('sensors-lost-nearby'); await check(page, `${where} Sensors lost and nearby`);
  await tab(page, 'Lights'); await shot('lights-nearby');
  await tab(page, 'Sensors');
  await page.getByRole('button', { name: /details$/ }).first().click(); await page.waitForTimeout(300);
  await shot('unit-page');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(200);
  await page.getByRole('button', { name: /^Di2 buttons/ }).click(); await page.waitForTimeout(300);
  await shot('di2');
  await ctx.close();
}

// ── On the ride pages: a device found mid-ride ("Found… Connect?") and a device lost ──
for (const phone of Object.keys(PHONES)) {
  const { ctx, page, shot } = await open(phone, 'night', true);
  await ride(page);
  await page.evaluate(() => { const h = window.antogoHub; h.stepAlerts = function () { this.alerts = [{ key: 'x', level: 'amber', word: 'Chest strap lost', detail: 'Trying to reconnect', kind: 'sensor' }]; }; h.tell(); });
  await page.waitForTimeout(600);
  await shot('ride-lost');
  await page.evaluate(() => { const h = window.antogoHub; h.stepAlerts = function () { this.alerts = []; }; h.alerts = []; h.stepFound = function () { this.foundAsk = 'dev-a'; }; h.tell(); });
  await page.waitForTimeout(600);
  await shot('ride-found');
  await ctx.close();
}

console.log(notes.join('\n'));
console.log(faults.length ? `FAULTS (${faults.length}):\n${faults.join('\n')}` : 'No faults.');
await browser.close();
await server.httpServer.close();
