import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../data/db';
import { stoppedReadings } from '../engine/stoppedReadings';
import type { Wellness } from '../engine/types';
import { fmtDate } from './derived';

const SEEN = 'stoppedReadingsSeen';

/**
 * Today's notice when a morning reading that used to arrive has stopped while the others still come (1 Dec 2026).
 * Said once for each reading and the day it stopped; the rule is in the engine and rests on the rider's own record.
 * The app changes nothing: it says what it sees and where to look.
 */
export function StoppedReadings({ wellness, today }: { wellness: Wellness[]; today: string }) {
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => { void getSetting<string[]>(SEEN, []).then(setSeen); }, []);
  const stopped = stoppedReadings(wellness, today);
  const key = (s: { field: string; last: string }) => `${s.field}:${s.last}`;
  const fresh = stopped.filter((s) => !seen?.includes(key(s)));
  if (!seen || !fresh.length) return null;
  const dismiss = () => { const next = [...new Set([...seen, ...stopped.map(key)])].slice(-60); setSeen(next); void setSetting(SEEN, next); };
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const day = (d: string) => fmtDate(d, { month: 'long', day: 'numeric' });
  return (
    <div class="panel accent" style="margin-bottom:14px" role="status">
      <b>{fresh.length === 1 ? `${cap(fresh[0].name)} has stopped arriving` : `${fresh.length} readings have stopped arriving`}</b>
      <p class="muted small" style="margin-top:4px">
        {fresh.length === 1 ? <>The last was on {day(fresh[0].last)}.</> : <>{fresh.map((s, i) => <>{i ? (i === fresh.length - 1 ? ' and ' : ', ') : ''}{i ? s.name : cap(s.name)} (last on {day(s.last)})</>)}.</>}
        {' '}Your other morning readings still arrive, so your device is sending. Usually the source of {fresh.length === 1 ? 'this reading' : 'these readings'} has been disconnected from the service your readings pass through, or the reading has been switched off on the device. Its chart will show a gap from that day.
      </p>
      <div class="row wrap" style="margin-top:10px;gap:8px">
        <a class="btn sm" href="#/help/two-sources">What to check</a>
        <button class="btn sm quiet" onClick={dismiss}>Dismiss</button>
      </div>
    </div>
  );
}
