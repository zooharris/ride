import type { StorageService } from '../data/folder/store';

/**
 * Which storage services work where, in words (10 Dec 2026). Tested with "Check another folder" on a Mac, an iPhone
 * and an iPad (9 Dec 2026): iCloud Drive and Dropbox work on all three. OneDrive and Google Drive work on a Mac only:
 * their iPhone and iPad apps do not let another app choose one of their folders, so Apple's Files window grays them
 * out, and nothing in Antogo can change that. Only what was tested is said; no other service is named.
 *
 * Where it is said depends on where the rider reads it: the iPhone and iPad app names the two that work there; a Mac
 * (the app, or a browser on one) names all four and what choosing OneDrive or Google Drive means for an iPhone or
 * iPad; anywhere else, the whole of what was tested.
 */
export type StoragePlace = 'ios' | 'mac' | 'other';

/** Where these words are read. A browser on a Mac is a Mac; one on an iPad (which says it is a Mac) is not. */
export function storagePlace(app: 'mac' | 'ios' | null, ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0): StoragePlace {
  if (app === 'ios') return 'ios';
  if (app === 'mac') return 'mac';
  return /Macintosh/.test(ua) && touchPoints <= 1 && !/iPhone|iPad/.test(ua) ? 'mac' : 'other';
}

export const MAC_ONLY_WHY = 'A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder.';
const SAME_FOLDER = 'Choose the same folder that you chose on your other devices.';
const IN_STEP_THERE = 'To keep an iPhone or iPad in step, use iCloud Drive or Dropbox.';

/** What to pick, wherever the rider is told to pick a folder. */
export function pickFolderWords(place: StoragePlace): string {
  if (place === 'ios') return `Your Antogo folder can be in iCloud Drive or Dropbox. ${SAME_FOLDER} ${MAC_ONLY_WHY}`;
  if (place === 'mac') return `Your Antogo folder can be in iCloud Drive, Dropbox, OneDrive or Google Drive. ${SAME_FOLDER} ${MAC_ONLY_WHY} ${IN_STEP_THERE}`;
  return `Your Antogo folder can be in cloud storage you already have. ${SAME_FOLDER} iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad. ${MAC_ONLY_WHY} ${IN_STEP_THERE}`;
}

/** The same, short, for first-run setup. */
export function setupFolderWords(place: StoragePlace): string {
  if (place === 'ios') return `${SAME_FOLDER} It can be in iCloud Drive or Dropbox. ${MAC_ONLY_WHY}`;
  if (place === 'mac') return `${SAME_FOLDER} It can be in iCloud Drive, Dropbox, OneDrive or Google Drive. ${MAC_ONLY_WHY} ${IN_STEP_THERE}`;
  return `${SAME_FOLDER} iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad. ${MAC_ONLY_WHY}`;
}

/**
 * Said on a Mac when the folder chosen, or checked, is in a service whose iPhone and iPad apps cannot hand a folder to
 * another app. Known from where the folder is on the Mac; never guessed (a browser is not told where a folder is).
 */
export function macOnlyWords(service: StorageService): string {
  return `The folder you chose is in ${service}. A folder in ${service} cannot be chosen on an iPhone or iPad, because that app does not let other apps choose a folder. To keep an iPhone or iPad in step too, choose a folder in iCloud Drive or Dropbox.`;
}
