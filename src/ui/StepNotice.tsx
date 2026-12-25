import { useEffect, useState } from 'preact/hooks';
import { getSetting } from '../data/db';
import { deviceVia, onDeviceSync, type DeviceSyncState, type DeviceVia } from '../data/devicesync';
import { folderState, type FolderState } from '../data/folderSync';
import { thisDevice } from '../shell';
import { faultWords } from './stepWords';
import { deviceWordsFirst } from '../data/deviceWords';

/**
 * On Today: anything about keeping devices in step that needs the rider (2 Dec 2026). A folder that cannot be reached,
 * a choice waiting, removals held for their say, or another device having moved to a folder. Nothing is shown when
 * all is well: a fault is never silent, and good news is not a notice.
 */
export function StepNotice() {
  const [via, setVia] = useState<DeviceVia>('off');
  const [f, setF] = useState<FolderState>({});
  const [n, setN] = useState<DeviceSyncState | null>(null);
  useEffect(() => {
    const look = () => { void deviceVia().then(setVia); void folderState().then(setF); void getSetting<DeviceSyncState | null>('deviceSync', null).then(setN); };
    look();
    return onDeviceSync(look);
  }, []);
  const device = thisDevice();
  let head = '', words = '';
  if (via === 'folder') {
    if (f.arriving?.length && !f.joined) { head = 'Waiting for your other devices’ files'; words = `Your Antogo folder holds them, but your storage service has not delivered them to ${device} yet. Nothing has been combined.`; }
    else if (f.waiting) { head = 'Your Antogo folder holds your other devices’ data'; words = `Nothing has been combined. Choose whether ${device} is kept in step with them, or kept separate.`; }
    else if (f.held) { head = `Things would be removed from ${device}`; words = 'Another device deleted more than a few things at once, so nothing has been removed here until you say.'; }
    else if (f.fault && f.fault.kind !== 'arriving') { head = f.fault.kind === 'permission' ? 'Your Antogo folder needs your permission again' : 'Your Antogo folder could not be reached'; words = faultWords(f.fault.kind); }
  } else if (via === 'note' && n?.moved) { head = 'Another of your devices now uses your Antogo folder'; words = `${deviceWordsFirst({ id: n.moved.device, name: n.moved.name })} now keeps in step through your Antogo folder. To be in step again, choose the same folder on ${device} that you chose on your other devices.`; }
  if (!head) return null;
  return (
    <div class="panel accent" style="margin-bottom:14px" role="status">
      <b>{head}</b>
      <p class="muted small" style="margin-top:4px">{words}</p>
      <a class="btn sm" href="#/settings/connections/folder" style="margin-top:10px">Open Your devices</a>
    </div>
  );
}
