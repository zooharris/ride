import { plural } from '../../engine/plural';
import { activitySources, type ActivitySources } from '../../sync/keeper';
import { PlayerSettings } from '../PlayerSettings';
import { NumberBox } from '../NumberBox';
import { Fold } from '../Fold';
import { useHasKey } from '../thresholdService';
import { CoachFtp, CoachZones } from '../ThresholdAdvice';
import { DAY_SHORT, dayOrder, setFirstDay, fmtDate } from '../derived';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatPace, parsePace } from '../../engine/run';
import type { AppData } from '../store';
import { notify, useSyncState } from '../store';
import { db, getSetting, loadProfile, saveProfile, setSetting, riderProfile } from '../../data/db';
import { ThresholdHistoryPanel } from '../ThresholdHistory';
import { leaveFreely, readQuery } from '../router';
import { MetricsSetting } from '../Metrics';
import { ThresholdSummary } from '../ThresholdStatus';
import { startChangeOver } from '../../sync/syncService';
import { askToKeep, keepSafeState, type KeepSafe } from '../../data/keepSafe';
import { importBatches, mergeFileCopies, undoImport, watchImport, type ImportBatch } from '../../import/importer';
import { backupSummaryOf, downloadBackup, enterAgainWords, keptWords, restoreBackupFile, type RestoreMode } from '../../data/backup';
import { ADDED_WORDS, backupDone, backupMade, restoreDone } from '../../data/restoreWords';
import { deviceStanding, deviceVia, onDeviceSync, type DeviceVia } from '../../data/devicesync';
import { folderState, type FolderState } from '../../data/folderSync';
import type { Basis, Profile } from '../../engine/types';
import { breathFrom, breathZones, footHrZones, footLthr as footThreshold, ladderPcts, ladderTops, rideHrZones, ridePowerZones, standardBreathPcts, tableOf, validBreathTops, validTops, type Zone, type ZoneMode } from '../../engine/zones';
import { numbersToPush, pushAthleteNumbers, type IntervalsCredentials } from '../../sync/intervals';
import { APP_NAME, APP_SHORT_NAME, COPYRIGHT } from '../../appName';
import { applyUpdate, buildTime, checkForUpdate, updateReady } from '../update';
import { appKind, appUpdate, inApp, MAC_DOWNLOAD, thisDevice } from '../../shell';
import { COPIES_WORDS, DAYS_NOTE, internetWords, MATCHED } from '../dataWords';
import { MacUpdateLine } from '../UpdateBanner';
import { ZONE_VAR } from '../Profile';
import { toast, toastAfterReload } from '../Toast';
import { PageHead } from '../PageHead';
import { Icon } from '../icons';
import { getHemisphere, getSeasonChoice, getThemeChoice, setHemisphere, setSeasonChoice, setThemeChoice, type Hemisphere, type SeasonChoice, type ThemeChoice } from '../theme';
import { activeSeason, SEASON_NAME } from '../season';
import { breathHistory, type BreathHistory } from '../../engine/breathHistory';
import { applyNumbers, breathProfile, zonesFollowFtp } from '../testService';
import { useStc } from '../stcService';
import { BreathHistoryPanel } from '../BreathHistoryPanel';
import { StcHistoryPanel, useZonesFrom, ZonesCompared } from '../StcThresholds';
import { getThresholdCtx } from '../../engine/thresholdCtx';
import { entryOn } from '../../engine/thresholdHistory';
import { inStepNow, keptLines, otherDevicesWords, sourceWords, type InStep } from '../historyWords';
import { historyCoverage, loadHistory } from '../../sync/syncService';
import { keepCounts, keepState, watchKeeping, type KeepState } from '../../sync/keeper';
import { watchChangeOver, type ChangeOverState } from '../../sync/ownService';
import { AddFilesButton } from '../AddFiles';
import { watchPowerCurves, type CurveProgress } from '../powerCurves';
import { addDays, today } from '../../engine/load';
import { useMaxHrSeen } from '../maxHrSeen';
import { maxHrKind } from '../../engine/profileMerge';
import { numberChecks } from '../../engine/numberChecks';
import { estimateOf, forget, isUnknown, powerOnceKnown, knownFtp, knownLthr, knownMaxHr, knownWeight, markMine, settleUnsure } from '../../engine/known';
import type { UnsureNumber } from '../../engine/types';
import { distUnitsOf, legacyUnits, miles, pounds, setPackUnit, weightUnitsOf } from '../../engine/units';
import { ask, useUnsaved } from '../ask';



export function Settings({ data }: { data: AppData }) {
  // Part A5: the highest heart rate seen in the last 12 months of rides, shown under the max-heart-rate box (information only).
  const maxSeen = useMaxHrSeen();
  const [p, setP] = useState<Profile>(data.profile!);
  // The stored numbers this page's copy was made from: Save writes what the rider changed since, and nothing else.
  const base = useRef<Profile>(data.profile!);
  // What the rider has removed on this page: a cleared box, "Back to standard shares". Only these can go (22 Dec 2026).
  const cleared = useRef(new Set<string>());
  const clear = (...keys: Array<keyof Profile>) => { for (const k of keys) cleared.current.add(k); setP((cur) => { const next = { ...cur }; for (const k of keys) delete next[k]; return next; }); };
  // A box that refused what was typed: this page's copy of its number goes back to the stored one, so that no part of what was typed is saved.
  const putBack = (...keys: Array<keyof Profile>) => () => {
    const was = data.profile!;
    for (const k of keys) cleared.current.delete(k);
    setP((cur) => {
      const next = { ...cur } as unknown as Record<string, unknown>, unsure = { ...cur.unsure };
      for (const k of keys) {
        if (was[k] === undefined) delete next[k]; else next[k] = was[k];
        const mark = was.unsure?.[k as UnsureNumber];
        if (mark) unsure[k as UnsureNumber] = mark;
      }
      if (Object.keys(unsure).length) next.unsure = unsure;
      return next as unknown as Profile;
    });
  };
  const hasKey = useHasKey();
  // A card that saved numbers itself (Update, Apply, Use): bring those into this page's copy, so Save never puts the old ones back.
  const SAVED_BY_CARDS = ['ftp', 'ftpSetOn', 'lthr', 'lthrSetOn', 'powerZoneMode', 'powerZonePcts', 'powerZoneWatts', 'hrZoneMode', 'hrZonePcts', 'hrZoneTops', 'vt1Ve', 'vt2Ve', 'breathSetOn', 'breathZoneMode', 'breathZonePcts', 'breathZoneTops', 'updatedAt', 'footLthr', 'unsure'] as const;
  const takeSaved = async () => {
    const stored = await riderProfile();
    if (!stored) return;
    const from = { ...base.current }; for (const k of SAVED_BY_CARDS) (from as Record<string, unknown>)[k] = stored[k];
    base.current = from;
    setP((cur) => { const next = { ...cur }; for (const k of SAVED_BY_CARDS) (next as Record<string, unknown>)[k] = stored[k]; return next; });
  };
  const [standing, setStanding] = useState<'sync' | 'separate' | 'waiting' | 'none'>('none');
  const [via, setVia] = useState<DeviceVia>('off');
  const [folder, setFolder] = useState<FolderState>({});
  const [connected, setConnected] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const setMsg = toast;
  // One zone table at a time: Power, Heart rate (bike and foot) or Breathing. The other tabs stay mounted, so nothing typed is lost by switching.
  const [zoneTab, setZoneTab] = useState<'power' | 'hr' | 'breath'>('power');
  // Today's card opens the page at the thresholds (28 Nov 2026).
  useEffect(() => { if (readQuery().get('open') === 'thresholds') setTimeout(() => document.getElementById('thresholds')?.scrollIntoView({ block: 'start' }), 200); }, []);
  // Zones offered by the Lab's breathing page (1 Dec 2026): put into the table for the rider to edit, never saved here.
  const offered = useRef(false);
  useEffect(() => {
    if (offered.current || !p || readQuery().get('take') !== 'zones') return;
    offered.current = true;
    try {
      const o = JSON.parse(sessionStorage.getItem('antogo.zoneOffer') ?? 'null') as { table?: 'power' | 'hr'; tops?: number[] } | null;
      sessionStorage.removeItem('antogo.zoneOffer');
      if (!o?.tops?.length || !o.tops.every((v, i) => typeof v === 'number' && v > 0 && (i === 0 || v > o.tops![i - 1]))) return;
      setP({ ...p, ...(o.table === 'power' ? { powerZoneMode: 'abs' as const, powerZoneWatts: o.tops } : { hrZoneMode: 'abs' as const, hrZoneTops: o.tops }) });
      setZoneTab(o.table === 'power' ? 'power' : 'hr');
      toast({ ok: true, text: `The zones your breathing thresholds suggest are in the ${o.table === 'power' ? 'Power' : 'Heart rate'} tab below. Change any number, then press Save: nothing is saved until you do.` });
    } catch { /* nothing offered */ }
  }, [p]);
  // For a rider with an STC test, the zones from both FTPs; "Change my zones" opens the table they are set in.
  const [editZones, setEditZones] = useState(false);
  const stcHistory = useStc(`${data.profile?.updatedAt}|${getThresholdCtx()?.stc?.entries.length ?? 0}`);
  const ftpNow = entryOn(getThresholdCtx()?.ftp, today());
  const zonesFrom = useZonesFrom(data.profile, stcHistory, ftpNow?.value === data.profile?.ftp ? ftpNow : undefined);
  const pane = (t: typeof zoneTab) => `margin-top:12px${zoneTab === t ? '' : ';display:none'}`;

  useEffect(() => {
    getSetting<IntervalsCredentials | null>('intervals', null).then((c) => setConnected(!!c?.apiKey));
    getSetting<string | null>('lastBackup', null).then(setLastBackup);
  }, []);
  // How this device stands with the rider's others, read again after a round with them (26 Dec 2026): opened in the first
  // seconds after a start, the page went on offering the restore for a device that stands alone, and would have done it.
  const readStanding = async () => { const now = { standing: await deviceStanding(), via: await deviceVia(), folder: await folderState() }; setStanding(now.standing); setVia(now.via); setFolder(now.folder); return now; };
  useEffect(() => { void readStanding(); return onDeviceSync(() => void readStanding()); }, []);

  const upd = <K extends keyof Profile>(k: K, v: Profile[K]) => setP({ ...p, [k]: v });
  // The page has unsaved changes when a number differs from the stored copy. The record's own bookkeeping (when each
  // number last changed) is not a number: a round with the rider's other devices can rewrite it just after a save.
  const bare = (q: Profile | null | undefined) => { const { changed: _c, removed: _r, updatedAt: _u, id: _i, ...rest } = (q ?? {}) as Profile & { changed?: unknown; updatedAt?: unknown; id?: unknown }; return JSON.stringify(rest); };
  // The page follows the stored numbers while nothing on it has been changed (2 Dec 2026): another device's newer
  // numbers arriving, or a restore, used to leave the page showing what it held when it opened, and a Save then put
  // those back. Once the rider has typed something, the page is theirs until Save or Discard.
  const taken = useRef(bare(data.profile));
  useEffect(() => {
    const now = bare(data.profile);
    if (now === taken.current || !data.profile) return;
    if (bare(p) === taken.current) { setP(data.profile); base.current = data.profile; cleared.current.clear(); }
    taken.current = now;
  }, [data.profile]);
  const dirty = bare(p) !== bare(data.profile);
  // Asked only about what the rider has changed and not saved: not while Save is at work, nor when newer numbers have arrived
  // from elsewhere and this page is about to take them up.
  const [saving, setSaving] = useState(false);
  useUnsaved(dirty && !saving && bare(p) !== bare(base.current));
  async function discard() {
    if (!await ask('Discard the changes on this page?', { ok: 'Discard', cancel: 'Keep editing' })) return;
    setP(data.profile!); base.current = data.profile!; cleared.current.clear(); setMsg(null);
  }
  // The checks every box for a number has, here and at set-up (engine/numberChecks).
  const checks = numberChecks({ lthr: knownLthr(p), footLthr: p.footLthr, maxHr: knownMaxHr(p), restingHr: p.restingHr, vt1Ve: p.vt1Ve, vt2Ve: p.vt2Ve }, today());
  // An emptied box sets its number back to not known (24 Dec 2026): it used to put the old number back.
  const forgetIt = (k: UnsureNumber) => () => { cleared.current.add(k); setP((cur) => forget(cur, k)); };
  const num = (k: keyof Profile) => (v: number | undefined) => { if (v != null) upd(k, v as never); };

  async function save() {
    setFirstDay(p.weekStartsOn === 0 ? 0 : 1);
    setPackUnit(weightUnitsOf(p));
    await saveProfile(p, { removes: [...cleared.current] }, base.current);
    // The database stamps the profile on every write; take the stored copy so the page reads as saved.
    const stored = await loadProfile();
    if (stored) { setP(stored); base.current = stored; }
    cleared.current.clear();
    // The day's note is rewritten only when something the coach reads changed.
    if (coachFieldsChanged(data.profile!, p)) await setSetting('coachNote', null);
    notify();
    // A changed FTP or threshold heart rate is an entry in Antogo's history from today: what it affects is worked out again.
    void startChangeOver().catch(() => {});
    const before = data.profile!;
    // A number typed in place of an unknown or estimated one is the rider's own from now (13 Nov 2026).
    const mineNow = settleUnsure(before, p).profile;
    const numbers = (x: Profile) => JSON.stringify(numbersToPush(x));
    const changed = numbers(mineNow) !== numbers(before);
    const c = await getSetting<IntervalsCredentials | null>('intervals', null);
    if (changed && c?.apiKey) {
      try {
        const sent = numbersToPush(mineNow);
        await pushAthleteNumbers(c, sent);
        const parts = [sent.ftp && `FTP ${sent.ftp} W`, sent.lthr && `threshold heart rate ${sent.lthr} bpm on the bike`, sent.footLthr && `${sent.footLthr} on foot`, sent.maxHr && `max ${sent.maxHr}`].filter(Boolean);
        setMsg({ ok: true, text: `Saved, and sent to Intervals.icu: ${parts.length ? `${parts.join(', ')}, and the zone tables` : 'the zone tables'}. Workouts sent to your devices and Intervals.icu now use these numbers.${mineNow.unsure ? ' Numbers not known yet, and estimates, stay here until a test or you set them.' : ''}` })
      } catch (e) {
        setMsg({ ok: false, text: `Saved here, but Intervals.icu was not updated: ${(e as Error).message} Until it is, workouts sent to your devices use the numbers Intervals.icu has.` });
      }
    } else {
      setMsg({ ok: true, text: 'Saved.' });
    }
  }

  /**
   * Restoring from a backup file (25 Nov 2026). What it does depends on whether this device is in step with the
   * rider's others, and the question says which, leading with the backup's date and age:
   * - not in step: this device's data is replaced with the backup's, as it was then; other devices are untouched;
   * - in step: the backup is combined with what is here, the newer version of each thing kept;
   * - "Put everything back as it was": the backup deliberately replaces newer data on every device.
   */
  async function restore(e: Event, everywhere = false) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    try {
      const sum = await backupSummaryOf(f);
      if (!sum.ok) { setMsg({ ok: false, text: sum.words }); input.value = ''; return; }
      const at = await readStanding(), inStep = at.via === 'folder' ? !!at.folder.joined : connected && at.standing === 'sync';
      const mode: RestoreMode = everywhere ? 'everywhere' : inStep ? 'add' : 'device';
      const head = `${backupMade(sum.exportedAt)}\n\nIt holds ${sum.words}.\n\n`;
      const words = mode === 'everywhere'
        ? `${head}Put everything back as it was then?\n\nYour profile, settings, calendar, workouts, plans and day notes go back to how they were in this backup, on ${thisDevice()} and on every device kept in step with it. A threshold or zone table the backup does not have stays as it is now. Changes you have made to them since are lost, and what you have deleted since comes back. What you have added since stays.\n\nThis cannot be undone, except from a backup of how things are now. If you have not made one, cancel and use Back up everything first.`
        : mode === 'add'
          ? `${head}Restore from it?\n\n${thisDevice().replace(/^t/, 'T')} is in step with your other devices, so nothing newer is replaced. The backup is combined with what you have now: where both hold the same thing, the newer version is kept, and what you have deleted since stays deleted. ${ADDED_WORDS}\n\nTo go back to exactly how things were in this backup instead, cancel and use "Put everything back as it was".`
          : `${head}Restore it?\n\nThe profile, settings, calendar, workouts, plans and day notes on ${thisDevice()} are replaced with the backup's, as they were then. A threshold or zone table the backup does not have stays as it is now. ${ADDED_WORDS}\n\nYour other devices are not changed.${standing === 'separate' ? '' : ` If ${thisDevice()} is later kept in step with them, the newer version of each thing is kept.`}`;
      if (!await ask(words, { ok: mode === 'everywhere' ? 'Put everything back' : 'Restore' })) { input.value = ''; return; }
      const r = await restoreBackupFile(f, mode);
      if (mode === 'device' && !(await getSetting<string | null>('deviceChoice', null))) await setSetting('devicesAsk', true);
      notify();
      const kept = keptWords(r.kept);
      if (kept) await ask(kept, { ok: 'Continue', cancel: 'Close' });
      const again = enterAgainWords(r);
      if (again) await ask(again, { ok: 'Continue', cancel: 'Close' });
      // The restored record opens on Today, as it always has, and says there that the restore is finished.
      toastAfterReload({ ok: true, text: restoreDone(r, mode === 'add') });
      setTimeout(() => { leaveFreely(); location.hash = '/today'; location.reload(); }, 800);
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  async function backUp(opts?: { keys?: boolean }) {
    try { const file = await downloadBackup(opts); if (file) setMsg({ ok: true, text: backupDone(file) }); }
    catch (e) { setMsg({ ok: false, text: `The backup was not made: ${(e as Error).message}` }); }
    setLastBackup(await getSetting<string | null>('lastBackup', null));
  }

  return (
    <div>
      <PageHead title="Settings" help="settings">
        {dirty && <button class="btn sm quiet" onClick={discard}>Discard changes</button>}<button class="btn primary sm" onClick={() => { setSaving(true); void save().finally(() => setSaving(false)); }} disabled={!dirty}>Save</button>
      </PageHead>

      {/* Connections (11 Dec 2026): everything Antogo can connect to, on a page of its own. */}
      <a class="cx-link-card settings-connections" href="#/settings/connections">
        <span class="cx-tile"><Icon.sync size={21} /></span>
        <span class="cx-t"><b>Connections</b><span>Garmin, Apple Health, Intervals.icu and files; sending your training out; keeping your devices in step; your coach. All optional.</span></span>
        <Icon.chevron size={20} />
      </a>

      <Appearance />

      <section class="section">
        <h2>You</h2>
        <div class="form">
          <div class="field"><label>Name</label><input value={p.name} onInput={(e) => upd('name', (e.target as HTMLInputElement).value)} /></div>
          <div class="field"><label>Resting heart rate</label><NumberBox onRefused={putBack('restingHr')} value={p.restingHr || undefined} placeholder={p.restingHr ? undefined : 'not known yet'} onValue={num('restingHr')} check={checks.restingHr} onEmpty={() => upd('restingHr', 0)} /></div>
          <div class="field"><label>Weight ({pounds(p) ? 'lb' : 'kg'})</label>
            <NumberBox onRefused={putBack('weightKg')} value={knownWeight(p) == null ? undefined : pounds(p) ? Math.round(p.weightKg * 2.2046) : Math.round(p.weightKg)} placeholder={knownWeight(p) == null ? 'not known yet' : undefined} onValue={(v) => { if (v) setP(markMine({ ...p, weightKg: pounds(p) ? v / 2.2046 : v }, ['weightKg'])); }} check={checks.weight(pounds(p) ? 'lb' : 'kg')} onEmpty={forgetIt('weightKg')} />
            <Unsure p={p} k="weightKg" unknown="Not known yet: watts per kilogram are not shown until you add it." /></div>
          <div class="field"><label>Hours per week</label><NumberBox onRefused={putBack('hoursPerWeek')} decimals value={p.hoursPerWeek} onValue={num('hoursPerWeek')} check={checks.hours} /></div>
          <div class="field"><label>Birth year</label><NumberBox onRefused={putBack('birthYear')} value={p.birthYear} onValue={(v) => upd('birthYear', v || undefined)} check={checks.birthYear} /></div>
        </div>
        <div class="row wrap" style="margin-top:14px;gap:18px">
          <div class="field"><label>Targets sent to your devices</label>
            <div class="seg"><button class={p.basis === 'power' ? 'on' : ''} onClick={() => upd('basis', 'power' as Basis)}>Power</button><button class={p.basis === 'hr' ? 'on' : ''} onClick={() => upd('basis', 'hr' as Basis)}>Heart rate</button></div>
            {powerOnceKnown(p) && <span class="faint small">These change to power once your FTP is known.</span>}</div>
          {/* Step 5 (11 Nov 2026): Breathing as the player's starting choice, offered only with breathing zones; the Garmin keeps power or heart rate. */}
          {breathZones(p) && <div class="field"><label>In the ride player, start on</label>
            <div class="seg"><button class={!p.preferBreath ? 'on' : ''} onClick={() => upd('preferBreath', undefined)}>{p.basis === 'hr' ? 'Heart rate' : 'Power'}</button><button class={p.preferBreath ? 'on' : ''} onClick={() => upd('preferBreath', true)}>Breathing</button></div>
            {p.preferBreath && <span class="faint small">When a breathing sensor is connected and the ride works by breathing; otherwise {p.basis === 'hr' ? 'heart rate' : 'power'}.</span>}</div>}
          <div class="field"><label>Distances everywhere in {APP_SHORT_NAME}</label>
            <div class="seg"><button class={miles(p) ? 'on' : ''} aria-pressed={miles(p)} onClick={() => setP({ ...p, distUnits: 'mi', weightUnits: weightUnitsOf(p), units: legacyUnits('mi', weightUnitsOf(p)) })}>Miles</button><button class={!miles(p) ? 'on' : ''} aria-pressed={!miles(p)} onClick={() => setP({ ...p, distUnits: 'km', weightUnits: weightUnitsOf(p), units: legacyUnits('km', weightUnitsOf(p)) })}>Kilometers</button></div></div>
          <div class="field"><label>Weights everywhere in {APP_SHORT_NAME}</label>
            <div class="seg"><button class={pounds(p) ? 'on' : ''} aria-pressed={pounds(p)} onClick={() => setP({ ...p, weightUnits: 'lb', distUnits: distUnitsOf(p), units: legacyUnits(distUnitsOf(p), 'lb') })}>Pounds</button><button class={!pounds(p) ? 'on' : ''} aria-pressed={!pounds(p)} onClick={() => setP({ ...p, weightUnits: 'kg', distUnits: distUnitsOf(p), units: legacyUnits(distUnitsOf(p), 'kg') })}>Kilograms</button></div></div>
          <div class="field"><label>Week starts on</label>
            <div class="seg"><button class={(p.weekStartsOn ?? 1) === 1 ? 'on' : ''} onClick={() => upd('weekStartsOn', 1)}>Monday</button><button class={p.weekStartsOn === 0 ? 'on' : ''} onClick={() => upd('weekStartsOn', 0)}>Sunday</button></div></div>
          <div class="field"><label>Masters recovery (40 and over)</label>
            <div class="seg"><button class={p.masters ? 'on' : ''} onClick={() => upd('masters', true)}>On</button><button class={!p.masters ? 'on' : ''} onClick={() => upd('masters', false)}>Off</button></div></div>
        </div>
        <div class="field" style="margin-top:14px"><label>Days you can ride</label>
          <div class="chips">{dayOrder().map((i) => <button key={i} class={`chip${p.rideDays.includes(i) ? ' on' : ''}`} onClick={() => upd('rideDays', p.rideDays.includes(i) ? p.rideDays.filter((x) => x !== i) : [...p.rideDays, i].sort())}>{DAY_SHORT[i]}</button>)}</div>
          <p class="faint small" style="margin:4px 0 0">{DAYS_NOTE}</p></div>
      </section>

      <MetricsSetting />

      <section class="section">
        <h2 id="thresholds">Thresholds and zones</h2>
        <p class="muted small" style="margin-bottom:12px">Your numbers live here. {connected && 'Save sends them to Intervals.icu, which uses them for every workout it passes to your devices and for how it files your recordings. '}Set the same zones on your bike computer or watch once, because it keeps its own copy. Each table can be entered as percentages of its threshold, which move when the threshold changes, or as watts or beats per minute, which stay where you put them.</p>

        <ThresholdSummary data={data} stamp={data.profile?.updatedAt} onTab={setZoneTab} onChanged={() => void takeSaved()} />

        <div class="seg" role="tablist" aria-label="Zone tables">
          <button role="tab" aria-selected={zoneTab === 'power'} class={zoneTab === 'power' ? 'on' : ''} onClick={() => setZoneTab('power')}>Power</button>
          <button role="tab" aria-selected={zoneTab === 'hr'} class={zoneTab === 'hr' ? 'on' : ''} onClick={() => setZoneTab('hr')}>Heart rate</button>
          <button role="tab" aria-selected={zoneTab === 'breath'} class={zoneTab === 'breath' ? 'on' : ''} onClick={() => setZoneTab('breath')}>Breathing</button>
        </div>

        <div class="panel" style={pane('power')} role="tabpanel">
          <div class="form">
            <div class="field"><label>FTP (watts)</label><NumberBox onRefused={putBack('ftp')} value={knownFtp(p)} placeholder={knownFtp(p) == null ? 'not known yet' : undefined} onValue={(v) => { if (v) setP(markMine({ ...p, ftp: v }, ['ftp'])); }} check={checks.ftp} onEmpty={forgetIt('ftp')} />
              <Unsure p={p} k="ftp" unknown="Not known yet: a power test sets it (the Ramp Test on a smart trainer, or the 20-minute FTP test). Until then rides have no watts." /></div>
          </div>
          <ThresholdHistoryPanel kind="ftp" open={readQuery().get('open') === 'ftp-history'} stamp={data.profile?.updatedAt} onChanged={() => void takeSaved()} />
          {stcHistory && <StcHistoryPanel history={stcHistory} onChanged={() => void takeSaved()} />}
          {hasKey && <CoachFtp profile={data.profile!} data={data} onChanged={() => void takeSaved()} />}
          {zonesFrom && !editZones && p.ftp === data.profile?.ftp && zonesFollowFtp(p) ? <ZonesCompared profile={p} z={zonesFrom} onEdit={() => setEditZones(true)} />
          : knownFtp(p) != null && <ZoneEditor title="Power zones" unit="W" threshold={p.ftp} zones={ridePowerZones(p)} mode={p.powerZoneMode ?? 'pct'} custom={!!(p.powerZonePcts || p.powerZoneWatts)}
            onMode={(m) => setP({ ...p, powerZoneMode: m, powerZonePcts: ladderPcts(ridePowerZones(p)), powerZoneWatts: ladderTops(ridePowerZones(p), p.ftp) })}
            onPcts={(v) => setP({ ...p, powerZoneMode: 'pct', powerZonePcts: v })} onAbs={(v) => setP({ ...p, powerZoneMode: 'abs', powerZoneWatts: v })}
            onStandard={() => clear('powerZoneMode', 'powerZonePcts', 'powerZoneWatts')} />}
        </div>

        <div class="panel" style={pane('hr')} role="tabpanel">
          <div class="form">
            <div class="field"><label>Threshold heart rate (bpm)</label><NumberBox onRefused={putBack('lthr')} value={knownLthr(p)} placeholder={knownLthr(p) == null ? 'not known yet' : undefined} onValue={(v) => { if (v) setP(markMine({ ...p, lthr: v }, ['lthr'])); }} check={checks.lthr} onEmpty={forgetIt('lthr')} />
              <Unsure p={p} k="lthr" unknown="Not known yet: the threshold heart-rate test sets it, or the Ramp Test ridden with a heart-rate sensor. Until then rides have no beats per minute." /></div>
            <div class="field"><label>Max heart rate</label><NumberBox onRefused={putBack('maxHr', 'maxHrLearned')} value={knownMaxHr(p)} placeholder={knownMaxHr(p) == null ? 'not known yet' : undefined} onValue={(v) => { if (v) { const { maxHrLearned: _learned, ...rest } = p; setP(markMine({ ...rest, maxHr: v }, ['maxHr'])); } }} check={checks.maxHr} onEmpty={forgetIt('maxHr')} />
              <Unsure p={p} k="maxHr" unknown="Not known yet. Antogo asks you on Today once a hard effort, such as a ramp test, shows it." />
              {maxHrKind(p) === 'learned' && <p class="faint small" style="margin:4px 0 0">Learned from your recordings. A number you type here, on any of your devices, takes its place.</p>}
              {maxSeen && <div class="faint small" style="margin-top:4px">Highest seen in your rides: {maxSeen.bpm} bpm ({fmtDate(maxSeen.date, { month: 'short', day: 'numeric', year: 'numeric' })})</div>}
            </div>
          </div>
          {knownLthr(p) != null && <ZoneEditor title="Heart-rate zones on the bike" unit="bpm" threshold={p.lthr} max={p.maxHr} zones={rideHrZones(p)} mode={p.hrZoneMode ?? (p.hrZoneTops ? 'abs' : 'pct')} custom={!!(p.hrZonePcts || p.hrZoneTops)}
            onMode={(m) => setP({ ...p, hrZoneMode: m, hrZonePcts: ladderPcts(rideHrZones(p)), hrZoneTops: ladderTops(rideHrZones(p), p.lthr) })}
            onPcts={(v) => setP({ ...p, hrZoneMode: 'pct', hrZonePcts: v })} onAbs={(v) => setP({ ...p, hrZoneMode: 'abs', hrZoneTops: v })}
            onStandard={() => clear('hrZoneMode', 'hrZonePcts', 'hrZoneTops')} />}
          <ThresholdHistoryPanel kind="lthr" stamp={data.profile?.updatedAt} onChanged={() => void takeSaved()} />
          <div style="margin-top:18px;border-top:1px solid var(--line);padding-top:14px">
            <b class="small">On foot</b>
            <p class="muted small" style="margin:4px 0 10px">Runs and walks have their own numbers: threshold heart rate on foot is usually a few beats above the bike's.</p>
            <div class="form">
              <div class="field"><label>Threshold heart rate (bpm)</label><NumberBox onRefused={putBack('footLthr')} value={!p.footLthr && isUnknown(p, 'lthr') ? undefined : footThreshold(p)} placeholder={!p.footLthr && isUnknown(p, 'lthr') ? 'not known yet' : undefined} onValue={(v) => (v ? upd('footLthr', v) : clear('footLthr'))} check={checks.footLthr} />
                {!p.footLthr && <span class="faint small">{isUnknown(p, 'lthr') ? 'Not known yet, nor the bike\'s: walks and runs show zones until one is set.' : 'Not set yet: the bike\'s number is used. Most people run 3 to 6 beats higher.'}</span>}</div>
              <PaceField key={distUnitsOf(p)} value={p.thresholdPaceSec} imperial={miles(p)} onChange={(v) => (v ? upd('thresholdPaceSec', v) : clear('thresholdPaceSec'))} />
            </div>
            {!(isUnknown(p, 'lthr') && !p.footLthr) && <ZoneEditor title="Heart-rate zones on foot" unit="bpm" threshold={footThreshold(p)} max={p.maxHr} zones={footHrZones(p)} mode={p.footHrZoneMode ?? (p.footHrZoneTops ? 'abs' : 'pct')} custom={!!(p.footHrZonePcts || p.footHrZoneTops)}
              onMode={(m) => setP({ ...p, footHrZoneMode: m, footHrZonePcts: ladderPcts(footHrZones(p)), footHrZoneTops: ladderTops(footHrZones(p), footThreshold(p)) })}
              onPcts={(v) => setP({ ...p, footHrZoneMode: 'pct', footHrZonePcts: v })} onAbs={(v) => setP({ ...p, footHrZoneMode: 'abs', footHrZoneTops: v })}
              onStandard={() => clear('footHrZoneMode', 'footHrZonePcts', 'footHrZoneTops')} />}
            <ThresholdHistoryPanel kind="footLthr" stamp={data.profile?.updatedAt} onChanged={() => void takeSaved()} />
          </div>
        </div>

        <div class="panel" style={pane('breath')} role="tabpanel">
          <p class="muted small" style="margin:0 0 10px">Your two breathing thresholds, in liters of air a minute, from a breathing sensor. A Ramp Test ridden with the sensor sets the second; your easy and steady rides with the sensor find the first; you can also type them in. The first (VT1) is the top of all-day endurance riding, the second (VT2) the most you can sustain for long. Kept on your devices{connected ? '; Intervals.icu has no breathing zones' : ''}.</p>
          <div class="form">
            <div class="field"><label>First threshold, VT1 (L/min)</label><NumberBox onRefused={putBack('vt1Ve', 'breathSetOn')} decimals value={p.vt1Ve} onValue={(v) => (v ? setP({ ...p, vt1Ve: v, breathSetOn: today() }) : clear('vt1Ve'))} check={checks.vt1Ve} /></div>
            <div class="field"><label>Second threshold, VT2 (L/min)</label><NumberBox onRefused={putBack('vt2Ve', 'breathSetOn')} decimals value={p.vt2Ve} onValue={(v) => (v ? setP({ ...p, vt2Ve: v, breathSetOn: today() }) : clear('vt2Ve'))} check={checks.vt2Ve} />
              {p.breathSetOn && <span class="faint small">Set {fmtDate(p.breathSetOn, { month: 'long', day: 'numeric' })}.</span>}</div>
          </div>
          <BreathFromRides p={p} setP={setP} data={data} />
          {p.vt2Ve ? <BreathEditor p={p} setP={setP} onStandard={() => clear('breathZoneMode', 'breathZonePcts', 'breathZoneTops')} /> : <p class="faint small" style="margin:8px 0 0">The breathing zone table appears once the second threshold is set.</p>}
          <BreathHistoryPanel profile={data.profile!} onChanged={() => void takeSaved()} />
        </div>

        {hasKey && <CoachZones profile={data.profile!} data={data} onChanged={() => void takeSaved()} onEditFirst={(pt, ht, bt) => {
          // All three tables, breathing too (1 Dec 2026: only power and heart rate were carried over, so a rider who
          // pressed Edit first and then Save lost the breathing thresholds the suggestion held, with the card saying "taken").
          setP({ ...p, ...(pt ? { powerZoneMode: 'abs' as const, powerZoneWatts: pt } : {}), ...(ht ? { hrZoneMode: 'abs' as const, hrZoneTops: ht } : {}), ...breathProfile(bt ? { tops: bt, vt1Ve: bt[1], vt2Ve: bt[2] } : undefined) });
          setZoneTab(pt ? 'power' : ht ? 'hr' : 'breath');
          toast({ ok: true, text: `The suggested zones are in the ${[pt ? 'Power' : '', ht ? 'Heart rate' : '', bt ? 'Breathing' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${[pt, ht, bt].filter(Boolean).length > 1 ? 'tabs' : 'tab'} above. Change any number, then press Save: nothing is saved until you do.` });
        }} />}
      </section>

      <Fold title="Backup and restore" startOpen={readQuery().get('open') === 'backup' || readQuery().get('open') === 'devices'} summary={lastBackup ? `Last file backup ${new Date(lastBackup).toLocaleDateString()}` : 'A file copy of everything'}>
        <p class="muted small" style="margin:4px 0 8px">A file copy of everything, for moving {APP_SHORT_NAME} to another device or keeping it safe: plans, calendar, workouts, settings, favorites, what the app has learned about you (such as the watts that hold each heart-rate zone), notes and efforts, ride recordings still on this device, and your whole history with each activity's original file. It is a .zip you can open to see them. Unlike what is kept in step between your devices, the file includes your API keys in plain text, so keep it where you keep passwords. <b>Back up without keys</b> leaves them out: after restoring that file on another device, you enter them again there. {lastBackup ? `Last file backup ${new Date(lastBackup).toLocaleDateString()}.` : ''}</p>
        <div class="row wrap">
          <button class="btn" onClick={() => backUp()}>Back up everything</button>
          <button class="btn" onClick={() => backUp({ keys: false })}>Back up without keys</button>
          <label class="btn" style="position:relative;overflow:hidden">Restore from a backup<input type="file" aria-label="Restore from a backup" accept="application/zip,.zip,application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer" onChange={(e) => restore(e)} /></label>
        </div>
        <p class="muted small" style="margin:8px 0 0">{(via === 'folder' ? !!folder.joined : connected && standing === 'sync')
          ? <><b>Restore from a backup</b> never replaces anything newer: the backup is combined with what you have, the newer version of each thing kept. You are shown the backup's date first.</>
          : <><b>Restore from a backup</b> replaces what is on {thisDevice()} with the backup's, as it was when the backup was made. You are shown its date first. Your other devices are not changed by it.</>}</p>
        {(via === 'folder' ? !!folder.joined : connected && standing === 'sync') && <div style="margin-top:14px">
          <label class="btn quiet" style="position:relative;overflow:hidden">Put everything back as it was…<input type="file" aria-label="Put everything back as it was" accept="application/zip,.zip,application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer" onChange={(e) => restore(e, true)} /></label>
          <p class="muted small" style="margin:6px 0 0">For undoing a mistake. You choose a backup, and your profile, settings, calendar, workouts, plans and day notes go back to how they were in it, <b>on every device kept in step</b>. Changes since are lost and what was deleted since comes back. It asks first.</p>
        </div>}
        <p class="faint small" style="margin:8px 0 0">To take rides and workouts to other apps instead, use <a href="#/export">Export</a>.</p>
        <p class="faint small" style="margin:8px 0 0">To keep your devices in step, see <a href="#/settings/connections/folder">Connections, Keep your devices in step</a>.</p>
      </Fold>

      <Fold title="Export to other apps" summary="Activities and workouts as files">
        <p class="muted small" style="margin-bottom:12px">Download finished activities and workouts to ride, many at once, as files other apps import: .fit, .zwo and others. One at a time, use Download on any ride's or activity's page.</p>
        <a class="btn" href="#/export">Open Export</a>
      </Fold>

      <HistoryLoader />

      <PlayerSettings />

      <Fold title="About and legal" summary="License agreement, privacy policy, open-source notices">
        <div class="stack" style="gap:12px">
          <p class="small" style="margin:0"><b>{APP_NAME}</b><br /><span class="muted">{COPYRIGHT}</span></p>
          <p class="small" style="margin:0"><b>License agreement</b><br /><span class="muted">Draft in preparation. The license agreement for {APP_SHORT_NAME} will be here before it is released.</span></p>
          <p class="small" style="margin:0"><b>Privacy policy</b><br /><span class="muted">Draft in preparation. In short: {APP_SHORT_NAME} keeps your information on your own devices. {COPIES_WORDS} It has no accounts, no ads, no analytics and no tracking, and it sends nothing about you to Antogo, the company. {internetWords(appKind())}</span></p>
          <p class="small" style="margin:0"><b>Open-source notices</b><br /><span class="muted">{APP_SHORT_NAME} is built with open-source software, each part under its own license.</span> <a href="#/notices">Read the notices</a></p>
          <p class="small" style="margin:0"><b>Maps</b><br /><span class="muted">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, under the Open Database License. Map tiles © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, served by <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a>.</span> <a href="#/help/map-data">More in Help</a></p>
        </div>
      </Fold>

      <p class="faint small" style="margin-top:36px">{APP_NAME} 2.0 · your data is kept on your devices{via === 'folder' && folder.joined ? (connected ? ', in your Antogo folder' : ' and in your Antogo folder') : ''}{connected ? ' and in your own Intervals.icu account' : ''}</p>
      <UpdateCheck />
    </div>
  );
}


/**
 * Light, dark, or whatever the device is set to; and the season's colours. Both apply at once; no Save needed.
 * The hemisphere is preset from the device's time zone and shown only when the season follows the date.
 */
function Appearance() {
  const [t, setT] = useState<ThemeChoice>(getThemeChoice());
  const [s, setS] = useState<SeasonChoice>(getSeasonChoice());
  const [h, setH] = useState<Hemisphere>(getHemisphere());
  const pick = (c: ThemeChoice) => { setT(c); setThemeChoice(c); };
  const pickSeason = (c: SeasonChoice) => { setS(c); setSeasonChoice(c); };
  const pickHemisphere = (c: Hemisphere) => { setH(c); setHemisphere(c); };
  const now = SEASON_NAME[activeSeason(s, h)];
  return (
    <section class="section" style="margin-top:0">
      <h2>Appearance</h2>
      <div class="panel stack" style="gap:14px">
        <div class="row between wrap" style="gap:12px">
          <p class="muted small" style="max-width:46ch">Dark, light, or follow the setting on this device. Takes effect at once.</p>
          <div class="seg theme" role="radiogroup" aria-label="Theme">
            {([['system', 'System'], ['dark', 'Dark'], ['light', 'Light']] as Array<[ThemeChoice, string]>).map(([c, l]) => (
              <button key={c} role="radio" aria-checked={t === c} class={t === c ? 'on' : ''} onClick={() => pick(c)}>{l}</button>
            ))}
          </div>
        </div>
        <div class="row between wrap" style="gap:12px">
          <p class="muted small" style="max-width:46ch">Season colors. The app's colors change with the seasons{s === 'auto' ? `; it is ${now.toLowerCase()} now` : ''}. Choose one season to keep it all year.</p>
          <div class="seg theme wrap" role="radiogroup" aria-label="Season colors">
            {([['auto', 'Automatic'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']] as Array<[SeasonChoice, string]>).map(([c, l]) => (
              <button key={c} role="radio" aria-checked={s === c} class={s === c ? 'on' : ''} onClick={() => pickSeason(c)}>{l}</button>
            ))}
          </div>
        </div>
        {s === 'auto' && (
          <div class="row between wrap" style="gap:12px">
            <p class="muted small" style="max-width:46ch">Hemisphere, for the seasons. Set from this device's time zone; change it if it is wrong.</p>
            <div class="seg theme" role="radiogroup" aria-label="Hemisphere">
              {([['north', 'Northern'], ['south', 'Southern']] as Array<[Hemisphere, string]>).map(([c, l]) => (
                <button key={c} role="radio" aria-checked={h === c} class={h === c ? 'on' : ''} onClick={() => pickHemisphere(c)}>{l}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Older history on demand. The first sync brings 120 days and later ones the
 * last two weeks; this pulls further back, for the long Progress ranges, the
 * power curve and a fitness number built on the full record.
 */
function HistoryLoader() {
  const [cov, setCov] = useState<Awaited<ReturnType<typeof historyCoverage>> | null>(null);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [custom, setCustom] = useState('');
  // Going further back is something a data service does: a rider with none has what they rode and what they brought in.
  const { connected } = useSyncState();
  const [src, setSrc] = useState<ActivitySources | null>(null);
  // Whether what is brought in here reaches the rider's other devices depends on how this one is kept in step (23 Dec 2026).
  const [step, setStep] = useState<InStep | null>(null);
  const others = step ? otherDevicesWords(step) : { lead: '', rest: '' };
  const refresh = () => { void historyCoverage().then(setCov); void activitySources().then(setSrc); void inStepNow().then(setStep); };
  // Counted again every few seconds while this is open (30 Nov 2026): an import from Garmin or from files, or the
  // keeping in the background, adds activities while the rider watches, and the line used to stay as it was on opening.
  useEffect(() => { refresh(); const id = setInterval(refresh, 4000); return () => clearInterval(id); }, []);
  const t = today();
  async function load(back: string) {
    setProg({ done: 0, total: 1 });
    try {
      const r = await loadHistory(back, (done, total) => setProg({ done, total }));
      notify();
      toast({ ok: true, text: r.activities || r.wellness ? `Loaded ${plural(r.activities, 'more activity', 'more activities')} and ${plural(r.wellness, 'more day')} of wellness.` : 'Nothing new: this device already has everything Intervals.icu holds for that span. Intervals.icu may hold less than your device’s maker does: older activities can be brought straight from Garmin with your personal key, below.' });
    } catch (e) {
      toast({ ok: false, text: `Stopped part-way: ${(e as Error).message} What arrived is kept; try again to continue.` });
    } finally { setProg(null); refresh(); }
  }
  const busy = prog != null;
  // Step 2b (30 Oct 2026): the one-time re-read of rides that keeps heart rate alongside power.
  const [reread, setReread] = useState<CurveProgress | null>(null);
  useEffect(() => watchPowerCurves((p) => setReread(p.rebuilding && p.total > 0 && p.done < p.total && !p.error ? p : null)), []);
  const summary = busy ? `Loading… ${prog!.done} of ${prog!.total}`
    : cov?.from ? `${plural(cov.activities, 'activity', 'activities')}, back to ${fmtDate(cov.from, { month: 'short', year: 'numeric' })}` : connected ? 'Nothing synced yet' : 'Nothing recorded yet';
  return (
    <Fold title="History" summary={summary}>
      <p class="muted small" style="margin:4px 0 12px;max-width:70ch">{!connected ? <>Your history is every ride you save here, and what you bring in from elsewhere: activity files, or a source you connect in <a href="#/settings/connections">Connections</a>. </> : <>The first sync brings the last 120 days; every sync after that brings the last two weeks. Load older history for the long ranges in the Lab, a fuller power curve, and a fitness number built on your whole record. It only adds what this device does not have, so it is safe to run again, for example after importing older history into Intervals.icu. </>}{others.lead && <b>{others.lead}</b>}{others.rest}</p>
      <div class="panel">
        <p class="small" style="margin-bottom:10px">{cov?.from ? <>This device has <b>{cov.activities}</b> activities, back to <b>{fmtDate(cov.from, { month: 'long', day: 'numeric', year: 'numeric' })}</b>{cov.wellnessFrom ? <>, and wellness (sleep, HRV, resting heart rate) back to <b>{fmtDate(cov.wellnessFrom, { month: 'long', day: 'numeric', year: 'numeric' })}</b>{cov.strayWellness ? <> (with {cov.strayWellness} scattered earlier {cov.strayWellness === 1 ? 'day' : 'days'}, which “All” leaves out)</> : null}</> : ''}.{cov.removed?.days.length ? <> {cov.removed.days.length} scattered {cov.removed.days.length === 1 ? 'morning' : 'mornings'} from long before your record begins ({strayWords(cov.removed.days)}) {cov.removed.days.length === 1 ? 'was' : 'were'} removed from this device on {fmtDate(cov.removed.at.slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' })}.</> : null}</> : connected ? 'Nothing synced yet. Press Sync on Today first.' : 'Nothing is recorded on this device yet. Your first saved ride starts your history.'}{cov?.from && src && sourceWords(src).length ? <> Of these, {bold(sourceWords(src).join(', ').replace(/, ([^,]*)$/, ' and $1'))}.</> : null}</p>
        {connected && <div class="row wrap" style="gap:8px">
          <button class="btn sm" disabled={busy || !cov?.from} onClick={() => load(addDays(t, -365))}>Back one year</button>
          <button class="btn sm" disabled={busy || !cov?.from} onClick={() => load(addDays(t, -730))}>Back two years</button>
          <span class="faint small">or from</span>
          <input type="date" value={custom} max={t} onInput={(e) => setCustom((e.target as HTMLInputElement).value)} style="width:auto;min-height:32px;padding:4px 8px" aria-label="Load history from this date" />
          <button class="btn sm" disabled={busy || !custom || !cov?.from} onClick={() => load(custom)}>Load</button>
        </div>}
        {busy && <div style="margin-top:12px"><div class="ws-track"><div class="ws-fill" style={`width:${prog!.total ? (prog!.done / prog!.total) * 100 : 0}%`} /></div><p class="faint small">Loading… {prog!.done} of {prog!.total} two-month pieces. You can keep using the app.</p></div>}
        {reread && <div style="margin-top:12px"><div class="ws-track"><div class="ws-fill" style={`width:${(reread.done / reread.total) * 100}%`} /></div><p class="faint small">Updating your ride history: {reread.done} of {reread.total}</p></div>}
        <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
          <p class="small" style="margin:0 0 4px"><b>Bring in activity files</b></p>
          <p class="faint small" style="margin:0 0 8px">From any device or app: .fit, .tcx or .gpx, a folder of them, or your device maker's whole-account export (activities and daily wellness together). {MATCHED} Antogo works out every activity's numbers itself from its recording.</p>
          <AddFilesButton />
          <ChangeOverLine />
          <SecondCopies />
          <ImportsList />
        </div>
        <KeepingLine connected={!!connected} garmin={!!src?.garmin} />
        <p class="faint small" style="margin-top:10px">Fitness and the charts count your whole history, from your first activity. The power curve reads each newly loaded ride in the background the next time you open the Lab.</p>
        <p class="faint small" style="margin-top:6px" hidden={!connected}>This can only bring what Intervals.icu holds. If your device is a Garmin: Intervals.icu's Garmin link fetches at most a year of history from before you connected it; for older years, use <b>Import all Garmin Data</b> in Intervals.icu's Garmin settings, then load here again. Activities that reached Intervals.icu only from Strava are not shared with other apps.</p>
      </div>
    </Fold>
  );
}

/** Words with their figures between ** shown in bold (historyWords). */
const bold = (words: string) => words.split('**').map((t, i) => (i % 2 ? <b>{t}</b> : t));

/**
 * Stage 0 (22 Nov 2026): how far this device has got keeping the whole history and each activity's original file,
 * in plain words. The keeping runs by itself after a sync; nothing here needs pressing.
 */
function KeepingLine({ connected, garmin }: { connected: boolean; garmin: boolean }) {
  const [k, setK] = useState<KeepState>(keepState());
  useEffect(() => {
    void keepCounts().then((c) => setK((x) => ({ ...x, ...c })));
    void getSetting<{ from: string } | null>('historyWhole', null).then((w) => { if (w) setK((x) => ({ ...x, from: x.from ?? w.from })); });
    return watchKeeping(setK);
  }, []);
  const mb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e8 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const left = Math.max(0, k.total - k.kept - k.none);
  const doing = k.phase === 'history' ? 'Finding where your history in Intervals.icu begins, and loading it.'
    : k.phase === 'waiting' ? 'Intervals.icu asked to slow down; carrying on in a minute.'
    : k.phase === 'files' ? `Keeping the rest in the background, one at a time${left ? `: ${left} to go` : ''}. You can keep using the app.`
    : k.phase === 'stopped' ? `Stopped: ${k.error ?? 'something went wrong'} It carries on after the next sync.`
    : left ? `${left} still to keep; it carries on after the next sync.` : k.total ? 'All kept.' : '';
  const lines = keptLines(k, connected, (d) => fmtDate(d, { month: 'long', day: 'numeric', year: 'numeric' }), mb(k.bytes));
  return (
    <div class="keeping" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
      <p class="small" style="margin:0 0 4px"><b>Kept on this device</b>{lines.why}</p>
      <p class="small muted" style="margin:0">
        {bold(lines.whole + lines.files)}
      </p>
      {connected && doing && <p class="faint small" style="margin:4px 0 0">{doing}</p>}
      {k.total > 0 && <div class="ws-track" style="margin-top:6px"><div class="ws-fill" style={`width:${((k.kept + k.none) / k.total) * 100}%`} /></div>}
      <KeepSafeLine />
      <p class="faint small" style="margin:6px 0 0">Back up everything now includes all of it, so it is not tied to this browser.{(connected || garmin) && ' A Garmin rider can also ask Garmin for a copy of everything: in Garmin\'s account settings, under data management, request an export.'}</p>
      {(connected || garmin) && <p class="small" style="margin:8px 0 0"><a href="#/settings/connections/garmin">Garmin, with your personal key</a> <span class="faint">· {inApp() ? "bring your activities and wellness straight from Garmin, and see what the key can read" : "keep the key where you can copy it again; bringing from Garmin needs Antogo for the Mac"}</span></p>}
    </div>
  );
}

/**
 * Whether the browser has agreed to keep this device's data for good (22 Nov 2026), said plainly, with what to do when
 * it has not: the record is only as safe as the place it is kept.
 */
function KeepSafeLine() {
  const [s, setS] = useState<KeepSafe | null>(null);
  useEffect(() => { void askToKeep().then(() => keepSafeState()).then(setS); }, []);
  if (!s || s.kept === undefined) return null;
  return s.kept
    ? <p class="faint small keep-safe" style="margin:6px 0 0">This browser has agreed to keep it: it won't be cleared to make room, or for going unused.</p>
    : <p class="small keep-safe" style="margin:6px 0 0;color:var(--warn)">This browser hasn't agreed to keep it for good, so it may clear it if the device runs short of room or the app goes unused for some weeks. Add {APP_SHORT_NAME} to your home screen or install it as an app (browsers then keep its data), and use Back up everything now and then.</p>;
}

/**
 * Activities brought in from files that are second copies of ones already here (22 Nov 2026). The app makes them one by
 * itself when it opens and after a sync; this says how many it has found, and lets the rider do it now and see it done.
 */
function SecondCopies() {
  const [n, setN] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const count = () => void mergeFileCopies({ countOnly: true }).then(setN).catch(() => setN(null));
  useEffect(() => { count(); return watchImport((st) => { if (!st.running) count(); }); }, []);
  const go = async () => {
    setBusy(true);
    try { const done = await mergeFileCopies(); notify(); setMsg(`${done} made one with the ${done === 1 ? 'activity' : 'activities'} already here.`); }
    catch (e) { setMsg(`Stopped: ${(e as Error).message}`); }
    finally { setBusy(false); count(); }
  };
  if (!n && !msg) return null;
  return (
    <div class="second-copies" style="margin-top:10px">
      {n ? <p class="small" style="margin:0 0 6px;color:var(--warn)"><b>{n}</b> {n === 1 ? 'activity' : 'activities'} brought in from files {n === 1 ? 'is a second copy of one' : 'are second copies of ones'} already here.</p> : null}
      {n ? <button class="btn sm" disabled={busy} onClick={go}>{busy ? 'Working…' : 'Make them one'}</button> : null}
      {msg && <p class="small muted" style="margin:6px 0 0" aria-live="polite">{msg}</p>}
    </div>
  );
}

/** The runs of bringing files in, each of which can be undone (22 Nov 2026). */
function ImportsList() {
  const [list, setList] = useState<ImportBatch[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => void importBatches().then(setList);
  useEffect(() => { load(); return watchImport((st) => { if (!st.running) load(); }); }, []);
  if (!list.length) return null;
  const words = (b: ImportBatch) => [b.rides.length ? `${b.rides.length} ${b.rides.length === 1 ? 'activity' : 'activities'}` : '', b.wellness.length ? `${b.wellness.length} ${b.wellness.length === 1 ? 'day' : 'days'} of wellness` : ''].filter(Boolean).join(' and ');
  const undo = async (b: ImportBatch) => {
    if (!await ask(`Undo this?\n\nIt takes out the ${words(b)} that were added from ${b.label} on ${new Date(b.at).toLocaleDateString()}. Everything that was here before stays. This can't be reversed, though you can bring the files in again.`, { ok: 'Take them out' })) return;
    setBusy(true);
    try { await undoImport(b.id); notify(); } finally { setBusy(false); load(); }
  };
  return (
    <div class="imports-list" style="margin-top:10px">
      <p class="small" style="margin:0 0 4px"><b>Brought in from files</b></p>
      {list.slice(0, 8).map((b) => (
        <div class="row small" key={b.id} style="gap:8px;justify-content:space-between;align-items:center;padding:3px 0">
          <span class="muted">{new Date(b.at).toLocaleDateString()} · {words(b)} <span class="faint">from {b.label}</span></span>
          <button class="btn quiet sm" disabled={busy} aria-label={`Undo bringing in ${b.label}`} onClick={() => undo(b)}>Undo</button>
        </div>
      ))}
    </div>
  );
}

/** Stage 1: how far the change-over to Antogo's own numbers has got, while it runs. */
function ChangeOverLine() {
  const [s, setS] = useState<ChangeOverState>({ running: false, done: 0, total: 0 });
  useEffect(() => watchChangeOver(setS), []);
  if (!s.running || !s.total) return null;
  return <p class="faint small" style="margin:8px 0 0">Working out your activities' numbers from their recordings: {s.done} of {s.total}.</p>;
}

/** Which build this is, and a button to look for a newer one now. */
function UpdateCheck() {
  const [state, setState] = useState<'idle' | 'checking' | 'latest' | 'ready'>(updateReady() ? 'ready' : 'idle');
  const [updating, setUpdating] = useState(false);
  const check = async () => { setState('checking'); setState((await checkForUpdate(true)) ? 'ready' : 'latest'); };
  // iPhone and iPad: Apple's TestFlight or App Store brings new versions; the app itself has nothing to check.
  if (appKind() === 'ios') return (
    <div class="row wrap" style="gap:8px 14px;margin-top:28px;align-items:center">
      <p class="faint small" style="margin:0">This version of {APP_NAME} was built {buildTime()}.</p>
      <p class="faint small copyright" style="margin:0;flex-basis:100%;order:9">{COPYRIGHT}</p>
      <p class="faint small" style="margin:0;flex-basis:100%">This is {APP_SHORT_NAME} for iPhone and iPad: every page is inside the app. New versions arrive through Apple's TestFlight or the App Store, which tell you when one is ready. Its data is its own, separate from the Mac app's and any browser's: see Help, Moving between your devices.</p>
    </div>
  );
  return (
    <div class="row wrap" style="gap:8px 14px;margin-top:28px;align-items:center">
      <p class="faint small" style="margin:0">This version of {APP_NAME} was built {buildTime()}.</p>
      <p class="faint small copyright" style="margin:0;flex-basis:100%;order:9">{COPYRIGHT}</p>
      {state === 'ready'
        ? inApp()
          ? (appUpdate.can() ? <MacUpdateLine compact /> : <button class="btn primary sm" onClick={() => { void applyUpdate(); }}>A newer version is ready: download</button>)
          : <button class="btn primary sm" disabled={updating} onClick={() => { setUpdating(true); void applyUpdate(); }}>{updating ? 'Updating…' : 'A newer version is ready: reload'}</button>
        : <button class="btn sm" disabled={state === 'checking'} onClick={check}>{state === 'checking' ? 'Checking…' : 'Check for updates'}</button>}
      {state === 'latest' && <span class="small muted">You have the latest version.</span>}
      <p class="faint small" style="margin:0;flex-basis:100%">{inApp()
        ? <>This is {APP_SHORT_NAME} for the Mac: every page is inside the app, and a newer version is a new file, which the app downloads to your Downloads folder when you ask. Its data is its own, separate from any browser's: Back up everything in a browser and Restore from a backup here brings yours across.</>
        : <><a href={MAC_DOWNLOAD} target="_blank" rel="noopener">Download {APP_SHORT_NAME} for the Mac</a> · the same pages in an app you download, which can also use a Garmin personal key. See Help, Settings.</>}</p>
    </div>
  );
}

/** Profile fields the coach is told about: a change to any of them means the day's note is out of date. */
export const COACH_FIELDS = ['name', 'birthYear', 'masters', 'units', 'distUnits', 'weightUnits', 'ftp', 'lthr', 'footLthr', 'hoursPerWeek', 'basis'] as const;
export function coachFieldsChanged(before: Profile, after: Profile): boolean {
  // The coach is told the zone tops too, so a changed table rewrites its note; max HR alone is not something it reads.
  const tops = (p: Profile) => JSON.stringify([ladderTops(rideHrZones(p), p.lthr), ladderPcts(ridePowerZones(p))]);
  return COACH_FIELDS.some((k) => before[k] !== after[k]) || tops(before) !== tops(after);
}

/**
 * Threshold run pace as m:ss per mile or km (stored per km). Typed as text and read
 * when it makes sense, so "8:" on the way to "8:05" is not thrown away.
 */
function PaceField({ value, imperial, onChange }: { value?: number; imperial: boolean; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(formatPace(value, imperial));
  const bad = text.trim() !== '' && parsePace(text, imperial) == null;
  return (
    <div class="field"><label>Threshold run pace (min per {imperial ? 'mile' : 'km'})</label>
      <input value={text} placeholder="e.g. 8:30" inputMode="numeric" aria-invalid={bad} onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); if (!t.trim()) onChange(undefined); else { const v = parsePace(t, imperial); if (v) onChange(v); } }} />
      <span class={`small ${bad ? '' : 'faint'}`} style={bad ? 'color:var(--bad)' : ''}>{bad ? 'Minutes and seconds, like 8:30.' : 'The pace you could hold for about an hour. Leave it blank and runs are by heart rate only.'}</span>
    </div>
  );
}

const ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];

/**
 * One zone table the rider can type into: the top of zones 1 to 6, zone 7 open
 * (to max heart rate, or upwards for power). A switch chooses whether the tops
 * are entered as shares of the threshold or as absolute numbers; the table
 * always shows both. "Standard" puts back the usual shares.
 */
function ZoneEditor({ title, unit, threshold, max, zones, mode, custom, onMode, onPcts, onAbs, onStandard }: {
  title: string; unit: 'W' | 'bpm'; threshold: number; max?: number; zones: Zone[]; mode: ZoneMode; custom: boolean;
  onMode: (m: ZoneMode) => void; onPcts: (v: number[]) => void; onAbs: (v: number[]) => void; onStandard: () => void;
}) {
  const pcts = ladderPcts(zones), tops = ladderTops(zones, threshold);
  const top = unit === 'bpm' && max && max > threshold ? max : 0;
  const rows = tableOf(zones, threshold, top);
  const ok = validTops(mode === 'pct' ? pcts : tops), empty = rows.filter((r) => r.empty).map((r) => r.zone.n);
  const set = (i: number, v: number) => { const next = [...(mode === 'pct' ? pcts : tops)]; next[i] = v; (mode === 'pct' ? onPcts : onAbs)(next); };
  const absLabel = unit === 'W' ? 'Watts' : 'Beats per minute';
  return (
    <div style="margin-top:14px">
      <div class="row between wrap" style="align-items:center;gap:10px;margin-bottom:6px">
        <b class="small">{title}</b>
        <div class="seg"><button class={mode === 'pct' ? 'on' : ''} onClick={() => onMode('pct')}>% of threshold</button><button class={mode === 'abs' ? 'on' : ''} onClick={() => onMode('abs')}>{absLabel}</button></div>
      </div>
      <table class={`steps zone-ed mode-${mode}`}>
        <tr><td /><td class="faint small">Zone</td><td class="r faint small zone-pct">% of threshold</td><td class="r faint small zone-abs">{unit === 'W' ? 'Watts' : 'Heart rate'}</td><td class="r faint small">Top ({mode === 'pct' ? '%' : unit})</td></tr>
        {ZONE_NAMES.map((name, i) => {
          const r = rows[i];
          const pctText = i < 6 ? `${i === 0 ? 'up to ' : `${pcts[i - 1] + 1}–`}${pcts[i]}%` : `${pcts[5] + 1}%+`;
          const absText = r.empty ? '–' : i === 0 ? `up to ${r.high}` : r.high == null ? `${r.low}+` : r.high === r.low ? `${r.low}` : `${r.low}–${r.high}`;
          return (
            <tr key={i}>
              <td><span class="z" style={`background:${ZONE_VAR[i]}`} /></td>
              <td>Z{i + 1} {name}</td>
              <td class="r num muted zone-pct">{pctText}</td>
              <td class="r num zone-abs">{absText}</td>
              <td class="r">{i < 6 ? <NumberBox class="num zone-top" style="text-align:right" value={mode === 'pct' ? pcts[i] : tops[i]} onValue={(v) => { if (v != null) set(i, v); }} /> : <span class="faint small">{unit === 'bpm' ? 'max' : 'open'}</span>}</td>
            </tr>
          );
        })}
      </table>
      <div class="row wrap" style="margin-top:8px;gap:12px;align-items:center">
        {!ok && <span class="small" style="color:var(--bad)">Each top must be higher than the one before; until it is, the standard percentages are used.</span>}
        {empty.length > 0 && <span class="small muted zone-empty">{empty.length > 1 ? `Zones ${empty.join(' and ')} begin` : `Zone ${empty[0]} begins`} above your max heart rate ({top}), so no beats are in {empty.length > 1 ? 'them' : 'it'}. No target goes above your max either.</span>}
        <span class="faint small">{mode === 'pct' ? 'Shares of the threshold: change the threshold and these move with it.' : `${absLabel}: these stay where you put them when the threshold changes.`}</span>
        {custom && <button class="btn sm quiet" style="margin-left:auto" onClick={onStandard}>Back to standard percentages</button>}
      </div>
    </div>
  );
}


/**
 * Step 2c, Part C (7 Nov 2026): Antogo's read of the rider's rides with the strap, under the breathing thresholds:
 * a first threshold with Use it (and the power and heart-rate zone 2 tops it implies, each offered on its own), or
 * the plain sentence saying what more riding would be enough. Worked out from the stored bands when the page opens.
 * Nothing changes until the rider presses a button, and then only in the form, saved with Save.
 */
function BreathFromRides({ p, setP, data }: { p: Profile; setP: (p: Profile) => void; data: AppData }) {
  const [h, setH] = useState<BreathHistory | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  // A recording left out of training load (the Garmin's twin of a player ride, until the rider chooses) is not a ride of its own.
  const excluded = new Set(data.edits.filter((e) => e.excluded).map((e) => e.id));
  useEffect(() => { void db.powerCurves.toArray().then((rs) => setH(breathHistory(rs.filter((r) => !excluded.has(r.id)), p.ftp, today()))); }, [p.ftp, data.edits.length]);
  // Read in shares of FTP, so without one there is no telling which riding is easy or steady (24 Dec 2026: it asked for watts worked out from a stand-in).
  if (!knownFtp(p)) return <p class="faint small" style="margin:12px 0 0">Your FTP is not known yet, and it comes first: {APP_SHORT_NAME} reads your breathing against how hard you are riding, which it can only tell from your FTP. A <a href="#/workout/lib-ramp">ramp test</a> finds it, and ridden with the breathing sensor it can find your second threshold too.</p>;
  if (!h) return null;
  const v = h.vt1;
  // Review fix (7 Nov): the first threshold must sit below the second.
  const fitsBelowVt2 = !!v && (!p.vt2Ve || v.ve < p.vt2Ve);
  const pz = ridePowerZones(p), hz = rideHrZones(p);
  const pTops = ladderTops(pz, p.ftp), hTops = ladderTops(hz, p.lthr);
  const withZ2 = (tops: number[], at: number) => { const t = [...tops]; t[1] = Math.round(at); return validTops(t) ? t : undefined; };
  const nextP = v ? withZ2(pTops, v.watts) : undefined;
  const nextH = v?.hr ? withZ2(hTops, v.hr) : undefined;
  // Zone 2's new top in the rider's own mode: as a share of the threshold when the zones are shares, in watts or beats when fixed.
  const z2Patch = (kind: 'power' | 'hr', tops: number[]): Partial<Profile> => {
    const anchor = kind === 'power' ? p.ftp : p.lthr;
    const mode = kind === 'power' ? (p.powerZoneMode ?? 'pct') : (p.hrZoneMode ?? 'pct');
    if (mode === 'pct') {
      const pcts = ladderPcts(kind === 'power' ? pz : hz);
      pcts[1] = Math.round((tops[1] / anchor) * 100);
      return kind === 'power' ? { powerZoneMode: 'pct', powerZonePcts: pcts } : { hrZoneMode: 'pct', hrZonePcts: pcts };
    }
    return kind === 'power' ? { powerZoneMode: 'abs', powerZoneWatts: tops } : { hrZoneMode: 'abs', hrZoneTops: tops };
  };
  // Saved at once, as Use on the test screen is; the form follows.
  const apply = async (patch: Partial<Profile>, what: string) => {
    setBusy(true);
    const res = await applyNumbers(patch, what, { breath: 'rides' });
    toast(res);
    if (res.ok) setP({ ...p, ...patch });
    setBusy(false);
  };
  return (
    <div class="breath-rides" style="margin-top:12px">
      {v ? <>
        <p class="small" style="margin:0">From your rides with the breathing sensor (last 12 weeks, {plural(h.rides, 'ride')}, {plural(h.minutes, 'minute')}): first threshold about <b class="num">{v.watts} W</b>{v.hr ? <>, <b class="num">{v.hr} bpm</b></> : null}, <b class="num">{Math.round(v.ve * 10) / 10} L/min</b>{v.certainty === 'unsure' ? <> <span class="pill">less certain</span></> : null}.</p>
        <div class="row wrap" style="gap:8px;margin-top:8px">
          {fitsBelowVt2 && Math.abs((p.vt1Ve ?? 0) - v.ve) >= 0.1 && <button class="btn sm" disabled={busy} onClick={() => void apply({ vt1Ve: Math.round(v.ve * 10) / 10, breathSetOn: today() }, 'your first breathing threshold')}>Use it</button>}
          {nextP && Math.round(pTops[1]) !== Math.round(v.watts) && <button class="btn sm quiet" disabled={busy} onClick={() => void apply(z2Patch('power', nextP), `power zone 2 ending at ${Math.round(v.watts)} W`)}>End power zone 2 at {Math.round(v.watts)} W</button>}
          {nextH && Math.round(hTops[1]) !== v.hr && <button class="btn sm quiet" disabled={busy} onClick={() => void apply(z2Patch('hr', nextH), `heart-rate zone 2 ending at ${v.hr} bpm`)}>End heart-rate zone 2 at {v.hr} bpm</button>}
        </div>
        {!fitsBelowVt2 && <p class="faint small" style="margin:6px 0 0">That is at or above your second threshold, so it isn't offered; a later ramp test, whenever it suits you, would settle which is right.</p>}
      </> : <p class="faint small" style="margin:0">{h.notYet}</p>}
      {h.vt2Check != null && <p class="faint small" style="margin:6px 0 0">Your rides with the breathing sensor put the second threshold at about {h.vt2Check} W.</p>}
    </div>
  );
}

/**
 * The breathing zone table (Step 4, 3 Nov 2026): the tops of zones 1 to 4,
 * zone 5 open, entered as shares of the second threshold or in litres a
 * minute; the table always shows both. "Standard" puts back the shares the
 * two thresholds give (zone 2 ends at VT1, zone 3 at VT2).
 */
function BreathEditor({ p, setP, onStandard }: { p: Profile; setP: (p: Profile) => void; onStandard: () => void }) {
  const zones = breathZones(p)!;
  const vt2 = p.vt2Ve!;
  const mode: ZoneMode = p.breathZoneMode ?? 'pct';
  const tops = zones.slice(0, 4).map((z) => z.high);
  const pcts = tops.map((t) => Math.round((t / vt2) * 100));
  const entered = mode === 'pct' ? (p.breathZonePcts ?? pcts) : (p.breathZoneTops ?? tops);
  const ok = validBreathTops(entered);
  const set = (i: number, v: number) => { const next = [...entered]; next[i] = v; setP(mode === 'pct' ? { ...p, breathZoneMode: 'pct', breathZonePcts: next } : { ...p, breathZoneMode: 'abs', breathZoneTops: next }); };
  const custom = !!(p.breathZonePcts || p.breathZoneTops);
  const std = standardBreathPcts(p.vt1Ve ?? 0, vt2);
  const one = (x: number) => Math.round(x * 10) / 10;
  return (
    <div style="margin-top:14px">
      <div class="row between wrap" style="align-items:center;gap:10px;margin-bottom:6px">
        <b class="small">Breathing zones</b>
        <div class="seg">
          <button class={mode === 'pct' ? 'on' : ''} onClick={() => mode !== 'pct' && setP({ ...p, breathZoneMode: 'pct', breathZonePcts: pcts })}>% of VT2</button>
          <button class={mode === 'abs' ? 'on' : ''} onClick={() => mode !== 'abs' && setP({ ...p, breathZoneMode: 'abs', breathZoneTops: tops.map(one) })}>Liters a minute</button>
        </div>
      </div>
      <table class={`steps zone-ed mode-${mode}`}>
        <tr><td /><td class="faint small">Zone</td><td class="r faint small zone-pct">% of VT2</td><td class="r faint small zone-abs">Breathing</td><td class="r faint small">Top ({mode === 'pct' ? '%' : 'L/min'})</td></tr>
        {zones.map((z, i) => (
          <tr key={i}>
            <td><span class="z" style={`background:${ZONE_VAR[Math.min(6, [0, 1, 3, 4, 6][i])]}`} /></td>
            <td>Z{i + 1} {z.name}</td>
            <td class="r num muted zone-pct">{i < 4 ? `${i === 0 ? 'up to ' : `${pcts[i - 1] + 1}–`}${pcts[i]}%` : `${pcts[3] + 1}%+`}</td>
            <td class="r num zone-abs">{i < 4 ? `${i === 0 ? 'up to ' : `${breathFrom(z)}–`}${one(z.high)}` : `${breathFrom(z)}+`}</td>
            <td class="r">{i < 4 ? <NumberBox decimals={mode !== 'pct'} class="num zone-top" style="text-align:right" value={entered[i]} onValue={(v) => { if (v != null) set(i, v); }} /> : <span class="faint small">open</span>}</td>
          </tr>
        ))}
      </table>
      <div class="row wrap" style="margin-top:8px;gap:12px;align-items:center">
        {!ok && <span class="small" style="color:var(--bad)">Each top must be higher than the one before; until it is, the standard percentages are used.</span>}
        <span class="faint small">{mode === 'pct' ? 'Shares of VT2: change VT2 and these move with it.' : 'Liters a minute: these stay where you put them when VT2 changes.'}</span>
        {custom && std && <button class="btn sm quiet" style="margin-left:auto" onClick={onStandard}>Back to standard percentages</button>}
      </div>
    </div>
  );
}

/** Under a number the setup left unknown or estimated: what it is now and how it gets set (13 Nov 2026). */
function Unsure({ p, k, unknown }: { p: Profile; k: UnsureNumber; unknown: string }) {
  const est = estimateOf(p, k);
  if (est) return <div class="faint small" style="margin-top:4px"><span class="est-tag">estimate</span> from {est}. Type your own to replace it; a test replaces it too.</div>;
  if (isUnknown(p, k)) return <div class="faint small" style="margin-top:4px">{unknown}</div>;
  return null;
}

/** Scattered days said by their years: "6 in 2015, 3 in 2024". */
function strayWords(days: string[]): string {
  const by = new Map<string, number>();
  for (const d of days) by.set(d.slice(0, 4), (by.get(d.slice(0, 4)) ?? 0) + 1);
  return [...by].map(([y, n]) => `${n} in ${y}`).join(', ');
}
