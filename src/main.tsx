import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import '@fontsource-variable/inter';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { RideRecord } from './engine/recorder';
import { hub } from './hub';
import { native } from './sources/native';
import { clearLive, getLive, saveRide } from './store/db';
import { Ride } from './ui/Ride';
import { EditPage, Help, History, Home, Pages, Sensors, SettingsScreen, removeRide } from './ui/screens';
import { Summary } from './ui/Summary';
import { Welcome } from './ui/Welcome';

type Screen =
  | { at: 'welcome' } | { at: 'home' } | { at: 'ride' } | { at: 'sensors' } | { at: 'pages' } | { at: 'edit'; id: string } | { at: 'history' } | { at: 'settings' } | { at: 'help' }
  | { at: 'summary'; ride: RideRecord; from: 'ride' | 'history' };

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
      window.setInterval(() => { const el = document.querySelector('.strip'); if (el) el.scrollTo({ left: (++i % hub.settings.pages.length) * el.clientWidth }); }, 10000);
    }).catch(() => undefined);
    return hub.subscribe(() => setTheme(hub.settings.theme));
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const home = () => setScreen({ at: 'home' });
  const onRecovered = (keep: boolean) => {
    const r = recovered;
    setRecovered(undefined);
    if (r && keep) void saveRide(r).then(() => clearLive()).then(() => setScreen({ at: 'summary', ride: r, from: 'history' }));
    else void clearLive();
  };
  switch (screen.at) {
    case 'welcome': return <Welcome done={() => { hub.update({ setupDone: true, welcomed: true }); void hub.begin(); home(); }} />;
    case 'ride': return <Ride onEnd={(ride) => setScreen({ at: 'summary', ride, from: 'ride' })} />;
    case 'summary': {
      const back = () => setScreen(screen.from === 'history' ? { at: 'history' } : { at: 'home' });
      const saved = screen.ride.name !== 'Practice ride';
      return <Summary ride={screen.ride} onDone={back} onDelete={saved ? () => void removeRide(screen.ride.id).then(back) : undefined} />;
    }
    case 'sensors': return <Sensors back={home} />;
    case 'pages': return <Pages back={home} edit={(id) => setScreen({ at: 'edit', id })} />;
    case 'edit': return <EditPage id={screen.id} back={() => setScreen({ at: 'pages' })} />;
    case 'history': return <History back={home} open={(ride) => setScreen({ at: 'summary', ride, from: 'history' })} />;
    case 'settings': return <SettingsScreen back={home} setup={() => setScreen({ at: 'welcome' })} />;
    case 'help': return <Help back={home} />;
    default: return <Home go={(to) => setScreen({ at: to })} recovered={recovered} onRecovered={onRecovered} />;
  }
}

render(<App />, document.getElementById('app')!);
