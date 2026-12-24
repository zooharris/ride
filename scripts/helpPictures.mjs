// Help on phones, in every look: a picture of each topic that has a diagram, and a check that every word in every
// diagram lies inside it and on no other word, and that no page is wider than the screen. Down to 320 points wide.
// Run:  node scripts/helpPictures.mjs [out]     (it serves the source itself; no build is needed)
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'help-pictures';
mkdirSync(out, { recursive: true });
const PORT = 4189;
const server = await createServer({ server: { port: PORT, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
const faults = [];
let checked = 0;
for (const w of [320, 393, 440]) for (const look of ['night', 'day', 'black', 'red']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(), where = `${w} ${look}`;
  page.on('pageerror', (e) => faults.push(`${where}: page error ${e}`));
  await page.addInitScript((look) => localStorage.setItem('antogoRideSettings', JSON.stringify({ version: 3, theme: look, autoLook: false, autoLookSet: true, ftp: 250, maxHr: 182, lthr: 164, weightKg: 75, welcomed: true, setupDone: true, swipeHintSeen: true })), look);
  await page.goto(`http://localhost:${PORT}/?nosplash`);
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('button', { name: /^Help/ }).click();
  const topics = await page.locator('.mn-row').count() - 1;
  for (let i = 0; i < topics; i++) {
    if (i === 0) await page.locator('.mn-row').first().click(); else await page.getByRole('button', { name: /^Next: / }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(40);
    const r = await page.evaluate(() => {
      const bad = [], title = document.querySelector('.header h1').textContent, wide = document.querySelector('.screen');
      if (wide.scrollWidth > wide.clientWidth + 1) bad.push(`${title}: wider than the screen`);
      if (wide.scrollTop > 0) bad.push(`${title}: does not open at its top`);
      let words = 0;
      for (const svg of document.querySelectorAll('.hp svg')) {
        const box = svg.getBoundingClientRect();
        const lines = [...svg.querySelectorAll('text')].flatMap((t) => { const parts = t.querySelectorAll('tspan').length ? [...t.querySelectorAll('tspan')] : [t]; return parts.map((p) => ({ text: p.textContent, r: (() => { const n = document.createRange(); n.selectNodeContents(p); return n.getBoundingClientRect(); })() })); });
        words += lines.length;
        for (const l of lines) if (l.r.left < box.left - 0.5 || l.r.right > box.right + 0.5 || l.r.top < box.top - 3 || l.r.bottom > box.bottom + 3) bad.push(`${title}: "${l.text}" is outside its picture`);
        // A line's box is taller than its letters, so a fifth is taken off its top and bottom before two are compared.
        for (const l of lines) { const cut = l.r.height / 5; l.at = { left: l.r.left, right: l.r.right, top: l.r.top + cut, bottom: l.r.bottom - cut }; }
        for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
          const p = lines[a].at, q = lines[b].at;
          if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0) bad.push(`${title}: "${lines[a].text}" and "${lines[b].text}" overlap`);
        }
      }
      return { bad, title, words, pictures: document.querySelectorAll('.hp').length };
    });
    checked += r.words;
    faults.push(...r.bad.map((b) => `${where}: ${b}`));
    if (r.pictures) await page.locator('.hp').first().screenshot({ path: `${out}/${w}-${look}-${r.title.replace(/\W+/g, '-').toLowerCase()}.png` });
  }
  await ctx.close();
}
console.log(faults.length ? `FAULTS (${faults.length}):\n${[...new Set(faults)].join('\n')}` : `Every word fits (${checked} lines of words in diagrams checked); no faults.`);
await browser.close();
await server.close();
process.exit(faults.length ? 1 : 0);
