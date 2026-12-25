import type { ComponentChildren } from 'preact';
import { APP_NAME, APP_SHORT_NAME, BIKE_COMPUTER_NAME } from '../../../appName';
import { family, fixedNumbers, metricNames, midSentence } from '../../../engine/metrics';
import { inApp } from '../../../shell';
import type { Article } from '../articles';
import { Note, Sec, Step, Steps, Table } from '../parts';
import { keyWords, MATCHED, MATCH_CAN_BE_WRONG, NOTE_HOLDS } from '../../dataWords';

/**
 * The pages of "Connect Intervals.icu", "Your first week", "Ride a workout outdoors", "Send a session to your device",
 * "Settings" and "Something else looks wrong" (23 Dec 2026): what used to be a long account folded away at the foot of
 * each, now one short page for each subject, on the model of riding.tsx. Settings, cases and choices are tables; steps a
 * rider follows are steps; explanation is prose. Names and numbers that depend on the metrics the rider chose come from
 * engine/metrics when the page is drawn, so a title or summary, which is fixed, never holds one.
 */
const page = (topic: string, parent: string, group: string, p: Omit<Article, 'topic' | 'parent' | 'group'>): Article => ({ ...p, topic, parent, group });
const A = ({ to, children }: { to: string; children: ComponentChildren }) => <a href={`#/help/${to}`}>{children}</a>;
/** The leading metrics' names inside a sentence. */
const intensity = () => midSentence(metricNames().intensity);
const load = () => midSentence(metricNames().load);

const CONNECT = 'Make the connection', AFTER_CONNECT = 'Once it is connected';
const BEGIN = 'Plan and ride', ADJUST = 'As the week goes on';
const PACE = 'Pacing the ride', ROAD = 'The workout on your device';
const SEND = 'Sending a session', DELIVERY = 'Getting it to the device';
const YOU = 'You and the app', ZONES = 'Your thresholds and zones', LINKS = 'Connections', DATA = 'Your data and the app itself';
const RIDES = 'Sessions and activities', FIGURES = 'Numbers and charts', APP = 'Your devices and the app';

const SETUP_PAGES: Article[] = [
  page('start', 'connect-intervals', CONNECT, {
    id: 'connect-intervals-account', title: 'Prepare your Intervals.icu account', summary: 'What to set up at Intervals.icu before you connect it to Antogo.', related: ['connect-intervals-key', 'sending-makers'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} receives whatever your Intervals.icu account holds, so set that account up first. These steps happen on the intervals.icu website.</p>
        <Steps>
          <Step title="Make an account">Go to intervals.icu and sign up. It is free.</Step>
          <Step title="Connect the maker of your bike computer or watch">Open Settings there, connect the maker, and let it import your activities and your wellness readings. Those are your sleep, your resting heart rate, and your heart-rate variability (HRV), which is how much the time between heartbeats varies.</Step>
          <Step title="Tick Upload planned workouts">The box is on the same page, beside the maker. It lets sessions from {APP_SHORT_NAME} reach your device. Approve it if the maker asks you to.</Step>
          <Step title="Connect anything else you use">If you use an Oura ring or Strava, connect it there as well.</Step>
          <Step title="Check your numbers">Your FTP, which is the highest power you can hold in a steady state, and your threshold heart rate, which is your heart rate at that power, belong in the cycling sport settings. If they are blank and you know them, enter them. If you do not, leave them blank, and {APP_SHORT_NAME} will find them with a test.</Step>
        </Steps>
        <p>Allow Intervals.icu a little while to bring in your history before you continue.</p>
      </>
    ),
  }),
  page('start', 'connect-intervals', CONNECT, {
    id: 'connect-intervals-key', title: 'Connect the account to Antogo', summary: 'Where to find your athlete ID and API key, and where to enter them.', related: ['connect-intervals-sync', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} needs two things from your Intervals.icu account: your athlete ID, which says whose account it is, and an API key, which is a long password made for one app to use.</p>
        <Steps>
          <Step title="Copy the ID and the key">At intervals.icu, open Settings and scroll to the Developer section. Your athlete ID is shown there and starts with the letter i. A button makes the API key.</Step>
          <Step title={`Open the connection in ${APP_SHORT_NAME}`}>On a new installation, choose <b>Intervals.icu</b> on the first screen. On one already set up, open Settings, Connections, Intervals.icu.</Step>
          <Step title="Paste both and press Connect">{keyWords('Intervals.icu')}</Step>
        </Steps>
        <Sec>Check your numbers</Sec>
        <p>On a new installation, the next screen shows the numbers that Intervals.icu holds: your FTP, threshold heart rate, maximum heart rate and weight. Correct any that are out of date. For a number you do not know, press <b>I don’t know</b>. The same screen asks for your name, what you ride with, your hours a week, and whether you want miles or kilometers. Then press <b>Start and pull my rides</b>.</p>
        <p>If {APP_SHORT_NAME} is already set up, it asks you before it uses a number from Intervals.icu in place of yours.</p>
        <p>What you ride with decides whether the targets sent to your devices begin as power or as heart rate. You can change that, and every number, in Settings.</p>
      </>
    ),
  }),
  page('start', 'connect-intervals', AFTER_CONNECT, {
    id: 'connect-intervals-sync', title: 'When your activities and readings arrive', summary: 'What the first sync brings, when later ones run, and how to load older years.', related: ['settings-history', 'trouble-missing'],
    body: () => (
      <>
        <p class="h-lead">The first sync runs by itself and brings in the last 120 days of activities and wellness readings. After that, {APP_SHORT_NAME} keeps itself up to date whenever you use it.</p>
        <Table head={['When', 'What happens']} rows={[
          [`You open ${APP_SHORT_NAME}, or come back to it`, 'Your latest activities and overnight readings are fetched, if the last sync was ten minutes ago or more.'],
          ['You press Sync on Today', 'The same things are fetched immediately, however recent the last sync was.'],
          ['Any later sync', 'Each sync covers the last two weeks, so that a recording uploaded late, or changed afterward, is brought in too.'],
        ]} />
        <p>The line under the Sync button on Today says when the last sync was. Two devices show the same numbers once both have synced.</p>
        <Sec>Load older years</Sec>
        <p>This step is optional and recommended. Open Settings, History, and press <b>Back one year</b> or <b>Back two years</b>. The Lab can then show long periods, and your power curve, which is the highest power you have held for each length of effort, and your fitness are worked out from your whole record. Do this on one device. Your other devices load back to the same date by themselves.</p>
      </>
    ),
  }),
  page('start', 'connect-intervals', AFTER_CONNECT, {
    id: 'connect-intervals-next', title: 'What to set up next', summary: 'Your other devices, the coach, and the checklist on Today.', related: ['devices', 'settings-coach', 'first-week'],
    body: () => (
      <>
        <p class="h-lead">With Intervals.icu connected, you can make a plan and ride. Two further steps are optional: connecting your other devices, and adding a coach.</p>
        <Table head={['Step', 'What to do']} rows={[
          ['Your other devices', `${APP_SHORT_NAME} is an app for iPhone and iPad, an app for the Mac, and a page in a web browser. Enter the same athlete ID and API key on each one.`],
          ['Keeping them in step', <>Each copy asks whether to share its plan and settings with the others. The way we recommend is your Antogo folder. See <A to="devices">Use more than one device</A>.</>],
          ['The coach', 'The coach is an AI service that reads your training and advises you. Get an API key from Anthropic (Claude), OpenAI (ChatGPT) or Google (Gemini), and enter it in Settings, Connections, Your coach.'],
        ]} />
        <Sec>The Getting started checklist</Sec>
        <p>Today shows a list called <b>Getting started</b>. It ticks each step as you complete it, and <b>Dismiss</b> removes it. With Intervals.icu connected, the steps are to connect, sync, put a plan on your calendar, send the week to your devices, and then ride, sync and open the activity. Without a connection there are two: put a plan on your calendar, and either ride a session in the ride player or bring in an activity from its file.</p>
      </>
    ),
  }),
  page('start', 'connect-intervals', AFTER_CONNECT, {
    id: 'connect-intervals-watch', title: 'Prepare a watch for strength and mobility', summary: 'A one-time setup on the watch, needed only if you follow those sessions on it.', related: ['sending-routes', 'trouble-record'],
    body: () => (
      <>
        <p class="h-lead">Some watches, including Garmin’s, show the text of each step only during a bike activity. For that reason {APP_SHORT_NAME} sends strength and mobility sessions as indoor rides, so that the name of each exercise appears on the watch.</p>
        <p>Set the watch up once, and only if you will follow these sessions on it.</p>
        <Steps>
          <Step title="Copy the Indoor Bike activity profile">An activity profile is the watch’s name for a kind of activity and the screens that go with it. Make a copy of the one called <b>Indoor Bike</b>.</Step>
          <Step title="Give the copy a name">Choose one you will recognize, such as “{APP_NAME}”.</Step>
          <Step title="Give it one data screen">Put heart rate, laps, lap time, the timer and heart-rate zone on it.</Step>
          <Step title="Start your sessions from that profile">Press the lap button at the end of each set.</Step>
        </Steps>
        <Sec>How the recording is filed</Sec>
        <p>{APP_SHORT_NAME} recognizes the recording by its name and files it as the strength or mobility session that it was, not as a ride. If a recording is filed wrongly, open it and correct it: see <A to="trouble-correct">Correct an activity</A>.</p>
      </>
    ),
  }),
];

const WEEK_PAGES: Article[] = [
  page('start', 'first-week', BEGIN, {
    id: 'first-week-plan', title: 'Make a plan and get the week onto your devices', summary: 'From your goal and your hours to sessions you can ride.', related: ['plan', 'sending-routes', 'sending-button'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} builds a plan from your goal, the time you have and the equipment you own. Nothing reaches your calendar until you have read the plan and accepted it.</p>
        <Steps>
          <Step title="Open Plan and choose a goal">The goal can be an event on a date, a higher FTP, a higher VO2max, longer rides, your weight, or general fitness. FTP is the highest power you can hold in a steady state. VO2max is the most oxygen your body can use at full effort.</Step>
          <Step title="Describe your week">Enter the hours you have on each day, where you can ride each day, and your equipment.</Step>
          <Step title="Press Build the plan">Read the result, and change your answers if it does not suit you.</Step>
          <Step title="Press Put it on the calendar">Your sessions then appear on Today and on the Calendar.</Step>
        </Steps>
        <Sec>Get the sessions onto your device</Sec>
        <p>The {BIKE_COMPUTER_NAME} bike computer app for iPhone shows your planned rides by itself once it is connected to your Antogo folder.</p>
        <p>For another bike computer or watch, press <b>Send this week to my devices</b> on the week’s heading in the Calendar. It sends every session you have not sent yet, and rides go with your default targets. The arrow beside it sends them all with the other kind of target, or lets you choose for each ride. The sessions go to your Intervals.icu calendar, which passes them to the devices you have connected there. Each device receives them at its next sync.</p>
      </>
    ),
  }),
  page('start', 'first-week', BEGIN, {
    id: 'first-week-ride', title: 'Do a session and see the result', summary: 'How a recording completes its session, and what the verdict means.', related: ['activities', 'trouble-matching', 'riding-end'],
    body: () => (
      <>
        <p class="h-lead">Ride the session on your trainer or on your device. {APP_SHORT_NAME} then matches the recording to the planned session and compares the two.</p>
        <Steps>
          <Step title="Do the session">Start the workout on the device and follow its steps. The device shows each target and beeps at each change.</Step>
          <Step title="Let the recording arrive">Rides from the ride player are already here. Rides from {BIKE_COMPUTER_NAME} arrive through your Antogo folder. For a connected platform, wait until the recording has reached it, and then press <b>Sync</b> on Today.</Step>
          <Step title="Open it in Activities">The session and its recording are now one row, marked Done, with what you recorded.</Step>
        </Steps>
        <p>A recording completes a session only if it lasted at least five minutes and a fifth of the planned time. A watch button pressed by accident therefore completes nothing.</p>
        <Sec>The verdict on a planned ride</Sec>
        <Table head={['Verdict', 'What it means']} rows={[
          ['As planned', `The time and the ${load()} were both within 10% of the plan.`],
          ['Close to plan', `The time was within a quarter of the plan either way, and the ${load()} within 30%.`],
          ['Shorter or longer than planned', 'The time was further from the plan than that. Below half of it, or above half as much again, the ride was much shorter or much longer.'],
          ['Harder or easier than planned', `The ${load()} was more than 30% above or below the plan, or above or below what that much time was meant to cost.`],
        ]} />
        <p>Below the verdict, the page compares each interval with its target.</p>
      </>
    ),
  }),
  page('start', 'first-week', ADJUST, {
    id: 'first-week-changes', title: 'When Antogo recommends a change to your plan', summary: 'Where recommendations appear, who makes them, and how you answer.', related: ['first-week-threshold', 'changing', 'coach'],
    body: () => (
      <>
        <p class="h-lead">Each day {APP_SHORT_NAME} checks your plan against what you have done and how well you have recovered. If something should change, Today shows the number of recommended changes and a <b>Review</b> button. Your plan stays as it is until you accept.</p>
        <p>Each change has <b>Accept</b> and <b>Reject</b>, and there are buttons to accept or reject them all. Changes you make yourself in Edit plan work differently: under Preview changes, you tick the ones you want and press <b>Save</b>.</p>
        <Sec>Who recommends the changes</Sec>
        <Table head={['The coach', 'What happens']} rows={[
          ['Is on', 'The coach decides, from your recent riding, your overnight readings and your notes, and gives a reason beside each change. Today says “Checking your plan…” until it answers, which can take about a minute.'],
          ['Is off', `${APP_SHORT_NAME} recommends changes from its own check of the same information, with its reasons.`],
        ]} />
        <Sec>How your response is judged</Sec>
        <p>Each morning the check looks at how you are responding to your training, for example to a very long ride, a hard week or a poor night’s sleep. It compares you with your own record and not with fixed limits. If today should be easier, it says so and recommends a change.</p>
        <p>Today lists changes for the next two weeks. Later ones wait until they are closer, unless something needs them now, such as fitness that has moved away from the plan, a missed session, or a large ride you had not planned.</p>
      </>
    ),
  }),
  page('start', 'first-week', ADJUST, {
    id: 'first-week-threshold', title: 'What counts as a change, and what stays fixed', summary: 'Small differences are not reported, and the shape of the plan is kept.', related: ['first-week-changes', 'plan', 'changing'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} recommends a change only when the difference matters to your training, so that you are not asked about small adjustments every day.</p>
        <Table head={['Difference', 'When it is recommended']} rows={[
          ['A different kind of session', 'Antogo always recommends this, for example when a hard ride should become an easy one.'],
          ['A longer, shorter, harder or easier ride', `The ride must differ by more than 12%, and by at least 10 minutes or ${fixedNumbers().load.same} points of ${load()}.`],
          ['A longer, shorter, harder or easier session of another kind', `The session must differ by more than 15%, and by at least 10 minutes or ${fixedNumbers().load.same} points of ${load()}.`],
          ['A session on another day', 'You see the move as one change, such as “moves here from Saturday”. Any mobility session that goes with it moves too.'],
        ]} />
        <p>{metricNames().load} is one number for how much a session took out of you, from how hard it was and how long it lasted.</p>
        <Sec>What stays the same</Sec>
        <p>The kind of hard session already planned for a day is kept unless the reasons for it have clearly changed. A day of efforts near your FTP, for example, does not become a day of slightly easier ones without cause.</p>
        <p>The work of a missed session is not added to the days that are left. The phases of the plan, which are the weeks that build endurance, the weeks of harder training and the recovery weeks, stay where they were when you made it.</p>
      </>
    ),
  }),
];

const OUTDOOR_PAGES: Article[] = [
  page('riding', 'outdoors', PACE, {
    id: 'outdoors-intensity', title: 'Use intensity to pace the whole ride', summary: 'One figure tells you whether an outdoor ride is as hard as it was meant to be.', related: ['outdoors-kinds', 'outdoors-screen', 'effective-power'],
    body: () => (
      <>
        <p class="h-lead">Pace an outdoor ride by its {intensity()}. It compares the whole ride so far with your FTP, the highest power you can hold in a steady state, and it can be read on any road.</p>
        <p>Outdoors, your power rises on hills and into the wind, and falls on descents and in traffic. Average power hides the hard moments, because the easy ones bring it down again. {metricNames().intensity} does not. It starts from {midSentence(metricNames().power)}, which gives harder riding more weight, and divides that by your FTP. At 1.00, a ride is as demanding as riding steadily at your FTP for the same time.</p>
        {family() === 'effective'
          ? <p>Effective Intensity is Antogo’s own measure. In our study of more than a million rides from thousands of riders, the power behind it followed most riders’ heart rates more closely than the calculation in common use. It gives you a truer figure to ride by on an uneven road.</p>
          : <p>You have chosen conventional metrics in Settings, so this page speaks of Intensity. With Antogo’s metrics chosen, the figure is Effective Intensity, which is truer to how your own body responds on an uneven road.</p>}
        <Steps>
          <Step title="Before the ride, note the planned figure">The workout’s page shows the {intensity()} it was planned at, under its name.</Step>
          <Step title="During the ride, compare">The {BIKE_COMPUTER_NAME} bike computer app for iPhone shows your {intensity()} live. On an endurance ride, ease off if it goes above the planned figure, especially on climbs. In a ride with intervals it rises during the efforts, so ride those by power and compare at the end.</Step>
          <Step title="Afterward, check the result">The activity’s page shows the {intensity()} of the finished ride. At about the planned figure, the ride was as hard as intended.</Step>
        </Steps>
      </>
    ),
  }),
  page('riding', 'outdoors', PACE, {
    id: 'outdoors-kinds', title: 'Pace each kind of ride', summary: 'Easy rides, steady efforts and short efforts each need a different approach on the road.', related: ['outdoors-intensity', 'outdoors-heart-rate', 'library'],
    body: () => (
      <>
        <p class="h-lead">Use {intensity()} to judge the whole ride, and the power on your screen to ride each effort within it.</p>
        <Sec>Easy and endurance rides</Sec>
        <p>These are ridden in zone 2, an effort you can keep up for hours. Keep your power inside the range on every climb. You use little power on descents, so on hilly roads your average may finish low in the range or a little below it. Do not ride the climbs harder to make up for that. If the ride’s {intensity()} is about the planned figure or lower, the ride did its job. If it is well above, you rode the climbs too hard.</p>
        <Sec>Steady efforts</Sec>
        <p>Tempo, sweet spot and threshold are steady efforts, from moderately hard up to about your FTP. Choose a flat road or one long, even climb, and avoid a road that keeps rising and falling. Keep your power, averaged over 3 or 10 seconds, inside the range. Afterward, look at the average power of each lap. The effort was on target if that average is inside its range. If your power varied a lot within a lap, the lap was harder than its average suggests. Ease off on the rises next time.</p>
        <Sec>Short, hard efforts</Sec>
        <p>VO2max efforts are the hard efforts of a few minutes that train your body to use more oxygen. For these, and for anything harder, ride by the average power of the lap. The effort is over before any other figure has settled.</p>
      </>
    ),
  }),
  page('riding', 'outdoors', PACE, {
    id: 'outdoors-screen', title: 'What to show on your bike computer', summary: 'A few figures are enough to follow a workout on the road.', related: ['outdoors-intensity', 'sending-routes'],
    body: () => (
      <>
        <p class="h-lead">Set up one screen for workouts, with only the figures you need, so that you can read it at a glance and keep your eyes on the road.</p>
        <Table head={['Figure', 'What it is for']} rows={[
          ['3-second power', 'The figure is your power now, averaged over three seconds so that it can be read. Use it to stay inside the target range.'],
          ['Lap average power', 'The figure is your average since the current step began. Use it for short, hard efforts, and to check steady ones.'],
          ['Lap time', 'You can see how long you have been in the current step.'],
          [metricNames().intensity, `You can see how hard the whole ride has been so far. ${BIKE_COMPUTER_NAME} shows it live, for the ride and for the lap.`],
        ]} />
        <p>In {BIKE_COMPUTER_NAME} you can place any of these figures on your ride pages. On a Garmin Edge, or another bike computer, put the first three on a workout data screen.</p>
        <Sec>Other bike computers’ figures</Sec>
        {family() === 'effective'
          ? <p>Many bike computers have a figure of their own for uneven riding. It is calculated in a different way, and on a hilly ride it is higher than Effective Power, so do not compare it with an Effective Intensity planned in {APP_SHORT_NAME}. Ride by the power on the screen. {APP_SHORT_NAME} works out Effective Power and Effective Intensity when the ride arrives.</p>
          : <p>If your bike computer does not show Intensity, ride by the power on the screen. {APP_SHORT_NAME} works out Weighted power and Intensity when the ride arrives, and shows both on the activity’s page.</p>}
      </>
    ),
  }),
  page('riding', 'outdoors', PACE, {
    id: 'outdoors-heart-rate', title: 'Pace by heart rate on the road', summary: 'Heart rate responds late, so ease off before it reaches the limit.', related: ['outdoors-kinds', 'riding-hr', 'sending-button'],
    body: () => (
      <>
        <p class="h-lead">You can ride outdoors by heart rate, without a power meter. Your heart rate follows a change in effort a minute or two later, so you need to act before the number tells you to.</p>
        <Table head={['Where you are', 'What to do']} rows={[
          ['On a climb', 'Ease off as your heart rate rises toward the top of the range. If you wait until it passes the top, it can keep rising for a while after you ease off.'],
          ['At the start of a new step', 'Change your effort once, and then hold it. Your heart rate will be outside the new range at first, even when you are riding correctly.'],
        ]} />
        <Sec>Getting heart-rate targets on your device</Sec>
        <p>A device takes one kind of target in each workout. To make heart rate your default, open Settings, You, and choose <b>Heart rate</b> under <b>Targets sent to your devices</b>. To send a single ride by heart rate, use the arrow beside the Send button.</p>
        <Sec>Judging the ride afterward</Sec>
        <p>A ride recorded without a power meter has no {intensity()}. {APP_SHORT_NAME} judges how hard it was from your heart rate instead, and gives it a load on the same scale as your other rides.</p>
      </>
    ),
  }),
  page('riding', 'outdoors', ROAD, {
    id: 'outdoors-versions', title: 'The trainer version and the road version', summary: 'Every ride has two versions: narrower ranges for a trainer, wider ones for a road.', thumb: 'workout', related: ['library-ranges', 'sending-version', 'outdoors-kinds'],
    body: () => (
      <>
        <p class="h-lead">Every ride in {APP_SHORT_NAME} has two versions. On a road, hills and wind move your power about, so the road version has wider ranges, and your average over each step is what counts. Both versions have the same length and the same purpose.</p>
        <p>Press <b>Trainer</b> or <b>Road</b> on the ride’s page to see each one. <A to="library-ranges">Why every target is a range</A> lists how wide the ranges are.</p>
        <Sec>When the steps differ too</Sec>
        <p>Most rides have the same steps in both versions. A change that is simple on a trainer can be hard to follow on a road, so some rides have road steps of their own, such as a longer and gentler effort in place of a very short one. Where two efforts would be too alike to tell apart on a road, they are joined into one steady effort at their average. The ride’s page says when its road steps are different.</p>
        <Sec>Which version is used</Sec>
        <Table head={['Where', 'The version']} rows={[
          ['The ride player', 'The player uses the trainer version.'],
          [BIKE_COMPUTER_NAME, `${BIKE_COMPUTER_NAME} always uses the road version.`],
          ['Your calendar and Today', 'After you send a ride, you see the version you sent. Before that, your plan’s setting for the weekday decides. Outside a plan you see the trainer version, or the road version for a ride written for the road.'],
          ['A ride you send, or a file', <>You choose: see <A to="sending-version">Choose the version when you send or export a ride</A>.</>],
        ]} />
        <p>A workout you built has both versions too. The trainer version keeps the ranges you typed, and shows a single number as a range around it.</p>
        <Sec>Rides best done on the trainer</Sec>
        <p>A few rides change too quickly to follow on any road, or have drills that are safe only indoors. Their page says so, and names a similar Library ride for the road where there is one.</p>
      </>
    ),
  }),
];

const SENDING_PAGES: Article[] = [
  page('riding', 'sending', SEND, {
    id: 'sending-routes', title: 'How a session reaches your device', summary: 'There are three ways, and the device you use decides which.', related: ['sending-button', 'sending-makers', 'devices'],
    body: () => (
      <>
        <p class="h-lead">A session reaches your device directly through your Antogo folder, through a platform you have connected, or as a file that you copy yourself.</p>
        <Table head={['Your device', 'How the session gets there']} rows={[
          [`The ${BIKE_COMPUTER_NAME} app for iPhone`, 'The session arrives directly, through your Antogo folder.'],
          ['Another bike computer or a watch', 'The session goes to a platform you have connected, which today is Intervals.icu. That platform passes it to the maker of your device, and the device receives it at its next sync.'],
          ['Any device that takes workout files', 'You download the workout and put the file on the device.'],
        ]} />
        <Sec>Send to {BIKE_COMPUTER_NAME}</Sec>
        <Steps>
          <Step title="Choose your Antogo folder in both apps">Choose it in {APP_SHORT_NAME} under Settings, Connections, Keep your devices in step. In {BIKE_COMPUTER_NAME}, choose the same folder under Settings, Antogo.</Step>
          <Step title="Find your planned rides there">Rides on your {APP_SHORT_NAME} calendar, today’s included, appear by themselves.</Step>
          <Step title={`For any other ride, press Send to ${BIKE_COMPUTER_NAME}`}>The button is on the ride’s page once {BIKE_COMPUTER_NAME} is connected to your Antogo folder. Press it again to take the ride off the list.</Step>
        </Steps>
        <p>The rides you record in {BIKE_COMPUTER_NAME} come back to {APP_SHORT_NAME} through your Antogo folder too.</p>
        <Note title="Some tests are never sent">A test that goes on until you cannot continue, such as the STC test, is ridden in the ride player. It has no fixed list of steps for a device to follow.</Note>
      </>
    ),
  }),
  page('riding', 'sending', SEND, {
    id: 'sending-button', title: 'Choose the targets and send', summary: 'What the Send button does, and what the arrow beside it offers.', related: ['sending-version', 'sending-check', 'settings-you'],
    body: () => (
      <>
        <p class="h-lead"><b>Send to my devices</b> puts a session on your Intervals.icu calendar in one press, with your default targets from Settings. The button is on Today and on the page of a session on your calendar. Nothing is sent until you press it.</p>
        <Sec>What the button says</Sec>
        <p>The button names what it will send, such as “Send to my devices by power, road version”. The arrow beside it offers the other choices.</p>
        <Table head={['Choice', 'What you can send']} rows={[
          ['Targets', 'You can choose power or heart rate, because a device takes one kind of target in each workout.'],
          ['Breathing', <>With breathing zones set, you can also send by breathing. The device then receives the watts that match each breathing zone. {APP_SHORT_NAME} learns those watts when you ride <A to="riding-breathing">by breathing on the trainer</A>.</>],
          ['Version', <>You can send the trainer version or the road version, which has wider ranges. The arrow opens a panel for the targets and the version, with its own Send button.</>],
        ]} />
        <Sec>Send it again</Sec>
        <p>After sending, the page says “Sent to Intervals.icu” with the day and how it went, such as “By power, road version.” <b>Send again</b> and its arrow let you send it another way. Intervals.icu replaces the copy on your devices at its next upload.</p>
        <Sec>Send a whole week</Sec>
        <p>On the Calendar, <b>Send this week to my devices</b> sends every session in the week that has not been sent. Its arrow offers the same choices, for all the rides together or for each one.</p>
      </>
    ),
  }),
  page('riding', 'sending', SEND, {
    id: 'sending-version', title: 'Choose the version when you send or export a ride', summary: 'You decide whether your device gets the trainer version or the road version.', thumb: 'send', related: ['outdoors-versions', 'sending-button', 'export-one'],
    body: () => (
      <>
        <p class="h-lead">When you send a ride to a bike computer or watch, or save it as a file, choose the version for the place where you will ride it. <b>Road</b> has wider ranges, and <b>Trainer</b> has narrower ones.</p>
        <Table head={['What you are doing', 'Where to choose']} rows={[
          ['Sending one ride', 'Press the arrow beside Send to my devices, and choose Road or Trainer.'],
          ['Sending a week', 'Press the arrow beside Send this week to my devices, then Choose for each ride.'],
          ['Saving one ride as a file', 'Press Download, or Download workout file for a ride on your calendar, and choose under Version.'],
          ['Exporting many workouts', 'Choose under Version on the Export page. Each ride’s usual gives every ride the version it would start on by itself.'],
          [`Riding with ${BIKE_COMPUTER_NAME}`, 'There is nothing to choose. The app always uses the road version.'],
        ]} />
        <Sec>Which version it starts on</Sec>
        <p>{APP_SHORT_NAME} remembers your last choice, separately for the days your plan marks as outdoors and as indoors. Until you have made a choice, it follows your plan for that weekday. Outside a plan it starts on the road version, or on the trainer version for a ride that is best done indoors.</p>
        <p>A .zwo, .mrc or .erg file is for a trainer app, so it starts on the trainer version until you choose the other.</p>
        <Sec>What reaches the device</Sec>
        <p>A ride you send, and a .fit file, carry the low and high end of each range, so your device can show both. The .zwo, .mrc and .erg formats hold one number for each step, so each target goes in as the middle of its range.</p>
        <p>To change the version after you have sent a ride, press the arrow beside <b>Send again</b>.</p>
      </>
    ),
  }),
  page('riding', 'sending', DELIVERY, {
    id: 'sending-check', title: 'See where a session will go', summary: 'What the line under the Send button tells you, before and after you send.', related: ['sending-makers', 'trouble-sent'],
    body: () => (
      <>
        <p class="h-lead">Intervals.icu, not {APP_SHORT_NAME}, passes a session on to your devices. {APP_SHORT_NAME} reads your settings there and tells you which makers will receive it. It cannot send to only one of them: every maker you have connected there, with <b>Upload planned workouts</b> ticked, receives the session.</p>
        <Sec>Before you send</Sec>
        <Table head={['What Antogo finds', 'What you see']} rows={[
          ['One or more makers will receive it.', 'A line names them: “Intervals.icu will pass this to your Garmin and Wahoo.”'],
          ['A maker is connected, but its uploads are off.', 'The line says so.'],
          ['An upload filter is set for a maker.', 'The line warns that the filter may skip this session.'],
          ['The session is more than about a week away.', 'The line says that it will reach your devices nearer the day, because Intervals.icu uploads about a week ahead.'],
          ['No maker is set to receive workouts.', 'Steps for setting one up take the place of the button. You can still choose Put it on my Intervals.icu calendar anyway.'],
          ['Your settings cannot be read, for example with no connection.', 'A general line appears, and you can still press Send.'],
        ]} />
        <Sec>After you send</Sec>
        <p>The session’s page shows Intervals.icu’s own message if it recorded a problem with the delivery, and the time of its last upload where it gives one. {APP_SHORT_NAME} never says that a session is on your device, because it cannot know.</p>
        <p>To see the same information at any time, open Settings, Connections, Intervals.icu, <b>Where your workouts go</b>. Press <b>Check again</b> after you change something at Intervals.icu.</p>
      </>
    ),
  }),
  page('riding', 'sending', DELIVERY, {
    id: 'sending-makers', title: 'Find the session on your device', summary: 'What to set for each maker, where the workout appears, and how to use a file instead.', related: ['sending-check', 'trouble-sent', 'export'],
    body: () => (
      <>
        <p class="h-lead">For each maker, open Settings at intervals.icu once, connect the maker, and tick <b>Upload planned workouts</b>. Workouts then appear on the device after it syncs with its maker’s own app.</p>
        <Table head={['Maker', 'Where the workout appears']} rows={[
          ['Garmin', 'Garmin Connect asks you to approve the connection. Workouts appear in its training calendar. On an Edge bike computer they are under Training, Workouts. On a watch, today’s workout is in the training menu of the activity.'],
          ['Wahoo', 'Workouts appear among the plans in the ELEMNT app, and then on the device.'],
          ['Coros, Suunto, Zwift, Huawei and Zepp', 'The place depends on the device. The maker’s own help says where to look.'],
          ['Polar, Hammerhead and others', 'Intervals.icu does not upload workouts to these makers. Use a file instead.'],
        ]} />
        <Sec>Use a file</Sec>
        <Steps>
          <Step title="Open the ride’s page and press Download workout file">The .fit format suits most bike computers and watches. The .zwo format suits Zwift and other indoor apps.</Step>
          <Step title="Put the file on the device">Follow the maker’s instructions, which often use the maker’s own app. On a Garmin device you can connect a cable and copy a .fit file into the folder called NewFiles.</Step>
        </Steps>
        <p>To download many workouts at once, open Settings, Export to other apps.</p>
      </>
    ),
  }),
];

const SETTINGS_PAGES: Article[] = [
  page('devices', 'settings', YOU, {
    id: 'settings-appearance', title: 'Appearance', summary: 'Light or dark, and colors that follow the seasons.', related: ['settings-you', 'settings-metrics'],
    body: () => (
      <>
        <p class="h-lead">These settings change how {APP_SHORT_NAME} looks. Each takes effect immediately, without pressing Save.</p>
        <Table head={['Setting', 'What it does', 'Choices']} rows={[
          ['Theme', 'The whole app has a light or a dark background.', 'Dark and Light stay as you set them. System follows the setting on your phone, tablet or computer.'],
          ['Season colors', 'The app’s colors can change with the seasons.', 'Automatic follows the date. Spring, Summer, Autumn or Winter keeps one season’s colors all year.'],
          ['Hemisphere', 'Automatic needs to know which season it is where you live. The setting appears only while the season is on Automatic.', 'Choose Northern or Southern. It starts from your device’s time zone, and you can change it if that is wrong.'],
        ]} />
        <Sec>When the colors change</Sec>
        <p>On Automatic, the colors change on the first day of March, June, September and December. In the Northern Hemisphere those dates begin spring, summer, autumn and winter. In the Southern Hemisphere the seasons are reversed, so the first of March brings autumn and the first of June brings winter.</p>
        <p>The colors of the training zones do not change with the season. A zone has the same color in every chart, all year.</p>
      </>
    ),
  }),
  page('devices', 'settings', YOU, {
    id: 'settings-you', title: 'You', summary: 'Your details, your units and your week.', related: ['settings-numbers', 'plan'],
    body: () => (
      <>
        <p class="h-lead">These are the facts about you that {APP_SHORT_NAME} uses for your plan, your targets and your figures. Press <b>Save</b> after a change.</p>
        <Table head={['Setting', 'What it does', 'Choices']} rows={[
          ['Name', 'The coach calls you by this name.', 'Enter any name.'],
          ['Resting heart rate', 'Your heart beats at this rate at complete rest.', 'Enter beats per minute, or leave it empty if you do not know it.'],
          ['Weight', 'Antogo uses your weight for power per kilogram, a fair way to compare riders on climbs.', 'Enter pounds or kilograms.'],
          ['Hours per week', 'Your plans start from the training time you have.', 'Enter a number of hours.'],
          ['Birth year', 'The coach works out your age from it.', 'You can leave it empty.'],
          ['Targets sent to your devices', 'Workouts carry this kind of target, because a device takes one kind in each workout.', 'Choose Power or Heart rate.'],
          ['In the ride player, start on', 'The player opens with this target. The setting appears once you have breathing zones.', 'Choose your target above, or Breathing.'],
          ['Distances and Weights', 'The whole app uses the units you choose.', 'Choose Miles or Kilometers, and Pounds or Kilograms.'],
          ['Week starts on', 'Each week in the Calendar and in weekly totals begins on this day.', 'Choose Monday or Sunday.'],
          ['Masters recovery', 'Your plans have more recovery, with a lighter week every third week.', 'Choose On or Off. The setting is meant for riders aged 40 and over.'],
          ['Days you can ride', 'Rides are planned only on these days.', 'Select each day.'],
        ]} />
      </>
    ),
  }),
  page('devices', 'settings', YOU, {
    id: 'settings-metrics', title: 'Metrics', summary: 'Which figures lead throughout the app.', related: ['effective-power', 'numbers', 'outdoors-intensity'],
    body: () => (
      <>
        <p class="h-lead">This setting decides which figures {APP_SHORT_NAME} shows first for your rides, weeks and plans. Both sets stay on the page of every ride with power, so choosing one does not lose the other.</p>
        <Table head={['Choice', 'What leads']} rows={[
          ['Antogo’s metrics', 'Effective Power, Effective Intensity and Effective Load come first.'],
          ['Conventional metrics', 'Weighted power, Intensity and Training load come first. Other popular apps show figures like these.'],
        ]} />
        <Sec>What the three figures tell you</Sec>
        <p>In both sets, the first figure is the steady power that would have been as demanding as the ride. The second divides that power by your FTP, the highest power you can hold in a steady state, to show how hard the ride was for you. The third adds time, to show how much the ride took out of you.</p>
        <p>We recommend Antogo’s metrics. They follow how your body responds to effort more closely, above all on rides with many surges and pauses. On such rides they are usually lower than the conventional figures, and so is the figure called Fitness. A lower figure for that reason does not mean that you are less fit.</p>
        <p>The change takes effect immediately and everywhere, without pressing Save. You can change back at any time.</p>
      </>
    ),
  }),
  page('devices', 'settings', YOU, {
    id: 'settings-player', title: 'Ride player', summary: 'Your remembered trainer and sensors, and how an indoor ride behaves.', related: ['riding-screen', 'riding-pause', 'trainer'],
    body: () => (
      <>
        <p class="h-lead">These settings are for riding indoors in {APP_SHORT_NAME}. They belong to this device only, and they are saved as you change them.</p>
        <Table head={['Setting', 'What it does', 'Choices']} rows={[
          ['Your trainer and sensors', 'The devices remembered here for the next ride are listed.', 'Forget removes one. You can add it again on the ride screen.'],
          ['Power shown as', 'The large power figure is averaged over this many seconds. A longer time gives a steadier figure.', 'Choose each second, or 3, 5 or 10 seconds.'],
          ['Beeps before each step', 'Three beeps sound before the target changes.', 'Choose On or Off.'],
          ['Pause when you stop pedaling', 'The ride pauses and the trainer is released after ten seconds without pedaling.', 'Choose On or Off.'],
          ['Ease off if your cadence drops', 'When the trainer is holding a set wattage, the target is halved if you pedal at under 50 rpm for three seconds. The target returns once you are above 70 rpm.', 'Choose On or Off.'],
          ['Cues written by your AI', 'Your AI provider rewords the ride’s written guidance for you before the ride. A target never changes.', 'Choose On or Off. When it is off, you always see the written guidance.'],
          ['Practice with a simulated trainer', <>Simulated devices are added to the ride screen, so that you can try the player without a bike. Such a ride does not count as training: see <A to="riding-practice">Practice without a trainer</A>.</>, 'Choose On or Off.'],
        ]} />
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-thresholds', title: 'Your thresholds in one place', summary: 'Each threshold with its value, its date and where it came from.', related: ['settings-numbers', 'settings-breathing', 'ftp-verified'],
    body: () => (
      <>
        <p class="h-lead">A threshold is a level of effort above which your body responds differently, and your zones are set from it. The list at the top of <b>Thresholds and zones</b> shows each of yours, the day it was set and where it came from.</p>
        <Table head={['Row', 'What it shows']} rows={[
          ['FTP', 'Your FTP is the highest power you can hold in a steady state. The mark beside it says how it was found, such as “from ramp test”. Only an STC test marks it verified.'],
          ['Supra-Threshold Capacity (STC)', 'Your STC is the work you can do above your FTP before you have to ease off. An STC test measures it.'],
          ['Recovery', 'Your recovery is how much of your STC came back in 3 minutes of easy riding during that test.'],
          ['Threshold heart rate', 'Your heart beats at this rate when you ride at your FTP. There is one figure for the bike and one for activities on foot.'],
          ['First and second breathing thresholds', 'Your breathing changes at these two efforts. Finding them needs a breathing sensor.'],
          ['Breathing zones', 'The row gives the top of zones 1 to 4.'],
        ]} />
        <p>The source can be a test, your rides with a breathing sensor, Intervals.icu, or a number you typed. A breathing threshold names its source when it matches a reading from a test or from your rides. Press a row to open the tab where you can change it.</p>
        <p>FTP and threshold heart rate also have a history in their tabs. Each entry says “from this day, it was this”. You can add, change or remove entries, and {APP_SHORT_NAME} scores each ride with the one in force on its day.</p>
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-numbers', title: 'Set your numbers and zone tables', summary: 'The numbers for the bike and for foot, and how a zone table is entered.', related: ['settings-ftp', 'settings-coach-zones', 'settings-thresholds'],
    body: () => (
      <>
        <p class="h-lead">A zone is a range of effort. Library workouts are written as percentages of FTP, and your zone tables turn each step into watts and into beats per minute. Every workout can therefore show both.</p>
        <Table head={['Setting', 'What to know']} rows={[
          ['FTP, and the power zones', 'Every power target comes from these.'],
          ['Threshold heart rate on the bike, and its zones', 'Every heart-rate target for rides comes from these.'],
          ['Maximum heart rate', 'If you do not know yours, Antogo offers you the figure that a hard effort has shown, and you choose whether to use it. The highest reading of the last year, held for 30 seconds, is shown under the box. Tests are read against whichever is higher.'],
          ['Threshold heart rate on foot, and its zones', 'Runs and walks use these. The figure is usually a few beats above the bike’s.'],
          ['Threshold run pace', 'You can enter the pace you could hold for about an hour. Without it, runs go by heart rate.'],
        ]} />
        <Sec>Two ways to enter a table</Sec>
        <p>Each table has a switch. Enter the top of each zone as a percentage of the threshold, and the zones move when the threshold changes. Enter watts or beats per minute, and they stay where you put them. The table always shows both. <b>Back to standard percentages</b> restores the percentages {APP_SHORT_NAME} starts with.</p>
        <Sec>Save</Sec>
        <p>If Intervals.icu is connected, <b>Save</b> also sends the numbers there. It uses them for the workouts it passes to your devices and for filing your recordings. Your bike computer or watch keeps its own copy, so set the same zones on it once.</p>
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-breathing', title: 'Your breathing thresholds and zones', summary: 'Where they come from, how a new reading is offered, and how to restore an earlier set.', related: ['riding-breathing', 'riding-sensor', 'settings-thresholds'],
    body: () => (
      <>
        <p class="h-lead">With a breathing sensor, {APP_SHORT_NAME} can find the two efforts at which your breathing changes. The Breathing tab holds both, and the zones set from them. Both are in liters of air a minute.</p>
        <Table head={['Threshold', 'What it is', 'How it is found']} rows={[
          ['The first', 'You could ride all day just below this effort.', 'Antogo finds it from your easy and steady rides with the sensor, or from a ramp test ridden with it.'],
          ['The second', 'You cannot sustain more than this for a long effort.', 'Antogo finds it from a ramp test ridden with the sensor.'],
        ]} />
        <p>A ramp test is a test in which the power rises in small steps until you stop. You can also type either number.</p>
        <Sec>When a new reading differs</Sec>
        <p>When a test, or your rides with the sensor, give a reading that is 5% or more from the one set, Today shows a card. Its two buttons use the new reading or keep the one you have. If you keep yours, that reading is not offered again, but a later, different one is.</p>
        <Sec>Your breathing history</Sec>
        <p>The tab ends with <b>Your breathing history</b>, a list of every set of breathing thresholds and zones you have had. <b>Put back</b> restores any of them. Breathing thresholds and zones stay in {APP_SHORT_NAME}, on your own devices, and are not sent to Intervals.icu.</p>
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-ftp', title: 'How Antogo works out your FTP', summary: 'What a ramp test’s result is built from, and why other apps may show another figure.', related: ['ftp-verified', 'settings-coach-ftp', 'ftp-steady-state'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} builds the FTP from a ramp test on more than one source of your own data when they are available. The result is truer to you than one rule applied to every rider. An STC test goes further: it measures your FTP, and only that FTP is called verified.</p>
        <Sec>What a ramp test’s result uses</Sec>
        <Table head={['Source', 'How it is used']} rows={[
          ['Your best minute', 'The result starts from 75% of the highest average power you held for one minute, the standard rule for a ramp test.'],
          ['Your breathing', 'If you wore a breathing sensor and rode past your second breathing threshold, the power at that threshold is included. It counts for more when the threshold showed clearly.'],
          ['Your recent rides', 'If they include enough hard efforts of different lengths, the power that those efforts show you can sustain is included.'],
          ['Your heart rate', 'Your heart rate at the new FTP is compared with your threshold heart rate. The result says when the two agree.'],
        ]} />
        <p>If the sources point to figures far apart, the result says so and offers the figure from your best minute. When the test also suggests power zones, zone 4 ends exactly at the new FTP, so the two always agree.</p>
        <Sec>Why another app may differ</Sec>
        <p>Many apps and devices use power alone, each with its own rule. Intervals.icu shows the FTP you accepted in {APP_SHORT_NAME}, because {APP_SHORT_NAME} sends it there. It may also show an estimate of its own, which does not come from {APP_SHORT_NAME}.</p>
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-coach-ftp', title: 'Ask the coach about your FTP', summary: 'What the coach reads, and what you can do with its answer.', related: ['settings-coach-zones', 'settings-ftp', 'coach'],
    body: () => (
      <>
        <p class="h-lead">With a coach key saved, <b>Estimate my FTP</b> appears in the Power tab of Thresholds and zones. The coach studies your riding and answers with a number and the evidence it relied on most.</p>
        <Sec>What the coach is sent</Sec>
        <Table head={['Evidence', 'What it shows']} rows={[
          ['Your best efforts', 'Your efforts show the power you have held for different lengths of time, and the power they suggest you can sustain.'],
          ['Your tests', 'A test shows what you did when you were measured.'],
          ['Your time in each zone', 'The times show how your riding is divided between easy and hard.'],
          ['Your heart rate in each power zone', 'Your heart rate shows how hard a given power is for you.'],
          ['Heart rate on steady rides', 'Steady rides show whether your heart rate rises during a long ride at an even power.'],
          ['Your notes and today’s readiness', 'Illness or tiredness may explain a figure.'],
        ]} />
        <Sec>Your answer</Sec>
        <p>Your FTP stays as it is until you press the button that updates it. You can also keep the one you have. If there is too little evidence, or the evidence disagrees, the coach says so and tells you whether a ramp test would settle it. The answer waits on all your devices until you decide. The line beside the button then says when you last asked and what you chose.</p>
      </>
    ),
  }),
  page('devices', 'settings', ZONES, {
    id: 'settings-coach-zones', title: 'Ask the coach about your zones', summary: 'A suggested set of tables beside your own, each of which you can take or leave.', related: ['settings-coach-ftp', 'settings-numbers', 'coach'],
    body: () => (
      <>
        <p class="h-lead"><b>Analyze my zones</b>, under the zone tables, asks the coach for a power table, a heart-rate table and, once there is breathing data, a breathing table. You need a coach key.</p>
        <p>Each suggested table stands beside your own, with the changed figures in bold and a sentence for every boundary that moves. The coach also says which table to trust where they disagree. It relies first on a recent test and checks that against your riding since. Your present zones are only a comparison, never a reason to keep a boundary. If there is too little to go on, it says what would be enough. For breathing, that is a ramp test with the sensor, or a few more rides with it.</p>
        <Table head={['Button', 'What it does']} rows={[
          ['Use these power zones, heart-rate zones or breathing zones', 'That one table is saved, and the others stay as they are.'],
          ['Apply all of them', 'Every suggested table is saved, as Save would do. Power and heart-rate zones also go to Intervals.icu if it is connected.'],
          ['Edit first', 'The suggestions are put into your tables, so that you can change a number before you press Save.'],
          ['Keep my zones', 'Everything stays as it is.'],
        ]} />
        <Sec>After a test</Sec>
        <p>The result of a ramp test or a 20-minute test offers the same analysis, as <b>Analyze my zones with this test</b>. When a ramp test found both breathing thresholds, the button says <b>Check them against my riding</b>. Your answer waits until you decide, on all your devices.</p>
      </>
    ),
  }),
  page('devices', 'settings', LINKS, {
    id: 'settings-connections', title: 'Connections', summary: 'Every platform and device you can connect, and what each one brings.', related: ['connections', 'garmin-key', 'two-sources'],
    body: () => (
      <>
        <p class="h-lead">Settings, Connections lists everything you can connect. None of it is required, and you can add or remove a connection at any time.</p>
        <Table head={['Connection', 'What it does']} rows={[
          ['Garmin', 'Your activities and readings come directly from Garmin, with a personal key. This works in the apps for Mac, iPhone and iPad.'],
          ['Apple Health', 'What your Apple Watch and other apps have saved comes in. You turn it on in the iPhone or iPad app.'],
          ['Intervals.icu', 'What your devices send there comes in, and workouts go out to them.'],
          ['Files', 'You add any ride file by hand.'],
          ['Sources', 'You choose which copy is used when the same reading arrives from two places.'],
          [BIKE_COMPUTER_NAME, 'Workouts go out, and rides come back, through your Antogo folder. The app also reads route files that you place in a folder named “routes” inside your Antogo folder. It is listed once it is connected to your Antogo folder.'],
          ['Bike computer or watch', 'The page explains how to use a workout as a file.'],
          ['Save to Apple Health', 'The sessions you ride in the player are saved there. This is off until you turn it on.'],
        ]} />
        <Sec>The Intervals.icu page</Sec>
        <p>It holds your athlete ID and API key. <b>Run connection checks</b> tries each thing {APP_SHORT_NAME} does with Intervals.icu and reports what passed. When you save your FTP, heart rates or zones in Settings, {APP_SHORT_NAME} sends them there. When Intervals.icu holds different ones, {APP_SHORT_NAME} asks which to use, and changes nothing until you answer. <b>Disconnect Intervals.icu</b> asks first, and then removes the ID and the key from this device. Everything already brought in stays.</p>
      </>
    ),
  }),
  page('devices', 'settings', LINKS, {
    id: 'settings-coach', title: 'Your coach', summary: 'The provider, the key, the model, and whether the coach reviews your plan each day.', related: ['coach', 'fix-ai-key', 'first-week-changes'],
    body: () => (
      <>
        <p class="h-lead">The coach is optional. It uses an AI service that you choose, under your own account there. The settings are in Settings, Connections, Your coach, and that page has its own Save button.</p>
        <Table head={['Setting', 'What it does', 'Choices']} rows={[
          ['Provider', 'This company’s AI service answers you.', 'Choose Anthropic (Claude), OpenAI (ChatGPT) or Google (Gemini).'],
          ['API key', 'The key is the password that lets this device use your account with that provider.', 'Paste the key you made on the provider’s website. Each of your devices needs its own copy.'],
          ['Model', 'One version of the provider’s AI does all the coach’s work.', 'Most capable is recommended. Faster costs less. You can also name another model.'],
          ['Test', 'The provider is asked for an answer with these settings, and you see whether they work.', 'Press it after any change.'],
          ['The coach judges your plan', 'The coach reviews your plan each day and recommends changes.', `Choose On or Off. When it is off, ${APP_SHORT_NAME} recommends changes from its own check.`],
          ['Apple Health readings', 'You decide whether these readings may go to the provider. The setting appears if you use Apple Health.', 'You are asked once, and you can change your answer here.'],
        ]} />
        <p>Your training goes from your device directly to the provider. Antogo, the company, never receives it. Whatever the coach recommends, your plan changes only when you accept.</p>
      </>
    ),
  }),
  page('devices', 'settings', LINKS, {
    id: 'settings-in-step', title: 'Keep your devices in step', summary: 'The three ways a device can stand, and the buttons on the page.', related: ['devices', 'folder-where', 'settings-folder'],
    body: () => (
      <>
        <p class="h-lead">Each copy of {APP_SHORT_NAME} keeps all of its own data and works without a connection. This setting decides whether it also shares changes with your other devices.</p>
        <Table head={['Choice', 'What it does']} rows={[
          ['Antogo folder', 'Your devices exchange changes through your Antogo folder. It carries your plan and settings, your activities and your readings, and never your keys.'],
          ['Off', 'The device stands alone. You can move data with a backup file.'],
          ['Through Intervals.icu', `Riders who have connected Intervals.icu can keep using this earlier way. A private note named “App backup” in your calendar there, dated 31 December 2099, holds ${NOTE_HOLDS}. It does not hold your activities or daily readings. This way will be removed in time.`],
        ]} />
        <p>A device uses one way at a time. When one device starts to use your Antogo folder, any others still using the note are told, and stop writing to it.</p>
        <Sec>The buttons</Sec>
        <Table head={['Button or box', 'What it does']} rows={[
          ['Sync now', 'Changes are exchanged immediately, without waiting.'],
          ['Check your Antogo folder', 'The app tests that this device can use your Antogo folder.'],
          ['Check another folder', 'The app runs the same test on another folder without moving to it.'],
          ['This device is called', 'Your other devices show the name you type here. Without a name, they show what the device is, such as “an iPad”.'],
        ]} />
        <Note title="Which storage to use">iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad. A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder.</Note>
      </>
    ),
  }),
  page('devices', 'settings', LINKS, {
    id: 'settings-folder', title: 'How your Antogo folder protects your data', summary: 'What is checked before anything is combined, and what happens when something is wrong.', related: ['folder-holds', 'fix-in-step', 'settings-in-step'],
    body: () => (
      <>
        <p class="h-lead">Each device writes only its own file of plans and settings in your Antogo folder and reads the others’. Where two devices changed the same thing, the later change is kept.</p>
        <Table head={['When', 'What happens']} rows={[
          ['You choose your Antogo folder', 'The folder you chose is checked, and a backup of the device is saved before it is first used.'],
          ['Your Antogo folder already holds your other devices’ data', 'You see what joining would add, change and remove, and nothing happens until you answer.'],
          ['You delete something on one device', 'The same thing is deleted on the others too.'],
          ['More than a few things would be removed at once', `${APP_SHORT_NAME} stops and asks you first.`],
          ['Your Antogo folder could not be reached, a file is still arriving, or the storage service has made a second copy of a file', 'Today and Settings say so, and the device tries again by itself.'],
        ]} />
        <Sec>Activities and readings</Sec>
        <p>Activities travel as their original files. Each device puts in the files it holds and takes in those it lacks. {MATCHED} Any ride file that you place in the “rides” folder inside your Antogo folder, under any name, is taken in too. An activity with no file does not travel. When you delete an activity, its file stays in your Antogo folder but is not taken in again unless you add it by hand.</p>
        <p>Sleep, weight, resting heart rate and other daily readings travel with the name of the source they came from. A device takes only the readings it lacks, and Sources decides which one is used for each day.</p>
      </>
    ),
  }),
  page('devices', 'settings', LINKS, {
    id: 'settings-encryption', title: 'Encrypt the note in Intervals.icu', summary: 'A passphrase for riders who keep their devices in step the earlier way.', related: ['settings-in-step', 'fix-in-step'],
    body: () => (
      <>
        <p class="h-lead">This setting applies only if your devices are kept in step through Intervals.icu. It encrypts the note that holds your plan and settings, which means that Intervals.icu stores only a scrambled copy that cannot be read without your passphrase.</p>
        <Steps>
          <Step title="Open Settings, Connections, Keep your devices in step">The section is called <b>Encryption of the note</b>.</Step>
          <Step title="Choose a passphrase">It must have at least 8 characters.</Step>
          <Step title="Write a question and its answer">The answer opens the note if you forget the passphrase. Choose a question whose answer someone who knows you could not guess. Capitals, spaces and punctuation in the answer do not matter.</Step>
          <Step title="Press Encrypt the note">Every other device then asks once for the passphrase or the answer.</Step>
        </Steps>
        <Table head={['Situation', 'What happens']} rows={[
          ['A device does not have the passphrase yet', 'The device neither sends nor receives changes. Nothing is lost.'],
          ['You want another passphrase or question', 'You can change both on a device that has the note open.'],
          ['You no longer want encryption', 'Press Turn off. The note is then stored in readable form, and your devices stop asking.'],
        ]} />
      </>
    ),
  }),
  page('devices', 'settings', DATA, {
    id: 'settings-history', title: 'History', summary: 'Load older years, and see how far back this device goes.', related: ['connect-intervals-sync', 'trouble-history', 'activities'],
    body: () => (
      <>
        <p class="h-lead">History says how many activities this device holds and how far back they go. Here you can load more from Intervals.icu or bring in files.</p>
        <Table head={['Control', 'What it does']} rows={[
          ['Back one year, Back two years', 'That much older history is loaded from Intervals.icu.'],
          ['A date, and Load', 'Everything from the date you choose is loaded.'],
          ['Add activity files', `You bring in .fit, .tcx or .gpx files from any device or app. ${MATCHED}`],
        ]} />
        <Sec>While it loads</Sec>
        <p>History arrives two months at a time, with a bar that shows progress, and you can go on using the app. If loading stops partway, what arrived is kept. Press the button again to continue.</p>
        <p>Load it on one device only. Each of the others loads back to the same date by itself the next time it opens, and a short note says when it has. All of them then show the same fitness, readiness and recommended changes.</p>
        <Sec>What counts</Sec>
        <p>Fitness and the charts use your whole history from your first activity. A few scattered morning readings from long before it are left out, and Settings says so if any were removed from the device.</p>
        <p>After some updates, {APP_SHORT_NAME} reads your past rides again, once, so that it can keep your heart rate alongside your power. History then shows <b>Updating your ride history</b> and a count.</p>
      </>
    ),
  }),
  page('devices', 'settings', DATA, {
    id: 'settings-backup', title: 'Backup and restore', summary: 'What the backup file holds, and what each restore button does.', related: ['backup', 'fix-restore', 'export'],
    body: () => (
      <>
        <p class="h-lead"><b>Back up everything</b> saves all that is yours in {APP_SHORT_NAME} in one file. The two restore buttons bring it back in different ways.</p>
        <Sec>What the file holds</Sec>
        <p>It holds your plans, calendar, workouts, settings, favorites, day notes, effort ratings and conversations with the coach. It also holds the ride player’s preferences, recordings still on this device, and what {APP_SHORT_NAME} has learned about you, such as the watts that hold each heart-rate or breathing zone. Every activity, its original file, and every day of readings on the device are included.</p>
        <Note kind="warn" title="Keep the file safe">It contains your API keys in plain text, so store it where you keep passwords. <b>Back up without keys</b> makes the same file without them; after you restore it on a new device, you enter your keys again in Settings, Connections. {inApp() ? 'Your Garmin key is not in it. The app keeps that key in the device’s own password store.' : 'In a browser, that includes your Garmin key if you saved one. A backup made in the Mac, iPhone or iPad app never contains the Garmin key, because those apps keep it in the device’s own password store.'}</Note>
        <Sec>What each button does</Sec>
        <Table head={['Button', 'What it does']} rows={[
          ['Restore from a backup, on a device that stands alone', 'The backup replaces what is on the device. No other device changes.'],
          ['Restore from a backup, on a device kept in step', 'The backup is combined with what you have, and nothing newer is ever replaced.'],
          ['Put everything back as it was', 'Use this to undo a mistake. It appears only on a device kept in step. The backup replaces newer changes on every device. You are warned first.'],
        ]} />
        <p>You see the backup’s date, its age and its contents before anything happens. Activities, readings, files and recordings are only ever added. If the backup lacks a threshold, a zone table or a threshold history, yours is kept, and you are told which.</p>
      </>
    ),
  }),
  page('devices', 'settings', DATA, {
    id: 'settings-other', title: 'Export, legal information and your version', summary: 'The rest of the Settings page, and how to give Antogo to someone else.', related: ['export', 'trouble-updates', 'map-data'],
    body: () => (
      <>
        <p class="h-lead">The last sections of Settings take your data to other apps, hold the legal information, and say which version you have.</p>
        <Table head={['Section', 'What you can do there']} rows={[
          ['Export to other apps', 'A page opens where you can download many activities or workouts at once, as files that other apps can read. To download one, use the button on its own page.'],
          ['About and legal', 'You can read the copyright notice, the notices for open-source software and the credits for the maps. The license agreement and the privacy policy are still being drafted. Until they are finished, a short summary stands in place of the privacy policy.'],
          ['Your version', 'You can see when your copy was built. In a browser and in the Mac app, Check for updates looks for a newer one.'],
        ]} />
        <Sec>Backup or export</Sec>
        <p>Use a backup to move everything to another copy of {APP_SHORT_NAME}, or to keep it safe. Use an export when you want your rides or workouts in a different app.</p>
        <Sec>Giving {APP_SHORT_NAME} to someone else</Sec>
        <p>Another rider can open the same web address, or install the app, and set it up as their own. Each installation holds the data of one person. Nothing of yours appears in theirs, and nothing of theirs appears in yours.</p>
      </>
    ),
  }),
];

const TROUBLE_PAGES: Article[] = [
  page('fix', 'trouble', RIDES, {
    id: 'trouble-sent', title: 'A workout did not reach the device', summary: 'What to check, with the most likely cause first.', related: ['sending-check', 'sending-makers', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">First make sure that the session was sent. Its page must say “Sent to Intervals.icu”. Then open <b>Not on your device?</b> on the same page, which shows what your Intervals.icu settings say and any delivery problem recorded there.</p>
        <Table head={['Likely cause', 'What to do']} rows={[
          ['The maker is not connected at Intervals.icu, or its uploads are off.', 'Connect the maker there, tick Upload planned workouts, and send the session again.'],
          ['An upload filter is skipping it.', 'Intervals.icu can be set to upload only some workouts. Check its settings for the maker.'],
          ['The session is too far ahead.', 'Intervals.icu uploads about a week ahead. Wait until the day is nearer.'],
          ['The device has not synced yet.', 'Open the maker’s app on your phone, or sync the device.'],
        ]} />
        <Sec>If you use {BIKE_COMPUTER_NAME}</Sec>
        <p>Workouts reach {BIKE_COMPUTER_NAME} through your Antogo folder and not through Intervals.icu. Make sure that you chose the same folder in both apps. In {APP_SHORT_NAME}, open Settings, Connections, Keep your devices in step: the page says when {BIKE_COMPUTER_NAME} was last seen. Press <b>Sync now</b> there.</p>
        <p>If you want to ride before the cause is found, download the workout from its page as a file and put it on the device yourself.</p>
      </>
    ),
  }),
  page('fix', 'trouble', RIDES, {
    id: 'trouble-missing', title: 'An activity is missing', summary: 'Why a recording may not be in your list, and how to bring it in.', related: ['trouble-history', 'activities', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">Press <b>Sync</b> on Today first. A recording has to reach your device’s own app, and then any platform you have connected, before {APP_SHORT_NAME} can receive it.</p>
        <Table head={['If the activity', 'What to do']} rows={[
          ['Is from the last few minutes', 'Wait a few minutes and sync again. Intervals.icu receives an activity a little after your device’s own app does.'],
          ['Is more than two weeks old', 'A sync covers the last two weeks. Load older activities with Settings, History.'],
          ['Lasted under five minutes', 'The recording is kept out of the list because it is too short to be training. Tick the box at the top of Activities to see it.'],
          [`Was recorded in ${BIKE_COMPUTER_NAME}`, 'The ride arrives through your Antogo folder. Check that you chose the same folder in both apps.'],
          ['Is not on any platform you have connected', 'Get its file from your device’s own app, and bring it in with Add files on Activities.'],
          ['Was deleted at Intervals.icu', `The activity disappears from ${APP_SHORT_NAME} at the next sync.`],
        ]} />
        <p>Adding a file never removes an activity. {MATCHED} {MATCH_CAN_BE_WRONG}</p>
      </>
    ),
  }),
  page('fix', 'trouble', RIDES, {
    id: 'trouble-history', title: 'Older history stops short', summary: 'Where missing months are lost, and how to bring them in.', related: ['settings-history', 'garmin-key', 'trouble-missing'],
    body: () => (
      <>
        <p class="h-lead">Loading older history in Settings brings only what Intervals.icu holds. If months are missing, look for them on your calendar at intervals.icu. What you find there tells you what to do.</p>
        <Table head={['What the calendar there shows', 'Why, and what to do']} rows={[
          ['The months are empty.', 'Intervals.icu never received them. For a Garmin device, its connection fetches at most a year from before you made it. Use Import all Garmin Data in the Garmin settings there, and then load the history again here.'],
          ['The activities are there, marked as coming from Strava.', 'Intervals.icu does not pass activities from Strava to other apps. Get the files from your device’s own app and add them here instead.'],
        ]} />
        <Sec>Ways that do not use Intervals.icu</Sec>
        <p>A Garmin rider can also bring activities directly from Garmin with a personal key, in the {APP_SHORT_NAME} apps for Mac, iPhone and iPad. See <A to="garmin-key">Garmin, with a personal key</A>.</p>
        <p>From any device, you can add activity files by hand: single files, a folder of them, or the export of your whole account that many makers offer. Open Settings, History and press <b>Add activity files</b>. {APP_SHORT_NAME} works out the figures of every activity from its recording.</p>
      </>
    ),
  }),
  page('fix', 'trouble', RIDES, {
    id: 'trouble-matching', title: 'A session and its recording do not match', summary: 'A session shown twice, or marked done by the wrong recording.', related: ['trouble-correct', 'calendar', 'first-week-ride'],
    body: () => (
      <>
        <p class="h-lead">A planned session and its recording should become one row, marked Done. {APP_SHORT_NAME} pairs them by the link that Intervals.icu keeps between them. If there is none, it looks for the same day and name, and then for the same day and kind of session, taking the one closest in length.</p>
        <Sec>The session shows twice</Sec>
        <p>The names or the dates probably differ. Open the recording and check its date. Then match it by hand: under <b>Correct this activity</b>, find <b>Planned session</b>, choose the session and press <b>Match</b>. You can choose any session within a week before or after. If you did it on another day, the session moves to that day.</p>
        <Sec>A fitness test done in another app</Sec>
        <p>A ride on the same day as a planned fitness test does not complete the test just by being on that day. The one exception is the threshold heart-rate test: a recording from that day completes it when its half hour of hard riding stands out clearly from the rest of the ride. If you rode the test in another app, and its recording has an ordinary name, match it by hand in the same way.</p>
        <Sec>The wrong recording completed the session</Sec>
        <p>This can happen when you do an extra workout on the same day. Open the session, which opens the recording. Under <b>Correct this activity</b>, press <b>This was a different workout</b>.</p>
        <Table head={['What', 'What happens to it']} rows={[
          ['The session', 'The session goes back to those still to do, or is marked missed if its day has passed.'],
          ['The recording', 'The recording stays as an activity of its own, and its load still counts. It is never matched to that session again.'],
          ['Its type at Intervals.icu', `If ${APP_SHORT_NAME} changed the type when it matched the two, the original is restored.`],
        ]} />
      </>
    ),
  }),
  page('fix', 'trouble', RIDES, {
    id: 'trouble-correct', title: 'Correct an activity, or delete it', summary: 'What you can change on an activity’s page, and what deleting does.', related: ['trouble-matching', 'trouble-record', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Open the activity and scroll to <b>Correct this activity</b>. The recording itself is never changed, you can undo each correction, and your other devices receive them.</p>
        <Table head={['Correction', 'What it does']} rows={[
          ['Name', 'You can rename the activity. The name changes at Intervals.icu too, if it is connected.'],
          ['What it was', 'You can correct the kind of activity when the device filed it wrongly. The load is worked out again, and the type at Intervals.icu is corrected.'],
          ['Leave out of training load', 'Use this for something that should not count as training. The activity stays in your history with a load of 0.'],
          ['Planned session', 'You can match the activity to a session, or separate the two.'],
          ['FTP or threshold heart rate used', 'You can change the figure that this one activity is measured against.'],
          ['Leave out the power, or the heart rate', 'Use this when a sensor read wrongly.'],
          ['When it started, and Trim', 'You can move the activity to its right time, or remove its start or end.'],
        ]} />
        <Sec>Delete an activity</Sec>
        <p>For an accidental recording or a duplicate, press <b>Delete this activity</b> at the foot of its page and confirm. It is deleted here, at Intervals.icu if that is connected, and on your other devices kept in step. A session that it completed goes back to the sessions still to do. Your device’s own app keeps its copy, so delete it there as well if you want it gone everywhere. To bring it back, add its file again with Add files on Activities.</p>
        <p>A record of the deletion stays with the app’s data, and with whatever keeps your devices in step, so that the activity does not come back. It holds the activity’s name, kind, date, start time, length and distance. If you use your Antogo folder, the activity’s file stays there until you delete it yourself.</p>
      </>
    ),
  }),
  page('fix', 'trouble', RIDES, {
    id: 'trouble-record', title: 'Record what you did in a strength or mobility session', summary: 'Change exercises, sets and weights, and rate how hard the session was.', related: ['trouble-correct', 'connect-intervals-watch', 'library'],
    body: () => (
      <>
        <p class="h-lead">A finished strength, mobility or walk session has a section called <b>What you did</b>. It begins with the planned exercises, sets and repetitions, and assumes that you did them as planned.</p>
        <Table head={['To do this', 'Do that']} rows={[
          ['Change the record', 'Press Edit. You can swap an exercise for another in the list, change its sets, repetitions, weight or hold time, mark it skipped, or add one.'],
          ['Record a session that was not planned', 'Open the activity. The list starts empty, and you add the exercises.'],
          ['Rate how hard it was', 'Use the effort rating. It sets the training load of a strength session, because heart rate shows less than the true effort of lifting.'],
          ['Take back a session you marked done by hand', 'Press Undo: not done yet on its page.'],
        ]} />
        <Sec>Where the record is used</Sec>
        <p>The next session with the same exercise shows your weight as “Last time”. The weight also goes to your devices in the text of the step, such as “last 35 lb”. Sessions that were not planned count toward this too.</p>
        <p>If Intervals.icu is connected, the record is written into the activity’s description there, but only when that description is empty. Your own notes are never replaced.</p>
      </>
    ),
  }),
  page('fix', 'trouble', FIGURES, {
    id: 'trouble-load', title: 'Load, readiness or the plan’s verdict looks wrong', summary: 'Why two places can show different figures, and what to do about each.', related: ['numbers', 'plan', 'settings-thresholds'],
    body: () => (
      <>
        <p class="h-lead">Most differences come from two places measuring a ride against different numbers, or reading your overnight figures at different times.</p>
        <Sec>Load differs from Intervals.icu</Sec>
        <p>{family() === 'effective' ? `${APP_SHORT_NAME} leads with Effective Load, which Intervals.icu does not have. Compare its load with the Training load on the activity’s page. ` : ''}Look for the FTP used for the ride, under Numbers on the activity’s page. If the two places have a different FTP, correct it in Settings. A ride with heart rate but no power is scored from the time you spent in each heart-rate zone, which can differ from the way Intervals.icu scores it.</p>
        <Sec>Readiness jumped, or differs between devices, in the morning</Sec>
        <p>One device synced while your watch’s maker was still sending the night’s readings, which takes a few minutes after the watch syncs. This can happen even if the device showed the right score a minute earlier. Press <b>Sync</b> on that device a few minutes later. {APP_SHORT_NAME} syncs by itself only when you open it or return to it, and only if the last sync was ten minutes ago or more.</p>
        <Sec>The plan says “Short of the goal”</Sec>
        <p>The plan predicts that your fitness will not reach what the goal needs by its date, in the hours you have. More hours on the day of your long ride, a later date for the goal, or accepting a hard day would each help. The advice under the verdict says which would help most.</p>
      </>
    ),
  }),
  page('fix', 'trouble', FIGURES, {
    id: 'trouble-charts', title: 'A map does not show, or the power curve is incomplete', summary: 'Both usually need only an internet connection.', related: ['map-data', 'insights', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Maps are fetched over the internet, and so are some of your past recordings. When the connection drops, {APP_SHORT_NAME} shows what it can and continues when the connection is back.</p>
        <Sec>The map</Sec>
        <Table head={['Where', 'What you see without a connection']} rows={[
          ['On an activity’s page', 'The line of your ride is drawn on a plain background, with a note that the map could not be reached.'],
          ['On the Calendar', 'Small map pictures that were drawn before still show. The others show the line of the ride until the connection returns.'],
        ]} />
        <p>Nothing needs to be repaired. Open the page again once you are connected.</p>
        <Sec>The power curve</Sec>
        <p>The power curve, in the Lab, shows the highest average power you have held for each length of effort. {APP_SHORT_NAME} builds it by reading your rides one after another, so a long history takes some time. If the work stops partway, the chart says why. The usual reason is that the connection dropped. It continues the next time you open the Lab, from where it stopped, and the rides already read are kept.</p>
      </>
    ),
  }),
  page('fix', 'trouble', APP, {
    id: 'trouble-devices', title: 'Your phone and computer show different things', summary: 'Which button to press for activities, and which for plans.', related: ['fix-in-step', 'devices', 'trouble-load'],
    body: () => (
      <>
        <p class="h-lead">Activities and readings arrive on each device separately from your plan and settings. Find which of them differs, and then use the matching step.</p>
        <Table head={['What differs', 'What to do']} rows={[
          ['Activities, fitness or readiness', 'On Today, compare the “Last synced” time under the Sync button on each device. The device with the older time does not have the latest figures yet. Press Sync on that one.'],
          ['The plan or the calendar', 'On each device, open Settings, Connections, Keep your devices in step, and press Sync now.'],
          ['One device asks for a passphrase', 'The note in Intervals.icu that carries your plan is encrypted. Enter the passphrase, or the answer to your question. Until then, that device neither sends nor receives changes.'],
        ]} />
        <Sec>Which change is kept</Sec>
        <p>When two devices have changed the same thing, the newer change is kept. There is one exception: a session that you marked done on one device stays done on all of them.</p>
        <p>Devices share changes only if they are kept in step in the same way. If you use your Antogo folder, choose the same folder on each device. If one device is set to Off, it keeps its own plan. <A to="fix-in-step">My devices disagree</A> explains how to see how each one stands.</p>
      </>
    ),
  }),
  page('fix', 'trouble', APP, {
    id: 'trouble-updates', title: 'Get the newest version', summary: 'How updates arrive in a browser, on a Mac, and on an iPhone or iPad.', related: ['settings-other', 'new', 'contact'],
    body: () => (
      <>
        <p class="h-lead">If something in Help does not match what you see, you may have an older version. How you update depends on where you use {APP_SHORT_NAME}.</p>
        <Table head={['Where', 'How a new version arrives']} rows={[
          ['A web browser', 'A banner says that a new version is ready. Press Reload once, and the newest version is fetched and opened.'],
          ['The Mac app', 'A banner offers the download and shows its progress. Press Restart to update when it has finished. If the app cannot replace itself, it says why and opens the installer for you.'],
          ['The iPhone and iPad app', 'New versions arrive through Apple’s TestFlight or the App Store, which tell you when one is ready.'],
        ]} />
        <Sec>When Antogo looks for updates</Sec>
        <p>In a browser and in the Mac app, it looks when it opens, every 15 minutes while it is open, and whenever you come back to it. To look immediately, press <b>Check for updates</b> at the foot of Settings. The line beside the button says when your version was built.</p>
        <p>Your data stays where it is when you update. <A to="new">What’s new</A> lists what changed in each version.</p>
      </>
    ),
  }),
  page('fix', 'trouble', APP, {
    id: 'trouble-gone', title: 'Everything is gone after clearing the browser or deleting the app', summary: 'How to bring your plans and your activities back.', related: ['new-device', 'backup', 'devices'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} keeps your data on your own device, so clearing the browser’s data or deleting the app removes that copy. You can bring it back from a backup file, from your Antogo folder, or from the platforms you have connected.</p>
        <Table head={['If you have', 'What to do', 'What comes back']} rows={[
          ['A backup file', 'On the first screen, open “I have Antogo on another device” and press Choose a backup file.', 'Everything in the file returns: your plans, settings, activities and recordings.'],
          ['Your Antogo folder', 'Set up the app, and then choose your Antogo folder again in Settings, Connections, Keep your devices in step.', 'Your plans, calendar and settings return, and so do the activities and readings that your Antogo folder holds.'],
          ['A connected platform', 'Connect it again, and load older years in Settings, History.', 'The activities and readings that the platform holds return.'],
          ['Only activity files', 'Bring them in with Add files on Activities.', 'Those activities return.'],
        ]} />
        <p>You can use more than one of these. An activity that arrives twice is kept once.</p>
        <p>Afterward, enter your Garmin key again if you use one, and choose your trainer and sensors on the ride screen. Every other device of yours still has its own complete copy, so nothing on those is affected. For all the steps, see <A to="new-device">Move to a new device</A>.</p>
      </>
    ),
  }),
];

/** Each parent's pages together, in the order the old sections stood. */
export const REST_PAGES: Article[] = [...SETUP_PAGES, ...WEEK_PAGES, ...OUTDOOR_PAGES, ...SENDING_PAGES, ...SETTINGS_PAGES, ...TROUBLE_PAGES];
