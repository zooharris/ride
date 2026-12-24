import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../data/db';
import { rampStepNow, setRampStepNow } from '../player/shown';
import { RAMP_STEP } from '../player/timeline';

/** The Ramp Test's step sizes, watts a minute, and the one the rider last chose, remembered on this device. */
export const RAMP_STEPS = [10, 15, 20, 25];
const KEY = 'rampStep';
export function useRampStep(on: boolean): [number, (v: number) => void] {
  const [step, set] = useState(rampStepNow);
  useEffect(() => { if (on) void loadRampStep().then(set); }, [on]);
  return [step, (v) => { set(v); setRampStepNow(v); void setSetting(KEY, v); }];
}
/** Read at the app's start too, so that the test's cards and the week it is in use the rider's own step (player/shown). */
export async function loadRampStep(): Promise<number> {
  const v = await getSetting<number>(KEY, RAMP_STEP), step = RAMP_STEPS.includes(v) ? v : RAMP_STEP;
  setRampStepNow(step);
  return step;
}
