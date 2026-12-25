import { db, getSetting, untracked } from './db';
import type { Profile, Ride } from '../engine/types';
import { practiceTest, testNameOf } from '../engine/practice';
import type { TestResult } from '../player/tests';
import { knownFtp, knownLthr } from '../engine/known';
import { STC_HISTORY, stcOf, stcOn, type StcHistory } from '../engine/stc';
import type { RiderStc } from '../engine/stcRule';
import { today } from '../engine/load';
import { FOOT_LTHR_HISTORY, FTP_HISTORY, FTP_SCORING, LTHR_HISTORY, setThresholdCtx, type HistoryKey, type ThresholdCtx } from '../engine/thresholdCtx';
import { BREATH_LOG, breathSetOf, holds, sameLog, withBreath, type BreathLog } from '../engine/breathLog';
import { earlierSeed, EMPTY_HISTORY, periodsOf, sameHistory, seedFtp, sorted, withEntry, type FtpScoring, type Period, type ThresholdHistory } from '../engine/thresholdHistory';

/**
 * Antogo's own threshold histories on this device (22 Nov 2026): read, written, and filled in once for a rider who
 * already has activities. They are settings, so they travel to the rider's other devices in the note and into Back up
 * everything; two devices' copies are merged day by day (data/devicesync), never one over the other.
 */

/** What the app fills in is dated before anything the rider does, so in a merge of two devices it never wins over their own entry or removal. */
const FILLED_IN = '1970-01-01T00:00:00.000Z';

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function readHistory(key: HistoryKey): Promise<ThresholdHistory | undefined> {
  const s = await db.settings.get(key);
  const v = s?.value as ThresholdHistory | undefined;
  return v && Array.isArray(v.entries) ? v : undefined;
}
/** Save a history the rider changed: stamped, so it reaches their other devices. */
export async function writeHistory(key: HistoryKey, h: ThresholdHistory): Promise<void> {
  await db.settings.put({ key, value: { entries: sorted(h), ...(h.removed && Object.keys(h.removed).length ? { removed: h.removed } : {}) } });
}

/** The rider's STC history (Build 1, Stage 3): kept, merged and carried as the FTP history is. */
export async function readStc(): Promise<StcHistory | undefined> {
  const v = (await db.settings.get(STC_HISTORY))?.value as StcHistory | undefined;
  return v && Array.isArray(v.entries) ? v : undefined;
}
/** The rider as the rule for proposing rides reads them (engine/stcRule): undefined until an STC test has measured their STC. */
export async function riderStc(p: Profile | undefined | null): Promise<RiderStc | undefined> {
  const h = await readStc(), stc = stcOf(stcOn(h, today()), h), ftp = p ? knownFtp(p) : undefined;
  return stc && ftp ? { ftp, stc } : undefined;
}
export async function writeStc(h: StcHistory): Promise<void> { await db.settings.put({ key: STC_HISTORY, value: h }); }

export async function ftpScoring(): Promise<FtpScoring> {
  return (await getSetting<FtpScoring | undefined>(FTP_SCORING, undefined)) === 'device' ? 'device' : 'antogo';
}

/** Read everything scoring needs from storage, and hold it for the scoring to read. */
export async function refreshThresholds(): Promise<ThresholdCtx> {
  const [ftp, lthr, foot, stc, scoring, edits] = await Promise.all([readHistory(FTP_HISTORY), readHistory(LTHR_HISTORY), readHistory(FOOT_LTHR_HISTORY), readStc(), ftpScoring(), db.activityEdits.toArray()]);
  const c: ThresholdCtx = { ftp, lthr, footLthr: foot, stc, scoring, edits: new Map(edits.map((e) => [e.id, e])) };
  setThresholdCtx(c);
  return c;
}

/** The FTP the data service kept with an activity, from before Antogo kept its own: the one record of what Antogo's FTP was that day. */
function serviceFtpOf(r: Ride, rec: { serviceFtp?: number } | undefined, first: boolean): number | undefined {
  // An activity from before the two were told apart carries it as its FTP, until the first scoring by Antogo's own
  // rule (which keeps it aside as `ftpService` before writing its own): so that reading is good the first time only.
  return rec?.serviceFtp ?? r.ftpService ?? (first && r.source !== 'file' && r.ftpFrom !== 'device' && !r.ftpDevice ? r.ftpAtRide : undefined);
}

/** The tests done in Antogo whose FTP the rider took, with the day each was ridden. */
async function testsTaken(rides: Map<string, Ride>): Promise<Array<{ date: string; value: number; name: string }>> {
  const out: Array<{ date: string; value: number; name: string }> = [];
  const rows = await db.settings.filter((s) => s.key.startsWith('testResult:')).toArray();
  for (const s of rows) {
    const t = s.value as { kind?: string; ftpAction?: string; ftpEstimate?: number } | null;
    const r = rides.get(s.key.slice('testResult:'.length));
    if (t?.ftpAction === 'updated' && t.ftpEstimate && r) out.push({ date: r.date, value: t.ftpEstimate, name: testNameOf(t as TestResult) });
  }
  return out;
}

/** The FTP history the rider's activities point to (A3), without saving it. */
export async function ftpSeed(p: Profile, first = false): Promise<ThresholdHistory> {
  const rides = await db.rides.toArray();
  const recs = new Map((await db.own.toArray()).map((x) => [x.id, x]));
  const points = rides.filter((r) => r.sport === 'ride' && !r.notTraining).map((r) => ({ date: r.setAside?.start?.date ?? r.date, value: serviceFtpOf(r, recs.get(r.id), first) }));
  const ftp = p.unsure?.ftp ? undefined : knownFtp(p);
  return seedFtp({ points, tests: await testsTaken(new Map(rides.map((r) => [r.id, r]))), now: ftp ? { value: ftp, setOn: p.ftpSetOn } : undefined, today: localDay(), at: FILLED_IN });
}

/** The FTP each activity's own file says the device had set, as periods (A5, E1). A ride recorded by Antogo's own player is left out (24 Dec 2026): the figure in its file is Antogo's, and no device's. */
export async function devicePeriods(ids?: Set<string>): Promise<Period[]> {
  const ours = new Set([...(await db.recordings.toArray()).flatMap((x) => [x.id, x.activityId ?? x.id]), ...(await db.activityEdits.toArray()).filter((e) => e.source === 'veloiq').map((e) => e.id)]);
  const rides = (await db.rides.toArray()).filter((r) => r.sport === 'ride' && (!ids || ids.has(r.id)) && !ours.has(r.id) && !/^antogo/i.test(r.device ?? ''));
  const recs = new Map((await db.own.toArray()).map((x) => [x.id, x]));
  return periodsOf(rides.map((r) => ({ date: r.date, value: r.ftpDevice ?? recs.get(r.id)?.deviceFtp })));
}

/**
 * The breathing history filled in from what the device already holds (22 Dec 2026): the numbers in use now; a coach's
 * suggestion the rider took, when it had a breathing table; and a test whose breathing threshold they set. So a rider
 * whose breathing numbers were lost before the history existed can still put them back. Safe to run at any time, on
 * any device: an entry is only added where the list lacks it.
 */
export async function ensureBreathLog(): Promise<BreathLog> {
  const cur = (await db.settings.get(BREATH_LOG))?.value as BreathLog | undefined;
  let log: BreathLog = { entries: cur?.entries ?? [] };
  const noon = (day: string) => `${day}T12:00:00.000Z`;
  const tests = await db.settings.where('key').startsWith('testResult:').toArray();
  for (const s of tests) {
    const t = s.value as { vt2Action?: string; zonesAction?: string; breath?: { vt1?: { ve: number }; vt2?: { ve: number } } } | null;
    const day = t?.breath?.vt2 && (t.vt2Action === 'set' || t.zonesAction === 'applied') ? (await db.rides.get(s.key.slice('testResult:'.length)))?.date : undefined;
    if (!day) continue;
    const tenth = (v: number) => Math.round(v * 10) / 10, vt1 = t!.zonesAction === 'applied' ? t!.breath!.vt1 : undefined;
    log = withBreath(log, { ...(vt1 ? { vt1Ve: tenth(vt1.ve) } : {}), vt2Ve: tenth(t!.breath!.vt2!.ve), breathSetOn: day }, { day, source: practiceTest(s.value as TestResult) ? 'practice' : 'test', at: noon(day) });
  }
  const a = (await db.settings.get('thresholdAdvice:zones'))?.value as { date?: string; choice?: string; advice?: { breathTops?: number[] } } | undefined;
  const tops = a?.advice?.breathTops;
  if (a?.date && a.choice === 'applied' && tops?.length === 4) log = withBreath(log, { vt1Ve: tops[1], vt2Ve: tops[2], breathSetOn: a.date, breathZoneMode: 'abs', breathZoneTops: tops }, { day: a.date, source: 'coach', at: noon(a.date) });
  const p = await db.profile.get('me'), now = breathSetOf(p);
  if (now && !holds(log, now)) { const day = now.breathSetOn ?? localDay(); log = withBreath(log, now, { day, source: 'start', at: noon(day) }); }
  if (!sameLog(cur, log)) await untracked(() => db.settings.put({ key: BREATH_LOG, value: log }));
  return log;
}

const startOf = (value: number | undefined, setOn: string | undefined, typed = false): ThresholdHistory =>
  value ? withEntry(EMPTY_HISTORY, { from: setOn ?? localDay(), value, source: typed ? 'typed' : 'start', at: FILLED_IN }) : EMPTY_HISTORY;

/**
 * Make sure the histories exist on this device (A3, D2). Filled in once per rider: a device connected to the rider's
 * others waits until it has merged with them (so it takes the history they already have), and what is filled in is
 * left unstamped, so it never wins over a history the rider has changed elsewhere. Later, activities older than the
 * history's first entry (a longer history loaded since) are added in front. Returns whether anything changed.
 */
export async function ensureHistories(/** The rider has just typed these numbers in set-up: the list says so (25 Dec 2026). */ typed = false): Promise<boolean> {
  const p = await db.profile.get('me');
  if (!p) return false;
  await ensureBreathLog();
  const connected = await getSetting<{ apiKey?: string } | null>('intervals', null);
  const sync = await getSetting<{ last?: string; locked?: unknown } | null>('deviceSync', null);
  if (connected?.apiKey && !sync?.last && !sync?.locked) return false;
  let changed = false;
  const put = (key: HistoryKey, h: ThresholdHistory) => untracked(() => db.settings.put({ key, value: h })).then(() => { changed = true; });
  const ftp = await readHistory(FTP_HISTORY);
  if (!ftp) await put(FTP_HISTORY, await ftpSeed(p, true));
  else {
    const more = earlierSeed(ftp, await ftpSeed(p));
    if (!sameHistory(more, ftp)) { await writeHistory(FTP_HISTORY, more); changed = true; }
  }
  if (!(await readHistory(LTHR_HISTORY))) await put(LTHR_HISTORY, startOf(p.unsure?.lthr ? undefined : knownLthr(p), p.lthrSetOn, typed));
  if (!(await readHistory(FOOT_LTHR_HISTORY))) await put(FOOT_LTHR_HISTORY, startOf(p.footLthr, undefined));
  if (changed) await refreshThresholds();
  return changed;
}
