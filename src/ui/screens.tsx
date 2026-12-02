/** The screens around the ride: home, sensors, the list of pages and the page editor, past rides, and settings. */
import { useEffect, useState } from 'preact/hooks';
import { FAMILIES, FIELDS, LOOK_NAMES, clockText, field, type Look } from '../engine/fields';
import type { Live, RideRecord } from '../engine/recorder';
import { hub, isNative } from '../hub';
import { TEMPLATES, newId, type Block, type Page, type Size, type Theme, type Units } from '../settings';
import { deleteRide, listRides } from '../store/db';
import { Header, Logo, dateText, timeText } from './bits';
import { rowWeight, rowsOf } from './layout';
import { PageView } from './PageView';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

// ── Home ────────────────────────────────────────────────────────────────────

export type Go = (to: 'ride' | 'sensors' | 'pages' | 'history' | 'settings' | 'help') => void;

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
      {!hub.settings.welcomed ? (
        <button class="card tap" onClick={() => go('settings')}>
          <div class="cap"><span>Before your first ride</span><span>Open ›</span></div>
          <p>Set your FTP, maximum heart rate and units, so the zones and colours are your own.</p>
        </button>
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
          <div class="card"><div class="cap"><span>Pages</span></div><div class="mid">{hub.settings.pages.length}</div></div>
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
      <button class="btn go start" onClick={() => start(false)}>Start ride</button>
      <div class="nav">
        <button class="btn" onClick={() => go('pages')}>Pages</button>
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

/** A small picture of a page's layout: its rows and blocks, with the map in the brand blue. */
function Thumb({ blocks }: { blocks: Block[] }) {
  return (
    <div class="thumb" aria-hidden="true">
      {rowsOf(blocks).map((row) => <div style={{ flex: `${rowWeight(row)} 1 0` }}>{row.map((b) => <i class={b.kind === 'map' ? 'm' : b.kind === 'chart' ? 'c' : b.look && b.look !== 'number' ? 'g' : ''} style={{ flex: b.kind !== 'field' ? 6 : b.size === 'S' ? 2 : b.size === 'M' ? 3 : 6 }} />)}</div>)}
    </div>
  );
}

export function Pages({ back, edit }: { back: () => void; edit: (id: string) => void }) {
  useHub();
  const [adding, setAdding] = useState(false);
  const pages = hub.settings.pages;
  const set = (next: Page[]) => hub.update({ pages: next });
  const move = (i: number, by: number) => { const j = i + by; if (j < 0 || j >= pages.length) return; const next = [...pages]; [next[i], next[j]] = [next[j], next[i]]; set(next); };
  const add = (name: string, blocks: Block[]) => { const p: Page = { id: newId(), name, blocks }; set([...pages, p]); setAdding(false); edit(p.id); };
  return (
    <div class="screen scroll">
      <Header title="Your pages" onBack={back} />
      <p class="hint top">You swipe between these while riding, in this order. Make as many as you like.</p>
      {pages.map((p, i) => (
        <div class="card line page-line">
          <button class="page-open" onClick={() => edit(p.id)}>
            <Thumb blocks={p.blocks} />
            <div class="grow"><div class="strong">{p.name}</div><div class="mute">{p.blocks.some((b) => b.kind === 'map') ? 'Map · ' : ''}{p.blocks.some((b) => b.kind === 'chart') ? 'Ride chart · ' : ''}{p.blocks.filter((b) => b.kind === 'field').length} fields</div></div>
          </button>
          <button class="btn small" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button class="btn small" aria-label={`Move ${p.name} down`} disabled={i === pages.length - 1} onClick={() => move(i, 1)}>↓</button>
        </div>
      ))}
      {adding ? (
        <>
          <div class="cap pad"><span>Start from a layout</span></div>
          <div class="templates">
            {TEMPLATES.map((t) => { const blocks = t.make(); return <button class="card tap tpl" onClick={() => add(t.name, blocks)}><Thumb blocks={blocks} /><div class="strong">{t.name}</div><div class="mute">{t.hint}</div></button>; })}
            <button class="card tap tpl" onClick={() => add('New page', [{ id: newId(), kind: 'field', field: 'spd', look: 'number', size: 'L' }])}><div class="thumb" /><div class="strong">Blank</div><div class="mute">One field to start</div></button>
          </div>
        </>
      ) : <button class="btn go" onClick={() => setAdding(true)}>New page</button>}
    </div>
  );
}

const SIZES: Array<[Size, string]> = [['S', 'Small · a third'], ['M', 'Medium · half'], ['L', 'Wide'], ['XL', 'Hero · wide and tall']];
const MAP_SIZES: Array<[Size, string]> = [['L', 'A third of the page'], ['XL', 'Half the page'], ['FULL', 'As much as fits']];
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

export function EditPage({ id, back }: { id: string; back: () => void }) {
  useHub();
  const pages = hub.settings.pages;
  const page = pages.find((p) => p.id === id);
  if (!page) return <div class="screen"><Header title="Page" onBack={back} /></div>;
  const save = (next: Page) => hub.update({ pages: pages.map((p) => (p.id === id ? next : p)) });
  const setBlock = (bid: string, change: Partial<Block>) => save({ ...page, blocks: page.blocks.map((b) => (b.id === bid ? { ...b, ...change } : b)) });
  const move = (i: number, by: number) => { const j = i + by; if (j < 0 || j >= page.blocks.length) return; const next = [...page.blocks]; [next[i], next[j]] = [next[j], next[i]]; save({ ...page, blocks: next }); };
  const remove = (bid: string) => save({ ...page, blocks: page.blocks.filter((b) => b.id !== bid) });
  const add = (b: Block) => save({ ...page, blocks: [...page.blocks, b] });
  const removePage = () => { if (pages.length > 1) { hub.update({ pages: pages.filter((p) => p.id !== id) }); back(); } };
  const hasMap = page.blocks.some((b) => b.kind === 'map');
  return (
    <div class="screen scroll">
      <Header title="Edit page" onBack={back} />
      <label class="field"><span>Name</span><input value={page.name} maxLength={24} onInput={(e) => save({ ...page, name: (e.target as HTMLInputElement).value })} /></label>
      <div class="cap pad"><span>How it will look</span><span>Sample readings</span></div>
      <div class="preview"><div class="preview-in"><PageView page={page} live={sampleLive()} settings={hub.settings} recent={sampleRecent()} track={[]} still chart={sampleChart()} /></div></div>
      <div class="cap pad"><span>Blocks, top to bottom</span><span>{page.blocks.length}</span></div>
      {page.blocks.map((b, i) => {
        const f = field(b.field);
        return (
          <div class="card block">
            <div class="block-top">
              {b.kind !== 'field' ? <div class="strong grow">{b.kind === 'map' ? 'Map' : 'Ride chart'}</div> : (
                <select class="grow" aria-label="What this block shows" value={b.field} onChange={(e) => { const nf = field((e.target as HTMLSelectElement).value); setBlock(b.id, { field: nf.id, look: nf.looks.includes(b.look ?? 'number') ? b.look : 'number' }); }}>
                  {FAMILIES.map((fam) => <optgroup label={fam}>{FIELDS.filter((x) => x.family === fam).map((x) => <option value={x.id}>{x.label}</option>)}</optgroup>)}
                </select>
              )}
              <button class="btn small" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button class="btn small" aria-label="Move down" disabled={i === page.blocks.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button class="btn small" aria-label="Remove" disabled={page.blocks.length <= 1} onClick={() => remove(b.id)}>✕</button>
            </div>
            <div class="block-opts">
              {b.kind === 'field' ? (
                <label><span>Look</span>
                  <select value={f.looks.includes(b.look ?? 'number') ? b.look : 'number'} onChange={(e) => setBlock(b.id, { look: (e.target as HTMLSelectElement).value as Look })}>
                    {f.looks.map((k) => <option value={k}>{LOOK_NAMES[k]}</option>)}
                  </select>
                </label>
              ) : null}
              <label><span>Size</span>
                <select value={b.size} onChange={(e) => setBlock(b.id, { size: (e.target as HTMLSelectElement).value as Size })}>
                  {(b.kind !== 'field' ? MAP_SIZES : SIZES).map(([v, name]) => <option value={v}>{name}</option>)}
                </select>
              </label>
            </div>
          </div>
        );
      })}
      <div class="pair">
        <button class="btn go" onClick={() => add({ id: newId(), kind: 'field', field: 'spd', look: 'number', size: 'M' })}>Add a field</button>
        <button class="btn" disabled={hasMap} onClick={() => add({ id: newId(), kind: 'map', size: 'XL' })}>Add the map</button>
      </div>
      <button class="btn" disabled={page.blocks.some((b) => b.kind === 'chart')} onClick={() => add({ id: newId(), kind: 'chart', size: 'XL' })}>Add the ride chart</button>
      <button class="btn quiet danger" disabled={pages.length <= 1} onClick={removePage}>Delete this page</button>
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

export function SettingsScreen({ back }: { back: () => void }) {
  useHub();
  const s = hub.settings;
  useEffect(() => { if (!s.welcomed) hub.update({ welcomed: true }); }, []);
  const num = (label: string, value: number, unit: string, set: (v: number) => void, min: number, max: number, help?: string) => (
    <label class="field"><span>{label}</span>
      <div class="with-unit"><input type="number" inputMode="decimal" value={value} min={min} max={max} onChange={(e) => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v) && v >= min && v <= max) set(v); }} /><i>{unit}</i></div>
      {help ? <small>{help}</small> : null}
    </label>
  );
  const lb = s.units === 'imperial';
  return (
    <div class="screen scroll">
      <Header title="Settings" onBack={back} />
      <div class="cap pad"><span>You</span></div>
      {num('FTP', s.ftp, 'W', (v) => hub.update({ ftp: Math.round(v) }), 50, 600, 'Sets your power zones and their colours.')}
      {num('Maximum heart rate', s.maxHr, 'bpm', (v) => hub.update({ maxHr: Math.round(v) }), 100, 230, 'Sets your heart-rate zones.')}
      {num('Weight', Math.round((lb ? s.weightKg * 2.20462 : s.weightKg) * 10) / 10, lb ? 'lb' : 'kg', (v) => hub.update({ weightKg: lb ? v / 2.20462 : v }), 30, 500, 'For watts per kilo.')}
      <div class="cap pad"><span>Units</span></div>
      <div class="choice">{(['imperial', 'metric'] as Units[]).map((u) => <button class={s.units === u ? 'on' : ''} onClick={() => hub.update({ units: u })}>{u === 'imperial' ? 'Miles and feet' : 'Kilometres and metres'}</button>)}</div>
      <div class="cap pad"><span>Colours</span></div>
      <div class="choice three">{THEMES.map(([t, name, hint]) => <button class={s.theme === t ? 'on' : ''} onClick={() => hub.update({ theme: t })}><b>{name}</b><small>{hint}</small></button>)}</div>
      <div class="cap pad"><span>Riding</span></div>
      <div class="choice">{[true, false].map((v) => <button class={s.autoPause === v ? 'on' : ''} onClick={() => hub.update({ autoPause: v })}>{v ? 'Stop the timer when I stop' : 'Timer runs until I pause'}</button>)}</div>
      {num('Wheel circumference', s.wheelMm, 'mm', (v) => hub.update({ wheelMm: Math.round(v) }), 1000, 2600, 'Only used with a wheel speed sensor. A 700 × 25c road tyre is about 2105 mm.')}
      <p class="hint">Antogo Ride · test build · {__BUILD__.slice(0, 10)}</p>
    </div>
  );
}

// ── Help ────────────────────────────────────────────────────────────────────

const HELP: Array<[string, string[]]> = [
  ['Before your first ride', [
    'Open Settings and enter your FTP and maximum heart rate. They set your zones, and the zones set the colours you see while riding.',
    'Open Sensors, wake your sensors (turn the cranks, put the strap on) and press Search. Add each one once; after that they connect by themselves.',
    'A ride works with no sensors at all: the phone gives speed, distance, climbing and the map.',
  ]],
  ['During a ride', [
    'Swipe sideways to change page. The dots beneath show where you are.',
    'Lap marks a lap. Pause stops recording; End ride appears once you have paused.',
    'When you stop at a junction the timer waits by itself and starts again when you move. This can be turned off in Settings.',
    'The screen stays awake while a ride is on. You can lock the phone or take a call: the ride carries on recording.',
  ]],
  ['Pages, blocks and looks', [
    'A page is made of blocks. A block is a data field, the map, or the chart of the ride so far.',
    'In Pages, open a page to change it. Each field can show any of the measures in the list, at four sizes.',
    'Each field also has a look: a plain number, a colour fill, a ring, a dial, a sliding tape, a zone bar, bars for the last five minutes, a trend line, or a bar against your average. A field offers only the looks that suit it.',
    'New page starts from a ready-made layout. Every part of it can then be changed.',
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
