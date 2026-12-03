/** The screens around the ride: home, sensors, the list of pages and the page editor, past rides, and settings. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText, field, looksFor } from '../engine/fields';
import { sunTimes } from '../engine/sun';
import { LIGHT_BASICS } from '../sources/radar';
import type { Live, RideRecord } from '../engine/recorder';
import { hub, isNative } from '../hub';
import { LAYOUTS, TEMPLATES, applyLayout, layoutEffect, layoutOf, newId, starterPages, type Block, type Finish, type Layout, type Page, type Size, type Theme, type Units } from '../settings';
import { deleteRide, listRides } from '../store/db';
import { GroupIcon, Header, Logo, NumberField, dateText, timeText } from './bits';
import { FieldChooser } from './FieldChooser';
import { rowWeight, rowsOf } from './layout';
import { PageView } from './PageView';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

// ── Home ────────────────────────────────────────────────────────────────────

export type Go = (to: 'ride' | 'routes' | 'sensors' | 'pages' | 'profiles' | 'history' | 'settings' | 'help') => void;

const KIND_WORD: Record<string, string> = { power: 'Power', hr: 'Heart rate', cadence: 'Cadence', speed: 'Speed', radar: 'Radar', light: 'Light', garmin: 'Garmin' };
const clock12 = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The picture at the top of the opening page: hills, a road, and the sun where it is in the sky now. */
function Sky({ share }: { share: number | undefined }) {
  const day = share != null && share >= 0 && share <= 1;
  const x = 20 + 322 * (day ? share! : 0.5), y = 120 - 52 * Math.sin(Math.PI * (day ? share! : 0.5));
  return (
    <svg class="sky" viewBox="0 0 362 236" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={day ? '#0a2150' : '#050b1c'} /><stop offset=".6" stop-color={day ? '#1c4f8f' : '#0b1c3d'} /><stop offset="1" stop-color="#FF9636" stop-opacity={day ? 0.75 : 0.25} /></linearGradient>
        <radialGradient id="sun-g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFE9B8" /><stop offset=".35" stop-color="#FFC53D" /><stop offset="1" stop-color="#FFC53D" stop-opacity="0" /></radialGradient>
      </defs>
      <rect width="362" height="150" fill="url(#sky-g)" />
      <path d="M20 120 A161 52 0 0 1 342 120" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5" stroke-dasharray="2 6" />
      {day ? [<circle cx={x} cy={y} r="30" fill="url(#sun-g)" />, <circle cx={x} cy={y} r="9" fill="#FFE9B8" />] : <circle cx="286" cy="52" r="10" fill="#dfe8ff" opacity=".85" />}
      <path d="M0 132 Q60 96 120 122 T240 108 T362 124 V236 H0Z" fill="#123a6b" />
      <path d="M0 150 Q80 118 170 142 T362 132 V236 H0Z" fill="#0a2548" />
      <path d="M0 172 Q100 146 200 164 T362 156 V236 H0Z" fill="#061630" />
      <path d="M150 236 Q176 190 214 172 Q250 156 300 150" fill="none" stroke="#FF9636" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9" />
    </svg>
  );
}

export function Home({ go, recovered, onRecovered }: { go: Go; recovered?: RideRecord; onRecovered: (keep: boolean) => void }) {
  useHub();
  const sensors = hub.sensors();
  const on = sensors.filter((s) => s.connected);
  const l = hub.live;
  const start = (practice: boolean) => { hub.startRide(practice); go('ride'); };
  const [rides, setRides] = useState<RideRecord[]>([]);
  useEffect(() => { void listRides().then(setRides).catch(() => undefined); }, []);
  const u = hub.settings.units === 'imperial';
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? 'Good night.' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  // Sunrise and sunset are worked out from where the phone is; no weather service is used yet.
  const sun = l.lat != null && l.lon != null ? sunTimes(l.lat, l.lon, now) : undefined;
  const share = sun ? (now.getTime() - sun.rise.getTime()) / (sun.set.getTime() - sun.rise.getTime()) : hour >= 7 && hour <= 17 ? (hour - 7) / 10 : undefined;
  const left = sun ? (sun.set.getTime() - now.getTime()) / 60000 : undefined;
  const line = sun ? (left! > 0 && now > sun.rise ? `Light for ${Math.floor(left! / 60)} h ${String(Math.round(left! % 60)).padStart(2, '0')} · sunset ${clock12(sun.set)}` : now < sun.rise ? `Sunrise ${clock12(sun.rise)}` : `The sun set at ${clock12(sun.set)}`) : 'Ready when you are.';
  // This week's rides, Monday to Sunday, as seven bars of distance.
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, () => 0);
  for (const r of rides) { const d = Math.floor((r.start - monday.getTime()) / 86400000); if (d >= 0 && d < 7) days[d] += r.summary.dist; }
  const week = rides.filter((r) => r.start >= monday.getTime());
  const weekDist = week.reduce((a, r) => a + r.summary.dist, 0);
  const top = Math.max(...days, 1);
  const profile = hub.settings.profiles.find((p) => p.id === hub.settings.profileId);
  const tile = (to: Parameters<Go>[0], icon: preact.ComponentChildren, name: string, text: string, extra?: preact.ComponentChildren) => (
    <button class="card tap home-tile" onClick={() => go(to)}>{icon}<b>{name}</b><small>{text}</small>{extra}</button>
  );
  const ic = (d: string) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
  return (
    <div class="screen scroll home">
      <div class="home-top"><Logo height={30} /><div class="product">RIDE</div></div>
      {recovered ? (
        <div class="card warn">
          <div class="cap"><span>An unfinished ride was found</span></div>
          <p>{dateText(recovered.start)}, {clockText(recovered.summary.movSecs)} ridden. The app closed before it was ended.</p>
          <div class="pair"><button class="btn go" onClick={() => onRecovered(true)}>Save it</button><button class="btn" onClick={() => onRecovered(false)}>Discard</button></div>
        </div>
      ) : null}
      <div class="hero-card">
        <Sky share={share} />
        <div class="hero-words"><h1>{greeting}</h1><p>{line}</p></div>
        <button class="hero-start" onClick={() => start(false)}>Start ride</button>
      </div>
      <div class="cap pad"><span>Ride with</span></div>
      <div class="pair">
        <div class="card soon"><div class="cap"><span>Workout</span><GroupIcon family="Laps" size={16} /></div><b>Free ride</b><small>Workouts are being built. They will appear here, with today's from Antogo Cycling.</small></div>
        <button class={`card${hub.route ? '' : ' soon'}`} style={{ textAlign: 'left' }} onClick={() => go('routes')}><div class="cap"><span>Route</span><GroupIcon family="Route" size={16} /></div><b>{hub.route ? hub.route.name : 'Riding free'}</b><small>{hub.route ? `${(hub.route.length * (u ? 1 / 1609.344 : 0.001)).toFixed(1)} ${u ? 'mi' : 'km'}${hub.route.hasEle ? ` · ${Math.round(hub.route.ascent * (u ? 3.28084 : 1)).toLocaleString('en-US')} ${u ? 'ft' : 'm'} of climbing` : ''} · tap to change` : 'Tap to choose a route, or bring one in from a file.'}</small></button>
      </div>
      <div class="home-tiles">
        {tile('history', ic('M5 6h14M5 12h14M5 18h14'), 'Rides', rides.length ? (week.length ? `This week · ${week.length} ${week.length === 1 ? 'ride' : 'rides'} · ${(u ? weekDist / 1609.344 : weekDist / 1000).toFixed(0)} ${u ? 'mi' : 'km'}` : `Last: ${dateText(rides[0].start)}`) : 'Your first ride will appear here',
          rides.length ? <span class="week">{days.map((d) => <i style={{ height: `${Math.max(8, (d / top) * 100)}%` }} class={d > 0 ? 'on' : ''} />)}</span> : undefined)}
        {tile('pages', ic('M5 4h6v16H5zM14 4h5v7h-5zM14 14h5v6h-5z'), 'Pages', `${hub.settings.pages.filter((p) => !p.hidden).length} for riding`)}
        {tile('profiles', ic('M4 7h16M4 12h16M4 17h10'), 'Profiles', `In use · ${profile?.name ?? 'Road'}`)}
        {tile('sensors', ic('M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13'), 'Devices', on.length ? `${on.map((s) => s.name || 'Sensor').slice(0, 2).join(' and ')}${on.length > 2 ? ` and ${on.length - 2} more` : ''} connected` : sensors.length ? 'Yours are asleep or out of reach' : 'None yet · add a sensor')}
        {tile('settings', ic('M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2'), 'Settings', 'You, screen, battery')}
        {tile('help', ic('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01'), 'Help', 'How everything works')}
      </div>
      <button class="btn quiet" onClick={() => start(true)}>Practice ride, with pretend sensors</button>
    </div>
  );
}

// ── Sensors ─────────────────────────────────────────────────────────────────

export function Sensors({ back }: { back: () => void }) {
  useHub();
  const [searching, setSearching] = useState<'no' | 'sensors' | 'all'>('no');
  useEffect(() => () => { void hub.scan(false); }, []);
  const known = hub.sensors();
  const fresh = hub.found.filter((f) => !known.some((k) => k.id === f.id));
  const search = (mode: 'no' | 'sensors' | 'all') => { setSearching(mode); void hub.scan(mode !== 'no', mode === 'all'); };
  const bt = hub.bluetooth;
  const logged = hub.logging;
  const reading = (s: (typeof known)[number]) => (s.connected ? [s.power != null ? `${Math.round(s.power)} W` : '', s.hr != null ? `${s.hr} bpm` : '', s.cad != null ? `${Math.round(s.cad)} rpm` : ''].filter(Boolean)[0] ?? '' : '');
  return (
    <div class="screen scroll">
      <Header title="Devices" onBack={back} />
      {!isNative ? <div class="note">Devices connect in the iPhone app. In a browser, use a practice ride to see the screens working.</div> : null}
      {isNative && bt === 'off' ? <div class="note warn">Bluetooth is turned off. Turn it on in the iPhone's Control Centre, then search again.</div> : null}
      {isNative && bt === 'denied' ? <div class="note warn">Antogo Ride is not allowed to use Bluetooth. Allow it in Settings › Privacy &amp; Security › Bluetooth.</div> : null}
      <div class="cap pad"><span>Yours</span></div>
      {known.length ? known.map((s) => {
        const light = hub.lights.get(s.id);
        const detail = hub.radarDetail.get(s.id);
        const modes = light ? (light.modes.length ? light.modes : LIGHT_BASICS) : [];
        return (
          <div class="card device">
            <div class="device-top">
              <i class={s.connected ? 'dot on' : 'dot'} />
              <div class="grow">
                <div class="strong">{s.name || 'Device'}</div>
                <div class="mute">{s.connected ? (s.kinds.map((k) => KIND_WORD[k] ?? k).join(', ') || 'Connected') : 'Not in reach yet. It connects by itself when it wakes.'}{s.connected && detail ? (detail === 'full' ? ' · full detail' : detail === 'asking' ? ' · asking for full detail…' : ' · basic detail') : ''}{s.connected && s.battery != null ? ` · battery ${s.battery}%` : ''}</div>
              </div>
              <div class="reading">{s.kinds.includes('radar') && s.connected ? (hub.vehicles.length ? `${hub.vehicles.length} behind` : 'Clear') : reading(s)}</div>
            </div>
            {light && s.connected ? <div class="seg wrap">{modes.map((m) => <button class={light.mode === m.mode ? 'on' : ''} onClick={() => hub.setLight(s.id, m.mode)}>{m.name}</button>)}</div> : null}
            {light && s.connected && light.kind === 'tail' ? <div class="mute">Tail light control is experimental: tell me if a button does something other than it says.</div> : null}
            {s.connected && hub.hasTrial(s.id) ? <div class="mute">This radar's light cannot be told its mode over Bluetooth; use the button on the unit.</div> : null}
            <div class="device-acts">
              <button class="link" onClick={() => void hub.inspect(logged === s.id ? undefined : s.id)}>{logged === s.id ? 'Stop the device log' : 'Record a device log'}</button>
              <button class="link danger" onClick={() => void hub.forgetSensor(s.id)}>Forget</button>
            </div>
          </div>
        );
      }) : <div class="note">None yet. Wake your sensors (turn the cranks, put the strap on, switch the light or radar on), then search.</div>}
      {logged ? (
        <div class="card warn">
          <div class="cap"><span>Device log · recording</span><span>{hub.log.length} lines</span></div>
          <p>Everything this device announces and sends is being written down. Ride or use it for a minute or two, then share the log.</p>
          <pre class="logview">{hub.log.slice(-6).join('\n')}</pre>
          <div class="pair"><button class="btn go" disabled={!isNative} onClick={() => void hub.shareLog()}>Share the log</button><button class="btn" onClick={() => void hub.inspect(undefined)}>Stop</button></div>
        </div>
      ) : null}
      <div class="pair">
        <button class="btn go" disabled={!isNative} onClick={() => search(searching === 'sensors' ? 'no' : 'sensors')}>{searching === 'sensors' ? 'Stop searching' : 'Search for sensors'}</button>
        <button class="btn" disabled={!isNative} onClick={() => search(searching === 'all' ? 'no' : 'all')}>{searching === 'all' ? 'Stop searching' : 'Search for anything'}</button>
      </div>
      {searching !== 'no' ? (
        <>
          <div class="cap pad"><span>Found nearby</span><span>{fresh.length ? '' : 'Searching…'}</span></div>
          {fresh.map((f) => (
            <div class="card line">
              <div class="grow"><div class="strong">{f.name || 'Unnamed device'}</div><div class="mute">{f.kinds.map((k) => KIND_WORD[k] ?? k).join(', ') || 'Not recognised yet'}</div></div>
              <button class="btn small go" onClick={() => void hub.useSensor(f)}>Add</button>
            </div>
          ))}
        </>
      ) : null}
      {known.some((s) => s.kinds.includes('radar')) ? (
        <>
          <div class="cap pad"><span>Radar detail</span></div>
          <div class="choice">{[true, false].map((v) => <button class={hub.settings.radarFull === v ? 'on' : ''} onClick={() => hub.update({ radarFull: v })}><b>{v ? 'Full' : 'Basic'}</b><small>{v ? 'Speed, size and side of each vehicle, where the radar can' : 'Distance only. Choose this if the radar misbehaves'}</small></button>)}</div>
        </>
      ) : null}
      <p class="hint">Sensors, Garmin Varia rear radars, the Varia camera light and Bontrager RT lights are recognised. "Search for anything" lists every named Bluetooth device nearby, for a device that does not announce itself. A device can usually talk to only one or two apps at once: close its own app if it will not appear.</p>
      <p class="hint">A radar that has been used with an earlier build, or with a device log, keeps to basic detail until it is next switched off and on. Radar and light control were built from other riders' published notes, not from the makers.</p>
    </div>
  );
}

// ── Pages ───────────────────────────────────────────────────────────────────

/** A sample ride for the chart block's preview: a road that rises and falls, and power that follows it. */
const sampleChart = () => ({ alt: Array.from({ length: 120 }, (_, i) => 120 + 40 * Math.sin(i / 19) + 14 * Math.sin(i / 6)), pw: Array.from({ length: 120 }, (_, i) => hub.settings.ftp * (0.78 + 0.2 * Math.cos(i / 19) + 0.06 * Math.sin(i / 3))) });
/** Sample readings so a page being edited shows what it will look like, whether or not sensors are connected. */
const SAMPLE: Live = {
  state: 'recording', moving: true, power: 246, p3: 248, p5: 247, p10: 244, p30: 239, pAvg: 214, pMax: 612, np: 231, intensity: 0.88, pctFtp: 94, pZone: 4, wkg: 3.3, kj: 946, load: 96,
  lapP: 238, lapNp: 244, lapPMax: 480, lastLapP: 221, balance: 49, hr: 152, hrAvg: 141, hrMax: 171, hrPct: 84, hrZone: 4, lapHr: 149, spd: 8.67, spdAvg: 8.1, spdMax: 17.2, lapSpd: 8.4,
  cad: 91, cadAvg: 88, cadMax: 118, lapCad: 90, dist: 37980, lapDist: 4020, movSecs: 4448, elapsed: 4710, lapSecs: 492, lapN: 4, alt: 138, asc: 378, desc: 351, grade: 2.4, vam: 520, heading: 315, kcal: 946, gpsAcc: 5,
};
const sampleLive = (): Live => {
  const l = hub.live;
  const has = l.state !== 'idle' || l.power != null || l.hr != null;
  if (has) return l;
  const { ftp, maxHr } = hub.settings;
  // The sample follows the rider's own settings, so the zone colours shown are the ones they will see.
  return { ...SAMPLE, power: ftp * 0.93, p3: ftp * 0.94, p5: ftp * 0.94, p10: ftp * 0.92, p30: ftp * 0.9, pAvg: ftp * 0.78, np: ftp * 0.86, lapP: ftp * 0.9, lapNp: ftp * 0.92, lastLapP: ftp * 0.84, pMax: ftp * 2.4, hr: maxHr * 0.84, hrAvg: maxHr * 0.78, hrMax: maxHr * 0.95, lapHr: maxHr * 0.83 };
};
const sampleRecent = () => {
  const r = hub.rec.recent;
  if (r.pw.some((v) => !Number.isNaN(v)) || r.hr.some((v) => !Number.isNaN(v))) return r;
  const { ftp, maxHr } = hub.settings;
  const wave = (base: number, amp: number, k: number) => Array.from({ length: 300 }, (_, i) => base + amp * Math.sin(i / k) + amp * 0.4 * Math.sin(i / 7));
  return { pw: wave(ftp * 0.85, ftp * 0.12, 40), hr: wave(maxHr * 0.8, maxHr * 0.04, 60), spd: wave(8.2, 1.2, 50), cad: wave(88, 5, 30), alt: wave(130, 14, 80) };
};

/** A small picture of a page's layout: its rows and blocks, with the map in the brand blue. */
function Thumb({ blocks, empty }: { blocks: Block[]; empty?: boolean }) {
  return (
    <div class={`thumb${empty ? ' blank' : ''}`} aria-hidden="true">
      {rowsOf(blocks).map((row) => <div style={{ flex: `${rowWeight(row)} 1 0` }}>{row.map((b) => <i class={b.kind === 'map' ? 'm' : b.kind === 'chart' ? 'c' : b.look && b.look !== 'number' ? 'g' : ''} style={{ flex: b.kind !== 'field' ? 6 : b.size === 'S' ? 2 : b.size === 'M' ? 3 : 6 }} />)}</div>)}
    </div>
  );
}

export function Pages({ back, profiles, edit }: { back: () => void; profiles: () => void; edit: (id: string) => void }) {
  useHub();
  const pages = hub.settings.pages;
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const [choosing, setChoosing] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const i = Math.min(sel, pages.length - 1);
  const page = pages[i];
  const set = (next: Page[]) => hub.update({ pages: next });
  const show = (n: number, smooth = true) => { setSel(n); const el = rail.current?.children[n] as HTMLElement | undefined; el?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', inline: 'center', block: 'nearest' }); };
  const onScroll = () => {
    const el = rail.current; if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, gap = Infinity;
    Array.from(el.children).forEach((c, n) => { const h = c as HTMLElement; const d = Math.abs(h.offsetLeft + h.offsetWidth / 2 - mid); if (d < gap) { gap = d; best = n; } });
    if (best !== sel && best < pages.length) setSel(best);
  };
  const move = (by: number) => { const j = i + by; if (j < 0 || j >= pages.length) return; const next = [...pages]; [next[i], next[j]] = [next[j], next[i]]; set(next); window.setTimeout(() => show(j), 30); };
  const add = (name: string, blocks: Block[], thenEdit = false) => { const id = newId(); set([...pages.slice(0, i + 1), { id, name, blocks }, ...pages.slice(i + 1)]); setAdding(false); if (thenEdit) edit(id); else window.setTimeout(() => show(i + 1), 30); };
  const copy = () => { set([...pages.slice(0, i + 1), { ...page, id: newId(), name: `${page.name} copy`.slice(0, 24), blocks: page.blocks.map((b) => ({ ...b, id: newId() })) }, ...pages.slice(i + 1)]); window.setTimeout(() => show(i + 1), 30); };
  const remove = () => { if (pages.length > 1) { set(pages.filter((p) => p.id !== page.id)); setConfirming(false); window.setTimeout(() => show(Math.max(0, i - 1)), 30); } };
  const visible = pages.filter((p) => !p.hidden).length;
  // The previews are the real page, drawn at phone size and scaled to leave room for the controls beneath.
  const k = Math.max(0.34, Math.min(0.56, (window.innerHeight * 0.4) / 640));
  const left = pages[i - 1], right = pages[i + 1];
  const where = left && right ? `Between ${left.name} and ${right.name}` : left ? `Last, after ${left.name}` : right ? `First, before ${right.name}` : 'Your only page';
  const profile = hub.settings.profiles.find((p) => p.id === hub.settings.profileId);
  return (
    <div class="screen pages">
      <Header title="Pages" onBack={back} right={<button class="back right" onClick={profiles}>{profile?.name ?? 'Profile'} ›</button>} />
      <div class="card order">
        <div class="cap"><span>All pages, in riding order</span><span>{visible} shown{visible < pages.length ? ` · ${pages.length - visible} hidden` : ''}</span></div>
        <div class="order-strip">
          {pages.map((p, n) => (
            <button class={`order-item${n === i ? ' on' : ''}${p.hidden ? ' hidden' : ''}`} onClick={() => show(n)} aria-label={`Page ${n + 1}, ${p.name}`}>
              <Thumb blocks={p.blocks} /><span>{n + 1} · {p.name}</span>
            </button>
          ))}
          <button class="order-item add" onClick={() => setAdding(true)} aria-label="Add a page"><div class="thumb plus">+</div><span>Add</span></button>
        </div>
      </div>
      <div class="rail" ref={rail} onScroll={onScroll} style={{ padding: `0 calc(50% - ${(366 * k) / 2}px)` }}>
        {pages.map((p, n) => (
          <div class={`rail-card${n === i ? ' on' : ''}${p.hidden ? ' hidden' : ''}`} key={p.id} style={{ width: `${366 * k}px`, height: `${640 * k}px` }} onClick={() => { if (n !== i) show(n); }}>
            <div class="rail-in" style={{ transform: `scale(${k})` }}><PageView page={p} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onHold={n === i ? (b) => { if (p.blocks.find((x) => x.id === b)?.kind === 'field') setChoosing(b); } : undefined} /></div>
          </div>
        ))}
      </div>
      <div class="rail-foot">
        {naming ? <input class="rename" value={page.name} maxLength={24} aria-label="Page name" autofocus onInput={(e) => set(pages.map((p) => (p.id === page.id ? { ...p, name: (e.target as HTMLInputElement).value } : p)))} onBlur={() => setNaming(false)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(false); }} /> : <b>{i + 1} · {page.name}{page.hidden ? ' · hidden' : ''}</b>}
        <span class="cap"><span>{where}</span></span>
        <span class="mute">Press and hold a field to change it</span>
      </div>
      <div class="trio-btn"><button class="btn" disabled={i === 0} onClick={() => move(-1)}>‹ Move left</button><button class="btn go" onClick={() => edit(page.id)}>Edit</button><button class="btn" disabled={i === pages.length - 1} onClick={() => move(1)}>Move right ›</button></div>
      <div class="quad">
        <button class="btn" onClick={() => setNaming(true)}>Rename</button>
        <button class="btn" disabled={!page.hidden && visible <= 1} onClick={() => set(pages.map((p) => (p.id === page.id ? { ...p, hidden: !p.hidden } : p)))}>{page.hidden ? 'Show' : 'Hide'}</button>
        <button class="btn" onClick={copy}>Copy</button>
        <button class="btn danger" disabled={pages.length <= 1} onClick={() => setConfirming(true)}>Delete</button>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} /> : null}
      {confirming ? (
        <div class="sheet-back" onClick={() => setConfirming(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{page.name}”?</h2><p>The page and its layout are removed from this profile. Hide keeps it for later.</p>
          <button class="btn danger-fill" onClick={remove}>Delete it</button><button class="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </div></div>
      ) : null}
      {adding ? (
        <div class="sheet-back" onClick={() => setAdding(false)}><div class="sheet tall" onClick={(e) => e.stopPropagation()}>
          <div class="ch-head"><h2>Add a page after “{page.name}”</h2><button class="btn small" onClick={() => setAdding(false)}>Cancel</button></div>
          <div><div class="strong">Ready-made</div><div class="mute">Fields already chosen. Change any of them afterwards.</div></div>
          <div class="templates three">
            {TEMPLATES.map((t) => { const blocks = t.make(); return <button class="card tap tpl" onClick={() => add(t.name, blocks)}><Thumb blocks={blocks} /><div class="strong">{t.name}</div><div class="mute">{t.hint}</div></button>; })}
          </div>
          <div><div class="strong">Empty layouts</div><div class="mute">Pick a shape, then tap each place to choose its field.</div></div>
          <div class="templates three">
            {LAYOUTS.map((l) => { const blank = applyLayout({ id: '', name: '', blocks: [] }, l, () => ['number'], true); return <button class="card tap tpl" onClick={() => add('New page', blank.blocks, true)}><Thumb blocks={blank.blocks} empty /><div class="strong">{l.name}</div><div class="mute">{l.places.filter(([k]) => k === 'field').length} places</div></button>; })}
          </div>
        </div></div>
      ) : null}
    </div>
  );
}

// ── Editing one page ────────────────────────────────────────────────────────

const looksOf = (id: string | undefined, size: Size) => looksFor(field(id), size);

export function EditPage({ id, back }: { id: string; back: () => void }) {
  useHub();
  const pages = hub.settings.pages;
  const page = pages.find((p) => p.id === id);
  const [choosing, setChoosing] = useState<string | undefined>();
  const [picking, setPicking] = useState(false);
  if (!page) return <div class="screen"><Header title="Page" onBack={back} /></div>;
  const save = (next: Page) => hub.update({ pages: pages.map((p) => (p.id === id ? next : p)) });
  const current = layoutOf(page);
  const effect = (l: Layout) => { const e = layoutEffect(page, l); return l.id === current?.id ? 'In use' : [`Keeps ${e.keeps}`, e.drops ? `drops ${e.drops}` : '', e.adds ? `adds ${e.adds}` : ''].filter(Boolean).join(' · '); };
  const k = Math.max(0.5, Math.min(1, (window.innerHeight - 250) / 640));
  return (
    <div class="screen editing">
      <Header title="Edit page" onBack={back} right={<button class="btn small go" onClick={back}>Done</button>} />
      <div class="pair">
        <button class="card tap edit-top" onClick={() => setPicking(true)}><Thumb blocks={page.blocks} /><span><span class="cap"><span>Layout</span></span><b>{current?.name ?? 'Your own'} ›</b></span></button>
        <label class="card edit-top"><span class="grow"><span class="cap"><span>Name</span></span><input class="bare" value={page.name} maxLength={24} aria-label="Page name" onInput={(e) => save({ ...page, name: (e.target as HTMLInputElement).value })} /></span></label>
      </div>
      <p class="hint centre">Tap any field to change it</p>
      <div class="edit-stage" style={{ width: `${366 * k}px`, height: `${640 * k}px` }}>
        <div class="rail-in" style={{ transform: `scale(${k})` }}><PageView page={page} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onTap={(b) => { if (page.blocks.find((x) => x.id === b)?.kind === 'field') setChoosing(b); }} /></div>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} /> : null}
      {picking ? (
        <div class="sheet-back" onClick={() => setPicking(false)}><div class="sheet tall" onClick={(e) => e.stopPropagation()}>
          <div class="ch-head"><h2>Pick a layout for “{page.name}”</h2><button class="btn small" onClick={() => setPicking(false)}>Cancel</button></div>
          <p>Your fields move into the new layout in the order they are in now. Empty places are filled for you, and dropped fields come back if you change back.</p>
          <div class="templates three">
            {LAYOUTS.map((l) => <button class={`card tap tpl${l.id === current?.id ? ' on' : ''}`} onClick={() => { save(applyLayout(page, l, looksOf)); setPicking(false); }}><Thumb blocks={applyLayout({ id: '', name: '', blocks: [] }, l, () => ['number'], true).blocks} empty /><div class="strong">{l.name}</div><div class="mute">{effect(l)}</div></button>)}
          </div>
        </div></div>
      ) : null}
    </div>
  );
}

// ── Profiles ────────────────────────────────────────────────────────────────

export function Profiles({ back }: { back: () => void }) {
  useHub();
  const { profiles, profileId } = hub.settings;
  const [naming, setNaming] = useState<string | undefined>();
  const [removing, setRemoving] = useState<string | undefined>();
  const fresh = (name: string, pages: Page[]) => { const id = newId(); hub.update({ profiles: [...profiles, { id, name, pages }] }); hub.useProfile(id); setNaming(id); };
  const clone = (pages: Page[]) => pages.map((p) => ({ ...p, id: newId(), blocks: p.blocks.map((b) => ({ ...b, id: newId() })) }));
  const current = profiles.find((p) => p.id === profileId);
  const rename = (id: string, name: string) => hub.update({ profiles: profiles.map((p) => (p.id === id ? { ...p, name } : p)) });
  const remove = (id: string) => {
    if (profiles.length <= 1) return;
    if (id === profileId) hub.useProfile(profiles.find((p) => p.id !== id)!.id);
    hub.update({ profiles: hub.settings.profiles.filter((p) => p.id !== id) });
    setRemoving(undefined);
  };
  return (
    <div class="screen scroll">
      <Header title="Profiles" onBack={back} />
      <p class="hint top">A profile is a set of pages. Pick one and all its pages are back exactly as you left them.</p>
      {profiles.map((p) => {
        const on = p.id === profileId;
        const shown = p.pages.filter((x) => !x.hidden);
        return (
          <div class={`card line profile${on ? ' on' : ''}`}>
            <div class="grow">
              {naming === p.id ? <input class="rename" value={p.name} maxLength={20} aria-label="Profile name" autofocus onInput={(e) => rename(p.id, (e.target as HTMLInputElement).value)} onBlur={() => setNaming(undefined)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(undefined); }} /> : <div class="strong">{p.name || 'Unnamed'}</div>}
              <div class="mute">{shown.length} pages · {shown.slice(0, 3).map((x) => x.name).join(', ')}{shown.length > 3 ? '…' : ''}</div>
              <div class="profile-acts"><button class="link" onClick={() => setNaming(p.id)}>Rename</button><button class="link danger" disabled={profiles.length <= 1} onClick={() => setRemoving(p.id)}>Delete</button></div>
            </div>
            {on ? <span class="chip on">In use</span> : <button class="btn small" onClick={() => hub.useProfile(p.id)}>Use</button>}
          </div>
        );
      })}
      <div class="pair">
        <button class="btn go" onClick={() => fresh('New profile', starterPages())}>New profile</button>
        <button class="btn" onClick={() => current && fresh(`${current.name} copy`.slice(0, 20), clone(current.pages))}>Copy “{current?.name}”</button>
      </div>
      <p class="hint">The profile in use is named on the home screen, above Start ride. With more than one, it can also be changed mid-ride from the quick panel.</p>
      {removing ? (
        <div class="sheet-back" onClick={() => setRemoving(undefined)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{profiles.find((p) => p.id === removing)?.name}”?</h2><p>Its pages are removed with it. This cannot be undone.</p>
          <button class="btn danger-fill" onClick={() => remove(removing)}>Delete it</button><button class="btn" onClick={() => setRemoving(undefined)}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

// ── Past rides ──────────────────────────────────────────────────────────────

export function History({ back, open }: { back: () => void; open: (r: RideRecord) => void }) {
  const [rides, setRides] = useState<RideRecord[] | undefined>();
  useEffect(() => { void listRides().then(setRides).catch(() => setRides([])); }, []);
  const u = hub.settings.units === 'imperial';
  return (
    <div class="screen scroll">
      <Header title="Rides" onBack={back} />
      {rides == null ? null : rides.length === 0 ? <div class="note">No rides yet. Your rides are kept here, on this phone, after you end them.</div> : rides.map((r) => (
        <button class="card tap line" onClick={() => open(r)}>
          <div class="grow"><div class="strong">{dateText(r.start)}</div><div class="mute">{timeText(r.start)} · {clockText(r.summary.movSecs)}</div></div>
          <div class="reading">{(u ? r.summary.dist / 1609.344 : r.summary.dist / 1000).toFixed(1)} {u ? 'mi' : 'km'}</div>
          {r.summary.pAvg != null ? <div class="reading">{Math.round(r.summary.pAvg)} W</div> : null}
        </button>
      ))}
    </div>
  );
}
export const removeRide = (id: string) => deleteRide(id);

// ── Settings ────────────────────────────────────────────────────────────────

const THEMES: Array<[Theme, string, string]> = [['night', 'Antogo Night', 'Deep navy'], ['day', 'Daylight', 'White, for direct sun'], ['black', 'Black', 'Deepest contrast']];

const FINISHES: Array<[Finish, string, string]> = [['flat', 'Flat', 'Plain lines'], ['glow', 'Glow', 'The live part lit'], ['depth', 'Depth', 'Bevelled, with shadow']];
const DIMS: Array<[0 | 15 | 30 | 60, string]> = [[0, 'Never'], [15, '15 s'], [30, '30 s'], [60, '1 min']];

export function SettingsScreen({ back, setup, go }: { back: () => void; setup: () => void; go: Go }) {
  useHub();
  const s = hub.settings;
  const num = (label: string, value: number, unit: string, set: (v: number) => void, min: number, max: number, help?: string) => <NumberField label={label} value={value} unit={unit} set={set} min={min} max={max} help={help} />;
  const lb = s.units === 'imperial';
  return (
    <div class="screen scroll">
      <Header title="Settings" onBack={back} />
      <div class="cap pad"><span>Ride screens</span></div>
      <button class="card tap line" onClick={() => go('pages')}><div class="grow"><div class="strong">Pages</div><div class="mute">{s.pages.filter((p) => !p.hidden).length} shown while riding · arrange, hide, add</div></div><span class="mute">›</span></button>
      <button class="card tap line" onClick={() => go('profiles')}><div class="grow"><div class="strong">Profiles</div><div class="mute">In use: {s.profiles.find((p) => p.id === s.profileId)?.name} · {s.profiles.length} saved</div></div><span class="mute">›</span></button>
      <button class="card tap line" onClick={() => go('sensors')}><div class="grow"><div class="strong">Sensors</div><div class="mute">{s.sensors.length ? `${s.sensors.length} chosen` : 'None chosen'}</div></div><span class="mute">›</span></button>
      <div class="cap pad"><span>Dials and gauges</span></div>
      <div class="choice three">{FINISHES.map(([f, name, hint]) => <button class={s.finish === f ? 'on' : ''} onClick={() => hub.update({ finish: f })}><b>{name}</b><small>{hint}</small></button>)}</div>
      <div class="cap pad"><span>You</span></div>
      {num('FTP', s.ftp, 'W', (v) => hub.update({ ftp: Math.round(v) }), 50, 600, 'Sets your power zones and their colours.')}
      {num('Maximum heart rate', s.maxHr, 'bpm', (v) => hub.update({ maxHr: Math.round(v) }), 100, 230, 'Sets your heart-rate zones.')}
      {num('Weight', Math.round((lb ? s.weightKg * 2.20462 : s.weightKg) * 10) / 10, lb ? 'lb' : 'kg', (v) => hub.update({ weightKg: lb ? v / 2.20462 : v }), lb ? 66 : 30, lb ? 660 : 300, 'For watts per kilo.')}
      <div class="cap pad"><span>Units</span></div>
      <div class="choice">{(['imperial', 'metric'] as Units[]).map((u) => <button class={s.units === u ? 'on' : ''} onClick={() => hub.update({ units: u })}>{u === 'imperial' ? 'Miles and feet' : 'Kilometres and metres'}</button>)}</div>
      <div class="cap pad"><span>Colours</span></div>
      <div class="choice three">{THEMES.map(([t, name, hint]) => <button class={s.theme === t ? 'on' : ''} onClick={() => hub.update({ theme: t })}><b>{name}</b><small>{hint}</small></button>)}</div>
      <div class="cap pad"><span>Screen and battery, while riding</span></div>
      <div class="choice">{[true, false].map((v) => <button class={s.keepAwake === v ? 'on' : ''} onClick={() => hub.update({ keepAwake: v })}><b>{v ? 'Keep the screen on' : 'Let the iPhone lock'}</b><small>{v ? 'For the whole ride' : 'The ride still records'}</small></button>)}</div>
      <label class="field"><span>Dim when not touched for</span><div class="seg">{DIMS.map(([v, name]) => <button class={s.dimAfter === v ? 'on' : ''} onClick={() => hub.update({ dimAfter: v })}>{name}</button>)}</div><small>A touch anywhere brightens it again.</small></label>
      <label class="field"><span>Battery saver</span><div class="seg">{(['off', 'on', 'auto'] as const).map((v) => <button class={s.saver === v ? 'on' : ''} onClick={() => hub.update({ saver: v })}>{v === 'off' ? 'Off' : v === 'on' ? 'On' : 'Below 30%'}</button>)}</div><small>Black colours, the screen dimmed after 15 seconds, and the map moved less often. Recording and sensors are unchanged.</small></label>
      <div class="cap pad"><span>Riding</span></div>
      <div class="choice">{[true, false].map((v) => <button class={s.autoPause === v ? 'on' : ''} onClick={() => hub.update({ autoPause: v })}>{v ? 'Stop the timer when I stop' : 'Timer runs until I pause'}</button>)}</div>
      {num('Wheel circumference', s.wheelMm, 'mm', (v) => hub.update({ wheelMm: Math.round(v) }), 1000, 2600, 'Only used with a wheel speed sensor. A 700 × 25c road tyre is about 2105 mm.')}
      <button class="btn" onClick={setup}>Show the welcome and setup again</button>
      <p class="hint">Antogo Ride · test build · {__BUILD__.slice(0, 10)}</p>
    </div>
  );
}

// ── Help ────────────────────────────────────────────────────────────────────

const HELP: Array<[string, string[]]> = [
  ['Before your first ride', [
    'The setup on first open asks for your FTP and maximum heart rate. They set your zones, and the zones set the colours you see while riding. Change them at any time in Settings, where the setup can also be run again.',
    'Open Sensors, wake your sensors (turn the cranks, put the strap on) and press Search. Add each one once; after that they connect by themselves.',
    'A ride works with no sensors at all: the phone gives speed, distance, climbing and the map.',
  ]],
  ['During a ride', [
    'Swipe sideways to change page. The dots beneath show where you are.',
    'Swipe down from the "Quick panel" tab, or tap it, for the quick panel: brightness, battery saver, touch lock, colours, battery and sensors.',
    'Swipe up from the "Ride controls" tab, or tap it, for the ride controls: lap, pause, touch lock, rest the screen, and end ride.',
    'Press and hold any field to change what it shows and how it looks. The ride carries on behind.',
    'A swipe that starts at the very top or bottom edge of the glass belongs to the iPhone. Start on the page itself.',
    'Routes: on the opening screen, tap Route to bring in a GPX or TCX file (save it to Files on the phone first), look it over, and choose "Ride this route". The map then shows the route in orange, the next turn and how far it is, and warns when you have left the route. Route readings can be placed on any page: press and hold a field and choose Route. Two ready-made pages, Route and Climb ahead, are in Pages under Add a page.',
    'The map is Antogo\'s own drawing, with cycle paths picked out in green. The button below the zoom buttons chooses whether the way you are heading is up, or north is up.',
    'With a rear radar connected, a panel shows the seconds until the first vehicle reaches you, how many are behind, and arcs that close in as they approach. Two rising tones mean a vehicle has appeared; one low tone means the road is clear.',
    'The newest Varia radar can also tell the app each vehicle\'s speed, size and side of the road: the panel\'s arcs then lean to that side, and a large vehicle\'s arc is heavier. Radar readings can be placed on any page too: press and hold a field and choose Radar.',
    'Lights are controlled from Devices: Bontrager RT lights show their own modes by their own names, and the Varia camera light and the radar\'s tail light have their modes as buttons.',
    'Touch lock ignores every touch, for rain and sweat. Press and hold its bar to unlock.',
    'Lap marks a lap. Pause stops recording; End ride appears once you have paused. Ending a ride offers Save or Discard.',
    'At the very top and bottom edges the iPhone asks for a second swipe during a ride, so a stray swipe does not leave the app.',
    'When you stop at a junction the timer waits by itself and starts again when you move. This can be turned off in Settings.',
    'The screen stays awake while a ride is on. You can lock the phone or take a call: the ride carries on recording.',
  ]],
  ['Pages, blocks and looks', [
    'A page is made of blocks. A block is a data field, the map, or the chart of the ride so far.',
    'Pages are in Settings. Swipe through them, move one left or right, hide it, copy it or delete it. The strip at the top shows every page in riding order.',
    'Edit opens a page full size. Tap a field to change it, or change the page\'s layout: your fields move into the new shape in order, and any with no place come back if you change back.',
    'Add a page offers ready-made pages, and empty layouts to fill yourself.',
    'Press and hold a field to change it. Measures are in groups: Power, Heart rate, Speed, Cadence, Distance and time, Climbing, Laps and Other. Lap averages are listed with their own measure as well as under Laps.',
    'Each field also has a look: a number, colour fill, ring, dial, zone dial, speedometer, sliding tape, zone bar, bars, trend line, compass, clock or tilt gauge. A field offers only the looks that suit it.',
    'Dials and gauges come in three finishes: Flat, Glow and Depth. Choose one for the app in Settings, or a different one for a single field.',
    'A profile is a set of pages, such as Road or Climbing day. Choosing a profile brings all its pages back as you left them.',
  ]],
  ['After a ride', [
    'The ride is kept on this phone, under Rides.',
    'Share the ride file sends a .fit file, which Intervals.icu, Strava, Garmin Connect and TrainingPeaks all read.',
  ]],
  ['The names we use', [
    'Some bike computers and training apps use the terms Normalized Power®, Intensity Factor® and Training Stress Score®, which are registered trademarks of TrainingPeaks. Antogo uses its own terms for those concepts: Weighted power, Intensity, and Load.',
  ]],
];

export function Help({ back }: { back: () => void }) {
  return (
    <div class="screen scroll">
      <Header title="Help" onBack={back} />
      {HELP.map(([title, lines]) => (
        <div class="card">
          <div class="strong">{title}</div>
          {lines.map((l) => <p class="help-line">{l}</p>)}
        </div>
      ))}
    </div>
  );
}
