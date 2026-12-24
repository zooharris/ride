/**
 * Workouts brought in as files: Zwift's .zwo, the plain-text .erg (watts) and .mrc (per cent of FTP), and FIT workout
 * files (type 5) from Garmin, Wahoo, TrainingPeaks, Intervals.icu or Antogo itself. Each becomes an Antogo workout:
 * steps as shares of threshold, repeats kept as repeats. A ramp (a warm-up that climbs, say) becomes one step with a
 * range from its lowest to its highest, which is how it is ridden outdoors. Nothing here assumes a rider: watts and
 * heart rates become shares through the rider's own numbers, passed in.
 */
import type { Basis, Family, Profile, Workout, WorkoutBlock, WorkoutStep } from '../cycling/engine/types';
import { onScale } from '../cycling/engine/metrics';
import { workoutStats } from '../cycling/engine/workout';
import { hrToPowerFraction, rideLadders } from '../cycling/engine/zones';
import { isFit, num, readFit, str, type FitMessage } from './fitRead';

export interface FileWorkout { workout: Workout; basis: Basis; /** Plain notes on anything in the file that could not be kept exactly. */ notes: string[] }
export const WORKOUT_EXTS = ['zwo', 'erg', 'mrc', 'fit'] as const;
export type WorkoutExt = (typeof WORKOUT_EXTS)[number];
export const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();

/** A step the file gives no length for (ends at a button or a distance) lasts this long here. */
export const OPEN_STEP_SECONDS = 300;

const FAMILY: Family[] = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2max', 'anaerobic', 'anaerobic'];
const round3 = (x: number) => Math.round(x * 1000) / 1000;

function finish(name: string, purpose: string, blocks: WorkoutBlock[], basis: Basis, id: string): Workout {
  if (!blocks.length) throw new Error('There are no steps in that workout file.');
  // What kind of workout it is does not depend on which metrics lead: it is judged by its steps, as it always was.
  const st = onScale({ family: 'conventional', scoring: 'steps' }, () => workoutStats(blocks));
  const family: Family = st.dominantZone === 3 && st.intensityFactor >= 0.8 ? 'sweetspot' : FAMILY[st.dominantZone - 1];
  return { id, name: name.trim() || 'Workout', kind: 'ride', family, purpose: purpose.trim(), phases: ['any'], bases: basis === 'hr' ? ['hr', 'power'] : ['power', 'hr'], setting: 'any', blocks, source: 'mine' };
}
const step = (seconds: number, lo: number, hi?: number, label?: string, cadence?: number): WorkoutStep => ({
  kind: 'step', seconds: Math.max(1, Math.round(seconds)), intensity: round3(Math.min(lo, hi ?? lo)),
  ...(hi != null && Math.abs(hi - lo) >= 0.005 ? { intensityHigh: round3(Math.max(lo, hi)) } : {}),
  ...(label ? { label } : {}), ...(cadence ? { cadence: Math.round(cadence) } : {}),
});

// ── .zwo ────────────────────────────────────────────────────────────────────

const attrs = (s: string): Record<string, string> => { const o: Record<string, string> = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*["']([^"']*)["']/g)) o[m[1].toLowerCase()] = m[2]; return o; };
const unxml = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();
const tagText = (xml: string, t: string) => { const m = new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(xml); return m ? unxml(m[1]) : ''; };

export function readZwo(text: string, fileName: string, id = newFileId()): FileWorkout {
  if (!/<workout_file\b/i.test(text)) throw new Error('That is not a Zwift workout file.');
  const notes: string[] = [];
  const body = /<workout\b[^>]*>([\s\S]*?)<\/workout>/i.exec(text)?.[1] ?? '';
  const blocks: WorkoutBlock[] = [];
  const re = /<(\w+)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;
  const f = (a: Record<string, string>, k: string) => (a[k] != null && a[k] !== '' && Number.isFinite(Number(a[k])) ? Number(a[k]) : undefined);
  for (let m = re.exec(body); m; m = re.exec(body)) {
    const kind = m[1].toLowerCase(), a = attrs(m[2]), inner = m[3] ?? '';
    const dur = f(a, 'duration') ?? 0, cad = f(a, 'cadence');
    const cues = [...inner.matchAll(/<textevent\b([^>]*?)\/?>/gi)].map((t) => attrs(t[1])).filter((t) => t.message).map((t) => ({ at: Number(t.timeoffset ?? 0) || 0, text: t.message }));
    let s: WorkoutStep | undefined;
    if (kind === 'steadystate') {
      const p = f(a, 'power'), lo = f(a, 'powerlow') ?? p, hi = f(a, 'powerhigh') ?? p;
      if (lo != null && dur > 0) s = step(dur, lo, hi, undefined, cad);
    } else if (kind === 'warmup' || kind === 'cooldown' || kind === 'ramp') {
      const lo = f(a, 'powerlow'), hi = f(a, 'powerhigh');
      if (lo != null && hi != null && dur > 0) s = step(dur, lo, hi, kind === 'warmup' ? 'Warm-up' : kind === 'cooldown' ? 'Cool-down' : 'Ramp', cad);
    } else if (kind === 'freeride') {
      if (dur > 0) s = { kind: 'step', seconds: Math.round(dur), intensity: 0.55, intensityHigh: 0.75, noFloor: true, label: 'Free riding' };
    } else if (kind === 'maxeffort') {
      if (dur > 0) s = { kind: 'step', seconds: Math.round(dur), intensity: 1.5, allOut: true, label: 'All out' };
    } else if (kind === 'intervalst') {
      const times = Math.max(1, Math.round(f(a, 'repeat') ?? 1)), on = f(a, 'onduration') ?? 0, off = f(a, 'offduration') ?? 0;
      const onP = f(a, 'onpower') ?? f(a, 'poweronlow'), onHi = f(a, 'poweronhigh') ?? onP, offP = f(a, 'offpower') ?? f(a, 'powerofflow'), offHi = f(a, 'poweroffhigh') ?? offP;
      const steps: WorkoutStep[] = [];
      if (on > 0 && onP != null) steps.push(step(on, onP, onHi, 'On', f(a, 'cadence')));
      if (off > 0 && offP != null) steps.push(step(off, offP, offHi, 'Off', f(a, 'cadenceresting')));
      if (steps.length) blocks.push(times > 1 ? { kind: 'repeat', times, steps } : steps[0]);
      continue;
    } else if (kind !== 'textevent') notes.push(`A step of a kind Antogo Cockpit does not know (${m[1]}) was left out.`);
    if (s) { if (cues.length) s.cues = cues; blocks.push(s); }
  }
  const name = tagText(text, 'name') || fileName.replace(/\.zwo$/i, '');
  return { workout: finish(name, tagText(text, 'description'), blocks, 'power', id), basis: 'power', notes };
}

// ── .erg and .mrc ───────────────────────────────────────────────────────────

/** An .erg gives watts, an .mrc per cent of FTP. Watts become shares of the FTP the file names, or else the rider's. */
export function readErgMrc(text: string, fileName: string, riderFtp: number, id = newFileId()): FileWorkout {
  const mrc = /\.mrc$/i.test(fileName) || /\bPERCENT\b/i.test(text);
  const head = /\[COURSE HEADER\]([\s\S]*?)\[END COURSE HEADER\]/i.exec(text)?.[1] ?? '';
  const data = /\[COURSE DATA\]([\s\S]*?)\[END COURSE DATA\]/i.exec(text)?.[1];
  if (data == null) throw new Error('That is not an .erg or .mrc workout file.');
  const headVal = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*(.+)$`, 'im').exec(head)?.[1]?.trim();
  const fileFtp = Number(headVal('FTP'));
  const ftp = Number.isFinite(fileFtp) && fileFtp > 0 ? fileFtp : riderFtp;
  if (!mrc && !(ftp > 0)) throw new Error('This file gives its targets in watts, and your FTP is not known yet. Set your FTP in My profile, and then add the file again.');
  const notes: string[] = [];
  if (!mrc && !(Number.isFinite(fileFtp) && fileFtp > 0)) notes.push(`The file gives watts but no FTP; they were read against your FTP of ${Math.round(riderFtp)} W.`);
  const pts = data.split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([t, v]) => [t * 60, mrc ? v / 100 : v / ftp] as [number, number]);
  const blocks: WorkoutBlock[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
    if (t1 - t0 < 1) continue;
    const last = blocks[blocks.length - 1] as WorkoutStep | undefined;
    // Two pieces at the same level are one step.
    if (last && Math.abs(v0 - v1) < 0.005 && !last.intensityHigh && Math.abs(last.intensity - v0) < 0.005) { last.seconds += Math.round(t1 - t0); continue; }
    blocks.push(step(t1 - t0, v0, v1, Math.abs(v1 - v0) >= 0.005 ? 'Ramp' : undefined));
  }
  const name = headVal('DESCRIPTION') || headVal('FILE NAME') || fileName.replace(/\.(erg|mrc)$/i, '');
  return { workout: finish(name, '', foldRepeats(blocks as WorkoutStep[]), 'power', id), basis: 'power', notes };
}

/**
 * A plain list of steps with a pattern that comes round again and again (on, off, on, off...) becomes a set, as it was
 * meant: the longest run of one to four steps repeated at least twice in a row, from the left.
 */
export function foldRepeats(steps: WorkoutStep[]): WorkoutBlock[] {
  const same = (a: WorkoutStep, b: WorkoutStep) => a.seconds === b.seconds && a.intensity === b.intensity && a.intensityHigh === b.intensityHigh && !a.cues && !b.cues;
  const out: WorkoutBlock[] = [];
  let i = 0;
  while (i < steps.length) {
    let best: { k: number; times: number } | undefined;
    for (let k = 1; k <= 4; k++) {
      let times = 1;
      while (i + (times + 1) * k <= steps.length && steps.slice(i, i + k).every((s, j) => same(s, steps[i + times * k + j]))) times++;
      if (times >= 2 && (!best || times * k > best.times * best.k)) best = { k, times };
    }
    if (best) { out.push({ kind: 'repeat', times: best.times, steps: steps.slice(i, i + best.k) }); i += best.k * best.times; }
    else out.push(steps[i++]);
  }
  return out;
}

// ── FIT workout files ───────────────────────────────────────────────────────

const DUR_TIME = 0, DUR_REPEAT = 6;
const TGT_HR = 1, TGT_OPEN = 2, TGT_POWER = 4;
const INT_WARMUP = 2, INT_COOLDOWN = 3, INT_RECOVERY = 4;

export function readFitWorkout(bytes: Uint8Array, fileName: string, profile: Profile, id = newFileId()): FileWorkout {
  const msgs = readFit(bytes);
  const fileId = msgs.find((m) => m.global === 0);
  if (fileId && num(fileId, 0) !== 5) throw new Error(num(fileId, 0) === 4 ? 'That is a ride, not a workout. Add it under Activities.' : 'That FIT file holds no workout.');
  const head = msgs.find((m) => m.global === 26);
  const raw = msgs.filter((m) => m.global === 27);
  if (!raw.length) throw new Error('That FIT file holds no workout.');
  const sport = head ? num(head, 4) : undefined;
  if (sport != null && sport !== 2 && sport !== 0) throw new Error('That workout is not for the bike.');
  const notes: string[] = [];
  const ladders = rideLadders(profile);
  const need = (n: number, what: string, gives: string): number => { if (!(n > 0)) throw new Error(`This file gives its targets in ${gives}, and your ${what} is not known yet. Set it in My profile, and then add the file again.`); return n; };
  // A share of threshold heart rate, as the share of FTP Antogo writes a step in.
  const ofLthr = (share: number) => hrToPowerFraction(share, ladders.hr, ladders.power);
  let hrSteps = 0, powerSteps = 0, open = 0;
  // Each step as it stands in the file, with its index; a repeat step folds the ones before it into a set.
  const items: Array<{ idx: number; block: WorkoutBlock }> = [];
  raw.forEach((m: FitMessage, i) => {
    const idx = num(m, 254) ?? i, dType = num(m, 1) ?? DUR_TIME, dVal = num(m, 2);
    if (dType === DUR_REPEAT) {
      const from = dVal ?? 0, times = Math.max(1, num(m, 4) ?? 1);
      const inSet = items.filter((x) => x.idx >= from);
      items.splice(items.length - inSet.length, inSet.length);
      const steps = inSet.flatMap((x) => (x.block.kind === 'step' ? [x.block] : x.block.steps));
      if (steps.length) items.push({ idx: from, block: times > 1 ? { kind: 'repeat', times, steps } : steps[0] });
      return;
    }
    let seconds = dType === DUR_TIME && dVal ? dVal / 1000 : 0;
    if (!(seconds > 0)) { seconds = OPEN_STEP_SECONDS; open++; }
    const tType = num(m, 3) ?? TGT_OPEN, zone = num(m, 4), lo = num(m, 5), hi = num(m, 6), intensityKind = num(m, 7);
    const name = str(m, 0) ?? (intensityKind === INT_WARMUP ? 'Warm-up' : intensityKind === INT_COOLDOWN ? 'Cool-down' : intensityKind === INT_RECOVERY ? 'Recovery' : undefined);
    const cad = num(m, 19) === 3 ? num(m, 21) : undefined;
    let s: WorkoutStep;
    if (tType === TGT_POWER && (lo != null || hi != null)) {
      powerSteps++;
      const share = (x: number) => (x > 1000 ? (x - 1000) / need(profile.ftp, 'FTP', 'watts') : x / 100);
      s = step(seconds, share(lo ?? hi!), share(hi ?? lo!), name, cad);
    } else if (tType === TGT_POWER && zone) {
      powerSteps++;
      const z = ladders.power[Math.min(6, zone - 1)];
      s = step(seconds, z.low, Number.isFinite(z.high) ? z.high : z.low + 0.2, name, cad);
    } else if (tType === TGT_HR && (lo != null || hi != null)) {
      hrSteps++;
      const share = (x: number) => ofLthr((x > 100 ? x - 100 : (x / 100) * need(profile.maxHr, 'maximum heart rate', 'shares of the maximum heart rate')) / need(profile.lthr, 'threshold heart rate', 'heart rate'));
      s = step(seconds, share(lo ?? hi!), share(hi ?? lo!), name, cad);
    } else if (tType === TGT_HR && zone) {
      hrSteps++;
      const z = ladders.hr[Math.min(6, zone - 1)];
      s = step(seconds, ofLthr(z.low), ofLthr(Number.isFinite(z.high) ? z.high : z.low + 0.05), name, cad);
    } else {
      // No target: ride as you like. Easy unless the file calls it work.
      s = intensityKind === INT_WARMUP || intensityKind === INT_COOLDOWN || intensityKind === INT_RECOVERY
        ? { kind: 'step', seconds: Math.round(seconds), intensity: 0.5, intensityHigh: 0.7, noFloor: true, ...(name ? { label: name } : {}) }
        : { kind: 'step', seconds: Math.round(seconds), intensity: 1.2, allOut: true, label: name ?? 'All out' };
    }
    const note = str(m, 8);
    if (note) s.cues = [{ at: 0, text: note }];
    items.push({ idx, block: s });
  });
  if (open) notes.push(`${open === 1 ? 'One step ends' : `${open} steps end`} at a button or a distance in the file; here ${open === 1 ? 'it lasts' : 'each lasts'} ${OPEN_STEP_SECONDS / 60} minutes.`);
  const basis: Basis = hrSteps > powerSteps ? 'hr' : 'power';
  const title = (head && str(head, 8)) || fileName.replace(/\.fit$/i, '');
  return { workout: finish(title, (head && str(head, 17)) ?? '', items.map((x) => x.block), basis, id), basis, notes };
}

// ── any of them ─────────────────────────────────────────────────────────────

export const newFileId = () => `file-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Read a workout file of any kind Cockpit takes. Throws, in plain words, when it cannot. */
export function readWorkoutFile(name: string, bytes: Uint8Array, profile: Profile, id = newFileId()): FileWorkout {
  const ext = extOf(name);
  if (ext === 'fit' || isFit(bytes)) return readFitWorkout(bytes, name, profile, id);
  const text = new TextDecoder().decode(bytes);
  if (ext === 'zwo' || /<workout_file\b/i.test(text)) return readZwo(text, name, id);
  if (ext === 'erg' || ext === 'mrc' || /\[COURSE DATA\]/i.test(text)) return readErgMrc(text, name, profile.ftp, id);
  throw new Error('Antogo Cockpit reads workouts from .zwo, .erg, .mrc and .fit files.');
}
