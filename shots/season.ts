import type { Page } from '@playwright/test';
import type { MadeUpHistory } from '../journeys/standin';

/**
 * A made-up season for Help's pictures (22 Dec 2026): a year of training for Pat Example with the shape a real one has.
 * Three building weeks and an easier one, varied sessions, a fitness that climbs, mornings that vary a little. Every
 * ride is made second by second, and its totals are worked out from those seconds, so the pictures agree with
 * themselves. Nothing here is taken from any real rider. It is the same every time it is made: no chance in it.
 */

/** The day the pictures are taken on. Fixed, so that a retake shows the same month, half of it done and half planned. */
export const PICTURE_DAY = '2026-12-17';
/** The time on the app's clock as the pictures begin. */
export const PICTURE_TIME = `${PICTURE_DAY}T07:30:00`;

const DAYS = 365;
const LTHR = 166, REST = 48, MAX = 186;
const FTP_NOW = 255;
const POWER_TOPS = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5, 99], HR_TOPS = [134, 149, 156, 166, 170, 175, 999];

type Part = [minutes: number, share: number];
const reps = (n: number, ...p: Part[]): Part[] => Array.from({ length: n }, () => p).flat();
interface Kind { name: string; parts: Part[] }
const HARD: Kind[] = [
  { name: 'Sweet spot 3 x 15', parts: [[12, 0.6], ...reps(3, [15, 0.91], [4, 0.52]), [8, 0.5]] },
  { name: 'Over-unders 3 x 9', parts: [[14, 0.6], ...reps(3, ...reps(3, [2, 0.94], [1, 1.09]), [5, 0.5]), [10, 0.52]] },
  { name: 'VO2max 5 x 4', parts: [[15, 0.62], ...reps(5, [4, 1.14], [4, 0.48]), [10, 0.52]] },
  { name: 'Threshold 3 x 10', parts: [[14, 0.6], ...reps(3, [10, 1.0], [5, 0.5]), [10, 0.52]] },
  { name: 'VO2max 30/15s', parts: [[15, 0.62], ...reps(3, ...reps(10, [0.5, 1.24], [0.25, 0.5]), [6, 0.5]), [10, 0.52]] },
  { name: 'Threshold pyramid', parts: [[14, 0.6], [4, 1.03], [3, 0.5], [6, 1.0], [3, 0.5], [8, 0.97], [3, 0.5], [6, 1.0], [3, 0.5], [4, 1.03], [10, 0.5]] },
];
const STEADY: Kind[] = [
  { name: 'Tempo blocks', parts: [[12, 0.6], ...reps(3, [12, 0.83], [5, 0.62]), [8, 0.55]] },
  { name: 'Endurance with sprints', parts: [[15, 0.6], ...reps(5, [9.7, 0.7], [0.3, 1.9]), [10, 0.58]] },
  { name: 'Endurance', parts: [[10, 0.58], [20, 0.68], [20, 0.72], [15, 0.67], [10, 0.56]] },
];
/** Once, a few weeks ago: forty minutes flat out, which is what says that the FTP in use is right. */
const RACE: Kind = { name: 'Club time trial', parts: [[12, 0.62], [40, 1.01], [6, 0.5]] };
const HILLY: Kind[] = [
  { name: 'Hilly loop', parts: [[18, 0.63], [9, 0.95], [6, 0.45], [14, 0.72], [7, 1.02], [5, 0.42], [16, 0.7], [11, 0.92], [7, 0.44], [15, 0.66]] },
  { name: 'Group ride', parts: [[15, 0.62], ...reps(6, [7, 0.78], [1.5, 1.15], [4, 0.64], [2, 0.98]), [14, 0.58]] },
  { name: 'Three climbs', parts: [[20, 0.64], ...reps(3, [13, 0.98], [6, 0.4], [10, 0.7]), [12, 0.6]] },
];
const LONG: Kind[] = [
  { name: 'Long ride', parts: [[25, 0.6], [35, 0.69], [20, 0.73], [30, 0.67], [8, 0.86], [28, 0.65]] },
  { name: 'Long ride with tempo', parts: [[30, 0.62], [15, 0.82], [35, 0.66], [15, 0.83], [35, 0.66], [25, 0.6]] },
  { name: 'Long hilly ride', parts: [[25, 0.62], ...reps(4, [10, 0.9], [6, 0.46], [18, 0.69]), [15, 0.58]] },
];

/** A steady scatter from -1 to 1 for a number: the same every time. */
const scatter = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
/** The date `back` days before the picture day. */
const dateBack = (back: number) => new Date(Date.parse(`${PICTURE_DAY}T12:00:00Z`) - back * 86400e3).toISOString().slice(0, 10);

interface Made { watts: number[]; hr: number[]; cadence: number[]; speed: number[]; altitude: number[]; laps: Array<[number, number]> }
function ride(kind: Kind, ftp: number, stretch: number, seed: number, outdoors: boolean): Made {
  const m: Made = { watts: [], hr: [], cadence: [], speed: [], altitude: [], laps: [] };
  let w = 60, hr = REST + 25, alt = 120, v = 6, i = 0;
  for (const [min, share] of kind.parts) {
    const from = i, secs = Math.round(min * 60 * stretch);
    for (let k = 0; k < secs; k++, i++) {
      const wander = outdoors ? 0.07 * Math.sin(i / 47 + seed) + 0.05 * Math.sin(i / 13) + 0.05 * scatter(i + seed) : 0.03 * scatter(i + seed);
      w += (ftp * share * (1 + wander) - w) / 3;
      const f = w / ftp;
      const settles = Math.min(MAX - 3, REST + (LTHR - REST) * Math.pow(Math.max(0.05, f), 0.85) + Math.min(6, i / 1500));
      hr += (settles - hr) / 45;
      // Outdoors, hard parts are mostly climbs and the very easy ones the way down.
      const slope = !outdoors ? 0 : share > 0.85 ? 0.045 : share < 0.5 ? -0.05 : 0.004 * Math.sin(i / 160 + seed);
      const pace = outdoors ? (share > 0.85 ? 4.9 : share < 0.5 ? 12.5 : 8.4 + 0.6 * Math.sin(i / 90)) : 1.28 * Math.cbrt(w);
      v += (pace - v) / 12;
      alt += v * slope;
      m.watts.push(Math.round(Math.max(0, w))); m.hr.push(Math.round(hr)); m.speed.push(v); m.altitude.push(Math.round(alt * 10) / 10);
      m.cadence.push(Math.round((slope > 0.03 ? 78 : 88) + 2.5 * scatter(i * 3 + seed)));
    }
    if (secs >= 60) m.laps.push([from, i]);
  }
  // A loop ends at the height it began: what the ride gained overall is taken off evenly along it.
  const gained = m.altitude[m.altitude.length - 1] - m.altitude[0];
  m.altitude = m.altitude.map((a, k) => Math.round((a - (gained * k) / m.altitude.length) * 10) / 10);
  return m;
}
/** Breathing that follows the power, as it does: slowly up at easy efforts, steeply past the two thresholds, a little less air for the same work as fitness comes. */
function breathing(watts: number[], ftp: number, on: string): Array<{ type: string; data: number[] }> {
  const fitter = 1 - 0.09 * Math.min(1, Math.max(0, (Date.parse(on.slice(0, 10)) - Date.parse('2026-08-15')) / (124 * 86400e3))) + 0.02 * scatter(Date.parse(on.slice(0, 10)) / 86400e3);
  let ve = 14, br = 15;
  const air: number[] = [], breaths: number[] = [];
  watts.forEach((w, i) => {
    const f = w / ftp;
    ve += ((12 + 56 * f + 60 * Math.max(0, f - 0.74) + 110 * Math.max(0, f - 1)) * fitter - ve) / 40;
    br += (13 + 15 * f + 14 * Math.max(0, f - 0.74) + 30 * Math.max(0, f - 1) - br) / 35;
    air.push(Math.round((ve + 1.2 * scatter(i * 7)) * 10) / 10); breaths.push(Math.round((br + 0.8 * scatter(i * 5)) * 10) / 10);
  });
  return [{ type: 'tidal_volume_min', data: air }, { type: 'respiration', data: breaths }];
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
/** The service's own weighted average: thirty-second averages, the hard parts counting for more. */
function weighted(w: number[]): number {
  let sum = 0, total = 0, n = 0;
  for (let i = 0; i < w.length; i++) { sum += w[i]; if (i >= 30) sum -= w[i - 30]; if (i >= 29) { total += (sum / 30) ** 4; n++; } }
  return Math.pow(total / Math.max(1, n), 0.25);
}
const inZones = (a: number[], tops: number[]) => { const z = tops.map(() => 0); for (const x of a) z[tops.findIndex((t) => x <= t)]++; return z; };
function best(w: number[], secs: number): number {
  if (w.length < secs) return 0;
  let sum = 0, top = 0;
  for (let i = 0; i < w.length; i++) { sum += w[i]; if (i >= secs) sum -= w[i - secs]; if (i >= secs - 1 && sum > top) top = sum; }
  return top / secs;
}

export function season(): MadeUpHistory {
  const activities: Array<Record<string, unknown>> = [];
  const rides = new Map<string, Made>();
  const CURVE = [5, 15, 30, 60, 120, 180, 300, 480, 600, 1200, 1800, 2700, 3600];
  const curve = CURVE.map(() => 0);
  let id = 1000;
  const add = (back: number, kind: Kind, stretch: number, outdoors: boolean) => {
    const through = 1 - back / DAYS;
    // Threshold climbs from about 228 to 255 W, quickest in the build of the last months.
    const ftp = Math.round(FTP_NOW - 27 * (1 - through) ** 1.2);
    const m = ride(kind, ftp * (1 + 0.012 * scatter(back)), stretch, back, outdoors);
    const key = `i${++id}`;
    rides.set(key, m);
    const secs = m.watts.length, wavg = weighted(m.watts), dist = m.speed.reduce((x, y) => x + y, 0);
    const climbed = m.altitude.reduce((x, y, i) => x + Math.max(0, i ? y - m.altitude[i - 1] : 0), 0);
    if (back <= 90) CURVE.forEach((s, i) => { curve[i] = Math.max(curve[i], best(m.watts, s)); });
    const half = Math.floor(secs / 2), eff = (a: number, b: number) => mean(m.watts.slice(a, b)) / mean(m.hr.slice(a, b));
    activities.push({
      id: key, start_date_local: `${dateBack(back)}T${outdoors ? '09:00' : '06:15'}:00`, name: kind.name, type: outdoors ? 'Ride' : 'VirtualRide',
      moving_time: secs, elapsed_time: secs + (outdoors ? 420 : 0), distance: Math.round(dist), total_elevation_gain: Math.round(climbed),
      icu_training_load: Math.round((secs / 3600) * (wavg / ftp) ** 2 * 100), icu_average_watts: Math.round(mean(m.watts)), icu_weighted_avg_watts: Math.round(wavg),
      icu_ftp: ftp, icu_intensity: Math.round((wavg / ftp) * 100), icu_eftp: Math.round(ftp * (1 + 0.008 * scatter(back * 7))),
      average_heartrate: Math.round(mean(m.hr)), max_heartrate: Math.max(...m.hr), average_cadence: Math.round(mean(m.cadence)), average_speed: dist / secs,
      decoupling: Math.round((eff(0, half) / eff(half, secs) - 1) * 1000) / 10, icu_efficiency_factor: Math.round((wavg / mean(m.hr)) * 100) / 100,
      calories: Math.round(mean(m.watts) * secs / 1000), icu_joules: Math.round(mean(m.watts) * secs),
      icu_zone_times: inZones(m.watts.map((x) => x / ftp), POWER_TOPS).map((s, z) => ({ id: `Z${z + 1}`, secs: s })), icu_hr_zone_times: inZones(m.hr, HR_TOPS),
    });
  };
  const other = (back: number, type: string, name: string, minutes: number, load: number, hr: number) => {
    const walk = type === 'Walk', secs = minutes * 60;
    activities.push({ id: `i${9000 + back}`, start_date_local: `${dateBack(back)}T17:30:00`, name, type, moving_time: secs, elapsed_time: secs + 60, distance: walk ? secs * 1.4 : 0,
      total_elevation_gain: walk ? 30 : 0, icu_training_load: load, average_heartrate: hr, max_heartrate: hr + 24, calories: minutes * 5, average_speed: walk ? 1.4 : 0 });
  };
  for (let back = DAYS; back >= 1; back--) {
    const date = dateBack(back), dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    const week = Math.floor((back + 3) / 7), easy = week % 4 === 2;
    // Longer through the year, wavelike: a summer of long rides, a lighter spell in the fall, then building again.
    const through = 1 - back / DAYS;
    const size = (0.78 + 0.3 * through + 0.13 * Math.sin(through * 9)) * (easy ? 0.62 : 0.92 + 0.09 * ((week * 2) % 3)) + 0.26 * Math.max(0, 1 - back / 45);
    if (back === 23) add(back, RACE, 1, false);
    else if (dow === 2) add(back, easy ? STEADY[2] : HARD[week % HARD.length], easy ? 0.8 : 1, false);
    if (dow === 4 && !(easy && week % 8 === 2)) add(back, STEADY[week % STEADY.length], Math.min(1.15, size), false);
    if (dow === 6) add(back, easy ? STEADY[2] : HILLY[week % HILLY.length], size, true);
    if (dow === 0) add(back, LONG[week % LONG.length], size * 1.08, true);
    if (dow === 1 && back < 200) other(back, 'WeightTraining', week % 2 ? 'Legs and core' : 'Upper body', 40, 25, 112);
    if (dow === 3 && week % 2 === 1) other(back, 'Walk', 'Evening walk', 45, 14, 98);
  }
  const wellness = Array.from({ length: DAYS + 1 }, (_, i) => {
    const back = DAYS - i, through = i / DAYS, dow = new Date(`${dateBack(back)}T12:00:00Z`).getUTCDay();
    // The mornings after the weekend's long rides are a little lower; today is a good one.
    const tired = dow === 1 ? 1 : dow === 0 ? 0.5 : 0, today = back === 0;
    return { id: dateBack(back), hrv: today ? 69 : Math.round(56 + 7 * through - 5 * tired + 4.5 * scatter(back * 3)), restingHR: today ? 47 : Math.round(52 - 3 * through + 2 * tired + 1.4 * scatter(back * 5)),
      sleepSecs: today ? 28500 : Math.round(27000 + 2400 * scatter(back * 11) - 600 * tired), weight: Math.round((82.5 - 1.6 * through + 0.4 * scatter(back * 2)) * 10) / 10 };
  });
  return {
    activities, wellness,
    lastUpload: `${PICTURE_DAY}T06:50:00Z`,
    powerCurve: { secs: CURVE, watts: curve.map(Math.round) },
    streams: (a) => {
      const m = rides.get(String(a.id));
      if (!m) return undefined;
      let d = 0;
      return [
        { type: 'time', data: m.watts.map((_, i) => i) }, { type: 'watts', data: m.watts }, { type: 'heartrate', data: m.hr }, { type: 'cadence', data: m.cadence },
        { type: 'distance', data: m.speed.map((v) => Math.round((d += v) * 10) / 10) }, ...(a.type === 'Ride' ? [{ type: 'altitude', data: m.altitude }] : []),
        // Indoors since the fall this rider wears a breathing sensor: the air breathed a minute, and breaths a minute.
        ...(a.type === 'VirtualRide' && String(a.start_date_local) >= '2026-08-15' ? breathing(m.watts, Number(a.icu_ftp), String(a.start_date_local)) : []),
      ];
    },
    laps: (a) => rides.get(String(a.id))?.laps.map(([from, to], i) => ({ type: 'WORK', label: `Lap ${i + 1}`, start_time: from, end_time: to })),
  };
}

/** The rider's goal, typed into the plan's form: a hilly century in the spring, and hours enough for fitness to build toward it. */
export async function spring(page: Page): Promise<void> {
  await page.getByPlaceholder('Seagull Century').fill('Spring Century');
  await page.locator('.goal-box', { hasText: 'Distance' }).locator('input').fill('100');
  await page.locator('.goal-box', { hasText: 'Climbing' }).locator('input').fill('6000');
  const hours = page.locator('.week-row input');
  for (const [i, h] of [0.5, 1.5, 1, 1.5, 0, 4, 4.5].entries()) await hours.nth(i).fill(String(h));
}
