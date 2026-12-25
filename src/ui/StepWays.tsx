import { useEffect, useState } from 'preact/hooks';
import { APP_SHORT_NAME } from '../appName';
import { downloadBackup } from '../data/backup';
import { getSetting } from '../data/db';
import { DEVICE_NAME, deviceDefaultName, deviceName, deviceVia, onDeviceSync, type DeviceSyncState, type DeviceVia } from '../data/devicesync';
import { devicesWords, deviceWords, deviceWordsFirst } from '../data/deviceWords';
import { ridesProgress, watchRides, type RidesProgress } from '../data/folderRides';
import { allowAgain, chooseFolder, chooseFolderToCheck, folderWay, heldFolder, notTakenUp, takeUpFolder, whyNoFolder } from '../data/folder/hold';
import { macOnly, type FolderStore, type StorageService } from '../data/folder/store';
import { folderCheck, folderRound, folderState, type CheckStep, type FolderState } from '../data/folderSync';
import { afterRound, chooseWay } from '../data/inStep';
import { setSetting } from '../data/db';
import type { IntervalsCredentials } from '../sync/intervals';
import { appKind, thisDevice } from '../shell';
import { macOnlyWords, pickFolderWords, storagePlace } from './storageWords';
import { notify } from './store';
import { ago, faultWords, previewWords, problemWords, thingsWords } from './stepWords';
import { NOTE_HOLDS } from './dataWords';

/**
 * "Keep my devices in step" (2 Dec 2026): one choice with three settings. Off: this device stands alone. Through a
 * folder: a folder in cloud storage the rider already has, the same one chosen on each device. Through Intervals.icu:
 * the earlier way, kept for now for a rider who has connected Intervals.icu; it carries the plan, calendar and
 * settings only. Choosing one switches the others off on this device.
 */
/** What last moved, kept on screen after the next round finds nothing to do. */
function ridesLast(l?: { sent: number; taken: number; added: number; at: string }): string {
  if (!l) return '';
  const parts = [l.sent ? `${l.sent} put in your Antogo folder` : '', l.taken ? `${l.taken} taken in from your other devices (${l.added} new to this device, ${l.taken - l.added} it already had)` : ''].filter(Boolean);
  return parts.length ? `Last moved ${new Date(l.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: ${parts.join('; ')}.` : '';
}

export function StepWays({ connected, credentials, onChanged, children }: { connected: boolean; credentials: () => Promise<IntervalsCredentials | null>; onChanged: () => void; children?: preact.ComponentChildren }) {
  const [via, setVia] = useState<DeviceVia>('off');
  const [st, setSt] = useState<FolderState>({});
  const [note, setNote] = useState<DeviceSyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [check, setCheck] = useState<CheckStep[] | null>(null);
  const [show, setShow] = useState<DeviceVia | null>(null);
  const [rides, setRides] = useState<RidesProgress>(ridesProgress());
  const [called, setCalled] = useState('');
  const [checked, setChecked] = useState('');                                      // which folder the check shown was run on
  const [checkedIn, setCheckedIn] = useState<StorageService | undefined>();        // that folder's service, when only a Mac can use it
  const [pending, setPending] = useState<FolderStore | null>(null);               // a folder chosen on a Mac that an iPhone or iPad cannot join, not yet taken up
  useEffect(() => watchRides(setRides), []);
  useEffect(() => { void deviceName().then(setCalled); }, []);                       // a setting opened to read about, not yet chosen
  const look = () => { void deviceVia().then(setVia); void folderState().then(setSt); void getSetting<DeviceSyncState | null>('deviceSync', null).then(setNote); };
  useEffect(() => { look(); return onDeviceSync(look); }, []);
  const device = thisDevice();
  const Device = device.replace(/^t/, 'T');
  // A device on the note with no Intervals.icu connection is, to the rider, simply off.
  const eff: DeviceVia = via === 'note' && !connected ? 'off' : via;
  const open = show ?? eff;
  const done = async (work: () => Promise<void>) => { setBusy(true); setMsg(null); try { await work(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); look(); onChanged(); notify(); } };

  /** On the Mac app, a folder an iPhone or iPad cannot join is said so before it is taken up (10 Dec 2026). */
  const warnFirst = (store: FolderStore) => appKind() === 'mac' && !!macOnly(store);
  /** Choose the folder: check it, save a backup first, then switch to it. A folder that fails its check is not used. */
  const choose = () => done(async () => {
    const store = await chooseFolder();
    if (!store) return;
    if (warnFirst(store)) { setPending(store); return; }
    await takeUp(store);
  });
  /** The rider has seen that an iPhone or iPad cannot join this folder, and goes on. */
  const goOn = () => done(async () => { const store = pending; setPending(null); if (store) await takeUp(store); });
  /**
   * A folder chosen and not used: let go of it (15 Dec 2026; on iPhone and iPad too from 18 Dec 2026). A device already
   * in step keeps the folder it had and stays in step through it; the words say which.
   */
  const letGo = async (store: FolderStore): Promise<string> => {
    await notTakenUp(store);
    if ((await deviceVia()) !== 'folder') return 'Nothing was switched on.';
    const held = await heldFolder();
    return `${Device} is still kept in step through your Antogo folder${held ? `: ${await held.label()}` : ''}.`;
  };
  /** Not this folder: let go of it, and choose again (or not). */
  const notThis = (again: boolean) => done(async () => {
    const was = pending;
    setPending(null);
    const left = was ? await letGo(was) : 'Nothing was switched on.';
    const store = again ? await chooseFolder() : null;
    if (store && warnFirst(store)) { setPending(store); return; }
    if (store) { await takeUp(store); return; }
    setMsg({ ok: true, text: `The folder you chose was not used. ${left}` });
  });
  const takeUp = async (chosenStore: FolderStore) => {
    const steps = await folderCheck(chosenStore);
    setCheck(steps); setChecked(await chosenStore.label()); setCheckedIn(macOnly(chosenStore));
    if (steps.some((s) => !s.ok && s.step !== 'others')) { const left = await letGo(chosenStore); setMsg({ ok: false, text: `The folder you chose did not pass its check, so it was not used. ${left === 'Nothing was switched on.' ? '' : `${left} `}What failed is listed below.` }); return; }
    const first = !(await folderState()).joined;
    if (first) {
      const before = await getSetting<string | null>('lastBackup', null);
      await downloadBackup();
      const after = await getSetting<string | null>('lastBackup', null);
      if (!after || after === before) { await letGo(chosenStore); setMsg({ ok: false, text: `A backup of ${device} must be saved before your Antogo folder is first used, and it was not saved. Nothing was switched on. Choose your Antogo folder again when you are ready to save the backup.` }); return; }
    }
    const store = await takeUpFolder(chosenStore);
    const s = await chooseWay('folder', { store, credentials: await credentials() });
    setShow(null);
    setMsg({ ok: true, text: `${first ? `A backup of ${device} was saved first. ` : ''}${s?.arriving?.length && !s.joined ? 'Your other devices’ files are in your Antogo folder but have not arrived here yet. Nothing has been combined: see below.' : s?.waiting ? 'Your Antogo folder already holds your other devices’ data. Nothing has been combined: see below.' : s?.fault ? faultWords(s.fault.kind) : `${Device} is now kept in step through your Antogo folder${s?.label ? `: ${s.label}` : ''}.`}` });
  };
  const round = (o: { join?: boolean; allowRemovals?: boolean } = {}) => done(async () => {
    const store = await heldFolder();
    if (!store) { setMsg({ ok: false, text: 'This device no longer has access to your Antogo folder. Choose your Antogo folder again.' }); return; }
    const s = await folderRound(store, o);
    afterRound(store, s);
    if (s.fault) setMsg({ ok: false, text: faultWords(s.fault.kind) });
  });
  const recheck = () => done(async () => { const store = await heldFolder(); if (store) { setCheck(await folderCheck(store)); setChecked(await store.label()); setCheckedIn(macOnly(store)); } });
  /** Try another folder with the check only: the folder in use is untouched, and only the check's own small file is written there. */
  const checkOther = () => done(async () => { const store = await chooseFolderToCheck(); if (!store) return; setCheck(await folderCheck(store)); setChecked(await store.label()); setCheckedIn(macOnly(store)); setMsg({ ok: true, text: `That was a check only. ${Device} is still kept in step as it was; nothing but the check's own small file was written to the folder you chose.` }); });
  // A name left as it was shown (what the device is) is not saved as one the rider gave (10 Dec 2026).
  const rename = () => done(async () => { const name = called.trim(); await setSetting(DEVICE_NAME, name && name !== deviceDefaultName() ? name : null); setCalled(await deviceName()); if (eff === 'folder') { const store = await heldFolder(); if (store) await folderRound(store); } });
  const allow = () => done(async () => { if (await allowAgain()) { const store = await heldFolder(); if (store) await folderRound(store); } else setMsg({ ok: false, text: 'This browser was not allowed to open your Antogo folder. Press “Allow this browser again” to try once more.' }); });
  const off = () => done(async () => { await chooseWay('off'); setShow(null); setCheck(null); setMsg({ ok: true, text: `${Device} now stands alone, with everything it holds. Nothing in your Antogo folder or on your other devices was changed.` }); });
  const toNote = () => done(async () => { await chooseWay('note', { credentials: await credentials() }); setShow(null); setCheck(null); });

  const others = (st.devices ?? []);
  const pv = st.waiting ? previewWords(st.waiting, device) : null;
  return (
    <div class="stepways">
      <p class="muted small" style="margin-bottom:10px"><b>Keeping your devices in step.</b> Each copy of {APP_SHORT_NAME} (on a phone, a tablet, a computer) keeps everything of its own and works with no connection. To have a change on one reach the others, choose one way here, the same on each device.</p>
      <div class="seg" role="radiogroup" aria-label="Keep my devices in step" style="margin-bottom:12px">
        <button role="radio" aria-checked={open === 'off'} class={open === 'off' ? 'on' : ''} onClick={() => setShow('off')} disabled={busy}>Off</button>
        <button role="radio" aria-checked={open === 'folder'} class={open === 'folder' ? 'on' : ''} onClick={() => setShow('folder')} disabled={busy}>Antogo folder</button>
        {connected && <button role="radio" aria-checked={open === 'note'} class={open === 'note' ? 'on' : ''} onClick={() => setShow('note')} disabled={busy}>Through Intervals.icu</button>}
      </div>

      {open === 'off' && eff === 'off' && !connected && <p class="small" style="margin-bottom:12px"><b>Off:</b> {device} stands alone. What is on it stays on it; nothing is read from or written to your other devices. Move data between devices with a backup file: Settings, Backup and restore.</p>}
      {open === 'off' && eff !== 'off' && <div class="panel" style="margin-bottom:12px"><p class="small" style="margin:0 0 8px">Switch off? {Device} keeps everything it holds and stops hearing from your other devices. Nothing in {eff === 'folder' ? 'your Antogo folder' : 'your Intervals.icu account'} is changed.</p><button class="btn sm" onClick={off} disabled={busy}>{eff === 'folder' ? 'Stop using your Antogo folder' : 'Switch off on this device'}</button> <button class="btn sm quiet" onClick={() => setShow(null)} disabled={busy}>Leave it as it is</button></div>}

      {open === 'folder' && (<>
        {pending && macOnly(pending) && (
          <div class="panel accent" style="margin-bottom:12px" role="alertdialog" aria-label="Before the folder you chose is used">
            <b>An iPhone or iPad cannot use the folder you chose</b>
            <p class="muted small" style="margin:4px 0 10px">{macOnlyWords(macOnly(pending)!)} Nothing has been switched on yet.</p>
            <div class="row wrap">
              <button class="btn sm" onClick={goOn} disabled={busy}>Use this folder anyway</button>
              <button class="btn primary sm" onClick={() => notThis(true)} disabled={busy}>Choose another folder…</button>
              <button class="btn sm quiet" onClick={() => notThis(false)} disabled={busy}>Not now</button>
            </div>
          </div>
        )}
        {eff !== 'folder' && (<>
          <p class="small" style="margin-bottom:8px">{pickFolderWords(storagePlace(appKind()))} After that there is nothing to press. Your Antogo folder holds your profile, plan, calendar, settings, day notes and corrections, what your coach has written, your activities' original files with their routes, and your daily body readings, all as files that {APP_SHORT_NAME} does not encrypt; <b>never your keys</b>. {Device} still keeps everything itself: your Antogo folder is one more copy, never the only one. {APP_SHORT_NAME} and its makers hold nothing.</p>
          {whyNoFolder()
            ? <p class="small" style="margin-bottom:12px;color:var(--warn)">{whyNoFolder()}</p>
            : <><p class="muted small" style="margin-bottom:8px">The folder you choose is checked first, and a backup of {device} is saved before anything is combined. That backup file contains your keys in plain text, so keep it where you keep passwords.{eff === 'note' ? ` ${Device} then stops using the saved copy in Intervals.icu, which is left as it is, and your other devices are told to choose your Antogo folder too.` : ''}</p>
              <button class="btn primary sm" onClick={choose} disabled={busy} style="margin-bottom:12px">Choose your Antogo folder…</button></>}
        </>)}
        {eff === 'folder' && (<>
          {pv ? (
            <div class="panel accent" style="margin-bottom:12px">
              <b>Your Antogo folder already holds your other devices’ data</b>
              <p class="muted small" style="margin:4px 0 6px">From {st.waiting!.devices.map((d) => `${deviceWords(d)} (${ago(d.at)})`).join(', ')}. Nothing has been combined. If {device} joins:</p>
              <ul class="small" style="margin:0 0 10px 18px"><li>{pv.here}</li>{pv.removed && <li>{pv.removed}</li>}<li>{pv.there}</li><li>Where both hold the same thing, the newer version is kept.</li></ul>
              <div class="row wrap">
                <button class="btn primary sm" onClick={() => round({ join: true })} disabled={busy}>Keep this device in step</button>
                <button class="btn sm" onClick={off} disabled={busy}>Keep this device separate</button>
              </div>
              <p class="muted small" style="margin:8px 0 0">To start {device} from a backup file instead, keep it separate, restore the file below, and then choose your Antogo folder again.</p>
            </div>
          ) : st.arriving?.length && !st.joined ? (
            <div class="panel accent" style="margin-bottom:12px">
              <b>Waiting for your other devices’ files to arrive</b>
              <p class="muted small" style="margin:4px 0 10px">Your Antogo folder holds files from your other devices, but your storage service has not delivered them to {device} yet (from {devicesWords(st.arriving.map((f) => ({ id: f.replace(/\.json$/i, '') })))}). Nothing has been combined. It usually takes under a minute; then you are shown what joining would do.</p>
              <button class="btn sm" onClick={() => round()} disabled={busy}>Read again</button>
            </div>
          ) : (
            <p class="small" style="margin-bottom:8px"><b>Connected to your Antogo folder{st.label ? `: ${st.label}` : ''}.</b> {st.last ? `Last combined ${new Date(st.last).toLocaleString()}.` : 'Not combined yet.'} {others.length ? `Your other devices there: ${others.map((d) => `${deviceWords(d)}, last wrote ${ago(d.at)}`).join('; ')}.` : (st.problems ?? []).some((p) => p.kind === 'arriving') ? 'Another device’s file is here but has not fully arrived yet.' : 'No other device uses your Antogo folder yet. On each of them, choose the same folder that you chose here.'}</p>
          )}
          {st.fault && <p class="small" style={`margin-bottom:8px;color:var(--${st.fault.kind === 'arriving' ? 'warn' : 'bad'})`}>{faultWords(st.fault.kind)}{st.fault.kind === 'permission' && folderWay() === 'browser' ? <> <button class="btn sm" onClick={allow} disabled={busy}>Allow this browser again</button></> : null}</p>}
          {(st.problems ?? []).map((p) => <p key={p.file} class="small" style="margin-bottom:6px;color:var(--warn)">{problemWords(p)}</p>)}
          {st.held && (
            <div class="panel accent" style="margin-bottom:12px">
              <b>Remove these from {device}?</b>
              <p class="muted small" style="margin:4px 0 10px">Another device deleted {thingsWords(st.held.removed)}. That is more than a few at once, so nothing has been removed here until you say.</p>
              <div class="row wrap"><button class="btn sm" onClick={() => round({ allowRemovals: true })} disabled={busy}>Remove them here too</button><button class="btn sm quiet" onClick={() => setMsg({ ok: true, text: 'Nothing was removed. This is asked again at the next round; to keep them for good, switch this device off and restore them on the other.' })} disabled={busy}>Not now</button></div>
            </div>
          )}
          {!pv && !(st.arriving?.length && !st.joined) && <div class="row wrap" style="margin-bottom:12px">
            <button class="btn" onClick={() => round()} disabled={busy}>Sync now</button>
            <button class="btn quiet" onClick={recheck} disabled={busy}>Check your Antogo folder</button>
            <button class="btn quiet" onClick={choose} disabled={busy}>Choose a different folder…</button>
          </div>}
          {!pv && st.joined && (
            <p class="small" role="status" style={`margin-bottom:12px${rides.fault ? ';color:var(--bad)' : ''}`}>
              <b>Your activities.</b> {rides.fault ? `Your activities have stopped moving for now. ${rides.fault} ${APP_SHORT_NAME} tries again at the next round.`
                : rides.running ? `Working through them: ${rides.toSend} still to put in your Antogo folder, ${rides.toTake} still to take in. This carries on in the background.`
                : `${rides.waiting ? `${rides.waiting} listed but not yet delivered by your storage service; they are taken in as they arrive. ` : 'Up to date. '}${ridesLast(rides.last)}`}
            </p>
          )}
        </>)}
        {check && (
          <div class="panel" style="margin-bottom:12px" role="status" aria-label="Folder check">
            <b>Folder check, on {device}{checked ? `: ${checked}` : ''}</b>
            <ul class="small" style="margin:6px 0 0;padding:0;list-style:none">{check.map((c) => <li key={c.step} style="margin-bottom:3px"><span aria-hidden="true" style={`color:var(--${c.ok ? 'good' : 'bad'});font-weight:700`}>{c.ok ? '✓' : '✗'}</span> <span class="sr-only">{c.ok ? 'Passed: ' : 'Failed: '}</span>{c.words}</li>)}</ul>
            {checkedIn && appKind() === 'mac' && <p class="small" style="margin:8px 0 0;color:var(--warn)">{macOnlyWords(checkedIn)}</p>}
          </div>
        )}
      </>)}

      {open === 'note' && eff !== 'note' && connected && (
        <div class="panel" style="margin-bottom:12px">
          <p class="small" style="margin:0 0 8px"><b>Through Intervals.icu, the earlier way.</b> {APP_SHORT_NAME} keeps a private saved copy in your own Intervals.icu account. It holds {NOTE_HOLDS}. It never holds your rides, their files, your daily readings or your keys. Your Antogo folder carries more and needs no account anywhere. This way is kept for now and will be removed.</p>
          <button class="btn sm" onClick={toNote} disabled={busy}>Use Intervals.icu on this device</button> <button class="btn sm quiet" onClick={() => setShow(null)} disabled={busy}>Leave it as it is</button>
        </div>
      )}
      {eff === 'note' && note?.moved && (
        <div class="panel accent" style="margin-bottom:12px">
          <b>Another of your devices now uses your Antogo folder</b>
          <p class="muted small" style="margin:4px 0 10px">{deviceWordsFirst({ id: note.moved.device, name: note.moved.name })} switched to your Antogo folder {ago(note.moved.at)}. {Device} has taken in what the saved copy held and no longer writes it, so your devices cannot drift apart. To be in step again, choose the same folder here that you chose on your other devices.</p>
          <button class="btn primary sm" onClick={() => setShow('folder')} disabled={busy}>Use your Antogo folder</button>
        </div>
      )}
      {open === 'folder' && !whyNoFolder() && (
        <div class="row wrap" style="margin-bottom:12px;gap:8px;align-items:center">
          <label class="small" for="device-name">This device is called</label>
          <input id="device-name" style="max-width:220px" value={called} onInput={(e) => setCalled((e.target as HTMLInputElement).value)} onBlur={rename} maxLength={40} />
          <button class="btn quiet sm" onClick={checkOther} disabled={busy}>Check another folder…</button>
        </div>
      )}
      {msg && <p class="small" role="status" style={`margin-bottom:12px;color:var(--${msg.ok ? 'good' : 'bad'})`}>{msg.text}</p>}
      {connected && eff !== 'folder' && open !== 'folder' && children}
    </div>
  );
}
