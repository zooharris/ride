import { useEffect, useState } from 'preact/hooks';
import { saveProfile, riderProfile } from '../data/db';
import { ensureBreathLog } from '../data/thresholds';
import { breathNewest, breathSetOf, breathSourceWords, breathTops, sameBreath, type BreathEntry } from '../engine/breathLog';
import type { Profile } from '../engine/types';
import { fmtDate } from './derived';
import { ask } from './ask';
import { notify } from './store';
import { toast } from './Toast';

const tenth = (v: number) => Math.round(v * 10) / 10;
/** "First 37.5, second 40.4 L/min", with what an entry does not hold left out. */
export function breathWords(e: BreathEntry): string {
  const { vt1Ve: a, vt2Ve: b } = e.set;
  return a && b ? `First ${tenth(a)}, second ${tenth(b)} L/min` : b ? `Second ${tenth(b)} L/min` : a ? `First ${tenth(a)} L/min` : 'Zones only';
}
export const topsWords = (tops: number[]): string => `${tops.map(tenth).join(' · ')} L/min`;

/** Your breathing history (22 Dec 2026): every set of breathing thresholds and zones the rider has had, each of which can be put back. */
export function BreathHistoryPanel({ profile, onChanged }: { profile: Profile; onChanged: () => void }) {
  const [list, setList] = useState<BreathEntry[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void ensureBreathLog().then((l) => setList(breathNewest(l))); }, [profile.updatedAt]);
  if (!list.length) return null;
  const now = breathSetOf(profile), missing = !profile.vt1Ve && !profile.vt2Ve;
  const day = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
  const back = async (e: BreathEntry) => {
    const tops = breathTops(e.set);
    if (!await ask(`Put these breathing numbers back?\n\n${breathWords(e)}, from ${day(e.day)}.${tops ? ` Zones 1 to 4 end at ${topsWords(tops)}.` : ''}\n\n${now ? 'They take the place of the ones in use now, which stay in this list.' : 'They are in use at once, here and on your other devices at their next sync.'}`, { ok: 'Put back' })) return;
    setBusy(true);
    try {
      const p = await riderProfile();
      if (p) await saveProfile({ ...p, ...e.set, breathSetOn: e.set.breathSetOn ?? e.day }, { breath: 'back' }, p);
      notify(); onChanged();
      toast({ ok: true, text: `Put back: ${breathWords(e).replace(/^./, (c) => c.toLowerCase())}.` });
    } catch (x) { toast({ ok: false, text: `Not saved: ${(x as Error).message}` }); } finally { setBusy(false); }
  };
  return (
    <details class="th-history th-breath" open={missing || undefined} style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">
      <summary><b class="small">Your breathing history</b> <span class="faint small">{list.length} {list.length === 1 ? 'entry' : 'entries'}</span></summary>
      <p class="muted small" style="margin:8px 0 10px">{missing ? 'No breathing thresholds are set now. These are the ones you have had: put any of them back with its button.' : 'Every set of breathing thresholds and zones you have had. Any of them can be put back. The list travels to your other devices and into Back up everything.'}</p>
      <div class="th-list stack" style="gap:4px">{list.map((e) => {
        const tops = breathTops(e.set), inUse = sameBreath(e.set, now);
        return (
          <div class="th-row row wrap small" key={e.id} style="gap:4px 10px;align-items:center;justify-content:space-between">
            <span><b class="num">{breathWords(e)}</b> from {day(e.day)} <span class="faint">· {breathSourceWords(e.source)}{tops && <> · zones end at <span style="white-space:nowrap">{topsWords(tops)}</span></>}</span></span>
            {inUse ? <span class="faint">In use</span> : <button class="btn quiet sm" disabled={busy} aria-label={`Put back the breathing numbers from ${day(e.day)}`} onClick={() => void back(e)}>Put back</button>}
          </div>
        );
      })}</div>
    </details>
  );
}
