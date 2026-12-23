import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import '@fontsource/barlow-semi-condensed/800.css';
import '@fontsource-variable/inter';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { render } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { RideRecord } from './engine/recorder';
import { hub } from './hub';
import { native } from './sources/native';
import { clearLive, getLive } from './store/db';
import { Ride } from './ui/Ride';
import { EditPage, Home, Menu, Pages, Profiles, Sensors, SettingsScreen, type Look, type Part } from './ui/screens';
import { Help } from './ui/help/Help';
import { Summary } from './ui/Summary';
import { Routes } from './ui/Routes';
import { Activities } from './ui/Activities';
import { WeatherPage } from './ui/Weather';
import { getRide } from './store/db';
import { Splash } from './ui/Splash';
import { Preview, Workouts } from './ui/Workouts';
import { Welcome } from './ui/Welcome';
import { Di2Screen } from './ui/Devices';
import { PullDown } from './ui/PullDown';
import { WatchPages } from './ui/WatchPages';
import { DEVICES_WAYS_IN, type DeviceTab } from './ui/devicesLogic';

type Screen =
  | { at: 'welcome' } | { at: 'home' } | { at: 'weather' } | { at: 'routes'; from?: 'ride'; open?: string } | { at: 'workouts'; from?: 'ride'; open?: string } | { at: 'ride' } | { at: 'sensors'; tab?: DeviceTab } | { at: 'pages'; from?: 'ride' } | { at: 'edit'; id: string; from?: 'ride' } | { at: 'profiles'; from?: 'ride' } | { at: 'history' } | { at: 'settings'; part: Part; from?: 'ride' } | { at: 'di2' } | { at: 'help' } | { at: 'menu' } | { at: 'watch' }
  | { at: 'look'; look: Look }
  | { at: 'summary'; ride: RideRecord; from: 'ride' | 'history' };

/** The momentary welcome sits over whichever screen the app opens on, and leaves by itself. */
function Root() {
  const [splash, setSplash] = useState(!new URLSearchParams(location.search).has('nosplash'));
  return <>{<App />}{splash ? <Splash done={() => setSplash(false)} /> : null}</>;
}

function App() {
  const [screen, setScreen] = useState<Screen>(hub.settings.setupDone ? { at: 'home' } : { at: 'welcome' });
  const [recovered, setRecovered] = useState<RideRecord | undefined>();
  const [theme, setTheme] = useState(hub.settings.theme);
  const [, setBright] = useState(hub.settings.brightness);
  useEffect(() => {
    // On first open the welcome asks for Bluetooth and location itself, each after saying why.
    void hub.begin(hub.settings.setupDone);
    // A ride that was being recorded when the app last closed is offered back, never silently dropped.
    void getLive().then((r) => { if (r && r.samples.t.length > 30) setRecovered(r); else if (r) void clearLive(); }).catch(() => undefined);
    // The publishing machine's test build only: a ride started by itself and the pages turned, so pictures can be taken.
    void native?.device().then((d) => {
      if (!d.tour) return;
      hub.update({ setupDone: true });
      void hub.begin();
      window.setTimeout(() => { hub.startRide(false); setScreen({ at: 'ride' }); }, 6000);
      let i = 0;
      window.setInterval(() => { const el = document.querySelector('.strip'); if (el) el.scrollTo({ left: (++i % hub.settings.pages.filter((p) => !p.hidden).length) * el.clientWidth }); }, 10000);
    }).catch(() => undefined);
    // A file handed over by another app ("Open in Antogo Cockpit") opens where it now lives, unless a ride is on.
    let seen = 0, seenWatch = 0;
    return hub.subscribe(() => {
      setTheme(hub.settings.theme); setBright(hub.settings.brightness);
      // A ride started or ended from the Apple Watch: the phone follows, as if its own button had been pressed.
      const w = hub.fromWatch;
      if (w && w.at !== seenWatch) {
        seenWatch = w.at;
        if (w.kind === 'started') setScreen({ at: 'ride' });
        else setScreen(w.ride ? { at: 'summary', ride: w.ride, from: 'ride' } : { at: 'home' });
      }
      const b = hub.brought;
      if (!b?.opened || b.at === seen) return;
      seen = b.at;
      if (hub.rec.state !== 'idle') return;
      if (b.kind === 'route') setScreen({ at: 'routes', open: b.fault ? undefined : b.id });
      else if (b.kind === 'workout') setScreen({ at: 'workouts', open: b.fault ? undefined : b.id });
      else if (b.kind === 'ride' && b.id) void getRide(b.id).then((ride) => setScreen(ride ? { at: 'summary', ride, from: 'history' } : { at: 'history' }));
      else setScreen({ at: 'history' });
    });
  }, []);
  // One look for the whole page, set on the root and nowhere else (brief of 9 Dec, 1.7: a look nested inside another let
  // the outer look's rules land on the inner one). The welcome is always drawn in Night, so the root is Night while it shows.
  const welcome = screen.at === 'welcome';
  // Set before the screen is painted, so no screen is shown for a moment in the look of the one before it.
  useLayoutEffect(() => { document.documentElement.dataset.theme = welcome ? 'night' : theme; }, [theme, welcome]);

  const home = () => setScreen({ at: 'home' });
  const menu = () => setScreen({ at: 'menu' });
  const onRecovered = (keep: boolean) => {
    const r = recovered;
    setRecovered(undefined);
    if (r && keep) void hub.keepRide(r).then(() => clearLive()).then(() => setScreen({ at: 'summary', ride: r, from: 'history' }));
    else void clearLive();
  };
  // The one pull-down (board 265): a swipe down from the middle of Home or Menu opens it, as on a ride page.
  const pullHere = screen.at === 'home' || screen.at === 'menu';
  // The rider's brightness holds on every screen while Cockpit is open; the ride screen sets its own (the battery saver,
  // when the rider has it on, dims it).
  const bright = hub.settings.brightness;
  useEffect(() => { if (screen.at !== 'ride') hub.screen({ brightness: bright ?? -1 }); }, [screen.at, bright]);
  useEffect(() => {
    const back = () => { if (!document.hidden && screen.at !== 'ride') hub.screen({ brightness: hub.settings.brightness ?? -1 }); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [screen.at]);
  const body = page();
  return <>{body}{pullHere ? <PullDown devices={(tab) => setScreen({ at: 'sensors', tab })} help={() => setScreen({ at: 'help' })} /> : null}</>;

  function page() {
  switch (screen.at) {
    case 'welcome': return <Welcome done={() => { hub.update({ setupDone: true, welcomed: true }); void hub.begin(); home(); }} />;
    case 'ride': return <Ride onEnd={(ride) => setScreen(ride ? { at: 'summary', ride, from: 'ride' } : { at: 'home' })} onLeave={home} onPick={(what) => setScreen(what === 'settings' ? { at: 'settings', part: 'settings', from: 'ride' } : { at: what, from: 'ride' })} />;
    case 'look': return <Preview workout={screen.look.workout} basis={screen.look.basis} plannedId={screen.look.plannedId} when={screen.look.when} brief={screen.look.brief} back={home} start={() => setScreen({ at: 'ride' })} />;
    case 'weather': return <WeatherPage back={home} />;
    case 'menu': return <Menu back={home} go={(to) => {
      if (to === 'practice') { hub.startRide(true); setScreen({ at: 'ride' }); }
      else if (to === 'sensors' || to === 'lights') setScreen({ at: 'sensors', tab: to === 'lights' ? DEVICES_WAYS_IN.menuLights : DEVICES_WAYS_IN.menuSensors });
      else if (to === 'profiles') setScreen({ at: 'pages' });
      else if (to === 'help') setScreen({ at: 'help' });
      else if (to === 'di2') setScreen({ at: 'di2' });
      else if (to === 'watch') setScreen({ at: 'watch' });
      else setScreen({ at: 'settings', part: to });
    }} />;
    case 'summary': {
      const back = () => setScreen(screen.from === 'history' ? { at: 'history' } : { at: 'home' });
      const saved = screen.ride.name !== 'Simulated ride';
      return <Summary ride={screen.ride} onDone={back} onDelete={saved ? () => void hub.deleteOnPurpose(screen.ride.id).then(back) : undefined} />;
    }
    case 'sensors': return <Sensors back={menu} tab={screen.tab} />;
    case 'di2': return <Di2Screen back={menu} />;
    case 'watch': return <WatchPages back={menu} />;
    // From a ride, the profile editor goes back to the ride; the ride records on underneath (Todd, 5 Dec).
    case 'pages': return <Pages back={screen.from === 'ride' ? () => setScreen({ at: 'ride' }) : menu} profiles={() => setScreen({ at: 'profiles', from: screen.from })} edit={(id) => setScreen({ at: 'edit', id, from: screen.from })} />;
    case 'edit': return <EditPage id={screen.id} back={() => setScreen({ at: 'pages', from: screen.from })} />;
    case 'profiles': return <Profiles back={() => setScreen({ at: 'pages', from: screen.from })} />;
    case 'history': return <Activities back={home} open={(ride) => setScreen({ at: 'summary', ride, from: 'history' })} onDelete={(r) => hub.deleteOnPurpose(r.id)} />;
    case 'settings': return <SettingsScreen back={screen.from === 'ride' ? () => setScreen({ at: 'ride' }) : menu} part={screen.part} setup={() => setScreen({ at: 'welcome' })} />;
    case 'help': return <Help back={menu} />;
    case 'routes': return <Routes key={screen.open} openId={screen.open} back={screen.from === 'ride' ? () => setScreen({ at: 'ride' }) : home} ride={() => setScreen({ at: 'ride' })} />;
    case 'workouts': return <Workouts key={screen.open} openId={screen.open} back={screen.from === 'ride' ? () => setScreen({ at: 'ride' }) : home} start={() => setScreen({ at: 'ride' })} />;
    default: return <Home go={(to) => setScreen(to === 'settings' ? { at: 'settings', part: 'settings' } : to === 'sensors' ? { at: 'sensors' } : { at: to } as Screen)} look={(look) => setScreen({ at: 'look', look })} recovered={recovered} onRecovered={onRecovered} />;
  }
  }
}

render(<Root />, document.getElementById('app')!);
