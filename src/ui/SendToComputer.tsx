import { useEffect, useState } from 'preact/hooks';
import { BIKE_COMPUTER_NAME, isBikeComputer } from '../appName';
import { folderState } from '../data/folderSync';
import { sendToComputer, sentNow, unsend } from '../data/marks';
import { stepSoon } from '../data/inStep';
import { credentials } from '../sync/syncService';
import { toast } from './Toast';

/**
 * A workout put on the bike computer's list without a day on the calendar (3 Dec 2026). The list travels through the
 * rider's folder. The button is there only when this device is kept in step through a folder AND a copy of the bike
 * computer has joined that same folder (5 Dec 2026, Todd's rule): a rider without the bike computer never sees it.
 */
export function SendToComputer({ workoutId, name }: { workoutId: string; name: string }) {
  const [state, setState] = useState<{ joined: boolean; on: boolean } | null>(null);
  const load = () => { void Promise.all([folderState(), sentNow()]).then(([f, s]) => setState({ joined: !!f.joined && !!f.devices?.some((d) => isBikeComputer(d.id)), on: s.some((x) => x.id === workoutId) })).catch(() => setState(null)); };
  useEffect(load, [workoutId]);
  if (!state?.joined) return null;
  const flip = async () => {
    if (state.on) await unsend(workoutId); else await sendToComputer(workoutId);
    toast({ ok: true, text: state.on ? `${name} is off ${BIKE_COMPUTER_NAME}'s list.` : `${name} is on ${BIKE_COMPUTER_NAME}'s list. It arrives there through your Antogo folder.` });
    load();
    stepSoon(credentials);
  };
  return <button class="btn" aria-pressed={state.on} onClick={() => void flip()}>{state.on ? `On ${BIKE_COMPUTER_NAME}'s list · take it off` : `Send to ${BIKE_COMPUTER_NAME}`}</button>;
}
