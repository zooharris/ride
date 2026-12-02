import { useEffect, useState } from 'preact/hooks';
import { APP_SHORT_NAME } from '../appName';
import { downloadBackup } from '../data/backup';
import { getSetting } from '../data/db';
import { deviceVia, onDeviceSync, type DeviceSyncState, type DeviceVia } from '../data/devicesync';
import { allowAgain, chooseFolder, folderWay, forgetFolder, heldFolder, whyNoFolder } from '../data/folder/hold';
import type { FolderStore } from '../data/folder/store';
import { folderCheck, folderRound, folderState, type CheckStep, type FolderState } from '../data/folderSync';
import { chooseWay } from '../data/inStep';
import type { IntervalsCredentials } from '../sync/intervals';
import { thisDevice } from '../shell';
import { notify } from './store';
import { ago, faultWords, previewWords, problemWords, thingsWords } from './stepWords';

/**
 * "Keep my devices in step" (2 Dec 2026): one choice with three settings. Off: this device stands alone. Through a
 * folder: a folder in cloud storage the rider already has, the same one chosen on each device. Through Intervals.icu:
 * the earlier way, kept for now for a rider who has connected Intervals.icu; it carries the plan, calendar and
 * settings only. Choosing one switches the others off on this device.
 */
export function StepWays({ connected, credentials, onChanged, children }: { connected: boolean; credentials: () => Promise<IntervalsCredentials | null>; onChanged: () => void; children?: preact.ComponentChildren }) {
  const [via, setVia] = useState<DeviceVia>('off');
  const [st, setSt] = useState<FolderState>({});
  const [note, setNote] = useState<DeviceSyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [check, setCheck] = useState<CheckStep[] | null>(null);
  const [show, setShow] = useState<DeviceVia | null>(null);                       // a setting opened to read about, not yet chosen
  const look = () => { void deviceVia().then(setVia); void folderState().then(setSt); void getSetting<DeviceSyncState | null>('deviceSync', null).then(setNote); };
  useEffect(() => { look(); return onDeviceSync(look); }, []);
  const device = thisDevice();
  const Device = device.replace(/^t/, 'T');
  // A device on the note with no Intervals.icu connection is, to the rider, simply off.
  const eff: DeviceVia = via === 'note' && !connected ? 'off' : via;
  const open = show ?? eff;
  const done = async (work: () => Promise<void>) => { setBusy(true); setMsg(null); try { await work(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); look(); onChanged(); notify(); } };

  /** Choose the folder: check it, save a backup first, then switch to it. A folder that fails its check is not used. */
  const choose = () => done(async () => {
    let store: FolderStore | null;
    store = await chooseFolder();
    if (!store) return;
    const steps = await folderCheck(store);
    setCheck(steps);
    if (steps.some((s) => !s.ok && s.step !== 'others')) { await forgetFolder(); setMsg({ ok: false, text: 'That folder did not pass its check, so it was not used. What failed is listed below.' }); return; }
    const first = !(await folderState()).joined;
    if (first) {
      const before = await getSetting<string | null>('lastBackup', null);
      await downloadBackup();
      const after = await getSetting<string | null>('lastBackup', null);
      if (!after || after === before) { await forgetFolder(); setMsg({ ok: false, text: `A backup of ${device} is saved before a folder is first used, and it was not saved. Nothing was switched on. Choose the folder again when you are ready to save the backup.` }); return; }
    }
    const s = await chooseWay('folder', { store, credentials: await credentials() });
    setShow(null);
    setMsg({ ok: true, text: `${first ? `A backup of ${device} was saved first. ` : ''}${s?.waiting ? 'The folder already holds your other devices’ data. Nothing has been combined: see below.' : s?.fault ? faultWords(s.fault.kind, s.label) : `${Device} is now kept in step through ${s?.label ?? 'the folder'}.`}` });
  });
  const round = (o: { join?: boolean; allowRemovals?: boolean } = {}) => done(async () => {
    const store = await heldFolder();
    if (!store) { setMsg({ ok: false, text: 'No folder is held on this device. Choose it again.' }); return; }
    const s = await folderRound(store, o);
    if (s.fault) setMsg({ ok: false, text: faultWords(s.fault.kind, s.label) });
  });
  const recheck = () => done(async () => { const store = await heldFolder(); if (store) setCheck(await folderCheck(store)); });
  const allow = () => done(async () => { if (await allowAgain()) { const store = await heldFolder(); if (store) await folderRound(store); } else setMsg({ ok: false, text: 'The browser was not allowed into the folder.' }); });
  const off = () => done(async () => { await chooseWay('off'); setShow(null); setCheck(null); setMsg({ ok: true, text: `${Device} now stands alone, with everything it holds. Nothing in the folder or in your other devices was changed.` }); });
  const toNote = () => done(async () => { await chooseWay('note', { credentials: await credentials() }); setShow(null); setCheck(null); });

  const others = (st.devices ?? []);
  const pv = st.waiting ? previewWords(st.waiting, device) : null;
  return (
    <div class="stepways">
      <p class="muted small" style="margin-bottom:10px"><b>Keeping your devices in step.</b> Each copy of {APP_SHORT_NAME} (on a phone, a tablet, a computer) keeps everything of its own and works with no connection. To have a change on one reach the others, choose one way here, the same on each device.</p>
      <div class="seg" role="radiogroup" aria-label="Keep my devices in step" style="margin-bottom:12px">
        <button role="radio" aria-checked={open === 'off'} class={open === 'off' ? 'on' : ''} onClick={() => setShow('off')} disabled={busy}>Off</button>
        <button role="radio" aria-checked={open === 'folder'} class={open === 'folder' ? 'on' : ''} onClick={() => setShow('folder')} disabled={busy}>Through a folder</button>
        {connected && <button role="radio" aria-checked={open === 'note'} class={open === 'note' ? 'on' : ''} onClick={() => setShow('note')} disabled={busy}>Through Intervals.icu</button>}
      </div>

      {open === 'off' && eff === 'off' && !connected && <p class="small" style="margin-bottom:12px"><b>Off:</b> {device} stands alone. What is on it stays on it; nothing is read from or written to your other devices. Move data between devices with the backup file below.</p>}
      {open === 'off' && eff !== 'off' && <div class="panel" style="margin-bottom:12px"><p class="small" style="margin:0 0 8px">Switch off? {Device} keeps everything it holds and stops hearing from your other devices. Nothing in {eff === 'folder' ? 'the folder' : 'your Intervals.icu account'} is changed.</p><button class="btn sm" onClick={off} disabled={busy}>Switch off on this device</button> <button class="btn sm quiet" onClick={() => setShow(null)} disabled={busy}>Leave it as it is</button></div>}

      {open === 'folder' && (<>
        {eff !== 'folder' && (<>
          <p class="small" style="margin-bottom:8px">Pick a folder in cloud storage you already have (iCloud Drive, Dropbox, OneDrive, Google Drive), and pick the same folder on each device. After that there is nothing to press. The folder holds your plan, calendar, settings and corrections; <b>never your keys</b>. {Device} still keeps everything itself: the folder is one more copy, never the only one. {APP_SHORT_NAME} and its makers hold nothing.</p>
          {whyNoFolder()
            ? <p class="small" style="margin-bottom:12px;color:var(--warn)">{whyNoFolder()}</p>
            : <><p class="muted small" style="margin-bottom:8px">When you choose, the folder is checked first, and a backup of {device} is saved before anything is combined.{eff === 'note' ? ` ${Device} then stops using the saved copy in Intervals.icu, which is left as it is, and your other devices are told to choose the same folder.` : ''}</p>
              <button class="btn primary sm" onClick={choose} disabled={busy} style="margin-bottom:12px">Choose the folder…</button></>}
        </>)}
        {eff === 'folder' && (<>
          {pv ? (
            <div class="panel accent" style="margin-bottom:12px">
              <b>This folder already holds your other devices’ data</b>
              <p class="muted small" style="margin:4px 0 6px">From {st.waiting!.devices.map((d) => `${d.id} (${ago(d.at)})`).join(', ')}. Nothing has been combined. If {device} joins:</p>
              <ul class="small" style="margin:0 0 10px 18px"><li>{pv.here}</li>{pv.removed && <li>{pv.removed}</li>}<li>{pv.there}</li><li>Where both hold the same thing, the newer version is kept.</li></ul>
              <div class="row wrap">
                <button class="btn primary sm" onClick={() => round({ join: true })} disabled={busy}>Keep this device in step</button>
                <button class="btn sm" onClick={off} disabled={busy}>Keep this device separate</button>
              </div>
              <p class="muted small" style="margin:8px 0 0">To start {device} from a backup file instead, keep it separate, restore the file below, then choose the folder again.</p>
            </div>
          ) : (
            <p class="small" style="margin-bottom:8px"><b>In step through {st.label ?? 'a folder'}.</b> {st.last ? `Last combined ${new Date(st.last).toLocaleString()}.` : 'Not combined yet.'} {others.length ? `Your other devices there: ${others.map((d) => `${d.id}, last wrote ${ago(d.at)}`).join('; ')}.` : 'No other device has joined this folder yet: choose the same folder on each.'}</p>
          )}
          {st.fault && <p class="small" style={`margin-bottom:8px;color:var(--${st.fault.kind === 'arriving' ? 'warn' : 'bad'})`}>{faultWords(st.fault.kind, st.label)}{st.fault.kind === 'permission' && folderWay() === 'browser' ? <> <button class="btn sm" onClick={allow} disabled={busy}>Allow this browser again</button></> : null}</p>}
          {(st.problems ?? []).map((p) => <p key={p.file} class="small" style="margin-bottom:6px;color:var(--warn)">{problemWords(p)}</p>)}
          {st.held && (
            <div class="panel accent" style="margin-bottom:12px">
              <b>Remove these from {device}?</b>
              <p class="muted small" style="margin:4px 0 10px">Another device deleted {thingsWords(st.held.removed)}. That is more than a few at once, so nothing has been removed here until you say.</p>
              <div class="row wrap"><button class="btn sm" onClick={() => round({ allowRemovals: true })} disabled={busy}>Remove them here too</button><button class="btn sm quiet" onClick={() => setMsg({ ok: true, text: 'Nothing was removed. This is asked again at the next round; to keep them for good, switch this device off and restore them on the other.' })} disabled={busy}>Not now</button></div>
            </div>
          )}
          {!pv && <div class="row wrap" style="margin-bottom:12px">
            <button class="btn" onClick={() => round()} disabled={busy}>Sync now</button>
            <button class="btn quiet" onClick={recheck} disabled={busy}>Check this folder</button>
            <button class="btn quiet" onClick={choose} disabled={busy}>Choose a different folder…</button>
          </div>}
        </>)}
        {check && (
          <div class="panel" style="margin-bottom:12px" role="status" aria-label="The folder check">
            <b>The folder check, on {device}</b>
            <ul class="small" style="margin:6px 0 0;padding:0;list-style:none">{check.map((c) => <li key={c.step} style="margin-bottom:3px"><span aria-hidden="true" style={`color:var(--${c.ok ? 'good' : 'bad'});font-weight:700`}>{c.ok ? '✓' : '✗'}</span> <span class="sr-only">{c.ok ? 'Passed: ' : 'Failed: '}</span>{c.words}</li>)}</ul>
          </div>
        )}
      </>)}

      {open === 'note' && eff !== 'note' && connected && (
        <div class="panel" style="margin-bottom:12px">
          <p class="small" style="margin:0 0 8px"><b>Through Intervals.icu, the earlier way.</b> {APP_SHORT_NAME} keeps a private saved copy in your own Intervals.icu account. It carries your plan, calendar, settings and corrections only: never your rides or their files, and it cannot serve Antogo Ride. A folder carries more and needs no account anywhere. This way is kept for now and will be removed.</p>
          <button class="btn sm" onClick={toNote} disabled={busy}>Use Intervals.icu on this device</button> <button class="btn sm quiet" onClick={() => setShow(null)} disabled={busy}>Leave it as it is</button>
        </div>
      )}
      {eff === 'note' && note?.moved && (
        <div class="panel accent" style="margin-bottom:12px">
          <b>Another of your devices has moved to a folder</b>
          <p class="muted small" style="margin:4px 0 10px">{note.moved.device} switched to keeping in step through a folder {ago(note.moved.at)}. {Device} has taken in what the saved copy held and no longer writes it, so your devices cannot drift apart. Choose the same folder here to be in step again.</p>
          <button class="btn primary sm" onClick={() => setShow('folder')} disabled={busy}>Through a folder</button>
        </div>
      )}
      {msg && <p class="small" role="status" style={`margin-bottom:12px;color:var(--${msg.ok ? 'good' : 'bad'})`}>{msg.text}</p>}
      {connected && eff !== 'folder' && open !== 'folder' && children}
    </div>
  );
}
