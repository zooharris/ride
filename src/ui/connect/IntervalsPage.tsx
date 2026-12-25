import { useEffect, useState } from 'preact/hooks';
import { APP_SHORT_NAME } from '../../appName';
import { db, getSetting, loadProfile, riderProfile, saveProfile, setSetting } from '../../data/db';
import { deviceStanding, syncDevices, type DeviceSyncState } from '../../data/devicesync';
import { noteServiceNumbers, numbersMissing, takeNumbers } from '../../sync/serviceNumbers';
import { testConnection, type IntervalsCredentials } from '../../sync/intervals';
import { runSelfTest, type CheckResult } from '../../sync/selfTest';
import { destinationWords, lastUploadWords } from '../../sync/destinations';
import { ask } from '../ask';
import { SEND_GENERAL, UploadSteps, useDestinations } from '../Destinations';
import { PageHead } from '../PageHead';
import { notify } from '../store';
import { toast } from '../Toast';
import { INTERVALS_STANDING } from '../intervalsWords';
import { keyWords } from '../dataWords';
import { Card, Crumbs, HUB, Pill, Step, Ticks } from './parts';

/**
 * Settings › Connections › Intervals.icu (11 Dec 2026, in the pattern of board 2): what it brings in, how it works,
 * the steps with one action each, how it stands, and how to disconnect. Everything Settings' Intervals.icu part did is
 * here: connecting (which takes the rider's numbers and finds a saved copy from their other devices), the connection
 * checks, where workouts go, disconnecting.
 */
export function IntervalsPage() {
  const [creds, setCreds] = useState<IntervalsCredentials>({ athleteId: '', apiKey: '' });
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    void getSetting<IntervalsCredentials | null>('intervals', null).then((c) => { if (c) setCreds(c); setConnected(!!c?.apiKey); });
    void loadProfile().then((p) => setName(p?.name ?? ''));
  }, []);

  async function connect() {
    setBusy(true);
    try {
      const c = { athleteId: creds.athleteId.trim(), apiKey: creds.apiKey.trim() };
      const a = await testConnection(c);
      await setSetting('intervals', c);
      setConnected(true);
      const p = await loadProfile();
      // Numbers Antogo has none of are filled in, as the page says; one that differs is asked about (ui/serviceNumbers).
      const fill = p ? numbersMissing(p, a) : [];
      if (p) await saveProfile(takeNumbers({ ...p, name: p.name || a.name }, a, fill), { from: 'service' }, p);
      await noteServiceNumbers(a, await riderProfile());
      notify();
      // A saved copy from the rider's other devices, if there is one, is found now; the choice about it is on Your devices.
      const st: DeviceSyncState = await syncDevices(c);
      void deviceStanding();
      toast({ ok: true, text: `Connected as ${a.name}.${fill.includes('ftp') ? ` FTP ${a.ftp} W taken from Intervals.icu.` : ''} Press Sync on Today to pull rides.${st.waiting ? ` ${APP_SHORT_NAME} also found its saved copy from another device: see Connections, Keep your devices in step.` : ''}` });
    } catch (e) {
      toast({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  }
  async function disconnect() {
    if (!await ask('Disconnect Intervals.icu?\n\nThe athlete ID and API key are removed from this device and syncing stops until you connect again. Your activities, calendar and plans stay as they are here.', { ok: 'Disconnect' })) return;
    await setSetting('intervals', null);
    setConnected(false);
    await db.sync.clear();
    setCreds({ athleteId: '', apiKey: '' });
    notify();
  }
  async function runChecks() {
    setTesting(true); setChecks([]);
    try { await runSelfTest({ athleteId: creds.athleteId.trim(), apiKey: creds.apiKey.trim() }, (r) => setChecks((prev) => [...prev, r])); } finally { setTesting(false); }
  }
  const typed = !!creds.athleteId.trim() && !!creds.apiKey.trim();

  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Intervals.icu" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Intervals.icu' }]} />
      <p class="cx-lead">If you use Intervals.icu, Antogo receives whatever your bike computer or watch sends there, and Antogo can send workouts to your Intervals.icu account. Intervals.icu is {INTERVALS_STANDING}; what it passes on to other platforms is set in your account there. {connected ? <Pill kind="on">Connected{name ? ` as ${name}` : ''}</Pill> : <Pill>Not connected</Pill>}</p>
      <div class="cx-two">
        <Card title="What this brings in"><Ticks items={['The rides and activities your devices send to Intervals.icu', 'The sleep and recovery readings it holds, such as HRV and resting heart rate', 'Your FTP, heart rates, zones and weight: Antogo asks you before it takes one that differs from yours']} /></Card>
        <Card title="How it works"><Ticks items={['Your device asks Intervals.icu directly. Nothing passes through Antogo, the company.', keyWords('Intervals.icu'), 'A reading that came straight from the maker is preferred to its copy here: see Sources.']} /></Card>
      </div>
      <section class="cx-card" style="padding-bottom:6px">
        <h2>{connected ? 'Connected' : 'Connect in three steps'}</h2>
        <Step n={1} title="Find your athlete ID and API key" done={connected || typed}>
          <p>On intervals.icu, open Settings and scroll to the Developer section near the bottom. Both are there; the API key may need making first.</p>
          <div><a class="btn sm" href="https://intervals.icu/settings" target="_blank" rel="noopener">Open Intervals.icu settings</a></div>
        </Step>
        <Step n={2} title="Paste them here" done={connected || typed}>
          <div class="form">
            <div class="field"><label for="ix-id">Athlete ID</label><input id="ix-id" placeholder="i123456" value={creds.athleteId} onInput={(e) => setCreds({ ...creds, athleteId: (e.target as HTMLInputElement).value })} /></div>
            <div class="field"><label for="ix-key">API key</label><input id="ix-key" type="password" autocomplete="off" value={creds.apiKey} onInput={(e) => setCreds({ ...creds, apiKey: (e.target as HTMLInputElement).value })} /></div>
          </div>
        </Step>
        <Step n={3} title={connected ? 'Connected' : 'Connect'} done={connected} last>
          <p>{connected ? 'Your rides and readings arrive each time you sync. When you save your FTP, heart rates or zones in Settings, Antogo sends them to Intervals.icu. When Intervals.icu holds different ones, Antogo asks you which to use.' : 'Antogo checks the two with Intervals.icu. If you connect, it also takes from there your FTP, heart rates, zones and weight where Antogo has none. Where Antogo already has one that differs, it asks you first.'}</p>
          <div class="row wrap" style="gap:8px">
            <button class={`btn sm${connected ? '' : ' primary'}`} onClick={connect} disabled={busy || !typed}>{busy ? 'Checking…' : connected ? 'Connect again' : 'Connect'}</button>
            <button class="btn sm quiet" onClick={runChecks} disabled={testing || !typed}>{testing ? 'Running checks…' : 'Run connection checks'}</button>
          </div>
          {checks.length > 0 && (
            <div class="panel" style="padding:10px 14px">
              <div class="row between"><b class="small">Connection checks</b><span class="faint small">{checks.filter((c) => c.ok).length} of {checks.length} passed{testing ? '…' : ''}</span></div>
              <div class="stack" style="gap:6px;margin-top:8px">
                {checks.map((c) => (
                  <div key={c.name} class="row" style="align-items:flex-start;gap:10px">
                    <span class="tick" style={`width:18px;height:18px;border-radius:50%;flex:0 0 18px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;margin-top:1px;background:${c.ok ? 'var(--good)' : 'var(--bad)'};color:var(--on-color)`}>{c.ok ? '✓' : '!'}</span>
                    <div class="small"><b>{c.name}</b><div class="muted" style="line-height:1.45">{c.detail}</div></div>
                  </div>
                ))}
              </div>
              <p class="faint small" style="margin:10px 0 0">Every kind of call the app makes, tried for real. Writes are limited to a test note and a one-minute test session on 30 Dec 2099, both deleted again at once, and your backup.</p>
            </div>
          )}
        </Step>
      </section>
      {connected && <WhereWorkoutsGo />}
      {connected && (
        <div class="cx-off"><span><b>Disconnecting</b> removes the athlete ID and API key from this device. Everything already brought in stays in Antogo.</span><button class="btn sm danger" onClick={disconnect}>Disconnect Intervals.icu</button></div>
      )}
    </div>
  );
}

/** Where sent workouts go, read from Intervals.icu when opened, with Check again (13 Nov 2026). */
export function WhereWorkoutsGo() {
  const [again, setAgain] = useState(0);
  const dest = useDestinations(true, again);
  return (
    <section class="cx-card">
      <div class="row between" style="gap:8px"><h2>Where your workouts go</h2><button class="btn sm quiet" disabled={dest.kind === 'loading'} onClick={() => setAgain(again + 1)}>{dest.kind === 'loading' ? 'Checking…' : 'Check again'}</button></div>
      <p>{SEND_GENERAL} Antogo only reads these settings; change them on intervals.icu.</p>
      {dest.kind === 'error' && <p>Your Intervals.icu settings couldn't be read just now. Sending still works.</p>}
      {dest.kind === 'ok' && (() => {
        const w = destinationWords(dest.d);
        return (
          <div class="stack" style="gap:4px">
            {dest.d.makers.length > 0 && <ul class="small dest-makers">{dest.d.makers.map((m) => <li key={m.maker}><b>{m.name}</b>: {m.connected ? (m.uploads ? 'connected, uploads on' : 'connected, uploads off') : 'uploads on, but not connected'}{m.filtered ? ', with an upload filter' : ''}</li>)}</ul>}
            <p class="small" style="margin:0">{w.line}</p>
            {w.extra.map((x) => <p key={x} class="faint small" style="margin:0">{x}</p>)}
            {lastUploadWords(dest.d).map((x) => <p key={x} class="faint small" style="margin:0">{x}</p>)}
            {w.none && <UploadSteps />}
          </div>
        );
      })()}
    </section>
  );
}
