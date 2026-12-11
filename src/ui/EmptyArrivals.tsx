import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../data/db';
import { emptyArrivals } from '../engine/emptyArrivals';
import type { Ride } from '../engine/types';
import { APP_SHORT_NAME } from '../appName';
import { appKey, inApp } from '../shell';
import { fetchGarmin } from '../sync/garminAuto';
import { setGarminOn, watchGarmin, type GarminState } from '../sync/garminSource';
import { fmtDate } from './derived';
import { toast } from './Toast';

const SEEN = 'emptyArrivalsSeen';

/**
 * Today's notice when recent activities arrive from Intervals.icu without their detail (30 Nov 2026, as Todd decided):
 * said once for each such activity, with why, and an offer. With a Garmin key saved in the app, the offer is to bring
 * them from Garmin; without one, to add the key. Nothing is switched by itself.
 */
export function EmptyArrivals({ rides, today }: { rides: Ride[]; today: string }) {
  const empty = emptyArrivals(rides, today);
  const [seen, setSeen] = useState<string[] | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [g, setG] = useState<GarminState | null>(null);
  useEffect(() => { void getSetting<string[]>(SEEN, []).then(setSeen); }, []);
  useEffect(() => { if (inApp()) void appKey.read().then((k) => setHasKey(!!k?.key)).catch(() => setHasKey(false)); else setHasKey(false); return watchGarmin(setG); }, []);
  const fresh = empty.filter((r) => !seen?.includes(r.id));
  if (!seen || hasKey === null || !fresh.length) return null;
  const dismiss = () => { const next = [...new Set([...seen, ...empty.map((r) => r.id)])].slice(-200); setSeen(next); void setSetting(SEEN, next); };
  // One pull, at the rider's word. If bringing from Garmin was not already switched on, it is switched off again when
  // this pull ends: nothing here changes where activities come from by itself.
  const bring = async () => {
    const was = !!g?.on;
    await setGarminOn(true);
    toast({ ok: true, text: 'Bringing your recent activities from Garmin. This carries on in the background.' });
    void fetchGarmin().finally(() => { if (!was) void setGarminOn(false); });
  };
  const days = [...new Set(fresh.map((r) => fmtDate(r.date, { month: 'short', day: 'numeric' })))];
  return (
    <div class="panel accent" style="margin-bottom:14px" role="status">
      <b>{fresh.length === 1 ? 'An activity arrived without its detail' : `${fresh.length} activities arrived without their detail`}</b>
      <p class="muted small" style="margin-top:4px">{fresh.length === 1 ? `The one on ${days[0]} came` : `Those on ${days.slice(0, 6).join(', ')}${days.length > 6 ? ' and others' : ''} came`} from Intervals.icu as an entry with nothing in it. Garmin now limits what Intervals.icu may pass on to other apps. Until {fresh.length === 1 ? 'it is' : 'they are'} filled, fitness, load and readiness do not count {fresh.length === 1 ? 'it' : 'them'}.</p>
      <p class="muted small" style="margin-top:6px">{hasKey ? <>Your Garmin key is saved in {APP_SHORT_NAME}, so it can bring {fresh.length === 1 ? 'this activity' : 'these activities'} straight from Garmin.</> : inApp() ? <>With your own Garmin key, {APP_SHORT_NAME} can bring activities straight from Garmin.</> : <>The {APP_SHORT_NAME} app for Mac, iPhone and iPad can bring activities straight from Garmin with your own key. Here, export the original from Garmin Connect and bring it in with Add activity files.</>}</p>
      <div class="row wrap" style="margin-top:10px;gap:8px">
        {hasKey ? <button class="btn sm primary" disabled={!!g?.running} onClick={() => void bring()}>{g?.running ? 'Bringing from Garmin…' : 'Bring them from Garmin'}</button>
          : inApp() ? <a class="btn sm primary" href="#/settings/connections/garmin">Add your Garmin key</a> : <a class="btn sm" href="#/settings/connections">Add activity files in Connections</a>}
        <button class="btn sm quiet" onClick={dismiss}>Dismiss</button>
      </div>
    </div>
  );
}
