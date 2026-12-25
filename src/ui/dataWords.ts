import { APP_SHORT_NAME } from '../appName';

/**
 * What Antogo does with the rider's data, in the words every page uses (24 Dec 2026). Each is what the code does, held by
 * dataWords.test.ts; a change to one is a change to the other.
 */

/** Where a key typed into Antogo is kept, said on every page where one is entered. `to`: who it is sent to. A Garmin key in an installed app is kept elsewhere (garminKeyWords). */
export const keyWords = (to: string): string => `The key is kept on this device with ${APP_SHORT_NAME}’s data, where ${APP_SHORT_NAME} does not encrypt it, and is sent only to ${to}. A backup file made with Back up everything contains it, in plain text; one made with Back up without keys does not. It is never in your Antogo folder or in your Intervals.icu note.`;

/** The same for a Garmin key in the Mac, iPhone and iPad apps. `device`: "this Mac", "this iPhone". */
export const garminKeyWords = (device: string): string => `The key is kept in ${device}’s own password store and is sent only to Garmin. It is never in a backup, your Antogo folder or your Intervals.icu note.`;

/** Where the app looks for a newer version of itself (ui/update). The iPhone and iPad app never does. */
const LOOKS = `When it opens, about every 15 minutes while it is open, and when you come back to it, ${APP_SHORT_NAME} asks a page that we publish on GitHub, a web hosting service, which version is the newest.`;
/** What the internet is used for, in About and legal. `kind`: which version of the app this is. */
export function internetWords(kind: 'mac' | 'ios' | null): string {
  const cases = [
    'When you connect a service, such as Garmin, Intervals.icu or an AI coach, it exchanges with that service what the connection needs.',
    'When you choose an Antogo folder, everything Antogo writes there is copied to the company that runs your cloud storage, such as Apple or Dropbox.',
    'When it draws the map of a ride, it asks OpenFreeMap, a free map service, for the map of that area, and the ride itself is not sent.',
    ...(kind === 'ios' ? [] : [`${LOOKS} ${kind === 'mac' ? 'If you then press the button to update, it downloads the new version from GitHub.' : 'The web version itself is loaded from there too.'} Nothing about you is in the request.`]),
  ];
  return `It uses the internet in ${kind === 'ios' ? 'three' : 'four'} cases. ${cases.join(' ')} Each of these companies sees your internet address, as any website does.${kind === 'ios' ? ' Newer versions of the iPhone and iPad app come through Apple, and the app does not look for them itself.' : ''}`;
}

/** Where copies of the rider's data go, said wherever a page says that it is kept on their own devices. */
export const COPIES_WORDS = 'Copies go only where you choose: your Antogo folder in your cloud storage, a service or a coach you connect, Apple Health, or a file you save.';

/** Under "Days you can ride" in Settings, and in Help: no plan, chart or coach reads them (settingsWords.test). */
export const DAYS_NOTE = `These days are kept with your profile, and nothing in ${APP_SHORT_NAME} uses them. A plan asks for your days when you make it.`;

/** What the note in Intervals.icu holds (data/devicesync, localDoc). */
export const NOTE_HOLDS = 'your profile (your name, birth year, weight, thresholds and zones), settings, plans, calendar, workouts, day notes, corrections to activities, what your coach has written, the names of your devices, and a record of each activity you deleted';

/** The duplicate rule (import/same), short and in full. */
export const MATCHED = 'An activity that matches one already here is not added again: the same kind, started within two minutes of it, and lasting within a tenth of the same time.';
export const MATCH_CAN_BE_WRONG = 'The match can be wrong. A copy whose start time is off is added as a second activity, and two different recordings that match are kept as one.';

/** What the AI provider is sent (ui/judgeService, coach/claude, ui/ProgressCoach, coach/rideCues). */
export const COACH_RECEIVES = [
  'About you: your name as you typed it, your age if you gave your birth year, your FTP, threshold and maximum heart rates, zones and weight, your hours for each day, your equipment, and the days you are away with the reason you typed.',
  'Your body readings: HRV, resting and sleeping heart rate, sleep and breathing rate each morning. Questions and summaries on Insights and in the Lab can also include weight, body fat, blood oxygen and steps.',
  'Your activities: name, date, length, load, power, heart rate, breathing, effort, how each step went, and the results of your tests. The recordings, maps and places are not sent, but an activity’s name is, and it can contain a place.',
  'Your plan and its goal, and your calendar for the two weeks ahead.',
  'Your day notes, word for word: the last two weeks for its view of your plan and for your questions, and up to the last three months for the short daily note.',
  'What you ask it, with your questions and its answers from earlier that day.',
];
export const COACH_WHEN = 'Some of this is sent without a press once a key is saved: for the day’s view when your data has changed, for the summary when you open Insights or the Lab, and for the cues when you open an indoor ride (you can turn those off in the ride player’s settings).';
export const COACH_KEEPS = 'Antogo sets no option about how the provider uses or keeps what it receives. The terms of your own account with the provider decide that.';
