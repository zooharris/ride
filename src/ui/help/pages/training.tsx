import { APP_NAME, APP_SHORT_NAME, BIKE_COMPUTER_NAME } from '../../../appName';
import { metricNames, midSentence } from '../../../engine/metrics';
import type { Article } from '../articles';
import { Facts, Note, Sec, Step, Steps, Table } from '../parts';
import { Shot } from '../Shot';
import { EASE_DAYS, EASY_AFTER, EASY_AFTER_WORDS, EASY_MIDDLE, EASY_RIDDEN_PCT, EASY_TOP_PCT, EXAMPLE_FTP, LEAST_ROAD, LEAST_TRAINER, points, RANGE_KINDS, REAL_RPM, REAL_STEP_POINTS, SPRINT_SECONDS, STC_MOST, SWEET_MIDDLE, wattsAt } from '../figures';
import { COACH_KEEPS, keyWords } from '../../dataWords';

/**
 * The pages of "Your training" (23 Dec 2026): what used to be the long accounts folded away at the foot of Today, Plan,
 * Change your plan, The Calendar, the Library and The coach, now one short page for each subject, after the model of
 * "Ride indoors" (riding.tsx). The names of the load, power and intensity follow the metrics the rider chose.
 */
const page = (parent: string, group: string, p: Omit<Article, 'topic' | 'parent' | 'group'>): Article => ({ ...p, topic: 'training', parent, group });

/** The name of a ride's load in the middle of a sentence, in the metrics the rider chose. */
const load = () => midSentence(metricNames().load);

const T_PAGE = 'Reading the page', T_READY = 'Readiness', T_FIT = 'Your fitness and FTP';
const P_SET = 'Setting up a plan', P_HOW = 'How the plan is built', P_USE = 'Using the plan';
const C_SUGGEST = 'Changes Antogo recommends', C_OWN = 'Changes you make';
const D_READ = 'Reading the Calendar', D_CHANGE = 'Adding and changing sessions', D_SEND = 'Sending the week';
const L_FIND = 'Finding a session', L_TEST = 'Tests', L_BREATH = 'Breathing thresholds', L_OFF = 'Off the bike', L_OWN = 'Making your own';
const A_WHAT = 'What the coach does', A_ASK = 'Asking questions', A_SET = 'Setting it up';

export const TRAINING_PAGES: Article[] = [
  // ---- Today ---------------------------------------------------------------------------------------------------------
  page('today', T_PAGE, {
    id: 'today-page', title: 'What is on the Today page', summary: 'Each part of the page is described here, with where it leads.', related: ['today-sessions', 'today-readiness'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} opens on Today. The page starts with your week, then shows today’s sessions, your readiness and your fitness.</p>
        <Shot name="today" alt="Today" />
        <Table head={['Part of the page', 'What it shows']} rows={[
          ['The week strip', 'The strip has each day of this week with its sessions. Select a day to open the Calendar at that day.'],
          ['The plan card', 'The card names the plan you are following and gives the days left until your event. If changes to the plan are recommended, Review shows them.'],
          ['Today’s sessions', 'The first ride has a large card. Every other session is listed under Also today.'],
          ['Coach', 'You can read the coach’s view of the day here, and type a question of your own.'],
          ['Readiness', 'A score says how ready you are to train today, and the readings behind it are listed beneath.'],
          ['Fitness', 'A chart follows your fitness, fatigue and form up to today and into the weeks ahead.'],
        ]} />
        <Sec>The marks in the week strip</Sec>
        <Table head={['Mark', 'What it means']} rows={[
          ['An icon', 'Each session has the icon of its kind: bike, strength, mobility, walk or run.'],
          ['An icon on a tinted background', 'The session is done.'],
          ['An icon with a dashed outline', 'The session is still to do.'],
          ['A gray icon', 'The session was missed.'],
          ['A tick under the day', 'Every session on that day is done.'],
          ['An outline around a day', 'This day is today. The outline’s color changes with the season, as the rest of the app’s colors do.'],
          ['A number such as +2', 'The day has more sessions than there is room to show, and the number says how many are not shown.'],
        ]} />
        <p>On a phone, Settings and Help are the two icons at the top of the page. On a computer they are at the bottom of the menu on the left.</p>
      </>
    ),
  }),
  page('today', T_PAGE, {
    id: 'today-sessions', title: 'Work with today’s sessions', summary: 'You can open, move, replace or log any session planned for the day.', related: ['calendar-change', 'library-pictures'],
    body: () => (
      <>
        <p class="h-lead">Every session planned for today is on this page. The first ride has the large card, and the rest, including any other rides, are under <b>Also today</b>. When there are two rides, each says which it is, for example “Ride 1 of 2”.</p>
        <Table head={['To do this', 'Select this']} rows={[
          ['See the steps', <><b>Steps and targets</b> opens the ride’s table of steps on this page.</>],
          ['Change the day', <>The <b>⋯</b> button lets you move, replace or remove a session. Every session has one until it is done.</>],
          ['Read about a session', 'Select the session to open its own page. The page of a strength, mobility or walking session describes everything in it.'],
        ]} />
        <Sec>Why the session is there</Sec>
        <p>A session that your plan put on the calendar gives its reason in one sentence, such as “Threshold work: this week asks for about 40 minutes at about your FTP, and this ride has 30 minutes of them” or “An easy hour on foot: no bike today”. On the large card the reason stands above the workout’s own description. Under <b>Also today</b> it stands beneath each session.</p>
        <Sec>If you did it without a device</Sec>
        <p>You can log any session on its own page, including a ride, when nothing recorded it. Enter the minutes. You can also choose how hard it was, from 1 for easy to 10 for as hard as you could go, or leave that empty. {APP_SHORT_NAME} works out the session’s load from the minutes, and a strength session’s from your rating as well when you give one, so that the session counts toward your fitness and fatigue.</p>
      </>
    ),
  }),
  page('today', T_READY, {
    id: 'today-readiness', title: 'What your readiness score means', summary: 'The score out of 100 tells you whether to train as planned today.', related: ['today-readiness-how', 'today-waiting'],
    body: () => (
      <>
        <p class="h-lead">Readiness is a score out of 100 for how ready you are to train today. It compares this morning with your own normal over the last four weeks, so an ordinary morning for you scores about 70. The dial says <b>Too early to say</b> until there is enough to go on: either seven earlier mornings to compare this one with, or seven days of training.</p>
        <Table head={['Score', 'What the dial says', 'What it means']} rows={[
          ['65 or more', 'Ready', 'You are at or above your normal, and can train as planned.'],
          ['50 to 64', 'Ease off a little', 'You are a little below your normal. Make the session slightly easier if it feels heavy.'],
          ['35 to 49', 'Keep it easy', 'You are below your normal. Keep today’s training easy.'],
          ['Under 35', 'Rest', 'You are well below your normal, and a rest day would serve you better.'],
        ]} />
        <Sec>The rows beneath the dial</Sec>
        <p>Each row is one of the readings behind the score. It gives this morning’s value and how far it is from your four-week normal. Green means better than normal and red means worse. Select a row to see that reading over time in the Lab. Select the dial to see readiness itself over time.</p>
        <Sec>Two rows that are not part of the score</Sec>
        <p><b>Blood oxygen</b> and <b>Device readiness</b>, which is the score your own watch or ring gives, appear when your device sends them. They are there for your information. {APP_SHORT_NAME}’s score does not use them, so their change from normal is never colored.</p>
      </>
    ),
  }),
  page('today', T_READY, {
    id: 'today-readiness-how', title: 'How readiness is worked out', summary: 'The score combines your overnight readings with your form, each against your own normal.', related: ['today-readiness', 'today-note'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} compares each overnight reading with your own normal range over the last four weeks: its average, and how much it varies from day to day. A lower band therefore marks a real change for you, and not a difference from other people.</p>
        <Table head={['What goes into the score', 'How it is used']} rows={[
          ['HRV', 'Heart-rate variability is the small variation in time between your heartbeats. It counts for more than any other reading.'],
          ['Sleep', 'The length of your sleep counts next, together with a sleep score when your device gives one.'],
          ['Resting heart rate', 'A rate above your normal lowers the score.'],
          ['Heart rate while asleep, and breathing rate', 'Both are used when your watch or ring sends them.'],
          ['Form', 'Form is your fitness minus your fatigue, and shows how fresh your recent training has left you.'],
        ]} />
        <Sec>What can lower the score further</Sec>
        <Table head={['What happened', 'The effect']} rows={[
          ['HRV or breathing rate was low for you on two mornings in a row', 'The second morning counts extra.'],
          ['Your breathing rate is well above normal', 'The advice moves down one band, because this is often the first sign of a cold.'],
          [`Your ${load()} this week is well above your last four weeks`, <>Five points come off, and a row named <b>Load climbing fast</b> appears.</>],
        ]} />
        <p>For HRV and breathing rate, “low for you” means worse than your normal: a lower HRV, or a higher breathing rate.</p>
      </>
    ),
  }),
  page('today', T_READY, {
    id: 'today-waiting', title: 'When the dial says Waiting', summary: 'Some of this morning’s readings have not arrived yet, and the score will change when they do.', related: ['today-readiness', 'connections'],
    body: () => (
      <>
        <p class="h-lead">A gray dial that says <b>Waiting</b> means that last night’s readings have not come through. The score you see rests on your form alone, and it will change when the readings arrive.</p>
        <Table head={['What you see', 'What it means']} rows={[
          ['A gray dial that says Waiting', 'None of last night’s readings is in the score yet.'],
          ['A colored dial, and a line that names a reading', 'That one reading is missing, and the score uses the others.'],
          ['A score that never includes overnight readings', 'No connected platform is sending them, so readiness is worked out from form alone.'],
        ]} />
        <p>Overnight readings come from your watch or ring, through a platform you have connected, such as Intervals.icu.</p>
        <Sec>Just after your watch syncs in the morning</Sec>
        <p>The company that made your watch, and the platform that passes the readings on, can take a few minutes to finish recording the night. During that time HRV, sleep and resting heart rate may arrive empty. If {APP_SHORT_NAME} collects them at that moment, the dial says <b>Waiting</b>.</p>
        <Steps>
          <Step title="Allow a few minutes">If you wait a little after your watch syncs before you open {APP_SHORT_NAME}, the readings are more likely to be complete.</Step>
          <Step title="Press Sync if it still says Waiting">Press <b>Sync</b> at the top of Today a few minutes later, and the right score appears. Nothing is lost.</Step>
        </Steps>
      </>
    ),
  }),
  page('today', T_READY, {
    id: 'today-note', title: 'Add a note about today', summary: 'A note tells the coach what the readings cannot, and a tick box sets a morning’s readings aside.', related: ['today-readiness-how', 'coach-day'],
    body: () => (
      <>
        <p class="h-lead">Select <b>Add a note about today</b>, under your readiness, to record anything the readings cannot show: a late glass of wine, a day of travel, or a cold that is starting.</p>
        <p>The coach reads your notes before it reads the numbers. When it judges your day it reads those from the last two weeks. When it answers a question, it also has your notes from the last three months.</p>
        <Sec>Leaving a morning’s readings out</Sec>
        <p>Under the note is a tick box, <b>Set this morning’s numbers aside</b>. It leaves that day’s HRV, sleep and resting heart rate out of the readiness score, and out of every average the planner uses. The readings are kept, and removing the tick brings them back.</p>
        <Table head={['What happened', 'What to do']} rows={[
          ['Your watch was not measuring you, for example because it was on the nightstand or its sleep mode was off', 'Tick the box, because the readings are not yours.'],
          ['The readings are correct and have a reason behind them, such as a late night', 'Write the note and leave the box empty, so that the readings still count.'],
          ['There is a morning you do not want counted for some other reason', 'You can tick the box. The choice is yours.'],
        ]} />
      </>
    ),
  }),
  page('today', T_FIT, {
    id: 'today-fitness', title: 'Read the fitness chart', summary: 'The chart shows your fitness, fatigue and form, and where your calendar will take them.', related: ['numbers', 'plan-result'],
    body: () => (
      <>
        <p class="h-lead">The chart shows how much training you have been doing, how tired it has left you, and what will happen to both if you do every session on your calendar.</p>
        <Table head={['Line', 'What it tells you']} rows={[
          ['Fitness', `Fitness is your average daily ${load()} over about the last six weeks. It rises slowly while you train consistently.`],
          ['Fatigue', `Fatigue is your average daily ${load()} over about the last week. It rises quickly after hard days and falls quickly with rest.`],
          ['Form', 'Form is your fitness minus your fatigue. It is below zero while your training is building, and above zero when you are rested.'],
        ]} />
        <Sec>The solid and dashed lines</Sec>
        <p>The solid lines run up to today. The dashed lines continue all three into the future, on the assumption that you do each session on your calendar as planned. Today and your event are marked, so you can see how fresh you are expected to be on the day.</p>
        <p>Move the pointer over the chart, or touch it, to read the figures for any day. You can choose how many weeks or months the chart covers, and {APP_SHORT_NAME} remembers your choice.</p>
        <p>Above the chart are today’s three figures, each with its change over the last seven days. Select one to open it in the Lab.</p>
      </>
    ),
  }),
  page('today', T_FIT, {
    id: 'today-ftp', title: 'Messages about your FTP', summary: 'Today tells you when your FTP seems to have risen, and when a test is worth riding.', related: ['today-ftp-how', 'library-ramp', 'library-stc'],
    body: () => (
      <>
        <p class="h-lead">Your FTP is the highest power you can hold in a steady state, and your ride targets are set from it. When it may be out of date, a message appears on Today. Nothing changes until you choose.</p>
        <Table head={['Message', 'What it means', 'Your choices']} rows={[
          [<><b>{APP_SHORT_NAME} estimates your FTP is now</b>, with a figure</>, 'Your riding shows that you have become stronger.', <><b>Update</b> changes your FTP everywhere and offers to send again the rides already sent to your devices. <b>Keep</b> leaves it alone until the estimate rises further.</>],
          [<b>Time for a ramp test?</b>, 'It would be worth measuring your FTP again.', <><b>Ramp Test</b> opens the test. <b>Not now</b> puts the message away for a few weeks.</>],
        ]} />
        <Sec>After you have verified your FTP</Sec>
        <p>A Verified FTP is one that {APP_SHORT_NAME} has measured from a ramp test and an STC test together. Once you are using one, the messages start from that measurement.</p>
        <Table head={['What Antogo sees', 'What it offers']} rows={[
          ['Your hardest rides have become stronger since the test', 'You are offered a higher FTP, raised by the same percentage.'],
          ['One effort used more work above FTP than your test found', 'You are offered a higher STC, the amount of work you can do above FTP.'],
          ['About ten weeks have passed since the test', 'Antogo suggests that you take the STC test again.'],
        ]} />
      </>
    ),
  }),
  page('today', T_FIT, {
    id: 'today-ftp-how', title: 'How Antogo decides that your FTP has risen', summary: 'Antogo looks for agreement between your hard efforts, your planned sessions and your steady riding.', related: ['today-ftp', 'ftp-verified'],
    body: () => (
      <>
        <p class="h-lead">Before a test has verified your FTP, {APP_SHORT_NAME} suggests a higher figure only when several signs in your own riding agree.</p>
        <Table head={['What it looks at', 'What it learns']} rows={[
          ['Your hardest efforts of the last eight weeks, from two minutes to half an hour long', 'These efforts show the FTP that would explain what you did at all those lengths.'],
          ['Your planned hard sessions', 'These sessions show whether you are reaching the targets set from your present FTP.'],
          ['The power you hold at a steady heart rate', 'More power at the same heart rate is a sign that you are fitter.'],
        ]} />
        <Sec>Why it never lowers your FTP from your rides</Sec>
        <p>Easy weeks contain no efforts at your limit, so they say nothing about how high your FTP is. A lower figure comes only from a test that you ride.</p>
        <Sec>When it suggests a test</Sec>
        <Table head={['Your situation', 'When the suggestion appears']} rows={[
          ['You have tested before', 'Antogo suggests a test when your FTP has not changed for twelve weeks.'],
          ['You have never tested', 'Antogo suggests a test after six weeks.'],
          ['Your hard sessions and your steady riding both suggest that the setting is wrong', 'Antogo suggests a test sooner than that.'],
        ]} />
        <p>{APP_SHORT_NAME} does not use an FTP estimate made by any other platform, including the one Intervals.icu shows.</p>
      </>
    ),
  }),

  // ---- Plan ----------------------------------------------------------------------------------------------------------
  page('plan', P_SET, {
    id: 'plan-goal', title: 'Choose a goal', summary: 'A plan can prepare you for an event on a date, or for one of five other goals.', related: ['plan-priority', 'plan-week', 'plan-shape'],
    body: () => (
      <>
        <p class="h-lead">The goal decides what kind of work your plan leads up to. If you already have a plan, select <b>Build a new plan</b> on the Plan page to open the form.</p>
        <Shot name="plan-new" alt="Choosing a goal" />
        <Table head={['Goal', 'What it prepares you for', 'What you enter']} rows={[
          ['An event on a date', 'You will be ready for one particular ride. It can be a century (a ride of 100 miles), a gran fondo (a long mass-start ride), a climbing event, a time trial, a fast group ride or race, a multi-day tour, or something else.', 'Enter the date, the kind of event, the distance and, if you know it, the climbing. Then choose its priority: A, B or C.'],
          ['Raise FTP', 'You will be able to hold more power in a steady effort.', 'Enter the FTP you want to reach.'],
          ['Raise VO2max', 'Your body will be able to use more oxygen, which gives you more power for efforts of several minutes.', 'Enter the number of weeks.'],
          ['Ride longer comfortably', 'You will be able to ride for more hours without fading.', 'Enter the length of ride you want.'],
          ['Lose weight', 'You will do steady riding that supports losing weight.', 'A target weight is optional.'],
          ['General fitness', 'You will stay fit, with no end point to reach.', 'Enter the number of weeks.'],
        ]} />
        <p>Every goal except an event has a length of 4 to 24 weeks. For an event, {APP_SHORT_NAME} estimates how demanding the day will be and how much fitness you need for it, and plans toward that. Its priority decides how much the plan eases before it: see <a href="#/help/plan-priority">An event’s priority: A, B or C</a>.</p>
      </>
    ),
  }),
  page('plan', P_SET, {
    id: 'plan-week', title: 'Describe your week', summary: 'For each day you give your hours, where you can ride, and anything that is fixed.', related: ['plan-kinds', 'plan-placing'],
    body: () => (
      <>
        <p class="h-lead">Under <b>Your week</b>, tell the planner how much time you have on each day and where you can ride. It arranges the training inside those limits. A new plan starts with the days that you chose under <b>Days you can ride</b> in Settings, and you can change them here.</p>
        <Table head={['Setting', 'What it does']} rows={[
          ['Hours', 'The plan never uses more time than this on that day.'],
          ['Outdoors', 'The planner chooses rides that can be ridden on a road, and your calendar shows each one in its road version, which has wider ranges.'],
          ['Indoors', 'Your calendar shows the rides of that day in their trainer version.'],
          ['No bike', 'No ride is planned for that day. A strength session, a walk or mobility can still go there.'],
        ]} />
        <Sec>Days that are fixed</Sec>
        <p>Leave the commitment on <b>App decides</b> unless a day really is fixed, such as a day when you always lift with a friend. The planner can then place each session where it does the most good.</p>
        <Table head={['Commitment', 'What it does']} rows={[
          ['Always', 'Choose a ride, strength, a walk, a run, mobility or rest. The plan keeps it on that day every week and arranges everything else around it.'],
          ['Never', 'One kind of session stays off that day. For example, you can say that a run never goes on Tuesday, or strength never on Saturday.'],
        ]} />
        <p>A day cannot have both for the same kind of session. Choosing one of them clears the other.</p>
      </>
    ),
  }),
  page('plan', P_SET, {
    id: 'plan-no-ftp', title: 'When your FTP is not known yet', summary: 'You can make a plan at once, and a test in the first week finds the number.', related: ['library-ramp', 'library-20min', 'today-ftp', 'plan-how'],
    body: () => (
      <>
        <p class="h-lead">FTP is the highest power you can hold in a steady state, and it sets the watts of every ride. You do not have to know yours to start. {APP_SHORT_NAME} leaves the watts out until a test, or you, supply it.</p>
        <Table head={['In the first week', 'What to expect']} rows={[
          ['Your first riding day', 'The plan puts a Ramp Test on the first day with enough time for it, if you told Antogo that you ride with a power meter or a smart trainer. It is ridden on a smart trainer.'],
          ['Your other rides', 'If your threshold heart rate is known, the rides go by heart rate. If it is not, every other ride is easy and ridden by feel, and its page says how each zone should feel.'],
          ['After the test', 'If you use the FTP it found, every ride then shows its targets in watts.'],
        ]} />
        <Sec>Until your FTP is known</Sec>
        <p>A ride recorded with power still shows its power and its time. It has no {midSentence(metricNames().intensity)}, and no load worked out from power, because both compare the ride with your FTP. If your threshold heart rate is known, the load comes from heart rate instead. Otherwise the load is not known yet, and the ride gets one as soon as either number is known.</p>
        <Sec>If you cannot ride a ramp test</Sec>
        <p>With a power meter, you can ride <b>FTP Test, 20 minutes</b> from the Library, on a road or on any trainer. With only a heart-rate sensor you do not need an FTP. If your threshold heart rate is not known, your plan opens with a test that finds it, and your rides go by heart rate once you accept it. With no sensor, the plan has no test, and every ride goes by feel.</p>
        <Sec>If you already know your FTP</Sec>
        <p>The plan includes a test only if no recent hard ride shows that your FTP is still right. No plan ever schedules the STC test, which verifies your FTP. Choose a day for it when you are rested.</p>
      </>
    ),
  }),
  page('plan', P_SET, {
    id: 'plan-kinds', title: 'Choose what the plan may include', summary: 'You decide whether strength, walks, runs and mobility are planned, and how readily.', related: ['plan-equipment', 'plan-week'],
    body: () => (
      <>
        <p class="h-lead">Under <b>The app may schedule</b>, turn strength, walks, runs and mobility on or off for the whole plan. Rides are always on.</p>
        <Sec>How readily each kind is used</Sec>
        <p>Beside walks, runs and mobility you choose <b>Prefer</b>, <b>Fine</b> or <b>Only if needed</b>.</p>
        <Table head={['Choice', 'Walks and runs', 'Mobility']} rows={[
          ['Prefer', 'A walk or run takes a short day that an easy ride would otherwise fill.', 'Mobility gets more time, on rest days too.'],
          ['Fine', 'A walk or run takes a day when you cannot ride.', 'Mobility follows the long ride and strength sessions, up to about half an hour a week.'],
          ['Only if needed', 'Walks and runs appear only on days when you cannot use the bike.', 'Mobility appears only after the long ride and after strength.'],
        ]} />
        <Sec>What to expect from runs</Sec>
        <p>Runs in a plan are easy and are guided by heart rate. The plan does not choose the day before a hard ride or the day after the long ride for one, and adds at most two a week in the early weeks and one a week once the riding becomes hard. A day that you set to <b>Always</b> a run has one every week, whatever is around it. When two such days follow each other, the second run is the shorter one. It adds none in the last week before an A event, or in the {EASE_DAYS} days before a B event.</p>
      </>
    ),
  }),
  page('plan', P_SET, {
    id: 'plan-equipment', title: 'Equipment, recovery and time away', summary: 'These settings decide your strength sessions, how often you recover, and which dates are left empty.', related: ['plan-kinds', 'library-strength'],
    body: () => (
      <>
        <p class="h-lead">Three more settings complete the form: the equipment you have, how much recovery you want, and any dates when you will be away.</p>
        <Sec>Equipment</Sec>
        <p>Under <b>What you have</b>, tick the equipment you can use, such as dumbbells, a kettlebell, a bench, bands, a barbell, a pull-up bar or dip bars. If you have none, tick <b>Bodyweight only</b>. The plan uses the strength sessions in the Library that your equipment allows. With a barbell or a kettlebell ticked, it uses the sessions built around them.</p>
        <Sec>Recovery rhythm</Sec>
        <Table head={['Choice', 'What it does']} rows={[
          ['Masters (more recovery)', 'The plan starts with a recovery week in every third week, and raises your fitness more gently. It is meant for older riders and for anyone who needs longer to recover.'],
          ['Standard', 'Recovery weeks come less often, and fitness is raised faster.'],
        ]} />
        <p>Your own data then adjusts both. If your mornings show that you recover well, the plan can ask for more. If they show that you do not, it asks for less.</p>
        <Sec>Time away</Sec>
        <p>Select <b>Add time away</b> for a trip or a busy period that you already know about. You can add or change these dates later. <b>Change your plan</b> explains what happens to the weeks around them.</p>
      </>
    ),
  }),
  page('plan', P_HOW, {
    id: 'plan-how', title: 'How a plan is built', summary: 'The planner works from your own rides and recovery, and sets each week a total and a list.', related: ['plan-shape', 'plan-placing', 'plan-data'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} does not fit you to a ready-made plan. It reads your own rides and recovery, works out what your goal requires, and fits the sessions into the hours you give it.</p>
        <Steps>
          <Step title="It works out where you are">It looks at your fitness and how fast it is rising, your longest recent ride, how you recover after long rides, hard rides and strength sessions, and whether your FTP looks current.</Step>
          <Step title="It works out what the goal needs">Your starting point and your recovery set how quickly the training can safely grow toward the goal.</Step>
          <Step title="It gives each week a total">The total is that week’s {load()}, the measure of how much the training takes out of you.</Step>
          <Step title="It lists what the week should contain">The list is described below.</Step>
          <Step title="It fills the list from the Library">Each session goes on the day that suits it best.</Step>
        </Steps>
        <Sec>What is on a week’s list</Sec>
        <Table head={['Item', 'What the planner decides']} rows={[
          ['Easy riding', 'The planner sets the number of hours.'],
          ['Harder riding', 'The planner sets the minutes at each level of effort: tempo, sweet spot (just below FTP), threshold (at about FTP), VO2max and sprints.'],
          ['The long ride', 'The planner sets how long the ride is.'],
          ['Strength', 'The planner chooses the kind of session and its level.'],
          ['Everything else', 'The planner adds mobility, rest days, and walks or runs where you cannot ride.'],
        ]} />
      </>
    ),
  }),
  page('plan', P_HOW, {
    id: 'plan-shape', title: 'How your goal shapes the weeks', summary: 'Early weeks build a base, and later weeks turn to the work your goal rewards.', related: ['plan-goal', 'plan-how'],
    body: () => (
      <>
        <p class="h-lead">Early weeks contain more tempo and sweet spot riding, which is moderately hard and can be held for a long time. As the plan goes on, the work your goal rewards takes over.</p>
        <Table head={['Goal', 'What the plan leads up to']} rows={[
          ['A century', 'Long rides grow toward three-quarters of the time you will need on the day, with plenty of tempo and sweet spot.'],
          ['Raise FTP', 'Threshold and sweet spot rides lead, with VO2max work in the last third.'],
          ['A group ride or race', 'VO2max work and sprints come late in the plan.'],
          ['Lose weight', 'You get as many easy hours as the weekly total allows and strength twice a week. The plan does not end with easier weeks.'],
        ]} />
        <p>Whatever holds you back most, according to your data, gets a quarter more of its own kind of work.</p>
        <Sec>Recovery weeks and the taper</Sec>
        <p>Every third or fourth week is a recovery week, at about 60% of the usual total, so that your body can adapt to the training. Before an A event the plan ends with a taper: one or two easier weeks that let you arrive fresh. In the week of the event itself, the days before it have only short, easy rides and rest. B and C events have no taper: see <a href="#/help/plan-priority">An event’s priority: A, B or C</a>.</p>
        <Sec>The names of the weeks</Sec>
        <p>Weeks are labeled base, build, peak and taper. The labels describe how far along the plan is, from general riding to the most demanding work to the final easier days. They are not rules. An easy ride or a short run is right on any day that calls for it.</p>
      </>
    ),
  }),
  page('plan', P_HOW, {
    id: 'plan-priority', title: 'An event’s priority: A, B or C', summary: 'The priority you give an event decides how much the plan eases for it.', related: ['plan-goal', 'plan-shape', 'changing-edit'],
    body: () => (
      <>
        <p class="h-lead">Fresh legs take days or weeks of easier training. An event’s priority says how much training you are willing to give up for them.</p>
        <Table head={['Priority', 'What the plan does for the event', 'How the plan is judged']} rows={[
          ['A, your main goal', 'The plan builds toward it and tapers fully: one easier week, or two in a plan of ten weeks or more, and then only short, easy rides in the days before it.', 'The plan says whether your fitness is expected to reach what the event needs when the taper starts.'],
          ['B, it matters, but not most', `Training goes on as usual until the last ${EASE_DAYS} days. Those days have rides of an hour at most. The ${EASY_AFTER} days after the event have a recovery ride of up to ${EASY_AFTER_WORDS}, or rest. After a multi-day tour they are left to you.`, 'The plan says whether your fitness is expected to reach what the event needs when those days begin. You will be less fresh than for an A event.'],
          ['C, hard training', 'Nothing eases, before the event or after it. The event counts as one of its week’s hard days, and it takes the place of the week’s longest ride if it lasts an hour and a half or more.', 'The plan is not judged against the event.'],
        ]} />
        <p>Before a B or C event the recovery weeks stay where they would have been, so one can fall just before the event. After an A event, make the next day easy, or rest.</p>
        <Sec>Changing the priority</Sec>
        <p>Select <b>Edit plan</b> and choose another. <b>Preview changes</b> lists each session before anything moves. A plan made before 25 December 2026 has the full taper of an A event, whatever its priority says, until you edit it.</p>
        <Sec>Two events in one season</Sec>
        <p>A plan leads to one event. For two, make a second plan that starts after the first event.</p>
      </>
    ),
  }),
  page('plan', P_HOW, {
    id: 'plan-placing', title: 'How sessions are given their days', summary: 'Hard sessions go where they cost you least, with easier days around them.', related: ['plan-stc-limit', 'plan-week', 'changing-move'],
    body: () => (
      <>
        <p class="h-lead">Once a week’s list is ready, the planner chooses sessions from the Library and gives each one a day.</p>
        <Table head={['Session', 'Where it goes']} rows={[
          ['The long ride', 'The day with the most time gets the long ride.'],
          ['Hard rides', 'Hard rides go on the days that suit you best. There are never two in a row, and none on the day before the long ride when another day is possible.'],
          ['Strength', 'Strength goes where it does not interfere with the rides. Legs and upper body are trained on different days.'],
          ['Easy rides', 'Easy riding fills the remaining riding days.'],
          ['Walks and runs', 'Days without a bike get a walk or a run.'],
          ['Mobility', 'A mobility routine follows the long ride and strength sessions.'],
          ['Rest', 'A day with no ride, strength, walk or run is a rest day. How many you get depends on how many days you ride and what else you train.'],
        ]} />
        <Sec>Where the sessions come from</Sec>
        <p>Every session in a plan is in the Library: rides, strength, mobility, walks and runs. The planner can also use workouts you made and saved. It never invents a workout, so you can find anything on your calendar in the Library, add it again, or replace it by name.</p>
        <p>For each day the planner chooses a ride that gives the week the work it needs. Once your STC is measured, it also leaves out rides that ask for too much of it: see <a href="#/help/plan-stc-limit">Why your plan does not offer some rides</a>.</p>
        <p>The planner avoids repeating a session from the last three weeks when another one does the same job. For strength, it chooses the session and also sets its level, which decides the sets, repetitions and weights.</p>
      </>
    ),
  }),
  page('plan', P_HOW, {
    id: 'plan-stc-limit', title: 'Why your plan does not offer some rides', summary: 'Once your STC is measured, you are offered rides that you can finish.', thumb: 'plan', related: ['stc-demand', 'library-stc', 'calendar-change'],
    body: () => (
      <>
        <p class="h-lead">Once you have taken the STC test, {APP_SHORT_NAME} does not offer you a ride that would use more than {STC_MOST} of your STC. Your STC, or Supra-Threshold Capacity, is the amount of work you can do above your FTP before you have to ease off.</p>
        <p>Two riders with the same FTP can have very different amounts of STC, so a ride that is hard for one can be impossible for the other. With this limit your hard days are still hard, and you can finish the last effort as well as the first. {APP_SHORT_NAME} chooses another ride of the same kind for that day. If every ride that suits the day is above the limit, it chooses the one that uses the least.</p>
        <Table head={['Where a ride is offered', 'What the limit does']} rows={[
          ['A new plan', 'Rides above the limit are not chosen.'],
          ['A plan you edit', 'The plan is built again with the limit. The preview lists each ride that would change, and you decide on each one.'],
          ['The daily check, and the coach', 'Both follow the same limit when they recommend a ride.'],
          ['Replacing a session', 'Library rides above the limit are left out until you search, or look at your favorites or recent rides.'],
          ['The Library', 'Every ride is there, and you can place any of them yourself.'],
        ]} />
        <Sec>What the limit never does</Sec>
        <p>A ride that is already on your calendar is never taken off because of the limit, and neither is one you place yourself. The rides themselves are the same for every rider. If you have not taken the STC test, the limit does not apply, because {APP_SHORT_NAME} does not guess your STC.</p>
        <Sec>Ride near the middle of the range</Sec>
        <p>The share is worked out at the middle of each range: the road’s ranges on an outdoor day, and otherwise the trainer’s. At threshold this matters: the middle is usually just below your FTP and uses no STC, while the top can be above it and uses STC throughout. Ride threshold efforts near the middle.</p>
      </>
    ),
  }),
  page('plan', P_USE, {
    id: 'plan-data', title: 'Read “What your data say”', summary: 'This list shows what your rides and recovery say about you, and how certain each finding is.', related: ['plan-how', 'changing-check'],
    body: () => (
      <>
        <p class="h-lead">The Plan page lists what your rides and recovery show <b>As of today</b>. It is worked out again each time you open the page, and the daily check of your plan uses the same findings.</p>
        <Table head={['Dot', 'How certain the finding is']} rows={[
          ['Green', 'Your data supports the finding well.'],
          ['Amber', 'There is only a little evidence for the finding.'],
          ['Gray', 'Antogo is assuming this, because you have no data for it yet.'],
        ]} />
        <p>The line about hours gives your riding hours, which are what the plan works from. When you do other training as well, the total for every recorded activity is in brackets beside it. Below the list, <b>What to work on first</b> names the ability that is holding you back most.</p>
        <Sec>What the plan was built on</Sec>
        <p>A plan keeps the findings it was built from, and the two things it set out to work on. It keeps a new set whenever you edit the plan and rebuild it. The daily check leaves them alone. They travel with the plan to your other devices and into your backups. The full list is folded away under today’s findings.</p>
        <p>When a finding has clearly moved since then, by a tenth or more or to a different dot, the earlier figure is shown in fainter text beneath it. If something else is holding you back most now, the page says so and suggests that you select <b>Check the plan</b>. Nothing in the plan changes by itself.</p>
        <Note>Older plans did not keep their findings. {APP_SHORT_NAME} works them out once from your history at the time, marks them as worked out afterward, and leaves out what cannot be known.</Note>
      </>
    ),
  }),
  page('plan', P_USE, {
    id: 'plan-result', title: 'Read the finished plan', summary: 'You see whether the goal is within reach, and every week, before anything is placed.', related: ['plan-goal', 'plan-plans', 'today-fitness'],
    body: () => (
      <>
        <p class="h-lead">Select <b>Build the plan</b> to see the result. Nothing is on your calendar yet, so you can change your answers and build it again.</p>
        <Shot name="plan" alt="The finished plan" />
        <Table head={['Part of the result', 'What it tells you']} rows={[
          ['The verdict', 'The first line says whether the plan is on track, close to the goal or short of it, with advice. If your goal has no fitness figure to reach, the line says that instead. A C event is ridden as training, so its plan is not judged against it.'],
          ['Fitness projection', 'A chart shows how your fitness should rise if you do every session. A dashed line marks the fitness your goal needs.'],
          [`Weekly ${load()}`, `Each week’s planned ${load()} is a bar, colored by its stage: base, build, peak or taper. The lower bars are recovery weeks. Today and your event are marked. Hold the pointer over a week, or tap it, to see its name and figure.`],
          ['Why it looks like this', 'The planner’s decisions are given in plain sentences.'],
          ['Weeks', 'Every week is summed up in a sentence, such as “3½ hours easy, a 3-hour long ride with tempo, two hard days, one strength session, mobility, one rest day”. Open a week to see its sessions and the reason for each one.'],
        ]} />
        <p>When you are satisfied, select <b>Put it on the calendar</b>. Sessions you added yourself stay where they are.</p>
      </>
    ),
  }),
  page('plan', P_USE, {
    id: 'plan-plans', title: 'Open, follow and print your plans', summary: 'Every plan you have placed is kept, with its dates, its weeks and its own page.', related: ['changing-edit', 'plan-result'],
    body: () => (
      <>
        <p class="h-lead"><b>Your plans</b>, at the top of the Plan page, lists every plan you have placed, with its dates and the shape of its weeks. Plans follow one another and never overlap.</p>
        <Sec>A plan’s own page</Sec>
        <p>Select a plan’s name here, or on Today, to open its page.</p>
        <Table head={['Part of the page', 'What it shows']} rows={[
          [`Weekly ${load()}`, 'The bars show each week as it now stands on your calendar, including any sessions you have moved or replaced.'],
          ['Fitness', 'Your fitness today is compared with what the plan expected by now, and the chart shows where the plan leads.'],
          ['Week by week', 'Every week’s sessions are listed, with the reason for each one.'],
        ]} />
        <Sec>Printing a plan</Sec>
        <Steps>
          <Step title="Select Print">The button is beside the plan in the list and on the plan’s own page.</Step>
          <Step title="Choose the layout">You can print the plan as a calendar or as a list.</Step>
          <Step title="Print it, or save it">Your device’s print window can also save the sheet as a PDF file.</Step>
        </Steps>
        <p>The sheet is US Letter size, printed sideways. A ✓ marks a session that is done, and a ✗ marks one that was missed.</p>
      </>
    ),
  }),

  // ---- Change your plan ----------------------------------------------------------------------------------------------
  page('changing', C_SUGGEST, {
    id: 'changing-recommended', title: 'Accept or reject recommended changes', summary: 'Antogo suggests changes to your plan with reasons, and you decide on each one.', related: ['changing-check', 'coach-day'],
    body: () => (
      <>
        <p class="h-lead">When your recovery or your recent training calls for something different, Today and the plan’s page show how many changes are recommended. Select <b>Review</b> to read them. Nothing on your calendar changes until you accept it.</p>
        <Table head={['Button', 'What it does']} rows={[
          ['Accept', 'That one change is made on your calendar.'],
          ['Reject', 'The change is dismissed, and the same one is not offered again.'],
          ['See the ride', 'You can look at a recommended ride’s shape, length and purpose before you decide.'],
          ['Accept all, Reject all', 'Either button answers the whole list at once.'],
        ]} />
        <Sec>Who recommends them</Sec>
        <p>If you have a coach and it judges your plan, these are the coach’s recommendations, each with its reason. Without the coach, they come from {APP_SHORT_NAME}’s own daily check, which also gives its reasons.</p>
        <Sec>Sessions you placed or changed yourself</Sec>
        <p>{APP_SHORT_NAME} respects your own decisions. When it reworks the plan, it leaves out any session you moved, replaced or added. If this morning’s readings suggest that such a session should change, it can still be mentioned. It is then marked as one you changed or added, and <b>Accept all</b> leaves it as it is. Only your own <b>Accept</b> on that line changes it.</p>
      </>
    ),
  }),
  page('changing', C_SUGGEST, {
    id: 'changing-check', title: 'Check the plan yourself', summary: 'The plan is checked every day, and you can also run the same check at any time.', related: ['changing-recommended', 'plan-data'],
    body: () => (
      <>
        <p class="h-lead">Every day {APP_SHORT_NAME} compares your plan with what you have done and how you are recovering. To run the same check at once, open Plan and select <b>Check the plan</b> beside the plan you are following.</p>
        <Steps>
          <Step title="Select Check the plan">The check works from where you are today: your fitness, your recent sessions and your recovery.</Step>
          <Step title="Read what it found">It says how many of last week’s planned sessions you did, and lists the changes it recommends. If the plan still suits you, it says that no changes are recommended.</Step>
          <Step title="Accept or reject each change">The buttons are the same as on Today.</Step>
        </Steps>
        <Sec>When it is worth running</Sec>
        <Table head={['Situation', 'Why the check helps']} rows={[
          ['You are back after a long break', 'When your fitness has fallen far below what the plan expected, the check offers to build the weeks ahead again from your present fitness. Nothing changes until you accept it.'],
          ['You have missed several sessions', 'The check says so, and adapts the days ahead if your fitness has moved away from the plan.'],
          ['The Plan page says that something else now holds you back most', 'The work ahead may need a different emphasis.'],
          ['You have done much more or much less than planned', 'The next weeks can take that into account.'],
        ]} />
        <p>The daily check works on the plan that covers today. A plan that starts later is checked once it begins.</p>
        <p>The check never removes a ride because of its STC demand, the share of your capacity above FTP that it would use. A new ride it recommends follows <a href="#/help/plan-stc-limit">the same limit as your plan</a>.</p>
      </>
    ),
  }),
  page('changing', C_OWN, {
    id: 'changing-edit', title: 'Edit a plan', summary: 'You can change the goal, dates, week and equipment, and see the effect before saving.', related: ['changing-away', 'plan-week'],
    body: () => (
      <>
        <p class="h-lead">Open the plan and select <b>Edit plan</b>. Only sessions still to come can change. Sessions you have done always stay.</p>
        <Table head={['What you can change', 'What to know']} rows={[
          ['Your week', 'You can change your hours, where you ride, fixed days, equipment and how much recovery you want.'],
          ['Goal and dates', 'You can change the end date or event date and the goal’s own details, such as the target power, the target weight, or the distance of the event. If the plan has not begun, you can also change its start date.'],
          ['Change goal', 'You can choose again among the six kinds of goal. The sessions still to come are then rebuilt toward the one you choose.'],
          ['Time away', 'You can add or remove dates when you cannot train.'],
        ]} />
        <Sec>See the changes before you save</Sec>
        <Steps>
          <Step title="Select Preview changes">Every session that would change is listed with a tick box.</Step>
          <Step title="Remove the tick from any you want left alone">Those changes are declined and are not suggested again. Changes to sessions you added or changed yourself start without a tick, so they are never replaced unless you ask.</Step>
          <Step title="Save">The changes with a tick are made on your calendar.</Step>
        </Steps>
        <p>If a session that changes was already sent, it comes off your devices, and off Intervals.icu where it was sent. Send the week again from the Calendar afterward.</p>
      </>
    ),
  }),
  page('changing', C_OWN, {
    id: 'changing-move', title: 'What happens when you change one session', summary: 'The plan keeps a session you moved, replaced or added as you left it.', related: ['calendar-change', 'changing-edit'],
    body: () => (
      <>
        <p class="h-lead">You can move, replace or add a session on any day without editing the plan. {APP_SHORT_NAME} keeps your version, and never recommends going back to the old one.</p>
        <Table head={['What you did', 'What happens next']} rows={[
          ['You moved or replaced a session that had been sent', 'The old one comes off Intervals.icu and your devices. Send the new one when you are ready.'],
          ['You moved a missed session to today or later', 'The session goes back to the sessions still to do.'],
          ['You moved, replaced or added a session within a plan', 'The plan keeps your change and plans around it.'],
        ]} />
        <Sec>If you want the plan to decide again</Sec>
        <Steps>
          <Step title="Open the plan and select Edit plan">You do not have to change any of the settings.</Step>
          <Step title="Select Preview changes">Days that you changed yourself are listed without a tick, and are marked as changed or added by you.</Step>
          <Step title="Tick the days you want to give back">Save, and the rebuilt plan fills those days.</Step>
        </Steps>
        <Note kind="tip">The Calendar pages of Help show how to move, replace and remove a session.</Note>
      </>
    ),
  }),
  page('changing', C_OWN, {
    id: 'changing-away', title: 'Plan for time away', summary: 'Dates you mark as away stay empty, and the weeks around them stay reasonable.', related: ['changing-edit', 'plan-equipment'],
    body: () => (
      <>
        <p class="h-lead">When you know that you will be traveling or too busy to train, tell the plan. Nothing is planned on those days.</p>
        <Steps>
          <Step title="Open the time away settings">They are on the form when you build a plan, and later under <b>Edit plan</b>.</Step>
          <Step title="Select Add time away">Enter the first and last day. You can add a note, such as “Work trip”.</Step>
          <Step title="Save the plan">Select <b>Preview changes</b> first if you want to see which sessions would change.</Step>
        </Steps>
        <Sec>What happens to the week</Sec>
        <p>A week in which you are mostly away is kept light. The planner does not press the missed training into the days that are left, because that would make them too hard. The plan’s page lists your dates away, and marks the weeks they fall in.</p>
        <Sec>If you remove dates by mistake</Sec>
        <p>After you select <b>Remove</b>, a message offers <b>Undo</b> for a few seconds. If the message has gone, add the dates again.</p>
      </>
    ),
  }),
  page('changing', C_OWN, {
    id: 'changing-cancel', title: 'Rename or cancel a plan', summary: 'Canceling removes only the sessions still to come that the plan created.', related: ['plan-plans', 'changing-edit'],
    body: () => (
      <>
        <p class="h-lead">Both buttons are beside each plan on the Plan page, and on the plan’s own page.</p>
        <Sec>Rename a plan</Sec>
        <p>Select <b>Rename</b> and type the new name. Nothing else about the plan changes.</p>
        <Sec>Cancel a plan</Sec>
        <p>Select <b>Cancel plan</b>. {APP_SHORT_NAME} first tells you how many sessions will be removed, and asks you to confirm. The message that follows has <b>Undo</b> for a few seconds, which brings the plan and its sessions back.</p>
        <Table head={['Session', 'What happens to it']} rows={[
          ['Planned by the plan, and not yet done', 'The session is removed from the calendar, and from Intervals.icu and your devices if it was sent.'],
          ['Already done', 'The session stays on the calendar and in your history.'],
          ['Added by you', 'The session stays where it is.'],
        ]} />
        <p>You do not have to cancel a plan when your circumstances change. If the goal, the dates or your hours are different, edit the plan. That keeps your history with it and rebuilds only the sessions still to come. Cancel a plan when you no longer want to follow it at all, or when you want to put a different plan on the same dates.</p>
      </>
    ),
  }),

  // ---- The Calendar --------------------------------------------------------------------------------------------------
  page('calendar', D_READ, {
    id: 'calendar-views', title: 'The month and the list', summary: 'The month gives you the overview, and the list gives every session in detail.', related: ['calendar-marks', 'calendar-pictures'],
    body: () => (
      <>
        <p class="h-lead">The Calendar opens as a month. The <b>List</b> and <b>Month</b> switch at the top changes the view for that visit.</p>
        <Shot name="calendar" alt="The Calendar" />
        <Table head={['View', 'What it shows']} rows={[
          ['Month', 'Each planned ride is shown by its shape, and every other session has a colored edge. The recovery weeks of your plan are lightly shaded.'],
          ['List', 'Two weeks are shown, with a row for every session. The arrows move one week at a time, and This week brings you back.'],
        ]} />
        <Sec>The total for each week</Sec>
        <p>In the month on a computer, each row ends with the week’s {load()}: how much is done, how much was planned, and a bar that fills as the week goes on.</p>
        <Sec>Opening the Calendar at one day</Sec>
        <p>When you select a day in the week strip on Today, or <b>Open the calendar</b> after you add a session, the Calendar opens as the list. It scrolls to that day and outlines it for a moment.</p>
      </>
    ),
  }),
  page('calendar', D_READ, {
    id: 'calendar-marks', title: 'What the marks on a session mean', summary: 'Each row shows whether a session is done, still to do, sent or missed.', related: ['calendar-views', 'activities'],
    body: () => (
      <>
        <p class="h-lead">Every row in the list has a mark at its left and a word at its right that say where the session stands.</p>
        <Table head={['Word', 'Mark', 'What it means']} rows={[
          ['Done', 'A green tick', 'You have done the session. The line under its name now shows what was recorded, instead of what was planned.'],
          ['To do', 'An empty ring', 'The session is planned and has not been sent to a device.'],
          ['Sent', 'A ring with an arrow', 'The session has been sent. A ride also says how, for example “Sent, by power”.'],
          ['Missed', 'A gray ring with a dash', 'The day has passed without the session. Move it to today or later if you still want to do it.'],
        ]} />
        <Sec>Notes under a session’s name</Sec>
        <Table head={['Note', 'What it means']} rows={[
          ['Unscheduled', 'You recorded this activity without a session planned for it. The green tick means that it is done.'],
          ['Moved by you from a date', 'You moved the session here from that date.'],
        ]} />
      </>
    ),
  }),
  page('calendar', D_READ, {
    id: 'calendar-pictures', title: 'The pictures on the Calendar', summary: 'A picture shows a ride’s planned shape, and later its route or what you rode.', related: ['calendar-marks', 'library-pictures'],
    body: () => (
      <>
        <p class="h-lead">Each session has a small picture, which changes once the session is done.</p>
        <Table head={['Session', 'Its picture']} rows={[
          ['A planned ride', 'The picture is the shape of the workout, step by step.'],
          ['A finished ride, walk or run recorded with GPS', 'The picture is the route on a small map.'],
          ['A finished ride without GPS, such as one on the trainer', 'The picture is the shape of what you rode, colored by zone.'],
          ['Strength, mobility, and walks or runs without GPS', 'The picture is the icon for the kind of session. The pictures of the exercises are on the session’s own page and on Today.'],
        ]} />
        <Sec>If a picture is not there yet</Sec>
        <p>Pictures are collected once and then kept on your device, so older months fill in the first time you open them. The small maps are drawn a few at a time, starting with those on your screen. Until a map is ready, you see the line of the route without the map behind it.</p>
        <p>For more about where the maps come from, see <a href="#/help/map-data">Map data</a>.</p>
      </>
    ),
  }),
  page('calendar', D_CHANGE, {
    id: 'calendar-change', title: 'Add, move, replace or remove a session', summary: 'You can change any session that is not done, and add one to any day from today on.', related: ['changing-move', 'library-find', 'plan-stc-limit'],
    body: () => (
      <>
        <p class="h-lead">Select <b>+ Add</b> on a day to put a session on it, or the <b>⋯</b> button on a session to change it.</p>
        <Sec>Add a session</Sec>
        <p>You can add a ride, strength session, mobility routine, walk or run from the Library, on any day from today on. On a computer, the button appears when you point at the day. If the same workout is already waiting on that day, {APP_SHORT_NAME} tells you and does not add it twice. You can add a workout again once it is done. In the month, <b>+</b> is on days with nothing on them.</p>
        <Sec>Change a session</Sec>
        <p>The <b>⋯</b> button is in the list, in the month and on Today, on every session not yet done. A session’s own page has the same choices.</p>
        <Table head={['Choice', 'What it does']} rows={[
          ['Move to another day', 'Select Tomorrow or one of the next few days, or enter any later date.'],
          ['Replace with another session', 'Choose any kind of session. The list has the Library’s search and filters, so you can look for a shorter ride by its length. Once your STC is measured, rides that would use too much of it are not in the list until you search for one. On a day you ride outdoors, neither are rides for the trainer only.'],
          ['Remove from the calendar', 'The session is taken off after you confirm.'],
        ]} />
        <Sec>Drag a session with a mouse</Sec>
        <p>In the month or the list, drag the session to another day. The day is outlined in green when it can take the session. Days that have passed cannot. Press Esc to stop without moving it. On a phone, use <b>⋯</b>. On a planned ride’s own page, <b>Ride today</b> and <b>Tomorrow</b> move it too. After you move, replace or remove a session, a message offers <b>Undo</b> for a few seconds.</p>
      </>
    ),
  }),
  page('calendar', D_SEND, {
    id: 'calendar-send', title: 'Send the whole week to your devices', summary: 'One button sends every session of the week that you have not sent yet.', related: ['sending-version', 'calendar-send-kinds', 'sending'],
    body: () => (
      <>
        <p class="h-lead">In the list, <b>Send this week to my devices</b> sends each session that is still to be sent. The sessions go to your Intervals.icu calendar, which passes them to the bike computers and watches connected there. A line under the button names them.</p>
        <p>Rides go with the targets you chose in Settings, power or heart rate. Each goes in the version you last chose for that kind of day. Until you choose, your plan decides: the road version for an outdoor day, or the trainer version for an indoor one.</p>
        <Sec>Choosing how rides are sent</Sec>
        <p>The arrow beside the button appears when a ride in the week can be sent in more than one way.</p>
        <Table head={['The week has', 'What the arrow offers']} rows={[
          ['One ride with a choice', 'You see that ride’s own choices.'],
          ['Several rides with a choice', 'You can choose All by heart rate, All by power, or Choose for each ride.'],
          ['No ride with a choice', 'There is no arrow, and everything goes in the one way it can.'],
        ]} />
        <p><b>Choose for each ride</b> lists the rides. For each one you can choose its targets, and <b>Road</b> or <b>Trainer</b>. Every other session goes as it is.</p>
        <p>Once a ride is sent, its row says how, such as “Sent, by power, road”.</p>
        <p>If you use {BIKE_COMPUTER_NAME}, our bike computer app for iPhone, today’s session appears there through your Antogo folder.</p>
      </>
    ),
  }),
  page('calendar', D_SEND, {
    id: 'calendar-send-kinds', title: 'What each kind of session looks like on your device', summary: 'Rides, runs, walks, strength and mobility each arrive in their own form.', related: ['calendar-send', 'sending'],
    body: () => (
      <>
        <p class="h-lead">Every kind of session can be sent. What you see on the bike computer or watch depends on the kind.</p>
        <Table head={['Session', 'What arrives']} rows={[
          ['Ride', 'A cycling workout arrives, with a range of power or heart rate for each step.'],
          ['Run', 'A running workout arrives, with a heart-rate range for each step.'],
          ['Walk', 'A walking workout arrives, with a heart-rate target.'],
          ['Strength', 'Each step names the exercise, its repetitions and its weight. Press the lap button at the end of each set. Rests count down by themselves.'],
          ['Mobility', 'Each stretch is a timed step, with one step for each side. Between stretches, the device waits until you are in position and press lap, so every stretch gets its full time.'],
        ]} />
        <Sec>Strength and mobility on a watch</Sec>
        <p>For now, these two are sent as rides, because some watches show the text of each step only in a cycling activity. Start them from a copy of your watch’s indoor cycling profile, which you can name “{APP_NAME}”. {APP_SHORT_NAME} recognizes the recording and files it as the session it was. Watches do not accept exercises from other apps, so they cannot count repetitions or show moving pictures. The session’s page shows exactly what your watch will show.</p>
        <Sec>Sending a session again</Sec>
        <p><b>Send again</b> is on a sent session’s page and on Today. The new version replaces the old one on your devices the next time Intervals.icu passes your sessions on.</p>
      </>
    ),
  }),
  page('calendar', D_SEND, {
    id: 'calendar-breathing', title: 'Send a ride by breathing', summary: 'A bike computer cannot hold a breathing target, so the ride goes as the matching power.', related: ['riding-breathing', 'calendar-breathing-live', 'calendar-send'],
    body: () => (
      <>
        <p class="h-lead">If you have breathing zones, <b>Breathing</b> is one of the choices when you send a ride that works by breathing. A bike computer cannot hold a breathing target, so {APP_SHORT_NAME} sends the power that matches it.</p>
        <p>The watts for each step are those that kept your breathing in that step’s zone when you rode by breathing on the trainer. Steps under two minutes keep their planned watts, because breathing is too slow to follow them.</p>
        <Table head={['What you see', 'What it means']} rows={[
          ['The Breathing choice is gray', 'Ride by breathing on the trainer a few times first, so that Antogo learns the watts for each of your breathing zones.'],
          ['By breathing (as power)', 'The session’s page shows this after the ride is sent.'],
          ['Sent, by breathing', 'The Calendar shows this in the ride’s row.'],
          ['All by breathing', 'You can choose this for the week when at least one ride can go that way. The other rides go by your usual targets.'],
        ]} />
        <Sec>Why only trainer rides teach it the watts</Sec>
        <p>On the road, hills, stops and wind change your power and your breathing from moment to moment, so the two cannot be matched reliably. Riding outdoors therefore never changes the watts {APP_SHORT_NAME} has learned.</p>
      </>
    ),
  }),
  page('calendar', D_SEND, {
    id: 'calendar-breathing-live', title: 'Your breathing on a bike computer', summary: 'Sent steps carry a breathing range, and a recording can bring your breathing back.', related: ['calendar-breathing', 'library-breath-first'],
    body: () => (
      <>
        <p class="h-lead">If you have breathing zones, each step you send carries its breathing range in the step’s text, whichever targets you chose. For example, a step may say “breathing 31 to 37 liters a minute”, which is the amount of air to breathe.</p>
        <Sec>Seeing your breathing while you ride</Sec>
        <Steps>
          <Step title="Add your sensor’s data field">Use the one made by the company that makes your breathing sensor. On a Garmin device, it comes from the Connect IQ store.</Step>
          <Step title="Put it on a data screen">Your breathing then appears beside the step’s range as you ride.</Step>
        </Steps>
        <Sec>What the recording adds</Sec>
        <p>A ride recorded with that data field brings your breathing back to {APP_SHORT_NAME}. Any part where the sensor stopped updating is left out.</p>
        <Table head={['The breathing counts toward', 'What that gives you']} rows={[
          ['Your normal breathing', 'Antogo learns how much air you usually move at each effort.'],
          ['Your first breathing threshold', 'Easy and steady rides help to find it.'],
          ['Time in breathing zones', 'The ride’s page shows how long you spent in each zone.'],
        ]} />
        <p>A ride that you sent or rode by breathing is judged on its page by your breathing, when the recording contains it.</p>
      </>
    ),
  }),

  // ---- The Library ---------------------------------------------------------------------------------------------------
  page('library', L_FIND, {
    id: 'library-rides', title: 'Read a ride’s card', summary: 'A card shows what a ride is for, its shape, its length and how hard it is.', related: ['library-find', 'library-targets'],
    body: () => (
      <>
        <p class="h-lead">The Library holds rides of every kind, from easy recovery rides to sprints and race-style rides, and from twenty-five minutes to six hours. Each card tells you what you need to choose one.</p>
        <Shot name="library" alt="The Library" />
        <Table head={['On the card', 'What it tells you']} rows={[
          ['Purpose', 'The label names the ability the ride trains, such as endurance or threshold. Each purpose has a color of its own.'],
          ['Shape', 'Each block is one step. A taller block asks for more power, and its color is its zone.'],
          ['Name and description', 'The description says what the ride contains, such as “Sweet spot 3 × 12”, which is three efforts of twelve minutes.'],
          ['Time, load and intensity', `The load is the ride’s ${load()}, and the intensity is its ${midSentence(metricNames().intensity)}.`],
        ]} />
        <Sec>On a computer and on a phone</Sec>
        <p>On a computer, <b>Schedule</b> puts the ride on today, tomorrow or a date you choose, and <b>Ride now</b> starts it on the trainer. On a phone, rides are in compact rows. Open one to find the same choices.</p>
        <Sec>Where the names come from</Sec>
        <p>Every ride is named after a real place, such as a town, a river, a mountain or a landmark. Most are in Virginia, and a few, such as Harpers Ferry and Georgetown, are places nearby that riders from Virginia ride to. A name is easier to remember and talk about than a list of efforts. You do not need to know the place, and the name is not a clue to how hard the ride is. The description beside it says what the ride contains, and it goes to your devices with the name. Tests have plain names.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-find', title: 'Search, filter and sort', summary: 'You can narrow the list by purpose, length and more, and choose its order.', related: ['library-saved', 'library-rides'],
    body: () => (
      <>
        <p class="h-lead">Start with <b>What do you want to work on?</b> at the top of the rides. Select a purpose to see only those rides, and select it again to see them all. The other filters can be combined with it.</p>
        <Table head={['Filter', 'What you see']} rows={[
          ['Search by name', 'You see the workouts whose name contains what you type.'],
          ['Length', 'You see the workouts within a range of time.'],
          ['Trains', 'You see rides that do enough work of a certain kind to count toward it. Choose two kinds to see rides that train both.'],
          ['Rides well outdoors', 'You see rides you can follow on an open road. Drills, and rides whose efforts change too quickly, are left out.'],
          ['Works by heart rate', 'You see rides that have a heart-rate version. Short, hard efforts are by power only, because heart rate takes too long to respond.'],
        ]} />
        <Sec>Sorting</Sec>
        <p>The line above the list says how many workouts match. Select the words after <b>Sort</b> to order them by name, length, {load()}, {midSentence(metricNames().intensity)} or when you last did them. Strength can also be sorted by the number of exercises. <b>Suggested</b> groups them by purpose. The arrow reverses the order. Each row or card highlights the figure it is sorted by. Rides open sorted by name, and the other tabs open on <b>Suggested</b>.</p>
        <p>The Library remembers your filters when you return to it. On a phone, the filters are behind the <b>Filters</b> button, which shows how many are in use.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-saved', title: 'Favorites, recent sessions and your own workouts', summary: 'Three lists help you return to workouts you like, have done or have made.', related: ['library-find', 'library-new'],
    body: () => (
      <>
        <p class="h-lead">Select the star on a workout to keep it in your favorites, and select it again to remove it. The <b>Show</b> menu, which says <b>All workouts</b> until you change it, then lets you see only the workouts you want.</p>
        <Table head={['Choice', 'What it lists']} rows={[
          ['All workouts', 'The whole Library is listed, with your own workouts among the rest.'],
          ['Favorites', 'Every workout you gave a star is listed. A star on a session in your calendar counts for the Library workout it came from.'],
          ['Recently done', 'What you completed in the last 90 days is listed, with the most recent first.'],
          ['My workouts', 'Only the workouts you made are listed. This choice appears once you have made one.'],
        ]} />
        <p>Each workout you made is marked <b>Yours</b>. On a computer there is also a <b>My workouts</b> button beside the menu, which shows how many you have. On a phone, it is behind <b>Filters</b>.</p>
        <Sec>The same list when you replace a session</Sec>
        <p>When you replace a session on your calendar, the list you choose from has the same purposes, filters and favorites. If you want something shorter on a busy day, choose a length there. You do not need to visit the Library first.</p>
        <p>Once your STC is measured, this list leaves out Library rides that would use too much of it. They appear when you search for them, or when you look at your favorites or recent rides. Your own workouts are always listed.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-targets', title: 'The targets on a ride’s page', summary: 'A ride’s page shows every target side by side, worked out from your own numbers.', related: ['library-ranges', 'outdoors-versions', 'calendar-send'],
    body: () => (
      <>
        <p class="h-lead">Open any ride to see what each step asks of you. Every target is a range, worked out from your own FTP, threshold heart rate and zones, so it follows you when those change.</p>
        <Shot name="workout" alt="A ride’s page" />
        <Table head={['Target', 'When you see it']} rows={[
          ['Power, in watts and as a percentage of your FTP', 'Watts appear once Antogo knows your FTP. Until then you see the percentages alone.'],
          ['Heart rate, in beats per minute', 'Beats per minute appear when the ride has steps that heart rate can follow, once Antogo knows your threshold heart rate.'],
          ['Breathing, in liters a minute and as a percentage of your second breathing threshold', 'Breathing targets appear when you have breathing zones and the ride works by heart rate.'],
        ]} />
        <p>Easy steps have only an upper limit, such as “{wattsAt(EASY_MIDDLE, 'trainer')}”. Move the pointer across the ride’s diagram to read each step. On a phone or iPad, press the diagram and slide your finger.</p>
        <p><b>Trainer</b> and <b>Road</b>, above the steps, show the ride’s two versions. Looking at one does not change the ride on your calendar.</p>
        <Sec>Choosing which target to follow</Sec>
        <p>You choose between power, heart rate and breathing when you use the ride.</p>
        <Table head={['Where you ride', 'Where you choose']} rows={[
          ['On the trainer, in Antogo', 'Choose at the top of the workout in the ride player.'],
          ['On a bike computer or watch', 'Choose when you send the ride.'],
        ]} />
        <p>Settings holds your usual choice, so most of the time you do not have to choose at all.</p>
        <p>While you ride in the player, every Library ride also shows short coaching lines that tell you what each part is for.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-ranges', title: 'Why every target is a range', summary: 'You ride inside a range of power, and your average over the step is what counts.', thumb: 'workout', related: ['library-easy', 'outdoors-versions', 'riding-screen'],
    body: () => (
      <>
        <p class="h-lead">Every step of a ride gives you a range of power to stay in, such as {wattsAt(SWEET_MIDDLE, 'trainer')}. Nobody holds one exact number of watts, and your body does not need you to. The whole range trains the ability the step is meant for.</p>
        <p>A finished step is on target when your average power over it is inside the range. Short moments above or below do not matter. When a trainer holds the power for you, it holds the middle.</p>
        <Sec>How wide each range is</Sec>
        <p>Ranges are wider for a road, where hills and wind move your power about. A point is one percent of your FTP, so a range from 88% to 94% is 6 points wide.</p>
        <Table head={['The effort', 'On the trainer', 'On the road']} rows={[
          ['Easy riding', `Up to ${EASY_TOP_PCT} of FTP`, `Up to ${EASY_TOP_PCT} of FTP`],
          ...RANGE_KINDS.map(({ name, kind, seconds }) => [name, `${points(kind, seconds, 'trainer')} points`, `${points(kind, seconds, 'outdoor')} points`]),
          [`Sprints of ${SPRINT_SECONDS} seconds or less`, 'All out', 'All out'],
        ]} />
        <p>At a lower FTP, a range is widened to at least {LEAST_TRAINER} watts on the trainer or {LEAST_ROAD} watts on the road, and its percentage follows. A warm-up has a wider range, so that you can begin gently.</p>
        <p>With an FTP of {EXAMPLE_FTP} watts, an effort just below FTP asks for {wattsAt(SWEET_MIDDLE, 'trainer')} on the trainer and {wattsAt(SWEET_MIDDLE, 'outdoor')} on the road.</p>
        <Sec>Where you see one number, or none</Sec>
        <p>The Ramp Test, the STC test and Breathing Steps give one number of watts for each step, because the result depends on holding exactly that power. A sprint of {SPRINT_SECONDS} seconds or less has no number. You ride it as hard as you can. Any longer effort has a range.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-easy', title: `Easy means up to ${EASY_TOP_PCT}`, summary: 'Easy steps have an upper limit and no lower one, so you cannot ride them too gently.', thumb: 'riding', related: ['library-ranges', 'riding-modes', 'outdoors-kinds'],
    body: () => (
      <>
        <p class="h-lead">Recoveries between efforts, cool-downs and most recovery rides ask you to stay at or below {EASY_TOP_PCT} of your FTP. There is no lower limit. With an FTP of {EXAMPLE_FTP} watts, an easy step reads “{wattsAt(EASY_MIDDLE, 'trainer')}”.</p>
        <p>The purpose of easy riding is to let your body recover. After a hard effort, your capacity for the next one comes back sooner the more gently you ride. If your legs ask for less than the limit, ride at less. The step is still on target.</p>
        <Table head={['How you ride', 'What an easy step does']} rows={[
          ['The trainer holds the power', `The trainer holds ${EASY_RIDDEN_PCT} of your FTP, which is easy for every rider.`],
          ['You ride with your gears, or on a road', 'Stay below the limit. On a climb, use your easiest gear.'],
          ['You ride by heart rate', 'The step gives an upper limit in beats per minute.'],
        ]} />
        <Sec>Easy riding and endurance riding are different</Sec>
        <p>Endurance riding, also called zone 2, is steady riding that builds your ability to ride for a long time. It is comfortable, and it has a range with a lower end, because riding well below that range trains endurance less. A warm-up has a range too.</p>
      </>
    ),
  }),
  page('library', L_FIND, {
    id: 'library-steps', title: 'What counts as a change of step', summary: 'A new step asks for something you can feel: another power, another kind of effort, or another cadence.', thumb: 'library', related: ['library-ranges', 'outdoors-versions', 'library-rides'],
    body: () => (
      <>
        <p class="h-lead">When a Library ride moves from one effort to the next, the change is large enough to feel. {APP_SHORT_NAME} does not ask you to raise your power by a few watts, because the two ranges would overlap and you could ride both efforts the same way.</p>
        <Table head={['What changes', 'How large the change is']} rows={[
          ['Power', `The two ranges do not overlap, and their middles are at least ${REAL_STEP_POINTS} points of FTP apart.`],
          ['The kind of effort', 'One effort is, for example, just below your FTP and the next is above it. Their ranges do not overlap.'],
          ['Cadence, which is how fast you turn the pedals', `The two cadences are at least ${REAL_RPM} turns of the pedals a minute apart.`],
        ]} />
        <Sec>Why the cadence may change and the power may not</Sec>
        <p>In some rides an effort begins at about 80 turns of the pedals a minute and ends at about 95, at the same power. A slower cadence puts more of the work on your leg muscles. A quicker one puts more of it on your heart and lungs, and teaches you to pedal smoothly. When a step names a cadence, use your gears to reach it and keep your power in the range.</p>
        <Sec>When only the length changes</Sec>
        <p>Some rides have efforts that become shorter, such as 18, 15 and 12 minutes, all in the same range. The later ones come when your legs are more tired, so the shorter length helps you ride each of them well.</p>
      </>
    ),
  }),
  page('library', L_TEST, {
    id: 'library-ramp', title: 'Ride a ramp test', summary: 'The power rises every minute until you cannot hold it, which gives you an FTP.', related: ['library-ramp-result', 'library-stc'],
    body: () => (
      <>
        <p class="h-lead">The Ramp Test starts easy and becomes harder every minute until you can no longer hold the power. It gives you an FTP, and it is the first of the two tests that verify one.</p>
        <Steps>
          <Step title="Open Ramp Test in the Library">Choose <b>Test</b> under <b>What do you want to work on?</b> You need a smart trainer.</Step>
          <Step title="Choose the size of the steps">The standard step adds 20 watts each minute. The choices are 10, 15, 20 and 25 watts.</Step>
          <Step title="Ride until you cannot turn the pedals">The trainer holds the power of each step. You only have to keep pedaling.</Step>
          <Step title="Press Stop the test">The cool-down starts at once. The test also ends by itself if your power stays well below the step for ten seconds.</Step>
        </Steps>
        <Sec>Which step to choose</Sec>
        <p>A step of 10 or 15 watts makes the test longer and gentler. The calculation of FTP was developed with the standard step, so smaller steps give a figure that is a little low.</p>
        <Sec>Why it is ridden only in {APP_SHORT_NAME}</Sec>
        <p>A workout on a bike computer is a fixed list of steps. This test continues until you stop, so it cannot be sent to a device.</p>
        <Note kind="warn">A ramp test is hard. Never ride a second one on the same day.</Note>
      </>
    ),
  }),
  page('library', L_TEST, {
    id: 'library-ramp-result', title: 'Read a ramp test’s result', summary: 'The result suggests an FTP and gives a VO2max estimate, and you decide what to use.', related: ['library-ramp', 'settings', 'library-stc'],
    body: () => (
      <>
        <p class="h-lead">The result shows your best minute and the FTP it suggests. Your settings stay as they are until you choose.</p>
        <Table head={['Button', 'What it does']} rows={[
          ['Update my FTP', 'The new FTP is saved, and sent to Intervals.icu if you have connected it.'],
          ['Keep', 'Your FTP stays as it was.'],
          ['Re-send', 'This button appears after an update. Rides you already sent keep the old watts on your devices until you select it.'],
          ['?', 'Help opens, and explains how Antogo works out the figure from your test and your other data.'],
        ]} />
        <p>Power zones set as percentages of FTP follow the new figure, so every ride’s targets change with it. Zones set in watts stay as they are.</p>
        <Sec>Your VO2max estimate</Sec>
        <p>VO2max is the most oxygen your body can use at full effort. {APP_SHORT_NAME} estimates it from the highest power you reached and your weight, and gives a likely range, such as “about 38 (likely 35–41)”. If the test seems to have ended before you reached your limit, it says “at least” instead.</p>
        <Sec>Finding the result again</Sec>
        <p>The same result is on the test’s page in Activities, so you can update from it later. <b>Fitness tests</b> in the Lab lists every test you have ridden.</p>
        <p>To verify the FTP, ride the STC test on a later day.</p>
      </>
    ),
  }),
  page('library', L_TEST, {
    id: 'library-20min', title: 'Ride the 20-minute FTP test', summary: 'This test suggests an FTP and a threshold heart rate, indoors or on the road.', related: ['library-ramp', 'library-ramp-result'],
    body: () => (
      <>
        <p class="h-lead">This test is in the Library as <b>FTP Test, 20 minutes</b>. It measures the average power you can hold for twenty minutes, on a trainer or outdoors.</p>
        <p>The trainer holds your power in the warm-up and the easy riding, and lets go for the twenty minutes. Ride the highest power you can hold evenly for all twenty, using your gears. The range beside it, 102 to 108% of your FTP, is a guide and not a target: a rider whose FTP is right rides there. <b>FTP Retest, 20 minutes</b> is the same test in a longer ride for the road.</p>
        <Table head={['What it suggests', 'How it is worked out']} rows={[
          ['Your FTP', 'The figure is 95% of your average power over the twenty minutes, because a rider can hold a little more than their FTP for that long.'],
          ['Your threshold heart rate', 'The figure is your average heart rate over the last fifteen minutes, once your heart rate has settled.'],
        ]} />
        <p>Each figure has its own <b>Update</b> and <b>Keep</b>, so you can take one and leave the other. If the twenty minutes were not ridden in full and recorded with power, the result says that there is no FTP to take from the test.</p>
        <Sec>Which test to choose</Sec>
        <Table head={['Test', 'When to choose it']} rows={[
          ['Ramp Test', 'Choose it when you have a smart trainer. The trainer sets the pace for you, and the test is the first step toward a Verified FTP.'],
          ['FTP Test, 20 minutes', 'Choose it when you want to test outdoors, or without a trainer that Antogo can control.'],
          ['Threshold heart-rate test, 30 minutes', 'Choose it when you train by heart rate. It gives your threshold heart rate, from the last twenty of thirty minutes ridden as hard as you can hold evenly. It needs only a heart-rate sensor and gives no FTP. Until you accept the number, the plan’s daily check suggests easy rides in place of the harder ones.'],
        ]} />
        <p>The result is also on the test’s page in Activities, and you can update from there later.</p>
      </>
    ),
  }),
  page('library', L_TEST, {
    id: 'library-stc', title: 'Ride the STC test', summary: 'Two hard efforts verify your FTP and measure your STC and your recovery.', related: ['library-stc-result', 'library-ramp', 'stc'],
    body: () => (
      <>
        <p class="h-lead">The STC test measures how long you can hold a hard effort and how quickly you recover from one. It describes you far more exactly than one test and a fixed percentage can.</p>
        <Table head={['What it gives you', 'What that is']} rows={[
          ['Verified FTP', 'Your FTP is measured from your own efforts, instead of estimated from an average rider’s.'],
          ['STC', 'Supra-Threshold Capacity is the amount of work you can do above your FTP before you have to ease off.'],
          ['Recovery', 'Your recovery is how much of that capacity comes back in 3 minutes of easy riding.'],
        ]} />
        <Sec>What you need</Sec>
        <p>You need a trainer {APP_SHORT_NAME} can control, and a ramp test that you rode in {APP_SHORT_NAME} on an earlier day in the last 21 days. Use the same trainer and power meter for both, and calibrate before you start.</p>
        <Sec>What happens in the test</Sec>
        <Steps>
          <Step title="Warm up">The trainer sets an easy power.</Step>
          <Step title="Ride the first effort until you cannot hold it">The trainer holds one power, normally 110% of your ramp test’s FTP. Press <b>Stop the test</b> when you cannot hold it, or let your power fall away.</Step>
          <Step title="Ride easily for exactly 3 minutes">This starts at once.</Step>
          <Step title="Ride the second effort at the same power">Again, continue until you cannot hold it. A cool-down follows.</Step>
        </Steps>
      </>
    ),
  }),
  page('library', L_TEST, {
    id: 'library-stc-result', title: 'Read an STC test’s result', summary: 'The result gives three figures and shows what will change before you use them.', related: ['library-stc', 'stc-recovery', 'today-ftp'],
    body: () => (
      <>
        <p class="h-lead">The result shows your Verified FTP, your STC and your recovery. FTP and STC each come with a range, and the STC comes with an example, such as how long you could hold a certain power starting fresh.</p>
        <Table head={['Button', 'What it does']} rows={[
          ['Use these', 'All three figures are put to use. A table first shows what will change, including your main power zones if they follow your FTP.'],
          ['Keep my settings', 'Everything stays as it was.'],
        ]} />
        <p>Nothing changes until you choose <b>Use these</b>. Hard rides in the Library then show their STC demand, which is how much of your capacity the ride would use at its hardest moment. From then on your plan is built from rides within your reach: see <a href="#/help/plan-stc-limit">Why your plan does not offer some rides</a>. Your STC and recovery are kept on your own devices.</p>
        <Sec>When the test cannot give a result</Sec>
        <Table head={['What happened', 'What Antogo does']} rows={[
          ['The first effort ended before 4 minutes', 'The power was too high, so Antogo sets a lower one for another day.'],
          ['You were still riding after 20 minutes', 'The power was too low, so Antogo sets a higher one for another day.'],
          ['Too many power readings were missing', 'You are asked to check your trainer’s connection and ride the test another day.'],
          ['The second effort could not be used', 'You still get your FTP and STC, and the result says why recovery was not measured.'],
        ]} />
        <p>Your numbers stay as they are in the first three cases. Ride the STC test no more than once a day.</p>
      </>
    ),
  }),
  page('library', L_BREATH, {
    id: 'library-breath', title: 'Find your breathing thresholds in a ramp test', summary: 'A breathing sensor lets a ramp test show the two efforts at which your breathing changes.', related: ['library-breath-missing', 'library-breath-zones', 'riding-sensor'],
    body: () => (
      <>
        <p class="h-lead">As the ramp becomes harder, you breathe steadily more. At two points your breathing starts to rise more steeply. These are your breathing thresholds, and the result gives the power, heart rate and breathing at each.</p>
        <Table head={['Threshold', 'What it marks']} rows={[
          ['First threshold (VT1)', 'The first marks the top of endurance riding, which you can continue all day.'],
          ['Second threshold (VT2)', 'The second marks the hardest effort you can sustain for long.'],
        ]} />
        <p>Laboratories find two similar points, called LT1 and LT2, by measuring lactate in blood samples. The breathing thresholds stand in for them without a blood test.</p>
        <Sec>What to do</Sec>
        <Steps>
          <Step title="Wear the breathing sensor">Make sure that it is snug, and connect it in the breathing box.</Step>
          <Step title="Ride until you truly cannot turn the pedals">The second threshold shows only if you ride well past it.</Step>
          <Step title="Read the result">Your heart rate at the second threshold is offered as your threshold heart rate, with <b>Update</b> or <b>Keep</b>.</Step>
        </Steps>
        <Sec>Peak breathing</Sec>
        <p>This is the most air you moved in 30 seconds. Use it to compare one test with the next. It is shown only when the sensor recorded the whole ramp. The sensor measures air and not oxygen, so your VO2max estimate still comes from your power.</p>
        <Note>A ramp ridden with the sensor before {APP_SHORT_NAME} had this feature gets its thresholds when you open its page in Activities.</Note>
      </>
    ),
  }),
  page('library', L_BREATH, {
    id: 'library-breath-how', title: 'How the thresholds are read', summary: 'Antogo reads how much air you move and how fast you breathe, and says how sure it is.', related: ['library-breath', 'library-breath-missing'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} looks for the two points in the liters of air you breathe each minute. It uses how fast you breathe as a second source of evidence.</p>
        <p>Sensors differ in how well they record the amount of air. If that figure barely rises in a test while your breathing becomes faster, the breathing rate is used to find the second threshold, and the result says so. Breathing rate cannot show the first threshold, because breathing becomes sharply faster only above the second.</p>
        <Sec>How it tells the two apart</Sec>
        <p>It considers how close your heart rate came to the highest seen in your rides, how far you rode beyond your threshold heart rate, how far above your FTP the ramp ended, and how it ended. A ramp that stopped before the second threshold gives only the first.</p>
        <Sec>How sure it is</Sec>
        <Table head={['What you see', 'What it means']} rows={[
          ['No mark', 'The change in your breathing was clear.'],
          ['Less certain', 'The change was gentle or unsteady, or the sensor missed readings beside it. A later test makes the figure firmer, and a smaller step gives the first threshold more room to show.'],
          ['From imperfect data', 'You asked for an estimate from a test in which the sensor had problems.'],
          ['Not found', 'No clear change appeared where riders of every level have one. The second threshold, for example, is expected between 90% and 110% of FTP.'],
        ]} />
      </>
    ),
  }),
  page('library', L_BREATH, {
    id: 'library-breath-missing', title: 'When a breathing threshold does not show', summary: 'The result says why a threshold is missing and what will help next time.', related: ['library-breath', 'library-breath-first', 'riding-sensor'],
    body: () => (
      <>
        <p class="h-lead">If a threshold is missing, the result gives the reason that your readings show.</p>
        <Table head={['Reason', 'What to do']} rows={[
          ['The sensor stopped before the end', 'The result gives the time it stopped. Check that the sensor is snug before the next test.'],
          ['The readings had gaps', 'Check the fit of the sensor in the same way.'],
          ['Your breathing barely rose', 'This usually means that the sensor was too loose to follow your breathing, so tighten it.'],
          ['The test ended too early', 'Continue next time until you truly cannot turn the pedals.'],
        ]} />
        <p>The result also says when heart rate or power was missing for part of the ramp. Missing means that no reading arrived. A heart rate that holds one number is still a reading, and it counts in full.</p>
        <Sec>Estimate anyway</Sec>
        <p>When the sensor stopped early or had gaps, <b>Estimate anyway</b> asks {APP_SHORT_NAME} to use the breathing it has. Anything it finds is marked <b>from imperfect data</b>, and is kept only if you act on it. A sensor that stopped before the end still cannot show the second threshold.</p>
        <Sec>During the ride</Sec>
        <p>If the sensor sends nothing for fifteen seconds, the ride screen tells you, so that you can check it. Wait for another day before you test again. The result’s suggestions about a next test are for whenever it suits you.</p>
      </>
    ),
  }),
  page('library', L_BREATH, {
    id: 'library-breath-first', title: 'Find the first threshold from your rides', summary: 'Easy and steady rides with the sensor can find what a ramp test did not show.', related: ['library-breath', 'riding-sensor', 'library-breath-zones'],
    body: () => (
      <>
        <p class="h-lead">A ramp test sometimes shows only your second breathing threshold. Your easy and steady rides with the sensor can find the first one over the following weeks.</p>
        <Steps>
          <Step title="Set the second threshold">On the test’s result, select <b>Set my second breathing threshold from this test</b>. You then have a table of breathing zones immediately. It is marked provisional until the first threshold is found, and your power and heart-rate zones stay as they are.</Step>
          <Step title="Ride with the sensor">{APP_SHORT_NAME} gathers how much you breathe at each effort across these rides.</Step>
          <Step title="Look in Settings">Open Settings, <b>Thresholds and zones</b>, and then <b>Breathing</b>.</Step>
        </Steps>
        <Table head={['What Settings shows', 'What to do']} rows={[
          ['A first threshold', 'Select Use it to complete your breathing zones.'],
          ['A number of minutes at certain watts', 'Ride for that long at those watts, and Antogo will have enough readings to look for the threshold.'],
        ]} />
        <Sec>Where it looks</Sec>
        <p>{APP_SHORT_NAME} looks for the first threshold between half and 85% of your FTP, which is where it falls for riders of every level. If the readings point to somewhere else, it reports that the threshold was not found, instead of giving you a figure that is likely to be wrong.</p>
      </>
    ),
  }),
  page('library', L_BREATH, {
    id: 'library-breath-zones', title: 'Use the zones from a breathing test', summary: 'A ramp test with both thresholds offers new power, heart-rate and breathing zones.', related: ['library-breath', 'settings', 'coach-questions'],
    body: () => (
      <>
        <p class="h-lead">When the test finds your thresholds, <b>Zones from this test</b> shows the zones they give beside the ones you have now.</p>
        <Table head={['Table', 'Where the thresholds fall']} rows={[
          ['Power', 'Zone 2, the endurance zone, ends at your first threshold. Zone 4 ends at the test’s FTP, so the table and your FTP always agree.'],
          ['Heart rate', 'Zone 2 ends at your first threshold, and zone 4 ends at your second.'],
          ['Breathing', 'Zones 2 and 3 end at your two thresholds.'],
        ]} />
        <p>In the power and heart-rate tables, the zones above zone 4 keep the percentages you have now.</p>
        <Sec>Your choices</Sec>
        <Table head={['Button', 'What it does']} rows={[
          ['Use these zones', 'All three tables are saved. Power and heart rate also go to Intervals.icu if you have connected it.'],
          ['Keep my zones', 'Your tables stay as they are.'],
          ['Check them against my riding', 'The coach compares the test with your recent rides before you decide. You see this button if you have set up a coach.'],
        ]} />
        <p>If a threshold was marked less certain, treat the new zones as a first version until a later test confirms them.</p>
      </>
    ),
  }),
  page('library', L_OFF, {
    id: 'library-strength', title: 'Choose a strength session', summary: 'Sessions are grouped by what they train and filtered by your equipment.', related: ['library-strength-levels', 'plan-equipment'],
    body: () => (
      <>
        <p class="h-lead">The Strength tab groups its sessions by what they do for you as a rider. Each group has sessions for the legs and trunk and for the upper body, in full versions and in short ones of four exercises and half an hour.</p>
        <Table head={['Group', 'What it trains']} rows={[
          ['Heavy strength', 'You lift heavy weights a few times. This builds strength that riding alone never does, and that fades fastest with age.'],
          ['Power', 'You move a weight fast, as in swings and quick step-ups. This turns strength into sprints and climbing out of the saddle.'],
          ['Strength endurance', 'You do more repetitions, carries and long holds, so that your legs and trunk last through a long day.'],
          ['One leg at a time', 'You work each leg and hip alone, to find and correct a weaker side.'],
          ['For a purpose', 'Each session has one job, such as a hotel room, the upper back or the aero position. Plans do not schedule these.'],
        ]} />
        <Sec>Finding the right one</Sec>
        <p><b>Show sessions for</b> offers <b>My equipment</b>, which is what you ticked in your plan, or <b>Everything, gym included</b>. A session that needs something you have not ticked says what, and you can still add it.</p>
        <p>You can also choose a part of the body. <b>Includes</b> finds sessions with a push, a pull, trunk work or the posterior chain, which is the muscles along the back of the body. Choose several and a session must have them all. Every upper-body session has a push and a pull. Every leg session has both a hip-bending exercise, such as a deadlift, and a squat or single-leg one.</p>
      </>
    ),
  }),
  page('library', L_OFF, {
    id: 'library-strength-levels', title: 'Choose a strength level', summary: 'The level sets the sets, repetitions and weights of every strength session.', related: ['library-strength', 'plan-placing'],
    body: () => (
      <>
        <p class="h-lead">The <b>Level</b> switch at the top of the Strength tab changes every session on the page. A repetition is one complete movement, and a set is a group of repetitions done without a rest.</p>
        <Table head={['Level', 'Sets and repetitions', 'When it suits']} rows={[
          ['Foundation', 'You do 3 sets of 10 to 12 at a moderate weight.', 'Choose Foundation while you learn the movements.'],
          ['Build', 'You do 4 sets of 6 to 8 at a heavier weight.', 'Choose Build when you want to become stronger.'],
          ['Maintain', 'You do 2 sets of 8 at the weights you reached in Build.', 'Choose Maintain to keep your strength while the riding is hard.'],
          ['Light', 'You do 2 sets of 10, light and quick.', 'Choose Light in recovery weeks and in the easier weeks before an event.'],
        ]} />
        <p>Sessions for power, endurance and one leg at a time keep the same number of sets. Their repetitions suit the work: fewer and faster for power, more for endurance, and slower for one leg at a time. The sessions under <b>For a purpose</b> have their own sets and repetitions.</p>
        <Sec>Adding a session</Sec>
        <p><b>Add to a date</b> puts the session on your calendar at the level shown. {APP_SHORT_NAME} remembers both the level and the equipment choice.</p>
        <p>In a plan, you do not have to choose. The planner picks the session and sets its level to match the week. Between them, the sessions use every exercise that <b>New workout</b> offers for your equipment.</p>
      </>
    ),
  }),
  page('library', L_OFF, {
    id: 'library-pictures', title: 'Mobility sessions and exercise pictures', summary: 'Mobility routines stretch what cycling tightens, and pictures show how each exercise is done.', related: ['library-exercises', 'today-sessions'],
    body: () => (
      <>
        <p class="h-lead">The Mobility tab holds stretching routines for the parts of the body that cycling tightens. Each one names its stretches, how long to hold them and why they help.</p>
        <Table head={['Routine', 'When to use it']} rows={[
          ['After the long ride, or after the trainer', 'Use it while your muscles are still warm.'],
          ['Before the long ride', 'Use it to loosen your hips and back before hours in the saddle.'],
          ['After strength', 'Use it for the muscles you have just worked.'],
          ['Feet and ankles', 'Use it to help your ankles move freely, and for calves that cramp late in a long ride.'],
          ['A long Sunday routine', 'Use it on a rest day, for every area that cycling tightens.'],
          ['A five-minute reset', 'Use it between other things on a busy day. You need no mat and no change of clothes.'],
        ]} />
        <p>Select <b>Add to a date</b> to put a routine on your calendar.</p>
        <Sec>Pictures of the exercises</Sec>
        <p>Strength and mobility exercises have pictures that show where the movement starts and where it finishes. Select a picture to see it larger, with a short instruction. You find them in these places:</p>
        <Facts items={[
          { title: 'On Today', text: 'A strip of pictures is under each strength or mobility session.' },
          { title: 'In the Library', text: 'Each card shows the first few exercises.' },
          { title: 'On a session’s page', text: 'Every exercise is shown, before and after you do the session.' },
          { title: 'In New workout', text: 'A picture is beside each exercise as you build.' },
        ]} />
      </>
    ),
  }),
  page('library', L_OFF, {
    id: 'library-walks', title: 'Walks, and why most are easy', summary: 'Most walks have no minimum heart rate, because the effort for your legs is enough.', related: ['library-new', 'plan-kinds'],
    body: () => (
      <>
        <p class="h-lead">The Walks tab has recovery strolls, easy walks with and without a weighted pack, hill walks and brisk walks. Most have a highest heart rate, the top of zone 2, and no lowest one. Zone 2 is the endurance zone in your heart-rate table for activities on foot.</p>
        <p>A walk on flat ground rarely raises a trained cyclist’s heart rate into zone 2, however brisk it is and whatever you carry. Your legs, hips and back still do real work. If you stay in zone 1 all the way, you have done the walk correctly, and its training load reflects that.</p>
        <Table head={['What you want', 'What to choose']} rows={[
          ['An easy day on your feet', 'Choose any easy or recovery walk.'],
          ['A walk that does reach zone 2', 'Choose a Zone 2, Brisk, Hill or Incline walk. Speed, at 4 miles an hour or more, or a slope raises your heart rate far more than a heavier pack does.'],
          ['A long day without the bike', 'Choose one of the walks of 75 minutes or more. A plan uses these when you give it that many hours on a day without a bike.'],
        ]} />
        <Sec>How a walk’s training load is worked out</Sec>
        <p>The load of a planned walk comes from its heart-rate range. At first {APP_SHORT_NAME} uses a general figure for each hour. Once you have done five walks in a range with a heart-rate sensor, it uses the figure from your own heart rate on those walks.</p>
      </>
    ),
  }),
  page('library', L_OFF, {
    id: 'library-runs', title: 'Runs, guided by heart rate', summary: 'Each run is a list of steps with a heart-rate range from your own zones.', related: ['plan-kinds', 'calendar-send-kinds', 'library-new'],
    body: () => (
      <>
        <p class="h-lead">Each run in the Library is a list of steps, and each step has a heart-rate range. The ranges come from your own table for activities on foot in Settings, so they change when your numbers do.</p>
        <Table head={['Run', 'What it is']} rows={[
          ['Easy and long', 'You run gently throughout, for a shorter or a longer time.'],
          ['Strides', 'You add short, relaxed bursts of faster running to an easy run.'],
          ['Tempo', 'You hold a steady effort that is firm but controlled.'],
          ['Hills', 'You repeat harder efforts uphill.'],
          ['Fartlek', 'You alternate faster and easier running within one run.'],
          ['Progression', 'You start easily and run faster toward the end.'],
          ['Run-walk', 'You alternate running and walking, which suits a rider who is starting to run.'],
        ]} />
        <Sec>Pace</Sec>
        <p>If you enter your threshold run pace in Settings, each range also shows the pace it implies. Threshold pace is the fastest you can run in a steady state. Use the pace as a guide only, and follow your heart rate.</p>
        <Sec>Runs in your plan</Sec>
        <p>A plan places only easy runs and strides. You can add tempo runs, hills and the others yourself, whether or not your plan includes running. Every run can be sent to your devices as a running workout.</p>
      </>
    ),
  }),
  page('library', L_OWN, {
    id: 'library-new', title: 'Make your own workout', summary: 'You can build a session of any kind, or start from a copy of one in the Library.', related: ['library-exercises', 'library-saved'],
    body: () => (
      <>
        <p class="h-lead">Select <b>New workout</b> in the Library and choose the kind of session. To start from something ready-made, open a Library workout and select <b>Copy and edit</b>.</p>
        <Table head={['Kind', 'What you set']} rows={[
          ['Ride', 'You set the steps, and groups of steps that repeat. Give each step a range, or one number, which is then shown as a range around it.'],
          ['Strength', 'You choose exercises for your equipment, with sets, repetitions and weight.'],
          ['Mobility', 'You choose stretches and how long to hold each one.'],
          ['Walk', 'You set the minutes, the weight of a pack and a heart-rate range.'],
          ['Run', 'You set steps with a heart-rate range, repeats and recoveries.'],
        ]} />
        <p>The load is shown as you work. <b>Reset</b> returns to where you started, and <b>Cancel</b> leaves without saving.</p>
        <Sec>The heart-rate range of a walk</Sec>
        <p>You can choose <b>Easy</b>, which is set to begin with, <b>Recovery</b>, <b>Zone 2</b> or <b>Brisk</b>, or set the low and high ends yourself. With <b>No minimum</b> as the low end, you can go as gently as you like. Devices need two ends to a target, so they receive a low end that is below any walking effort.</p>
        <Sec>Your saved workouts</Sec>
        <p>Your workouts are in the Library among the rest, each marked <b>Yours</b>, and you can edit or delete them. You can also choose them when you add or replace a session on the Calendar. Deleting one also takes it off your calendar, and off Intervals.icu and your devices if you had sent it.</p>
      </>
    ),
  }),
  page('library', L_OWN, {
    id: 'library-exercises', title: 'Add exercises to a strength or mobility session', summary: 'You can add an exercise at the end or at an exact place, and use it more than once.', related: ['library-new', 'library-pictures'],
    body: () => (
      <>
        <p class="h-lead">When you build a strength or mobility session, every exercise or stretch you can use is listed for you to choose from. Strength exercises are limited to those your equipment allows.</p>
        <Table head={['To do this', 'Do this']} rows={[
          ['Add an exercise', 'Select it, and it goes at the end of the session.'],
          ['See how it is done', 'Select the arrows on the exercise to see its pictures and instructions.'],
          ['Add one from beneath your list', 'Use the list under Exercises, or under Stretches in a mobility session.'],
          ['Add one at an exact place', 'Select Add an exercise here, or Add a stretch here, between two of them.'],
          ['Use one twice', 'Add it again. A session can contain the same exercise more than once, and a message offers Undo in case you did not mean to.'],
        ]} />
        <Sec>Setting each exercise</Sec>
        <p>Once an exercise is in the session, set how many sets and repetitions to do and the weight to use. For a stretch, set how long to hold it. You can change the order, or remove any that you do not want.</p>
        <p>A strength session also asks for the effort you plan, from 1 to 10. Together with the length, it sets the training load shown at the top of the page.</p>
      </>
    ),
  }),

  // ---- The coach -----------------------------------------------------------------------------------------------------
  page('coach', A_WHAT, {
    id: 'coach-about', title: 'What the coach is, and what it is not', summary: 'The coach is an optional AI adviser that recommends and never changes anything itself.', related: ['coach-day', 'coach-key'],
    body: () => (
      <>
        <p class="h-lead">The coach is an artificial intelligence (AI) service that reads your training and advises you. You choose the service: Claude, ChatGPT or Gemini. It is optional, and without it every other part of {APP_SHORT_NAME} works in full.</p>
        <Table head={['The coach', 'What to know']} rows={[
          ['Recommends', 'The coach suggests changes and explains them. It never changes your plan or your calendar.'],
          ['Works on all your devices', 'Its view of the day travels with your plan, so every device kept in step shows the latest one. To ask it something, or to ask it to look again, that device needs a key of its own.'],
          ['Is not a doctor', 'If your note or question mentions illness, chest pain, dizziness, fainting, an irregular heartbeat or an injury, the coach recommends rest and seeing a doctor. It gives no other advice that day.'],
        ]} />
        <Sec>What it knows about you</Sec>
        <Facts items={[
          { title: 'You', text: 'The coach knows your name, your age from your birth year, your units, and whether you chose more recovery.' },
          { title: 'Your numbers', text: 'The coach knows your weekly hours, and your FTP and threshold heart rate once they are known.' },
          { title: 'Your plan', text: 'The coach knows the goal, the stage this week is at, the days left and what is on tomorrow.' },
        ]} />
        <p>If you change any of these in Settings, the day’s note is written again. If you save with nothing changed, the note stays.</p>
      </>
    ),
  }),
  page('coach', A_WHAT, {
    id: 'coach-day', title: 'The coach’s view of the day', summary: 'The coach can judge each day from all your evidence and recommend changes.', related: ['coach-when', 'changing-recommended', 'today-note'],
    body: () => (
      <>
        <p class="h-lead">Set <b>The coach judges your plan</b> to <b>On</b> in Settings. Each morning the coach then decides what you need today and over the next two weeks.</p>
        <Table head={['What it reads', 'What it looks for']} rows={[
          ['Your notes', 'The coach reads your notes first, because they explain the rest.'],
          ['Your recent activities, planned or not', 'The coach looks at your time in each zone, whether you held your power and your targets, your heart rate and breathing for the power you rode, and whether your heart rate rose during the ride.'],
          ['Your overnight readings and recent training', 'The coach compares each with your own normal.'],
          ['Your plan', 'The coach considers your goal, and the hours and kinds of session you allow on each day.'],
        ]} />
        <Sec>What appears on Today</Sec>
        <Table head={['Part', 'What it tells you']} rows={[
          ['A short note', 'The note sums up the day.'],
          ['Where you are', 'Here you read the coach’s view of your recovery and form.'],
          ['A line under readiness', 'The coach says whether to train as planned, train lighter, keep it easy or rest.'],
          ['Recommended changes', 'Each one names a Library workout and the evidence behind it. Once your STC is measured, the coach follows the same limit as your plan and leaves out rides that would use too much of it.'],
        ]} />
        <p>Most days the coach keeps the plan as it is. When something should change, it prefers to move a session within the week instead of dropping it. It never goes outside what you set for each day. You accept or reject each change.</p>
      </>
    ),
  }),
  page('coach', A_WHAT, {
    id: 'coach-when', title: 'When the coach looks at your training', summary: 'The coach looks when your morning readings arrive, and again when something has changed.', related: ['coach-day', 'today-waiting'],
    body: () => (
      <>
        <p class="h-lead">The coach looks at your training once in the morning, and again only when there is something new to consider.</p>
        <Table head={['When', 'What happens']} rows={[
          ['Your overnight readings arrive', 'The coach makes its view of the day. Until then you see yesterday’s, marked as yesterday’s. If the readings have not come by 11 in the morning, or you do not wear a watch at night, the coach does not wait for them.'],
          ['A new activity arrives', 'The coach looks again, with that activity included.'],
          ['You change your calendar or a note', 'The coach looks again.'],
          ['You press Check again', 'The coach looks again at once.'],
        ]} />
        <Sec>If you cut a ride short</Sec>
        <p>The coach never holds this against you. How long you rode compared with the plan does not show how fit or tired you are. It considers only what happened while you were riding.</p>
        <Sec>If the coach is off</Sec>
        <Table head={['Your setting', 'What you see on Today']} rows={[
          ['You have a key, and the coach does not judge your plan', 'You see a short daily note. Recommended changes come from Antogo’s own check, with its reasons.'],
          ['You have no key on any device', 'You see Antogo’s own recommended changes, with their reasons.'],
        ]} />
      </>
    ),
  }),
  page('coach', A_ASK, {
    id: 'coach-questions', title: 'Ask the coach a question', summary: 'You can ask about your training on Today, or about a chart in the Lab.', related: ['coach-about', 'progress'],
    body: () => (
      <>
        <p class="h-lead">Type a question in the box under the coach’s note on Today and select <b>Ask</b>. The coach answers from the same evidence it uses for its view of the day, and from what it has already told you today.</p>
        <p>It cannot change your plan. When a change would help, it says what to change. You can then make the change on the calendar, or accept it if it is among the recommended changes.</p>
        <Table head={['What happens', 'What to know']} rows={[
          ['You ask several questions', 'The conversation is kept until the end of the day.'],
          ['A red line that begins “No answer”', 'The question did not get through, for example because there was no connection. The line is not advice, and it is not kept. Ask again when you are connected.'],
        ]} />
        <Sec>Ask about a chart</Sec>
        <Steps>
          <Step title="Open a chart in the Lab">You can lay other lines over it, such as sleep over fatigue.</Step>
          <Step title="Find the coach’s box">Choose one of the questions offered there, or type your own.</Step>
          <Step title="Read the answer beneath">Your last question and answer about that chart are kept, so you can come back to them.</Step>
        </Steps>
        <p>For each line on the chart, the coach receives a summary of its values over the dates shown, together with how the lines move in relation to each other. It also receives your goal and a summary of your training.</p>
      </>
    ),
  }),
  page('coach', A_SET, {
    id: 'coach-key', title: 'Get and enter a key', summary: 'A key from an AI provider lets the coach work under your own account with them.', related: ['coach-model', 'fix-ai-key'],
    body: () => (
      <>
        <p class="h-lead">A key is a long code that lets {APP_SHORT_NAME} use an AI service under your account. You get it from the provider, and you enter it once on each device where you want to ask questions.</p>
        <Table head={['Provider', 'Coach', 'Where to get a key']} rows={[
          ['Anthropic', 'Claude', 'You make a key at console.anthropic.com.'],
          ['OpenAI', 'ChatGPT', 'You make a key at platform.openai.com.'],
          ['Google', 'Gemini', 'You make a key at aistudio.google.com.'],
        ]} />
        <Steps>
          <Step title="Open Settings, Connections, Your coach">Choose the provider, then paste your key.</Step>
          <Step title="Press Test">{APP_SHORT_NAME} makes one very small request. It says “Working” with the model’s name, or explains what is wrong, such as an incorrect key or a provider that does not accept requests from a browser.</Step>
          <Step title="Press Save">The coach is ready to use.</Step>
        </Steps>
        <Sec>Privacy and cost</Sec>
        <p>{keyWords('the provider')} Your questions and training go straight from {APP_SHORT_NAME} to the provider. What the coach writes back is kept with your data, so it also goes to your Antogo folder or your Intervals.icu note, if you use one. Settings, Connections, Your coach lists what the provider receives. {COACH_KEEPS} The provider charges you for what you use. A day’s views and a few questions usually cost a few cents, and your account with the provider shows exactly what you have spent. If you use Apple Health, {APP_SHORT_NAME} asks you before it shares those readings with the provider.</p>
      </>
    ),
  }),
  page('coach', A_SET, {
    id: 'coach-model', title: 'Choose the coach’s model', summary: 'The provider’s most capable model is the best choice, and faster ones cost less.', related: ['coach-key', 'fix-ai-key'],
    body: () => (
      <>
        <p class="h-lead">A model is the particular version of the AI that answers you. One model does everything the coach does. We recommend <b>Most capable</b>, which is already selected.</p>
        <Table head={['Choice', 'What it does']} rows={[
          ['Most capable (recommended)', 'The coach uses the provider’s best general model. The choice is read from the provider’s own list, so it moves to newer models as they are released.'],
          ['Faster', 'A faster model costs less and answers sooner. It may be less careful to give its answers in the form that Antogo needs.'],
          ['More', 'The provider’s other models are listed.'],
          ['Other model…', 'You can type the name of any model.'],
        ]} />
        <Sec>If a model does not work well</Sec>
        <p>The coach has to answer in a set form so that {APP_SHORT_NAME} can show its recommendations. If the model you chose fails to do this twice, Settings suggests that you return to <b>Most capable</b>. Until the coach gives a usable answer, Today shows {APP_SHORT_NAME}’s own recommended changes.</p>
        <Sec>On your other devices</Sec>
        <p>The provider and the model you choose apply on all the devices you keep in step. Each device keeps its own key, so enter the key on every device where you want to ask questions.</p>
      </>
    ),
  }),
];
