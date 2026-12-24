// Text on colored bands, strips, pills and buttons, in all four looks (brief of 14 Dec, part 2): every piece of text
// whose ground is a signal color is measured, and any under 4.5 to 1 is listed. Real screens are visited (a simulated
// ride with a car behind, an alert, Paused, a lap, the two menus, Sensors and Lights), and the bands that need a route
// or a workout are set out on a test card of their own, with the same classes the screens use.
// Run after `npm run build`:  node scripts/contrast.mjs
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const LOOKS = ['night', 'day', 'black', 'red'];
const server = await preview({ preview: { port: 4185, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const found = new Map();

// The test card: each signal surface the ride screens draw, as the screens draw it.
const CARD = `
<div class="screen ride" style="position:fixed;inset:0;z-index:99999;background:var(--bg);overflow:auto;gap:6px">
  <div class="turn-band near"><svg width="20" height="20"><path d="M0 0h20v20z" fill="currentColor"/></svg><b>500 ft</b><span>Left onto Glade Dr</span></div>
  <div class="turn-band off"><b>0.2 mi</b><span>back to the route</span></div>
  <button class="turn-band start"><b>0.3 mi</b><span>to the start · ahead</span></button>
  <div class="tile map"><div class="map-turn near"><b>300 ft</b><span>Left</span></div><div class="map-turn off"><b>Off</b><span>route</span></div></div>
  <div class="next-turn near"><b>300 ft</b><span>Left</span></div><div class="next-turn off"><b>Off</b><span>route</span></div>
  <div class="wk-soon"><span>Next step soon</span><b>5</b></div>
  <span class="in-use">In use</span>
  <button class="btn danger-fill">Forget it</button><button class="btn go">Start</button>
  <span class="saver-badge">SAVER</span>
  <button class="map-explore on">Follow</button>
  <div class="swipe-hint"><b class="hint-tap">2×</b></div>
  <div class="chip on">Chip</div><div class="chip sort">Sort</div>
  <div class="seg"><button class="on">On</button></div>
  <div class="tabs"><button class="on">Quick</button></div>
  <div class="car-band closing"><div class="cb-row"><div class="cb-words"><b>Car behind</b><span>150 ft · 1 car</span></div><b class="cb-secs">6<small> s</small></b></div></div>
  <div class="car-band passing"><div class="cb-row"><div class="cb-words"><b>Passing</b><span>hold your line</span></div><b class="cb-secs">NOW</b></div></div>
  <div class="car-band spotted"><div class="cb-row"><div class="cb-words"><b>Car behind</b><span>400 ft · 1 car</span></div><b class="cb-secs">12<small> s</small></b></div></div>
  <div class="car-band clear"><b>Clear behind</b></div>
  <div class="alert-strip amber"><button class="as-main"><span class="as-row"><span class="as-words"><b>HEART-RATE SENSOR LOST</b><span>trying to reconnect</span></span></span></button></div>
  <div class="alert-strip amber"><div class="as-offer as-main"><span class="as-row"><span class="as-words"><b>18%</b><span>Phone battery</span></span><button class="as-act">Turn on battery saver</button><button class="as-not">✕</button></span></div></div>
  <div class="paused-strip"><b>Paused</b><span>Restarts when you ride off</span></div>
  <div class="lap-strip"><div class="ls-words"><b>Lap 2 marked</b><span>4:02 · 1.1 mi</span></div><button class="ls-undo">Undo</button></div>
  <div class="source-strip">Heart rate now from Pretend watch</div>
  <div class="lp-row"><button class="lp-btn lap">Lap</button><button class="lp-btn pause">Pause</button><button class="lp-btn resume">Resume</button><button class="lp-btn end hold"><span class="hold-words">Hold to end</span></button></div>
  <div class="rm-sheet top"><div class="rm-grid"><button class="rm-btn on">Day</button><button class="rm-btn tall lit"><b>Sound</b><small>on</small></button></div></div>
  <div class="ride-found"><span class="rf-words"><b>Found: Varia Vue</b><span>Connect?</span></span><button class="rf-yes">Connect</button><button class="rf-no">Not now</button></div>
  <div class="rm-sheet top tz"><div class="tz-panel"><div class="tz-g g2"><button class="tz-b stop">Stop clip</button><button class="tz-b on">On radar</button></div></div></div>
</div>`;

const scan = (where) => (where2) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const sat = ({ r, g, b }) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
  const root = getComputedStyle(document.documentElement);
  const plain = ['--bg', '--panel', '--panel2'].map((v) => root.getPropertyValue(v).trim().toLowerCase());
  const hex = ({ r, g, b }) => `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!text) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const fg = parse(cs.color);
    let bg = null, by = null;
    // The first solid ground behind the text; a picture or a gradient behind it first is not measured here.
    let pictured = false;
    for (let p = el; p; p = p.parentElement) { const pc = getComputedStyle(p); const c = parse(pc.backgroundColor); if (c && c.a > 0.5) { bg = c; by = p; break; } if (pc.backgroundImage !== 'none') { pictured = true; break; } }
    if (pictured) continue;
    if (!fg || !bg) continue;
    if (plain.includes(hex(bg))) continue;
    if (sat(bg) < 0.35) continue;
    const r = ratio(fg, bg);
    if (r < 4.5) out.push({ where: where2, cls: `${by.className}`.slice(0, 60), el: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 50), text: text.slice(0, 30), fg: hex(fg), bg: hex(bg), r: Math.round(r * 100) / 100 });
  }
  return out;
};

for (const look of LOOKS) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript((look) => localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true })), look);
  await page.goto('http://localhost:4185/?nosplash');
  const take = async (where) => { for (const f of await page.evaluate(scan(), `${look} ${where}`)) found.set(`${look}|${f.cls}|${f.el}|${f.fg}|${f.bg}`, f); };
  await take('home');
  await page.evaluate((card) => { const d = document.createElement('div'); d.id = 'card'; d.innerHTML = card; document.body.appendChild(d); }, CARD);
  await take('test card');
  await page.evaluate(() => document.getElementById('card').remove());
  await page.getByRole('button', { name: /^Menu/ }).click();
  await take('menu');
  await page.getByRole('button', { name: /Simulated ride/ }).click();
  await page.waitForTimeout(2500);
  for (const m of ['spotted', 'closing', 'passing', 'clear']) {
    await page.evaluate((m) => { const h = window.antogoHub; h.stepMoment = function () { this.moment = { ...this.moment, moment: m }; }; h.vehicles = m === 'clear' ? [] : [{ id: 1, dist: 48, closing: 9, eta: 6 }]; h.moment = { ...h.moment, moment: m }; h.tell(); }, m);
    await page.waitForTimeout(m === 'clear' ? 150 : 800);
    await take(`car ${m}`);
  }
  await page.evaluate(() => { const h = window.antogoHub; h.stepMoment = function () { this.moment = { ...this.moment, moment: 'none' }; }; h.vehicles = []; h.moment = { ...h.moment, moment: 'none' }; h.stepAlerts = function () { this.alerts = [{ key: 'x', level: 'amber', word: 'HEART-RATE SENSOR LOST', detail: 'Pretend heart-rate sensor · trying to reconnect', kind: 'sensor' }]; }; h.tell(); });
  await page.waitForTimeout(400);
  await take('alert');
  await page.evaluate(() => { const h = window.antogoHub; h.lap(); });
  await page.waitForTimeout(300);
  await take('lap');
  await page.evaluate(() => { const h = window.antogoHub; h.pause(); });
  await page.waitForTimeout(300);
  await take('paused');
  await page.evaluate(() => { const h = window.antogoHub; h.resume(); });
  await page.getByRole('button', { name: 'Open lights, sound and lock' }).dispatchEvent('click');
  await page.waitForTimeout(300);
  await take('pull-down');
  // The menu's tabs and the Devices screen (brief of 14 Dec, 10:50 pm): Lights; Camera while keeping a clip; then
  // Devices on Camera and on Lights (the brake light).
  await page.getByRole('tab', { name: /^Lights/ }).click();
  await take('pull-down, Lights');
  await page.getByRole('tab', { name: /^Camera/ }).click();
  await page.evaluate(() => window.antogoHub.cameraClip());
  await page.waitForTimeout(400);
  await take('pull-down, Camera, clip');
  await page.evaluate(() => window.antogoHub.cameraClip());
  await page.getByRole('button', { name: /All camera settings/ }).click();
  await page.waitForTimeout(400);
  await take('Devices, Camera');
  await page.getByRole('tab', { name: /^Lights/ }).click();
  await page.waitForTimeout(300);
  await take('Devices, Lights, brake light');
  await page.getByRole('tab', { name: /^Sensors/ }).click();
  await page.waitForTimeout(300);
  await take('Devices, Sensors');
  await ctx.close();
}
const list = [...found.values()];
console.log(list.length ? `Under 4.5 to 1 (${list.length}):\n${list.map((f) => `${f.where}: ${f.el} "${f.text}" ${f.fg} on ${f.bg} (${f.cls}) ${f.r}`).join('\n')}` : 'Every piece of text on a signal color reaches 4.5 to 1.');
await browser.close();
await server.httpServer.close();
