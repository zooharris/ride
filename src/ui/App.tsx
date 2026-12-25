import { markPracticeRides } from '../sync/records';
import { plural } from '../engine/plural';
import { correctSavedWords } from '../data/savedWords';
import { warmLibrary } from '../library/warm';
import { offerServiceNumbers } from './serviceNumbers';
import { applyHealthRemoval, markOldFills, readHealth } from '../health';
import { applyArrivedChoices, ensureReadings } from '../data/sources';
import { GarminKey } from './screens/GarminKey';
import { Notices } from './screens/Notices';
import { db } from '../data/db';
import { arrival, canGoBack, useRoute } from './router';
import { loadAppData, notify, useAppData } from './store';
import { useEffect, useRef } from 'preact/hooks';
import { startChangeOver } from '../sync/syncService';
import { loadRampStep } from './useRampStep';
import { askToKeep } from '../data/keepSafe';
import { keepInStep } from '../data/inStep';
import { autoSync, credentials, matchHistory, onHistoryMatched, onSyncRunning, syncRunning } from '../sync/syncService';
import { finishLeaving } from '../sync/leaving';
import { fillPlanReasons, keepEasyDaysEasy, keepRetiredRides, moveSessionsToLibrary, nameRideSessions, retargetFootSessions, retireCreatedWorkouts } from './planService';
import { Today } from './screens/Today';
import { Calendar } from './screens/Calendar';
import { Library } from './screens/Library';
import { WorkoutScreen } from './screens/Workout';
import { Rides } from './screens/Rides';
import { Settings } from './screens/Settings';
import { Hub } from './connect/Hub';
import { HealthPage } from './connect/HealthPage';
import { IntervalsPage } from './connect/IntervalsPage';
import { SourcesPage } from './connect/SourcesPage';
import { FolderPage } from './connect/FolderPage';
import { CoachPage } from './connect/CoachPage';
import { DevicesPage } from './connect/DevicesPage';
import { CoachQuestion } from './connect/CoachQuestion';
import { Onboarding } from './screens/Onboarding';
import { Builder } from './screens/Builder';
import { SessionBuilder } from './screens/SessionBuilder';
import { BuildChooser } from './screens/BuildChooser';
import { RunBuilder } from './screens/RunBuilder';
import { findWorkout } from './store';
import { buildPowerCurves, curveContext } from './powerCurves';
import { useKeepBests } from './bests';
import { buildReads, readsInput } from './reads';
import { ensureJudgment } from './judgeService';
import { Plan } from './screens/Plan';
import { PlanPage } from './screens/PlanPage';
import { Lab } from './screens/Lab';
import { Insights } from './screens/Insights';
import { Help } from './screens/Help';
import { Export } from './screens/Export';
import { PrintView } from './screens/Print';
import { Player } from './screens/Player';
import { sendWaitingRides, tidyRecordings } from '../player/rides';
import { watchGarminRule } from './garminWatch';
import { Icon } from './icons';
import { FramedLogo, Logo } from './Brand';
import { toast, Toaster } from './Toast';
import { AddFilesHost } from './AddFiles';
import { cutShortWords, sayCutShort } from '../import/importer';
import { APP_SHORT_NAME } from '../appName';
import { UpdateBanner } from './UpdateBanner';
import { BarHelp, Skeleton } from './PageHead';
import { SideBlocks, SideStatus } from './SideBlocks';

const TABS = [
  { path: 'today', label: 'Today', icon: <Icon.sun /> },
  { path: 'calendar', label: 'Calendar', icon: <Icon.calendar /> },
  { path: 'rides', label: 'Activities', icon: <Icon.ride size={22} /> },
  // Insights and the Lab took Progress's place in the menu on 28 Nov 2026; every Progress card lives on in the Lab. The Lab's
  // own entry is in the wide menu; on a phone it is reached from Insights, or first, by the "opens on" choice.
  { path: 'insights', label: 'Insights', icon: <Icon.insights /> },
  { path: 'lab', label: 'The Lab', icon: <Icon.lab />, railOnly: true },
  { path: 'library', label: 'Library', icon: <Icon.library /> },
  { path: 'plan', label: 'Plan', icon: <Icon.plan /> },
  { path: 'settings', label: 'Settings', icon: <Icon.settings />, railOnly: true, railFirst: true },
  { path: 'help', label: 'Help', icon: <Icon.help />, railOnly: true },
];

export function App() {
  const route = useRoute();
  const data = useAppData();
  useKeepBests(data);
  // Merge with the rider's other devices on launch and whenever the app comes back to the front (at most once a minute),
  // then bring this device's history level with theirs.
  // The rider's record lives on this device, so the browser is asked to keep it for good (22 Nov 2026).
  useEffect(() => { void askToKeep(); void loadRampStep(); }, []);
  // Back and forward from the keyboard, as in a browser: Command and [ or ] (Control on other keyboards). The Mac app
  // has no browser around it to do this (1 Dec 2026).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key !== '[' && e.key !== ']')) return;
      e.preventDefault();
      if (e.key === '[') { if (canGoBack()) history.back(); } else history.forward();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    let last = 0;
    const run = async () => {
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      const c = await credentials();
      // 26 Dec 2026: copies of changed sessions that closing the app, or being offline, left at the service.
      void finishLeaving(c).catch(() => undefined);
      // Sources (11 Dec 2026): the readings already here get their source once, and a choice made elsewhere applies here.
      try { await ensureReadings(); if (await applyArrivedChoices()) notify(); } catch { /* tried again next time */ }
      try { if (await applyHealthRemoval() || await markOldFills()) notify(); } catch { /* tried again next time */ }
      // Apple Health (11 Dec 2026), on the iPhone and iPad, once the rider has turned reading on: what is new since the last read.
      void readHealth().then((r) => { if (r.days || r.added || r.matched) notify(); }).catch(() => undefined);
      await keepInStep(c); if (c) void matchHistory();
      // Stage 1 (22 Nov 2026): activities not yet on Antogo's own numbers change over, in the background.
      // Once any have changed, the coach's readings that waited for them are made (Build 1, Stage 1).
      // Rides ridden for practice before they were marked as such are marked first, so they leave every total with it.
      try { await markPracticeRides(); } catch { /* tried again next time */ }
      // An import that closing the app cut short is said once (24 Dec 2026): the rides that never came in look like none at all.
      void sayCutShort((b) => toast({ ok: false, text: cutShortWords(b, APP_SHORT_NAME) })).catch(() => {});
      void startChangeOver().then(async (n) => { if (n && (await buildReads(readsInput(await loadAppData())))) notify(); }).catch(() => { /* tried again next time */ });
      // 23 Dec 2026: easy days a plan gave the old Upperville keep the same ride, under the name Clarke's Gap. Nothing is said: only the name changes.
      try { if (await keepEasyDaysEasy()) await keepInStep(c); } catch { /* runs again at the next start */ }
      // 24 Dec 2026: days that hold the thirty-minute Fort Hunt keep the same ride, under the name Reston.
      try { if (await keepRetiredRides()) await keepInStep(c); } catch { /* runs again at the next start */ }
      // Batch 6: walks and runs on the calendar move to their new targets once, after the merge, so a
      // device that already has another device's conversion does nothing.
      try {
        const r = await retargetFootSessions(c);
        if (r.walks || r.runs) {
          await keepInStep(c);
          const parts = [r.walks ? `${r.walks} walk${r.walks === 1 ? '' : 's'} now easy (no minimum, up to the top of zone 2)` : '', r.runs ? `${r.runs} run${r.runs === 1 ? '' : 's'} now on your foot zones` : ''].filter(Boolean).join(' and ');
          const sent = r.resent ? ` ${r.resent} re-sent to your devices with the new targets.` : '';
          const failed = r.failed ? ` ${r.failed} could not be re-sent: use Send on the Calendar.` : '';
          toast({ ok: !r.failed, text: `Updated your calendar: ${parts}.${sent}${failed}` });
        }
      } catch { /* the conversion runs again at the next start */ }
      // Batch 6 B4: rides the plan put on the calendar before plans were built from the Library take
      // their Library names, after the walk re-target above.
      try { if (await nameRideSessions()) await keepInStep(c); } catch { /* runs again at the next start */ }
      // 22 Dec 2026: Antogo's own saved sentence with a word it no longer uses.
      try { if (await correctSavedWords()) { notify(); await keepInStep(c); } } catch { /* runs again at the next start */ }
      // 30 Oct 2026 (the plan engine): strength the planner built itself moves onto the Library's sessions, once.
      try {
        const r = await moveSessionsToLibrary();
        if (r.moves.length) {
          await keepInStep(c);
          toast({ ok: !r.failed, text: `Your plan’s sessions now come from the Library.${r.resent ? ` ${r.resent} re-sent to your devices.` : ''}${r.failed ? ` ${r.failed} could not be re-sent: use Send on the Calendar.` : ''}` });
        }
      } catch { /* runs again at the next start */ }
      // 30 Oct 2026: sessions of a plan placed before reasons were stored get theirs, once.
      try { if (await fillPlanReasons()) await keepInStep(c); } catch { /* runs again at the next start */ }
      // Batch 6 B2.6: workouts Part B briefly let a plan add to the Library are retired.
      // Rides recorded by the player that are not saved yet, or not yet sent on to Intervals.icu, are tried now (quietly; Today shows any not saved).
      try { const r = await sendWaitingRides(); if (r.sent) { notify(); toast({ ok: true, text: `${r.sent} recorded ride${r.sent === 1 ? '' : 's'} saved.` }); } await tidyRecordings(); } catch { /* tried again next time */ }
      // Step 2b (30 Oct 2026): the per-ride cache (curve, heart rate alongside power, hard sessions judged) fills in
      // the background, so Today's FTP messages have their evidence without a visit to Progress.
      try { const d = await loadAppData(); buildPowerCurves(d.rides, (p) => { if (p.total && p.done === p.total) notify(); }, curveContext(d.profile, d.planned, (id) => findWorkout(d.mine, id))); } catch { /* tried again next time */ }
      // 1 Nov 2026: the coach's old review after a sync is replaced by its judgment of the day; the old setting goes (on every device).
      try { if (await db.settings.get('coachReview')) await db.settings.delete('coachReview'); } catch { /* next start */ }
      // The re-check thinks (1 Nov 2026): every activity of the last 12 weeks is read once, planned or not.
      try { const d = await loadAppData(); void buildReads(readsInput(d)).then((n) => { if (n) notify(); }); } catch { /* tried again next time */ }
      try { const n = await retireCreatedWorkouts(); if (n) { await keepInStep(c); toast({ ok: true, text: `${n} session${n === 1 ? '' : 's'} on your calendar now use${n === 1 ? 's' : ''} the nearest Library workout.` }); } } catch { /* runs again at the next start */ }
    };
    const off = onHistoryMatched((r) => {
      notify();
      if (r.activities || r.wellness) toast({ ok: true, text: `Loaded ${plural(r.activities, 'older activity', 'older activities')} and ${plural(r.wellness, 'day')} of wellness, so this device has the same history as your others.` });
    });
    // Pull from Intervals.icu when the app opens and whenever it comes back to the front, if the last
    // pull is ten minutes old or more (Batch 9 A1). The coach's judgment (1 Nov 2026) is asked for after
    // every pull below, and only when what it is made from has changed; ensureJudgment checks that itself.
    const pull = () => autoSync(async () => { notify(); })
      .then((ran) => { if (ran) notify(); });
    run();
    pull();
    warmLibrary();
    watchGarminRule();
    // After every pull the per-ride cache reads any new ride, so a Garmin ride with breathing is learned from (2A, 31 Oct).
    const offPulled = onSyncRunning(() => {
      if (syncRunning()) return;
      void loadAppData().then((d) => buildPowerCurves(d.rides, () => {}, curveContext(d.profile, d.planned, (id) => findWorkout(d.mine, id)))()).catch(() => {});   // no progress wanted: unsubscribe at once, the build runs on
      // Reads first, so the coach sees what the new activities show; then the judgment, if anything it is made from changed.
      void loadAppData().then((d) => buildReads(readsInput(d))).then(async (n) => { if (n) notify(); await ensureJudgment(await loadAppData()); }).catch(() => {});
    });
    const onVis = () => { if (document.visibilityState === 'visible') { run(); pull(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); off(); offPulled(); };
  }, []);
  // A number the setup left unknown or estimated that has just become the rider's own (a test, Settings, Intervals.icu): said once.
  useEffect(() => {
    const on = (e: Event) => toast({ ok: true, text: String((e as CustomEvent).detail) });
    window.addEventListener('antogo:numbers-settled', on);
    return () => window.removeEventListener('antogo:numbers-settled', on);
  }, []);
  // Numbers that differ in Intervals.icu are asked about, never taken; not while a ride is on the screen (24 Dec 2026).
  useEffect(() => { if (data.profile && route.parts[0] !== 'play') void offerServiceNumbers().catch(() => undefined); }, [data, route.path]);
  // A new screen starts at its top; a screen returned to (Back, or the browser's back or forward) is put
  // back where it was left (8 Nov 2026). A change of query inside a screen (the Calendar's ?d=) does not
  // jump; a screen that places itself (the Calendar's focused day, Progress's chart) scrolls after this.
  const lastPath = useRef(route.path);
  useEffect(() => {
    const { nav, scroll } = arrival();
    const moved = lastPath.current !== route.path;
    lastPath.current = route.path;
    if (scroll !== undefined) {
      // The page may still be filling in: try again briefly until it is tall enough to reach the spot.
      const put = (tries: number) => { window.scrollTo(0, scroll); if (Math.abs(window.scrollY - scroll) > 2 && tries > 0) setTimeout(() => put(tries - 1), 50); };
      put(6);
    } else if (moved && nav !== 'replace') window.scrollTo(0, 0);
  }, [route.raw]);
  // Setup giving way to the app is a new page too, though the address may not change: Today used to open wherever setup had been scrolled to.
  const set = !!data.profile, wasSet = useRef(set);
  useEffect(() => { if (data.loaded && set !== wasSet.current) { wasSet.current = set; window.scrollTo(0, 0); } }, [data.loaded, set]);
  if (!data.loaded) return <Loading />;
  if (!data.profile) return <Onboarding />;

  const [root, id] = route.parts;
  if (root === 'print') return <PrintView data={data} planId={id} params={route.params} />;
  // The ride player has the whole window, without the app's menu.
  if (root === 'play') return <><Player data={data} parts={route.parts} /><Toaster /></>;
  let screen;
  switch (root) {
    // The list screens read their view (filters, tab, month) from the address when they open, so each
    // address is its own screen: the sidebar's plain link opens it fresh, Back opens it as it was left.
    case 'calendar': screen = <Calendar key={route.raw} data={data} params={route.params} />; break;
    case 'library': screen = <Library key={route.raw} data={data} />; break;
    case 'workout': screen = <WorkoutScreen data={data} id={id} params={route.params} />; break;
    case 'build': {
      const copyId = route.params.get('copy') ?? undefined;
      const source = id ? findWorkout(data.mine, id) : copyId ? findWorkout(data.mine, copyId) : undefined;
      const kind = (source?.kind ?? route.params.get('kind') ?? '') as string;
      const key = id ?? copyId ?? `new-${kind}`;
      screen = !kind ? <BuildChooser /> : kind === 'run' ? <RunBuilder key={key} data={data} id={id} copyId={copyId} />
        : kind === 'strength' || kind === 'mobility' || kind === 'walk'
        ? <SessionBuilder key={key} data={data} kind={kind} id={id} copyId={copyId} />
        : <Builder key={key} data={data} id={id} copyId={copyId} />;
      break;
    }
    case 'plan': screen = id ? <PlanPage data={data} id={id} editing={route.parts[2] === 'edit'} /> : <Plan data={data} />; break;
    // An old link to Progress opens what took its place: the fitness chart with its overlays, in the Lab.
    case 'progress': screen = <Lab key="progress" data={data} parts={['lab', 'chart', 'overlay']} />; break;
    case 'insights': screen = <Insights key={route.path} data={data} parts={route.parts} params={route.params} />; break;
    case 'lab': screen = <Lab key={route.path} data={data} parts={route.parts} />; break;
    case 'rides': screen = <Rides key={route.raw} data={data} id={id} />; break;
    // Settings › Connections (11 Dec 2026): the hub and each connection's page.
    case 'settings': {
      const sub = route.parts[1] === 'connections' ? route.parts[2] ?? '' : null;
      screen = sub === null ? <Settings data={data} />
        : sub === 'garmin' ? <GarminKey /> : sub === 'apple-health' ? <HealthPage /> : sub === 'intervals' ? <IntervalsPage />
        : sub === 'sources' ? <SourcesPage /> : sub === 'folder' ? <FolderPage /> : sub === 'coach' ? <CoachPage /> : sub === 'devices' ? <DevicesPage /> : <Hub />;
      break;
    }
    case 'export': screen = <Export data={data} />; break;
    case 'garmin-key': screen = <GarminKey />; break;
    case 'notices': screen = <Notices />; break;
    // TEMPORARY (22 Nov 2026): the one-time check of Antogo's numbers; not linked, removed in the follow-up.
    case 'help': screen = <Help params={route.params} page={route.parts[1]} />; break;
    default: screen = <Today data={data} />;
  }
  const active = root === 'workout' ? (route.params.get('from') ?? 'library') : root === 'build' ? 'library' : (root === 'export' || root === 'garmin-key' || root === 'notices') ? 'settings' : root || 'today';

  return (
    <div class="shell">
      <nav class="nav">
        <div class="brand"><FramedLogo width={160} /></div>
        {TABS.map((t) => [
          'railFirst' in t && t.railFirst ? <SideBlocks key="side" data={data} page={active} /> : null,
          <a key={t.path} href={`#/${t.path}`} aria-current={active === t.path ? 'page' : undefined} class={`${active === t.path ? 'active' : ''}${'railOnly' in t && t.railOnly ? ' rail-only' : ''}${'railFirst' in t && t.railFirst ? ' rail-first' : ''}`}>{t.icon}<span>{t.label}</span></a>,
          'groupEnd' in t && t.groupEnd ? <div key={`${t.path}-sep`} class="nav-sep" /> : null,
        ])}
        <SideStatus page={active} />
      </nav>
      <header class="topbar">
        <Logo height={26} tag="beside" />
        <BarHelp />
        <a href="#/settings" class="help-link" aria-label="Settings" style="margin-left:0"><Icon.settings size={20} /></a>
      </header>
      <main class="main"><UpdateBanner />{screen}</main>
      <CoachQuestion />
      <AddFilesHost />
      <Toaster />
    </div>
  );
}

/** What shows for the moment before the database answers: the shell's shape, shimmering. */
function Loading() {
  return (
    <div class="shell">
      <main class="main" aria-busy="true">
        <div class="stack" style="gap:14px">
          <Skeleton h={12} w={140} />
          <Skeleton h={30} w={220} />
          <Skeleton h={220} r={12} />
          <Skeleton h={120} r={12} />
        </div>
      </main>
    </div>
  );
}
