/**
 * How large a plan comes out under each choice of metrics (Build 1, Stage 1): the same made-up riders, the same goal and
 * hours, planned under Antogo's metrics and under the conventional ones.
 *
 *   npx vite-node tools/planSize.ts [file to write the table to]
 *
 * Every ride is made up second by second and measured with the app's own calculation; every plan is the app's own planner's.
 */
import { writeFileSync } from 'node:fs';
import { assess } from '../src/engine/assessment';
import { fitnessSeries, addDays } from '../src/engine/load';
import { inFamily, plannedLoad, rideLoad, type MetricFamily } from '../src/engine/metrics';
import { ownNumbers } from '../src/engine/ownNumbers';
import { generatePlan, type Availability, type Plan } from '../src/engine/planner';
import type { Goal } from '../src/engine/goals';
import type { Profile, Ride } from '../src/engine/types';
import { scoreActivity } from '../src/sync/syncService';

const START = '2027-01-04';   // a Monday
const profile = (masters = false): Profile => ({ name: 'Made up', ftp: 250, lthr: 160, maxHr: 185, restingHr: 52, weightKg: 75, basis: 'power', masters, units: 'metric', rideDays: [], hoursPerWeek: 8 });
/** A repeatable stand-in for chance. */
const chance = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

/** One ride's power, second by second: `mean` as a share of FTP, `uneven` 0 (a trainer holding its target) to 1 (hills, corners and other riders). */
function trace(hours: number, mean: number, uneven: number, seed: number): number[] {
  const r = chance(seed), out: number[] = [];
  let left = 0, level = mean;
  for (let i = 0; i < hours * 3600; i++) {
    if (left-- <= 0) {
      left = uneven ? 5 + Math.floor(r() * 55) : 300;
      const x = r();
      // Coasting, easy, steady or a surge; without unevenness, a few percent either side.
      level = uneven ? (x < 0.2 * uneven ? 0 : x < 0.82 ? mean * (0.8 + 0.45 * r()) : mean * (1.2 + (0.5 + 1.3 * r()) * uneven)) : mean * (0.97 + 0.06 * r());
    }
    out.push(Math.round(Math.max(0, level * 250)));
  }
  return out;
}
interface Rider { name: string; about: string; week: Array<{ dow: number; hours: number; mean: number }>; uneven: number; hours: number[]; outdoor: boolean; goal: Goal; masters?: boolean }
const outdoorDays = (on: boolean) => [on, false, false, false, false, false, on];
const RIDERS: Rider[] = [
  { name: 'Indoor, steady', about: 'four rides a week on a trainer that holds its target', uneven: 0, outdoor: false, hours: [2.5, 0, 1.25, 1, 1.25, 0, 2],
    week: [{ dow: 2, hours: 1, mean: 0.82 }, { dow: 4, hours: 1, mean: 0.75 }, { dow: 6, hours: 1.5, mean: 0.68 }, { dow: 0, hours: 2, mean: 0.65 }], goal: { kind: 'ftp', weeks: 8, targetWatts: 265 } },
  { name: 'Outdoor, uneven', about: 'four rides a week on hilly roads and in groups', uneven: 0.75, outdoor: true, hours: [4, 0, 1.5, 1, 1.5, 0, 3.5],
    week: [{ dow: 2, hours: 1.25, mean: 0.62 }, { dow: 4, hours: 1.25, mean: 0.62 }, { dow: 6, hours: 2.5, mean: 0.58 }, { dow: 0, hours: 2.75, mean: 0.56 }], goal: { kind: 'event', date: addDays(START, 82), name: 'Century', eventType: 'century', distanceKm: 161, climbingM: 900, priority: 'A' } },
  { name: 'Low fitness', about: 'two short outdoor rides a week', uneven: 0.6, outdoor: true, hours: [2, 0, 1, 0, 1, 0, 1.5],
    week: [{ dow: 3, hours: 0.75, mean: 0.55 }, { dow: 6, hours: 1.25, mean: 0.55 }], goal: { kind: 'general', weeks: 8 } },
  { name: 'High volume', about: 'six rides a week, about 14 hours, mostly outdoors', uneven: 0.6, outdoor: true, hours: [5, 0, 2, 2.5, 2, 1.5, 4.5],
    week: [{ dow: 2, hours: 1.75, mean: 0.7 }, { dow: 3, hours: 2, mean: 0.58 }, { dow: 4, hours: 1.75, mean: 0.7 }, { dow: 5, hours: 1.25, mean: 0.55 }, { dow: 6, hours: 3.5, mean: 0.62 }, { dow: 0, hours: 4, mean: 0.58 }], goal: { kind: 'event', date: addDays(START, 82), name: 'Gran fondo', eventType: 'gran-fondo', distanceKm: 160, climbingM: 2000, priority: 'A' } },
  { name: 'Masters, mixed', about: 'three indoor rides and one long outdoor ride a week, masters recovery on', uneven: 0.4, outdoor: true, hours: [3.5, 0, 1.25, 1, 1.25, 0, 2], masters: true,
    week: [{ dow: 2, hours: 1, mean: 0.78 }, { dow: 4, hours: 1, mean: 0.7 }, { dow: 6, hours: 1.5, mean: 0.65 }, { dow: 0, hours: 2.5, mean: 0.58 }], goal: { kind: 'endurance', weeks: 8, targetHours: 5 } },
];

function history(r: Rider): Ride[] {
  const p = profile(r.masters), out: Ride[] = [];
  for (let i = 112; i >= 1; i--) {
    const date = addDays(START, -i), dow = new Date(date + 'T00:00:00').getDay();
    for (const w of r.week.filter((x) => x.dow === dow)) {
      const watts = trace(w.hours, w.mean, r.uneven, i * 7919 + dow), time = watts.map((_, k) => k);
      const nums = ownNumbers({ time, watts }, { sport: 'ride', ftp: p.ftp, lthr: p.lthr, powerZones: [], hrZones: [], has: {} });
      const ride = { id: date, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: watts.length, ftpAtRide: p.ftp, ...nums, ownNumbers: true } as Ride;
      scoreActivity(ride, p);
      out.push(ride);
    }
  }
  return out;
}
const planFor = (r: Rider, rides: Ride[], f: MetricFamily): Plan => inFamily(f, () => {
  const p = profile(r.masters), availability: Availability = { hours: r.hours, outdoor: outdoorDays(r.outdoor), noBike: Array(7).fill(false), equipment: ['dumbbells', 'bodyweight'], pins: [] };
  return generatePlan({ start: START, notBefore: START, goal: r.goal, availability, basis: 'power', masters: !!r.masters, profile: p, assessment: assess({ today: addDays(START, -1), profile: p, rides, wellness: [], planned: [] }) });
});

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0), one = (x: number) => x.toFixed(1);
const HARD = new Set(['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test']);
const lines: string[] = ['# Plan sizes under each choice of metrics', '',
  'Made-up riders, 16 weeks of made-up rides each, FTP 250 W. The same goal and the same free hours; only the Metrics setting differs. Riding and all other sessions are counted. Written by `tools/planSize.ts`.', ''];
const totals: string[] = [], asRidden: string[] = [];
const WORDS = { 'on-track': 'on track', close: 'close', short: 'short', 'no-target': 'no target' } as Record<Plan['verdict'], string>;
/** What the plan expects fitness to reach, of what the goal wants. */
const reach = (p: Plan): string => (p.requiredCtl ? `${p.projectedCtl} of ${p.requiredCtl} (${Math.round((p.projectedCtl / p.requiredCtl) * 100)}%)` : `${p.projectedCtl}`);
for (const r of RIDERS) {
  const rides = history(r), end = addDays(START, -1), ctl = (f: MetricFamily) => inFamily(f, () => fitnessSeries(rides.map((x) => ({ date: x.date, tss: rideLoad(x) ?? 0 })), rides[0].date, end).pop()!.ctl);
  const [c, e] = [planFor(r, rides, 'conventional'), planFor(r, rides, 'effective')], fc = ctl('conventional'), fe = ctl('effective');
  const hoursBefore = sum(r.week.map((w) => w.hours));
  lines.push(`## ${r.name}`, '', `${r.about[0].toUpperCase()}${r.about.slice(1)}: ${one(hoursBefore)} hours a week. Their rides average a steadiness of ${(sum(rides.map((x) => x.variabilityIndex ?? 0)) / rides.length).toFixed(2)} (weighted over average power). Fitness ${one(fc)} conventional, ${one(fe)} Effective (ratio ${(fe / fc).toFixed(2)}). The goal wants ${c.requiredCtl || 'no set fitness'}${c.requiredCtl ? ` conventional, ${e.requiredCtl} Effective` : ''}.`, '',
    '| Week | Phase | Hours, conventional | Hours, Antogo\'s | Sessions, conventional | Sessions, Antogo\'s | Hard rides, conventional | Hard rides, Antogo\'s |', '|---|---|---|---|---|---|---|---|');
  const cell = (p: Plan, start: string) => { const w = p.weeks.find((x) => x.start === start); return { h: w?.hours ?? 0, n: w?.sessions.length ?? 0, hard: w?.sessions.filter((s) => s.kind === 'ride' && HARD.has(s.type)).length ?? 0, load: w ? sum(w.sessions.map((s) => plannedLoad(s.workout))) : 0 }; };
  const rows = c.weeks.map((w, i) => ({ w, i, c: cell(c, w.start), e: cell(e, w.start) }));
  for (const x of rows) lines.push(`| ${x.i + 1} | ${x.w.phase} | ${one(x.c.h)} | ${one(x.e.h)} | ${x.c.n} | ${x.e.n} | ${x.c.hard} | ${x.e.hard} |`);
  const hc = sum(rows.map((x) => x.c.h)), he = sum(rows.map((x) => x.e.h));
  lines.push(`| **All** | | **${one(hc)}** | **${one(he)}** | **${sum(rows.map((x) => x.c.n))}** | **${sum(rows.map((x) => x.e.n))}** | **${sum(rows.map((x) => x.c.hard))}** | **${sum(rows.map((x) => x.e.hard))}** |`, '');
  // The same plan, its outdoor rides bringing the load an hour the rider's own rides bring, in place of what they bring ridden exactly as written.
  const own = (p: Plan, f: MetricFamily): string => inFamily(f, () => {
    if (!p.requiredCtl) return '–';
    const rate = sum(rides.map((x) => rideLoad(x) ?? 0)) / sum(rides.map((x) => x.seconds / 3600));
    const loads = p.weeks.flatMap((w) => w.sessions.map((x) => ({ date: x.date, tss: r.outdoor && x.kind === 'ride' && [0, 6].includes(new Date(x.date + 'T00:00:00').getDay()) ? rate * x.seconds / 3600 : x.tss })));
    const then = fitnessSeries(rides.map((x) => ({ date: x.date, tss: rideLoad(x) ?? 0 })), rides[0].date, end).pop()!;
    const line = fitnessSeries(loads, START, p.goalDate, { ctl: then.ctl, atl: then.atl }), taper = p.weeks.find((w) => w.phase === 'taper')?.start;
    const top = (taper ? line.find((x) => x.date === taper) : line[line.length - 1])!.ctl;
    return `${Math.round(top)} of ${p.requiredCtl} (${Math.round((top / p.requiredCtl) * 100)}%)`;
  });
  if (r.outdoor && c.requiredCtl) asRidden.push(`| ${r.name} | ${reach(c)} | ${own(c, 'conventional')} | ${reach(e)} | ${own(e, 'effective')} |`);
  totals.push(`| ${r.name} | ${(fe / fc).toFixed(2)} | ${one(hc / rows.length)} | ${one(he / rows.length)} | ${Math.round((he / hc - 1) * 100)}% | ${sum(rows.map((x) => x.c.n))} | ${sum(rows.map((x) => x.e.n))} | ${Math.round((sum(rows.map((x) => x.e.load)) / sum(rows.map((x) => x.c.load)) - 1) * 100)}% | ${reach(c)} | ${reach(e)} | ${WORDS[c.verdict]} | ${WORDS[e.verdict]} |`);
}
const at = 4;
lines.splice(at, 0, '## In short', '', '| Rider | Effective fitness as a share of conventional | Hours a week, conventional | Hours a week, Antogo\'s | Change in hours | Sessions, conventional | Sessions, Antogo\'s | Change in planned load | Fitness expected of fitness wanted, conventional | Fitness expected of fitness wanted, Antogo\'s | Verdict, conventional | Verdict, Antogo\'s |', '|---|---|---|---|---|---|---|---|---|---|---|---|', ...totals, '',
  '## If the weekend rides are ridden the way the rider rides now', '', 'Fitness expected of fitness wanted, with each outdoor ride bringing the load an hour the rider\'s own rides have brought, in place of its planned load.', '',
  '| Rider | Conventional, as planned | Conventional, as they ride now | Antogo\'s, as planned | Antogo\'s, as they ride now |', '|---|---|---|---|---|', ...asRidden, '');
const text = lines.join('\n');
if (process.argv[2]) writeFileSync(process.argv[2], text); else console.log(text);
