// Pictures and checks for 18 Dec (the TRACKR-service light's corrected mode names, and Off found by trial). A made-up
// unit only: the pretend light with one control place (src/sources/pretendSettingsLight.ts), connected through the
// hub's own session for it, told which value (if any) it takes as Off. Usual iPhone (16) and the smallest (SE), Night
// and Day. Checks: the order of the buttons and Off last; "Trying Off" while values are tried; Off found and yellow; no
// Off button when none is taken; the unit's own page offering "Off does not turn this light off"; Edit light sets with
// the Off confirmed; no text cut or in dots; one button height; no error shown.
// Run after `npm run build`:  node scripts/offTrialPictures.mjs [out]
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'off-trial-pictures';
mkdirSync(out, { recursive: true });
const PHONES = { 16: { w: 393, h: 852, top: 59, bottom: 34 }, se: { w: 375, h: 667, top: 0, bottom: 0 } };
const LOOKS = ['night', 'day'];
const server = await preview({ preview: { port: 4194, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
const expect = (where, ok, what, got) => { if (!ok) faults.push(`${where}: ${what} (${JSON.stringify(got)})`); };
const TR = { id: 'dev-tr', name: 'TRACKR RADAR 7A1C' };

async function open(phone, look) {
  const P = PHONES[phone];
  const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => faults.push(`${phone} ${look}: page error ${e}`));
  await page.addInitScript(({ look, P }) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true }));
    const css = `.screen, .rm-page { padding-top: ${P.top + 10}px !important; padding-bottom: ${P.bottom + 12}px !important; } .tz-panel > .note:not(.warn) { display: none !important; } .tz-spin { animation: none !important; }`;
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { look, P });
  await page.goto('http://localhost:4194/?nosplash');
  const shot = (name) => page.screenshot({ path: `${out}/${phone}-${look}-${name}.png` });
  return { ctx, page, shot, where: `${phone} ${look}` };
}
/** The made-up unit, connected through the hub's own session for this kind of light. */
const connect = (page, o, known = {}) => page.evaluate(({ TR, o, known }) => {
  const h = window.antogoHub, b64 = (a) => btoa(String.fromCharCode(...a)), t = Date.now();
  h.update({ sensors: [{ id: TR.id, name: TR.name, modeSet: 'works', ...known }] });
  h.take({ t, k: 'link', id: TR.id, on: true, name: TR.name });
  h.take({ t, k: 'kinds', id: TR.id, kinds: ['light'] });
  h.take({ t, k: 'ble', id: TR.id, c: '2a19', d: b64([100]) });
  const unit = new window.antogoPretendLight({ acceptsMode: true, extras: { 0x14: true, 0x15: true, 0x16: false }, ...o });
  const s = h.settingsLight(TR.id, unit.port);
  unit.deliver = (c, b) => s.take(c, b);
  window.unit = unit;
  h.tell();
}, { TR, o, known });
const devicesLights = async (page) => {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Lights/ }).click();
  await page.waitForTimeout(400);
};
const card = (page) => page.evaluate(() => { const c = document.querySelector('.tz-card.light'); return c ? [...c.querySelectorAll('.tz-g:not(:has(.st)) .tz-b')].map((b) => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`) : null; });
async function check(page, where) {
  const r = await page.evaluate(() => {
    const cut = [...document.querySelectorAll('.tz *, .screen *')].filter((e) => !e.closest('.sr-only') && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim().slice(0, 30));
    const dots = [...document.querySelectorAll('.tz *, .screen *')].filter((e) => e.children.length === 0 && /…|\.\.\./.test(e.textContent)).map((e) => e.textContent.slice(0, 30));
    const sizes = [...new Set([...document.querySelectorAll('.tz-panel .tz-b')].map((b) => Math.round(b.getBoundingClientRect().height)))];
    const err = /error|failed|could not/i.test(document.body.innerText);
    return { cut, dots, sizes, err };
  });
  for (const t of r.cut) faults.push(`${where}: text cut "${t}"`);
  for (const t of r.dots) faults.push(`${where}: text in dots "${t}"`);
  if (r.sizes.length > 1 || (r.sizes.length && r.sizes[0] !== 48)) faults.push(`${where}: button heights ${r.sizes.join(', ')}`);
  if (r.err) faults.push(`${where}: an error is shown`);
}

for (const phone of Object.keys(PHONES)) for (const look of LOOKS) {
  // 1-3: the card in the corrected order with Off last; Off being tried; Off found (the unit takes the second value).
  let { ctx, page, shot, where } = await open(phone, look);
  await devicesLights(page);
  await connect(page, { mode: 3, offValue: 5 }); await page.waitForTimeout(2500);
  let c = await card(page);
  expect(where, c?.join() === 'High steady*,Low steady,High flash,Low flash,Off', 'the card: corrected order, Off last', c);
  await check(page, `${where} card`); await shot('card');
  await page.getByRole('button', { name: /^Off$/ }).click(); await page.waitForTimeout(600);
  c = await card(page);
  expect(where, c?.join() === 'High steady*,Low steady,High flash,Low flash,Trying Off', 'Off being tried: the words and the ring', c);
  const ring = await page.evaluate(() => !!document.querySelector('.tz-card.light .tz-spin'));
  expect(where, ring, 'Off being tried: the ring shown', ring);
  await check(page, `${where} trying`); await shot('trying');
  await page.waitForTimeout(3200);
  c = await card(page);
  expect(where, c?.join() === 'High steady,Low steady,High flash,Low flash,Off*', 'Off found: Off yellow', c);
  const seen = await page.evaluate(() => window.unit.seen.filter((x) => x.startsWith('57 03 8')));
  expect(where, seen.join() === '57 03 84,57 03 85', 'Off found: 4 then 5 sent', seen);
  await check(page, `${where} found`); await shot('found');
  // 5: the unit's own page offers "Off does not turn this light off".
  await page.getByRole('button', { name: `${TR.name}: details` }).click(); await page.waitForTimeout(400);
  const has = await page.getByRole('button', { name: 'Off does not turn this light off' }).count();
  expect(where, has === 1, 'the unit page: the action', has);
  await check(page, `${where} page`);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Off does not turn this light off'); b?.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
  await shot('page');
  // Its tap: forgotten; back on the card, Off to find again (the next tap tries 6 and 7).
  await page.getByRole('button', { name: 'Off does not turn this light off' }).click(); await page.waitForTimeout(300);
  const gone = await page.getByRole('button', { name: 'Off does not turn this light off' }).count();
  const off = await page.evaluate(() => window.antogoHub.settings.sensors[0].off);
  expect(where, gone === 0 && JSON.stringify(off) === '{"ruledOut":[4,5]}', 'the unit page: after the tap, 5 ruled out and the action gone', off);
  await shot('page-after');
  await ctx.close();

  // 6: Edit light sets once Off is confirmed (remembered from before).
  ({ ctx, page, shot, where } = await open(phone, look));
  await devicesLights(page);
  await connect(page, { mode: 0, offValue: 5 }, { off: { found: 5, ruledOut: [4] } }); await page.waitForTimeout(2500);
  c = await card(page);
  expect(where, c?.join() === 'High steady,Low steady,High flash*,Low flash,Off', 'Off remembered: an ordinary Off', c);
  await page.getByRole('button', { name: /Edit light sets/ }).click(); await page.waitForTimeout(400);
  const sets = await page.evaluate(() => [...document.querySelectorAll('.set-row')].map((r) => r.innerText.replace(/\n/g, ' | ')));
  expect(where, sets.length === 3 && /Off \| suggested$/.test(sets[2]) && /High flash \| suggested$/.test(sets[0]), 'Edit light sets: Off suggested for the Off set', sets);
  await check(page, `${where} sets`); await shot('sets');
  // The Off set's choice for this light: its Off among its modes, last.
  await page.locator('.set-row').nth(2).click(); await page.waitForTimeout(300);
  const choice = await page.evaluate(() => [...document.querySelectorAll('.choice button')].map((b) => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`));
  expect(where, choice.join() === 'High steady,Low steady,High flash,Low flash,Off*', 'the Off set\'s choice: Off last and chosen', choice);
  await check(page, `${where} sets choice`); await shot('sets-choice');
  await ctx.close();

  // 4: no value taken: the mode before is put back, and the card has no Off button (with no error).
  ({ ctx, page, shot, where } = await open(phone, look));
  await devicesLights(page);
  await connect(page, { mode: 1 }); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Off$/ }).click();
  await page.waitForTimeout(3000 * 4 + 1500);
  c = await card(page);
  expect(where, c?.join() === 'High steady,Low steady,High flash,Low flash*', 'none taken: no Off button, Low flash back', c);
  const sent = await page.evaluate(() => window.unit.seen.filter((x) => x.startsWith('57 03 8')));
  expect(where, sent.join() === '57 03 84,57 03 85,57 03 86,57 03 87,57 03 81', 'none taken: 4 to 7, then the mode before', sent);
  await check(page, `${where} none`); await shot('none');
  await ctx.close();
}
console.log(faults.length ? `Faults (${faults.length}):\n${faults.join('\n')}` : 'No faults.');
await browser.close();
await server.httpServer.close();
