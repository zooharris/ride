/**
 * The rider's thresholds in one place (28 Nov 2026): each one's value, the day it was set and where it came from,
 * for the summary at the top of Settings' thresholds; and the readings that differ from what is set, for Today's card.
 * Nothing here is stored: where a breathing threshold came from is worked out by finding the test or the rides whose
 * reading it matches, and left unsaid when neither does.
 */
import { FROM_PRACTICE, fromPractice, sorted, sourceWords, dayWords, type ThresholdEntry, type ThresholdHistory } from './thresholdHistory';
import { breathEntryFor, breathSourceWords, breathTops, type BreathLog } from './breathLog';
import type { StcEntry } from './stc';
import type { Profile } from './types';

/** A reading this far from what is set (as a share of it) is worth showing the rider; nearer than that is one day's difference from the next. */
export const BREATH_DIFFERS = 0.05;

export interface StatusRow { key: 'ftp' | 'lthr' | 'footLthr' | 'vt1' | 'vt2' | 'breath'; name: string; value?: string; setOn?: string; from?: string; /** Where an FTP came from, for the mark beside it. */ status?: FtpStatus; range?: string }

/**
 * An FTP's status (Build 1, Stage 3), the mark beside it wherever it is set or listed. Only an STC test verifies one;
 * every other source says plainly what it was.
 */
export interface FtpStatus { words: string; verified: boolean }
export function ftpStatus(e: Pick<ThresholdEntry, 'source' | 'note' | 'from' | 'tested'>, day: (d: string) => string): FtpStatus {
  if (fromPractice(e)) return { words: FROM_PRACTICE, verified: false };
  switch (e.source) {
    case 'stc': return { words: `verified · ${day(e.tested ?? e.from)}`, verified: true };
    case 'rides': return { words: 'raised by your rides', verified: false };
    case 'test': return { words: /^20/.test(e.note ?? '') ? 'from 20-minute test' : 'from ramp test', verified: false };
    case 'service': return { words: 'from Intervals.icu', verified: false };
    case 'activities': return { words: 'from your activities', verified: false };
    case 'device': return { words: 'from your device', verified: false };
    case 'after': return { words: 'as before your device’s figure', verified: false };
    default: return { words: 'entered by you', verified: false };
  }
}
export interface StatusTest { date: string; kind?: string; vt1?: { ve: number; watts?: number; certainty?: string }; vt2?: { ve: number; watts?: number; certainty?: string }; zonesAction?: string; vt2Action?: string }
export interface RidesReading { ve: number; watts?: number; certainty?: string }

const tenth = (v: number) => Math.round(v * 10) / 10;
const same = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(tenth(a) - tenth(b)) < 0.05;
const testName = (t: StatusTest) => (t.kind === '20min' ? '20-minute test' : 'Ramp Test');

/** Where a breathing threshold came from, when a test's or the rides' reading matches it; undefined when it cannot be told. */
export function breathFrom(which: 'vt1' | 'vt2', set: number | undefined, tests: StatusTest[], rides: RidesReading | undefined, today: string): string | undefined {
  if (set == null) return undefined;
  const t = [...tests].sort((a, b) => b.date.localeCompare(a.date)).find((x) => same(x[which]?.ve, set));
  if (t) return `${testName(t)} of ${dayWords(t.date, today)}`;
  if (which === 'vt1' && rides && same(rides.ve, set)) return 'your rides with the breathing sensor';
  return undefined;
}

export function thresholdStatus(p: Profile, o: { ftp?: ThresholdHistory | null; lthr?: ThresholdHistory | null; foot?: ThresholdHistory | null; tests: StatusTest[]; rides?: RidesReading; /** The breathing history: where a value came from, and whether earlier ones can be put back. */ breath?: BreathLog; /** The last STC test, for the verified FTP's range. */ verified?: StcEntry; day?: (d: string) => string; today: string; app?: string }): StatusRow[] {
  const last = (h?: ThresholdHistory | null) => sorted(h).filter((e) => e.from <= o.today).pop();
  const fromHist = (h: ThresholdHistory | null | undefined, value: number) => { const e = last(h); return e && e.value === Math.round(value) ? { setOn: e.from, from: sourceWords(e, o.app) } : {}; };
  const rows: StatusRow[] = [];
  const now = last(o.ftp), mine = now && now.value === Math.round(p.ftp) ? now : undefined;
  const day = o.day ?? ((d: string) => dayWords(d, o.today)), v = mine?.source === 'stc' && o.verified?.ftp === mine.value ? o.verified : undefined;
  const unsure = p.unsure ?? {};
  rows.push({ key: 'ftp', name: 'FTP', ...(unsure.ftp ? { from: unsure.ftp.estimate ? 'an estimate, until a test or your rides settle it' : undefined } : { value: `${p.ftp} W`, setOn: p.ftpSetOn, ...fromHist(o.ftp, p.ftp), ...(mine ? { status: ftpStatus(mine, day) } : {}), ...(v ? { range: `range ${v.ftpLo} to ${v.ftpHi}` } : {}) }) });
  rows.push({ key: 'lthr', name: 'Threshold heart rate, on the bike', ...(unsure.lthr ? {} : { value: `${p.lthr} bpm`, setOn: p.lthrSetOn, ...fromHist(o.lthr, p.lthr) }) });
  if (p.footLthr) rows.push({ key: 'footLthr', name: 'Threshold heart rate, on foot', value: `${p.footLthr} bpm`, ...fromHist(o.foot, p.footLthr) });
  const past = o.breath?.entries.length ? { from: 'earlier values are kept, to put back' } : {};
  const came = (which: 'vt1' | 'vt2', value: number) => { const e = breathEntryFor(o.breath, which === 'vt1' ? 'vt1Ve' : 'vt2Ve', value); return { setOn: p.breathSetOn ?? e?.day, from: breathFrom(which, value, o.tests, o.rides, o.today) ?? (e && e.source !== 'start' && e.source !== 'back' ? breathSourceWords(e.source) : undefined) }; };
  rows.push({ key: 'vt1', name: 'First breathing threshold (VT1)', ...(p.vt1Ve ? { value: `${tenth(p.vt1Ve)} L/min`, ...came('vt1', p.vt1Ve) } : past) });
  rows.push({ key: 'vt2', name: 'Second breathing threshold (VT2)', ...(p.vt2Ve ? { value: `${tenth(p.vt2Ve)} L/min`, ...came('vt2', p.vt2Ve) } : past) });
  // The zone table, for a rider who has one (or had): the tops of zones 1 to 4.
  const tops = breathTops(p);
  if (tops) rows.push({ key: 'breath', name: 'Breathing zones, top of 1 to 4', value: `${tops.map(tenth).join(' · ')} L/min`, setOn: p.breathSetOn, from: p.breathZoneMode === 'abs' ? (p.vt2Ve ? came('vt2', p.vt2Ve).from : undefined) : 'as shares of the second threshold' });
  return rows;
}

export interface BreathNotice { which: 'vt1' | 'vt2'; reading: number; set?: number; from: 'rides' | 'test'; date?: string; test?: string; watts?: number; unsure?: boolean; /** One word for "the rider has seen this one". */ key: string }

const differs = (reading: number, set: number | undefined) => set == null || Math.abs(reading - set) / set >= BREATH_DIFFERS;

/**
 * Readings that differ from what is set. From a test: the latest test with breathing, ridden after the thresholds were
 * last set, whose result the rider has not already answered on the test's own page. From the rides: a clear first
 * threshold that sits below the second. A test's reading is shown before the rides' for the same threshold.
 */
export function breathNotices(p: Pick<Profile, 'vt1Ve' | 'vt2Ve' | 'breathSetOn'>, tests: StatusTest[], rides: RidesReading | undefined, today: string): BreathNotice[] {
  const out: BreathNotice[] = [];
  const t = [...tests].filter((x) => (x.vt1 || x.vt2) && x.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  const fresh = t && (!p.breathSetOn || t.date > p.breathSetOn) && !t.zonesAction && !t.vt2Action;
  if (t && fresh) {
    const v2 = t.vt2 ? tenth(t.vt2.ve) : undefined;
    if (v2 != null && differs(v2, p.vt2Ve) && (!p.vt1Ve || v2 > p.vt1Ve || !!t.vt1)) out.push({ which: 'vt2', reading: v2, set: p.vt2Ve, from: 'test', date: t.date, test: testName(t), watts: t.vt2!.watts, unsure: t.vt2!.certainty === 'unsure', key: `vt2:${t.date}:${v2}` });
    const v1 = t.vt1 ? tenth(t.vt1.ve) : undefined;
    const top = v2 ?? p.vt2Ve;
    if (v1 != null && differs(v1, p.vt1Ve) && (top == null || v1 < top)) out.push({ which: 'vt1', reading: v1, set: p.vt1Ve, from: 'test', date: t.date, test: testName(t), watts: t.vt1!.watts, unsure: t.vt1!.certainty === 'unsure', key: `vt1:${t.date}:${v1}` });
  }
  if (rides && rides.certainty !== 'unsure' && !out.some((n) => n.which === 'vt1')) {
    const v = tenth(rides.ve);
    if (differs(v, p.vt1Ve) && (!p.vt2Ve || v < p.vt2Ve)) out.push({ which: 'vt1', reading: v, set: p.vt1Ve, from: 'rides', watts: rides.watts, key: `vt1:rides:${v}` });
  }
  return out;
}
