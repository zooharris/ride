import { riderProfile, saveProfile } from '../data/db';
import { APP_SHORT_NAME } from '../appName';
import { pounds } from '../engine/units';
import { credentials, startChangeOver } from '../sync/syncService';
import { declineNumbers, numbersToOffer, takeNumbers, type NumberDiff } from '../sync/serviceNumbers';
import { ask } from './ask';
import { notify } from './store';
import { toast } from './Toast';

/** The question, when Intervals.icu holds other numbers than Antogo's. */
export function numbersQuestion(diffs: NumberDiff[]): string {
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return [
    'Use the numbers from Intervals.icu?',
    `Your Intervals.icu account holds ${diffs.length === 1 ? 'a number that differs' : 'numbers that differ'} from ${APP_SHORT_NAME}’s. Nothing here has changed.`,
    ...diffs.map((d) => `${cap(d.name)}: ${d.here ? `${d.here} in ${APP_SHORT_NAME}` : `not set in ${APP_SHORT_NAME}`}, ${d.there} in Intervals.icu.`),
    `If you keep yours, ${APP_SHORT_NAME} does not ask again until Intervals.icu holds a different one. Intervals.icu keeps its own too, and works out the workouts ${APP_SHORT_NAME} sends there with it, until the two are the same.`,
  ].join('\n\n');
}

let asking = false;
/** Ask, if there is something to ask about. A yes takes the numbers listed, and the thresholds among them join their histories. */
export async function offerServiceNumbers(put: typeof ask = ask): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try {
    const p = await riderProfile();
    if (!p || !(await credentials())) return false;
    const o = await numbersToOffer(p, pounds(p));
    if (!o) return false;
    const keys = o.diffs.map((d) => d.key);
    if (!(await put(numbersQuestion(o.diffs), { ok: 'Use these', cancel: 'Keep mine' }))) { await declineNumbers(o.numbers, keys); return false; }
    const now = (await riderProfile()) ?? p;
    await saveProfile(takeNumbers(now, o.numbers, keys), { from: 'service' }, now);
    void startChangeOver().catch(() => {});
    notify();
    toast({ ok: true, text: `${keys.length === 1 ? 'The number' : 'The numbers'} from Intervals.icu ${keys.length === 1 ? 'is' : 'are'} now ${APP_SHORT_NAME}’s too.` });
    return true;
  } finally { asking = false; }
}
