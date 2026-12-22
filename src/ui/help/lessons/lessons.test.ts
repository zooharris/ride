import { describe, expect, it } from 'vitest';
import { fastSeconds, holdWords, slowSeconds } from '../../../engine/stc';
import { GLOSSARY } from '../../glossary';
import { articleFor, TOPICS } from '../articles';
import { reference } from '../reference';
import { matches } from '../search';
import { DELAYED, figuresOf, holdOf, MISSES, MISSES_FROM, recoveryAt, recoveryAtPower, REST_POWERS, RIDER, SPRINTS, TESTS } from './figures';
import { DO_THIS, LESSONS } from './lessons';
import { lessonText } from './text';

/** The lessons of "Understand your numbers" (Build 1, Stage 5a): their shape, their wording, and that every figure in the words is the app's own. */
const read = LESSONS.map((l) => ({ l, ...lessonText(l) }));
const of = (id: string) => read.find((x) => x.l.id === id)!.text;

describe('the lessons', () => {
  it('stand in their own topic, straight after Your training, in order', () => {
    expect(TOPICS.map((t) => t.id).slice(1, 3)).toEqual(['training', 'numbers']);
    expect(LESSONS.map((l) => l.lesson)).toEqual([1, 2, 3, 4, 5, 8]);
  });
  it('each has a length for teaching, diagrams with captions, and closes with what to do', () => {
    for (const x of read) {
      expect(x.words, x.l.id).toBeGreaterThanOrEqual(700);
      expect(x.words, x.l.id).toBeLessThanOrEqual(1200);
      expect(x.diagrams, x.l.id).toBeGreaterThanOrEqual(1);
      expect(x.captions.every((c) => c.length > 30), x.l.id).toBe(true);
      expect(x.headings.at(-1), x.l.id).toBe(DO_THIS);
    }
  });
  it('each leads on to lessons and to glossary entries that are found', () => {
    const numbers = reference().find((r) => r.id === 'numbers')!.body;
    for (const l of LESSONS) {
      expect((l.related ?? []).every((r) => articleFor(r)?.lesson), l.id).toBe(true);
      for (const t of l.terms!) { expect(matches(numbers, t.toLowerCase()), t).toBeGreaterThan(0); expect(Object.values(GLOSSARY).some((g) => g.term.toLowerCase().includes(t.toLowerCase())), t).toBe(true); }
    }
  });
  it('use no figure of speech, voice or claim the writing standard rules out', () => {
    for (const x of read) expect(x.text.replaceAll('“How long can I hold…?”', '').match(/\b(batter(y|ies)|tank|bank account|matches|fuel gauge|GoldenCheetah|the standard (measure|figure|metric)|I|my|we’re|let’s)\b|\?/g), x.l.id).toBeNull();
  });
});

describe('the figures in the lessons are the app’s own', () => {
  it('times above FTP', () => {
    expect([330, 300, 280, 270, 288, 268].map((w) => holdWords(holdOf(w)))).toEqual(['3:20', '5:40', '10:50', '19:50', '7:55', '23:50']);
    expect([holdWords(holdOf(300, 8400)), holdWords(holdOf(300, 22000))]).toEqual(['3:20', '8:45']);
    expect(of('stc')).toContain('10 minutes and 50 seconds'); expect(of('stc')).toContain('about 8 minutes and 45 seconds');
  });
  it('the two test days come out equal at the rider’s FTP', () => {
    const above = TESTS.ramp.watts.reduce((a, w) => a + Math.max(0, w - RIDER.ftp), 0);
    expect(Math.abs(above - RIDER.stc)).toBeLessThan(100);
    expect(Math.abs((TESTS.effort - RIDER.ftp) * TESTS.first - RIDER.stc)).toBeLessThan(20);
  });
  it('recovery', () => {
    const p = (b: number, s: number[]) => s.map((t) => Math.round(recoveryAt(t, b).all * 100));
    expect(p(0.6, [60, 180, 360, 900])).toEqual([46, 60, 72, 91]);
    expect(p(0.75, [60, 180, 600])).toEqual([64, 75, 89]); expect(p(0.45, [60, 180, 600])).toEqual([29, 45, 76]);
    expect(Math.round(recoveryAt(900, 0.6).fast * 100)).toBe(42);
    expect(REST_POWERS).toEqual([77, 155, 219]);
    for (const [t, want] of [[180, [62, 57, 46]], [600, [85, 78, 54]]] as const) expect(REST_POWERS.map((w) => Math.round(recoveryAtPower(t, w) * 100))).toEqual(want);
    // The time constants at 30%, 60% and 85% of FTP, in seconds and minutes.
    expect([70, 40, 15].map((d) => Math.round(fastSeconds(d)))).toEqual([17, 26, 37]);
    expect([70, 40, 15].map((d) => Math.round(slowSeconds(d) / 6) / 10)).toEqual([7.3, 10.5, 45.5]);
    const t = of('stc-recovery');
    for (const w of ['62% of the STC is back at 77 watts, 57% at 155 watts and 46% at 219 watts', '85%, 78% and 54%', 'about 46% is back', '72% after 6 minutes and 91% after 15', '64% and 29%', '89% and 76%']) expect(t).toContain(w);
    expect(t).not.toMatch(/straight-line|Skiba|equally easy/);
  });
  it('Effective Power’s worked example', () => {
    expect(figuresOf(SPRINTS)).toEqual({ average: 200, weighted: 241, effective: 202 });
    expect(DELAYED[119]).toBeLessThan(300); expect(DELAYED[509]).toBeGreaterThan(275);
  });
  it('the spread of misses holds every rider, and agrees with the words', () => {
    const share = (from: number, to: number) => MISSES.reduce((a, v, i) => a + (MISSES_FROM + i >= from && MISSES_FROM + i < to ? v : 0), 0);
    expect(share(0, 200)).toBeCloseTo(100, 0);
    expect(share(98, 102)).toBeGreaterThan(39); expect(share(98, 102)).toBeLessThan(42);
    expect(100 - share(95, 105)).toBeGreaterThan(15.5); expect(100 - share(95, 105)).toBeLessThan(17.5);
    expect(share(0, 95)).toBeGreaterThan(5 * share(105, 200));
  });
});
