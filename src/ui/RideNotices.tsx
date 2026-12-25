import { thisDevice } from '../shell';
import { useEffect, useState } from 'preact/hooks';
import { deleteRecording, sendWaitingRides, unfinishedRides, waitingRides } from '../player/rides';
import type { Recording } from '../player/types';
import { currentRide, subscribeRide } from './rideController';
import { clock } from '../engine/workout';
import { notify } from './store';
import { toast } from './Toast';
import { ask } from './ask';

/**
 * On Today: a ride the browser closed in the middle of (save it or discard
 * it), a ride being recorded in another window (named, with nothing to press), and rides recorded on this computer that are not saved yet (try now). Nothing shows when there is nothing to say.
 */
export function RideNotices() {
  const [open, setOpen] = useState<Recording[]>([]);
  const [elsewhere, setElsewhere] = useState<Recording[]>([]);
  const [waiting, setWaiting] = useState<Recording[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => {
    const live = currentRide()?.rec.id;
    unfinishedRides(live).then((r) => { setOpen(r.left); setElsewhere(r.elsewhere); }).catch(() => {});
    waitingRides().then(setWaiting).catch(() => {});
  };
  useEffect(() => { load(); return subscribeRide(load); }, []);
  // The other window may end its ride, or close: looked at again every few seconds while there is one.
  const watching = elsewhere.length > 0;
  useEffect(() => { if (!watching) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [watching]);

  const tryNow = async () => {
    setBusy(true);
    const r = await sendWaitingRides();
    setBusy(false);
    toast({ ok: !r.left, text: r.left ? `${r.left} ride${r.left === 1 ? '' : 's'} still waiting: ${(await waitingRides())[0]?.error ?? 'try again later.'}` : `Saved ${r.sent} ride${r.sent === 1 ? '' : 's'}.` });
    load();
    notify();
  };
  const discard = async (r: Recording) => {
    if (!await ask(`Discard ${r.name}?\n\nThe part you rode won't be saved anywhere.`, { ok: 'Discard' })) return;
    // It may have been taken up in another window while the question was open.
    if ((await unfinishedRides(currentRide()?.rec.id)).left.some((x) => x.id === r.id)) await deleteRecording(r.id);
    load();
  };
  if (!open.length && !waiting.length && !elsewhere.length) return null;
  return (
    <div class="stack" style="gap:10px;margin-bottom:16px">
      {elsewhere.map((r) => (
        <div key={r.id} class="panel ride-notice">
          <p style="margin:0"><b>{r.name}</b> is being recorded in another window now. Go to that window to ride on or to end it.</p>
        </div>
      ))}
      {open.map((r) => (
        <div key={r.id} class="panel ride-notice">
          <div style="min-width:0">
            <b>You were recording {r.name}</b>
            <div class="muted small">Started {new Date(r.startMs).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · {clock(r.samples.length)} recorded. The page was closed or loaded again, which ends a ride: save what you rode, or discard it.</div>
          </div>
          <div class="row" style="gap:8px">
            <a class="btn primary sm" href={`#/play/recovered/${r.id}`}>Save it</a>
            <button class="btn sm danger" onClick={() => void discard(r)}>Discard…</button>
          </div>
        </div>
      ))}
      {waiting.length > 0 && (
        <div class="panel ride-notice">
          <div style="min-width:0">
            <b>{waiting.length === 1 ? `${waiting[0].name} is` : `${waiting.length} rides are`} waiting to be saved</b>
            <div class="muted small">{waiting[0].error ?? `Recorded on ${thisDevice()} and not saved yet.`}</div>
          </div>
          <button class="btn sm" disabled={busy} onClick={() => void tryNow()}>{busy ? 'Saving…' : 'Try now'}</button>
        </div>
      )}
    </div>
  );
}
