import { describe, expect, it } from 'vitest';
import { flattenSteps } from '../engine/workout';
import { isEasy, middleOf, rideVersion, type Where } from '../engine/ranges';
import type { Workout, WorkoutStep } from '../engine/types';
import { LIBRARY } from './workouts';

/**
 * The numbers in a ride's title are true of its steps (24 Dec 2026). A title such as "Sweet Spot 3 x 15" or "Long 2:30"
 * is what a rider chooses by, and a rewrite of the steps can leave it behind (Upperville was "Sweet Spot 4 x 15" for
 * weeks with no sweet spot in it). Every number in every title is read here and looked for in the steps the ride's page
 * lists, in the trainer's version and the road's. A number no rule below can read fails too, so a new kind of title
 * needs a new rule and is never passed by.
 */
const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };
const num = (s: string): number => WORDS[s] ?? Number(s);
const mmss = (s: string): number => { const [m, x] = s.split(':').map(Number); return m * 60 + (x || 0); };

/** A step that asks for something: not easy riding, not zone 2 between efforts, not the warm-up or the cool-down. */
const asks = (s: WorkoutStep): boolean => !!s.allOut || (!isEasy(s) && middleOf(s) > 0.75 && !/^(warm|cool)/i.test(s.label ?? ''));
/** The ride's efforts, in seconds, in order: each stretch of steps that ask for something, with no rest inside it. */
function efforts(steps: WorkoutStep[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const s of steps) { if (asks(s)) run += s.seconds; else if (run) { out.push(run); run = 0; } }
  return run ? [...out, run] : out;
}
const count = (list: number[], n: number): number => list.filter((x) => x === n).length;
/** Whether these efforts come one after another, in this order, among the ride's. */
const inOrder = (all: number[], want: number[]): boolean => all.some((_, i) => want.every((w, j) => all[i + j] === w));

/** What a ride's title claims that its steps do not bear out, in words; and any number no rule could read. */
export function untrueTitle(w: Workout, where: Where): string[] {
  const shown = rideVersion(w, where, 250), steps = flattenSteps(shown.blocks), runs = efforts(steps), lengths = steps.filter(asks).map((s) => s.seconds);
  const total = steps.reduce((t, s) => t + s.seconds, 0);
  const wrong: string[] = [];
  /** Sets of short efforts: how many, how long each is with its last rest, and how many efforts are in it. */
  const sets = shown.blocks.flatMap((b) => (b.kind === 'repeat' ? [{ times: b.times, seconds: b.times * b.steps.reduce((t, s) => t + s.seconds, 0), steps: b.steps }] : []));
  let text = (w.subtitle ?? '').toLowerCase().replace(/×/g, 'x');
  const rule = (re: RegExp, holds: (m: string[]) => boolean) => { text = text.replace(re, (...m) => { if (!holds(m as string[])) wrong.push(`"${m[0].trim()}"`); return ' '; }); };
  const secs = (n: string, unit?: string) => num(n) * (unit?.startsWith('s') ? 1 : 60);
  const N = '(\\d+|two|three|four|five|six|seven|eight)';
  const some = (n: number, of: number) => count(runs, of) === n || count(lengths, of) === n;

  // "66 minutes" of a race simulation, "2 hours", "3¼ hours", "2:30", "Tempo Hour": the whole ride, to the minute, or how far in the hard part begins ("after 2 hours").
  rule(/after (\d+) hours/g, (m) => { let t = 0; for (const s of steps) { if (asks(s)) break; t += s.seconds; } return t === Number(m[1]) * 3600; });
  rule(/(\d+)([¼½¾])? hours?/g, (m) => total === (Number(m[1]) + (FRACTIONS[m[2]] ?? 0)) * 3600);
  rule(/\btempo hour\b/g, () => Math.abs(total - 3600) <= 300);
  // "VO2max 5 efforts, 3:30 to 2:30": how many, and the first and the last.
  rule(/(\d+) efforts, (\d+:\d\d) to (\d+:\d\d)/g, (m) => runs.length === Number(m[1]) && runs[0] === mmss(m[2]) && runs[runs.length - 1] === mmss(m[3]));
  // The rides of batch 4 (24 Dec 2026), whose titles say their numbers in more ways.
  const sprints = steps.filter((s) => s.allOut).map((s) => s.seconds), named = (re: RegExp) => steps.filter((s) => re.test(s.label ?? '')).map((s) => s.seconds);
  rule(/((?:\d+, )+\d+) and (\d+) seconds/g, (m) => sprints.join() === [...m[1].split(', '), m[2]].join());
  rule(/((?:\d+, ){2,}\d+) and (\d+) min/g, (m) => runs.join() === [...m[1].split(', '), m[2]].map((x) => Number(x) * 60).join());
  rule(/threshold (\d+) min, tempo (\d+) min, in turns/g, (m) => runs.every((x) => x % ((Number(m[1]) + Number(m[2])) * 60) === 0) && inOrder(lengths, [Number(m[1]) * 60, Number(m[2]) * 60]));
  rule(/(\d+) pulls/g, (m) => count(lengths, 60) === Number(m[1]));
  rule(/ladder, (\d+) to (\d+) seconds/g, (m) => { const one = named(/leg only/i); return Math.min(...one) === Number(m[1]) && Math.max(...one) === Number(m[2]); });
  rule(/then (\d+) min at tempo/g, (m) => runs[runs.length - 1] === Number(m[1]) * 60);
  rule(/cyclocross, (\d+) x (\d+) minutes/g, (m) => sets.length === Number(m[1]) && sets.every((x) => x.seconds === Number(m[2]) * 60));
  rule(/in (\d+)-minute parts/g, (m) => lengths.every((x) => x === Number(m[1]) * 60));
  rule(/learning to stand, (\d+) and (\d+) minutes/g, (m) => [...new Set(named(/^standing/i))].join() === [m[1], m[2]].map((x) => Number(x) * 60).join());
  rule(/(\d+)-second efforts/g, (m) => lengths.length > 0 && lengths.every((x) => x === Number(m[1])));
  rule(/the same (\d+) minutes, early and late/g, (m) => runs.join() === [Number(m[1]) * 60, Number(m[1]) * 60].join());
  rule(/a new gear every (\d+) minutes/g, (m) => lengths.every((x) => x === Number(m[1]) * 60));
  // How far apart the efforts begin, to the nearest five minutes.
  rule(/every (\d+) min$/g, (m) => { const at: number[] = []; let t = 0; for (const x of steps) { if (asks(x)) at.push(t); t += x.seconds; } return at.slice(1).every((x, i) => Math.round((x - at[i]) / 300) * 5 === Number(m[1])); });
  rule(new RegExp(`${N} minutes easy`, 'g'), (m) => steps.filter((x, i) => i > 0 && asks(steps[i - 1]) && !asks(x)).every((x) => x.seconds === num(m[1]) * 60));
  rule(new RegExp(`^${N} hours`, 'g'), (m) => total === num(m[1]) * 3600);
  rule(new RegExp(`in ${N} parts`, 'g'), (m) => shown.blocks.length - 2 === num(m[1]));
  rule(new RegExp(`${N} sprints after each`, 'g'), (m) => sprints.length === num(m[1]) * sets.length || sets.every((x) => x.steps.filter((y) => y.allOut).length === num(m[1])));
  rule(new RegExp(`${N} (?:sprint starts|sprints near the end)`, 'g'), (m) => sprints.length === num(m[1]));
  rule(new RegExp(`${N} short hills`, 'g'), (m) => named(/short hill/i).length === num(m[1]));
  rule(new RegExp(`${N} steepening climbs`, 'g'), (m) => runs.length === num(m[1]));
  rule(new RegExp(`${N} hand positions`, 'g'), (m) => new Set(steps.filter(asks).map((x) => x.label)).size === num(m[1]));
  rule(new RegExp(`${N} pushes in each`, 'g'), (m) => (where === 'outdoor' && /On the road, each is one steady effort/.test(w.purpose)) || sets.every((x) => x.steps.filter((y) => /^push/i.test(y.label ?? '')).length === num(m[1])));
  rule(new RegExp(`${N} efforts by feel`, 'g'), (m) => new Set(steps.map((x) => x.label).filter((x) => !/warm|cool|recover/i.test(x ?? ''))).size === num(m[1]));
  rule(/(\d+:\d\d) down to (\d+:\d\d)/g, (m) => runs[0] === mmss(m[1]) && runs[runs.length - 1] === mmss(m[2]) && runs.every((x, i) => !i || x < runs[i - 1]));
  rule(/(\d+:\d\d), (\d+:\d\d) and (\d+:\d\d)/g, (m) => runs.join() === m.slice(1, 4).map(mmss).join());
  rule(/(\d+), (\d+) and (\d+) min(utes)?/g, (m) => runs.join() === m.slice(1, 4).map((x) => Number(x) * 60).join());
  rule(/(\d+) and (\d+) minutes/g, (m) => runs.join() === m.slice(1, 3).map((x) => Number(x) * 60).join());
  rule(/simulation, (\d+) minutes/g, (m) => Math.round(total / 60) === Number(m[1]));
  rule(/, (\d+) minutes$/g, (m) => total === Number(m[1]) * 60 || (runs.length > 0 && runs.reduce((a, b) => a + b, 0) === Number(m[1]) * 60));
  // "VO2max pyramid 1-2-3-4-3-2-1": the efforts, in minutes, in order.
  rule(/\d+(?:-\d+){2,}/g, (m) => inOrder(runs, m[0].split('-').map((x) => Number(x) * 60)));
  // "30/15s", "15/15": so many seconds on and so many off, in every set.
  const pair = (on: string, off: string) => { const on_off = sets.filter((s) => s.steps.length === 2 && s.steps[0].seconds < 60 && s.times > 2 && asks(s.steps[0])); return on_off.length > 0 && on_off.every((s) => s.steps[0].seconds === Number(on) && s.steps[1].seconds === Number(off)); };
  const short = () => sets.filter((s) => s.times > 2 && s.steps.length === 2 && s.steps[0].seconds < 60 && asks(s.steps[0]));
  rule(/(\d+) sets of (\d+) x (\d+)\/(\d+)/g, (m) => pair(m[3], m[4]) && short().length === Number(m[1]) && short().every((s) => s.times === Number(m[2])));
  rule(/(\d+) x (\d+) minutes of (\d+)\/(\d+)/g, (m) => pair(m[3], m[4]) && short().length === Number(m[1]) && short().every((s) => s.seconds === Number(m[2]) * 60));
  if (/\d+\/\d+s/.test(text)) {
    rule(/(\d+) x (\d+) minutes/g, (m) => short().length === Number(m[1]) && short().every((s) => s.seconds === Number(m[2]) * 60));
    rule(/(\d+) x (\d+)/g, (m) => short().length === Number(m[1]) && short().every((s) => s.times === Number(m[2])));
    rule(new RegExp(`${N} sets of ${N}`, 'g'), (m) => short().length === num(m[1]) && short().every((s) => s.times === num(m[2])));
    rule(new RegExp(`${N} short sets`, 'g'), (m) => short().length === num(m[1]));
    rule(/(\d+)\/(\d+)s/g, (m) => pair(m[1], m[2]));
  }
  // "two sets of 5 x 3", "3 x 15", "8 x 12 seconds", "6 x 8 s".
  rule(new RegExp(`${N} sets of (\\d+) x (\\d+)( seconds?| s\\b)?`, 'g'), (m) => some(num(m[1]) * Number(m[2]), secs(m[3], m[4]?.trim())));
  rule(/(\d+) x (\d+)( seconds?| s\b| minutes?)?/g, (m) => some(Number(m[1]), secs(m[2], m[3]?.trim())));
  // "Attack and hold 6 x": how many times.
  rule(/(\d+) x$/g, (m) => runs.length === Number(m[1]));
  // "at 55 rpm": every effort's cadence.
  rule(/at (\d+) rpm/g, (m) => { const e = steps.filter(asks); return e.length > 0 && e.every((s) => s.cadence === Number(m[1])); });
  // "Sweet spot 5, then threshold 15", "then 20 at sweet spot", "Threshold 20 straight".
  rule(/sweet spot (\d+), then threshold (\d+)/g, (m) => inOrder(lengths, [Number(m[1]) * 60, Number(m[2]) * 60]));
  rule(/then (\d+) at sweet spot/g, (m) => runs[runs.length - 1] === Number(m[1]) * 60);
  rule(/(\d+) straight/g, (m) => runs.join() === String(Number(m[1]) * 60));
  // "four short sprints", "three spin-ups", "three steps of cadence".
  rule(new RegExp(`${N} short sprints`, 'g'), (m) => steps.filter((s) => s.allOut).length === num(m[1]));
  rule(new RegExp(`${N} spin-ups`, 'g'), (m) => steps.filter((s) => /spin-up/i.test(s.label ?? '')).length === num(m[1]));
  rule(new RegExp(`${N} steps of cadence`, 'g'), (m) => new Set(steps.filter((s) => middleOf(s) > 0.6 && !/^(warm|cool)/i.test(s.label ?? '')).map((s) => s.cadence)).size === num(m[1]));
  // "six one-minute lifts", "four short spells of tempo", "Attack and hold, six times", "Breakaway simulation, three times".
  rule(new RegExp(`${N} one-minute lifts`, 'g'), (m) => count(runs, 60) === num(m[1]));
  rule(new RegExp(`${N} (short )?spells of tempo`, 'g'), (m) => runs.length === num(m[1]));
  rule(new RegExp(`, ${N} times$`, 'g'), (m) => runs.length === num(m[1]) || sets.some((s) => s.times === num(m[1]) && s.steps.some(asks)));
  // What is left is the ride's length: "Long 2:30", or in minutes, "Endurance 90"; or, for a ride with one effort after its warm-up's one-minute lifts, the effort's.
  rule(/(\d+):(\d\d)/g, (m) => total === (Number(m[1]) * 60 + Number(m[2])) * 60);
  rule(/\b(\d{2,3})\b/g, (m) => total === Number(m[1]) * 60 || (runs.filter((x) => x > 60).join() === String(Number(m[1]) * 60)));
  const left = text.replace(/vo2max|zone 2/g, '').match(/\d+|\b(two|three|four|five|six|seven|eight|nine|ten)\b/);
  if (left) wrong.push(`no rule reads "${left[0]}"`);
  return wrong;
}

const RIDES = LIBRARY.filter((w) => w.kind === 'ride');
/** Two race-like rides of an odd length give it to the nearest five minutes (24 Dec 2026): Monticello is 2:38 and says 2:40, Yorktown is 2:16 and says 2:15. */
const ROUNDED = ['b1-mix-granfondo-150', 'b1-mix-fastgroup-135'];
const untrue = (rides: Workout[], where: Where) => rides.flatMap((w) => untrueTitle(w, where).map((x) => `${w.name}, “${w.subtitle}”: ${x}`));

describe('the numbers in a ride’s title are true of its steps', () => {
  it.each(['trainer', 'outdoor'] as Where[])('every Library ride, in the %s version', (where) => {
    expect(RIDES.length).toBeGreaterThan(280);
    expect(untrue(RIDES.filter((w) => !ROUNDED.includes(w.id)), where)).toEqual([]);
  });
  it('and the two that round theirs, to the nearest five minutes', () => {
    for (const w of RIDES.filter((x) => ROUNDED.includes(x.id))) for (const where of ['trainer', 'outdoor'] as Where[]) {
      const minutes = flattenSteps(rideVersion(w, where, 250).blocks).reduce((t, s) => t + s.seconds, 0) / 60, [h, m] = w.subtitle!.match(/(\d+):(\d\d)/)!.slice(1).map(Number);
      expect(h * 60 + m, `${w.name}, ${where}`).toBe(Math.round(minutes / 5) * 5);
    }
  });

  it('a title its steps have left behind is found, whatever kind of title it is', () => {
    const ride = (id: string) => RIDES.find((w) => w.id === id)!;
    const says = (id: string, subtitle: string) => untrueTitle({ ...ride(id), subtitle }, 'trainer');
    // Upperville as it was until 23 Dec 2026: "Sweet Spot 4 x 15", with the steps of a steady two and a half hours.
    expect(untrueTitle({ ...ride('trail-ss-4x15'), blocks: ride('trail-long-150').blocks }, 'trainer')).toEqual(['"4 x 15"']);
    const wrong: Array<[string, string]> = [
      ['lib-ss-3x15', 'Sweet Spot 3 x 20'], ['lib-ss-3x15', 'Sweet Spot 4 x 15'], ['trail-long-150', 'Long 3:00'], ['lib-z2-60', 'Foundation 75'], ['b2-vo2-3015', 'VO2max 30/15s, 3 × 12'],
      ['b2-tabata', 'Tabata, 4 sets of 8 × 20/10'], ['b2-vo2-pyramid', 'VO2max pyramid 1-2-3-3-2-1'], ['c-sprint-8x6', 'Sprints 8 × 8 seconds'], ['b2-torque-5x5', 'Low cadence 5 × 5 at 60 rpm'],
      ['d-late-sprints-180', 'Three hours, 9 sprints near the end'], ['d-hourly-vo2-210', '3½ hours, a hard hill every 40 min'], ['d-sprint-30', 'Sprints 30: 6, 8, 10, 12 and 20 seconds'], ['d-z2-four-parts-150', 'Endurance 2:30 in five parts'],
      ['b2-attack-hold', 'Attack and hold, five times'], ['in-z2-surges-75', 'Endurance 75 with five one-minute lifts'],
      ['g-back-bay-1', 'Rolling endurance with six short sprints'], ['lib-tempo-3x15', 'Tempo 18, 15 and 10 minutes'], ['c-thr-2x9', 'Threshold 2 × 9 with nine kicks'],
    ];
    for (const [id, title] of wrong) expect(says(id, title), title).toHaveLength(1);
  });
});
