/**
 * A route to follow: read from a file, measured, and searched for its climbs and turns. Then, during a ride, where the
 * rider is along it and what lies ahead. Everything here is plain arithmetic on the route's own points, so it works
 * with no signal and no map service.
 */
export interface Cue { /** Metres from the start. */ at: number; kind: 'left' | 'right' | 'sharp-left' | 'sharp-right' | 'slight-left' | 'slight-right' | 'u-turn' | 'straight' | 'note'; text?: string; /** The street turned onto, from the map's data, when the file names none (src/engine/turnRoad.ts). */ mapRoad?: string }
export interface Climb { /** Metres from the start to its foot and its top. */ from: number; to: number; /** Metres climbed. */ gain: number; /** Average gradient, per cent. */ grade: number; /** Steepest 100 metres, per cent, and where it begins. */ steepest: number; steepAt?: number }
export interface Route {
  id: string; name: string; added: number;
  /** Latitude, longitude, and height in metres where the file gives it. */
  lat: number[]; lon: number[]; ele: number[];
  /** Metres from the start to each point. */
  dist: number[];
  length: number; ascent: number; hasEle: boolean;
  cues: Cue[]; climbs: Climb[];
  /** Where it came from: a file the rider added or opened here, or the routes place in the Antogo folder (with its file name there). */
  from?: 'file' | 'folder'; folderName?: string;
  /** A small picture of the route over the map, made once when there is a connection (a data URL). */
  thumb?: string; thumbTheme?: 'night' | 'day' | 'black' | 'red';
  /** Which drawing of the map the picture was made with (MAP_STYLE_VERSION); an older picture is made again. */
  thumbStyle?: number;
}

const R = 6371008.8, rad = Math.PI / 180;
export function metres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

const tag = (xml: string, name: string) => new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(xml)?.[1];
const attr = (attrs: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs)?.[1];
const plain = (s: string | undefined) => (s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();

/** A point of a route, or a mark on it. `at` is a mark's own distance along the route where the file gives one. */
export interface Raw { lat: number; lon: number; ele?: number; text?: string; type?: string; at?: number; /** The file's own kind of turn, which no words in `text` override. */ kind?: Cue['kind'] }
function gpxPoints(xml: string, name: string): Raw[] {
  const out: Raw[] = [];
  const re = new RegExp(`<${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${name}>)`, 'gi');
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const lat = Number(attr(m[1], 'lat')), lon = Number(attr(m[1], 'lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const body = m[2] ?? '', ele = Number(tag(body, 'ele'));
    out.push({ lat, lon, ele: body && Number.isFinite(ele) && tag(body, 'ele') != null ? ele : undefined, text: plain(tag(body, 'desc') ?? tag(body, 'cmt') ?? tag(body, 'name')) || undefined, type: plain(tag(body, 'type') ?? tag(body, 'sym')) || undefined });
  }
  return out;
}
function tcxPoints(xml: string, name: string): Raw[] {
  const out: Raw[] = [];
  const re = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'gi');
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const lat = Number(tag(m[1], 'LatitudeDegrees')), lon = Number(tag(m[1], 'LongitudeDegrees'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || tag(m[1], 'LatitudeDegrees') == null) continue;
    const ele = tag(m[1], 'AltitudeMeters');
    out.push({ lat, lon, ele: ele != null && Number.isFinite(Number(ele)) ? Number(ele) : undefined, text: plain(tag(m[1], 'Notes') ?? tag(m[1], 'Name')) || undefined, type: plain(tag(m[1], 'PointType')) || undefined });
  }
  return out;
}

function kindOf(type: string | undefined, text: string | undefined): Cue['kind'] {
  const s = `${type ?? ''} ${text ?? ''}`.toLowerCase();
  if (/u[- ]?turn/.test(s)) return 'u-turn';
  if (/sharp left/.test(s)) return 'sharp-left';
  if (/sharp right/.test(s)) return 'sharp-right';
  if (/(slight|bear|keep) left/.test(s)) return 'slight-left';
  if (/(slight|bear|keep) right/.test(s)) return 'slight-right';
  if (/\bleft\b/.test(s)) return 'left';
  if (/\bright\b/.test(s)) return 'right';
  if (/straight|continue/.test(s)) return 'straight';
  return 'note';
}

/** Read a route from the text of a GPX or TCX file. Throws, in plain words, if there is no route in it. */
export function readRoute(text: string, fileName = 'Route'): Route {
  const tcx = /<TrainingCenterDatabase\b/i.test(text);
  let pts: Raw[], marks: Raw[];
  if (tcx) { pts = tcxPoints(text, 'Trackpoint'); marks = tcxPoints(text, 'CoursePoint'); }
  else {
    const trk = gpxPoints(text, 'trkpt'), rte = gpxPoints(text, 'rtept');
    pts = trk.length >= 2 ? trk : rte;
    // A route's own points carry its turn notes; so do waypoints that say which way to go.
    marks = (trk.length >= 2 ? rte : rte.filter((p) => p.text)).concat(gpxPoints(text, 'wpt').filter((w) => kindOf(w.type, w.text) !== 'note'));
  }
  if (pts.length < 2) throw new Error('There is no route in that file. Antogo Cockpit reads GPX, TCX and FIT routes.');
  const name = plain(tcx ? tag(tag(text, 'Course') ?? '', 'Name') : tag(tag(text, 'trk') ?? tag(text, 'rte') ?? tag(text, 'metadata') ?? '', 'name')) || fileName.replace(/\.(gpx|tcx)$/i, '');
  return build(name, pts, marks);
}

/** Measure a route from its points: distances, smoothed heights, total climbing, turns and climbs. */
export function build(name: string, pts: Raw[], marks: Raw[] = [], id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`): Route {
  const lat: number[] = [], lon: number[] = [], raw: number[] = [], dist: number[] = [];
  let has = 0;
  for (const p of pts) {
    const n = lat.length;
    const d = n ? metres(lat[n - 1], lon[n - 1], p.lat, p.lon) : 0;
    // Points closer than three metres add nothing but size.
    if (n && d < 3) continue;
    lat.push(p.lat); lon.push(p.lon); dist.push(n ? dist[n - 1] + d : 0);
    raw.push(p.ele ?? NaN); if (p.ele != null) has++;
  }
  const hasEle = has > lat.length * 0.8;
  const ele = hasEle ? smooth(fill(raw), dist, 60) : lat.map(() => 0);
  let ascent = 0, low = ele[0];
  // Climbing is counted once a rise passes two metres, so that noise in the heights does not add up to a mountain.
  for (const e of ele) { if (e > low + 2) { ascent += e - low; low = e; } else if (e < low) low = e; }
  const route: Route = { id, name, added: Date.now(), lat, lon, ele, dist, length: dist[dist.length - 1] ?? 0, ascent: hasEle ? ascent : 0, hasEle, cues: [], climbs: [] };
  const given = marks.map((m) => ({ at: m.at != null ? Math.min(route.length, Math.max(0, m.at)) : nearest(route, m.lat, m.lon).along, kind: m.kind ?? kindOf(m.type, m.text), text: m.text })).sort((a, b) => a.at - b.at);
  route.cues = given.filter((c) => c.kind !== 'note').length >= 2 ? given : turns(route);
  route.climbs = hasEle ? findClimbs(route) : [];
  return route;
}

/** Gaps in the heights take the last height known. */
export function fill(e: number[]): number[] {
  const out = e.slice();
  let last = out.find((x) => Number.isFinite(x)) ?? 0;
  for (let i = 0; i < out.length; i++) { if (Number.isFinite(out[i])) last = out[i]; else out[i] = last; }
  return out;
}
/** Each height becomes the average of those within `span` metres either side. */
export function smooth(e: number[], dist: number[], span: number): number[] {
  const out = new Array<number>(e.length);
  let a = 0, b = 0, sum = 0;
  for (let i = 0; i < e.length; i++) {
    while (b < e.length && dist[b] <= dist[i] + span) sum += e[b++];
    while (dist[a] < dist[i] - span) sum -= e[a++];
    out[i] = sum / (b - a);
  }
  return out;
}

/** The height at any distance along the route. */
export function heightAt(r: Pick<Route, 'dist' | 'ele'>, along: number): number {
  const i = indexAt(r, along);
  if (i >= r.dist.length - 1) return r.ele[r.ele.length - 1] ?? 0;
  const span = r.dist[i + 1] - r.dist[i];
  return r.ele[i] + (span > 0 ? ((along - r.dist[i]) / span) * (r.ele[i + 1] - r.ele[i]) : 0);
}
/** The last point at or before a distance along the route. */
export function indexAt(r: Pick<Route, 'dist'>, along: number): number {
  let lo = 0, hi = r.dist.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.dist[mid] <= along) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * Climbs worth naming. The profile is walked in 50-metre steps; a climb begins where the road turns up and ends at its
 * highest point before the road drops away by more than a tenth of what was gained (or 10 metres). It counts if it is at
 * least 300 metres long, averages 3 per cent, and its length times its gradient reaches 1,500.
 */
export function findClimbs(r: Route): Climb[] {
  const step = 50, n = Math.floor(r.length / step);
  if (n < 6) return [];
  const h = Array.from({ length: n + 1 }, (_, i) => heightAt(r, i * step));
  const out: Climb[] = [];
  let i = 0;
  while (i < n) {
    if (h[i + 1] - h[i] < step * 0.015) { i++; continue; }
    let top = i + 1, j = i + 1;
    while (j < n) {
      j++;
      if (h[j] > h[top]) top = j;
      else if (h[top] - h[j] > Math.max(10, (h[top] - h[i]) * 0.1) || (j - top) * step > 600) break;
    }
    const len = (top - i) * step, gain = h[top] - h[i], grade = (gain / len) * 100;
    if (len >= 300 && grade >= 3 && len * grade >= 1500) {
      let steepest = 0;
      for (let k = i; k + 2 <= top; k++) steepest = Math.max(steepest, ((h[k + 2] - h[k]) / (2 * step)) * 100);
      out.push({ from: i * step, to: top * step, gain, grade, steepest: Math.max(steepest, grade) });
    }
    i = Math.max(top, i + 1);
  }
  return out;
}

/** Turns read from the route's own shape, for a file that carries none: where the heading swings by 40 degrees or more within 40 metres. */
export function turns(r: Route): Cue[] {
  const out: Cue[] = [];
  const point = (along: number) => { const i = indexAt(r, along), j = Math.min(i + 1, r.lat.length - 1), f = r.dist[j] > r.dist[i] ? (along - r.dist[i]) / (r.dist[j] - r.dist[i]) : 0; return [r.lat[i] + f * (r.lat[j] - r.lat[i]), r.lon[i] + f * (r.lon[j] - r.lon[i])] as const; };
  let last = -1000;
  for (let i = 1; i < r.lat.length - 1; i++) {
    const at = r.dist[i];
    if (at < 30 || at > r.length - 30 || at - last < 60) continue;
    const a = point(at - 30), b = point(at + 30);
    const turn = ((bearing(r.lat[i], r.lon[i], b[0], b[1]) - bearing(a[0], a[1], r.lat[i], r.lon[i]) + 540) % 360) - 180;
    const size = Math.abs(turn);
    if (size < 40) continue;
    // The sharpest point of the bend within the next 40 metres is where the turn is.
    let best = i, most = size;
    for (let k = i + 1; k < r.lat.length - 1 && r.dist[k] - at < 40; k++) {
      const a2 = point(r.dist[k] - 30), b2 = point(r.dist[k] + 30);
      const t2 = Math.abs(((bearing(r.lat[k], r.lon[k], b2[0], b2[1]) - bearing(a2[0], a2[1], r.lat[k], r.lon[k]) + 540) % 360) - 180);
      if (t2 > most) { most = t2; best = k; }
    }
    const side = turn < 0 ? 'left' : 'right';
    out.push({ at: r.dist[best], kind: most > 150 ? 'u-turn' : most > 110 ? `sharp-${side}` : most < 55 ? `slight-${side}` : side });
    last = r.dist[best];
    while (i < r.lat.length - 1 && r.dist[i] < last + 30) i++;
  }
  return out;
}

export interface Where { /** Metres along the route. */ along: number; /** Metres to one side of it. */ off: number }
/**
 * The place on the route nearest to a position. Given where the rider last was, the stretch just behind and a
 * kilometre ahead is tried first, so that a route which crosses or returns along itself is followed in order.
 */
export function nearest(r: Route, lat: number, lon: number, lastAlong?: number): Where {
  const scan = (from: number, to: number): Where => {
    let best: Where = { along: 0, off: Infinity };
    const kx = Math.cos(lat * rad) * R * rad, ky = R * rad;
    for (let i = Math.max(0, from); i < Math.min(r.lat.length - 1, to); i++) {
      const ax = (r.lon[i] - lon) * kx, ay = (r.lat[i] - lat) * ky, bx = (r.lon[i + 1] - lon) * kx, by = (r.lat[i + 1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const off = Math.hypot(ax + t * dx, ay + t * dy);
      if (off < best.off) best = { along: r.dist[i] + t * (r.dist[i + 1] - r.dist[i]), off };
    }
    return best;
  };
  if (lastAlong != null) {
    const near = scan(indexAt(r, lastAlong - 150), indexAt(r, lastAlong + 1000) + 1);
    if (near.off < 60) return near;
  }
  return scan(0, r.lat.length - 1);
}

export interface Ahead {
  along: number; off: number; offRoute: boolean;
  left: number; ascentLeft: number;
  /** The next turn, and how far it is. */ cue?: Cue; cueIn?: number;
  /** The climb the rider is on, or the next one. */ climb?: Climb; onClimb: boolean; climbIn?: number; climbLeft?: number; climbGainLeft?: number;
  /** Gradient of the next 100 metres, per cent. */ gradeAhead?: number;
}
/** What lies ahead, from where the rider is on the route. */
export function ahead(r: Route, w: Where): Ahead {
  const along = w.along, here = heightAt(r, along);
  let ascentLeft = 0;
  if (r.hasEle) { let low = here; for (let i = indexAt(r, along) + 1; i < r.ele.length; i++) { const e = r.ele[i]; if (e > low + 2) { ascentLeft += e - low; low = e; } else if (e < low) low = e; } }
  const cue = r.cues.find((c) => c.at > along + 5 && c.kind !== 'note');
  const climb = r.climbs.find((c) => c.to > along + 20);
  const onClimb = !!climb && along >= climb.from - 10;
  return {
    along, off: w.off, offRoute: w.off > 50, left: Math.max(0, r.length - along), ascentLeft,
    cue, cueIn: cue ? cue.at - along : undefined,
    climb, onClimb, climbIn: climb && !onClimb ? climb.from - along : undefined,
    climbLeft: climb && onClimb ? climb.to - along : undefined, climbGainLeft: climb && onClimb ? Math.max(0, heightAt(r, climb.to) - here) : undefined,
    gradeAhead: r.hasEle && along + 100 <= r.length ? heightAt(r, along + 100) - here : undefined,
  };
}
