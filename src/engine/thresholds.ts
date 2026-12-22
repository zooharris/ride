/**
 * The table of thresholds added with the cleaned-up interface (brief of 5 Dec 2026, section 14). Every number the ride
 * screens judge by is here, by name, so it can be tuned after a test ride without touching anything else. Older tables
 * (CLIMB, RADAR, ALERT, GUIDE and the rest) keep their own numbers where they always were.
 */
export const THRESHOLDS = {
  /** Workout: a step is judged by its average power for this many seconds, then by its Effective Power (its weighted power, under conventional metrics). A step this
   *  short or shorter is judged by its average throughout. */
  workoutWeightedAfterS: 30,
  /** Workout, under Antogo's metrics: the 60-second delay of the step's Effective Power starts at the step's average over
   *  this many seconds, its first 30 (Fable's ruling, 22 Dec 2026). Started at the step's first reading instead (1), a
   *  rider who takes a few seconds to come up to the target reads well under it for minutes (workoutTone.test.ts shows both). */
  stepDelayStartS: 30 as number,
  /** Workout: how far the step so far is outside the target range, as shares of the target, at each change of the
   *  tile's color (spring green, amber, burnt orange; beyond the last, crimson). */
  workoutBands: [0.03, 0.06, 0.1] as const,
  /** Live power is smoothed over this many seconds wherever it is the big number. */
  livePowerS: 3,
  /** A finger that moves this far (CSS points) after touching down is a swipe, never a press. */
  swipeNotPressPx: 10,
  /** End ride needs the finger held still on the button this long. */
  holdToEndMs: 1500,
  /** A lap's strip, with Undo, stays this long. */
  lapStripMs: 5000,
  /** A double-tap's two taps must come within this long of each other. */
  doubleTapMs: 350,
  /** The steps sheet closes when the list, scrolled to its top, is pulled down this far (points). */
  sheetPullClosePx: 60,
  /** The route ahead is trimmed to where the rider is each time they have gone this far along it (metres). */
  routeTrimM: 20,
  /** How often a still picture of the live map is kept, for the copy of its page seen while going round (ms). */
  mapSnapMs: 4000,
  /** One source per measure: the device in use may be silent this long (milliseconds) before the next takes over; the
   *  strip saying so stays this long. */
  sourceSilentMs: 5000, sourceNoteMs: 6000,
  /** The height chart on the activity and route pages (brief of 7 Dec, 2.3): where its colors change (gradient, per
   *  cent): under 3, 3 to 6, 6 to 9, and 9 and up. Level and downhill take the lowest band's color. */
  elevationBands: [3, 6, 9] as const,
  /** A touch on a list row is a tap only within this much travel (points), and not while the list is moving: within
   *  listSettleMs of the list last scrolling when the finger lands, or listAfterScrollMs when it lifts. The mouse
   *  events a phone makes up after a touch are ignored for listMouseAfterTouchMs. */
  listTapSlopPx: 10, listSettleMs: 120, listAfterScrollMs: 80, listMouseAfterTouchMs: 800,
  /** A paused ride starts again by itself once the rider has been riding this fast (metres a second, 5 mph) for this
   *  many seconds in a row. */
  resumeRidingOffMps: 2.2,
  resumeRidingOffS: 3,
  /** A radar that connects and drops this many times in a row is told to be paired again. */
  radarDropsBeforePairing: 3,
  /** Battery saver (brief of 9 Dec): it is offered once a ride when the phone's battery, unplugged, drops below this
   *  share of charge; it never comes on by itself. */
  saverBelow: 0.3,
  /** The battery saver's offer stays up this many seconds of being seen (time hidden behind another strip or alert does
   *  not count) unless the rider answers it first. */
  saverOfferS: 60,
  /** With the battery saver on, the ride screen dims after this many seconds without a touch, to at most this
   *  brightness (0 to 1), and brightens at a touch. */
  saverDimAfterS: 15, saverDimLevel: 0.12,
  /** With the battery saver on, the live map is moved at most this often (milliseconds), not at every fix. */
  saverMapEveryMs: 5000,
  /** The climb picture's colors change at these gradients (percent): green, yellow, orange, red; steeper is violet. */
  climbSteepness: [3, 6, 9, 12] as const,
  /** Instrument scales: room left above the rider's best, as a share of it. */
  scaleRoomAbove: 0.1,
  /** Music: after the rider moves the volume bar, the bar keeps the rider's setting this long while the phone catches
   *  up, then follows the phone again (headphone buttons included). */
  musicVolumeHoldMs: 2500,
  /** Music: the phone counts as agreeing with the rider's setting within this share of full volume. */
  musicVolumeAgree: 0.03,
  /** A route's page (7 Dec): a route is a loop when its end is this close to its start (metres). */
  routeLoopM: 250,
  /** The height chart's scale, one rule for routes and rides (brief of 7 Dec, 2.3): its height range is never less than
   *  chartMinRangeFt (chartMinRangeM, its metric equivalent, for a metric rider), so a flat ride looks flat; otherwise
   *  it is chartRangeOverRide times the ride's own range. This share of the range is kept under the low point. */
  chartMinRangeFt: 150, chartMinRangeM: 45, chartRangeOverRide: 1.15, chartRoomUnder: 0.18,
  /** A ride's heights are charted only when it is at least this long (metres) and this share of its points have a
   *  height; they are smoothed over this far either side (metres), as a route's are. */
  chartRideMinM: 200, chartRideEleShare: 0.5, chartRideSmoothM: 60,
  /** A ride's samples closer than this along the ride (metres) are one point on its chart (a stop is one point). */
  chartRidePointM: 3,
  /** A ride with fewer chart points than this gets no chart. */
  chartRideMinPoints: 10,
  /** A ride's climbing on its chart counts a rise once it passes this many metres (as on a route). */
  chartClimbStepM: 2,
  /** A finger on a ride's chart reads its speed, power and heart rate averaged over this many seconds around the point. */
  chartReadoutAvgS: 5,
  /** The gradient on the chart and in its readout is measured over this far (metres). */
  routeGradeOverM: 100,
  /** The usual pace for the time estimate: the middle of the rider's last rides this long or longer (metres, seconds). */
  usualPaceRides: 20, usualPaceMinM: 5000, usualPaceMinS: 600,
  /** Arrows on the route's map: about one for each this far, at least and at most these many. */
  routeArrowEveryM: 1500, routeArrowsMin: 3, routeArrowsMax: 8,
  /** "Mostly flat" and "rolling" go by climbing per kilometre (metres) and the steepest stretch (per cent). */
  routeFlatPerKmM: 8, routeFlatSteepest: 10, routeRollingPerKmM: 15,
  /** Heights are read every this far along the route for its page (metres), at most this many times; a gradient over
   *  less than this far is taken as level (metres). */
  routeSampleM: 20, routeSamplesMax: 600, routeGradeMinM: 10,
  /** The start counts as "here" when you are this close to it (metres). */
  routeHereM: 150,
  /** Each arrow on the map points along the route from this many points behind it to this many ahead. */
  routeArrowAimPts: 3,
  /** The chart is drawn from this many points, with at most this many distance marks along the bottom. */
  routeChartPoints: 300, routeChartTicksMax: 5,
  /** The map's one rule for line thickness (brief of 7 Dec, 1.4): the route, the road ridden and their edges are full
   *  thickness at mapLineFullZoom and above, and thin steadily to mapLineThinFactor of it at mapLineThinZoom and below. */
  mapLineFullZoom: 15, mapLineThinZoom: 12, mapLineThinFactor: 0.5,
  /** A route's small picture in the lists (the thumbnail) draws its streets at this share of their usual strength, so the
   *  line is the subject (brief of 7 Dec, 1.5; since 9 Dec the thumbnail alone is quiet). */
  mapThumbRoadFade: 0.55,
  /** Street names by road (brief of 9 Dec, 2.4), on every map that names streets: main roads (primary, trunk, motorway)
   *  are named from this zoom, middle roads (secondary, tertiary) from the next, and every other street from the last. */
  mapNameMainZoom: 11, mapNameMiddleZoom: 12.5, mapNameSmallZoom: 14,
  /** 3D buildings (brief 1.7): drawn at this many times their real height so houses read, and a building with no height
   *  in the tiles is taken as this tall (metres). */
  mapBuildingHeightScale: 1.7, mapBuildingDefaultM: 6,
  /** The 3D map (brief 1.7): how far the live ride map tilts toward the road ahead (degrees from straight down; the
   *  board used 55). The map allows tilting at least this far. */
  map3dPitchDeg: 55,
  /** A zoom button's target counts as reached when the map is within this much zoom of it. */
  mapZoomReachedTol: 0.01,
  /** How solid the 3D map's standing buildings are (1 is fully opaque). */
  mapBuildingOpacity: 0.96,
  /** Saving a ride to Apple Health (brief of 9 Dec, part 4): a heart-rate sample at most this often (seconds); the
   *  distance in pieces of this many seconds, so Health can chart it; and a stop (paused, or standing still) counted as
   *  a pause in Health once it lasts this long (seconds). */
  healthHrEveryS: 5, healthDistEveryS: 60, healthPauseMinS: 5,
} as const;
