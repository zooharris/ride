/**
 * Cockpit rides on the road, so it always takes a workout's road version (Build 2, 23 Dec 2026): the wider ranges, never
 * under 20 watts, with steps too alike to tell apart on a road joined into one. That holds whatever the workout is, a
 * Library ride, one from the calendar, one sent to this phone or a file, and whichever version Antogo sends elsewhere.
 * The rule itself is Antogo's own (cycling/engine/ranges); a workout is kept as it came and turned here when it is used.
 */
import type { Profile, Workout } from '../cycling/engine/types';
import { rideVersion } from '../cycling/engine/ranges';
import { buildTimeline, type TimelineStep } from '../cycling/player/timeline';

/** The workout as it is ridden here. Asking again, or giving one already turned, costs nothing. */
export const roadRide = (w: Workout, profile: Pick<Profile, 'ftp'>): Workout => rideVersion(w, 'outdoor', profile.ftp > 0 ? profile.ftp : 0);
/** Its steps in riding order, each with its range. */
export const roadSteps = (w: Workout, profile: Profile): TimelineStep[] => buildTimeline(roadRide(w, profile), profile);
