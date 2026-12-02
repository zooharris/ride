/** The screens around the ride: home, sensors, the list of pages and the page editor, past rides, and settings. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { Live, RideRecord } from '../engine/recorder';
import { hub, isNative } from '../hub';
import { TEMPLATES, newId, starterPages, type Block, type Finish, type Page, type Theme, type Units } from '../settings';
import { deleteRide, listRides } from '../store/db';
import { Header, Logo, NumberField, dateText, timeText } from './bits';
import { FieldChooser } from './FieldChooser';
import { rowWeight, rowsOf } from './layout';
import { PageView } from './PageView';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

// ── Home ────────────────────────────────────────────────────────────────────

export type Go = (to: 'ride' | 'sensors' | 'pages' | 'profiles' | 'history' | 'settings' | 'help') => void;

export function Home({ go, recovered, onRecovered }: { go: Go; recovered?: RideRecord; onRecovered: (keep: boolean) => void }) {
  useHub();
  const sensors = hub.sensors();
  const linked = sensors.filter((s) => s.connected).length;
  const l = hub.live;
  const gps = hub.location === 'none' ? '–' : hub.location === 'denied' || hub.location === 'restricted' ? 'Not allowed' : l.gpsAcc == null ? 'Looking…' : l.gpsAcc <= 12 ? 'Strong' : 'Fair';
  const start = (practice: boolean) => { hub.startRide(practice); go('ride'); };
  const [last, setLast] = useState<RideRecord | undefined>();
  useEffect(() => { void listRides().then((r) => setLast(r[0])).catch(() => undefined); }, []);
  const u = hub.settings.units === 'imperial';
  return (
    <div class="screen home">
      <div class="home-top"><Logo height={34} /><div class="product">RIDE</div></div>
      {recovered ? (
        <div class="card warn">
          <div class="cap"><span>An unfinished ride was found</span></div>
          <p>{dateText(recovered.start)}, {clockText(recovered.summary.movSecs)} ridden. The app closed before it was ended.</p>
          <div class="pair"><button class="btn go" onClick={() => onRecovered(true)}>Save it</button><button class="btn" onClick={() => onRecovered(false)}>Discard</button></div>
        </div>
      ) : null}
      <div class="ready">
        <button class="card tap" onClick={() => go('sensors')}>
          <div class="cap"><span>Sensors</span><span>{sensors.length ? `${linked} of ${sensors.length} connected` : 'None chosen ›'}</span></div>
          {sensors.length ? sensors.map((s) => (
            <div class="sensor-line"><i class={s.connected ? 'dot on' : 'dot'} />{s.name || 'Sensor'}<b>{s.connected ? [s.power != null ? `${Math.round(s.power)} W` : '', s.hr != null ? `${s.hr} bpm` : '', s.cad != null ? `${Math.round(s.cad)} rpm` : ''].filter(Boolean).join(' · ') || 'Connected' : 'Searching…'}</b></div>
          )) : <p>Add a power meter, heart-rate strap or speed and cadence sensor. A ride works with none: the phone gives speed, distance and the map.</p>}
        </button>
        <div class="trio">
          <div class="card"><div class="cap"><span>GPS</span></div><div class={`mid ${gps === 'Strong' ? 'good' : ''}`}>{gps}</div></div>
          <div class="card"><div class="cap"><span>Battery</span></div><div class="mid">{hub.battery != null ? `${Math.round(hub.battery * 100)}%` : '––'}</div></div>
          <div class="card"><div class="cap"><span>Pages</span></div><div class="mid">{hub.settings.pages.filter((p) => !p.hidden).length}</div></div>
        </div>
      </div>
      {last ? (
        <button class="card tap" onClick={() => go('history')}>
          <div class="cap"><span>Last ride</span><span>{dateText(last.start)} ›</span></div>
          <div class="last">
            <div><b class="mid">{(u ? last.summary.dist / 1609.344 : last.summary.dist / 1000).toFixed(1)}</b><small>{u ? 'mi' : 'km'}</small></div>
            <div><b class="mid">{clockText(last.summary.movSecs)}</b><small>ride time</small></div>
            {last.summary.pAvg != null ? <div><b class="mid">{Math.round(last.summary.pAvg)}</b><small>avg W</small></div> : <div><b class="mid">{Math.round(u ? last.summary.asc * 3.28084 : last.summary.asc)}</b><small>{u ? 'ft climbed' : 'm climbed'}</small></div>}
          </div>
        </button>
      ) : null}
      <div class="spacer" />
      <button class="profile-line" onClick={() => go('profiles')}><span class="cap"><span>Profile</span></span><b>{hub.settings.profiles.find((p) => p.id === hub.settings.profileId)?.name ?? 'Road'}</b><span class="mute">{hub.settings.pages.filter((p) => !p.hidden).length} pages ›</span></button>
      <button class="btn go start" onClick={() => start(false)}>Start ride</button>
      <div class="nav three">
        <button class="btn" onClick={() => go('history')}>Rides</button>
        <button class="btn" onClick={() => go('settings')}>Settings</button>
        <button class="btn" onClick={() => go('help')}>Help</button>
      </div>
      <button class="btn quiet" onClick={() => start(true)}>Practice ride, with pretend sensors</button>
    </div>
  );
}

// ── Sensors ─────────────────────────────────────────────────────────────────

const KIND_WORD: Record<string, string> = { power: 'Power', hr: 'Heart rate', cadence: 'Cadence', speed: 'Speed' };

export function Sensors({ back }: { back: () => void }) {
  useHub();
  const [searching, setSearching] = useState(false);
  useEffect(() => () => { void hub.scan(false); }, []);
  const known = hub.sensors();
  const fresh = hub.found.filter((f) => !known.some((k) => k.id === f.id));
  const toggle = () => { const on = !searching; setSearching(on); void hub.scan(on); };
  const bt = hub.bluetooth;
  return (
    <div class="screen scroll">
      <Header title="Sensors" onBack={back} />
      {!isNative ? <div class="note">Sensors connect in the iPhone app. In a browser, use a practice ride to see the screens working.</div> : null}
      {isNative && bt === 'off' ? <div class="note warn">Bluetooth is turned off. Turn it on in the iPhone's Control Centre, then search again.</div> : null}
      {isNative && bt === 'denied' ? <div class="note warn">Antogo Ride is not allowed to use Bluetooth. Allow it in Settings › Privacy &amp; Security › Bluetooth.</div> : null}
      <div class="cap pad"><span>Your sensors</span></div>
      {known.length ? known.map((s) => (
        <div class="card line">
          <i class={s.connected ? 'dot on' : 'dot'} />
          <div class="grow">
            <div class="strong">{s.name || 'Sensor'}</div>
            <div class="mute">{s.connected ? (s.kinds.map((k) => KIND_WORD[k]).join(', ') || 'Connected') : 'Not in reach yet. It connects by itself when it wakes.'}</div>
          </div>
          <div class="reading">{s.connected ? [s.power != null ? `${Math.round(s.power)} W` : '', s.hr != null ? `${s.hr} bpm` : '', s.cad != null ? `${Math.round(s.cad)} rpm` : ''].filter(Boolean)[0] ?? '' : ''}</div>
          <button class="btn small" onClick={() => void hub.forgetSensor(s.id)}>Forget</button>
        </div>
      )) : <div class="note">None yet. Wake your sensors (turn the cranks, put the strap on), then search.</div>}
      <button class="btn go" onClick={toggle} disabled={!isNative}>{searching ? 'Stop searching' : 'Search for sensors'}</button>
      {searching ? (
        <>
          <div class="cap pad"><span>Found nearby</span><span>{fresh.length ? '' : 'Searching…'}</span></div>
          {fresh.map((f) => (
            <div class="card line">
              <div class="grow"><div class="strong">{f.name || 'Unnamed sensor'}</div><div class="mute">{f.kinds.map((k) => KIND_WORD[k] ?? k).join(', ')}</div></div>
              <button class="btn small go" onClick={() => void hub.useSensor(f)}>Add</button>
            </div>
          ))}
        </>
      ) : null}
      <p class="hint">Heart-rate straps, power meters and speed and cadence sensors that use standard Bluetooth all work. A sensor can usually talk to only one or two apps at once: close other cycling apps if it will not appear.</p>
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
function Thumb({ blocks }: { blocks: Block[] }) {
  return (
    <div class="thumb" aria-hidden="true">
      {rowsOf(blocks).map((row) => <div style={{ flex: `${rowWeight(row)} 1 0` }}>{row.map((b) => <i class={b.kind === 'map' ? 'm' : b.kind === 'chart' ? 'c' : b.look && b.look !== 'number' ? 'g' : ''} style={{ flex: b.kind !== 'field' ? 6 : b.size === 'S' ? 2 : b.size === 'M' ? 3 : 6 }} />)}</div>)}
    </div>
  );
}

export function Pages({ back, profiles }: { back: () => void; profiles: () => void }) {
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
  const add = (name: string, blocks: Block[]) => { set([...pages.slice(0, i + 1), { id: newId(), name, blocks }, ...pages.slice(i + 1)]); setAdding(false); window.setTimeout(() => show(i + 1), 30); };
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
            <div class="rail-in" style={{ transform: `scale(${k})` }}><PageView page={p} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} onHold={n === i ? (b) => setChoosing(b) : undefined} /></div>
          </div>
        ))}
      </div>
      <div class="rail-foot">
        {naming ? <input class="rename" value={page.name} maxLength={24} aria-label="Page name" autofocus onInput={(e) => set(pages.map((p) => (p.id === page.id ? { ...p, name: (e.target as HTMLInputElement).value } : p)))} onBlur={() => setNaming(false)} onKeyDown={(e) => { if (e.key === 'Enter') setNaming(false); }} /> : <b>{i + 1} · {page.name}{page.hidden ? ' · hidden' : ''}</b>}
        <span class="cap"><span>{where}</span></span>
        <span class="mute">Press and hold a field to change it</span>
      </div>
      <div class="pair"><button class="btn" disabled={i === 0} onClick={() => move(-1)}>‹ Move left</button><button class="btn" disabled={i === pages.length - 1} onClick={() => move(1)}>Move right ›</button></div>
      <div class="quad">
        <button class="btn" onClick={() => setNaming(true)}>Rename</button>
        <button class="btn" disabled={!page.hidden && visible <= 1} onClick={() => set(pages.map((p) => (p.id === page.id ? { ...p, hidden: !p.hidden } : p)))}>{page.hidden ? 'Show' : 'Hide'}</button>
        <button class="btn" onClick={copy}>Copy</button>
        <button class="btn danger" disabled={pages.length <= 1} onClick={() => setConfirming(true)}>Delete</button>
      </div>
      {choosing ? <FieldChooser pageId={page.id} blockId={choosing} close={() => setChoosing(undefined)} retarget={setChoosing} /> : null}
      {confirming ? (
        <div class="sheet-back" onClick={() => setConfirming(false)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{page.name}”?</h2><p>The page and its layout are removed from this profile. Hide keeps it for later.</p>
          <button class="btn danger-fill" onClick={remove}>Delete it</button><button class="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </div></div>
      ) : null}
      {adding ? (
        <div class="sheet-back" onClick={() => setAdding(false)}><div class="sheet tall" onClick={(e) => e.stopPropagation()}>
          <div class="ch-head"><h2>Add a page after “{page.name}”</h2><button class="btn small" onClick={() => setAdding(false)}>Cancel</button></div>
          <div class="templates">
            {TEMPLATES.map((t) => { const blocks = t.make(); return <button class="card tap tpl" onClick={() => add(t.name, blocks)}><Thumb blocks={blocks} /><div class="strong">{t.name}</div><div class="mute">{t.hint}</div></button>; })}
            <button class="card tap tpl" onClick={() => add('New page', [{ id: newId(), kind: 'field', field: 'spd', look: 'number', size: 'L' }])}><div class="thumb" /><div class="strong">Blank</div><div class="mute">One field to start</div></button>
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
    'Swipe down, or tap the top bar, for the quick panel: brightness, battery saver, touch lock, colours, battery and sensors.',
    'Swipe up, or tap the three dots, for the ride controls: lap, pause, touch lock, rest the screen, and end ride.',
    'Press and hold any field to change what it shows, how it looks and how large it is. The ride carries on behind.',
    'Touch lock ignores every touch, for rain and sweat. Press and hold its bar to unlock.',
    'Lap marks a lap. Pause stops recording; End ride appears once you have paused. Ending a ride offers Save or Discard.',
    'At the very top and bottom edges the iPhone asks for a second swipe during a ride, so a stray swipe does not leave the app.',
    'When you stop at a junction the timer waits by itself and starts again when you move. This can be turned off in Settings.',
    'The screen stays awake while a ride is on. You can lock the phone or take a call: the ride carries on recording.',
  ]],
  ['Pages, blocks and looks', [
    'A page is made of blocks. A block is a data field, the map, or the chart of the ride so far.',
    'Pages are in Settings. Swipe through them, move one left or right, hide it, copy it or delete it. The strip at the top shows every page in riding order.',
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
