/**
 * A finished ride (brief of 7 Dec, part 2: the same skeleton as a route's page): its name, three headline numbers,
 * the date, the road ridden colored by effort, the height chart, the rest of the figures the ride has, and Zones, Share
 * the file and Done in one row. One screen, no scrolling.
 */
import { diagWords } from '../watch/frame';
import { ClimbResults } from './ClimbFields';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import { figuresOf, metricsOf } from '../engine/figures';
import { avgHr, avgPower, avgSpeed, type RideRecord } from '../engine/recorder';
import { POWER_ZONE_NAMES, powerZone, zoneColoursFor } from '../engine/zones';
import { encodeFit, fitName } from '../export/fit';
import { SUMMARY_FIT } from './layout';
import { placeAt, readAt, rideLine } from '../engine/heightChart';
import { HeightChart } from './HeightChart';
import { hub } from '../hub';
import { native, toBase64 } from '../sources/native';
import { Header, dateText, timeText } from './bits';
import { getRide } from '../store/db';
import { build, type Climb } from '../engine/route';
import { MapBlock } from './MapBlock';
import { ClimbRow } from './Routes';
import { rideTitle } from './Activities';

const fin = (v: number) => typeof v === "number" && !Number.isNaN(v);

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
  // The three headline numbers, and under the chart the rest of the figures, three to a row (brief of 7 Dec, 2.1).
  const line = useMemo(() => rideLine(ride), [ride.id, ride.trimmed]);
  const head: Array<[string, string]> = [[dist(m.dist), u ? 'mi' : 'km'], [clockText(m.movSecs), '']];
  if (m.asc > 0 || line) head.push([alt(m.asc), u ? 'ft up' : 'm up']);
  const [tall, setTall] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight));
  useEffect(() => { const read = () => setTall(window.innerHeight); window.addEventListener('resize', read); return () => window.removeEventListener('resize', read); }, []);
  const small = tall < SUMMARY_FIT.keyBelowPx;
  const lead = metricsOf(hub.settings), own = lead === 'effective', x = figuresOf(ride, lead);
  const stats: Array<[string, string, string]> = [
    ['Avg speed', spd(m.spdAvg), u ? 'mph' : 'km/h'], ['Max speed', spd(m.spdMax), u ? 'mph' : 'km/h'], ['Elapsed', clockText(m.secs), ''],
    ['Avg power', n0(m.pAvg), 'W'], [own ? 'Eff. power' : /* A third of a narrow screen has no room for both words. */ small || window.innerWidth < 420 ? 'Weighted' : 'Weighted power', n0(x.power), 'W'], [own ? 'Eff. intensity' : 'Intensity', x.intensity == null ? '––' : x.intensity.toFixed(2), ''],
    ['Max power', n0(m.pMax), 'W'], ['Work', n0(m.kj), 'kJ'], [own ? 'Eff. load' : 'Training load', n0(x.load), ''],
    ['Avg heart', n0(m.hrAvg), 'bpm'], ['Max heart', n0(m.hrMax), 'bpm'], ['Cadence', n0(m.cadAvg), 'rpm'],
  ];
  // A finger on the chart: the same place on the map, found by how far along the ride it is.
  const [point, setPoint] = useState<number | undefined>();
  const mark = line && point != null ? placeAt(line, point) : undefined;
  const readout = (along: number) => {
    if (!line) return undefined;
    const r = readAt(ride, line, along);
    return [r.spd != null ? `${spd(r.spd)} ${u ? 'mph' : 'km/h'}` : '', r.pw != null ? `${Math.round(r.pw)} W` : '', r.hr != null ? `${Math.round(r.hr)} bpm` : ''].filter(Boolean).join(' · ') || undefined;
  };
  // The smallest phone (brief 2.4): no color key under the chart; and if the map is still shorter than it was before
  // the redesign, the grid's rows are packed closer.
  const mapBox = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    if (!small) { if (tight) setTight(false); return; }
    const h = mapBox.current?.getBoundingClientRect().height ?? 0;
    if (!tight && h > 0 && h < SUMMARY_FIT.mapLeastPx) setTight(true);
  }, [small, tight, line]);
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
  const shown = stats.filter(([, v]) => v !== '––');
  // Zones, the laps, the climbs and the devices used: one button (the first the ride has), its sheet showing the others.
  const [open, setOpen] = useState<'' | 'laps' | 'zones' | 'devices' | 'climbs'>('');
  const climbCount = ride.climbs?.length ?? climbs.length;
  const views = ([['zones', 'Zones', zoneTotal > 0], ['laps', `Laps · ${ride.laps.length}`, ride.laps.length > 1], ['climbs', `Climbs · ${climbCount}`, climbCount > 0], ['devices', 'Devices', !!ride.devices?.length]] as Array<['zones' | 'laps' | 'climbs' | 'devices', string, boolean]>).filter((v) => v[2]);
  const sheet = (title: string, body: preact.ComponentChildren) => (
    <div class="sheet-back" onClick={() => setOpen('')}><div class="sheet sum-sheet" onClick={(e) => e.stopPropagation()}>
      {views.length > 1 ? <div class="sum-tabs" role="tablist">{views.map(([k, label]) => <button role="tab" aria-selected={open === k} class={open === k ? 'on' : ''} onClick={() => setOpen(k)}>{label}</button>)}</div> : null}
      <h2>{title}</h2>{body}<button class="btn" onClick={() => setOpen('')}>Close</button>
    </div></div>
  );
  return (
    <div class={`screen sumv2${small ? ' small' : ''}${tight ? ' tight' : ''}`}>
      <Header title={ride.name === 'Simulated ride' ? 'Simulated ride' : rideTitle(ride)} onBack={onDone} right={onDelete && kept ? <button class="sum-bin" aria-label="Delete this ride" onClick={() => setConfirming(true)}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg></button> : undefined} />
      <div class="route-facts sum-head">{head.map(([v, unit]) => <span><em>{v}</em>{unit}</span>)}</div>
      <div class="sum-sub"><span>{dateText(ride.start).replace(/, \d{4}$/, '')} · {timeText(ride.start)}</span>
        {kept?.folder && folder ? <span class="badge in">In Antogo</span> : kept?.toAntogo && folder ? <span class="badge going">Going to Antogo</span> : kept && folder ? <button class="badge send" onClick={() => void hub.sendToAntogo(ride.id)}>Send to Antogo</button> : null}</div>
      {/* Apple Health (9 Dec): a small line when the ride is there; when it could not be added (and the switch is on), Try again. */}
      {kept?.health?.ok ? <div class="sum-health" role="status"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.1C.8 8.4 2.9 4.5 6.6 4.5c2.1 0 3.6 1.1 5.4 3.1 1.8-2 3.3-3.1 5.4-3.1 3.7 0 5.8 3.9 4.2 7.4C19.5 16.4 12 21 12 21z" /></svg>In Apple Health</div>
        : kept?.health && hub.settings.healthSave ? <div class="sum-health fail" role="status">Not added to Apple Health.<button onClick={() => void hub.retryHealth(ride.id)}>Try again</button></div> : null}
      {/* Diagnostics (10 Dec), for this test period only; removed before public release. */}
      {ride.diag ? <div class="sum-note diag">Diagnostics: {diagWords(ride.diag)}.</div> : null}
      {ride.trimmed ? <div class="sum-note">Second-by-second detail was cleared after {(hub.settings.detailMonths ?? 12) === 3 ? 'three months' : 'a year'}{folder ? '; it is whole in Antogo' : ''}.{x.fromTotals ? ' Effective Power is worked out from the ride’s totals.' : ''}</div> : null}
      {track.length > 1 ? <div class="route-map ride-map sum-map" ref={mapBox}><MapBlock live={{ ...hub.live, lat: undefined, lon: undefined }} settings={hub.settings} track={track} preview mark={mark} /></div> : <div class="sum-map empty" ref={mapBox} />}
      {line ? <HeightChart line={line} lineId={ride.id} settings={hub.settings} onPoint={setPoint} readout={readout} showKey={!small} /> : null}
      {shown.length ? <div class="sum-stats">{shown.map(([label, value, unit]) => <div class="ss"><span>{label}</span><b>{value}{unit ? <small>{unit}</small> : null}</b></div>)}</div> : null}
      <div class="sum-foot">
        {views.length ? <button class="btn" onClick={() => setOpen(views[0][0])}>{views[0][0] === 'zones' ? 'Zones' : views[0][1].split(' · ')[0]}</button> : null}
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
