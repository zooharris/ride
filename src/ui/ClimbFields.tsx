/**
 * Climbs on screen (5 Dec, boards 147 to 152, with Fable's review): the climb drawn colored by steepness with you on
 * it, the Climb field, the drawer that comes over any page as a climb begins, the list of a route's climbs, and what
 * each climb took.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { hub } from '../hub';
import { CLIMB, bandColoursFor, bandInk, bandOf, climbBands, freeBands, type Band, type ClimbResult } from '../engine/climb';
import { heightAt, type Climb, type Route } from '../engine/route';
import { clockText } from '../engine/fields';
import type { Settings } from '../settings';

const M_FT = 3.28084;
export const farWords = (m: number, imperial: boolean) => (imperial ? (m >= 160 ? `${(m / 1609.344).toFixed(m >= 16093 ? 0 : 1)} mi` : `${Math.round(m * M_FT)} ft`) : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export const upWords = (m: number, imperial: boolean) => (imperial ? `${Math.round(m * M_FT).toLocaleString('en-US')} ft` : `${Math.round(m)} m`);
const rateWords = (mph: number, imperial: boolean) => (imperial ? `${Math.round(mph * M_FT).toLocaleString('en-US')} ft/h` : `${Math.round(mph).toLocaleString('en-US')} m/h`);
/** A climb in a line: "2.1 mi at 6.3% · 690 ft". */
export const climbWords = (c: { from: number; to: number; grade: number; gain: number }, imperial: boolean) => `${farWords(c.to - c.from, imperial)} at ${c.grade.toFixed(1)}% · ${upWords(c.gain, imperial)}`;
/** What a climb took: "6:42 · 268 W · 1,020 ft/h". */
export const resultWords = (r: ClimbResult, imperial: boolean) => [clockText(r.secs), r.watts != null ? `${r.watts} W` : '', rateWords(r.vam, imperial)].filter(Boolean).join(' · ');

/** What a profile draws: the stretch of road, its heights, its bands, and where you are on it. */
export interface Shape { from: number; to: number; h: (d: number) => number; bands: Band[]; at?: number; steep?: { d: number; g: number }; top: boolean }

/** A route's climb, ready to draw. */
export function routeShape(r: Route, c: Climb, at?: number): Shape {
  return { from: c.from, to: c.to, h: (d) => heightAt(r, d), bands: climbBands(r, c), at, steep: c.steepAt != null && c.steepest >= c.grade + 1.5 ? { d: c.steepAt + CLIMB.stretchM / 2, g: c.steepest } : undefined, top: true };
}
/** A climb noticed with no route: the road so far, up to where you are. */
function freeShape(): Shape | undefined {
  const f = hub.free, o = f.climb, bands = freeBands(f);
  if (!o || !bands.length) return undefined;
  const end = bands[bands.length - 1].to;
  const h = (d: number) => { const k = Math.max(0, Math.min(f.marks.length - 1, (d - o.startDist) / CLIMB.freeStepM)), i = Math.floor(k), j = Math.min(f.marks.length - 1, i + 1); return f.marks[i] + (k - i) * (f.marks[j] - f.marks[i]); };
  return { from: o.startDist, to: end, h, bands, at: end, top: false };
}

/** The climb drawn: bands colored by steepness, the part ridden in grey, you as a dot, the steepest stretch marked, the top flagged. */
export function Profile({ s, theme, legend }: { s: Shape; theme: string; legend?: boolean }) {
  const col = bandInk(theme), W = 1000, H = 400, n = 60;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= n; i++) { const v = s.h(s.from + ((s.to - s.from) * i) / n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const span = Math.max(hi - lo, 8);
  const X = (d: number) => ((d - s.from) / Math.max(1, s.to - s.from)) * W, Y = (v: number) => H - 8 - ((v - lo) / span) * (H - 70);
  const area = (a: number, b: number) => { const k = Math.max(2, Math.ceil(((b - a) / (s.to - s.from)) * n)); const pts = Array.from({ length: k + 1 }, (_, i) => { const d = a + ((b - a) * i) / k; return `${X(d).toFixed(1)},${Y(s.h(d)).toFixed(1)}`; }); return `M${X(a).toFixed(1)},${H} L${pts.join(' L')} L${X(b).toFixed(1)},${H}Z`; };
  const line = Array.from({ length: n + 1 }, (_, i) => { const d = s.from + ((s.to - s.from) * i) / n; return `${X(d).toFixed(1)},${Y(s.h(d)).toFixed(1)}`; }).join(' ');
  const pct = (d: number) => `${(X(d) / W) * 100}%`, top = (d: number) => `${(Y(s.h(d)) / H) * 100}%`;
  const at = s.at != null ? Math.max(s.from, Math.min(s.to, s.at)) : undefined;
  return (
    <div class="cl-prof">
      <div class="cl-draw">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {s.bands.map((b) => <path d={area(Math.max(b.from, s.from), Math.min(b.to, s.to))} fill={b.grade < 0.5 ? col.down : col.bands[bandOf(b.grade)]} />)}
          {at != null && s.top && at > s.from ? <path class="cl-ridden" d={area(s.from, at)} fill={col.ridden} /> : null}
          <polyline points={line} fill="none" class="cl-line" vector-effect="non-scaling-stroke" />
        </svg>
        {s.steep && (at == null || s.steep.d > at) ? <span class="cl-steep" style={{ left: pct(s.steep.d), top: top(s.steep.d) }}>{s.steep.g.toFixed(0)}%</span> : null}
        {s.top ? <span class="cl-flag" style={{ left: '100%', top: top(s.to) }} /> : null}
        {at != null ? <span class="cl-me" style={{ left: pct(at), top: top(at) }} /> : null}
      </div>
      {legend ? <div class="cl-legend">{['under 3%', '3–6%', '6–9%', '9–12%', '12%+'].map((t, i) => <span><i style={{ background: col.bands[i] }} />{t}</span>)}</div> : null}
    </div>
  );
}

/** The Climb field: the climb you are on or the next one (on a route), one noticed as you ride (with no route), or what the last one took. */
export function ClimbField({ settings, compact, narrow }: { settings: Settings; compact: boolean; /** Shares its row: its caption alone, no key and no figures beside it. */ narrow: boolean }) {
  const imperial = settings.units === 'imperial', theme = settings.theme, r = hub.route, a = hub.ahead, now = hub.climbNow();
  let cap = 'Climb', right = '', body: preact.ComponentChildren = null;
  if (now.kind === 'top' && hub.climbTop) {
    const res = hub.climbTop.r;
    cap = res.n ? `Top · climb ${res.n} of ${res.of}` : 'Top of the climb';
    right = `${farWords(res.len, imperial)} · ${res.grade.toFixed(1)}%`;
    body = <div class="cl-result"><b>{clockText(res.secs)}</b><span>{[res.watts != null ? `${res.watts} W` : '', rateWords(res.vam, imperial), /* Beside another field: one line, so the climb's height goes. */ narrow ? '' : upWords(res.gain, imperial)].filter(Boolean).join(' · ')}</span></div>;
  } else if (r && a?.climb) {
    const c = a.climb, n = r.climbs.indexOf(c) + 1;
    cap = a.onClimb ? `Climb ${n} of ${r.climbs.length}` : `Next climb in ${farWords(a.climbIn ?? 0, imperial)}`;
    right = climbWords(c, imperial);
    body = <Profile s={routeShape(r, c, a.onClimb ? a.along : undefined)} theme={theme} legend={!narrow} />;
  } else if (r && !a && r.climbs.length) {
    // Before the route is joined: its first climb.
    const c = r.climbs[0];
    cap = `First climb at ${farWords(c.from, imperial)}`;
    right = climbWords(c, imperial);
    body = <Profile s={routeShape(r, c)} theme={theme} legend={!narrow} />;
  } else if (r) {
    body = <div class="cl-empty">{r.hasEle ? (r.climbs.length ? 'No more climbs on this route.' : 'No climbs on this route at the size you chose.') : 'This route has no heights, so its climbs are not known.'}</div>;
  } else {
    const fs = freeShape(), o = hub.free.climb;
    if (fs && o) {
      cap = 'Climbing';
      body = <Profile s={fs} theme={theme} legend={!narrow} />;
    } else body = <div class="cl-empty">Climbs show here as you ride them.{narrow ? '' : ' With a route, each climb shows before you reach it.'}</div>;
  }
  return (
    <div class={`tile climb-field${compact ? ' compact' : ''}`} role="img" aria-label={`${cap}. ${right}`}>
      <div class="tl"><span class="cl-cap">{cap}</span>{right && !narrow ? <span class="cl-right">{right}</span> : null}</div>
      {body}
    </div>
  );
}

// ── The drawer ─────────────────────────────────────────────────────────────

/** Which drawers were swiped away, and when each first showed (for its ten tall seconds). Kept for the app's life. */
const dismissed = new Set<string>(), firstShown = new Map<string, number>();

/** The key of what the drawer would show now, or none. */
export function drawerKey(): string | undefined {
  const now = hub.climbNow();
  if (now.kind === 'none') return undefined;
  if (now.kind === 'top') return `top@${hub.climbTop?.at}`;
  if (now.kind === 'free') return `free@${hub.free.climb?.startT}`;
  return `climb@${Math.round(now.climb!.from)}`;
}

/**
 * The climb drawer: as a climb is called it comes over the page in view, tall for ten seconds, then small; a tap or a
 * swipe puts it away for that climb.
 */
export function ClimbDrawer({ settings }: { settings: Settings }) {
  const [, tick] = useState(0);
  const key = drawerKey();
  const start = useRef<number | undefined>();
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(t); }, []);
  if (!key || dismissed.has(key)) return null;
  if (!firstShown.has(key)) firstShown.set(key, Date.now());
  const imperial = settings.units === 'imperial', theme = settings.theme, now = hub.climbNow(), r = hub.route, a = hub.ahead;
  const tall = now.kind === 'ahead' || (Date.now() - firstShown.get(key)! < CLIMB.drawerTallSecs * 1000 && now.kind !== 'top');
  const away = () => { dismissed.add(key); tick((n) => n + 1); };
  const touch = {
    onTouchStart: (e: TouchEvent) => { e.stopPropagation(); start.current = e.touches[0]?.clientY; },
    // A tap or a swipe puts it away for this climb (Todd, 5 Dec, 12:05).
    onTouchEnd: (e: TouchEvent) => { e.stopPropagation(); start.current = undefined; away(); },
    onClick: away,
  };
  if (now.kind === 'top' && hub.climbTop) {
    const res = hub.climbTop.r;
    return <div class="climb-drawer top" role="status" {...touch}><b class="cd-cap">{res.n ? `Top of climb ${res.n}` : 'Top of the climb'}</b><span class="cd-big">{resultWords(res, imperial)}</span></div>;
  }
  if (now.kind === 'free') {
    const fs = freeShape(), o = hub.free.climb, l = hub.live;
    if (!fs || !o) return null;
    return (
      <div class="climb-drawer small" role="status" {...touch}>
        <div class="cd-prof"><Profile s={fs} theme={theme} /></div>
        <div class="cd-side"><span class="cd-big">{(l.grade ?? 0).toFixed(1)}%<small> now</small></span><span>{upWords(l.clClimbed ?? 0, imperial)} climbed</span><span>{clockText(l.clSecs ?? 0)} on it</span></div>
      </div>
    );
  }
  const c = now.climb!;
  if (!r || !a) return null;
  if (tall) {
    return (
      <div class={`climb-drawer tall${now.kind === 'ahead' ? ' ahead' : ''}`} role="status" {...touch}>
        <div class="cd-head"><b class="cd-cap">{now.kind === 'ahead' ? `Climb in ${farWords(a.climbIn ?? 0, imperial)}` : `Climb ${now.n} of ${now.of}`}</b><span>{now.n} of {now.of}</span></div>
        <div class="cd-title">{climbWords(c, imperial)}</div>
        <div class="cd-prof"><Profile s={routeShape(r, c, now.kind === 'on' ? a.along : undefined)} theme={theme} /></div>
        {c.steepAt != null && c.steepest >= c.grade + 1.5 ? <small>Steepest: {c.steepest.toFixed(1)}% · {farWords(Math.max(0, c.steepAt - (a.onClimb ? a.along : c.from)), imperial)} {a.onClimb ? 'ahead' : 'in'}</small> : null}
      </div>
    );
  }
  return (
    <div class="climb-drawer small" role="status" {...touch}>
      <div class="cd-prof"><Profile s={routeShape(r, c, a.along)} theme={theme} /></div>
      <div class="cd-side"><span class="cd-big">{farWords(a.climbLeft ?? 0, imperial)}</span><span class="cd-grade">{(hub.live.grade ?? 0).toFixed(1)}%<small> now</small></span><span>{upWords(a.climbGainLeft ?? 0, imperial)} to go</span></div>
    </div>
  );
}

// ── Lists ──────────────────────────────────────────────────────────────────

/** A route's climbs before the ride: its whole profile with each climb numbered, and the list. */
export function RouteClimbs({ route, climbs, settings }: { route: Route; climbs: Climb[]; settings: Settings }) {
  const imperial = settings.units === 'imperial', col = bandColoursFor(settings.theme);
  if (!route.hasEle) return <div class="card"><div class="cap"><span>Climbs</span></div><p class="mute">This route has no heights, so its climbs are not known.</p></div>;
  const W = 1000, H = 300, n = 160, len = Math.max(1, route.length);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= n; i++) { const v = heightAt(route, (len * i) / n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const span = Math.max(hi - lo, 10), X = (d: number) => (d / len) * W, Y = (v: number) => H - 6 - ((v - lo) / span) * (H - 60);
  const area = (a: number, b: number) => { const k = Math.max(2, Math.ceil(((b - a) / len) * n)); const pts = Array.from({ length: k + 1 }, (_, i) => { const d = a + ((b - a) * i) / k; return `${X(d).toFixed(1)},${Y(heightAt(route, d)).toFixed(1)}`; }); return `M${X(a).toFixed(1)},${H} L${pts.join(' L')} L${X(b).toFixed(1)},${H}Z`; };
  return (
    <div class="card route-climbs">
      <div class="cap"><span>Climbs</span><span>{climbs.length ? `${climbs.length} at the size you chose` : 'none at the size you chose'}</span></div>
      <div class="cl-draw rc-draw">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={area(0, len)} fill={col.down} />
          {climbs.map((c) => climbBands(route, c).map((b) => <path d={area(b.from, b.to)} fill={col.bands[bandOf(b.grade)]} />))}
          <polyline points={Array.from({ length: n + 1 }, (_, i) => `${X((len * i) / n).toFixed(1)},${Y(heightAt(route, (len * i) / n)).toFixed(1)}`).join(' ')} fill="none" class="cl-line" vector-effect="non-scaling-stroke" />
        </svg>
        {climbs.map((c, i) => { const mid = (c.from + c.to) / 2; return <span class="rc-n" style={{ left: `${(X(mid) / W) * 100}%`, top: `${(Y(heightAt(route, c.to)) / H) * 100}%` }}>{i + 1}</span>; })}
      </div>
      {climbs.map((c, i) => (
        <div class="rc-row"><span class="rc-n inline">{i + 1}</span><div><b>{climbWords(c, imperial)}</b><small>at {farWords(c.from, imperial)}{c.steepest >= c.grade + 1.5 ? ` · steepest ${c.steepest.toFixed(1)}%` : ''}</small></div></div>
      ))}
    </div>
  );
}

/** What each climb took, on a ride's own page. */
export function ClimbResults({ list, imperial }: { list: ClimbResult[]; imperial: boolean }) {
  if (!list.length) return null;
  return (
    <div class="card climb-results">
      <div class="cap"><span>Climbs</span><span>{list.length}</span></div>
      {list.map((r, i) => (
        <div class="rc-row"><span class="rc-n inline">{r.n ?? i + 1}</span><div><b>{farWords(r.len, imperial)} at {r.grade.toFixed(1)}% · {upWords(r.gain, imperial)}</b><small>{resultWords(r, imperial)}</small></div></div>
      ))}
    </div>
  );
}
