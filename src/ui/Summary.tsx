/** A finished ride: the route coloured by effort, the figures, time in zones, the ride as a chart, the laps, and the file to share. */
import { ClimbResults } from './ClimbFields';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { avgHr, avgPower, avgSpeed, type RideRecord } from '../engine/recorder';
import { POWER_ZONE_NAMES, powerZone, zoneColoursFor } from '../engine/zones';
import { encodeFit, fitName } from '../export/fit';
import { THRESHOLDS } from '../engine/thresholds';
import { hub } from '../hub';
import { native, toBase64 } from '../sources/native';
import { Header, dateText, timeText } from './bits';
import { getRide } from '../store/db';
import { build, type Climb } from '../engine/route';
import { MapBlock } from './MapBlock';
import { ClimbRow } from './Routes';
import { rideTitle } from './Activities';

const fin = (v: number) => typeof v === "number" && !Number.isNaN(v);
const ELEVATION_BANDS = THRESHOLDS.elevationBands;

/** The road ridden, thinned for the map: [lat, lon, power zone or 0]. */
function trackOf(r: RideRecord): Array<[number, number, number]> {
  const s = r.samples, out: Array<[number, number, number]> = [], stride = Math.max(1, Math.floor(s.t.length / 1500));
  for (let i = 0; i < s.t.length; i += stride) if (fin(s.lat[i]) && fin(s.lon[i])) out.push([s.lat[i], s.lon[i], powerZone(fin(s.pw[i]) ? s.pw[i] : undefined, r.summary.ftp) ?? 0]);
  return out;
}
/** The climbs of the ride, found as they are on a route: from its positions and heights. */
function climbsOf(r: RideRecord): Climb[] {
  const s = r.samples, pts: Array<{ lat: number; lon: number; ele?: number }> = [];
  for (let i = 0; i < s.t.length; i += 3) if (fin(s.lat[i]) && fin(s.lon[i])) pts.push({ lat: s.lat[i], lon: s.lon[i], ele: fin(s.alt[i]) ? s.alt[i] : undefined });
  if (pts.length < 20) return [];
  try { return build('ride', pts, [], 'ride').climbs; } catch { return []; }
}

/** Board 268: the ride's height against its distance, the ground colored by how steep it is, the scale on both edges,
 *  and the biggest climb named with its length and average gradient. */
function Elevation({ r, climbs, imperial }: { r: RideRecord; climbs: Climb[]; imperial: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const read = () => setW(Math.max(200, Math.round(el.clientWidth)));
    read(); const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);
  const s = r.samples, n = s.t.length;
  // Height by distance, in up to 160 even steps of distance.
  const total = s.dist[n - 1] ?? 0;
  if (!(total > 200)) return null;
  const steps = 160, xs: number[] = [], hs: number[] = [];
  let k = 0;
  for (let b = 0; b <= steps; b++) {
    const at = (b / steps) * total;
    while (k < n - 1 && s.dist[k] < at) k++;
    let j = k; while (j >= 0 && !fin(s.alt[j])) j--;
    if (j >= 0) { xs.push(at); hs.push(s.alt[j]); }
  }
  if (hs.length < 10) return null;
  const lo = Math.min(...hs), hi = Math.max(...hs), span = Math.max(hi - lo, 10);
  const H = box.current && box.current.clientHeight > 40 ? box.current.clientHeight : 96;
  const left = 48, right = 4, top = 22, bot = H - 20;
  const X = (d: number) => left + (d / total) * (w - left - right), Y = (h: number) => bot - ((h - lo) / span) * (bot - top);
  const grade = (i: number) => { const a = Math.max(0, i - 2), b = Math.min(hs.length - 1, i + 3); return xs[b] > xs[a] ? ((hs[b] - hs[a]) / (xs[b] - xs[a])) * 100 : 0; };
  const colour = (g: number) => (g < ELEVATION_BANDS[0] ? '#2EE6A6' : g < ELEVATION_BANDS[1] ? '#FFC53D' : g < ELEVATION_BANDS[2] ? '#FF8A24' : '#F0284F');
  const parts: preact.JSX.Element[] = [];
  for (let i = 0; i < hs.length - 1;) {
    const c = colour(grade(i)); let j = i;
    while (j < hs.length - 1 && colour(grade(j)) === c) j++;
    let d = `M${X(xs[i]).toFixed(1)} ${bot}`;
    for (let q = i; q <= j; q++) d += ` L${X(xs[q]).toFixed(1)} ${Y(hs[q]).toFixed(1)}`;
    parts.push(<path d={`${d} L${X(xs[j]).toFixed(1)} ${bot}Z`} fill={c} opacity=".9" />);
    i = j;
  }
  const line = hs.map((h, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(h).toFixed(1)}`).join(' ');
  const hText = (m: number) => Math.round(imperial ? (m * 3.28084) / 10 : m / 5) * (imperial ? 10 : 5);
  const dWord = (m: number, end: boolean) => { const v = imperial ? m / 1609.344 : m / 1000; return `${v < 10 && v % 1 ? v.toFixed(1) : Math.round(v)}${end ? (imperial ? ' mi' : ' km') : ''}`; };
  const kept = r.climbs?.length ? r.climbs.map((c) => ({ from: c.at, to: c.at + c.len, gain: c.gain, grade: c.grade })) : climbs;
  const big = kept.length ? kept.reduce((a, b) => (b.gain > a.gain ? b : a)) : undefined;
  return (
    <div class="card sum-elev">
      <div class="se-cap"><span>Elevation · {imperial ? 'ft' : 'm'}</span><span class="se-key">{['under 3%', '3–6', '6–9', '9+'].map((t, i) => <span><i style={{ background: ['#2EE6A6', '#FFC53D', '#FF8A24', '#F0284F'][i] }} />{t}</span>)}</span></div>
      <div class="se-box" ref={box}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Elevation from ${hText(lo)} to ${hText(hi)} ${imperial ? 'feet' : 'metres'}`}>
          {[top, (top + bot) / 2, bot].map((y) => <line x1={left} x2={w - right} y1={y} y2={y} class="se-grid" />)}
          {parts}
          <path d={line} fill="none" class="se-line" stroke-width="1.6" />
          <text x={left - 6} y={top + 5} text-anchor="end" class="se-t">{hText(hi).toLocaleString('en-US')}</text>
          <text x={left - 6} y={bot} text-anchor="end" class="se-t">{hText(lo).toLocaleString('en-US')}</text>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => <text x={X(f * total)} y={H - 3} text-anchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} class="se-t">{dWord(f * total, f === 1)}</text>)}
          {big && big.gain > THRESHOLDS.elevationClimbMinM ? (() => {
            const a = X(big.from), b = X(big.to), mid = Math.min(Math.max((a + b) / 2, left + 70), w - 70);
            return <g><line x1={a} x2={b} y1={top + 1} y2={top + 1} class="se-climb" stroke-width="2" /><text x={mid} y={top - 7} text-anchor="middle" class="se-t strong">Biggest climb · {dWord(big.to - big.from, true)} · {big.grade.toFixed(1)}%</text></g>;
          })() : null}
        </svg>
      </div>
    </div>
  );
}

export function Summary({ ride, onDone, onDelete }: { ride: RideRecord; onDone: () => void; onDelete?: () => void }) {
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  // How this ride stands with Antogo, as kept on the phone (read afresh as the folder is worked through).
  const [kept, setKept] = useState<RideRecord | undefined>();
  useEffect(() => { const look = () => void getRide(ride.id).then(setKept).catch(() => undefined); look(); return hub.subscribe(look); }, [ride.id]);
  const folder = hub.settings.folder;
  const u = hub.settings.units === 'imperial';
  const m = ride.summary, s = ride.samples;
  const cols = zoneColoursFor(hub.settings.theme);
  const dist = (v: number) => (u ? v / 1609.344 : v / 1000).toFixed(1);
  const spd = (v: number | undefined) => (v == null ? '––' : (v * (u ? 2.236936 : 3.6)).toFixed(1));
  const alt = (v: number) => Math.round(u ? v * 3.28084 : v).toLocaleString('en-US');
  const n0 = (v: number | undefined) => (v == null ? '––' : Math.round(v).toLocaleString('en-US'));
  const [track] = useState(() => trackOf(ride));
  const [climbs] = useState(() => climbsOf(ride));
  const zoneSecs = new Array(7).fill(0) as number[];
  for (let i = 0; i < s.t.length; i++) { const z = s.mov[i] && fin(s.pw[i]) ? powerZone(s.pw[i], m.ftp) : undefined; if (z) zoneSecs[z - 1]++; }
  const zoneTotal = zoneSecs.reduce((a, b) => a + b, 0);
  const most = zoneTotal ? zoneSecs.indexOf(Math.max(...zoneSecs)) : -1;
  const stats: Array<[string, string, string]> = [
    ['Distance', dist(m.dist), u ? 'mi' : 'km'], ['Ride time', clockText(m.movSecs), ''], ['Climbed', alt(m.asc), u ? 'ft' : 'm'],
    ['Avg speed', spd(m.spdAvg), u ? 'mph' : 'km/h'], ['Max speed', spd(m.spdMax), u ? 'mph' : 'km/h'], ['Elapsed', clockText(m.secs), ''],
    ['Avg power', n0(m.pAvg), 'W'], ['Weighted', n0(m.np), 'W'], ['Intensity', m.intensity == null ? '––' : m.intensity.toFixed(2), ''],
    ['Max power', n0(m.pMax), 'W'], ['Work', n0(m.kj), 'kJ'], ['Load', n0(m.load), ''],
    ['Avg heart', n0(m.hrAvg), 'bpm'], ['Max heart', n0(m.hrMax), 'bpm'], ['Cadence', n0(m.cadAvg), 'rpm'],
  ];
  const share = async () => {
    try {
      const bytes = encodeFit(ride), name = fitName(ride);
      if (native) await native.share({ files: [{ name, data: toBase64(bytes) }] });
      else {
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch { setNote('The ride file could not be made. The ride itself is still saved on this phone.'); }
  };
  // Board 268 (6 Dec): the whole ride on one screen. Only the figures the ride has are listed, three to a row.
  const shown = stats.filter(([, v]) => v !== '––');
  const elevation = s.alt.some(fin) && s.dist.length > 30;
  const [open, setOpen] = useState<'' | 'laps' | 'zones' | 'devices' | 'climbs'>('');
  const climbCount = ride.climbs?.length ?? climbs.length;
  const sheet = (title: string, body: preact.ComponentChildren) => (
    <div class="sheet-back" onClick={() => setOpen('')}><div class="sheet sum-sheet" onClick={(e) => e.stopPropagation()}>
      <h2>{title}</h2>{body}<button class="btn" onClick={() => setOpen('')}>Close</button>
    </div></div>
  );
  return (
    <div class="screen sumv2">
      <Header title={ride.name === 'Practice ride' ? 'Practice ride' : rideTitle(ride)} onBack={onDone} right={onDelete && kept ? <button class="sum-bin" aria-label="Delete this ride" onClick={() => setConfirming(true)}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg></button> : undefined} />
      <div class="sum-sub"><span>{dateText(ride.start).replace(/, \d{4}$/, '')} · {timeText(ride.start)}</span>
        {kept?.folder && folder ? <span class="badge in">In Antogo</span> : kept?.toAntogo && folder ? <span class="badge going">Going to Antogo</span> : kept && folder ? <button class="badge send" onClick={() => void hub.sendToAntogo(ride.id)}>Send to Antogo</button> : kept?.from === 'file' ? <span class="badge file">From a file</span> : null}</div>
      {ride.trimmed ? <div class="sum-note">Second-by-second detail was cleared after {(hub.settings.detailMonths ?? 12) === 3 ? 'three months' : 'a year'}{folder ? '; it is whole in Antogo' : ''}.</div> : null}
      {track.length > 1 ? <div class="route-map ride-map sum-map"><MapBlock live={{ ...hub.live, lat: undefined, lon: undefined }} settings={hub.settings} track={track} preview /></div> : <div class="sum-map empty" />}
      <div class="sum-stats">{shown.map(([label, value, unit]) => <div class="ss"><span>{label}</span><b>{value}{unit ? <small> {unit}</small> : null}</b></div>)}</div>
      {elevation ? <Elevation r={ride} climbs={climbs} imperial={u} /> : null}
      {ride.laps.length > 1 || zoneTotal || ride.devices?.length || climbCount ? (
        <div class="sum-more">
          {ride.laps.length > 1 ? <button class="btn" onClick={() => setOpen('laps')}>Laps · {ride.laps.length}</button> : null}
          {climbCount ? <button class="btn" onClick={() => setOpen('climbs')}>Climbs · {climbCount}</button> : null}
          {zoneTotal ? <button class="btn" onClick={() => setOpen('zones')}>Zones</button> : null}
          {ride.devices?.length ? <button class="btn" onClick={() => setOpen('devices')}>Devices</button> : null}
        </div>
      ) : null}
      <div class="sum-foot">
        <button class="btn go" onClick={() => void share()}>Share the file</button>
        <button class="btn" onClick={onDone}>Done</button>
      </div>
      {note ? <div class="sum-toast" role="status" onClick={() => setNote('')}>{note}</div> : null}
      {open === 'laps' ? sheet('Laps', (
        <table class="laps">
          <thead><tr><th>Lap</th><th>Time</th><th>{u ? 'mi' : 'km'}</th><th>W</th><th>bpm</th><th>{u ? 'mph' : 'km/h'}</th></tr></thead>
          <tbody>{ride.laps.map((l, i) => <tr><td>{i + 1}</td><td>{clockText(l.movSecs)}</td><td>{dist(l.dist)}</td><td>{n0(avgPower(l))}</td><td>{n0(avgHr(l))}</td><td>{spd(avgSpeed(l))}</td></tr>)}</tbody>
        </table>
      )) : null}
      {open === 'zones' ? sheet('Time in power zones', (
        <>
          <div class="zb tall">{zoneSecs.map((v, i) => (v ? <i style={{ flex: `${v}`, background: cols[i] }} /> : null))}</div>
          <div class="zone-list">{zoneSecs.map((v, i) => (v ? <div><i style={{ background: cols[i] }} />Z{i + 1} {POWER_ZONE_NAMES[i]}<b>{clockText(v)}</b></div> : null))}</div>
          <p class="mute">Most: {POWER_ZONE_NAMES[most]}</p>
        </>
      )) : null}
      {open === 'climbs' ? sheet('Climbs', ride.climbs?.length ? <ClimbResults list={ride.climbs} imperial={u} /> : <div>{climbs.map((c, i) => <ClimbRow c={c} n={i + 1} imperial={u} />)}</div>) : null}
      {open === 'devices' && ride.devices ? sheet('Devices used', <div class="devs-used">{ride.devices.map((d) => <div class="du-row"><b>{d.name}</b><span>{d.what}</span></div>)}</div>) : null}
      {confirming && onDelete ? (
        <div class="sheet-back" onClick={() => setConfirming(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete this ride?</h2>
          <p>{kept?.folder && folder ? 'It is deleted here and in Antogo, on all your devices. This cannot be undone here; in Antogo, adding its file again brings it back.' : 'It is deleted from this phone. This cannot be undone.'}</p>
          <button class="btn danger-fill" onClick={() => { setConfirming(false); onDelete(); }}>Delete it</button><button class="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}
