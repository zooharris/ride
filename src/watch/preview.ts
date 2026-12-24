/**
 * The picture of the watch on Cockpit's Watch page (item 6 of 10 Dec, board 19). The picture itself is drawn by the
 * watch app's own views, built into the iPhone app (ios/App/App/RideWatchPicture.swift); this module makes the frame
 * they draw from, with sample numbers, and reads the tap map they draw beside it, so a tap on the picture selects the
 * field under the finger. Pure, apart from reading the tap map's pixels.
 */
import type { Live } from '../engine/recorder';
import type { Settings } from '../settings';
import { watchFrame, type WatchFrame } from './frame';
import { watchFieldValues, watchFieldList, WATCH_KINDS, type WatchPage, type WatchPageKind } from './pages';
import { watchLookFor } from './look';
import { field } from '../engine/fields';
import { EXAMPLE, onlyKnownReadings, type RiderNumbers } from '../engine/unknown';

/** Sample readings for the picture, following the rider's own FTP and maximum heart rate so the zone shown is theirs; an example ride's while those are not known. */
export function sampleWatchLive(n: RiderNumbers): Live {
  const ftp = n.ftp || EXAMPLE.ftp, maxHr = n.maxHr || EXAMPLE.maxHr;
  return onlyKnownReadings({
    state: 'recording', moving: true, power: ftp * 0.93, p3: ftp * 0.94, p5: ftp * 0.94, p10: ftp * 0.92, p30: ftp * 0.9, pAvg: ftp * 0.78, pMax: ftp * 2.4, np: ftp * 0.86,
    ep: ftp * 0.81, eIntensity: 0.81, eLoad: 82, lapEp: ftp * 0.88, lapEIntensity: 0.88, lapELoad: 11, lastLapEp: ftp * 0.83, lapIntensity: 0.92, lapLoad: 12, lastLapNp: ftp * 0.87,
    intensity: 0.86, pctFtp: 94, pZone: 4, wkg: 3.3, kj: 946, load: 96, lapP: ftp * 0.9, lapNp: ftp * 0.92, lapPMax: ftp * 1.9, lastLapP: ftp * 0.84, balance: 49,
    hr: maxHr * 0.84, hrAvg: maxHr * 0.78, hrMax: maxHr * 0.95, hrPct: 84, hrZone: 4, lapHr: maxHr * 0.83, spd: 8.22, spdAvg: 8.1, spdMax: 17.2, lapSpd: 8.4,
    cad: 88, cadAvg: 87, cadMax: 118, lapCad: 90, dist: 37980, lapDist: 4020, movSecs: 4360, elapsed: 4710, lapSecs: 492, lapN: 4,
    alt: 138, asc: 378, desc: 351, grade: 2.4, vam: 520, heading: 0, kcal: 946, gpsAcc: 5, rtLeft: 21400, rtEta: 11 * 60 + 42,
  } as Live, n);
}

/** The pages in the order the crown turns through them, with the one being edited shown even while it is hidden. */
export function previewPages(pages: WatchPage[], selectedId: string): WatchPage[] {
  return pages.filter((p) => p.kind !== 'music' && (!p.hidden || p.id === selectedId));
}

/** A small made-up place for the map page: a route ahead with a turn, the road ridden, and the streets round about. */
const AT: [number, number] = [45, 7];
const m2 = (north: number, east: number): number[] => [AT[0] + north / 110_540, AT[1] + east / (111_320 * Math.cos((AT[0] * Math.PI) / 180))];
export const SAMPLE_MAP = {
  route: [m2(-900, 0), m2(0, 0), m2(320, 0), m2(320, 260), m2(700, 260)],
  trail: [m2(-900, 0), m2(-450, 0), m2(0, 0)],
  roads: [
    [m2(-900, -260), m2(900, -260)], [m2(-900, 260), m2(900, 260)], [m2(-200, -800), m2(-200, 800)], [m2(320, -800), m2(320, 800)], [m2(650, -800), m2(650, 800)],
  ],
  /** Each road's kind (src/watch/roads.ts): a main road, connecting roads and residential streets. */
  kinds: [1, 2, 2, 0, 2],
};

export interface PreviewInput { pages: WatchPage[]; selectedId: string; settings: Settings; now?: number }

/** The frame the watch's own views draw the picture from: a ride on, sample numbers, the watch's look. */
export function previewFrame(i: PreviewInput): WatchFrame {
  const s = i.settings;
  const shown = previewPages(i.pages, i.selectedId);
  const live = sampleWatchLive(s);
  const lk = watchLookFor(s.watchLook, s.theme);
  const kind = shown.find((p) => p.id === i.selectedId)?.kind;
  const f = watchFrame({
    now: i.now ?? 0, seq: 0, live, practice: false, imperial: s.units === 'imperial', offRoute: false, vehicles: [],
    pages: shown.map((p) => ({ id: p.id, kind: p.kind, f: p.fields })),
    values: watchFieldValues([...shown, { id: '-', kind: 'two', fields: ['hr', 'spd'] }], live, s),
    fieldList: watchFieldList(),
    look: { m: lk.map, red: lk.red },
  });
  if (kind === 'workout') {
    f.wk = { i: 2, n: 4, dur: 720, name: 'Sweet spot 3 × 12', step: 'Sweet spot', low: Math.round(s.ftp * 0.88), high: Math.round(s.ftp * 0.94), unit: 'W', left: 437, totalLeft: 2140, standing: 'on', next: 'Recovery · 4:00', held: false, done: false };
  }
  if (kind === 'turn' || kind === 'map') {
    f.tn = { id: 1, kind: 'right', inM: 320, road: 'Main Street', words: 'Right onto Main Street', near: true };
    f.pos = [AT[0], AT[1], 0];
    f.rid = 'sample';
  }
  return f;
}

/** Where each field place sits, for the card under the picture ("Top left field"). */
export function placeName(kind: WatchPageKind, place: number): string {
  const names: Partial<Record<WatchPageKind, string[]>> = {
    key: ['Large field', 'Left field', 'Right field'],
    four: ['Top left field', 'Top right field', 'Bottom left field', 'Bottom right field'],
    two: ['Top field', 'Bottom field'],
    one: ['The field'],
  };
  return names[kind]?.[place] ?? `Field ${place + 1}`;
}

/** The card's words for a place: "Top left field · Power, 3 s". */
export function placeCard(p: WatchPage, place: number): { where: string; what: string } | undefined {
  if (place < 0 || place >= WATCH_KINDS[p.kind].fields) return undefined;
  return { where: placeName(p.kind, place), what: field(p.fields[place]).label };
}

/** The tap map's flat colors, one per field place, as the watch's views paint them (Holdable.hitColor). */
export const HIT_COLORS: Array<[number, number, number]> = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 0, 255]];

/** Which field place a tap map pixel belongs to, or undefined between fields. */
export function placeOfPixel(r: number, g: number, b: number): number | undefined {
  const near = (a: number, x: number) => Math.abs(a - x) < 40;
  const i = HIT_COLORS.findIndex(([R, G, B]) => near(r, R) && near(g, G) && near(b, B));
  return i < 0 ? undefined : i;
}
