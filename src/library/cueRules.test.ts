import { describe, expect, it } from 'vitest';
import { LIBRARY } from './workouts';
import { effortWords, mainWork, mins, nextWords } from './cueKinds';
import { bandOf, trainsOf, type System } from './trains';
import { middleOf, rideVersion, type Where } from '../engine/ranges';
import type { Workout, WorkoutStep } from '../engine/types';
import { buildTimeline, cueAt, type TimelineStep } from '../player/timeline';

/**
 * What a cue may say and when (24 Dec 2026), held on every Library ride in both versions, as the player shows them:
 *  1. "Next" is true of the effort that follows, whole, in the version being ridden.
 *  2. "Why" is about the ride's main work.
 *  3. Every cue written on a step is on screen at some moment of the ride, for long enough to be read. Two cues for the
 *     same moment of a step are allowed only when one is for a particular round, where it takes the other's place.
 */
const rides = LIBRARY.filter((w) => w.kind === 'ride' && w.family !== 'test');
const versions: Where[] = ['trainer', 'outdoor'];
const hard = (s: WorkoutStep) => !!s.allOut || middleOf(s) >= 0.75;
const timeline = (w: Workout, v: Where): TimelineStep[] => buildTimeline(rideVersion(w, v, 250), { ftp: 250 } as never);
/** What the player says in each second of a step. */
const said = (st: TimelineStep): string[] => Array.from({ length: Math.ceil(st.seconds) }, (_, t) => cueAt(st, t) ?? '');
const each = (f: (w: Workout, v: Where, tl: TimelineStep[]) => void) => { for (const w of rides) for (const v of versions) f(w, v, timeline(w, v)); };

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NUMBER: Record<string, number> = Object.fromEntries(COUNT.map((x, i) => [x, i]));
/** Every length a line states, in seconds, in order. */
function lengths(text: string): number[] {
  const out: number[] = [];
  const re = /(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty)( and a half)?(?: (?:hard|harder))? (minutes?|seconds?)(?: and (\d+) seconds)?/gi;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]) || NUMBER[m[1].toLowerCase()] || ({ twenty: 20, thirty: 30, forty: 40, fifty: 50 } as Record<string, number>)[m[1].toLowerCase()];
    out.push(/^min/.test(m[3]) ? n * 60 + (m[2] ? 30 : 0) + (m[4] ? Number(m[4]) : 0) : n);
  }
  return out;
}
const KIND_WORDS: Array<[RegExp, System[]]> = [[/^of sweet spot/, ['sweetspot']], [/^of tempo/, ['tempo']], [/^at threshold/, ['threshold']], [/^at VO2max/, ['vo2']], [/^well over threshold/, ['anaerobic', 'sprint']]];

/**
 * What makes true a "next" line written by hand for one of the rides of batch 4: a test of the hard riding that follows it
 * at once (`run`) and of every step after it. A line that comes before easy riding (a gentle slope, a hill later on) is
 * not one of these: it is not of the kind "next".
 */
type Truth = (run: WorkoutStep[], after: WorkoutStep[]) => boolean;
const is = (sys: System, seconds?: number): Truth => (run) => bandOf(run[0]) === sys && (seconds == null || run.reduce((a, s) => a + s.seconds, 0) === seconds);
/** The efforts that follow, each a run of hard steps with no easy one inside it, to the end of the ride. */
const efforts = (after: WorkoutStep[]): WorkoutStep[][] => after.reduce<WorkoutStep[][]>((out, s, i) => (hard(s) ? (i && hard(after[i - 1]) ? out[out.length - 1].push(s) : out.push([s]), out) : out), []);
const all = (after: WorkoutStep[], n: number, ok: (e: WorkoutStep[]) => boolean): boolean => { const e = efforts(after); return e.length === n && e.every(ok); };
const sprintOf = (seconds: number, only = true): Truth => (run, after) => !!run[0].allOut && run[0].seconds === seconds && (!only || efforts(after).length === 1);
const steepens = (run: WorkoutStep[]) => run.length > 1 && run.every((s, i) => !i || middleOf(s) > middleOf(run[i - 1]));
const BY_HAND: Array<[RegExp, Truth]> = [
  [/^Next: four hard efforts of three minutes, on tired legs/, (_, after) => all(after, 4, (e) => e.length === 1 && e[0].seconds === 180 && bandOf(e[0]) === 'vo2')],
  [/^Next: ten minutes at threshold\. A clear step easier/, is('threshold', 600)],
  [/^Ten minutes at threshold next/, (run) => bandOf(run[0]) === 'threshold' && run[0].seconds === 600],
  [/^Threshold again in thirty seconds/, (run) => bandOf(run[0]) === 'threshold'],
  [/^Easy for a minute\. A long, gentle slope comes first/, (run) => bandOf(run[0]) === 'tempo' && run[0].seconds >= 600],
  [/^The steep hill is close/, is('vo2')],
  [/^Easy for a minute\. This one starts with the steep part/, (run) => middleOf(run[0]) > middleOf(run[1])],
  [/^Easy for a minute\. The first climb starts gently/, steepens],
  [/^The steepest part is next/, (run) => bandOf(run[0]) === 'vo2' && run.length === 1],
  [/^Next: eight minutes, a step harder/, is('threshold', 480)],
  [/^Next: five minutes, harder again/, is('vo2', 300)],
  [/^Sprint in thirty seconds, straight from here/, (run) => !!run[0].allOut],
  [/^One more sprint, this time from easy riding/, (run) => !!run[0].allOut],
  [/^Easy for a minute\. The first set starts under threshold/, (run) => middleOf(run[0]) < 0.95 && middleOf(run[1]) > 1],
  [/^The same effort next, in a light gear/, (run) => bandOf(run[0]) === 'vo2' && run[0].cadence! >= 95],
  [/^Easy for a minute\. The race starts fast/, is('anaerobic')],
  [/^The race speeds up again/, (run) => middleOf(run[0]) > 1.2],
  [/^The finish: one sprint of ten seconds/, sprintOf(10)],
  [/^Easy for a minute\. Then go to the target at once/, is('anaerobic')],
  [/^Second part next\. Same pattern/, (run) => middleOf(run[0]) > 1.2 && run[0].seconds === 20],
  [/^The last twelve minutes start soon/, (_, after) => after.findIndex((s) => /^cool/i.test(s.label ?? '')) === 27 && after.slice(0, 27).reduce((a, s) => a + s.seconds, 0) === 720],
  [/^Back to tempo in thirty seconds/, (run) => bandOf(run[0]) === 'tempo'],
  [/^Easy for a minute\. The race starts at a steady pace/, (run) => bandOf(run[0]) === 'tempo' && run[0].seconds >= 600],
  [/^The hill starts in thirty seconds/, (run) => run[0].label === 'The hill'],
  [/^The hill again\. This time it decides the race/, (run, after) => run[0].label === 'The hill' && after.filter((s) => s.label === 'The hill').length === 1],
  [/^The finish: a sprint of twelve seconds/, sprintOf(12)],
  [/^The climb starts in thirty seconds/, (run) => run[0].label === 'The climb' && steepens(run)],
  [/^Easy for a minute\. Then thirty-six minutes (against the clock|without a rest)/, (run) => run.reduce((a, s) => a + s.seconds, 0) === 36 * 60],
  [/^Easy for a minute\. Then you join the group/, (run) => run[0].label === 'At the front'],
  [/^Eight more turns, just like the first eight/, (run) => run.filter((s) => s.label === 'At the front').length === 8],
  [/^Shift up one gear, then stand/, (run) => run[0].label === 'Standing'],
  [/^Easy for a minute\. The first hill comes soon/, (run) => run[0].label === 'Short hill'],
  [/^The next hill is in sight/, (run) => run[0].label === 'Short hill'],
  [/^Easy for a minute\. Then the first ramp, in a big gear/, (run) => bandOf(run[0]) === 'threshold' && run[0].cadence === 60],
  [/^Easy for a minute\. The first of the two efforts is next/, (_, after) => efforts(after).length === 2],
  [/^The second effort is close/, (_, after) => efforts(after).length === 1],
  [/^Eight sprints next/, (_, after) => all(after, 8, (e) => !!e[0].allOut)],
  [/^Three short, hard efforts next/, (_, after) => { const e = efforts(after).slice(0, 3); return e.length === 3 && e.every((x) => x.length === 1 && x[0].seconds === 30 && bandOf(x[0]) === 'anaerobic') && after.slice(0, 6).every((s, i) => hard(s) === (i % 2 === 0)); }],
  [/^The hill is next\. Five minutes, over threshold/, is('vo2', 300)],
  [/^The climbs are next\. Start the first at threshold/, (run, after) => bandOf(run[0]) === 'threshold' && efforts(after).length > 1],
  [/^A sprint in thirty seconds, from a rolling start/, (run) => !!run[0].allOut && run[0].seconds <= 10],
  [/^A sprint next: eight seconds/, sprintOf(8, false)],
  [/^Sprint starts next/, (_, after) => all(after, 6, (e) => !!e[0].allOut)],
  [/^The next two are standing/, (_, after) => all(after, 4, (e) => !!e[0].allOut)],
  [/^The last two start seated/, (_, after) => all(after, 2, (e) => !!e[0].allOut)],
  [/^A longer sprint in twenty seconds/, (run, after) => !!run[0].allOut && efforts(after).every((e, i, es) => !i || e[0].seconds > es[i - 1][0].seconds)],
  [/^Easy for a minute\. Sprints come next, the shortest first/, (run, after) => !!run[0].allOut && efforts(after).every((e) => e[0].seconds >= run[0].seconds)],
  [/^Next: twelve minutes at tempo/, is('tempo', 720)],
  [/^Next: three minutes at threshold, just to feel it/, is('threshold', 180)],
  [/^Easy for a minute\. Sprints come first/, (run, after) => !!run[0].allOut && efforts(after).some((e) => !e[0].allOut)],
  [/^Next: threshold again, then a step down at a time/, (run) => bandOf(run[0]) === 'threshold' && run.length === 3 && run.every((s, i) => !i || middleOf(s) < middleOf(run[i - 1]))],
];

/** What is untrue in a "Next" line about the steps that follow it, or undefined. */
function wrong(text: string, after: WorkoutStep[]): string | undefined {
  const n = after.findIndex((s) => !hard(s)), run = after.slice(0, n < 0 ? after.length : n), total = run.reduce((a, s) => a + s.seconds, 0);
  if (!run.length) return 'no hard riding follows';
  const ls = lengths(text), first = run[0];
  const hand = BY_HAND.find(([re]) => re.test(text));
  if (hand) return hand[1](run, after) ? undefined : 'what follows is not so';
  const kind = (at: string, s: WorkoutStep) => { const k = KIND_WORDS.find(([re]) => re.test(at)); return !k || k[1].includes(bandOf(s)!); };
  const rounds = text.match(/^Next: (\d+) rounds of/);
  if (rounds) {
    const off = after[1];
    for (let r = 0; r < Number(rounds[1]); r++) if (after[2 * r]?.seconds !== ls[0] || !hard(after[2 * r]) || after[2 * r + 1]?.seconds !== ls[1] || hard(after[2 * r + 1])) return `round ${r + 1} is not so`;
    const more = after[2 * Number(rounds[1])];
    return off && more && hard(more) && more.seconds === ls[0] && after[2 * Number(rounds[1]) - 1].seconds < 60 ? 'more rounds follow' : undefined;
  }
  if (/^Next: a sprint/.test(text)) return first.allOut ? undefined : 'not a sprint';
  if (/^Next: a short, very hard effort\./.test(text)) return total <= 20 && middleOf(first) > 1.2 ? undefined : 'not a short, very hard effort';
  const build = text.match(/^Next: build your speed/);
  if (build) return first.seconds === ls[0] && run[1]?.allOut && run.length === 2 ? undefined : 'not a wind-up and a sprint';
  const efforts = text.match(/^Next: (\d) threshold efforts/);
  if (efforts) { let c = 0; after.forEach((s, i) => { if (hard(s) && !(i && hard(after[i - 1])) && bandOf(s) === 'threshold') c++; }); return c === Number(efforts[1]) ? undefined : `there are ${c}`; }
  if (/^Next: (\d+|a short)/.test(text)) {
    const changing = /that change between/.test(text), pushes = text.match(/ with (\w+) (short|one-minute) pushes/), starting = /without a rest, starting with/.test(text), then = /, then /.test(text) && !starting;
    if (changing) return ls[0] !== total ? `it lasts ${total} s` : run.every((s) => Math.abs(middleOf(s) - 1) <= 0.12) && run.some((s) => middleOf(s) > 1) && run.some((s) => middleOf(s) < 1) ? undefined : 'not over and under threshold';
    const targets = new Set(run.map((s) => middleOf(s).toFixed(3))).size;
    if (pushes) {
      const top = Math.max(...run.map(middleOf)), low = run.find((s) => middleOf(s) < top)!, tops = run.filter((s) => middleOf(s) === top);
      if (ls[0] !== total || targets !== 2 || tops.length !== NUMBER[pushes[1]] || (pushes[2] === 'one-minute') !== (tops[0].seconds === 60)) return 'the pushes are not so';
      return kind(text.replace(/^Next: .*?(minutes?|seconds) /, ''), low) ? undefined : 'another kind of effort';
    }
    if (starting) return ls[0] !== total ? `it lasts ${total} s` : (/a short, very hard/.test(text) ? first.seconds <= 20 : ls[1] === first.seconds) && targets > 1 ? undefined : 'it starts otherwise';
    if (then) {
      const short = /^Next: a short/.test(text), [x, y] = short ? [first.seconds, ls[0]] : [ls[0], ls[1]];
      if (run.length !== 2 || x !== first.seconds || (y ?? 15) !== run[1].seconds) return 'the two parts are not so';
      if (/a little easier/.test(text) && !(middleOf(run[1]) < middleOf(first))) return 'the second part is not easier';
      if (/a little harder/.test(text) && !(middleOf(run[1]) > middleOf(first))) return 'the second part is not harder';
      return undefined;
    }
    if (ls[0] !== total) return `it lasts ${total} s`;
    if (targets !== 1) return 'it changes on the way, and the line does not say so';
    const what = text.replace(/^Next: \d+( and a half)? (minutes?|seconds)( and \d+ seconds)? /, '');
    return kind(what.replace(/^at tempo/, 'of tempo'), first) ? undefined : `another kind of effort (${bandOf(first)})`;
  }
  // Lines written by hand for one of the twelve families.
  if (/^Next: tempo/.test(text)) return bandOf(first) === 'tempo' ? undefined : 'not tempo';
  if (/^(Next: sweet spot|Sweet spot next|Another sweet spot)/.test(text)) return bandOf(first) === 'sweetspot' ? undefined : 'not sweet spot';
  if (/^(Next: threshold|Another threshold)/.test(text)) return bandOf(first) === 'threshold' ? undefined : 'not threshold';
  if (/^Next: VO2max, two minutes/.test(text)) return bandOf(first) === 'vo2' && total === 120 ? undefined : 'not two minutes of VO2max';
  if (/^Sprint next: (\w+) seconds/.test(text)) return first.allOut && first.seconds === ls[0] ? undefined : 'not that sprint';
  if (/^Two short sprints to finish/.test(text)) return after.filter((s) => s.allOut).length === 2 ? undefined : 'not two sprints';
  if (/^Next hard start/.test(text)) return first.label === 'Hard start' ? undefined : 'no hard start';
  if (/^Next climb: seated/.test(text)) return first.label === 'Seated climb' ? undefined : 'no climb';
  if (/^Next set in thirty seconds. It starts with the easier part/.test(text)) return middleOf(first) < middleOf(run[1]) ? undefined : 'it starts with the harder part';
  if (/^Second set next/.test(text)) return first.seconds === 30 ? undefined : 'no set';
  if (/one minute hard, then hold threshold/.test(text)) return first.seconds === 60 && bandOf(run[1]) === 'threshold' ? undefined : 'not an attack';
  if (/^The finish is next: tempo, one harder minute, then the sprint/.test(text)) return bandOf(first) === 'tempo' && run[1].seconds === 60 && run[2].allOut ? undefined : 'not the finish';
  if (/^(Next effort in thirty seconds|Easy for a minute. The harder riding starts next|Easy. The race starts next)/.test(text)) return undefined;
  return 'a line this test does not know: add what makes it true';
}

describe('"Next" is true of the effort that follows', () => {
  it('in every ride, on the trainer and on the road', () => {
    const bad = new Set<string>();
    let seen = 0;
    each((w, v, tl) => tl.forEach((st, i) => {
      for (const text of new Set(said(st))) {
        const c = st.step.cues?.find((x) => x.text === text);
        if (!text || !(c?.kind === 'next' || /^Next\b/.test(text))) continue;
        seen++;
        // Drills with nothing hard in them say what comes next too: that the drill does.
        const after = tl[i + 1]?.step, drill = ([[/^The next set starts at 100 rpm/, 'Cadence 100'], [/^Spin-ups next/, 'Spin-up'], [/^Another spell of counted breathing/, 'Breathing to a count'], [/^The count again next/, 'Breathing to a count'], [/^Standing again next/, 'Standing'], [/^Zone 2 next/, 'Zone 2']] as const).find(([re]) => re.test(text));
        if (drill) { if (after?.label !== drill[1]) bad.add(`${w.name} (${w.id}), ${v}: "${text}" but ${after?.label} follows`); continue; }
        const no = wrong(text, tl.slice(i + 1).map((x) => x.step));
        if (no) bad.add(`${w.name} (${w.id}), ${v}: "${text}" ${no}`);
      }
    }));
    expect(seen).toBeGreaterThan(1000);
    expect([...bad]).toEqual([]);
  }, 60_000);
  it('gives the whole effort, to the half minute, and says how it changes', () => {
    const s = (seconds: number, x: number, o: Partial<WorkoutStep> = {}): WorkoutStep => ({ kind: 'step', seconds, intensity: x, ...o });
    expect(effortWords([s(720, 0.805), s(480, 0.805)])).toBe('20 minutes of tempo');
    expect(effortWords([s(570, 0.92)])).toBe('9 and a half minutes of sweet spot');
    expect(effortWords([s(60, 1.18), s(240, 1.075)])).toBe('1 hard minute, then 4 minutes a little easier');
    expect(effortWords([s(45, 0.75), s(15, 1.8, { allOut: true })])).toBe('build your speed for 45 seconds, then sprint all out');
    expect(effortWords([s(120, 0.93), s(60, 1.045), s(120, 0.93), s(60, 1.045)])).toBe('6 minutes that change between a little under and a little over threshold');
    expect(effortWords([s(285, 0.895), s(15, 1.35), s(285, 0.895), s(15, 1.35)])).toBe('10 minutes of sweet spot with two short pushes');
    expect(effortWords([s(60, 1.3), s(480, 0.975), s(30, 1.7)])).toBe('9 and a half minutes without a rest, starting with 1 minute well over threshold');
    expect(nextWords([s(30, 1.19)], { times: 10, off: 30 })).toBe('Next: 10 rounds of 30 seconds hard and 30 seconds easy. Settle your breathing now.');
    expect([30, 60, 75, 90, 150, 285].map(mins)).toEqual(['30 seconds', '1 minute', '1 minute and 15 seconds', '90 seconds', '2 and a half minutes', '4 minutes and 45 seconds']);
  });
  it('on the road, steps joined into one are announced as one', () => {
    for (const [id, m] of [['lib-vo2-4x5', 5], ['in-vo2-4x4', 4]] as const) {
      const w = rides.find((x) => x.id === id)!;
      const lines = (v: Where) => new Set(timeline(w, v).flatMap((st) => said(st)).filter((t) => /VO2max effort|1 hard minute/.test(t)));
      expect([...lines('outdoor')]).toEqual([`Next: ${m} minutes at VO2max effort. Settle your breathing now.`]);
      expect([...lines('trainer')]).toEqual([`Next: 1 hard minute, then ${m - 1} minutes a little easier. Settle your breathing now.`]);
    }
  });
});

describe('"why" is about the ride’s main work', () => {
  const GENERAL: Array<[RegExp, System]> = [
    [/^Short, very hard efforts train your speed/, 'sprint'], [/^This trains the power to close a gap/, 'anaerobic'], [/^These hard efforts train your body to use more oxygen/, 'vo2'],
    [/^Threshold riding trains/, 'threshold'], [/^Sweet spot trains/, 'sweetspot'], [/^Tempo builds endurance/, 'tempo'], [/^Steady, easy riding builds/, 'endurance'],
  ];
  it('in every ride that says it, and it is said before or during that work, never at a lift in the warm-up', () => {
    const bad: string[] = [];
    let seen = 0;
    each((w, v, tl) => {
      const main = mainWork(w)!;
      tl.forEach((st, i) => { for (const t of new Set(said(st))) {
        const about = GENERAL.find(([re]) => re.test(t));
        if (!about) continue;
        seen++;
        if (about[1] !== main) bad.push(`${w.id} ${v}: "${t}" but the ride is for ${main}`);
        const next = [st, ...tl.slice(i + 1)].map((x) => x.step).find((s) => (main === 'endurance' ? bandOf(s) === main : hard(s)));
        if (!next || /pickup|warm/i.test(next.label ?? '')) bad.push(`${w.id} ${v}: "${t}" is said before ${next?.label ?? 'nothing'}`);
      } });
    });
    expect(seen).toBeGreaterThan(300);
    expect(bad).toEqual([]);
  }, 60_000);
  it('the main work is measured, and a few hard minutes in a ride of another kind do not name it', () => {
    const of = (id: string) => mainWork(rides.find((w) => w.id === id)!);
    expect([of('trail-ss-3x10'), of('trail-long-360'), of('trail-vo2-4x4'), of('trail-tempo-40'), of('in-vo2-hard-start'), of('b2-sprint-flying'), of('b2-ou-3x12'), of('in-ss-bursts')]).toEqual(['sweetspot', 'endurance', 'vo2', 'tempo', 'vo2', 'sprint', 'threshold', 'sweetspot']);
    for (const w of rides) { const m = mainWork(w); if (m) expect(trainsOf(w).counted, w.id).toContain(m); }
  });
});

describe('every written cue is shown', () => {
  it('for ten seconds, or to the end of a shorter step, in at least one round', () => {
    const bad = new Set<string>();
    each((w, v, tl) => {
      const heard = new Map<object, number>();
      for (const st of tl) {
        const lines = said(st), at = (c: { at: number }) => (c.at >= 0 ? c.at : st.seconds + c.at);
        for (const c of st.step.cues ?? []) {
          if (c.rep === 'last' ? st.rep !== st.reps : c.rep != null && c.rep !== st.rep) { if (!heard.has(c)) heard.set(c, 0); continue; }
          const n = lines.filter((t, i) => t === c.text && i >= at(c)).length;
          heard.set(c, Math.max(heard.get(c) ?? 0, n >= Math.min(10, st.seconds) || (at(c) >= 0 && n >= st.seconds - at(c) && n >= 5) ? 1 : 0));
        }
        for (const c of st.step.cues ?? []) if (!heard.get(c)) heard.set(c, 0);
      }
      const where = new Map(tl.flatMap((st) => (st.step.cues ?? []).map((c) => [c, st.name] as const)));
      for (const [c, n] of heard) if (!n) bad.add(`${w.name} (${w.id}), ${v}, ${where.get(c as never)}: "${(c as { text: string }).text}"`);
    });
    expect([...bad]).toEqual([]);
  }, 60_000);
  it('every sprint says "Sprint!" as it begins, or how to start it, and nothing covers that', () => {
    const bad = new Set<string>();
    let seen = 0;
    each((w, v, tl) => tl.forEach((st) => {
      if (!st.step.allOut) return;
      seen++;
      const first = said(st)[0];
      if (!/sprint|^(seated|standing|start seated|the last one)\b.*!|all[- ]out|as hard as you can/i.test(first)) bad.add(`${w.name} (${w.id}), ${v}, round ${st.rep}: "${first}"`);
    }));
    expect(seen).toBeGreaterThan(200);
    expect([...bad]).toEqual([]);
  }, 60_000);
  it('two cues for one moment of a step: the one for a particular round takes the other’s place there', () => {
    const bad: string[] = [];
    for (const w of rides) for (const v of versions) for (const b of rideVersion(w, v).blocks) for (const s of b.kind === 'step' ? [b] : b.steps) {
      const cs = (s.cues ?? []).map((c) => ({ ...c, t: c.at >= 0 ? c.at : s.seconds + c.at }));
      cs.forEach((a, i) => cs.slice(i + 1).forEach((b2) => { if (a.t === b2.t && (a.rep ?? 'all') === (b2.rep ?? 'all')) bad.push(`${w.id}: "${a.text}" and "${b2.text}"`); }));
    }
    expect(bad).toEqual([]);
  });
  it('"the last one" is said only when nothing like it follows', () => {
    const bad = new Set<string>();
    each((w, v, tl) => tl.forEach((st, i) => {
      if (!hard(st.step)) return;
      for (const t of new Set(said(st))) if (/^(The )?(very )?last one\b(?! of the set)/i.test(t) || /^The last sprint\b/.test(t)) {
        const more = tl.slice(i + 1).find((x) => hard(x.step) && (/sprint/.test(t) ? x.step.allOut : true) && !hard(tl[x.index - 1].step));
        if (more) bad.add(`${w.name} (${w.id}), ${v}: "${t}" and then ${more.name}`);
      }
    }));
    expect([...bad]).toEqual([]);
  }, 60_000);
});

describe('the two 20-minute FTP tests', () => {
  it('say on the page and in the ride that the trainer lets go, and never ask for an all-out twenty minutes', () => {
    for (const id of ['lib-20min', 'trail-20min-test']) {
      const w = LIBRARY.find((x) => x.id === id)!;
      const at = (v: Where, t: number) => cueAt(timeline(w, v).find((s) => s.seconds === 1200)!, t);
      expect(w.purpose, id).toMatch(/the highest power you can hold evenly for the whole of it.*trainer lets go/s);
      expect(at('trainer', 0), id).toBe('The test: the highest power you can hold evenly for the whole 20 minutes.');
      expect(at('trainer', 30), id).toMatch(/^The trainer has let go\. Set the power yourself/);
      expect(at('outdoor', 30), id).not.toMatch(/trainer/);
      expect(JSON.stringify(w), id).not.toMatch(/all[- ]out|as hard as you can/i);
    }
  });
});
