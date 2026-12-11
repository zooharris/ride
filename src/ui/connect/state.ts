import { useEffect, useState } from 'preact/hooks';
import { getSetting } from '../../data/db';
import { deviceVia, type DeviceVia } from '../../data/devicesync';
import { folderState, type FolderState } from '../../data/folderSync';
import { isHealth, sourceRows, type SourceRow } from '../../data/sources';
import { isBikeComputer } from '../../appName';
import { healthAnswer, holdsHealth, companyName, type HealthAnswer } from '../../coach/gate';
import type { Provider } from '../../coach/llm';
import { appHealth, appKey, appKind, inApp } from '../../shell';
import { HEALTH_PROGRESS, HEALTH_READ, HEALTH_SAVE, type HealthProgress } from '../../health';
import { loadGarminState } from '../../sync/garminSource';
import type { IntervalsCredentials } from '../../sync/intervals';
import { db } from '../../data/db';
import { subscribe } from '../store';
import { onDeviceSync } from '../../data/devicesync';

/** Everything the connections pages show about how each connection stands, read together. */
export interface HubState {
  intervals: boolean;
  /** Garmin with a key can be used here (the Mac and the iPhone and iPad apps). */
  garminHere: boolean; garminKey: boolean; garminOn: boolean; garminLast?: string;
  /** Apple Health can be reached here (the iPhone and iPad app). */
  healthHere: boolean; healthRead: boolean; healthSave: boolean; healthProgress?: HealthProgress;
  /** Readings or activities from Apple Health are on this device (read here, or arrived through the folder). */
  healthArrived: boolean;
  /** Antogo Cockpit has joined the rider's folder. */
  cockpit: boolean; cockpitAt?: string;
  via: DeviceVia; folder: FolderState;
  coachKey: boolean; provider: Provider; providerName: string; answer: HealthAnswer | null;
  sources: SourceRow[];
}

export async function hubState(): Promise<HubState> {
  const [creds, via, folder, coachKeyText, provider, answer, rows, readOn, saveOn, prog, arrived] = await Promise.all([
    getSetting<IntervalsCredentials | null>('intervals', null), deviceVia(), folderState(), getSetting<string>('coachKey', ''),
    getSetting<Provider>('coachProvider', 'anthropic'), healthAnswer(), sourceRows().catch(() => [] as SourceRow[]),
    getSetting<boolean>(HEALTH_READ, false), getSetting<boolean>(HEALTH_SAVE, false), getSetting<HealthProgress | null>(HEALTH_PROGRESS, null), holdsHealth().catch(() => false),
  ]);
  const garminHere = inApp();
  let garminKey = false, garminOn = false, garminLast: string | undefined;
  if (garminHere) {
    garminKey = !!(await appKey.read().catch(() => null));
    const g = await loadGarminState().catch(() => null);
    garminOn = !!g?.on; garminLast = g?.last;
  }
  const cockpitDev = via === 'folder' ? folder.devices?.find((d) => isBikeComputer(d.id)) : undefined;
  return {
    intervals: !!creds?.apiKey, garminHere, garminKey, garminOn, garminLast,
    healthHere: !!appHealth(), healthRead: !!readOn, healthSave: !!saveOn, healthProgress: prog ?? undefined, healthArrived: arrived,
    cockpit: !!cockpitDev, cockpitAt: cockpitDev?.at, via, folder,
    coachKey: !!coachKeyText.trim(), provider, providerName: companyName(provider), answer, sources: rows,
  };
}

/** The state, read when the page opens and again whenever anything changes. */
export function useHubState(): HubState | null {
  const [s, setS] = useState<HubState | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => void hubState().then((x) => { if (alive) setS(x); }).catch(() => undefined);
    look();
    const a = subscribe(look), b = onDeviceSync(look);
    return () => { alive = false; a(); b(); };
  }, []);
  return s;
}

/** How many kinds of reading are on Automatic. */
export const onAuto = (rows: SourceRow[]): number => rows.filter((r) => r.pick === 'auto').length;
/** Whether any reading here came from Apple Health. */
export const anyHealth = (rows: SourceRow[]): boolean => rows.some((r) => r.available.some((a) => isHealth(a.id)));
/** The apps or devices that wrote Apple Health readings here, by kind of reading, with the latest day of each. */
export async function healthArrivals(): Promise<Array<{ kind: string; writer: string; last: string; count: number }>> {
  const rows = await sourceRows();
  const out: Array<{ kind: string; writer: string; last: string; count: number }> = [];
  for (const r of rows) for (const a of r.available) if (isHealth(a.id)) out.push({ kind: r.kind, writer: a.id.slice('health:'.length), last: a.last, count: a.count });
  return out;
}
export const isIos = (): boolean => appKind() === 'ios';
export { db };
