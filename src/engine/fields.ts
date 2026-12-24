/**
 * The catalogue of data fields: what each shows, in which units, and which looks suit it. A page's blocks name a field
 * by its id. Adding a field is one line here; nothing else needs to know.
 */
import type { Live } from './recorder';
import type { Settings } from '../settings';
import { scaleTop } from './scales';

export type Look = 'number' | 'fill' | 'ring' | 'dial' | 'zonedial' | 'speedo' | 'tape' | 'zonebar' | 'bars' | 'trend' | 'bar' | 'compass' | 'clock' | 'tilt' | 'windpic' | 'climbpic';
export const LOOK_NAMES: Record<Look, string> = { number: 'Number', fill: 'Color fill', ring: 'Ring', dial: 'Dial', zonedial: 'Zone dial', speedo: 'Speedometer', compass: 'Compass', clock: 'Analog clock', tilt: 'Tilt gauge', tape: 'Sliding tape', zonebar: 'Zone bar', bars: 'Bars · last 5 min', trend: 'Trend line', bar: 'Bar', windpic: 'Wind arrow', climbpic: 'Climb profile' };
export const LOOK_HINTS: Record<Look, string> = {
  number: 'Plain and largest', fill: 'The whole tile is the zone', ring: 'A full ring of zones, glowing where you are', dial: 'Zones round an arc', zonedial: 'Which zone you are in, on a dial', speedo: 'A needle round a numbered rim', compass: 'A rose that turns with you', clock: 'A clock face', tilt: 'The road tipping as it steepens', tape: 'A ruler sliding behind a fixed pointer',
  windpic: 'The wind blowing at you, as you ride', climbpic: 'The climb colored by steepness, with you on it', zonebar: 'A marker along the zones', bars: 'Five minutes as bars in zone colors', trend: 'The last five minutes', bar: 'Now against your average',
};

export type Family = 'Power' | 'Heart rate' | 'Speed' | 'Cadence' | 'Distance and time' | 'Climbing' | 'Laps' | 'Workout' | 'Route' | 'Weather' | 'Radar' | 'Other';
export const FAMILIES: Family[] = ['Power', 'Heart rate', 'Speed', 'Cadence', 'Distance and time', 'Climbing', 'Laps', 'Workout', 'Route', 'Weather', 'Radar', 'Other'];

export interface FieldDef {
  id: string; label: string; family: Family;
  /** Other groups the chooser also lists it under: a lap average belongs with its measure as well as with the laps. */
  also?: Family[];
  /** What it is called inside its group in the chooser, where the group's name need not be repeated. */
  short?: string;
  unit: (s: Settings) => string;
  /** The value in the units the rider reads it in. */
  value: (l: Live, s: Settings) => number | undefined;
  text: (v: number, s: Settings) => string;
  /** Which zones colour it, if any. */
  zone?: 'power' | 'hr';
  /** The watts or beats the zone is judged from, when the value itself is in other units (a percentage, say). */
  zoneOf?: (l: Live) => number | undefined;
  /** Range for a dial or bar, and the average a bar marks. */
  range?: (s: Settings, now?: number) => [number, number];
  average?: (l: Live, s: Settings) => number | undefined;
  /** Which of the recorder's recent series draws its trend, and how to bring it to display units. */
  trend?: { of: 'pw' | 'hr' | 'spd' | 'cad' | 'alt'; scale: (s: Settings) => number };
  looks: Look[];
}

const MPS_MPH = 2.236936, MPS_KMH = 3.6, M_FT = 3.28084;
const speedK = (s: Settings) => (s.units === 'imperial' ? MPS_MPH : MPS_KMH);
const distK = (s: Settings) => (s.units === 'imperial' ? 1 / 1609.344 : 1 / 1000);
const altK = (s: Settings) => (s.units === 'imperial' ? M_FT : 1);
const mul = (v: number | undefined, k: number) => (v == null ? undefined : v * k);

const int = (v: number) => Math.round(v).toLocaleString('en-US');
const dp1 = (v: number) => v.toFixed(1);
const dp2 = (v: number) => v.toFixed(2);
export function clockText(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}
const none = () => '';
const distU = (s: Settings) => (s.units === 'imperial' ? 'mi' : 'km'), altU = (s: Settings) => (s.units === 'imperial' ? 'ft' : 'm');
const far = (v: number) => (v >= 100 ? int(v) : v >= 10 ? dp1(v) : dp2(v));
const W = () => 'W', BPM = () => 'bpm', RPM = () => 'rpm';

const power = (id: string, label: string, get: (l: Live) => number | undefined, looks: Look[] = ['number', 'fill', 'ring', 'dial', 'zonedial', 'speedo', 'tape', 'zonebar', 'bar'], withTrend = false): FieldDef => ({
  id, label, family: 'Power', unit: W, value: get, text: int, zone: 'power', looks: withTrend ? [...looks, 'bars', 'trend'] : looks,
  range: (s, now) => [0, scaleTop('pw', { rides: s.scaleRides, ftp: s.ftp, maxHr: s.maxHr, now })], average: (l) => l.pAvg, trend: withTrend ? { of: 'pw', scale: () => 1 } : undefined,
});

const heart = (id: string, label: string, get: (l: Live) => number | undefined, withTrend = false): FieldDef => ({
  id, label, family: 'Heart rate', unit: BPM, value: get, text: int, zone: 'hr', looks: withTrend ? ['number', 'fill', 'ring', 'dial', 'zonedial', 'speedo', 'tape', 'zonebar', 'bars', 'trend'] : ['number', 'fill', 'ring', 'dial', 'zonedial', 'tape', 'zonebar'],
  range: (s, now) => [0, scaleTop('hr', { rides: s.scaleRides, ftp: s.ftp, maxHr: s.maxHr, now })], trend: withTrend ? { of: 'hr', scale: () => 1 } : undefined,
});
const speed = (id: string, label: string, get: (l: Live) => number | undefined, live = false): FieldDef => ({
  id, label, family: id.startsWith('lap') ? 'Laps' : 'Speed', unit: (s) => (s.units === 'imperial' ? 'mph' : 'km/h'), value: (l, s) => mul(get(l), speedK(s)), text: dp1,
  looks: live ? ['number', 'fill', 'ring', 'dial', 'speedo', 'tape', 'bar', 'bars', 'trend'] : ['number'], range: (s, now) => [0, scaleTop('spd', { rides: s.scaleRides, ftp: s.ftp, maxHr: s.maxHr, now, toShown: (v) => v * speedK(s) })],
  average: (l, s) => mul(l.spdAvg, speedK(s)), trend: live ? { of: 'spd', scale: speedK } : undefined,
});
const cadence = (id: string, label: string, get: (l: Live) => number | undefined, live = false): FieldDef => ({
  id, label, family: id.startsWith('lap') ? 'Laps' : 'Cadence', unit: RPM, value: get, text: int,
  looks: live ? ['number', 'ring', 'dial', 'speedo', 'tape', 'bar', 'bars', 'trend'] : ['number'], range: (s, now) => [0, scaleTop('cad', { rides: s.scaleRides, ftp: s.ftp, maxHr: s.maxHr, now })], average: (l) => l.cadAvg, trend: live ? { of: 'cad', scale: () => 1 } : undefined,
});
const plain = (id: string, label: string, family: Family, unit: (s: Settings) => string, value: FieldDef['value'], text: FieldDef['text'] = int): FieldDef =>
  ({ id, label, family, unit, value, text, looks: ['number'] });

export const FIELDS: FieldDef[] = [
  power('power', 'Power', (l) => l.power, undefined, true),
  power('p3', 'Power · 3 s', (l) => l.p3, undefined, true),
  power('p5', 'Power · 5 s', (l) => l.p5),
  power('p10', 'Power · 10 s', (l) => l.p10),
  power('p30', 'Power · 30 s', (l) => l.p30),
  power('pAvg', 'Average power', (l) => l.pAvg, ['number', 'fill', 'zonebar']),
  power('pMax', 'Maximum power', (l) => l.pMax, ['number']),
  power('np', 'Weighted power', (l) => l.np, ['number', 'fill', 'zonebar']),
  { ...plain('if', 'Intensity', 'Power', none, (l) => l.intensity, dp2), zone: 'power', zoneOf: (l) => l.np, looks: ['number', 'fill'] },
  // Antogo's metrics. The conventional ones above and in Laps keep their ids for good: riders' saved pages name them.
  power('ep', 'Effective Power', (l) => l.ep, ['number', 'fill', 'zonebar']),
  { ...plain('ei', 'Effective Intensity', 'Power', none, (l) => l.eIntensity, dp2), zone: 'power', zoneOf: (l) => l.ep, looks: ['number', 'fill'] },
  plain('el', 'Effective Load', 'Power', none, (l) => l.eLoad),
  { ...plain('pctFtp', '% of FTP', 'Power', () => '%', (l) => l.pctFtp), zone: 'power', zoneOf: (l) => l.p3, looks: ['number', 'fill'] },
  { ...plain('pZone', 'Power zone', 'Power', none, (l) => l.pZone), zone: 'power', zoneOf: (l) => l.p3, looks: ['number', 'fill', 'zonedial'] },
  plain('wkg', 'Watts per kilo', 'Power', () => 'W/kg', (l) => l.wkg, dp2),
  plain('kj', 'Work', 'Power', () => 'kJ', (l) => l.kj),
  plain('load', 'Training load', 'Power', none, (l) => l.load),
  plain('balance', 'Left / right', 'Power', () => '% left', (l) => l.balance),

  heart('hr', 'Heart rate', (l) => l.hr, true),
  heart('hrAvg', 'Average heart rate', (l) => l.hrAvg),
  { ...heart('hrMax', 'Maximum heart rate', (l) => l.hrMax), looks: ['number'] },
  { ...plain('hrPct', '% of max heart rate', 'Heart rate', () => '%', (l) => l.hrPct), zone: 'hr', zoneOf: (l) => l.hr, looks: ['number', 'fill'] },
  { ...plain('hrZone', 'Heart rate zone', 'Heart rate', none, (l) => l.hrZone), zone: 'hr', zoneOf: (l) => l.hr, looks: ['number', 'fill', 'zonedial'] },

  speed('spd', 'Speed', (l) => l.spd, true),
  speed('spdAvg', 'Average speed', (l) => l.spdAvg),
  speed('spdMax', 'Maximum speed', (l) => l.spdMax),

  cadence('cad', 'Cadence', (l) => l.cad, true),
  cadence('cadAvg', 'Average cadence', (l) => l.cadAvg),
  cadence('cadMax', 'Maximum cadence', (l) => l.cadMax),

  plain('dist', 'Distance', 'Distance and time', (s) => (s.units === 'imperial' ? 'mi' : 'km'), (l, s) => l.dist * distK(s), (v) => (v >= 100 ? dp1(v) : dp2(v))),
  plain('movTime', 'Ride time', 'Distance and time', none, (l) => l.movSecs, clockText),
  plain('elapsed', 'Elapsed time', 'Distance and time', none, (l) => l.elapsed, clockText),
  { ...plain('clock', 'Time of day', 'Distance and time', none, () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }, (v) => `${Math.floor(v / 60) % 12 || 12}:${String(Math.round(v) % 60).padStart(2, '0')}`), looks: ['number', 'clock'] },

  { ...plain('alt', 'Height', 'Climbing', (s) => (s.units === 'imperial' ? 'ft' : 'm'), (l, s) => mul(l.alt, altK(s))), looks: ['number', 'trend'], trend: { of: 'alt', scale: altK } },
  plain('asc', 'Climbed', 'Climbing', (s) => (s.units === 'imperial' ? 'ft' : 'm'), (l, s) => l.asc * altK(s)),
  plain('desc', 'Descended', 'Climbing', (s) => (s.units === 'imperial' ? 'ft' : 'm'), (l, s) => l.desc * altK(s)),
  { ...plain('grade', 'Gradient', 'Climbing', () => '%', (l) => l.grade, dp1), looks: ['number', 'tilt'] },
  plain('vam', 'Climbing rate', 'Climbing', (s) => (s.units === 'imperial' ? 'ft/h' : 'm/h'), (l, s) => mul(l.vam, altK(s))),

  plain('lapN', 'Lap', 'Laps', none, (l) => l.lapN),
  plain('lapTime', 'Lap time', 'Laps', none, (l) => l.lapSecs, clockText),
  plain('lapDist', 'Lap distance', 'Laps', (s) => (s.units === 'imperial' ? 'mi' : 'km'), (l, s) => l.lapDist * distK(s), dp2),
  { ...power('lapP', 'Lap power', (l) => l.lapP, ['number', 'fill', 'zonebar']), family: 'Laps', also: ['Power'], short: 'Lap average' },
  { ...power('lapNp', 'Lap weighted power', (l) => l.lapNp, ['number', 'fill']), family: 'Laps', also: ['Power'] },
  { ...power('lastLapNp', 'Last lap weighted power', (l) => l.lastLapNp, ['number', 'fill']), family: 'Laps', also: ['Power'] },
  { ...plain('lapIf', 'Lap intensity', 'Laps', none, (l) => l.lapIntensity, dp2), also: ['Power'], zone: 'power', zoneOf: (l) => l.lapNp, looks: ['number', 'fill'] },
  { ...plain('lapLoad', 'Lap training load', 'Laps', none, (l) => l.lapLoad), also: ['Power'] },
  { ...power('lapEp', 'Lap Effective Power', (l) => l.lapEp, ['number', 'fill']), family: 'Laps', also: ['Power'] },
  { ...power('lastLapEp', 'Last lap Effective Power', (l) => l.lastLapEp, ['number', 'fill']), family: 'Laps', also: ['Power'] },
  { ...plain('lapEi', 'Lap Effective Intensity', 'Laps', none, (l) => l.lapEIntensity, dp2), also: ['Power'], zone: 'power', zoneOf: (l) => l.lapEp, looks: ['number', 'fill'] },
  { ...plain('lapEl', 'Lap Effective Load', 'Laps', none, (l) => l.lapELoad), also: ['Power'] },
  { ...power('lapPMax', 'Lap maximum power', (l) => l.lapPMax, ['number']), family: 'Laps' },
  { ...power('lastLapP', 'Last lap power', (l) => l.lastLapP, ['number', 'fill']), family: 'Laps', also: ['Power'], short: 'Last lap average' },
  { ...heart('lapHr', 'Lap heart rate', (l) => l.lapHr), family: 'Laps', also: ['Heart rate'], short: 'Lap average', looks: ['number', 'fill'] },
  { ...heart('lastLapHr', 'Last lap heart rate', (l) => l.lastLapHr), family: 'Laps', also: ['Heart rate'], short: 'Last lap average', looks: ['number', 'fill'] },
  { ...speed('lapSpd', 'Lap speed', (l) => l.lapSpd), also: ['Speed'], short: 'Lap average' },
  { ...speed('lastLapSpd', 'Last lap speed', (l) => l.lastLapSpd), family: 'Laps', also: ['Speed'], short: 'Last lap average' },
  { ...cadence('lapCad', 'Lap cadence', (l) => l.lapCad), also: ['Cadence'], short: 'Lap average' },
  { ...cadence('lastLapCad', 'Last lap cadence', (l) => l.lastLapCad), family: 'Laps', also: ['Cadence'], short: 'Last lap average' },

  // From the workout being followed. Empty when riding free.
  { ...plain('wkAvg', 'Step average', 'Workout', (s) => (void s, ''), (l) => l.wkAvg), short: 'Average of this step' },
  { ...plain('wkLeft', 'Time left in the step', 'Workout', none, (l) => l.wkLeft, clockText), short: 'Step: time left' },
  { ...plain('wkTotalLeft', 'Time left in the workout', 'Workout', none, (l) => l.wkTotalLeft, clockText), short: 'Workout: time left' },

  // From the route being followed. Empty when riding free.
  { ...plain('rtLeft', 'Distance left on the route', 'Route', distU, (l, s) => mul(l.rtLeft, distK(s)), far), short: 'Route: distance left' },
  { ...plain('rtNext', 'Next turn: its arrow, how far, and the road', 'Route', distU, (l, s) => mul(l.rtTurnIn, distK(s)), far), short: 'Next turn' },
  { ...plain('rtEta', 'Arrival at the end of the route', 'Route', none, (l) => l.rtEta, (v) => `${Math.floor(v / 60) % 24 % 12 || 12}:${String(Math.floor(v) % 60).padStart(2, '0')}`), short: 'Arrival' },
  { ...plain('rtTimeLeft', 'Time left on the route', 'Route', none, (l) => l.rtTimeLeft, clockText), short: 'Route: time left' },
  { ...plain('rtAscLeft', 'Climbing left on the route', 'Route', altU, (l, s) => mul(l.rtAscLeft, altK(s))), short: 'Route: climbing left' },
  { ...plain('rtTurnIn', 'Distance to the next turn', 'Route', distU, (l, s) => mul(l.rtTurnIn, distK(s)), far), short: 'Next turn in' },
  { ...plain('rtGrade', 'Gradient of the next 100 m', 'Route', () => '%', (l) => l.rtGrade, dp1), short: 'Gradient ahead' },
  { ...plain('clIn', 'Distance to the next climb', 'Route', distU, (l, s) => mul(l.clIn, distK(s)), far), short: 'Next climb in' },
  { ...plain('clLeft', 'This climb: distance left', 'Route', distU, (l, s) => mul(l.clLeft, distK(s)), far), short: 'Climb: distance left' },
  { ...plain('clGainLeft', 'This climb: climbing left', 'Route', altU, (l, s) => mul(l.clGainLeft, altK(s))), short: 'Climb: climbing left' },
  // The climb itself (5 Dec): drawn colored by steepness, with or without a route.
  { ...plain('climb', 'Climb', 'Climbing', none, () => 0), also: ['Route'], short: 'Climb profile', looks: ['climbpic'] },
  { ...plain('clClimbed', 'This climb: climbed so far', 'Climbing', altU, (l, s) => mul(l.clClimbed, altK(s))), short: 'Climb: climbed' },
  { ...plain('clSecs', 'This climb: time on it', 'Climbing', none, (l) => l.clSecs, clockText), short: 'Climb: time on it' },
  { ...plain('clAvg', 'This climb: average gradient so far', 'Climbing', () => '%', (l) => l.clAvg, dp1), short: 'Climb: average' },

  // From the kept forecast (4 Dec, night). The wind is the area forecast, updated hourly: it does not know about shelter.
  { ...plain('wind', 'Wind', 'Weather', (s) => (s.units === 'imperial' ? 'mph' : 'km/h'), (l, s) => mul(l.wxWindMs, speedK(s))), short: 'Wind', looks: ['windpic', 'number'] },
  { ...plain('wxAhead', 'Weather ahead', 'Weather', none, () => 0), short: 'Weather ahead' },
  { ...plain('wxHead', 'Headwind', 'Weather', (s) => (s.units === 'imperial' ? 'mph' : 'km/h'), (l, s) => mul(l.wxHeadMs, speedK(s))), short: 'Headwind' },
  { ...plain('wxTemp', 'Temperature', 'Weather', (s) => (s.units === 'imperial' ? '°F' : '°C'), (l, s) => (l.wxTempC == null ? undefined : s.units === 'imperial' ? l.wxTempC * 1.8 + 32 : l.wxTempC), (v) => `${Math.round(v)}°`), short: 'Temperature' },
  { ...plain('wxFeels', 'Feels like', 'Weather', (s) => (s.units === 'imperial' ? '°F' : '°C'), (l, s) => (l.wxFeelsC == null ? undefined : s.units === 'imperial' ? l.wxFeelsC * 1.8 + 32 : l.wxFeelsC), (v) => `${Math.round(v)}°`), short: 'Feels like' },
  { ...plain('wxRain', 'Chance of rain', 'Weather', () => '%', (l) => mul(l.wxRain, 100)), short: 'Chance of rain', looks: ['number', 'bar'], range: () => [0, 100] },
  { ...plain('wxGust', 'Gusts', 'Weather', (s) => (s.units === 'imperial' ? 'mph' : 'km/h'), (l, s) => mul(l.wxGustMs, speedK(s))), short: 'Gusts' },

  // From a rear radar. Empty when none is connected.
  { ...plain('rdEta', 'Seconds to the nearest vehicle', 'Radar', () => 's', (l) => l.rdEta), short: 'Seconds until it reaches you' },
  { ...plain('rdCount', 'Vehicles behind', 'Radar', none, (l) => l.rdCount), short: 'Vehicles behind' },
  { ...plain('rdDist', 'Distance to the nearest vehicle', 'Radar', (s) => (s.units === 'imperial' ? 'yd' : 'm'), (l, s) => mul(l.rdDist, s.units === 'imperial' ? 1.0936 : 1)), short: 'Distance to the nearest' },
  { ...plain('rdClosing', 'Closing speed', 'Radar', (s) => (s.units === 'imperial' ? 'mph' : 'km/h'), (l, s) => mul(l.rdClosing != null ? Math.max(0, l.rdClosing) : undefined, speedK(s))), short: 'How fast it is gaining' },

  plain('kcal', 'Calories', 'Other', () => 'kcal', (l) => l.kcal),
  { ...plain('heading', 'Heading', 'Other', none, (l) => l.heading, (v) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(v / 45) % 8]), looks: ['number', 'compass'] },
];

/** A place in a page that has not been given a field yet. It is not offered in the chooser. */
export const EMPTY: FieldDef = { id: 'none', label: 'Choose a field', family: 'Other', unit: none, value: () => undefined, text: () => '', looks: ['number'] };

/** The smallest place each look can be drawn in: S a third of the width, M half, L the full width. */
const LOOK_NEEDS: Record<Look, number> = { windpic: 0, climbpic: 1, number: 0, fill: 0, zonebar: 0, bar: 0, ring: 1, dial: 1, zonedial: 1, speedo: 1, compass: 1, clock: 1, tilt: 1, trend: 1, bars: 1, tape: 2 };
const SIZE_RANK: Record<string, number> = { S: 0, M: 1, L: 2, XL: 3, FULL: 3 };
/** The looks a field can take in a place of this size. */
export const looksFor = (f: FieldDef, size: string): Look[] => f.looks.filter((k) => LOOK_NEEDS[k] <= (SIZE_RANK[size] ?? 0));
/** The looks that are drawn as an instrument, and so have a finish (flat, glow or depth). */
export const HAS_FINISH: Look[] = ['ring', 'dial', 'zonedial', 'speedo', 'compass', 'clock', 'tilt', 'tape'];

const byId = new Map([...FIELDS, EMPTY].map((f) => [f.id, f]));
export const field = (id: string | undefined): FieldDef => byId.get(id ?? '') ?? FIELDS[0];

/** The fields the chooser lists under a group: its own, then those of other groups that also belong with it. */
export const fieldsIn = (fam: Family): FieldDef[] => [...FIELDS.filter((f) => f.family === fam), ...FIELDS.filter((f) => f.family !== fam && f.also?.includes(fam))];
