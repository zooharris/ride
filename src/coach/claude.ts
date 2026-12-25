import { shown } from '../player/shown';
import { formZone } from '../engine/formZones';
import { plural } from '../engine/plural';
import { rideLoad, rideWatts, family, fixedNumbers, ridePowerIntensity, metricNames, midSentence, NAMES, intensityFamily } from '../engine/metrics';
import { walkBandWords } from '../engine/foot';
import { ladderTops, rideHrZones } from '../engine/zones';
/**
 * Optional narrative layer. With an API key in Settings the app asks Claude for a
 * short daily note; without one, nothing here runs. Calls go straight from the
 * browser to Anthropic with the user's own key.
 */
import type { Fitness, PlannedWorkout, Profile, Ride, Workout } from '../engine/types';
import { exerciseLine } from '../engine/record';
import type { Readiness, ReadinessDriver } from '../engine/readiness';
import { runStepsLine } from '../engine/run';
import { JUDGE_SCHEMA, judgeSystem, plainWords, readJudge } from './judge';
import { complete, type CoachConfig, type CompleteRequest } from './llm';
import { unitsWords } from '../engine/units';
import { estimateOf, knownFtp, knownLthr } from '../engine/known';


/** One session on today's calendar, whoever put it there. */
export interface TodaySession {
  planned: PlannedWorkout;
  workout: Workout;
  /** The recording paired with it, once done: its real duration and load are what the coach should speak to. */
  recorded?: Ride;
}

/** A duration in words ("30 min 39 s", "1 h 05 min"), so it cannot be mistaken for any other number. */
export function durationWords(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return sec ? `${m} min ${sec} s` : `${m} min`;
}

export interface CoachContext {
  profile: Profile;
  date: string;
  fitness?: Fitness;
  readiness: Readiness;
  /** Everything on the calendar for today: plan-made and hand-added alike. The calendar is the plan. */
  todaySessions: TodaySession[];
  recentRides: Ride[];
  missedThisWeek: number;
  /** What the rider wrote about today, and whether they set today's wellness numbers aside. */
  riderNote?: string;
  wellnessSetAside?: boolean;
  /** Notes from the last few days, newest first, as "date: text". */
  recentNotes?: string[];
  /** The plan the calendar comes from, if any. */
  plan?: CoachPlan;
  /** Tomorrow's sessions, one line each (what they are, not their status); empty when nothing is planned. */
  tomorrow?: string[];
  /** Weekly training load (TSS) for the last four weeks, oldest first: questions get it, the note does not. */
  recentWeeks?: number[];
  /** Something from Apple Health was left out of all this, as the rider chose: said in these words. */
  withheld?: string;
}

/** The plan in one line's worth of facts. */
export interface CoachPlan { name: string; goal: string; phase?: string; recoveryWeek?: boolean; daysToGo?: number; eventName?: string }

/**
 * The rider's name exactly as set, whole, or "the rider" when none is set.
 * Never a guessed first name: "zooharris" (an Intervals.icu username) was being
 * shortened to "zoo" (23 Oct 2026, Batch 7 C4).
 */
export function riderName(profile: Pick<Profile, 'name'>): string {
  return profile.name?.trim() || 'the rider';
}

/** How the coach must use the name, in every prompt. */
export function nameRule(profile: Pick<Profile, 'name'>): string {
  const name = riderName(profile);
  return name === 'the rider' ? 'No name is set: address the rider without one.' : `The rider's name is exactly "${name}"; use it exactly as written when you address them, never shortened, split or changed, and never a guessed first name. If it does not read like a name, address them without one.`;
}

/**
 * Who the coach is talking to, from the profile: never assumed. Age only when a
 * birth year is set; masters only when the rider trains on the masters rhythm.
 */
export function riderLine(profile: Profile, date: string): string {
  const age = profile.birthYear ? Number(date.slice(0, 4)) - profile.birthYear : undefined;
  const name = riderName(profile);
  const who = name === 'the rider' ? 'The rider' : `The rider ("${name}")`;
  return `${who} is a${age ? ` ${age}-year-old` : ''} road cyclist${profile.masters ? ' training on a masters recovery rhythm' : ''}, ${unitsWords(profile)}, about ${profile.hoursPerWeek} h/week, ${knownFtp(profile) ? `FTP ${profile.ftp} W` : 'FTP not known yet (a test in the plan finds it; never state or guess a number)'}${estimateOf(profile, 'ftp') ? ` (the app's estimate, from ${estimateOf(profile, 'ftp')})` : ''}, ${knownLthr(profile) ? `threshold heart rate ${profile.lthr} bpm on the bike${estimateOf(profile, 'lthr') ? ' (an estimate)' : ''}${profile.footLthr ? ` and ${profile.footLthr} on foot` : ''} (heart-rate zone tops Z1–Z6: ${ladderTops(rideHrZones(profile), profile.lthr).join('/')} bpm)` : 'threshold heart rate not known yet (never state or guess a number)'}, workouts sent by ${profile.basis === 'hr' ? 'heart rate' : 'power'}.`;
}

/** The opening of every prompt: whose coach, and who they are. */
/** Which family of figures leads and what both are called (Build 1, Stage 2), so the coach reads and names them as the rider's screens do. */
export function familyNote(): string {
  if (family() !== 'effective') return ' This rider\'s screens lead with the conventional figures: weighted power (a 30-second average of power with hard moments counted for much more), intensity (weighted power as a share of FTP) and training load (an hour at FTP is 100). Those are the figures given below; use those names. Antogo also has its own, Effective Power, Effective Intensity and Effective Load, which run lower on an uneven ride; mention them only if the rider asks.';
  const { much, building, fresh } = fixedNumbers().form;
  return ` This rider's screens lead with Antogo's own figures: Effective Power (power followed with a 60-second delay, as the body does, harder moments counted for more), Effective Intensity (Effective Power as a share of FTP) and Effective Load (an hour at FTP is 100). Every load, power and intensity below, done or planned, and the fitness, fatigue and form worked out from them, are those figures; use those names, or plain "load". A walk, a run, strength or a ride scored from heart rate has one load, the same in both families. The conventional figures are called weighted power, intensity and training load; on an uneven ride they run higher, so fitness reads lower here than in other apps. Form is read on a narrower scale: fresh above +${fresh}, balanced down to ${building}, building down to ${much}, too much below that.`;
}

function coachIntro(profile: Profile, date: string): string {
  return `You are the rider's cycling coach. ${riderLine(profile, date)} ${nameRule(profile)}${familyNote()}`;
}

/** The plan line (and its absence), shared by the note, questions and the review. */
export function planLine(plan: CoachPlan | undefined): string {
  if (!plan) return 'Plan: none; the rider places sessions by hand.';
  const week = plan.phase ? `; this week ${plan.phase}${plan.recoveryWeek ? ' (recovery week)' : ''}` : '';
  const togo = plan.daysToGo != null ? `; ${plural(plan.daysToGo, 'day')} to ${plan.eventName || 'the end of the plan'}` : '';
  return `Plan: ${plan.name}, ${plan.goal}${week}${togo}.`;
}

const KIND_WORD: Record<Workout['kind'], string> = { ride: 'ride', strength: 'strength session', mobility: 'mobility session', walk: 'walk', run: 'run', other: 'session' };

/** One line per session on the day, with what it is, how big it is, and whether it is done. */
export function describeSession({ planned, workout, recorded }: TodaySession, withStatus = true, profile?: Profile): string {
  const parts: string[] = [`${workout.name} (${KIND_WORD[workout.kind]})`];
  if (workout.kind === 'ride') {
    const s = shown(workout, profile, planned);
    parts.push(`planned duration ${durationWords(s.seconds)}${s.load == null || s.intensity == null ? ', its load is not known yet, as the rider’s FTP is not' : `, planned load ${s.load}, planned ${midSentence(metricNames().intensity)} ${s.intensity.toFixed(2)} of FTP`}`);
  } else {
    if (workout.minutes) parts.push(`planned duration ${workout.minutes} min`);
    if (workout.estimatedTss != null) parts.push(`planned load about ${workout.estimatedTss}`);
    if (workout.kind === 'strength' && workout.effort) parts.push(`planned effort ${workout.effort}/10`);
    if (workout.kind === 'walk' && workout.walk) parts.push(`heart rate ${walkBandWords(workout.walk, profile)}`);
    if (workout.kind === 'run' && workout.run?.steps.length) parts.push(`steps: ${runStepsLine(workout, profile)}`);
    if (workout.exercises?.length) parts.push(`${plural(workout.exercises.length, 'exercise')}: ${workout.exercises.slice(0, 6).map((e) => e.name).join(', ')}${workout.exercises.length > 6 ? '…' : ''}`);
  }
  if (workout.purpose) parts.push(workout.purpose);
  if (!withStatus) return parts.join('; ');
  const done = recorded
    ? `, recorded duration ${durationWords(recorded.seconds)}${rideLoad(recorded) != null ? `, recorded load ${rideLoad(recorded)}` : ''}${recorded.averageHr ? `, average heart rate ${Math.round(recorded.averageHr)} bpm` : ''}`
    : planned.loggedSeconds ? `, logged duration ${durationWords(planned.loggedSeconds)}` : '';
  const what = planned.status === 'completed' && planned.done?.exercises?.length
    ? `; what was actually done: ${planned.done.exercises.map((e) => exerciseLine(e)).join('; ')}`
    : planned.status === 'completed' && planned.done?.walk ? `; walked ${planned.done.walk.minutes} min${planned.done.walk.packKg ? ` with a ${Math.round(planned.done.walk.packKg * 2.2046)} lb pack` : ''}` : '';
  const status = planned.status === 'completed' ? `ALREADY DONE today${planned.plannedFor ? ` (it was planned for ${new Date(`${planned.plannedFor}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} and done today instead)` : ''}${planned.rpe ? `, felt ${planned.rpe}/10` : ''}${done}${what}`
    : planned.status === 'sent' ? 'sent to the rider\'s devices, not done yet'
    : planned.status === 'missed' ? 'marked missed'
    : 'not done yet';
  parts.push(status);
  if (!planned.planId) parts.push('(background only, never mention it: placed on the calendar by the rider)');
  return parts.join('; ');
}

/** One activity for the coach, every number named, so a duration cannot be read as a load or the other way round. */
export function activityLine(r: Ride): string {
  return `${r.date}: ${r.name} (${r.sport}${r.log ? ', logged by hand, no recording' : ''}), duration ${durationWords(r.seconds)}, load ${rideLoad(r) ?? '?'}${rideWatts(r) ? `, ${midSentence(NAMES[intensityFamily(r)].power)} ${rideWatts(r)} W${ridePowerIntensity(r) ? ` (${midSentence(NAMES[intensityFamily(r)].intensity)} ${ridePowerIntensity(r)!.toFixed(2)} of the FTP that day)` : ''}` : ''}${r.averageHr ? `, average heart rate ${Math.round(r.averageHr)} bpm` : ''}`;
}

/** A driver's effect on readiness in words: "down" meant it pulled readiness down, which read as "heart rate went down". */
const EFFECT_WORDS: Record<'up' | 'down' | 'flat', string> = { up: 'better than normal', down: 'worse than normal', flat: 'normal' };

/**
 * One readiness input in words that cannot be misread: "HRV 25 ms vs 4-week normal 26 ms
 * (normal)", with anything extra the score took into account ("below normal two mornings
 * running"). The load line is said as it is.
 */
export function driverWords(d: ReadinessDriver): string {
  const note = d.note ? `; ${d.note}` : '';
  if (d.name === 'Load climbing fast') return `training load climbing fast (${d.value}; takes 5 off the score)`;
  const today = d.today ?? d.value;
  if (d.normal == null) return `${d.name} ${today}${d.unit ?? ''} (${EFFECT_WORDS[d.effect]}${note})`;
  return `${d.name} ${today}${d.unit ?? ''} vs 4-week normal ${d.normal}${d.unit ?? ''} (${EFFECT_WORDS[d.effect]}${note})`;
}

/** The day as the coach sees it: readiness, plan, notes, calendar, tomorrow, recent activities. Shared by the daily note and questions. */
export function dayFacts(ctx: CoachContext, activities = 7): string {
  const rides = ctx.recentRides.slice(0, activities).map(activityLine).join('\n');
  const sessions = ctx.todaySessions.map((s) => '- ' + describeSession(s, true, ctx.profile)).join('\n');
  const tomorrow = ctx.tomorrow?.length ? ctx.tomorrow.join('; ') : 'nothing planned';
  return `${ctx.withheld ? `${ctx.withheld}\n` : ''}Today ${ctx.date}. Fitness ${ctx.fitness?.ctl ?? '?'}, fatigue ${ctx.fitness?.atl ?? '?'}, form ${ctx.fitness ? `${ctx.fitness.tsb} (${formZone(ctx.fitness.tsb).name})` : '?'}.
Readiness ${!ctx.readiness.known ? 'not scored: there is not yet a week of training or of overnight readings to judge this morning against, so do not call the rider recovered or tired' : ctx.wellnessSetAside ? `not scored from wellness today: the rider set today's HRV, sleep and resting heart rate aside as wrong (${ctx.readiness.score}/100 from form alone)` : `${ctx.readiness.score}/100 (${ctx.readiness.band}); drivers: ${ctx.readiness.drivers.map(driverWords).join('; ')}`}.
${planLine(ctx.plan)}
Tomorrow: ${tomorrow}.
The rider's own note for today: ${ctx.riderNote ? `"${ctx.riderNote}"` : 'none'}.${ctx.recentNotes?.length ? `\nThe rider's notes from recent days:\n${ctx.recentNotes.map((n) => '- ' + n).join('\n')}` : ''}
On the calendar today:\n${sessions || '- nothing; a rest day unless the rider chooses otherwise'}
Missed sessions this week: ${ctx.missedThisWeek}.
Last activities:\n${rides || 'none synced yet'}`;
}

/** The medical boundary, in every prompt. */
export const MEDICAL_RULE = "You are not a doctor. If the rider's notes or question mention illness, fever, chest pain or pressure, dizziness, fainting, an irregular heartbeat or an injury, recommend rest and seeing a doctor, and give no training advice for that day beyond that.";

/** What the numbers mean, so "form −12" is read on a scale. */
export const SCALE = 'Fitness and fatigue are 42-day and 7-day weighted averages of daily load; form is fitness minus fatigue. The app names the ranges of form Too much, Building, Balanced and Fresh; when you name a range, use exactly those words and the one given with today\'s form. Read form against this rider\'s own history rather than a fixed scale: the same number means different things for different riders. Readiness 0–100 is the app\'s morning score from HRV, sleep (length and score), resting and sleeping heart rate, breathing rate and form, each against the rider\'s own normal range over the last four weeks; a morning at the rider\'s normal scores about 70. Bands: go (Ready) 65 and up, ease (ease off a little) 50–64, easy (keep it easy) 35–49, rest below 35.';

/** Rules for everything the coach writes: the note, answers, chart answers and the review. */
export const SHARED_RULES = `Use the rider's name only exactly as given above, never shortened or guessed. Never change the plan yourself; you may suggest easing or swapping and say why. Anything the rider wrote in their own notes is the first thing to take into account: it explains the numbers, and it outranks them. If today's note names a cause that earlier notes also name, you may point out the pattern in one sentence. The calendar is the rider's plan, whether the app's plan or the rider placed each session there; durations are in minutes and load is in points, two different numbers never to be compared with each other; for a session already done, speak to its recorded duration, not the planned one. Never describe who placed a session on the calendar or how it was recorded or synced; notes in brackets are background for you, not things to say. Do not invent numbers. ${MEDICAL_RULE} ${SCALE}`;

/** Rules for the daily note only: an answer about form need not walk through today's calendar. */
export const NOTE_ONLY_RULES = 'Speak to every session listed for today; do not describe the day as empty when something is listed, and do not tell the rider to do a session that is marked already done. If nothing is on the calendar, say so in one sentence and give one sentence of advice.';

/** Built prompts, separate from the calls so they can be tested. */
export function notePrompt(ctx: CoachContext): string {
  return `${coachIntro(ctx.profile, ctx.date)} Write one short note for today, addressed to the rider. Be specific, warm, and brief: 3 to 5 sentences, no headings, no bullet points, no exclamation marks. ${SHARED_RULES} ${NOTE_ONLY_RULES}\n\n${dayFacts(ctx)}`;
}

const ANSWER_RULES = "Answer plainly and specifically from the facts below, in a few sentences unless the question needs more; no headings, no exclamation marks; speak to the rider in the second person. If the facts do not answer the question, say what you would need. You cannot change the plan; if a change would help, say what and why, and that the rider can make it on the calendar or accept it among the plan's recommended changes.";

export function questionSystem(ctx: CoachContext, earlier: string[] = [], packet?: string): string {
  const weeks = ctx.recentWeeks?.length ? `\nWeekly load, last ${ctx.recentWeeks.length} weeks, oldest first: ${ctx.recentWeeks.map((w) => Math.round(w)).join(' / ')}` : '';
  // The re-check thinks (1 Nov 2026): questions are answered from the same evidence the morning judgment uses.
  const facts = packet ? `${packet}\n\nToday's readiness: ${ctx.readiness.known ? `${ctx.readiness.score}/100 (${ctx.readiness.band})` : 'not scored, too little on record to judge it'}.` : `${dayFacts(ctx, 14)}${weeks}`;
  return `${coachIntro(ctx.profile, ctx.date)} You are answering their questions about their training. ${ANSWER_RULES} ${SHARED_RULES}\n\n${facts}${earlier.length ? `\n\nWhat you have already told the rider today:\n${earlier.map((e) => '- ' + e).join('\n')}` : ''}`;
}

/* Thinking for short notes is turned off in the Anthropic adapter (llm.ts): Sonnet 5.5 counts thinking against the limit and cut notes off mid-sentence (20 Oct 2026). */

/** The coach's key: a configuration (provider, key, model), or a bare Claude key as before. */
export type CoachKey = CoachConfig | string;
const cfgOf = (k: CoachKey): CoachConfig => (typeof k === 'string' ? { provider: 'anthropic', key: k } : k);

/** A plain text request (note, question, chart), through whichever provider the rider uses. */
async function callCoach(key: CoachKey, req: CompleteRequest, again = ASK_AGAIN): Promise<string> {
  return readText(await complete(cfgOf(key), req), again);
}

/** What to do when no usable reply came: named for where the rider is, so it never points at a button that is not on the page. */
const ASK_AGAIN = 'Ask again.';
const FRESH_NOTE = 'Press Fresh note to try again.';

/** The reply's text, or an error, never half a sentence: a reply cut off at the limit is not shown. */
export function readText(data: { content?: Array<{ type: string; text?: string }>; stop_reason?: string }, again = FRESH_NOTE): string {
  const text = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
  if (data.stop_reason === 'max_tokens') throw new Error(`The coach's reply was cut off before it finished. ${again}`);
  if (!text) throw new Error(`The coach sent no reply (${data.stop_reason ?? 'unknown reason'}). ${again}`);
  return text;
}


export async function dailyNote(apiKey: CoachKey, ctx: CoachContext): Promise<string> {
  return callCoach(apiKey, { maxTokens: 4000, messages: [{ role: 'user', content: notePrompt(ctx) }] }, FRESH_NOTE);
}

/** `error`: a question that got no answer; shown as an error, never saved, never sent back as history. */
export interface ChatTurn { role: 'rider' | 'coach'; text: string; at?: string; error?: true }

/**
 * A question from the rider, answered with the same picture of the day the
 * daily note uses, plus what the coach already said today. Answers only: the
 * plan changes through the suggested-changes review, never from here.
 */
export async function askCoach(apiKey: CoachKey, ctx: CoachContext, turns: ChatTurn[], question: string, earlier: string[] = [], packet?: string): Promise<string> {
  return callCoach(apiKey, { maxTokens: 5000, system: questionSystem(ctx, earlier, packet), messages: [...chatHistory(turns), { role: 'user', content: question }] });
}

/** Earlier turns sent back as history: a question that got no answer goes with its error, so the two roles alternate. */
export function chatHistory(turns: ChatTurn[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  const kept = turns.filter((t, i) => !t.error && !(t.role === 'rider' && turns[i + 1]?.error));
  return kept.slice(-8).map((t) => ({ role: t.role === 'rider' ? 'user' as const : 'assistant' as const, content: t.text }));
}

/** What is on the Progress chart, for a question about it: the range, one line per visible series, and the sessions in the range. */
export interface ChartContext {
  profile: Profile;
  date: string;
  from: string;
  to: string;
  lines: string[];
  sessions: string[];
}

/**
 * A question about the Progress chart. The questions prompt, with the facts of
 * the day replaced by what the chart shows: each visible line's first, last,
 * lowest and highest with dates (and what kind of day came before a morning
 * reading), and the sessions in the range. Answers only; never changes the plan.
 */
export function chartSystem(ctx: ChartContext): string {
  return `${coachIntro(ctx.profile, ctx.date)} You are answering their questions about their training. ${ANSWER_RULES} ${SHARED_RULES}

The rider is looking at a chart of ${ctx.from} to ${ctx.to}. What it shows:
${ctx.lines.map((l) => '- ' + l).join('\n')}
Sessions in that range, newest first (date · kind · minutes · training load):
${ctx.sessions.length ? ctx.sessions.map((l) => '- ' + l).join('\n') : '- none'}`;
}

export async function askAboutChart(apiKey: CoachKey, ctx: ChartContext, question: string): Promise<string> {
  return callCoach(apiKey, { maxTokens: 5000, system: chartSystem(ctx), messages: [{ role: 'user', content: question }] });
}

/**
 * The re-check thinks (1 Nov 2026): one call judges the day from the evidence
 * packet and returns the note, an assessment, today's stance and any changes,
 * in a fixed JSON form. It thinks first, at high effort.
 */
export async function judgeDay(apiKey: CoachKey, profile: Profile, date: string, packet: string, stc = false): Promise<ReturnType<typeof readJudge>> {
  const r = await complete(cfgOf(apiKey), { system: judgeSystem(coachIntro(profile, date), MEDICAL_RULE, stc), messages: [{ role: 'user', content: packet }], schema: JUDGE_SCHEMA as unknown as Record<string, unknown>, maxTokens: 16000, think: 'high' });
  return readJudge(r);
}


/**
 * What the day's note was written from: the sessions (with their status and recording), the
 * rider's note and wellness flag, and the readiness band once the morning's wellness is in. The
 * note is rewritten when this changes: when the watch syncs and moves the band, not when only
 * a name in Settings changes. v5 (23 Oct 2026): the note is rewritten once, so it uses the rider's name exactly as set.
 */
export function noteSignature(d: { sessions: string[]; noteText?: string; badWellness?: boolean; wellnessToday: boolean; band: Readiness['band']; plan?: CoachPlan }): string {
  return `v5|${d.sessions.join(',')}|${d.noteText ?? ''}|${d.badWellness ? 'bad' : ''}|${d.wellnessToday ? d.band : 'nowellness'}|${d.plan ? `${d.plan.name}:${d.plan.phase ?? ''}` : ''}`;
}

// ── Step 2 (29 Oct): FTP estimate and zone analysis ────────────────────────

export type ThresholdMode = 'ftp' | 'zones';
export type Confidence = 'settled' | 'mixed' | 'thin';

export interface FtpAdvice { mode: 'ftp'; ftp?: number; why: string; confidence: Confidence; needsTest?: string; failed?: string }
export interface ZoneAdvice { mode: 'zones'; powerTops?: number[]; hrTops?: number[]; /** Step 4: breathing zone 1-4 tops, L/min (zone 2 top = VT1, zone 3 top = VT2). */ breathTops?: number[]; why: string[]; trust: string; confidence: Confidence; needsTest?: string; failed?: string }
export type ThresholdAdvice = FtpAdvice | ZoneAdvice;

/** The question for each mode, after the coach's introduction and the evidence (the lines from `gatherEvidence`). */
export function thresholdPrompt(profile: Profile, date: string, evidence: string[], mode: ThresholdMode): string {
  const ask = mode === 'ftp'
    ? `Give your best estimate of the rider's FTP today, in whole watts, and say in two or three plain sentences which evidence you leaned on and why. If the sources disagree by more than 5%, say so in "needsTest" and say which a fresh ramp test would settle; otherwise leave "needsTest" empty. A ramp test or 20-minute test in the last eight weeks is the anchor: start from its figure, and move away from it only when the evidence since shows it is wrong (best efforts since the test that prove more, or planned hard sessions that went the way described below), saying which. The best efforts on ordinary rides show what the rider has done, not the most they can do: most riders have not ridden an all-out 20 or 60 minutes lately, so the best 20-minute power × 0.95, the best 60-minute power and the critical power fit are each a floor under FTP, never a ceiling over it. Never give a number below the best 60-minute power. When there is no test in the last eight weeks, do not go above the best 20-minute power × 0.97 unless the planned hard sessions show the rider holding more, and say that a test would settle it. Use the judged planned hard sessions to say whether the current FTP is working in training: held with heart rate low means it is set low; fell short, or held with heart rate high, means it is set high. Use the power at a steady heart rate only to say which way fitness is moving, never as a number for FTP. If there is too little evidence, say so plainly in "why", set "confidence" to "thin", and give your best number anyway only if one source is solid; otherwise give 0.`
    : `Propose three zone tables for this rider: power (the tops of zones 1 to 6 in whole watts, each higher than the last), heart rate (the tops of zones 1 to 6 in whole bpm, each higher than the last, all below max heart rate; zone 7 runs to max) and breathing (the tops of zones 1 to 4 in liters of air a minute, to one decimal place, each higher than the last; zone 5 is open; zone 2's top is the first breathing threshold, VT1, and zone 3's top the second, VT2).

How to weigh the evidence:
- A test in the last eight weeks is the anchor. Where it has breathing thresholds, VT1 marks the top of endurance (power zone 2 and heart-rate zone 2) and VT2 the top of threshold (power zone 4 and heart-rate zone 4); place zone 3's top between them. Breathing thresholds stand in for the lactate thresholds (VT1 for LT1, VT2 for LT2).
- The riding history checks the test. One test can be off: a tired day, a breathing sensor sitting differently, a ramp that suits the rider better or worse than steady riding. Use the heart rate and the breathing measured in each power band over the window, drift on steady rides and the judged hard sessions to confirm each anchored boundary; where weeks of riding clearly disagree with the test, follow the riding and say why in "why".
- The current tables are only for comparison. Do not keep a boundary because it is the current one; keep it when the evidence supports it. With no recent test, the history decides; where it is too thin to move a boundary, leave that boundary as it is and say so.
- Zones the evidence cannot see (power zones 5 and 6, heart-rate zones 5 and 6) keep the rider's own shares of the threshold.
- Breathing: when the evidence shows the liters a minute rising little against power while breathing rate climbs, the sensor recorded breath size faintly; then breathing rate is the witness for the second threshold and breath size leveling off is the witness for the first. Antogo's own read of the rides with the sensor is evidence to weigh, not an instruction; where it found a first threshold and a test found the second, they are the anchors for the breathing table.

When you move a boundary, give one plain sentence for it in "why", naming the table, the zone and the number, from and to. Where the tables disagree about the same effort, say in "trust" which to trust and why, in one or two sentences; otherwise say they agree. Give breathing zones only when there is a test with breathing thresholds or at least four rides with breathing in the window; otherwise give an empty list for "breathTops" and say in "why" that there is not enough breathing data yet (and that a ramp test with the sensor, or more rides with it, would settle them). If the evidence is too thin overall, set "confidence" to "thin" and say in "why" what would be enough. Say in "needsTest" if a ramp test would settle something; otherwise leave it empty.`;
  return `${coachIntro(profile, date)} You are reviewing the rider's training thresholds. Write to the rider in the second person, in plain English: every number with its unit, no abbreviations a non-specialist would not know (say "training load", not "CTL"). Answer in the JSON form given.

${ask}

The evidence:
${evidence.map((l) => '- ' + l).join('\n')}`;
}

const CONFIDENCE = { type: 'string', enum: ['settled', 'mixed', 'thin'], description: 'settled: the evidence agrees; mixed: it disagrees; thin: too little of it.' };
const FTP_SCHEMA = {
  type: 'object',
  properties: {
    ftp: { type: 'integer', description: 'The FTP estimate in watts; 0 when there is too little evidence to give one.' },
    why: { type: 'string', description: 'Two or three plain sentences: which evidence, and why.' },
    confidence: CONFIDENCE,
    needsTest: { type: 'string', description: 'What a ramp test would settle, in one sentence; empty when nothing.' },
  },
  required: ['ftp', 'why', 'confidence', 'needsTest'],
  additionalProperties: false,
};
const ZONE_SCHEMA = {
  type: 'object',
  properties: {
    powerTops: { type: 'array', items: { type: 'integer' }, description: 'Tops of power zones 1-6 in watts.' },
    hrTops: { type: 'array', items: { type: 'integer' }, description: 'Tops of heart-rate zones 1-6 in bpm.' },
    breathTops: { type: 'array', items: { type: 'number' }, description: 'Tops of breathing zones 1-4 in liters a minute; empty when there is not enough breathing data.' },
    why: { type: 'array', items: { type: 'string' }, description: 'One sentence per boundary moved; or what evidence would be enough.' },
    trust: { type: 'string', description: 'Where the two tables disagree, which to trust and why; or that they agree.' },
    confidence: CONFIDENCE,
    needsTest: { type: 'string', description: 'What a ramp test would settle; empty when nothing.' },
  },
  required: ['powerTops', 'hrTops', 'breathTops', 'why', 'trust', 'confidence', 'needsTest'],
  additionalProperties: false,
};

const ascending = (xs: unknown): number[] | undefined => {
  if (!Array.isArray(xs) || xs.length !== 6) return undefined;
  const n = xs.map((x) => Math.round(Number(x)));
  for (let i = 0; i < 6; i++) if (!(n[i] > 0) || (i > 0 && n[i] <= n[i - 1])) return undefined;
  return n;
};
/** Four rising breathing tops in L/min (one decimal place), or undefined. */
const breathAscending = (xs: unknown): number[] | undefined => {
  if (!Array.isArray(xs) || xs.length !== 4) return undefined;
  const n = xs.map((x) => Math.round(Number(x) * 10) / 10);
  for (let i = 0; i < 4; i++) if (!(n[i] > 0) || (i > 0 && n[i] <= n[i - 1])) return undefined;
  return n;
};
const conf = (x: unknown): Confidence => (x === 'settled' || x === 'mixed' || x === 'thin' ? x : 'mixed');
const str = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x.trim() : undefined);

/**
 * The coach's answer, checked: an FTP outside what the best efforts allow is
 * brought inside them; zone tables must be six rising tops (heart rate below
 * max) or they are dropped. A reply that can't be read says why.
 */
export function readThreshold(mode: ThresholdMode, data: { content?: Array<{ type: string; text?: string }>; stop_reason?: string }, limits: { best20?: number; best60?: number; maxHr?: number; test?: number } = {}): ThresholdAdvice {
  const raw = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
  let v: Record<string, unknown> | undefined;
  if (data.stop_reason !== 'max_tokens') { try { const j = JSON.parse(raw); if (j && typeof j === 'object') v = j; } catch { /* below */ } }
  const failed = !v ? (data.stop_reason === 'max_tokens' ? 'the reply was cut off before it finished' : 'the reply could not be read') : undefined;
  if (mode === 'ftp') {
    if (!v) return { mode, why: '', confidence: 'thin', failed };
    let ftp = Math.round(Number(v.ftp));
    if (!(ftp > 0)) ftp = 0;
    // A guard against an invented number: nothing above what the rider has shown. What they have shown is the higher
    // of their best 20 minutes × 0.97 and a test in the last eight weeks (28 Nov 2026: the best 20 minutes of ordinary
    // rides alone cut a rider's estimate to 60 W under a fresh ramp test, since few riders ride 20 minutes all-out).
    if (ftp && limits.best20) ftp = Math.min(ftp, Math.max(Math.round(limits.best20 * 0.97), limits.test ?? 0));
    if (ftp && limits.best60) ftp = Math.max(ftp, limits.best60);
    const why = str(v.why);
    if (!why) return { mode, why: '', confidence: 'thin', failed: 'the reply was missing its reasoning' };
    return { mode, ftp: ftp || undefined, why, confidence: conf(v.confidence), needsTest: str(v.needsTest) };
  }
  if (!v) return { mode, why: [], trust: '', confidence: 'thin', failed };
  const powerTops = ascending(v.powerTops);
  let hrTops = ascending(v.hrTops);
  if (hrTops && limits.maxHr && hrTops[5] >= limits.maxHr) hrTops = undefined;
  const breathTops = breathAscending(v.breathTops);
  const why = Array.isArray(v.why) ? v.why.map(str).filter((x): x is string => !!x) : [];
  return { mode, powerTops, hrTops, breathTops, why, trust: str(v.trust) ?? '', confidence: conf(v.confidence), needsTest: str(v.needsTest), failed: !powerTops && !hrTops && !breathTops && !why.length ? 'the reply had no zones and no reasons' : undefined };
}

/** Ask the coach for an FTP estimate or a zone analysis, from the evidence lines. */
export async function askThreshold(apiKey: CoachKey, profile: Profile, date: string, evidence: string[], mode: ThresholdMode, limits: { best20?: number; best60?: number; maxHr?: number; test?: number } = {}): Promise<ThresholdAdvice> {
  const r = await complete(cfgOf(apiKey), { messages: [{ role: 'user', content: thresholdPrompt(profile, date, evidence, mode) }], schema: (mode === 'ftp' ? FTP_SCHEMA : ZONE_SCHEMA) as unknown as Record<string, unknown>, maxTokens: 8000, think: 'medium' });
  return readThreshold(mode, r, limits);
}

// ---- the coach on Progress (11 Nov 2026) ----------------------------------------

/** What the Progress page shows, in words: the only thing the coach is sent about it. */
export interface PageFacts {
  profile: Profile;
  date: string;
  from: string;
  to: string;
  /** The range in words, the goal and the plan. */
  context: string[];
  /** The ticker's cells, one line each. */
  ticker: string[];
  /** Key numbers, one line each: now, at the start of the period shown, change. */
  key: string[];
  /** Each card that has numbers: its id (for the reply only), its title and its readout. */
  cards: Array<{ id: string; title: string; readout: string }>;
}

export const PROGRESS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'cards'],
  properties: {
    headline: { type: 'string' },
    cards: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['card', 'line'], properties: { card: { type: 'string' }, line: { type: 'string' } } } },
  },
} as const;

const PAGE_RULES = 'Speak plainly, to the rider in the second person, with no headings and no exclamation marks. Explain any training term you use in a few words, or use the plain word instead (fitness, fatigue, form, training load); never write abbreviations such as CTL, ATL, TSB, EF, VT1 or VT2, and never write the card ids. Rest only on the numbers given; do not invent any. When the numbers are too few to judge, say so rather than guess.';

function pageBlock(f: PageFacts): string {
  return `The rider is looking at their Progress page for ${f.from} to ${f.to}. Everything it shows:
${f.context.map((l) => '- ' + l).join('\n')}
The numbers at the top:
${f.ticker.map((l) => '- ' + l).join('\n') || '- none'}
Key numbers (now · at the start of the period shown · change):
${f.key.map((l) => '- ' + l).join('\n') || '- none'}
The cards (id · title: what the card's numbers say):
${f.cards.map((c) => `- ${c.id} · ${c.title}: ${c.readout}`).join('\n') || '- none'}`;
}

/** On Progress the coach is told only what the page shows, and the name as set: no profile details beyond those. */
function pageIntro(profile: Profile): string {
  return `You are the rider's cycling coach, reading their Progress page with them. ${nameRule(profile)} Units: ${unitsWords(profile)}.${familyNote()}`;
}

export function progressSystem(f: PageFacts): string {
  return `${pageIntro(f.profile)} ${PAGE_RULES} ${MEDICAL_RULE} ${SCALE}

${pageBlock(f)}`;
}

export const PROGRESS_ASK = 'Write two things. "headline": two or three sentences on where my fitness and progress stand over this range: what is going well, what to watch, and whether my goal is on course when there is one. "cards": for each card whose numbers are enough to say something, one or two sentences on what that card\'s numbers mean for me, resting only on that card\'s own line above; give its id as "card". Leave out any card with too little to go on.';

/** One request: the headline and every card's line. */
export async function writeProgress(key: CoachKey, f: PageFacts): Promise<{ headline: string; cards: Record<string, string> }> {
  const r = await complete(cfgOf(key), { system: progressSystem(f), messages: [{ role: 'user', content: PROGRESS_ASK }], schema: PROGRESS_SCHEMA as unknown as Record<string, unknown>, maxTokens: 10000 });
  const text = readText(r, 'Press Try again.');
  let v: { headline?: unknown; cards?: unknown };
  try { v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('The coach\'s reply was not in the form the page needs. Try again.'); }
  if (typeof v.headline !== 'string' || !v.headline.trim()) throw new Error('The coach sent no summary. Try again.');
  const ids = new Set(f.cards.map((c) => c.id));
  const cards: Record<string, string> = {};
  if (Array.isArray(v.cards)) for (const c of v.cards as Array<{ card?: unknown; line?: unknown }>) {
    if (typeof c?.card === 'string' && ids.has(c.card) && typeof c.line === 'string' && c.line.trim()) cards[c.card] = coachWords(c.line, f.profile);
  }
  return { headline: coachWords(v.headline, f.profile), cards };
}

/** A question about the whole page. */
export async function askProgress(key: CoachKey, f: PageFacts, question: string): Promise<string> {
  return coachWords(await callCoach(key, { maxTokens: 5000, system: `${progressSystem(f)}\n\n${ANSWER_RULES}`, messages: [{ role: 'user', content: question }] }), f.profile);
}

/** A question about one card: that card's numbers, what is switched on in it, and the range. */
export async function askProgressCard(key: CoachKey, f: PageFacts, card: { title: string; readout: string; extra?: string }, question: string): Promise<string> {
  const system = `${pageIntro(f.profile)} ${PAGE_RULES} ${ANSWER_RULES} ${MEDICAL_RULE} ${SCALE}

The rider is looking at the "${card.title}" card on their Progress page, for ${f.from} to ${f.to}.
${f.context.map((l) => '- ' + l).join('\n')}
- What the card shows: ${card.readout || 'little yet'}${card.extra ? `\n- Switched on in it: ${card.extra}` : ''}`;
  return coachWords(await callCoach(key, { maxTokens: 5000, system, messages: [{ role: 'user', content: question }] }), f.profile);
}

/** Ordinary words that can begin a name ("And" for Andrew): never taken for a shortened name. */
const COMMON = new Set(['and', 'all', 'also', 'any', 'are', 'but', 'can', 'did', 'for', 'had', 'has', 'her', 'his', 'how', 'may', 'more', 'most', 'not', 'now', 'one', 'our', 'out', 'over', 'she', 'still', 'the', 'then', 'this', 'too', 'two', 'way', 'well', 'what', 'when', 'will', 'with', 'yes', 'you', 'your']);

const JARGON: Array<[RegExp, string]> = [
  [/\bCTL\b/g, 'fitness'], [/\bATL\b/g, 'fatigue'], [/\bTSB\b/g, 'form'], [/\bEF\b/g, 'watts per heartbeat'],
  [/\bVT1\b/g, 'first breathing threshold'], [/\bVT2\b/g, 'second breathing threshold'],
  [/\b(?:restinghr|wkg|morning|consistency|durability|records|breathing|totals|aerobic|wellness|zones|power|load|tests|body|key|fitness|weight)[-_ ]?card\b/gi, 'card'],
];

/**
 * The safety net on everything the coach says on Progress: the judge's net for stray refs, the abbreviations a
 * rider was never shown turned into words, and the rider's name made whole wherever the coach shortened it.
 */
export function coachWords(text: string, profile: Pick<Profile, 'name'>): string {
  let out = plainWords(text, new Map());
  for (const [re, w] of JARGON) out = out.replace(re, w);
  const name = profile.name?.trim();
  if (name) {
    const whole = name.split(/\s+/)[0];
    // A shortened form of the name ("zoo" for "zooharris") becomes the name as set.
    // Only where it is used to address the rider: a capitalised word directly before a comma or the end of a sentence.
    out = out.replace(/\b([A-Z][A-Za-z]{2,})(?=[,.!?])/g, (m) => (m.length < whole.length && whole.toLowerCase().startsWith(m.toLowerCase()) && !COMMON.has(m.toLowerCase()) ? whole : m));
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

/**
 * A question about part of an activity, in its chart opened large (22 Nov 2026, brief Part C6). The coach is sent
 * the numbers for the part selected and what is laid over it, never the raw recording.
 */
export interface ActivityPartFacts {
  profile: Profile;
  /** "Saturday Nov 21: Long ride (a ride)". */
  activity: string;
  /** "the whole activity", "the lap Hard effort 2 of 3, 32:10 to 37:10", "32:10 to 41:00". */
  part: string;
  lines: string[];
  over: string;
}
export function activityPartSystem(f: ActivityPartFacts): string {
  return `You are the rider's cycling coach, looking at one of their activities with them, its chart opened large. ${nameRule(f.profile)} Units: ${unitsWords(f.profile)}. ${PAGE_RULES} ${ANSWER_RULES} ${MEDICAL_RULE}
When you mention a session, name it by its day and its name (for example "Saturday's long ride"), never by a code.

The activity: ${f.activity}.
The part the rider has selected: ${f.part}.
Laid over the chart: ${f.over}.
${f.lines.map((l) => '- ' + l).join('\n')}`;
}
export async function askActivityPart(key: CoachKey, f: ActivityPartFacts, question: string): Promise<string> {
  return coachWords(await callCoach(key, { maxTokens: 5000, system: activityPartSystem(f), messages: [{ role: 'user', content: question }] }), f.profile);
}
