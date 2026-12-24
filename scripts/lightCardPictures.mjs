// Pictures and checks for the brief of 17 Dec, 9:55 pm (one light card for every Bluetooth light; the light with one
// control place, such as the TRACKR RADAR). Made-up units only, connected through the hub's own path for a Bluetooth
// device (link, what it offers, its places, its answers): a browser has no Bluetooth, so nothing sent is answered
// unless an answer is fed here. That is how state B is reached: a mode is tapped, no confirmation comes, and the card
// falls back by itself. Usual iPhone (16) and the smallest (SE).
// Checks: each state shows what it should; no text cut or ending in dots; one button height; the light with one control
// place is never shown as a radar; Light sets leaves out lights Cockpit cannot set and says so; the text on the panel
// reaches 4.5 to 1 against what is behind it, in all four looks.
// Run after `npm run build`:  node scripts/lightCardPictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'light-card-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { 16: { w: 393, h: 852, top: 59, bottom: 34 }, se: { w: 375, h: 667, top: 0, bottom: 0 } };
const LOOKS = ['night', 'day', 'black', 'red'];
const server = await preview({ preview: { port: 4193, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const expect = (where, ok, what, got) => { if (!ok) faults.push(`${where}: ${what} (${JSON.stringify(got)})`); };

// Made-up units. The light with one control place answers or not as each picture needs.
const SL = ['8ce5cc02-0a4d-11e9-ab14-d663bd873d93', '8ce5cc03-0a4d-11e9-ab14-d663bd873d93', '8ce5cc04-0a4d-11e9-ab14-d663bd873d93', '2a19'];
const TR = { id: 'dev-tr', name: 'TRACKR RADAR 7A1C', kinds: ['light'], batt: 100, sl: true };
const BEACON = { id: 'dev-bc', name: 'Beacon 800', kinds: ['light'], batt: 64, sl: true };
const BLINK = { id: 'dev-cb', name: 'City Blinker', kinds: ['light'], sl: true };
const RV = { id: 'dev-rv', name: 'RearVue 820', kinds: ['radar', 'light'], batt: 24, garmin: true };
const CRANK = { id: 'dev-pm', name: 'Crank meter', kinds: ['power'], batt: 82, power: true };

async function open(phone, look) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true }));
    const css = `.screen, .rm-page { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; } .rm-sheet.top { padding-top: ${P.top + 14}px !important; } .tz-panel > .note:not(.warn) { display: none !important; }`; // the browser-only note, never on a phone
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P });
  await page.goto('http://localhost:4193/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  return { ctx, page, shot, where: `${phone} ${look}` };
}

/** Made-up units connected through the hub's own path. A light with one control place says its mode and extras only
 *  when `answers` is given; a Garmin-like light is held as a Garmin unit's session would leave it. */
const connect = (page, devs) => page.evaluate(({ devs, SL }) => {
  const h = window.antogoHub, b64 = (a) => btoa(String.fromCharCode(...a)), t = Date.now();
  h.update({ sensors: [...h.settings.sensors, ...devs.filter((d) => !h.settings.sensors.some((k) => k.id === d.id)).map((d) => ({ id: d.id, name: d.name, ...(d.known ?? {}) }))] });
  for (const d of devs) {
    h.take({ t, k: 'link', id: d.id, on: true, name: d.name });
    h.take({ t, k: 'kinds', id: d.id, kinds: d.kinds });
    if (d.batt != null) h.take({ t, k: 'ble', id: d.id, c: '2a19', d: b64([d.batt]) });
    if (d.sl) h.take({ t, k: 'ready', id: d.id, c: SL });
    if (d.garmin) { h.lights.set(d.id, { kind: 'garmin', modes: [{ mode: 1, name: 'Max solid' }, { mode: 2, name: 'Peloton' }, { mode: 3, name: 'Night flash' }, { mode: 4, name: 'Day flash' }, { mode: 5, name: 'Off' }], mode: 2 }); h.brakes.set(d.id, 'flashing'); h.offers.set(d.id, ['radar', 'light']); }
    if (d.power) for (let i = 0; i < 2; i++) h.take({ t: t + i * 700, k: 'ble', id: d.id, c: '00002a63-0000-1000-8000-00805f9b34fb', d: b64([0x20, 0, 214, 0, 100 + i, 0, (686 * i) & 255, (686 * i) >> 8]) });
  }
  h.tell();
}, { devs, SL });
/** The light's answers on its control place: its mode, and its three extras. */
const answer = (page, id, pairs) => page.evaluate(({ id, pairs }) => {
  const h = window.antogoHub, b64 = (a) => btoa(String.fromCharCode(...a));
  for (const [key, v] of pairs) h.take({ t: Date.now(), k: 'ble', id, c: '8ce5cc02-0a4d-11e9-ab14-d663bd873d93', d: b64([0x57, key, 0x00, v]) });
  h.tell();
}, { id, pairs });
// High flash in use (the value named High flash in the one place the names are kept); Brake light and Quick alert on.
const TR_SAYS = [[0x03, 0x00], [0x14, 1], [0x15, 1], [0x16, 0]];

const devicesLights = async (page) => {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Lights/ }).click();
  await page.waitForTimeout(400);
};
const back = (page) => page.getByRole('button', { name: 'Back' }).first().click();

/** What a light card shows: name, right-hand words, its mode buttons, MODE IN USE words, the note, extras. */
const cards = (page) => page.evaluate(() => [...document.querySelectorAll('.tz-card.light')].map((c) => ({
  name: c.querySelector('.tz-name b')?.textContent, right: c.querySelector('.tz-name span')?.textContent,
  buttons: [...c.querySelectorAll('.tz-g:not(:has(.st)) .tz-b')].map((b) => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`),
  now: c.querySelector('.tz-now')?.textContent ?? null, note: c.querySelector('.tz-note')?.textContent ?? null,
  caps: [...c.querySelectorAll('.tz-cap')].map((x) => x.textContent),
  switches: [...c.querySelectorAll('.tz-b.st')].map((b) => `${b.textContent}${b.getAttribute('aria-checked') === 'true' ? ':on' : ':off'}`),
})));

/** Faults on the screen now: text cut or in dots; a button not 48 high. */
async function check(page, where) {
  const r = await page.evaluate(() => {
    const cut = [...document.querySelectorAll('.tz *, .screen *')].filter((e) => !e.closest('.sr-only') && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim().slice(0, 30));
    const dots = [...document.querySelectorAll('.tz *, .screen *')].filter((e) => e.children.length === 0 && /…|\.\.\./.test(e.textContent) && !/^(Connecting|Looking)/.test(e.textContent)).map((e) => e.textContent.slice(0, 30));
    const over = [...document.querySelectorAll('.tz-b.st')].filter((b) => { const t = b.querySelector('span'), w = b.querySelector('.sw2'); const range = document.createRange(); range.selectNodeContents(t); return range.getBoundingClientRect().right > w.getBoundingClientRect().left - 2; }).map((b) => b.textContent);
    const sizes = [...new Set([...document.querySelectorAll('.tz-panel .tz-b, .tz-bare .tz-b')].map((b) => Math.round(b.getBoundingClientRect().height)))];
    return { cut, dots, over, sizes };
  });
  for (const t of r.cut) faults.push(`${where}: text cut "${t}"`);
  for (const t of r.dots) faults.push(`${where}: text in dots "${t}"`);
  for (const t of r.over) faults.push(`${where}: switch name runs into its switch "${t}"`);
  if (r.sizes.length > 1 || (r.sizes.length && r.sizes[0] !== 48)) faults.push(`${where}: button heights ${r.sizes.join(', ')}`);
}
/** Text on the panel and in the cards against the ground behind it (translucent layers laid over the page; a gradient
 *  counted at each of its colors, the worst kept). Every piece of text, the new words among them. */
const contrast = (page, where) => page.evaluate((where) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const grounds = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p), c = parse(cs.backgroundColor);
      const img = cs.backgroundImage !== 'none' ? (cs.backgroundImage.match(/rgba?\([^)]+\)|#[0-9a-f]{3,6}/gi) ?? []).map((x) => x.startsWith('#') ? { r: parseInt(x.slice(1, 3), 16), g: parseInt(x.slice(3, 5), 16), b: parseInt(x.slice(5, 7), 16), a: 1 } : parse(x)).filter(Boolean) : [];
      if (img.length) { layers.push(img); if (img.every((x) => x.a === 1)) break; }
      if (c && c.a > 0) { layers.push([c]); if (c.a === 1) break; }
    }
    let base = [{ r: 0, g: 0, b: 0, a: 1 }];
    for (const l of layers.reverse()) base = base.flatMap((u) => l.map((t) => over(t, u)));
    return base;
  };
  const out = [], seen = [];
  for (const el of document.querySelectorAll('.tz-panel *, .tz-tabs button, .tz-bare *, .ls-screen *')) {
    if (el.closest('.note')) continue; // the browser-only note ("Devices connect in the iPhone app"), never on a phone
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!text || !el.getBoundingClientRect().width) continue;
    const fg = parse(getComputedStyle(el).color);
    let worst = 99;
    for (const g of grounds(el)) worst = Math.min(worst, ratio(over(fg, g), g));
    if (!el.closest('.set-mode, .ls-screen > .mute')) seen.push(worst);
    // Light sets' own words from before this brief (the mode chosen, in the accent color; the opening line) are listed apart.
    if (worst < 4.5) out.push(`${el.closest('.set-mode, .ls-screen > .mute') ? 'EARLIER ' : ''}${where}: "${text.slice(0, 24)}" ${worst.toFixed(2)} to 1`);
  }
  return { out, n: seen.length, min: Math.min(...seen) };
}, where);
let measured = 0, lowest = 99; // lowest among the text this brief touches
const earlier = new Set();
const measure = async (page, where) => { const r = await contrast(page, where); for (const o of r.out) { if (o.startsWith('EARLIER ')) earlier.add(o.slice(8).replace(/^\S+ \S+ /, '')); else faults.push(o); } measured += r.n; lowest = Math.min(lowest, r.min); };

for (const phone of Object.keys(PHONES)) for (const look of LOOKS) {
  const both = look === 'night' || look === 'day';
  let { ctx, page, shot, where } = await open(phone, look);
  await devicesLights(page);

  if (both) {
    // State A: the light has reported its mode; setting it is on trial (shown as A).
    await connect(page, [TR]); await page.waitForTimeout(100);
    await answer(page, TR.id, TR_SAYS); await page.waitForTimeout(2500);
    let c = await cards(page);
    expect(where, c.length === 1 && c[0].buttons.join() === 'High steady,Low steady,High flash*,Low flash' && c[0].right.startsWith('battery 100%') && c[0].note == null, 'state A: four mode buttons, High flash yellow, battery in words', c);
    expect(where, c[0]?.switches.join() === 'Brake light:on,Quick alert:on,Battery saver:off' && c[0].caps.join() === 'Extras', 'state A: the three extras under EXTRAS', c);
    await check(page, `${where} A`); await measure(page, `${where} A`);
    await shot('A');
    // A tap with no confirmation: sent twice, then B by itself, with no error.
    await page.getByRole('button', { name: 'Low flash' }).click();
    await page.waitForTimeout(400);
    c = await cards(page);
    expect(where, c[0]?.buttons.includes('Low flash*'), 'just after the tap: the mode tapped yellow while it is waited for', c);
    await page.waitForTimeout(6600);
    c = await cards(page);
    expect(where, c.length === 1 && !c[0].buttons.length && c[0].now === 'High flash' && c[0].note === 'Change its mode on the light itself.' && c[0].caps.join() === 'Mode in use,Extras', 'state B after no confirmation: MODE IN USE High flash, the note, extras kept', c);
    const err = await page.evaluate(() => /error|failed|could not/i.test(document.body.innerText));
    expect(where, !err, 'state B: no error shown', err);
    await check(page, `${where} B`); await measure(page, `${where} B`);
    await shot('B');
    // Its own button still changes what is shown in B.
    await answer(page, TR.id, [[0x03, 0x01]]); await page.waitForTimeout(200);
    c = await cards(page);
    expect(where, c[0]?.now === 'Low flash', 'state B follows the light\'s own button', c);
    await answer(page, TR.id, [[0x03, 0x00]]); await page.waitForTimeout(200);
    await ctx.close();

    // State C: two lights of a known light service that answer nothing.
    ({ ctx, page, shot, where } = await open(phone, look));
    await devicesLights(page);
    await connect(page, [BEACON, BLINK]); await page.waitForTimeout(2600);
    c = await cards(page);
    expect(where, c.length === 2 && c.every((x) => !x.buttons.length && x.now == null && x.note === 'Change its mode on the light itself.' && !x.switches.length) && c[0].right.startsWith('battery 64%') && c[1].right === '›', 'state C: only the line, battery only where reported', c);
    await check(page, `${where} C`); await measure(page, `${where} C`);
    await shot('C');
    await ctx.close();
    ({ ctx, page, shot, where } = await open(phone, look));
    await devicesLights(page);
  }

  // All three kinds together: a light Cockpit can set (with its brake light), the TRACKR-service unit in B (remembered
  // from before), and a light Cockpit cannot command.
  await page.evaluate(() => { const h = window.antogoHub; h.update({ sensors: [{ id: 'dev-rv', name: 'RearVue 820' }, { id: 'dev-tr', name: 'TRACKR RADAR 7A1C', modeSet: 'fails', lightKind: 'settings' }] }); });
  await connect(page, [RV, TR, BEACON]); await page.waitForTimeout(100);
  await answer(page, TR.id, TR_SAYS); await page.waitForTimeout(2600);
  let c = await cards(page);
  expect(where, c.map((x) => x.name).join() === 'RearVue 820,TRACKR RADAR 7A1C,Beacon 800', 'all three: the three cards in order', c.map((x) => x.name));
  expect(where, c[0]?.buttons.join() === 'Max solid,Peloton*,Night flash,Day flash,Off,Solid,Flashing*,Off' && c[0].caps.join() === 'Brake light' && c[1]?.now === 'High flash' && c[2]?.note && !c[2].buttons.length, 'all three: A with its brake light, B, C', c);
  await check(page, `${where} all`); await measure(page, `${where} all`);
  await shot('all');
  await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200);
  await shot('all-foot');

  if (both) {
    // Edit light sets with the B light connected: only the light Cockpit can set is in the sets, and the screen says why.
    await page.getByRole('button', { name: /Edit light sets/ }).click(); await page.waitForTimeout(400);
    const sets = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.set-row > span:first-child')].map((e) => e.textContent), text: document.querySelector('.ls-screen').innerText }));
    expect(where, sets.rows.every((r) => r === 'RearVue 820') && sets.rows.length === 3, 'light sets: only the light Cockpit can set', sets.rows);
    expect(where, /TRACKR RADAR 7A1C and Beacon 800 are not in light sets: Cockpit cannot set their mode\./.test(sets.text), 'light sets: the line naming the lights left out', sets.text.slice(0, 300));
    await check(page, `${where} sets`); await measure(page, `${where} sets`);
    await shot('sets');
    await back(page); await page.waitForTimeout(300);
    // The Sensors tab: the RearVue 820 as a radar; the TRACKR-service unit not at all (it gives a light and its battery only).
    await page.getByRole('tab', { name: /^Sensors/ }).click(); await page.waitForTimeout(300);
    await connect(page, [CRANK]); await page.waitForTimeout(400);
    let txt = await page.evaluate(() => [...document.querySelectorAll('.tz-card.sensor')].map((e) => e.innerText.replace(/\n/g, ' | ')));
    expect(where, !txt.some((t) => /TRACKR/.test(t)) && txt.some((t) => /^RearVue 820 \| Radar/.test(t)) && txt.some((t) => /^Crank meter/.test(t)), 'Sensors: the TRACKR-service unit not listed, nor as a radar', txt);
    await check(page, `${where} sensors`); await measure(page, `${where} sensors`);
    await shot('sensors');
    await ctx.close();

    // The Sensors tab with the TRACKR-service unit alone.
    ({ ctx, page, shot, where } = await open(phone, look));
    await page.getByRole('button', { name: /^Menu/ }).click();
    await connect(page, [TR]); await answer(page, TR.id, TR_SAYS); await page.waitForTimeout(300);
    const tiles = await page.evaluate(() => [...document.querySelectorAll('.mn-tile')].map((e) => e.innerText.replace(/\n/g, ' | ')));
    expect(where, tiles.some((t) => /^Lights \| 1 light/.test(t)) && tiles.some((t) => /^Sensors \| None connected now/.test(t)), 'Menu: the unit counted as one light, no sensor', tiles);
    await shot('menu-tiles');
    await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(400);
    txt = await page.evaluate(() => document.querySelector('.tz-panel').innerText);
    expect(where, !/TRACKR|Radar|radar/.test(txt) && /No sensors are connected now\. Lights are on the Lights tab\./.test(txt), 'Sensors, the unit alone: no card, no radar, pointed to Lights', txt);
    await check(page, `${where} sensors alone`); await measure(page, `${where} sensors alone`);
    await shot('sensors-alone');
    await ctx.close();

    // The swipe-down menu's Lights tab with only a B light connected (a simulated ride with its pretend lights taken away).
    ({ ctx, page, shot, where } = await open(phone, look));
    await page.getByRole('button', { name: /^Menu/ }).click();
    await page.getByRole('button', { name: /Simulated ride/ }).click();
    await page.waitForTimeout(3000);
    await page.evaluate(() => { const h = window.antogoHub; h.setVehicles = function () { this.vehicles = []; }; h.vehicles = []; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.moment = { ...h.moment, moment: 'none' }; h.stepAlerts = function () { this.alerts = []; }; h.alerts = []; const keep = h.lights.set.bind(h.lights); h.lights.set = (k, v) => (k.startsWith('practice-') ? h.lights : keep(k, v)); h.units.get('practice-front')?.stop(); h.units.delete('practice-front'); h.cameras.delete('practice-front'); h.lights.clear(); h.update({ sensors: [{ id: 'dev-tr', name: 'TRACKR RADAR 7A1C', modeSet: 'fails', lightKind: 'settings' }] }); h.tell(); });
    await connect(page, [TR]); await answer(page, TR.id, TR_SAYS); await page.waitForTimeout(600);
    await page.locator('.sr-only[aria-label="Open lights, sound and lock"]').dispatchEvent('click'); await page.waitForTimeout(350);
    await page.getByRole('tab', { name: /^Lights/ }).click(); await page.waitForTimeout(300);
    const tab = await page.evaluate(() => document.querySelector('.rm-sheet.top .tz-panel').innerText);
    const ids = await page.evaluate(() => [...window.antogoHub.lights.keys()].map((id) => `${id}:${window.antogoHub.lightCard(id)}`));
    if (/Light sets/i.test(tab)) faults.push(`${where}: lights held ${ids.join(' ')}`);
    expect(where, !/Light sets|All off/i.test(tab) && /TRACKR RADAR 7A1C/.test(tab) && /High flash/.test(tab) && /Change its mode on the light itself\./.test(tab) && /Each light/.test(tab), 'swipe-down Lights, B only: its card, no sets', tab);
    await check(page, `${where} menu lights`); await measure(page, `${where} menu lights`);
    const fits = await page.evaluate(() => { const s = document.querySelector('.rm-sheet.top'); return s.getBoundingClientRect().bottom <= innerHeight + 0.5 && s.scrollHeight <= s.clientHeight + 1; });
    expect(where, fits, 'swipe-down Lights, B only: the menu fits without scrolling', fits);
    await shot('menu-lights');
    await ctx.close();

    // Help: the passage on lights.
    ({ ctx, page, shot, where } = await open(phone, look));
    await page.getByRole('button', { name: /^Menu/ }).click();
    await page.getByRole('button', { name: /^Help/ }).click(); await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Lights and light sets/ }).click(); await page.waitForTimeout(400);
    const help = await page.evaluate(() => document.body.innerText);
    expect(where, /Any Bluetooth light Cockpit recognizes is listed under its own name/.test(help), 'Help: the passage', '');
    await page.evaluate(() => { const p = [...document.querySelectorAll('p, li')].find((e) => /Any Bluetooth light Cockpit recognizes/.test(e.textContent)); p?.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(200);
    await shot('help');
  }
  await ctx.close();
}
console.log(`Contrast: ${measured} pieces of text measured; the lowest ${lowest.toFixed(2)} to 1.`);
console.log(earlier.size ? `Earlier text on Light sets under 4.5 to 1 (not changed by this brief):\n${[...earlier].join('\n')}` : '');
console.log(faults.length ? `Faults (${faults.length}):\n${faults.join('\n')}` : 'No faults.');
await browser.close();
await server.httpServer.close();
