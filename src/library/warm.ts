import { plannedPower } from '../engine/workout';
import { LIBRARY } from './workouts';

/**
 * Every Library ride's planned figures, worked out ahead while nothing else is going on (Build 1, Stage 2), so the first
 * look at the Library waits for none of them: a few rides at a time, kept for as long as the app is open.
 */
let started = false;
export function warmLibrary(): void {
  if (started) return;
  started = true;
  let i = 0;
  const some = () => {
    const until = performance.now() + 8;
    while (i < LIBRARY.length && performance.now() < until) { if (LIBRARY[i].kind === 'ride') plannedPower(LIBRARY[i].blocks); i++; }
    if (i < LIBRARY.length) setTimeout(some, 30);
  };
  setTimeout(some, 1500);
}
