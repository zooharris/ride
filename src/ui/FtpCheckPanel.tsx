/**
 * Today's FTP panel (Step 2b, the quiet version). Two messages, nothing else:
 * "Antogo estimates your FTP is now X" with Update or Keep, or "Time for a ramp
 * test?" with the date FTP last changed. How the app decides is never shown; the
 * one link goes to Help's paragraph. Shown with or without a coach key.
 */
import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting, db } from '../data/db';
import { ftpCheck, type FtpCheckState } from '../engine/ftpCheck';
import { today as todayIs } from '../engine/load';
import { useEvidence } from './thresholdService';
import { resendRides, sentRidesAhead } from './testService';
import { fmtDate } from './derived';
import { toast } from './Toast';
import type { AppData } from './store';
import { knownFtp } from '../engine/known';
import { entryOn } from '../engine/thresholdHistory';
import { getThresholdCtx, stcForRide } from '../engine/thresholdCtx';
import { kj, lastVerified, stcSig } from '../engine/stc';
import { stcCheck, verifiedInUse, type StcCheck, type StcCheckState } from '../engine/stcCheck';
import { ridingFitFtp } from './maxHrSeen';
import { applyNumbers } from './testService';
import { lastStcTestDay, noteRideFtp, raiseStc } from './stcService';

export const FTP_CHECK_KEY = 'ftpCheck';

/** A rider whose FTP an STC test has verified hears from that alone; any other rider, from the FTP check as before. */
export function FtpCheckPanel({ data }: { data: AppData }) {
  const h = getThresholdCtx()?.stc;
  return lastVerified(h) ? <StcCheckPanel data={data} /> : <PlainFtpCheck data={data} />;
}

/** What the rides since an STC test may raise, with the rider's yes; and, after about ten weeks, the test again. */
function StcCheckPanel({ data }: { data: AppData }) {
  const [state, setState] = useState<(FtpCheckState & StcCheckState) | undefined>(undefined);
  const [seen, setSeen] = useState<{ rideFtp?: number; lastTest?: string } | undefined>(undefined);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ctx = getThresholdCtx(), h = ctx?.stc, v = lastVerified(h);
  useEffect(() => { void getSetting<FtpCheckState & StcCheckState>(FTP_CHECK_KEY, {}).then((s) => setState(s ?? {})); }, []);
  useEffect(() => {
    let alive = true;
    void Promise.all([ridingFitFtp(undefined, (h?.entries ?? []).filter((e) => e.source === 'stc').map((e) => e.tested)), lastStcTestDay()]).then(([rideFtp, lastTest]) => {
      if (!alive) return;
      setSeen({ rideFtp, lastTest });
      if (v && !v.rideFtp && rideFtp) void noteRideFtp(v, rideFtp);
    });
    return () => { alive = false; };
  }, [data.rides, v?.at]);
  const p = data.profile;
  if (!p || !v || !state || !seen) return null;
  const box = (children: preact.ComponentChildren) => <section class="panel" style="margin-top:14px;padding:14px 16px">{children}</section>;
  if (done) return box(<p class="small" style="margin:0">{done}</p>);
  const entry = entryOn(ctx?.ftp, todayIs()), now = entry?.value === Math.round(p.ftp) ? entry : undefined;
  // Only a ride read against the STC in force can show more than it allows.
  const rides = data.rides.filter((r) => r.stcEffortJ && r.stcSig === stcSig(stcForRide(r)) && !r.notTraining).map((r) => ({ id: r.id, date: r.date, name: r.name, joules: r.stcEffortJ! }));
  const check: StcCheck | undefined = stcCheck({ history: h, ftpEntry: now, ftp: p.ftp, rideFtp: seen.rideFtp, rides, lastStcTest: seen.lastTest, state, today: todayIs() });
  if (!check) return verifiedInUse(h, now) ? null : <PlainFtpCheck data={data} />;
  const save = async (s: StcCheckState) => { const next = { ...state, ...s }; setState(next); await setSetting(FTP_CHECK_KEY, next); };
  const day = (d: string) => fmtDate(d, { month: 'long', day: 'numeric' });
  const head = (t: string) => <h3 style="margin:0 0 4px;font-size:16px">{t}</h3>;
  if (check.kind === 'retest') return box(<>
    {head(`Your FTP was verified ${check.weeks} weeks ago. Take the STC test again?`)}
    <p class="small muted" style="margin:0">It keeps your FTP, STC and recovery up to date. It starts from a ramp test of the last three weeks: ride that first, then the STC test on a later day.</p>
    <div class="row wrap" style="gap:8px;margin-top:10px"><a class="btn" href="#/workout/lib-stc">STC test</a><button class="btn quiet" onClick={() => void save({ retestNotNowAt: todayIs() })}>Not now</button></div>
  </>);
  if (check.kind === 'ftp') return box(<>
    {head(`Your rides show your FTP has risen to about ${check.to} W`)}
    <p class="small muted" style="margin:0">Your STC test of {day(check.tested)} verified {check.verified} W. Your hardest rides since are {Math.round((check.to / check.verified - 1) * 100)}% stronger than those before it, so Antogo would raise your FTP by the same. An STC test would verify it.</p>
    <div class="row wrap" style="gap:8px;margin-top:10px">
      <button class="btn primary" disabled={busy} onClick={async () => { setBusy(true); const r = await applyNumbers({ ftp: check.to }, `FTP ${check.to} W`, { from: 'rides' }); setDone(`${r.text} Your verified figure, ${check.verified} W, stays beside it in Settings.`); setBusy(false); }}>Raise to {check.to} W</button>
      <button class="btn quiet" disabled={busy} onClick={() => void save({ keptRise: check.to })}>Keep {p.ftp} W</button>
    </div>
  </>);
  return box(<>
    {head(`A ride shows more STC than your test: ${kj(check.to)} kJ`)}
    <p class="small muted" style="margin:0">In one effort of <a href={`#/rides/${check.ride.id}`}>{check.ride.name}</a> on {day(check.ride.date)} you did {kj(check.to)} kJ of work above your FTP. Your STC is set to {kj(check.now)} kJ.</p>
    <div class="row wrap" style="gap:8px;margin-top:10px">
      <button class="btn primary" disabled={busy} onClick={async () => { setBusy(true); await raiseStc(check.to, check.ride.date); setDone(`Your STC is now ${kj(check.to)} kJ, from ${day(check.ride.date)}. Rides from that day are worked out with it.`); setBusy(false); }}>Raise to {kj(check.to)} kJ</button>
      <button class="btn quiet" disabled={busy} onClick={() => void save({ keptStc: check.to })}>Keep {kj(check.now)} kJ</button>
    </div>
  </>);
}

function PlainFtpCheck({ data }: { data: AppData }) {
  const ev = useEvidence(data);
  const [state, setState] = useState<FtpCheckState | undefined>(undefined);
  const [done, setDone] = useState<{ text: string; ahead: number } | null>(null);
  useEffect(() => { void getSetting<FtpCheckState>(FTP_CHECK_KEY, {}).then((s) => setState(s ?? {})); }, []);
  const p = data.profile;
  if (!p || !ev || state === undefined) return null;
  if (done) return (
    <section class="panel" style="margin-top:14px;padding:12px 16px">
      <p class="small" style="margin:0">{done.text}</p>
      {done.ahead > 0 && <button class="btn sm" style="margin-top:8px" onClick={async () => { const [pl, w] = await Promise.all([db.planned.toArray(), db.workouts.toArray()]); toast(await resendRides(sentRidesAhead(pl, w))); setDone({ ...done, ahead: 0 }); }}>Re-send {done.ahead} ride{done.ahead === 1 ? '' : 's'} to your devices with the new FTP</button>}
    </section>
  );
  const check = ftpCheck({ ftp: p.ftp, ftpSetOn: p.ftpSetOn, estimate: ev.proven, lastTestDate: ev.lastTestDate, everTested: ev.everTested, signs: ev.signs, state, today: todayIs() });
  if (!check) return null;
  const save = async (s: FtpCheckState) => { setState(s); await setSetting(FTP_CHECK_KEY, s); };

  if (check.kind === 'test') return (
    <section class="panel" style="margin-top:14px;padding:14px 16px">
      <h3 style="margin:0 0 4px;font-size:16px">Time for a ramp test?</h3>
      <p class="small" style="margin:0">{check.setOn ? `Your FTP hasn't changed since ${fmtDate(check.setOn, { month: 'long', day: 'numeric' })}.` : "Your FTP hasn't been checked with a test."}</p>
      <div class="row wrap" style="gap:8px;margin-top:10px">
        <a class="btn" href="#/workout/lib-ramp">Ramp Test</a>
        <button class="btn quiet" onClick={() => void save({ ...state, notNowAt: todayIs(), staleDismissedAt: undefined })}>Not now</button>
      </div>
    </section>
  );

  const update = async () => {
    const r = await applyNumbers({ ftp: check.estimate }, `FTP ${check.estimate} W`, { from: 'rides' });
    const [pl, w] = await Promise.all([db.planned.toArray(), db.workouts.toArray()]);
    setDone({ text: r.text, ahead: r.ok ? sentRidesAhead(pl, w).length : 0 });
  };
  return (
    <section class="panel" style="margin-top:14px;padding:14px 16px">
      <h3 style="margin:0 0 4px;font-size:16px">Antogo estimates your FTP is now {check.estimate} W</h3>
      <p class="small muted" style="margin:0">{knownFtp(p) ? `Currently ${p.ftp} W.` : 'Your FTP was not known until now.'}</p>
      <div class="row wrap" style="gap:8px;margin-top:10px">
        <button class="btn primary" onClick={() => void update()}>Update to {check.estimate} W</button>
        <button class="btn quiet" onClick={() => void save({ ...state, keptEstimate: check.estimate, keptAt: todayIs() })}>{knownFtp(p) ? `Keep ${p.ftp} W` : 'Not now'}</button>
      </div>
      <p class="small" style="margin:8px 0 0"><a href="#/help?s=today">How is this worked out?</a></p>
    </section>
  );
}
