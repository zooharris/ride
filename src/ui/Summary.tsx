/** A finished ride: the route coloured by effort, the figures, time in zones, the ride as a chart, the laps, and the file to share. */
import { ClimbResults } from './ClimbFields';
import { useEffect, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { avgHr, avgPower, avgSpeed, type RideRecord } from '../engine/recorder';
import { POWER_ZONE_NAMES, powerZone, zoneColoursFor } from '../engine/zones';
import { encodeFit, fitName } from '../export/fit';
import { hub } from '../hub';
import { native, toBase64 } from '../sources/native';
import { Header, dateText, timeText } from './bits';
import { getRide } from '../store/db';
import { build, type Climb } from '../engine/route';
import { MapBlock } from './MapBlock';
import { ClimbRow } from './Routes';
import { rideTitle } from './Activities';

const fin = (v: number) => !Number.isNaN(v);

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

function Chart({ r }: { r: RideRecord }) {
  const s = r.samples, n = s.t.length;
  if (n < 30) return null;
  const W = 340, H = 120, buckets = 170, per = Math.max(1, Math.ceil(n / buckets));
  const col = (a: number[]) => { const out: number[] = []; for (let i = 0; i < n; i += per) { let sum = 0, c = 0; for (let j = i; j < Math.min(n, i + per); j++) if (fin(a[j])) { sum += a[j]; c++; } out.push(c ? sum / c : NaN); } return out; };
  const line = (a: number[], lo: number, hi: number) => { let d = '', pen = false; a.forEach((v, i) => { if (!fin(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${((i / (a.length - 1)) * W).toFixed(1)} ${(H - ((v - lo) / Math.max(1e-6, hi - lo)) * (H - 8) - 4).toFixed(1)} `; pen = true; }); return d; };
  const range = (a: number[]) => { const v = a.filter(fin); return v.length ? [Math.min(...v), Math.max(...v)] : undefined; };
  const pw = col(s.pw), hr = col(s.hr), alt = col(s.alt);
  const rp = range(pw), rh = range(hr), ra = range(alt);
  const altArea = ra ? `${line(alt, ra[0] - 2, ra[1] + 2)}L${W} ${H} L0 ${H}Z` : '';
  return (
    <div class="card">
      <div class="cap"><span>The ride</span><span class="legend">{rp ? <b style={{ color: 'var(--z4)' }}>Power</b> : null}{rh ? <b style={{ color: 'var(--hr)' }}>Heart rate</b> : null}{ra ? <b style={{ color: 'var(--mute)' }}>Height</b> : null}</span></div>
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Power, heart rate and height through the ride">
        {ra && altArea.startsWith('M') ? <path d={altArea} fill="var(--line)" /> : null}
        {rp ? <path d={line(pw, 0, rp[1])} fill="none" stroke="var(--z4)" stroke-width="1.6" vector-effect="non-scaling-stroke" /> : null}
        {rh ? <path d={line(hr, rh[0] - 5, rh[1] + 5)} fill="none" stroke="var(--hr)" stroke-width="1.6" vector-effect="non-scaling-stroke" /> : null}
      </svg>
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
    ['Avg power', n0(m.pAvg), 'W'], ['Weighted power', n0(m.np), 'W'], ['Intensity', m.intensity == null ? '––' : m.intensity.toFixed(2), ''],
    ['Max power', n0(m.pMax), 'W'], ['Work', n0(m.kj), 'kJ'], ['Load', n0(m.load), ''],
    ['Avg heart', n0(m.hrAvg), 'bpm'], ['Max heart', n0(m.hrMax), 'bpm'], ['Avg cadence', n0(m.cadAvg), 'rpm'],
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
  return (
    <div class="screen scroll">
      <Header title={ride.name === 'Practice ride' ? 'Practice ride' : rideTitle(ride)} onBack={onDone} />
      <div class="sub sub-badge"><span>{dateText(ride.start)} · {timeText(ride.start)}{ride.route && ride.workout ? ` · ${ride.route}` : ''}</span>{kept?.folder ? <span class="badge in">In Antogo</span> : kept?.toAntogo && folder ? <span class="badge going">Going to Antogo</span> : kept?.from === 'file' ? <span class="badge file">From a file</span> : null}</div>
      {ride.trimmed ? <div class="note">This ride’s second-by-second detail was cleared from the phone after {(hub.settings.detailMonths ?? 12) === 3 ? 'three months' : 'a year'}. It is whole in Antogo; the summary and laps are kept here.</div> : null}
      {track.length > 1 ? <div class="route-map ride-map"><MapBlock live={{ ...hub.live, lat: undefined, lon: undefined }} settings={hub.settings} track={track} preview /></div> : null}
      <div class="stats">{stats.map(([label, value, unit]) => <div class="stat"><div class="cap">{label}</div><div class="big">{value}<small>{unit ? ` ${unit}` : ''}</small></div></div>)}</div>
      {zoneTotal ? (
        <div class="card">
          <div class="cap"><span>Time in power zones</span><span>Most: {POWER_ZONE_NAMES[most]}</span></div>
          <div class="zb tall">{zoneSecs.map((v, i) => (v ? <i style={{ flex: `${v}`, background: cols[i] }} /> : null))}</div>
          <div class="zone-list">{zoneSecs.map((v, i) => (v ? <div><i style={{ background: cols[i] }} />Z{i + 1} {POWER_ZONE_NAMES[i]}<b>{clockText(v)}</b></div> : null))}</div>
        </div>
      ) : null}
      <Chart r={ride} />
      {ride.laps.length > 1 ? (
        <div class="card">
          <div class="cap"><span>Laps</span></div>
          <table class="laps">
            <thead><tr><th>Lap</th><th>Time</th><th>{u ? 'mi' : 'km'}</th><th>W</th><th>bpm</th><th>{u ? 'mph' : 'km/h'}</th></tr></thead>
            <tbody>{ride.laps.map((l, i) => <tr><td>{i + 1}</td><td>{clockText(l.movSecs)}</td><td>{dist(l.dist)}</td><td>{n0(avgPower(l))}</td><td>{n0(avgHr(l))}</td><td>{spd(avgSpeed(l))}</td></tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {ride.climbs?.length ? <ClimbResults list={ride.climbs} imperial={u} /> : climbs.length ? <div class="card"><div class="cap"><span>Climbs · {climbs.length}</span></div>{climbs.map((c, i) => <ClimbRow c={c} n={i + 1} imperial={u} />)}</div> : null}
      {note ? <div class="note warn">{note}</div> : null}
      <div class="foot">
        {kept?.folder ? <div class="note"><b>In Antogo.</b> This ride is in your Antogo folder; every copy of Antogo takes it in.</div>
          : kept?.toAntogo ? <div class="note">{folder ? 'Going to Antogo: it is put in your Antogo folder as soon as the folder can be reached.' : 'Kept for Antogo: choose your Antogo folder in Settings and this ride goes there.'}</div>
          : kept && folder ? <button class="btn" onClick={() => void hub.sendToAntogo(ride.id)}>Send this ride to Antogo</button> : null}
        <button class="btn go" onClick={() => void share()}>Share the ride file</button>
        <p class="hint">The file (.fit) opens in Intervals.icu, Strava, Garmin Connect and TrainingPeaks.</p>
        <button class="btn" onClick={onDone}>Done</button>
        {onDelete && kept ? <button class="btn quiet danger" onClick={() => setConfirming(true)}>Delete this ride</button> : null}
      </div>
      {confirming && onDelete ? (
        <div class="sheet-back" onClick={() => setConfirming(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete this ride?</h2>
          <p>{kept?.folder ? 'It is deleted here and in Antogo, on all your devices. This cannot be undone here; in Antogo, adding its file again brings it back.' : 'It is deleted from this phone. This cannot be undone.'}</p>
          <button class="btn danger-fill" onClick={() => { setConfirming(false); onDelete(); }}>Delete it</button><button class="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}
