// Pictures and a check of the metrics (Build 1, Stage 4): ride pages with every power field in the smallest tiles, the
// workout page's "Step so far", the field chooser, Settings, the ride summary, Activities, a workout looked over, the
// ready-made pages and Help. Every caption on the ride pages is checked: none cut, none broken inside a word.
// Run after `npm run build`:  node scripts/metricsPictures.mjs [out] [effective|conventional] [phone…]   (phones: se mini 16 max)
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'metrics', family = process.argv[3] ?? 'effective', pick = process.argv.slice(4);
const PHONES = { se: { w: 375, h: 667, top: 0, bottom: 0 }, mini: { w: 375, h: 812, top: 50, bottom: 34 }, 16: { w: 393, h: 852, top: 59, bottom: 34 }, max: { w: 440, h: 956, top: 62, bottom: 34 } };
mkdirSync(out, { recursive: true });
const PORT = 4187;
const server = await preview({ preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
let n = 0;
const f = (field, size) => ({ id: `b${n++}`, kind: 'field', field, look: 'number', size });
const S = (...ids) => ids.map((x) => f(x, 'S')), M = (...ids) => ids.map((x) => f(x, 'M'));
const pages = [
  { id: 'm1', name: 'Ride, small', blocks: [f('p3', 'XL'), ...S('np', 'if', 'load', 'ep', 'ei', 'el')] },
  { id: 'm2', name: 'Laps, small', blocks: [f('lapTime', 'L'), ...S('lapNp', 'lapIf', 'lapLoad', 'lapEp', 'lapEi', 'lapEl', 'lastLapNp', 'lastLapEp', 'lastLapP')] },
  { id: 'm3', name: 'Two across', blocks: M('np', 'ep', 'if', 'ei', 'load', 'el', 'lapNp', 'lapEp') },
  { id: 'm4', name: 'Two across, laps', blocks: M('lapIf', 'lapEi', 'lapLoad', 'lapEl', 'lastLapNp', 'lastLapEp') },
];
const ZWO = '<workout_file><name>Threshold 3x8</name><sportType>bike</sportType><workout><SteadyState Duration="12" Power="0.5"/><SteadyState Duration="480" Power="0.9"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="480" Power="0.95"/><Cooldown Duration="600" PowerLow="0.7" PowerHigh="0.45"/></workout></workout_file>';

for (const [phone, P] of Object.entries(PHONES).filter(([k]) => !pick.length || pick.includes(k))) for (const look of ['night', 'day']) {
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P, pages, family }) => {
    if (!localStorage.getItem('antogoRideSettings')) localStorage.setItem('antogoRideSettings', JSON.stringify({ version: 3, pages, metrics: family, climbShow: 'off', theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true }));
    const css = `.screen { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P, pages, family });
  await page.goto(`http://localhost:${PORT}/?nosplash`);
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  const button = (name) => page.getByRole('button', { name });
  // A workout file, looked over; then followed on a simulated ride.
  await button(/^Workouts/).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'Threshold.zwo', mimeType: 'application/xml', buffer: Buffer.from(ZWO) });
  await page.waitForTimeout(600);
  if (!(await page.locator('.wk-facts').count())) await page.locator('.wk-row-card').first().click();
  await page.waitForTimeout(300);
  await shot('workout-preview');
  await page.evaluate(() => { const h = window.antogoHub, w = h.fileWorkouts[0]; h.useWorkout({ workout: w.workout, basis: 'power' }); });
  await button('Back').first().click(); await page.waitForTimeout(200);
  if (await page.getByText('Search workouts').count() || await page.locator('.wk-row-card').count()) await button('Back').first().click();
  await button(/^Menu/).click();
  await button(/Simulated ride/).click();
  await page.waitForTimeout(38000);
  await page.evaluate(() => window.antogoHub.lap());
  await page.waitForTimeout(18000);
  const tabs = page.getByRole('tab'), count = await tabs.count();
  for (let i = 0; i < count; i++) {
    await tabs.nth(i).click(); await page.waitForTimeout(700);
    await shot(`ride-${i + 1}`);
    for (const x of await page.evaluate(() => {
      const shown = [...document.querySelectorAll('.strip-page')].find((p) => p.getAttribute('aria-hidden') !== 'true'), bad = [];
      for (const el of shown?.querySelectorAll('.tile:not(.map) .tl .tcap') ?? []) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) bad.push(`cut: "${el.textContent}"`);
        // A word broken over two lines: its first and last letters are at different heights.
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) for (const m of t.textContent.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); if (new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1) bad.push(`word broken: "${el.textContent}"`); }
      }
      for (const el of shown?.querySelectorAll('.wk-so2 span, .wk-so2 b') ?? []) if (el.scrollWidth > el.clientWidth + 1) bad.push(`cut: "${el.textContent}"`);
      return bad;
    })) faults.push(`${phone} ${look} page ${i + 1}: ${x}`);
  }
  // The field chooser, from a field held on the first page.
  const cell = page.locator('.strip-page:not([aria-hidden="true"]) .cell').first();
  await tabs.nth(count > 1 ? 1 : 0).click(); await page.waitForTimeout(600);
  const b = await cell.boundingBox();
  if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(1000); await page.mouse.up(); await page.waitForTimeout(400); }
  if (await page.locator('.fc-group').count()) {
    for (const [g, name] of [['Power', 'chooser-power'], ['Laps', 'chooser-laps']]) {
      await page.locator('.fc-group', { hasText: new RegExp(`^${g}$`) }).click(); await page.waitForTimeout(200); await shot(name);
      await page.locator('.fc-measures').evaluate((e) => { e.scrollTop = e.scrollHeight; }); await page.waitForTimeout(100); await shot(`${name}-2`);
      const cut = await page.locator('.fc-measure span').evaluateAll((xs) => xs.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().height > 30).map((e) => e.textContent));
      for (const c of cut) faults.push(`${phone} ${look} chooser: "${c}" does not fit one line`);
    }
  } else faults.push(`${phone} ${look}: the field chooser did not open`);
  await page.evaluate(async () => { const h = window.antogoHub, r = await h.endRide(false); await h.keepRide({ ...r, id: `ride-${r.start}`, name: undefined }); });
  await page.goto(`http://localhost:${PORT}/?nosplash`);
  await button(/^Activities/).click(); await page.waitForTimeout(400);
  await shot('activities');
  await page.locator('.act-row').first().click(); await page.waitForTimeout(700);
  await shot('summary');
  for (const c of await page.locator('.sum-stats .ss span, .sum-stats .ss b').evaluateAll((xs) => xs.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))) faults.push(`${phone} ${look} summary cut: "${c}"`);
  if (await page.evaluate(() => { const s = document.querySelector('.screen'); return s.scrollHeight > s.clientHeight + 1; })) faults.push(`${phone} ${look}: the summary does not fit its screen`);
  await button('Done').click(); await button('Back').click();
  await button(/^Menu/).click();
  await button(/^Settings/).click(); await page.waitForTimeout(300);
  await shot('settings');
  if (await page.getByText('Metrics', { exact: true }).count()) { await page.getByText('Metrics', { exact: true }).scrollIntoViewIfNeeded(); await page.waitForTimeout(100); await shot('settings-metrics'); }
  await button('Back').click();
  await button(/^Ride profiles/).click(); await page.waitForTimeout(500);
  await shot('profiles');
  if (await button(/Add a page/).count()) { await button(/Add a page/).click(); await page.waitForTimeout(500); await shot('add-page'); await page.locator('.screen').evaluate((e) => { e.scrollTop = 9999; }); await page.waitForTimeout(100); await shot('add-page-2'); await button('Back').click(); }
  await button('Back').click();
  await button(/^Help/).click();
  if (await button(/^Antogo.s metrics/).count()) { await button(/^Antogo.s metrics/).click(); await page.waitForTimeout(200); await shot('help-metrics'); await page.locator('.screen').evaluate((e) => { e.scrollTop = 9999; }); await shot('help-metrics-2'); }
  await ctx.close();
}
console.log(faults.length ? `FAULTS (${faults.length}):\n${[...new Set(faults)].join('\n')}` : 'Every caption fits; no faults.');
await browser.close();
await server.httpServer.close();
