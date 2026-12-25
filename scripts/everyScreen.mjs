// Every screen and state of Cockpit in pictures: the smallest, the usual and the largest iPhone, in the four looks, with
// what can be checked by reading checked on each: no text cut off or run into other text, no target of a single number,
// no "±", none of the words Antogo no longer uses.
// Run after `npm run build`:
//   node scripts/everyScreen.mjs <out> [--phone se,16,max] [--look day,night,black,red] [--group home,ride,...] [--port n] [--nopictures]
// Groups: home, settings, activities, devices, help, first, ride, moments, workouts, unknown, menus.
// The sheets: node scripts/everyScreenSheets.mjs <out>
import { chromium } from '@playwright/test';
import { createServer, preview } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ZWO, inPage, madeRoute } from './scene.mjs';

const { wordsIn } = createRequire(import.meta.url)('./words.cjs');
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? undefined : process.argv[i + 1]; };
const list = (n, all) => arg(n)?.split(',') ?? all;
const out = process.argv[2] ?? 'every-screen', PORT = Number(arg('port') ?? 4187), PICTURES = !process.argv.includes('--nopictures');
// Points; `st` is what iOS keeps at the top off a ride (on a ride the SE's status strip is hidden).
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0, st: 20 }, 16: { w: 393, h: 852, top: 59, bottom: 34, st: 59 }, max: { w: 440, h: 956, top: 62, bottom: 34, st: 62 } };
const phones = list('phone', ['se', '16', 'max']), looks = list('look', ['day', 'night', 'black', 'red']);
const GROUPS = ['home', 'settings', 'activities', 'devices', 'help', 'first', 'ride', 'moments', 'workouts', 'unknown', 'menus'], groups = list('group', GROUPS);
if (PICTURES) mkdirSync(out, { recursive: true });

// ── made-up things to show ─────────────────────────────────────────────────
const src = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (p) => src.ssrLoadModule(p);
const { LIBRARY } = await load('/src/cycling/library/workouts.ts');
const { roadSteps } = await load('/src/engine/road.ts');
const { onlyCadenceChanges } = await load('/src/cycling/player/timeline.ts');
const { FIELDS } = await load('/src/engine/fields.ts');
const { TEMPLATES, ADD_PAGE } = await load('/src/settings.ts');
const { TOPICS } = await load('/src/ui/help/text.ts');
const { Recorder, toRecord } = await load('/src/engine/recorder.ts');
const { route, AHEAD } = madeRoute(await load('/src/engine/route.ts'));
const RIDER = { ftp: 264, maxHr: 182, lthr: 164, weightKg: 75 }, profile = { ...RIDER, restingHr: 0, units: 'imperial', name: '' };
/** A finished ride of an hour, over the made-up route, with laps. */
const ridden = (numbers, daysAgo) => {
  const t0 = Date.now() - daysAgo * 864e5 - 4e6, rec = new Recorder({ ...numbers, autoPause: true });
  rec.start(t0);
  for (let i = 0; i < 3600; i++) {
    const k = Math.min(route.lat.length - 1, Math.floor((i / 3600) * route.lat.length)), hard = i % 900 > 500, t = t0 + i * 1000;
    rec.reading(t, { power: Math.round((hard ? 270 : 170) + 40 * Math.sin(i / 9) + 15 * Math.sin(i / 2.3)), hr: Math.round((hard ? 158 : 136) + 6 * Math.sin(i / 60)), cad: 88 + Math.round(4 * Math.sin(i / 13)) });
    rec.fix(t, { lat: route.lat[k], lon: route.lon[k], alt: 90 + 30 * Math.sin(i / 200), acc: 5, vacc: 5, spd: 8 + 2 * Math.sin(i / 40), crs: 0 });
    rec.advanceTo(t);
    if (i && i % 900 === 0) rec.markLap(t);
  }
  rec.stop(t0 + 3600e3);
  return { ...toRecord(rec), workout: daysAgo === 1 ? 'Dunn Loring' : undefined, route: daysAgo === 2 ? 'Test loop' : undefined, devices: [{ name: 'Crank meter', what: 'power, cadence' }, { name: 'Chest sensor', what: 'heart rate' }, { name: 'iPhone', what: 'position, speed, height' }] };
};
const rides = [ridden(RIDER, 1), ridden(RIDER, 2)], unscored = ridden({ ftp: 0, maxHr: 0, lthr: 0, weightKg: 0 }, 1);
const by = (name) => { const w = LIBRARY.find((x) => x.name === name); if (!w) throw new Error(`No ride called ${name}`); return w; };
/** The rides pictured: one of each kind, each at the step that tells most about it. */
const stepsOf = (w) => roadSteps(w, profile);
const first = (w, ok) => { const s = stepsOf(w), i = s.findIndex((x, k) => ok(x, s[k - 1], s[k + 1])); return i < 0 ? 0 : i; };
const longest = [...LIBRARY.filter((w) => w.kind === 'ride')].sort((a, b) => Math.max(...stepsOf(b).map((s) => s.name.length)) - Math.max(...stepsOf(a).map((s) => s.name.length)))[0];
const hrShort = LIBRARY.find((w) => w.kind === 'ride' && w.bases.includes('hr') && stepsOf(w).some((s) => s.step.noBpm && s.zone >= 4)) ?? by('Hunter Mill');
const RIDES = [
  ['cadence', 'Dunn Loring', 'power', (s, a, b) => b && onlyCadenceChanges(s, b)], ['cadence-asked', 'Dunn Loring', 'power', (s, a) => a && onlyCadenceChanges(a, s)],
  ['over-unders', 'Merrifield', 'power', (s) => s.work], ['thirties', 'Buzzard Rock', 'power', (s) => s.work && s.seconds <= 40], ['vo2', 'Old Rag', 'power', (s) => s.zone === 5],
  ['sprint', 'Vienna', 'power', (s) => s.step.allOut], ['before-sprint', 'Vienna', 'power', (s, a, b) => b?.step.allOut], ['long', 'Harpers Ferry', 'power', (s) => s.seconds > 600],
  ['easy', 'Reston', 'power', (s) => s.noFloor], ['heart-rate', 'Hunter Mill', 'hr', (s) => s.seconds > 300], ['heart-rate-easy', 'Tysons', 'hr', (s, a) => a?.work && s.noFloor],
  ['long-name', longest.name, 'power', (s) => s.name.length >= Math.max(...stepsOf(longest).map((x) => x.name.length))], ['level', 'Crabtree Falls, level 4', 'power', (s) => s.work], ['threshold', 'High Bridge, level 2', 'power', (s) => s.work],
  ['ramp', 'Ramp Test', 'power', (s) => s.index === 4], ['twenty', 'FTP Test, 20 minutes', 'power', (s) => s.seconds === 1200], ['before-test', 'FTP Test, 20 minutes', 'power', (s, a, b) => b?.step.letGo], ['hr-short', hrShort.name, 'hr', (s) => s.step.noBpm], ['hr-before-short', hrShort.name, 'hr', (s, a, b) => b?.step.noBpm && !s.step.noBpm], ['stc', 'STC test', 'power', (s) => s.index === 2],
].map(([key, name, basis, ok]) => { const w = by(name); return { key, workout: w, basis, step: first(w, ok) }; });
const topics = TOPICS.map((t) => t.title);
await src.close();

let n = 0;
const block = (field, look, size) => ({ id: `b${n++}`, kind: 'field', field, look, size });
const chunk = (xs, k) => Array.from({ length: Math.ceil(xs.length / k) }, (_, i) => xs.slice(i * k, i * k + k));
const OWN = new Set(['wind', 'wxAhead', 'rtNext', 'climb']), plain = FIELDS.filter((f) => !OWN.has(f.id));
const two = [block('spd', 'number', 'M'), block('hr', 'number', 'M')];

// ── the browser ────────────────────────────────────────────────────────────
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = new Map();
let count = 0;
const fault = (where, what) => { const w = faults.get(what) ?? new Set(); w.add(where); faults.set(what, w); };

/** What can be read off a screen: text cut, text over text, a target of one number, words no longer used. */
const readScreen = () => {
  const bad = [], root = [...document.querySelectorAll('.sheet, .rm-sheet, .steps-sheet, .fc-screen, .overlay-screen')].pop() ?? document.querySelector('.screen, .hero, #app');
  const seen = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) < 0.05) return false; } return true; };
  const boxes = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) {
    const el = t.parentElement, words = t.textContent.trim();
    if (!words || el.closest('[aria-hidden="true"].strip-page, .sr-only, .maplibregl-map, pre, .hp svg, .hold-fill, .wp2-stand, .wp2-strip, .swiper-row, .wx-strip') || !seen(el)) continue;
    // A line of text by its ink: only the middle of its line box holds any. What is scrolled out of its list is not seen.
    const size = parseFloat(getComputedStyle(el).fontSize), k = size * 0.36, r = document.createRange(); r.selectNodeContents(t);
    const lists = []; for (let e = el.parentElement; e && e !== root.parentElement; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) lists.push(e.getBoundingClientRect());
    const rects = [...r.getClientRects()].map((b) => ({ left: b.left, right: b.right, width: b.width, top: (b.top + b.bottom) / 2 - k, bottom: (b.top + b.bottom) / 2 + k })).filter((b) => b.width > 0.5 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight && lists.every((l) => b.bottom < l.bottom && b.top > l.top));
    if (!rects.length) continue;
    // A word broken across two lines.
    for (const m of t.textContent.matchAll(/[\p{L}\d]{2,}/gu)) { const q = document.createRange(); q.setStart(t, m.index); q.setEnd(t, m.index + m[0].length); const tops = [...q.getClientRects()].filter((b) => b.width > 0.5).map((b) => Math.round(b.top)); if (tops.some((y) => Math.abs(y - tops[0]) > size * 0.6)) { bad.push(`broken word: "${m[0]}"`); break; } }
    // Cut: the words reach past the edge of a box that hides what is outside it, sideways.
    for (let e = el; e && e !== root.parentElement; e = e.parentElement) {
      const c = getComputedStyle(e), b = e.getBoundingClientRect();
      if (c.overflowX !== 'visible' && !['auto', 'scroll'].includes(c.overflowX) && rects.some((x) => x.right > b.right + 1.5 || x.left < b.left - 1.5)) { bad.push(`cut: "${words.slice(0, 60)}" in .${(e.getAttribute('class') ?? e.tagName).split(' ')[0]}`); break; }
      if (c.overflowY === 'hidden' && rects.some((x) => x.bottom > b.bottom + 1 || x.top < b.top - 1) && c.overflowX !== 'auto') { bad.push(`cut above or below: "${words.slice(0, 60)}" in .${(e.getAttribute('class') ?? e.tagName).split(' ')[0]}`); break; }
    }
    if (rects.some((x) => x.right > innerWidth + 1 || x.left < -1) && ![...function* () { for (let e = el; e; e = e.parentElement) yield e; }()].some((e) => /auto|scroll/.test(getComputedStyle(e).overflowX))) bad.push(`off the side: "${words.slice(0, 40)}"`);
    for (const b of rects) boxes.push({ el, words, l: b.left + 1, r: b.right - 1, t: b.top, b: b.bottom });
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el === b.el || a.el.contains(b.el) && a.words === b.words) continue;
    const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (x > 2 && y > 2 && !(a.el.closest('.header, .lp-row, .ride-bar-dock') || b.el.closest('.header, .lp-row, .ride-bar-dock'))) bad.push(`over each other: "${a.words.slice(0, 30)}" and "${b.words.slice(0, 30)}"`);
  }
  const text = root.innerText ?? '';
  if (/±/.test(text)) bad.push('a "±"');
  for (const m of text.matchAll(/target\s+(?!\d+–\d+|up to|all out)(\d+)/gi)) bad.push(`a target of one number: "${m[0]}"`);
  for (const m of text.matchAll(/\b(NaN|undefined|Infinity|null)\b/g)) bad.push(`"${m[0]}" on the screen`);
  return { bad: [...new Set(bad)], text, plain: root.textContent ?? '' };
};

for (const phone of phones) for (const look of looks) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.route((u) => u.hostname !== 'localhost' && u.protocol.startsWith('http'), (r) => r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  const cdp = await ctx.newCDPSession(page);
  const inset = (ride) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: ride ? P.top : P.st, bottom: P.bottom } });
  page.on('pageerror', (e) => fault(`${phone} ${look}`, `page error: ${e.message} ${e.stack?.split('\n')[1]?.trim() ?? ''}`));
  const settings = (extra = {}) => ({ version: 3, numbersOwn: true, units: 'imperial', theme: look, autoLook: false, autoLookSet: true, ...RIDER, welcomed: true, setupDone: true, swipeHintSeen: true, climbShow: 'off', ...extra });
  const open = async (extra) => {
    await inset(false);
    await page.goto(`http://localhost:${PORT}/?nosplash`);
    await page.evaluate((s) => { if (s) localStorage.setItem('antogoRideSettings', JSON.stringify(s)); else localStorage.clear(); }, extra === null ? null : settings(extra));
    await page.goto(`http://localhost:${PORT}/?nosplash`);
    await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;transition:none!important;caret-color:transparent!important}' });
    await page.waitForTimeout(150);
  };
  const shot = async (name, { full } = {}) => {
    await page.waitForTimeout(130);
    const where = `${phone} ${look} ${name}`;
    if (full) { const h = await page.evaluate(() => { const s = document.querySelector('.screen'); return s ? s.scrollHeight : innerHeight; }); if (h > P.h) { await page.setViewportSize({ width: P.w, height: h + 2 }); await page.waitForTimeout(80); } }
    const r = await page.evaluate(readScreen);
    // A fitness test holds a set power in some of its steps, and the licenses are as their authors wrote them.
    if (name.endsWith('notices')) r.bad = [], r.plain = '';
    for (const b of r.bad) if (!(/target of one number/.test(b) && /-(ramp|stc)$/.test(name))) fault(where, b);
    for (const w of wordsIn(r.plain)) fault(where, `the word ${w}`);
    if (PICTURES) await page.screenshot({ path: `${out}/${phone}--${look}--${name}.jpg`, type: 'jpeg', quality: 85 });
    if (full) await page.setViewportSize({ width: P.w, height: P.h });
    count++;
  };
  const tap = async (name, opts) => { await page.getByRole('button', { name, ...opts }).first().click(); await page.waitForTimeout(120); };
  const back = () => tap('Back', { exact: true });
  const hub = (f, a) => page.evaluate(f, a);
  const connected = (w) => hub(({ w, w2 }) => {
    const h = window.antogoHub, d = new Date(), day = (k) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    h.readFolder = async () => {};
    h.shared = { at: Date.now(), label: 'Antogo', coming: [{ id: 'c1', date: day(0), workout: w, basis: 'power', status: 'planned' }, { id: 'c2', date: day(2), workout: w2, basis: 'hr', status: 'planned' }], sent: [{ id: 's1', at: new Date(Date.now() - 864e5).toISOString(), workout: w, basis: 'power' }], removed: [], devices: ['Mac'], arriving: [], near: [], dayReads: [{ date: day(0), at: 'x', stance: 'easy', reasons: ['Sleep was short'] }] };
    h.update({ folder: 'Antogo' }); h.tell();
  }, { w, w2: by('Hunter Mill') });
  const weather = () => hub(() => {
    const h = window.antogoHub, t = Date.now(), hour = 3600e3, c = ['MostlyClear', 'PartlyCloudy', 'Rain', 'Cloudy'];
    h.weather = { at: t, lat: 38.95, lon: -77.35, place: 'Reston', now: { t, cond: 'PartlyCloudy', symbol: 'cloud.sun', tempC: 11, feelsC: 8, windMs: 4, windDeg: 220, gustMs: 7, day: true, cloud: 0.4, humidity: 0.6 }, hours: Array.from({ length: 24 }, (_, i) => ({ t: t + i * hour, cond: c[i % 4], symbol: 'cloud', tempC: 11 - i / 3, windMs: 4, windDeg: 220, rain: i % 4 === 2 ? 0.7 : 0.1, day: i < 8 })), days: Array.from({ length: 7 }, (_, i) => ({ t: t + i * 864e5, cond: c[i % 4], symbol: 'cloud', hiC: 14, loC: 3, rain: 0.3, windMs: 4, windDeg: 220, rise: t - 5 * hour, set: t + 4 * hour })) };
    h.tell();
  });
  const keep = (rs) => hub(async (rs) => { for (const r of rs) await window.antogoHub.keepRide(r); }, rs);
  const clearRides = () => hub(async () => { for (const s of ['rides', 'workouts', 'routes']) await new Promise((ok) => { const q = indexedDB.open('antogo-ride', 3); q.onsuccess = () => { const tx = q.result.transaction(s, 'readwrite'); tx.objectStore(s).clear(); tx.oncomplete = () => { q.result.close(); ok(); }; }; q.onerror = ok; }); });
  /** A simulated ride held still, with the scenes of scene.mjs. */
  const ride = async (extra) => {
    await open({ pages: [0, 1].map((i) => ({ id: `p${i}`, name: `P${i}`, blocks: [{ id: `z${i}`, kind: 'field', field: 'clock', size: 'L' }] })), ...extra });
    await tap(/^Menu/); await tap(/Simulated ride/); await inset(true); await page.waitForTimeout(700);
    await hub(async (z) => { await window.antogoHub.bring('Threshold.zwo', new TextEncoder().encode(z)); await window.antogoHub.loadWorkouts(); }, ZWO);
    await hub(inPage);
  };
  const scene = async (p, state = 'ordinary') => { await hub(({ p, state, route, AHEAD }) => window.scene(p, state, route, AHEAD), { p, state, route, AHEAD }); await page.waitForTimeout(60); };
  const T = Date.now();
  /** One group of screens; a screen that could not be reached is a fault of its own, and the rest go on. */
  const part = async (name, take) => { if (!groups.includes(name)) return; try { await take(); } catch (e) { fault(`${phone} ${look}`, `the group ${name} stopped: ${String(e).split('\n').slice(0, 3).join(' ')} ${e.stack?.match(/everyScreen.mjs:(\d+):\d+\)?\n?.*everyScreen.mjs:(\d+:\d+)/)?.slice(1).join(' ')}`); } };

  await part('home', async () => {
    await open(); await clearRides(); await open(); await shot('home-new');
    await keep(rides); await open(); await weather(); await shot('home-suggested');
    await connected(by('Dunn Loring')); await shot('home-planned', { full: true });
    await page.locator('.today-card').first().click(); await shot('workout-preview', { full: true });
    await page.locator('.wk-steps-head').click(); await shot('workout-preview-steps', { full: true });
    await back(); await tap(/^Workouts/); await shot('workouts', { full: true });
    await page.locator('.wk-row-card').nth(1).click(); await shot('workout-preview-hr', { full: true }); await back(); await back();
    await tap(/^Routes/); await shot('routes-none'); await back();
    await hub(async (r) => { const h = window.antogoHub, q = indexedDB.open('antogo-ride', 3); await new Promise((ok) => { q.onsuccess = () => { const tx = q.result.transaction('routes', 'readwrite'); tx.objectStore('routes').put(r); tx.oncomplete = ok; }; }); h.tell(); }, route);
    await tap(/^Routes/); await shot('routes'); await page.locator('.row-card').first().click(); await page.waitForTimeout(300); await shot('route'); await back(); await back();
    await page.locator('.wx-tile, .weather-tile, [class*=wx][role=button], button[class*=wx]').first().click().catch(() => fault('script', 'no weather tile')); await page.waitForTimeout(100); await shot('weather', { full: true });
    await open(); await hub(() => { const h = window.antogoHub; h.watch.status = { ...h.watch.status, supported: true, paired: true, installed: true }; h.tell(); }); await tap(/^Menu/); await shot('menu');
    await tap(/^Watch/); await shot('watch-pages'); await back();
    await tap(/^Ride profiles/); await shot('pages'); await page.locator('.pg-card').first().click(); await shot('page-edit'); await tap('Layout'); await shot('page-layout'); await back(); await back();
    await tap(/Add a page/); await shot('page-add'); await tap(/Blank/); await shot('page-build'); await back(); await back(); await tap('Profiles'); await shot('profiles', { full: true });
  });
  await part('settings', async () => { for (const metrics of ['effective', 'conventional']) {
    await open({ metrics }); await tap(/^Menu/); await tap(/^Settings/); await shot(`settings-${metrics}`, { full: true });
    if (metrics === 'conventional') continue;
    await tap(/^Sound/); await shot('settings-sound', { full: true }); await back(); await tap(/^Antogo ?(Not c|C)onnected/); await shot('settings-antogo', { full: true });
    await connected(by('Dunn Loring')); await shot('settings-antogo-connected', { full: true }); await back(); await tap(/^Open-source/); await page.waitForTimeout(200); await shot('settings-notices'); await back(); await back();
    await tap(/^My profile/); await shot('profile', { full: true });
    await hub((p) => { const h = window.antogoHub; h.shared.profile = { ...p, estimated: { maxHr: 'from your age' }, estimates: { maxHr: 'from your age' } }; h.useNumbers('cycling'); }, { ...profile, name: 'Rider' }); await shot('profile-from-antogo', { full: true });
  } });
  await part('activities', async () => { for (const metrics of ['effective', 'conventional']) {
    await open({ metrics }); await clearRides(); await keep([...rides, { ...unscored, id: 'ride-u', start: unscored.start - 3 * 864e5 }]); await open({ metrics });
    await tap(/^Activities/); await shot(`activities-${metrics}`); await page.locator('.act-row').first().click(); await page.waitForTimeout(500); await shot(`summary-${metrics}`);
    if (metrics === 'effective') { await tap('Zones'); for (const s of ['zones', 'laps', 'climbs', 'devices']) { const b = page.locator('.sum-tabs button', { hasText: new RegExp(`^${s}`, 'i') }); if (await b.count()) { await b.click(); await shot(`summary-${s}`); } } await tap('Close'); await page.locator('.sum-bin').click(); await shot('summary-delete'); await tap('Keep it'); }
    await tap('Done'); await page.locator('.act-row').last().click(); await page.waitForTimeout(500); await shot(`summary-no-ftp-${metrics}`);
  } });
  await part('devices', async () => {
    const KNOWN = [{ id: 'dev-a', name: 'TailRadar 900 rear', kinds: ['radar', 'light'] }, { id: 'dev-b', name: 'Crank meter', kinds: ['power', 'cadence'] }, { id: 'dev-c', name: 'Chest sensor', kinds: ['hr'] }];
    await open({ sensors: KNOWN });
    await hub(() => { const h = window.antogoHub; h.linked.add('dev-b'); h.batteries.set('dev-b', 77); h.nearbyUsed = () => [{ id: 'dev-a', name: 'TailRadar9', kinds: ['radar', 'light'] }]; h.lookNearby = () => {}; h.tell(); });
    await tap(/^Menu/); await tap(/^Sensors/); await shot('devices-off-ride'); await page.getByRole('button', { name: /details$/ }).first().click(); await shot('device-page', { full: true }); await back();
    await tap(/^Add a device/); await hub(() => { const h = window.antogoHub; h.found = [['Crank meter', 'power'], ['Arm band', 'hr'], ['Wheel speed', 'speed'], ['TailRadar9', 'radar'], ['Bar light', 'light']].map(([name, k], i) => ({ id: `n${i}`, name, kinds: [k] })); h.tell(); }); await shot('device-add'); await back(); await back();
    await tap(/^Di2 buttons/); await shot('di2', { full: true });
    await ride();
    await scene({ name: 'm', blocks: two });
    const dev = async (tab) => { await page.locator('.sr-only[aria-label="Open the ride menu: end and more"]').dispatchEvent('click'); await page.waitForTimeout(100); await tap(/^More/); await tap(/^Sensors/); if (tab) await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click(); await page.waitForTimeout(150); };
    await dev(); for (const t of ['Sensors', 'Lights', 'Camera']) { await page.getByRole('tab', { name: new RegExp(`^${t}`) }).click(); await shot(`devices-${t.toLowerCase()}`); await page.locator('.tz-panel').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await shot(`devices-${t.toLowerCase()}-foot`); }
  });
  await part('help', async () => {
    await open(); await tap(/^Menu/); await tap(/^Help/); await shot('help', { full: true });
    for (const [i, t] of topics.entries()) { await page.locator('.mn-row', { hasText: t }).first().click(); await page.waitForTimeout(80); await shot(`help-${String(i + 1).padStart(2, '0')}`, { full: true }); await back(); }
    await connected(by('Dunn Loring')); for (const t of ['Home', 'Workouts', 'Ending a ride']) { const i = topics.indexOf(t); await page.locator('.mn-row').nth(i).click(); await shot(`help-${String(i + 1).padStart(2, '0')}-connected`, { full: true }); await back(); }
  });
  await part('first', async () => {
    await open(null); await clearRides(); await open(null); await shot('first-1'); await tap('Set up in a minute'); await shot('first-2', { full: true }); await tap('Continue'); await shot('first-3', { full: true }); await tap('Skip for now'); await shot('first-4'); await tap('Finish');
    await hub((look) => window.antogoHub.chooseLook(look), look); await shot('first-home'); await tap(/^Menu/); await shot('first-menu'); await tap(/^My profile/); await shot('first-profile', { full: true });
  });
  await part('ride', async () => {
    await open({ pages: TEMPLATES.filter((t) => ['Main', 'Map', 'Climb', 'Music'].includes(t.name)).map((t) => ({ id: t.name, name: t.name, blocks: t.make('effective') })) }); await inset(true); await page.locator('.ride-bar').click(); await page.waitForTimeout(400); await shot('ready');
    await ride();
    for (const metrics of ['effective', 'conventional']) for (const name of new Set([...ADD_PAGE, 'Instruments', 'Ring', 'Power', 'Power, in full', 'Climbing', 'Ride chart'])) {
      const t = TEMPLATES.find((x) => x.name === name); if (metrics === 'conventional' && !['Flight deck', 'Laps', 'Ring', 'Power', 'Ride chart'].includes(name)) continue;
      await scene({ name, blocks: t.make(metrics), setup: name === 'Route' ? 'turn soon' : name === 'Climb' ? 'on the climb' : undefined }); if (/^Map|^Route/.test(name)) await page.waitForTimeout(500); await shot(`page-${name.toLowerCase().replaceAll(/[ ,]+/g, '-')}${metrics === 'conventional' ? '-conventional' : ''}`);
    }
    for (const [i, fs] of chunk(plain, 15).entries()) { await scene({ name: `s${i}`, blocks: fs.map((f) => block(f.id, 'number', 'S')) }); await shot(`fields-small-${i + 1}`); }
    for (const [i, fs] of chunk(plain, 10).entries()) { await scene({ name: `m${i}`, blocks: fs.map((f) => block(f.id, 'number', 'M')) }); await shot(`fields-medium-${i + 1}`); }
    const drawn = []; for (const f of plain) for (const l of f.looks) if (l !== 'number' && !drawn.some((d) => d.l === l && d.f.family === f.family)) drawn.push({ f, l }); drawn.sort((a, b) => a.l.localeCompare(b.l));
    for (const [i, ds] of chunk(drawn, 6).entries()) { await scene({ name: `d${i}`, blocks: ds.map((d) => block(d.f.id, d.l, 'M')) }); await shot(`fields-drawn-${i + 1}`); }
    for (const s of ['dry', 'rain', 'storm', 'no forecast']) { await scene({ name: `wx ${s}`, setup: s, blocks: [block('wind', 'windpic', 'L'), block('wxAhead', undefined, 'L'), block('wxTemp', 'number', 'M'), block('wind', 'number', 'M'), block('wind', 'windpic', 'S'), block('wind', 'number', 'S'), block('wxAhead', undefined, 'S')] }); await shot(`weather-${s.replace(' ', '-')}`); }
    for (const s of ['turn far', 'turn soon', 'turn near', 'to the start', 'no route']) { await scene({ name: `nt ${s}`, setup: s, blocks: [block('rtNext', undefined, 'L'), block('rtNext', undefined, 'M'), block('rtTurnIn', 'number', 'M'), block('rtNext', undefined, 'S'), block('rtLeft', 'number', 'S')] }); await shot(`next-turn-${s.replaceAll(' ', '-')}`); }
    for (const s of ['on the climb', 'climb ahead', 'top of the climb', 'climb with no route', 'no route']) { await scene({ name: `c ${s}`, setup: s, blocks: [block('climb', undefined, 'XL'), block('climb', undefined, 'M'), block('grade', 'number', 'M')] }); await shot(`climb-${s.replaceAll(' ', '-')}`); }
    for (const s of ['turn far', 'turn near', 'to the start', 'off the route', undefined]) { await scene({ name: `map ${s}`, setup: s, blocks: [{ id: 'm1', kind: 'map', size: 'XL' }, ...two] }); await page.waitForTimeout(500); await shot(`map-${(s ?? 'free').replaceAll(' ', '-')}`); }
  });
  const main = () => ({ name: 'Main', blocks: TEMPLATES.find((t) => t.name === 'Main').make('effective') });
  await part('moments', async () => {
    await ride();
    const wind = { name: 'Squeezed', blocks: [block('p3', 'number', 'XL'), block('wind', 'number', 'M'), block('wind', 'windpic', 'M'), block('wxAhead', undefined, 'M'), block('rtNext', undefined, 'M'), block('ep', 'number', 'S'), block('wind', 'number', 'S'), block('hr', 'number', 'S')], setup: 'turn soon' };
    const flight = { name: 'Flight', blocks: TEMPLATES.find((t) => t.name === 'Flight deck').make('effective') };
    for (const state of ['ordinary', 'spotted', 'closing', 'passing', 'clear', 'paused', 'lap', 'alert', 'off route', 'turn near', 'paused, car behind', 'radar lost', 'radar lost, paused']) for (const [key, p] of [['main', main()], ['squeezed', wind], ['flight', flight]]) { await scene(p, state); await shot(`state-${state.replaceAll(/[ ,]+/g, '-')}-${key}`); }
    const at = RIDES.find((r) => r.key === 'over-unders');
    for (const state of ['closing', 'paused', 'alert', 'turn near', 'off route', 'lap', 'radar lost']) { await scene({ name: 'w', workout: 'inside', ride: at, blocks: two }, state); await shot(`state-${state.replaceAll(' ', '-')}-workout`); }
  });
  await part('workouts', async () => {
    await ride();
    for (const r of RIDES) {
      await scene({ name: r.key, workout: 'inside', ride: r, blocks: two }); await page.getByRole('tab').first().click(); await page.waitForTimeout(450); await shot(`workout-${r.key}`);
      await page.getByRole('tab').nth(1).click(); await page.waitForTimeout(420); await shot(`strip-${r.key}`);
      await page.getByRole('tab').first().click(); await page.waitForTimeout(420); await page.locator('.wk-stepcard').click(); await page.waitForTimeout(450); await shot(`steps-${r.key}`); await page.mouse.click(5, P.top + 20); await page.waitForTimeout(80);
    }
    for (const t of ['close', 'drifting', 'off', 'wellOff']) { await scene({ name: t, workout: t, blocks: two }); await shot(`workout-tone-${t}`); }
    await scene({ name: 'soon', workout: 'inside', setup: 'step ending', blocks: two }); await shot('workout-next-soon'); await scene({ name: 'done', workout: 'none', setup: 'workout done', blocks: two }); await shot('workout-done');
    await scene({ name: 'conv', workout: 'inside', ride: RIDES[2], metrics: 'conventional', blocks: two }); await shot('workout-conventional');
  });
  await part('unknown', async () => {
    const none = { ftp: 0, maxHr: 0, lthr: 0, weightKg: 0 };
    await open(none); await clearRides(); await keep([unscored]); await open(none); await shot('unknown-home'); await connected(by('Dunn Loring')); await shot('unknown-home-planned'); await page.locator('.today-card').first().click(); await page.locator('.wk-steps-head').click(); await shot('unknown-preview', { full: true }); await back(); await tap(/^Workouts/); await shot('unknown-workouts'); await back(); await tap(/^Menu/); await shot('unknown-menu'); await tap(/^My profile/); await shot('unknown-profile', { full: true });
    await back(); await tap(/^Ride profiles/); await page.locator('.pg-card').first().click(); await shot('unknown-page-edit');
    await ride(none);
    const N = { numbers: 'none' };
    await scene({ ...main(), ...N }); await shot('unknown-main');
    for (const name of ['Instruments', 'Flight deck', 'Ring', 'Heart rate', 'Power, in full']) { await scene({ name, ...N, blocks: TEMPLATES.find((t) => t.name === name).make('effective') }); await shot(`unknown-${name.toLowerCase().replaceAll(/[ ,]+/g, '-')}`); }
    await scene({ name: 'needs', ...N, blocks: ['pctFtp', 'pZone', 'if', 'load', 'ei', 'el', 'hrPct', 'hrZone', 'wkg', 'lapEi', 'lapEl', 'ep'].map((f) => block(f, 'number', 'S')) }); await shot('unknown-needs');
    for (const key of ['cadence', 'heart-rate', 'sprint', 'easy', 'ramp']) { const r = RIDES.find((x) => x.key === key); await scene({ name: key, ...N, workout: 'inside', ride: r, blocks: two }); await page.getByRole('tab').first().click(); await page.waitForTimeout(450); await shot(`unknown-workout-${key}`); await page.getByRole('tab').nth(1).click(); await page.waitForTimeout(420); await shot(`unknown-strip-${key}`); }
  });
  await part('menus', async () => {
    await ride();
    const top = () => page.locator('.sr-only[aria-label="Open lights, sound and lock"]').dispatchEvent('click'), foot = () => page.locator('.sr-only[aria-label="Open the ride menu: end and more"]').dispatchEvent('click');
    await scene(main()); await top(); await shot('menu-screen'); for (const t of ['Lights', 'Camera']) { await page.getByRole('tab', { name: new RegExp(`^${t}`) }).click(); await shot(`menu-${t.toLowerCase()}`); }
    await hub(() => window.antogoHub.cameraClip()); await page.waitForTimeout(300); await shot('menu-camera-clip'); await page.locator('.rm-sheet .rm-grab').click();
    await foot(); await shot('ride-menu'); await tap(/^More/); await shot('ride-more'); await page.locator('.rm-sheet .rm-grab').click();
    await scene({ name: 'w', workout: 'inside', ride: RIDES[2], blocks: two }); await foot(); await shot('ride-menu-workout'); await page.locator('.rm-sheet .rm-grab').click();
    await scene(main()); const b = await page.locator('.strip-page:not([aria-hidden="true"]) .cell').first().boundingBox(); await page.mouse.move(b.x + 40, b.y + 40); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
    for (const g of ['Power', 'Heart', 'Laps', 'Workout', 'Weather', 'Route', 'Climb']) { await page.locator('.fc-group', { hasText: new RegExp(`^${g}$`) }).click(); await shot(`chooser-${g.toLowerCase()}`); }
    await page.locator('.fc-screen .list-back').click(); await page.waitForTimeout(100); await top(); await page.getByRole('button', { name: 'Lock screen' }).click(); await page.waitForTimeout(100); await shot('locked');
  });
  console.log(`${phone} ${look}: done, ${count} pictures so far, ${Math.round((Date.now() - T) / 1000)} s`);
  await ctx.close();
}
await browser.close(); await server.httpServer.close();
const lines = [...faults].sort((a, b) => b[1].size - a[1].size).map(([what, where]) => `${what}  [${where.size}] ${[...where].slice(0, 4).join('; ')}`);
if (PICTURES) writeFileSync(`${out}/faults.txt`, lines.join('\n'));
console.log(`${count} screens.\n${lines.length ? `FOUND (${lines.length} kinds):\n${lines.join('\n')}` : 'Nothing cut off, nothing over anything else, every target a range.'}`);
process.exit(faults.size ? 1 : 0);

