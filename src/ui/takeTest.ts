/**
 * The one way a number leaves a fitness test and becomes the rider's own (24 Dec 2026). Every test's result goes through
 * takeFromTest, whatever the test: it asks first when the test was ridden by the made-up rider of a practice ride, marks
 * the number as coming from one, and remembers what was there before, so that discarding the ride can put it back. No
 * screen calls the services beneath it (ui/takeTest.test holds them to that), so a new kind of test cannot leave the
 * question out, as the 20-minute test did.
 */
import { riderProfile, saveProfile, setSetting } from '../data/db';
import { inBackground } from '../data/background';
import { readHistory, readStc, refreshThresholds, writeHistory, writeStc } from '../data/thresholds';
import { today } from '../engine/load';
import { isUnknown } from '../engine/known';
import { practiceAsk, practiceTest, testNameOf } from '../engine/practice';
import type { StcHistory } from '../engine/stc';
import { FTP_HISTORY, LTHR_HISTORY } from '../engine/thresholdCtx';
import { EMPTY_HISTORY, withEntry, withoutEntry, type ThresholdEntry } from '../engine/thresholdHistory';
import type { Profile, UnsureNumber } from '../engine/types';
import type { TestResult } from '../player/tests';
import { startChangeOver } from '../sync/syncService';
import { ask } from './ask';
import { notify } from './store';
import { takeStcTest } from './stcService';
import { applyZones, takeThreshold, type BreathPatch } from './testService';

/** What the rider takes from a test's result. */
export type Take =
  | { what: 'ftp' }
  | { what: 'lthr'; /** The figure on the button: the test's own, or a ramp's heart rate at its FTP. */ bpm: number }
  | { what: 'zones'; power?: number[]; hr?: number[]; breath?: BreathPatch }
  | { what: 'vt2'; vt2Ve: number }
  | { what: 'stc' };

/** What would follow the number, said before a practice ride's is used. */
const FOLLOWS: Record<Take['what'], string> = {
  ftp: 'Your FTP, zones and every ride’s targets would follow them. You can change your FTP back in Settings, Thresholds and zones.',
  lthr: 'Your heart-rate zones and targets would follow them. You can change your threshold heart rate back in Settings, Thresholds and zones.',
  zones: 'Your zones, and every ride’s targets, would follow them.',
  vt2: 'Your breathing zones would follow them.',
  stc: 'Your FTP, zones and every ride’s targets would follow them. You can change your FTP back, and remove the STC, in Settings, Thresholds and zones.',
};

/** The rider's numbers a test can change. */
const NUMBERS = ['ftp', 'ftpSetOn', 'lthr', 'lthrSetOn', 'powerZoneMode', 'powerZonePcts', 'powerZoneWatts', 'hrZoneMode', 'hrZonePcts', 'hrZoneTops',
  'vt1Ve', 'vt2Ve', 'breathSetOn', 'breathZoneMode', 'breathZonePcts', 'breathZoneTops'] as const;
type NumberKey = typeof NUMBERS[number];

/** How things stood before anything was taken from a test, and what was taken: kept with the result until the ride is saved. */
export interface BeforeTest {
  day: string;
  profile: Partial<Profile>;
  unknown: UnsureNumber[];
  entries: { ftp?: ThresholdEntry; lthr?: ThresholdEntry };
  stc?: StcHistory;
  taken: Partial<Profile>;
  tookStc?: boolean;
}

const pickNumbers = (p: Profile): Partial<Profile> => Object.fromEntries(NUMBERS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])) as Partial<Profile>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function standing(p: Profile, day: string): Promise<BeforeTest> {
  const [ftp, lthr, stc] = await Promise.all([readHistory(FTP_HISTORY), readHistory(LTHR_HISTORY), readStc()]);
  return {
    day, profile: pickNumbers(p), unknown: (['ftp', 'lthr'] as const).filter((k) => isUnknown(p, k)),
    entries: { ftp: ftp?.entries.find((e) => e.from === day), lthr: lthr?.entries.find((e) => e.from === day) }, ...(stc ? { stc } : {}), taken: {},
  };
}

/**
 * Take a number, or the zones, from a test. Undefined when the rider, asked, said no: nothing has changed then. The
 * result comes back with what was there before on it; the caller keeps it, with the button that was pressed.
 */
export async function takeFromTest(r: TestResult, t: Take, testDay?: string): Promise<{ ok: boolean; text: string; result: TestResult } | undefined> {
  const practice = practiceTest(r);
  if (practice && !await ask(practiceAsk(FOLLOWS[t.what]), { ok: 'Use them' })) return undefined;
  const day = testDay ?? today(), was = await riderProfile();
  const before = r.before ?? (was ? await standing(was, day) : undefined);
  const test = { name: testNameOf(r), day: testDay };
  const res = t.what === 'ftp' ? (r.ftpEstimate ? await takeThreshold({ ftp: r.ftpEstimate }, test) : { ok: false, text: 'There is no FTP to take from this test.' })
    : t.what === 'lthr' ? await takeThreshold({ lthr: t.bpm }, test)
    : t.what === 'zones' ? await applyZones(t.power, t.hr, t.breath, practice ? 'practice' : 'test')
    : t.what === 'vt2' ? await applyZones(undefined, undefined, { vt2Ve: t.vt2Ve }, practice ? 'practice' : 'test')
    : r.stc ? await takeStcTest(practice ? { ...r.stc, practice: true } : r.stc, day) : { ok: false, text: 'There is nothing to use from this test.' };
  const now = await riderProfile();
  if (before && was && now) {
    const taken = { ...before.taken } as Record<string, unknown>;
    for (const k of NUMBERS) if (!same(was[k], now[k])) taken[k] = now[k] ?? null;
    r = { ...r, before: { ...before, taken: taken as Partial<Profile>, ...(t.what === 'stc' ? { tookStc: true } : {}) } };
  }
  return { ...res, result: r };
}

const W = (p: Partial<Profile>, unknown: UnsureNumber[], k: 'ftp' | 'lthr') => (unknown.includes(k) || !p[k] ? 'not known' : `${p[k]} ${k === 'ftp' ? 'W' : 'bpm'}`);
/** Which of the numbers taken from this test are still the rider's: one changed since is left as they made it. */
async function stillTaken(b: BeforeTest | undefined): Promise<NumberKey[]> {
  const now = b && await riderProfile();
  // The day a number was set goes with the number: alone it is nothing to put back.
  const is = (k: NumberKey) => k in b!.taken && same(now![k], b!.taken[k]);
  return now ? NUMBERS.filter((k) => is(k) && (k !== 'ftpSetOn' || is('ftp')) && (k !== 'lthrSetOn' || is('lthr'))) : [];
}
/** Whether the STC taken from this test is still there. */
const stcStill = async (b: BeforeTest | undefined): Promise<boolean> => !!b?.tookStc && !!(await readStc())?.entries.some((e) => e.from === b.day && e.at !== b.stc?.entries.find((x) => x.from === b.day)?.at);

/** The question asked when a test's ride is discarded after numbers were taken from it, or undefined when there is nothing to put back. */
export async function putBackAsk(r: TestResult | undefined): Promise<string | undefined> {
  const b = r?.before, still = await stillTaken(b), stc = await stcStill(b);
  if (!b || (!still.length && !stc)) return undefined;
  const lines = [
    still.includes('ftp') ? `FTP: ${b.taken.ftp} W from this ride, ${W(b.profile, b.unknown, 'ftp')} before it.` : '',
    still.includes('lthr') ? `Threshold heart rate: ${b.taken.lthr} bpm from this ride, ${W(b.profile, b.unknown, 'lthr')} before it.` : '',
    stc ? 'Your STC and recovery also came from this ride.' : '',
    still.some((k) => /Zone|^vt|^breath/.test(k)) ? 'Zones or breathing thresholds from this ride are in use too.' : '',
  ].filter(Boolean);
  return `Put your numbers back as they were?\n\nYou took numbers from this ride, and it is being discarded. ${lines.join(' ')}`;
}

/** Everything taken from a test put back as it was: the numbers, whether each was known, and the histories' entries for that day. */
export async function putBack(r: TestResult): Promise<void> {
  const b = r.before, p = await riderProfile();
  if (!b || !p) return;
  const still = await stillTaken(b), stc = await stcStill(b);
  if (still.length) {
    const next = { ...p } as Record<string, unknown>, removes: string[] = [];
    let unsure = { ...(p.unsure ?? {}) };
    for (const k of still) {
      const gone = b.profile[k] === undefined || (b.unknown as string[]).includes(k);
      if (gone) { removes.push(k); if (k === 'ftp' || k === 'lthr') next[k] = 0; else delete next[k]; } else next[k] = b.profile[k];
      if ((k === 'ftp' || k === 'lthr') && b.unknown.includes(k)) unsure = { ...unsure, [k]: {} };
    }
    if (Object.keys(unsure).length) next.unsure = unsure;
    await saveProfile(next as unknown as Profile, { removes }, p);
  }
  for (const [k, key] of [['ftp', FTP_HISTORY], ['lthr', LTHR_HISTORY]] as const) {
    if (!still.includes(k) && !(k === 'ftp' && stc)) continue;
    // The entry the test made, and the one that putting the number back has just added for today.
    let h = (await readHistory(key)) ?? EMPTY_HISTORY;
    for (const d of new Set([b.day, today()])) h = withoutEntry(h, d);
    const e = b.entries[k];
    await writeHistory(key, e ? withEntry(h, { ...e, at: undefined }) : h);
  }
  if (stc) await writeStc(await stcWithout(b));
  await refreshThresholds();
  await setSetting('coachNote', null);
  notify();
  inBackground(startChangeOver);
}

/** The STC history without this test's entry, and with the one it took the place of. Its removal is dated, so it reaches the rider's other devices. */
async function stcWithout(b: BeforeTest): Promise<StcHistory> {
  const h = (await readStc()) ?? { entries: [] }, had = b.stc?.entries.find((e) => e.from === b.day);
  if (had) return { ...h, entries: h.entries.map((e) => (e.from === b.day ? { ...had, at: new Date().toISOString() } : e)) };
  return withoutEntry(h as never, b.day) as unknown as StcHistory;
}

