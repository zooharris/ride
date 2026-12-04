/**
 * Routes: the ones kept on this phone, bringing one in from a file, and looking one over before riding it: the map,
 * the profile with its climbs marked, and the numbers. "Ride this route" makes it the route for the next ride.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { heightAt, readRoute, type Climb, type Route } from '../engine/route';
import { hub } from '../hub';
import { deleteRoute, listRoutes, saveRoute } from '../store/db';
import { Header } from './bits';
import { MapBlock, farText } from './MapBlock';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
const climbColour = (grade: number) => (grade >= 9 ? 'var(--z6)' : grade >= 6 ? 'var(--z5)' : grade >= 4 ? 'var(--z4)' : 'var(--z3)');
const up = (m: number, imperial: boolean) => (imperial ? `${Math.round(m * 3.28084).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`);

/** The route's heights from start to finish, its climbs coloured by how steep they are, and (when riding) where the rider is. */
export function Profile({ route, at }: { route: Route; at?: number }) {
  const W = 360, H = 120, n = 180;
  const hs = Array.from({ length: n + 1 }, (_, i) => heightAt(route, (i / n) * route.length));
  const lo = Math.min(...hs), hi = Math.max(...hs, lo + 30);
  const x = (d: number) => (d / route.length) * W, y = (h: number) => H - 6 - ((h - lo) / (hi - lo)) * (H - 16);
  const path = (from: number, to: number) => { const a = Math.floor((from / route.length) * n), b = Math.ceil((to / route.length) * n); let d = `M${x((a / n) * route.length).toFixed(1)} ${H}`; for (let i = a; i <= b; i++) d += ` L${x((i / n) * route.length).toFixed(1)} ${y(hs[i]).toFixed(1)}`; return `${d} L${x((b / n) * route.length).toFixed(1)} ${H} Z`; };
  return (
    <svg class="profile" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Elevation profile">
      <path d={path(0, route.length)} fill="var(--line)" />
      {route.climbs.map((c) => <path d={path(c.from, c.to)} fill={climbColour(c.grade)} />)}
      {at != null ? <line x1={x(at)} x2={x(at)} y1="0" y2={H} stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke" /> : null}
    </svg>
  );
}

function Facts({ r }: { r: Route }) {
  const imperial = hub.settings.units === 'imperial';
  const [n, unit] = farText(r.length, imperial).split(' ');
  return (
    <div class="route-facts">
      <span><em>{n}</em>{unit}</span>
      {r.hasEle ? <span><em>{up(r.ascent, imperial).split(' ')[0]}</em>{imperial ? 'ft' : 'm'} of climbing</span> : <span>No heights in the file</span>}
      {r.climbs.length ? <span><em>{r.climbs.length}</em>{r.climbs.length === 1 ? 'climb' : 'climbs'}</span> : null}
    </div>
  );
}

function ClimbRow({ c, n, imperial }: { c: Climb; n: number; imperial: boolean }) {
  return <div class="climb-row"><i style={{ background: climbColour(c.grade) }} /><div class="grow"><div class="strong">Climb {n} · {c.from < 100 ? 'from the start' : `at ${farText(c.from, imperial)}`}</div><div class="mute">{farText(c.to - c.from, imperial)} · {up(c.gain, imperial)} · steepest {c.steepest.toFixed(0)}%</div></div><b>{c.grade.toFixed(1)}%</b></div>;
}

export function Routes({ back, ride }: { back: () => void; ride?: () => void }) {
  useHub();
  const [routes, setRoutes] = useState<Route[]>([]);
  const [open, setOpen] = useState<Route | undefined>();
  const [said, setSaid] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const load = () => void listRoutes().then(setRoutes).catch(() => undefined);
  useEffect(load, []);
  const imperial = hub.settings.units === 'imperial';

  const bring = async (f: File | undefined) => {
    if (!f) return;
    try { const r = readRoute(await f.text(), f.name); await saveRoute(r); setSaid(''); load(); setOpen(r); }
    catch (e) { setSaid(e instanceof Error ? e.message : 'That file could not be read.'); }
    if (file.current) file.current.value = '';
  };

  if (open) {
    const inUse = hub.route?.id === open.id;
    return (
      <div class="screen">
        <Header title={open.name} onBack={() => setOpen(undefined)} />
        <Facts r={open} />
        <div class="route-map"><MapBlock live={{ ...hub.live, lat: undefined, lon: undefined }} settings={hub.settings} track={[]} route={open} preview /></div>
        {open.hasEle ? <div class="card"><div class="cap"><span>Profile</span></div><Profile route={open} />{open.climbs.map((c, i) => <ClimbRow c={c} n={i + 1} imperial={imperial} />)}{open.climbs.length ? null : <div class="mute">No climb on this route is long and steep enough to name.</div>}</div> : null}
        <div class="mute">{open.cues.length ? `${open.cues.length} turns will be called as you reach them.` : 'No turns were found on this route.'}</div>
        <button class={inUse ? 'btn' : 'btn go'} onClick={() => { hub.useRoute(inUse ? undefined : open); if (!inUse && ride) ride(); else back(); }}>{inUse ? 'Stop using this route' : 'Ride this route'}</button>
        <button class="btn quiet" onClick={() => { if (inUse) hub.useRoute(undefined); void deleteRoute(open.id).then(() => { setOpen(undefined); load(); }); }}>Remove from this phone</button>
      </div>
    );
  }
  return (
    <div class="screen">
      <Header title="Routes" onBack={back} />
      {routes.length === 0 ? <div class="card"><div class="strong">No routes yet</div><div class="mute">Bring in a GPX or TCX file from Ride with GPS, Komoot, Strava, Garmin Connect or anywhere else: save it to Files on this phone, then add it here.</div></div> : null}
      {routes.map((r) => (
        <button class="card route-card" onClick={() => setOpen(r)}>
          {hub.route?.id === r.id ? <span class="in-use">For the next ride</span> : null}
          <b>{r.name}</b>
          <Facts r={r} />
          {r.hasEle ? <Profile route={r} /> : null}
        </button>
      ))}
      {said ? <div class="card warn">{said}</div> : null}
      <input ref={file} type="file" accept=".gpx,.tcx,application/gpx+xml,application/xml,text/xml" style={{ display: 'none' }} onChange={(e) => void bring((e.target as HTMLInputElement).files?.[0])} />
      <button class="btn go" onClick={() => file.current?.click()}>Add a route file</button>
      {hub.route ? <button class="btn quiet" onClick={() => hub.useRoute(undefined)}>Ride free next time</button> : null}
      <p class="hint">Building a route inside the app, and routes arriving by themselves through your Antogo folder, are still to come.</p>
    </div>
  );
}
