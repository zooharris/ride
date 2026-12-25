// Made-up scenes for the pictures and for the readability check: a route with turns and climbs, a workout file, and what
// is put on a simulated ride so that every state can be held still. Used by readable.mjs and everyScreen.mjs.

/** A made-up route, a street grid with two hills, and the places along it that a scene can be set at. `R` is src/engine/route.ts. */
export function madeRoute(R) {
  const pts = [];
  for (let i = 0; i <= 400; i++) { const d = i * 25, leg = Math.floor(i / 60), k = 25 / 111320, prev = pts[i - 1] ?? { lat: 38.95, lon: -77.35 }; const east = leg % 2 === 1; pts.push({ lat: prev.lat + (i && !east ? k : 0), lon: prev.lon + (i && east ? k / 0.777 : 0), ele: 80 + (d > 1500 && d < 4000 ? (d - 1500) * 0.06 : d >= 4000 ? 150 - Math.min(90, (d - 4000) * 0.05) : 0) + (d > 7000 ? (d - 7000) * 0.05 : 0) }); }
  const route = R.build('Test loop', pts);
  route.cues = route.cues.map((c, i) => ({ ...c, text: i % 2 ? 'Turn left onto Wiehle Avenue' : 'Turn right onto Sunrise Valley Drive' }));
  const aheadAt = (along) => { const a = R.ahead(route, { along, off: 4 }); return { ...a, climb: undefined, climbNo: a.climb ? route.climbs.indexOf(a.climb) : -1 }; };
  const cue = route.cues.find((c) => c.at > 900) ?? route.cues[0], climb1 = route.climbs[0];
  if (!cue || !climb1) throw new Error('The made-up route has no turn or no climb; the check needs both.');
  const AHEAD = { 'turn far': aheadAt(cue.at - 900), 'turn soon': aheadAt(cue.at - 330), 'turn near': aheadAt(cue.at - 90), 'on the climb': aheadAt(climb1.from + (climb1.to - climb1.from) * 0.35), 'climb ahead': aheadAt(climb1.from - 700) };
  return { route, AHEAD };
}

export const ZWO = '<workout_file><name>Threshold 3x8</name><sportType>bike</sportType><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/><SteadyState Duration="480" Power="0.95"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="480" Power="0.95"/><SteadyState Duration="30" Power="1.5"/><Cooldown Duration="600" PowerLow="0.7" PowerHigh="0.45"/></workout></workout_file>';

/** Runs in the page: `scene` puts a scene on the ride screen, `toMeasure` and `colorsOf` say what is to be measured. */
export const inPage = () => {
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
  let known, runIs;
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
    const car = state.includes('car behind') ? 'closing' : ['spotted', 'closing', 'passing', 'clear'].includes(state) ? state : state.startsWith('radar lost') ? 'lost' : 'none';
    h.stepMoment = () => {};
    h.vehicles = car === 'none' || car === 'clear' ? [] : [{ id: 1, dist: 48, closing: 8, eta: 6 }, { id: 2, dist: 90, closing: 8, eta: 11 }];
    h.moment = { ...h.moment, moment: car, nowed: {} }; h.radarLostSeen = false;
    if (car === 'lost') for (const k of ['rdCount', 'rdEta', 'rdDist', 'rdClosing']) delete l[k];
    const paused = state.includes('paused');
    h.rec.state = paused ? 'paused' : 'recording'; l.state = h.rec.state;
    if (!h.rec.laps.length) h.rec.laps = [{ ...h.rec.lap, movSecs: 602, dist: 5200 }];
    h.lapMarked = state === 'lap' ? { n: 1, at: Date.now() + 1e7 } : undefined;
    h.sourceNote = undefined; h.foundAsk = undefined;
    h.alerts = state === 'alert' ? [{ key: 'x', level: 'amber', word: 'Heart-rate sensor lost', detail: 'Trying to reconnect', kind: 'sensor' }] : [];
    // A rider whose numbers are not known: what rests on them has no reading, as on a real ride (engine/unknown.ts).
    known ??= { ftp: h.settings.ftp, maxHr: h.settings.maxHr, lthr: h.settings.lthr, weightKg: h.settings.weightKg };
    const none = p.numbers === 'none';
    h.settings = { ...h.settings, ...(none ? { ftp: 0, maxHr: 0, lthr: 0, weightKg: 0 } : known), ...(p.metrics ? { metrics: p.metrics } : {}) };
    if (none) for (const k of ['intensity', 'pctFtp', 'pZone', 'load', 'eIntensity', 'eLoad', 'lapIntensity', 'lapLoad', 'lapEIntensity', 'lapELoad', 'hrPct', 'hrZone', 'wkg']) delete l[k];
    // The workout: a ride given with the page, or the workout file; kept while it is the same one, for the same rider.
    if (p.workout) {
      const want = `${p.ride?.workout.id ?? 'file'}|${p.ride?.basis}|${none}`;
      if (h.run && want !== runIs) h.run = undefined;
      runIs = want;
    }
    if (p.ride) {
      h.run ??= (h.useWorkout({ workout: p.ride.workout, basis: p.ride.basis }), h.newRun());
      const at = p.ride.at === 'end' ? 1e6 : p.ride.step != null ? h.run.timeline[p.ride.step].start + (p.ride.into ?? Math.min(12, h.run.timeline[p.ride.step].seconds / 3)) : p.ride.at;
      const hr = p.ride.basis === 'hr', b0 = h.run.at(at).band, // The number now stands clear of the step so far, so each has its own place on the bar.
        now = b0.high ? b0.low ? b0.low - (b0.high - b0.low) * 0.5 : b0.high * 0.45 : hr ? 131 : 214;
      if (hr) l.hr = Math.round(now); else l.p3 = l.power = Math.round(now);
      const base = h.run.at(at, now), so = b0.high ? b0.low ? b0.high - (b0.high - b0.low) * 0.12 : b0.high * 0.86 : undefined;
      h.workoutNow = { ...base, soFar: so, soFarKind: hr ? 'average' : h.settings.metrics === 'conventional' ? 'weighted' : 'effective', tone: so ? 'inside' : undefined };
      Object.assign(l, { wkAvg: b0.high ? b0.mid : 212, wkLeft: base.left, wkTotalLeft: base.totalLeft });
    } else if (p.workout) {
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
      const base = { key: pathOf(el), cls: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`, where, inTile: !!el.closest('.tile:not(.map)'), inPage: !!el.closest('.strip'), card: !!el.closest('.wk-stepcard, .wk-next'), done: !!el.closest('.sl-row.done, .sl-set.done') };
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
