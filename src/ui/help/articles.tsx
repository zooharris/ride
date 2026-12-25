import type { ComponentChildren } from 'preact';
import { phoneScreen } from '../../player/platform';
import { APP_SHORT_NAME, BACKUP_FILE_PREFIX, BIKE_COMPUTER_NAME } from '../../appName';
import { appKind, inApp, thisDevice } from '../../shell';
import { Flow } from './Flow';
import { CheckSetup, GetHelp } from './guides';
import { Facts, Note, Step, Steps } from './parts';
import { LESSONS } from './lessons/lessons';
import { RIDING_PAGES } from './pages/riding';
import { TRAINING_PAGES } from './pages/training';
import { AFTER_PAGES } from './pages/after';
import { NUMBERS_PAGES } from './pages/numbers';
import { REST_PAGES } from './pages/rest';
import { Shot, type ShotName } from './Shot';
import { NewsList, WHATS_NEW } from './whatsNew';
import { metricNames } from '../../engine/metrics';
import { INTERVALS_IS, INTERVALS_STANDING } from '../intervalsWords';
import { COACH_KEEPS, garminKeyWords, keyWords } from '../dataWords';

/**
 * Help's articles (26 Nov 2026). Help is a set of short pages, one task or one screen each, grouped into a few
 * topics: a sentence of what the page is for, numbered steps with the screen beside each, a few notes, and links on
 * to what a rider is likely to want next. The long account of each screen is kept in reference.tsx and folded away at
 * the foot of the article it belongs to.
 *
 * Writing one: say what to do, not everything that is true. One idea to a step. If a step needs more than two
 * sentences, it is two steps or a note. Describe what the app does today on every version, and name no maker's
 * device unless it is the only one supported.
 */

export interface Topic { id: string; title: string; text: string; icon: 'start' | 'plan' | 'numbers' | 'ride' | 'after' | 'devices' | 'fix' }
export interface Article {
  id: string;
  topic: Topic['id'];
  title: string;
  /** One line, shown on the article's card and under its title. */
  summary: string;
  /** The picture on its card. */
  thumb?: ShotName;
  /** Made when shown, so it speaks for the version in the rider's hand. */
  body: () => ComponentChildren;
  /** The long account folded away at its foot, by its id in reference.tsx. */
  detail?: string;
  related?: string[];
  /** The page this one belongs to, and the heading it stands under there and in the side index (HelpIndex.tsx). */
  parent?: string;
  group?: string;
  /** A lesson (lessons/lessons.tsx), by its number: a longer page that teaches, free of the limit on a page's words. */
  lesson?: number;
  /** The glossary's entries that go with a lesson, by the words that find each one. */
  terms?: string[];
}

export const TOPICS: Topic[] = [
  { id: 'start', title: 'Getting started', text: 'These pages explain what the app does, how to set it up, and what to do in your first week.', icon: 'start' },
  { id: 'training', title: 'Your training', text: 'These pages cover Today, your plan, the Calendar and your workouts.', icon: 'plan' },
  { id: 'numbers', title: 'Understand your numbers', text: 'These pages explain what Antogo measures about you and your rides, and how to use it.', icon: 'numbers' },
  { id: 'riding', title: 'Riding', text: 'These pages explain how to ride indoors on a trainer, ride outdoors, and send sessions to your device.', icon: 'ride' },
  { id: 'after', title: 'After the ride', text: 'These pages cover your activities, your progress and what the numbers mean.', icon: 'after' },
  { id: 'devices', title: 'Your devices and data', text: 'These pages explain how to use more than one device, back up and restore your data, and change your settings.', icon: 'devices' },
  { id: 'fix', title: 'Fix a problem', text: 'These pages give step-by-step fixes for the most common problems.', icon: 'fix' },
];

const ios = () => appKind() === 'ios';
const mac = () => appKind() === 'mac';
const touch = () => ios() || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
const tap = () => (touch() ? 'Tap' : 'Click');
const Device = () => thisDevice().replace(/^t/, 'T');
const A = ({ to, children }: { to: string; children: ComponentChildren }) => <a href={`#/help/${to}`}>{children}</a>;

/**
 * A made-up example, said to be one: four weeks of heart-rate variability from a watch alone, and the same weeks
 * with a ring's lower readings landing on some days. The numbers are invented to show the shape, and name no maker.
 */
function TwoSourcesExample() {
  const watch = [44, 46, 43, 45, 47, 44, 46, 45, 43, 46, 48, 45, 44, 46, 47, 45, 43, 46, 44, 47, 45, 46, 44, 45, 47, 46, 44, 45];
  const ringDays = new Set([3, 4, 9, 13, 14, 15, 20, 24, 25]);
  const mixed = watch.map((v, i) => (ringDays.has(i) ? v - 13 : v));
  const W = 320, H = 150, pl = 30, pr = 8, pt = 12, pb = 22, lo = 25, hi = 55;
  const x = (i: number) => pl + (i / (watch.length - 1)) * (W - pl - pr), y = (v: number) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const path = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const chart = (vs: number[], title: string, ring: boolean) => (
    <figure class="h-ex">
      <figcaption><b>{title}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ring ? 'A line that drops sharply on nine scattered days and returns' : 'A steady line between 43 and 48'}>
        {[30, 40, 50].map((v) => <g key={v}><line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-dasharray="2 3" /><text x={pl - 5} y={y(v) + 3.5} text-anchor="end" font-size="10" fill="var(--ink-3)">{v}</text></g>)}
        <rect x={pl} y={pt} width={W - pl - pr} height={H - pt - pb} fill="none" stroke="var(--line)" />
        <path d={path(vs)} fill="none" stroke="var(--info)" stroke-width="2" stroke-linejoin="round" />
        {vs.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={ring && ringDays.has(i) ? 3.4 : 2} fill={ring && ringDays.has(i) ? 'var(--warn, #b4541f)' : 'var(--info)'} />)}
        <text x={pl} y={H - 6} font-size="10" fill="var(--ink-3)">Week 1</text><text x={W - pr} y={H - 6} text-anchor="end" font-size="10" fill="var(--ink-3)">Week 4</text>
      </svg>
    </figure>
  );
  return (
    <div class="h-exs">
      <p class="small"><b>This is a made-up example.</b> Both pictures show the same four weeks of heart-rate variability, in milliseconds. The rider did nothing different.</p>
      <div>
        {chart(watch, 'From the watch alone', false)}
        {chart(mixed, 'The same weeks, with a ring’s readings arriving last on nine days', true)}
      </div>
      <p class="small faint">In the second picture the larger dots are the ring’s readings. They are lower because that device gives lower numbers, not because the rider was tired. Anything worked out from this record, such as readiness, would be wrong for the same reason.</p>
    </div>
  );
}

export const ARTICLES: Article[] = [
  // ---- Getting started -----------------------------------------------------------------------------------------------
  {
    id: 'start', topic: 'start', title: `What ${APP_SHORT_NAME} does`, summary: `${APP_SHORT_NAME} plans your cycling training, guides each session, and adjusts the plan to how you respond.`, thumb: 'today',
    related: ['first-run', 'first-week', 'connections'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} plans your training around the hours you have, takes you through each session, studies what you did, and adjusts the plan as you go.</p>
        <Shot name="today" alt="Today: the day's session, the week so far and your readiness" />
        <Facts items={[
          { title: 'It plans', text: `${APP_SHORT_NAME} schedules rides, strength, mobility and walking around your goal and your week.` },
          { title: 'It rides with you', text: `Indoors, ${APP_SHORT_NAME} runs the session on your trainer. Outdoors, you can follow it on the ${BIKE_COMPUTER_NAME} bike computer app for iPhone, or on another bike computer or watch.` },
          { title: 'It learns', text: `${APP_SHORT_NAME} studies each ride and your recovery, and changes the plan when you need it changed.` },
        ]} />
        <p>{APP_SHORT_NAME} is different because it measures you as an individual. Two test rides give your Verified FTP, the highest power you can hold in a steady state; your STC (Supra-Threshold Capacity), the work you can do above that power; and your Recovery, which shows how quickly that capacity returns. {APP_SHORT_NAME} then scores each ride recorded with power by its Effective Power, one figure for how demanding the ride was. This is a new approach, chosen because it is truer to each rider's physiology than methods built on population averages. <A to="what-antogo-measures">What Antogo measures, and why</A> explains it.</p>
        <Note title="It stands alone, and your data stays with you">You can plan, ride, record and review with {APP_SHORT_NAME} alone, with no account to make. Everything is kept on your own devices, not with us, except the copies you choose to make. <A to="connections">Antogo and other platforms</A> says what those are.</Note>
        <Facts items={[
          { title: 'iPhone and iPad', text: `The ${APP_SHORT_NAME} app connects to your trainer through the device's own Bluetooth.` },
          { title: 'Mac', text: 'You can download the Mac app from the foot of Settings in the browser version. It is signed by its maker and checked by Apple, so it opens with a double-click.' },
          { title: 'A web browser', text: 'The same app also runs as a web page. Riding with a trainer there needs Chrome or Edge on a computer.' },
        ]} />
        <p>Each copy keeps its own data. <A to="devices">Use more than one device</A> explains how to have the same data on all of them.</p>
      </>
    ),
  },
  {
    id: 'first-run', topic: 'start', title: `Set up ${APP_SHORT_NAME}`, summary: `You answer a few questions about yourself, and ${APP_SHORT_NAME} builds your first plan.`, thumb: 'welcome',
    related: ['first-week', 'connections', 'backup'],
    body: () => (
      <>
        <p class="h-lead">You need nothing except the app, and setup takes a few minutes.</p>
        <Steps>
          <Step title={`${tap()} Start using ${APP_SHORT_NAME}`} shot="welcome" alt="The first screen">The choices below the button are optional, and you can find each of them in Settings later.</Step>
          <Step title="Answer a few questions about you" shot="setup-you" alt="The questions about you">One question asks for your FTP, the highest power you can hold in a steady state. If you don't know a number, choose <b>I don't know</b>. The app tells you how it will find the number. It never makes one up, and leaves the number out until it is known.</Step>
          <Step title="Plan your training" shot="plan-new" alt="Plan my training">On Plan, enter your goal, the hours you have each day and the equipment you own. Read the plan, and then put it on your calendar.</Step>
          <Step title="Open Today" shot="today" alt="Today">Today shows the first session of your plan when its day comes.</Step>
        </Steps>
        <Note kind="tip" title={`If you have used ${APP_SHORT_NAME} before, or use another platform`}>On the first screen, <b>Choose a backup file</b> brings back everything in a backup you saved. <A to="backup">Back up and restore</A> explains how. Connecting another platform is optional and can wait until later. <A to="connections">Antogo and other platforms</A> lists what you can connect.</Note>
      </>
    ),
  },
  {
    id: 'first-week', topic: 'start', title: 'Your first week', summary: 'This page explains what to do each day of your first week, and what to expect.', thumb: 'calendar',
    related: ['today', 'trainer', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Each day, open Today, do the session it shows, and look at the result afterward. The app does the rest of the planning for you.</p>
        <Steps>
          <Step title="Each morning, open Today" shot="today">Today shows the day's session and how ready you are for it. If the plan has changed, it tells you why.</Step>
          <Step title="Do the session" shot="workout" alt="A ride's page">To ride indoors, press <b>Ride indoors on the trainer</b>. To ride outdoors, follow the steps on the session's page, or send the session to your bike computer or watch: see <A to="sending">Send a session to your device</A>.</Step>
          <Step title="Look at what you did" shot="activity" alt="An activity's page">When a ride in the ride player ends, press <b>Save ride</b> to keep it. Rides recorded on other devices arrive at the next sync, or when you add their files.</Step>
          <Step title="Check the week on the Calendar" shot="calendar">You can move a session to another day if you need to. The plan checks itself again and takes your change into account.</Step>
        </Steps>
        <Note>In the first week, {APP_SHORT_NAME} knows little about your training. Its figures for your fitness and readiness, and the coach's advice, become more accurate as you record more rides.</Note>
        <Note title="If you do not know your FTP">If you ride with a power meter or a smart trainer, your plan starts with a Ramp Test, on the first riding day with enough time for it. The other rides that week go by heart rate if your threshold heart rate is known, and otherwise are easy ones ridden by feel. <A to="plan-no-ftp">When your FTP is not known yet</A> explains what to expect.</Note>
      </>
    ),
  },
  {
    id: 'connections', topic: 'start', title: 'Antogo and other platforms', summary: 'Optional connections can bring your training in, send it out, keep your devices in step and add a coach.', thumb: 'settings-intervals',
    related: ['connect-intervals', 'garmin-key', 'two-sources', 'devices'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} works by itself. You can plan, ride in the player or with {BIKE_COMPUTER_NAME}, and build your history there. Every connection is optional, and you can add or remove one at any time in Settings, Connections.</p>
        <Note title="Your data stays yours">Everything is kept on your own devices, and copied elsewhere only where you choose. Antogo, the company, never receives it.</Note>
        <h3>Bring your training in</h3>
        <Facts items={[
          { title: 'Garmin', text: 'With a personal key, the apps for Mac, iPhone and iPad fetch your data straight from Garmin. This is the most complete copy.' },
          { title: 'Apple Health', text: 'You turn this on in the iPhone or iPad app, and the readings reach your other devices through your Antogo folder. It suits an Apple Watch best, because other brands save only part of what they record there.' },
          { title: 'Intervals.icu', text: `If you use Intervals.icu, ${APP_SHORT_NAME} receives what your devices send there.` },
          { title: 'Files', text: 'You can add a ride file from any device by hand, or put it in your Antogo folder.' },
        ]} />
        <p>A ride that arrives by two routes is kept once, using the fuller copy. <b>Sources</b> lets you choose where each kind of reading comes from. Its Automatic setting prefers the copy straight from the maker.</p>
        <h3>Send your training out</h3>
        <p>Workouts go straight to {BIKE_COMPUTER_NAME} through your Antogo folder. For another bike computer or watch, you can download a workout as a .fit or .zwo file, or send it to your Intervals.icu account. Intervals.icu is {INTERVALS_STANDING}. It may be able to pass the workout on to other platforms, as its own documentation explains. {APP_SHORT_NAME} can also save your indoor rides to Apple Health, once you turn that on.</p>
        <h3>Keep your devices in step</h3>
        <p>Connect each device to your Antogo folder. <A to="devices">Use more than one device</A> explains how.</p>
        <h3>Your coach</h3>
        <p>The coach needs a key from an AI provider you choose. {APP_SHORT_NAME} asks before it sends anything from Apple Health, and the coach still works if you say no. Everything else works without a coach.</p>
      </>
    ),
  },
  {
    id: 'connect-intervals', topic: 'start', title: 'Connect Intervals.icu', summary: 'Connecting Intervals.icu can bring in your past rides and send sessions to your devices.', thumb: 'settings-intervals',
    related: ['connections', 'sending', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">Intervals.icu is one of the platforms you can connect, and a free service many riders already use. {INTERVALS_IS} {APP_SHORT_NAME} works without it. Connecting it adds two things.</p>
        <Facts items={[
          { title: 'Your history', text: 'Your past rides and your wellness readings, such as sleep and resting heart rate, arrive from the device makers you have connected in Intervals.icu.' },
          { title: 'Your devices', text: 'Intervals.icu can pass the sessions you send to your bike computer or watch, and bring the recordings back.' },
        ]} />
        <Steps>
          <Step title="Make an Intervals.icu account">You can make a free account at intervals.icu.</Step>
          <Step title="Connect your device's maker there">In Intervals.icu's Settings, connect the company that made your device, such as Garmin, Wahoo, Polar, COROS or Suunto. If you want sessions sent to the device, also tick <b>Upload planned workouts</b>.</Step>
          <Step title="Find your athlete ID and API key">Both are in Intervals.icu's Settings, in the Developer section near the bottom. The athlete ID identifies your account and starts with the letter i. The API key is a long code that lets {APP_SHORT_NAME} read and write there for you.</Step>
          <Step title={`Enter them in ${APP_SHORT_NAME}`} shot="settings-intervals" alt="Settings, Connections">On a new installation, choose Intervals.icu on the first screen. Otherwise, open Settings, Connections, Intervals.icu. Enter the ID and the key, and then press Connect.</Step>
        </Steps>
        <Note>{keyWords('Intervals.icu')}</Note>
      </>
    ),
  },

  // ---- Your training -------------------------------------------------------------------------------------------------
  {
    id: 'today', topic: 'training', title: 'Today', summary: 'Today shows what to do today and how ready you are for it.', thumb: 'today',
    related: ['coach', 'calendar', 'changing'],
    body: () => (
      <>
        <p class="h-lead">Today is the screen to open each day. It answers three questions.</p>
        <Shot name="today" alt="Today" />
        <Facts items={[
          { title: 'What should I do?', text: 'Today shows the day\'s session, with a button to ride it or send it to a device.' },
          { title: 'Am I ready for it?', text: 'Your readiness is a score out of 100. It is worked out from your recent training and, if a watch or ring records them, your sleep and overnight heart-rate readings.' },
          { title: 'How is the week going?', text: 'Today shows which of the week\'s sessions you have done and which are left.' },
        ]} />
        <Note kind="tip">When your plan needs to change, Today shows what Antogo recommends and why. Nothing changes until you accept it.</Note>
      </>
    ),
  },
  {
    id: 'plan', topic: 'training', title: 'Plan your training', summary: `${APP_SHORT_NAME} builds a training plan around your goal and the hours you have.`, thumb: 'plan',
    related: ['changing', 'calendar', 'library'],
    body: () => (
      <>
        <p class="h-lead">A plan is a series of training weeks that lead to a goal, arranged around the days and hours you have.</p>
        <Steps>
          <Step title="Open Plan and choose Plan my training" shot="plan-new" alt="Plan my training">Enter what you are training for, and the date if your goal has one.</Step>
          <Step title="Describe your week">Enter the hours you have on each day, where you ride, and the equipment you have for strength training.</Step>
          <Step title="Read the plan" shot="plan" alt="The plan, before it goes on the calendar: your fitness as it is expected to go, and the load of each week">You see every week before anything is put on the calendar. You can change your answers and build the plan again as often as you like.</Step>
          <Step title="Put it on the calendar" shot="calendar">The sessions appear on their days, and Today starts to show them.</Step>
        </Steps>
        <Note>Every day, the plan is checked against how you are recovering and what you have done, and it changes when it should. <A to="changing">Change your plan</A> explains how to make changes of your own.</Note>
      </>
    ),
  },
  {
    id: 'changing', topic: 'training', title: 'Change your plan', summary: 'You can move a session, miss a day or start a new plan at any time.', thumb: 'calendar',
    related: ['plan', 'calendar', 'today'],
    body: () => (
      <>
        <p class="h-lead">You can change your plan whenever your week changes, and {APP_SHORT_NAME} takes each change into account.</p>
        <Facts items={[
          { title: 'You want to move a session', text: 'On the Calendar, drag the session to another day with a mouse, or open it and use Move to another day.' },
          { title: 'You did it on another day', text: `${APP_SHORT_NAME} matches the activity to the planned session for you. You can also match it yourself on the activity's page.` },
          { title: 'You missed a session', text: 'The session stays on its day and is marked as missed. You can move it to today or later and still do it. If you leave it, the plan takes the missed session into account.' },
          { title: 'Everything has changed', text: 'On Plan, you can build a new plan that starts today. Your history stays as it is.' },
        ]} />
        <Shot name="calendar" alt="The Calendar" />
        <Note kind="tip">You do not need to correct the plan after a missed or changed session. The daily check works from what you actually did.</Note>
      </>
    ),
  },
  {
    id: 'calendar', topic: 'training', title: 'The Calendar', summary: 'The Calendar shows your weeks, with what is planned and what you have done.', thumb: 'calendar',
    related: ['changing', 'library', 'today'],
    body: () => (
      <>
        <p class="h-lead">The Calendar shows the sessions for every day, both those you have done and those still to come.</p>
        <Shot name="calendar" alt="The Calendar: the month, with each day's sessions" />
        <Facts items={[
          { title: 'Open a session', text: `${tap()} a session to see its steps, ride it or send it to a device.` },
          { title: 'Move a session', text: 'Drag the session to another day with a mouse, or open it and use Move to another day.' },
          { title: 'Add a session', text: 'Use + Add on today or any later day to put a session from the Library on it.' },
        ]} />
      </>
    ),
  },
  {
    id: 'library', topic: 'training', title: 'Workouts and the Library', summary: 'The Library holds ready-made sessions, and lets you build your own.', thumb: 'library',
    related: ['calendar', 'trainer', 'sending'],
    body: () => (
      <>
        <p class="h-lead">The Library holds every kind of session, including rides, strength, mobility and walks. You can use them as they are or build your own.</p>
        <Steps>
          <Step title="Browse or search the Library" shot="library" alt="The Library">Sessions are grouped by kind and by what they train.</Step>
          <Step title="Open a session" shot="workout" alt="A ride's page">Its page shows the steps and targets, worked out from your own numbers.</Step>
          <Step title="Ride it, schedule it or send it">You can ride the session now on the trainer, put it on a day of your calendar, or send it to your device.</Step>
          <Step title="Build your own">New workout starts with an empty workout. You can also copy any session and change the copy.</Step>
        </Steps>
      </>
    ),
  },
  {
    id: 'coach', topic: 'training', title: 'The coach', summary: 'The coach writes about your training and answers your questions.', thumb: 'coach',
    related: ['today', 'fix-ai-key', 'settings'],
    body: () => (
      <>
        <p class="h-lead">The plan checks itself every day by its own rules and shows you its reasons. The coach is an optional addition. It writes its own view of your training and answers your questions, using an AI (artificial intelligence) service you choose.</p>
        <Steps>
          <Step title="Get a key from an AI provider">A key is a code that lets {APP_SHORT_NAME} use the service under your account. You can get one from Anthropic, OpenAI or Google. You pay the provider for what you use, which is usually a small amount.</Step>
          <Step title="Enter it in Settings, Connections, Your coach">Then press <b>Test</b>, which asks the provider one short question to prove that the key works.</Step>
          <Step title="Read the coach's view on Today">You can ask the coach anything about your training from there.</Step>
        </Steps>
        <Note title="What the provider receives">The provider receives your name, age, numbers and zones, your daily body readings, your activities as figures, your plan and calendar, your day notes word for word, and what you ask. Settings, Connections, Your coach lists all of it. This goes from {thisDevice()} straight to the provider, and never to us. {COACH_KEEPS}</Note>
        <Note kind="warn">An AI can be wrong. The coach gives general training information, not medical advice.</Note>
      </>
    ),
  },

  // ---- Understand your numbers: the lessons -------------------------------------------------------------------------
  ...LESSONS,
  // ---- Riding --------------------------------------------------------------------------------------------------------
  {
    id: 'trainer', topic: 'riding', title: 'Connect your trainer and sensors', summary: 'You can connect a smart trainer, a power meter, a heart-rate sensor and other sensors over Bluetooth.', thumb: 'device-boxes',
    related: ['riding', 'fix-bluetooth', 'fix-trainer-busy'],
    body: () => (
      <>
        <p class="h-lead">{ios() ? `${APP_SHORT_NAME} connects to your trainer and sensors through ${thisDevice()}'s own Bluetooth.` : mac() ? `${APP_SHORT_NAME} connects to your trainer and sensors through this Mac's Bluetooth.` : 'In a browser, connecting a trainer or sensor needs Chrome or Edge on a computer. The apps for the Mac, iPhone and iPad connect to them without a browser.'}</p>
        <Steps>
          <Step title="Wake your devices">Pedal a few strokes to wake the trainer, and put your heart-rate sensor on. Close any other app that is connected to them, on any device.</Step>
          <Step title="Open a ride" shot="player-devices" alt="The ride screen before the ride">On Today or any ride's page, press <b>Ride indoors on the trainer</b>. To ride without a workout, open the Library, choose Rides, and press <b>Free ride on the trainer</b>.</Step>
          <Step title={`${tap()} a device box`} shot="device-boxes" alt="The device boxes">There is one box for the trainer and one for each number: power, heart rate, cadence (how fast you turn the pedals), speed and breathing.</Step>
          <Step title="Choose your device" shot="choose-device" alt="The list of devices found nearby">The list shows only the devices that box can use.{ios() ? ` The first time, your device asks whether ${APP_SHORT_NAME} may use Bluetooth, and you need to allow it.` : ''}</Step>
          <Step title="Watch its numbers appear">Do the same for each device. A trainer that measures power fills the power box too.</Step>
        </Steps>
        <Note kind="tip" title="Next time">{Device()} remembers your devices and reconnects them when you open the ride screen.</Note>
        <Note title="One app at a time">Most trainers accept only one Bluetooth connection. If another app is connected to yours, {APP_SHORT_NAME} cannot connect. <A to="fix-trainer-busy">The trainer says another app is connected</A> explains what to do.</Note>
        <Note kind="tip" title="Try it without a bike">You can try the ride player without a trainer. In Settings, Ride player, turn on <b>Practice with a simulated trainer</b>. The ride is saved as a <b>Practice ride</b> and does not count toward your training. <A to="riding-practice">Practice without a trainer</A> explains how.</Note>
      </>
    ),
  },
  {
    id: 'riding', topic: 'riding', title: 'Ride indoors', summary: 'The ride player runs a session on your trainer, step by step.', thumb: 'riding',
    related: ['trainer', 'activities', 'fix-bluetooth'],
    body: () => (
      <>
        <p class="h-lead">The ride player runs the session on your trainer and records the ride.</p>
        <Steps>
          <Step title="Press Start ride" shot="player-devices" alt="Before the ride">Start ride appears once the ride has the devices it needs. Until then, the panel tells you what is missing.</Step>
          <Step title="Ride to the target" shot="riding" alt="The riding screen">The big number is your power. In ERG mode, the trainer holds the middle of each step's range, so you only need to keep pedaling.</Step>
          <Step title="Change things as you go">You can make the whole session harder or easier, skip a step, pause, or switch the trainer out of ERG mode.</Step>
          <Step title="Press End ride" shot="ride-summary" alt="After the ride">A summary shows how the ride compared with the plan. Press <b>Save ride</b> to add it to your activities.</Step>
        </Steps>
        {ios() ? (
          <Note title={`${APP_SHORT_NAME} does not have to stay in front`}>The ride continues when you switch to another app or lock the screen. Every reading is kept, and the trainer keeps to its targets. When you return, the screen catches up. If heart rate or breathing sets the targets, the trainer holds its last target while you are away.</Note>
        ) : mac() ? (
          <Note title={`${APP_SHORT_NAME} does not have to stay in front`}>The ride continues when the window is hidden or behind another window.</Note>
        ) : (
          <Note title="In a browser">The ride continues when its tab is not in front, because the readings from your devices keep the time. Do not close the tab.</Note>
        )}
        {phoneScreen() && <Note title="On a phone, the ride is two pages">The two pages are Ride and Workout, and each fits the screen, upright or on its side. Swipe sideways, or press a page's name at the foot, to change page. Ride shows the big number, the current step with its time left, your other readings and the ride so far. Workout shows the ride's profile, every step, the trainer's controls and Skip this step. When the ride ends, there are two pages again: Summary, where you save the ride, and Details, which shows each effort and what the cues said.</Note>}
        <Note kind="tip">With auto-pause on, the ride pauses when you stop pedaling and continues when you start again.</Note>
      </>
    ),
  },
  ...RIDING_PAGES,
  {
    id: 'sending', topic: 'riding', title: 'Send a session to your device', summary: `You can send a session to ${BIKE_COMPUTER_NAME}, or to another bike computer or watch.`, thumb: 'send',
    related: ['connect-intervals', 'outdoors', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">You can send a session to the {BIKE_COMPUTER_NAME} bike computer app for iPhone through your Antogo folder, or to another bike computer or watch through a platform you have connected. The platform that does this today is Intervals.icu.</p>
        <p>Today's planned ride appears in {BIKE_COMPUTER_NAME} without being sent. For any other ride, press <b>Send to {BIKE_COMPUTER_NAME}</b> on its page. The button appears once both apps use your Antogo folder, as <A to="cockpit">Ride with {BIKE_COMPUTER_NAME}</A> explains. The steps below are for other devices.</p>
        <Flow label="How a session reaches your device, and comes back" steps={[
          { title: `${APP_SHORT_NAME}`, text: 'Send to my devices puts the session on your Intervals.icu calendar.' },
          { title: 'Intervals.icu', text: 'Intervals.icu passes the session to each device maker you connected there with Upload planned workouts ticked.' },
          { title: "Your device's maker", text: "The maker delivers the session the next time the device syncs with the maker's own app." },
          { kind: 'end', title: 'Your device', text: 'Your device shows each step and target. The recording of your ride comes back the same way.' },
        ]} />
        <Steps>
          <Step title="Open the session" shot="workout" alt="A ride's page">You can open it from Today, the Calendar or the Library.</Step>
          <Step title="Press Send to my devices" shot="send" alt="Send to my devices">The line beneath the button tells you where Intervals.icu will pass the session.</Step>
          <Step title="Sync your device with its own app">The session then appears among the workouts on the device.</Step>
        </Steps>
        <Note>Send to my devices needs Intervals.icu to be connected. Without it, you can download the session from its page as a file and put the file on your device yourself.</Note>
      </>
    ),
  },
  {
    id: 'outdoors', topic: 'riding', title: 'Ride a workout outdoors', summary: 'You can follow a workout outdoors on your bike computer or watch, or by how each step should feel.', thumb: 'workout',
    related: ['sending', 'activities'],
    body: () => (
      <>
        <p class="h-lead">You can follow a workout outdoors on a device that shows each step, or by reading the steps before you go.</p>
        <Facts items={[
          { title: 'On your device', text: <>The {BIKE_COMPUTER_NAME} bike computer app for iPhone, or another bike computer or watch, can show each step and its range as you ride. See <A to="sending">Send a session to your device</A>.</> },
          { title: 'By feel', text: 'Each step also describes how it should feel, so you can ride the workout without any numbers.' },
          { title: 'After the ride', text: `The recording arrives at the next sync, or when you add its file. ${APP_SHORT_NAME} then matches it to the planned session. You match a fitness test done in another app by hand, on the activity’s page, unless it has the test’s own name or its recording clearly shows a threshold heart-rate test.` },
        ]} />
        <Note kind="warn">Obey traffic laws, and keep your eyes on the road rather than on a screen.</Note>
      </>
    ),
  },
  {
    id: 'cockpit', topic: 'riding', title: `Ride with ${BIKE_COMPUTER_NAME}`, summary: `${BIKE_COMPUTER_NAME} is Antogo's bike computer app for iPhone, and it shares your plan, your numbers and your rides with ${APP_SHORT_NAME}.`, thumb: 'cockpit',
    related: ['sending', 'outdoors', 'devices'],
    body: () => (
      <>
        <p class="h-lead">{BIKE_COMPUTER_NAME} is Antogo's bike computer app for iPhone. Mounted on your handlebars, your phone shows and records your ride. Its Apple Watch app shows the ride on your wrist and lets you pause it or mark a lap.</p>
        <h3>Connect it to {APP_SHORT_NAME}</h3>
        <Steps>
          <Step title={`Choose your Antogo folder in ${APP_SHORT_NAME}`}>It has to be in iCloud Drive or Dropbox. <A to="devices">Use more than one device</A> gives the steps.</Step>
          <Step title={`Choose your Antogo folder in ${BIKE_COMPUTER_NAME}`}>In {BIKE_COMPUTER_NAME}, open Settings, then Antogo, and press <b>Choose your Antogo folder…</b>. Choose the same folder that you chose in {APP_SHORT_NAME}.</Step>
        </Steps>
        <h3>What the two apps share</h3>
        <Facts items={[
          { title: 'Your numbers', text: `${BIKE_COMPUTER_NAME} takes your FTP and your zones from ${APP_SHORT_NAME}, so the zones and their colors match in both.` },
          { title: 'Your workouts', text: `The ride planned for today appears on its Home screen without being sent. Every ride is shown in its road version, with the wider ranges that suit a road. You can send it any other ride from the ride's page in ${APP_SHORT_NAME}. Tests that need a trainer are not included.` },
          { title: 'Your routes', text: 'A route saved as a .gpx or .tcx file in a folder named “routes” inside your Antogo folder is added to its list of routes.' },
          { title: 'Your rides', text: `Each ride you save goes into your Antogo folder, and ${APP_SHORT_NAME} adds it to your activities.` },
        ]} />
        <h3>What you see as you ride</h3>
        <p>With a power meter connected, {BIKE_COMPUTER_NAME} can show your Effective Power, Effective Intensity and Effective Load live. They follow the same calculation as {APP_SHORT_NAME}, so you can judge how demanding a ride is while you are still riding it.</p>
        <Note title={`Without ${APP_SHORT_NAME}`}>{BIKE_COMPUTER_NAME} also works by itself. You enter your own numbers, add workouts and routes from files, and keep your rides on your phone.</Note>
      </>
    ),
  },

  // ---- After the ride ------------------------------------------------------------------------------------------------
  {
    id: 'activities', topic: 'after', title: 'Activities', summary: 'Activities lists every ride and workout you have done.', thumb: 'activity',
    related: ['progress', 'numbers', 'export'],
    body: () => (
      <>
        <p class="h-lead">Activities lists what you have done. Open an activity to see how it went.</p>
        <Steps>
          <Step title="Open Activities" shot="activities" alt="The list of activities">The list shows your most recent activity first.</Step>
          <Step title="Open an activity" shot="activity" alt="An activity's page">Its page shows its chart, its numbers, and how it compared with the session you had planned.</Step>
        </Steps>
        <Facts items={[
          { title: 'From the ride player', text: 'A ride appears here when you press Save ride at the end of it.' },
          { title: 'From a bike computer or watch', text: `Rides recorded with the ${BIKE_COMPUTER_NAME} bike computer app for iPhone arrive through your Antogo folder. Rides recorded on another bike computer or watch arrive at the next sync, through any platform you have connected.` },
          { title: 'From a file', text: 'You can add ride files yourself. Open Settings, History, and choose Add activity files.' },
        ]} />
        <Note kind="tip">If a number in an activity is wrong, you can correct it on the activity's page.</Note>
      </>
    ),
  },
  {
    id: 'map-data', topic: 'after', title: 'Map data', summary: 'This page explains where the maps come from and who owns the map data.', thumb: 'map',
    related: ['activities', 'calendar'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} draws the maps of your rides from open map data, which anyone may use. {BIKE_COMPUTER_NAME} uses the same data.</p>
        <Facts items={[
          { title: 'OpenStreetMap', text: 'The map data is © OpenStreetMap contributors, available under the Open Database License.' },
          { title: 'OpenMapTiles', text: 'The data is divided into small squares, called map tiles, that follow the OpenMapTiles schema, © OpenMapTiles.' },
          { title: 'OpenFreeMap', text: 'OpenFreeMap supplies the tiles. The service is free to use and needs no account.' },
        ]} />
        <p>You can read more at <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">openstreetmap.org/copyright</a>, <a href="https://openmaptiles.org/" target="_blank" rel="noopener">openmaptiles.org</a> and <a href="https://openfreemap.org/" target="_blank" rel="noopener">openfreemap.org</a>.</p>
        <Facts items={[
          { title: 'What is asked for', text: `${APP_SHORT_NAME} asks only for the map of the area where the ride took place. The ride itself is never sent.` },
          { title: 'Small pictures', text: 'The small map pictures on the calendar and in lists are drawn once and kept on this device, so they appear even without an internet connection.' },
          { title: 'With no connection', text: 'Without an internet connection, an activity\'s page shows the line of the ride without a map, and tells you so.' },
        ]} />
      </>
    ),
  },
  {
    id: 'progress', topic: 'after', title: 'Fitness over time, and the cards from Progress', summary: 'The Lab shows your fitness, fatigue and form over time, with other readings laid over them.', thumb: 'progress',
    related: ['insights', 'numbers', 'activities'],
    body: () => (
      <>
        <p class="h-lead">The Lab shows how your fitness changes over time. It also holds the charts that earlier versions of {APP_SHORT_NAME} kept on a page named Progress.</p>
        <Shot name="progress" alt="Fitness Big Picture: the chart from Progress, in the Lab" />
        <Facts items={[
          { title: 'Where to find it', text: 'Open the Lab and choose the first tile, “Fitness Big Picture”. The buttons beneath the chart add other readings to it, such as sleep, weight and HRV (heart-rate variability, which is how much the time between your heartbeats varies).' },
          { title: 'Fitness', text: 'Fitness shows how much you have been training over about the last six weeks. It rises slowly when you train consistently.' },
          { title: 'Fatigue', text: 'Fatigue shows how tired the last week or so of training has left you. It falls quickly when you rest.' },
          { title: 'Form', text: 'Form is your fitness minus your fatigue, and shows how fresh you are.' },
          { title: 'The other charts', text: 'Weekly load against the plan, aerobic efficiency (the power you produce for each heartbeat), monthly totals, fitness tests and key numbers each have a tile in the Lab. The power curve, records, zones, recovery and weight have newer charts there.' },
        ]} />
        <Note kind="tip">{tap()} the arrows on the chart to open it large.</Note>
      </>
    ),
  },
  {
    id: 'insights', topic: 'after', title: 'Insights and the Lab', summary: 'Insights answers questions about your training, and the Lab shows the figures behind the answers.', thumb: 'insights',
    related: ['progress', 'numbers'],
    body: () => (
      <>
        <p class="h-lead">Insights answers the questions riders ask about their training. The Lab holds every chart and figure behind the answers.</p>
        <Shot name="insights" alt="Insights: a card for each question, with its answer" />
        <Facts items={[
          { title: 'Insights', text: 'There is a card for each question that can be answered for you today. It gives the answer in a sentence and tells you how strong the evidence is.' },
          { title: 'Why it says so', text: 'Open a card to see the evidence for the answer and any evidence against it. Each piece has a See the data link.' },
          { title: 'The coach', text: 'If you have connected a coach in Settings, its summary appears at the top of Insights, with a box for your own question.' },
        ]} />
        <Shot name="lab" alt="The Lab: a tile for each chart, then every measure by family" />
        <Facts items={[
          { title: 'The Lab', text: 'The Lab has a tile for each chart, drawn from your own data, followed by every measure in groups. You can search it, and pin the charts you use most.' },
          { title: 'A chart', text: 'Each chart opens with a sentence about what it shows. It also explains how to read it, and gives its figures as a table you can download. Move a finger or the pointer across the chart to read any day.' },
          { title: 'The period', text: 'You choose the period at the top right, and it applies to every chart. It can be anything from four weeks to all your history, or the length of your current plan.' },
          { title: 'Comparing measures', text: 'To see one measure laid over another, open “Fitness Big Picture”, or open any measure large and add others to it.' },
        ]} />
        <Note kind="tip">If you have no data for a chart or measure, it stays empty and tells you what it needs. {APP_SHORT_NAME} never fills it in from other riders.</Note>
      </>
    ),
  },
  {
    id: 'numbers', topic: 'after', title: 'The numbers, explained', summary: 'This page explains FTP, zones, load and the other numbers in plain words.', thumb: 'numbers',
    related: ['what-antogo-measures', 'progress', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Every number in the app is explained here in plain words. On an activity’s page, you can also {touch() ? 'tap' : 'click'} the <b>i</b> beside a number to read what it means.</p>
        <Facts items={[
          { title: 'FTP', text: `FTP stands for functional threshold power. It is the highest power, in watts, that you can hold while your breathing and the effort in your legs remain stable. ${APP_SHORT_NAME} sets your power targets from it.` },
          { title: 'Zones', text: 'Zones are bands of effort, numbered from the easiest to the hardest. Each zone is a range of power and a range of heart rate.' },
          { title: metricNames().load, text: `${metricNames().load} is one number for how much a ride took out of you, from how hard it was and how long it lasted. One hour at your FTP scores 100. Antogo’s metrics call it Effective Load, and conventional metrics call it Training load.` },
        ]} />
        <p>Each figure has a short page of its own, listed below and in the index beside this page.</p>
      </>
    ),
  },
  {
    id: 'export', topic: 'after', title: 'Download and export', summary: 'You can save your rides and workouts as files at any time.', thumb: 'export',
    related: ['backup', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Everything you make and record in {APP_SHORT_NAME} is yours, and you can save a copy of it at any time.</p>
        <Facts items={[
          { title: 'A ride', text: 'You can download a ride from its page, as a file that other apps and services can read.' },
          { title: 'A workout', text: 'You can download a workout from its page, as a file for a bike computer or another app.' },
          { title: 'Many at once', text: 'Export saves many rides or workouts together. You will find it in Settings and at the top of Activities.' },
          { title: 'Everything', text: <>A backup file holds everything that is yours in the app. See <A to="backup">Back up and restore</A>.</> },
        ]} />
      </>
    ),
  },

  // ---- Your devices and data -----------------------------------------------------------------------------------------
  {
    id: 'devices', topic: 'devices', title: 'Use more than one device', summary: 'Your Antogo folder can keep the same data on your phone, tablet and computer.', thumb: 'other-devices',
    related: ['folder-holds', 'folder-where', 'backup', 'fix-in-step'],
    body: () => (
      <>
        <p class="h-lead">Each copy of {APP_SHORT_NAME} keeps all of its own data and works without an internet connection. To share changes between your devices, connect each one to your Antogo folder, which is a folder you choose in your own cloud storage, such as iCloud Drive or Dropbox.</p>
        <Steps>
          <Step title="Open Settings, Connections, Keep your devices in step" shot="other-devices" alt="Keeping your devices in step">Under <b>Keeping your devices in step</b>, choose <b>Antogo folder</b>.</Step>
          <Step title="Press Choose your Antogo folder">Make a new folder for this, for example one named Antogo. If you use an iPhone or iPad, make it in iCloud Drive or Dropbox. The app first checks the folder you chose, and saves a backup of the device before it combines anything.</Step>
          <Step title="Do the same on each other device">Choose the same folder that you chose on your other devices. If your other devices' data is already there, the app shows what joining would add, change and remove, and waits for your answer.</Step>
          <Step title="Name each device, if you like">Under the same heading, enter a name in <b>This device is called</b>. Your other devices show this name.</Step>
        </Steps>
        <Facts items={[
          { title: 'What it holds', text: 'Your Antogo folder holds your plan and settings, your activities, and your daily wellness readings, such as sleep and weight.' },
          { title: 'What it never holds', text: 'Your Antogo folder never holds your keys for other services. Each device keeps its own.' },
          { title: 'Who holds it', text: `Your Antogo folder is in your own storage. ${APP_SHORT_NAME} and its makers hold nothing.` },
        ]} />
        <Note title="Every device still keeps everything">Your Antogo folder is an additional copy, never the only one. Without a connection the app keeps working, and the device catches up when it next reaches your Antogo folder.</Note>
        <p>Two more pages give the details: <A to="folder-holds">What travels through your Antogo folder</A>, and <A to="folder-where">Which storage works where, and the other settings</A>.</p>
      </>
    ),
  },
  {
    id: 'folder-holds', topic: 'devices', title: 'What travels through your Antogo folder', summary: 'Your plan and settings, your activities and your daily wellness readings travel through your Antogo folder.', thumb: 'other-devices',
    related: ['devices', 'folder-where', 'backup'],
    body: () => (
      <>
        <p class="h-lead">Three kinds of data travel between your devices through your Antogo folder. Each device writes only its own files there and reads the others'.</p>
        <Facts items={[
          { title: 'Plan and settings', text: 'These include your calendar, workouts, corrections and thresholds. If two devices changed the same thing while apart, the later change is kept.' },
          { title: 'Activities', text: 'Activities travel as their original files (.fit, .tcx or .gpx), each stored once.' },
          { title: 'Wellness days', text: 'These are your daily readings, such as weight, sleep and resting heart rate.' },
        ]} />
        <Note title="How activities travel">Each device adds the files it has and takes in those it lacks. An activity that matches one already there is not added again (<A to="export-add-results">how a match is made</A>). A long history takes a while the first time, and Settings shows the progress.</Note>
        <Note title="Rides from other apps">The {BIKE_COMPUTER_NAME} bike computer app for iPhone puts your rides in your Antogo folder for you. You or another app can also put a ride file, under any name, in the “rides” folder inside your Antogo folder. Every device takes it in.</Note>
        <Note title="How wellness days travel">A device takes only the days or readings it lacks. It never replaces a reading it already has.</Note>
        <Note title="How quickly a change arrives">Your storage service usually delivers a change within a minute. If a file is listed before it is delivered, the app waits for it and tells you.</Note>
        <Note title="What happens when you delete something">A plan, session, workout or activity you delete on one device is deleted from the others too. If this would remove more than a few things from a device, the app asks you first. A deleted activity's file stays in your Antogo folder but is not taken in again. A record of the deletion stays there too (<A to="trouble-correct">what it holds</A>). To bring the activity back everywhere, add the file with Add files.</Note>
        <Note title="What does not travel">Your keys stay on each device. An activity that came from a service without its original file does not travel either.</Note>
      </>
    ),
  },
  {
    id: 'folder-where', topic: 'devices', title: 'Which storage works where, and the other settings', summary: 'This page explains which cloud storage works on each kind of device, and the other ways to share data.', thumb: 'other-devices',
    related: ['devices', 'folder-holds', 'fix-in-step'],
    body: () => (
      <>
        <p class="h-lead">iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad. A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder.</p>
        <Facts items={[
          { title: 'Mac app', text: 'You can choose any folder the Mac can see. If the folder you chose is in OneDrive or Google Drive, the app first tells you that an iPhone or iPad cannot use it, and you can continue or choose again.' },
          { title: 'iPhone and iPad app', text: 'You choose your Antogo folder, in iCloud Drive or Dropbox, in the Files window. OneDrive and Google Drive are grayed out there, and nothing in the app can change that.' },
          { title: 'A web browser', text: 'Chrome and Edge on a computer can use your Antogo folder, and may ask for your permission again when opened. Safari, Firefox and browsers on a phone cannot.' },
        ]} />
        <Note kind="tip" title="Folder check">The app checks the folder you chose before it uses it, and again whenever you press <b>Check your Antogo folder</b>. It writes a small file, reads it back, and opens the folder you chose again as it would after a restart. It then lists the other devices that have done the same check there, by the name you gave each one or by its kind, such as an iPad. Each step tells you whether it passed. <b>Check another folder</b> tests a storage service without moving to it.</Note>
        <h3>The other two settings</h3>
        <Facts items={[
          { title: 'Off', text: 'The device shares nothing with your others. You can move data with a backup file.' },
          { title: 'Through Intervals.icu', text: 'This is the earlier way: a private note in your Intervals.icu calendar. It holds your profile, plan, calendar, settings, day notes and your coach’s writing, but no activities or readings.' },
        ]} />
        <Note title="One way at a time">Choosing one setting turns the others off on that device. When one device starts to use your Antogo folder, any devices that still use the Intervals.icu note are told. They stop writing the note, and you can then choose your Antogo folder on them.</Note>
      </>
    ),
  },
  {
    id: 'backup', topic: 'devices', title: 'Back up and restore', summary: 'A backup saves everything in one file, and this page explains what restoring it does.', thumb: 'restore',
    related: ['devices', 'new-device', 'fix-restore'],
    body: () => (
      <>
        <p class="h-lead">A backup is one file that holds everything of yours in the app, including your activities and recordings.</p>
        <Steps>
          <Step title="Open Settings, Backup and restore" shot="restore" alt="Settings: Back up everything, and Restore from a backup" />
          <Step title="Press Back up everything" shot="restore" alt="Back up everything, and Restore">Save the file anywhere you like, such as iCloud Drive, OneDrive, Google Drive, Dropbox or the device itself.</Step>
          <Step title="To restore, press Restore from a backup">Before anything changes, the app shows when the backup was made, how old it is and what it holds.</Step>
        </Steps>
        <Note kind="warn" title="The file contains your keys">The file is not encrypted, and anyone who has it can read the keys for the services you connected. Keep it somewhere as safe as the place you keep your passwords, or press <b>Back up without keys</b> in place of Back up everything. After you restore a backup without keys on a new device, you enter them again.</Note>
        <p>What a restore does depends on whether the device shares its data with your other devices:</p>
        <Flow label="What restoring a backup does" steps={[
          { kind: 'ask', title: 'Is this device kept in step with your others?', paths: [
            { answer: 'No', steps: [{ kind: 'end', title: 'This device is replaced with the backup', text: `The device returns to how it was when the backup was made. No other device is changed. If ${APP_SHORT_NAME} then finds the copy your other devices share, it asks whether to keep in step, which keeps the newer of each thing.` }] },
            { answer: 'Yes', steps: [{ kind: 'end', title: 'Nothing newer is replaced', text: 'The backup is combined with what you have. Anything you have deleted since then stays deleted.' }] },
          ] },
        ]} />
        <Note title="Put everything back as it was">This separate button is for undoing a mistake on a device that is in step with others. It returns every device to the backup, and it warns you first.</Note>
        <Note kind="tip">A restore only adds activities, wellness readings, original files and recordings, and never removes them. If the backup lacks a threshold or a zone table, the one on your device stays as it is.</Note>
      </>
    ),
  },
  {
    id: 'new-device', topic: 'devices', title: 'Move to a new device', summary: 'You can bring your data to a new phone, tablet or computer, or to an app you have installed again.', thumb: 'welcome',
    related: ['backup', 'devices', 'trainer'],
    body: () => (
      <>
        <p class="h-lead">There are two ways to move your data to a new device. Which one to use depends on whether your devices already use your Antogo folder.</p>
        <Flow label="Setting up a new device" steps={[
          { kind: 'ask', title: 'Do your other devices use your Antogo folder?', paths: [
            { answer: 'Yes', steps: [
              { title: 'Set up the new device, or restore a backup file on it' },
              { title: 'In Settings, choose Antogo folder, and then the same folder that you chose on your other devices' },
              { kind: 'end', title: 'Keep this device in step', text: 'The app first shows what joining adds, and then takes your plan and settings from your Antogo folder.' },
            ] },
            { answer: 'No', steps: [
              { title: 'On the old device, press Back up everything' },
              { kind: 'end', title: 'On the new device, press Choose a backup file', text: 'This button is on the first screen.' },
            ] },
          ] },
        ]} />
        <Note title="If your devices share data through Intervals.icu">This is the earlier way of keeping devices in step. Connect Intervals.icu on the new device's first screen, and then choose <b>Keep this device in step with my others</b>.</Note>
        <Shot name="welcome" alt="The first screen, with Choose a backup file" />
        <Note kind="tip" title="Make a backup file either way">Only a backup file carries all of your ride recordings and original activity files. On a device that is in step with others, restoring it replaces nothing newer.</Note>
        <Note title="What to do again on the new device">Enter your Garmin key if you use one, and choose your trainer and sensors on the ride screen. Each device keeps these for itself.</Note>
        <Note>The browser version and the apps are separate copies. To move between them, make a backup in one and restore it in the other.</Note>
      </>
    ),
  },
  {
    id: 'settings', topic: 'devices', title: 'Settings', summary: 'Settings holds your own details, your connections, the ride player and the look of the app.', thumb: 'settings',
    related: ['connections', 'devices', 'backup'],
    body: () => (
      <>
        <p class="h-lead">Settings holds everything about you and how the app behaves, in sections that open when you press them.</p>
        <Shot name="settings" alt="Settings" />
        <Facts items={[
          { title: 'You, and Thresholds and zones', text: 'These sections hold your numbers and your week. Change them, and then press Save.' },
          { title: 'Connections', text: 'This page holds everything you can connect: other platforms, files, sending your training out, your other devices and your coach. It also has Sources, where you choose which platform supplies each reading. Every connection is optional.' },
          { title: 'Backup and restore', text: 'Here you can save everything in one file, and restore it later.' },
          { title: 'History', text: 'Here you can bring in older activities and files.' },
          { title: 'Ride player', text: 'This section lists the trainers and sensors the app remembers, and sets how the player behaves.' },
          { title: 'Appearance', text: 'You can choose a light look, a dark look, or the one your device uses.' },
        ]} />
      </>
    ),
  },
  {
    id: 'garmin-key', topic: 'devices', title: 'Garmin, with a personal key', summary: 'A personal key from Garmin brings your activities straight from Garmin.', thumb: 'garmin-key',
    related: ['fix-garmin-key', 'connect-intervals'],
    body: () => (
      <>
        <p class="h-lead">A personal key is a code that Garmin gives you for your own data. With it, {APP_SHORT_NAME} brings your activities and wellness readings straight from Garmin. {inApp() ? '' : `This needs the ${APP_SHORT_NAME} app for the Mac, iPhone or iPad, because Garmin does not answer a web browser.`}</p>
        <Steps>
          <Step title="Make a personal key in Garmin Connect">Garmin shows the key only once, so copy it somewhere you can find it again.</Step>
          <Step title="Open Settings, Connections, Garmin" shot="garmin-key" alt="The Garmin key page" />
          <Step title="Paste the key and save">{inApp() ? 'The page also has a test that uses the key to ask Garmin for an answer.' : 'A browser can keep the key for you to copy again, but only the apps can use it to fetch your data.'}</Step>
        </Steps>
        <Note title="Where the key is kept">{inApp()
          ? <>{garminKeyWords(thisDevice())} You need to enter it once on each device.</>
          : <>{keyWords('Garmin')} The apps for the Mac, iPhone and iPad keep the key in the device's own password store, and never put it in a backup.</>}</Note>
      </>
    ),
  },

  // ---- Fix a problem -------------------------------------------------------------------------------------------------
  {
    id: 'fix-bluetooth', topic: 'fix', title: 'A trainer or sensor is not found, or drops out', summary: 'Try these steps in order. The first two solve most cases.', thumb: 'choose-device',
    related: ['trainer', 'fix-trainer-busy', 'check'],
    body: () => (
      <>
        <Steps>
          <Step title="Wake it">Pedal a few strokes to wake a trainer or power meter. Put a heart-rate sensor on, with its contacts damp.</Step>
          <Step title="Free it from other apps">A trainer or sensor that is connected to another app, on any device, usually cannot be found. Close that app completely.</Step>
          <Step title="Check Bluetooth is on and allowed">{ios()
            ? <>In the Settings app, check that Bluetooth is on. Control Center only pauses it. Then open {APP_SHORT_NAME}'s own entry in the Settings app, and check that Bluetooth is on there too.</>
            : mac() ? <>In System Settings, open Bluetooth and check that it is on. Then open Privacy and Security, Bluetooth, and check that {APP_SHORT_NAME} is on.</>
            : <>The browser must be Chrome or Edge on a computer. On a Mac, open System Settings, Privacy and Security, Bluetooth, and check that your browser is on.</>}</Step>
          <Step title="Use the right box" shot="device-boxes" alt="The device boxes">Each list shows only the devices that box can use. For example, a heart-rate sensor is not listed under Smart trainer.</Step>
          <Step title="Bring it closer, and check its battery">A sensor with a weak battery may connect and then drop out.</Step>
          <Step title={`Restart ${APP_SHORT_NAME}`}>Close and reopen {APP_SHORT_NAME}. If a device you have used before still will not reconnect, open Settings, Ride player, forget the device, and then add it again.</Step>
        </Steps>
        <Note title="If it drops out during a ride">{APP_SHORT_NAME} keeps trying to reconnect, and the ride continues to record from your other devices. When a trainer reconnects, it is given its target again.</Note>
      </>
    ),
  },
  {
    id: 'fix-trainer-busy', topic: 'fix', title: 'The trainer says another app is connected', summary: 'A trainer lets only one app control it at a time, so the other app has to be closed.', thumb: 'device-boxes',
    related: ['trainer', 'fix-bluetooth'],
    body: () => (
      <>
        <p class="h-lead">If the trainer's numbers appear but {APP_SHORT_NAME} cannot set its resistance, another app has control of the trainer.</p>
        <Steps>
          <Step title="Find the other app">It may be another training app or the trainer maker's own app. Look on every computer, phone, tablet, bike computer and TV box nearby, including in other rooms.</Step>
          <Step title="Close it completely">You can instead turn Bluetooth off on that device for the ride.</Step>
          <Step title={`${tap()} the trainer box and choose the trainer again`}>The box tells you when {APP_SHORT_NAME} has control.</Step>
          <Step title="If that does not work, restart the trainer">Switch the trainer off and on, and then connect {APP_SHORT_NAME} before any other app.</Step>
        </Steps>
        <Note kind="tip">You can still ride in the meantime. The ride records the trainer's numbers, and you set the effort yourself.</Note>
      </>
    ),
  },
  {
    id: 'fix-garmin-key', topic: 'fix', title: 'The Garmin key is refused, has run out, or is asked for again', summary: 'This page explains what each message means and what to do.', thumb: 'garmin-key',
    related: ['garmin-key', 'check'],
    body: () => (
      <>
        <Facts items={[
          { title: 'The key is refused', text: 'Copy the whole key again, with no space before or after it. If you no longer have it, or it is still refused, make a new key in Garmin Connect.' },
          { title: 'The key has run out', text: 'A key can have an end date. Make a new one in Garmin Connect and enter it.' },
          { title: 'The key is asked for again', text: 'Only the copy of the app that saved a key can read it. You need to enter the key once more after you install the app again, move to a new device, or receive a version of the app with a new signature.' },
        ]} />
        <Shot name="garmin-key" alt="The Garmin key page" />
        <Note kind="tip">Keep the key somewhere safe where you can copy it again, such as a password manager.</Note>
      </>
    ),
  },
  {
    id: 'fix-intervals', topic: 'fix', title: 'Intervals.icu is not syncing', summary: 'These steps help you find out why Intervals.icu is not syncing, and fix it.', thumb: 'settings-intervals',
    related: ['connect-intervals', 'check', 'sending'],
    body: () => (
      <>
        <Steps>
          <Step title="Read what it says">On Today, the text under Sync tells you when the last sync was and why it failed. <A to="check">Check my setup</A> tests the connection to Intervals.icu now.</Step>
          <Step title="Run the connection checks" shot="settings-intervals" alt="Settings, Connections">Open Settings, Connections, Intervals.icu, and press <b>Run connection checks</b>. The result tells you which part fails.</Step>
          <Step title="Check the ID and key">The athlete ID starts with the letter i. If you made a new API key in Intervals.icu, the old one stopped working. Paste the new one and press Connect.</Step>
          <Step title="Check the internet connection, then press Sync" />
        </Steps>
        <Note title="An activity is missing, but the sync worked">Activities reach Intervals.icu a few minutes after your device's own app has them. To bring in older activities, open Settings, History.</Note>
        <Note title="A session did not reach your device">Open the session and press <b>Not on your device?</b> on its page.</Note>
      </>
    ),
  },
  {
    id: 'fix-ai-key', topic: 'fix', title: "The coach's AI key is refused", summary: 'The cause is usually a key from a different provider, or a billing problem.', thumb: 'coach-key',
    related: ['coach', 'check'],
    body: () => (
      <>
        <Steps>
          <Step title="Press Test">Open Settings, Connections, Your coach, and press <b>Test</b>. It shows the provider's answer or refusal in the provider's own words.</Step>
          <Step title="Check the provider matches the key">A key from one provider is refused by another.</Step>
          <Step title="Copy the key again">Copy the whole key, with no space before or after it.</Step>
          <Step title="Check your account with the provider">Most other refusals are about billing. The account may have no payment method or no credit left, or it may have reached a spending limit.</Step>
          <Step title="Check the model">A model is the particular version of the AI that answers. If you typed a model name of your own, go back to <b>Most capable</b>.</Step>
        </Steps>
        <Note>The rest of {APP_SHORT_NAME} works without a key, and the plan still checks itself every day.</Note>
      </>
    ),
  },
  {
    id: 'fix-restore', topic: 'fix', title: 'A backup will not restore, or restored the wrong thing', summary: 'This page explains each message and result you may see when you restore a backup.', thumb: 'restore',
    related: ['backup', 'devices'],
    body: () => (
      <>
        <Facts items={[
          { title: '"This is not a backup file this app can read"', text: `The file was not made by Back up everything. The name of a backup starts with ${BACKUP_FILE_PREFIX}-backup-, followed by the date and the time of day.` },
          { title: 'The file is grayed out', text: `The file may not be downloaded to ${thisDevice()} yet. Open your cloud storage app, let the file download, and choose it again.` },
          { title: 'The data is old', text: 'A backup holds what the device had when the backup was made. The app shows that date before it restores anything.' },
          { title: `${APP_SHORT_NAME} asks about your other devices`, text: 'The app has found the copy your other devices share. Keep in step combines the two and keeps the newer of each thing.' },
          { title: 'Nothing changed', text: 'On a device that is in step with others, a restore replaces nothing newer. If you want to go back to the backup, use Put everything back as it was.' },
          { title: 'I want to undo Put everything back', text: 'Use Put everything back as it was again, with a backup made just before you first used it. This is why the app asks you to make one first.' },
        ]} />
      </>
    ),
  },
  {
    id: 'two-sources', topic: 'devices', title: 'Two devices measuring the same thing', summary: 'A chart can jump when a watch and a ring both send readings to Intervals.icu, and this page explains how to stop it.', thumb: 'sources',
    related: ['connect-intervals', 'garmin-key', 'fix-intervals'],
    body: () => (
      <>
        <p class="h-lead">If devices from two makers, such as a watch and a ring, both send readings to your Intervals.icu account, they can overwrite each other there. {APP_SHORT_NAME} then receives a mixture, and the chart shows changes that never happened.</p>
        <Facts items={[
          { title: 'One place for each reading', text: 'Intervals.icu keeps one record for each day. It has one place for each reading, such as sleep, resting heart rate or heart-rate variability (how much the time between your heartbeats varies).' },
          { title: 'The last to arrive is kept', text: 'When two devices send the same reading for a day, the later one replaces the earlier. Which device is later can differ from day to day.' },
          { title: 'Devices measure differently', text: 'Two good devices can give different numbers for the same night. Neither is wrong, but the numbers cannot be compared with each other.' },
        ]} />
        <TwoSourcesExample />
        <Steps>
          <Step title="Give each reading one source">In Intervals.icu's Settings, each connected maker has a list of the wellness readings it may send. Tick each reading for one maker only.</Step>
          <Step title="Check the list before you connect a second device">Set the ticks for the second device first, and then press Connect.</Step>
          <Step title="Then press Sync in the app">Each sync reads the last two weeks again, so days you have corrected in Intervals.icu are corrected here.</Step>
        </Steps>
        <Note kind="warn" title="Connecting a device again loads its whole history">Whenever you connect a maker, Intervals.icu loads everything it holds for the readings you have ticked, and replaces what is there. Before you connect, untick the readings you want to keep from your other device.</Note>
        <Note title="A reading that only one device sends">If you disconnect the only device that sends a reading, its chart shows a gap from that day. Today tells you when a reading has stopped while your others still arrive.</Note>
        <Note title="Without Intervals.icu in between">{inApp() ? <>With <A to="garmin-key">a personal key from Garmin</A>, {APP_SHORT_NAME} brings a Garmin device's readings straight from Garmin. Sources then uses that copy before the one from Intervals.icu.</> : <>In the {APP_SHORT_NAME} app, <A to="garmin-key">a personal key from Garmin</A> brings a Garmin device's readings straight from Garmin. Sources then uses that copy before the one from Intervals.icu.</>}</Note>
      </>
    ),
  },
  {
    id: 'fix-in-step', topic: 'fix', title: 'My devices disagree', summary: 'If your devices show different data, check how each one shares it, and then sync them.', thumb: 'settings-devices',
    related: ['devices', 'check'],
    body: () => (
      <>
        <Steps>
          <Step title="See how each device stands" shot="settings-devices" alt="Settings, Connections, Keep your devices in step">This page of Settings, Connections shows Off, Connected to your Antogo folder, or In step through Intervals.icu. Every device must use the same way and, with your Antogo folder, the same folder.</Step>
          <Step title="Press Sync now on each">Start with the device that has the newer data.</Step>
          <Step title="Press Check your Antogo folder on each">The last line lists the other devices that have done the same check. A missing device is using a different folder, or its storage app has not delivered its file yet.</Step>
        </Steps>
        <Facts items={[
          { title: 'Your Antogo folder could not be reached', text: 'It was moved or renamed, its storage app is signed out, or the device is offline. Nothing is lost. Correct this, or choose your Antogo folder again.' },
          { title: 'Files still arriving', text: 'The storage service has listed a file but not delivered it. The app reads the file as soon as it arrives.' },
          { title: 'A second copy of a device’s file', text: 'Your storage service made a copy because it could not choose between two versions. The app has read both, and you can delete the copy.' },
          { title: 'Your Antogo folder needs your permission again', text: 'Browsers ask each time unless told to remember. Press Allow this browser again.' },
          { title: 'A folder is grayed out on an iPhone or iPad', text: 'A folder in OneDrive or Google Drive cannot be chosen there. Use iCloud Drive or Dropbox on every device.' },
        ]} />
        <Note title="A device asks for a passphrase">Your saved copy in Intervals.icu is encrypted. A device without the passphrase neither sends nor receives. Check too that each device uses the same Intervals.icu account.</Note>
        <Note title="Activities differ">Through your Antogo folder, activities arrive a few at a time, and Settings shows how many are left. An activity without its original file does not travel. Press Sync on Today on the device that lacks it, or add its file.</Note>
        <Note title="Readiness differs first thing in the morning">One device synced before your watch's maker had finished the night's numbers. Press Sync a few minutes later.</Note>
      </>
    ),
  },
  {
    id: 'trouble', topic: 'fix', title: 'Something else looks wrong', summary: 'This page answers other questions riders ask when something looks wrong.', thumb: 'check',
    related: ['check', 'contact'],
    body: () => (
      <>
        <p class="h-lead">Start with <A to="check">Check my setup</A>. It finds most connection problems and tells you how to fix each one.</p>
        <p>The answers to other common questions are on the pages listed below. If none of them helps, see <A to="contact">Get help</A>.</p>
      </>
    ),
  },

  // ---- On the home page, not in a topic ------------------------------------------------------------------------------
  {
    id: 'check', topic: 'tools', title: 'Check my setup', summary: 'Check my setup tests each connection you have made.', thumb: 'check',
    related: ['fix-bluetooth', 'fix-intervals', 'contact'],
    body: () => (
      <>
        <p class="h-lead">One button tests each connection and checks the state of {thisDevice()}. The test changes nothing and costs nothing.</p>
        <CheckSetup />
      </>
    ),
  },
  {
    id: 'new', topic: 'tools', title: "What's new", summary: 'This page lists what has changed in each version, with the newest first.',
    body: () => <NewsList entries={WHATS_NEW} />,
  },
  {
    id: 'contact', topic: 'tools', title: 'Get help', summary: 'You can make a report to send when you ask someone for help.',
    related: ['check', 'trouble'],
    body: () => (
      <>
        <p class="h-lead">This is a test version of {APP_SHORT_NAME}, and it does not have a support address yet. Ask the person who gave it to you, and send them a report.</p>
        <Facts items={[
          { title: 'What the report holds', text: 'The report holds the version of the app, the kind of device you use and the size of its screen, how many activities and sessions are on it, and what Check my setup found.' },
          { title: 'What it never holds', text: 'The report never holds your keys, your account names, or any training or health number.' },
          { title: 'How it is sent', text: 'Nothing is sent for you. You read the report, change it if you like, and copy it yourself.' },
        ]} />
        <GetHelp />
      </>
    ),
  },
  // The short pages that belong to the pages above, a file for each part of Help (pages/).
  ...TRAINING_PAGES, ...AFTER_PAGES, ...NUMBERS_PAGES, ...REST_PAGES,
];

/**
 * Older names for Help's sections, from before it was pages: every "?" in the app and every link still leads somewhere.
 */
export const OLD_NAMES: Record<string, string> = {
  setup: 'connect-intervals', firstweek: 'first-week', player: 'riding',
  'guide-start': 'start', 'guide-trainer': 'trainer', 'guide-devices': 'devices', 'fix-new-device': 'new-device',
};
export const articleFor = (id: string | null | undefined): Article | undefined => (id ? ARTICLES.find((a) => a.id === (OLD_NAMES[id] ?? id)) : undefined);
