import 'fake-indexeddb/auto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The coach's gate for Apple Health (11 Dec 2026, brief section 5). This file fails the build if anything from Apple
 * Health reaches the coach with the rider's answer no, unanswered, or given for another provider: a reading itself,
 * an activity, or a number worked out from one (readiness, fitness, a trend).
 */
const sent: Array<{ url: string; body: string }> = [];
vi.mock('../shell', async (orig) => ({
  ...(await orig<typeof import('../shell')>()),
  serviceFetch: async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: String(init?.body ?? '') });
    const isList = /\/models/.test(String(url));
    return new Response(JSON.stringify(isList ? { data: [] } : { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }), { status: 200, headers: { 'content-type': 'application/json' } });
  },
}));

import { db, setSetting } from '../data/db';
import { healthSource, takeReadings } from '../data/sources';
import { answerHealth, coachSharesHealth, COACH_HEALTH, forCoach, healthQuestionDue, shares, WITHHELD_NOTE } from './gate';
import { complete } from './llm';
import { buildPacket } from './packet';
import { judgeInputs } from '../ui/judgeService';
import { loadAppData } from '../ui/store';
import { today, addDays } from '../engine/load';
import type { Ride } from '../engine/types';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
// Numbers no other reading here has, so they can be looked for in what the coach is sent.
const HRV = 123, RHR = 37, SPO2 = 91;
const HRV_SEEN = /HRV[^\n]{0,60}\b12[345]\b/, RHR_SEEN = /[Rr]esting (HR|heart rate)[^\n]{0,60}\b3[78]\b/;
const healthRide: Ride = { id: 'h1', date: addDays(T, -1), startTime: `${addDays(T, -1)}T07:00:00`, name: 'Evening Zwiftless Spin', type: 'Ride', sport: 'ride', seconds: 4321, tss: 77, averageHr: 141, health: 'Apple Watch', source: 'file' };

async function setUp(): Promise<void> {
  await db.delete(); await db.open();
  await db.profile.put({ id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 70, basis: 'power', masters: false, units: 'metric', rideDays: [1, 3, 5], hoursPerWeek: 6 } as never);
  // Four weeks of Apple Watch mornings, and this morning, all from Apple Health.
  const days = Array.from({ length: 29 }, (_, i) => ({ date: addDays(T, -i), hrv: HRV + (i % 3), restingHr: RHR + (i % 2), spO2: SPO2 }));
  await takeReadings(healthSource('Apple Watch'), days);
  await db.rides.put(healthRide);
  await setSetting('coachKey', 'sk-ant-test-key-0000000000000000');
  await setSetting('coachProvider', 'anthropic');
}

const packetText = async () => buildPacket((await judgeInputs(await loadAppData())).packet);

describe('the answer', () => {
  it('counts only as a yes given for the provider in use now; unanswered is no', () => {
    expect(shares(null, 'anthropic')).toBe(false);
    expect(shares({ answer: 'no', at: 'x', provider: 'anthropic' }, 'anthropic')).toBe(false);
    expect(shares({ answer: 'yes', at: 'x', provider: 'anthropic' }, 'anthropic')).toBe(true);
    expect(shares({ answer: 'yes', at: 'x', provider: 'anthropic' }, 'openai')).toBe(false);
  });
});

describe('what the coach is sent', () => {
  beforeEach(setUp);

  it('unanswered: no Apple Health reading, activity or number worked out from them', async () => {
    expect(await coachSharesHealth()).toBe(false);
    const text = await packetText();
    expect(text).not.toMatch(HRV_SEEN);
    expect(text).not.toMatch(RHR_SEEN);
    expect(text).not.toMatch(/oxygen/i);
    expect(text).not.toContain(healthRide.name);
    expect(text).not.toContain('4321');
    // Readiness is worked out for the coach from what is left: no overnight inputs at all.
    const inputs = await judgeInputs(await loadAppData());
    expect(JSON.stringify(inputs.packet)).not.toMatch(/"HRV"|Resting HR/);
  });

  it('answered no: the same', async () => {
    await answerHealth('no', 'anthropic');
    const text = await packetText();
    expect(text).not.toMatch(HRV_SEEN);
    expect(text).not.toContain(healthRide.name);
  });

  it('answered yes: the readings and the activity are there', async () => {
    await answerHealth('yes', 'anthropic');
    const text = await packetText();
    expect(text).toMatch(HRV_SEEN);
    expect(text).toContain(healthRide.name);
  });

  it('a change of provider asks again, and until then counts as no', async () => {
    await answerHealth('yes', 'anthropic');
    await setSetting('coachProvider', 'openai');
    expect(await coachSharesHealth()).toBe(false);
    expect(await packetText()).not.toMatch(HRV_SEEN);
    expect(await healthQuestionDue()).toMatchObject({ provider: 'openai', name: 'OpenAI' });
  });

  it('every request tells the coach the readings are not shared, unless the answer is yes', async () => {
    sent.length = 0;
    await complete({ provider: 'anthropic', key: 'k', model: 'claude-x' }, { system: 'You are a coach.', messages: [{ role: 'user', content: 'hi' }], maxTokens: 100 });
    expect(sent.at(-1)!.body).toContain(WITHHELD_NOTE.slice(0, 60));
    await answerHealth('yes', 'anthropic');
    await complete({ provider: 'anthropic', key: 'k', model: 'claude-x' }, { system: 'You are a coach.', messages: [{ role: 'user', content: 'hi' }], maxTokens: 100 });
    expect(sent.at(-1)!.body).not.toContain(WITHHELD_NOTE.slice(0, 60));
  });

  it('the question is due once both are true, and not again once answered', async () => {
    await setSetting('healthRead', true);
    expect(await healthQuestionDue()).toMatchObject({ provider: 'anthropic', name: 'Anthropic' });
    await answerHealth('no', 'anthropic');
    expect(await healthQuestionDue()).toBeNull();
    expect((await db.settings.get(COACH_HEALTH))!.value).toMatchObject({ answer: 'no', provider: 'anthropic' });
    await setSetting('coachKey', '');
    await db.settings.delete(COACH_HEALTH);
    expect(await healthQuestionDue()).toBeNull();
  });

  it('forCoach leaves data with nothing from Apple Health as it is', async () => {
    const d = { rides: [{ ...healthRide, health: undefined }], wellness: [{ date: T, hrv: 50, from: { hrv: 'garmin' } }] };
    expect(forCoach(d, false)).toBe(d);
  });
});

/**
 * No second path: every file that sends anything to the coach is listed here with the place it passes the gate. A new
 * caller fails this test until it is added, with its gate.
 */
describe('one gate', () => {
  const SENDERS = /\b(dailyNote|askCoach|judgeDay|askThreshold|writeProgress|askProgress|askProgressCard|askAboutChart|askActivityPart|aiCues|complete)\s*\(/;
  const GATED: Record<string, RegExp> = {
    'src/ui/CoachPanel.tsx': /judgeInputs\(/,                  // its context is coachContext's (below); its packet by judgeInputs
    'src/ui/judgeService.ts': /data = await coachView\(data\)/,
    'src/ui/thresholdService.ts': /loadEvidence\(await coachView\(data\)\)/,
    'src/ui/ProgressCoach.tsx': /./,                           // given the gated data and facts by Progress (below)
    'src/ui/screens/Progress.tsx': /forCoach\(data, shares\)[\s\S]*coachView\(data\)/,
    'src/ui/partCoach.ts': /partAllowed\(activityId\)/,
    'src/ui/screens/Player.tsx': /coachSharesHealth\(\)\) \? history : historyNoHealth/,
    'src/coach/claude.ts': /./, 'src/coach/rideCues.ts': /./, 'src/coach/llm.ts': /gateNote\(\)/,
  };
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  it('every sender is known, and passes the gate', () => {
    const files = walk('src').filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const senders = files.filter((f) => {
      const text = readFileSync(f, 'utf8');
      return /from '(\.\.\/)+coach\/(claude|rideCues|llm)'|from '\.\/(claude|rideCues|llm)'/.test(text) && SENDERS.test(text.replace(/\/\/.*$/gm, ''));
    }).map((f) => f.replace(/\\/g, '/'));
    expect(senders.filter((f) => !GATED[f])).toEqual([]);
    for (const f of senders) expect(readFileSync(f, 'utf8'), f).toMatch(GATED[f]);
  });
  it('Today, Progress and the Lab give their coach only what passed the gate', () => {
    const read = (f: string) => readFileSync(f, 'utf8');
    expect(read('src/ui/screens/Today.tsx')).toMatch(/const coachCtx = coachContext\(data, coachShares, date, active\);/);
    expect(read('src/ui/coachContext.ts')).toMatch(/const given = forCoach\(data, shares\);/);
    expect(read('src/ui/coachContext.ts')).not.toMatch(/data\.(rides|wellness|ridesAll)\b/);
    // Every page that has the coach's words on it hands over what coachPage gave it, and nothing else.
    const pages = walk('src').filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && /[^n] useProgressCoach\(\{/.test(read(f)));
    expect(pages.sort()).toEqual(['src/ui/lab/useLab.ts', 'src/ui/screens/Progress.tsx']);
    for (const f of pages) expect(read(f), f).toMatch(/useProgressCoach\(\{ data: given\.data, range, from: given\.from, to(: t)?, facts: given\.facts, mayUse: given\.mayUse \}\)/);
  });
});
