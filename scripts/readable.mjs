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
//   no limit  the background areas (GROUND), and in the Red look only: the decorative lines above, which are dim there on
//             purpose, and the dim steps of the zone and climb scales. Red night has one color, its steps are brightness,
//             and the zone's number or name says which.
// A thing that a state leaves exactly as it is in the ordinary look (a lap marked does not touch the fields) is not that
// state's fault: it is listed at the end as "in the ordinary look", and does not fail the run. A car behind recolors every
// field, so in a field nothing is excused there.
// Fields come from src/engine/fields.ts, so a new field or look is checked without a change here.
import { chromium } from '@playwright/test';
import { createServer, preview } from 'vite';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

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
// The sheets that open over the ride page: they must stay as they are.
for (const o of ['menu: Screen', 'menu: Lights', 'menu: Camera', 'ride menu', 'field chooser']) pages.push({ name: o, open: o, blocks: [block('p3', 'number', 'L'), block('hr', 'number', 'M')] });
pages.push({ name: 'steps', open: 'steps', workout: 'inside', blocks: [block('spd', 'number', 'M')] });

const STATES = ['ordinary', 'spotted', 'closing', 'passing', 'clear', 'paused', 'lap', 'alert', 'off route', 'turn near', 'paused, car behind'];
const onlyPages = list('page'), onlyStates = list('state');
pages.sort((a, b) => Number(!!a.workout) + Number(!!a.second) - Number(!!b.workout) - Number(!!b.second)); // a workout's pages last: the run is begun once; those on its second page after that
const shownPages = pages.filter((p) => !onlyPages || onlyPages.some((x) => p.name.includes(x)));
const shownStates = STATES.filter((s) => s === 'ordinary' || !onlyStates || onlyStates.includes(s));

// ── a made-up route: a street grid with two hills ──────────────────────────
const pts = [];
for (let i = 0; i <= 400; i++) { const d = i * 25, leg = Math.floor(i / 60), k = 25 / 111320, prev = pts[i - 1] ?? { lat: 38.95, lon: -77.35 }; const east = leg % 2 === 1; pts.push({ lat: prev.lat + (i && !east ? k : 0), lon: prev.lon + (i && east ? k / 0.777 : 0), ele: 80 + (d > 1500 && d < 4000 ? (d - 1500) * 0.06 : d >= 4000 ? 150 - Math.min(90, (d - 4000) * 0.05) : 0) + (d > 7000 ? (d - 7000) * 0.05 : 0) }); }
const gpx = `<gpx><trk><name>Test loop</name><trkseg>${pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
globalThis.DOMParser ??= undefined;
const route = R.build('Test loop', pts);
route.cues = route.cues.map((c, i) => ({ ...c, text: i % 2 ? 'Turn left onto Wiehle Avenue' : 'Turn right onto Sunrise Valley Drive' }));
const aheadAt = (along) => { const a = R.ahead(route, { along, off: 4 }); return { ...a, climb: undefined, climbNo: a.climb ? route.climbs.indexOf(a.climb) : -1 }; };
const cue = route.cues.find((c) => c.at > 900) ?? route.cues[0], climb1 = route.climbs[0];
if (!cue || !climb1) throw new Error('The made-up route has no turn or no climb; the check needs both.');
const AHEAD = { 'turn far': aheadAt(cue.at - 900), 'turn soon': aheadAt(cue.at - 330), 'turn near': aheadAt(cue.at - 90), 'on the climb': aheadAt(climb1.from + (climb1.to - climb1.from) * 0.35), 'climb ahead': aheadAt(climb1.from - 700) };
void gpx;
await src.close();

const ZWO = '<workout_file><name>Threshold 3x8</name><sportType>bike</sportType><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/><SteadyState Duration="480" Power="0.95"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="480" Power="0.95"/><SteadyState Duration="30" Power="1.5"/><Cooldown Duration="600" PowerLow="0.7" PowerHigh="0.45"/></workout></workout_file>';

// ── in the page: put a scene on the screen, and say what is to be measured ──
const inPage = () => {
  const LIVE = {
    state: 'recording', moving: true, power: 262, p3: 243, p5: 130, p10: 175, p30: 225, pAvg: 300, pMax: 640, np: 352, ep: 268, eIntensity: 1.02, eLoad: 74, intensity: 0.94, pctFtp: 95, pZone: 4, wkg: 3.41, kj: 812, load: 68, balance: 51,
    lapP: 120, lapNp: 180, lapIntensity: 0.68, lapLoad: 12, lastLapNp: 230, lapEp: 262, lastLapEp: 301, lapEIntensity: 1.14, lapELoad: 14, lapPMax: 480, lastLapP: 410,
    hr: 158, hrAvg: 132, hrMax: 176, hrPct: 87, hrZone: 4, lapHr: 146, lastLapHr: 168, spd: 9.2, spdAvg: 8.1, spdMax: 15.3, lapSpd: 8.8, lastLapSpd: 7.9, cad: 88, cadAvg: 84, cadMax: 112, lapCad: 90, lastLapCad: 82,
    dist: 24600, lapDist: 3200, movSecs: 3725, elapsed: 3902, lapSecs: 412, lapN: 3, alt: 118, asc: 342, desc: 298, grade: 4.2, vam: 780, heading: 42, kcal: 790, gpsAcc: 5, lat: 38.957, lon: -77.35,
    wxTempC: 11, wxFeelsC: 8, wxWindMs: 3.1, wxGustMs: 4.6, wxRel: 160, wxHeadMs: -2.9, wxRain: 0.35, rdCount: 2, rdEta: 6, rdDist: 48, rdClosing: 8, clClimbed: 48, clSecs: 214, clAvg: 5.8,
    rtLeft: 8200, rtAscLeft: 210, rtTimeLeft: 1520, rtEta: 642, rtGrade: 5.1,
  };
  const EMPTY = { state: 'recording', moving: true, dist: 0, lapDist: 0, movSecs: 4, elapsed: 4, lapSecs: 4, lapN: 1, asc: 0, desc: 0 };
  const h = window.antogoHub;
  window.scene = (p, state, route, AHEAD) => {
    h.poll = async () => {}; h.refreshWeather = async () => {}; h.applyAutoLook = () => {}; h.stepAlerts = () => {}; h.watchMap = () => {};
    const wave = (a, b) => Array.from({ length: 300 }, (_, i) => a + b * Math.sin(i / 17) + (b / 3) * Math.sin(i / 5));
    const s = p.setup, nothing = s === 'nothing connected';
    const l = nothing ? { ...EMPTY } : { ...LIVE };
    h.rec.recent = nothing ? { pw: [], hr: [], spd: [], cad: [], alt: [] } : { pw: wave(230, 150), hr: wave(140, 30), spd: wave(8, 3), cad: wave(85, 10), alt: wave(110, 30) };
    h.chart = () => (nothing ? { alt: [], pw: [] } : { alt: wave(110, 30), pw: wave(210, 90) });
    // The weather, and the wind from each side.
    h.wxAhead = s === 'rain' ? { kind: 'rain', line: 'Rain in 12 min', sub: 'light rain for 20 minutes' } : s === 'storm' ? { kind: 'storm', line: 'Storms likely this hour', sub: 'thunder within 10 miles' } : s === 'no forecast' ? undefined : { kind: 'dry', line: 'Dry for the next hour', sub: 'no rain in the next 12 hours' };
    if (s === 'rain') l.wxRel = 12; if (s === 'storm') l.wxRel = -80;
    if (s === 'no forecast') for (const k of Object.keys(l)) if (k.startsWith('wx')) delete l[k];
    // The route.
    const offRoute = state === 'off route' || s === 'off the route', near = state === 'turn near';
    const withRoute = s !== 'no route' && s !== 'climb with no route' && (offRoute || near || (s in AHEAD) || s === 'to the start' || s === 'top of the climb');
    h.route = withRoute ? route : undefined;
    const key = near ? 'turn near' : s in AHEAD ? s : 'turn far', a = AHEAD[key];
    h.ahead = withRoute ? { ...a, offRoute, climb: a.climbNo >= 0 ? route.climbs[a.climbNo] : undefined } : undefined;
    h.guide = { ...h.guide, phase: offRoute ? 'off' : s === 'to the start' ? 'toStart' : 'onRoute' };
    h.pointer = withRoute && (offRoute || s === 'to the start') ? { lat: route.lat[0], lon: route.lon[0], dist: 420, bearing: 95 } : undefined;
    if (h.ahead) Object.assign(l, { rtTurnIn: h.ahead.cueIn, clIn: h.ahead.climbIn ?? 700, clLeft: h.ahead.climbLeft ?? 900, clGainLeft: h.ahead.climbGainLeft ?? 60 });
    else if (!nothing) Object.assign(l, { rtTurnIn: 540, clIn: 1200, clLeft: 900, clGainLeft: 60 });
    h.climbTop = s === 'top of the climb' ? { r: { at: 100, len: 2500, gain: 150, grade: 6, secs: 402, watts: 268, vam: 1020, n: 1, of: 2 }, at: Date.now() } : undefined;
    h.climbOn = undefined;
    h.free = s === 'climb with no route' ? { behind: [], marks: [100, 103, 107, 112, 118, 122, 128], climb: { startDist: 24300, startAlt: 100, startT: 3500, maxAlt: 128, maxDist: 24600 } } : { behind: [], marks: [] };
    if (s !== 'on the climb' && s !== 'climb ahead' && s !== 'top of the climb') h.climbNow = () => (s === 'climb with no route' ? { kind: 'free' } : { kind: 'none' }); else delete h.climbNow;
    // What the page is colored for.
    const car = state.includes('car behind') ? 'closing' : ['spotted', 'closing', 'passing', 'clear'].includes(state) ? state : 'none';
    h.stepMoment = () => {};
    h.vehicles = car === 'none' || car === 'clear' ? [] : [{ id: 1, dist: 48, closing: 8, eta: 6 }, { id: 2, dist: 90, closing: 8, eta: 11 }];
    h.moment = { ...h.moment, moment: car, nowed: {} };
    const paused = state.startsWith('paused');
    h.rec.state = paused ? 'paused' : 'recording'; l.state = h.rec.state;
    if (!h.rec.laps.length) h.rec.laps = [{ ...h.rec.lap, movSecs: 602, dist: 5200 }];
    h.lapMarked = state === 'lap' ? { n: 1, at: Date.now() + 1e7 } : undefined;
    h.sourceNote = undefined; h.foundAsk = undefined;
    h.alerts = state === 'alert' ? [{ key: 'x', level: 'amber', word: 'Heart-rate sensor lost', detail: 'Trying to reconnect', kind: 'sensor' }] : [];
    // The workout.
    if (p.workout) {
      h.run ??= (h.useWorkout({ workout: h.fileWorkouts[0].workout, basis: 'power' }), h.newRun());
      const base = h.run.at(s === 'workout done' ? 1e6 : s === 'step ending' ? 1076 : 760, 243), mid = base.band.mid;
      const so = { none: undefined, inside: mid, close: base.band.high + mid * 0.02, drifting: base.band.high + mid * 0.05, off: base.band.low - mid * 0.09, wellOff: base.band.low - mid * 0.16 }[p.workout];
      // The number now, well clear of the step so far, so each has its own place on the bar.
      if (so) l.p3 = l.power = Math.round(so + (so > mid ? -32 : 32));
      h.workoutNow = { ...base, soFar: so, soFarKind: 'average', tone: p.workout === 'none' ? undefined : p.workout };
      Object.assign(l, { wkAvg: 251, wkLeft: base.left, wkTotalLeft: base.totalLeft });
    } else { h.run = undefined; h.workoutNow = undefined; h.workout = undefined; }
    globalThis.antogoPretendMusic = { title: 'Long Road Home', artist: 'The Test Riders', playing: true, position: 74, duration: 212, volume: 0.6, allowed: 'allowed' };
    h.live = l;
    h.settings = { ...h.settings, pages: [{ id: `p-${p.name}`, name: p.name, blocks: p.blocks }, { id: 'other', name: 'Other', blocks: [{ id: 'z', kind: 'field', field: 'clock', size: 'L' }] }] };
    h.tell();
  };

  // ── what to measure ──
  const GROUND = '.gauge-svg > circle[fill^="url"], .gauge-svg > path[fill^="url"], .wx-edge, .alt-fill, .cl-line, .maplibregl-map *, .hold-fill, defs *, .sun, .gauge-svg [filter$="b)"], .ring-svg [filter]';
  const DECOR = '.g-tick, .wx-tick, .wx-face, .tape-svg .tick, .track, .track-bar, .chart-box .grid path, .trace path, .cl-ridden';
  const HTML_MARKS = '.zb i, .track-bar i, .track-bar, .mk, .bars i, .cb-fuse .burn, .cb-fuse .spark, .wk-bar2 .band, .wk-bar2 .live, .wk-bar2 .sofar, .cl-me, .wk-nrow > i, .cl-legend i, .cl-flag, .tl-time .dot, .pause-mark b, .music-prog i, .tz-dot, .rec-dot';
  const TWO_TONE = '.wk-bar2 .sofar, .wk-bar2 .live, .cl-me';
  const PSEUDO = [['.tile.striped:not(.filled)', '::before'], ['.dots button', '::after']];
  const pathOf = (el) => { const out = []; for (let e = el; e && !e.classList?.contains('ride') && !e.classList?.contains('strip-page'); e = e.parentElement) { const name = (x) => `${x.tagName}.${(x.getAttribute('class') ?? '').split(' ')[0]}`; out.unshift(`${name(e)}${[...(e.parentElement?.children ?? [])].filter((x) => name(x) === name(e)).indexOf(e)}`); } return out.join('/'); };
  const inView = (b) => b.width > 0.5 && b.height > 0.5 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight;
  window.toMeasure = () => {
    const out = [];
    document.querySelectorAll('[data-rt],[data-rs],[data-rf],[data-rb]').forEach((e) => { for (const a of ['rt', 'rs', 'rf', 'rb', 'rp']) delete e.dataset[a]; });
    // With a sheet open, the dimmed page behind it is not being read: only the sheet is measured.
    const root = [...document.querySelectorAll('.rm-sheet, .steps-sheet, .fc-screen')].pop() ?? document.querySelector('.screen.ride');
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('[aria-hidden="true"].strip-page, .sr-only, .maplibregl-canvas-container canvas')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const cls = (el.getAttribute('class') ?? '').split(' ').filter(Boolean).slice(0, 3).join('.');
      const tile = el.closest('.tile, .wk-tile, .wk-stepcard, .wk-next, .car-band, .turn-band, .paused-strip, .lap-strip, .alert-strip, .lp-row, .topline, .music, .rm-sheet, .steps-sheet, .fc-screen, .wk-line');
      const where = tile ? `${(tile.getAttribute('class') ?? '').split(' ').filter((c) => !c.startsWith('fin-')).join('.')}${tile.querySelector('.tcap, .tl span')?.textContent ? ` "${tile.querySelector('.tcap, .tl span').textContent}"` : ''}` : 'page';
      const base = { key: pathOf(el), cls: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`, where, inTile: !!el.closest('.tile:not(.map)'), inPage: !!el.closest('.strip'), card: !!el.closest('.wk-stepcard, .wk-next') };
      // Text: each line of it, by its own box.
      const texts = [...el.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim());
      if (texts.length) {
        const rects = [];
        for (const t of texts) { const r = document.createRange(); r.selectNodeContents(t); for (const b of r.getClientRects()) if (inView(b)) rects.push([b.left, b.top, b.right, b.bottom]); }
        const text = texts.map((t) => t.textContent.trim()).join(' ').slice(0, 40);
        if (rects.length) { el.dataset.rt = ''; if (el instanceof SVGElement) el.dataset.rt = 'svg'; out.push({ ...base, kind: 'text', text, size: el instanceof SVGElement ? parseFloat(cs.fontSize) * (el.getScreenCTM()?.a || 1) : parseFloat(cs.fontSize), figure: /^[−\-–]?[\d.,:]*[%°]?$/.test(text), rects }); }
      }
      if (el instanceof SVGGeometryElement && !el.matches(GROUND)) {
        const m = el.getScreenCTM(); if (!m) continue;
        const at = (q) => { const z = new DOMPoint(q.x, q.y).matrixTransform(m); return [z.x, z.y]; };
        const decor = el.matches(DECOR);
        if (cs.stroke !== 'none' && !cs.stroke.startsWith('url') && parseFloat(cs.strokeWidth) > 0 && !el.matches('.wx-me')) {
          el.dataset.rs = '';
          const len = el.getTotalLength(), dash = cs.strokeDasharray === 'none' ? undefined : cs.strokeDasharray.split(',').map(parseFloat), pl = Number(el.getAttribute('pathLength')) || len, off = parseFloat(cs.strokeDashoffset) || 0;
          const shown = (d) => { if (!dash) return true; const sum = dash.reduce((x, y) => x + y, 0) * (dash.length % 2 ? 2 : 1); let k = (((d / len) * pl + off) % sum + sum) % sum; for (let i = 0; ; i++) { const z = dash[i % dash.length]; if (k < z) return i % 2 === 0; k -= z; } };
          const pts = []; for (let i = 0; i < 80; i++) { const d = ((i + 0.5) / 80) * len; if (shown(d)) pts.push(at(el.getPointAtLength(d))); }
          out.push({ ...base, kind: 'line', decor, thin: parseFloat(cs.strokeWidth) * (cs.vectorEffect === 'non-scaling-stroke' ? 1 : Math.hypot(m.a, m.b)) < 2, ink: (() => { const v = cs.stroke.match(/[\d.]+/g).map(Number); let o = (v[3] ?? 1) * parseFloat(cs.strokeOpacity); for (let e = el; e && e !== root; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return [v[0], v[1], v[2], o]; })(), scale: !!el.closest('.gauge-svg, .ring-svg, .dial-svg'), pts });
        }
        if (cs.fill !== 'none' && !cs.fill.startsWith('url') && parseFloat(cs.fillOpacity) >= 0.5 && el.tagName !== 'line' && el.tagName !== 'polyline' && !el.matches('.wx-face')) {
          el.dataset.rf = '';
          const b = el.getBBox(), pts = [];
          for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const q = new DOMPoint(b.x + (b.width * (i + 0.5)) / 16, b.y + (b.height * (j + 0.5)) / 16); if (el.isPointInFill(q)) pts.push(at(q)); }
          out.push({ ...base, kind: 'shape', decor, scale: !!el.closest('.tape-svg, .cl-draw, .wk-bars'), pts });
        }
      }
      if (el.matches(HTML_MARKS)) {
        const b = el.getBoundingClientRect(); if (!inView(b)) continue;
        el.dataset.rb = '';
        const pts = []; for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) pts.push([b.left + (b.width * (i + 0.5)) / 12, b.top + (b.height * (j + 0.5)) / 6]);
        const y = b.top + b.height / 2, x = b.left + b.width / 2, e = el.matches('.live') ? 0.75 : 1.25;
        const rim = !el.matches(TWO_TONE) ? undefined : el.matches('.cl-me') ? [[x, y], [x - 1, y], [x + 1, y], [x, y - 1]] : [[b.left + e, y], [b.right - e, y], [b.left + e, y - 4], [b.right - e, y + 4], [b.left + e, y + 7], [b.right - e, y - 7]];
        out.push({ ...base, rim, kind: 'mark', decor: el.matches(DECOR), scale: el.matches('.zb i, .bars i, .cl-legend i, .wk-nrow > i'), pts });
      }
      for (const [sel, which] of PSEUDO) if (el.matches(sel)) {
        const c = getComputedStyle(el, which), b = el.getBoundingClientRect(); if (c.content === 'none' || !inView(b)) continue;
        const x = b.left + (parseFloat(c.left) || 0), y = b.top + (parseFloat(c.top) || 0), w = parseFloat(c.width), hh = parseFloat(c.height);
        el.dataset.rp = '';
        out.push({ ...base, key: `${base.key}${which}`, kind: 'mark', decor: sel === '.dots button' && !el.classList.contains('on'), scale: sel.startsWith('.tile'), pts: [0.3, 0.5, 0.7].flatMap((i) => [0.3, 0.5, 0.7].map((j) => [x + w * i, y + hh * j])) });
      }
    }
    return out;
  };
  /** The colors of the page in view and its ground, as one word: the same word, the same picture as far as reading goes. */
  window.colorsOf = () => {
    const root = document.querySelector('.screen.ride'), strip = document.querySelector('.strip-page:not([aria-hidden="true"])'), c0 = getComputedStyle(root), c1 = getComputedStyle(strip.closest('.strip'));
    let t = `${c0.backgroundImage}${c0.backgroundColor}${c1.opacity}`;
    for (const el of strip.querySelectorAll('*')) { if (el.closest('.maplibregl-canvas-container')) continue; for (const which of [undefined, '::before', '::after']) { const c = getComputedStyle(el, which); if (which && c.content === 'none') continue; t += `|${c.display}${c.color}${c.backgroundColor}${c.backgroundImage}${c.borderColor}${c.fill}${c.stroke}${c.opacity}${c.filter}${c.visibility}`; } }
    let k = 0; for (let i = 0; i < t.length; i++) k = (Math.imul(k, 31) + t.charCodeAt(i)) | 0;
    return `${k}:${t.length}`;
  };
  const st = document.createElement('style');
  st.textContent = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}
  html.shot-n *, html.shot-m *, html.shot-a *{text-shadow:none!important}
  html.shot-n #app [data-rt]{color:transparent!important} html.shot-n #app [data-rt="svg"]{fill:transparent!important}
  html.shot-m #app [data-rt]{color:#ff00ff!important} html.shot-m #app [data-rt="svg"]{fill:#ff00ff!important}
  html.shot-n #app [data-rs]{stroke:transparent!important} html.shot-m #app [data-rs]{stroke:#00ff00!important}
  html.shot-n #app [data-rf]{fill:transparent!important} html.shot-m #app [data-rf]{fill:#00ff00!important}
  html.shot-n #app [data-rb]{background:transparent!important;box-shadow:none!important;border-color:transparent!important} html.shot-m #app [data-rb]{background:#00ff00!important;border-color:#00ff00!important}
  html.shot-n #app [data-rp]::before, html.shot-n #app [data-rp]::after{background:transparent!important} html.shot-m #app [data-rp]::before, html.shot-m #app [data-rp]::after{background:#00ff00!important}
  html.shot-n #app .cl-line, html.shot-n #app .cl-flag, html.shot-n #app .cl-flag::after, html.shot-n #app .trend-svg [fill-opacity], html.shot-n #app .trace path[fill-opacity], html.shot-n #app .ring-svg [filter], html.shot-n #app .gauge-svg [filter$="b)"]{visibility:hidden!important}`;
  document.head.appendChild(st);
};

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
const limitOf = (it, look) => (look === 'red' && (it.scale || it.decor) ? 0 : it.decor || (it.kind === 'text' && it.figure && it.size >= BIG_FIGURE) ? LOW_MIN : TEXT_MIN);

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
      const shot = async (c) => { await tab.evaluate((c) => { document.documentElement.classList.remove('shot-a', 'shot-n', 'shot-m'); document.documentElement.classList.add(c); }, c); const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: DPR } }); return raw(Buffer.from(data, 'base64')); };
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
        if (state === 'ordinary' && (!p.workout || p.workout === 'none' || p.open || it.card || like(plainWorkout.get(`${family}|${id}`)))) ordinaryFaults.set(`${look}|${f.where}|${f.what}|${f.fg}`, f);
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
