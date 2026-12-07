/**
 * A route from a FIT file (7 Dec): what Garmin calls a course (file type 6), as made by Garmin Connect, Ride with GPS,
 * Komoot and others. The path and heights come from its record messages; the turns, with their names, from its course
 * points. Read with the same general FIT reader as rides and workouts.
 */
import { build, type Raw } from '../engine/route';
import type { Cue, Route } from '../engine/route';
import { num, readFit, str, type FitMessage } from './fitRead';

const SEMI = 180 / 2 ** 31;
/** FIT's course point types, in the words the route reader understands. */
const TURN: Record<number, string> = {
  6: 'left', 7: 'right', 8: 'straight', 16: 'slight left', 17: 'slight right', 19: 'slight left', 20: 'sharp left', 21: 'slight right', 22: 'sharp right', 23: 'u-turn',
};
/** Whether a name may have been cut short: it fills (or all but fills) the room the file gave it, or ends in a broken
 *  letter. Measured in bytes, as the file measures it, so letters such as é or ß count as two. */
const maybeCut = (name: string, room: number | undefined) => name.includes('\uFFFD') || new TextEncoder().encode(name).length >= (room ?? 16) - 1;

const KIND: Record<string, Cue['kind']> = { left: 'left', right: 'right', straight: 'straight', 'slight left': 'slight-left', 'slight right': 'slight-right', 'sharp left': 'sharp-left', 'sharp right': 'sharp-right', 'u-turn': 'u-turn' };
const kindOfWord = (w: string): Cue['kind'] => KIND[w] ?? 'note';
const height = (m: FitMessage): number | undefined => { const e = num(m, 78) ?? num(m, 2); return e == null ? undefined : e / 5 - 500; };

/** Whether these FIT messages are a route (a course). */
export const isFitRoute = (msgs: FitMessage[]) => { const id = msgs.find((m) => m.global === 0); return !!id && num(id, 0) === 6; };

/** Read a route from a FIT course. Throws, in plain words, if there is no route in it. */
export function readFitRoute(bytes: Uint8Array, fileName = 'Route', msgs = readFit(bytes)): Route {
  const pts: Array<Raw & { d?: number }> = [];
  for (const m of msgs) {
    if (m.global !== 20) continue;
    const la = num(m, 0), lo = num(m, 1);
    if (la == null || lo == null) continue;
    const d = num(m, 5);
    pts.push({ lat: la * SEMI, lon: lo * SEMI, ele: height(m), d: d == null ? undefined : d / 100 });
  }
  if (pts.length < 2) throw new Error('There is no route in that file. Antogo Cockpit reads GPX, TCX and FIT routes.');
  const fileLength = pts[pts.length - 1].d;

  const marks: Raw[] = [];
  for (const m of msgs) {
    if (m.global !== 32) continue;
    const type = num(m, 5), word = type != null ? TURN[type] : undefined;
    const raw = str(m, 6), name = raw?.trim();
    const la = num(m, 2), lo = num(m, 3), d = num(m, 4);
    // The route reader takes a road's name only from an instruction such as "Turn right onto Market St". A turn's own
    // name is often just the road ("Market St"); a name that may have been cut short is never used, so a road is never
    // named wrong.
    const whole = name && raw && !maybeCut(raw, m.sizes?.[6]) ? name : undefined;
    const road = word && whole && !/^(left|right|straight|u-?turn|slight|sharp|bear|keep|continue|turn)\b/i.test(whole) && !/\b(onto|on)\b/i.test(whole) ? whole : undefined;
    const text = road && word ? `${word[0].toUpperCase()}${word.slice(1)} onto ${road}` : (whole ?? word);
    const at = d != null ? d / 100 : undefined;
    const p = la != null && lo != null ? { lat: la * SEMI, lon: lo * SEMI } : undefined;
    if (!p && at == null) continue;
    // Placed by its distance along the route where the file gives one (scaled below), which stays right on a route
    // that passes the same place twice; else by its position.
    // The turn's kind comes from the file's own type, never from words in a road's name ("Left Fork Rd").
    const kind = word ? kindOfWord(word) : undefined;
    marks.push(at != null ? { lat: p?.lat ?? 0, lon: p?.lon ?? 0, type: word, text, at, kind } : { ...p!, type: word, text, kind });
  }
  const course = msgs.find((m) => m.global === 31);
  const name = str(course ?? { global: 31, fields: {} }, 5)?.trim() || fileName.replace(/\.fit$/i, '');
  const route = build(name, pts, []);
  // Marks placed by distance: the file's distances scaled to the route's length as measured here.
  const scale = fileLength && fileLength > 0 ? route.length / fileLength : 1;
  const ready = marks.map((m) => (m.at != null ? { ...m, at: m.at * scale } : m));
  return ready.length ? build(name, pts, ready, route.id) : route;
}
