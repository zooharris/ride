/**
 * The STC test's result (Build 1, Stage 3), after the test and on its activity's page, in the pattern of the ramp test's
 * (TestResults): what was ridden, what it found, and one question. Nothing changes until the rider answers it.
 */
import { PLAN_STC_MOST } from '../engine/stcRule';
import { useEffect, useState } from 'preact/hooks';
import { db } from '../data/db';
import { knownFtp } from '../engine/known';
import { practiceAsk } from '../engine/practice';
import { holdSeconds, holdTable, holdWords, kj } from '../engine/stc';
import type { PlannedWorkout, Profile, Workout } from '../engine/types';
import { ladderTops, ridePowerZones } from '../engine/zones';
import { EFFORT_LEAST_S, EFFORT_MOST_S, nextShare, type StcFound } from '../player/stcTest';
import { clockOf, type TestResult } from '../player/tests';
import { ask } from './ask';
import { resendRides, sentRidesAhead, zonesFollowFtp } from './testService';
import { takeStcTest, useStc } from './stcService';
import { lastVerified } from '../engine/stc';
import { today } from '../engine/load';
import { fmtDate } from './derived';
import { toast } from './Toast';

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** "enough to hold 300 W for about 5:40": a power the rider can picture, well above FTP. */
export function holdExample(ftp: number, joules: number): string {
  const t = holdTable(ftp, joules), x = t[Math.min(2, t.length - 1)];
  return x ? `enough to hold ${x.watts} W for about ${holdWords(holdSeconds(x.watts, ftp, joules)!)}, starting fresh` : '';
}

const NO_RECOVERY: Record<NonNullable<StcFound['noBack']>, string> = {
  longer: 'Recovery was not measured this time: you held the second effort longer than the first, so the first was not all you had.',
  brief: 'Recovery was not measured this time: the second effort ended within 30 seconds, too soon to read.',
  rest: 'Recovery was not measured this time: the easy riding between the efforts was not exactly 3 minutes.',
  none: 'Recovery was not measured this time: the second effort was not ridden.',
  gaps: 'Recovery was not measured this time: too many power readings were missing from the second effort.',
};

/** Why nothing could be worked out, and what to ride instead. */
function NoResult({ f }: { f: StcFound }) {
  const share = nextShare(f.share, f.outcome), next = Math.round(f.rampFtp * share);
  const again = share !== f.share;
  const set = again ? <> The test is now set at <b class="num">{next} W</b>. Ride it on another day.</> : <> Ride a new ramp test first: it sets the wattage afresh.</>;
  const why = f.outcome === 'long' ? <>You were still riding after {EFFORT_MOST_S / 60} minutes, so the set power was too low to measure from.{set}</>
    : f.outcome === 'short' ? <>The first effort ended before {EFFORT_LEAST_S / 60} minutes, so the set power was too high to measure from.{set}</>
    : f.outcome === 'close' ? <>The first effort was too short, next to your ramp test, to tell your FTP and your STC apart: the set power was too high.{set}</>
    : f.outcome === 'gaps' ? <>Too many power readings were missing from the first effort to work anything out. Check your trainer's connection, and ride the test again on another day.</>
    : <>The first effort was not ridden, so there is nothing to work out.</>;
  return (
    <>
      <p class="test-lead">{why}</p>
      <p class="muted small">Nothing about your numbers has changed.</p>
      <div class="row wrap" style="gap:8px;margin-top:10px">{f.outcome !== 'gaps' && f.outcome !== 'unridden' && !again
        ? <a class="btn" href="#/workout/lib-ramp">Ramp Test</a> : <a class="btn" href="#/workout/lib-stc">STC test</a>}</div>
    </>
  );
}

export function StcResult({ result: r, profile, onChange, compact, testDay }: { result: TestResult; profile: Profile; onChange: (r: TestResult) => void; compact?: boolean; testDay?: string }) {
  const f = r.stc;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ahead, setAhead] = useState<Array<{ p: PlannedWorkout; w: Workout }>>([]);
  const [resent, setResent] = useState(false);
  const history = useStc(r.ftpAction);
  useEffect(() => {
    if (r.ftpAction !== 'updated') return;
    void Promise.all([db.planned.toArray(), db.workouts.toArray()]).then(([p, w]) => setAhead(sentRidesAhead(p, w)));
  }, [r.ftpAction]);
  if (!f) return null;
  const now = knownFtp(profile);
  const day = testDay ?? today();
  const later = lastVerified(history);
  const replaced = !!later && later.tested > day;
  const follows = zonesFollowFtp(profile);
  const band = (ftp: number, i: number) => { const t = ladderTops(ridePowerZones({ ...profile, ftp }), ftp); return `${t[i - 1] + 1}–${t[i]} W`; };

  const use = async () => {
    if (f.practice && !await ask(practiceAsk('Your FTP, zones and every ride’s targets would follow them. You can change your FTP back, and remove the STC, in Settings, Thresholds and zones.'))) return;
    setBusy(true);
    const before = r.ftpBefore ?? profile.ftp;
    const res = await takeStcTest(f, day);
    setMsg(res);
    onChange({ ...r, ftpAction: 'updated', ftpBefore: before });
    setBusy(false);
  };
  const resend = async () => { setBusy(true); const x = await resendRides(ahead); toast(x); if (x.ok) setResent(true); setBusy(false); };

  return (
    <div class={`test-res stc-res${compact ? ' compact' : ''}`}>
      <h2 class="pl-h2">STC test</h2>
      {f.practice && <p class="muted small stc-practice">A practice ride on the simulated trainer: these numbers are a made-up rider's.</p>}
      {f.first != null && <p class="test-lead">First effort: <b class="num">{f.watts} W</b> held for <b class="num">{clockOf(f.first)}</b>.{f.second != null && <> Second effort: <b class="num">{f.watts} W</b> held for <b class="num">{clockOf(f.second)}</b>.</>}</p>}
      {f.outcome !== 'ok' ? <NoResult f={f} /> : <>
        <div class="test-row">
          <p class="test-lead">{f.practice ? <>The FTP from this practice ride is <b class="num">{f.ftp} W</b>.</> : <>Your FTP is <b class="num">{f.ftp} W</b>, verified.</>} Its range is {f.ftpLo} to {f.ftpHi} W.</p>
          <p class="test-lead">{f.practice ? 'Its' : 'Your'} Supra-Threshold Capacity (STC) is <b class="num">{kj(f.stc!)}{'\u00a0'}kJ</b>, range {kj(f.stcLo!)} to {kj(f.stcHi!)}: {holdExample(f.ftp!, f.stc!)}.</p>
          {f.back != null ? <p class="test-lead">{f.practice ? 'Its' : 'Your'} recovery: <b class="num">{pct(f.back)}</b> of it was back after 3 minutes easy.</p> : <p class="test-lead">{NO_RECOVERY[f.noBack ?? 'none']}</p>}
        </div>
        <div class="test-row">
          {r.ftpAction === 'updated' && !replaced ? (
            <p class="small" style="margin:0"><span class="rd-state on">In use</span> {msg?.text ?? <>These numbers from this test are in use from {fmtDate(day, { month: 'long', day: 'numeric' })}.</>} {follows ? 'Your power zones follow your FTP, so every ride’s targets are updated.' : <>Your power zones are set in watts and stay as they are. <a href="#/settings?open=thresholds">Review them in Settings</a>.</>}</p>
          ) : replaced ? <p class="muted small" style="margin:0">{r.ftpAction === 'updated' ? `These numbers were in use from ${fmtDate(day, { month: 'long', day: 'numeric' })}. ` : ''}Your STC test of {fmtDate(later!.tested, { month: 'long', day: 'numeric' })} is newer, and its numbers are in use.</p> : <>
            <span class="caption">What changes</span>
            <table class="stc-change">
              <tbody>
                <tr><td>FTP</td><td class="num muted">{now ? `${now} W` : 'not known yet'}</td><td class="muted" aria-label="becomes">→</td><td class="num"><b>{f.ftp} W</b></td></tr>
                {now && follows && [['Endurance zone', 1], ['Threshold zone', 3], ['VO2max zone', 4]].map(([n, i]) => <tr key={n}><td>{n}</td><td class="num muted">{band(now, i as number)}</td><td class="muted" aria-label="becomes">→</td><td class="num"><b>{band(f.ftp!, i as number)}</b></td></tr>)}
              </tbody>
            </table>
            <p class="faint small" style="margin:6px 0 0">{follows ? 'Every ride ahead takes the new targets.' : 'Your power zones are set in watts and stay as they are.'} Hard rides in the Library then show their STC demand, and your plan offers rides that use no more than {Math.round(PLAN_STC_MOST * 100)}% of your STC.</p>
            {r.ftpAction === 'kept' && <p class="muted small" style="margin:6px 0 0">You kept your settings.</p>}
            <div class="row wrap" style="gap:8px;margin-top:10px">
              <button class="btn primary" disabled={busy} onClick={() => void use()}>Use these</button>
              {r.ftpAction !== 'kept' && <button class="btn quiet" disabled={busy} onClick={() => onChange({ ...r, ftpAction: 'kept', ftpBefore: r.ftpBefore ?? profile.ftp })}>Keep my settings</button>}
            </div>
          </>}
          {msg && !msg.ok && <p class="small" style="margin:8px 0 0;color:var(--bad)">{msg.text}</p>}
          {r.ftpAction === 'updated' && ahead.length > 0 && !resent && <button class="btn" style="margin-top:10px" disabled={busy} onClick={() => void resend()}>Re-send {ahead.length} ride{ahead.length === 1 ? '' : 's'} to your devices with the new numbers</button>}
        </div>
      </>}
    </div>
  );
}

/** Said on a ramp test's and a 20-minute test's result: their FTP is not verified, and what verifies one, or that an STC test since has. */
export function NotVerified({ day, stamp }: { day?: string; stamp?: unknown }) {
  const since = lastVerified(useStc(stamp));
  return since && day && since.tested > day
    ? <p class="muted small" style="margin:8px 0 0">Your STC test of {fmtDate(since.tested, { month: 'long', day: 'numeric' })} has since verified your FTP at {since.ftp} W.</p>
    : <p class="muted small" style="margin:8px 0 0">This FTP is not verified. The <a href="#/workout/lib-stc">STC test</a>, ridden on a later day, verifies it and measures your STC and recovery.</p>;
}
