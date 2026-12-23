import { deviceStanding, deviceVia } from '../data/devicesync';
import { credentials } from '../sync/syncService';

/**
 * What Settings, History says of the rider's other devices (23 Dec 2026). It said that activities from Garmin or from
 * files stay on the device that brought them in, which stopped being so for a device kept in step through a folder: its
 * activities travel there as their original files (data/folderRides, data/folderHealth). The note in Intervals.icu carries no activities,
 * only how far back to load; a device kept separate shares nothing.
 */
export type InStep = 'folder' | 'intervals' | 'separate';

/** How this device is kept in step now. On the note but not connected, or with its saved copy still waiting for the rider's answer, it shares nothing. */
export async function inStepNow(): Promise<InStep> {
  const via = await deviceVia();
  if (via === 'folder') return 'folder';
  if (via === 'off' || !(await credentials())) return 'separate';
  const standing = await deviceStanding();
  return standing === 'separate' || standing === 'waiting' ? 'separate' : 'intervals';
}

export function otherDevicesWords(how: InStep): { lead: string; rest: string } {
  if (how === 'folder') return { lead: 'Your other devices follow', rest: ', because this device is kept in step through your Antogo folder. An activity you bring in here, straight from Garmin or from a file, goes into your Antogo folder as its original file, and your other devices that use your Antogo folder take it in by themselves. When you load older history from Intervals.icu, your other devices that are connected to Intervals.icu load back to the same date the next time they open.' };
  if (how === 'intervals') return { lead: 'Your other devices follow', rest: ' when you load history from Intervals.icu: the rest load back to the same date on their own the next time they open. Activities brought straight from Garmin, or from files, do not travel this way. Bring them in on each device, or keep your devices in step through your Antogo folder, which carries them.' };
  return { lead: 'This device is not kept in step with others', rest: ', so the history you load and the activities you bring in here stay on this device. Do the same on each of your devices, or keep them in step through your Antogo folder, which carries activities from one to another.' };
}
