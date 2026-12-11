import { useEffect, useState } from 'preact/hooks';
import { coachSharesHealth } from '../coach/gate';
import { subscribe } from './store';

/** Whether the coach may have Apple Health's readings now (coach/gate), kept current as settings change. False until known. */
export function useCoachShares(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    const look = () => void coachSharesHealth().then((v) => { if (alive) setOn(v); }).catch(() => undefined);
    look();
    const off = subscribe(look);
    return () => { alive = false; off(); };
  }, []);
  return on;
}
