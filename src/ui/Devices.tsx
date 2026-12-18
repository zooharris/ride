/**
 * Devices (brief of 14 Dec, 10:50 pm): one screen with the tabs Sensors, Lights and Camera, on a ride and off it, and
 * the screens it opens:
 *  - Add a device: a search that lists only kinds the app can use; anything else is behind "Cannot see your device?".
 *  - Light sets: the rider's own choice of mode for each light, sent to all of them with one tap.
 *  - A unit's own page: its name, where it is mounted, its battery, its log, and Forget.
 */
import { useEffect, useState } from 'preact/hooks';
import { DI2_DEFAULT, DI2_JOBS, type Di2Job, type Press } from '../sources/di2';
import { PRACTICE_LIGHT_NAMES, WATCH_ID, hub, isNative, type SensorState } from '../hub';
import { suggestMode, type KnownSensor, type LightSet } from '../settings';
import { LIGHT_BASICS, offLast, type LightMode } from '../sources/radar';
import { extraRows, inLightSets, modeColumns } from '../sources/lightControl';
import { Header } from './bits';
import { TapButton } from './RideMenus';
import { Btn, Cap, Go, RecDot, Row, Switch, Tabs } from './Panel';
import { ADVERT_WORDS, DEVICE_TAB_NAMES, GIVES_WORDS, UNNAMED, bestName, cameraRows, cardLine, chooserGroups, cameraWord, choiceWord, deviceTabs, givesShown, radarWord, stateOf, tabShown, type DeviceTab } from './devicesLogic';
import type { Measure } from '../engine/sources';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
const SET_ICON: Record<LightSet['icon'], string> = { day: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2', night: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', off: 'M12 3v9M6.5 7a8 8 0 1 0 11 0', own: 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.6l1.1-6L3.4 9.4l6-.8z' };
const Ico = ({ d, colour, size = 24 }: { d: string; colour?: string; size?: number }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colour ?? 'currentColor'} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ flexShrink: 0 }}><path d={d} /></svg>;
function Battery({ pct }: { pct: number }) {
  return <span class="batt"><svg aria-hidden="true" width="24" height="12" viewBox="0 0 24 12"><rect x=".75" y=".75" width="19.5" height="10.5" rx="3" fill="none" stroke="var(--mute)" stroke-width="1.5" /><rect x="2.5" y="2.5" width={(16 * pct) / 100} height="7" rx="1.5" fill={pct > 30 ? 'var(--good)' : pct > 15 ? 'var(--go)' : 'var(--bad)'} /><rect x="21.5" y="3.5" width="2" height="5" rx="1" fill="var(--mute)" /></svg>{pct}%</span>;
}
/** What a device was found to give when last connected, for the list of devices to forget (no word made up for none). */
const what = (s: SensorState) => [...givesShown(s.kinds).map((k) => GIVES_WORDS[k]), ...(s.kinds.includes('light') ? ['Light'] : []), ...(s.place ? [`marked ${s.place === 'front' ? 'Front' : 'Rear'}`] : [])];
/** What a device measures or films (Sensors) and whether it shines (Lights), by what it does (14 Dec, 6.1): a radar
 *  with a light is in both, as a radar and as a light; a camera with a light likewise. */
const SENSING = ['power', 'hr', 'cadence', 'speed', 'radar', 'di2', 'camera'];
const sensesSomething = (d: SensorState) => d.kinds.some((k) => SENSING.includes(k)) || (!hub.lights.has(d.id) && !d.kinds.includes('light'));
const shines = (d: SensorState) => hub.lights.has(d.id) || d.kinds.includes('light');
const reading = (s: SensorState) => (!s.connected ? '' : s.found.includes('radar') ? '' : s.power != null ? `${Math.round(s.power)}` : s.hr != null ? `${s.hr}` : s.cad != null ? `${Math.round(s.cad)}` : '');
/** A light's modes: its own list once read (kept from last time while it sleeps), else the two every light has. */
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return offLast(l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS); };
/** Every light known: connected now, or remembered with its modes, or a light set on the unit itself. */
const lightsAll = (): KnownSensor[] => [
  ...hub.settings.sensors.filter((k) => hub.lights.has(k.id) || (k.modes?.length ?? 0) > 0 || k.lightKind === 'unit'),
  // A practice ride's pretend lights, so the light sets can be tried and edited.
  ...[...hub.lights.keys()].filter((id) => id.startsWith('practice-')).map((id) => ({ id, name: PRACTICE_LIGHT_NAMES[id] ?? 'Pretend light' }) as KnownSensor),
];
/** The lights in light sets (brief of 17 Dec): only those whose mode Cockpit can set. */
const lightsKnown = (): KnownSensor[] => lightsAll().filter((k) => inLightSets(hub.lightCard(k.id)));

function BluetoothNotes() {
  const bt = hub.bluetooth;
  return (
    <>
      {!isNative && !hub.practice ? <div class="note">Devices connect in the iPhone app. In a browser, use a simulated ride to see the screens working.</div> : null}
      {isNative && bt === 'off' ? <div class="note warn">Bluetooth is turned off. Turn it on in the iPhone's Control Center.</div> : null}
      {isNative && bt === 'denied' ? <div class="note warn">Antogo Cockpit is not allowed to use Bluetooth. Allow it in Settings › Privacy &amp; Security › Bluetooth.</div> : null}
    </>
  );
}

/** One physical device (brief of 14 Dec, 6.1): its name, where it is mounted, its battery, its log, and forgetting it.
 *  Reached from Sensors or Lights, whichever lists it. Nothing on it belongs to one maker or one product. */
function Device({ id, back }: { id: string; back: () => void }) {
  const s = hub.sensors().find((x) => x.id === id), k = hub.settings.sensors.find((x) => x.id === id);
  if (!s || !k) return <div class="screen"><Header title="Device" onBack={back} /></div>;
  const set = (patch: Partial<KnownSensor>) => hub.update({ sensors: hub.settings.sensors.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const logged = hub.logging === id;
  return (
    <div class="screen scroll still dev-page">
      <Header title={s.title} onBack={back} />
      <div class="cap pad"><span>Name</span></div>
      <input class="field" value={k.label ?? ''} placeholder={k.name || 'Device'} onInput={(e) => set({ label: (e.target as HTMLInputElement).value.slice(0, 28) || undefined })} />
      <div class="hint">It calls itself "{k.name || 'unnamed'}". Give it a name of your own if you like.</div>
      <div class="cap pad"><span>Where it is mounted</span></div>
      <div class="seg">{([['', 'Not marked'], ['front', 'Front'], ['rear', 'Rear']] as const).map(([v, name]) => <button class={(k.place ?? '') === v ? 'on' : ''} onClick={() => set({ place: v || undefined })}>{name}</button>)}</div>
      <div class="hint">The app does not guess where a device is. Mark it only if it helps you tell two apart.</div>
      {s.battery != null ? <><div class="cap pad"><span>Battery</span></div><div class="dev-batt"><Battery pct={s.battery} /></div></> : null}
      <div class="cap pad"><span>If something is wrong</span></div>
      {hub.offFoundByTrial(id) ? <button class="btn" onClick={() => hub.offDoesNotWork(id)}>Off does not turn this light off</button> : null}
      {logged ? (
        <div class="card warn">
          <div class="cap"><span>Device log · recording</span><span>{hub.log.length} lines</span></div>
          <p>Everything this device announces and sends is being written down. Use it for a minute or two, then share the log.</p>
          <div class="pair"><button class="btn go" disabled={!isNative} onClick={() => void hub.shareLog()}>Share the log</button><button class="btn" onClick={() => void hub.inspect(undefined)}>Stop</button></div>
        </div>
      ) : <button class="btn" onClick={() => void hub.inspect(id)}>Record a device log</button>}
      <button class="btn danger" onClick={() => { void hub.forgetSensor(id); back(); }}>Forget this device</button>
    </div>
  );
}

/** How long a device has to connect after Add or Connect before the screen says it could not. */
const CONNECT_WAIT_MS = 20000;
/**
 * Add a device (board 190): what is near now. A device used before says Connect, a new one Add. Once the device chosen
 * connects, the screen goes back to the list by itself (Todd, 5 Dec); if it does not, it says so and stays.
 * "Forget a device" at the foot is the only place absent devices are listed.
 */
function AddDevice({ back, forget }: { back: () => void; forget?: () => void }) {
  useHub();
  const [everything, setEverything] = useState(false);
  const [joining, setJoining] = useState<{ id: string; at: number } | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  useEffect(() => { void hub.scan(true, everything); return () => { void hub.scan(false); }; }, [everything]);
  useEffect(() => {
    if (!joining) return;
    if (hub.isLinked(joining.id)) { setJoining(undefined); back(); return; }
    const t = window.setTimeout(() => { if (!hub.isLinked(joining.id)) { setFailed(joining.id); setJoining(undefined); } }, Math.max(0, joining.at + CONNECT_WAIT_MS - Date.now()));
    return () => window.clearTimeout(t);
  });
  const known = hub.settings.sensors;
  const near = hub.found.filter((f) => !hub.isLinked(f.id));
  const usable = (f: (typeof near)[number]) => everything || f.kinds.some((k) => ['power', 'hr', 'cadence', 'speed', 'radar', 'di2', 'light', 'garmin'].includes(k));
  const join = (f: (typeof near)[number]) => { setFailed(undefined); setJoining({ id: f.id, at: Date.now() }); void hub.useSensor(f); };
  const row = (f: (typeof near)[number]) => {
    // A unit used before goes by its whole name, remembered from when it was connected, where it announces one cut short.
    const k = known.find((x) => x.id === f.id), before = !!k, title = k?.label || bestName(f.name, k?.name) || UNNAMED;
    // What it announces it offers (15 Dec): only what its announcement shows; a standard speed-and-cadence service may
    // carry either, so it says so. Nothing else is guessed until it connects.
    const offers = Object.keys(ADVERT_WORDS).filter((x) => f.kinds.includes(x)).map((x) => ADVERT_WORDS[x]).join(', ');
    return (
      <div class="ad-row">
        <div class="grow"><b>{title}</b><small>{failed === f.id ? 'Could not connect. Wake it and try again.' : [offers, before ? 'used before' : 'new'].filter(Boolean).join(' · ')}</small></div>
        {joining?.id === f.id ? <span class="ad-wait">Connecting…</span>
          : <button class={`ad-btn${before ? ' again' : ''}`} onClick={() => join(f)}>{before ? 'Connect' : 'Add'}</button>}
      </div>
    );
  };
  const list = near.filter(usable);
  return (
    <div class="screen still">
      <Header title="Add a device" onBack={back} />
      <BluetoothNotes />
      <div class="ad-looking"><i />Looking… switch the device on</div>
      {/* The list scrolls when there are more units than fit; the title and the links below stay put. */}
      <div class="ad-scroll">{list.length ? <div class="ad-list">{list.map(row)}</div> : null}</div>
      <button class="link big" onClick={() => setEverything(!everything)}>{everything ? 'Show only devices Cockpit can use' : 'Cannot see your device?'}</button>
      {forget ? <button class="link big" onClick={forget}>Forget a device ›</button> : null}
    </div>
  );
}

/** Forget a device: the only place devices not connected now are listed. A list, so it may scroll. */
function ForgetList({ back }: { back: () => void }) {
  useHub();
  const [asking, setAsking] = useState<SensorState | undefined>();
  const all = hub.sensors().filter((d) => !d.id.startsWith('practice-'));
  return (
    <div class="screen scroll still">
      <Header title="Forget a device" onBack={back} />
      <p class="mute">Every device you have added. Forget one you no longer use; it can be added again at any time.</p>
      {all.map((d) => (
        <div class="ad-row">
          <div class="grow"><b>{d.title}</b><small>{[...what(d), d.connected ? 'connected now' : 'not here'].join(' · ')}</small></div>
          <button class="ad-btn forget" onClick={() => setAsking(d)}>Forget</button>
        </div>
      ))}
      {all.length ? null : <p class="mute">No devices have been added.</p>}
      {asking ? (
        <div class="sheet-back" onClick={() => setAsking(undefined)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Forget {asking.title}?</h2><p>It is taken off this phone's list. Add it again any time it is switched on and near.</p>
          <button class="btn danger-fill" onClick={() => { void hub.forgetSensor(asking.id); setAsking(undefined); }}>Forget it</button><button class="btn" onClick={() => setAsking(undefined)}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

/** The rider's sets: for each, the mode chosen for each light. */
export function LightSets({ back }: { back: () => void }) {
  const sets = hub.settings.lightSets, lights = lightsKnown();
  // Lights Cockpit cannot set are not in sets; the screen says which, so none seems lost.
  const left = lightsAll().filter((k) => !lights.some((x) => x.id === k.id) && (hub.isLinked(k.id) || hub.lights.has(k.id)));
  const [pick, setPick] = useState<{ set: string; light: string } | undefined>();
  const save = (next: LightSet[]) => hub.update({ lightSets: next });
  const titleOf = (k: KnownSensor) => k.label || k.name || 'Light';
  const chosen = (s: LightSet, k: KnownSensor): { text: string; suggested: boolean } => {
    const modes = modesOf(k.id), own = s.modes[k.id], m = own ?? suggestMode(s.icon, modes);
    return { text: modes.find((x) => x.mode === m)?.name ?? 'Leave as it is', suggested: own == null && m != null };
  };
  if (pick) {
    const s = sets.find((x) => x.id === pick.set)!, k = lights.find((x) => x.id === pick.light)!;
    const now = s.modes[k.id] ?? suggestMode(s.icon, modesOf(k.id));
    const choose = (mode: number | undefined) => { const modes = { ...s.modes }; if (mode == null) delete modes[k.id]; else modes[k.id] = mode; save(sets.map((x) => (x.id === s.id ? { ...x, modes } : x))); setPick(undefined); };
    return (
      <div class="screen scroll ls-pick">
        <Header title={`${s.name}: ${titleOf(k)}`} onBack={() => setPick(undefined)} />
        <div class="mute">These are this light's own modes.</div>
        <div class="choice col">{modesOf(k.id).map((m) => <button class={now === m.mode ? 'on' : ''} onClick={() => choose(m.mode)}><b>{m.name}</b></button>)}</div>
      </div>
    );
  }
  return (
    <div class="screen scroll still ls-screen">
      <Header title="Light sets" onBack={back} />
      <div class="mute">Your choice of mode for each light. Tap a mode to change it.</div>
      {left.length ? <div class="ls-left">{leftLine(left.map(titleOf))}</div> : null}
      {sets.map((s) => (
        <div class="card">
          <div class="set-head"><Ico d={SET_ICON[s.icon]} colour="var(--go)" /><input class="set-name" value={s.name} aria-label="Name of this set" onInput={(e) => save(sets.map((x) => (x.id === s.id ? { ...x, name: (e.target as HTMLInputElement).value.slice(0, 16) } : x)))} />{s.icon === 'own' ? <button class="link danger" onClick={() => save(sets.filter((x) => x.id !== s.id))}>Remove</button> : null}</div>
          {lights.length ? lights.map((k) => { const c = chosen(s, k); return (
            <button class="set-row" onClick={() => setPick({ set: s.id, light: k.id })}>
              <span>{titleOf(k)}</span><span class="set-mode">{c.text}{c.suggested ? <small>suggested</small> : null}</span>
            </button>
          ); }) : <div class="mute">{left.length ? 'No light connected can be set by Cockpit.' : 'Add a light and it appears here.'}</div>}
        </div>
      ))}
      <button class="btn dashed" onClick={() => save([...sets, { id: `set${Date.now().toString(36)}`, name: 'My set', icon: 'own', modes: {} }])}>+ Add a set of your own</button>
    </div>
  );
}

/** The line on Light sets naming the lights left out. */
export const leftLine = (names: string[]): string => `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} are` : `${names[0]} is`} not in light sets: Cockpit cannot set ${names.length > 1 ? 'their' : 'its'} mode.`;

/** A light's card, the same everywhere (sheet AC; one card for every light, brief of 17 Dec and sheet AG), built from
 *  what the light reports. The header: its own name, its battery when it reports one, and the arrow to its own page.
 *  Then, where Cockpit can set its mode, every mode as a button (three to a row, four two by two, Off last), the mode in
 *  use yellow; where Cockpit can only read it, MODE IN USE and the mode in words; where it can do neither, only the line
 *  to change the mode on the light itself. Extras the light has are switches under EXTRAS in any state; a Garmin unit's
 *  brake light keeps its own row. */
export function LightCard({ s, open }: { s: SensorState; open?: () => void }) {
  const light = hub.lights.get(s.id), brake = hub.brakes.get(s.id);
  const trouble = hub.lightTrouble.has(s.id), card = hub.lightCard(s.id);
  const modes = modesOf(s.id), now = light?.mode != null ? modes.find((m) => m.mode === light.mode) : undefined;
  const right = <>{s.battery != null ? `battery ${s.battery}%` : ''}{open ? <i aria-hidden="true">›</i> : null}</>;
  const extras = extraRows(light?.extras ?? []);
  return (
    <div class="tz-card light">
      {open ? <button class="tz-name" onClick={open} aria-label={`${s.title}: details`}><b>{s.title}</b><span>{right}</span></button>
        : <div class="tz-name"><b>{s.title}</b><span>{right}</span></div>}
      {trouble ? <div class="tz-sub">Can't be controlled right now</div>
        : card === 'set' ? (light ? <ModeButtons id={s.id} light={light} modes={modes} /> : null)
        : <>{card === 'read' && now ? <><Cap text="Mode in use" /><div class="tz-now">{now.name}</div></> : null}<div class="tz-note">{ON_THE_LIGHT}</div></>}
      {extras.length && !trouble ? <><Cap text="Extras" />{extras.map((row) => <Row n={row.length}>{row.map((x) => <Switch name={x.name} on={!!x.on} flip={() => hub.setExtra(s.id, x.key, !x.on)} />)}</Row>)}</> : null}
      {brake && !trouble ? <><Cap text="Brake light" /><Row n={3}>{BRAKES.map(([v, name]) => <Btn on={brake === v} onTap={() => hub.setBrake(s.id, v)}>{name}</Btn>)}</Row></> : null}
    </div>
  );
}
/** A light's mode buttons, the mode in use yellow, Off last. A light whose Off is found by trial (18 Dec) keeps its modes
 *  on their grid and has Off on a row of its own beneath: once found, an ordinary Off; before, a tap looks for it, and
 *  the button says "Trying Off" with a turning ring meanwhile. A value the light reports that is none of these leaves
 *  no button yellow. */
function ModeButtons({ id, light, modes }: { id: string; light: NonNullable<ReturnType<typeof hub.lights.get>>; modes: LightMode[] }) {
  const off = hub.offOf(id);
  const btn = (m: LightMode) => <Btn on={light.mode === m.mode} onTap={() => hub.setLight(id, m.mode)}>{m.name}</Btn>;
  if (!off.button) return <Row n={modes.length} cols={modeColumns(modes.length)}>{modes.map(btn)}</Row>;
  const own = modes.filter((m) => !/^off$/i.test(m.name)), found = modes.find((m) => /^off$/i.test(m.name));
  return (
    <>
      <Row n={own.length} cols={modeColumns(own.length)}>{own.map(btn)}</Row>
      <Row n={1}>{off.button === 'found' && found ? btn(found)
        : off.trying ? <Btn onTap={() => undefined} label="Trying Off"><i class="tz-spin" aria-hidden="true" />Trying Off</Btn>
        : <Btn onTap={() => hub.findOff(id)}>Off</Btn>}</Row>
    </>
  );
}
/** The one line a light Cockpit cannot set carries (sheet AG). */
export const ON_THE_LIGHT = 'Change its mode on the light itself.';
const BRAKES: Array<['solid' | 'flashing' | 'off', string]> = [['solid', 'Solid'], ['flashing', 'Flashing'], ['off', 'Off']];

/** A sensor's card (sheet AC; Todd, 15 Dec): the device's own name; beneath it, what it has been found to give since it
 *  connected and its battery; its live reading at the right when it has one, else nothing there. A radar reads "Clear"
 *  or the cars behind; a camera "Ready" or "Recording". "In use" and "standing by" are said only of a measure that two or
 *  more connected devices give now. The Apple Watch, real or pretend, is one more device with no rule of its own. */
function SensorCard({ s: d, open }: { s: SensorState; open: () => void }) {
  const radar = d.found.includes('radar'), camera = d.found.includes('camera') ? hub.cameras.get(d.id)?.camera : undefined;
  const r = reading(d), unit = d.power != null ? 'W' : d.hr != null ? 'bpm' : d.cad != null ? 'rpm' : '';
  const value = !d.connected ? null : radar ? <span class="tz-read word">{radarWord(hub.vehicles.length)}</span>
    : camera ? <span class="tz-read word">{camera.recording ? <RecDot /> : null}{cameraWord(camera.recording)}</span>
    : r ? <span class="tz-read">{r}<small>{unit}</small></span> : null;
  const line = cardLine({ found: d.found, battery: d.battery, place: d.place, state: (m) => SOURCE_MEASURES.includes(m as Measure) ? stateOf(m, d.id, hub.giversOf(m as Measure), hub.sourceNow(m as Measure)) : undefined });
  return (
    <button class="tz-card sensor" onClick={open} aria-label={`${d.title}: details`}>
      <span class="grow"><b>{d.title}</b>{line ? <small>{line}</small> : null}</span>
      {value}
    </button>
  );
}
/** A device connected on this ride that has dropped out (carried over from the old in-ride devices screen). */
function LostCard({ s }: { s: SensorState }) {
  return (
    <div class="tz-card lost">
      <span class="grow"><b>{s.title}</b><small>Not connected</small></span>
      <TapButton cls="tz-b tz-small" onTap={() => void hub.useSensor({ id: s.id, name: s.name, kinds: s.kinds })}>Reconnect</TapButton>
    </div>
  );
}
/** A radar that kept dropping: what to do, in the words that fixed it on 5 Dec. */
function PairAgain({ d }: { d: SensorState }) {
  return (
    <div class="sn-pair" role="alert">
      <b>{d.title} needs pairing again</b>
      <span>It no longer knows this phone. In the iPhone's Settings, open Bluetooth, tap the ⓘ beside it and choose Forget This Device. Then remove it here, hold its power button until it enters pairing mode, and add it again.</span>
      <button class="ad-btn forget" onClick={() => void hub.forgetSensor(d.id)}>Remove it</button>
    </div>
  );
}

/** Whether a camera is connected now or has been added before: the Devices screen's Camera tab. */
const cameraKnown = () => !!hub.camera() || hub.settings.sensors.some((k) => (k.kinds ?? []).includes('camera'));

/**
 * Devices (brief of 14 Dec, 10:50 pm, part 3; sheet AC): one screen with the tabs Sensors, Lights and Camera, the same
 * tabs as the swipe-down menu. The title and tabs stay put; the panel beneath scrolls when it must. Reached from the
 * ride menu's Sensors (Sensors), "Each light" (Lights), "All camera settings" (Camera), and outside a ride from the main
 * Menu's Sensors and Lights. Adding, forgetting, light sets, a unit's own page and Di2 buttons open from here.
 */
export function Devices({ back, tab: first = 'sensors' }: { back: () => void; tab?: DeviceTab }) {
  useHub();
  const [want, setWant] = useState<DeviceTab>(first);
  const [at, setAt] = useState<{ on: 'list' | 'add' | 'sets' | 'forget' | 'di2' } | { on: 'device'; id: string }>({ on: 'list' });
  const list = () => setAt({ on: 'list' });
  if (at.on === 'add') return <AddDevice back={list} forget={() => setAt({ on: 'forget' })} />;
  if (at.on === 'forget') return <ForgetList back={() => setAt({ on: 'add' })} />;
  if (at.on === 'sets') return <LightSets back={list} />;
  if (at.on === 'di2') return <Di2Screen back={list} />;
  if (at.on === 'device') return <Device id={at.id} back={list} />;
  const tabs = deviceTabs({ camera: cameraKnown() });
  const tab = tabShown(tabs, want, 'sensors');
  const openDevice = (d: SensorState) => { if (!d.id.startsWith('practice-') && d.id !== WATCH_ID) setAt({ on: 'device', id: d.id }); };
  const cam = hub.camera()?.camera;
  return (
    <div class={`rm-page tz devs tab-${tab}`}>
      <div class="rm-head"><button class="rm-back-btn" aria-label="Back" onClick={back}><svg width="34" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round" /></svg></button><b>Devices</b></div>
      <Tabs tabs={tabs} names={DEVICE_TAB_NAMES} on={tab} pick={setWant} scroll mark={{ camera: cam?.recording ? <RecDot /> : null }}>
        {tab === 'lights' ? <LightsPanel open={openDevice} add={() => setAt({ on: 'add' })} sets={() => setAt({ on: 'sets' })} />
          : tab === 'camera' ? <CameraPanel />
          : <SensorsPanel open={openDevice} di2={() => setAt({ on: 'di2' })} add={() => setAt({ on: 'add' })} />}
      </Tabs>
    </div>
  );
}

/** Sensors: everything that measures and is connected now (a radar as a radar, a camera as a camera), a radar that needs
 *  pairing again, the choice where two send the same measure, devices that dropped out on this ride, those used before
 *  that are near, then Add a device. */
function SensorsPanel({ open, di2, add }: { open: (d: SensorState) => void; di2: () => void; add: () => void }) {
  const all = hub.sensors(), now = sensorsNow();
  const lost = all.filter((d) => !d.connected && sensesSomething(d) && hub.seenThisRide(d.id));
  const pairing = all.filter((d) => hub.needsPairing.has(d.id));
  // A chooser only for a measure that more than one device connected now gives (14 Dec, 11:40 pm).
  const groups = chooserGroups(SOURCE_MEASURES, (m) => hub.giversOf(m), (id) => hub.connectedNow(id));
  return (
    <>
      <BluetoothNotes />
      {pairing.map((d) => <PairAgain d={d} />)}
      {groups.length ? <SourceChoice groups={groups} all={all} /> : null}
      {now.map((d) => <SensorCard s={d} open={() => (d.kinds.includes('di2') ? di2() : open(d))} />)}
      {lost.map((d) => <LostCard s={d} />)}
      {now.length || lost.length ? null : <p class="tz-sub">{all.some((d) => d.connected && shines(d)) ? 'No sensors are connected now. Lights are on the Lights tab.' : 'Nothing is connected now. Switch your sensors on, or add one.'}</p>}
      <Nearby role="sensor" />
      <Go name="Add a device" onTap={add} />
    </>
  );
}

/** The cards on the Sensors tab, and the Menu's count of them: every device connected now that measures, films or is not
 *  a light (one that has not yet said what it gives is listed under its name), and the Apple Watch while it is connected
 *  (15 Dec: one more device). */
export function sensorsNow(): SensorState[] {
  const w = hub.watchSensor();
  return [...hub.sensors().filter((d) => d.connected && sensesSomething(d)), ...(w ? [w] : [])];
}

/** Lights: one card for each light connected (a radar with a light among them), lights that dropped out on this ride,
 *  lights used before that are near, then Edit light sets. */
function LightsPanel({ open, add, sets }: { open: (d: SensorState) => void; add: () => void; sets: () => void }) {
  const all = hub.sensors();
  const mine = all.filter((d) => d.connected && shines(d));
  const lost = all.filter((d) => !d.connected && shines(d) && hub.seenThisRide(d.id));
  return (
    <>
      <BluetoothNotes />
      {all.filter((d) => hub.needsPairing.has(d.id) && shines(d) && !sensesSomething(d)).map((d) => <PairAgain d={d} />)}
      {mine.map((d) => <LightCard s={d} open={d.id.startsWith('practice-') ? undefined : () => open(d)} />)}
      {lost.map((d) => <LostCard s={d} />)}
      {mine.length || lost.length ? null : <p class="tz-sub">No lights are connected now. Switch a light on, or add one.</p>}
      <Nearby role="light" />
      {mine.length || lightsKnown().length ? <Go name="Edit light sets" onTap={sets} /> : <Go name="Add a device" onTap={add} />}
    </>
  );
}

/** Camera: only what the connected camera has, each showing what the camera reports. Record clip (Stop clip, red, while a
 *  clip is kept) and Photo; the recording mode; video quality; then the switches, two to a row. */
function CameraPanel() {
  const c = hub.camera()?.camera;
  if (!c) return <p class="tz-sub">The camera is not connected. Switch it on and it connects by itself.</p>;
  const clip = !!c.state.clip;
  const buttons = [
    c.offers('clip') ? <Btn stop={clip} onTap={() => hub.cameraClip()}>{clip ? 'Stop clip' : 'Record clip'}</Btn> : null,
    c.offers('photo') ? <Btn onTap={() => hub.cameraPhoto()}>{c.state.photo ? 'Taking photo' : 'Photo'}</Btn> : null,
  ].filter(Boolean);
  let first = true;
  return (
    <>
      {buttons.length ? <Row n={buttons.length}>{buttons}</Row> : null}
      {cameraRows(c.shown()).map((r) => {
        if (r.kind === 'caption') { const right = first && c.recording ? <><RecDot />Recording</> : undefined; first = false; return <Cap text={r.text} right={right} />; }
        if (r.kind === 'choice') { const st = r.setting, now = c.state.values[st.key]; return <Row n={st.choices.length}>{st.choices.map((ch) => <Btn on={now === ch.value} onTap={() => hub.cameraSet(st.key, ch.value)}>{choiceWord(ch)}</Btn>)}</Row>; }
        return <Row n={r.settings.length}>{r.settings.map((st) => { const on = !!c.isOn(st.key); return <Switch name={st.short ?? st.name} on={on} flip={() => hub.cameraSet(st.key, on ? st.off! : st.on!)} />; })}</Row>;
      })}
    </>
  );
}

/** "Nearby, used before" (14 Dec, 6.3): devices added before, in reach now and not connected; one tap connects. Only
 *  those that do this list's job. Cockpit looks for them while the list is open. */
function Nearby({ role }: { role: 'sensor' | 'light' }) {
  useEffect(() => { hub.lookNearby(true); return () => hub.lookNearby(false); }, []);
  const [asked, setAsked] = useState<Record<string, true>>({});
  const list = hub.nearbyUsed().filter((f) => {
    const k = hub.settings.sensors.find((x) => x.id === f.id), kinds = f.kinds.length ? f.kinds : k?.kinds ?? [];
    const light = kinds.includes('light') || !!k?.lightKind || (k?.modes?.length ?? 0) > 0, senses = kinds.some((x) => SENSING.includes(x));
    return role === 'light' ? light : senses || !light;
  });
  if (!list.length) return null;
  return (
    <div class="nearby">
      <div class="cap pad"><span>Nearby, used before</span></div>
      {list.map((f) => {
        const k = hub.settings.sensors.find((x) => x.id === f.id), title = k?.label || bestName(f.name, k?.name) || 'Device';
        return (
          <div class="ad-row">
            <div class="grow"><b>{title}</b><small>{asked[f.id] ? 'Connecting…' : 'In reach · not connected'}</small></div>
            {asked[f.id] ? null : <button class="ad-btn again" onClick={() => { setAsked({ ...asked, [f.id]: true }); void hub.useSensor(f); }}>Connect</button>}
          </div>
        );
      })}
    </div>
  );
}

const SOURCE_MEASURES: Measure[] = ['hr', 'power', 'cadence', 'speed', 'radar'];
const SOURCE_TITLES: Record<Measure, string> = { hr: 'Heart rate', power: 'Power', cadence: 'Cadence', speed: 'Speed', radar: 'Radar' };
/** Board 267: where two devices connected now send the same measure, a tap chooses the one to use; the check marks it.
 *  The others stand by and take over if it is lost. Shown only when some measure is doubled (14 Dec, 11:40 pm). */
function SourceChoice({ groups, all }: { groups: Array<{ m: Measure; ids: string[] }>; all: SensorState[] }) {
  // Each row by the device's own name (the watch's too).
  const name = (id: string) => all.find((d) => d.id === id)?.title ?? hub.unitName(id);
  return (
    <div class="src-choice">
      <p class="mute">Where two devices send the same measure, tap the one to use. The other stands by and takes over if the first is lost.</p>
      {groups.map(({ m, ids }) => {
        const chosen = hub.chosenFor(m), inUse = hub.sourceNow(m);
        return (
          <div class="src-group">
            <div class="src-cap">{SOURCE_TITLES[m]}</div>
            {ids.map((id) => {
              // Only devices connected now are listed here (14 Dec, 11:40 pm).
              const on = id === chosen, state = inUse === id ? 'in use' : 'standing by';
              return (
                <button class={`src-row${on ? ' on' : ''}`} aria-pressed={on} onClick={() => hub.update({ sources: { ...hub.settings.sources, [m]: id } })}>
                  <span class="src-mark" aria-hidden="true">{on ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l6 6 10-12" /></svg> : null}</span>
                  <span class="src-name"><b>{name(id)}</b></span>
                  <span class={`src-state${inUse === id ? ' live' : ''}`}>{state}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Names a rider might give a button, to pick from (board 192). */
const DI2_NAMES = ['Left hood', 'Right hood', 'Left small shifter', 'Right small shifter', 'Left top', 'Right top', 'Not used'];
const PRESSES: Array<[Press, string]> = [['short', 'Press'], ['long', 'Hold'], ['double', 'Twice']];
const jobWord = (j: Di2Job) => DI2_JOBS.find(([k]) => k === j)?.[1] ?? 'Nothing';
const STEPS = (
  <ol class="steps">
    <li>In Shimano's E-Tube Project Cyclist app, connect to the bike, then Customize, then Switch function settings.</li>
    <li>Give each spare button you want to use a D-Fly channel (1 to 4) instead of a shifting job, and save it to the bike.</li>
    <li>Close E-Tube completely: while it is open it holds the bike, and Antogo Cockpit cannot hear the buttons.</li>
    <li>Press a shifter button to wake the bike, then add it: Menu, Sensors, then "Add a device".</li>
  </ol>
);

/**
 * Di2 buttons (boards 192 and 193): every button and its three jobs on one screen, under the name the rider knows it by;
 * the last press heard at the top. A press does the same job on every screen. Tap a job to change it; tap a name to name it.
 */
export function Di2Screen({ back }: { back: () => void }) {
  useHub();
  const [pick, setPick] = useState<{ key: string; title: string } | undefined>();
  const [naming, setNaming] = useState<number | undefined>();
  const s = hub.settings, jobs = { ...DI2_DEFAULT, ...(s.di2Jobs ?? {}) }, names = s.di2Names ?? {};
  const has = !!hub.di2Heard || hub.sensors().some((d) => d.kinds.includes('di2'));
  const heard = hub.di2Heard && Date.now() - hub.di2Heard.at < 10000 ? hub.di2Heard : undefined;
  const nameOf = (ch: number) => names[ch] ?? `Button ${ch}`;
  const word = (p: Press) => PRESSES.find(([k]) => k === p)?.[1].toLowerCase();
  if (pick) {
    return (
      <div class="screen still">
        <Header title={pick.title} onBack={() => setPick(undefined)} />
        <div class="d2-jobs">{DI2_JOBS.map(([k, w]) => <button class={`d2-job${jobs[pick.key] === k ? ' on' : ''}`} onClick={() => { hub.update({ di2Jobs: { ...(s.di2Jobs ?? {}), [pick.key]: k } }); setPick(undefined); }}>{w}</button>)}</div>
      </div>
    );
  }
  if (naming != null) {
    return (
      <div class="screen still">
        <Header title={`Name channel ${naming}`} onBack={() => setNaming(undefined)} />
        <div class="d2-jobs">{DI2_NAMES.map((n) => <button class={`d2-job${names[naming] === n ? ' on' : ''}`} onClick={() => { hub.update({ di2Names: { ...names, [naming]: n } }); setNaming(undefined); }}>{n}</button>)}</div>
      </div>
    );
  }
  if (!has) {
    return (
      <div class="screen scroll still">
        <Header title="Di2 buttons" onBack={back} />
        <p class="mute">Your Di2 shifter buttons can turn pages, pause, mark a lap, change your lights or steer your music. Shimano's 12-speed Di2, and 11-speed Di2 with the EW-WU111 wireless unit.</p>
        {STEPS}
      </div>
    );
  }
  return (
    <div class="screen still">
      <Header title="Di2 buttons" onBack={back} />
      <div class={`d2-heard${heard ? ' on' : ''}`}>{heard ? `Heard: ${nameOf(heard.ch)} · ${word(heard.press)}` : 'Press a button: it shows here when the phone hears it.'}</div>
      <div class="d2-heads"><span>Press</span><span>Hold</span><span>Twice</span></div>
      {[1, 2, 3, 4].map((ch) => (
        <div class="d2-card">
          <div class="d2-top"><button class="d2-name" onClick={() => setNaming(ch)}>{nameOf(ch)}</button><span>Channel {ch}</span></div>
          <div class="d2-row">{PRESSES.map(([p, w]) => { const key = `${ch}.${p}`, j = jobs[key] ?? 'none'; return <button class={`d2-cell${j === 'none' ? ' empty' : ''}`} onClick={() => setPick({ key, title: `${nameOf(ch)} · ${w}` })}>{j === 'none' ? '–' : jobWord(j)}</button>; })}</div>
        </div>
      ))}
      <p class="mute">Tap any box to change it. A press does the same thing on every screen.</p>
    </div>
  );
}
