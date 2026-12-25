import { APP_SHORT_NAME } from '../appName';

/**
 * What Antogo does with the rider's data, in the words every page uses (24 Dec 2026). Each is what the code does, held by
 * dataWords.test.ts; a change to one is a change to the other.
 */

/** Where a key typed into Antogo is kept, said on every page where one is entered. `to`: who it is sent to. A Garmin key in an installed app is kept elsewhere (garminKeyWords). */
export const keyWords = (to: string): string => `The key is kept on this device with ${APP_SHORT_NAME}’s data, where ${APP_SHORT_NAME} does not encrypt it, and is sent only to ${to}. A backup file made with Back up everything contains it, in plain text; one made with Back up without keys does not. It is never in your Antogo folder or in your Intervals.icu note.`;

/** The same for a Garmin key in the Mac, iPhone and iPad apps. `device`: "this Mac", "this iPhone". */
export const garminKeyWords = (device: string): string => `The key is kept in ${device}’s own password store and is sent only to Garmin. It is never in a backup, your Antogo folder or your Intervals.icu note.`;
