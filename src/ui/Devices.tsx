/**
 * Devices. Three screens with one job each, and a fourth for riding:
 *  - My devices: only the devices the rider has added, each under its own name with what it offers and nothing guessed.
 *  - Add a device: a search that lists only kinds the app can use; anything else is behind "Cannot see your device?".
 *  - Light sets: the rider's own choice of mode for each light, sent to all of them with one tap.
 *  - Devices while riding: the same controls, large and on black, for a glance.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { DI2_DEFAULT, DI2_JOBS, type Di2Job, type Press } from '../sources/di2';
import { hub, isNative, type SensorState } from '../hub';
import { suggestMode, type KnownSensor, type LightSet } from '../settings';
import { LIGHT_BASICS, type LightMode } from '../sources/radar';
import { Header } from './bits';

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
const reading = (s: SensorState) => (!s.connected ? '' : s.kinds.includes('radar') ? '' : s.power != null ? `${Math.round(s.power)}` : s.hr != null ? `${s.hr}` : s.cad != null ? `${Math.round(s.cad)}` : '');
/** A light's modes: its own list once read (kept from last time while it sleeps), else the two every light has. */
const modesOf = (id: string): LightMode[] => { const l = hub.lights.get(id), kept = hub.settings.sensors.find((k) => k.id === id)?.modes; return l?.modes.length ? l.modes : kept?.length ? kept : LIGHT_BASICS; };
const lightsKnown = (): KnownSensor[] => hub.settings.sensors.filter((k) => hub.lights.has(k.id) || (k.modes?.length ?? 0) > 0 || k.lightKind === 'unit');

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
      {!isNative ? <div class="note">Devices connect in the iPhone app. In a browser, use a practice ride to see the screens working.</div> : null}
      {isNative && bt === 'off' ? <div class="note warn">Bluetooth is turned off. Turn it on in the iPhone's Control Centre.</div> : null}
      {isNative && bt === 'denied' ? <div class="note warn">Antogo Cockpit is not allowed to use Bluetooth. Allow it in Settings › Privacy &amp; Security › Bluetooth.</div> : null}
    </>
  );
}

/** One device looked at closely: its name, where it is mounted, its radar detail, its log, and forgetting it. */
function Device({ id, back }: { id: string; back: () => void }) {
  const s = hub.sensors().find((x) => x.id === id), k = hub.settings.sensors.find((x) => x.id === id);
  if (!s || !k) return <div class="screen"><Header title="Device" onBack={back} /></div>;
  const set = (patch: Partial<KnownSensor>) => hub.update({ sensors: hub.settings.sensors.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const logged = hub.logging === id, detail = hub.radarDetail.get(id);
  return (
    <div class="screen scroll">
      <Header title={s.title} onBack={back} />
      <div class="cap pad"><span>Name</span></div>
      <input class="field" value={k.label ?? ''} placeholder={k.name || 'Device'} onInput={(e) => set({ label: (e.target as HTMLInputElement).value.slice(0, 28) || undefined })} />
      <div class="hint">It calls itself "{k.name || 'unnamed'}". Give it a name of your own if you like.</div>
      <div class="cap pad"><span>Where it is mounted</span></div>
      <div class="seg">{([['', 'Not marked'], ['front', 'Front'], ['rear', 'Rear']] as const).map(([v, name]) => <button class={(k.place ?? '') === v ? 'on' : ''} onClick={() => set({ place: v || undefined })}>{name}</button>)}</div>
      <div class="hint">The app does not guess where a device is. Mark it only if it helps you tell two apart.</div>
      {s.kinds.includes('radar') ? (
        <>
          <div class="cap pad"><span>Radar detail</span><span>{s.connected && detail ? (detail === 'full' ? 'Full, now' : detail === 'asking' ? 'Asking…' : 'Basic, now') : ''}</span></div>
          <div class="choice">{[true, false].map((v) => <button class={hub.settings.radarFull === v ? 'on' : ''} onClick={() => hub.update({ radarFull: v })}><b>{v ? 'Full' : 'Basic'}</b><small>{v ? 'Speed, size and side of each vehicle, where the radar can' : 'Distance only. Choose this if the radar misbehaves'}</small></button>)}</div>
          <div class="hint">A radar that has sent basic detail keeps to it until it is next switched off and on.</div>
        </>
      ) : null}
      {k.lightKind === 'tail' ? <div class="hint">Tail light control is experimental: tell us if a button does something other than it says.</div> : null}
      {k.lightKind === 'unit' ? <div class="hint">This radar's light cannot be told its mode over Bluetooth; use the button on the unit.</div> : null}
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

/** Searching, and adding what is found. Only kinds the app can use are listed, grouped; the rest is one tap further. */
function AddDevice({ back }: { back: () => void }) {
  const [everything, setEverything] = useState(false);
  useEffect(() => { void hub.scan(true, everything); return () => { void hub.scan(false); }; }, [everything]);
  const known = hub.settings.sensors;
  const fresh = hub.found.filter((f) => !known.some((k) => k.id === f.id));
  const groups: Array<[string, (kinds: string[]) => boolean]> = [
    ['Sensors', (k) => k.some((x) => ['power', 'hr', 'cadence', 'speed'].includes(x))],
    ['Radar', (k) => k.includes('radar')],
    ['Di2 shifters', (k) => k.includes('di2')],
    ['Lights', (k) => k.includes('light') || (k.includes('garmin') && !k.includes('radar'))],
  ];
  const placed = new Set<string>();
  const row = (f: (typeof fresh)[number]) => { const kind = mainKind(f.kinds.includes('garmin') && !f.kinds.includes('radar') ? ['light'] : f.kinds); return (
    <div class="found">
      <span class="dev-ico"><Ico d={ICON[kind][0]} colour={ICON[kind][1]} size={22} /></span>
      <div class="grow"><div class="strong">{f.name || 'Unnamed device'}</div><div class="mute">{f.kinds.map((k) => KIND_WORD[k] ?? k).join(' · ') || 'Not recognised'}</div></div>
      <button class="btn small go" onClick={() => void hub.useSensor(f)}>Add</button>
    </div>
  ); };
  return (
    <div class="screen scroll">
      <Header title="Add a device" onBack={back} />
      <BluetoothNotes />
      <div class="mute">Wake the device, or switch it on: turn the cranks, put the strap on, press the light's button. Only devices Antogo Cockpit can use are listed.</div>
      {groups.map(([title, test]) => {
        const here = fresh.filter((f) => !placed.has(f.id) && test(f.kinds));
        for (const f of here) placed.add(f.id);
        return here.length ? <div class="card"><div class="cap"><span>{title}</span></div>{here.map(row)}</div> : null;
      })}
      {everything && fresh.some((f) => !placed.has(f.id)) ? <div class="card"><div class="cap"><span>Other devices nearby</span></div>{fresh.filter((f) => !placed.has(f.id)).map(row)}</div> : null}
      <div class="searching"><i />Looking{fresh.length ? ' for more' : ''}…</div>
      <div class="grow" />
      <button class="card line" onClick={() => setEverything(!everything)}>
        <div class="grow"><div class="strong">{everything ? 'Showing everything nearby' : 'Cannot see your device?'}</div><div class="mute">{everything ? 'Every named Bluetooth device in reach is listed. Tap to go back to devices the app recognises.' : 'A device can usually talk to only one or two apps at once, so close its own app first. Or tap to list every Bluetooth device nearby.'}</div></div>
      </button>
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
        <Header title={`${titleOf(k)} in "${s.name}"`} onBack={() => setPick(undefined)} />
        <div class="mute">These are this light's own modes.</div>
        <div class="choice col">{modesOf(k.id).map((m) => <button class={now === m.mode ? 'on' : ''} onClick={() => choose(m.mode)}><b>{m.name}</b></button>)}</div>
      </div>
    );
  }
  return (
    <div class="screen scroll">
      <Header title="Light sets" onBack={back} />
      <div class="mute">A set is your own choice of mode for each light. One tap sends each light its own.</div>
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
      <div class="hint">When a light is added, a mode is suggested for each set from the light's own list; tap it to confirm or change it. A light the app cannot control is shown as "set on the unit".</div>
    </div>
  );
}

function Card({ s, open }: { s: SensorState; open: () => void }) {
  const kind = mainKind(s.kinds), detail = hub.radarDetail.get(s.id);
  return (
    <div class={`card dev${s.connected ? '' : ' asleep'}`}>
      <button class="dev-top" onClick={open} aria-label={`${s.title}: details`}>
        <span class="dev-ico"><Ico d={ICON[kind][0]} colour={ICON[kind][1]} /></span>
        <span class="grow">
          <span class="strong">{s.title}</span>
          <span class="dev-line"><i class={s.connected ? 'dot on' : 'dot'} />{s.connected ? what(s) : 'Not in reach'}{s.connected && detail === 'full' ? ' · full detail' : ''}{s.connected && s.battery != null ? <Battery pct={s.battery} /> : null}</span>
        </span>
        <span class="reading">{s.kinds.includes('radar') && s.connected ? (hub.vehicles.length ? `${hub.vehicles.length}` : '') : reading(s)}</span>
      </button>
      {s.connected ? <ModeButtons id={s.id} /> : null}
    </div>
  );
}

export function Devices({ back, only }: { back: () => void; only?: 'sensors' | 'lights' }) {
  useHub();
  const [at, setAt] = useState<{ on: 'list' | 'add' | 'sets' } | { on: 'device'; id: string }>({ on: 'list' });
  const list = () => setAt({ on: 'list' });
  if (at.on === 'add') return <AddDevice back={list} />;
  if (at.on === 'sets') return <LightSets back={list} />;
  if (at.on === 'device') return <Device id={at.id} back={list} />;
  const all = hub.sensors();
  const group = (title: string, items: SensorState[]): ComponentChildren => (items.length ? <><div class="cap pad"><span>{title}</span></div>{items.map((s) => <Card s={s} open={() => setAt({ on: 'device', id: s.id })} />)}</> : null);
  // Sensors (radar among them) and lights, each on its own page from the Menu; both together otherwise.
  const isLight = (s: SensorState) => s.kinds.includes('light') && !s.kinds.includes('radar');
  const sensors = all.filter((s) => !s.kinds.includes('radar') && !s.kinds.includes('light')), others = all.filter((s) => !sensors.includes(s));
  if (only) {
    const mine = all.filter((s) => (only === 'lights' ? isLight(s) : !isLight(s)));
    return (
      <div class="screen scroll">
        <Header title={only === 'lights' ? 'Lights' : 'Sensors'} onBack={back} />
        <BluetoothNotes />
        {only === 'lights' ? <SetsRow edit={() => setAt({ on: 'sets' })} /> : null}
        {group(only === 'lights' ? 'Your lights' : 'Your sensors', mine)}
        {only === 'sensors' ? <Di2Card has={!!hub.di2Heard || mine.some((s) => s.kinds.includes('di2'))} /> : null}
        {mine.length ? null : <div class="card"><div class="strong">{only === 'lights' ? 'No lights yet' : 'No sensors yet'}</div><div class="mute">{only === 'lights' ? 'Add your Bluetooth lights. Each connects by itself from then on.' : 'Add your power meter, heart rate strap, speed or cadence sensor, or a rear radar. Each connects by itself from then on.'}</div></div>}
        <div class="grow" />
        <button class="btn dashed" onClick={() => setAt({ on: 'add' })}>+ Add a {only === 'lights' ? 'light' : 'sensor or radar'}</button>
      </div>
    );
  }
  return (
    <div class="screen scroll">
      <Header title="Devices" onBack={back} />
      <BluetoothNotes />
      <SetsRow edit={() => setAt({ on: 'sets' })} />
      {group('Sensors', sensors)}
      {group('Radar and lights', others)}
      <Di2Card has={!!hub.di2Heard || sensors.some((s) => s.kinds.includes('di2'))} />
      {all.length ? null : <div class="card"><div class="strong">No devices yet</div><div class="mute">Add your power meter, heart rate strap, radar or lights. Each connects by itself from then on.</div></div>}
      <div class="grow" />
      <button class="btn dashed" onClick={() => setAt({ on: 'add' })}>+ Add a device</button>
    </div>
  );
}

/** Devices while riding: black, large, and only what is connected or lost. */
export function RideDevices({ back }: { back: () => void }) {
  useHub();
  const [adding, setAdding] = useState(false);
  if (adding) return <AddDevice back={() => setAdding(false)} />;
  const all = hub.sensors();
  const lights = all.filter((s) => s.connected && hub.lights.has(s.id)), lost = all.filter((s) => !s.connected);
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

/**
 * Di2 buttons (a trial, 4 Dec): what each button does, and the last press heard, so the rider can see the buttons
 * reach the phone. With no Di2 added yet, the steps to set the buttons up in Shimano's E-Tube app.
 */
function Di2Card({ has }: { has: boolean }) {
  const [more, setMore] = useState(false);
  const jobs = { ...DI2_DEFAULT, ...(hub.settings.di2Jobs ?? {}) };
  const heard = hub.di2Heard && Date.now() - hub.di2Heard.at < 10000 ? hub.di2Heard : undefined;
  const set = (key: string, job: Di2Job) => hub.update({ di2Jobs: { ...(hub.settings.di2Jobs ?? {}), [key]: job } });
  const PRESS: Array<[Press, string]> = [['short', 'Press'], ['long', 'Hold'], ['double', 'Press twice']];
  const rows = (ch: number) => PRESS.map(([p, word]) => (
    <label class="di2-row"><span>Channel {ch} · {word}</span>
      <select value={jobs[`${ch}.${p}`]} onChange={(e) => set(`${ch}.${p}`, (e.target as HTMLSelectElement).value as Di2Job)}>{DI2_JOBS.map(([k, w]) => <option value={k}>{w}</option>)}</select>
    </label>
  ));
  const steps = (
    <ol class="steps">
      <li>In Shimano's E-Tube Project Cyclist app, connect to the bike, then Customize, then Switch function settings.</li>
      <li>Give each spare button you want to use a D-Fly channel (1 to 4) instead of a shifting job, and save it to the bike.</li>
      <li>Close E-Tube completely: while it is open it holds the bike, and Antogo Cockpit cannot hear the buttons.</li>
      <li>Press a shifter button to wake the bike, then add it here: "Add a sensor", and it appears under Di2 shifters.</li>
    </ol>
  );
  return (
    <div class="card di2">
      <div class="cap"><span>Di2 buttons · trial</span></div>
      {has ? <>
        <div class={`di2-heard${heard ? ' on' : ''}`}>{heard ? `Heard: channel ${heard.ch}, ${heard.press === 'short' ? 'press' : heard.press === 'long' ? 'hold' : 'press twice'}` : 'Press a D-Fly button: it shows here when the phone hears it.'}</div>
        {rows(1)}{rows(2)}
        {more ? <>{rows(3)}{rows(4)}</> : <button class="btn quiet" onClick={() => setMore(true)}>Channels 3 and 4</button>}
        <p class="hint">Only buttons set to D-Fly channels in Shimano's E-Tube app reach the phone; shifting is never touched. This is a trial until it has worked on a real ride.</p>
        <details><summary>Setting the buttons up</summary>{steps}</details>
      </> : <>
        <p class="mute">Your Di2 shifter buttons can turn pages, play or pause music, skip songs, or mark a lap. Shimano's 12-speed Di2, and 11-speed Di2 with the EW-WU111 wireless unit.</p>
        {steps}
      </>}
    </div>
  );
}
