import type { MacUpdate } from '../shell';

/** Megabytes as the Finder counts them, whole. */
export const megabytes = (bytes: number): number => Math.round(bytes / 1e6);

/** How far a download has got, 0 to 1; undefined while the size is not known. */
export function fraction(s: MacUpdate): number | undefined {
  if (!s.total || s.received == null) return undefined;
  return Math.max(0, Math.min(1, s.received / s.total));
}

/** The banner's words for each state of the Mac app's own download (26 Nov 2026). */
export function updateWords(s: MacUpdate, app: string): { head: string; text: string } {
  switch (s.state) {
    case 'starting': return { head: 'Starting the download…', text: '' };
    case 'downloading': return { head: `Downloading the newer ${app}…`, text: s.total ? `${megabytes(s.received ?? 0)} of ${megabytes(s.total)} MB` : `${megabytes(s.received ?? 0)} MB so far` };
    case 'checking': return { head: 'Checking the download…', text: '' };
    case 'installing': return { head: `Getting the newer ${app} ready…`, text: 'It is being checked and put in place. This takes a few seconds.' };
    case 'restarting': return { head: `${app} is restarting…`, text: 'It closes now and opens again as the newer version.' };
    case 'done':
      if (s.canInstall) return { head: s.already ? `The newer ${app} is already downloaded.` : `The newer ${app} is downloaded.`, text: `Press Restart to update: ${app} closes, replaces itself, and opens again in a few seconds. Your data stays.` };
      if (s.installWhy) return { head: `${app} could not update itself:`, text: `${s.installWhy}. Nothing was changed. Press Quit and open the installer instead: ${app} closes and the disk image opens. Drag ${app} into Applications, choose Replace, then open it again.` };
      return { head: s.already ? `The newer ${app} is already downloaded.` : `The newer ${app} is downloaded.`, text: `It is in your Downloads folder as ${s.name ?? 'Antogo.dmg'}. Press Quit and open the installer: ${app} closes and the disk image opens. Drag ${app} into Applications, choose Replace, and open it again. Your data stays.` };
    case 'failed': return { head: 'The download did not finish:', text: `${s.why ?? 'something went wrong'}.` };
    default: return { head: `A newer ${app} for the Mac is ready.`, text: `Download it here: ${app} then restarts as the newer version. Your data stays.` };
  }
}
