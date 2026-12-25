/**
 * The middle of the app: it takes what the phone and the sensors report (or what a practice ride pretends), hands it
 * to the recorder in the order it happened, and tells the screens when there is something new to draw.
 */
import { Recorder, toRecord, type Live, type Reading, type RideRecord } from './engine/recorder';
import { clockText } from './engine/fields';
import { metricsOf, withEffective } from './engine/figures';
import { setFamily } from './cycling/engine/metrics';
import { OLD_WORKOUT_FIELD_IDS, TWO_WORKOUT_FIELD_IDS, WORKOUT_FIELDS, loadSettings, saveSettings, suggestMode, switchProfile, withProfiles, workoutFieldsPage, type Page, type Settings } from './settings';
import { SensorDecoder } from './sources/decode';
import { fromBase64, isNative, native, toBase64, type FoundSensor, type NativeEvent } from './sources/native';
import { BATTERY, CONTROL_IO, GarminUnit, type BrakePattern, type Port } from './sources/garmin';
import { nextRecordingMode, phoneFormats } from './sources/camera';
import { deviceTitle, fullerName } from './ui/devicesLogic';
import { PretendUnit } from './sources/pretendGarmin';
import type { Timers } from './sources/mlr';
import { LIGHT_MODE, LIGHT_SERVICE, RADAR_FULL, RADAR_SETTING, RADAR_STREAM, RadarDecoder, RadarFull, TAIL_MODES, VUE_MODES, isLightList, lightMode, sortModes, type LightMode, type Vehicle } from './sources/radar';
import { PracticeRide } from './sources/sim';
import { ModeTrial, OffTrial, inLightSets, lightCard, modesWithOff, offButton, offLeft, offWrong, rememberedCard, type LightCard, type LightExtra, type ModeSetting, type OffKnown, type OffResult } from './sources/lightControl';
import { SL_IO, SL_MODES, SL_OFF, SettingsLight } from './sources/settingsLight';
import { PretendSettingsLight } from './sources/pretendSettingsLight';
import { FolderFault } from './cycling/data/folder/store';
import { onlyKnown } from './cycling/engine/known';
import { idNow } from './cycling/library/formerly';
import type { Basis, Profile, Workout } from './cycling/engine/types';
import { ahead, nearest, heightAt, type Ahead, type Climb, type Route } from './engine/route';
import { CLIMB, begin, climbsAt, extend, result, routeClimbs, routeGradeAt, startFree, stepFree, type ClimbResult, type FreeState, type Ongoing } from './engine/climb';
import { WorkoutRun, type WorkoutNow } from './engine/workoutRun';
import { EXAMPLE } from './engine/unknown';
import { hrTops, powerTops, setOwnZones } from './engine/zones';
import { DEFAULT_DEVICE_NAME, leaveCheck, newDeviceId, numbersFrom, phoneFolder, readShared, retiredIds, takeOff, withLibraryNow, writeOwn, type OwnEntries, type Shared } from './link';
import { clearLive, deleteRide, deleteWorkout, getRide, getRoute, listRides, listRoutes, listWorkouts, saveLive, saveRide, saveRoute, saveWorkout, type StoredWorkout } from './store/db';
import { extOf, readWorkoutFile } from './files/workoutFiles';
import { SETUP_DIR, readSetup, setupBody, setupPath, withSetup, type SetupFile } from './setupBackup';
import { GUIDE, startGuide, stepGuide, type GuideState, type Phase, type Pointer, type Say } from './engine/guide';
import { DI2_BUTTONS, DI2_DEFAULT, DI2_VOLUME_STEP, Di2Decoder, type Di2Job, type Di2Press } from './sources/di2';
import { loadWeatherFrom, wantsFresh, weatherPlace, type Weather } from './weather';
import { AUTO_LOOK, autoLookFor } from './engine/autoLook';
import { MEASURE_WORDS, Sources, devicesUsed, type Measure } from './engine/sources';
import { WXR, aheadNow, hourAt, rainAlertDue, windNow, type AheadNow, type Spot } from './engine/wxRide';
import { dismissAlert, lostWords, startAlerts, stepAlerts, type Alert, type AlertState } from './engine/alerts';
import { FOUND, answerFound, startFound, stepFound, type FoundState } from './engine/found';
import { THRESHOLDS } from './engine/thresholds';
import { saverOn } from './engine/saver';
import { keepRideBests, noteRide, resetRideScale, rideHigh } from './engine/scales';
import { RADAR, RADAR_TONES, countdown, isCarMoment, lostMoments, startMoments, stepMoments, type Moment, type MomentState } from './engine/radarMoments';
import { readRideFile } from './files/rideFile';
import { isFit, readFit, num as fitNum } from './files/fitRead';
import { readRoute } from './engine/route';
import { readFitRoute } from './files/fitRoute';
import { encodeFit } from './export/fit';
import { nameOf, removalFor, removalMatches, rideFilePath } from './folderRides';
import { HealthSaver } from './health';
import { Sound, webSound, type Note, type SoundPort } from './sound';
import { WatchLink } from './watch/link';
import { readyPick, rideEnd, stepDiag, thin, workoutShape, type RideEnd, type WatchFrame } from './watch/frame';
import { addWatchPage, hideWatchPage, moveWatchPage, removeWatchPage, setWatchField, tidyWatchPages, watchFieldList, watchFieldValues, watchPagesShown, type WatchPage, type WatchPageKind } from './watch/pages';
import { RoadsNear } from './watch/roads';
import { cardChoice, watchCards, type HeldWorkout } from './watch/cards';
import { watchLookFor } from './watch/look';
import { roadSteps } from './engine/road';
import { turnWords } from './engine/guide';
import { TURN_ROAD, cueRoad, pointAt, roadAfterTurn } from './engine/turnRoad';

/** The Apple Watch's id as a source (step one, 10 Dec): never in the rider's list of added devices. On the Sensors tab it
 *  goes by its own name and lists only what it gives (15 Dec). */
export const WATCH_ID = 'apple-watch';
/** The name a simulated ride's summary carries ("practice ride" before 10 Dec). It is never saved. */
export const SIMULATED_RIDE = 'Simulated ride';

/** A light the app holds: whose it is (each kind is spoken to differently), the mode it is in, and the modes it has.
 *  A light whose setting of modes is on trial or has failed says so (brief of 17 Dec): `setting` (undefined: known to
 *  work), whether it has reported its mode (`reads`), whether it answers nothing (`silent`), and its extras. */
export interface LightState {
  kind: 'trek' | 'garmin' | 'camera' | 'tail' | 'settings'; mode?: number; modes: LightMode[];
  setting?: ModeSetting; reads?: boolean; silent?: boolean;
  /** The mode the light itself last reported (the one shown again if a mode sent is not confirmed). */
  reported?: number;
  extras?: LightExtra[];
  /** An Off whose value is not yet known, found by trial (18 Dec): the values to try, in order, and what is known so far. */
  offCandidates?: number[];
  off?: OffKnown;
  /** A search for its Off is under way. */
  offTrying?: boolean;
}
export interface SensorState {
  id: string; name: string; /** The rider's own name for it, else the device's. */ title: string; place?: 'front' | 'rear'; connected: boolean;
  /** What it is known to do, remembered from earlier connections while it is away (which tab lists it). */
  kinds: string[];
  /** What it has been found to give since it connected, from what it offers and sends (15 Dec); empty while away. */
  found: string[];
  battery?: number; hr?: number; power?: number; cad?: number; wheelSpd?: number;
}

// Names kept from before the renaming (3 Dec 2026): what is saved on the phone stays where it is.
const SHARED_KEY = 'antogoRideShared';
/** What this phone's own device file last said in the folder, so it is written only when that changes. */
const OWN_FILE_KEY = 'antogoRideOwnFile';
const POLL_MS = 250;

export class Hub {
  settings: Settings = loadSettings();
  rec: Recorder;
  live: Live;
  found: FoundSensor[] = [];
  bluetooth: 'on' | 'off' | 'denied' | 'unsupported' | 'unknown' = 'unknown';
  location: 'allowed' | 'denied' | 'restricted' | 'notAsked' | 'none' = 'notAsked';
  battery?: number;
  /** Vehicles behind, nearest in time first, from a rear radar. */
  vehicles: Vehicle[] = [];
  /** What the Antogo folder last gave: the rider's numbers and coming rides from Antogo. Kept between openings. */
  shared?: Shared;
  /** Where reading the folder stands, in words for the rider. */
  folderSaid?: { ok: boolean; text: string };
  folderBusy = false;
  /** How putting rides in the folder stands, in words for the rider. */
  ridesSaid?: { ok: boolean; text: string };
  /** More than five rides here were deleted in Antogo: held until the rider says whether to delete them here too. */
  removalsAsked?: { rides: RideRecord[]; keys: string[] };
  private sending?: Promise<void>;
  private sendAgain = false;
  /** The workout chosen for the next ride, the one being followed, and where it stands. */
  workout?: { workout: Workout; basis: Basis; plannedId?: string; scale?: number };
  run?: WorkoutRun;
  workoutNow?: WorkoutNow;
  /** The route being followed, and what lies ahead on it from where the rider is. */
  route?: Route;
  ahead?: Ahead;
  private routeFix = '';
  /** Each held light, by device id. */
  lights = new Map<string, LightState>();
  /** Lights whose control point is not answering now (14 Dec, 7.3): shown "Can't be controlled right now"; retried quietly. */
  lightTrouble = new Set<string>();
  /** Each held device's battery, per cent, where it reports one. */
  batteries = new Map<string, number>();
  /** How each held radar is being read: its fuller stream, the plain one, or still being asked. */
  radarDetail = new Map<string, 'asking' | 'full' | 'plain'>();
  /** What each held device turned out to offer (radar, light, ...), by device id. */
  offers = new Map<string, string[]>();
  /** The device log: which device is being recorded, and what it has announced and sent. */
  logging?: string;
  log: string[] = [];
  private radars = new Map<string, RadarDecoder>();
  private fulls = new Map<string, RadarFull>();
  private places = new Map<string, string[]>();
  private remembered = 0;
  /** A trial, for the older Varia radar: what its one changeable setting last read as, by device id. Nobody has published what it is. */
  trial = new Map<string, string>();
  /** Whether a radar is in use (one added in Sensors, or the practice ride's pretend one): the ride screens keep room for it. */
  radarInUse(): boolean { return this.practice || this.radars.size + this.fulls.size > 0 || this.settings.sensors.some((s) => (s.kinds ?? []).includes('radar')); }
  /** Radar's moment: Spotted, Closing, Passing, Clear behind, lost, or nothing. */
  moment: MomentState = startMoments();
  /** The radar in use, and when it last reported what is behind (vehicles, or none). */
  private radarId?: string;
  private radarAt?: number;
  private radarLostSeen = false;
  /** The radar is lost (24 Dec): its notice, until the radar reports again or the rider taps it. */
  get radarLost(): { word: string; detail: string } | undefined {
    if (this.moment.moment !== 'lost' || this.radarLostSeen) return undefined;
    const id = this.radarId, title = this.practice ? PRACTICE_LIGHT_NAMES['practice-radar'] : (id && this.sensors().find((s) => s.id === id)?.title) || 'Radar';
    return { word: `${title} lost`.toUpperCase(), detail: id && this.needsPairing.has(id) ? 'Pair it again in Sensors' : id && this.linked.has(id) ? 'Connected, but sending nothing' : lostWords(title) };
  }
  clearRadarLost(): void { this.radarLostSeen = true; this.tell(); }
  /** How many vehicles the radar says are behind; undefined when it has not said so lately, which is not "none". */
  carsBehind(now = Date.now()): number | undefined {
    return this.moment.moment === 'lost' || this.radarAt == null || now - this.radarAt > THRESHOLDS.sourceSilentMs ? undefined : this.vehicles.length;
  }
  charging = false;
  private batteryFrom?: { level: number; at: number };
  /** A workout loaded to begin at the first Lap, not begun yet; and the riding time it began at. */
  runWaiting = false;
  runFrom = 0;
  /** Workouts brought in as files, newest first. */
  fileWorkouts: StoredWorkout[] = [];
  /** A file just brought in (opened from another app, or from a list), for the screens to show; and its fault, if any. */
  brought?: Brought;
  /** A practice ride is running: pretend sensors, never mixed with a real ride. */
  practice = false;
  /** The Apple Watch app (step one, 10 Dec): the link to it, and what the watch last did that changes the screen
   *  (a ride started or ended from the watch), for the screens to follow. Nothing happens here without the watch app. */
  readonly watch = new WatchLink(native, {
    state: () => this.rec.state,
    start: (at) => { this.startRide(false, Math.min(at, Date.now())); this.fromWatch = { kind: 'started', at: Date.now() }; this.tell(); },
    pause: (at) => this.pause(Math.min(at, Date.now())),
    resume: (at) => this.resume(Math.min(at, Date.now())),
    lap: (at) => this.lap(Math.min(at, Date.now())),
    end: (at) => { void this.endRide(true, Math.min(at, Date.now())).then((ride) => { this.fromWatch = { kind: 'ended', at: Date.now(), ride }; this.tell(); }); },
    page: (by) => { this.doJob(by === 1 ? 'nextPage' : 'prevPage'); this.tell(); },
    lights: () => { this.doJob('nextLightSet'); this.tell(); },
    setField: (pageId, slot, fieldId) => this.setWatchPages(setWatchField(this.watchPages(), pageId, slot, fieldId)),
    heartRate: (t, bpm) => { if (this.practice) return; const r = this.fromSources(WATCH_ID, t, { hr: bpm }); if (r.hr != null) this.rec.reading(t, r); },
    startCard: (card, route, at) => { void this.startCard(card, route, Math.min(at, Date.now())); },
    chooseRoute: (id) => { void this.routeById(id).then((r) => { if (r !== false) this.useRoute(r); }); },
    chooseProfile: (id) => { if (this.settings.profiles.some((p) => p.id === id)) this.useProfile(id); },
  });
  /** The routes Cockpit holds, kept for the watch's Ready cards (read again now and then while no ride is on). */
  private routesHeld: Route[] = [];
  private routesReadAt = 0;
  /** A route by its id ("-": none); false if it is not held. */
  private async routeById(id: string): Promise<Route | undefined | false> {
    if (id === '-' || !id) return undefined;
    return this.routesHeld.find((r) => r.id === id) ?? (await getRoute(id).catch(() => undefined)) ?? false;
  }
  /** Start from the watch on a Ready card (11 Dec): the phone loads the card, then starts, as if chosen here. */
  async startCard(card: string, route: string, at: number): Promise<void> {
    if (this.rec.state !== 'idle') return;
    const t = this.todays();
    const c = cardChoice(card, route, { today: t ? { id: t.id, workout: t.workout, basis: t.basis } as never : undefined, workouts: this.heldWorkouts() });
    if (!c) return;
    if (c.workout === null) this.useWorkout(undefined);
    else if (c.workout) { const w = c.workout as { id: string; workout: Workout; basis?: Basis }; this.useWorkout({ workout: w.workout, basis: w.basis ?? 'power', ...(card === 'today' ? { plannedId: w.id } : {}) }); }
    if (c.route === null) this.useRoute(undefined);
    else if (c.route) { const r = await this.routeById(c.route); if (r) this.useRoute(r); }
    this.startRide(false, at);
    this.fromWatch = { kind: 'started', at: Date.now() };
    this.tell();
  }
  /** The workouts Cockpit holds: files brought in, and those Antogo sent to the bike computer. */
  private heldWorkouts(): HeldWorkout[] {
    const used = this.settings.used ?? {};
    return [
      ...this.fileWorkouts.map((w) => ({ id: w.id, workout: w.workout, basis: w.basis, added: w.added, used: used[`w:${w.id}`] ?? used[`w:${w.workout.id}`] })),
      ...(this.shared?.sent ?? []).map((w) => ({ id: w.id, workout: w.workout, basis: w.basis, added: Date.parse(w.at) || 0, used: used[`w:${w.id}`] ?? used[`w:${w.workout.id}`] })),
    ];
  }
  /** Ready's cards for the watch (11 Dec): built while no ride is on, sent when they change. */
  private watchCards(now: number): void {
    if (!this.watch.present || this.rec.state !== 'idle') return;
    if (now - this.routesReadAt > 30000) { this.routesReadAt = now; void listRoutes().then((r) => { this.routesHeld = r; }).catch(() => undefined); }
    const used = this.settings.used ?? {};
    const t = this.todays(), w = this.workout;
    const cards = watchCards({
      loaded: w || this.route ? { workout: w ? { id: w.plannedId ?? w.workout.id, workout: w.workout } : undefined, route: this.route } : undefined,
      today: t ? { id: t.id, workout: t.workout } : undefined,
      workouts: this.heldWorkouts(),
      routes: this.routesHeld.map((r) => ({ ...r, used: used[`r:${r.id}`] })),
      profiles: this.settings.profiles.length ? this.settings.profiles.map((p) => ({ id: p.id, name: p.name })) : [{ id: '', name: 'Road' }],
      profileId: this.settings.profileId,
      shape: (x) => { try { const steps = roadSteps(x, this.profile()); return { mins: Math.round(steps.reduce((a, s) => a + s.seconds, 0) / 60), shape: workoutShape(steps, 16) }; } catch { return { mins: 0, shape: [] }; } },
    });
    this.watch.sendCards(JSON.stringify(cards));
  }
  fromWatch?: { kind: 'started' | 'ended'; at: number; ride?: RideRecord };
  private cardsAt = 0;
  /** The ride just ended, for the watch's summary (board 16). */
  private watchEnd?: RideEnd;
  /** Diagnostics, to be removed before public release (10 Dec): how often the screens were paused while a ride ran,
   *  and the longest pause (seconds). A pause shows as a gap between this side's ticks. */
  diag = { n: 0, s: 0 };
  private lastTick = 0;
  private fieldListAt = 0;
  private roads = new RoadsNear(async (url) => { const r = await fetch(url); return url.endsWith('.pbf') ? r.arrayBuffer() : r.text(); });

  /** The watch's pages for the profile ridden (item 2), the starting set until the rider changes them. */
  watchPages(): WatchPage[] { return tidyWatchPages(this.settings.profiles.find((p) => p.id === this.settings.profileId)?.watchPages); }
  setWatchPages(list: WatchPage[]): void {
    const id = this.settings.profileId;
    this.update({ profiles: this.settings.profiles.map((p) => (p.id === id ? { ...p, watchPages: tidyWatchPages(list) } : p)) });
  }
  addWatchPage(kind: WatchPageKind): void { this.setWatchPages(addWatchPage(this.watchPages(), kind)); }
  hideWatchPage(id: string, hidden: boolean): void { this.setWatchPages(hideWatchPage(this.watchPages(), id, hidden)); }
  removeWatchPage(id: string): void { this.setWatchPages(removeWatchPage(this.watchPages(), id)); }
  moveWatchPage(id: string, by: number): void { this.setWatchPages(moveWatchPage(this.watchPages(), id, by)); }
  setWatchField(pageId: string, slot: number, fieldId: string): void { this.setWatchPages(setWatchField(this.watchPages(), pageId, slot, fieldId)); }
  /** The route ridden so far, thinned for the map: [lat, lon, power zone or 0]. */
  track: Array<[number, number, number]> = [];

  private decoders = new Map<string, SensorDecoder>();
  private linked = new Set<string>();
  private listeners = new Set<() => void>();
  private timer?: number;
  private sim?: PracticeRide;
  private simFrom?: [number, number];
  private busy = false;
  private lastSave = 0;
  private lastTrackAt = 0;
  private lastDevice = 0;

  /** The last trusted direction of travel, held while stopped so the wind arrow does not swing. */
  heading?: number;
  /** The forecast at points ahead on the route, for Weather ahead. */
  wxSpots: Spot[] = [];
  /** What Weather ahead says now. */
  wxAhead?: AheadNow;
  private rainSaidAt?: number;
  /** The alert strip: what is showing, and what it remembers. */
  alerts: Alert[] = [];
  /** Climbs (5 Dec): every climb of the route, the one under way, one noticed with no route, and what each one took. */
  climbsAll: Climb[] = [];
  climbOn?: { key: string; o: Ongoing; n: number; of: number };
  free: FreeState = startFree();
  climbResults: ClimbResult[] = [];
  /** The last climb's result, shown for a while at the top. */
  climbTop?: { r: ClimbResult; at: number };
  private climbTickDist = -1;
  private alertState: AlertState = startAlerts();

  constructor() {
    setFamily(metricsOf(this.settings));
    this.rec = new Recorder(this.riderConfig());
    this.live = this.rec.live(Date.now());
  }

  /** The recorder's readings, with the radar's beside them for the pages. */
  private reading(): Live {
    let l = this.rec.live(Date.now());
    if (this.route && l.lat != null && l.lon != null) {
      // Where the rider is on the route is worked out afresh only when the position has changed.
      const fix = `${this.route.id} ${l.lat} ${l.lon}`;
      if (fix !== this.routeFix) {
        this.routeFix = fix;
        // Until the route is joined, where the rider is on it is looked for along the whole of it.
        const w = nearest(this.route, l.lat, l.lon, this.guide.phase === 'toStart' ? undefined : this.ahead?.along);
        this.ahead = ahead(this.route, w);
        this.nameTurn(this.route, this.ahead);
        // Guidance: spoken and kept only while a ride is on; before Start it only points the way.
        const g = stepGuide(this.guide, this.route, l.lat, l.lon, w, this.ahead, this.settings.units === 'imperial');
        this.pointer = g.pointer;
        if (l.state !== 'idle') { this.guide = g.state; for (const s of g.say) this.sayGuide(s); }
        else this.guidePhase = g.state.phase;
      }
      const a = this.ahead;
      // Time left and arrival: at this ride's own moving average once it has one (5 minutes and a kilometre), else at the speed now.
      const pace = l.movSecs >= 300 && l.dist >= 1000 ? l.dist / l.movSecs : l.spd != null && l.spd >= 2 ? l.spd : undefined;
      const timeLeft = a && pace ? a.left / pace : undefined;
      if (timeLeft != null) { const d = new Date(Date.now() + timeLeft * 1000); l = { ...l, rtTimeLeft: timeLeft, rtEta: d.getHours() * 60 + d.getMinutes() }; }
      if (a) l = { ...l, rtLeft: a.left, rtAscLeft: this.route.hasEle ? a.ascentLeft : undefined, rtTurnIn: a.cueIn, rtGrade: a.gradeAhead, clIn: a.climbIn, clLeft: a.climbLeft, clGainLeft: a.climbGainLeft };
      // On the route, the gradient now is the route's own, so it agrees with the climb's colours (Fable, 5 Dec).
      if (a && this.route.hasEle && this.routePhase() === 'onRoute') l = { ...l, grade: routeGradeAt(this.route, a.along) };
    }
    l = this.stepClimbs(l);
    // The weather as the rider feels it, from the kept forecast.
    if (l.heading != null && (l.spd ?? 0) >= WXR.headingMinMs) this.heading = l.heading;
    const w = this.weather;
    if (w) {
      const wind = windNow(w, this.heading), h = hourAt(w, Date.now());
      l = { ...l, wxTempC: h?.tempC ?? w.now.tempC, wxFeelsC: w.now.feelsC, wxWindMs: wind?.speedMs, wxGustMs: wind?.gustMs, wxRel: wind?.rel, wxHeadMs: wind?.headMs, wxRain: h?.rain };
    }
    this.wxAhead = aheadNow(w, this.route ? this.wxSpots : [], this.settings.units === 'imperial');
    if (this.run && l.state !== 'idle') {
      const reading = this.run.basis === 'power' ? l.p3 : l.hr, was = this.workoutNow, rode = l.movSecs - this.runFrom;
      if (l.state === 'recording') this.run.tick(rode, reading, this.rec.samples);
      const n = this.workoutNow = this.run.at(rode, reading);
      if (n) {
        l = { ...l, wkLow: n.band.low, wkHigh: n.band.high, wkLeft: n.left, wkTotalLeft: n.totalLeft, wkAvg: n.average };
        // Three ticks as a step's last five seconds begin, and a higher note as the next one starts.
        if (was && !n.held && !n.done) { if (was.step.index !== n.step.index) this.chime([880], 0.25); else if (was.left > 5 && n.left <= 5 && n.next) this.chime([660, 660, 660], 0.09, 1); }
        if (was && !was.done && n.done) this.chime([660, 880, 1100], 0.16, 0.18);
      }
    }
    if (this.carsBehind() == null) return l;
    const first = this.vehicles[0];
    return { ...l, rdCount: this.vehicles.length, rdEta: first?.eta, rdDist: first ? Math.min(...this.vehicles.map((v) => v.dist)) : undefined, rdClosing: first?.closing };
  }

  /** Turns already looked up in the map's names (by route and place along it), so each is looked up once. */
  private turnsNamed = new Set<string>();
  /** The street the next turn leads onto, from the map's data, when the route file names none (14 Dec, part 3). It is
   *  looked up while the turn is still well ahead, so the first call of the turn can say it. A name is given only
   *  where one road clearly carries the route after the turn; never guessed. */
  private nameTurn(r: Route, a: Ahead): void {
    const c = a.cue;
    if (!c || c.kind === 'note' || a.cueIn == null || a.cueIn > TURN_ROAD.lookAheadM || cueRoad(c)) return;
    const key = `${r.id}@${Math.round(c.at)}`;
    if (this.turnsNamed.has(key)) return;
    this.turnsNamed.add(key);
    void this.roads.named(pointAt(r, c.at), TURN_ROAD.radiusM).then((names) => {
      const n = names ? roadAfterTurn(r, c, names) : undefined;
      if (n) { c.mapRoad = n; this.tell(); } else if (!names) window.setTimeout(() => this.turnsNamed.delete(key), 30000);
    });
  }

  /**
   * Climbs as they are ridden: on a route, each counted climb from its foot to its top, in the route's own heights; with
   * no route, a climb noticed from the phone's height. At the top, what it took is kept for the ride and shown a while.
   */
  private stepClimbs(l: Live): Live {
    const r = this.route, a = this.ahead;
    if (l.state === 'recording' && l.dist !== this.climbTickDist) {
      this.climbTickDist = l.dist;
      const onRoute = !!(r && a && r.hasEle && this.routePhase() === 'onRoute');
      const tick = { t: l.movSecs, dist: l.dist, alt: onRoute ? heightAt(r!, a!.along) : l.alt, power: l.power };
      const done = (res: ClimbResult) => { this.climbResults.push(res); this.climbTop = { r: res, at: Date.now() }; };
      if (onRoute) {
        const c = a!.onClimb ? a!.climb : undefined, key = c ? String(Math.round(c.from)) : '';
        if (this.climbOn && this.climbOn.key !== key) { const res = result(this.climbOn.o, { n: this.climbOn.n, of: this.climbOn.of }); if (res.gain > 3) done(res); this.climbOn = undefined; }
        if (c) this.climbOn = this.climbOn ? { ...this.climbOn, o: extend(this.climbOn.o, tick) } : { key, o: begin(tick), n: r!.climbs.indexOf(c) + 1, of: r!.climbs.length };
      } else if (!r) {
        const out = stepFree(this.free, tick);
        this.free = out.state;
        if (out.done) done(out.done);
      }
    }
    const o = this.climbOn?.o ?? (!r ? this.free.climb : undefined);
    if (!o) return l;
    const nowAlt = this.climbOn && r && a ? heightAt(r, a.along) : l.alt ?? o.maxAlt, climbed = Math.max(0, nowAlt - o.startAlt), run = l.dist - o.startDist;
    return { ...l, clClimbed: climbed, clSecs: Math.max(0, l.movSecs - o.startT), clAvg: run > 50 ? (climbed / run) * 100 : undefined };
  }
  /** What the climb drawer and the Climb page show: the climb ahead or under way, or the last one's result. */
  climbNow(): { kind: 'ahead' | 'on' | 'free' | 'top' | 'none'; climb?: Climb; n?: number; of?: number } {
    const r = this.route, a = this.ahead;
    if (this.climbTop && Date.now() - this.climbTop.at < CLIMB.topSecs * 1000 && !this.climbOn) return { kind: 'top' };
    if (r && a && this.routePhase() !== 'off' && a.climb) {
      const n = r.climbs.indexOf(a.climb) + 1;
      if (a.onClimb) return { kind: 'on', climb: a.climb, n, of: r.climbs.length };
      if (a.climbIn != null && a.climbIn <= GUIDE.climbSoonM) return { kind: 'ahead', climb: a.climb, n, of: r.climbs.length };
    }
    if (!r && this.free.climb) return { kind: 'free' };
    return { kind: 'none' };
  }

  private riderConfig() {
    const { ftp, maxHr, lthr, weightKg, autoPause } = this.settings;
    return { ftp, maxHr, lthr, weightKg, autoPause };
  }

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell() { this.listeners.forEach((fn) => fn()); }

  /** With the Auto look on, sets Daylight or Antogo Night for the time of day where the rider is. */
  applyAutoLook(): void {
    if (!this.settings.autoLook) return;
    // Never change the look while a car is behind; the next check after the road is clear does it.
    if (this.moment.moment !== 'none' && this.moment.moment !== 'lost') return;
    const want = autoLookFor(new Date(), this.live.lat ?? this.weather?.lat, this.live.lon ?? this.weather?.lon);
    if (this.settings.theme !== want) this.update({ theme: want });
  }

  /** Chooses a look by hand (which turns Auto off), or turns Auto on. */
  chooseLook(look: Settings['theme'] | 'auto'): void {
    if (look === 'auto') { this.update({ autoLook: true }); this.applyAutoLook(); } else this.update({ theme: look, autoLook: false });
  }

  update(change: Partial<Settings>): void {
    this.settings = withProfiles({ ...this.settings, ...change });
    saveSettings(this.settings);
    // Which metrics lead: for the shared code, and for a workout under way.
    setFamily(metricsOf(this.settings));
    if (this.run) this.run.family = metricsOf(this.settings);
    if (change.keepAwake != null && this.rec.state !== 'idle') void native?.riding({ on: true, awake: change.keepAwake }).catch(() => undefined);
    this.rec.cfg = this.riderConfig();
    if (this.settings.numbers !== 'cycling' && (change.lthr != null || change.maxHr != null)) this.handZones();
    if (change.units != null) this.cameraFormats();
    this.tell();
  }

  /** Change to another set of pages. */
  useProfile(id: string): void { this.settings = switchProfile(this.settings, id); saveSettings(this.settings); this.tell(); }

  /** Battery saver: on only when the rider has turned it on (brief of 9 Dec, replacing 5 Dec's "comes on by itself").
   *  A low battery only offers it, once a ride (see the alert strip). It never changes the rider's look. */
  get saving(): boolean {
    return saverOn(this.settings);
  }
  /** The rider's switch for the battery saver (Settings, the pull-down, or the offer on the ride screen). */
  setSaver(on: boolean): void {
    this.update({ saver: on ? 'on' : 'off' });
    if (on && this.alerts.some((a) => a.key === 'saver')) this.clearAlert('saver');
  }
  /** Hours of battery left at the rate this ride has used it, once enough has been used to tell. */
  get hoursLeft(): number | undefined {
    const from = this.batteryFrom;
    if (!from || this.battery == null || this.charging) return undefined;
    const used = from.level - this.battery, hours = (Date.now() - from.at) / 3600000;
    return used >= 0.03 && hours > 0.15 ? this.battery / (used / hours) : undefined;
  }
  /** The screen's brightness, 0 to 1; a negative number hands it back to the iPhone. Also whether the top and bottom edges ask for a second swipe. */
  screen(o: { brightness?: number; holdEdges?: boolean }): void { void native?.screen(o).catch(() => undefined); }

  /** Begin listening: the regular look at what has arrived and, unless the welcome is still to ask for them itself, Bluetooth and the phone's position. */
  async begin(ask = true): Promise<void> {
    if (this.timer == null) {
      this.timer = window.setInterval(() => void this.poll(), POLL_MS);
      // What the folder gave last time is used at once; the folder is then read afresh.
      try { const kept = localStorage.getItem(SHARED_KEY); if (kept) this.shared = withLibraryNow(JSON.parse(kept) as Shared); } catch { /* read afresh below */ }
      this.applyShared();
      if (this.settings.folder) void this.readFolder();
      document.addEventListener('visibilitychange', () => { if (!document.hidden && this.settings.folder && Date.now() - (this.shared?.at ?? 0) > 60_000) void this.readFolder(); });
      void this.loadWorkouts();
      window.setTimeout(() => void this.refreshWeather(), 2500);
      window.setInterval(() => { if (!document.hidden) void this.refreshWeather(); }, 60000);
      this.applyAutoLook();
      window.setInterval(() => this.applyAutoLook(), AUTO_LOOK.checkEveryMs);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) window.setTimeout(() => void this.refreshWeather(), 1500); });
      // Files opened in Antogo Cockpit from another app (Files, Mail, Safari, Ride with GPS...) are taken in on opening and on coming back.
      void this.takeOpened();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.takeOpened(); });
      // The route chosen last time is still the route.
      // Every ride is a free ride unless a route is chosen for it (Todd, 4 Dec): the last route is not brought back on opening.
      if (this.settings.routeId) this.update({ routeId: undefined });
      if (!native) { this.location = 'none'; return; }
      native.addListener('btFound', (e) => { this.found = e.devices; this.tell(); });
    }
    if (!native || !ask) return;
    await this.askBluetooth();
    await this.askLocation();
  }
  /** Bluetooth's state. The first time, iOS asks the rider's permission here. Sensors chosen before are reached for. */
  async askBluetooth(): Promise<void> {
    if (!native) return;
    try {
      this.bluetooth = (await native.btState()).state;
      // Asked for whatever Bluetooth's state: a sensor chosen before is reached for as soon as Bluetooth allows.
      for (const s of this.settings.sensors) void native.btUse({ id: s.id }).catch(() => undefined);
    } catch { this.bluetooth = 'unknown'; }
    this.tell();
  }
  /** The phone's position. The first time, iOS asks the rider's permission here. */
  async askLocation(): Promise<void> {
    if (!native) return;
    try { this.location = (await native.locStart()).allowed; } catch { this.location = 'denied'; }
    this.tell();
  }

  // ── Di2 buttons and music ───────────────────────────────────────────────

  private di2s = new Map<string, Di2Decoder>();
  /** The last Di2 press heard, for the setup page to show that the buttons reach the phone. */
  di2Heard?: Di2Press & { at: number };
  /** A page turn asked for by a button: the ride screens follow it. */
  pageNudge?: { by: 1 | -1; at: number };
  private di2Press(p: Di2Press): void {
    this.di2Heard = { ...p, at: Date.now() };
    const job = (this.settings.di2Jobs ?? {})[`${p.ch}.${p.press}`] ?? DI2_DEFAULT[`${p.ch}.${p.press}`] ?? 'none';
    this.doJob(job);
    this.tell();
  }
  doJob(job: Di2Job): void {
    if (job === 'nextPage' || job === 'prevPage') this.pageNudge = { by: job === 'nextPage' ? 1 : -1, at: Date.now() };
    else if (job === 'playPause') this.music('toggle');
    else if (job === 'nextSong') this.music('next');
    else if (job === 'prevSong') this.music('prev');
    else if (job === 'lap' && this.rec.state === 'recording') this.lap();
    else if (job === 'pauseResume') { if (this.rec.state === 'recording') this.pause(); else if (this.rec.state === 'paused') this.resume(); }
    else if (job === 'cameraClip') this.cameraClip();
    else if (job === 'cameraRecording') this.cameraRecording();
    else if (job === 'cameraPhoto') this.cameraPhoto();
    else if (job === 'dismissAlert') { const a = this.alerts[0]; if (a) this.clearAlert(a.key); }
    else if (job === 'nextLightSet') {
      const sets = this.settings.lightSets; if (!sets.length) return;
      const i = sets.findIndex((x) => x.id === this.settings.lightSet);
      this.useLightSet(sets[(i + 1) % sets.length].id);
    } else if (job === 'louder' || job === 'softer') {
      if (!native) return;
      void native.musicState().then((m) => { const v = Math.max(0, Math.min(1, (m?.volume ?? 0.5) + (job === 'louder' ? DI2_VOLUME_STEP : -DI2_VOLUME_STEP))); return native!.musicVolume({ v }); }).catch(() => undefined);
    }
  }
  /** Steer the Music app: play, pause, toggle, next, prev. */
  music(what: 'play' | 'pause' | 'toggle' | 'next' | 'prev'): void { if (native) void native.musicDo({ do: what }).catch(() => undefined); }

  // ── Weather ─────────────────────────────────────────────────────────────

  /** The last weather had, kept between openings; and why the last asking failed, if it did. */
  weather: Weather | undefined = loadWeather();
  weatherFault?: string;
  private wxAsking = false;
  /**
   * Ask Apple's weather service for the weather where the rider is, if the last answer is older than WX.everyMin or the
   * rider has moved WX.movedKm. Called on opening, on coming back to the app, and once a minute (which asks only when due).
   */
  /** The alert strip, moved on: lost sensors, low sensor batteries, weak GPS, and rain coming (said once). */
  private stepAlerts(now: number): void {
    const l = this.live, riding = l.state !== 'idle';
    let rain: { line: string; sub: string } | undefined;
    const a = this.wxAhead;
    if (riding && a && rainAlertDue(a, this.rainSaidAt, now)) {
      this.rainSaidAt = now;
      if (this.settings.rainAlert !== false) {
        rain = { line: a.line, sub: a.sub };
        this.chime([587, 494], 0.18, 0.2, true);
        this.sound.say(`${a.line}. ${a.sub.split('·').pop()?.trim() ?? ''}`);
      }
    }
    // A practice ride's pretend strap drops out for half a minute every two minutes, so the alert strip can be seen.
    // A lost radar has its own notice, at once (radarLost), so it is not told again here.
    const sensors = this.settings.sensors.filter((s) => !(this.moment.moment === 'lost' && s.id === this.radarId)).map((s) => { const d = this.sensors().find((x) => x.id === s.id); return { id: s.id, title: d?.title ?? s.label ?? s.name ?? 'Sensor', connected: !!d?.connected, battery: d?.battery }; });
    const r = stepAlerts(this.alertState, { now, riding, rideSecs: l.elapsed, sensors: this.practice ? [{ id: 'practice', title: PRACTICE_NAMES['practice-hr'], connected: !((now / 1000) % 120 >= 60 && (now / 1000) % 120 < 95) }] : sensors, gpsAcc: this.practice ? 5 : l.gpsAcc, rain, phone: { battery: this.battery, charging: this.charging, saverOn: this.saving }, stripHidden: this.alertStripHidden(now) });
    this.alertState = r.state; this.alerts = r.alerts;
    if (!riding) this.rainSaidAt = undefined;
  }
  /** Whether the ride screen's alert strip cannot be seen now: Paused, Lap, a change of source or a car behind has its
   *  place, or the off-route band does. The ride screen and the battery saver's offer go by this one answer. */
  alertStripHidden(now = Date.now()): boolean {
    const carBehind = isCarMoment(this.moment.moment);
    const lap = !!this.lapMarked && now - this.lapMarked.at <= THRESHOLDS.lapStripMs;
    const src = !!this.sourceNote && now - this.sourceNote.at <= THRESHOLDS.sourceNoteMs;
    return this.live.state === 'paused' || lap || src || carBehind || this.routePhase() === 'off';
  }
  /** Whether a device is in use on this ride: connected for ALERT.inUseSec in a row while the ride was on. */
  seenThisRide(id: string): boolean { return !!this.alertState.seen?.[id]; }

  // ── devices coming and going around a ride (brief of 14 Dec, 6.3 to 6.6) ──

  /** The known device to ask about now ("Found: … Connect?"), while a ride is on. */
  foundAsk?: string;
  private foundState: FoundState = startFound();
  /** When this ride began (for the devices of the last ride with this profile to connect by themselves), and the
   *  known devices no longer reached for by themselves on this ride. */
  private rideFrom = 0;
  private held = new Set<string>();
  private rideLinked = new Set<string>();
  /** Screens showing "Nearby, used before" (Sensors and Lights), and the Add a device search, if open. */
  private looks = 0;
  private adding?: { all: boolean };
  /** Known devices in reach now and not connected: "Nearby, used before". */
  nearbyUsed(): FoundSensor[] {
    const known = new Map(this.settings.sensors.map((k) => [k.id, k]));
    return this.found.filter((f) => known.has(f.id) && !this.linked.has(f.id)).map((f) => ({ ...f, kinds: f.kinds.length ? f.kinds : known.get(f.id)?.kinds ?? [] }));
  }
  /** A screen that lists "Nearby, used before" is open (true) or closed (false): Cockpit looks for devices while one is. */
  lookNearby(on: boolean): void { this.looks = Math.max(0, this.looks + (on ? 1 : -1)); void this.applyScan(); }
  /** The search under way: Add a device's own while it is open; otherwise a wide look for known devices while a
   *  "Nearby" list is open or a real ride is on; otherwise none. */
  private scanning?: string;
  private async applyScan(): Promise<void> {
    if (!native) return;
    const ride = this.rec.state !== 'idle' && !this.practice;
    const want = this.adding ? `add:${this.adding.all}` : this.looks > 0 || ride ? 'known' : 'none';
    if (want === this.scanning) return;
    this.scanning = want;
    try {
      if (want === 'none') { await native.btStopScan(); return; }
      this.bluetooth = (await native.btState()).state;
      if (this.bluetooth === 'on') await native.btScan({ all: want === 'add:false' ? false : true });
    } catch { /* the screen shows Bluetooth's state */ }
  }
  /** The rider's answer to "Found: … Connect?". */
  answerFound(connect: boolean): void {
    const id = this.foundAsk;
    this.foundState = answerFound(this.foundState);
    this.foundAsk = undefined;
    if (connect && id) { const k = this.settings.sensors.find((x) => x.id === id); if (k) void this.useSensor({ id, name: k.name, kinds: k.kinds ?? [] }); }
    this.tell();
  }
  /** Each look: at a ride's start the devices used last time with this profile connect by themselves for a while;
   *  every other known device stops being reached for, so that one switched on later is asked about, not connected. */
  private stepFound(now: number): void {
    const riding = this.rec.state !== 'idle' && !this.practice;
    if (!riding) { this.foundState = startFound(); this.foundAsk = undefined; return; }
    const last = new Set(this.settings.profileDevices?.[this.settings.profileId] ?? []);
    const inWindow = now - this.rideFrom < FOUND.startWindowS * 1000;
    for (const id of this.linked) this.rideLinked.add(id);
    for (const k of this.settings.sensors) {
      // A device connected at any time on this ride keeps being reached for: if it drops, it reconnects by itself.
      if (this.held.has(k.id) || this.rideLinked.has(k.id)) continue;
      if (inWindow && last.has(k.id)) continue;
      this.held.add(k.id);
      void native?.btDrop({ id: k.id }).catch(() => undefined);
    }
    const nearby = this.nearbyUsed().map((f) => f.id).filter((id) => this.held.has(id));
    const carBehind = isCarMoment(this.moment.moment);
    const turnCalled = !!this.route && this.ahead?.cueIn != null && this.ahead.cueIn <= GUIDE.turnSoonM;
    const r = stepFound(this.foundState, { now, riding, nearby, hidden: carBehind || turnCalled || this.alertStripHidden(now) });
    this.foundState = r.state; this.foundAsk = r.show;
  }
  clearAlert(key: string): void { this.alertState = dismissAlert(this.alertState, key); this.alerts = this.alerts.filter((x) => x.key !== key); this.tell(); }

  /** On a route, the forecast at the points the rider should reach in a quarter and a little over half an hour. */
  private async refreshSpots(): Promise<void> {
    const r = this.route, a = this.ahead, l = this.live;
    const pretend = (globalThis as { antogoPretendWeather?: Weather }).antogoPretendWeather;
    if (!r || !a || l.state === 'idle' || (!native && !pretend)) { this.wxSpots = []; return; }
    const pace = l.movSecs >= 300 && l.dist >= 1000 ? l.dist / l.movSecs : l.spd != null && l.spd >= 2 ? l.spd : undefined;
    if (!pace) return;
    const spots: Spot[] = [];
    for (const m of WXR.aheadAtMin) {
      const along = Math.min(r.length, a.along + pace * m * 60);
      if (along - a.along < 500) break;
      let i = r.dist.findIndex((d) => d >= along);
      if (i < 0) i = r.dist.length - 1;
      try {
        const w = pretend ?? ((await native!.weather({ ...weatherPlace(r.lat[i], r.lon[i]), brief: true })) as Weather);
        spots.push({ inMin: Math.round((along - a.along) / pace / 60), distM: along - a.along, w });
      } catch { break; }
      if (along >= r.length) break;
    }
    this.wxSpots = spots;
  }

  async refreshWeather(force = false): Promise<void> {
    const lat = this.live.lat ?? this.weather?.lat, lon = this.live.lon ?? this.weather?.lon;
    if (lat == null || lon == null || this.wxAsking || (!force && !wantsFresh(this.weather, lat, lon, Date.now(), this.live.state !== 'idle'))) return;
    const pretend = (globalThis as { antogoPretendWeather?: Weather }).antogoPretendWeather;
    if (!native && !pretend) return;
    this.wxAsking = true;
    try {
      const w = pretend ? { ...pretend, at: Date.now() } : ((await native!.weather(weatherPlace(lat, lon))) as Weather);
      this.weather = w; this.weatherFault = undefined;
      void this.refreshSpots();
      try { localStorage.setItem(WEATHER_KEY, JSON.stringify(w)); } catch { /* full: kept in memory */ }
    } catch (e) { this.weatherFault = (e as Error).message || 'The weather could not be had.'; }
    finally { this.wxAsking = false; this.tell(); }
  }

  private async poll(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      // Diagnostics: a gap between ticks while a ride runs means the screens were paused (a practice ride counts).
      this.diag = stepDiag(this.diag, this.lastTick, now, this.rec.state !== 'idle');
      this.lastTick = now;
      if (this.practice) {
        const paused = this.rec.state === 'paused';
        const s = (this.sim ??= new PracticeRide(this.settings.ftp || EXAMPLE.ftp, this.simFrom?.[0], this.simFrom?.[1], this.route)).step(now, paused);
        // The pretend devices go through the same one-source rule: a power meter, a heart strap, and a watch that also
        // sends heart rate, standing by (antogoHub.practiceQuiet silences one, to try falling back).
        const q = this.practiceQuiet, pr = s.reading;
        const r: Reading = {
          ...(q !== 'practice-power' ? this.fromSources('practice-power', s.t, { power: pr.power, cad: pr.cad, balance: pr.balance }) : {}),
          ...(q !== 'practice-hr' && pr.hr != null ? this.fromSources('practice-hr', s.t, { hr: pr.hr }) : {}),
          ...(q !== 'practice-watch' && pr.hr != null ? this.fromSources('practice-watch', s.t, { hr: pr.hr + 2 }) : {}),
        };
        // Each pretend device's own reading, for its card (the one in use or not).
        this.practiceHr = pr.hr == null ? {} : { 'practice-hr': q !== 'practice-hr' ? pr.hr : undefined, 'practice-watch': q !== 'practice-watch' ? pr.hr + 2 : undefined };
        if (Object.keys(r).length) this.rec.reading(s.t, r);
        this.rec.fix(s.t, s.fix);
        this.rec.baro(s.t, s.baro);
        // A pretend vehicle comes up from behind every forty seconds or so; none while the simulated rider is stopped.
        const cycle = (now / 1000) % 40;
        if (q !== 'practice-radar') this.radarReport('practice-radar', now, !paused && cycle < 13 ? [{ id: 1, dist: Math.round(140 - cycle * 11), closing: 11, eta: (140 - cycle * 11) / 11 }, ...(cycle > 4 && cycle < 11 ? [{ id: 2, dist: Math.round(160 - cycle * 9), closing: 9, eta: (160 - cycle * 9) / 9, size: 'large' as const, side: -1.5 }] : [])] : []);
      } else if (native) {
        const { events } = await native.drain();
        for (const e of events) this.take(e);
        if (events.length && now - this.remembered > 2000) { this.remembered = now; this.remember(); }
      }
      this.rec.advanceTo(Date.now());
      if (this.moment.moment !== 'none' || this.vehicles.length) this.stepMoment(now);
      this.live = this.reading();
      // A paused ride starts again by itself when the rider rides off, so a pause by mistake costs nothing.
      if (this.rec.state === 'paused') {
        const v = this.live.spd ?? 0;
        if (v < THRESHOLDS.resumeRidingOffMps) this.ridingOffSince = undefined;
        else if (this.ridingOffSince == null) this.ridingOffSince = now;
        else if (now - this.ridingOffSince >= THRESHOLDS.resumeRidingOffS * 1000) { this.ridingOffSince = undefined; this.resume(); }
      } else this.ridingOffSince = undefined;
      // Each second's readings carry the instrument scales up, and keep them there for the ride.
      if (this.rec.state === 'recording') { const l = this.live; noteRide('pw', l.p3); noteRide('hr', l.hr); noteRide('spd', l.spd); noteRide('cad', l.cad); }
      this.stepAlerts(now);
      this.stepFound(now);
      this.followTrack(now);
      void this.watch.tick(now, () => this.watchInput(now));
      this.watchMap();
      if (now - this.cardsAt > 3000) { this.cardsAt = now; this.watchCards(now); }
      if (this.rec.state !== 'idle' && !this.practice && now - this.lastSave > 30000) {
        this.lastSave = now;
        void saveLive(toRecord(this.rec)).catch(() => undefined);
      }
      if (native && now - this.lastDevice > 60000) {
        this.lastDevice = now;
        void native.device().then((d) => { this.battery = d.battery >= 0 ? d.battery : undefined; this.charging = d.charging; if (this.rec.state !== 'idle' && !this.batteryFrom && this.battery != null) this.batteryFrom = { level: this.battery, at: Date.now() }; }).catch(() => undefined);
      }
    } finally { this.busy = false; }
    this.tell();
  }

  private take(e: NativeEvent): void {
    // A button pressed on the watch, kept in the ride's queue with its time while the screens slept (RideWatch.swift).
    if (e.k === 'watch') { this.watch.take({ t: e.t, k: 'cmd', c: e.c, id: e.id }); return; }
    if ((e.k === 'ble' || e.k === 'gatt' || e.k === 'kinds' || e.k === 'link') && this.logging === e.id) this.logLine(e);
    if (e.k === 'kinds') { this.offers.set(e.id, e.kinds); return; }
    if (e.k === 'gatt') return;
    if (e.k === 'fault') {
      if (this.logging === e.id) this.log.push(`${new Date(e.t).toISOString().slice(11, 23)} refused ${e.op} ${e.c ?? ''} ${e.domain} ${e.code}`);
      this.units.get(e.id)?.fault(e.c, e.op, e.code, e.domain);
      return;
    }
    if (e.k === 'ready') { this.places.set(e.id, e.c); this.greet(e.id, e.c); return; }
    if (e.k === 'ble') {
      const bytes = fromBase64(e.d);
      // A Garmin unit's session sees everything the unit says first (its channel, control point, camera, radar).
      const unit = this.units.get(e.id);
      if (unit?.owns(e.c)) unit.take(e.c, bytes);
      // A light with one control place (brief of 17 Dec): its own session takes all it says.
      const sl = this.slights.get(e.id);
      if (sl?.owns(e.c)) { this.linked.add(e.id); sl.take(e.c, bytes); return; }
      if (e.c === RADAR_STREAM || e.c === RADAR_FULL) {
        this.linked.add(e.id);
        // One radar at a time: a second is heard only if the first is lost (board 267).
        if (!this.takeFrom(e.id, 'radar', e.t)) return;
        if (e.c === RADAR_FULL) {
          const r = this.fulls.get(e.id) ?? new RadarFull();
          this.fulls.set(e.id, r);
          const v = r.packet(bytes, e.t);
          if (r.reportedAt === e.t) this.radarReport(e.id, e.t, v);
          if (r.taken > 0 || r.own != null) this.radarDetail.set(e.id, 'full');
        } else {
          const r = this.radars.get(e.id) ?? new RadarDecoder();
          this.radars.set(e.id, r);
          const v = r.packet(bytes, e.t);
          if (r.reportedAt === e.t) this.radarReport(e.id, e.t, v);
        }
        return;
      }
      if (e.c === DI2_BUTTONS) {
        this.linked.add(e.id);
        if (this.rec.state !== 'idle') this.usedOther.set(e.id, 'Di2 buttons');
        const d = this.di2s.get(e.id) ?? new Di2Decoder();
        this.di2s.set(e.id, d);
        for (const p of d.packet(bytes)) this.di2Press(p);
        return;
      }
      if (e.c === BATTERY) { if (bytes.length) this.batteries.set(e.id, bytes[0]); this.linked.add(e.id); return; }
      if (e.c === LIGHT_MODE || isLightList(e.c)) {
        const was = this.lights.get(e.id) ?? { kind: 'trek' as const, modes: [] };
        const listed = isLightList(e.c) ? lightMode(bytes) : undefined;
        this.lights.set(e.id, e.c === LIGHT_MODE ? { ...was, mode: bytes[0] } : listed && !was.modes.some((m) => m.mode === listed.mode) ? { ...was, modes: sortModes([...was.modes, listed]) } : was);
        this.linked.add(e.id);
        return;
      }
      if (e.c === RADAR_SETTING) { this.trial.set(e.id, Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join(' ')); return; }
      // Anything else a Garmin or Trek device says is part of an exchange, not a sensor's reading.
      if (e.c.startsWith('6a4e') || e.c.startsWith('7126') || e.c.startsWith('abd231') || (e.s ?? '') === '180a') return;
    }
    if (e.k === 'ble') {
      const d = this.decoders.get(e.id) ?? new SensorDecoder();
      this.decoders.set(e.id, d);
      this.linked.add(e.id);
      const r = this.fromSources(e.id, e.t, d.decode(e.c, fromBase64(e.d), e.t, this.settings.wheelMm / 1000));
      if (Object.keys(r).length) this.rec.reading(e.t, r);
    } else if (e.k === 'link') {
      if (e.on) { this.linked.add(e.id); this.linkedAt.set(e.id, e.t ?? Date.now()); }
      else {
        // A radar that connects and drops, again and again, has lost its pairing (Todd's RearVue 820 after a firmware
        // update, 5 Dec). After THRESHOLDS.radarDropsBeforePairing quick drops in a row, stop retrying and say so.
        const was = this.linkedAt.get(e.id), quick = was != null && Date.now() - was < 60000;
        const radar = (this.offers.get(e.id) ?? []).includes('radar') || (this.settings.sensors.find((k) => k.id === e.id)?.kinds ?? []).includes('radar');
        if (radar) {
          const n = quick ? (this.quickDrops.get(e.id) ?? 0) + 1 : 0;
          this.quickDrops.set(e.id, n);
          if (n >= THRESHOLDS.radarDropsBeforePairing) { this.needsPairing.add(e.id); void native?.btDrop({ id: e.id }).catch(() => undefined); }
        }
        // Gone: nothing it was showing stays on the screen, and an exchange in progress with it is given up.
        const wasRadar = this.radarId ? this.radarId === e.id : radar;
        this.src.lost(e.id);
        this.linked.delete(e.id); this.decoders.delete(e.id);
        this.radars.delete(e.id); this.fulls.delete(e.id);
        // A radar gone is never "clear": Cockpit no longer knows what is behind, and says so at once. One that was not yet in
        // use on this ride, with nothing showing, goes quietly.
        if (wasRadar) { if (this.vehicles.length || this.moment.moment !== 'none' || (this.rec.state !== 'idle' && this.seenThisRide(e.id))) this.loseRadar(e.id); else this.radarAt = undefined; }
        this.radarDetail.delete(e.id);
        this.units.get(e.id)?.stop(); this.units.delete(e.id); this.lightTrouble.delete(e.id); this.cameras.delete(e.id);
        this.slights.get(e.id)?.stop(); this.slights.delete(e.id); this.trials.get(e.id)?.stop(); this.trials.delete(e.id);
      }
      if (e.on && e.name) this.rename(e.id, e.name);
    } else if (e.k === 'name') {
      this.rename(e.id, e.name);
      this.tell();
    } else if (e.k === 'loc') {
      this.rec.fix(e.t, e);
    } else if (e.k === 'baro') {
      this.rec.baro(e.t, e.rel);
    }
  }

  // ── radar, lights, and the device log ───────────────────────────────────

  /** The radar's own report of what is behind: vehicles, or none. The only way to "Clear behind". A report kept while the
   *  app slept is taken in, but an old one moves nothing on the screen and sounds no tone. */
  private radarReport(id: string, at: number, v: Vehicle[]): void {
    const now = Date.now();
    this.radarId = id; this.radarAt = at;
    this.vehicles = v;
    if (now - at <= RADAR.silentMs) { this.radarLostSeen = false; this.stepMoment(now); }
    // What was on the screen before the app slept is not known to be true now, whatever an old report said next.
    else if (this.moment.moment !== 'none') this.loseRadar(id);
    this.cameraRadar();
  }
  /** The radar has gone, or fallen silent with a car in view: no car, no "clear" and no tone; its notice shows at once. */
  private loseRadar(id = this.radarId): void {
    if (this.moment.moment !== 'lost') { this.moment = lostMoments(Date.now()); this.radarLostSeen = false; }
    this.radarId = id; this.radarAt = undefined; this.vehicles = [];
    this.cameraRadar();
  }
  /** Which of the four moments it is: worked out with each picture from the radar, and on each look as time passes. */
  private stepMoment(now: number): void {
    // Cars last reported, and nothing since: what is behind is no longer known.
    if (this.vehicles.length && (this.radarAt == null || now - this.radarAt > RADAR.silentMs)) { this.loseRadar(); return; }
    // Lost until the radar itself reports again.
    if (this.moment.moment === 'lost' && this.radarAt == null) return;
    const r = stepMoments(this.moment, this.vehicles, now);
    this.moment = r.state;
    if (r.entered && r.entered !== 'none') this.sayMoment(r.entered);
  }
  /** Plain notes for the workout: each a pitch, one after another. Silent when the phone will not allow sound. */
  private chime(notes: number[], len: number, gap = 0.2, route = false): void {
    if (!route && this.settings.workoutSound === false) return;
    this.sound.chime(notes, len, gap);
  }
  /** Every voice and tone goes through here (src/sound.ts): the app's own side plays them, the phone locked or not. */
  readonly sound = new Sound(native as SoundPort | undefined, () => !!this.settings.soundOff);
  /** Two rising notes when a vehicle first appears behind; one low note when the road is clear again. */
  /** Guidance along the route: where it stands, and where it points (the start, or back to the route). */
  guide: GuideState = startGuide();
  guidePhase?: Phase;
  pointer?: Pointer;
  /** Where the rider stands with the route: on the way to its start, on it, or off it. */
  routePhase(): Phase { return this.rec.state === 'idle' ? this.guidePhase ?? 'toStart' : this.guide.phase; }
  /** Each piece of guidance: a tone, and the words if the rider has the voice on. */
  private sayGuide(s: Say): void {
    const st = this.settings;
    if (s.kind === 'climb' && st.climbAlert === false) return;
    if (st.routeTones !== false) {
      const tones: Record<Say['kind'], number[]> = { start: [660], atStart: [660, 880], joined: [660, 880], turnSoon: [740], turnNow: [880, 880], off: [440, 330], back: [523, 784], climb: [523, 659] };
      this.chime(tones[s.kind], 0.16, 0.18, true);
    }
    if (st.routeVoice !== false) this.sound.say(s.words);
  }
  /** The tone and words for each moment: a soft tone when a vehicle is spotted, a firmer one (sharper for a fast one) as it closes, a rising one when the road is clear. */
  private sayMoment(m: Moment): void {
    const s = this.settings, first = this.vehicles.find((v) => !this.moment.nowed?.[v.id]);
    if (s.radarSound) {
      const fast = (first?.closing ?? 0) >= RADAR.fastClosingMs;
      const tones = m === 'spotted' ? RADAR_TONES.spotted : m === 'closing' ? (fast ? RADAR_TONES.closingFast : RADAR_TONES.closing) : m === 'passing' ? RADAR_TONES.now : m === 'clear' ? RADAR_TONES.clear : [];
      const notes: Note[] = tones.map(([hz, at, len, loud]) => ({ hz, at, len, loud }));
      if (notes.length) this.sound.notes(notes);
    }
    if (s.radarVoice && m === 'closing' && first) {
      const n = this.vehicles.length, secs = countdown(first.eta);
      this.sound.say(`${n > 1 ? `${n} cars` : 'Car'} behind${secs ? `, ${secs} ${secs === 1 ? 'second' : 'seconds'}` : ''}`);
    }
  }
  // ── Antogo, through the Antogo folder ────────────────────────────

  /** The rider's profile as Cycling holds it, or one made from the numbers set here. A number not known is 0, never the stand-in a record keeps for older versions. */
  profile(): Profile {
    const s = this.settings, p = this.settings.numbers === 'cycling' ? this.shared?.profile : undefined;
    return p ? onlyKnown(p) : ({ name: '', ftp: s.ftp, lthr: s.lthr, maxHr: s.maxHr, restingHr: 0, weightKg: s.weightKg, units: s.units } as Profile);
  }
  /** Put Cycling's numbers and zone tables to use, when the rider has chosen them; otherwise Ride's own stand. */
  private applyShared(): void {
    const p = this.shared?.profile;
    if (this.settings.numbers !== 'cycling' || !p) { this.handZones(); return; }
    // A number Antogo does not know is not known here either, whatever was set on this phone (24 Dec).
    const n = numbersFrom(p), s = this.settings;
    const next = { ftp: n.ftp ?? 0, maxHr: n.maxHr ?? 0, lthr: n.lthr ?? 0, weightKg: n.weightKg ?? 0, units: n.units ?? s.units, age: n.age ?? s.age };
    setOwnZones({ power: n.powerTops && next.ftp > 0 ? n.powerTops.map((w) => w / next.ftp) : undefined, hr: n.hrTops && next.lthr > 0 ? n.hrTops.map((b) => b / next.lthr) : undefined });
    if (next.ftp !== s.ftp || next.maxHr !== s.maxHr || next.lthr !== s.lthr || next.weightKg !== s.weightKg || next.units !== s.units || next.age !== s.age) this.update(next);
  }
  /** With numbers set here: the seven heart-rate zones from the rider's threshold heart rate, by Cycling's own ladder. */
  private handZones(): void { setOwnZones({}); }

  /** Choose the Antogo folder in Apple's Files window, read it, and leave the folder check's file there. */
  async chooseFolder(): Promise<void> {
    if (!native) { this.folderSaid = { ok: false, text: 'You can choose your Antogo folder only in the iPhone app.' }; this.tell(); return; }
    try {
      const r = await native.folderChoose();
      if (!r.chosen) return;
      this.folderNew = true;
      // A folder chosen afresh gets this phone's own file written afresh.
      try { localStorage.removeItem(OWN_FILE_KEY); } catch { /* nothing kept */ }
      this.update({ folder: r.label ?? 'Your Antogo folder', deviceId: this.settings.deviceId ?? newDeviceId() });
      if (await this.readFolder()) {
        const store = phoneFolder();
        if (store && this.settings.deviceId) void leaveCheck(store, this.settings.deviceId);
        if (this.settings.numbers !== 'cycling') this.useNumbers('cycling');
      }
    } catch (e) { this.folderSaid = { ok: false, text: (e as Error).message || 'Cockpit could not open the folder you chose. Choose your Antogo folder again.' }; this.tell(); }
  }
  /** A folder has just been chosen and not yet read: it may be another rider's, so nothing is kept from the one before. */
  private folderNew = false;
  /** Read the folder afresh. True when it was read; what happened is said in `folderSaid`, never silently. */
  async readFolder(): Promise<boolean> {
    const store = phoneFolder();
    if (!store || this.folderBusy) return false;
    this.folderBusy = true; this.tell();
    const afresh = this.folderNew;
    try {
      const s = this.settings;
      const shared = await readShared(store, undefined, s.deviceId, s.sentMine ?? [], s.ridesRemovedMine ?? [], (w) => (w.bases.includes('power') && (s.ftp > 0 || !w.bases.includes('hr')) ? 'power' : 'hr'), afresh ? undefined : this.shared?.profile);
      this.shared = shared;
      if (afresh) this.folderNew = false;
      // Deletions first, so that a ride deleted elsewhere is never put in the folder; then this phone's own file; then its rides.
      void this.followRemovals().then(() => this.writeOwnFile()).then(() => this.sendRides()).then(() => this.takeFolderRoutes()).then(() => this.backupSetup()).then(() => this.trimOld());
      try { localStorage.setItem(SHARED_KEY, JSON.stringify(shared)); } catch { /* kept for this opening only */ }
      this.applyShared();
      this.folderSaid = shared.arriving.length ? { ok: false, text: `Some of the files in your Antogo folder have not arrived on this phone yet (${shared.arriving.join(', ')}). They usually arrive in less than a minute. Tap “Read again” after that.` }
        : shared.devices.length ? { ok: true, text: `Your Antogo folder was read, with the files from ${shared.devices.join(', ')}.` } : { ok: false, text: 'Your Antogo folder does not hold a file from any of your devices yet. Open the Antogo app and let it sync, and then tap “Read again” here.' };
      return true;
    } catch (e) {
      const kind = e instanceof FolderFault ? e.kind : 'unreachable';
      this.folderSaid = { ok: false, text: kind === 'permission' ? 'This phone is no longer allowed to open your Antogo folder. Choose your Antogo folder again.' : (e as Error).message || 'Your Antogo folder could not be reached.' };
      return false;
    } finally { this.folderBusy = false; this.tell(); }
  }
  /** This phone's own file in the folder: its name and the entries it made. Written only when that has changed; a failure is tried again next time. */
  private async writeOwnFile(): Promise<void> {
    const store = phoneFolder(), s = this.settings;
    if (!store || !s.folder || !s.deviceId) return;
    let last: string | undefined;
    try { last = localStorage.getItem(OWN_FILE_KEY) ?? undefined; } catch { /* written afresh */ }
    try { const body = await writeOwn(store, s.deviceId, this.deviceName(), this.own(), last); if (body) localStorage.setItem(OWN_FILE_KEY, body); } catch { /* the folder could not be reached: the next read tries again */ }
  }
  private own(): OwnEntries { return { sent: this.settings.sentMine ?? [], ridesRemoved: this.settings.ridesRemovedMine ?? [] }; }

  // ── Cockpit's own setup, backed up into the folder; and old ride detail trimmed ──

  /** Setups other phones have saved in the folder, newest first, for a new phone to restore. */
  otherSetups: SetupFile[] = [];
  setupSavedAt?: string;
  /** Write this phone's setup into the folder when it has changed; and look for other phones' setups. */
  private async backupSetup(): Promise<void> {
    const store = phoneFolder(), s = this.settings;
    if (!store || !s.folder || !s.deviceId) return;
    try {
      const body = setupBody(s.deviceId, this.deviceName(), s);
      if (localStorage.getItem(SETUP_KEY) !== body) {
        const savedAt = new Date().toISOString();
        await store.write(setupPath(s.deviceId), JSON.stringify({ ...JSON.parse(body), savedAt }, null, 1));
        localStorage.setItem(SETUP_KEY, body); localStorage.setItem(SETUP_AT_KEY, savedAt);
      }
      this.setupSavedAt = localStorage.getItem(SETUP_AT_KEY) ?? undefined;
      const others: SetupFile[] = [];
      for (const e of await store.list(SETUP_DIR)) {
        if (e.dir || !/^setup-.+\.json$/.test(e.name) || e.name === `setup-${s.deviceId}.json`) continue;
        const f = readSetup(await store.read(`${SETUP_DIR}/${e.name}`).catch(() => null));
        if (f) others.push(f);
      }
      this.otherSetups = others.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
      this.tell();
    } catch { /* the folder could not be reached: the next read tries again */ }
  }
  /** Take another phone's setup onto this one: its pages, profiles and choices. The rider's numbers and pairings stay. */
  restoreSetup(f: SetupFile): void { this.update(withSetup(f)); void this.backupSetup(); }

  /**
   * Trim old rides (Todd's decision of 2 Dec): a summary of every ride is kept for good; its second-by-second detail is
   * kept for `detailMonths` (12 unless the rider chose 3 or always), and never cleared from a ride that is not safely
   * in the Antogo folder, or at all when there is no folder. Trimming deletes nothing in the folder.
   */
  private async trimOld(): Promise<void> {
    const s = this.settings, months = s.detailMonths ?? 12;
    if (!s.folder || months === 0) return;
    const before = new Date(); before.setMonth(before.getMonth() - months);
    try {
      for (const r of await listRides()) {
        if (r.start >= before.getTime() || !r.folder || r.trimmed || !r.samples.t.length) continue;
        // Its Effective figures are worked out while its seconds are still here.
        await saveRide(trimmed(withEffective(r)));
      }
    } catch { /* tried again at the next read */ }
  }

  // ── Files: workouts, routes and rides brought in ───────────────────────

  async loadWorkouts(): Promise<void> { this.fileWorkouts = await listWorkouts().catch(() => []); this.tell(); }
  async deleteFileWorkout(id: string): Promise<void> {
    if (this.workout?.workout.id === id) this.useWorkout(undefined);
    await deleteWorkout(id).catch(() => undefined);
    await this.loadWorkouts();
  }
  /**
   * Bring in one file, whatever it is: a route (.gpx, .tcx, or a FIT course), a workout (.zwo, .erg, .mrc, or a FIT workout) or a ride
   * (a FIT activity). What came of it is put in `brought` for the screens; never throws.
   */
  async bring(name: string, bytes: Uint8Array): Promise<Brought> {
    let out: Brought;
    try {
      // What a file is comes from what is in it, not its name (7 Dec): a file saved from Mail or Files can lose its
      // ending, and iOS will not always offer a .gpx to the picker. The name's ending is only the fallback.
      const ext = extOf(name);
      const fit = isFit(bytes);
      const head = fit ? '' : new TextDecoder().decode(bytes.subarray(0, 4096));
      let kind: Brought['kind'] =
        fit ? 'unknown'
        : /<gpx\b|<TrainingCenterDatabase\b/i.test(head) ? 'route'
        : /<workout_file\b|\[COURSE HEADER\]|\[COURSE DATA\]/i.test(head) ? 'workout'
        : ext === 'gpx' || ext === 'tcx' ? 'route' : ext === 'zwo' || ext === 'erg' || ext === 'mrc' ? 'workout' : 'unknown';
      let msgs: ReturnType<typeof readFit> | undefined;
      // A FIT file says what it is: a workout (5), a route, which Garmin calls a course (6), or else a ride.
      if (fit || ext === 'fit') { msgs = readFit(bytes); const id = msgs.find((m) => m.global === 0); const t = id ? fitNum(id, 0) : undefined; kind = t === 5 ? 'workout' : t === 6 ? 'route' : 'ride'; }
      if (kind === 'route') {
        const r = { ...(msgs ? readFitRoute(bytes, name, msgs) : readRoute(new TextDecoder().decode(bytes), name)), from: 'file' as const };
        await saveRoute(r);
        out = { kind, id: r.id, name: r.name, at: Date.now() };
      } else if (kind === 'workout') {
        const f = readWorkoutFile(name, bytes, this.profile());
        await saveWorkout({ id: f.workout.id, added: Date.now(), fileName: name, workout: f.workout, basis: this.settings.ftp > 0 ? f.basis : 'hr', notes: f.notes });
        await this.loadWorkouts();
        out = { kind, id: f.workout.id, name: f.workout.name, notes: f.notes, at: Date.now() };
      } else if (kind === 'ride') {
        const r = readRideFile(bytes, this.riderConfig());
        if (await getRide(r.id)) out = { kind, id: r.id, name: dateWords(r.start), fault: 'That ride is already here.', at: Date.now() };
        else { await saveRide(r); out = { kind, id: r.id, name: dateWords(r.start), at: Date.now() }; }
      } else out = { kind, name, fault: 'That file is not a route, workout or ride. Antogo Cockpit takes routes (GPX, TCX, FIT), workouts (ZWO, ERG, MRC, FIT) and rides (FIT).', at: Date.now() };
    } catch (e) { out = { kind: 'unknown', name, fault: (e as Error).message || 'That file could not be read.', at: Date.now() }; }
    this.brought = out;
    this.tell();
    return out;
  }
  /** Files handed to Antogo Cockpit by another app ("Open in Antogo Cockpit"), waiting on the iPhone's side. */
  private async takeOpened(): Promise<void> {
    if (!native) return;
    try {
      const { files } = await native.openedFiles();
      for (const f of files) { const b = await this.bring(f.name, fromBase64(f.data)); this.brought = { ...b, opened: true }; this.tell(); }
    } catch { /* an older build of the iPhone side, or nothing waiting */ }
  }
  /**
   * Route files the rider has put in the routes place of the Antogo folder ("routes", beside "rides"): each is taken
   * onto this phone once. Cockpit only reads there; it never writes or deletes in it.
   */
  private async takeFolderRoutes(): Promise<void> {
    const store = phoneFolder();
    if (!store || !this.settings.folder) return;
    try {
      const taken = new Set(this.settings.routesTaken ?? []);
      let added = 0;
      for (const e of await store.list('routes')) {
        const key = `${e.name}|${e.size ?? ''}`;
        if (e.dir || !/\.(gpx|tcx)$/i.test(e.name) || taken.has(key)) continue;
        try {
          const text = await store.read(`routes/${e.name}`);
          if (text == null) continue;
          await saveRoute({ ...readRoute(text, e.name), from: 'folder', folderName: e.name });
          added++;
        } catch (err) { if (err instanceof FolderFault && err.kind === 'arriving') continue; /* a file that is not a route is passed over, once */ }
        taken.add(key);
      }
      this.update({ routesTaken: [...taken].slice(-500) });
      if (added) { this.brought = { kind: 'route', name: added === 1 ? 'A route' : `${added} routes`, folder: added, at: Date.now() }; this.tell(); }
    } catch { /* the folder could not be reached: the next read tries again */ }
  }

  // ── Rides to and from Antogo, through the folder ────────────────────────

  /** Keep a finished ride on this phone, owed to Antogo, and put it in the folder if the folder can be reached. With
   *  "Save rides to Apple Health" on, it is written to Health too, once (src/health.ts). */
  async keepRide(r: RideRecord): Promise<void> {
    await saveRide({ ...r, toAntogo: true });
    void this.health.saved(r.id).then((x) => { if (x !== 'skipped') this.tell(); });
    void this.sendRides();
  }
  /** Changes to a kept ride, one after another, each made to the ride as it is then: the folder's mark and Health's
   *  mark can arrive together and neither is lost. */
  private patching: Promise<void> = Promise.resolve();
  patchRide(id: string, p: Partial<RideRecord>): Promise<void> {
    const next = this.patching.then(async () => { const now = await getRide(id); if (now) await saveRide({ ...now, ...p }); });
    this.patching = next.catch(() => undefined);
    return next;
  }

  // ── Apple Health (brief of 9 Dec, part 4) ────────────────────────────────

  /** The switch and the writing. The ride's name in the Antogo folder goes with it, so Antogo can tell the two are one. */
  readonly health = new HealthSaver(native, { get: (id) => getRide(id), patch: (id, p) => this.patchRide(id, p) }, () => !!this.settings.healthSave,
    // A ride already in the folder keeps the name it was put there under (files made before 21 Dec 2026 hold no stops, so their names differ).
    (r) => { if (r.folder) return r.folder; try { return nameOf(encodeFit(r)); } catch { return undefined; } });
  /** The rider turned "Save rides to Apple Health" on or off. On asks Apple's permission, if it has not been asked; a
   *  refusal leaves the switch off, and the words for the rider are returned. Off stops future saves only. */
  async setHealth(on: boolean): Promise<string | undefined> {
    if (!on) { this.update({ healthSave: false }); return undefined; }
    const r = await this.health.turnOn();
    this.update({ healthSave: r.on });
    return r.said;
  }
  /** Try again to write a ride that could not be added to Health. */
  async retryHealth(id: string): Promise<void> { await this.health.saved(id); this.tell(); }
  /** Send an older ride (saved before rides went to Antogo by themselves) when the rider asks. */
  async sendToAntogo(id: string): Promise<void> {
    const r = await getRide(id);
    if (!r || r.folder) return;
    await saveRide({ ...r, toAntogo: true });
    this.tell();
    await this.sendRides();
  }
  /**
   * Put every ride owed to Antogo into the folder: its .fit file, written once into rides/<year>/ under its content
   * name. A ride is written only if it is still on this phone and no deletion names it. Never throws.
   */
  sendRides(): Promise<void> {
    // A ride kept while a pass is under way goes in a further pass straight after.
    if (this.sending) { this.sendAgain = true; return this.sending; }
    this.sending = (async () => { do { this.sendAgain = false; await this.sendPass(); } while (this.sendAgain); })().finally(() => { this.sending = undefined; });
    return this.sending;
  }
  private async sendPass(): Promise<void> {
    {
      const store = phoneFolder();
      if (!store || !this.settings.folder) return;
      try {
        const owed = (await listRides()).filter((r) => r.toAntogo && !r.folder);
        if (!owed.length) return;
        const removed = this.shared?.removed ?? [], there = new Map<number, Set<string>>();
        let put = 0;
        for (const r of owed) {
          const now = await getRide(r.id);
          if (!now || now.folder || !now.toAntogo || removed.some((x) => removalMatches(x, now))) continue;
          const year = new Date(now.start).getFullYear();
          if (!there.has(year)) there.set(year, new Set((await store.list(`rides/${year}`)).map((e) => e.name)));
          const bytes = encodeFit(now), name = nameOf(bytes);
          if (!there.get(year)!.has(name)) await store.writeBytes(rideFilePath(now.start, name), bytes);
          // Kept as in the folder only if the rider has not deleted it meanwhile, and marked on the ride as it is now.
          await this.patchRide(r.id, { toAntogo: false, folder: name });
          put++;
        }
        if (put) this.ridesSaid = { ok: true, text: `${put === 1 ? 'A ride was' : `${put} rides were`} put in your Antogo folder. Antogo adds ${put === 1 ? 'it' : 'them'} the next time it syncs.` };
      } catch (e) {
        this.ridesSaid = { ok: false, text: `Your rides could not be put in your Antogo folder just now. ${((e as Error).message || 'Your Antogo folder could not be reached').replace(/[.\s]+$/, '')}. Your rides are safe on this phone, and Cockpit tries again the next time it reads your Antogo folder.` };
      } finally { this.tell(); }
    }
  }
  /** Follow the rides deleted on purpose in any app: delete them here too. More than five at once waits for the rider. */
  private async followRemovals(): Promise<void> {
    const removed = this.shared?.removed ?? [], kept = new Set(this.settings.removalsKept ?? []);
    if (!removed.length) return;
    try {
      const keys = new Set<string>(), rides: RideRecord[] = [];
      for (const r of await listRides()) {
        const hit = removed.filter((x) => !kept.has(x.k) && removalMatches(x, r));
        if (hit.length) { rides.push(r); hit.forEach((x) => keys.add(x.k)); }
      }
      if (!rides.length) return;
      if (rides.length > 5) { this.removalsAsked = { rides, keys: [...keys] }; this.tell(); return; }
      for (const r of rides) await deleteRide(r.id);
      this.ridesSaid = { ok: true, text: `${rides.length === 1 ? 'A ride' : `${rides.length} rides`} deleted in Antogo ${rides.length === 1 ? 'was' : 'were'} deleted here too.` };
      this.tell();
    } catch { /* tried again at the next read */ }
  }
  /** The rider's answer when more than five rides were deleted in Antogo at once. */
  async answerRemovals(follow: boolean): Promise<void> {
    const asked = this.removalsAsked;
    if (!asked) return;
    this.removalsAsked = undefined;
    if (follow) { for (const r of asked.rides) await deleteRide(r.id).catch(() => undefined); this.ridesSaid = { ok: true, text: `${asked.rides.length} rides deleted in Antogo were deleted here too.` }; }
    else {
      // Kept here, and never put in the folder: Antogo has them deleted.
      this.update({ removalsKept: [...new Set([...(this.settings.removalsKept ?? []), ...asked.keys])] });
      for (const r of asked.rides) if (r.toAntogo) await saveRide({ ...r, toAntogo: false }).catch(() => undefined);
    }
    this.tell();
  }
  /**
   * Delete a ride on purpose. One that is in the folder is deleted in every copy of Antogo too: an entry naming it goes
   * in this phone's own device file. Its file in the folder stays where it is; no app deletes from rides/.
   */
  async deleteOnPurpose(id: string): Promise<void> {
    await this.sending;
    const r = await getRide(id);
    if (r?.folder) {
      this.update({ ridesRemovedMine: [...(this.settings.ridesRemovedMine ?? []), removalFor(r, r.folder, `cockpit-${r.start}-${Math.random().toString(36).slice(2, 6)}`)] });
      void this.writeOwnFile();
    }
    await deleteRide(id);
    this.tell();
  }
  /** What this phone is called in the Antogo app's list of devices. */
  deviceName(): string { return this.settings.deviceName?.trim() || DEFAULT_DEVICE_NAME; }
  setDeviceName(name: string): void { const n = name.trim().slice(0, 40); if (n === (this.settings.deviceName ?? '')) return; this.update({ deviceName: n || undefined }); void this.writeOwnFile(); }
  /** Take a workout off the bike computer's list, here and in every copy of Antogo. */
  takeOffSent(id: string): void {
    const standing = this.shared?.sent.find((x) => x.id === id);
    // Later than the entry it replaces, even if this phone's clock is behind the device that sent it.
    const at = new Date(Math.max(Date.now(), standing ? Date.parse(standing.at) + 1 : 0)).toISOString();
    // Taken off under its former id too, or the older entry would bring the same ride back.
    this.update({ sentMine: [id, ...retiredIds(id)].reduce((mine, x) => takeOff(mine, x, at), this.settings.sentMine ?? []) });
    if (this.shared) { this.shared = { ...this.shared, sent: this.shared.sent.filter((x) => x.id !== id) }; try { localStorage.setItem(SHARED_KEY, JSON.stringify(this.shared)); } catch { /* kept for this opening */ } }
    if (this.workout && !this.workout.plannedId && idNow(this.workout.workout.id) === idNow(id) && !this.run) this.workout = undefined;
    this.tell();
    void this.writeOwnFile();
  }
  /** Let go of the folder. Everything on this phone stays; the numbers go back to those set here. */
  async leaveFolder(): Promise<void> {
    await native?.folderForget().catch(() => undefined);
    this.useNumbers('hand');
    this.shared = undefined; this.folderSaid = undefined;
    try { localStorage.removeItem(SHARED_KEY); localStorage.removeItem(OWN_FILE_KEY); } catch { /* nothing kept */ }
    this.update({ folder: undefined });
  }
  /** Take the rider's numbers from Antogo, or go back to the ones set here (which are kept meanwhile). */
  useNumbers(from: 'hand' | 'cycling'): void {
    const s = this.settings;
    if (from === s.numbers) return;
    if (from === 'cycling') { this.update({ numbers: 'cycling', hand: { ftp: s.ftp, maxHr: s.maxHr, lthr: s.lthr, weightKg: s.weightKg, units: s.units } }); this.applyShared(); }
    else { this.update({ numbers: 'hand', ...(s.hand ?? {}) }); this.handZones(); }
  }
  /** Today's planned ride from Antogo, if there is one not yet done. */
  todays() { const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return this.shared?.coming.find((c) => c.date === day && c.status !== 'completed'); }
  /** Follow a workout on the next ride, or none. */
  useWorkout(w: { workout: Workout; basis: Basis; plannedId?: string; scale?: number } | undefined): void { this.workout = w; this.tell(); }
  /** Hold the present step with its clock stopped, or start a held one. */
  /** Riding time as the workout counts it: from Start, or from the Lap it began at. */
  private get rodeInWorkout(): number { return this.live.movSecs - this.runFrom; }
  workoutHold(): void { const n = this.workoutNow; if (!this.run || !n) return; if (n.held) this.run.release(this.rodeInWorkout); else this.run.hold(this.rodeInWorkout); this.tell(); }
  /** The page whose six fields sit beneath the workout: made the first time it is wanted, then the rider's own. */
  workoutFields(): Page {
    const p = this.settings.pages.find((x) => x.id === WORKOUT_FIELDS);
    // A rider still on the six fields the workout page began with gets the two of board 225; a rider who chose their own keeps them.
    if (p && [OLD_WORKOUT_FIELD_IDS.join(), TWO_WORKOUT_FIELD_IDS.join()].includes(p.blocks.map((b) => b.field).join())) { const made = workoutFieldsPage(); this.update({ pages: this.settings.pages.map((x) => (x.id === WORKOUT_FIELDS ? made : x)) }); return made; }
    if (p) return p;
    const made = workoutFieldsPage(); this.update({ pages: [...this.settings.pages, made] }); return made; }
  workoutSkip(): void { this.run?.skip(this.rodeInWorkout); this.tell(); }
  workoutAgain(): void { this.run?.again(this.rodeInWorkout); this.tell(); }
  workoutNudge(by: -1 | 1): void { this.run?.nudge(by); this.tell(); }
  /** Stop following the workout; the ride carries on. */
  workoutDrop(): void { this.run = undefined; this.workoutNow = undefined; this.runWaiting = false; this.tell(); }

  /** Follow a route on the next ride, or none. It holds for that one ride: once the ride ends, the next is free again. */
  useRoute(r: Route | undefined): void {
    this.climbsAll = r ? routeClimbs(r) : [];
    this.route = r ? { ...r, climbs: climbsAt(this.climbsAll, this.settings.climbCount ?? 'medium') } : undefined;
    this.ahead = undefined; this.routeFix = ''; this.guide = startGuide(); this.pointer = undefined; this.guidePhase = undefined;
    this.climbOn = undefined;
    this.tell();
  }

  /** Tell a held light its mode. Each maker's light is told in its own way. */
  setLight(id: string, mode: number, fromSet = false): void {
    const l = this.lights.get(id);
    // A light Cockpit cannot command is left as it is, with no error (brief of 17 Dec): "All off" and the sets skip it.
    if (!l || !inLightSets(this.lightCard(id))) return;
    // A mode chosen while Off is being looked for ends the search, with nothing ruled out.
    if (l.offTrying) { this.offTrials.get(id)?.stop(); l.offTrying = false; }
    this.lights.set(id, { ...l, mode });
    // A light changed by itself is no longer "in" the set last chosen; and the mode is counted, so the ones used most come first while riding.
    this.update({ ...(fromSet ? {} : { lightSet: undefined }), sensors: this.settings.sensors.map((k) => (k.id === id ? { ...k, used: { ...k.used, [mode]: (k.used?.[mode] ?? 0) + 1 } } : k)) });
    // A Garmin light through its unit's session (it answers, and a light that does not is shown as such); a Trek light
    // directly.
    // A light whose setting of modes is on trial: sent, and confirmed when the light reports the new mode.
    if (l.setting === 'trial') this.modeTrial(id).ask(mode);
    else this.sendMode(id, mode);
    this.tell();
  }
  /** Send a mode to a light, each kind in its own way: a Garmin light through its unit's session (it answers, and a
   *  light that does not is shown as such); a light with one control place through its own; a Trek light directly. */
  private sendMode(id: string, mode: number): void {
    const l = this.lights.get(id), unit = this.units.get(id);
    if (!l) return;
    if (l.kind === 'settings') this.slights.get(id)?.setMode(mode);
    else if (unit) void unit.setLight(mode);
    else if (l.kind === 'trek' && !id.startsWith('practice-')) void native?.btWrite({ id, service: LIGHT_SERVICE, characteristic: LIGHT_MODE, data: toBase64(Uint8Array.from([mode])), readBack: true }).catch(() => undefined);
  }

  // ── one light card for every light (brief of 17 Dec, 9:55 pm) ──

  /** Lights with one control place, by device id (src/sources/settingsLight.ts), and each light's trial of a mode sent. */
  private slights = new Map<string, SettingsLight>();
  private trials = new Map<string, ModeTrial>();
  /** What Cockpit can do with a light's mode: set it, only read it, or neither. A light away goes by what is remembered
   *  of it; a practice ride's pretend lights can be set. */
  lightCard(id: string): LightCard {
    const l = this.lights.get(id);
    if (l) return lightCard({ setting: l.setting ?? 'known', reads: l.reads, silent: l.silent });
    const k = this.settings.sensors.find((x) => x.id === id);
    return k ? rememberedCard(k) : 'none';
  }
  /** The wait for a light to confirm a mode sent on trial. */
  private modeTrial(id: string): ModeTrial {
    let t = this.trials.get(id);
    if (!t) { t = new ModeTrial(this.timers, (m) => this.sendMode(id, m), (ok) => this.modeSettled(id, ok)); this.trials.set(id, t); }
    return t;
  }
  /** A mode sent on trial was confirmed (the light can be set) or not (it falls back with no error, showing the mode it
   *  last reported). Remembered for this device, so it is not tried again. */
  private modeSettled(id: string, ok: boolean): void {
    const l = this.lights.get(id);
    if (l) this.lights.set(id, { ...l, setting: ok ? 'known' : 'fails', mode: ok ? l.mode : l.reported });
    if (this.settings.sensors.some((k) => k.id === id)) this.update({ sensors: this.settings.sensors.map((k) => (k.id === id ? { ...k, modeSet: ok ? 'works' as const : 'fails' as const } : k)) });
    this.tell();
  }
  /** A light with one control place has connected (or a pretend one, by its port): a session of its own. Its modes are
   *  known; whether a mode can be set is on trial until it confirms one, unless this device has shown it already. */
  settingsLight(id: string, port: Port): SettingsLight {
    this.slights.get(id)?.stop(); this.trials.get(id)?.stop(); this.trials.delete(id); this.offTrials.get(id)?.stop(); this.offTrials.delete(id);
    const k = this.settings.sensors.find((x) => x.id === id);
    const at = () => new Date().toISOString().slice(11, 23);
    const off = k?.off ?? {};
    this.lights.set(id, { kind: 'settings', modes: modesWithOff(SL_MODES, off.found), setting: k?.modeSet === 'fails' ? 'fails' : k?.modeSet === 'works' ? 'known' : 'trial', extras: [], offCandidates: SL_OFF.candidates, off });
    const change = (f: (l: LightState) => LightState) => { const l = this.lights.get(id); if (l) { this.lights.set(id, f(l)); this.tell(); } };
    const s = new SettingsLight(port, this.timers, {
      mode: (m) => { change((l) => ({ ...l, mode: m, reported: m, reads: true, silent: false })); this.trials.get(id)?.heard(m); this.offTrials.get(id)?.heard(m); },
      extra: (x) => change((l) => ({ ...l, extras: [...(l.extras ?? []).filter((e) => e.key !== x.key), x].sort((a, b) => a.key - b.key) })),
      silent: () => change((l) => ({ ...l, silent: !l.reads })),
      log: (line) => { if (this.logging === id && this.log.length < 20000) this.log.push(`${at()} ${line}`); },
    });
    this.slights.set(id, s);
    this.linked.add(id);
    void s.start().finally(() => this.tell());
    return s;
  }
  /** Switch a light's extra on or off; the switch follows the light's answer. */
  setExtra(id: string, key: number, on: boolean): void { this.slights.get(id)?.setExtra(key, on); }

  // ── Off, found by trial (18 Dec; src/sources/lightControl.ts) ──
  private offTrials = new Map<string, OffTrial>();
  /** The Off button a light shows: its Off found ("found"), one still to find ("unknown"), or none; and whether it is being looked for. */
  offOf(id: string): { button?: 'found' | 'unknown'; trying: boolean } {
    const l = this.lights.get(id);
    return { button: offButton(l?.offCandidates, l?.off), trying: !!l?.offTrying };
  }
  /** Keep what is known of a light's Off, here and for the device; its modes carry the Off once found. */
  private keepOff(id: string, off: OffKnown, more: Partial<LightState> = {}): void {
    const l = this.lights.get(id);
    if (l) this.lights.set(id, { ...l, ...more, off, modes: modesWithOff(l.modes, off.found) });
    if (this.settings.sensors.some((k) => k.id === id)) {
      const nl = this.lights.get(id);
      this.update({ sensors: this.settings.sensors.map((k) => (k.id === id ? { ...k, off, ...(nl ? { modes: nl.modes } : {}), ...(off.found != null ? { modeSet: 'works' as const } : {}) } : k)) });
    }
  }
  /** The rider taps Off on a light whose Off is not yet known: each value still to try is sent in turn (src/sources/lightControl.ts). */
  findOff(id: string): void {
    const l = this.lights.get(id);
    if (!l || l.offTrying || offButton(l.offCandidates, l.off) !== 'unknown' || !inLightSets(this.lightCard(id))) return;
    this.trials.get(id)?.stop();
    let t = this.offTrials.get(id);
    if (!t) { t = new OffTrial(this.timers, (v) => this.sendMode(id, v), (r) => this.offSettled(id, r)); this.offTrials.set(id, t); }
    this.lights.set(id, { ...l, offTrying: true });
    this.offLog(id, `light: looking for Off, trying ${offLeft(l.offCandidates ?? [], l.off).join(', ')}`);
    t.start(offLeft(l.offCandidates ?? [], l.off), l.reported ?? l.mode);
    this.tell();
  }
  private offSettled(id: string, r: OffResult): void {
    const l = this.lights.get(id);
    if (!l) return;
    const ruledOut = [...new Set([...(l.off?.ruledOut ?? []), ...r.refused])];
    const off: OffKnown = r.found != null ? { found: r.found, ruledOut } : { ruledOut };
    if (r.found == null && !offLeft(l.offCandidates ?? [], off).length) off.none = true;
    this.offLog(id, r.found != null ? `light: Off confirmed as value ${r.found}` : `light: no value confirmed as Off (${r.refused.join(', ')}); ${off.none ? 'no Off button' : 'others left to try'}`);
    this.keepOff(id, off, { offTrying: false, ...(r.found != null ? { setting: 'known' as const, mode: r.found } : {}) });
    if (r.found != null) this.update({ lightSet: undefined });
    this.tell();
  }
  /** The rider says Off does not turn the light off: the value is forgotten and ruled out, and taken out of light sets;
   *  the next tap of Off tries the values after it (or, with none left, there is no Off button). */
  offDoesNotWork(id: string): void {
    const l = this.lights.get(id), k = this.settings.sensors.find((x) => x.id === id);
    const known = l?.off ?? k?.off, found = known?.found;
    if (found == null) return;
    const off = offWrong(l?.offCandidates ?? SL_OFF.candidates, known!);
    this.offLog(id, `light: the rider says value ${found} does not turn it off`);
    if (!l && k) this.update({ sensors: this.settings.sensors.map((x) => (x.id === id ? { ...x, off, modes: modesWithOff(x.modes ?? [], undefined) } : x)) });
    else this.keepOff(id, off);
    this.update({ lightSets: this.settings.lightSets.map((s) => (s.modes[id] === found ? { ...s, modes: Object.fromEntries(Object.entries(s.modes).filter(([key]) => key !== id)) } : s)) });
    this.tell();
  }
  /** Whether a device's Off was found by trial (the unit's own page offers to say it does not work). */
  offFoundByTrial(id: string): boolean { return (this.lights.get(id)?.off ?? this.settings.sensors.find((x) => x.id === id)?.off)?.found != null; }
  private offLog(id: string, line: string): void { if (this.logging === id && this.log.length < 20000) this.log.push(`${new Date().toISOString().slice(11, 23)} ${line}`); }

  /** Choose a light set: each connected light is sent its own mode from the set (or, where none is chosen yet, the one suggested for it). */
  useLightSet(id: string): void {
    const set = this.settings.lightSets.find((x) => x.id === id);
    if (!set) return;
    for (const [light, l] of this.lights) {
      if (!this.linked.has(light) && !light.startsWith('practice-')) continue;
      if (!inLightSets(this.lightCard(light))) continue;
      const mode = set.modes[light] ?? suggestMode(set.icon, l.modes);
      if (mode != null) this.setLight(light, mode, true);
    }
    this.update({ lightSet: id });
  }
  /** What is remembered about each added device is kept up to date as devices say what they are: their kinds, and a light's own modes. */
  private remember(): void {
    let changed = false;
    const sensors = this.settings.sensors.map((k) => {
      const kinds = this.sensors().find((x) => x.id === k.id)?.kinds ?? [], l = this.lights.get(k.id);
      const lightKind = l?.kind ?? (this.hasTrial(k.id) ? 'unit' as const : k.lightKind);
      const next = { ...k, kinds: kinds.length ? kinds : k.kinds, modes: l && l.modes.length ? l.modes : k.modes, lightKind };
      if (JSON.stringify(next) !== JSON.stringify(k)) changed = true;
      return next;
    });
    if (changed) this.update({ sensors });
  }

  /** Whether a held device has the older radar's one changeable setting, which marks it as the radar whose light an app cannot control. */
  hasTrial(id: string): boolean { return (this.places.get(id) ?? []).includes(RADAR_SETTING) && !this.lights.has(id); }

  /** Each Garmin unit held now, by device id: its session (src/sources/garmin.ts). */
  private units = new Map<string, GarminUnit>();
  /** Each camera held now, by device id, for the camera's controls (no screen yet: brief of 14 Dec, part 8, held). */
  cameras = new Map<string, GarminUnit>();
  /** Each radar's brake light pattern as the unit reports it (no screen yet: held for its design). */
  brakes = new Map<string, BrakePattern>();
  private readonly timers: Timers = { now: () => Date.now(), after: (ms, fn) => { const h = window.setTimeout(fn, ms); return () => window.clearTimeout(h); } };
  /** What a Garmin unit's session needs of the phone: places are found by their own id, in whatever service. */
  private port(id: string): Port {
    return {
      write: async (c, bytes, noReply) => { await native?.btWrite({ id, service: '*', characteristic: c, data: toBase64(bytes), noReply }); },
      listen: async (c) => { await native?.btNotify({ id, service: '*', characteristic: c }); },
      read: async (c) => { await native?.btRead({ id, service: '*', characteristic: c }); },
    };
  }

  /** A device has just said what it offers. A Garmin unit gets a session of its own; a Trek light needs nothing. */
  private greet(id: string, has: string[]): void {
    if (has.includes(LIGHT_MODE) && !this.lights.has(id)) this.lights.set(id, { kind: 'trek', modes: [] });
    if (has.includes(SL_IO)) { this.settingsLight(id, this.port(id)); return; }
    const garmin = has.includes(CONTROL_IO) || has.some((c) => /^6a4e28[12][0-3]-/.test(c));
    if (!garmin) return;
    this.units.get(id)?.stop();
    const at = () => new Date().toISOString().slice(11, 23);
    const unit: GarminUnit = new GarminUnit(this.port(id), this.timers, has, {
      log: (line) => { if (this.logging === id && this.log.length < 20000) this.log.push(`${at()} ${line}`); },
      light: (l) => {
        const was = this.lights.get(id);
        this.lights.set(id, { kind: 'garmin', modes: l.modes, mode: l.mode ?? was?.mode });
        this.followModes(id, unit);
        this.tell();
      },
      lightTrouble: (on) => { if (on) this.lightTrouble.add(id); else this.lightTrouble.delete(id); this.tell(); },
      radarStream: (c) => { this.radarDetail.set(id, c === RADAR_FULL ? 'full' : 'plain'); this.tell(); },
      camera: () => { this.cameraRadar(); this.tell(); },
      brake: (p) => { this.brakes.set(id, p); this.tell(); },
      pairAgain: () => { if (!this.needsPairing.has(id)) { this.needsPairing.add(id); this.tell(); } },
      named: (name) => { this.rename(id, name); this.tell(); },
    });
    this.units.set(id, unit);
    if (unit.camera) { this.cameras.set(id, unit); void unit.camera.pushFormats(phoneFormats(this.settings.units === 'imperial')); }
    void unit.start().finally(() => { this.cameraRadar(); this.tell(); });
  }
  /** The simulated ride's pretend camera light: a real session talking to a pretend unit (src/sources/pretendGarmin.ts). */
  private pretendCamera(): void {
    const id = 'practice-front';
    const unit = new PretendUnit({ kind: 'camera' }, this.timers);
    const s: GarminUnit = new GarminUnit(unit.port, this.timers, unit.chars, {
      light: (l) => { this.lights.set(id, { kind: 'garmin', modes: l.modes, mode: l.mode ?? this.lights.get(id)?.mode }); this.tell(); },
      camera: () => { this.cameraRadar(); this.tell(); },
      brake: (p) => { this.brakes.set(id, p); this.tell(); },
    });
    unit.deliver = (c, b) => s.take(c, b);
    this.units.set(id, s); this.cameras.set(id, s);
    void s.start();
  }
  /** Light sets and mode counts saved before 14 Dec named a radar's tail light modes by the unit's type byte; they are
   *  moved to the mode's place in the unit's own list, so a set chosen before still works. */
  private followModes(id: string, unit: GarminUnit): void {
    const byType = new Map(unit.modes.map((m) => [m.type, m.mode]));
    const k = this.settings.sensors.find((x) => x.id === id);
    if (!k || k.lightKind === 'garmin') return;
    const move = (v: number) => (v > unit.modes.length ? byType.get(v) ?? v : v);
    const sets = this.settings.lightSets.map((s) => (s.modes[id] != null ? { ...s, modes: { ...s.modes, [id]: move(s.modes[id]) } } : s));
    this.update({ lightSets: sets, sensors: this.settings.sensors.map((x) => (x.id === id ? { ...x, lightKind: 'garmin' as const, used: {} } : x)) });
  }
  /** The camera connected now (the first, if there were two), for the swipe-down menu, the settings sheet and Di2. */
  camera(): GarminUnit | undefined { for (const [id, u] of this.cameras) if (this.linked.has(id) || id.startsWith('practice-')) return u; return undefined; }
  /** Start or stop keeping a clip (as the camera reports it now). */
  cameraClip(): void { const c = this.camera()?.camera; if (c) void c.clip(!c.state.clip); }
  cameraPhoto(): void { void this.camera()?.camera?.photo(); }
  cameraSet(key: string, value: number): void { const c = this.camera()?.camera; if (c) void c.set(key, value).then(() => this.tell()); }
  /** The recording mode before Continuous was switched on by a button, by camera (Di2 job "Camera: recording on/off"). */
  private modeBefore = new Map<GarminUnit, number>();
  /** Recording on or off (addendum, part 7): switches the recording mode between Continuous and what it was before.
   *  From On radar activity, the first press goes to Continuous and the next back to On radar activity; from Off,
   *  between Off and Continuous. */
  cameraRecording(): void {
    const u = this.camera(), c = u?.camera;
    if (!u || !c) return;
    const next = nextRecordingMode(c.state.values.mode, this.modeBefore.get(u));
    if (next.before == null) this.modeBefore.delete(u); else this.modeBefore.set(u, next.before);
    void c.set('mode', next.mode).then(() => this.tell());
  }
  /** The camera's radar messages (addendum, part 5): a vehicle behind or the road clear, from any connected radar; nothing
   *  with no radar connected. */
  private cameraRadar(): void {
    if (!this.cameras.size) return;
    const cars = this.carsBehind();
    for (const u of this.cameras.values()) void u.camera?.radar(cars == null ? undefined : cars > 0);
  }
  /** Cockpit's units and the phone's region, set on every camera (speed unit, 12 or 24 hour clock, date order). */
  private cameraFormats(): void { const f = phoneFormats(this.settings.units === 'imperial'); for (const u of this.cameras.values()) void u.camera?.pushFormats(f); }
  /** A light's brake light pattern (addendum, part 6). */
  setBrake(id: string, p: BrakePattern): void { if (id.startsWith('practice-')) { this.brakes.set(id, p); this.tell(); return; } void this.units.get(id)?.setBrake(p); }

  /** Start or stop recording everything one device announces and sends. */
  async inspect(id: string | undefined): Promise<void> {
    const was = this.logging;
    if (was && was !== id) await native?.btInspect({ id: was, on: false, keep: this.settings.sensors.some((s) => s.id === was) }).catch(() => undefined);
    this.logging = id;
    if (id) { this.log = [`Antogo Cockpit device log · ${new Date().toISOString()} · device ${id}`]; await native?.btInspect({ id, on: true }).catch(() => undefined); }
    this.tell();
  }
  private logLine(e: NativeEvent): void {
    const at = new Date(e.t).toISOString().slice(11, 23);
    const hex = (b64: string) => Array.from(fromBase64(b64), (x) => x.toString(16).padStart(2, '0')).join(' ');
    const line = e.k === 'gatt' ? `${at} offers  ${e.s} / ${e.c}  [${e.p}]`
      : e.k === 'ble' ? `${at} data    ${e.s ?? ''} / ${e.c}  ${hex(e.d)}`
      : e.k === 'kinds' ? `${at} kinds   ${e.kinds.join(', ') || 'none known'}`
      : e.k === 'link' ? `${at} ${e.on ? 'connected' : 'dropped'} ${e.on ? e.name ?? '' : ''}` : '';
    if (line && this.log.length < 20000) this.log.push(line);
  }
  /** Hand the device log to the iPhone's share sheet as a text file. */
  async shareLog(): Promise<void> {
    const bytes = new TextEncoder().encode(this.log.join('\n') + '\n');
    await native?.share({ files: [{ name: 'antogo-device-log.txt', data: toBase64(bytes) }] }).catch(() => undefined);
  }

  private followTrack(now: number): void {
    const l = this.live;
    if (l.state !== 'recording' || l.lat == null || l.lon == null || now - this.lastTrackAt < 2000) return;
    this.lastTrackAt = now;
    this.track.push([l.lat, l.lon, l.pZone ?? 0]);
  }

  private chartAt = 0;
  private chartData = { alt: [] as number[], pw: [] as number[] };
  /** The ride so far, thinned to what a chart can show. Worked out afresh every few seconds, not on every draw. */
  chart(): { alt: number[]; pw: number[] } {
    const now = Date.now();
    if (now - this.chartAt < 4000) return this.chartData;
    this.chartAt = now;
    const s = this.rec.samples, n = s.t.length, per = Math.max(1, Math.ceil(n / 170));
    const thin = (a: number[]) => { const out: number[] = []; for (let i = 0; i < n; i += per) { let sum = 0, c = 0; for (let j = i; j < Math.min(n, i + per); j++) if (!Number.isNaN(a[j])) { sum += a[j]; c++; } out.push(c ? sum / c : NaN); } return out; };
    this.chartData = { alt: thin(s.alt), pw: thin(s.pw) };
    return this.chartData;
  }

  // ── sensors ──────────────────────────────────────────────────────────────

  sensors(): SensorState[] {
    return [...this.realSensors(), ...this.practiceSensors()];
  }
  /** A practice ride's pretend devices, shown connected in Sensors, Lights and Di2 buttons so those screens can be tried.
   *  Like real ones, each lists only what it has been found to give (15 Dec): the pretend watch, heart rate once it has
   *  sent one. */
  private practiceHr: Record<string, number | undefined> = {};
  private practiceSensors(): SensorState[] {
    if (!this.practice) return [];
    const l = this.live;
    const one = (id: string, kinds: string[], o: Partial<SensorState> = {}): SensorState => {
      const connected = this.practiceQuiet !== id;
      const sent = (m: string) => !SOURCE_KINDS.includes(m) || this.src.senders(m as Measure).includes(id);
      return { id, name: PRACTICE_NAMES[id], title: PRACTICE_NAMES[id], connected, kinds, found: connected ? kinds.filter(sent) : [], ...o };
    };
    const lights = PRACTICE_LIGHTS.filter(([id]) => id !== 'practice-radar').map(([id]) => one(id, this.cameras.has(id) ? ['light', 'camera'] : ['light'], { battery: 64 }));
    return [
      one('practice-power', ['power', 'cadence'], { battery: 82, power: l.power, cad: l.cad }),
      one('practice-hr', ['hr'], { battery: 90, hr: this.practiceHr['practice-hr'] }),
      one('practice-watch', ['hr'], { battery: 60, hr: this.practiceHr['practice-watch'] }),
      // The pretend radar has a tail light too, so it is listed in Sensors as a radar and in Lights as a light (14 Dec, 6.1).
      one('practice-radar', ['radar', 'light'], { battery: 71 }),
      one('practice-di2', ['di2'], { battery: 55 }),
      ...lights,
    ];
  }
  /** The Apple Watch as a connected device on the Sensors tab (15 Dec): there while Cockpit's watch app is connected,
   *  under the watch's own name (its model until it says), listing only what it has sent or said it can send, with its
   *  heart rate while one is current. Not in a practice ride, which has its pretend watch. */
  watchSensor(now = Date.now()): SensorState | undefined {
    if (this.practice || !this.watch.sensing(now)) return undefined;
    const gives = this.watch.gives(now), bpm = this.watch.bpmNow(now);
    return { id: WATCH_ID, name: this.watch.title, title: this.watch.title, connected: true, kinds: gives, found: gives, ...(bpm != null && gives.includes('hr') ? { hr: bpm } : {}) };
  }
  /** Whether a device is connected now: the watch by its own link, any other by its connection. */
  connectedNow(id: string): boolean {
    return id === WATCH_ID ? !!this.watchSensor() : !!this.sensors().find((d) => d.id === id)?.connected;
  }
  /** The devices connected now that have been found to give a measure (15 Dec): the chooser's list, and the only
   *  measures whose cards say "in use" or "standing by". */
  giversOf(m: Measure): string[] {
    const w = this.watchSensor();
    return [...this.sensors().filter((d) => d.connected && d.found.includes(m)).map((d) => d.id), ...(w && w.found.includes(m) ? [w.id] : [])];
  }
  /** A device's name for the strips, the chooser and the ride's list: the watch by its own name, others by theirs. */
  unitName(id: string, none = 'Device'): string {
    if (id === WATCH_ID) return this.watch.title;
    const k = this.settings.sensors.find((x) => x.id === id);
    return this.sensors().find((d) => d.id === id)?.title ?? k?.label ?? k?.name ?? none;
  }
  private realSensors(): SensorState[] {
    return this.settings.sensors.map((s) => {
      const d = this.decoders.get(s.id), on = this.linked.has(s.id);
      // Found since it connected: the measures it has sent, and the radar, Di2 buttons, light and camera it offers.
      const found = on ? [...new Set<string>([...(d ? d.kinds : []), ...(this.offers.get(s.id) ?? []).filter((k) => k === 'radar' || k === 'di2' || k === 'light'), ...(this.lights.has(s.id) ? ['light'] : []), ...(this.cameras.has(s.id) ? ['camera'] : []), ...(this.di2s.has(s.id) ? ['di2'] : [])])] : [];
      const now = [...new Set<string>([...found, ...((s.kinds ?? []).includes('di2') ? ['di2'] : [])])];
      return { id: s.id, name: s.name, title: deviceTitle({ label: s.label, reported: s.name }), place: s.place, connected: on, kinds: now.length ? now : s.kinds ?? [], found, battery: this.batteries.get(s.id), ...(on ? d?.last : {}) };
    });
  }
  /** A device's name as it reports it once connected: taken when nothing is known, or when it is the name known made
   *  whole (an announcement cut short, brief of 14 Dec, 10:50 pm, part 4), and remembered. The rider's own name stays. */
  private rename(id: string, name: string): void {
    const known = this.settings.sensors.find((s) => s.id === id), better = known ? fullerName(known.name, name) : undefined;
    if (better) this.update({ sensors: this.settings.sensors.map((s) => (s.id === id ? { ...s, name: better } : s)) });
  }
  /** Add a device's search: on while that screen is open; everything named, or only what Cockpit can use. */
  async scan(on: boolean, all = false): Promise<void> {
    if (!native) return;
    this.found = [];
    this.adding = on ? { all } : undefined;
    this.scanning = undefined;
    await this.applyScan();
    this.tell();
  }
  /** When each device last connected, how many quick drops in a row each radar has had, and the radars that need pairing again. */
  private linkedAt = new Map<string, number>();
  private quickDrops = new Map<string, number>();
  needsPairing = new Set<string>();
  /** Whether a device is connected now. */
  isLinked(id: string): boolean { return this.linked.has(id); }
  async useSensor(s: FoundSensor): Promise<void> {
    this.needsPairing.delete(s.id); this.quickDrops.delete(s.id);
    if (!this.settings.sensors.some((k) => k.id === s.id)) this.update({ sensors: [...this.settings.sensors, { id: s.id, name: s.name }] });
    await native?.btUse({ id: s.id }).catch(() => undefined);
  }
  async forgetSensor(id: string): Promise<void> {
    this.update({ sensors: this.settings.sensors.filter((s) => s.id !== id) });
    this.linked.delete(id);
    this.decoders.delete(id); this.radars.delete(id); this.fulls.delete(id);
    // Forgotten by the rider: not lost, and nothing is announced.
    if (this.radarId === id) { this.vehicles = []; this.moment = startMoments(); this.radarId = this.radarAt = undefined; }
    await native?.btDrop({ id }).catch(() => undefined);
  }

  /** What the watch's frame is made from: what the ride screens show now (src/watch/frame.ts). */
  private watchInput(now = Date.now()) {
    const a = this.ahead, cue = a?.cue, riding = this.rec.state !== 'idle';
    const shown = watchPagesShown(this.watchPages(), { workout: !!this.workoutNow, route: !!this.route });
    const l = this.live, off = !!this.route && riding && this.routePhase() === 'off';
    const sendList = !riding || now - this.fieldListAt > 30000;
    if (sendList) this.fieldListAt = now;
    const start = this.track[0];
    return {
      pages: shown.map((p) => ({ id: p.id, kind: p.kind, f: p.fields })),
      // Heart rate and speed always go too: a page's large number falls back to them with no power meter.
      values: watchFieldValues([...shown, { id: '-', kind: 'two', fields: ['hr', 'spd'] }], l, this.settings),
      fieldList: sendList ? watchFieldList() : undefined,
      pos: l.lat != null && l.lon != null ? [l.lat, l.lon, l.heading ?? this.heading ?? null] as [number, number, number | null] : undefined,
      routeId: this.route?.id,
      // The map points back: to the route when off it; with no route, to where the ride began.
      pointer: off && this.pointer ? [this.pointer.lat, this.pointer.lon] as [number, number] : !this.route && riding && start ? [start[0], start[1]] as [number, number] : undefined,
      diag: riding ? { ...this.diag } : undefined,
      end: !riding ? this.watchEnd : undefined,
      look: ((lk) => ({ m: lk.map, red: lk.red }))(watchLookFor(this.settings.watchLook, this.settings.theme)),
      live: this.live, practice: this.practice, imperial: this.settings.units === 'imperial',
      workout: this.workoutNow, workoutBasis: this.workout?.basis === 'hr' ? 'hr' as const : 'power' as const, workoutSteps: this.run?.timeline.length,
      turn: this.route && cue && a?.cueIn != null && cue.kind !== 'note' ? { cue, inM: a.cueIn, road: cueRoad(cue), words: turnWords(cue) } : undefined,
      offRoute: off,
      vehicles: this.vehicles, radarLost: this.moment.moment === 'lost',
      profile: this.settings.profiles.find((p) => p.id === this.settings.profileId)?.name,
      ready: this.watchReady(),
      lights: [...this.lights.keys()].some((id) => this.linked.has(id) || (this.practice && id.startsWith('practice-'))) ? { set: this.settings.lightSets.find((x) => x.id === this.settings.lightSet)?.name } : undefined,
      zones: { pw: powerTops(this.settings.ftp), hr: hrTops(this.settings.lthr) },
      ids: { hr: this.sourceNow('hr'), pw: this.sourceNow('power'), cad: this.sourceNow('cadence'), rd: this.sourceNow('radar') },
    };
  }
  /** What Start would ride, for the watch's Ready screen (board 1): the workout chosen, with its shape, and the route. */
  private readyShape?: { key: string; shape: Array<[number, number]>; mins: number };
  private watchReady(): WatchFrame['rdy'] {
    // What is loaded; with nothing loaded, the workout on today's calendar (the one Home's Today tile shows), marked as not loaded yet.
    const t = this.todays();
    const chosen = readyPick(this.workout, t ? { workout: t.workout, basis: t.basis } : undefined);
    const w = chosen?.pick, planned = chosen?.notLoaded, r = this.route;
    let wk: NonNullable<WatchFrame['rdy']>['wk'];
    if (w) {
      const key = `${w.workout.id}|${w.workout.name}|${this.settings.ftp}`;
      if (this.readyShape?.key !== key) {
        try { const steps = roadSteps(w.workout, this.profile()); this.readyShape = { key, shape: workoutShape(steps), mins: Math.round(steps.reduce((a, x) => a + x.seconds, 0) / 60) }; } catch { this.readyShape = { key, shape: [], mins: 0 }; }
      }
      wk = { name: w.workout.name, mins: this.readyShape.mins, shape: this.readyShape.shape, ...(planned ? { notLoaded: true } : {}) };
    }
    return wk || r ? { wk, rt: r ? { name: r.name, m: Math.round(r.length) } : undefined } : undefined;
  }

  /** The route's outline and the road ridden so far go to the watch once, when they change (board 9); the roads round
   *  the rider when the map page is shown and the rider has moved on. */
  private watchMap(): void {
    if (!this.watch.present) return;
    const r = this.route, riding = this.rec.state !== 'idle';
    this.watch.sendRoute(`${r?.id ?? 'none'}|${riding ? this.rec.ride.start : 0}`, () => JSON.stringify({
      id: r?.id ?? '', pts: r ? thin(r.lat.map((la, i) => [Math.round(la * 1e5) / 1e5, Math.round(r.lon[i] * 1e5) / 1e5]), 600) : [],
      tr: thin(this.track.map((t) => [Math.round(t[0] * 1e5) / 1e5, Math.round(t[1] * 1e5) / 1e5]), 400),
    }));
    const l = this.live, map = this.watchPages().some((p) => p.kind === 'map' && !p.hidden);
    if (riding && map && l.lat != null && l.lon != null && this.roads.due([l.lat, l.lon])) {
      const at: [number, number] = [l.lat, l.lon];
      this.watch.sendRoads(async () => { const msg = await this.roads.around(at); return msg ? JSON.stringify(msg) : undefined; });
    }
  }

  // ── the ride ─────────────────────────────────────────────────────────────

  /** `at`: when the ride began; now, unless the Start came from the watch while the screens slept. */
  startRide(practice = false, at = Date.now()): void {
    // What was ridden, for the watch's Ready cards (most recently used first).
    if (!practice && (this.workout || this.route)) {
      const used = { ...(this.settings.used ?? {}) };
      if (this.workout) used[`w:${this.workout.plannedId ?? this.workout.workout.id}`] = at;
      if (this.route) used[`r:${this.route.id}`] = at;
      this.update({ used });
    }
    // A practice ride sets off from where the phone is, when the phone knows.
    this.simFrom = this.live.lat != null && this.live.lon != null ? [this.live.lat, this.live.lon] : undefined;
    this.practice = practice;
    this.sim = undefined;
    this.guide = startGuide(); this.routeFix = '';
    if (practice) { this.rec = new Recorder(this.riderConfig()); this.vehicles = []; this.moment = startMoments(); this.radarId = this.radarAt = undefined; }
    // A practice ride has two pretend lights, so the light sets and the swipe-down menu can be tried (nothing is sent).
    if (practice) for (const [id, modes] of PRACTICE_LIGHTS) this.lights.set(id, { kind: id === 'practice-radar' ? 'tail' : 'camera', modes, mode: modes[0].mode });
    // The pretend front light is a pretend camera light too (14 Dec): a session of its own with a pretend unit, so its
    // light and camera answer as a real one does.
    if (practice) { this.pretendCamera(); this.brakes.set('practice-radar', 'solid'); }
    this.track = [];
    this.chartAt = 0;
    this.src = new Sources(THRESHOLDS.sourceSilentMs); this.srcChanges = 0; this.sourceNote = undefined; this.usedOther = new Map();
    this.diag = { n: 0, s: 0 }; this.lastTick = Date.now(); this.watchEnd = undefined;
    this.rideFrom = Date.now(); this.held = new Set(); this.rideLinked = new Set(); this.foundState = startFound(); this.foundAsk = undefined;
    this.rec.start(at);
    resetRideScale();
    // The workout chosen is followed from the first second of riding, or from the first Lap if the rider chose that.
    this.runFrom = 0;
    this.runWaiting = false;
    this.run = this.workout && !this.runWaiting ? this.newRun() : undefined;
    this.workoutNow = undefined;
    // Started from a tap, which is when a phone lets an app make sound: the radar's tones are readied here.
    if (!native) webSound.ready();
    this.lastSave = Date.now();
    this.batteryFrom = this.battery != null ? { level: this.battery, at: Date.now() } : undefined;
    void native?.riding({ on: true, awake: true }).catch(() => undefined);
    this.watch.rideStarted();
    void this.applyScan();
    this.screen({ holdEdges: true });
    this.tell();
  }
  // Each pause starts its own count towards riding off, so an earlier one can never resume a new pause at once.
  pause(at = Date.now()): void { this.ridingOffSince = undefined; this.rec.pause(at); this.tell(); }
  resume(at = Date.now()): void { this.ridingOffSince = undefined; this.rec.resume(at); this.tell(); }
  /** The lap just marked, for the strip with Undo: when, and its number. Cleared when undone or after the strip's time. */
  lapMarked?: { at: number; n: number };
  /** For trying the practice ride: a pretend device made silent, to see the next take over. */
  practiceQuiet?: string;
  /** One source for each measure (board 267): which device's readings are taken, and the strip when that changes. */
  private src = new Sources(THRESHOLDS.sourceSilentMs);
  private srcChanges = 0;
  /** Lights and Di2 heard from during this ride, for the ride's list of devices. */
  private usedOther = new Map<string, string>();
  sourceNote?: { at: number; text: string };
  /** The device to use for a measure: the rider's choice where that device sends it, else the first added that does. */
  chosenFor(m: Measure): string | undefined {
    const sends = (id: string) => this.src.senders(m).includes(id) || (this.settings.sensors.find((k) => k.id === id)?.kinds ?? []).includes(m);
    const c = this.settings.sources?.[m];
    if (c && sends(c)) return c;
    return this.sourceOrder().find(sends);
  }
  private sourceOrder(): string[] { return this.practice ? PRACTICE_SOURCES : this.settings.sensors.map((k) => k.id); }
  /** The device whose readings for a measure are being taken now, if any. */
  sourceNow(m: Measure): string | undefined { return this.src.now(m, Date.now()); }
  /** Every device known to send a measure, in the order they were added: the remembered, and any heard from now. */
  sendersOf(m: Measure): string[] {
    const known = this.settings.sensors.filter((k) => (k.kinds ?? []).includes(m)).map((k) => k.id);
    // Cockpit's Apple Watch app is offered for a measure like any device, once it gives it (15 Dec).
    const watch = !this.practice && this.watch.gives(Date.now()).includes(m) ? [WATCH_ID] : [];
    return [...new Set([...known, ...this.src.senders(m).filter((id) => !id.startsWith('practice-') || this.practice), ...watch])];
  }
  /** A device sending a measure: true when its reading is the one to take. A change of source is told in a strip. */
  private takeFrom(id: string, m: Measure, t: number): boolean {
    const ok = this.src.offer(id, m, t, this.chosenFor(m), this.sourceOrder());
    if (this.src.changes.length > this.srcChanges) {
      const c = this.src.changes[this.src.changes.length - 1];
      this.srcChanges = this.src.changes.length;
      const name = (x?: string) => (x ? this.unitName(x, 'a device') : 'a device');
      const w = MEASURE_WORDS[c.m].charAt(0).toUpperCase() + MEASURE_WORDS[c.m].slice(1);
      this.sourceNote = { at: Date.now(), text: c.back ? `${w} back on ${name(c.to)}` : `${w} now from ${name(c.to)} · ${name(c.from)} lost` };
    }
    return ok;
  }
  /** A reading from one device, with only the measures it is the source of. Balance follows power. */
  private fromSources(id: string, t: number, r: Reading): Reading {
    const out: Reading = {};
    if (r.hr != null && this.takeFrom(id, 'hr', t)) out.hr = r.hr;
    if (r.power != null && this.takeFrom(id, 'power', t)) { out.power = r.power; if (r.balance != null) out.balance = r.balance; }
    if (r.cad != null && this.takeFrom(id, 'cadence', t)) out.cad = r.cad;
    if (r.wheelSpd != null && this.takeFrom(id, 'speed', t)) out.wheelSpd = r.wheelSpd;
    return out;
  }
  /** Since when a paused rider has been riding off at speed. */
  private ridingOffSince?: number;
  lap(at = Date.now()): void {
    if (this.rec.state === 'idle') return;
    this.rec.markLap(at);
    this.lapMarked = { at: Date.now(), n: this.rec.laps.length };
    // The workout waiting for the first Lap begins now, its clock from this moment.
    if (this.runWaiting && this.workout) { this.runWaiting = false; this.runFrom = this.live.movSecs; this.run = this.newRun(); this.chime([880], 0.25); }
    this.tell();
  }
  private devicesUsed(r: RideRecord): Array<{ name: string; what: string }> {
    const known = (id: string) => this.settings.sensors.find((k) => k.id === id);
    const name = (id: string) => this.unitName(id);
    const extra: Array<{ id: string; what: string }> = [];
    for (const [id, what] of this.usedOther) extra.push({ id, what });
    for (const id of this.lights.keys()) {
      if (id.startsWith('practice-') || !this.linked.has(id)) continue;
      const place = known(id)?.place;
      extra.push({ id, what: place === 'front' ? 'front light' : place === 'rear' ? 'tail light' : 'light' });
    }
    const uses = this.src.used();
    const list = devicesUsed(uses, r.start, name, extra, clockText);
    const phone = ['position', ...(uses.some((u) => u.m === 'speed') ? [] : ['speed']), 'height'];
    return [...list, { name: 'iPhone', what: phone.join(', ') }];
  }
  /** Undo the lap just marked (within the strip's time). */
  lapUndo(): void { if (this.rec.undoLap(Date.now())) this.lapMarked = undefined; this.tell(); }
  private newRun(): WorkoutRun | undefined {
    if (!this.workout) return undefined;
    const r = new WorkoutRun(this.workout.workout, this.profile(), this.workout.basis, this.workout.scale ?? 1);
    r.start = 'clock';
    r.family = metricsOf(this.settings);
    return r;
  }

  /** The ride is over. A real ride is kept on the phone, unless the rider chose to discard it; a practice ride is only shown. */
  async endRide(keep = true, at = Date.now()): Promise<RideRecord> {
    this.rec.stop(at);
    const record: RideRecord = { ...toRecord(this.rec), workout: this.workout?.workout.name, route: this.route?.name, ...(this.climbResults.length ? { climbs: this.climbResults } : {}) };
    // The devices this ride used (board 267): each and what it provided, and the iPhone for what it gave.
    record.devices = this.devicesUsed(record);
    // The devices in use on this ride connect by themselves at the next ride with this profile (14 Dec, 6.4); every
    // known device is reached for again, quietly, as before any ride.
    if (!this.practice) {
      const used = this.settings.sensors.map((k) => k.id).filter((id) => this.seenThisRide(id) || this.linked.has(id));
      if (used.length) this.update({ profileDevices: { ...(this.settings.profileDevices ?? {}), [this.settings.profileId]: used } });
      for (const id of this.held) void native?.btUse({ id }).catch(() => undefined);
    }
    this.held = new Set(); this.foundAsk = undefined; this.foundState = startFound();
    record.diag = { ...this.diag };
    this.climbResults = []; this.climbOn = undefined; this.free = startFree(); this.climbTop = undefined; this.climbTickDist = -1;
    const wasPractice = this.practice;
    // The watch's summary (board 16): saved, discarded, or a practice ride (never saved).
    const saved = keep && !wasPractice && record.samples.t.length > 0;
    this.watchEnd = rideEnd(record, { at: Date.now(), how: wasPractice ? 'practice' : saved ? 'saved' : 'discarded', imperial: this.settings.units === 'imperial', diag: { ...this.diag } });
    void native?.riding({ on: false }).catch(() => undefined);
    this.screen({ brightness: -1, holdEdges: false });
    this.batteryFrom = undefined;
    if (keep && !wasPractice && record.samples.t.length > 0) {
      // The ride's highest readings set the instrument scales' tops for the rides that follow.
      this.update({ scaleRides: keepRideBests(this.settings.scaleRides, { at: Date.now(), pw: rideHigh('pw'), hr: rideHigh('hr'), spd: rideHigh('spd'), cad: rideHigh('cad') }) });
      await this.keepRide(record).catch(() => undefined);
    }
    resetRideScale();
    await clearLive().catch(() => undefined);
    this.practice = false;
    this.run = undefined; this.workoutNow = undefined; this.workout = undefined; this.runWaiting = false; this.runFrom = 0;
    // A practice ride leaves the route chosen, so the real ride can follow it; a real ride's end frees the next.
    if (!wasPractice) this.useRoute(undefined); else this.useRoute(this.route);
    this.sim = undefined;
    for (const [id] of PRACTICE_LIGHTS) this.lights.delete(id);
    this.units.get('practice-front')?.stop(); this.units.delete('practice-front'); this.cameras.delete('practice-front'); this.brakes.delete('practice-radar');
    this.vehicles = [];
    this.moment = startMoments();
    if (wasPractice) this.radarId = this.radarAt = undefined;
    // A fresh recorder, so nothing of this ride (or of a practice ride) carries into the next.
    this.rec = new Recorder(this.riderConfig());
    void this.applyScan();
    this.tell();
    return wasPractice ? { ...record, name: SIMULATED_RIDE } : record;
  }
}

/** What came of bringing in a file. */
export interface Brought { kind: 'route' | 'workout' | 'ride' | 'unknown'; id?: string; name: string; notes?: string[]; fault?: string; /** Routes taken from the folder's routes place. */ folder?: number; /** Handed over by another app. */ opened?: boolean; at: number }
const WEATHER_KEY = 'antogoWeather', SETUP_KEY = 'antogoSetupLast', SETUP_AT_KEY = 'antogoSetupAt';
/** A ride with its second-by-second detail cleared, its summary and laps kept. */
export const trimmed = (r: RideRecord): RideRecord => ({ ...r, trimmed: true, samples: Object.fromEntries(Object.keys(r.samples).map((k) => [k, []])) as unknown as RideRecord['samples'] });
const loadWeather = (): Weather | undefined => { try { return loadWeatherFrom(localStorage.getItem(WEATHER_KEY)); } catch { return undefined; } };
const dateWords = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

/** The practice ride's pretend lights: the pretend radar's tail light and a front light. */
export const PRACTICE_LIGHTS: Array<[string, LightMode[]]> = [['practice-radar', TAIL_MODES], ['practice-front', VUE_MODES]];
export const PRACTICE_LIGHT_NAMES: Record<string, string> = { 'practice-radar': 'Pretend radar', 'practice-front': 'Pretend front light' };
/** The pretend devices' own names, as a real device reports its name. */
export const PRACTICE_NAMES: Record<string, string> = { ...PRACTICE_LIGHT_NAMES, 'practice-power': 'Pretend power meter', 'practice-hr': 'Pretend heart-rate sensor', 'practice-watch': 'Pretend watch', 'practice-di2': 'Pretend Di2' };
/** The measures that go through the one-source rule, so a pretend device lists one only once it has sent it. */
const SOURCE_KINDS = ['hr', 'power', 'cadence', 'speed'];

export const hub = new Hub();
export { isNative };

// In a browser only, for taking pictures of screens that need devices.
if (!native && typeof window !== 'undefined') (window as unknown as { antogoHub: Hub }).antogoHub = hub;
// The pretend light with one control place, for the pictures in a browser (never in the iPhone app).
if (!native && typeof window !== 'undefined') (window as unknown as { antogoPretendLight: typeof PretendSettingsLight }).antogoPretendLight = PretendSettingsLight;
/** The practice ride's pretend devices that send readings, in the order they count as added. */
const PRACTICE_SOURCES = ['practice-power', 'practice-hr', 'practice-watch', 'practice-radar'];
