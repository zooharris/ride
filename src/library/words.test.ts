import { describe, expect, it } from 'vitest';
import readme from '../../README.md?raw';
import { LESSONS, CUE_MAX } from './cueKinds';
import { flattenSteps } from '../engine/workout';
import { LIBRARY } from './workouts';
import type { Workout, WorkoutBlock } from '../engine/types';

/** Every source file a rider can read text from. */
const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const all = Object.entries(sources).map(([p, s]) => ({ p: p.replace(/^\.\.\//, 'src/').replace(/^\.\//, 'src/library/'), s }));
const readFile = (p: string) => all.find((x) => x.p === p)!.s;

describe('words that assume one rider (12 Nov 2026)', () => {
  it('no text says "masters rider", except the plan’s sentence to a rider on masters recovery', () => {
    const hits = all.flatMap(({ p, s }) => s.split('\n').map((l, i) => ({ p, i, l })).filter((x) => /masters riders?\b/i.test(x.l)));
    expect(hits.map((h) => h.p)).toEqual(['src/engine/planner.ts']);
    expect(hits[0].l).toMatch(/masters \? ', which suits a masters rider'/);
  });
  it('the read-me, Help and the Feet and ankles routine', () => {
    expect(readme).not.toMatch(/masters riders/);
    const help = all.find((x) => x.p.endsWith('Help.tsx'))!.s;
    expect(help).not.toMatch(/from the Edge/);
    expect(all.find((x) => x.p.endsWith('library/sessions.ts'))!.s).toMatch(/cramp late in a long ride/);
  });
  it('the coach’s day follows the device’s way of writing dates', () => {
    for (const f of ['src/ui/judgeService.ts', 'src/engine/dayJudge.ts']) expect(readFile(f)).not.toMatch(/'en-US'/);
    // A British and a German device write the day their own way.
    expect(new Date('2026-11-12T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })).toBe('Thursday 12 November');
    expect(new Date('2026-11-12T00:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })).toBe('Donnerstag, 12. November');
  });
});

/**
 * Every Library ride speaks to a rider new to training (24 Dec 2026): no training jargon, no shorthand for the science, no
 * slang, no metaphor for the body. A name another company owns is never here either.
 */
describe('the Library’s rides are in plain English', () => {
  const AVOID = [/glycogen/i, /lactate/i, /neuro-?muscular/i, /decoupl/i, /mitochondri/i, /capillar/i, /\baerobic\b/i, /\bmuscular\b/i, /stroke volume/i, /oxygen uptake/i, /energy system/i, /\bdurability\b/i,
    /\bblocks?\b/i, /\bprogressions?\b/i, /\bstaple\b/i, /\bpolari[sz]ed\b/i, /\bengines?\b/i, /\bmatches\b/i, /\bburn/i, /\bred zone\b/i, /\btop end\b/i, /\bbunch\b/i, /\bfull gas\b/i, /\bempty (it|the)\b/i, /\bprimer\b/i, /\bblow\b/i,
    /\bTSS\b/, /\bNP\b/, /\bIF\b/, /intensity factor/i, /training stress/i, /efficiency factor/i,
    /once a week|(this|last|every|any) week\b|(build|base|recovery) week/i];
  const rides = LIBRARY.filter((w) => w.kind === 'ride');
  const spoken = (blocks: WorkoutBlock[]): string[] => blocks.flatMap((b) => [b.label ?? '', ...(b.kind === 'step' ? [b] : b.steps).flatMap((s) => [s.label ?? '', ...(s.cues ?? []).map((c) => c.text)])]);
  const texts = (w: Workout): string[] => [w.name, w.subtitle ?? '', w.purpose, w.physiology ?? '', w.why ?? '', w.levelChange ?? '', w.indoorWhy ?? '', ...spoken(w.blocks), ...spoken(w.road ?? [])];
  const found = (list: string[]) => list.flatMap((t) => AVOID.filter((re) => re.test(t)).map((re) => `${re.source}: ${t}`));

  it('no name, description, reason, label or cue uses a word a new rider could not follow', () => {
    expect(rides).toHaveLength(350);
    expect(rides.flatMap((w) => found(texts(w)).map((x) => `${w.id} ${x}`))).toEqual([]);
    expect(found(LESSONS)).toEqual([]);
  });
  it('the check finds what it is for', () => {
    for (const t of ['Aerobic durability and glycogen sparing; the decoupling test ride.', 'Muscular endurance at moderate strain.', 'the staple of a base block', 'top of the VO2max progression', 'Easy riding builds the engine.']) expect(found([t]), t).not.toEqual([]);
  });
  /** One word for one thing across the Library (24 Dec 2026): what is not written, and what is written for it. */
  const ONE_WORD: Array<[RegExp, string]> = [
    [/\bsurges?\b|\bkicks?\b/i, 'push: a short harder spell inside a firm effort'], [/tempo touch/i, 'spell of tempo'], [/criss-?cross/i, 'over-unders'],
    [/quick feet|high cadence/i, 'quick pedaling'], [/rehearsal/i, 'simulation'], [/descending/i, 'shorter each time'], [/\bforce\b/i, 'low cadence'],
    [/\bZ2\b/, 'zone 2'], [/Sweet Spot|Over-Unders/, 'Sweet spot, Over-unders'], [/\d x \d/, '×'], [/'/, 'a curly apostrophe'], [/legs only/i, 'very light'],
    [/breathing (about )?as hard as you can/i, 'breathing very hard'], [/hard from the start/i, 'go to the target at once'],
    [/pedall|colour|metres?\b|programme|centre|\btyre|organis|recognis|favour|\bgrey|practise/i, 'American spelling'],
  ];
  it('each thing has one name, and the spelling is American', () => {
    const bad = rides.flatMap((w) => texts(w).flatMap((t) => ONE_WORD.filter(([re]) => re.test(t)).map(([, use]) => `${w.id}: "${t}" (write: ${use})`)));
    // A burst is a push too, except in the one ride made of nothing else, micro-bursts.
    for (const w of rides) if (w.id !== 'b2-microburst') for (const t of texts(w)) if (/\bbursts?\b/i.test(t)) bad.push(`${w.id}: "${t}" (write: push)`);
    for (const l of LESSONS) if (/'/.test(l)) bad.push(l);
    expect([...new Set(bad)]).toEqual([]);
  });
  it('every hard step has something to say', () => {
    const silent = rides.filter((w) => w.family !== 'test').flatMap((w) => [...w.blocks, ...(w.road ?? [])].flatMap((b) => (b.kind === 'step' ? [b] : b.steps)).filter((s) => (s.allOut || s.intensity >= 0.75) && !s.cues?.length).map((s) => `${w.id} ${s.label}`));
    expect(silent).toEqual([]);
  });
  it('what a ride develops is a sentence, and no two rides of the Library’s own say the same', () => {
    const own = rides.filter((w) => !w.id.startsWith('g-')).map((w) => w.physiology ?? '');
    for (const w of rides) { expect(w.physiology, w.id).toMatch(/^[A-Z].*\.$/); expect(w.physiology!.split(' ').length, w.id).toBeGreaterThanOrEqual(9); expect(w.physiology, w.id).not.toContain(';'); }
    expect(new Set(own).size).toBe(own.length);
  });
  it('a VO2max ride held just above threshold says so: nobody is told it is as hard as riding gets (24 Dec 2026)', () => {
    let gentle = 0;
    for (const w of rides.filter((x) => x.family === 'vo2max')) {
      const hard = flattenSteps(w.blocks).filter((s) => s.intensity > 1);
      if (!hard.length || Math.max(...hard.map((s) => (s.intensity + (s.intensityHigh ?? s.intensity)) / 2)) > 1.085 || Math.max(...hard.map((s) => s.seconds)) > 180) continue;
      gentle++;
      for (const t of texts(w)) expect(t.replace(/No single effort is very hard/, ''), w.id).not.toMatch(/very hard|as hard as you can|only a word or two|far above/i);
    }
    expect(gentle).toBe(17);
  });
  it('a rider is told to go all out only on a ride with a sprint in it, and every cue is short enough', () => {
    for (const w of rides) {
      const sprints = [...flattenSteps(w.blocks), ...flattenSteps(w.road ?? [])].some((s) => s.allOut);
      if (!sprints) for (const t of texts(w)) expect(t.replace(/not all out/g, ''), w.id).not.toMatch(/all[- ]out|everything you have|flat out/i);
      for (const b of [...w.blocks, ...(w.road ?? [])]) for (const s of b.kind === 'step' ? [b] : b.steps) for (const c of s.cues ?? []) {
        expect(c.text.length, c.text).toBeLessThanOrEqual(CUE_MAX);
        if (!s.allOut) expect(c.text.replace(/not as hard as you can|as hard as you can hold/gi, ''), `${w.id} ${s.label}`).not.toMatch(/as hard as you can|^Sprint!/i);
      }
    }
  });
});
