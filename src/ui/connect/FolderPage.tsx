import { useEffect, useState } from 'preact/hooks';
import { APP_SHORT_NAME } from '../../appName';
import { getSetting } from '../../data/db';
import { chooseDevices, clearLock, deviceStanding, deviceVia, lockStatus, setLock, syncDevices, unlockNote, type DeviceChoice, type DeviceSyncState, type DeviceVia } from '../../data/devicesync';
import { deviceWords } from '../../data/deviceWords';
import { folderState, type FolderState } from '../../data/folderSync';
import { autoBackup } from '../../data/backup';
import { isBikeComputer, BIKE_COMPUTER_NAME } from '../../appName';
import type { IntervalsCredentials } from '../../sync/intervals';
import { thisDevice } from '../../shell';
import { ask } from '../ask';
import { PageHead } from '../PageHead';
import { StepWays } from '../StepWays';
import { notify } from '../store';
import { toast } from '../Toast';
import { folderLine } from '../stepWords';
import { Card, Crumbs, HUB, Pill, ROUTES_WORDS, Ticks } from './parts';
import { NOTE_HOLDS } from '../dataWords';

/** The saved copy's size as Intervals.icu stores it, in words: a measure only, since no limit is published to compare it with. */
export const noteSizeWords = (chars: number): string => (chars < 1024 ? 'under 1 KB in size' : chars < 1024 * 1024 ? `${Math.round(chars / 1024)} KB in size` : `${(chars / 1048576).toFixed(1)} MB in size`);

/**
 * Settings › Connections › Keep your devices in step (11 Dec 2026): what Settings' "Across your devices" held, on a
 * page of its own in the connections' pattern. Backup and restore stay in Settings.
 */
export function FolderPage() {
  const [standing, setStanding] = useState<'sync' | 'separate' | 'waiting' | 'none'>('none');
  const [via, setVia] = useState<DeviceVia>('off');
  const [folder, setFolder] = useState<FolderState>({});
  const [connected, setConnected] = useState(false);
  const [devices, setDevices] = useState<DeviceSyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const setMsg = toast;
  const look = () => {
    void getSetting<IntervalsCredentials | null>('intervals', null).then((c) => setConnected(!!c?.apiKey));
    void getSetting<DeviceSyncState | null>('deviceSync', null).then(setDevices);
    void deviceStanding().then(setStanding); void deviceVia().then(setVia); void folderState().then(setFolder);
  };
  useEffect(look, []);
  /** The rider's choice for this device: in step with their others, or separate. Said plainly before it takes effect. */
  async function choose(choice: DeviceChoice) {
    const c = await getSetting<IntervalsCredentials | null>('intervals', null);
    const words = choice === 'sync'
      ? `Keep ${thisDevice()} in step with your other devices?\n\nIts plans, calendar, workouts, day notes and settings are combined now with the saved copy in your Intervals.icu account: where both have the same thing, the newer change is kept. From then on, a change made on any of your devices reaches the others.`
      : `Keep ${thisDevice()} separate?\n\nIt stops reading and writing the saved copy in your Intervals.icu account. What is on it now stays. A plan you make here stays here, and changes on your other devices don't arrive. It still uses Intervals.icu for your history and for sending sessions to your devices. You can turn keeping in step back on here at any time.`;
    if (!await ask(words, { ok: choice === 'sync' ? 'Keep in step' : 'Keep separate' })) return;
    setBusy(true);
    try { setDevices(await chooseDevices(choice, c?.apiKey ? c : null)); setStanding(await deviceStanding()); notify(); } finally { setBusy(false); }
  }
  async function backupNow() {
    const c = await getSetting<IntervalsCredentials | null>('intervals', null);
    if (!c?.apiKey) { setMsg({ ok: false, text: 'Connect Intervals.icu first; the saved copy is kept in your account there.' }); return; }
    setBusy(true);
    const r = await autoBackup(c, true);
    getSetting<DeviceSyncState | null>('deviceSync', null).then(setDevices);
    setBusy(false);
    if (r.ok) { notify(); setMsg({ ok: true, text: 'Synced with your Intervals.icu account: this device and the note there now match.' }); }
    else setMsg({ ok: false, text: `Sync across devices failed: ${r.error}.` });
  }
  const line = via === 'folder' ? folderLine(folder) : null;
  const cockpit = via === 'folder' ? folder.devices?.find((d) => isBikeComputer(d.id)) : undefined;
  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Keep your devices in step" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Your devices' }]} />
      <p class="cx-lead">To keep your devices in step, connect each one to your Antogo folder, which is a folder you choose in your own cloud storage, such as iCloud Drive or Dropbox. Whatever one device brings in, the others receive. {line ? <Pill kind={line.tone === 'ok' ? 'on' : 'warn'}>{line.words}</Pill> : null}</p>
      <div class="cx-two">
        <Card title="What it keeps in step"><Ticks items={['Your plan, calendar, workouts, day notes and settings', 'Your rides, as their original files', 'Your sleep and recovery readings, with where each came from']} /></Card>
        <Card title="How it works"><Ticks items={['iCloud Drive and Dropbox work on Mac, iPhone and iPad; OneDrive and Google Drive on a Mac only.', `Each device writes only its own file; ${APP_SHORT_NAME} never holds a key or a password there.`, 'Nothing passes through Antogo, the company.']} /></Card>
      </div>
      {cockpit && <Card title={BIKE_COMPUTER_NAME}><p><b>Connected through your Antogo folder.</b> Today's planned ride and any workout you send go straight to it, and the rides you record on it come back. {ROUTES_WORDS} Last seen {new Date(cockpit.at).toLocaleString()}. To disconnect it, open {BIKE_COMPUTER_NAME}, go to Menu, then Settings, then Antogo, and tap “Stop using your Antogo folder”.</p></Card>}
      <section class="cx-card">
        <h2>On {thisDevice()}</h2>
        <StepWays connected={connected} credentials={async () => { const c = await getSetting<IntervalsCredentials | null>('intervals', null); return c?.apiKey ? c : null; }} onChanged={look}>
          <>
          <p class="muted small" style="margin-bottom:12px"><b>Keeping your devices in step, through Intervals.icu.</b> {APP_SHORT_NAME} keeps a private saved copy in your own Intervals.icu account: a note in your calendar dated 31 Dec 2099. It holds {NOTE_HOLDS}; not your rides and recordings, which each device fetches for itself, and never your keys. A device kept in step reads and writes that note when the app opens, comes back to the front, syncs, and a few seconds after any change; the newest change to each thing wins, and deletions carry across. A device kept separate never reads or writes it.</p>
          {standing === 'waiting' && devices?.waiting ? (
            <div class="panel accent" style="margin-bottom:12px">
              <b>{APP_SHORT_NAME} found its saved copy from another device</b>
              <p class="muted small" style="margin:4px 0 10px">Last saved {new Date(devices.waiting.savedAt).toLocaleString()}{devices.waiting.device || devices.waiting.deviceName ? ` by ${deviceWords({ id: devices.waiting.device, name: devices.waiting.deviceName })}` : ''}. Nothing has been combined. Choose what {thisDevice()} does:</p>
              <div class="stack" style="gap:12px">
                <div><button class="btn primary sm" onClick={() => choose('sync')} disabled={busy}>Keep this device in step with my others</button>
                  <p class="muted small" style="margin:4px 0 0">What is on {thisDevice()} and the saved copy are combined, the newer change kept; from then on changes reach all your devices.</p></div>
                <div><button class="btn sm" onClick={() => choose('separate')} disabled={busy}>Keep this device separate</button>
                  <p class="muted small" style="margin:4px 0 0">{thisDevice().replace(/^t/, 'T')} keeps its own plans and settings and never reads or changes the saved copy.</p></div>
              </div>
            </div>
          ) : standing === 'separate' ? (
            <p class="small" style="margin-bottom:12px"><b>Separate:</b> {thisDevice()} keeps its own data and does not read or write the saved copy. <button class="btn sm" onClick={() => choose('sync')} disabled={busy}>Keep in step with my other devices</button></p>
          ) : (
            <p class="small" style="margin-bottom:12px"><b>In step with your other devices through Intervals.icu.</b> {devices?.last ? <>Last merged {new Date(devices.last).toLocaleString()}{devices.device || devices.deviceName ? ` · the note was last written by ${deviceWords({ id: devices.device, name: devices.deviceName })}` : ''}.</> : 'Not merged with the note yet.'}{devices?.size != null ? <> The saved copy is {noteSizeWords(devices.size)}.</> : null}{devices?.error && (!devices.last || devices.error > devices.last) ? <span style="color:var(--bad)"> Last attempt failed: {devices.error.replace(/^\S+ /, '')}</span> : null}{devices?.locked ? <span style="color:var(--warn)"> The note is encrypted and this device has not unlocked it yet; see below.</span> : null}</p>
          )}
          {standing !== 'separate' && standing !== 'waiting' && <div class="row wrap">
            <button class="btn" onClick={backupNow} disabled={busy}>Sync now</button>
            <button class="btn quiet" onClick={() => choose('separate')} disabled={busy}>Keep this device separate</button>
          </div>}
          {standing !== 'separate' && standing !== 'waiting' && <NoteLock devices={devices} onChange={() => getSetting<DeviceSyncState | null>('deviceSync', null).then(setDevices)} busy={busy} setBusy={setBusy} setMsg={setMsg} />}
          </>
        </StepWays>
      </section>
      <p class="faint small" style="margin:0">Backup and restore are in <a href="#/settings?open=backup">Settings</a>.</p>
    </div>
  );
}

/**
 * The lock on the note in Intervals.icu. Three states: not locked (set it up),
 * locked on this device (unlock with the passphrase or the answer), locked and
 * open here (change or turn off). The passphrase and answer never leave the
 * browser; only wrapped copies of the data key travel with the note.
 */
function NoteLock({ devices, onChange, busy, setBusy, setMsg }: { devices: DeviceSyncState | null; onChange: () => void; busy: boolean; setBusy: (b: boolean) => void; setMsg: (m: { ok: boolean; text: string } | null) => void }) {
  const [status, setStatus] = useState<{ on: boolean; question?: string } | null>(null);
  const [mode, setMode] = useState<'view' | 'setup' | 'change'>('view');
  const [pass, setPass] = useState(''); const [pass2, setPass2] = useState('');
  const [question, setQuestion] = useState(''); const [answer, setAnswer] = useState('');
  const [unlockPass, setUnlockPass] = useState(''); const [unlockAnswer, setUnlockAnswer] = useState('');
  const refresh = () => lockStatus().then(setStatus);
  useEffect(() => { refresh(); }, [devices?.locked?.at]);
  const locked = !!devices?.locked && !status?.on;

  async function save() {
    if (pass.length < 8) { setMsg({ ok: false, text: 'Use a passphrase of at least 8 characters.' }); return; }
    if (pass !== pass2) { setMsg({ ok: false, text: 'The two passphrases do not match.' }); return; }
    if (!question.trim() || !answer.trim()) { setMsg({ ok: false, text: 'Add a question and its answer, so you can get back in if you forget the passphrase.' }); return; }
    setBusy(true);
    try {
      await setLock(pass, question, answer);
      const c = await getSetting<IntervalsCredentials | null>('intervals', null);
      if (c?.apiKey) await syncDevices(c);
      setPass(''); setPass2(''); setQuestion(''); setAnswer(''); setMode('view'); refresh(); onChange();
      setMsg({ ok: true, text: mode === 'change' ? 'Passphrase and question changed. Your other devices keep working; a new device will need the new passphrase or answer.' : 'The note is now encrypted. Your other devices will ask for the passphrase, or the answer to your question, the next time they open the app.' });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  }

  async function unlock(by: 'passphrase' | 'answer') {
    const c = await getSetting<IntervalsCredentials | null>('intervals', null);
    if (!c?.apiKey) return;
    setBusy(true);
    try {
      const ok = await unlockNote(c, by === 'passphrase' ? unlockPass : unlockAnswer, by);
      if (!ok) { setMsg({ ok: false, text: by === 'passphrase' ? 'That passphrase does not open the note.' : 'That answer does not open the note. Spelling counts, but not capitals, spaces or punctuation.' }); return; }
      await syncDevices(c);
      notify();
      setUnlockPass(''); setUnlockAnswer(''); refresh(); onChange();
      setMsg({ ok: true, text: 'Unlocked. This device now opens the note on its own.' });
    } finally { setBusy(false); }
  }

  async function turnOff() {
    if (!await ask('Turn encryption off? The note in Intervals.icu will be written in the clear on the next sync, and your other devices will stop asking for the passphrase. Are you sure?', { ok: 'Turn off' })) return;
    setBusy(true);
    try {
      await clearLock();
      const c = await getSetting<IntervalsCredentials | null>('intervals', null);
      if (c?.apiKey) await syncDevices(c);
      refresh(); onChange();
      setMsg({ ok: true, text: 'Encryption is off.' });
    } finally { setBusy(false); }
  }

  if (!status) return null;
  const form = (
    <div class="stack" style="gap:10px;margin-top:10px;max-width:520px">
      <div class="field"><label>Passphrase</label><input type="password" autocomplete="new-password" value={pass} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /></div>
      <div class="field"><label>Passphrase again</label><input type="password" autocomplete="new-password" value={pass2} onInput={(e) => setPass2((e.target as HTMLInputElement).value)} /></div>
      <div class="field"><label>A question only you can answer, for when you forget the passphrase</label><input placeholder="e.g. Name of my first bike?" value={question} onInput={(e) => setQuestion((e.target as HTMLInputElement).value)} /></div>
      <div class="field"><label>Its answer</label><input autocomplete="off" value={answer} onInput={(e) => setAnswer((e.target as HTMLInputElement).value)} /></div>
      <p class="faint small">Pick a question whose answer someone who knows you could not guess; anyone who can read the note could try it. Capitals, spaces and punctuation in the answer do not matter.</p>
      <div class="row" style="gap:8px">
        <button class="btn primary" onClick={save} disabled={busy}>{mode === 'change' ? 'Change' : 'Encrypt the note'}</button>
        <button class="btn quiet" onClick={() => { setMode('view'); setPass(''); setPass2(''); setQuestion(''); setAnswer(''); }} disabled={busy}>Cancel</button>
      </div>
    </div>
  );

  return (
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
      <h3>Encryption of the note</h3>
      {locked ? (
        <div style="margin-top:8px">
          <p class="small" style="color:var(--warn)">The note in Intervals.icu is encrypted and this device cannot open it yet. Nothing is synced until you unlock it; nothing here is lost.</p>
          <div class="stack" style="gap:10px;margin-top:10px;max-width:520px">
            <div class="field"><label>Passphrase</label><div class="row" style="gap:8px"><input type="password" autocomplete="current-password" value={unlockPass} onInput={(e) => setUnlockPass((e.target as HTMLInputElement).value)} style="flex:1" /><button class="btn" onClick={() => unlock('passphrase')} disabled={busy || !unlockPass}>Unlock</button></div></div>
            <div class="field"><label>Or answer your question: <b>{devices!.locked!.question}</b></label><div class="row" style="gap:8px"><input autocomplete="off" value={unlockAnswer} onInput={(e) => setUnlockAnswer((e.target as HTMLInputElement).value)} style="flex:1" /><button class="btn" onClick={() => unlock('answer')} disabled={busy || !unlockAnswer}>Unlock</button></div></div>
          </div>
        </div>
      ) : status.on ? (
        <div style="margin-top:8px">
          <p class="muted small">The note is encrypted before it leaves this browser; Intervals.icu holds only the scrambled copy. Your question: <b>{status.question}</b>. A new device opens the note with the passphrase or the answer.</p>
          {mode === 'change' ? form : (
            <div class="row wrap" style="margin-top:10px;gap:8px">
              <button class="btn" onClick={() => setMode('change')} disabled={busy}>Change passphrase or question</button>
              <button class="btn danger" onClick={turnOff} disabled={busy}>Turn off</button>
            </div>
          )}
        </div>
      ) : (
        <div style="margin-top:8px">
          <p class="muted small">The note is stored compressed but readable by anyone who can see your Intervals.icu calendar. Encrypt it with a passphrase you choose; the passphrase stays in this browser and you type it once on each other device. If you forget it, a question you set here gets you back in.</p>
          {mode === 'setup' ? form : <button class="btn" style="margin-top:10px" onClick={() => setMode('setup')} disabled={busy}>Encrypt the note</button>}
        </div>
      )}
    </div>
  );
}

