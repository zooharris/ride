// Core training types. The engine knows nothing about screens or storage.

export type Basis = 'power' | 'hr';

/** The numbers the first-run setup can leave unknown or estimated. */
export type UnsureNumber = 'ftp' | 'lthr' | 'maxHr' | 'weightKg';

export interface Profile {
  updatedAt?: string;       // set by the database on every write; drives the sync across devices
  /** When each number last changed (see profileMerge): devices merge the profile number by number, the later change winning. */
  changed?: Record<string, string>;
  /** Thresholds the rider removed on purpose, and when (see profileMerge): without a mark here, one that is missing is never taken as removed. */
  removed?: Record<string, string>;
  /**
   * When a number was really set, where its time in `changed` had to be made later for devices on older versions to take it
   * (see profileMerge, setTime). `stamp` is the time it explains; `atMost`: not known, only that it was no later than `at`.
   */
  setAt?: Record<string, { at: string; stamp: string; atMost?: true }>;
  name: string;
  ftp: number;          // watts
  /** The day the FTP last changed (YYYY-MM-DD), stamped by the database whenever it does. */
  ftpSetOn?: string;
  lthr: number;         // bpm, lactate threshold heart rate on the bike
  /** The day the threshold heart rate last changed (YYYY-MM-DD), stamped by the database whenever it does. */
  lthrSetOn?: string;
  maxHr: number;        // bpm
  /**
   * The max heart rate Antogo learned from the rider's recordings (15 Dec 2026), kept beside `maxHr` when it set it: while
   * the two are equal, the max heart rate in use is a learned one, and a number the rider typed, on any device, wins over
   * it when devices combine (see profileMerge). Typing any other number leaves them unequal. Builds before this one
   * carry it unread.
   */
  maxHrLearned?: number;
  /** Beats a minute; 0 while not known (24 Dec 2026). */
  restingHr: number;
  /**
   * The rider's zone tables. Each has a mode: 'pct' (shares of the threshold,
   * which move when the threshold changes) or 'abs' (watts or bpm, which stay
   * put). Both representations may be filled; the mode says which one is the
   * rider's. Absent: the standard shares.
   */
  powerZoneMode?: 'pct' | 'abs';
  /** Top of power zones 1..6 as whole percent of FTP. */
  powerZonePcts?: number[];
  /** Top of power zones 1..6 in watts. */
  powerZoneWatts?: number[];
  hrZoneMode?: 'pct' | 'abs';
  /** Top of heart-rate zones 1..6 as whole percent of the bike threshold. */
  hrZonePcts?: number[];
  /** Top of heart-rate zones 1..6 in bpm on the bike (zone 7 runs to max). */
  hrZoneTops?: number[];
  /** Threshold heart rate on foot (runs and walks), a few beats above the bike's for most people. Absent: the bike's. */
  footLthr?: number;
  footHrZoneMode?: 'pct' | 'abs';
  footHrZonePcts?: number[];
  /** Top of heart-rate zones 1..6 in bpm on foot. */
  footHrZoneTops?: number[];
  /**
   * Breathing (Step 4, 3 Nov 2026): the two breathing thresholds in litres of
   * air a minute, set by a Ramp Test ridden with a breathing strap or by hand,
   * and the breathing zone table: the tops of zones 1 to 4 (zone 5 open), as
   * whole percent of the second threshold ('pct', moving with it) or in L/min
   * ('abs'). Absent: no breathing zones yet. Not sent to Intervals.icu, which
   * has no breathing zones; carried between the rider's devices with the rest.
   */
  vt1Ve?: number;
  vt2Ve?: number;
  breathSetOn?: string;
  breathZoneMode?: 'pct' | 'abs';
  breathZonePcts?: number[];
  breathZoneTops?: number[];
  weightKg: number;
  birthYear?: number;
  /** Threshold run pace, seconds per kilometre (shown per mile or km by units). Optional: runs are by heart rate; pace is a hint. */
  thresholdPaceSec?: number;
  basis: Basis;         // default basis for new workouts
  /**
   * First-run setup without made-up numbers (13 Nov 2026): a number listed here is not the rider's own. With an
   * `estimate`, it is the app's estimate, shown marked as one ("estimate from your age"). Without, it is not known:
   * the stored figure is a stand-in kept for devices on older versions, and every reader gets 0 instead (engine/known). An entry
   * goes when the rider types the number, a test sets it, Intervals.icu supplies it, or (max heart rate) a recording
   * shows a higher one. Absent for every rider set up before: their numbers are theirs.
   */
  unsure?: Partial<Record<UnsureNumber, { estimate?: string }>>;
  /** What the rider said in setup about power: a power meter or smart trainer, or not. Absent: not asked (set up before). */
  hasPower?: boolean;
  /** What the rider said in setup about heart rate: a strap or a watch that reads it, or not. Absent: not asked. */
  hasHr?: boolean;
  /**
   * Step 5 (11 Nov 2026): "Ride by" set to Breathing. `basis` is then 'hr' (heart rate is the way on when breathing
   * can't be used, and how rides go to the Garmin until Step 6). Offered only to a rider with breathing zones.
   */
  preferBreath?: boolean;
  masters: boolean;     // masters recovery ratios in the plan builder
  /** The older single setting; kept in step with the two below. Read distance and weight through engine/units. */
  units: 'imperial' | 'metric';
  /** Distance, speed, pace and climbing (12 Nov 2026); absent for a rider set up before, who keeps `units`. */
  distUnits?: 'mi' | 'km';
  /** Weight (12 Nov 2026); absent for a rider set up before, who keeps `units`. */
  weightUnits?: 'lb' | 'kg';
  /** First day of the week on calendars, lists and printouts: 0 = Sunday, 1 = Monday. */
  weekStartsOn?: 0 | 1;
  /** 0 = Sunday .. 6 = Saturday; empty until the rider chooses (24 Dec 2026). */
  rideDays: number[];
  hoursPerWeek: number;
}

export interface WorkoutStep {
  kind: 'step';
  seconds: number;
  /** Intensity as a fraction of threshold: 0.88 = 88% of FTP or LTHR. */
  intensity: number;
  /** Optional upper bound for a range target; when set, intensity is the lower bound. */
  intensityHigh?: number;
  /**
   * No minimum: the rider may go as easy as they like, up to intensityHigh.
   * `intensity` then stays the effort expected for load estimates (recovery
   * steps are typically ridden around it) but nothing is enforced; the Garmin
   * gets a floor far below anything a moving rider produces.
   */
  noFloor?: boolean;
  label?: string;
  cadence?: number;
  /**
   * Lines the ride player shows during this step (9 Nov 2026, "the Library grows up", Part C). `at` is
   * seconds into the step, or before its end when negative; each line stays up until the next one or
   * the step's end. `rep` limits a line in a repeated set to one repetition ('last' for the final one).
   * Not sent to the Garmin, which shows the step's label as it always has.
   */
  cues?: Array<{ at: number; text: string; rep?: number | 'last'; kind?: CueKind; /** What it says in the road version, where that differs (steps joined there make the next effort longer). */ road?: string }>;
  /**
   * All out (12 Nov 2026, the ride design guide, section 6): no target. The player lets go of the trainer and the
   * rider pushes freely; a bike computer gets an open step. `intensity` is then only the stand-in a load estimate
   * uses (library/trains ALL_OUT_STANDIN), never shown or held as a target.
   */
  allOut?: boolean;
  /**
   * The middle of the target, when it is not halfway between its two ends (Build 2, 23 Dec 2026; engine/ranges): what
   * the trainer holds and planned load counts. Written on a ceiling step ("up to 55%", usually ridden at 50%).
   */
  mid?: number;
  /** Only on a ride as shown (engine/ranges rideVersion), never stored: the range in this rider's watts, the least width kept. */
  watts?: [low: number, high: number];
  /** Only on a ride as shown (engine/ranges, isMeasured): the effort a test takes its number from. No target; the player lets go of the trainer, and a file leaves the step open. */
  letGo?: boolean;
  /** Only on such an effort as shown, where the test is written with a range (the 20-minute FTP tests): it is a guide, where a rider whose FTP is right will ride, and never a target (24 Dec 2026). */
  guide?: boolean;
  /** Only on a ride as shown (engine/ranges, withMarks): too short for heart rate to follow, so it has no target in beats per minute. */
  noBpm?: boolean;
  /** Only on a ride as shown: a test's set watts, shown as the one number the trainer holds and judged in its range. */
  single?: boolean;
  /**
   * The Ramp Test for a rider whose FTP is not known (24 Dec 2026): the step is this many watts, and a share of nothing.
   * `intensity` then only gives its height in a drawing; no zone, percentage, load or heart rate is said of it.
   */
  fixedWatts?: number;
}

/**
 * The five kinds of written cue (12 Nov 2026, the ride design guide, section 11): why this effort matters, what to
 * focus on, a word at the hard point, what comes next, and a short lesson in an easy spell.
 */
export type CueKind = 'why' | 'focus' | 'hard' | 'next' | 'lesson';

export interface WorkoutRepeat {
  kind: 'repeat';
  times: number;
  steps: WorkoutStep[];
  label?: string;
}

export type WorkoutBlock = WorkoutStep | WorkoutRepeat;

export type Family =
  | 'recovery' | 'endurance' | 'tempo' | 'sweetspot'
  | 'threshold' | 'vo2max' | 'anaerobic' | 'test';

export type Phase = 'base' | 'build' | 'peak' | 'taper' | 'any';

export type SessionKind = 'ride' | 'strength' | 'mobility' | 'walk' | 'run' | 'other';

/** One exercise in a strength or mobility session, with what to do and why. */
export interface Exercise {
  name: string;
  sets?: number;
  reps?: string;            // "8–10", "6 per side"
  holdSeconds?: number;     // for stretches and holds
  load?: string;            // "leave 2 reps in reserve", "bodyweight", "15–25 lb pack"
  cue: string;              // one line on how to do it
  why?: string;             // what it does for a cyclist
  equipment: Equipment[];
}

export type Equipment = 'bodyweight' | 'dumbbells' | 'kettlebell' | 'bench' | 'band' | 'barbell' | 'pullup-bar' | 'dip-bars' | 'treadmill' | 'outdoor-walk' | 'trainer';

export interface WalkSpec {
  minutes: number;
  /**
   * The heart-rate band as zone positions on the rider's foot table (see engine/foot.ts):
   * 2.0 is the bottom of zone 2, 3.0 its top. zoneLow at or below 1 means no minimum.
   */
  zoneLow?: number;
  zoneHigh?: number;
  /** Older walks: the band as a share of max heart rate; 0 low means no minimum. Still honoured; new walks use zones. */
  hrLow?: number;
  hrHigh?: number;
  packKg?: number;          // weighted pack, if any
}

/** One step of a run: time, a heart-rate band by name (zones on the foot table), and optionally repeats with a recovery. */
export interface RunStep {
  seconds: number;
  band?: 'walk' | 'easy' | 'steady' | 'tempo' | 'hard';
  recoverBand?: 'walk' | 'easy' | 'steady' | 'tempo' | 'hard';
  label?: string;
  repeat?: number;
  recoverSeconds?: number;
  /** Older runs: bands as shares of max heart rate. Still honoured; new runs use band names. */
  hrLow?: number; hrHigh?: number; recoverLow?: number; recoverHigh?: number;
}
export interface RunSpec { steps: RunStep[]; where?: 'outdoor' | 'treadmill' }

/** What a strength session trains, apart from the muscles (30 Oct 2026). */
export type StrengthQuality = 'heavy' | 'power' | 'endurance' | 'stability';
/** How much of it: Foundation 3 × 10–12 moderate, Build 4 × 6–8 heavier, Maintain 2 × 8 at Build weights, Light 2 × 10 light. */
export type StrengthDose = 'foundation' | 'build' | 'maintain' | 'light';
/** Legs and trunk, or upper body and posterior chain, or the whole body. */
export type StrengthFocus = 'legs' | 'upper' | 'full';

export interface Workout {
  updatedAt?: string;
  /** The descriptive form of a named library ride ("Sweet Spot 3 × 12"); the name itself is a place. */
  subtitle?: string;
  id: string;
  name: string;
  /** Rides have blocks; strength and mobility have exercises; walks have a walk spec. */
  kind: SessionKind;
  family: Family;
  purpose: string;          // one paragraph, what it does for you
  physiology?: string;      // what it targets
  phases: Phase[];
  /** Which bases this workout works on. Short VO2max and sprint work is power-only. */
  bases: Basis[];
  /** Where it is meant to be ridden. Outdoor rides carry a long warm-up and finish in zone 2; indoor ones are compact. */
  setting: 'outdoor' | 'indoor' | 'any';
  blocks: WorkoutBlock[];   // empty for non-ride sessions
  exercises?: Exercise[];
  walk?: WalkSpec;
  run?: RunSpec;
  /** Rough training stress for non-ride sessions (rides compute theirs from the blocks). */
  estimatedTss?: number;
  /** Planned effort for strength sessions, 1–10 (RPE); drives the estimate. */
  effort?: number;
  /** Intended duration for non-ride sessions. */
  minutes?: number;
  source: 'library' | 'mine' | 'generated';
  /** Ridden only in the ride player on a trainer: never sent to the Garmin (a Garmin workout is a fixed list of steps; it can't run until you fail). */
  trainerOnly?: boolean;
  /** A fitness test whose recording the app turns into results (FTP, VO2max, threshold heart rate). */
  test?: 'ramp' | '20min' | 'stc' | 'lthr';
  /**
   * A Library strength session's quality, focus and equipment (30 Oct 2026). `dose` is set on the copy
   * a plan or the rider puts on the calendar; the Library's own session carries none and is shown at
   * whatever level the rider picks.
   */
  strength?: { quality: StrengthQuality; focus: StrengthFocus; needs: Equipment[]; dose?: StrengthDose };
  /** For a calendar copy of a Library session: the Library session it came from. */
  libraryId?: string;
  /** What it is for, how long, how hard, and how it rides outdoors (9 Nov 2026): set on every Library workout; see library/tags.ts. */
  tags?: import('../library/tags').StoredTags;
  /** Skills the ride teaches (12 Nov 2026, the ride design guide, section 12). */
  skills?: import('../library/trains').Skill[];
  /** One or two sentences on why its efforts come in the order they do (the guide, section 5). */
  why?: string;
  /** In a family: what this level changes from the one before ("one more VO2max effort"). */
  levelChange?: string;
  /**
   * The ride's road version written out in full, for a ride the rule for the road (engine/ranges rideVersion) does not
   * suit, such as one with timed bursts. Left out, the road version is worked out from `blocks`, the trainer version.
   */
  road?: WorkoutBlock[];
  /** Set only on a ride as shown (engine/ranges rideVersion), never stored: which version it is, and for which FTP. */
  shown?: import('./ranges').RideShown;
  /** Why a ride has no outdoor version, in plain words (its drills are not safe or not possible on a road). */
  indoorWhy?: string;
}

export interface WorkoutStats {
  seconds: number;
  tss: number;
  intensityFactor: number;
  dominantZone: number;     // 1..7
  zoneSeconds: number[];    // index 0 = Z1
}

/** A workout placed on a date. */
export interface PlannedWorkout {
  updatedAt?: string;
  id: string;
  date: string;             // YYYY-MM-DD local
  workoutId: string;
  basis: Basis;
  status: 'planned' | 'sent' | 'completed' | 'missed';
  icuEventId?: number;
  /** The day it was last sent to Intervals.icu (13 Nov 2026), for "Sent to Intervals.icu, Fri, Nov 13." */
  sentOn?: string;
  activityId?: string;
  note?: string;
  /** A ride started from the Library, not from the calendar, made this entry for itself (24 Dec 2026): done, but never planned. */
  extra?: boolean;
  /** Set when a plan put this on the calendar; hand-added sessions have none. */
  planId?: string;
  /** The plan's name when it was put here, so a plan record lost to a sync can be rebuilt under its real name. */
  planName?: string;
  /** The rider replaced or moved this plan session by hand; the re-check may suggest changes but never applies them unasked. */
  userEdited?: boolean;
  /** When a session was moved here, the date it came from. */
  movedFrom?: string;
  /**
   * When the rider last moved it (9 Dec 2026), so a copy on another device that has not yet heard of the move, and
   * has since only been marked missed there, cannot take it back (data/devicesync moveWins).
   */
  movedAt?: string;
  /**
   * When the rider last replaced its workout (10 Dec 2026), so a copy on another device that has not yet heard of the
   * replacement, and has since only been marked missed there, cannot take it back (data/devicesync replaceWins).
   */
  replacedAt?: string;
  /**
   * Done on a different day from the one planned (13 Nov 2026): the session moved to the day its recording was made
   * (`date`), and this is the day it was planned for. Undoing the match puts it back here. See sync/doneDay.ts.
   */
  plannedFor?: string;
  /** Why the plan put this session here, in one plain sentence (30 Oct 2026); hand-added sessions have none. */
  reason?: string;
  /** For sessions logged in the app (strength, mobility, walks): how it felt, 1..10. */
  rpe?: number;
  loggedSeconds?: number;
  /** The distance the rider typed for a run logged by hand, in meters. */
  loggedDistanceM?: number;
  /** The manual activity the app created in Intervals.icu when the session was logged by hand; the only activity an undo may delete. */
  manualActivityId?: string;
  /** Recordings the rider said were not this session ("Not this session"); never matched to it again. */
  notActivityIds?: string[];
  /** When the app relabelled the matched recording's type in Intervals.icu, what it was before, so an unmatch can put it back. */
  relabelled?: { activityId: string; from: string };
  /** What was actually done, captured from the plan when the session became done and editable by the rider. */
  done?: DoneRecord;
  /** The rider matched the recording to this session by hand; the automatic rules never undo it. */
  matchedByHand?: boolean;
  /** When the rider undid a hand-logged completion: an explicit choice that outranks a completion another device still holds. */
  undoneAt?: string;
  /**
   * A ride with an outdoor version (10 Nov 2026): where the rider will ride it, as they chose on its page. Absent: the
   * plan's setting for the weekday decides (library/sendWhere.ts). `sentWhere` is the version on the Garmin now.
   */
  where?: 'outdoor' | 'trainer';
  sentWhere?: 'outdoor' | 'trainer';
  /** Sent to the Garmin "by breathing" (Step 6, 11 Nov 2026): power targets from the watts the rider's breathing zones match. `sentBasis` is then 'power'. */
  sentBreath?: boolean;
  /** Ridden by breathing in the player (Step 5, 11 Nov 2026); `basis` then says how it was sent or would be judged without breathing. */
  rodeByBreath?: boolean;
  /** The basis the copy on the Garmin was sent with (10 Nov 2026), so a later switch on the page can offer Send again. */
  sentBasis?: Basis;
}

/** One exercise as done: the plan's by default, then whatever the rider corrects. */
export interface DoneExercise {
  name: string;
  /** Library id (strength or mobility) when known, so "last time" finds it under a renamed copy too. */
  exerciseId?: string;
  sets?: number;
  reps?: string;
  holdSeconds?: number;
  /** As entered, in the unit shown at the time. */
  weight?: number;
  unit?: 'lb' | 'kg';
  skipped?: boolean;
  cue?: string;
  why?: string;
  equipment?: Equipment[];
}

/**
 * The rider's own edits to a recorded activity, kept by the app (activities
 * themselves are re-downloaded from Intervals.icu on every Sync, so edits live
 * here and are applied each time). Synced across devices with the calendar.
 */
export interface ActivityEdit {
  updatedAt?: string;
  id: string;               // the activity's Intervals.icu id
  date: string;             // the activity's date, so "last time" can order unplanned records
  /** What it really was, when the device's type was wrong. */
  kind?: SessionKind;
  /** Left out of training load: fitness, fatigue and the plan's view of the week. */
  excluded?: boolean;
  /** What was done, for an activity no planned session covers. */
  done?: DoneRecord;
  rpe?: number;
  /** Made by the Antogo ride player (uploaded from a ride on the trainer). Only such activities may ever be deleted by the Garmin rule. */
  source?: 'veloiq';
  /** Ridden on a simulated trainer or sensor, for practice (engine/practice). */
  practice?: boolean;
  /** The rider chose to keep Antogo's recording over the Garmin's: the Garmin rule leaves it alone. */
  keepVeloiq?: boolean;
  /** Ridden with a breathing strap (its name): every device reads the breathing back for the activity's page. */
  breathSensor?: string;
  /** A Garmin ride's breathing against the rider's normal (2A): the strap's offset that day; never shown. */
  breathOffset?: number;
  /**
   * On Antogo's recording (Step 3 Part 2, 2B): the Garmin recorded the same ride without breathing, so the
   * rider chooses which to keep. Until then the Garmin's is left out of training load so the ride counts once.
   */
  choice?: { garminId: string; since: string };
  /** On the Garmin's recording: Antogo's copy of the same ride was removed in its favour. */
  replaced?: { name: string; at: string; playerActivityId?: string; recordingId?: string };
  /**
   * Corrections (22 Nov 2026, "an activity you can correct"). The recording itself is never changed: each of these is
   * laid over it whenever the activity is worked out, so it survives a sync, a restore and a move to another device,
   * and taking one away puts the activity back as it was.
   */
  /** The FTP this ride alone is scored with. */
  ftp?: number;
  /** The threshold heart rate this activity alone is scored with (the bike's or on foot, as the activity is). */
  lthr?: number;
  /** The power is left out: a power meter that read wrong. Scored from heart rate; out of the power curve and records. */
  noPower?: boolean;
  /** The heart rate is left out: a strap that glitched. Out of the heart-rate records. */
  noHr?: boolean;
  /** When it really started, the rider's local time as "YYYY-MM-DDTHH:MM:SS". */
  start?: string;
  /** The part kept, in seconds from the start of the whole recording. */
  trim?: { from: number; to: number };
}

/** The record of a done strength, mobility or walk session. Rides have none: the device's data is the record. */
export interface DoneRecord {
  exercises?: DoneExercise[];
  walk?: { minutes: number; packKg?: number };
  /** Set when the rider edits it; absent means "assumed done as planned". */
  editedAt?: string;
}

/** A completed activity from the watch or computer (ride, walk, strength session), as stored locally after sync. */
export interface Ride {
  id: string;               // Intervals.icu activity id
  date: string;             // YYYY-MM-DD local
  startTime: string;        // ISO local
  name: string;
  type: string;             // Intervals.icu activity type: Ride, VirtualRide, Walk, Hike, WeightTraining, Yoga, ...
  sport: SessionKind;       // what the app treats it as
  seconds: number;          // the duration the app uses: moving time for rides (and runs), elapsed time for walks, strength and mobility
  movingSeconds?: number;   // as the device judged it; a watch on a still arm (treadmill, phone in hand) under-counts it
  elapsedSeconds?: number;  // start to finish
  /**
   * The time its timer ran, where its file says and some of it was stopped; since 24 Dec 2026, for an activity brought in
   * from then on. Average heart rate leaves the stops out, so a load worked out from it does too (syncService). Not
   * `movingSeconds` from a data service, which is a watch's guess from the movement of an arm.
   */
  timerSeconds?: number;
  distanceM?: number;
  elevationM?: number;
  tss?: number;             // as computed by the engine
  icuLoad?: number;         // Intervals' own load, for reference
  normalizedPower?: number;
  averagePower?: number;
  intensityFactor?: number; // a fraction of FTP (0.84), known only for rides with power
  averageHr?: number;
  maxHr?: number;
  /**
   * Antogo's metrics (Build 1, Stage 1, 22 Dec 2026), beside the conventional figures above. Read them through
   * engine/metrics, which gives the family the rider chose. `effectiveLoad` is there only when the activity has a
   * second load: one scored by heart rate, a walk or a strength session has the one load, `tss`, in both families.
   */
  effectivePower?: number;
  effectiveIntensity?: number;
  effectiveLoad?: number;
  /** Carbohydrate used by Antogo's own estimate, from Effective Intensity. */
  effectiveCarbsG?: number;
  /**
   * Where Effective Power came from: the ride's recording, the data service's second-by-second data, or the ride's two
   * totals ('summary'). 'load': nothing to work it out from, so the ride's conventional load counts in Effective totals.
   */
  effectiveFrom?: 'recording' | 'stream' | 'summary' | 'load';
  /** The data service was asked for this ride's second-by-second data and has none (not asked again). */
  effectiveTried?: boolean;
  /** Which version of the calculation gave the figure from the data service's second-by-second data (sync/ownService, STREAM_VERSION). */
  streamV?: number;
  /** Left out of training load by the rider: what `effectiveLoad` would have been, beside `uncountedTss`. */
  uncountedEffective?: number;
  /** How `tss` was arrived at: 'power', 'heart-rate', Intervals.icu's own load, or a duration estimate (no power, no heart rate). 'waiting': power or heart rate was recorded, but neither the FTP nor the threshold heart rate it would be scored against is known yet, so there is no `tss`. */
  tssBasis?: 'power' | 'heart-rate' | 'intervals' | 'estimate' | 'effort' | 'log' | 'waiting';
  /** Made from a session the rider logged by hand, not from a recording (ui/handLog): counted as training, never a record and never evidence for a threshold. Never stored. */
  log?: boolean;
  /** Not training: a "ride" at car speed, a recording too short to mean anything, or a practice ride on a simulated trainer (engine/practice). Counts 0 and is hidden from lists. */
  notTraining?: 'drive' | 'trivial' | 'practice';
  averageCadence?: number;
  averageSpeedMs?: number;
  averageTempC?: number;
  efficiencyFactor?: number;
  decoupling?: number;
  powerZoneSeconds?: number[];
  /** Intervals.icu's sweet-spot time: a band straddling zones 3 and 4, already counted inside them, so never a zone of its own. */
  sweetSpotSeconds?: number;
  hrZoneSeconds?: number[];
  ftpAtRide?: number;
  /** The FTP set on the device the day of the activity, from its file, when the file says. */
  ftpDevice?: number;
  /**
   * Brought in from a file since 24 Dec 2026: scored only with an FTP known for its own day (the history's entry in force
   * that day, or the one in its file). A ride older than the history whose file says none has no intensity, and no load
   * from power, until the rider says what their FTP was. Rides from before keep what they were scored with.
   */
  scoreByDay?: boolean;
  /** The FTP the data service had on record for the activity's day. */
  ftpService?: number;
  /** Which of the two `ftpAtRide` was, before Antogo kept its own FTP history (22 Nov 2026). No longer read. */
  ftpFrom?: 'device' | 'service';
  /** Its kept file was read and holds no second-by-second recording (the working-out's version when that was found), so it is not read again each time. */
  noRecV?: number;
  /** The threshold heart rate the activity was scored with: the entry of Antogo's history in force on its day, or the rider's own for it. */
  lthrAtRide?: number;
  /**
   * What a correction took off the activity, kept so taking the correction away puts it back even when no recording
   * is here to work it out from again: the power or heart-rate numbers left out, the start as recorded, and the
   * totals of the whole recording under a trim. This device only.
   */
  setAside?: { power?: Partial<Ride>; hr?: Partial<Ride>; start?: { date: string; startTime: string }; whole?: Partial<Ride> };
  eftp?: number;            // Intervals.icu's FTP estimate from this ride, if it made one
  pairedEventId?: number;
  /** Left out of training load by the rider: `tss` is 0 and this is what it would have been. */
  uncountedTss?: number;
  /** The activity's description in Intervals.icu (the app writes its record there when it is empty). */
  description?: string;
  // More per activity (11 Nov 2026), each only when the data service carries it for this activity.
  /** Energy burned, kcal, as the device or Intervals.icu worked it out. */
  calories?: number;
  /** Mechanical work done at the pedals, kJ. */
  workKj?: number;
  /** Work done above FTP, kJ. */
  workAboveFtpKj?: number;
  /** Normalized power over average power: how uneven the effort was (1.00 is perfectly steady). */
  variabilityIndex?: number;
  maxSpeedMs?: number;
  /** Time spent not pedalling. */
  coastingSeconds?: number;
  elevationLossM?: number;
  /** The effort the rider rated in Intervals.icu, 1 to 10. */
  rpe?: number;
  /** Carbohydrate used, grams, as Intervals.icu estimates it. */
  carbsUsedG?: number;
  /** Peak STC use (Build 1, Stage 3): the deepest the rider's STC was drawn down, as a share of it; and the most work above FTP in one unbroken effort, joules. For a rider with an STC test. */
  peakStc?: number;
  stcEffortJ?: number;
  /** The STC those were worked out with (engine/stc, stcSig). */
  stcSig?: string;
  /** Weather on the ride, from Intervals.icu: air temperature, how it felt, wind speed (m/s), share of the ride into a headwind (%). */
  weatherTempC?: number;
  feelsLikeC?: number;
  windMs?: number;
  headwindPct?: number;
  /** What recorded it. */
  device?: string;
  /** Stage 1 (22 Nov 2026): the numbers were worked out by Antogo from the recording. */
  ownNumbers?: boolean;
  /** Carbohydrate used is Antogo's own estimate, not the data service's. */
  carbsEstimated?: boolean;
  /** Where the activity came from when it is not the data service: a file the rider brought in. */
  source?: 'file';
  /** A file the app fetched for the rider rather than one they picked: from Garmin, with their personal key (23 Nov 2026). */
  via?: 'garmin';
  /** The start as a moment in time (UTC, ISO), when known: what tells one activity from another across time zones. */
  startUtc?: string;
  /** `startUtc` was read from the activity's own file, so it is exact. One from anywhere else is a hint only. */
  startFromFile?: boolean;
  /** The share of the time ridden that has power (0 to 1), from the recording: under 1 when the power meter dropped out. */
  powerCoverage?: number;
  /**
   * Read from Apple Health (11 Dec 2026): the app or device that wrote it there ("Apple Watch", "Oura"). Such an
   * activity is brought in as a file Antogo makes from the workout, and never leaves this device in the folder's rides,
   * a backup's activities or anything else an older copy of Antogo reads.
   */
  health?: string;
  /**
   * Figures this activity lacked that were filled in from the same workout in Apple Health (24 Dec 2026), as they were
   * filled. A figure that no longer reads the same is the activity's own again. See data/healthFill.
   */
  healthFill?: { averageHr?: number; calories?: number };
}

export interface Wellness {
  date: string;
  hrv?: number;
  restingHr?: number;
  sleepSeconds?: number;
  sleepScore?: number;
  /** Average heart rate while asleep (bpm), when the watch sends it. */
  avgSleepingHr?: number;
  /** Breathing rate overnight (breaths per minute), when the watch sends it. */
  respiration?: number;
  weightKg?: number;
  // More each day (11 Nov 2026), each only when the data service carries it.
  /** Blood oxygen overnight, %. */
  spO2?: number;
  steps?: number;
  /** The watch's or ring's own VO2max estimate, ml/kg/min. */
  vo2max?: number;
  /** The watch's or ring's own readiness score, 0 to 100. Shown beside the app's; never used in it. */
  deviceReadiness?: number;
  /** HRV as SDNN (ms), beside the usual rMSSD, when sent. */
  hrvSdnn?: number;
  bodyFatPct?: number;
  /**
   * Where each reading of the day came from (11 Dec 2026, Sources): by kind of reading ('sleep', 'hrv', ...) or by
   * field for the rest, the id of its source (data/sources). This device only: never in the folder's `days` or a backup's
   * wellness, which an older copy of Antogo reads.
   */
  from?: Record<string, string>;
}

/**
 * The rider's own word on a day: a note for the coach, and whether the
 * wellness numbers recorded for that day can be trusted (a watch left out of
 * sleep mode, a night in a hotel). A distrusted day is left out of readiness and
 * of every average the assessment builds.
 */
export interface DayNote {
  date: string;             // YYYY-MM-DD local; sleep and HRV for the night are on the morning's date
  text?: string;
  badWellness?: boolean;
  updatedAt?: string;
}

export interface DayLoad {
  date: string;
  tss: number;
}

export interface Fitness {
  date: string;
  ctl: number;
  atl: number;
  tsb: number;
}
