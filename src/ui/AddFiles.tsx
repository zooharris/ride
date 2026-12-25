import { useEffect, useRef, useState } from 'preact/hooks';
import { cancelImport, cutShort, cutShortWords, importFiles, UPLOAD_IMPORTS, watchImport, type ImportBatch, type ImportState } from '../import/importer';
import { devicePeriods, ftpScoring, readHistory } from '../data/thresholds';
import { ftpNotKnownForDay } from '../engine/known';
import { numberChecks } from '../engine/numberChecks';
import { today } from '../engine/load';
import { setHistoryEntry, useDeviceBefore } from '../sync/records';
import { cleanNumberText } from './NumberBox';
import { FTP_HISTORY } from '../engine/thresholdCtx';
import { dayWords, firstEntry, importFtpWords, type Period } from '../engine/thresholdHistory';
import { watchChangeOver, type ChangeOverState } from '../sync/ownService';
import { APP_SHORT_NAME } from '../appName';
import { db, getSetting, riderProfile, setSetting } from '../data/db';
import { credentials } from '../sync/syncService';
import { notify } from './store';
import { toast } from './Toast';
import { MATCHED } from './dataWords';
import { useDialog } from './useDialog';

/**
 * Add activity files (Stage 1, 22 Nov 2026): bring in one file, many, a folder, or a device maker's whole-account
 * export. An activity already here is never added twice. The import carries on in the background if the sheet is
 * closed; opening it again shows where it has got.
 */
export function AddFilesButton({ label = 'Add activity files', primary = false }: { label?: string; primary?: boolean }) {
  return <button class={`btn sm${primary ? ' primary' : ''}`} onClick={openAddFiles}>{label}</button>;
}

/**
 * The sheet belongs to the app and not to the button that opened it (24 Dec 2026). On a first import the button stood on
 * the empty Activities page, which went as soon as the first rides came in, and took the sheet with it.
 */
let shown = false;
const watchers = new Set<(open: boolean) => void>();
const show = (open: boolean) => { shown = open; watchers.forEach((w) => w(open)); };
export const openAddFiles = (): void => show(true);
export function AddFilesHost() {
  const [open, setOpen] = useState(shown);
  useEffect(() => { watchers.add(setOpen); setOpen(shown); return () => { watchers.delete(setOpen); }; }, []);
  return open ? <AddFilesSheet onClose={() => show(false)} /> : null;
}

function AddFilesSheet({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<ImportState>({ running: false, done: 0, total: 0 });
  const [connected, setConnected] = useState(false);
  const [upload, setUpload] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  useEffect(() => watchImport(setSt), []);
  useEffect(() => {
    void credentials().then((c) => setConnected(!!c)).catch(() => {});
    void getSetting<boolean>(UPLOAD_IMPORTS, false).then(setUpload);
  }, []);
  const go = async (list: FileList | null) => {
    if (!list?.length) return;
    try { await importFiles([...list], notify); }
    catch (e) { toast({ ok: false, text: `Stopped: ${(e as Error).message} What arrived is kept.` }); }
  };
  const r = st.result;
  // Part E (22 Nov 2026): files that carry a device's FTP settings. The summary says what they say and what each new ride was scored with.
  const [ftpSays, setFtpSays] = useState<{ found?: string; used: string } | null>(null);
  const box = useDialog(onClose);
  const [work, setWork] = useState<ChangeOverState>({ running: false, done: 0, total: 0 });
  // A run that the app's closing cut short is said here until the rest is in.
  const [short, setShort] = useState<ImportBatch | undefined>(undefined);
  useEffect(() => { void cutShort().then(setShort).catch(() => {}); }, [st.running]);
  useEffect(() => watchChangeOver(setWork), []);
  useEffect(() => {
    if (!r?.ftpFound) { setFtpSays(null); return; }
    void Promise.all([ftpScoring(), readHistory(FTP_HISTORY)]).then(([sc, h]) => setFtpSays(importFtpWords(r.ftpFound!, sc, h, APP_SHORT_NAME)));
  }, [r?.ftpFound]);
  return (
    <div class="modal-bg" onClick={onClose}>
      <div class="modal" style="max-width:560px" ref={box} role="dialog" aria-label="Add activity files" onClick={(e) => e.stopPropagation()}>
        <h2 style="margin:0 0 8px">Add activity files</h2>
        <p class="small muted" style="margin:0 0 10px">Bring in activities straight from their files: .fit (also zipped), .tcx or .gpx, from any device or app, one at a time or years at once. A whole-account export from your device's maker (Garmin's, for one) can be chosen as it came, as one .zip: its activities and its daily wellness (sleep, HRV, resting heart rate) come in together. {MATCHED} Antogo then keeps the file with the activity already here, and works out every number from it.</p>
        {!st.running && (
          <div class="row wrap" style="gap:8px">
            <button class="btn primary" onClick={() => files.current?.click()}>Choose files</button>
            <button class="btn" onClick={() => folder.current?.click()}>Choose a folder</button>
            <input ref={files} type="file" multiple accept=".fit,.gz,.zip,.tcx,.gpx,.json,application/zip,application/octet-stream" style="display:none" aria-label="Activity files" onChange={(e) => { void go((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = ''; }} />
            <input ref={folder} type="file" multiple {...{ webkitdirectory: '' }} style="display:none" aria-label="A folder of activity files" onChange={(e) => { void go((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = ''; }} />
          </div>
        )}
        {connected && !st.running && (
          <label class="row small" style="gap:8px;margin-top:12px;cursor:pointer;align-items:flex-start">
            <input type="checkbox" checked={upload} onChange={() => { const v = !upload; setUpload(v); void setSetting(UPLOAD_IMPORTS, v); }} />
            <span>Also add files I bring in to my Intervals.icu <span class="faint">(off unless you turn it on; they're in Antogo either way)</span></span>
          </label>
        )}
        {st.running && (
          <div style="margin-top:10px">
            <div class="ws-track"><div class="ws-fill" style={`width:${st.scoring ? (work.running && work.total ? (work.done / work.total) * 100 : 3) : st.total ? (st.done / st.total) * 100 : 3}%`} /></div>
            <p class="faint small" style="margin:6px 0 8px" aria-live="polite">{st.scoring ? `Every file is read. Working out the new activities${work.running && work.total ? `: ${work.done} of ${work.total}` : ''}…` : st.total ? `Reading ${st.done} of ${st.total}…` : 'Opening the files…'} You can close this and keep using {APP_SHORT_NAME}, as long as {APP_SHORT_NAME} itself stays open.</p>
            {!st.scoring && <button class="btn quiet sm" onClick={cancelImport}>Stop here</button>}
          </div>
        )}
        {short && !st.running && <p class="small import-short" style="margin:12px 0 0">{cutShortWords(short, APP_SHORT_NAME)}</p>}
        {r && !st.running && (
          <div class="panel import-result" style="margin-top:12px" aria-live="polite">
            <p class="small" style="margin:0"><b>{r.added}</b> new {r.added === 1 ? 'activity' : 'activities'}{r.already ? `, ${r.already} already here (their files are now kept with them)` : ''}{r.wellnessDays ? `, ${r.wellnessDays} ${r.wellnessDays === 1 ? 'day' : 'days'} of wellness added or filled in` : ''}.</p>
            {r.stopped && <p class="small" style="margin:4px 0 0">You stopped after {r.stopped.read.toLocaleString('en-US')} of {r.stopped.of.toLocaleString('en-US')} files. To bring in the rest, choose the same files again; what is already here is passed over.</p>}
            {r.notActivities > 0 && <p class="faint small" style="margin:4px 0 0">{r.notActivities.toLocaleString()} other device {r.notActivities === 1 ? 'file was' : 'files were'} passed over: the device's own records that aren't activities (daily monitoring, settings and the like).</p>}
            {r.added > 0 && !st.error && <p class="faint small" style="margin:4px 0 0">{r.added === 1 ? 'It has been worked out.' : 'All of them have been worked out.'}</p>}
            {r.ftpFound && ftpSays && (
              <div class="import-ftp">
                {ftpSays.found && <p class="small" style="margin:0"><b>{ftpSays.found}</b></p>}
                <p class="small muted" style="margin:4px 0 0">{ftpSays.used} A ride's page says what was used, and any one ride can be corrected there.</p>
                {r.ftpFound.differ > 0 && <a class="btn sm" style="margin-top:8px" href="#/settings?open=ftp-history" onClick={onClose}>Open my FTP history</a>}
              </div>
            )}
            {r.batchId && <p class="faint small" style="margin:4px 0 0">Not what you expected? Settings, History lists this under "Brought in from files", with Undo.</p>}
            {r.unreadable.length > 0 && (
              <details style="margin-top:6px"><summary class="small">{r.unreadable.length} couldn't be read</summary>
                <ul class="faint small" style="margin:4px 0 0;padding-left:18px">{r.unreadable.slice(0, 50).map((u) => <li key={u.name}>{u.name}: {u.why}</li>)}</ul></details>
            )}
            {r.notRead.length > 0 && (
              <details style="margin-top:6px"><summary class="small">{r.notRead.length} other {r.notRead.length === 1 ? 'file' : 'files'} not used</summary>
                <p class="faint small" style="margin:4px 0">Files that aren't activities, or wellness files this app doesn't recognize. Nothing was guessed from them.</p>
                <ul class="faint small" style="margin:4px 0 0;padding-left:18px">{r.notRead.slice(0, 50).map((n) => <li key={n}>{n}</li>)}</ul></details>
            )}
          </div>
        )}
        {!st.running && <FtpThen onLeave={onClose} />}
        {st.error && <p class="small" style="color:var(--bad);margin-top:10px">{st.error}</p>}
        <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn quiet" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}

/**
 * The one question bringing files in can raise (24 Dec 2026), asked once for all the rides it touches: rides from before
 * the FTP history begins, whose files do not say what the FTP was. They used to be scored with today's. It stands here
 * until it is answered, however the files came in.
 */
function FtpThen({ onLeave }: { onLeave: () => void }) {
  const [q, setQ] = useState<{ n: number; from: string; begins: string; /** What the other files say of that time, where any does. */ said?: Period[] } | null>(null);
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [p, h, rides, device] = await Promise.all([riderProfile(), readHistory(FTP_HISTORY), db.rides.toArray(), devicePeriods()]);
    const which = rides.filter((r) => ftpNotKnownForDay(r, p)), first = firstEntry(h);
    setQ(which.length && first ? { n: which.length, from: which.reduce((m, r) => (r.date < m ? r.date : m), which[0].date), begins: first.from, said: device.filter((d) => d.from < first.from) } : null);
  };
  useEffect(() => { void load(); }, []);
  if (!q) return null;
  const save = async () => {
    const v = Number(val), bad = numberChecks({}, today()).ftp(v || 0);
    if (bad) { toast({ ok: false, text: bad }); return; }
    setBusy(true);
    try { const r = await setHistoryEntry(FTP_HISTORY, q.from, v); setVal(''); await load(); notify(); toast({ ok: true, text: `Your FTP history now has ${v} W from ${dayWords(q.from)}. ${r.rides} ${r.rides === 1 ? 'activity' : 'activities'} worked out again.` }); }
    catch (e) { toast({ ok: false, text: `Not saved: ${(e as Error).message}` }); }
    finally { setBusy(false); }
  };
  const saveSaid = async () => {
    setBusy(true);
    try { const r = await useDeviceBefore(); await load(); notify(); toast({ ok: true, text: `Your FTP history now has the figures in your files. ${r.rides} ${r.rides === 1 ? 'activity' : 'activities'} worked out again.` }); }
    catch (e) { toast({ ok: false, text: `Not saved: ${(e as Error).message}` }); }
    finally { setBusy(false); }
  };
  return (
    <div class="panel import-result import-then" style="margin-top:12px">
      <p class="small" style="margin:0"><b>What was your FTP before {dayWords(q.begins)}?</b></p>
      <p class="small muted" style="margin:4px 0 8px">{q.n === 1 ? 'One ride is' : `${q.n.toLocaleString('en-US')} rides are`} from before your FTP history begins, and {q.n === 1 ? 'its file does' : 'their files do'} not say what your FTP was. {q.n === 1 ? 'It has' : 'They have'} no intensity, and no load from power, until you say. {APP_SHORT_NAME} does not use today's figure for {q.n === 1 ? 'it' : 'them'}, because it may not have been yours then.</p>
      {q.said?.length ? <>
        <p class="small" style="margin:0 0 8px">{importFtpWords({ periods: q.said, byDevice: 0, byHistory: 0, unknown: 1, differ: 0 }, 'antogo', null, APP_SHORT_NAME).found!.replace('Your files say', 'Your other files say')}</p>
        <button class="btn sm primary" disabled={busy} onClick={() => void saveSaid()}>{busy ? 'Working them out…' : 'Use what my other files say'}</button>
        <p class="faint small" style="margin:6px 0 0">Those figures go into your FTP history, from their own days. The rides that carry them use them already, and do not change.</p>
      </> : <div class="row wrap th-edit" style="gap:8px;align-items:flex-end">
        <div class="field" style="width:190px"><label>FTP from {dayWords(q.from)} (watts)</label><input inputMode="numeric" value={val} aria-label={`Your FTP from ${dayWords(q.from)}, in watts`} onInput={(e) => setVal(cleanNumberText((e.target as HTMLInputElement).value, false))} /></div>
        <button class="btn sm primary" disabled={busy || !val} onClick={() => void save()}>{busy ? 'Working them out…' : 'Use it'}</button>
      </div>}
      <p class="faint small" style="margin:6px 0 0">{q.said?.length ? 'If you know better, add your own entries in' : 'If it changed over that time, add each change in'} <a href="#/settings?open=ftp-history" onClick={onLeave}>your FTP history</a>.</p>
    </div>
  );
}
