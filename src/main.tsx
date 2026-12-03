import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import '@fontsource-variable/inter';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { RideRecord } from './engine/recorder';
import { hub } from './hub';
import { native } from './sources/native';
import { clearLive, getLive, saveRide } from './store/db';
import { Ride } from './ui/Ride';
import { EditPage, Help, History, Home, Pages, Profiles, Sensors, SettingsScreen, removeRide } from './ui/screens';
import { Summary } from './ui/Summary';
import { Routes } from './ui/Routes';
import { Splash } from './ui/Splash';
import { Workouts } from './ui/Workouts';
import { Welcome } from './ui/Welcome';

type Screen =
  | { at: 'welcome' } | { at: 'home' } | { at: 'routes' } | { at: 'workouts' } | { at: 'ride' } | { at: 'sensors'; from?: 'settings' } | { at: 'pages'; from?: 'home' } | { at: 'edit'; id: string; from?: 'home' } | { at: 'profiles'; from: 'home' | 'pages' | 'settings' } | { at: 'history' } | { at: 'settings' } | { at: 'help' }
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
    return hub.subscribe(() => setTheme(hub.settings.theme));
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const home = () => setScreen({ at: 'home' });
  const settings = () => setScreen({ at: 'settings' });
  const onRecovered = (keep: boolean) => {
    const r = recovered;
    setRecovered(undefined);
    if (r && keep) void saveRide(r).then(() => clearLive()).then(() => setScreen({ at: 'summary', ride: r, from: 'history' }));
    else void clearLive();
  };
  switch (screen.at) {
    case 'welcome': return <Welcome done={() => { hub.update({ setupDone: true, welcomed: true }); void hub.begin(); home(); }} />;
    case 'ride': return <Ride onEnd={(ride) => setScreen(ride ? { at: 'summary', ride, from: 'ride' } : { at: 'home' })} />;
    case 'summary': {
      const back = () => setScreen(screen.from === 'history' ? { at: 'history' } : { at: 'home' });
      const saved = screen.ride.name !== 'Practice ride';
      return <Summary ride={screen.ride} onDone={back} onDelete={saved ? () => void removeRide(screen.ride.id).then(back) : undefined} />;
    }
    case 'sensors': return <Sensors back={screen.from === 'settings' ? settings : home} />;
    case 'pages': return <Pages back={screen.from === 'home' ? home : settings} profiles={() => setScreen({ at: 'profiles', from: 'pages' })} edit={(id) => setScreen({ at: 'edit', id, from: screen.from })} />;
    case 'edit': return <EditPage id={screen.id} back={() => setScreen({ at: 'pages', from: screen.from })} />;
    case 'profiles': return <Profiles back={screen.from === 'pages' ? () => setScreen({ at: 'pages' }) : screen.from === 'settings' ? settings : home} />;
    case 'history': return <History back={home} open={(ride) => setScreen({ at: 'summary', ride, from: 'history' })} />;
    case 'settings': return <SettingsScreen back={home} setup={() => setScreen({ at: 'welcome' })} go={(to) => setScreen(to === 'profiles' ? { at: 'profiles', from: 'settings' } : to === 'sensors' ? { at: 'sensors', from: 'settings' } : { at: to } as Screen)} />;
    case 'help': return <Help back={home} />;
    case 'routes': return <Routes back={home} />;
    case 'workouts': return <Workouts back={home} start={() => setScreen({ at: 'ride' })} />;
    default: return <Home go={(to) => setScreen(to === 'profiles' ? { at: 'profiles', from: 'home' } : to === 'pages' ? { at: 'pages', from: 'home' } : { at: to } as Screen)} recovered={recovered} onRecovered={onRecovered} />;
  }
}

render(<Root />, document.getElementById('app')!);
