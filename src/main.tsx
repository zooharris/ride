import { setBeforeRound } from './data/inStep';
import { refreshDayReads } from './ui/dayReads';
import { setAppKind } from './data/devicesync';
import { resumeBackground, stopBackground } from './data/background';
import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import './styles/font.css';
import './styles/global.css';
import './styles/lab.css';
import './styles/touch.css';
import { initTheme } from './ui/theme';
import { launchHash, onHomeScreen, startHistory } from './ui/router';
import { checkForUpdate, setRegistration, setUpdateReady } from './ui/update';
import { appBluetooth, appDevice, appKind, inApp } from './shell';
import { BluetoothChooser } from './ui/BluetoothChooser';
import { DevicesQuestion } from './ui/DevicesQuestion';
import { UpdateSheets } from './ui/Metrics';
import { watchSides } from './safeSides';
import { AskHost } from './ui/ask';
import { nameFields } from './ui/fieldNames';
import { startGarmin } from './sync/garminAuto';

// New versions are checked for on every launch, every 15 minutes while open, and whenever the app
// comes back to the front. A new build
// waits until the rider presses Reload on the banner, so old code never runs unannounced.
// Inside the installed app the pages are already packed in, so nothing is cached or swapped: a newer version is a new file to download.
if (!inApp()) registerSW({
  immediate: true,
  onNeedRefresh() { setUpdateReady(); },
  onRegisteredSW(_url, r) {
    if (!r) return;
    setRegistration(r);
    void checkForUpdate(true);
  },
});
// Look for a newer version at launch, every 15 minutes, and whenever the app comes back to the front
// (including an iPhone home-screen app resumed from the background, which fires pageshow).
setTimeout(() => { void checkForUpdate(true); }, 3000);
setInterval(() => { void checkForUpdate(true); }, 15 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkForUpdate(); });
window.addEventListener('focus', () => { void checkForUpdate(); });
window.addEventListener('pageshow', () => { resumeBackground(); void checkForUpdate(); });
// Closing for good (not set aside to come back to): nothing that waits begins, so no write is cut off halfway through the close.
window.addEventListener('pagehide', (e) => { if (!e.persisted) stopBackground(); });
// An installed app opens on Today at every launch, whatever screen was showing when it was last closed. In a browser an
// address opens its own page (24 Dec 2026: a link to a Help page or a workout opened Today whenever Antogo loaded fresh).
const first = launchHash(location.hash, inApp() || onHomeScreen());
if (first !== location.hash) history.replaceState(null, '', `${location.pathname}${first}`);
// This entry is the visit's first: Back buttons on it fall back to their own page (8 Nov 2026).
startHistory();
initTheme();
// The installed app, with the rider's say-so, brings what is new from Garmin by itself.
startGarmin();
// iPhone and iPad: the self-test the publishing machine asks for in Apple's simulator (never in the app riders get).
if (appKind() === 'ios') setTimeout(() => { void import('./selfTestIos').then((m) => m.runIosSelfTest()); }, 2500);
// And the tour of the phone's ride screens it asks for there, for the pictures looked at before a phone build is called ready.
if (appKind() === 'ios') setTimeout(() => { void import('./tourIos').then((m) => m.runIosTour()); }, 2500);
// The installed app shows its own list for choosing a Bluetooth device, over whatever screen asked for one.
watchSides();
setAppKind(appKind, appDevice);
// The day's read is worked out before each round through the folder, so the bike computer can read it (5 Dec 2026).
setBeforeRound(refreshDayReads);
render(<><App />{appBluetooth.can() && <BluetoothChooser />}<DevicesQuestion /><UpdateSheets /><AskHost /></>, document.getElementById('app')!);
nameFields();
