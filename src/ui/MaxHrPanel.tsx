/**
 * Offers the maximum heart rate a hard effort has shown, to a rider who does not know theirs (24 Dec 2026). It used to be
 * set from any recording, a ride still going included, without a word before. The rule is engine/maxHr.
 */
import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../data/db';
import { knownMaxHr, markMine } from '../engine/known';
import { applyNumbers } from './testService';
import { maxHrFound } from './maxHrSeen';
import { fmtDate } from './derived';
import type { AppData } from './store';
import { APP_SHORT_NAME } from '../appName';

/** The number the rider last said "Not now" to: a higher one is offered again, the same one is not. */
const DECLINED = 'maxHrDeclined';

export function MaxHrPanel({ data }: { data: AppData }) {
  const [offer, setOffer] = useState<{ bpm: number; date: string } | undefined>(undefined);
  const p = data.profile;
  const ask = !!p?.unsure?.maxHr;
  useEffect(() => {
    let alive = true;
    if (!ask || !p) { setOffer(undefined); return; }
    void getSetting<number>(DECLINED, 0).then((declined) => maxHrFound(p, declined)).then((x) => { if (alive) setOffer(x); }).catch(() => undefined);
    return () => { alive = false; };
  }, [ask, p?.maxHr, p?.lthr, data.rides.length]);
  if (!p || !ask || !offer) return null;
  const known = knownMaxHr(p);
  return (
    <section class="panel" style="margin-top:14px;padding:14px 16px">
      <h3 style="margin:0 0 4px;font-size:16px">Your riding has shown a maximum heart rate of {offer.bpm} bpm</h3>
      <p class="small muted" style="margin:0">You held it for thirty seconds in a hard effort on {fmtDate(offer.date, { month: 'long', day: 'numeric' })}. {known ? `The one in use, ${known} bpm, is ${APP_SHORT_NAME}’s reckoning from ${p.unsure!.maxHr!.estimate}.` : 'Yours is not known yet.'}</p>
      <div class="row wrap" style="gap:8px;margin-top:10px">
        <button class="btn primary" onClick={() => void applyNumbers({ maxHr: offer.bpm, maxHrLearned: offer.bpm, unsure: markMine(p, ['maxHr']).unsure }, `maximum heart rate ${offer.bpm} bpm`)}>Use {offer.bpm} bpm as my maximum heart rate</button>
        <button class="btn quiet" onClick={() => { void setSetting(DECLINED, offer.bpm); setOffer(undefined); }}>Not now</button>
      </div>
    </section>
  );
}

