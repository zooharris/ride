// Pictures and checks for Todd's rule of 15 Dec, 12:05 am: every sensor card titled with the device's own name (the
// rider's, else the one it reports), the line beneath only what it has been found to give since it connected, "in use"
// and "standing by" only where two or more connected devices give a measure, and the Apple Watch named by itself.
// The simulated ride's pretend units stand in for real ones; outside a ride, made-up devices are connected by hand and
// fed standard packets through the hub's own path (a browser has no Bluetooth and no watch). Usual iPhone (16) and the
// smallest (SE), Night and Day. Run after `npm run build`:  node scripts/ownNamePictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'own-name-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, 16: { w: 393, h: 852, top: 59, bottom: 34 } };
const server = await preview({ preview: { port: 4191, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
// Made-up devices only. A long name, to see it wrap.
const LONG = 'Northgate Dual-Sided Power Pedal Set, Left and Right';
const KNOWN = [
  { id: 'dev-band', name: 'Pulse band 7' },
  { id: 'dev-long', name: LONG },
  { id: 'dev-crank', name: 'Crank meter' },
];

async function open(phone, look, o = {}) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P, o, KNOWN }) => {
    const set = { theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: !o.welcome, setupDone: !o.welcome, swipeHintSeen: true, ...(o.known ? { sensors: KNOWN } : {}) };
    localStorage.setItem('antogoRideSettings', JSON.stringify(set));
    const css = `.screen, .rm-page, .hero { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P, o, KNOWN });
  await page.goto('http://localhost:4191/?nosplash');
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
/** Made-up devices connected and sending, through the hub's own path for a Bluetooth packet. */
const feed = (page, what) => page.evaluate(({ what }) => {
  const h = window.antogoHub, b64 = (a) => btoa(String.fromCharCode(...a)), t = Date.now();
  for (const [id, kind, n] of what) {
    h.linked.add(id);
    if (kind === 'hr') h.take({ t, k: 'ble', id, c: '00002a37-0000-1000-8000-00805f9b34fb', d: b64([0, 128 + (n % 20)]) });
    if (kind === 'power') for (let i = 0; i < 2; i++) { const revs = 100 + i, tm = 1024 * i * 0.67 | 0; h.take({ t: t + i * 700, k: 'ble', id, c: '00002a63-0000-1000-8000-00805f9b34fb', d: b64([0x20, 0, (200 + n) & 255, (200 + n) >> 8, revs & 255, revs >> 8, tm & 255, tm >> 8]) }); }
    if (n) h.batteries.set(id, n);
  }
  h.tell();
}, { what });
const watchOn = (page, me, bpm) => page.evaluate(({ me, bpm }) => {
  const h = window.antogoHub;
  h.watch.status = { supported: true, paired: true, installed: true, reachable: true };
  if (me) h.watch.introduced(JSON.stringify(me));
  if (bpm) h.watch.take({ t: Date.now(), k: 'hr', bpm });
  h.tell();
}, { me, bpm });
/** What the Sensors tab shows: the chooser, the cards' titles, lines and readings, and any text cut. */
const read = (page) => page.evaluate(() => ({
  groups: [...document.querySelectorAll('.src-group')].map((g) => ({ cap: g.querySelector('.src-cap')?.textContent, rows: [...g.querySelectorAll('.src-name')].map((r) => r.textContent) })),
  cards: [...document.querySelectorAll('.tz-card.sensor')].map((c) => `${c.querySelector('b').textContent} | ${c.querySelector('small')?.textContent ?? ''} | ${c.querySelector('.tz-read')?.textContent ?? ''}`),
  text: document.body.innerText,
  cut: [...document.querySelectorAll('.tz *, .src-choice *, .ad-row *, .screen *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim()),
  dots: [...document.querySelectorAll('.tz *, .ad-row *')].filter((e) => e.children.length === 0 && /…|\.\.\./.test(e.textContent) && !/^(Connecting|Looking)/.test(e.textContent)).map((e) => e.textContent),
  heights: [...document.querySelectorAll('.tz-b, .ad-btn, .rm-page .btn, .go')].map((e) => Math.round(e.getBoundingClientRect().height)),
}));
const foot = async (page) => { await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(200); };
const expect = (where, ok, what, got) => { if (!ok) faults.push(`${where}: ${what} (${JSON.stringify(got)})`); };
const KIND_TITLES = /^(Heart rate|Power meter|Cadence sensor|Speed sensor|Heart strap) \|/;
const noKindTitles = (where, r) => expect(where, !r.cards.some((c) => KIND_TITLES.test(c)), 'a card titled by a kind', r.cards);
const clean = (where, r, what) => expect(where, !r.cut.length && !r.dots.length, `${what}: text cut`, [r.cut, r.dots]);
const seen = {};

for (const phone of Object.keys(PHONES)) for (const look of ['night', 'day']) {
  // 1. From a ride, one device for each measure (the pretend watch silent): no chooser, no state word anywhere.
  let { ctx, page, shot, where } = await open(phone, look);
  await rideSensors(page, 'practice-watch');
  let r = await read(page); seen[`${where} ride one`] = r;
  expect(where, !r.groups.length && !/in use|standing by/.test(r.text), 'ride, one each: no chooser and no state word', r.cards);
  expect(where, r.cards.some((c) => /^Pretend heart-rate sensor \| Heart rate · battery 90% \| \d+bpm$/.test(c)), 'ride, one each: the strap by its own name, what it gives, its reading', r.cards);
  expect(where, r.cards.some((c) => c.startsWith('Pretend power meter | Power · Cadence · battery 82%')), 'ride, one each: power meter by its name', r.cards);
  expect(where, !r.cards.some((c) => c.startsWith('Pretend watch')), 'ride, one each: no watch card while it is silent', r.cards);
  noKindTitles(where, r); clean(where, r, 'ride one');
  await shot('ride-one'); await foot(page); await shot('ride-one-foot');
  await ctx.close();

  // 2. From a ride, two heart-rate devices (the pretend strap and the pretend watch): the chooser, state words on those two only.
  ({ ctx, page, shot, where } = await open(phone, look));
  await rideSensors(page);
  r = await read(page); seen[`${where} ride two`] = r;
  expect(where, r.groups.length === 1 && r.groups[0].rows.join() === 'Pretend heart-rate sensor,Pretend watch', 'ride, two: chooser for heart rate by name', r.groups);
  const stated = r.cards.filter((c) => /in use|standing by/.test(c));
  expect(where, stated.length === 2 && stated.every((c) => /^Pretend (heart-rate sensor|watch) \| Heart rate (in use|standing by)/.test(c)), 'ride, two: state words on the two heart-rate cards only', r.cards);
  expect(where, r.cards.some((c) => /^Pretend watch \| Heart rate (in use|standing by) · battery 60% \| \d+bpm$/.test(c)), 'ride, two: the watch with its reading', r.cards);
  noKindTitles(where, r); clean(where, r, 'ride two');
  await shot('ride-two'); await foot(page); await shot('ride-two-foot');
  await ctx.close();

  // 3. Main Menu: the watch alone. Before it says who it is (the model name), then under its own name, sending heart rate.
  ({ ctx, page, shot, where } = await open(phone, look, { known: true }));
  await page.getByRole('button', { name: /^Menu/ }).click();
  await watchOn(page);
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(400);
  r = await read(page); seen[`${where} watch first`] = r;
  expect(where, r.cards.join() === 'Apple Watch |  | ' && !r.groups.length, 'watch alone, before it says who it is: the model name, nothing assumed', r.cards);
  await shot('watch-first');
  await watchOn(page, { n: 'Blue Watch', m: 'Apple Watch', g: [] }, 117); await page.waitForTimeout(400);
  r = await read(page); seen[`${where} watch alone`] = r;
  expect(where, r.cards.join() === 'Blue Watch | Heart rate | 117bpm' && !r.groups.length && !/in use|standing by/.test(r.text), 'watch alone: its own name, Heart rate, no state word', r.cards);
  clean(where, r, 'watch alone');
  await shot('watch-alone');
  // 4. And a heart-rate band connects too: the chooser, state words on those two.
  await feed(page, [['dev-band', 'hr', 88]]); await watchOn(page, null, 117); await page.waitForTimeout(400);
  r = await read(page); seen[`${where} menu two`] = r;
  expect(where, r.groups.length === 1 && r.groups[0].rows.join() === 'Pulse band 7,Blue Watch', 'menu, two: chooser with the band and the watch by name', r.groups);
  expect(where, r.cards.filter((c) => /in use|standing by/.test(c)).length === 2, 'menu, two: state words on both', r.cards);
  noKindTitles(where, r); clean(where, r, 'menu two');
  await shot('menu-two');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(300);
  await shot('menu-tile-two');
  await ctx.close();

  // 5. Main Menu: a device with a long name, and no heart-rate device at all (the band known but away).
  ({ ctx, page, shot, where } = await open(phone, look, { known: true }));
  await page.getByRole('button', { name: /^Menu/ }).click();
  await feed(page, [['dev-long', 'power', 77]]);
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(400);
  r = await read(page); seen[`${where} long`] = r;
  expect(where, r.cards.length === 1 && r.cards[0].startsWith(`${LONG} | Power · Cadence · battery 77%`), 'long name: whole, with what it gives', r.cards);
  expect(where, !/Heart rate|heart rate|in use|standing by/.test(r.text) && !r.groups.length, 'no heart-rate device: no card, row or word for it', r.text);
  clean(where, r, 'long name');
  await shot('long-no-hr');
  await page.getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(300);
  await shot('menu-tile-long');
  // 6. Add a device: what each announces it offers; a speed-and-cadence service is not taken to be speed.
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Add a device/ }).click(); await page.waitForTimeout(300);
  await page.evaluate((LONG) => { const h = window.antogoHub; h.found = [{ id: 'n1', name: 'Pod 22', kinds: ['speed'] }, { id: 'n2', name: 'Pulse band 9', kinds: ['hr'] }, { id: 'n3', name: `${LONG} Mark II`, kinds: ['power', 'speed'] }, { id: 'n4', name: 'Rear unit', kinds: ['radar', 'light'] }]; h.tell(); }, LONG);
  await page.waitForTimeout(300);
  r = await read(page); seen[`${where} add`] = r;
  expect(where, /Pod 22\nSpeed or cadence · new/.test(r.text) && !/\bSpeed ·/.test(r.text), 'Add a device: Speed or cadence', r.text);
  clean(where, r, 'add');
  await shot('add');
  await ctx.close();

  // 7. First run, the sensors step: a device added and connected, by its own name and what it gives.
  ({ ctx, page, shot, where } = await open(phone, look, { welcome: true, known: true }));
  await page.getByRole('button', { name: 'Set up in a minute' }).click();
  await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(300);
  await page.evaluate(() => { const h = window.antogoHub; h.update({ sensors: h.settings.sensors.slice(0, 1) }); });
  await feed(page, [['dev-band', 'hr', 0]]); await page.waitForTimeout(300);
  r = await read(page); seen[`${where} welcome`] = r;
  expect(where, /Pulse band 7\nHeart rate/.test(r.text) && !/strap|power meter/i.test(r.text), 'first run: own name, what it gives, nothing assumed', r.text);
  clean(where, r, 'welcome');
  await shot('welcome');
  await ctx.close();

  // 8. Help, Sensors.
  ({ ctx, page, shot, where } = await open(phone, look));
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Help and About/ }).click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Sensors/ }).click(); await page.waitForTimeout(300);
  r = await read(page); seen[`${where} help`] = r;
  expect(where, !/titled Heart rate/.test(r.text) && /under its own name/.test(r.text), 'Help: the rule in plain words', r.text.slice(0, 300));
  await shot('help');
  await page.evaluate(() => { const s = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (s) s.scrollBy(0, 520); });
  await page.waitForTimeout(200);
  await shot('help-2');
  await ctx.close();
}

await browser.close(); server.httpServer.close();
for (const k of ['16 night ride one', '16 night ride two', 'se day menu two', 'se night long']) console.log(k, JSON.stringify(seen[k]?.cards), JSON.stringify(seen[k]?.groups));
console.log(faults.length ? `FAULTS:\n${faults.join('\n')}` : 'No faults.');
process.exit(0);
