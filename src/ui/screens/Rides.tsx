import { hasRidePower, holdsBoth, metricNames, midSentence } from '../../engine/metrics';
import { plural } from '../../engine/plural';
import { FTP_NOT_KNOWN_THEN, loadWaits, knownFtp, rideFtp } from '../../engine/known';
import { isPracticeRide, PRACTICE_RIDE, PRACTICE_SAYS } from '../../engine/practice';
import { fullNameTip } from '../glossary';
import { routePoints } from '../routePoints';
import { RowLines } from '../RowLines';
import { hasWeighted, rideLoad, rideUncounted, rideWatts, rideWattsPerBeat, family } from '../../engine/metrics';
import { arrivedEmpty } from '../../engine/emptyArrivals';
import { How } from '../lab/Scope';
import { nominees, workoutLinks } from '../../engine/compareRides';
import { breathPowerVersion } from '../../library/breathSend';
import { useBreathTable } from '../SendButton';
import { BREATH_ZONE_NAMES, breathProvisional, breathZoneOf, breathZones, footHrZones, footLthr, rideHrZones, ridePowerZones } from '../../engine/zones';
import { whileRiding, zoneTime } from '../../engine/reads';
import { breathNumbers } from '../../engine/breathNumbers';
import type { AppData } from '../store';
import { doneHistory, findWorkout, notify } from '../store';
import { clock } from '../../engine/workout';
import { distance, fmtDate, shortDay, weekStart } from '../derived';
import { scoreDone } from '../../engine/review';
import type { Ride } from '../../engine/types';
import { riddenWhere, versionFor } from '../../library/sendWhere';
import { zeroSeconds } from '../../engine/progress';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { db, getSetting, setSetting, STREAMS_VERSION, type StreamSet } from '../../data/db';
import { credentials, plannedSeconds, shownName, unmatchRecording } from '../../sync/syncService';
import { deleteRecording, matchByHand, undoHandLog } from '../../sync/records';
import type { ActivityEdit, PlannedWorkout } from '../../engine/types';
import { keepableRecording, keepVeloiqInstead, undoWindowOpen } from '../../player/garmin';
import { ActivityWhatYouDid, PlannedList, WhatYouDid } from '../DoneRecord';
import { StepsTable } from '../StepsTable';
import { toast } from '../Toast';
import { isLogId, plannedOfLog } from '../handLog';
import { go, goBack, readQuery, replaceRoute, useUrlSync } from '../router';
import { DownloadActivity } from '../DownloadSheet';
import { fetchActivityFile, fetchStreams, nameLaps, sessionLapNames, sportOf } from '../../sync/intervals';
import { breathingOf } from '../../engine/breathFreeze';
import { cachedStreamsUsable, fillBreathing, FIRST_BREATHING_KEY, hasBreathing, noteBreathingDate } from '../../player/breathRead';
import { StatusPill } from '../StatusMark';
import { analyseRide, type Analysis, type RideLap } from '../../engine/analysis';
import { ActivityCharts, anyChart, resample } from '../ActivityCharts';
import type { LargeExtras } from '../ActivityLarge';
import { whatStays } from '../deleteWords';
import { breathBands, lapMarks, playerAligned, targetBands, zoneBands, type TargetMeasure } from '../../engine/activityParts';
import { flattenStepsWithSets } from '../../engine/workout';
import { RouteMap } from '../RouteMap';
import { KIND_LABEL } from './Plan';
import { LoadName, MonthGrid, monthOf, shiftMonth } from '../MonthGrid';
import { addDays, today } from '../../engine/load';
import { Empty, PageHead, Skeleton } from '../PageHead';
import { LapsTable, PowerDistribution, ZoneBars } from '../RideCharts';
import { breathZoneVar, ZONE_VAR } from '../Profile';
import { ZONE_KEY, ZONE_NAMES } from '../glossary';
import { KindStack } from '../Glance';
import { hoursLabel, type WeekSummary } from '../week';
import { ActivityPicture } from '../Thumbs';
import { MonthDone } from './Calendar';
import { LIBRARY, testNameFor } from '../../library/workouts';
import { patchRecording } from '../../player/rides';
import type { Recording } from '../../player/types';
import { bestAverage, breathFields, rampBreathingFromStreams, rampResult, readAsTest, resultFromStreams, shapedLikeTest, stcResultKey, testResultKey, TEST_RESULT_VERSION, withActions, type RampContext, type TestResult } from '../../player/tests';
import { lthrFromStreams } from '../../player/lthrTest';
import { breathBand, buildTimeline } from '../../player/timeline';
import { rampContextFor } from '../maxHrSeen';
import { TestResults } from '../TestResults';
import { FULL_IN_STRIP } from '../numberGroups';
import { TwoRecordings } from '../TwoRecordings';
import { activityWords, onReadsBuilt, readOne, readsInput } from '../reads';
import { fahrenheit, miles, weightSystem } from '../../engine/units';
import { activityNumbers, isIndoor, KIND_NOUN, loadNameOf, loadNotKnown, loadShown, loadWords, oneLoadName } from '../activityNumbers';
import { layStcOn, wholeRecordingOf } from '../../sync/ownService';
import { stcForRide } from '../../engine/thresholdCtx';
import { correctRecording, fixSig } from '../../engine/corrections';
import { CorrectActivity, CorrectionsInForce } from '../CorrectActivity';
import { NumbersGrid } from '../NumbersGrid';
import { AddFilesButton } from '../AddFiles';
import { ask } from '../ask';

export function Rides({ data, id }: { data: AppData; id?: string }) {
  const profile = data.profile!;
  // An entry made from a session logged by hand has no recording: its page is the session's own.
  const logged = id && isLogId(id) ? data.planned.find((p) => p.id === plannedOfLog(id)) : undefined;
  useEffect(() => { if (logged) replaceRoute(`workout/${logged.workoutId}?from=rides&date=${logged.date}`); }, [logged?.id]);
  if (logged) return <Skeleton />;
  if (id) {
    const r = data.ridesAll.find((x) => x.id === id);
    if (!r) return <Empty title="That activity is not synced." action={<a class="btn sm" href="#/rides">All activities</a>}>It may have been deleted on another device, or it has not reached this one yet.</Empty>;
    return <RideDetail ride={r} data={data} />;
  }
  // A rider whose only recordings are practice rides or very short ones still finds them here.
  if (data.ridesAll.length === 0) {
    return (
      <div>
        <PageHead title="Activities" help="activities" />
        <Empty title="No activities yet." action={<AddFilesButton primary />}><span>Ride a session in the ride player, or bring in your activities from their files. If you use Intervals.icu or Garmin, you can connect them in Settings to bring your history.</span></Empty>
      </div>
    );
  }
  const mph = (ms?: number) => ms ? (miles(profile) ? `${(ms * 2.237).toFixed(1)} mph` : `${(ms * 3.6).toFixed(1)} km/h`) : '';
  return <RideList data={data} mph={mph} />;
}

function RideList({ data, mph }: { data: AppData; mph: (ms?: number) => string }) {
  const profile = data.profile!;
  // The view, the month shown and the show-all switch live in the address (`v`, `m`, `all`), so Back
  // from an activity returns to the list as it was left (8 Nov 2026).
  const q0 = readQuery();
  const [view, setView] = useState<'list' | 'month'>(q0.get('v') === 'month' ? 'month' : 'list');
  const [month, setMonth] = useState(/^\d{4}-\d{2}$/.test(q0.get('m') ?? '') ? q0.get('m')! : monthOf(today()));
  // Drives and recordings under five minutes are not training; they are kept out of the list unless asked for.
  const [showAll, setShowAll] = useState(q0.get('all') === '1');
  useUrlSync({ v: view === 'month' ? 'month' : undefined, m: month !== monthOf(today()) ? month : undefined, all: showAll ? '1' : undefined });
  const hidden = data.ridesAll.length - data.rides.length;
  // An activity that arrived without its detail is a real one, so it stays in the list, marked, though nothing counts it yet.
  const list = showAll ? data.ridesAll : data.ridesAll.filter((r) => !r.notTraining || arrivedEmpty(r));
  // Activities always opens as the list (the rider's preference); the switch changes it for this visit only.
  const pickView = (v: 'list' | 'month') => setView(v);
  return (
    <div>
      <PageHead eyebrow={`${data.rides.length} ${data.rides.length === 1 ? 'activity' : 'activities'}${hidden ? ` · ${hidden} not training` : ''}`} title="Activities" help="activities">
        <AddFilesButton label="Add files" />
        <a class="btn sm" href="#/export">Export</a>
        <div class="seg"><button class={view === 'list' ? 'on' : ''} onClick={() => pickView('list')}>List</button><button class={view === 'month' ? 'on' : ''} onClick={() => pickView('month')}>Month</button></div>
      </PageHead>
      {hidden > 0 && (
        <label class="row small muted" style="gap:8px;margin:-6px 0 10px;cursor:pointer"><input type="checkbox" checked={showAll} onChange={() => setShowAll(!showAll)} />Show the {hidden} recording{hidden === 1 ? '' : 's'} that {hidden === 1 ? 'is' : 'are'} not training (under five minutes, at car speed, or ridden for practice on a simulated trainer); they count 0 and can be deleted from their page</label>
      )}
      {view === 'month' && (
        <MonthGrid month={month} onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} onToday={() => setMonth(monthOf(today()))}
          cellClass={() => ''}
          weekNote={(ws) => { const rs = list.filter((r) => r.date >= ws && r.date <= addDays(ws, 6) && !isPracticeRide(r)); const tss = Math.round(rs.reduce((a, r) => a + (rideLoad(r) ?? 0), 0)); return tss ? <><b class="num">{tss}</b><LoadName /><span class="faint">{hoursLabel(rs.reduce((a, r) => a + r.seconds, 0) / 60)}</span></> : null; }}
          render={(d) => list.filter((r) => r.date === d).map((r) => <MonthDone key={r.id} r={r} data={data} title={`${r.name} · ${loadWords(r)}`} />)} />
      )}
      {view === 'list' && <div class="actlist">
        {groupByWeek(list).map(({ start, rides }) => {
          const real = rides.filter((r) => !isPracticeRide(r));   // a practice ride is listed, never counted
          const secs = real.reduce((a, r) => a + r.seconds, 0);
          const tss = rides.reduce((a, r) => a + (rideLoad(r) ?? 0), 0);
          return (
            <section key={start} class="actweek">
              <div class="aw-head">
                <h2>{fmtDate(start, { month: 'short', day: 'numeric' })} – {fmtDate(addDays(start, 6), { month: 'short', day: 'numeric' })}</h2>
                <div class="wb-stats small muted">
                  <span>{real.length} {real.length === 1 ? 'activity' : 'activities'}</span>
                  <span><b class="num">{hoursLabel(secs / 60)}</b></span>
                  <span title={fullNameTip('load')}><b class="num">{Math.round(tss)}</b> {midSentence(metricNames().load)}</span>
                  <KindStack week={doneOnly(real)} width={110} />
                </div>
              </div>
              <div class="stack" style="gap:6px">
                {rides.map((r) => {
                  const p = data.planned.find((x) => x.activityId === r.id);
                  const w = p ? findWorkout(data.mine, p.workoutId) : undefined;
                  const c = r.log ? undefined : scoreDone(w, r, p);
                  const zones = r.powerZoneSeconds?.length ? r.powerZoneSeconds : r.hrZoneSeconds;
                  return (
                    <a class="cal-item act" key={r.id} href={`#/rides/${r.id}`} style={c ? `--edge:${verdictColor(c.verdict)}` : ''}>
                      <ActivityPicture ride={r} w={w} profile={profile} height={56} width={96} />
                      <div class="t">
                        <b>{shownName(r.name, w)}{r.sport !== 'ride' ? <span class="faint" style="font-weight:400"> · {KIND_LABEL[r.sport]}</span> : null}</b>
                        <RowLines groups={[[fmtDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' }), arrivedEmpty(r) ? 'detail missing' : clock(r.seconds)], [r.log ? 'logged by hand' : '', r.distanceM ? distance(r.distanceM, profile) : '', r.sport === 'ride' ? mph(r.averageSpeedMs) : '']].map((g) => g.filter(Boolean).map((s) => s!.replace(/ /g, '\u00a0')).join(' · '))} />
                      </div>
                      {zones && zones.some((z) => z > 0) && <ZoneStrip seconds={zones} power={!!r.powerZoneSeconds?.length} />}
                      <div class="act-load">
                        <div class="num" style="font-size:18px;line-height:22px" title={loadTitle(r, !!knownFtp(profile))}>{isPracticeRide(r) ? PRACTICE_RIDE : r.notTraining ? 'not training' : loadNotKnown(r) ? <span class="small muted">{loadNotKnown(r)}</span> : <>{loadShown(r) ?? '–'}<span class="faint small" style="font-weight:400"><span class="wide-only"> {midSentence(loadNameOf(r))}</span><span class="narrow-only"> load</span></span></>}</div>
                        {c && <div class="small" style="color:var(--ink-2)"><span class="sw-dot" style={`background:${verdictColor(c.verdict)}`} /> {c.brief}</div>}
                        {!c && p?.status === 'completed' && <div style="margin-top:3px"><StatusPill status="done" /></div>}
                      </div>
                    </a>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>}
    </div>
  );
}

/** A player ride's streams from its recording on this computer (Part A8): one reading a second, laps as its intervals. */
/**
 * Stage 0 (22 Nov 2026): what the page says when an activity arrives with no detail and no copy of its file is kept
 * here. One sentence on why, and the way round it.
 */
export const NO_DETAIL = 'Intervals.icu sent this activity without its detail. Garmin now limits what Intervals.icu may pass on to other apps, and no copy of its original file was kept on this device in time. The original is still in Garmin Connect: open the activity there, choose Export Original, and bring the file in with Add activity files on Activities.';

/** An activity's recording from its original file kept on this device, if one is. */
async function fromKeptFile(id: string): Promise<StreamSet | undefined> {
  const set = await wholeRecordingOf(id);
  return set ? { ...set, id, v: STREAMS_VERSION } : undefined;
}

export function streamsFromRecording(id: string, rec: Recording): StreamSet {
  const ss = rec.samples;
  const pick = (f: (x: Recording['samples'][number]) => number | undefined) => ss.map((x) => f(x) ?? NaN);
  const has = (f: (x: Recording['samples'][number]) => number | undefined) => ss.some((x) => f(x) != null);
  return {
    id, time: ss.map((x) => x.t),
    ...(has((x) => x.w) ? { watts: pick((x) => x.w) } : {}),
    ...(has((x) => x.hr) ? { heartrate: pick((x) => x.hr) } : {}),
    ...(has((x) => x.cad) ? { cadence: pick((x) => x.cad) } : {}),
    ...(has((x) => x.d) ? { distance: pick((x) => x.d) } : {}),
    ...(has((x) => x.spd) ? { velocity: pick((x) => (x.spd != null ? x.spd / 3.6 : undefined)) } : {}),
    ...(has((x) => x.ve) ? { ve: pick((x) => x.ve), br: pick((x) => x.br), tv: pick((x) => x.tv) } : {}),
    intervals: rec.laps.map((l) => ({ start: l.start, end: l.end })),
  };
}

/** A ride against its plan, when the number its targets are percentages of is known: without it there are no targets to hold it to. */
const readAgainst = (...o: Parameters<typeof analyseRide>): Analysis | undefined => ((o[2] === 'power' ? o[1].ftp : o[1].lthr) > 0 ? analyseRide(...o) : undefined);

function RideDetail({ ride: r, data }: { ride: Ride; data: AppData }) {
  const profile = data.profile!;
  const p = data.planned.find((x) => x.activityId === r.id);
  const w = p ? findWorkout(data.mine, p.workoutId) : undefined;
  const c = scoreDone(w, r, p);
  // The recording as it was made; `streams` below is what the page shows: the same with the rider's corrections laid over
  // (the part kept, a measure left out). The recording itself is never changed.
  const [rawStreams, setStreams] = useState<StreamSet | null | undefined>(undefined);
  const edit = data.edits.find((e) => e.id === r.id);
  const streams = useMemo(() => (rawStreams ? correctRecording(rawStreams, edit) : rawStreams), [rawStreams, fixSig(edit)]);
  const [streamErr, setStreamErr] = useState<string | null>(null);
  // Shown from the original file kept on this device (Stage 0), not from the data service.
  const [fromFile, setFromFile] = useState(false);
  // A player ride's own laps, which know their step, when its recording is on this device.
  const [playerLaps, setPlayerLaps] = useState<RideLap[] | undefined>(undefined);
  // The threshold heart rate a player ride was ridden with, when its recording is on this device (22 Nov 2026).
  const [recLthr, setRecLthr] = useState<number | undefined>(undefined);
  const basis: 'power' | 'hr' = hasWeighted(r) ? 'power' : 'hr';
  // Strength and mobility: each lap named after the session's step, when they line up one for one.
  const lapSteps = w && (w.kind === 'strength' || w.kind === 'mobility') ? sessionLapNames(w) : undefined;
  const lapNames = (r.sport === 'strength' || r.sport === 'mobility') && streams?.intervals?.length ? nameLaps(streams.intervals.filter((iv) => iv.end > iv.start), lapSteps) : undefined;

  useEffect(() => {
    let alive = true;
    (async () => {
      // A player ride with a breathing strap (known on every device from its edit, or here from the recording) is read with its breathing.
      const local = (await db.recordings.toArray()).find((x) => x.activityId === r.id || x.localId === r.id);
      if (alive && local?.laps?.some((l) => l.step != null)) setPlayerLaps(local.laps);
      if (alive && local?.lthr) setRecLthr(local.lthr);
      const breathing = !!data.edits.find((e) => e.id === r.id)?.breathSensor || !!local?.breathing;
      const cached = await db.streams.get(r.id);
      const firstBreathingDate = await getSetting<string | undefined>(FIRST_BREATHING_KEY, undefined);
      if (cached && cachedStreamsUsable(cached, { playerBreathing: breathing, date: r.date, firstBreathingDate })) { if (alive) setStreams(cached); return; }
      // Stage 1: an activity brought in as a file is read from its file; the data service never had it.
      if (r.source === 'file') { const kept = await fromKeptFile(r.id); if (alive) setStreams(kept ?? null); return; }
      const cred = await credentials();
      if (!cred) { const kept = await fromKeptFile(r.id); if (alive) setStreams(kept ?? cached ?? null); return; }
      try {
        const st = await fetchStreams(cred, r.id);
        // Stage 0 (22 Nov 2026): an activity that comes back with no detail (Garmin's limit on what Intervals.icu may
        // pass on) is read from its original file kept on this device; failing that, the page says why.
        if (st.time.length < 2 && (Math.max(r.seconds, r.elapsedSeconds ?? 0) >= 120 || arrivedEmpty(r))) {
          const kept = await fromKeptFile(r.id);
          if (alive) { if (kept) { setFromFile(true); setStreams(kept); } else { setStreams(null); setStreamErr(NO_DETAIL); } }
          return;
        }
        let set: StreamSet = { id: r.id, v: STREAMS_VERSION, ...st };
        // The original file is read only for a player ride; a Garmin ride without the streams simply has no breathing.
        if (breathing) set = await fillBreathing(set, local, () => fetchActivityFile(cred, r.id));
        if (hasBreathing(set)) await noteBreathingDate(r.date);
        await db.streams.put(set);
        // Second-by-second data new to this device can give the ride its Peak STC use.
        if (stcForRide(r) && r.peakStc == null && await layStcOn(r.id)) notify();
        if (alive) setStreams(set);
      } catch (e) {
        // Part A8 (4 Nov 2026): a player ride always shows its charts: from its recording on this computer when Intervals.icu
        // can't give the streams (not cached, so Intervals.icu is asked again next time). The cause is for the coach, not the rider.
        const own = local?.samples.length ? streamsFromRecording(r.id, local) : undefined;
        const kept = own ? undefined : await fromKeptFile(r.id);
        if (alive) { if (own) setStreams(own); else if (kept) { setFromFile(true); setStreams(kept); } else { setStreams(null); setStreamErr((e as Error).message); } }
        if (own) console.info('[Antogo] activity streams from the recording on this computer:', (e as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [r.id]);

  // A fitness test: matched to one on the calendar, or named like one in the Library.
  const testKind = w?.test ?? (r.sport === 'ride' ? LIBRARY.find((x) => x.test && x.name === r.name)?.test : undefined);
  // The steps take their laps when the laps line up with them (31 Oct); otherwise the clock from the start.
  const laps: RideLap[] | undefined = playerLaps ?? streams?.intervals;
  // Step 6 (11 Nov 2026): a ride sent "by breathing" went to the Garmin as power from the learned watts; without breathing
  // in the recording it is judged against what the Garmin had. With breathing, the breathing table below judges it.
  const breathTable = useBreathTable();
  const sentBreath = !!p?.sentBreath && !!w && breathZones(profile) != null;
  // Judged against the version it was ridden in: the trainer's, or the road's wider ranges (Build 2, 23 Dec 2026).
  const rodeAs = w && versionFor(w, riddenWhere(r, p, !!playerLaps?.some((l) => l.step != null)), profile.ftp);
  const judgedAs = rodeAs && sentBreath ? breathPowerVersion(rodeAs, profile, breathTable) : rodeAs;
  const analysis: Analysis | undefined = useMemo(() => (streams && judgedAs && judgedAs.kind === 'ride' ? readAgainst(judgedAs, profile, basis, streams.time, streams.watts, streams.heartrate, laps, streams.pauses) : undefined), [streams, judgedAs, profile, basis, laps]);
  // Planned targets for both charts: the ride's own basis as analysed, the other converted (watts to the matching heart rate, and back).
  const targets = useMemo(() => (streams && w && w.kind === 'ride' ? {
    watts: streams.watts?.length ? (basis === 'power' ? analysis : readAgainst(rodeAs!, profile, 'power', streams.time, streams.watts, streams.heartrate, laps, streams.pauses)) : undefined,
    hr: streams.heartrate?.length ? (basis === 'hr' ? analysis : readAgainst(rodeAs!, profile, 'hr', streams.time, streams.watts, streams.heartrate, laps, streams.pauses)) : undefined,
  } : undefined), [streams, w, rodeAs, profile, basis, laps, analysis]);
  // Part A9: a ramp's header says how far it was ridden (its best minute), not how it measured against a plan it has no length for.
  const rampTop = w?.test === 'ramp' && streams?.watts?.length && (r.name === w.name || shapedLikeTest('ramp', streams.watts, streams.time)) ? (() => { const b = bestAverage(streams.watts!, 60); return b != null ? Math.round(b) : undefined; })() : undefined;
  // Breathing is cut where a strap froze (2E), so nothing frozen is drawn or read.
  const shown = useMemo(() => (streams ? breathingOf(streams) : streams), [streams]);
  const samples = useMemo(() => (shown ? resample(shown, 700) : []), [shown]);
  // Step 5 (11 Nov 2026): time in each breathing zone, for any ride with breathing, when the rider has breathing zones; the frozen stretch is already cut.
  const breathSecs = useMemo(() => {
    const zones = breathZones(profile);
    if (!zones || !shown?.ve?.length) return undefined;
    return zoneTime(shown.time, whileRiding(shown.time, shown.ve.map((v) => (v != null && v > 0 ? v : NaN)), shown.pauses), (v) => breathZoneOf(v, zones) ?? 1, 5);
  }, [shown, profile]);
  // Step 5/6 (11 Nov 2026): a ride ridden or sent by breathing, with breathing in its recording, is judged by its breathing.
  const byBreathSteps = useMemo(() => {
    if (!(p?.rodeByBreath || p?.sentBreath) || !w || w.kind !== 'ride' || !analysis || !shown?.ve?.length || !breathZones(profile)) return undefined;
    const tl = buildTimeline(rodeAs!, profile);
    const rows = analysis.steps.filter((s) => s.work).map((s) => {
      const b = tl[s.index] ? breathBand(tl[s.index], profile) : undefined;
      const vs: number[] = [];
      for (let i = 0; i < shown.time.length; i++) { const t = shown.time[i]; const v = shown.ve![i]; if (t >= s.startSec && t < s.endSec && v != null && v > 0) vs.push(v); }
      const ridden = vs.length ? vs.reduce((x, y) => x + y, 0) / vs.length : undefined;
      const low = tl[s.index]?.noFloor ? 0 : b?.low ?? 0, high = b?.high ?? 0;
      return { index: s.index, label: s.label, seconds: s.endSec - s.startSec, watts: s.actual, text: b?.text ?? '', low, ridden, hit: ridden != null && ridden >= low && ridden <= high };
    }).filter((x) => x.text);
    return rows.length ? rows : undefined;
  }, [p?.rodeByBreath, p?.sentBreath, w, analysis, shown, profile]);
  const breathStop = shown?.frozenAt != null ? { at: shown.frozenAt, garmin: !data.edits.find((e) => e.id === r.id)?.breathSensor } : undefined;
  const hasRoute = routePoints(samples).length > 1;
  const [hover, setHover] = useState<number | null>(null);
  // The seconds at zero the distribution has no bar for (24 Dec 2026).
  const coasted = useMemo(() => (streams?.watts?.length ? zeroSeconds(streams.time, streams.watts, streams.pauses) : 0), [streams]);
  // The charts' threshold lines are the ones this activity is scored with (24 Dec 2026): the rider's figures of today stood on
  // every ride, whatever the FTP was then, and stayed when the rider corrected the one for this ride.
  const chartProfile = useMemo(() => (r.sport === 'ride' ? { ...profile, ftp: rideFtp(r, profile), lthr: recLthr ?? r.lthrAtRide ?? profile.lthr } : { ...profile, ...(r.lthrAtRide ? { footLthr: r.lthrAtRide } : {}) }), [profile, r, recLthr]);
  // The chart opened large (22 Nov 2026, brief Part C): laps and steps, the planned target, zones as of the ride.
  const largeExtras = useMemo<LargeExtras | undefined>(() => {
    if (!shown) return undefined;
    const dayProfile = { ...profile, ftp: rideFtp(r, profile), lthr: recLthr ?? (r.sport === 'ride' ? r.lthrAtRide : undefined) ?? profile.lthr };
    // The measure the target was set in: breathing when ridden or sent by breathing, else the basis the session was planned on.
    const measure: TargetMeasure = (p?.rodeByBreath || p?.sentBreath) && breathZones(profile) ? 've' : (p?.basis ?? basis) === 'hr' ? 'hr' : 'watts';
    const has = measure === 'watts' ? !!shown.watts?.length : measure === 'hr' ? !!shown.heartrate?.length : !!shown.ve?.some((v) => v > 0);
    const forTarget = judgedAs && judgedAs.kind === 'ride' && !testKind && has
      ? playerAligned(readAgainst(judgedAs, dayProfile, measure === 'hr' ? 'hr' : 'power', shown.time, shown.watts, shown.heartrate, laps, shown.pauses), playerLaps) : undefined;
    const steps = judgedAs && judgedAs.kind === 'ride' ? flattenStepsWithSets(judgedAs.blocks).map((x) => x.step) : [];
    const tl = measure === 've' && judgedAs ? buildTimeline(judgedAs, dayProfile) : [];
    const target = forTarget ? targetBands({ measure, analysis: forTarget, free: steps.map((st) => !!st.allOut || !!st.letGo || (measure === 'hr' && !!st.noBpm) || !(st.intensity > 0)), breath: tl.map((x) => breathBand(x, dayProfile)) }) : undefined;
    const aligned = playerAligned(analysis, playerLaps);
    const lapAnalysis = aligned && aligned.aligned === 'laps' ? aligned : undefined;
    return {
      id: r.id,
      raw: { time: shown.time, watts: shown.watts, heartrate: shown.heartrate, distance: shown.distance, altitude: shown.altitude, ve: shown.ve, cadence: shown.cadence, pauses: shown.pauses },
      page: { power: rideWatts(r), avgWatts: r.averagePower, avgHr: r.averageHr, wattsPerBeat: rideWattsPerBeat(r), drift: testKind ? undefined : r.decoupling },
      laps: lapMarks({ laps: laps ?? undefined, analysis: lapAnalysis, names: lapNames?.matched ? lapNames.names : undefined }),
      target,
      zones: {
        ...(r.sport === 'ride' ? { watts: zoneBands(ridePowerZones(profile), dayProfile.ftp), ve: breathBands(breathZones(profile)) } : {}),
        hr: zoneBands(r.sport === 'ride' ? rideHrZones(profile) : footHrZones(profile), r.sport === 'ride' ? dayProfile.lthr : r.lthrAtRide ?? footLthr(profile)),
      },
      test: !!testKind,
      imperial: miles(profile),
      profile,
      activity: `${fmtDate(r.date, { weekday: 'long', month: 'short', day: 'numeric' })}: ${shownName(r.name, w)} (${KIND_LABEL[r.sport].toLowerCase()})`,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, profile, r, recLthr, playerLaps, analysis, judgedAs, testKind, lapNames?.matched]);
  const tempF = r.averageTempC != null ? (fahrenheit(profile) ? `${Math.round(r.averageTempC * 1.8 + 32)}°F` : `${Math.round(r.averageTempC)}°C`) : undefined;
  // The FTP and threshold heart rate used are listed as plain figures (23 Nov 2026): why each was used is behind the
  // "i" and under Correct this activity, for the rider who wants it.
  const usedSays = { edit };
  const items = [...activityNumbers(r, profile, tempF, p && w?.kind === 'strength' ? p.rpe : undefined, !!testKind, usedSays), ...breathNumbers(shown)];
  const isRide = r.sport === 'ride';
  const noun = KIND_NOUN[r.sport];
  const plannedSecs = w ? (plannedSeconds(w) ?? 0) : 0;
  const shortRec = !!plannedSecs && Math.max(r.seconds, r.elapsedSeconds ?? 0) < plannedSecs * 0.2;
  const handLogged = !!p && p.manualActivityId === r.id;
  const refused = !p && data.planned.find((x) => x.notActivityIds?.includes(r.id));
  const refusedW = refused ? findWorkout(data.mine, refused.workoutId) : undefined;
  const [busy, setBusy] = useState(false);
  // Download at any time (12 Nov 2026).
  const [downloading, setDownloading] = useState(false);
  const differentWorkout = async () => {
    if (!p || !w) return;
    const home = p.plannedFor ?? p.date;
    const past = home < today() ? ' (missed, as its day has passed)' : '';
    const where = p.plannedFor ? ` on ${shortDay(p.plannedFor)}` : '';
    if (!await ask(`Was this ${clock(r.seconds)} ${r.name} recording a different workout, not ${w.name}?\n\n${w.name} goes back to to-do${where}${past}. The recording stays as a separate activity and still counts toward your training load. The app will not match it to this session again.`, { ok: 'It was a different workout' })) return;
    setBusy(true);
    await unmatchRecording(p.id);
    notify();
    toast({ ok: true, text: `${w.name} is back to to-do.` });
    setBusy(false);
  };
  const undoLogged = async () => {
    if (!p || !w) return;
    if (!await ask(`Mark ${w.name} as not done?\n\nIts record here is removed, and the activity the app created for it in Intervals.icu is deleted. It goes back to to-do.`, { ok: 'Mark as not done' })) return;
    setBusy(true);
    await undoHandLog(p);
    notify();
    toast({ ok: true, text: `${w.name} is back to to-do.` });
    go('today');
  };
  // "This was a different workout" and "Undo: not done yet" sit under Correct this activity, with the planned session (22 Nov 2026).
  const hubActions = null;
  // Named only where this activity really came from there, and a copy is there to delete (24 Dec 2026).
  const [connected, setConnected] = useState(false);
  useEffect(() => { void credentials().then((x) => setConnected(!!x)); }, []);
  const onService = connected && r.source !== 'file';
  const deleteIt = async () => {
    const also = p && w ? `\n\n${w.name} goes back to to-do${p.plannedFor ? ` on ${shortDay(p.plannedFor)}` : ''}${(p.plannedFor ?? p.date) < today() ? ' (missed, as its day has passed)' : ''}.` : '';
    if (!await ask(`Delete ${r.name} (${fmtDate(r.date)}, ${clock(r.seconds)})?\n\nIt is deleted from ${onService ? 'this app, and from Intervals.icu' : 'this app'}. Your other devices kept in step remove it too. To bring it back, add its file again with Add files.${also}\n\n${await whatStays(r)}`, { ok: 'Delete' })) return;
    setBusy(true);
    try {
      await deleteRecording(r.id);
      notify();
      toast({ ok: true, text: `Deleted ${r.name}.` });
      goBack('rides');
    } catch (e) {
      toast({ ok: false, text: `Not deleted: ${(e as Error).message}` });
      setBusy(false);
    }
  };
  const planLink = p && w ? <a href={`#/workout/${w.id}?from=rides&ride=${r.id}&date=${p.date}`}>{w.name}</a> : null;
  // Nothing to chart for a few seconds of recording, or for a session logged by hand (no device made it).
  const showRecording = !handLogged && Math.max(r.seconds, r.elapsedSeconds ?? 0) >= 120;
  return (
    <div>
      <PageHead back={{ label: 'Activities', href: '#/rides' }} help="activities" title={shownName(r.name, w)} eyebrow={`${isPracticeRide(r) ? `${PRACTICE_RIDE} · ` : ''}${fmtDate(r.date)}${r.sport !== 'ride' ? ` · ${KIND_LABEL[r.sport]}` : ''}${recordedAs(r) ? ` · recorded as ${recordedAs(r)}` : ''}`}><button class="btn sm" onClick={() => setDownloading(true)}>Download</button></PageHead>
      {isPracticeRide(r) && <p class="muted small" style="margin:-6px 0 10px">{PRACTICE_SAYS}</p>}
      <SummaryStrip items={items} />
      <LikeThis ride={r} data={data} />
      <CorrectionsInForce ride={r} edit={edit} />
      <TwoRecordings edits={data.edits} rides={data.ridesAll} only={r.id} top />
      {w && p && !c && (
        <div class="panel hub" style="margin-top:14px;border-color:var(--good)">
          <b style="color:var(--good)">Done</b> <span class="muted">against {planLink}</span>
          {p.plannedFor && <p class="faint small" style="margin-top:2px">planned for {shortDay(p.plannedFor)}</p>}
          <p class="muted small" style="margin-top:4px">{doneAgainst(r.seconds, plannedSecs, handLogged ? 'logged' : 'recorded')}{rideLoad(r) != null ? `, ${midSentence(holdsBoth(r) ? metricNames().load : oneLoadName())} ${loadShown(r)}` : ''}{w.estimatedTss != null ? ` (about ${w.estimatedTss} planned)` : ''}{r.averageHr ? `, average heart rate ${Math.round(r.averageHr)} bpm` : ''}.</p>
          {shortRec && !handLogged && <p class="small" style="margin-top:6px;color:var(--warn)">This recording is much shorter than the session ({lengths(r.seconds, plannedSecs).join(' of ')}). If it was something else, say so under Correct this activity, below.</p>}
          {hubActions}
        </div>
      )}
      {c && w && p && (
        <div class="panel hub" style={`margin-top:14px;border-color:${verdictColor(c.verdict)}`}>
          <b style={`color:${verdictColor(c.verdict)}`}>{c.label}</b> <span class="muted">against {planLink}</span>
          {p.plannedFor && <p class="faint small" style="margin-top:2px">planned for {shortDay(p.plannedFor)}</p>}
          <p class="muted small" style="margin-top:4px">{w.test === 'ramp' && rampTop != null ? `Ramp test: ridden to ${rampTop} W.` : w.test === 'ramp' && streams?.watts?.length ? '' : c.reason}{analysis && !w.test && (c.durationRatio <= 1.25 || analysis.aligned === 'laps') ? ` ${analysis.summary}` : ''}</p>
          {shortRec && <p class="small" style="margin-top:6px;color:var(--warn)">This recording is much shorter than the ride ({lengths(r.seconds, plannedSecs).join(' of ')}). If it was something else, say so under Correct this activity, below.</p>}
          {hubActions}
        </div>
      )}
      {testKind === 'stc' ? <ActivityStcTest ride={r} profile={profile} /> : testKind && streams !== undefined && <ActivityTest ride={r} kind={testKind} streams={streams} profile={profile} mine={data.mine} />}
      {refused && <p class="muted small" style="margin-top:14px">Not matched to a planned session: you said it was a different workout from {refusedW?.name ?? 'the session'} on {fmtDate(refused.date)}.</p>}

      {!p && (r.sport === 'strength' || r.sport === 'mobility' || r.sport === 'walk') && (
        <section class="section">
          <h2>What you did</h2>
          <div style="margin-top:8px"><ActivityWhatYouDid noEffort ride={r} edit={data.edits.find((e) => e.id === r.id)} units={weightSystem(profile)} history={doneHistory(data.planned, data.edits)} /></div>
        </section>
      )}
      {w && p && !isRide && w.kind !== 'ride' && (
        <section class="section">
          <h2>What you did</h2>
          <div style="margin-top:8px"><WhatYouDid noEffort planned={p} workout={w} units={weightSystem(profile)} history={doneHistory(data.planned, data.edits)} /></div>
        </section>
      )}
      {w && p && (
        <section class="section">
          <details class="planned-fold">
            <summary><h2 style="display:inline">What was planned</h2></summary>
            <div class="panel" style="margin-top:10px">
              {w.kind === 'ride' ? <StepsTable blocks={(rodeAs ?? w).blocks} basis={basis} profile={profile} breath={w.bases.includes('hr')} /> : <PlannedList workout={w} />}
              <p class="faint small" style="margin-top:8px">{w.purpose} <a href={`#/workout/${w.id}?from=rides&ride=${r.id}&date=${p.date}`}>The session in full ›</a></p>
            </div>
          </details>
        </section>
      )}

      {showRecording && streams === undefined && <section class="section" aria-busy="true"><div class="stack" style="gap:10px"><Skeleton h={12} w={160} /><Skeleton h={320} r={12} /><Skeleton h={140} r={12} /></div></section>}
      {showRecording && streams === null && <section class="section"><div class="empty small">{streamErr === NO_DETAIL ? NO_DETAIL : streamErr ? `Could not load the recording: ${streamErr}` : r.source === 'file' ? 'The second-by-second recording of this activity is not on this device.' : 'Connect Intervals.icu to see the recording: the route, and power, heart rate, cadence, speed and elevation through the activity.'}</div></section>}
      {showRecording && streams && samples.length > 1 && !hasRoute && !anyChart(samples, r.sport) && <section class="section"><div class="empty small">This recording holds its time and nothing a chart could show: no heart rate, power, cadence or speed.</div></section>}
      {showRecording && streams && samples.length > 1 && (hasRoute || anyChart(samples, r.sport)) && (
        <>
          <section class="section">
            <h2>The recording</h2>
            {fromFile && <p class="small muted" style="margin:4px 0 0">Intervals.icu sent this activity without its detail, so it is shown from the original file kept on this device.</p>}
            <How>{hasRoute ? 'The white marker on the map follows the charts; moving along the route, or tapping it, moves the charts. Green dot: start. Red: finish. ' : ''}{targets ? 'Shaded steps are what was planned; the lines are what you rode.' : r.sport === 'ride' ? 'Rides done from a plan show the planned steps under the lines, in their zone colors.' : ''} Each lane is one measure over the ride, on its own scale. Run a pointer or finger along a lane to read every measure at that moment. The mark at the top right of a lane opens it large, where other measures can be overlaid.</How>
            <div class={`rec-layout${hasRoute ? ' with-map' : ''}`}>
              {hasRoute && <div class="rec-map"><RouteMap samples={samples} hover={hover} onHover={setHover} height="100%" /></div>}
              <div class="rec-charts"><ActivityCharts name={r.name} samples={samples} targets={targets} profile={chartProfile} hover={hover} onHover={setHover} kind={r.sport} indoor={isIndoor(r)} hasMap={hasRoute} breathStop={breathStop} extras={largeExtras} /></div>
            </div>
          </section>
        </>
      )}

      {/* Part A9: a test's steps are an open-ended ramp or a single effort, not targets to meet; its results card says what it showed. */}
      {byBreathSteps && (
        <section class="section">
          <h2>Intervals against plan, by breathing</h2>
          <table class="steps" style="margin-top:8px">
            <tr><td colSpan={2} class="faint small">Step</td><td class="r faint small">Target</td><td class="r faint small">Ridden</td></tr>
            {byBreathSteps.map((s) => (
              <tr key={s.index}>
                <td><span class="z" style={`background:${s.hit ? 'var(--good)' : s.ridden != null && s.ridden < s.low ? 'var(--warn)' : 'var(--z5)'}`} /></td>
                <td>{s.label}<div class="faint small">{clock(s.seconds)}{s.watts ? ` · ${s.watts} W` : ''}</div></td>
                <td class="r num">{s.text}</td>
                <td class="r num" style={`color:${s.hit ? 'var(--good)' : 'var(--ink)'}`}>{s.ridden != null ? `${Math.round(s.ridden)} L/min` : '–'}</td>
              </tr>
            ))}
          </table>
          <p class="faint small" style="margin-top:8px">Average ventilation through each effort against its breathing range{breathProvisional(profile) ? ' (provisional zones)' : ''}. Green: in range. Amber: under. Orange: over.{p?.rodeByBreath ? ' Ridden by breathing in the ride player.' : ' Sent by breathing.'}</p>
        </section>
      )}
      {analysis && !testKind && !byBreathSteps && analysis.steps.some((s) => s.work) && (
        <section class="section">
          <h2>Intervals against plan</h2>
          <table class="steps" style="margin-top:8px">
            <tr><td colSpan={2} class="faint small">Step</td><td class="r faint small">Target</td><td class="r faint small">Ridden</td></tr>
            {analysis.steps.filter((s) => s.work).map((s) => (
              <tr key={s.index}>
                <td><span class="z" style={`background:${s.allOut ? 'var(--z7)' : s.hit ? 'var(--good)' : (s.actual ?? 0) < s.targetLow ? 'var(--warn)' : 'var(--z5)'}`} /></td>
                <td>{s.label}<div class="faint small">{clock(s.endSec - s.startSec)}{s.actualHr ? ` · HR ${s.actualHr}` : ''}</div></td>
                <td class="r num">{s.allOut ? 'All out' : <>{s.targetLow}{s.targetHigh !== s.targetLow ? `–${s.targetHigh}` : ''}</>}</td>
                <td class="r num" style={`color:${s.hit ? 'var(--good)' : 'var(--ink)'}`}>{s.actual ?? '–'}</td>
              </tr>
            ))}
          </table>
          <p class="faint small" style="margin-top:8px">Green: on target. Amber: under. Orange: over. {analysis.aligned === 'laps' ? 'Lined up with the laps your computer recorded.' : 'Laid along the ride’s clock from the start, since the laps didn’t match the plan’s steps; a pause mid-ride shifts the windows.'}</p>
        </section>
      )}
      {((isRide && r.powerZoneSeconds?.length) || r.hrZoneSeconds?.length || breathSecs) && (
        <section class="section">
          <h2>Time in zone</h2>
          <p class="faint small" style="margin:4px 0 10px">How the {noun}'s time was spread across your {isRide ? 'zones' : 'heart-rate zones'}{isRide && r.powerZoneSeconds?.length && r.hrZoneSeconds?.length ? ', by power and by heart rate. Heart rate lags power, so short efforts show more in the power zones' : ''}.</p>
          <div class="panel zonepair">
            {isRide && r.powerZoneSeconds?.length ? <ZoneBars title="Power zones" seconds={r.powerZoneSeconds} /> : null}
            {r.hrZoneSeconds?.length ? <ZoneBars title="Heart-rate zones" seconds={r.hrZoneSeconds} /> : null}
            {breathSecs ? <ZoneBars title={`Breathing zones${breathProvisional(profile) ? ' (provisional)' : ''}`} seconds={breathSecs} names={BREATH_ZONE_NAMES} colours={[1, 2, 3, 4, 5].map(breathZoneVar)} /> : null}
          </div>
          {isRide && r.sweetSpotSeconds && r.powerZoneSeconds?.length ? <p class="small" style="margin-top:8px" title={`Sweet spot is the band from high tempo into low threshold${r.ownNumbers ? '' : ', as Intervals.icu measures it'}. This time is already counted in zones 3 and 4 above.`}>Sweet spot time: <b class="num">{clock(r.sweetSpotSeconds)}</b> <span class="faint">(high tempo to low threshold; already counted in zones 3 and 4)</span></p> : null}
          {[isRide ? coverage(r.powerZoneSeconds, r.seconds, 'power') : null, coverage(r.hrZoneSeconds, r.seconds, 'heart rate')].filter(Boolean).map((t) => <p class="faint small" key={t!} style="margin-top:6px">{t}</p>)}
          <p class="faint small" style="margin-top:6px">{ZONE_KEY}</p>
        </section>
      )}
      {isRide && streams?.watts?.length ? (
        <section class="section">
          <h2>Power distribution</h2>
          <How>Minutes spent in each 25-watt band{rideFtp(r, profile) ? ', colored by zone' : ''}. A steady endurance ride is one tall hump; intervals show two.{coasted >= 60 ? ` The ${clock(coasted)} at zero watts, when you were not pedaling, are left out.` : ''}</How>
          <div class="panel"><PowerDistribution streams={streams} ftp={rideFtp(r, profile)} powerZones={ridePowerZones(profile)} /></div>
        </section>
      ) : null}
      {streams?.intervals?.length ? (
        <section class="section">
          <h2>{r.sport === 'strength' || r.sport === 'mobility' ? 'Sets and rests' : isRide ? 'Laps and intervals' : 'Laps'}</h2>
          <p class="faint small" style="margin:4px 0 10px">{r.sport === 'strength' ? 'Each set ended on the lap button; rests were timed. In order, with heart rate.' : r.sport === 'mobility' ? 'Each stretch or hold, and each move into position, in order, with heart rate.' : playerLaps ? 'Each step you rode, and any lap you pressed, in order.' : isRide && r.source !== 'file' ? 'The laps you pressed and the efforts Intervals.icu found, in order.' : 'The laps in the recording, in order.'}</p>
          {lapNames && !lapNames.matched && w && <p class="faint small" style="margin:-4px 0 10px">The laps don't line up with the {plural(lapSteps!.length, 'step')} of {w.name} (a lap press missed or extra), so they're numbered rather than named.</p>}
          <div class="panel" style="overflow-x:auto"><LapsTable names={lapNames?.names} intervals={streams.intervals} watts={streams.watts} heartrate={streams.heartrate} pauses={streams.pauses} ftp={rideFtp(r, profile)} lthr={r.lthrAtRide ?? (isRide ? profile.lthr : footLthr(profile))} hrZones={isRide ? rideHrZones(profile) : footHrZones(profile)} powerZones={ridePowerZones(profile)} heartRateOnly={!isRide} distance={r.sport === 'run' ? streams.distance : undefined} time={streams.time} imperial={miles(profile)} /></div>
        </section>
      ) : null}
      <section class="section">
        <h2>Numbers</h2>
        {/* (For the whole-journey tests: whether Antogo worked these numbers out itself.) */}
        <div data-own-numbers={r.ownNumbers ? 'yes' : 'no'}><NumbersGrid rows={items} /></div>
      </section>
      {downloading && <DownloadActivity ride={r} data={data} onClose={() => setDownloading(false)} />}
      <StrapDetails activityId={r.id} />
      <CorrectActivity ride={r} hasMap={hasRoute} data={data} planned={p} workout={w} onDifferent={differentWorkout} onUndoLogged={undoLogged} matchByHand={!p ? <MatchByHand ride={r} data={data} /> : undefined} />
      <AboutActivity data={data} streamsReady={!!streams} ride={r} replaced={data.edits.find((e) => e.id === r.id)?.replaced} breathSensor={data.edits.find((e) => e.id === r.id)?.breathSensor ?? (hasBreathing(streams) ? 'through your bike computer' : undefined)} />
      <section class="section">
        <button class="btn danger sm" disabled={busy} onClick={deleteIt}>Delete this activity</button>
        <p class="faint small" style="margin-top:6px">For an accidental recording or a duplicate. {onService ? 'It will be deleted from Intervals.icu too. ' : ''}{p ? `${w?.name ?? 'The session it completed'} goes back to to-do. ` : ''}{playerLaps ? '' : 'If a bike computer or watch recorded it, that device’s own app keeps its own copy; delete it there as well if you want it gone everywhere.'}</p>
      </section>
    </div>
  );
}

/**
 * Diagnostics brief, Part A (7 Nov 2026): the breathing strap's details saved when the ride ended, folded away,
 * with Copy. Only for a ride recorded by the player on this computer with a strap; nothing else on the screen reads it.
 */
/**
 * "Compare with earlier rides like this" (28 Nov 2026): on a ride with power or heart rate, how many rides Antogo
 * would put beside it (the same workout by the calendar, or alike in place, length and effort), and the way there.
 */
function LikeThis({ ride: r, data }: { ride: Ride; data: AppData }) {
  if (r.sport !== 'ride' || !(r.averageHr || r.averagePower)) return null;
  const rides = data.rides.filter((x) => x.sport === 'ride' && (x.averageHr || x.averagePower));
  const n = nominees(r, rides, workoutLinks(data.planned), 0).length;
  if (!n) return null;
  return <p class="small" style="margin:10px 0 0"><a class="btn sm" href={`#/lab/chart/compare?ride=${encodeURIComponent(r.id)}`}>Compare with {n === 1 ? 'the 1 ride' : `the ${n} rides`} like this</a></p>;
}

function StrapDetails({ activityId }: { activityId: string }) {
  const [text, setText] = useState<string | undefined>(undefined);
  useEffect(() => {
    setText(undefined);
    void db.recordings.filter((x) => x.activityId === activityId).first().then((x) => setText(x?.strapLog));
  }, [activityId]);
  if (!text) return null;
  const copy = () => {
    const done = () => toast({ ok: true, text: 'Copied.' });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => window.prompt('Copy these details:', text));
    else window.prompt('Copy these details:', text);
  };
  return (
    <section class="section">
      <details class="planned-fold">
        <summary><h2 style="display:inline">Breathing sensor details</h2> <span class="faint small">on this device</span></summary>
        <div class="panel" style="margin-top:10px">
          <pre class="strap-log">{text}</pre>
          <button class="btn sm" style="margin-top:8px" onClick={copy}>Copy</button>
        </div>
      </details>
    </section>
  );
}

function verdictColor(v: string): string {
  return { nailed: 'var(--good)', done: 'var(--z2)', partial: 'var(--warn)', overcooked: 'var(--z5)', longer: 'var(--warn)', easier: 'var(--warn)', missed: 'var(--bad)' }[v] ?? 'var(--ink-3)';
}

/**
 * Two lengths said the same way: minutes on both sides ("45 min", "60 min"),
 * or hours and minutes ("1:05", "2:00") only when both are an hour or more.
 */
function lengths(a: number, b: number): [string, string] {
  if (a >= 3600 && b >= 3600) { const hm = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }; return [hm(a), hm(b)]; }
  return [`${Math.round(a / 60)} min`, `${Math.round(b / 60)} min`];
}
/** "45 min recorded against 60 min planned", or just "45 min recorded" with nothing planned to compare. */
function doneAgainst(seconds: number, planned: number, verb: string): string {
  if (!planned) return `${lengths(seconds, seconds)[0]} ${verb}`;
  const [a, b] = lengths(seconds, planned);
  return `${a} ${verb} against ${b} planned`;
}
/** "12:48 of 30:38 with heart rate", when the zones cover under 90% of the activity (the strap dropped out, or was on late). */
function coverage(zones: number[] | undefined, seconds: number, what: string): string | null {
  if (!zones?.length || !seconds) return null;
  const covered = zones.reduce((a, b) => a + (b ?? 0), 0);
  return covered > 0 && covered < seconds * 0.9 ? `${clock(Math.round(covered))} of ${clock(Math.round(seconds))} with ${what}.` : null;
}

/** What the device filed the activity as, when that is not what the app counts it as (strength recorded as a ride). */
function recordedAs(r: Ride): string | null {
  const filed = sportOf(r.type, r.averageSpeedMs);
  if (filed === r.sport) return null;
  return { ride: 'a ride', walk: 'a walk', strength: 'a strength session', mobility: 'a mobility session', run: 'a run', other: `"${r.type}"` }[filed];
}

/** Where an activity's training load came from, for the hover text on the list. */
function loadTitle(r: Ride, ftpKnownNow = false): string {
  if (isPracticeRide(r)) return PRACTICE_SAYS;
  if (r.notTraining === 'drive') return 'Not training: at car speed with no power. Counts 0.';
  if (r.notTraining === 'trivial') return 'Not training: under five minutes. Counts 0.';
  if (rideUncounted(r) != null) return `Left out of training load at your request (it would be ${rideUncounted(r)}).`;
  switch (r.tssBasis) {
    case 'power': return `${holdsBoth(r) ? metricNames().load : oneLoadName()}, from power.`;
    case 'heart-rate': return !hasRidePower(r) ? 'Load from heart rate (no power recorded).' : r.scoreByDay && !r.ftpAtRide ? 'Load from heart rate: your FTP on this date is not known.' : 'Load from heart rate: power was recorded for only part of it.';
    case 'intervals': return 'Load as Intervals.icu scored it.';
    case 'log': return 'From what you logged by hand: no device recorded this session.';
    case 'effort': return 'Load from your effort rating.';
    case 'waiting': return `${ftpKnownNow && r.scoreByDay && hasRidePower(r) ? FTP_NOT_KNOWN_THEN : loadWaits({ power: hasRidePower(r) })}.`;
    case 'estimate': return 'Worked out from the time alone: no power and no heart rate were recorded.';
    default: return 'Training load.';
  }
}

/** Activities by week, newest week first, each week's activities newest first. */
function groupByWeek(rides: Ride[]): Array<{ start: string; rides: Ride[] }> {
  const out: Array<{ start: string; rides: Ride[] }> = [];
  for (const r of rides) {
    const ws = weekStart(r.date);
    const g = out.find((x) => x.start === ws);
    if (g) g.rides.push(r); else out.push({ start: ws, rides: [r] });
  }
  return out.sort((a, b) => b.start.localeCompare(a.start));
}

/** A week of activities in the shape the kind bar reads (everything done, nothing outstanding). */
function doneOnly(rides: Ride[]): WeekSummary {
  const byKind = { ride: { done: 0, planned: 0 }, strength: { done: 0, planned: 0 }, walk: { done: 0, planned: 0 }, run: { done: 0, planned: 0 }, mobility: { done: 0, planned: 0 }, other: { done: 0, planned: 0 } };
  for (const r of rides) { byKind[r.sport ?? 'ride'].done += rideLoad(r) ?? 0; byKind[r.sport ?? 'ride'].planned += rideLoad(r) ?? 0; }
  return { start: '', days: [], plannedTss: 0, doneTss: 0, plannedMinutes: 0, doneMinutes: 0, ofPlanTss: 0, ofPlanMinutes: 0, sessionsPlanned: 0, sessionsDone: 0, byKind };
}

/** A small bar of an activity's time in each zone. */
function ZoneStrip({ seconds, power }: { seconds: number[]; power: boolean }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const title = `Time in ${power ? 'power' : 'heart-rate'} zones: ` + seconds.map((s, i) => (s / total >= 0.01 ? `Z${i + 1} ${ZONE_NAMES[Math.min(i, 6)]} ${Math.round((s / total) * 100)}%` : null)).filter(Boolean).join(', ');
  return (
    <span class="zonestrip" title={title} role="img" aria-label={title}>
      {seconds.map((s, i) => s > 0 ? <span key={i} style={`flex:${s};background:${ZONE_VAR[Math.min(i, 6)]}`} /> : null)}
    </span>
  );
}


/**
 * Match an unmatched recording to a planned session by hand: one done a day
 * early or late, or one the watch named in a way the rules do not recognise.
 * Offers the sessions within a week either side that are not done, nearest
 * first, the same kind first.
 */
function MatchByHand({ ride: r, data }: { ride: Ride; data: AppData }) {
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const dist = (p: PlannedWorkout) => Math.abs(Date.parse(p.date) - Date.parse(r.date)) / 864e5;
  const options = data.planned
    .filter((p) => p.status !== 'completed' && dist(p) <= 7)
    .map((p) => ({ p, w: findWorkout(data.mine, p.workoutId) }))
    .filter((x): x is { p: PlannedWorkout; w: NonNullable<typeof x.w> } => !!x.w)
    .sort((a, b) => (a.w.kind === r.sport ? 0 : 1) - (b.w.kind === r.sport ? 0 : 1) || dist(a.p) - dist(b.p));
  // The heading above this is always there, so it is never left standing over nothing (24 Dec 2026).
  if (!options.length) return <p class="faint small" style="margin:4px 0 0">Not matched to a planned session, and none within a week either side is waiting to be done.</p>;
  const chosen = options.find((x) => x.p.id === pick);
  const go2 = async () => {
    if (!chosen) return;
    const kindNote = chosen.w.kind !== r.sport ? ` It will count as ${KIND_LABEL[chosen.w.kind].toLowerCase()}.` : '';
    const moves = chosen.p.date !== r.date ? ` It moves to ${shortDay(r.date)}, the day you did it.` : '';
    if (!await ask(`Match this ${clock(r.seconds)} ${r.name} recording to ${chosen.w.name} (${fmtDate(chosen.p.date)})?\n\nThat session is marked done with it.${moves}${kindNote} You can undo it with This was a different workout.`, { ok: 'Match' })) return;
    setBusy(true);
    try { await matchByHand(chosen.p, chosen.w, r); notify(); toast({ ok: true, text: `Matched to ${chosen.w.name}.` }); }
    catch (e) { toast({ ok: false, text: `Not matched: ${(e as Error).message}` }); }
    finally { setBusy(false); }
  };
  return (
    <div class="match-by-hand">
      <p class="faint small" style="margin:4px 0 10px">If this was one of your planned sessions, done on another day or under another name, match it here and the session is marked done with this recording.</p>
      <div class="row wrap" style="gap:8px;align-items:flex-end">
        <div class="field" style="flex:1;min-width:220px">
          <label>Planned session</label>
          <select value={pick} onChange={(e) => setPick((e.target as HTMLSelectElement).value)}>
            <option value="">Choose a session…</option>
            {options.map(({ p, w }) => <option key={p.id} value={p.id}>{fmtDate(p.date, { weekday: 'short', month: 'short', day: 'numeric' })} · {w.name} ({KIND_LABEL[w.kind].toLowerCase()})</option>)}
          </select>
        </div>
        <button class="btn" disabled={!chosen || busy} onClick={go2}>{busy ? 'Matching…' : 'Match'}</button>
      </div>
    </div>
  );
}

/** The activity's name, what it was (when the device got it wrong), and whether it counts toward training load. */
function AboutActivity({ data, streamsReady, ride: r, replaced, breathSensor }: { data: AppData; streamsReady: boolean; ride: Ride; replaced?: ActivityEdit['replaced']; breathSensor?: string }) {
  const [busy, setBusy] = useState(false);
  // The Garmin rule removed Antogo's copy of this ride: within 30 days, on the computer that has its file, it can come back.
  const [keepable, setKeepable] = useState<string | undefined>();
  useEffect(() => { void keepableRecording(r, replaced).then((x) => setKeepable(x?.id)); }, [r.id, replaced?.playerActivityId, replaced?.recordingId]);
  const keepOurs = async () => {
    if (!await ask(`Keep Antogo's recording of ${replaced!.name} instead?\n\nAntogo's is saved to Intervals.icu and completes the session. This recording from your device stays in its own app and Intervals.icu, left out of training load so the ride counts once.`, { ok: `Keep Antogo's` })) return;
    setBusy(true);
    const res = await keepVeloiqInstead(keepable!, r.id);
    setBusy(false);
    notify();
    toast({ ok: res.ok, text: res.ok ? `Kept Antogo's recording of ${replaced!.name}.` : res.text });
  };
  // What the recording shows (the re-check thinks, 1 Nov): the same sentences the coach reads.
  const [shows, setShows] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => activityWords(r.id).then((w) => { if (alive) setShows(w); return w; });
    // Not read yet (the background pass hasn't reached it), or read before this page downloaded the recording: read it now.
    void load().then(async (w) => { if (alive && (!w.length || streamsReady) && await readOne(r.id, readsInput(data))) void load(); });
    const off = onReadsBuilt(() => void load());
    return () => { alive = false; off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id, streamsReady]);
  if (!shows.length && !breathSensor && !replaced) return null;
  return (
    <section class="section">
      <h2>About this activity</h2>
      <div class="panel stack" style="gap:16px;margin-top:8px">
        {shows.length > 0 && <div class="small stack" style="gap:6px"><span class="faint">What the recording shows</span>{shows.map((t) => <span key={t}>{t}</span>)}</div>}
        {breathSensor && <div class="small"><span class="faint">Breathing sensor:</span> {breathSensor === 'Breathing strap' ? 'Breathing sensor' : breathSensor}</div>}
        {replaced && (
          <div class="row wrap" style="gap:8px 12px;align-items:center">
            <span class="small" style="flex:1;min-width:220px">Your device and Antogo's ride player both recorded this ride. This one, your device's, was kept, since it's the one in your device's own app, and Antogo's copy was removed so the ride counts once.{!keepable && undoWindowOpen(replaced) ? " To keep Antogo's instead, open this recording on the computer you rode on." : ''}</span>
            {keepable && <button class="btn sm" disabled={busy} onClick={() => void keepOurs()}>Keep Antogo's instead…</button>}
          </div>
        )}
      </div>
    </section>
  );
}

/** The headline numbers across the top of an activity, before the detail: the few a rider looks for first. The full list stays under Numbers. */
/** Load, then power, in the family that leads. */
const headline = () => ['Moving time', 'Time', 'Distance', ...(family() === 'effective' ? ['Effective Load', 'Load', 'Effective Power'] : ['Training load', 'Weighted power']), 'Average heart rate', 'Total climbing', 'Average pace'];
const SHORT: Record<string, string> = { 'Moving time': 'moving time', Time: 'time', Distance: 'distance', Load: 'load', 'Average heart rate': 'average heart rate', 'Total climbing': 'climbing', 'Average pace': 'average pace' };
function SummaryStrip({ items }: { items: Array<[string, string | number | undefined, string?]> }) {
  const shown = headline().map((k) => items.find(([n, v]) => n === k && v !== undefined && v !== '')).filter((x): x is [string, string | number, string?] => !!x).slice(0, 5);
  if (shown.length < 2) return null;
  return (
    <div class="sum-strip">
      {shown.map(([k, v, hint]) => <div key={k} title={hint}><b class="num">{v}</b><span>{FULL_IN_STRIP.has(k) ? midSentence(k) : SHORT[k]}</span></div>)}
    </div>
  );
}

/** An STC test's result on its activity's page: as the player worked it out, with what the rider chose. */
function ActivityStcTest({ ride: r, profile }: { ride: Ride; profile: NonNullable<AppData['profile']> }) {
  const [t, setT] = useState<{ result?: TestResult; rec?: string } | undefined>(undefined);
  useEffect(() => {
    void Promise.all([getSetting<TestResult | null>(stcResultKey(r.id), null), db.recordings.filter((x) => x.activityId === r.id || x.localId === r.id).first()])
      .then(([kept, rec]) => setT({ result: kept ?? (rec?.test?.kind === 'stc' ? rec.test : undefined), rec: rec?.id }));
  }, [r.id]);
  if (!t?.result) return null;
  const change = (x: TestResult) => {
    setT({ ...t, result: x });
    void setSetting(stcResultKey(r.id), x);
    if (t.rec) void patchRecording(t.rec, { test: x });
  };
  return <div class="panel" style="margin-top:14px"><TestResults result={isPracticeRide(r) ? { ...t.result, simulated: true } : t.result} profile={profile} onChange={change} compact testDay={r.date} /></div>;
}

/**
 * A test's results on its activity page: the player's own results when its
 * recording is on this computer (with what the rider chose), otherwise worked
 * out from Intervals.icu's streams (a 20-minute test ridden on the Garmin, or
 * the ride seen from another device). Update is offered while the suggestion
 * differs from the setting, so a Keep at the time can be changed later.
 */
function ActivityTest({ ride: r, kind, streams, profile, mine }: { ride: Ride; kind: 'ramp' | '20min' | 'lthr'; streams: StreamSet | null; profile: NonNullable<AppData['profile']>; mine: AppData['mine'] }) {
  const [rec, setRec] = useState<Recording | null | undefined>(undefined);
  const [kept, setKept] = useState<TestResult | null | undefined>(undefined);
  const [ctx, setCtx] = useState<RampContext | undefined>(undefined);
  useEffect(() => {
    void db.recordings.filter((x) => x.activityId === r.id).first().then((x) => {
      setRec(x ?? null);
      // Part A: read against the settings the test was ridden with (the recording knows them), the highest heart rate seen, and the riding's FTP.
      void rampContextFor({ ftp: x?.ftp ?? r.ftpAtRide ?? profile.ftp, lthr: x?.lthr ?? profile.lthr, maxHr: profile.maxHr }, r.id).then(setCtx);
    });
    void getSetting<TestResult | null>(testResultKey(r.id), null).then(setKept);
  }, [r.id]);
  const [own, setOwn] = useState<TestResult | undefined>(undefined);
  if (rec === undefined || kept === undefined || (kind === 'ramp' && !ctx)) return null;
  // 24 Dec 2026: a ride matched to a test that was not ridden as one, and does not look like one, gives no FTP. What the
  // rider already acted on (kept) stays as it was.
  if (!kept && !own && (rec || (kind === 'lthr' ? streams?.heartrate : streams?.watts)?.length) && !readAsTest(kind, { name: r.name, testName: testNameFor(kind, r.name), rec: rec ?? undefined, recIs: rec?.workoutId ? findWorkout(mine, rec.workoutId)?.test : undefined, watts: streams?.watts, heartrate: streams?.heartrate, time: streams?.time, pauses: streams?.pauses })) {
    if (kind === 'lthr') return <p class="small" style="margin-top:14px">This ride doesn’t look like a threshold heart-rate test, so no threshold heart rate is taken from it. If it was something else, say so under Correct this activity, below.</p>;
    return <p class="small" style="margin-top:14px">This ride doesn’t look like {kind === 'ramp' ? 'a ramp test' : 'a 20-minute test'}, so no FTP is taken from it. If it was something else, say so under Correct this activity, below.</p>;
  }
  const stored = own ?? (rec?.test?.breath && !kept?.breath ? rec.test : undefined) ?? kept ?? rec?.test;
  // Part A (4 Nov 2026): a ramp worked out before the ramp was judged is read again from its recording on this computer, keeping what the rider chose.
  // Shown, not saved: it is kept only when the rider acts on it.
  const ramp = LIBRARY.find((x) => x.test === 'ramp');
  const again = kind === 'ramp' && rec?.samples.length && ramp && (!stored || (stored.v ?? 0) < TEST_RESULT_VERSION)
    ? withActions(rampResult(rec, buildTimeline(ramp, { ...profile, ftp: rec.ftp }, { rampStep: rec.rampStep, rampEndAt: rec.rampEndAt }), profile.weightKg, ctx), stored ?? undefined)
    : undefined;
  const fromStreams = streams && (!stored || (kind === 'ramp' && (stored.v ?? 0) < TEST_RESULT_VERSION && stored.fromStreams))
    ? withActions(kind === 'lthr' ? lthrFromStreams(streams) : resultFromStreams(kind, streams.watts, streams.heartrate, profile.weightKg, streams.time, kind === 'ramp' ? ctx : { ftp: rec?.ftp || r.ftpAtRide }), stored ?? undefined)
    : undefined;
  const found: TestResult | undefined = again ?? fromStreams ?? stored;
  if (!found) return null;
  // Step 4 (3 Nov 2026): a ramp ridden with a breathing strap but read before breathing thresholds existed is read for them here,
  // for showing; it is kept only when the rider acts on it (Update, Use these zones, Keep), so a rougher copy never replaces a better one.
  const late = kind === 'ramp' && !found.breath && streams ? rampBreathingFromStreams(streams, found.endedAt, ctx) : undefined;
  // A 20-minute test kept from before the trainer let go of it (24 Dec 2026): what is kept stays as it is; the page says when the power was the trainer's.
  const held = kind === '20min' && !found.trainerHeld ? (() => {
    const at = rec?.ftp || r.ftpAtRide, ws = rec?.samples.length ? rec.samples.map((x) => x.w) : streams?.watts;
    return at && ws ? resultFromStreams('20min', ws.map((x) => x ?? 0), undefined, undefined, rec?.samples.length ? undefined : streams?.time, { ftp: at }).trainerHeld : undefined;
  })() : undefined;
  const shownAs: TestResult = { ...found, ...(held ? { trainerHeld: held } : {}), ...(isPracticeRide(r) ? { simulated: true } : {}) };
  const result: TestResult = late ? { ...shownAs, ...breathFields(late), lthrEstimate: found.lthrEstimate ?? late.vt2?.hr, lthrBefore: found.lthrBefore ?? (late.vt2?.hr ? profile.lthr : undefined) } : shownAs;
  const change = (x: TestResult) => {
    setOwn(x);
    void setSetting(testResultKey(r.id), x);
    if (rec) void patchRecording(rec.id, { test: x });
  };
  return <div class="panel" style="margin-top:14px"><TestResults result={result} profile={profile} onChange={change} compact testDay={r.date} /></div>;
}
