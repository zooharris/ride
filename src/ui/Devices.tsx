/**
 * Devices. Three screens with one job each, and a fourth for riding:
 *  - My devices: only the devices the rider has added, each under its own name with what it offers and nothing guessed.
 *  - Add a device: a search that lists only kinds the app can use; anything else is behind "Cannot see your device?".
 *  - Light sets: the rider's own choice of mode for each light, sent to all of them with one tap.
 *  - Devices while riding: the same controls, large and on black, for a glance.
 */
import { useEffect, useState } from 'preact/hooks';
import { DI2_DEFAULT, DI2_JOBS, type Di2Job, type Press } from '../sources/di2';
import { PRACTICE_LIGHT_NAMES, WATCH_ID, hub, isNative, type SensorState } from '../hub';
import { suggestMode, type KnownSensor, type LightSet } from '../settings';
import { LIGHT_BASICS, offLast, type LightMode } from '../sources/radar';
import { Header } from './bits';
import { LightExtras } from './RideMenus';
import type { Measure } from '../engine/sources';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };
const KIND_WORD: Record<string, string> = { power: 'Power', hr: 'Heart rate', cadence: 'Cadence', speed: 'Speed', radar: 'Radar', light: 'Light', garmin: 'Garmin', di2: 'Di2 buttons (trial)' };
const ICON: Record<string, [string, string]> = {
  power: ['M13 2L5 14h6l-1 8 8-12h-6z', 'var(--z4)'], hr: ['M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z', 'var(--z6)'],
  cadence: ['M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14M12 12l5 5', 'var(--accent)'], speed: ['M4 17a8 8 0 1 1 16 0M12 17l4-6', 'var(--accent)'],
  radar: ['M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M5.5 13a9.5 9.5 0 0 1 13 0M2.5 9.5a14 14 0 0 1 19 0', 'var(--good)'],
  light: ['M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z', 'var(--accent)'],
  di2: ['M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8', 'var(--blue)'],
  other: ['M7 7l10 10-5 5V2l5 5L7 17', 'var(--mute)'],
};
const SET_ICON: Record<LightSet['icon'], string> = { day: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2', night: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', off: 'M12 3v9M6.5 7a8 8 0 1 0 11 0', own: 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.6l1.1-6L3.4 9.4l6-.8z' };
const Ico = ({ d, colour, size = 24 }: { d: string; colour?: string; size?: number }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colour ?? 'currentColor'} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ flexShrink: 0 }}><path d={d} /></svg>;
const mainKind = (kinds: string[]) => ['radar', 'power', 'hr', 'cadence', 'speed', 'light', 'di2'].find((k) => kinds.includes(k)) ?? 'other';
function Battery({ pct }: { pct: number }) {
  return <span class="batt"><svg aria-hidden="true" width="24" height="12" viewBox="0 0 24 12"><rect x=".75" y=".75" width="19.5" height="10.5" rx="3" fill="none" stroke="var(--mute)" stroke-width="1.5" /><rect x="2.5" y="2.5" width={(16 * pct) / 100} height="7" rx="1.5" fill={pct > 30 ? 'var(--good)' : pct > 15 ? 'var(--go)' : 'var(--bad)'} /><rect x="21.5" y="3.5" width="2" height="5" rx="1" fill="var(--mute)" /></svg>{pct}%</span>;
}
const what = (s: SensorState) => [...s.kinds.filter((k) => k !== 'garmin').map((k) => KIND_WORD[k] ?? k), ...(s.place ? [`marked ${s.place === 'front' ? 'Front' : 'Rear'}`] : [])].join(' · ') || 'Device';
/** What a device measures (Sensors) and whether it shines (Lights), by what it does (14 Dec, 6.1). */
const SENSING = ['power', 'hr', 'cadence', 'speed', 'radar', 'di2'];
const sensesSomething = (d: SensorState) => d.kinds.some((k) => SENSING.includes(k)) || (!hub.lights.has(d.id) && !d.kinds.includes('light'));
const shines = (d: SensorState) => hub.lights.has(d.id) || d.kinds.includes('light');
/** A device's sensing jobs only, for its entry in Sensors. */
const sensing = (s: SensorState) => [...s.kinds.filter((k) => k !== 'garmin' && k !== 'light').map((k) => KIND_WORD[k] ?? k), ...(s.place ? [`marked ${s.place === 'front' ? 'Front' : 'Rear'}`] : [])].join(' · ') || 'Device';
const reading = (s: SensorState) => (!s.connected ? '' : s.kinds.includes('radar') ? '' : s.power != null ? `${Math.round(s.power)}` : s.hr != null ? `${s.hr}` : s.cad != null ? `${Math.round(s.cad)}` : '');
/** A light's modes: its own list once read (kept from last time while it sleeps), else the two every light has. */
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return offLast(l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS); };
const lightsKnown = (): KnownSensor[] => [
  ...hub.settings.sensors.filter((k) => hub.lights.has(k.id) || (k.modes?.length ?? 0) > 0 || k.lightKind === 'unit'),
  // A practice ride's pretend lights, so the light sets can be tried and edited.
  ...[...hub.lights.keys()].filter((id) => id.startsWith('practice-')).map((id) => ({ id, name: PRACTICE_LIGHT_NAMES[id] ?? 'Pretend light' }) as KnownSensor),
];

function ModeButtons({ id, big, few }: { id: string; big?: boolean; few?: boolean }) {
  const light = hub.lights.get(id);
  const [all, setAll] = useState(false);
  if (!light) return null;
  let modes = modesOf(id);
  if (few && !all && modes.length > 4) {
    // While riding: Off, the mode in use, and the ones chosen most often, in the light's own order.
    const used = hub.settings.sensors.find((k) => k.id === id)?.used ?? {};
    const keep = new Set(modes.slice().sort((a, b) => (used[b.mode] ?? 0) - (used[a.mode] ?? 0)).slice(0, 4).map((m) => m.mode));
    const off = modes.find((m) => /^off$/i.test(m.name));
    for (const must of [off?.mode, light.mode]) if (must != null && !keep.has(must)) { const drop = [...keep].reverse().find((m) => m !== off?.mode && m !== light.mode); if (drop != null) keep.delete(drop); keep.add(must); }
    modes = modes.filter((m) => keep.has(m.mode));
  }
  return (
    <div class={`modes${big ? ' big' : ''}`}>
      {modes.map((m) => <button class={light.mode === m.mode ? 'on' : ''} onClick={() => hub.setLight(id, m.mode)}>{m.name}</button>)}
      {few && modesOf(id).length > 4 ? <button class="more" onClick={() => setAll(!all)}>{all ? 'Fewer' : 'More'}</button> : null}
    </div>
  );
}

function SetsRow({ big, edit }: { big?: boolean; edit?: () => void }) {
  if (!lightsKnown().length) return null;
  return (
    <>
      {big ? null : <div class="cap pad"><span>Your light sets</span>{edit ? <button class="link" onClick={edit}>Edit</button> : null}</div>}
      <div class={`sets${big ? ' big' : ''}`}>
        {hub.settings.lightSets.map((s) => <button class={hub.settings.lightSet === s.id ? 'on' : ''} onClick={() => hub.useLightSet(s.id)}><Ico d={SET_ICON[s.icon]} size={big ? 26 : 22} />{s.name}</button>)}
      </div>
    </>
  );
}

function BluetoothNotes() {
  const bt = hub.bluetooth;
  return (
    <>
      {!isNative ? <div class="note">Devices connect in the iPhone app. In a browser, use a simulated ride to see the screens working.</div> : null}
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
    <div class="screen scroll still">
      <Header title={s.title} onBack={back} />
      <div class="cap pad"><span>Name</span></div>
      <input class="field" value={k.label ?? ''} placeholder={k.name || 'Device'} onInput={(e) => set({ label: (e.target as HTMLInputElement).value.slice(0, 28) || undefined })} />
      <div class="hint">It calls itself "{k.name || 'unnamed'}". Give it a name of your own if you like.</div>
      <div class="cap pad"><span>Where it is mounted</span></div>
      <div class="seg">{([['', 'Not marked'], ['front', 'Front'], ['rear', 'Rear']] as const).map(([v, name]) => <button class={(k.place ?? '') === v ? 'on' : ''} onClick={() => set({ place: v || undefined })}>{name}</button>)}</div>
      <div class="hint">The app does not guess where a device is. Mark it only if it helps you tell two apart.</div>
      {s.battery != null ? <><div class="cap pad"><span>Battery</span></div><div class="dev-batt"><Battery pct={s.battery} /></div></> : null}
      <div class="cap pad"><span>If something is wrong</span></div>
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
    const before = known.some((k) => k.id === f.id), title = known.find((k) => k.id === f.id)?.label || f.name || 'Unnamed device';
    const kinds = f.kinds.filter((k) => k !== 'garmin').map((k) => KIND_WORD[k] ?? k).join(' and ') || 'Not recognized';
    return (
      <div class="ad-row">
        <div class="grow"><b>{title}</b><small>{failed === f.id ? 'Could not connect. Wake it and try again.' : `${kinds} · ${before ? 'used before' : 'new'}`}</small></div>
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
      {list.length ? <div class="ad-list">{list.map(row)}</div> : null}
      <div class="grow" />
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
          <div class="grow"><b>{d.title}</b><small>{what(d)} · {d.connected ? 'connected now' : 'not here'}</small></div>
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
  const [pick, setPick] = useState<{ set: string; light: string } | undefined>();
  const save = (next: LightSet[]) => hub.update({ lightSets: next });
  const titleOf = (k: KnownSensor) => k.label || k.name || 'Light';
  const chosen = (s: LightSet, k: KnownSensor): { text: string; suggested: boolean } => {
    if (k.lightKind === 'unit') return { text: 'Set on the unit', suggested: false };
    const modes = modesOf(k.id), own = s.modes[k.id], m = own ?? suggestMode(s.icon, modes);
    return { text: modes.find((x) => x.mode === m)?.name ?? 'Leave as it is', suggested: own == null && m != null };
  };
  if (pick) {
    const s = sets.find((x) => x.id === pick.set)!, k = lights.find((x) => x.id === pick.light)!;
    const now = s.modes[k.id] ?? suggestMode(s.icon, modesOf(k.id));
    const choose = (mode: number | undefined) => { const modes = { ...s.modes }; if (mode == null) delete modes[k.id]; else modes[k.id] = mode; save(sets.map((x) => (x.id === s.id ? { ...x, modes } : x))); setPick(undefined); };
    return (
      <div class="screen scroll">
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
      {sets.map((s) => (
        <div class="card">
          <div class="set-head"><Ico d={SET_ICON[s.icon]} colour="var(--go)" /><input class="set-name" value={s.name} aria-label="Name of this set" onInput={(e) => save(sets.map((x) => (x.id === s.id ? { ...x, name: (e.target as HTMLInputElement).value.slice(0, 16) } : x)))} />{s.icon === 'own' ? <button class="link danger" onClick={() => save(sets.filter((x) => x.id !== s.id))}>Remove</button> : null}</div>
          {lights.length ? lights.map((k) => { const c = chosen(s, k); return (
            <button class="set-row" disabled={k.lightKind === 'unit'} onClick={() => setPick({ set: s.id, light: k.id })}>
              <span>{titleOf(k)}</span><span class="set-mode">{c.text}{c.suggested ? <small>suggested</small> : null}</span>
            </button>
          ); }) : <div class="mute">Add a light and it appears here.</div>}
        </div>
      ))}
      <button class="btn dashed" onClick={() => save([...sets, { id: `set${Date.now().toString(36)}`, name: 'My set', icon: 'own', modes: {} }])}>+ Add a set of your own</button>
    </div>
  );
}

/** A light's card in Lights (14 Dec, 6.1 and 6.2): its name, its battery, and its mode buttons right there. A unit
 *  that also senses (a radar with a tail light) shows only its light here. */
function LightCard({ s, open }: { s: SensorState; open: () => void }) {
  const trouble = hub.lightTrouble.has(s.id), unit = hub.settings.sensors.find((k) => k.id === s.id)?.lightKind === 'unit';
  const job = s.kinds.some((k) => SENSING.includes(k)) ? (s.place === 'front' ? 'Front light' : 'Tail light') : s.place === 'front' ? 'Front light' : s.place === 'rear' ? 'Rear light' : 'Light';
  return (
    <div class="card dev">
      <button class="dev-top" onClick={open} aria-label={`${s.title}: details`}>
        <span class="dev-ico"><Ico d={ICON.light[0]} colour={ICON.light[1]} /></span>
        <span class="grow">
          <span class="strong">{s.title}</span>
          <span class="dev-line"><i class="dot on" />{job}{s.battery != null ? <Battery pct={s.battery} /> : null}</span>
        </span>
      </button>
      {trouble ? <div class="dev-trouble">Can't be controlled right now</div> : unit ? <div class="hint">Its light is set with the button on the unit.</div> : <><ModeButtons id={s.id} /><LightExtras id={s.id} /></>}
    </div>
  );
}

/** A sensor's card on the Sensors screen (board 189): its name, what it is, the battery, and its reading in large figures. */
function SensorCard({ s: d, open }: { s: SensorState; open: () => void }) {
  const kind = mainKind(d.kinds), r = reading(d), unit = d.power != null ? 'W' : d.hr != null ? 'bpm' : d.cad != null ? 'rpm' : '';
  const radar = d.kinds.includes('radar');
  return (
    <button class={`sn-card k-${kind}`} onClick={open} aria-label={`${d.title}: details`}>
      <span class="grow"><b>{d.title}</b><small>{sensing(d)}{d.battery != null ? ` · battery ${d.battery}%` : ''}</small></span>
      {radar ? <span class="sn-read">{hub.vehicles.length ? <>{hub.vehicles.length}<small> {hub.vehicles.length === 1 ? 'car' : 'cars'}</small></> : <small>clear</small>}</span>
        : r ? <span class="sn-read">{r}<small> {unit}</small></span> : null}
    </button>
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

export function Devices({ back, only }: { back: () => void; only?: 'sensors' | 'lights' }) {
  useHub();
  const [at, setAt] = useState<{ on: 'list' | 'add' | 'sets' | 'forget' | 'di2' } | { on: 'device'; id: string }>({ on: 'list' });
  const list = () => setAt({ on: 'list' });
  if (at.on === 'add') return <AddDevice back={list} forget={() => setAt({ on: 'forget' })} />;
  if (at.on === 'forget') return <ForgetList back={() => setAt({ on: 'add' })} />;
  if (at.on === 'sets') return <LightSets back={list} />;
  if (at.on === 'di2') return <Di2Screen back={list} />;
  if (at.on === 'device') return <Device id={at.id} back={list} />;
  const all = hub.sensors();
  const openDevice = (d: SensorState) => { if (!d.id.startsWith('practice-')) setAt({ on: 'device', id: d.id }); };
  if (only === 'lights') {
    const mine = all.filter((d) => d.connected && shines(d));
    return (
      <div class="screen scroll still">
        <Header title="Lights" onBack={back} />
        <BluetoothNotes />
        {all.filter((d) => hub.needsPairing.has(d.id) && shines(d) && !sensesSomething(d)).map((d) => <PairAgain d={d} />)}
        <SetsRow edit={() => setAt({ on: 'sets' })} />
        {mine.length ? <><div class="cap pad"><span>Connected now</span></div>{mine.map((d) => <LightCard s={d} open={() => openDevice(d)} />)}</> : <p class="mute">No lights are connected now. Switch a light on, or add one.</p>}
        <Nearby role="light" />
        <div class="grow" />
        <button class="btn big add-dev" onClick={() => setAt({ on: 'add' })}>+ Add a device</button>
      </div>
    );
  }
  // Sensors (board 189): everything that measures and is connected now, a radar among them; a radar that needs pairing
  // again says so here.
  const now = all.filter((d) => d.connected && sensesSomething(d));
  const pairing = all.filter((d) => hub.needsPairing.has(d.id));
  const groups = SOURCE_MEASURES.map((m) => ({ m, ids: hub.sendersOf(m) })).filter((g) => g.ids.length > 1);
  return (
    <div class="screen still scroll">
      <Header title="Sensors" onBack={back} />
      <BluetoothNotes />
      {pairing.map((d) => <PairAgain d={d} />)}
      {groups.length ? <SourceChoice groups={groups} all={all} /> : null}
      <div class="sn-list">{now.map((d) => d.kinds.includes('di2') ? <SensorCard s={d} open={() => setAt({ on: 'di2' })} /> : <SensorCard s={d} open={() => openDevice(d)} />)}</div>
      {now.length ? <p class="mute">Your devices connect by themselves when they are switched on and near.</p> : <p class="mute">Nothing is connected now. Switch your sensors on, or add one.</p>}
      <Nearby role="sensor" />
      <div class="grow" />
      <button class="btn big add-dev" onClick={() => setAt({ on: 'add' })}>+ Add a device</button>
    </div>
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
        const k = hub.settings.sensors.find((x) => x.id === f.id), title = k?.label || k?.name || f.name || 'Device';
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
/** Board 267: where two devices send the same measure, a tap chooses the one to use; the check marks it. The others
 *  stand by and take over if it is lost. */
function SourceChoice({ groups, all }: { groups: Array<{ m: Measure; ids: string[] }>; all: SensorState[] }) {
  const name = (id: string) => (id === WATCH_ID ? 'Apple Watch' : all.find((d) => d.id === id)?.title ?? hub.settings.sensors.find((k) => k.id === id)?.name ?? 'Device');
  return (
    <div class="src-choice">
      <p class="mute">Where two devices send the same measure, tap the one to use. The other stands by and takes over if the first is lost.</p>
      {groups.map(({ m, ids }) => {
        const chosen = hub.chosenFor(m), inUse = hub.sourceNow(m);
        return (
          <div class="src-group">
            <div class="src-cap">{SOURCE_TITLES[m]}</div>
            {ids.map((id) => {
              const on = id === chosen, connected = all.find((d) => d.id === id)?.connected;
              const state = inUse === id ? 'in use' : connected ? 'standing by' : 'not connected';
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

/** Devices while riding: black, large, and only what is connected or lost. */
export function RideDevices({ back }: { back: () => void }) {
  useHub();
  const [adding, setAdding] = useState(false);
  if (adding) return <AddDevice back={() => setAdding(false)} />;
  const all = hub.sensors();
  // Only what is connected on this ride; a device is listed as lost only if it was connected on this ride and dropped.
  const lights = all.filter((s) => s.connected && hub.lights.has(s.id)), lost = all.filter((s) => !s.connected && hub.seenThisRide(s.id));
  const rest = all.filter((s) => s.connected && !hub.lights.has(s.id));
  return (
    <div class="ride-devices">
      <div class="rd-head"><span>Devices</span><button onClick={back}>Done</button></div>
      <SetsRow big />
      {lights.map((s) => { const kind = mainKind(s.kinds); return (
        <div class="rd-tile">
          <div class="rd-top"><span class="rd-name"><Ico d={ICON[kind][0]} colour={ICON[kind][1]} size={28} />{s.title}</span>{s.battery != null ? <Battery pct={s.battery} /> : null}</div>
          <ModeButtons id={s.id} big few />
        </div>
      ); })}
      {lost.map((s) => { const kind = mainKind(s.kinds); return (
        <div class="rd-tile lost">
          <Ico d={ICON[kind][0]} colour="var(--z6)" size={28} />
          <div class="grow"><div class="rd-lost">{s.title}</div><div class="rd-sub">Not connected</div></div>
          <button onClick={() => void hub.useSensor({ id: s.id, name: s.name, kinds: s.kinds })}>Reconnect</button>
        </div>
      ); })}
      <div class="rd-rest">
        {rest.map((s) => <div class="rd-small"><i class="dot on" /><span>{s.title}</span>{s.battery != null ? <Battery pct={s.battery} /> : null}</div>)}
        <button class="rd-add" aria-label="Add a device" onClick={() => setAdding(true)}>+</button>
      </div>
      {all.length === 0 ? <div class="rd-sub" style={{ textAlign: 'center' }}>No devices yet. Tap + to add one.</div> : null}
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
    <li>Press a shifter button to wake the bike, then add it: Sensors, then "+ Add a device".</li>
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
