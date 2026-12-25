/** First open: one welcome screen, then three short steps (your numbers, your sensors, the phone's position). */
import { useEffect, useRef, useState } from 'preact/hooks';
import { FolderCard } from './Workouts';
import { hub, isNative } from '../hub';
import type { Units } from '../settings';
import { BackButton, Logo, NumberField } from './bits';
import { numberWords } from '../engine/unknown';
import { ADVERT_WORDS, GIVES_WORDS, UNNAMED, givesShown } from './devicesLogic';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

/** The ring of zones behind the logo. A picture only: its proportions are not the rider's. */
function HeroRing() {
  const arcs: Array<[string, number, number, number?]> = [['#55627f', 91.3, 0], ['#3B8FFF', 32.3, 92.8], ['#2EE6A6', 23.8, 126.6], ['#FFC53D', 23.8, 151.9], ['#FF9636', 23.8, 177.2, 40], ['#FF4D6A', 49.1, 202.5], ['#D17BFF', 16.9, 253.1]];
  return (
    <svg class="hero-ring" aria-hidden="true" viewBox="0 0 390 470" preserveAspectRatio="xMidYMin slice">
      <defs>
        <filter id="hero-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16" /></filter>
        <linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#040914" stop-opacity="0" /><stop offset="1" stop-color="#040914" /></linearGradient>
      </defs>
      <circle cx="195" cy="250" r="210" fill="none" stroke="#FF9636" stroke-width="40" pathLength={360} stroke-dasharray="46 360" stroke-dashoffset="-170" transform="rotate(135 195 250)" filter="url(#hero-glow)" opacity=".85" />
      <g fill="none" stroke-width="30" transform="rotate(135 195 250)">
        {arcs.map(([c, len, at, w]) => <circle cx="195" cy="250" r="210" pathLength={360} stroke={c} stroke-width={w} stroke-dasharray={`${len} 360`} stroke-dashoffset={-at} />)}
      </g>
      <line x1="372" y1="250" x2="446" y2="250" transform="rotate(324 195 250)" stroke="#ffffff" stroke-width="9" stroke-linecap="round" />
      <rect width="390" height="470" fill="url(#hero-fade)" />
    </svg>
  );
}

function Step({ n, title, sub, back, children }: { n: number; title: string; sub: string; back: () => void; children: preact.ComponentChildren }) {
  return (
    <div class="screen scroll setup">
      <div class="setup-top"><BackButton onClick={back} /><span class="cap"><span>Step {n} of 3</span></span></div>
      <div class="setup-head"><h1>{title}</h1><p>{sub}</p></div>
      {children}
    </div>
  );
}

export function Welcome({ done }: { done: () => void }) {
  useHub();
  const [step, setStep] = useState(0);
  const [searching, setSearching] = useState(false);
  const [asking, setAsking] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; void hub.scan(false); }, []);
  const s = hub.settings;
  const lb = s.units === 'imperial';

  const num = (label: string, value: number, unit: string, set: (v: number) => void, min: number, max: number, help?: string) => <NumberField label={label} value={value} unit={unit} set={set} min={min} max={max} help={help} />;

  /** iOS asks about Bluetooth the first time; the search starts as soon as the rider has answered. */
  const search = async () => {
    setSearching(true);
    for (let i = 0; i < 12 && alive.current; i++) {
      await hub.scan(true);
      if (hub.bluetooth !== 'unknown') break;
    }
    void hub.askBluetooth();
  };
  const leaveSensors = () => { setSearching(false); void hub.scan(false); setStep(3); };
  const allow = async () => { setAsking(true); await hub.askLocation(); done(); };

  if (step === 0) {
    return (
      <div class="hero">
        <HeroRing />
        <div class="hero-brand"><Logo height={52} onDark /><div class="hero-ride">COCKPIT</div></div>
        <div class="hero-foot">
          <h1>Better science. Better cycling.</h1>
          <p>Every number, every road and every workout, on the screen you already carry. Laid out your way.</p>
          <button class="hero-go" onClick={() => setStep(1)}>Set up in a minute</button>
        </div>
      </div>
    );
  }
  const known = hub.sensors();
  const fresh = hub.found.filter((f) => !known.some((k) => k.id === f.id));
  const bt = hub.bluetooth;
  return (
    <div class="setup-wrap">
      {step === 1 ? (
        <Step n={1} title="First, your numbers." sub="Zones and colors are only right when they are yours." back={() => setStep(0)}>
          <FolderCard />
          {s.numbers === 'cycling' ? <p class="hint">Your numbers are coming from Antogo: FTP {numberWords(s.ftp, 'W')}, maximum heart rate {numberWords(s.maxHr, 'bpm')}. You can change this later in My profile, in the Menu.</p> : <>
          <div class="choice">{(['imperial', 'metric'] as Units[]).map((u) => <button class={s.units === u ? 'on' : ''} onClick={() => hub.update({ units: u })}>{u === 'imperial' ? 'Miles and feet' : 'Kilometers and meters'}</button>)}</div>
          {num('FTP', s.ftp, 'W', (v) => hub.update({ ftp: Math.round(v) }), 50, 600, 'The highest power you can hold in a steady state. It sets your power zones.')}
          {num('Maximum heart rate', s.maxHr, 'bpm', (v) => hub.update({ maxHr: Math.round(v) }), 100, 230, 'It sets the top of your heart-rate dials.')}
      {num('Threshold heart rate', s.lthr, 'bpm', (v) => hub.update({ lthr: Math.round(v) }), 80, 220, 'It sets your heart-rate zones. If you do not know it, leave it empty.')}
          {num('Weight', Math.round((lb ? s.weightKg * 2.20462 : s.weightKg) * 10) / 10, lb ? 'lb' : 'kg', (v) => hub.update({ weightKg: lb ? v / 2.20462 : v }), lb ? 66 : 30, lb ? 660 : 300, 'For watts per kilo and energy.')}
          <p class="hint">Not sure of a number? Leave it empty. What needs it shows a dash until you know it. All of these can be changed later in My profile, in the Menu.</p>
          </>}
          <div class="spacer" />
          <button class="btn go big" onClick={() => setStep(2)}>Continue</button>
        </Step>
      ) : step === 2 ? (
        <Step n={2} title="Now, your sensors." sub="Wake each one first: switch it on, or move it a little." back={() => { setSearching(false); void hub.scan(false); setStep(1); }}>
          <div class="note">The app uses Bluetooth to read the sensors you add, and finds out what each one gives once it connects. The iPhone will ask you to allow it. Nothing is sent anywhere.</div>
          {!isNative ? <div class="note">Sensors connect in the iPhone app, not in a browser.</div> : null}
          {isNative && bt === 'off' ? <div class="note warn">Bluetooth is turned off. Turn it on in the iPhone's Control Center, then search again.</div> : null}
          {isNative && bt === 'denied' ? <div class="note warn">Antogo Cockpit is not allowed to use Bluetooth. Allow it in Settings › Privacy &amp; Security › Bluetooth.</div> : null}
          {known.map((k) => (
            <div class="card line"><i class={k.connected ? 'dot on' : 'dot'} /><div class="grow"><div class="strong">{k.title || UNNAMED}</div><div class="mute">{k.connected ? (givesShown(k.found).map((x) => GIVES_WORDS[x]).join(', ') || 'Connected') : 'Added. It connects by itself when it wakes.'}</div></div></div>
          ))}
          {searching ? (
            <>
              <div class="cap pad"><span>Found nearby</span><span>{fresh.length ? '' : 'Searching…'}</span></div>
              {fresh.map((f) => (
                <div class="card line"><div class="grow"><div class="strong">{f.name || UNNAMED}</div><div class="mute">{Object.keys(ADVERT_WORDS).filter((x) => f.kinds.includes(x)).map((x) => ADVERT_WORDS[x]).join(', ')}</div></div><button class="btn small go" onClick={() => void hub.useSensor(f)}>Add</button></div>
              ))}
            </>
          ) : <button class="btn go big" disabled={!isNative} onClick={() => void search()}>Search for sensors</button>}
          <p class="hint">No sensors? A ride works without any: the phone gives speed, distance, climbing and the map.</p>
          <div class="spacer" />
          <button class={known.length ? 'btn go big' : 'btn'} onClick={leaveSensors}>{known.length ? 'Continue' : 'Skip for now'}</button>
        </Step>
      ) : (
        <Step n={3} title="Last, where you are." sub="Speed, distance, climbing and the map all come from the phone's position." back={() => setStep(2)}>
          <div class="card">
            <div class="strong">The iPhone will ask next</div>
            <p>Choose <b>Allow While Using App</b>. Your ride keeps recording with the phone locked or in a pocket.</p>
            <p>Your position is used to record your ride, draw the map and get the weather where you are. For the weather, Cockpit sends Apple your position to within about half a mile. Rides are kept on this phone.</p>
          </div>
          <div class="spacer" />
          <button class="btn go big" disabled={asking} onClick={() => void allow()}>{isNative ? 'Allow location and finish' : 'Finish'}</button>
          {isNative ? <button class="btn quiet" disabled={asking} onClick={done}>Not now</button> : null}
        </Step>
      )}
    </div>
  );
}
