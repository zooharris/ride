/**
 * Activities: the rides kept on this phone, newest first, each with its distance, time, power (Effective or weighted, whichever leads), a small picture of
 * its power, and how it stands with Antogo. Deleting one that is in Antogo deletes it there too; the rider is asked first.
 */
import { useEffect, useState } from 'preact/hooks';
import type { RideRecord } from '../engine/recorder';
import { WATTS_WORD, figuresOf, metricsOf } from '../engine/figures';
import { powerZone, zoneColoursFor } from '../engine/zones';
import { hub } from '../hub';
import { listRides } from '../store/db';
import { BroughtLine, Chips, ListHead, SearchBox, SwipeRow, bringFiles, whenWords } from './Lists';

const hm = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
type Sort = 'new' | 'long' | 'far' | 'hard';
type Filter = 'all' | 'month' | 'workout' | 'route';

/** The ride's power as a row of small bars, each coloured by its zone. */
function PowerBars({ r, n = 26 }: { r: RideRecord; n?: number }) {
  const pw = r.samples.pw, per = Math.max(1, Math.floor(pw.length / n)), cols = zoneColoursFor(hub.settings.theme);
  const bars: number[] = [];
  for (let i = 0; i + per <= pw.length && bars.length < n; i += per) { let s = 0, c = 0; for (let j = i; j < i + per; j++) if (!Number.isNaN(pw[j])) { s += pw[j]; c++; } bars.push(c ? s / c : NaN); }
  const top = Math.max(1, ...bars.filter((x) => !Number.isNaN(x)));
  if (!bars.some((x) => !Number.isNaN(x))) return null;
  return (
    <svg class="pw-bars" viewBox={`0 0 ${n * 6} 30`} aria-hidden="true">
      {bars.map((v, i) => (Number.isNaN(v) ? null : <rect x={i * 6} y={30 - Math.max(3, (v / top) * 30)} width="4" height={Math.max(3, (v / top) * 30)} rx="1.5" fill={cols[Math.max(0, (powerZone(v, r.summary.ftp) ?? 1) - 1)]} />))}
    </svg>
  );
}

/** How the ride stands with Antogo, as a small badge. */
const standing = (r: RideRecord): [string, string] | undefined => (r.folder && hub.settings.folder ? ['in', 'In Antogo'] : r.toAntogo && hub.settings.folder ? ['going', 'Going to Antogo'] : undefined);
export const rideTitle = (r: RideRecord) => r.workout ?? r.route ?? 'Ride';

export function Activities({ back, open, onDelete }: { back: () => void; open: (r: RideRecord) => void; onDelete: (r: RideRecord) => Promise<void> }) {
  const [rides, setRides] = useState<RideRecord[] | undefined>();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [filter, setFilter] = useState<Filter>('all');
  const load = () => void listRides().then(setRides).catch(() => setRides([]));
  useEffect(load, [hub.brought?.at]);
  useEffect(() => hub.subscribe(() => undefined), []);
  const u = hub.settings.units === 'imperial', lead = metricsOf(hub.settings);
  const loadIn = (r: RideRecord) => figuresOf(r, lead).load ?? 0;
  const now = new Date(), words = q.trim().toLowerCase();
  const shown = (rides ?? [])
    .filter((r) => filter === 'all' || (filter === 'month' && new Date(r.start).getMonth() === now.getMonth() && new Date(r.start).getFullYear() === now.getFullYear()) || (filter === 'workout' && !!r.workout) || (filter === 'route' && !!r.route))
    .filter((r) => !words || [rideTitle(r), r.route ?? '', new Date(r.start).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })].some((t) => t.toLowerCase().includes(words)))
    .sort((a, b) => (sort === 'long' ? b.summary.movSecs - a.summary.movSecs : sort === 'far' ? b.summary.dist - a.summary.dist : sort === 'hard' ? loadIn(b) - loadIn(a) : b.start - a.start));
  const removeText = (r: RideRecord) => (r.folder && hub.settings.folder ? 'It is deleted here and in Antogo, on all your devices. This cannot be undone here; in Antogo, adding its file again brings it back.' : 'It is deleted from this phone. This cannot be undone.');
  return (
    <div class="screen scroll">
      <ListHead title="Activities" back={back} add={(f) => void bringFiles(f)} />
      <SearchBox value={q} set={setQ} hint="Search rides" />
      <Chips sorts={[['new', 'Newest'], ['long', 'Longest'], ['far', 'Farthest'], ['hard', 'Hardest']] as Array<[Sort, string]>} sort={sort} setSort={setSort}
        filters={[['all', 'All'], ['month', 'This month'], ['workout', 'With a workout'], ['route', 'On a route']] as Array<[Filter, string]>} filter={filter} setFilter={setFilter} />
      <BroughtLine kinds={['ride', 'unknown']} />
      {rides && rides.length === 0 ? <div class="note">No rides yet. Your rides are kept here, on this phone, after you end them. You can also add a ride's .fit file from another device.</div> : null}
      {rides?.length && !shown.length ? <div class="note">No ride fits{words ? ` “${q.trim()}”` : ''} with this filter.</div> : null}
      {shown.map((r) => {
        const st = standing(r), m = r.summary, w = figuresOf(r, lead).power;
        return (
          <SwipeRow onTap={() => open(r)} action={{ label: 'Delete', title: 'Delete this ride?', text: removeText(r), yes: 'Delete it', act: () => void onDelete(r).then(load) }}>
            <div class="row-card act-row">
              <div class="act-top"><span class="act-when"><b>{whenWords(r.start)}</b> · {new Date(r.start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, {new Date(r.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}</span>{st ? <span class={`badge ${st[0]}`}>{st[1]}</span> : null}</div>
              {r.workout || r.route ? <div class="act-name">{rideTitle(r)}</div> : null}
              <div class="act-nums">
                <span><em>{(u ? m.dist / 1609.344 : m.dist / 1000).toFixed(1)}</em>{u ? 'mi' : 'km'}</span>
                <span><em>{hm(m.movSecs)}</em></span>
                {w != null ? <span class="w"><em>{Math.round(w)}</em>W {WATTS_WORD[lead]}</span> : null}
                <PowerBars r={r} />
              </div>
            </div>
          </SwipeRow>
        );
      })}
      {rides?.length ? <p class="hint center">Rides recorded on this phone.{hub.settings.folder ? ' Deleting one that is in Antogo deletes it there too; you are asked first.' : ''}</p> : null}
    </div>
  );
}
