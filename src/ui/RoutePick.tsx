/**
 * "Add a route to follow", on a workout's page: the workout is ridden while the map leads the way. Both are loaded and
 * run side by side; neither waits for the other, and if one ends first the other carries on.
 */
import { useEffect, useState } from 'preact/hooks';
import type { Route } from '../engine/route';
import { hub } from '../hub';
import { listRoutes } from '../store/db';
import { farText } from './MapBlock';
import { RouteLine } from './Routes';

export function RoutePick({ workoutSeconds }: { workoutSeconds: number }) {
  const [, redraw] = useState(0);
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);
  const [choosing, setChoosing] = useState(false);
  const [routes, setRoutes] = useState<Route[]>([]);
  useEffect(() => { if (choosing) void listRoutes().then(setRoutes).catch(() => setRoutes([])); }, [choosing]);
  const imperial = hub.settings.units === 'imperial', r = hub.route;
  const m = Math.round(workoutSeconds / 60), len = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  return (
    <>
      {r ? (
        <div class="card route-with">
          <div class="cap"><span>Route to follow</span></div>
          <div class="rw-row"><div class="route-pic small">{r.thumb ? <img src={r.thumb} alt="" /> : <RouteLine r={r} w={72} h={48} />}</div><b class="grow">{r.name}</b></div>
          <div class="rw-lengths"><div><b>{len}</b><small>workout</small></div><div><b>{farText(r.length, imperial)}</b><small>route</small></div></div>
          <div class="pair"><button class="btn" onClick={() => setChoosing(true)}>Change</button><button class="btn" onClick={() => hub.useRoute(undefined)}>Remove</button></div>
        </div>
      ) : (
        <button class="add-route" onClick={() => setChoosing(true)}>
          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20v-7a4 4 0 0 1 4-4h8M14 5l4 4-4 4" /></svg>
          <span class="grow"><b>Add a route to follow</b><small>Ride the workout while the map leads the way</small></span>
          <i class="chev right" />
        </button>
      )}
      {choosing ? (
        <div class="sheet-back" onClick={() => setChoosing(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Choose a route</h2>
          {routes.length ? <div class="pick-list">{routes.map((x) => (
            <button class="pick-row" onClick={() => { hub.useRoute(x); setChoosing(false); }}>
              <div class="route-pic small">{x.thumb ? <img src={x.thumb} alt="" /> : <RouteLine r={x} w={72} h={48} />}</div>
              <span class="grow"><b>{x.name}</b><small>{farText(x.length, imperial)}</small></span>
            </button>
          ))}</div> : <p>No routes on this phone yet. Add one under Routes on Home.</p>}
          <button class="btn" onClick={() => setChoosing(false)}>Cancel</button>
        </div></div>
      ) : null}
    </>
  );
}
