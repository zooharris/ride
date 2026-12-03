// The one place the app's name lives. Change these two lines to rename the app;
// the title, home-screen label, header and backup file name all follow.
/** The full name: the installed app's name, titles, the logo's spoken name. */
export const APP_NAME = 'Antogo Cycling';
/** The short name: the home-screen label, and in running text ("Open Antogo in Chrome"). Never with the accent: that lives only in the logo. */
export const APP_SHORT_NAME = 'Antogo';
/**
 * The bike computer app's name (3 Dec 2026). Its name is not settled, so this is the one place Cycling says it:
 * the "send to" button, the list of devices, Help. A copy of it in a rider's folder is known by how its id begins,
 * under either the name it has had or the one proposed.
 */
export const BIKE_COMPUTER_NAME = 'Antogo Ride';
export const isBikeComputer = (deviceId: string | undefined): boolean => /^(Ride|Pilot)-/.test(deviceId ?? '');
/** The copyright notice (28 Nov 2026): Settings' foot and About and legal, Help's foot, the welcome screen and the notices page; the Mac app's About window and the iPhone and iPad app carry the same words. */
export const COPYRIGHT = '© Copyright 2026 Antogo, LLC. All rights reserved.';
/** The tagline: Help and the first-run welcome only, never the header or the icon. */
export const TAGLINE = 'Better rides. Fitter you.';
/** New backups are antogo-backup-<date>.json; restoring never depends on the file's name, so older VeloIQ and AntoVelo files still restore. */
export const BACKUP_FILE_PREFIX = 'antogo';
