import { BIKE_COMPUTER_NAME } from '../../appName';
import { useEffect, useState } from 'preact/hooks';
import { db, getSetting, setSetting } from '../../data/db';
import { APP_SHORT_NAME } from '../../appName';
import { EASE_DAYS, EASY_AFTER, EASY_TOP_PCT, SPRINT_SECONDS, STC_MOST } from './figures';
import { useDialog } from '../useDialog';

/**
 * What's new (25 Nov 2026): shown once after an update, and kept in Help. The newest entry is first. Each entry says
 * what changed for the rider, in the app's own words; an entry is added with every published build that changes what
 * a rider sees.
 */
export interface NewsEntry { id: string; date: string; items: Array<{ title: string; text: string; help?: string }> }

export const WHATS_NEW: NewsEntry[] = [
  {
    id: '2026-12-26', date: '26 December 2026', items: [
      { title: 'After a long break', text: 'When you have done far less than your plan expected for some time, the plan’s check now offers to build the weeks ahead again from the fitness you have today. The list shows each session that would change, and says what happens to the hard rides. Nothing changes until you accept it.', help: 'changing-check' },
      { title: 'Easy days after a B event', text: `A new plan for a B event has ${EASY_AFTER} easy days after it, with a short recovery ride or rest. A C event has none, because you ride it as training. Plans already on your calendar stay as they are until you edit them.`, help: 'plan-priority' },
      { title: 'The days you can ride', text: 'A new plan now starts with the days that you chose under Days you can ride in Settings. You can still change them while you make the plan.', help: 'plan-week' },
      { title: 'Marking a session as done', text: 'You can mark a session as done without saying how hard it was. If you choose a number by mistake, select it again to clear it.', help: 'today-sessions' },
      { title: 'Two running days in a row', text: 'If you always run on two days that follow each other, a new plan makes the second run the shorter one.', help: 'plan-kinds' },
      { title: 'Changes to your calendar are made whole', text: 'When you accept a change, replace or move a session, or edit a plan, all of it is saved at once. If the app closes at that moment, your calendar is either as it was or as you wanted it.', help: 'changing-recommended' },
      { title: 'Easier to use with a keyboard or VoiceOver on a phone', text: 'What you move to now stops above the menu at the foot of the screen. Until now it could stand behind it.' },
    ],
  },
  {
    id: '2026-12-25b', date: '25 December 2026, evening', items: [
      { title: 'Sessions you log by hand count', text: 'A session that you mark as done without a recording now stands among your activities, with the words “logged by hand”, and counts toward your fitness and your plan. A ride counts the load that was planned for it, in proportion to the time you enter. Sessions that you logged earlier count too, so your fitness may be higher than before.', help: 'activities-sources' },
      { title: 'Riding before your numbers are known', text: 'If you know neither your FTP nor your threshold heart rate, every ride except a fitness test can now start in the ride player, even with nothing connected. Each step says in words how hard it should feel. These rides show no target in watts or in beats per minute until one of the two numbers is known.', help: 'plan-no-ftp' },
      { title: 'A threshold heart-rate test ridden outdoors', text: 'When a ride recorded on the day of a planned threshold heart-rate test has one hard half hour that stands out clearly from the rest, Antogo now recognizes it as the test. It shows you the result and asks before using it. If your ride is not recognized, open it, find Planned session under Correct this activity, and match it to the test yourself.', help: 'trouble-matching' },
      { title: 'A plan describes itself correctly', text: 'What a new plan says about its rest days, and about the days you asked to keep for a certain kind of session, is now counted from the sessions that are in it. If a day could not be kept in every week, the plan says in how many weeks it was. The key of a printed plan now lists runs when the plan has any.', help: 'plan-result' },
      { title: 'Your changes are kept', text: 'After you remove a session from the calendar, a message offers Undo for a few seconds. If you leave Settings, a workout you are building or a plan you are editing before you save it, Antogo asks first. If the page is loaded again while you are setting Antogo up, the answers you have typed are still there.', help: 'calendar-change' },
      { title: 'Clearer answers when you press a button', text: 'Antogo no longer fills in how hard a session was: nothing is chosen until you choose it. When a backup or a restore has finished, a message now says so.' },
      { title: 'More that you can do from the keyboard', text: 'You can now reach the large charts, the slider beneath them and the handles that trim a recording with the Tab key, and move them with the arrow keys. The Escape key closes any sheet or menu that you have opened, and returns you to the button that opened it.' },
      { title: 'Colors that are easier to read', text: 'By day, words in green, gold, orange and the zone colors are a little darker. At night, the words on the bright boxes of the Lab’s chart of your zones are nearly black instead of white. The step numbers in Help are white by day.' },
    ],
  },
  {
    id: '2026-12-25', date: '25 December 2026', items: [
      { title: 'An event’s priority now shapes the plan', text: `A plan tapers fully for an A event, eases only for the last ${EASE_DAYS} days before a B event, and does not ease for a C event, which you ride as hard training. Plans already on your calendar stay as they are until you edit them, and the edit page says what would change.`, help: 'plan-priority' },
      { title: 'A plan that knows more about you', text: 'Your plan now reads the best efforts of every ride with power that you have brought in, from files as well as from Intervals.icu. When you edit a plan, the preview lists each session that goes, moves or is replaced. After you remove a plan, a message offers Undo for a few seconds.', help: 'changing-edit' },
      { title: 'Bringing in files', text: 'Files come in on one screen, which stays open until you close it, and every ride is scored as soon as the files are read. If an import is cut short, Antogo says so the next time it opens, and how many files were read.', help: 'export-add-files' },
      { title: 'The FTP of older rides', text: 'A ride from before your FTP history begins is no longer scored with your first FTP as if it were known. It uses the FTP in its own file, or else your heart rate. When Antogo has neither, it asks you what your FTP was then. Rides that are already here keep their scores.', help: 'export-which-ftp' },
      { title: 'Power spikes are left out of your bests', text: 'A meter sometimes records a second or two of power that nobody rode. Antogo now leaves these out of your best efforts, your records and your power curve, and says how many seconds it left out. The recording, and the ride’s averages and load, stay as they are.', help: 'progress-records' },
      { title: 'Rides in the Library', text: 'Some rides have a new name, level or label, so that each describes the ride’s main work. Fort Hunt is now 20 minutes, and days that held the longer one have Reston, the same 30 easy minutes. The 20-minute FTP tests show the range that a rider whose FTP is right would hold, as a guide. Heart-rate ranges are at least 8 beats wide.', help: 'library-rides' },
    ],
  },
  {
    id: '2026-12-24b', date: '24 December 2026, evening', items: [
      { title: '61 new rides', text: 'The Library has 61 more rides, from recovery rides of 20 minutes to a four-hour ride with something to do in each part. They are yours to choose. Plans do not use them yet. Many other rides have clearer words and cues.', help: 'library' },
      { title: 'Fitness tests that measure you', text: 'In the 20-minute FTP test, the trainer now lets go for the twenty minutes, so that you set the power. The threshold heart-rate test now gives you its result, on the summary and on the activity’s page. Antogo shows you each number and asks before using it.', help: 'library-20min' },
      { title: 'Every second counts in an average', text: 'The average power of each step now includes the seconds when you were not pedaling. Steps of rides on the road may show a lower average than before. The totals of your rides have not changed.', help: 'activities-verdicts' },
      { title: 'Colors and heart-rate targets', text: 'A step now has the name and the color of the zone that the middle of its target is in, so most sweet spot steps are gold. No heart-rate target goes above your max heart rate, and a step under three minutes has no heart-rate target unless it is part of a longer effort.' },
      { title: 'Plans that say why', text: 'The reason beside each ride now describes the ride that is there. Rides that need a trainer are no longer chosen for days you ride outdoors, and new plans have more rides written for short days. A plan already on your calendar keeps its sessions.', help: 'plan-how' },
      { title: 'Undo', text: 'After you move a session to another day, or replace it with another, a message offers Undo for a few seconds.' },
      { title: 'What is sent, and what is kept', text: 'Settings, Connections, Your coach now lists what your coach’s provider receives. If you chose not to share Apple Health with your coach, nothing read from it is sent. When Intervals.icu holds a different number from yours, Antogo asks which to use. You can also make a backup without your keys in it.', help: 'connections' },
    ],
  },
  {
    id: '2026-12-24', date: '24 December 2026', items: [
      { title: 'Every target is a range', text: `Each step of a ride now gives you a range to stay in, and it is on target when your average is inside that range. Easy riding is up to ${EASY_TOP_PCT} of your FTP, with no lower limit. Only sprints of ${SPRINT_SECONDS} seconds or less are ridden all out. Every ride has a trainer version and a road version with wider ranges, and you choose between them when you send a ride or save it as a file. ${BIKE_COMPUTER_NAME} always uses the road version.`, help: 'library-ranges' },
      { title: 'The Library’s rides, rewritten', text: 'Every ride has been rewritten so that each new step asks for something you can feel: a clearly different power, a different kind of effort, or a different cadence. The Library also has 24 new rides, from short days of 30 and 45 minutes to a long ride with hard efforts in it.', help: 'library-steps' },
      { title: 'A plan that knows your STC', text: `Once an STC test has measured your Supra-Threshold Capacity, the work you can do above your FTP, your plan no longer offers rides that would use more than ${STC_MOST} of it. The daily check, the coach and the list for replacing a session follow the same limit. Rides already on your calendar stay where they are, and every ride remains in the Library for you to choose.`, help: 'plan-stc-limit' },
    ],
  },
  {
    id: '2026-12-22', date: '22 December 2026', items: [
      { title: 'Antogo’s own metrics', text: 'Effective Power, Effective Intensity and Effective Load follow your effort the way your body does. They lead every page now, with the conventional figures beside them on each ride. Settings, Metrics chooses which lead.', help: 'effective-power' },
      { title: 'The STC test', text: 'A new test in the Library measures how long you can hold a hard effort and how quickly you recover from one. The trainer holds one set power until you can’t, twice, with 3 easy minutes between. It needs a trainer Antogo can control and a ramp test from the last three weeks.', help: 'library' },
      { title: 'Verified FTP', text: 'Your FTP now says where it came from, in Settings and in its history. An STC test is what verifies it. Your rides can raise a verified FTP, if you agree, and never lower it.', help: 'ftp-verified' },
      { title: 'STC and recovery', text: 'After an STC test, Settings shows the work you can do above FTP, how much of it comes back in 3 easy minutes, and how long you can hold each power. Rides show their Peak STC use, and hard rides in the Library their STC demand.', help: 'stc' },
      { title: 'Understand your numbers', text: 'A new part of Help: longer pages, with diagrams, on what Antogo measures and why. The first six cover the four measurements, FTP, verified FTP, STC, recovery and Effective Power.', help: 'what-antogo-measures' },
      { title: 'Breathing thresholds are kept', text: 'Your thresholds and zones change only when you change them: another device, an older version or an older backup that lacks one can no longer take it away. Your breathing thresholds and zones have a history of their own, in Settings, Thresholds and zones, Breathing, where any earlier set can be put back.', help: 'backup' },
    ],
  },
  {
    id: '2026-12-11', date: '11 December 2026', items: [
      { title: 'Connections, on one page', text: 'Settings, Connections gathers everything Antogo can connect to, in four parts: bringing your training in (Garmin, Apple Health, Intervals.icu, files), sending it out, keeping your devices in step, and your coach. Each says what it does and how it stands, with an "i" that explains it. All of it is optional. Backup and restore stay in Settings.', help: 'connections' },
      { title: 'Sources', text: 'When the same reading reaches Antogo from more than one place, Sources says which one is used, and lets you choose for each kind of reading, or leave it on Automatic, which prefers the copy straight from the maker. A change applies from its day on; HRV from two sources never shares a chart or a baseline.', help: 'connections' },
      { title: 'Apple Health', text: 'In the iPhone and iPad app, Antogo can read what your Apple Watch and other apps have saved in the Health app, once you turn it on; each reading shows which app or device wrote it, and reaches your Mac through your Antogo folder. Sessions you ride in the player can be saved to Apple Health too, with a switch that is off until you turn it on.', help: 'connections' },
      { title: 'Your coach asks first', text: 'Before anything from Apple Health is sent to your coach, Antogo asks once. If you say no, Apple Health still works everywhere in Antogo, and your coach still advises you, without those readings. You can change the answer in Connections, Your coach.' },
      { title: 'A simpler first screen', text: 'You can start right away. Garmin, Apple Health, Intervals.icu, files and your other devices are offered as options, each explained where it is.' },
    ],
  },
  {
    id: '2026-12-10', date: '10 December 2026', items: [
      { title: 'Which storage works where', text: 'iCloud Drive and Dropbox keep a Mac, an iPhone and an iPad in step. A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder. Setup, Settings and Help now say so, and the iPhone and iPad app names only the two that work there. In the Mac app, if the folder you chose is in OneDrive or Google Drive, you are told before it is used that an iPhone or iPad cannot use it, and Folder check says so too.', help: 'folder-where' },
      { title: 'Your other devices, by their names', text: 'Folder check, Settings and Today name your other devices as you named them under "This device is called", or say what each is ("an iPad", "2 Macs"), never by a code. An iPad is called an iPad everywhere; nothing about how your devices know one another changes.' },
      { title: 'Folder check on iPhone and iPad names the storage', text: 'Where the system says which storage holds the folder you chose (iCloud Drive), the check\'s heading names it; where it does not, the heading says so.' },
      { title: 'Fixed: the app\'s own tidying could undo your change', text: 'A few one-time jobs the app does when it opens (naming a plan\'s sessions, filling in their reasons, moving walks and runs to their new targets, and the like) counted as a change made then. A device opened late could so put back a session you had moved or changed on another device. They no longer count as your change.' },
      { title: 'Fixed: a workout replaced on a day gone by could go back', text: 'As with a moved session the day before: replacing the workout of a past day\'s session now stands against a device, even one still on an earlier version, that marked its own copy missed before the change reached it.' },
    ],
  },
  {
    id: '2026-12-09', date: '9 December 2026', items: [
      { title: 'New maps', text: `The maps of your rides now come from OpenFreeMap and are drawn in the same vibrant style as ${BIKE_COMPUTER_NAME}: Day by day and Night by night. An activity's map names streets, landmarks and towns, shows every building, and names main roads from further out; the ride's line sits beneath the names and thins as you zoom out.`, help: 'map-data' },
      { title: 'Small map pictures are drawn once and kept', text: 'The calendar\'s, the week\'s and the lists\' small maps are quiet versions, without names. Each is drawn once, a few at a time with those on screen first, and kept on this device, so a month opens as quickly as before and shows with no connection. Until a picture is ready, the ride\'s line shows on its own. The pictures of the old map are cleared once.' },
      { title: 'With no connection', text: 'An activity\'s page shows the ride\'s line on a plain ground and says the map could not be reached. Nothing else on the page waits for the map.' },
      { title: 'Map data in Help', text: 'Help has a new page, Map data, naming OpenStreetMap, OpenMapTiles and OpenFreeMap, and every map carries a credit you can read.', help: 'map-data' },
      { title: 'Fixed: sessions moved off a day gone by went back', text: 'A session moved from a day that had passed (yesterday, say) to today or later could fail to reach your other devices, and return to its old day, marked missed, at the next Sync. A device opened after the move, before the moved session had reached it, marked its own copy missed, and that counted as a newer change. Marking a session missed no longer counts as a change, and a move now stands against such a mark, also one from a device still on an earlier version. A session that went back is on its old day, marked missed: move it again.' },
    ],
  },
  {
    id: '2026-12-03b', date: '3 December 2026, evening', items: [
      { title: 'Deleting an activity travels', text: 'An activity you delete on one device now goes from your other devices kept in step, and stays gone: it is not taken in again from your Antogo folder or from a connected service. If a round would remove more than a few things from a device, it stops and asks first. Adding the activity\'s file again with Add files brings it back everywhere.' },
      { title: 'Fixed: deleted activities coming back through your Antogo folder', text: 'A device could hold the file of an activity that had since been deleted, and this morning\'s build put such files in your Antogo folder, so the activity returned on other devices. A device now puts only the files of activities it still has. To clear one that came back, delete it once, on any device.' },
      { title: 'The activities line in Settings stays put', text: 'It says "Up to date" when there is nothing to move, and keeps what last moved, with how many were new to this device and how many it already had.' },
      { title: 'Send a workout to the bike computer', text: `On a ride's page, when ${BIKE_COMPUTER_NAME} is also connected to your Antogo folder: Send to ${BIKE_COMPUTER_NAME} puts the workout on the bike computer's list without placing it on a day.` },
    ],
  },
  {
    id: '2026-12-03', date: '3 December 2026', items: [
      { title: 'Your activities travel through your Antogo folder', text: 'A device kept in step through your Antogo folder now puts the original files of its activities there, once each, and takes in the ones it lacks. An activity that matches one already on a device is not added again; its file is kept with it. A history fetched once, from anywhere, reaches every device. A long history takes a while the first time, and Settings says how far it has got. Any ride file put in the “rides” folder inside your Antogo folder, under any name, is taken in the same way.' },
      { title: 'Wellness days travel too', text: 'Each device shares the days it holds; another takes only the days and readings it lacks, and never replaces one it has.' },
      { title: 'A device waits for files that have not arrived', text: 'A storage service lists a file before delivering it. A device joining your Antogo folder used to join as if it were empty; now it waits, says so, and shows what joining would do once the file is there.' },
      { title: 'Devices have plain names', text: 'An iPad no longer calls itself a Mac. In Settings, "This device is called" names it for your other devices.' },
      { title: 'Check another folder', text: 'Tries a storage service with Folder check alone, without moving to it. Only the check\'s own small file is written there.' },
      { title: 'A backup\'s name carries the time of day', text: 'Two backups made on the same day sit side by side.' },
      { title: 'Breathing across the season says what the period changes', text: 'The ramp test is one test, so the period at the top does not change it; a line under the bars says what it does change.' },
    ],
  },
  {
    id: '2026-12-02', date: '2 December 2026', items: [
      { title: 'Keep your devices in step through your Antogo folder', text: 'In Settings, under Across your devices, and backup: one choice with three settings. With your Antogo folder, choose the same folder on each device, in cloud storage you already have (iCloud Drive, Dropbox, OneDrive, Google Drive). It holds your plan, calendar, settings, corrections and thresholds, never your keys, and needs no account anywhere. The folder you choose is checked first, a backup is saved before it is first used, and a device that finds your other devices\' data there shows what joining would do and waits for your answer. Off by default: nothing changes until you choose your Antogo folder. Activities do not travel through it yet.' },
      { title: 'Antogo stands alone', text: 'Setup, Settings and Help now say plainly that nothing has to be connected. Intervals.icu is one of the platforms you may connect, under Connections in Settings. Help has a new page, Connect other platforms.' },
      { title: 'Intervals.icu for keeping in step is now the earlier way', text: 'It still works for a rider who has connected Intervals.icu. One way at a time: choosing your Antogo folder switches it off on that device, the note in your account is left as it is, and your other devices are told to choose the same folder.' },
      { title: 'A test opens its activity', text: 'On Fitness tests, each test in the list is now one clear link, marked "Open the activity", that opens the ride it was ridden in. A test that read only one breathing threshold says which one.' },
      { title: 'A restore and a save at the same instant', text: 'If the app saved your numbers at the very moment a backup was being restored, the device could keep its own numbers marked as the newest, and they then won over your other devices. A save can no longer land in the middle of a restore.' },
      { title: 'Two small chart faults', text: 'On the Form chart, a band\'s name moves to the left end when the line runs through it at the right. In a large chart, "The range before" and "A year ago" are offered only when your history reaches that far, so not on "All".' },
      { title: 'Your ramp test, drawn', text: 'Breathing across the season now opens on your newest ramp test with breathing: the air you breathed through the test as a smoothed line, the power you rode as steps (or your heart rate), each threshold marked, and three bars of zones laid along the test beneath: as the test suggests, as set now, and as your rides suggest. A solid line is a threshold the test read; a dashed one is placed from the rate of air you have set. Where there is no such test, the two strips of zones lead the page as before.' },
      { title: 'Breathing from rides on the road is now read', text: 'A ride\'s breathing was counted only while power sat inside one narrow band for half a minute, which power on the road almost never does, so outdoor rides with the breathing sensor gave nothing. Each second is now judged by the average power of the half-minute to it. Your rides with the sensor are read again once, which may take a few minutes the first time you open the app.' },
      { title: 'Breathing thresholds against your zones', text: 'Breathing across the season now opens on two strips: your zones as set now, and as your two breathing thresholds would set them, with every boundary that would move and a button to take the suggestion to Settings, where nothing changes until you save. By power, by heart rate, or both. A rider with no power meter gets it by heart rate. The curve of breathing is behind "Show the breathing behind this".' },
      { title: 'Durability at four lengths', text: 'Late efforts are read at 1, 5, 10 and 20 minutes. "By length" draws fresh against late with the fade between them shaded. Your long rides are read again once for this.' },
      { title: 'Are my zones right? always answers', text: 'It looks back from today (12 weeks unless you choose 4 weeks, 6 months or a year), sorts every effort by your zones as they are set now, and judges every zone that has any steady riding. A reading resting on few efforts is marked tentative. It no longer follows the page\'s period, and a new FTP no longer empties it.' },
      { title: 'Things you have done more than once, in three steps', text: 'Choose what to look at, see every attempt, see two of them over each other. The chosen tile is tagged "Showing", each step names what it shows, and a ride from outside the group brings a way back.' },
      { title: 'The boxes under a large chart keep their places', text: '"Over this range" and "Against another time" are one table, The numbers. The boxes sit in two fixed rows of equal height.' },
      { title: 'A pressed point stays', text: 'On every chart in the Lab, pressing a point holds it, so its reading beside the chart can be read. The reading box now stays in view below the page heading as you scroll, and the way to a ride or a day is a link inside it. Pressing the held point again lets it go.' },
      { title: 'Large charts: only the title stays pinned', text: 'The description, "How to read this", the range, Overlay, Mark and Show rows now scroll with the chart, so the chart has the screen.' },
      { title: '"Overlay", not "Lay over it"', text: 'The row that puts another measure on a chart is now called Overlay.' },
      { title: 'Setting a morning aside', text: 'The box in the note on Today now reads "Set this morning\'s numbers aside", for any morning you do not want counted, whatever the reason.' },
      { title: '"How to read this" outside the Lab', text: 'Today\'s fitness chart, the plan pages and a ride\'s charts now explain themselves behind the same link as the Lab.' },
      { title: 'Breathing: your thresholds on your power zones', text: 'A new chart on Breathing across the season runs across power: your heart rate and the air you breathe as two lines, your power zones as colored bands behind them, and each breathing threshold you have set as an upright line at the power where your breathing reaches it. It needs rides with a breathing sensor and a power meter.' },
      { title: 'Durability, answer first', text: 'A dial for the share of your fresh power you hold late in a ride, with the period before beside it; one bar for each ride against the 90% line; and fresh against late at 5 and at 20 minutes under By length. Pressing a bar reads that ride beside the chart.' },
      { title: 'Have I improved? Choose the length on the power line', text: 'The lengths run along the foot of the power line. Press one and the figures, the label, the chart and its note all show that length.' },
      { title: 'Zone bands are easier to tell apart', text: 'Wherever a chart in the Lab draws zones as colored bands, each band now has its full color in a bar along its edge and a pale line between it and the next.' },
      { title: '"How to read this" on every chart', text: 'Every large chart, every page in the Lab and every Insights page now has it, written for that chart. "Days set aside" is now "Mornings you set aside", is offered only on charts of morning readings, and is explained there.' },
      { title: 'Fitness, fatigue and form: a press stays on the chart', text: 'The day is read out beside it, with a link to that day on the calendar.' },
      { title: 'Your numbers, kept between devices one by one', text: 'Each of your numbers (FTP, thresholds, zone tables, weight and the rest) now carries the time it last changed, and your devices keep the latest of each. Before, a device that had sat unused could put every number back to what it held, and breathing thresholds set elsewhere were lost.' },
      { title: 'Edit first carries all three zone tables', text: 'When the coach suggests zones and you press Edit first, the breathing table goes into Settings with the power and heart-rate tables, and nothing is called taken until you press Save. A suggestion you have answered can be opened again with "Show that suggestion again".' },
      { title: 'A Back button on every page', text: 'In the same place on every page, whenever there is a page behind this one. It returns you to where you were, as you left it: the open chart, its period, your filters and your place on the page. On a Mac keyboard, Command and [ does the same.' },
      { title: 'Pressing a point on a large chart stays on the chart', text: 'It selects that day and shows the day in full beside the chart: each measure showing, how it sits against your normal, and your other readings of the same kind. An activity is offered as a link, and only for a measure an activity explains.' },
      { title: 'Have I improved? over your whole history', text: 'A period with nothing the same length before it, such as "All", is judged in two halves, the later against the earlier, and says so.' },
      { title: 'A reading that stops arriving is said', text: 'When a morning reading that used to arrive has stopped for a week while your others still come, Today says so, with what to check.' },
      { title: 'Help: two devices measuring the same thing', text: 'Why a chart can jump when a watch and a ring both feed Intervals.icu, with a made-up example, and how to give each reading one source.' },
      { title: 'Nothing of yours is removed by the app', text: 'The last update removed a few scattered mornings from long before your record once on each device. That rule is gone: such days are passed over by the charts and left where they are.' },
      { title: 'Zones: Week by week fits its box', text: 'However many weeks the period holds.' },
    ],
  },
  {
    id: '2026-12-01', date: '1 December 2026', items: [
      { title: 'One start of your history, everywhere', text: 'The Lab\u2019s pages and the large view of a measure now agree on where your history begins. A few scattered mornings from years before your first activity no longer stretch "All" over empty years.' },
      { title: 'Fitness from your first activity', text: 'The fitness line is worked from your first activity, however long ago. It used to stop two years back.' },
      { title: 'Have I improved? lines up', text: 'Before, Now and Change sit under their headings on every row, the panel beside the list keeps its contents inside it, and when the lengths of effort disagree the power line says which improved, slipped or held.' },
      { title: 'Charts keep inside their axes', text: 'In the large view, weekly bars are drawn over whole weeks so none runs past either end, each date names the week above it, long spans say the year in full, and "your normal" is named above the chart instead of over the line.' },
      { title: 'A few readings are shown as what they are', text: 'A measure with only a few readings in the range (how your power holds late in a ride, for one) is drawn as dots with no line between them, and each reading is listed beneath with its ride. With fewer than three, the list stands in place of the chart.' },
      { title: 'Durability measures', text: 'The family of single durability measures in the Lab is now called "Durability measures", so only the page built for the subject is called "Durability".' },
    ],
  },
  {
    id: '2026-11-30', date: '30 November 2026', items: [
      { title: 'Have I improved? now answers', text: 'The Lab page opens on a plain answer for the period you choose against the one before it, with four kinds of evidence: the power you can hold, what the same work costs your heart, how you last, and the same thing done again. Each gives before, now and the change, and the size a change must pass to count, worked from your own riding. On an upright phone each is a card that opens where it is.' },
      { title: 'Am I getting fitter? draws on it', text: 'The Insights answer now also weighs what steady work costs your heart, how you last on long rides, and the rides you repeat.' },
      { title: 'A day is named for where its work mostly was', text: 'On The year in days, a ride with a few minutes of hard starts and hills is no longer called a sprint day. A ride your calendar ties to a workout is the kind that workout is.' },
      { title: 'History said as it is', text: 'Settings, History now says where your activities came from (Intervals.icu, straight from Garmin, or files), counts them again while an import runs, and checks activities and wellness separately when it works out whether a device has everything Intervals.icu holds.' },
      { title: 'An activity that arrives without its detail', text: 'If Intervals.icu sends an activity as an empty entry, Today says so once and why, and offers to bring it from Garmin with your key, or to add the key. The activity is marked "detail missing" and nothing counts it until it is filled.' },
      { title: '"Display", not "Lay over"', text: 'Two efforts are now "displayed over each other".' },
    ],
  },
  {
    id: '2026-11-29', date: '29 November 2026', items: [
      { title: 'Are my zones right? rebuilt around your average steady effort', text: 'The grid of power zones against heart-rate zones is gone: it counted every short effort against a heart that had not yet caught up. In its place, your steady efforts in each power zone are lined up and averaged, and the page shows where your heart settles against the heart-rate zone of the same number. The exact gap at each boundary is one tap further in. The zones above threshold are left to your tests.' },
      { title: 'Sprint days counted properly', text: 'A year in days called a day a sprint day when short surges added up to two minutes. Hard work must now also be a real share of the ride.' },
      { title: 'The same history on every device', text: 'Each device asks Intervals.icu once more for your whole history, so a phone that stopped short now matches the Mac.' },
      { title: 'See the suggested ride from Today', text: 'When Today suggests a different ride, you can open a short view of it there, with a link to its page in the Library.' },
      { title: 'Records, rebuilt as a scoreboard', text: 'Records now sets each record beside your best in the period chosen, with how close the two are. It has four groups: power, rides (longest, most climbing, fastest, top speed), weeks and months, and heart rate. Choose a row to see how that record has moved. A rider without a power meter now has a full page. Heart-rate records have moved here from their own tile.' },
      { title: 'Readings stay put on a phone', text: 'On every Lab chart, the reading now stays on the day you last touched; it used to snap back when your finger lifted.' },
      { title: 'The measured weeks no longer wander', text: 'On Zones, the gold bracket could end up on old weeks after the period was changed. It now starts at the newest weeks whenever the period changes.' },
      { title: 'A shorter update notice', text: 'When Antogo has been updated, the opening notice now says how many things changed and keeps the list behind "See what changed", so it can be dismissed at once.' },
      { title: '"How to read this" opens when asked', text: 'On every Lab chart and on Insights, the explanation of how to read the chart is now behind a "How to read this" link, so the chart comes first on a phone.' },
      { title: 'Records for rides without a power meter', text: 'Top speed and the heart rate you held are now read for rides that have no power, from the copy of the ride already on your device.' },
      { title: 'Steady efforts judged from two minutes in', text: 'On Are my zones right?, a steady effort\'s heart rate is now averaged from two minutes in, when the heart has more nearly settled. Each device reads its rides once more to apply this.' },
      { title: 'The Mac installer', text: 'The installer window comes to the front, and says what to do: drag the app onto Applications.' },
    ],
  },
  {
    id: '2026-11-28b', date: '28 November 2026, evening', items: [
      { title: 'The Mac app updates itself', text: 'When a newer version has been downloaded, press Restart to update. The app closes, replaces itself and opens again in a few seconds. There is no disk image to drag. A copy older than this one updates the old way once more, and by itself from then on.' },
      { title: 'Change a plan\'s goal', text: 'Edit plan now shows the plan\'s goal with its own fields, and Change goal lets you pick a different one. A weight goal has a target weight to fill in.' },
      { title: 'Your thresholds in one place', text: 'Settings, Thresholds and zones, opens with every threshold, the day it was set and where it came from. When a test or your rides with the breathing sensor read a breathing threshold differently from the one set, Today says so and offers Use or Keep.' },
      { title: 'Take one zone table and leave another', text: 'Analyze my zones now has a button under each table: power, heart rate and breathing can each be used on its own.' },
      { title: 'iPad pages fit the screen', text: 'Page headings no longer slide down over the page on an iPad. A smaller iPad held upright has the menu down the side, charts are taller where there is room, and pages keep one width.' },
      { title: 'The Lab in two columns on an iPhone', text: 'The Lab\'s charts sit two across on a phone; Insights stays one to a row. Turned sideways, a phone has the menu in a strip down the left.' },
      { title: 'Have I improved?', text: 'In the Lab, in place of Two rides compared. It lists the things you have done more than once, shows every attempt in order, and lays any two over each other. Or start from one ride and Antogo puts forward the rides to compare it with. Rides are never matched by name.' },
      { title: 'Zones, rebuilt', text: 'One choice of weeks drives the whole page. Sort by power, heart rate or breathing; see the weeks against your plan; check your power zones against your heart-rate zones; and open any zone for the rides behind it.' },
      { title: 'What moved your watts per kilo', text: 'Weight and power to weight now says how much of the change came from FTP and how much from weight, shows your power curve per kilo, and has a slider for what a different weight is worth on a climb.' },
      { title: 'One Library', text: 'Your own workouts sit among the rest, marked Yours, with a My workouts filter.' },
      { title: 'Key numbers follow the period', text: 'Each number is compared with the start of the period you choose, and Key numbers and Fitness tests are now two tiles.' },
      { title: 'U.S. spelling', text: 'The app now uses U.S. spelling throughout.' },
      { title: 'Insights and the Lab', text: 'Since the last version: Insights answers how your training is going in plain sentences, and the Lab holds every chart, with Progress folded into it. Both are in the menu.' },
    ],
  },
  {
    id: '2026-11-27b', date: '27 November 2026', items: [
      { title: 'The ride\'s profile is a bar chart on every ride', text: 'Each step is a bar in its zone color, on rides by heart rate and by breathing as well as by power. Steps to come are bright, the one you are riding is outlined, and finished ones are dimmed. By heart rate or breathing, the brighter cap of each bar is the target zone.', help: 'riding' },
      { title: 'The step\'s time is the big number', text: 'On iPhone and iPad the time left in the step is now the larger figure, in a bigger ring. The ride\'s own time sits beside it, smaller.' },
      { title: 'ERG, Resistance, Free ride', text: 'The trainer choice has the same three names on every ride, in three equal parts, with a line under each where there is room. On a ride by heart rate or breathing, ERG means the trainer adjusts itself to keep you in the zone.' },
    ],
  },
  {
    id: '2026-11-27a', date: '27 November 2026', items: [
      { title: 'One ride screen, on iPhone and iPad alike', text: 'While you ride, an iPhone and an iPad now show the same things in the same order: the big number; the step you are on, with its time left in a ring that fills as the step goes by and the ride\'s elapsed time beside it; your other readings, heart rate beside breathing and cadence beside speed; the ride so far; the ride\'s profile; and every step, with the ones done ticked and the next one named.', help: 'riding' },
      { title: 'Two pages on an iPhone', text: 'The iPhone\'s ride is now two pages, Ride and Workout, in place of three. Everything that was on the Numbers page is on Ride.' },
      { title: 'An iPad on its side', text: 'Held on its side, an iPad now has its own ride screen, with the list of steps down the right-hand side. Average and highest heart rate sit with your heart rate.' },
    ],
  },
  {
    id: '2026-11-26f', date: '26 November 2026, night', items: [
      { title: 'The ride player on an upright iPad, on one screen', text: 'Held upright, an iPad now shows each of the player\'s screens whole, with nothing to scroll. Before the ride: what the ride is for, its profile, every step, your devices, the settings and Start ride. While riding: the big number, the step and its cue, your readings, the totals, the workout\'s profile, the step list and the trainer\'s controls. Ride complete: the numbers, the ride, each effort beside what the cues said, and Save ride. Turned on its side, the iPad keeps the wide screen.', help: 'riding' },
      { title: 'The ride\'s profile keeps its shape', text: 'On the upright iPad the profile is drawn at one proportion on all three screens, and no longer stretches to fill spare room.' },
    ],
  },
  {
    id: '2026-11-26e', date: '26 November 2026, late', items: [
      { title: 'The Mac app steps aside for its own update', text: 'When a newer version has been downloaded, the button now reads Quit and open the installer. The app closes as the disk image opens, so dragging the new one into Applications works first time; before, the Mac refused because the old one was still running.' },
    ],
  },
  {
    id: '2026-11-26d', date: '26 November 2026, night', items: [
      { title: 'Paused, said once', text: 'When you stop pedaling and the ride pauses itself, only the Paused panel appears: the extra message that said the same thing is gone, and so is the one that announced the ride carrying on. Start pedaling and the ride carries on, or press Resume.', help: 'riding' },
      { title: 'Save, Download and Discard on both pages after a ride', text: 'On a phone, Ride complete\'s Details page now ends with the same three buttons as Summary, in the same place.', help: 'riding' },
    ],
  },
  {
    id: '2026-11-26c', date: '26 November 2026, evening', items: [
      { title: 'The phone\'s ride screens, put right', text: 'On an iPhone the screen before a ride now fits every size of iPhone, whatever it is waiting for. Held on its side, each screen sits centered, with the same margin above as below, and no longer leaves the notch\'s space twice. Labels are no longer cut off. On its side, the Workout page gives most of its width to the chart, with the trainer\'s controls on one line beneath it.', help: 'riding' },
      { title: 'Ride complete, on a phone', text: 'After a ride a phone now shows two pages that each fit the screen: Summary, with the ride\'s numbers, its chart, how it felt and Save ride; and Details, with each effort and what the cues said. Swipe between them, or press a page\'s name at the foot.', help: 'riding' },
    ],
  },
  {
    id: '2026-11-26b', date: '26 November 2026, afternoon', items: [
      { title: 'The Mac app downloads its own updates', text: 'When a newer version is ready, press Download once: the app fetches the file to your Downloads folder itself and shows how far it has got, with a Cancel. When the whole file has arrived and been checked, press Open. Nothing already in Downloads is replaced or removed.' },
      { title: 'The ride on a phone, one screen at a time', text: 'While you ride, a phone now shows three pages that each fit the screen, upright or on its side: Ride, Numbers and Workout. Swipe sideways between them, or press a page\'s name at the foot. Nothing sits below the fold.', help: 'riding' },
      { title: 'Before the ride, on one screen', text: 'On a phone the ride, your devices, how the ride runs and Start ride are all on one screen. Press the chart to see the steps, and press a device\'s box to choose or change it.', help: 'riding' },
    ],
  },
  {
    id: '2026-11-26', date: '26 November 2026', items: [
      { title: 'A ride carries on when the app is not in front', text: 'On iPhone and iPad you can switch to another app or lock the screen during a ride: every reading is kept, the trainer keeps to its targets, and the screen catches up when you return. The Mac app and a browser tab carry on when hidden too.', help: 'riding' },
      { title: 'Help, rebuilt as pages', text: 'Help now opens on a few topics. Each page is one task: numbered steps, with a picture of the screen beside each, and the full detail folded away below. Press a picture to see it larger.', help: 'start' },
    ],
  },
  {
    id: '2026-11-25b', date: '25 November 2026, evening', items: [
      { title: 'Ride with your trainer on iPhone and iPad', text: 'The ride player now reaches smart trainers, power meters, heart-rate sensors and other sensors through the iPhone\'s or iPad\'s own Bluetooth, and is on the iPhone for the first time. The screen stays on while you ride.', help: 'guide-trainer' },
      { title: 'Restoring a backup keeps what is newer on a device kept in step', text: 'On a device kept in step with your others, a restore keeps the newer version of each thing. On a device that stands alone, the backup replaces what is there, as it was when it was made, even where what is there is newer. If that device is later kept in step with your others, the newer version of each thing is kept. Going back to an old backup on every device is its own action in Settings, and warns first.', help: 'guide-devices' },
      { title: 'Help, with pictures', text: 'Help now starts with short guides, pictures of the app as it looks on the device in your hand, step-by-step fixes for common problems, and Check my setup, which tests each connection you have made.', help: 'check' },
      { title: 'A new app icon', text: `${APP_SHORT_NAME} has a new blue icon on the Mac, iPhone, iPad and in the browser.` },
    ],
  },
  {
    id: '2026-11-25', date: '25 November 2026, morning', items: [
      { title: 'Nothing to connect before you begin', text: `${APP_SHORT_NAME} opens straight into setup. Connecting Intervals.icu, adding a Garmin key and restoring a backup are each optional, and each can be done later in Settings.` },
      { title: 'You choose whether a device joins your others', text: 'A device that finds your saved copy from another device combines nothing until you choose: keep it in step, or keep it separate.', help: 'guide-devices' },
      { title: 'A signed app for the Mac', text: 'The Mac app opens with a double-click, with no warning.' },
    ],
  },
];

const SEEN = 'whatsNewSeen';
export const latestNews = (): NewsEntry => WHATS_NEW[0];

/** Entries newer than the one last seen on this device, newest first. */
export function unseen(seen: string | null): NewsEntry[] {
  if (!seen) return [WHATS_NEW[0]];
  const i = WHATS_NEW.findIndex((e) => e.id === seen);
  return i < 0 ? [WHATS_NEW[0]] : WHATS_NEW.slice(0, i);
}

export function NewsList({ entries }: { entries: NewsEntry[] }) {
  return (
    <div class="news">
      {entries.map((e) => (
        <div key={e.id}>
          <p class="eyebrow" style="margin:0 0 4px">{e.date}</p>
          <ul>{e.items.map((it) => <li key={it.title}><b>{it.title}.</b> {it.text}{it.help && <> <a href={`#/help?s=${it.help}`}>More in Help</a></>}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

/**
 * The sheet shown once after an update. A new installation has nothing to be told is new: it is marked as seen
 * before setup, and the sheet never appears there.
 */
export function WhatsNewSheet() {
  const [show, setShow] = useState<NewsEntry[] | null>(null);
  useEffect(() => {
    void (async () => {
      const seen = await getSetting<string | null>(SEEN, null);
      if (!(await db.profile.get('me'))) { if (seen !== latestNews().id) await setSetting(SEEN, latestNews().id); return; }
      if (seen === latestNews().id) return;
      setShow(unseen(seen));
    })().catch(() => undefined);
  }, []);
  // The list itself stays closed until asked for (Todd, 29 Nov 2026): a long list had to be scrolled through before
  // the sheet could be dismissed. The sheet says how much changed, and the buttons are always in reach.
  const [open, setOpen] = useState(false);
  const close = () => { setShow(null); void setSetting(SEEN, latestNews().id); };
  const box = useDialog(close, !!show?.length);
  if (!show?.length) return null;
  const count = show.reduce((t, e) => t + e.items.length, 0);
  return (
    <div class="bt-back" onClick={close}>
      <div class="bt-sheet panel" ref={box} role="dialog" aria-modal="true" aria-label={`What's new in ${APP_SHORT_NAME}`} style="max-width:560px" onClick={(e) => e.stopPropagation()}>
        <h2 style="margin:0 0 10px">What's new in {APP_SHORT_NAME}</h2>
        <p style="margin:0">{APP_SHORT_NAME} has been updated, with {count === 1 ? 'one change' : `${count} changes`} since you last opened it.</p>
        <div class="row wrap" style="margin-top:14px;justify-content:flex-end;gap:8px"><button class="btn quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the list' : 'See what changed'}</button><button class="btn primary" onClick={close}>Got it</button></div>
        {open && <>
          <div class="prose" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)" onClick={(e) => { if ((e.target as HTMLElement).tagName === 'A') close(); }}><NewsList entries={show} /></div>
          <div class="row" style="margin-top:12px;justify-content:flex-end;gap:8px"><a class="btn quiet" href="#/help?s=new" onClick={close}>All of it, in Help</a><button class="btn primary" onClick={close}>Got it</button></div>
        </>}
      </div>
    </div>
  );
}
