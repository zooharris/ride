// Can it be read? Every kind of field, in all four looks, while the ride page is colored for something: a car behind
// (spotted, closing, passing), clear behind, paused, a lap marked, off the route, a turn called, and the workout's five
// colors. Each piece of text and each meaningful line or symbol is measured on the drawn picture against what is really
// behind it, and the run FAILS (exit code 1) on anything under 4.5 to 1.
//
//   npm run readable                                   builds, then checks everything (about 25 minutes; one look about 6)
//   node scripts/readable.mjs [--dist dir] [--look day,night] [--state closing] [--page weather] [--out dir] [--pictures]
//
// How it measures. Each screen is held still and photographed three times: as it is; with the text and lines taken away
// (what is behind them); and with the text in magenta and the lines in green (which dots of the picture are whose). So gradients, see-through
// layers, dimming and Red night's wash are all measured as the rider sees them, not worked out from the styles.
//
// The limits (tell the reviewer before changing them):
//   4.5 to 1  every piece of text, and every line, symbol, bar, marker or colored piece that carries a meaning.
//   3 to 1    1. large numerals: figures only, drawn at 28 points or larger (BIG_FIGURE);
//             2. purely decorative lines (DECOR): a scale's ticks, the unfilled part of a ring, dial or bar, chart grid
//                lines, a wind dial's rim, the dots of the pages not in view, the road already ridden on a climb, the faint line behind a power number.
//             3. the finished steps in the list of steps, which are dimmed.
//   no limit  the background areas (GROUND), and in the Red look only: the decorative lines above, which are dim there on
//             purpose, and the dim steps of the zone and climb scales. Red night has one color, its steps are brightness,
//             and the zone's number or name says which.
// Words are held to these limits in the ordinary look as well (24 Dec). A line or a mark that a state leaves exactly as it
// is in the ordinary look (a lap marked does not touch the fields) is not that state's fault: it is listed at the end as
// "in the ordinary look", and does not fail the run. A car behind recolors every
// field, so in a field nothing is excused there.
// Fields come from src/engine/fields.ts, so a new field or look is checked without a change here.
import { chromium } from '@playwright/test';
import { createServer, preview } from 'vite';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ZWO, inPage, madeRoute } from './scene.mjs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const has = (name) => process.argv.includes(`--${name}`);
const list = (name) => arg(name)?.split(',');
const DIST = arg('dist') ?? 'dist', OUT = arg('out'), PICTURES = has('pictures');
const LOOKS = list('look') ?? ['day', 'night', 'black', 'red'];
const PORT = Number(arg('port') ?? 4461), W = 393, H = 852, DPR = 2;
const TEXT_MIN = 4.5, LOW_MIN = 3, BIG_FIGURE = 28;

// ── the pages: every field in the catalogue, by size and by look ───────────
const src = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { FIELDS } = await src.ssrLoadModule('/src/engine/fields.ts');
const R = await src.ssrLoadModule('/src/engine/route.ts');
const { LIBRARY } = await src.ssrLoadModule('/src/cycling/library/workouts.ts');
const { roadSteps } = await src.ssrLoadModule('/src/engine/road.ts');
const { onlyCadenceChanges } = await src.ssrLoadModule('/src/cycling/player/timeline.ts');
let n = 0;
const block = (field, look, size) => ({ id: `b${n++}`, kind: 'field', field, look, size });
const chunk = (xs, k) => Array.from({ length: Math.ceil(xs.length / k) }, (_, i) => xs.slice(i * k, i * k + k));
const OWN_DRAWING = new Set(['wind', 'wxAhead', 'rtNext', 'climb']);
const plainFields = FIELDS.filter((f) => !OWN_DRAWING.has(f.id));
const pages = [];
const page = (name, blocks, setup = [undefined]) => { for (const s of setup) pages.push({ name: s ? `${name}, ${s}` : name, setup: s, blocks: blocks.map((b) => ({ ...b, id: `b${n++}` })) }); };
chunk(plainFields, 15).forEach((fs, i) => page(`fields, small ${i + 1}`, fs.map((f) => block(f.id, 'number', 'S'))));
// Full width: the zone chip, the stripe and the faint line of the last minute.
chunk(plainFields.filter((f) => f.zone), 5).forEach((fs, i) => page(`fields with zones, wide ${i + 1}`, fs.map((f) => block(f.id, 'number', 'L'))));
chunk(plainFields.filter((f) => f.looks.includes('fill')), 15).forEach((fs, i) => page(`color fill ${i + 1}`, fs.map((f) => block(f.id, 'fill', 'S'))));
// Each drawn look, once for each family it is offered in.
const drawn = [];
for (const f of plainFields) for (const look of f.looks) if (look !== 'number' && look !== 'fill' && !drawn.some((d) => d.look === look && d.f.family === f.family && d.f.zone === f.zone)) drawn.push({ f, look });
const byLook = Map.groupBy ? [...Map.groupBy(drawn, (d) => d.look).values()].flat() : drawn.sort((a, b) => a.look.localeCompare(b.look));
chunk(byLook.filter((d) => d.look !== 'tape'), 6).forEach((ds) => page(`${[...new Set(ds.map((d) => d.look))].join(' and ')} ${pages.length}`, ds.map((d) => block(d.f.id, d.look, 'M'))));
chunk(byLook.filter((d) => d.look === 'tape'), 4).forEach((ds) => page('tape', ds.map((d) => block(d.f.id, 'tape', 'L'))));
// The fields that are pictures of their own, in each thing they can say.
page('weather', [block('wind', 'windpic', 'L'), block('wxAhead', undefined, 'L'), block('wxHead', 'number', 'M'), block('wxTemp', 'number', 'M'), block('wxRain', 'bar', 'M'), block('wind', 'number', 'M')], ['dry', 'rain', 'storm', 'no forecast']);
page('weather, small', [block('wind', 'windpic', 'S'), block('wind', 'number', 'S'), block('wxAhead', undefined, 'S')], ['dry', 'rain', 'storm']);
page('next turn', [block('rtNext', undefined, 'L'), block('rtNext', undefined, 'M'), block('rtTurnIn', 'number', 'M'), block('rtNext', undefined, 'S'), block('rtLeft', 'number', 'S')], ['turn far', 'turn soon', 'turn near', 'to the start', 'no route']);
page('climb', [block('climb', undefined, 'XL'), block('climb', undefined, 'M')], ['on the climb', 'climb ahead', 'top of the climb', 'climb with no route', 'no route']);
page('nothing to show', [block('p3', 'number', 'L'), block('hr', 'dial', 'M'), block('p3', 'zonedial', 'M'), block('spd', 'speedo', 'M'), block('heading', 'compass', 'M'), block('none', undefined, 'M'), block('cad', 'number', 'M')], ['nothing connected']);
pages.push({ name: 'chart', blocks: [{ id: 'c1', kind: 'chart', size: 'XL' }, block('dist', 'number', 'M'), block('movTime', 'number', 'M')] });
pages.push({ name: 'chart, just begun', setup: 'nothing connected', blocks: [{ id: 'c2', kind: 'chart', size: 'XL' }] });
pages.push({ name: 'music', blocks: [{ id: 'u1', kind: 'music', size: 'XL' }, block('spd', 'number', 'L')] });
for (const s of ['turn far', 'turn near', 'to the start', 'off the route', undefined]) pages.push({ name: `map${s ? `, ${s}` : ''}`, setup: s, blocks: [{ id: 'm1', kind: 'map', size: 'XL' }, block('spd', 'number', 'M'), block('p3', 'number', 'M')] });
const TONES = ['none', 'inside', 'close', 'drifting', 'off', 'wellOff'];
for (const t of TONES) pages.push({ name: `workout page, ${t}`, workout: t, blocks: [block('spd', 'number', 'M')] });
pages.push({ name: 'workout page, next step soon', workout: 'inside', setup: 'step ending', blocks: [block('spd', 'number', 'M')] });
pages.push({ name: 'workout page, complete', workout: 'none', setup: 'workout done', blocks: [block('spd', 'number', 'M')] });
for (const t of TONES) pages.push({ name: `workout line, ${t}`, workout: t, second: true, blocks: [block('wkAvg', 'number', 'M'), block('wkLeft', 'number', 'M'), block('wkTotalLeft', 'number', 'L')] });
// Library rides as they are ridden: a range with a cadence and only the cadence changing next, "up to", all out, by heart rate;
// and the same with no FTP and no threshold heart rate known: "by feel". And the fields that rest on numbers not known.
const RIDER = { ftp: 264, maxHr: 182, lthr: 164, weightKg: 77 };
const ridden = (name, basis, ok) => { const workout = LIBRARY.find((w) => w.name === name), tl = roadSteps(workout, { ...RIDER, restingHr: 0, units: 'imperial', name: '' }), step = tl.findIndex((x, i) => ok(x, tl[i + 1])); if (step < 0) throw new Error(`${name} has no such step`); return { workout, basis, step }; };
const STEPS = [['cadence', ridden('Dunn Loring', 'power', (x, b) => b && onlyCadenceChanges(x, b))], ['easy step', ridden('Merrifield', 'power', (x) => x.noFloor)], ['all out', ridden('Vienna', 'power', (x) => x.step.allOut)], ['heart rate', ridden('Hunter Mill', 'hr', (x) => x.work || x.seconds > 1200)]];
for (const numbers of [undefined, 'none']) for (const [key, ride] of STEPS) for (const second of [false, true]) pages.push({ name: `${second ? 'workout line' : 'workout page'}, ${key}${numbers ? ', by feel' : ''}`, workout: 'inside', ride, numbers, second, blocks: [block('spd', 'number', 'M'), block('wkLeft', 'number', 'M')] });
pages.push({ name: 'numbers not known', numbers: 'none', blocks: ['pctFtp', 'pZone', 'if', 'load', 'ei', 'el', 'hrPct', 'hrZone', 'wkg'].map((f) => block(f, 'number', 'S')).concat([block('p3', 'zonedial', 'M'), block('hr', 'dial', 'M')]) });
// The sheets that open over the ride page: they must stay as they are.
for (const o of ['menu: Screen', 'menu: Lights', 'menu: Camera', 'ride menu', 'field chooser']) pages.push({ name: o, open: o, blocks: [block('p3', 'number', 'L'), block('hr', 'number', 'M')] });
pages.push({ name: 'steps', open: 'steps', workout: 'inside', blocks: [block('spd', 'number', 'M')] });

const STATES = ['ordinary', 'spotted', 'closing', 'passing', 'clear', 'paused', 'lap', 'alert', 'off route', 'turn near', 'paused, car behind', 'radar lost'];
const onlyPages = list('page'), onlyStates = list('state');
pages.sort((a, b) => Number(!!a.workout) + Number(!!a.second) - Number(!!b.workout) - Number(!!b.second)); // a workout's pages last: the run is begun once; those on its second page after that
const shownPages = pages.filter((p) => !onlyPages || onlyPages.some((x) => p.name.includes(x)));
const shownStates = STATES.filter((s) => s === 'ordinary' || !onlyStates || onlyStates.includes(s));

const { route, AHEAD } = madeRoute(R);
await src.close();


// ── measuring ──────────────────────────────────────────────────────────────
const lin = Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const raw = async (png) => { const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
const lum = (p, i) => 0.2126 * lin[p.d[i]] + 0.7152 * lin[p.d[i + 1]] + 0.0722 * lin[p.d[i + 2]];
const diff = (a, b, i) => Math.max(Math.abs(a.d[i] - b.d[i]), Math.abs(a.d[i + 1] - b.d[i + 1]), Math.abs(a.d[i + 2] - b.d[i + 2]));
const hexAt = (p, i) => `#${[0, 1, 2].map((k) => p.d[i + k].toString(16).padStart(2, '0')).join('')}`;
/** The contrast of a thing: the middle value over the dots that are wholly its own, and the colors there. */
const magenta = (p, i) => p.d[i] + p.d[i + 2] - 2 * p.d[i + 1];
function measure(shots, idx, kind, decor) {
  const { a, n, m } = shots;
  // Only its own kind's dots: magenta for text, green for the rest, so a marker over a number is not taken for the number.
  let top = 0; const ds = idx.map((i) => { const g = magenta(m, i) - magenta(n, i); const x = (kind === 'text' ? g > 0 : g < 0) ? diff(m, n, i) : 0; if (x > top) top = x; return x; });
  if (top < 24) return undefined; // covered by something else, or cut off
  const rs = []; idx.forEach((i, k) => { if (ds[k] >= top * 0.95) { const x = lum(a, i), y = lum(n, i); rs.push([(Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), i]); } });
  rs.sort((x, y) => x[0] - y[0]);
  // For text the least readable quarter speaks for the whole: a word half over a pale patch is a word not read. A marker or
  // a colored piece can lie partly under another, so for those it is the middle value; a line's edges are softened by the
  // drawing, so for a line it is the upper quarter, and for a hair-thin scale line its best.
  const pickAt = rs[Math.floor(rs.length * (kind === 'text' ? 0.25 : kind !== 'line' ? 0.5 : decor ? 0.9 : 0.75))];
  return { r: pickAt[0], fg: hexAt(a, pickAt[1]), bg: hexAt(n, pickAt[1]) };
}
function measureItem(shots, it) {
  const { w, h } = shots.a, ix = (x, y) => (y * w + x) * 3;
  if (it.kind === 'text') {
    let worst;
    for (const [x0, y0, x1, y1] of it.rects) {
      const idx = []; for (let y = Math.max(0, Math.floor(y0 * DPR)); y < Math.min(h, y1 * DPR); y++) for (let x = Math.max(0, Math.floor(x0 * DPR)); x < Math.min(w, x1 * DPR); x++) idx.push(ix(x, y));
      const got = idx.length ? measure(shots, idx, 'text') : undefined;
      if (got && (!worst || got.r < worst.r)) worst = got;
    }
    return worst;
  }
  const idx = it.pts.map(([x, y]) => [Math.floor(x * DPR), Math.floor(y * DPR)]).filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h).map(([x, y]) => ix(x, y));
  const got = idx.length ? measure(shots, idx, it.kind, it.decor) : undefined;
  // A line under two points wide, or a scale's hair lines, may cover no dot of the picture wholly: its ink is then taken
  // from the style, laid on the ground read from the picture (and through Red night's wash).
  if (got && it.ink && (it.decor || it.thin)) {
    const [r, g, b, o] = it.ink, wash = shots.red ? [1, 74 / 255, 61 / 255] : [1, 1, 1], under = [1, 3, 5].map((k) => parseInt(got.bg.slice(k, k + 2), 16));
    const on = [r, g, b].map((c, k) => Math.round(c * wash[k] * o + under[k] * (1 - o))), L = (c) => 0.2126 * lin[c[0]] + 0.7152 * lin[c[1]] + 0.0722 * lin[c[2]], x = L(on), y = L(under), c = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    if (it.decor || c > got.r) return { r: c, fg: `#${on.map((v) => v.toString(16).padStart(2, '0')).join('')}`, bg: got.bg };
  }
  // A marker drawn in two tones (a white rim round a dark middle) is seen by whichever stands out.
  if (it.rim) { const z = it.rim.map(([x, y]) => ix(Math.floor(x * DPR), Math.floor(y * DPR))), o = measure(shots, z, it.kind); if (o && (!got || o.r > got.r)) return o; }
  return got;
}
const limitOf = (it, look) => (it.done ? LOW_MIN : look === 'red' && (it.scale || it.decor) ? 0 : it.decor || (it.kind === 'text' && it.figure && it.size >= BIG_FIGURE) ? LOW_MIN : TEXT_MIN);

const server = await preview({ build: { outDir: DIST }, preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome' });
const fails = [], ordinaryFaults = new Map(), errors = [], took = Date.now();
let measured = 0, screens = 0, repeated = 0;
if (OUT) mkdirSync(OUT, { recursive: true });
for (const look of LOOKS) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, reducedMotion: 'reduce' });
  const tab = await ctx.newPage(), cdp = await ctx.newCDPSession(tab);
  await ctx.route((u) => u.hostname !== 'localhost' && u.protocol.startsWith('http'), (r) => r.abort());
  tab.on('pageerror', (e) => errors.push(`${look}: ${e.stack}`));
  await tab.addInitScript((look) => {
    localStorage.setItem('antogoRideSettings', JSON.stringify({ version: 3, metrics: 'effective', units: 'imperial', climbShow: 'off', theme: look, autoLook: false, autoLookSet: true, ftp: 264, maxHr: 182, lthr: 164, weightKg: 77, welcomed: true, setupDone: true, swipeHintSeen: true, pages: [0, 1].map((i) => ({ id: `p${i}`, name: `P${i}`, blocks: [{ id: `z${i}`, kind: 'field', field: 'clock', size: 'L' }] })) }));
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.screen.ride{padding-top:69px!important;padding-bottom:46px!important}'; document.head.appendChild(s); });
  }, look);
  await tab.goto(`http://localhost:${PORT}/?nosplash`);
  await tab.getByRole('button', { name: /^Menu/ }).click();
  await tab.getByRole('button', { name: /Simulated ride/ }).click();
  await tab.waitForTimeout(1500);
  await tab.evaluate(async (z) => { await window.antogoHub.bring('Threshold.zwo', new TextEncoder().encode(z)); await window.antogoHub.loadWorkouts(); }, ZWO);
  await tab.evaluate(inPage);
  const strips = new Set();
  const plainWorkout = new Map(); // the workout page and line with no color, for what a color leaves as it was
  for (const p of shownPages) {
    const before = new Map(), inks = new Map(), seen = new Map(), family = p.name.split(',')[0];
    for (const state of shownStates) {
      const Ts = performance.now();
      await tab.evaluate(({ p, state, route, AHEAD }) => window.scene(p, state, route, AHEAD), { p, state, route, AHEAD });
      await tab.waitForTimeout(state === 'ordinary' ? 160 : 90);
      if (p.second && state === 'ordinary') await tab.getByRole('tab').nth(1).click(), await tab.waitForTimeout(450);
      if (p.open && state === 'ordinary') {
        if (p.open.startsWith('menu')) { await tab.getByRole('button', { name: 'Open lights, sound and lock' }).dispatchEvent('click'); await tab.waitForTimeout(150); if (!p.open.endsWith('Screen')) { await tab.getByRole('tab', { name: new RegExp(`^${p.open.slice(6)}`) }).click({ timeout: 4000 }); } }
        else if (p.open === 'ride menu') await tab.getByRole('button', { name: /^Open the ride menu/ }).dispatchEvent('click');
        else if (p.open === 'steps') await tab.locator('.wk-stepcard').click();
        else { const b = await tab.locator('.strip-page:not([aria-hidden="true"]) .cell').first().boundingBox(); await tab.mouse.move(b.x + 40, b.y + 40); await tab.mouse.down(); await tab.waitForTimeout(1000); await tab.mouse.up(); }
        await tab.waitForTimeout(600);
        const open = { menu: '.rm-sheet.top', ride: '.rm-sheet.bottom', steps: '.steps-sheet', field: '.fc-screen' }[p.open.split(/[ :]/)[0]];
        if (!(await tab.locator(open).count())) errors.push(`${look}: "${p.open}" did not open`);
      }
      // A state that leaves the page in view and its ground in colors already measured on this page (a lap marked, one car
      // moment after another) is not photographed again once its own strip or band has been measured: what was found in
      // the page is put down to this state as well.
      const colors = p.open ? '' : await tab.evaluate(() => window.colorsOf()), twin = seen.get(colors), strip = `${state}|${p.workout ? 'workout' : ''}|${p.setup === 'to the start' || p.setup in AHEAD || p.setup === 'off the route' ? p.setup : ''}`;
      if (!p.open && twin && strips.has(strip)) { for (const f of twin) fails.push({ ...f, state }); repeated++; continue; }
      strips.add(strip);
      const found = []; if (colors) seen.set(colors, found);
      const T0 = performance.now(); const items = await tab.evaluate(() => window.toMeasure()); const T1 = performance.now();
      const shot = async (c) => { await tab.evaluate((c) => { document.documentElement.classList.remove('shot-a', 'shot-n', 'shot-m'); document.documentElement.classList.add(c); }, c); 
        // On a busy machine the browser now and then cannot take a picture at once: it is asked again.
        for (let k = 0; ; k++) { try { const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: DPR } }); return raw(Buffer.from(data, 'base64')); } catch (e) { if (k >= 4) throw e; await tab.waitForTimeout(1500); } } };
      const take = async () => ({ red: look === 'red', a: await shot('shot-a'), n: await shot('shot-n'), m: await shot('shot-m') });
      let shots = await take();
      // A live map can be caught half drawn, its words not yet on the picture. Words with no contrast at all are therefore
      // photographed once more; words that truly are the color of their ground fail the second time as well.
      if (items.some((it) => measureItem(shots, it)?.r < 1.02)) { await tab.waitForTimeout(400); shots = await take(); }
      if (process.env.T) console.log(p.name, state, 'settle', T0 - Ts | 0, 'measure', T1 - T0 | 0, 'shots', performance.now() - T1 | 0, shots.a.w, shots.a.h, items.length);
      await tab.evaluate(() => document.documentElement.classList.remove('shot-a', 'shot-n', 'shot-m'));
      if (OUT && PICTURES) await tab.screenshot({ path: `${OUT}/${look}--${p.name}--${state}.png`.replaceAll(/[ ,:]+/g, '-') });
      screens++;
      for (const it of items) {
        const got = measureItem(shots, it); if (!got) continue;
        measured++;
        const id = `${it.key}|${it.kind}`, limit = limitOf(it, look), was = before.get(id) ?? inks.get(`${it.kind}|${got.fg}`);
        if (state === 'ordinary') { before.set(id, got); const ink = `${it.kind}|${got.fg}`; inks.set(ink, { r: Math.min(got.r, inks.get(ink)?.r ?? 99) }); if (p.workout === 'none') plainWorkout.set(`${family}|${id}`, got); }
        if (got.r >= limit - 0.005) continue;
        const f = { look, state, page: p.name, where: it.where, what: it.cls, text: it.text, kind: it.kind, r: Math.round(got.r * 100) / 100, limit, fg: got.fg, bg: got.bg };
        // No worse than in the ordinary look (a small drawing's edges blur a little more when a strip takes some of its room, so
        // a tenth and a half is allowed), by its own reading there or, for a word that only shows beside a strip, by its ink's.
        const like = (x) => x && got.r > x.r * 0.85, same = was && got.r > was.r * 0.85;
        // Words are held to the limit in the ordinary look too (24 Dec); its lines and marks are listed, for a decision.
        if (state === 'ordinary' && it.kind === 'text') { fails.push(f); if (it.inPage) found.push(f); }
        else if (state === 'ordinary' && (!p.workout || p.workout === 'none' || p.open || it.card || like(plainWorkout.get(`${family}|${id}`)))) ordinaryFaults.set(`${look}|${f.where}|${f.what}|${f.fg}`, f);
        else if (same && !(it.inTile && /spotted|closing|passing|car behind/.test(state))) continue;
        else { fails.push(f); if (it.inPage) found.push(f); }
      }
    }
    if (p.open) { await tab.reload(); await tab.getByRole('button', { name: /^Menu/ }).click(); await tab.getByRole('button', { name: /Simulated ride/ }).click(); await tab.waitForTimeout(700); await tab.evaluate(async () => window.antogoHub.loadWorkouts()); await tab.evaluate(inPage); }
  }
  await ctx.close();
  console.log(`${look}: done, ${fails.filter((f) => f.look === look).length} under the limit, ${Math.round((Date.now() - took) / 1000)} s`);
}
await browser.close();
await server.httpServer.close();

// ── the result ─────────────────────────────────────────────────────────────
const show = (f) => `  ${f.look}, ${f.state}, ${f.page}: ${f.where} · ${f.what}${f.text ? ` "${f.text}"` : ''}  ${f.fg} on ${f.bg}  ${f.r} (needs ${f.limit})`;
const unique = new Map(); for (const f of fails) { const k = `${f.look}|${f.where.replace(/ ".*/, '')}|${f.what}|${f.fg}`; const u = unique.get(k); if (!u || f.r < u.r) unique.set(k, { ...f, n: (u?.n ?? 0) + 1 }); else u.n++; }
console.log(`\n${screens} screens photographed, ${measured} things measured; ${repeated} more screens had colors already measured.`);
console.log(`\nUnder the limit, by look and state:\n${['look', ...STATES].join(' | ')}`);
for (const look of LOOKS) console.log([look, ...STATES.map((s) => fails.filter((f) => f.look === look && f.state === s).length)].join(' | '));
if (ordinaryFaults.size) console.log(`\nIn the ordinary look, left as it is (${ordinaryFaults.size} kinds, for a decision, not counted):\n${[...ordinaryFaults.values()].map(show).join('\n')}`);
if (OUT) writeFileSync(`${OUT}/result.json`, JSON.stringify({ screens, repeated, measured, fails, ordinary: [...ordinaryFaults.values()], errors }, null, 1));
if (errors.length) console.log(`\nErrors:\n${[...new Set(errors)].join('\n')}`);
if (fails.length) console.log(`\nFAILS: ${fails.length} (${unique.size} kinds)\n${[...unique.values()].sort((a, b) => a.r - b.r).map(show).join('\n')}`);
else console.log('\nEverything can be read in every colored state.');
process.exit(fails.length || errors.length ? 1 : 0);
