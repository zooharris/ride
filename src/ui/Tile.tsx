/** One data field drawn in the look the rider chose. Every look shows the number; the graphic is there to be read at a glance. */
import { ClimbField } from './ClimbFields';
import { field, type FieldDef, type Look } from '../engine/fields';
import type { Live } from '../engine/recorder';
import { POWER_ZONE_NAMES, hrBounds, hrZone, hrZoneColourIndex, powerBounds, powerZone, zoneInk } from '../engine/zones';
import type { Finish, Settings } from '../settings';
import { GroupIcon } from './bits';
import { hub } from '../hub';
import { TurnArrow, farText, turnWord } from './MapBlock';
import { sideWords } from '../engine/guide';
import { Clock, Compass, Speedo, Tilt, ZoneDial } from './gauges';
import { Bars, Ring, Tape } from './looks';
import { WeatherAhead, WindField } from './WeatherFields';
import { useEffect, useRef, useState } from 'preact/hooks';
import { TAPE_BESIDE, TAPE_NEEDS_PX } from './layout';

export interface Recent { pw: number[]; hr: number[]; spd: number[]; cad: number[]; alt: number[] }

const palette = (s: Settings) => zoneInk(s.theme);

/** The zone a field's value falls in, as [number from 1, colour], or nothing when the field has no zones or no value. */
function zoneOf(f: FieldDef, l: Live, s: Settings, v: number | undefined): [number, string] | undefined {
  if (!f.zone) return undefined;
  const raw = f.zoneOf ? f.zoneOf(l) : v;
  if (raw == null) return undefined;
  const cols = palette(s);
  if (f.zone === 'power') { const z = powerZone(raw, s.ftp); return z ? [z, cols[z - 1]] : undefined; }
  const z = hrZone(raw, s.lthr);
  return z ? [z, cols[hrZoneColourIndex(z)]] : undefined;
}

/** How wide a value's text is, in digit-widths, so the number can be sized to fit its tile exactly. */
const widthOf = (t: string) => { let w = 0; for (const c of t) w += c === '.' || c === ':' || c === ',' ? 0.5 : c === '-' ? 0.7 : 1; return Math.max(w, 2); };

/** A gauge's scale: from zero to the rider's own best with room above, stepping up at once if this ride goes past it
 *  (brief of 5 Dec, section 11). The reading on screen is passed in, so a needle is never off the end. */
function rangeOf(f: FieldDef, s: Settings, v?: number): [number, number] {
  return f.range!(s, v != null && Number.isFinite(v) ? v : undefined);
}

/** Whether a field's zones can be drawn: it has some, and the number they are set from is known. */
const zoned = (f: FieldDef, s: Settings): boolean => (f.zone === 'power' ? s.ftp > 0 : f.zone === 'hr' ? s.lthr > 0 : false);

/** Zone edges along a field's range, as [from, to, colour] in shares of the range. */
function segments(f: FieldDef, s: Settings, v?: number): Array<[number, number, string]> {
  const [min, max] = rangeOf(f, s, v);
  const cols = palette(s);
  const bounds = f.zone === 'power' ? powerBounds().map((b) => b * s.ftp) : hrBounds().map((b) => b * s.lthr);
  const idx = (i: number) => (f.zone === 'power' ? i : hrZoneColourIndex(i + 1));
  const edges = [min, ...bounds.filter((b) => b > min && b < max), max];
  const first = bounds.filter((b) => b <= min).length;
  return edges.slice(0, -1).map((e, i) => [(e - min) / (max - min), (edges[i + 1] - min) / (max - min), cols[idx(first + i)]]);
}

const polar = (cx: number, cy: number, r: number, share: number): [number, number] => {
  const a = Math.PI * (1 - share);
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
};
const arc = (cx: number, cy: number, r: number, from: number, to: number) => {
  const [x0, y0] = polar(cx, cy, r, from), [x1, y1] = polar(cx, cy, r, to);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

function Dial({ f, s, v, colour }: { f: FieldDef; s: Settings; v: number | undefined; colour: string }) {
  const [min, max] = rangeOf(f, s, v);
  const share = v == null ? undefined : Math.max(0.012, Math.min(0.988, (v - min) / (max - min)));
  const segs = zoned(f, s) ? segments(f, s, v) : undefined;
  const gap = 0.006;
  const m0 = share == null ? undefined : polar(100, 100, 66, share), m1 = share == null ? undefined : polar(100, 100, 98, share);
  return (
    <svg class="dial-svg" viewBox="0 0 200 106" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      {segs
        ? segs.map(([a, b, c]) => <path d={arc(100, 100, 84, a + gap, Math.max(a + gap, b - gap))} stroke={c} stroke-width="13" fill="none" />)
        : [<path d={arc(100, 100, 84, 0, 1)} class="track" stroke-width="13" fill="none" />, share != null && share > 0.01 ? <path d={arc(100, 100, 84, 0, share)} stroke={colour} stroke-width="13" fill="none" stroke-linecap="round" /> : null]}
      {m0 && m1 && segs ? <line x1={m0[0]} y1={m0[1]} x2={m1[0]} y2={m1[1]} class="marker" stroke-width="5" stroke-linecap="round" /> : null}
    </svg>
  );
}

function Trend({ data, scale, colour }: { data: number[]; scale: number; colour: string }) {
  const pts: Array<[number, number]> = [];
  const n = data.length, stride = Math.max(1, Math.floor(n / 100));
  for (let i = 0; i < n; i += stride) if (!Number.isNaN(data[i])) pts.push([i, data[i] * scale]);
  if (pts.length < 2) return <svg class="trend-svg" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true" />;
  let lo = Infinity, hi = -Infinity;
  for (const [, y] of pts) { if (y < lo) lo = y; if (y > hi) hi = y; }
  const pad = Math.max((hi - lo) * 0.15, hi * 0.03, 1);
  lo -= pad; hi += pad;
  // The newest reading sits at the right edge however little has been recorded.
  const x0 = Math.max(0, 300 - n), line = pts.map(([x, y]) => `${(x0 + (x / Math.max(1, n - 1)) * (300 - x0)).toFixed(1)} ${(100 - ((y - lo) / (hi - lo)) * 100).toFixed(1)}`);
  const first = line[0].split(' ')[0], last = line[line.length - 1].split(' ')[0];
  return (
    <svg class="trend-svg" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M${line.join(' L')} L${last} 100 L${first} 100Z`} fill={colour} fill-opacity="0.2" />
      <path d={`M${line.join(' L')}`} fill="none" stroke={colour} stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
    </svg>
  );
}

/** A label cut to the words that matter, for a tile too narrow for the whole of it. */
/** On the smallest tiles (three across), the plainest short names, so the label is never cut. */
const TINY: Record<string, string> = { 'Time left in the workout': 'Workout left', 'Time left in the step': 'Step left', 'Power · 3 s': 'Power', 'Average power': 'Avg power', 'This climb: distance left': 'To the top', 'This climb: climbing left': 'Climb left', 'Gradient of the next 100 m': 'Grade ahead', 'This climb: time on it': 'On climb', 'This climb: climbed so far': 'Climbed', 'This climb: average gradient so far': 'Climb avg', 'Distance to the next climb': 'Next climb', 'Distance left on the route': 'Distance left', 'Time left on the route': 'Time left', 'Climbing left on the route': 'Climbing left', 'Arrival at the end of the route': 'Arrival', 'Distance to the next turn': 'Next turn in', 'Heart rate': 'HR', Cadence: 'Cad', Distance: 'Dist', Intensity: 'Int.', 'Weighted power': 'WP', 'Effective Power': 'EP', 'Effective Intensity': 'Eff. int.', 'Effective Load': 'Eff. load', 'Lap weighted power': 'Lap WP', 'Last lap weighted power': 'Last lap WP', 'Lap intensity': 'Lap int.', 'Lap Effective Power': 'Lap EP', 'Last lap Effective Power': 'Last lap EP', 'Lap Effective Intensity': 'Lap eff. int.', 'Lap Effective Load': 'Lap eff. load', 'Climbing rate': 'VAM', Climbed: 'Climb', 'Ride time': 'Time', 'Time of day': 'Clock', Gradient: 'Grade', Temperature: 'Temp', Headwind: 'Head', 'Feels like': 'Feels', 'Chance of rain': 'Rain', 'Power to weight': 'W/kg', Weight: 'Weight' };
/** A field's plainest short name, for a page's picture (board 194). */
export const tinyLabel = (id: string): string => { const f = field(id); return TINY[f.label] ?? f.short ?? f.label; };
const shorten = (label: string) => label.replace('Average', 'Avg').replace('Maximum', 'Max').replace(/heart rate/i, 'HR').replace('cadence', 'cad.').replace('% of max', '% max');

export function Tile({ id, look, finish, live, settings, recent, across = 1 }: { id: string | undefined; look: Look | undefined; /** This field's own finish, if it has one. */ finish?: Finish; live: Live; settings: Settings; recent: Recent; /** How many tiles share the row. */ across?: number }) {
  // Dials are drawn with Depth, decided once (5 Dec); a field's own finish from before is no longer used.
  void finish; void settings.finish;
  const fin: Finish = 'depth';
  const compact = across >= 3;
  const f = field(id);
  if (f.id === 'none') return <div class="tile empty-place"><span>+</span><small>Choose</small></div>;
  if (f.id === 'rtNext') return <NextTurn live={live} settings={settings} compact={compact} />;
  if (f.id === 'wind') return <WindField live={live} settings={settings} compact={compact} picture={(look ?? 'windpic') === 'windpic'} />;
  if (f.id === 'wxAhead') return <WeatherAhead compact={compact} />;
  if (f.id === 'climb') return <ClimbField settings={settings} compact={compact} />;
  const v = f.value(live, settings);
  const empty = v == null || Number.isNaN(v);
  const text = empty ? '–' : f.text(v, settings);
  // Live power is always 3-second now, so its caption says only "Power" (Fable, stage 1 review); the chooser keeps the full name.
  const label = f.id === 'p3' ? 'Power' : across >= 3 ? (TINY[f.label] ?? shorten(f.label)) : across === 2 && f.label.length > 12 ? (TINY[f.label] ?? shorten(f.label)) : f.label;
  const zone = zoneOf(f, live, settings, v);
  const wanted = look && f.looks.includes(look) ? look : 'number';
  const accent = zone?.[1] ?? 'var(--accent)';
  const unit = f.unit(settings);
  // Three across, the zone is shown by the number's colour alone, leaving the room for the label and unit.
  // In red night every zone is a red, so the zone number is always written out.
  // A field without zones fills in the app's own accent colour; with nothing to show yet, the tile stays plain.
  const fill = wanted === 'fill' && !empty;
  const num = (extra = '') => <span class={`num ${extra}${empty ? ' empty' : ''}`} style={{ '--ch': widthOf(text) }}>{text}</span>;
  let body;
  const shareOf = () => { const [min, max] = rangeOf(f, settings, v); return v == null ? undefined : (v - min) / (max - min); };
  const gauge = (g: preact.ComponentChildren) => <div class="tv gaugev"><div class="gauge-box">{g}</div></div>;
  let bare = false;
  if (wanted === 'zonedial' && f.zone) {
    const cols = palette(settings);
    bare = true;
    body = gauge(<ZoneDial finish={fin} colours={f.zone === 'power' ? cols : [...hrBounds(), 0].map((_, i) => cols[hrZoneColourIndex(i + 1)])} zone={zone?.[0]} label={f.zone === 'power' ? 'Power zone' : 'Heart rate zone'} />);
  } else if (wanted === 'speedo' && f.range) {
    const [min, max] = rangeOf(f, settings, v);
    bare = true;
    body = gauge(<Speedo finish={fin} min={min} max={max} value={empty ? undefined : v} text={text} unit={unit} colour={accent} />);
  } else if (wanted === 'compass') {
    bare = true;
    body = gauge(<Compass finish={fin} heading={empty ? undefined : v} text={text} />);
  } else if (wanted === 'clock') {
    bare = true;
    body = gauge(<Clock finish={fin} minutes={v ?? 0} />);
  } else if (wanted === 'tilt') {
    bare = true;
    body = gauge(<Tilt finish={fin} grade={empty ? undefined : v} text={text} colour={v != null && v >= 6 ? 'var(--z5)' : v != null && v >= 3 ? 'var(--z4)' : v != null && v < -1 ? 'var(--z2)' : 'var(--z3)'} />);
  } else if (wanted === 'ring' && f.range) {
    body = (
      <div class="tv ringv"><div class="ring-box">
        <Ring segs={zoned(f, settings) ? segments(f, settings, v) : undefined} share={shareOf()} colour={accent} />
        <div class="ring-num">{num()}{unit ? <small>{unit}</small> : null}</div>
      </div></div>
    );
  } else if (wanted === 'tape' && f.range) {
    const [min, max] = rangeOf(f, settings, v);
    body = <TapeBody num={num()} tape={<Tape min={min} max={max} value={v} segs={zoned(f, settings) ? segments(f, settings, v) : undefined} colour={accent} wide={across === 1} />} narrow={across !== 1} />;
  } else if (wanted === 'bars' && f.trend) {
    const cols = palette(settings);
    const colourOf = (x: number) => {
      if (f.zone === 'power') { const z = powerZone(x, settings.ftp); return z ? cols[z - 1] : 'var(--accent)'; }
      if (f.zone === 'hr') { const z = hrZone(x, settings.lthr); return z ? cols[hrZoneColourIndex(z)] : 'var(--accent)'; }
      return 'var(--accent)';
    };
    body = [<div class="tv short">{num()}</div>, <div class="graphic tall barsbox"><Bars data={recent[f.trend.of]} colourOf={colourOf} top={f.range ? rangeOf(f, settings, v)[1] / f.trend.scale(settings) : 0} /></div>];
  } else if (wanted === 'dial' && f.range) {
    body = <div class="tv dial"><div class="dial-box"><Dial f={f} s={settings} v={v} colour={accent} /><div class="dial-num">{num()}</div></div></div>;
  } else if (wanted === 'trend' && f.trend) {
    body = [<div class="tv short">{num()}</div>, <div class="graphic tall"><Trend data={recent[f.trend.of]} scale={f.trend.scale(settings)} colour={accent} /></div>];
  } else if (wanted === 'zonebar' && f.range && zoned(f, settings)) {
    const [min, max] = rangeOf(f, settings, v);
    const share = v == null ? undefined : Math.max(0, Math.min(1, (v - min) / (max - min)));
    body = [<div class="tv">{num()}</div>, (
      <div class="graphic bar">
        <div class="zb">{segments(f, settings, v).map(([a, b, c]) => <i style={{ flex: `${Math.max(0.001, b - a)}`, background: c }} />)}</div>
        {share != null ? <b class="mk" style={{ left: `${share * 100}%` }} /> : null}
      </div>
    )];
  } else if (wanted === 'bar' && f.range) {
    const [min, max] = rangeOf(f, settings, v);
    const share = v == null ? 0 : Math.max(0, Math.min(1, (v - min) / (max - min)));
    const avg = f.average?.(live, settings);
    const avgShare = avg == null ? undefined : Math.max(0, Math.min(1, (avg - min) / (max - min)));
    body = [<div class="tv">{num()}</div>, (
      <div class="graphic bar">
        <div class="track-bar"><i style={{ width: `${share * 100}%`, background: accent }} /></div>
        {avgShare != null ? <b class="mk" style={{ left: `${avgShare * 100}%` }} /> : null}
      </div>
    )];
  } else {
    body = <div class="tv">{num()}</div>;
  }
  // The approved look (5 Dec): the caption with its icon; the unit on a line of its own under it; the number at the foot.
  // Color only where it means something: a power field carries its zone as a chip, a stripe and, full width, a trace.
  const powerZoned = f.zone === 'power' && zone != null;
  const chip = powerZoned && across === 1 ? <span class="zchip">Z{zone![0]} {POWER_ZONE_NAMES[zone![0] - 1]}</span> : null;
  const unitLine = unit && !bare && wanted !== 'ring';
  const trace = powerZoned && across === 1 && wanted === 'number' && f.trend ? <Trace data={recent[f.trend.of]} colour={zone![1]} /> : null;
  return (
    <div class={`tile fin-${fin}${fill ? ' filled' : ''}${compact ? ' compact' : ''}${powerZoned ? ' striped' : ''}${unitLine ? '' : ' no-unit'}${trace ? ' traced' : ''}`} style={{ '--z': accent }}>
      {trace}
      {/* The unit's second home (9 Dec): beside the caption, shown only on a field squeezed by a strip (styles.css). */}
      <div class="tl"><span class="tcap">{compact ? null : <GroupIcon family={f.family} size={19} />}{label}</span>{unitLine ? <span class="tu-in">{unit === 'W' ? 'watts' : unit}</span> : null}{chip}</div>
      {unitLine ? <div class="tunit">{unit === 'W' ? 'watts' : unit}</div> : null}
      {body}
    </div>
  );
}

/** The last minute of a reading, faint, in the right part of a full-width tile, clear of the number. */
function Trace({ data, colour }: { data: number[]; colour: string }) {
  const last = data.slice(-60).filter((x) => !Number.isNaN(x));
  if (last.length < 2) return null;
  const lo = Math.min(...last), hi = Math.max(...last), span = Math.max(hi - lo, hi * 0.1, 1);
  const pts = last.map((y, i) => `${((i / (last.length - 1)) * 100).toFixed(1)} ${(92 - ((y - lo) / span) * 72).toFixed(1)}`);
  return (
    <svg class="trace" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M${pts.join(' L')} L100 100 L0 100Z`} fill={colour} fill-opacity="0.22" />
      <path d={`M${pts.join(' L')}`} fill="none" stroke={colour} stroke-opacity="0.55" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
    </svg>
  );
}

/**
 * The next turn as a field: its arrow, how far, and the road (from the route file) or the turn in words. Before the
 * route is joined, or off it, the arrow points the way to the start or back to the route, as the turn line does.
 */
function NextTurn({ live, settings, compact }: { live: Live; settings: Settings; compact: boolean }) {
  const imperial = settings.units === 'imperial', a = hub.ahead, phase = hub.routePhase(), p = hub.pointer;
  let arrow: preact.ComponentChildren = null, far = '–', words = hub.route ? '' : 'No route chosen';
  let tone = '';
  if (hub.route && p && (phase === 'toStart' || phase === 'off')) {
    const rel = live.heading != null ? p.bearing - live.heading : p.bearing;
    arrow = <svg class="nt-arrow" viewBox="0 0 24 24" style={{ transform: `rotate(${rel}deg)` }} aria-hidden="true"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor" /></svg>;
    far = farText(p.dist, imperial);
    words = `${phase === 'off' ? 'Back to the route' : 'To the start'} · ${sideWords(p.bearing, live.heading)}`;
    tone = phase === 'off' ? ' off' : ' start';
  } else if (a?.cue && a.cueIn != null) {
    arrow = <TurnArrow kind={a.cue.kind} size={64} />;
    far = farText(a.cueIn, imperial);
    words = (a.cue.text ?? '').trim() || turnWord(a.cue.kind);
    tone = a.cueIn < 150 ? ' near' : a.cueIn <= 400 ? ' soon' : '';
  } else if (a) { far = farText(a.left, imperial); words = 'No more turns: to the end of the route'; }
  return (
    <div class={`tile next-turn${tone}${compact ? ' compact' : ''}`}>
      <div class="tl"><span>Next turn</span><span class="tu" /></div>
      <div class="nt-body">{arrow ? <span class="nt-icon">{arrow}</span> : null}{(() => { const [n, u] = far.split(' '); return <span class="num nt-far" style={{ '--ch': Math.max(2.5, n.length + (u ? 0.9 : 0)) }}>{n}{u ? <small>{u}</small> : null}</span>; })()}</div>
      {words ? <div class="nt-words">{words}</div> : null}
    </div>
  );
}

/**
 * A sliding tape with its number (Fable, stage 4): the tape is shown only where there is room for it and a number at
 * least as large as a small field's. On a shorter tile the tape is dropped and the number shows alone, large.
 */
function TapeBody({ num, tape, narrow }: { num: preact.ComponentChildren; tape: preact.ComponentChildren; narrow: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // Board 264 (6 Dec): under the number where the tile is tall enough; beside it where the tile is short but wide;
  // the number alone only where the tile is both short and narrow.
  const [mode, setMode] = useState<'under' | 'beside' | 'none'>('under');
  useEffect(() => {
    const el = box.current; if (!el) return;
    const read = () => setMode(el.clientHeight >= TAPE_NEEDS_PX ? 'under' : el.clientWidth >= TAPE_BESIDE.minWidthPx && el.clientHeight >= TAPE_BESIDE.minHeightPx ? 'beside' : 'none');
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div class={`tape-body${mode === 'none' ? ' no-tape' : mode === 'beside' ? ' beside' : ''}`} ref={box}>
      <div class={`tv${mode === 'under' ? ' centred' : ''}`}>{num}</div>
      {mode !== 'none' ? <div class={`graphic tape${narrow && mode === 'under' ? ' narrow' : ''}`}>{tape}</div> : null}
    </div>
  );
}
