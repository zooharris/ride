/**
 * Routes: the ones kept on this phone, bringing one in from a file, and looking one over before riding it: the map,
 * the profile with its climbs marked, and the numbers. "Ride this route" makes it the route for the next ride.
 */
import { HeightChart } from './HeightChart';
import { isLoop, usualPace } from '../engine/routeFacts';
import { THRESHOLDS } from '../engine/thresholds';
import { climbsAt, routeClimbs } from '../engine/climb';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { heightAt, metres, type Climb, type Route } from '../engine/route';
import { hub } from '../hub';
import { deleteRoute, listRides, listRoutes } from '../store/db';
import { Header } from './bits';
import { BroughtLine, Chips, ListHead, SearchBox, SwipeRow, bringFiles, whenWords } from './Lists';
import { makeMissingPictures } from './thumb';
import { MapBlock, farText } from './MapBlock';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
export const climbColour = (grade: number) => (grade >= 9 ? 'var(--z6)' : grade >= 6 ? 'var(--z5)' : grade >= 4 ? 'var(--z4)' : 'var(--z3)');
export const up = (m: number, imperial: boolean) => (imperial ? `${Math.round(m * 3.28084).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`);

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

/** A route's climbs at the size the rider chose (5 Dec): joined where a short dip splits one. */
const countedClimbs = (r: Route): Climb[] => climbsAt(routeClimbs(r), hub.settings.climbCount ?? 'medium');

/** The three headline numbers (brief of 7 Dec, 2.1): distance, the usual time, climbing. */
function Facts({ r, pace }: { r: Route; pace?: number }) {
  const imperial = hub.settings.units === 'imperial';
  const [n, unit] = farText(r.length, imperial).split(' ');
  return (
    <div class="route-facts">
      <span><em>{n}</em>{unit}</span>
      {pace ? <span><em>~{Math.max(1, Math.round(r.length / pace / 60))}</em>min</span> : null}
      {r.hasEle ? <span><em>{up(r.ascent, imperial).split(' ')[0]}</em>{imperial ? 'ft' : 'm'} up</span> : <span>No heights in the file</span>}
    </div>
  );
}

/** Under the facts: a loop or not, how far the start is from you, and the turns that will be called. */
function moreFacts(r: Route): string {
  const imperial = hub.settings.units === 'imperial';
  const lat = hub.live.lat ?? hub.weather?.lat, lon = hub.live.lon ?? hub.weather?.lon;
  const away = lat != null && lon != null ? metres(lat, lon, r.lat[0], r.lon[0]) : undefined;
  return [
    isLoop(r) ? 'Loop' : 'One way',
    away == null ? undefined : away < THRESHOLDS.routeHereM ? 'starts here' : `starts ${farText(away, imperial)} from you`,
    r.cues.length ? `${r.cues.length} ${r.cues.length === 1 ? 'turn' : 'turns'} called` : 'no turns found',
    hub.workout ? `with “${hub.workout.workout.name}”` : undefined,
  ].filter(Boolean).join(' · ');
}

export function ClimbRow({ c, n, imperial }: { c: Climb; n: number; imperial: boolean }) {
  return <div class="climb-row"><i style={{ background: climbColour(c.grade) }} /><div class="grow"><div class="strong">Climb {n} · {c.from < 100 ? 'from the start' : `at ${farText(c.from, imperial)}`}</div><div class="mute">{farText(c.to - c.from, imperial)} · {up(c.gain, imperial)} · steepest {c.steepest.toFixed(0)}%</div></div><b>{c.grade.toFixed(1)}%</b></div>;
}

/** The route's line alone, over a plain ground: what the list shows until the picture over the map is made. */
export function RouteLine({ r, w = 112, h = 76 }: { r: Route; w?: number; h?: number }) {
  const n = r.lat.length, step = Math.max(1, Math.floor(n / 120));
  const la = r.lat.filter((_, i) => i % step === 0), lo = r.lon.filter((_, i) => i % step === 0);
  const [a, b, c, d] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const pad = 8, k = Math.cos(((a + b) / 2) * Math.PI / 180), ww = (d - c) * k || 1e-6, hh = b - a || 1e-6, s = Math.min((w - 2 * pad) / ww, (h - 2 * pad) / hh);
  const xy = (i: number) => [(pad + (lo[i] - c) * k * s + (w - 2 * pad - ww * s) / 2).toFixed(1), (pad + (b - la[i]) * s + (h - 2 * pad - hh * s) / 2).toFixed(1)];
  const pts = la.map((_, i) => xy(i).join(',')).join(' ');
  const [sx, sy] = xy(0);
  return <svg class="route-line" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline points={pts} fill="none" stroke="#04101f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" /><polyline points={pts} fill="none" stroke="#FF9636" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" /><circle cx={sx} cy={sy} r="3.5" fill="#2EE6A6" stroke="#04101f" stroke-width="1.5" /></svg>;
}

type Sort = 'new' | 'long' | 'short' | 'climb' | 'name';
type Filter = 'all' | 'short' | 'mid' | 'long';
/** Where the three length bands part: 30 and 60 miles, or 50 and 100 km. */
export const ROUTE_BANDS = { imperial: [30 * 1609.344, 60 * 1609.344], metric: [50000, 100000] };

export function Routes({ back, ride, openId }: { back: () => void; ride?: () => void; openId?: string }) {
  useHub();
  const [routes, setRoutes] = useState<Route[] | undefined>();
  const [openRoute, setOpen] = useState<Route | undefined>();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [filter, setFilter] = useState<Filter>('all');
  const [asking, setAsking] = useState(false);
  const [menu, setMenu] = useState(false);
  const [point, setPoint] = useState<number | undefined>();
  const [pace, setPace] = useState<number | undefined>();
  useEffect(() => { void listRides().then((r) => setPace(usualPace(r))).catch(() => undefined); }, []);
  const load = () => void listRoutes().then((r) => { setRoutes(r); setOpen((o) => (o ? r.find((x) => x.id === o.id) ?? o : openId ? r.find((x) => x.id === openId) : undefined)); }).catch(() => setRoutes([]));
  useEffect(load, [hub.brought?.at]);
  // Pictures over the map are made for routes that have none yet, one at a time, while the list is open.
  useEffect(() => { if (routes?.length) void makeMissingPictures(routes, hub.settings.theme, load); }, [routes?.length, hub.settings.theme]);
  const imperial = hub.settings.units === 'imperial';
  const remove = (r: Route) => { if (hub.route?.id === r.id) hub.useRoute(undefined); void deleteRoute(r.id).then(() => { setOpen(undefined); load(); }); };
  const removeText = (r: Route) => (r.from === 'folder' ? 'It is deleted from this phone. The file stays in the routes place of your Antogo folder and is not brought back here.' : 'It is deleted from this phone. This cannot be undone.');

  const open = openRoute;
  // Worked out once per route, not on every move of a finger on the chart.
  const openClimbs = useMemo(() => (open ? countedClimbs(open) : []), [open?.id, hub.settings.climbCount]);
  if (open) {
    const inUse = hub.route?.id === open.id;
    const climbs = openClimbs;
    // One screen, no scrolling (7 Dec, approved board "Route page proposal"): the facts, the map, the height chart, Ride.
    return (
      <div class="screen route-page">
        <Header title={open.name} onBack={() => { setOpen(undefined); setPoint(undefined); }} right={<button class="more-btn" aria-label="More for this route" onClick={() => setMenu(true)}>•••</button>} />
        <Facts r={open} pace={pace} />
        <div class="route-more">{moreFacts(open)}</div>
        <div class="route-map"><MapBlock live={{ ...hub.live, lat: undefined, lon: undefined }} settings={hub.settings} track={[]} route={open} preview signs mark={point} /></div>
        {open.hasEle
          ? <HeightChart line={open} lineId={open.id} climbs={climbs} settings={hub.settings} onPoint={setPoint} />
          : <div class="card rp"><h3 class="rp-head">No heights in this route's file</h3><p class="mute">Its climbs and steepness are not known.</p></div>}
        <button class="btn go big" onClick={() => { hub.useRoute(open); if (ride) ride(); else back(); }}>Ride</button>
        {menu ? (
          <div class="sheet-back" onClick={() => setMenu(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{open.name}</h2>
            {inUse ? <button class="btn" onClick={() => { setMenu(false); hub.useRoute(undefined); }}>Stop using this route</button> : null}
            <button class="btn danger-fill" onClick={() => { setMenu(false); setAsking(true); }}>Delete this route</button>
            <button class="btn" onClick={() => setMenu(false)}>Cancel</button>
          </div></div>
        ) : null}
        {asking ? (
          <div class="sheet-back" onClick={() => setAsking(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Delete this route?</h2><p>{removeText(open)}</p>
            <button class="btn danger-fill" onClick={() => { setAsking(false); remove(open); }}>Delete it</button><button class="btn" onClick={() => setAsking(false)}>Keep it</button>
          </div></div>
        ) : null}
      </div>
    );
  }
  const [lo, hi] = ROUTE_BANDS[imperial ? 'imperial' : 'metric'];
  const unit = imperial ? 'mi' : 'km', k = imperial ? 1609.344 : 1000;
  const words = q.trim().toLowerCase();
  const shown = (routes ?? [])
    .filter((r) => (filter === 'all' ? true : filter === 'short' ? r.length < lo : filter === 'mid' ? r.length >= lo && r.length <= hi : r.length > hi))
    .filter((r) => !words || r.name.toLowerCase().includes(words))
    .sort((a, b) => (sort === 'long' ? b.length - a.length : sort === 'short' ? a.length - b.length : sort === 'climb' ? b.ascent - a.ascent : sort === 'name' ? a.name.localeCompare(b.name) : b.added - a.added));
  return (
    <div class="screen scroll">
      <ListHead title="Routes" back={back} add={(f) => void bringFiles(f)} />
      <SearchBox value={q} set={setQ} hint="Search routes" />
      <Chips sorts={[['new', 'Newest'], ['long', 'Longest'], ['short', 'Shortest'], ['climb', 'Most climbing'], ['name', 'A to Z']] as Array<[Sort, string]>} sort={sort} setSort={setSort}
        filters={[['all', 'All'], ['short', `Under ${Math.round(lo / k)} ${unit}`], ['mid', `${Math.round(lo / k)} to ${Math.round(hi / k)}`], ['long', `Over ${Math.round(hi / k)}`]] as Array<[Filter, string]>} filter={filter} setFilter={setFilter} />
      <BroughtLine kinds={['route', 'unknown']} />
      {routes && routes.length === 0 ? <div class="card"><div class="strong">No routes yet</div><div class="mute">Add a GPX, TCX or FIT route from Ride with GPS, Komoot, Strava, Garmin Connect or anywhere else. You can also choose “Open in Antogo Cockpit” from another app{hub.settings.folder ? ', or put GPX or TCX files in a folder named “routes” inside your Antogo folder' : ''}.</div></div> : null}
      {routes?.length && !shown.length ? <div class="note">No route fits{words ? ` “${q.trim()}”` : ''} with this filter.</div> : null}
      {shown.map((r) => (
        <SwipeRow onTap={() => setOpen(r)} action={{ label: 'Delete', title: `Delete “${r.name}”?`, text: removeText(r), yes: 'Delete it', act: () => remove(r) }}>
          <div class="row-card route-row">
            <div class="route-pic">{r.thumb ? <img src={r.thumb} alt="" /> : <RouteLine r={r} />}</div>
            <div class="grow">
              <b class="row-title">{r.name}</b>
              <div class="row-nums"><span><em>{(r.length / k).toFixed(1)}</em> {unit}</span>{r.hasEle ? <span class="up"><em>{up(r.ascent, imperial).split(' ')[0]}</em> {imperial ? 'ft' : 'm'} up</span> : null}</div>
              <div class="mute">{hub.route?.id === r.id ? <b class="in-use-word">For the next ride · </b> : null}Added {whenWords(r.added)}{r.from === 'folder' ? ' · from your Antogo folder' : r.from === 'file' ? ' · from a file' : ''}</div>
            </div>
          </div>
        </SwipeRow>
      ))}
      {routes?.length ? <p class="hint center">Swipe a route left to delete it. Tap one for its map, climbs and Ride.</p> : null}
      {hub.route ? <button class="btn quiet" onClick={() => hub.useRoute(undefined)}>Ride free next time</button> : null}
    </div>
  );
}
