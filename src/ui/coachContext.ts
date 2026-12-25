import { forCoach, WITHHELD_LINE } from '../coach/gate';
import type { CoachContext } from '../coach/claude';
import { loadsOf } from '../engine/metrics';
import { fitnessFromRides, fitnessOn, missedThisWeek, plannedOn, readinessToday } from './derived';
import { coachPlan, recentNoteLines, recentWeeks, tomorrowLines, type ActivePlan } from './planService';
import { findWorkout, type AppData } from './store';

/**
 * The day as the coach's note and its answers are given it, from the rider's data through the coach's one gate for
 * Apple Health (coach/gate): without the rider's yes, its readings and activities are taken out, with the sessions they
 * completed, and fitness and readiness are worked out from what is left. In one place, so a test can hold it.
 */
export function coachContext(data: AppData, shares: boolean, date: string, active: ActivePlan | null): CoachContext {
  const given = forCoach(data, shares);
  const fitness = fitnessOn(fitnessFromRides(given.rides), date);
  const todayNote = data.dayNotes.find((n) => n.date === date);
  return {
    ...(given === data ? {} : { withheld: WITHHELD_LINE }),
    profile: data.profile!, date, fitness, readiness: readinessToday(given.wellness, fitness, date, loadsOf(given.rides)),
    todaySessions: plannedOn(given.planned, date, (id) => findWorkout(data.mine, id)?.kind ?? 'ride').flatMap((p) => {
      const workout = findWorkout(data.mine, p.workoutId);
      return workout ? [{ planned: p, workout, recorded: p.activityId ? given.rides.find((r) => r.id === p.activityId) : undefined }] : [];
    }),
    recentRides: given.rides, missedThisWeek: missedThisWeek(data.planned),
    riderNote: todayNote?.text, wellnessSetAside: !!todayNote?.badWellness && data.wellnessAll.some((w) => w.date === date),
    recentNotes: recentNoteLines(data.dayNotes.filter((n) => n.date !== date), date, 90),
    plan: coachPlan(active, date), tomorrow: tomorrowLines(given, date), recentWeeks: recentWeeks(given, date),
  };
}
