import { APP_SHORT_NAME, BIKE_COMPUTER_NAME } from '../../../appName';
import { family, fixedNumbers, metricNames, midSentence, steadinessSays } from '../../../engine/metrics';
import type { Article } from '../articles';
import { Flow } from '../Flow';
import { Facts, Note, Sec, Step, Steps, Table } from '../parts';
import { Shot } from '../Shot';
import { MATCHED, MATCH_CAN_BE_WRONG } from '../../dataWords';

/**
 * The pages of "Activities", "Fitness over time" and "Download and export" (23 Dec 2026): what used to be three long
 * accounts folded away at the foot of those pages, now one short page for each subject. Settings, cases and file formats
 * are tables; explanation is prose. Bodies are functions, so the names and numbers follow the metrics the rider chose.
 */
const page = (parent: string, group: string, p: Omit<Article, 'topic' | 'parent' | 'group'>): Article => ({ ...p, topic: 'after', parent, group });
const LIST = 'The list of activities', NUMBERS = 'The numbers of an activity', RECORDING = 'The recording', PARTS = 'Zones, laps and breathing';
const FIND = 'Finding your charts', FITTER = 'Whether you are getting fitter', ZONES = 'Your time in zones', RIDING = 'Your power and your records', WEEKS = 'Your weeks and your body', COACH = 'The coach';
const OUT = 'Taking files out', IN = 'Bringing your history in', SCORED = 'How your rides are scored', FIX = 'Correcting an activity', COPIES = 'The apps and your devices';

export const AFTER_PAGES: Article[] = [
  // ---- Activities ----------------------------------------------------------------------------------------------------
  page('activities', LIST, {
    id: 'activities-sources', title: 'Where your activities come from', summary: 'Rides reach the list from the ride player, a bike computer, a watch or a file.', related: ['connections', 'export-add-files'],
    body: () => (
      <>
        <p class="h-lead">Activities holds everything you have done, however it was recorded. An activity that arrives by two routes is kept once.</p>
        <Table head={['How it was recorded', 'How it reaches Activities']} rows={[
          [`${APP_SHORT_NAME}’s ride player`, 'The ride is saved when you press Save ride at the end of an indoor ride, and it appears at once.'],
          [`The ${BIKE_COMPUTER_NAME} bike computer app for iPhone`, `The ride arrives through your Antogo folder.`],
          ['Another bike computer or a watch', 'The activity arrives through any platform you have connected in Settings, Connections, such as Garmin, Apple Health or Intervals.icu.'],
          ['Any device or app that can give you a file', 'You bring the file in with Add files, at the top of Activities.'],
          ['The simulated trainer, for trying the ride player', 'The ride is saved as a Practice ride. It is left out of your load, your fitness and your records.'],
          ['A session done with no device', 'You log it by hand on the session’s page. It is listed with what you entered and the words “logged by hand”, and it counts toward your load and your fitness. A ride counts the load that was planned for it, in proportion to the time you entered. It is never used for your records or your thresholds.'],
        ]} />
        <Sec>All kinds of training are listed</Sec>
        <p>Rides, runs, walks, strength sessions and mobility sessions all appear in the same list. Anything other than a ride has its kind written after its name.</p>
        <Note title="When nothing has arrived">A bike computer or watch sends a recording to its own maker’s app first, and the connected platform passes it on from there. If a ride is missing, check that the maker’s app has it, and then press Sync on Today.</Note>
      </>
    ),
  }),
  page('activities', LIST, {
    id: 'activities-list', title: 'Read the list, and see a whole month', summary: 'Each row shows a picture, the time, the load and how a planned ride went.', related: ['activities-verdicts', 'activities-numbers'],
    body: () => (
      <>
        <p class="h-lead">Activities opens as a list with the newest week first. Each week has a heading with its number of activities, its hours and its {midSentence(metricNames().load)}. <b>Month</b>, at the top, shows the same activities on a calendar.</p>
        <Shot name="activities" alt="The list of activities" />
        <Table head={['On each row', 'What it shows']} rows={[
          ['The picture', 'You see the route on a small map. A ride with no GPS shows the shape of the effort instead, and an activity with neither shows the icon for its kind.'],
          ['The strip of colors', 'The colors show how the time was divided among your zones, which are bands of effort numbered from the easiest to the hardest.'],
          ['The load', `${metricNames().load} is one number for how much the activity took out of you. An hour of riding at your FTP scores 100.`],
          ['≈ before the load', 'The activity has neither power nor heart rate, so the load was worked out from its length alone.'],
          ['A colored edge and a word', 'The ride was done from your plan, and the word says how closely it followed the session.'],
        ]} />
        <Sec>Recordings that are not training</Sec>
        <p>A recording shorter than five minutes, such as a watch button pressed by accident, counts 0. So does a “ride” at the speed of a car. Both are kept out of the list. When you have any, a tick box at the top shows them. You can then open one to delete it. If it really was a planned session, you can match it to that session on its page, under <b>Correct this activity</b>.</p>
      </>
    ),
  }),
  page('activities', LIST, {
    id: 'activities-verdicts', title: 'How a ride compared with your plan', summary: 'As planned, close to plan, shorter, longer, harder and easier each have an exact meaning.', related: ['activities-recording', 'changing'],
    body: () => (
      <>
        <p class="h-lead">When a ride is matched to a session in your plan, {APP_SHORT_NAME} compares its length and its load with what the session asked for. The result is a few words and a color, in the list and at the top of the activity’s page.</p>
        <Table head={['The word', 'What it means']} rows={[
          ['As planned (green)', 'The time and the load were both within 10% of the plan.'],
          ['Close to plan (blue)', 'The time was within a quarter of the plan either way, and the load within 30%.'],
          ['Shorter than planned (amber)', 'You rode less than three quarters of the time. Below half, it is much shorter. The session still counts as done.'],
          ['Longer than planned (amber)', 'You rode more than a quarter longer. Above half as long again, it is much longer.'],
          ['Harder than planned (orange)', 'The load was more than 30% above the plan, or, on a ride of another length, more than 30% above what that much time was meant to cost. Above 40%, it is much harder.'],
          ['Easier than planned (amber)', 'The load was that far below instead. The words can stand together, as in “Longer and harder than planned”.'],
          ['Missed (red)', 'The day passed and the session was not done. There is no activity to open, so this word appears on the session itself.'],
          ['Done', 'You completed a strength, mobility or walking session from the plan, or a fitness test. These are not judged against a target.'],
        ]} />
        <Sec>If the match is wrong</Sec>
        <p>{APP_SHORT_NAME} matches a recording to a session by itself. If it chose wrongly, open the activity and look under <b>Correct this activity</b>. <b>This was a different workout</b> puts the session back to do. An activity with no match can be matched there to a session planned up to a week before or after it.</p>
      </>
    ),
  }),
  page('activities', NUMBERS, {
    id: 'activities-numbers', title: 'Find a number on an activity’s page', summary: 'The main figures are at the top, and every figure is under Numbers in named groups.', related: ['activities-more-numbers', 'numbers'],
    body: () => {
      const own = "Antogo's metrics", other = 'Conventional metrics';
      const first = family() === 'effective' ? own : other;
      return (
        <>
          <p class="h-lead">An activity’s page opens with up to five main figures. Every figure it has is further down, under <b>Numbers</b>. Select the <b>i</b> beside a figure to read what it means.</p>
          <Shot name="activity" alt="An activity's page" />
          <Table head={['Group', 'What is in it']} rows={[
            [own, 'Effective Power, Effective Intensity and Effective Load say how hard the ride was for you. Peak STC use joins them after an STC test.'],
            [other, 'Weighted power, Intensity and Training load are the figures many other apps show.'],
            ['Time and distance', 'Your moving time stands beside the time from start to finish, the distance, and the climbing and descent.'],
            ['Power', 'Average power is followed by steadiness and the work done.'],
            ['Heart rate', 'Your average and highest heart rates come with the threshold heart rate the activity was measured against.'],
            ['Breathing', 'Your highest readings appear when you wore a breathing sensor.'],
            ['Cadence and speed', 'Average cadence stands beside the time you were coasting and your top speed.'],
            ['Conditions', 'The temperature, the weather and the wind are given when they are known.'],
            ['Energy', 'The energy you burned is given with the carbohydrate you used.'],
            ['About this recording', 'The page names the device that made the recording, and says how the activity reached Antogo.'],
          ]} />
          <p>The metrics you chose in Settings come first, which for you is {first}. A number that was not recorded is not listed. A group with only one number joins the group above it.</p>
          <Note title="Why there are two groups of metrics">{APP_SHORT_NAME}’s own metrics follow the burden a ride really placed on your body, so they are the truer guide to your training. The conventional figures are there so that you can compare with other apps.</Note>
        </>
      );
    },
  }),
  page('activities', NUMBERS, {
    id: 'activities-more-numbers', title: 'The less familiar numbers of a ride', summary: 'What steadiness, work, coasting, wind and the other extra figures tell you.', related: ['activities-numbers', 'stc'],
    body: () => (
      <>
        <p class="h-lead">These figures appear when your device, or the platform an activity came through, provides what they need.</p>
        <Table head={['Number', 'What it tells you']} rows={[
          ['Steadiness', `Steadiness is ${midSentence(metricNames().power)} divided by average power. ${steadinessSays()}.`],
          ['Work done', 'Work is the energy you put through the pedals, in kilojoules, a unit of energy.'],
          ['Work above FTP', 'Part of your work was done at a power above your FTP. This figure, also in kilojoules, shows what those hard efforts added up to.'],
          ['Peak STC use', 'The figure is the largest share of your Supra-Threshold Capacity (STC) in use at any moment. STC is the work you can do above your FTP before you have to ease off. The figure appears once an STC test has measured yours.'],
          ['Time coasting', 'You were moving for this long without pedaling.'],
          ['Top speed, Total descent', 'Top speed is the fastest you went. Total descent is the height you came down.'],
          ['Weather, Wind', 'You see what the weather was along your route, and how much of the ride was into the wind.'],
          ['Energy burned', 'Your body used this much energy, in kilocalories.'],
          ['Carbohydrate used', 'The ride used roughly this many grams of carbohydrate.'],
          ['Effort you rated', 'You gave the activity this effort, from 1 to 10, in Intervals.icu, if you use it.'],
          ['Recorded on', 'The device named here made the recording.'],
        ]} />
        <p>Activities that were already here before {APP_SHORT_NAME} showed these figures gain them in the background at the next Sync.</p>
      </>
    ),
  }),
  page('activities', RECORDING, {
    id: 'activities-recording', title: 'Follow a ride on its map and charts', summary: 'The map and the charts move together, with the plan drawn beneath your lines.', related: ['activities-large', 'activities-verdicts'],
    body: () => (
      <>
        <p class="h-lead">Under <b>The recording</b>, the map stays in view while you scroll through the charts. A green dot marks the start of the route and a red dot marks the finish.</p>
        <p>Move your pointer or finger across any chart, and a marker on the map shows where you were at that moment. Move along the route, and the charts follow. Every chart reads out its value for the same moment.</p>
        <Sec>The plan, drawn under a planned ride</Sec>
        <p>On a ride done from your plan, the steps of the session are drawn beneath your lines. Each is in the color of its zone and rises to its range, so you can see where you rode inside it, under it or over it. A step is “in target” when its average is inside the range.</p>
        <p>Point at a step to read its name, its target and what you rode. For example: “Hard effort 2 of 3 · target 300 to 320 W · you rode 318 W, in target”.</p>
        <Sec>How the steps are lined up with your ride</Sec>
        <Table head={['What the recording has', 'How the steps are placed']} rows={[
          ['A lap for each step', 'Each step is placed on its own lap. A bike computer that was following the workout you sent to it usually records a lap for every step.'],
          ['Laps that do not match the steps', 'The steps are placed one after another from the start of the ride. If you paused, the later steps can sit a little away from where you rode them.'],
        ]} />
        <p>The page says which of the two was used. The table <b>Intervals against plan</b>, further down, gives the same comparison in figures.</p>
      </>
    ),
  }),
  page('activities', RECORDING, {
    id: 'activities-large', title: 'Open a chart large and add to it', summary: 'Compare one measure with others, and choose what is marked on the chart.', related: ['activities-part', 'activities-recording'],
    body: () => (
      <>
        <p class="h-lead">Select the mark at the top right of any chart to open it across the window. You can then add up to three of the activity’s other measures to it.</p>
        <p>The measures can be drawn together, each on its own scale, or stacked one above another. A pointer reads all of them at the same moment. The strip beneath the chart is the whole activity: drag its ends to look at one part.</p>
        <Sec>What you can show</Sec>
        <Table head={['Under Show', 'What it adds']} rows={[
          ['Laps and steps', 'A thin line marks each lap. It has the name of the planned step when the laps line up with the workout, and a number otherwise. Select a name to look at that lap alone, and Whole activity to go back.'],
          ['Planned target', 'The target is a band behind the measure it was set in, worked out with your FTP and thresholds of that day.'],
          ['Zones', 'Your zones are drawn behind the main measure, with the time in each for the part shown.'],
        ]} />
        <p>Each choice is offered only when the activity has what it needs. A ride from {APP_SHORT_NAME}’s ride player knows when every step began. A recording from another device can show the planned target only when its laps line up with the steps.</p>
        <Sec>Smoothing the power line</Sec>
        <p>Power changes from second to second, which makes the line hard to read. Choose <b>As recorded</b>, <b>5 seconds</b> or <b>30 seconds</b> to average it over that length of time. The lowest and highest figures follow your choice. The average always comes from the recording itself.</p>
        <p>What you choose here is remembered on this device.</p>
      </>
    ),
  }),
  page('activities', RECORDING, {
    id: 'activities-part', title: 'Get the numbers for one part of a ride', summary: 'A climb, a lap or one hour can have its own power, drift and distance.', related: ['activities-large', 'coach'],
    body: () => (
      <>
        <p class="h-lead">Open a chart large and choose one part of the activity, with the strip beneath the chart or by selecting a lap. The figures beside the chart then describe that part alone.</p>
        <p>Every measure shows its lowest, highest and average for the part. <b>More</b> adds the figures below. Some of them mean little over a short time, so each appears only when the part is long enough and the recording has what it needs.</p>
        <Table head={['Number', 'When it appears']} rows={[
          [metricNames().power, 'The part lasts 20 minutes or more. The figure is the steady power that the changing power of the part was worth.'],
          ['Heart-rate drift', 'The part holds half an hour or more of steady pedaling after the ride’s first ten minutes. Drift is how much your heart rate rose in the second half for the same power. It is never shown for a fitness test.'],
          ['Watts per heartbeat', 'The part lasts 10 minutes or more. The figure is the power you produced for each heartbeat.'],
          ['Work done', 'The part lasts a minute or more. Work is the energy you put through the pedals.'],
          ['Distance and climb', 'The recording has distance and height for the part.'],
        ]} />
        <Sec>Ask the coach about the part</Sec>
        <p>If you have connected an AI service in Settings, the <b>Coach</b> can answer a question about the part of the ride on the screen. Nothing is sent until you ask. The last answer is kept with the activity, so it is there when you come back.</p>
      </>
    ),
  }),
  page('activities', PARTS, {
    id: 'activities-zones', title: 'Read the time in each zone', summary: 'Power, heart rate and breathing can each put the same ride in different zones.', related: ['activities-laps', 'progress-zones'],
    body: () => (
      <>
        <p class="h-lead"><b>Time in zone</b> shows how long you spent in each of your zones. Zones are bands of effort, numbered from 1, the easiest. The key beneath the bars gives the name of each.</p>
        <p>Power zones and heart-rate zones stand side by side when the ride has both. Breathing zones join them for a ride with a breathing sensor, once you have breathing zones set. Any stretch where the breathing sensor stopped giving new readings is left out.</p>
        <Sec>Why power and heart rate disagree</Sec>
        <p>Your heart rate takes a minute or two to respond to a change in effort. A hard effort of 30 seconds is over before your heart rate has risen, so it adds time to a high power zone and little or none to the matching heart-rate zone. On a ride with many short efforts, expect more time in the high power zones. On a long, steady ride, the two agree more closely.</p>
        <Sec>When the time does not add up to the whole ride</Sec>
        <p>A line such as “12:48 of 30:38 with heart rate” means that the sensor covered only part of the activity. It may have been put on late, or have lost its connection. The bars then describe only the part that was covered.</p>
      </>
    ),
  }),
  page('activities', PARTS, {
    id: 'activities-laps', title: 'Read the laps of a ride', summary: 'Each lap is a bar with its average, its zone and its percentage of your FTP.', related: ['activities-sets', 'activities-zones'],
    body: () => (
      <>
        <p class="h-lead"><b>Laps and intervals</b> lists the parts a ride was divided into, in order. A lap begins when you press the lap button, or when a bike computer moves to the next step of a workout.</p>
        <Table head={['On each row', 'What it shows']} rows={[
          ['The bar', 'The length of the bar is the lap’s average power, and its color is the zone that power falls in. A ride without power uses average heart rate.'],
          ['The upright tick', 'The tick marks your FTP, or your threshold heart rate when the ride has no power. FTP is the highest power you can hold in a steady state, and threshold heart rate is your heart rate at that power.'],
          ['The percentage', 'The lap’s average is given as a percentage of the figure at the tick. At 100% you rode the lap at your FTP.'],
        ]} />
        <p>On a phone, a small square at the start of the row takes the place of the bar, so that the table fits the screen. Its color is the zone, in the same colors as Time in zone.</p>
        <Sec>Laps called Work and Recovery</Sec>
        <p>On a ride that came through Intervals.icu, some laps have names such as “Work” and “Recovery”. Intervals.icu gives those names by looking at the recording, without knowing what you had planned. A lap called Recovery can therefore sit in zone 3, if you kept riding firmly between two harder efforts. Trust the zone color and the percentage before the name.</p>
      </>
    ),
  }),
  page('activities', PARTS, {
    id: 'activities-sets', title: 'Read a strength or mobility session', summary: 'Each lap takes the name of the exercise it was, when the laps match the session.', related: ['activities-laps', 'activities-verdicts'],
    body: () => (
      <>
        <p class="h-lead">For a strength or mobility session, the table of laps is called <b>Sets and rests</b>. When the laps match the steps of the session, each has the name of what you did.</p>
        <p>Examples of the names are “Goblet squat, set 2 of 3”, “Pigeon, left side”, “Rest” and “In position”. Heart rate is given for each, where your watch recorded it.</p>
        <Sec>When laps have numbers instead of names</Sec>
        <Table head={['What happened', 'What the table shows']} rows={[
          ['There is one lap for every step', 'Every lap has the name of its step.'],
          ['There is an extra last lap of a few seconds', 'The names still appear. The short lap is only the watch closing the recording, so it is ignored.'],
          ['A press of the lap button was missed or doubled', 'The laps are numbered, and the page says why. From that point on, names could be attached to the wrong exercise.'],
        ]} />
        <p>To have the names next time, press the lap button once at the end of each set. Rests with a set length are timed for you, so they need no press.</p>
        <Note title="Everything else still counts">Whether the laps are named or numbered makes no difference to the rest of the activity. Its time, its heart rate and its load are the same, and the session is still marked as done.</Note>
      </>
    ),
  }),
  page('activities', PARTS, {
    id: 'activities-breathing', title: 'See your breathing during a ride', summary: 'The chart shows how much air you breathed and how often you took a breath.', related: ['activities-breathing-stops', 'riding-breathing'],
    body: () => (
      <>
        <p class="h-lead">A ride with a breathing sensor has a <b>Breathing</b> chart beneath power and heart rate. It has two lines, each with its own scale.</p>
        <Table head={['On the chart', 'What it is']} rows={[
          ['The main line', 'The main line is your ventilation, the liters of air you breathe each minute. It is averaged over 30 seconds so that it can be read.'],
          ['The thinner line', 'The thinner line is your breathing rate, the number of breaths you take each minute. Its scale is at the right.'],
          ['The pointer’s reading', 'You read both figures for the moment you point at, and the size of each breath.'],
        ]} />
        <p>Rides recorded in {APP_SHORT_NAME}’s ride player show their breathing on all your devices. Rides recorded on a bike computer show it too, when the bike computer has the sensor maker’s data field, which is a small add-on for its screens. <b>About this activity</b> names the sensor, or says “through your bike computer”.</p>
        <Sec>“At least” beside a breathing rate</Sec>
        <p>A sensor can have a highest rate that it is able to count. {APP_SHORT_NAME} recognizes this from the ride: the rate stays at one exact value for a long time at the hardest part, and never goes higher. That value is then shown as “at least”, because you may have been breathing faster.</p>
        <Sec>Details for solving a problem</Sec>
        <p><b>Breathing sensor details</b>, near the bottom of the page, holds the messages the sensor sent during a ride in the ride player. It is on the device you rode with. Its Copy button lets you send them to us if something needs looking into.</p>
      </>
    ),
  }),
  page('activities', PARTS, {
    id: 'activities-breathing-stops', title: 'When breathing stops part-way through a ride', summary: 'Why a bike computer can repeat the last reading, and how to get new ones.', related: ['activities-breathing', 'riding-sensor'],
    body: () => (
      <>
        <p class="h-lead">If a breathing sensor loses its connection to your bike computer during a ride, the bike computer can go on recording the last number it received. {APP_SHORT_NAME} notices this and uses only the breathing from before it.</p>
        <p>The chart stops at the moment it happened, with a note such as “Breathing stopped at 0:24”. The repeated number is left out of your time in breathing zones, and out of anything {APP_SHORT_NAME} learns about your breathing. The power, the heart rate and everything else in the ride are not affected.</p>
        <Sec>Getting the sensor connected again</Sec>
        <p>These two steps are for a Garmin Edge bike computer that shows the sensor maker’s data field.</p>
        <Steps>
          <Step title="Before you ride, turn off automatic pause">On the Edge, open the settings of the ride profile you use, and turn automatic pause off for it.</Step>
          <Step title="During a ride, restart the Edge if the number stops changing">Turn the Edge off and on again. The data field then connects to the sensor again.</Step>
        </Steps>
        <Note title="In the ride player">When you ride indoors with {APP_SHORT_NAME}, the ride player looks after the connection itself. It tries to wake the sensor, and tells you if that does not work.</Note>
      </>
    ),
  }),

  // ---- Progress: the cards and charts that moved to the Lab ----------------------------------------------------------
  page('progress', FIND, {
    id: 'progress-where', title: 'Where each chart from Progress is now', summary: 'Every chart that was on the Progress page has a tile in the Lab.', related: ['insights', 'progress-periods'],
    body: () => (
      <>
        <p class="h-lead">The menu has Insights and the Lab where Progress used to be. An old link to Progress opens the fitness chart, which is the first tile in the Lab.</p>
        <Table head={['What you are looking for', 'The tile that has it']} rows={[
          ['Fitness, fatigue and form', 'Open Fitness Big Picture.'],
          ['Your numbers now and before', 'Open Key numbers.'],
          ['Weekly load', 'Open Weekly load against the plan.'],
          ['Watts per heartbeat and heart-rate drift', 'Open Aerobic efficiency.'],
          ['Monthly totals and the grid of days', 'Open Totals, month by month.'],
          ['Tests, your goal, strength and other training', 'Open Fitness tests.'],
          ['Time in zones', 'Open Zones.'],
          ['Your best power', 'Open The power curve, or Records.'],
          ['Power late in a ride', 'Open Durability.'],
          ['Sleep, HRV, resting heart rate, and the morning after', 'Open Recovery.'],
          ['Weight', 'Open Weight and power to weight.'],
          ['Breathing thresholds', 'Open Breathing across the season.'],
          ['Whether you have improved', 'Open Have I improved?'],
          ['Your best heart-rate figures', 'Open Records, and choose Heart rate.'],
          ['The coach’s summary', 'Look at the top of Insights.'],
        ]} />
        <p>You can also type a word such as “sleep” in the search box at the top of the Lab. The star on a tile pins it to the top of the page, so that the charts you use most come first.</p>
      </>
    ),
  }),
  page('progress', FIND, {
    id: 'progress-periods', title: 'Choose the period, and read a chart', summary: 'What the period changes, and what a touch on a chart does.', related: ['progress-where', 'export-history'],
    body: () => (
      <>
        <p class="h-lead">Every chart in the Lab covers a period that you choose at the top. The choice is remembered.</p>
        <Table head={['Where you are', 'The periods you can choose']} rows={[
          ['Most charts in the Lab', 'You can choose 4 weeks, 3 months, 6 months, 1 year, all your history, your present plan, or two dates of your own. One choice serves all these charts, and Insights.'],
          ['The tiles that hold cards from Progress', 'You can choose 6 weeks, 3 months, 6 months, a year or everything. One choice serves all these cards.'],
        ]} />
        <Sec>Reading a chart</Sec>
        <Table head={['What you do', 'What happens']} rows={[
          ['Move a pointer or finger across the chart', 'The values for that day or week are read out.'],
          ['Select the chart again when the reading ends in ›', 'That week opens on the Calendar, or that ride’s page opens.'],
          ['Select How to read this', 'An explanation opens of what the chart shows and how its figures are worked out. Select it again to close it.'],
          ['Select the arrows in the corner', 'The chart opens large. A chart of a single measure can then have others added to it.'],
        ]} />
        <p>Each card begins with a line of its main figures for the period, so you can read them without studying the chart.</p>
        <Note title="When a chart begins later than the period">The charts can only show activities that are on this device. To bring in older ones, open Settings, History.</Note>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-fitness', title: 'Read the fitness chart', summary: 'Fitness, fatigue and form over time, and where your plan will take them.', related: ['progress-overlays', 'numbers'],
    body: () => {
      const { much, building, fresh, top } = fixedNumbers().form;
      return (
        <>
          <p class="h-lead">Fitness Big Picture shows how much training you are used to, how tired it has left you, and how fresh you are as a result.</p>
          <Shot name="progress" alt="Fitness Big Picture: the fitness chart in the Lab" />
          <Table head={['Line', 'What it tells you']} rows={[
            ['Fitness', `Fitness is your average daily ${midSentence(metricNames().load)} over about the last six weeks. It rises slowly while you train consistently.`],
            ['Fatigue', `Fatigue is your average daily ${midSentence(metricNames().load)} over about the last week. It rises quickly after hard days and falls quickly with rest.`],
            ['Form', 'Form is fitness minus fatigue. It is negative while your training is building, and positive when you are rested.'],
          ]} />
          <Sec>The shaded bands behind form</Sec>
          <Table head={['Name', 'Form', 'What it means']} rows={[
            ['Fresh', `+${fresh} to +${top}`, 'You are rested. Aim for this range on the day of an event.'],
            ['Balanced', `−${-building} to +${fresh}`, 'Your training and your recovery are in balance, as in a recovery week.'],
            ['Building', `Between −${-much} and −${-building}`, 'Your training is raising your fitness at a rate you can absorb.'],
            ['Too much', `−${-much} or lower`, 'You are doing more than you can absorb. An easier week is due.'],
          ]} />
          <Sec>The days ahead</Sec>
          <p>After today, dashed lines carry all three forward over the sessions on your calendar. They show where you will be if you do them as planned.</p>
          <p>The line above the chart gives the figures for the day under your pointer, or for today. It also gives the lowest and highest fitness in the period, and how much fitness has changed.</p>
        </>
      );
    },
  }),
  page('progress', FITTER, {
    id: 'progress-overlays', title: 'Compare fitness with sleep, HRV and other readings', summary: 'The chips beneath the fitness chart add other measures to the same days.', related: ['progress-fitness', 'progress-recovery'],
    body: () => (
      <>
        <p class="h-lead">Beneath the fitness chart is a row of chips, one for each measure. Select a chip to add that measure to the chart, and select it again to remove it. Up to six can show at once.</p>
        <Table head={['Chip', 'What it adds']} rows={[
          [`Daily ${midSentence(metricNames().load)}`, 'A bar shows the load of each day. The load planned for the days ahead has a dotted outline.'],
          ['Readiness', 'Readiness is a score out of 100 for how ready you were to train. It is worked out for past days in the same way as today’s, and it begins once there is a week of mornings to compare with.'],
          ['HRV', 'Heart-rate variability is the small variation in time between heartbeats, measured overnight.'],
          ['Sleep, Resting HR, Weight', 'The readings come from your watch, ring or scales.'],
          ['Watts per heartbeat', 'Each figure is the power you produced for each heartbeat on a steady ride.'],
          ['Drift', 'Drift is how much your heart rate rose in the second half of a steady ride for the same power.'],
        ]} />
        <Sec>Reading several lines together</Sec>
        <p>Fitness, fatigue and form share the scale at the left. Every other line has a scale of its own, so compare the shapes of the lines and not their heights. The line above the chart gives the real figure of each for any day you point at. Readiness always uses a scale from 0 to 100, and its bands are shaded when those of form are off.</p>
        <p>A chip is gray when the period has too little data for it. At least one of fitness, fatigue and form always stays on.</p>
        <Note kind="tip" title="From Today">Select a reading under your readiness on Today, or the fitness tile, to open this chart with that measure already added.</Note>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-key', title: 'See what has changed over a period', summary: 'Key numbers sets each of your figures now beside the figure at the start.', related: ['progress-improved', 'progress-fitness'],
    body: () => (
      <>
        <p class="h-lead">Key numbers lists each of your figures as it is now and as it was at the start of the period. It gives the change between them, and a small line showing the trend. Choose another period and the comparison moves with it.</p>
        <Sec>When a change is green</Sec>
        <p>A change is green only when the figure moved the way training is meant to move it.</p>
        <Table head={['Figures', 'When the change is green']} rows={[
          ['Fitness, FTP, watts per kilogram, HRV, sleep and watts per heartbeat', 'The change is green when the figure went up.'],
          ['Resting heart rate and heart-rate drift', 'The change is green when the figure went down.'],
          ['Fatigue, form, load and weight', 'The change is never colored, because more or less of these can be right at different times.'],
          ['Blood oxygen, steps, body fat, and your device’s own VO2max figure', 'The change is never colored. These are listed when your watch, ring or scales provide them.'],
        ]} />
        <Sec>What is averaged</Sec>
        <p>HRV, resting heart rate, sleep and weight vary from day to day, so each is an average of seven days. Watts per heartbeat and drift are each an average of your last five steady rides.</p>
        <p>A dash means that there is nothing to compare with, because the start of the period is before the history on this device. Select a row to open that measure large.</p>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-improved', title: 'Have I improved?', summary: 'A plain answer, from four kinds of evidence in your own rides.', related: ['progress-repeats', 'progress-durability'],
    body: () => (
      <>
        <p class="h-lead">This chart answers the question in words. It sets the period you chose against the same length of time just before it.</p>
        <Table head={['The evidence', 'What is compared']} rows={[
          ['Power you can hold', 'The average of your three best rides is compared, at each length of effort.'],
          ['What the same work costs', 'Your heart rate at the same power is compared, from steady riding only.'],
          ['How you last', 'Your best 20 minutes after an hour’s worth of work is compared with your best 20 minutes before it.'],
          ['The same thing, done again', 'The watts you produced for each heartbeat are compared, on workouts and rides you have repeated.'],
        ]} />
        <p>Each has the figure before, the figure now and the change between them.</p>
        <Sec>How large a change must be to count</Sec>
        <p>Your power and heart rate differ a little from one ride to the next, even when your fitness has not changed. <b>Counts beyond</b> is the size a change must pass before it is called improved or slipped. {APP_SHORT_NAME} works it out from how much your own efforts vary and how many there are. A smaller change could be chance, so it is called Held.</p>
        <p>Evidence with too few efforts says what it needs, and is left out of the answer. If your history does not reach a full period further back, the later half of the time is set against the earlier half, and the page says so.</p>
        <Sec>Seeing the chart behind each answer</Sec>
        <p>On a computer, an iPad, or a phone held on its side, choose a line to see its chart beside the list. On an upright phone, press <b>Show the chart</b>.</p>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-repeats', title: 'Compare two rides of the same kind', summary: 'See every attempt at a workout, and display two of them over each other.', related: ['progress-improved', 'activities-recording'],
    body: () => (
      <>
        <p class="h-lead">Repeating a ride is one of the clearest ways to see a change in your fitness. <b>Every repeated workout and ride</b>, at the foot of “Have I improved?”, lists what you have done more than once.</p>
        <Steps>
          <Step title="Choose what to compare">Pick something you have repeated, or start from one ride. {APP_SHORT_NAME} then puts forward the rides to compare it with.</Step>
          <Step title="Look at every attempt">The attempts are listed in order, with the power and the heart rate of each.</Step>
          <Step title="Display two over each other">The two rides are drawn together from their starts, so you can compare them minute by minute.</Step>
        </Steps>
        <p>When the two power lines lie together and the later ride’s heart rate is lower, the same work cost your heart less. That is an improvement in fitness.</p>
        <Sec>Which rides count as the same</Sec>
        <Table head={['Two rides match', 'Why']} rows={[
          ['When your calendar ties both to one workout', 'You did the same session, so the comparison is a fair one.'],
          ['When they are alike in place, length and effort', 'You rode much the same ride, even with no workout.'],
          ['Never by their names alone', 'A bike computer often gives every ride from one town the same name.'],
        ]} />
        <Note kind="tip" title="From a ride’s own page">When there are rides to compare with, the page has a button such as <b>Compare with the 4 rides like this</b>.</Note>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-aerobic', title: 'Watts per heartbeat and heart-rate drift', summary: 'Two signs of endurance fitness, taken from your steady rides.', related: ['progress-improved', 'progress-fitness'],
    body: () => (
      <>
        <p class="h-lead">Aerobic efficiency has two charts on the same dates. Both use only steady rides of an hour or more that have power and heart rate.</p>
        <Table head={['Chart', 'What it shows', 'What improvement looks like']} rows={[
          ['Watts per heartbeat', `${metricNames().power} is divided by average heart rate, which gives the power you produce for each heartbeat.`, 'The line rises over months. Your heart is doing less work for the same power.'],
          ['Heart-rate drift', 'Drift is how much your heart rate rose in the second half of the ride for the same power.', 'The line falls. Under 5% on a long ride is a sign of good endurance fitness.'],
        ]} />
        <p>Each dot is one ride. The line is the average of your last five, and it is the line to follow. Select a dot to open its ride.</p>
        <Sec>Why one ride says little</Sec>
        <p>Heat, a poor night’s sleep, caffeine and the start of an illness can all raise your heart rate on a given day. A single ride can therefore look worse, or better, than your fitness really is. A change that lasts for several weeks means something.</p>
        <Sec>If the chart is empty</Sec>
        <p>It needs at least two steady rides in the period. Hard workouts, short rides and rides with long stops are not used, because heart rate and power do not settle long enough to be compared. An endurance ride of an hour or more at an even effort gives it a dot.</p>
      </>
    ),
  }),
  page('progress', FITTER, {
    id: 'progress-tests', title: 'See your tests and how your goal is going', summary: 'Every test you have ridden, and whether your FTP is rising fast enough.', related: ['ftp-verified', 'progress-key'],
    body: () => (
      <>
        <p class="h-lead">Fitness tests draws your FTP over the period, with a dot for what each test found. FTP is the highest power you can hold in a steady state.</p>
        <p>Beneath the chart is every test you have ridden, with its date and results. A ramp test and a 20-minute test each give an FTP. A ramp test also gives an estimate of your VO2max, which is the most oxygen your body can use. An STC test gives your Verified FTP, your Supra-Threshold Capacity (STC) and your recovery. A test ridden with a breathing sensor also lists your breathing thresholds. The list says whether you updated your FTP afterward.</p>
        <Sec>Your goal</Sec>
        <Table head={['If your plan’s goal is', 'What you see']} rows={[
          ['An FTP target', 'The target is a line across the chart, and a dashed line runs to it from today. The dashed line shows what is needed. It is not a prediction.'],
          ['An event', 'You see the days left, and your fitness and form carried forward to the day.'],
          ['Weekly hours', 'You see your hours each week against the target.'],
          ['A weight', 'You see your weight against the target.'],
          ['VO2max', 'You see your estimates over time.'],
        ]} />
        <p>For an FTP target, the card says how many watts are still needed and how many that is a week. It gives your own rate over the last twelve weeks beside it. <b>Ahead</b>, <b>on track</b> or <b>behind</b> compares the two. The word appears once you have had at least two FTP values in the last sixteen weeks.</p>
      </>
    ),
  }),
  page('progress', ZONES, {
    id: 'progress-zones', title: 'Where your riding time goes', summary: 'Your time in each zone, week by week, and whether it is a good mix.', related: ['progress-zones-plan', 'activities-zones'],
    body: () => (
      <>
        <p class="h-lead">The Zones chart shows how much of your riding was easy and how much was hard. Each column is a week. Each row is a level of effort, with the hardest at the top. The brighter a cell, the more time you spent there.</p>
        <Table head={['Your choice', 'What it does']} rows={[
          ['Power, Heart rate or Breathing', 'Your time is sorted by the measure you choose. Breathing is offered once a test has found both of your breathing thresholds.'],
          ['Every 10 watts, or By zone', 'You choose how finely power is divided. The line for your FTP follows its value in each week.'],
          ['The gold bar at the top', 'The bar sets the weeks measured: 1, 4 or 8 weeks, or the whole period. Press a week in the grid to end them there.'],
        ]} />
        <p>The bars at the right add up the weeks measured. The outline on each is the same number of weeks just before them.</p>
        <Sec>What a good mix looks like</Sec>
        <p>Most riders improve best when most of their time is easy and a little of it is hard. This is called a <b>polarized</b> mix. {APP_SHORT_NAME} uses the word when at least three quarters of your time is in zones 1 and 2, at least 5% is in zone 4 and above, and zone 3 has less time than zone 4 and above.</p>
        <p>Many cyclists call zone 3 the gray zone. It is hard enough to tire you, but not hard enough to raise the most power you are able to produce. If week after week is bright in zone 3, ride your easy days more gently.</p>
      </>
    ),
  }),
  page('progress', ZONES, {
    id: 'progress-zones-plan', title: 'Compare your riding with your plan', summary: 'Whether you rode the mix your calendar asked for, and which rides made it up.', related: ['progress-zones', 'progress-load'],
    body: () => (
      <>
        <p class="h-lead">Two parts of the Zones chart look closer at the weeks you chose with the gold bar. One compares them with your calendar. The other shows the rides behind the time in any one zone.</p>
        <Sec>Against my plan</Sec>
        <p>The planned rides on your calendar are divided into kinds of work, such as endurance, tempo and threshold. So is what you rode. Each kind is given in hours and as a share of the total. A difference of 2.5 points or more is marked. For example, a plan that asked for 80% endurance against 74% ridden is 6 points short.</p>
        <p>If your calendar had rides in only some of the weeks measured, compare the shares and not the hours. This part needs Power or Heart rate, because a plan is not written in breathing zones.</p>
        <Sec>What made up this time</Sec>
        <p>Choose a zone to see how your time there was built.</p>
        <Table head={['What you see', 'What it tells you']} rows={[
          ['The time', 'You spent this long in the zone in the weeks measured.'],
          ['The longest unbroken stretch', 'You never stayed in the zone longer than this at one time. Power is averaged over 30 seconds, so a brief change does not break it.'],
          ['Your heart rate while in it', 'Your average heart rate there shows how hard the zone is for you.'],
          ['The rides', 'The time came from the rides listed here. Select one to open it.'],
        ]} />
      </>
    ),
  }),
  page('progress', ZONES, {
    id: 'progress-zones-right', title: 'Check that your zones agree', summary: 'Whether your power zones and heart-rate zones name the same effort.', related: ['progress-zones-boundaries', 'ftp-verified'],
    body: () => (
      <>
        <p class="h-lead">Your power zones and your heart-rate zones should give the same number to the same steady effort. <b>Are my zones right?</b>, on the Zones chart, checks this from your own riding.</p>
        <p>It takes the steady efforts from your rides, sorts them by power zone and averages them. The blue steps are your power zones. The red line over each step is your average heart rate, which climbs and then levels off. The colored bands are your heart-rate zones.</p>
        <Table head={['Where the red line levels off', 'What it means']} rows={[
          ['Inside the band with the same number', 'The zones match. Anywhere inside the band is right, not only the top.'],
          ['Within 5 beats of that band', 'The zones are close.'],
          ['Further away', 'The zones disagree. A fitness test can show which of the two needs changing.'],
        ]} />
        <Sec>Which riding is used</Sec>
        <p>A steady effort is three minutes or more in one power zone. A lapse of up to 30 seconds is allowed, and power may pass the edge of the zone by 3% of your FTP. The effort must begin in the first 90 minutes of a ride, because heart rate tends to rise late in long rides. Your heart rate is read from two minutes in, once it has had time to respond.</p>
        <p>A zone needs five steady efforts before it is judged. Zones above threshold are not judged here, because efforts there are too short for heart rate to settle. Your tests are the evidence for those.</p>
        <p>This check looks back from today, over 12 weeks unless you choose another length. It always uses your zones as they are set now, whatever period the rest of the page shows.</p>
      </>
    ),
  }),
  page('progress', ZONES, {
    id: 'progress-zones-boundaries', title: 'Find which zone boundary is out', summary: 'The exact gap at the top of each zone, from the same steady efforts.', related: ['progress-zones-right', 'settings'],
    body: () => (
      <>
        <p class="h-lead">If your zones do not agree, open <b>The exact gap at each boundary</b> on the Zones chart. It shows how many beats apart your power zones and heart-rate zones are, at the top of each zone.</p>
        <p>Each dot is one steady effort from a ride. The further right it is, the more power you held, and the higher it is, the faster your heart was beating once it settled. A line runs through the dots. It answers one question: when you hold this power steadily, what does your heart rate settle at?</p>
        <Table head={['What to look at', 'How to read it']} rows={[
          ['A ringed number on the line', 'The number is your heart rate at the top of a power zone. If your zones agree, it sits on the edge between two heart-rate bands: the top of power zone 2 meets the top of heart-rate zone 2.'],
          ['A ringed number well inside a band', 'The two boundaries disagree. The figure beside it gives the gap in beats.'],
          ['Your breathing thresholds', 'If a test with a breathing sensor has found them, they are set beside the boundaries as a second opinion.'],
        ]} />
        <Sec>What to do about a gap</Sec>
        <p>The page can show that two boundaries disagree. It cannot tell which of the two is wrong. A fitness test settles that, because it measures your power and your heart rate at the same effort. Once you know, change the zones in Settings, Thresholds and zones.</p>
        <p>With too few efforts near a boundary, the reading is marked tentative, or no line is drawn. Steady blocks of three minutes or more at different efforts will fill it in.</p>
      </>
    ),
  }),
  page('progress', RIDING, {
    id: 'progress-power', title: 'Read your power curve', summary: 'The most power you have held for every length of effort.', related: ['progress-records', 'progress-weight'],
    body: () => (
      <>
        <p class="h-lead">The power curve shows the highest average power you have held for every length of effort, from one second to two hours. It shows at a glance whether your strength is in short efforts, long ones, or both.</p>
        <Table head={['On the chart', 'What it is']} rows={[
          ['The colored line', 'The line in color is your best in the period you chose.'],
          ['The two gray lines', 'One gray line is your best in the period before, and the other is your best in your whole history.'],
          ['The dotted line', 'The line is what your best efforts of 2 to 30 minutes predict for the lengths between.'],
          ['The strip beneath', 'The strip shows how long ago each best was set. A dim part is an old best.'],
        ]} />
        <p>Move across the chart to read any length. <b>Watts per kilo</b> divides the power by your body weight, which is the fairer figure for climbing.</p>
        <Sec>What to look for</Sec>
        <p>Where the colored line meets the gray one for your whole history, this period holds your best ever. Where it falls below the dotted line, you have probably not made a full effort of that length lately. A low figure there may mean only that you have not tried, and not that you are weak at it.</p>
        <Sec>The first time you open it</Sec>
        <p>{APP_SHORT_NAME} reads the power of each ride, newest first, and says how far it has got. If you use Intervals.icu, some of your rides may be fetched from there. After that the curve is kept on this device and opens at once.</p>
      </>
    ),
  }),
  page('progress', RIDING, {
    id: 'progress-records', title: 'See your records', summary: 'Your best power, longest rides, biggest weeks and highest heart rate.', related: ['progress-power', 'activities-list'],
    body: () => (
      <>
        <p class="h-lead">Records sets the best you have ever done beside your best in the period you chose, and shows how close the two are.</p>
        <Table head={['Group', 'What is in it']} rows={[
          ['Power', 'Your best average power is listed for 5 and 15 seconds, and for 1, 5, 20 and 60 minutes.'],
          ['Rides', 'Your longest ride by distance and by time is followed by your most climbing, fastest ride, top speed outdoors and indoors, biggest load and most work.'],
          ['Weeks and months', 'Your biggest week and month are listed with your longest run of days in a row with a ride.'],
          ['Heart rate', 'The highest heart rate you held is listed for 1, 5, 20 and 60 minutes, with the highest you reached.'],
        ]} />
        <p>Choose a row to see the best of each week or month. A bar is gold where it was a record when you set it.</p>
        <Sec>What counts as a record</Sec>
        <Table head={['Record', 'The rule']} rows={[
          ['Distance, climbing and speed', 'Only outdoor rides count, because an indoor trainer can only work these out approximately. Indoor top speed has a row of its own.'],
          ['Fastest ride', 'The average speed of the whole ride counts, on outdoor rides of 20 miles (32 km) or more.'],
          ['Top speed', 'You must hold the speed for three seconds, so that a brief GPS error cannot set a record. Top speed is read from the recordings kept on this device.'],
        ]} />
        <Note title="Riding without a power meter">The Heart rate group needs only a heart-rate sensor. A group with nothing to show is left out.</Note>
      </>
    ),
  }),
  page('progress', RIDING, {
    id: 'progress-durability', title: 'How your power holds late in a ride', summary: 'The share of your fresh power you still have after an hour’s worth of work.', related: ['progress-power', 'progress-improved'],
    body: () => (
      <>
        <p class="h-lead">Durability compares your best power late in a ride with your best power earlier in the same ride. Two riders with the same FTP can differ a great deal here, and it often decides a long event.</p>
        <Sec>When “late” begins</Sec>
        <p>Late begins once you have done as much work as an hour at your FTP. Work is measured in kilojoules, and an hour at your FTP is your FTP in watts multiplied by 3.6. For an FTP of 250 watts, that is 900 kilojoules. The point is therefore set by your own fitness, and is not the same for every rider.</p>
        <Table head={['On the chart', 'What it shows']} rows={[
          ['The dial', 'The dial shows how much of your fresh power you still held, averaged over your rides. The mark is at 90%: a rider who holds that much loses very little.'],
          ['Each bar', 'Each bar is one ride. Green is 90% or more, gold is 80 to 89%, and red is less.'],
          ['1, 5, 10 or 20 minutes', 'You choose the length of effort to compare.'],
          ['By length', 'All four lengths stand side by side, so you can see where you lose the most.'],
        ]} />
        <p>The dial needs at least three rides with a hard effort of that length on both sides of the point. Until then, the page says how many it has. When you first open the chart, your rides may still be being read to find their late efforts.</p>
        <Note title="A fair reading needs a hard effort late">The chart uses the efforts you actually made. If you never ride hard late in a ride, your power there will look lower than it could be.</Note>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-load', title: 'Compare each week’s load with your plan', summary: 'What you did each week, what was planned, and how fast it is rising.', related: ['progress-fitness', 'plan'],
    body: () => (
      <>
        <p class="h-lead">Weekly load against the plan has a bar for each week. {metricNames().load} is one number for how much training took out of you, and the bar adds up every session of the week.</p>
        <p>Each bar is divided by kind of session: rides, strength, walks, runs and mobility. With <b>vs planned</b> on, a dashed outline behind the bar shows what your calendar had for that week. Select a week to open it on the Calendar.</p>
        <Table head={['In the line above the chart', 'What it tells you']} rows={[
          ['This week', 'The load done so far is set against the load planned for the week.'],
          ['Done vs planned', 'The percentage is how much of the planned load you did over the period. A session you did counts at the load you recorded, and a session you missed counts as nothing.'],
          ['Ramp', 'Ramp is how much your weekly load has changed, on average, from one week to the next over the last six whole weeks.'],
          ['Biggest week', 'The week named here has the highest load in the period.'],
        ]} />
        <Sec>What to look for</Sec>
        <p>A plan raises the load for a few weeks and then has an easier week, so the bars should rise and dip. A dip that was planned is part of the training. If the bars stay well under the outline for several weeks, the plan is asking for more than you have time for. Enter fewer hours under Plan, and build it again.</p>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-totals', title: 'See your months and your year', summary: 'Hours, distance and climbing each month, and a grid of every day.', related: ['progress-load', 'progress-records'],
    body: () => (
      <>
        <p class="h-lead">Totals, month by month has two cards. One adds up each month, and the other shows how regularly you train.</p>
        <Sec>Totals by month</Sec>
        <p>For each of the last twelve months you see the hours, distance, climbing and number of sessions, with the best month of each marked. Your totals for this calendar year so far are above. <b>vs last year</b> adds an outline of the same month a year earlier behind each bar. The present month is hatched, because it is not over yet.</p>
        <Sec>Consistency</Sec>
        <p>Every day of the last year is a square, and a darker square is a day with more load. An empty square is a rest day, or a day with nothing recorded. A phone shows as many recent weeks as fit. Select a day to open its week on the Calendar.</p>
        <Table head={['Box', 'What it counts']} rows={[
          ['Weeks in a row', 'You have trained in each of these weeks, up to now. A rest day never breaks the run.'],
          ['Days trained', 'You did an activity on this many days of the period.'],
          ['Longest', 'Your longest single activity in the period took this long.'],
          ['Biggest week', 'The week named here has the highest load in the period.'],
        ]} />
        <Note title="The year by kind of training">The year in days, another tile in the Lab, colors each day by what you did, such as endurance, threshold or strength.</Note>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-body', title: 'See your strength and other training', summary: 'Sessions beyond the bike each week, and the balance of your strength work.', related: ['progress-load', 'library'],
    body: () => (
      <>
        <p class="h-lead">Whole body is a card on the Fitness tests tile. It counts your strength, mobility, walking and running sessions each week. It appears once you have recorded anything other than riding.</p>
        <Sec>The balance of your strength work</Sec>
        <p>The card divides the strength work of the period into four groups. They have the same meanings as the <b>Includes</b> filter in the Library.</p>
        <Table head={['Group', 'What it covers']} rows={[
          ['Push', 'You push a weight, or your body, away from you.'],
          ['Pull', 'You pull a weight, or your body, toward you.'],
          ['Posterior chain', 'You work the muscles along the back of your body, with deadlifts, swings, hip thrusts, bridges and other movements that bend at the hips.'],
          ['Trunk', 'You work the muscles around your middle, which hold you steady on the bike.'],
        ]} />
        <p>The work is called balanced when no group has less than 20% of it. Otherwise the card names the group you have done least of, so that you can pick a session that includes it.</p>
        <p>The balance counts only the strength sessions that {APP_SHORT_NAME} can match to one in the Library or to one of your own, because it needs to know the exercises. The card says how many could not be matched. The balance appears once there are four sessions to judge.</p>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-recovery', title: 'Read your recovery', summary: 'Your mornings against your own normal, and what each kind of day does to them.', related: ['progress-overlays', 'today'],
    body: () => (
      <>
        <p class="h-lead">Recovery shows what your watch or ring measured overnight, against what is normal for you. A higher HRV and a lower resting heart rate than your normal are signs that you have recovered. HRV is heart-rate variability, the small variation in time between heartbeats.</p>
        <Table head={['On the chart', 'What it is']} rows={[
          ['A dot, or a bar for sleep', 'Each dot or bar is one morning’s reading.'],
          ['The line', 'The line is the average of the seven days up to that morning.'],
          ['The shaded band', 'The band is your own normal range, from the 28 mornings before. It needs seven mornings to begin.'],
          ['An orange reading', 'This morning was outside your normal in the direction that usually means strain.'],
          ['The gold bars at the foot', 'The bars are the load of each day, so you can see what came before a change.'],
        ]} />
        <p>One orange morning means little. Two or three in a row are a common sign of tiredness, poor sleep or the start of an illness. Days you marked as not being real measurements are left out.</p>
        <Sec>The morning after</Sec>
        <p>A table beneath shows how your readings differ on the mornings after a hard ride or run, a long ride, strength, a run and a rest day. Each is compared with your average morning in the period. It says how many mornings each row rests on, and a kind of day needs three to be listed. Trust a row with many mornings before one with few.</p>
        <p>{APP_SHORT_NAME} uses the same evidence when it decides how far apart to place the hard days in your plan.</p>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-weight', title: 'Weight and power to weight', summary: 'What changed your watts per kilogram, and what another weight would mean.', related: ['progress-power', 'progress-key'],
    body: () => (
      <>
        <p class="h-lead">Power to weight is your FTP divided by your body weight, in watts per kilogram. It matters most on climbs, where a heavier rider needs more power to go at the same speed. This chart needs your weight, from your scales or typed in.</p>
        <Sec>What moved the figure</Sec>
        <p>The first sentence divides the change over the period into two parts: how much came from your FTP and how much from your weight. The two add up to the whole change. Your weight here is an average of seven days, because a single weighing can differ by a kilogram or more with food and water.</p>
        <Sec>Your power curve, per kilo</Sec>
        <p>This gives your best power at each length of effort, divided by your weight at the time. It covers this period, the one before, and your best ever. A ride counts when you weighed yourself in the two weeks before it.</p>
        <Sec>At a different weight</Sec>
        <p>A slider runs from your weight now to your goal, or a little either side if you have no goal. It gives your watts per kilogram at that weight with today’s power, and the time it would take you to ride a climb at your FTP. You can choose the climb.</p>
        <p>The climbing time is worked out from physics. What is assumed, such as the weight of the bike and no wind, is written beneath it. Nothing is taken from other riders. It also assumes that you keep the same power, which is reasonable for a small change of weight and not for a large or fast one.</p>
      </>
    ),
  }),
  page('progress', WEEKS, {
    id: 'progress-breathing', title: 'Your breathing over a season', summary: 'How your breathing thresholds move, and how easy endurance riding is becoming.', related: ['activities-breathing', 'progress-tests'],
    body: () => (
      <>
        <p class="h-lead">Breathing across the season is for riders with a breathing sensor. It follows your two breathing thresholds from one test to the next, and how much air you need for easy riding.</p>
        <p>Your breathing rises steadily as you ride harder, and then rises more steeply at two points. The first point marks the top of easy endurance riding, which you can continue for hours. The second marks the hardest effort you can sustain.</p>
        <Table head={['On the page', 'What it shows']} rows={[
          ['Your zones', 'Your thresholds are set against your power zones, so you can see whether the two agree.'],
          ['Both thresholds', 'The chart gives the watts at which each test found them, over the period.'],
          ['Air breathed at endurance power', 'The chart follows how much air you breathed each minute at 55 to 75% of your FTP, ride by ride.'],
          ['Breaths a minute at endurance power', 'A second chart follows how often you took a breath at the same easy effort.'],
          ['Hours in three breathing zones', 'Your time each week is divided into three: below the first threshold, between the two, and above the second.'],
        ]} />
        <Sec>What improvement looks like</Sec>
        <p>Thresholds that move to higher watts mean that you can ride harder before your breathing limits you. Fewer breaths and less air for the same easy power, over several weeks, are signs of growing endurance fitness.</p>
        <p>A ride needs at least five minutes at endurance power to be included.</p>
      </>
    ),
  }),
  page('progress', COACH, {
    id: 'progress-coach', title: 'Ask the coach about your progress', summary: 'A short written view of your charts, and answers to your questions.', related: ['progress-coach-sends', 'coach'],
    body: () => (
      <>
        <p class="h-lead">With an AI service connected in Settings, the coach writes two or three sentences on your fitness and progress, at the top of Insights. The cards from Progress that are now in the Lab each gain a line from the coach too. Without a service, none of this appears and nothing else is missing.</p>
        <Shot name="insights" alt="Insights, with a card for each question" />
        <Table head={['What you can press', 'What it does']} rows={[
          ['A ready question', 'The coach answers a question chosen to suit the data you have, such as “Am I on track for my goal?”'],
          ['Ask', 'You send a question of your own about the whole page. The answer takes the place of the summary.'],
          ['Summary', 'The summary comes back.'],
          ['Refresh', 'The coach writes the summary again.'],
          ['Ask the coach, on a card', 'You ask about that card alone. The answer stays on the card.'],
        ]} />
        <p>The last question and answer are kept on this device, for each card and for the page in each period. If no answer comes, the panel or the card says why, and nothing else changes.</p>
        <Note title="The coach’s words are always marked">Everything the coach writes has the word <b>Coach</b> beside it. It is a reading of your numbers and not a measurement.</Note>
      </>
    ),
  }),
  page('progress', COACH, {
    id: 'progress-coach-sends', title: 'What the coach is sent, and when', summary: 'Only the figures on the page go to the AI service, once after new data.', related: ['progress-coach', 'fix-ai-key'],
    body: () => (
      <>
        <p class="h-lead">The coach is sent the figures that the charts show, and never your recordings. They go from this device straight to the AI service you chose.</p>
        <Table head={['What is sent', 'What it includes']} rows={[
          ['For the summary', 'The coach receives your main figures, Key numbers, the line of figures on each card, the period, your plan and goal, and your name as it is in Settings.'],
          ['For a question about the page', 'The coach receives the same figures and your question.'],
          ['For a question about one card', 'The coach receives that card’s figures, your question, and what is switched on in the card, such as the measures added to the fitness chart.'],
        ]} />
        <Sec>When a request is made</Sec>
        <p>An AI service charges for each request, so {APP_SHORT_NAME} makes as few as it can. One request writes the summary and the line on every card together.</p>
        <p>It is made the first time you open Insights or one of those cards after something new has arrived. That can be a new activity, a new morning’s readings, a new FTP, or a session marked as done. It is also made for a period that has not been written about that day. At all other times you see the text that was kept, at once and at no cost.</p>
        <p><b>Refresh</b> makes a new request, and so does each question you ask.</p>
      </>
    ),
  }),

  // ---- Download and export -------------------------------------------------------------------------------------------
  page('export', OUT, {
    id: 'export-one', title: 'Download one workout or activity', summary: 'The Download button on its page makes a file you can use elsewhere.', related: ['export-workout-formats', 'sending-version', 'export-activity-formats'],
    body: () => (
      <>
        <p class="h-lead">Every workout’s page and every finished activity’s page has a <b>Download</b> button. You choose the kind of file, and it is saved to your device.</p>
        <Table head={['What you download', 'What you choose']} rows={[
          ['A workout to ride', 'You choose the format. A ride also lets you choose targets by power, heart rate or breathing, where the ride can use them. You also choose the trainer version or the road version. The choices begin where Send would begin, and a file for a trainer app begins on the trainer version until you choose the other.'],
          ['A finished activity', 'You choose the format. If you have trimmed or corrected the activity, you also choose between the corrected activity and the original file.'],
        ]} />
        <Sec>Where the file goes</Sec>
        <Table head={['Your device', 'What happens']} rows={[
          ['A computer', 'The file is saved in your Downloads folder, or wherever your browser saves files.'],
          ['A phone or tablet', 'The share sheet opens. Choose Save to Files, or send the file straight to another app. A finished activity is fetched first, and then you press Save the file.'],
        ]} />
        <p>A download always gives you what you picked. It does not ask where the file is going, and it leaves nothing out.</p>
        <Note title="Sending a workout to a bike computer">You may not need a file. <a href="#/help/sending">Send a session to your device</a> explains how a workout goes to {BIKE_COMPUTER_NAME}, or to another bike computer or watch.</Note>
      </>
    ),
  }),
  page('export', OUT, {
    id: 'export-many', title: 'Export many files at once', summary: 'Take a season of activities, or a set of workouts, in one folder.', related: ['export-folder', 'export-one'],
    body: () => (
      <>
        <p class="h-lead">Export makes files of as many activities and workouts as you like. It is in Settings and at the top of Activities.</p>
        <Steps>
          <Step title="Choose what to take">Choose finished activities, workouts to ride, or both.</Step>
          <Step title="Choose which ones">For activities, choose the dates. For workouts, choose from the Library with its filters, from your own workouts, or from what is on the calendar between two dates. Everything is ticked to start, so untick what you do not want.</Step>
          <Step title="Choose a format for each">For rides, choose the version too: road, trainer, or each ride’s usual. If the format cannot carry something, the page lists it. You can leave those items out or take them in a format that can.</Step>
          <Step title="Start the export">Before it starts, the page says how many items there are and roughly how large the folder will be. Keep the page open until it has finished.</Step>
        </Steps>
        <Table head={['If this happens', 'What the export does']} rows={[
          ['You press Cancel', 'The export stops and keeps what was ready.'],
          ['An item cannot be fetched', 'The export tries again. If that does not work, it lists the item as not exported and carries on with the rest.'],
          ['The device runs short of memory', 'The folders already made are kept, and you can carry on from there.'],
        ]} />
        <Sec>Activities that came from another place</Sec>
        <p>If you import a file into the place it first came from, you will have the activity twice there. When your export includes activities from a device or service, the page offers <b>Leave out activities that came from</b> it. This is off unless you tick it. An activity whose source is not known is always kept.</p>
      </>
    ),
  }),
  page('export', OUT, {
    id: 'export-folder', title: 'What is in an exported folder', summary: 'Your files, a note that explains them, and a list for a spreadsheet.', related: ['export-many', 'export-workout-formats'],
    body: () => (
      <>
        <p class="h-lead">An export is one zipped folder with the date in its name. Open it to get at the files inside, because most apps import files one at a time.</p>
        <Table head={['In the folder', 'What you find']} rows={[
          ['The files', 'There is one file for each activity or workout, named by its date, name and kind. An example is “2026-11-08 Lovettsville ride.fit”.'],
          ['Read me first', 'A note says what is in the folder, which format each kind is in, where each kind of file can go, and where each activity came from. It also lists anything that was left out, and why.'],
          ['List of everything', 'Any spreadsheet can open this list, which has one row for each file.'],
        ]} />
        <Sec>The columns of the list</Sec>
        <p>Each row has the item’s date, name, kind and length, where it came from, the name of its file and how the file was made. It also has the load and the intensity in both families of metrics, and the power for activities:</p>
        <Facts items={[
          { title: 'Antogo’s metrics', text: 'The columns are Effective Load, Effective Power and Effective Intensity.' },
          { title: 'Conventional metrics', text: 'The columns are Training load, Weighted power and Intensity.' },
        ]} />
        <Note title="A very large export">It is split into numbered folders, so that a phone can save each one. A folder is split at about 100 MB. Each has its own note and its own list, and you can save the first while the rest are still being made.</Note>
      </>
    ),
  }),
  page('export', OUT, {
    id: 'export-workout-formats', title: 'File formats for workouts', summary: 'Which file to choose for a bike computer, Zwift or a trainer app.', related: ['export-unavailable', 'sending'],
    body: () => (
      <>
        <p class="h-lead">Choose <b>.fit</b> if you are not sure. Most bike computers, watches and training apps that take workout files can read it.</p>
        <Table head={['Format', 'Where it can go', 'How it holds the targets']} rows={[
          ['.fit', 'Garmin and most other bike computers and watches read this file. On a Garmin, copy it into the NewFiles folder with a cable.', 'Each step has the low and high end of its range, as a percentage of your FTP or as heart rate. No other format holds ranges or heart rate.'],
          ['.zwo', 'Zwift and many other trainer apps read this file. For Zwift on a computer, put it in Documents, Zwift, Workouts, and then the folder named with your Zwift number.', 'Each step has the middle of its range, as a percentage of your FTP.'],
          ['.mrc', 'Older trainer apps read this file. Riders also report that a Wahoo ELEMNT reads it from its plans folder, although Wahoo does not officially support this.', 'Each step has the middle of its range, as a percentage of your FTP.'],
          ['.erg', 'Older trainer apps that take a fixed list of watts read this file.', 'Each step has the middle of its range in watts, worked out from your FTP on the day you download the file.'],
          ['.txt', 'You can read this file on a phone or print it. Strength and mobility sessions always use it, because no workout format can hold exercises.', 'Each exercise is listed with its sets, repetitions, and weight or time.'],
        ]} />
        <Note title="When targets are a percentage of your FTP">The device or app uses the FTP that is set there. Set it to the same figure as in {APP_SHORT_NAME}, or the watts will differ. An .erg file does not change when your FTP does, so download it again after a test.</Note>
      </>
    ),
  }),
  page('export', OUT, {
    id: 'export-activity-formats', title: 'File formats for finished activities', summary: 'What .fit, .tcx and .gpx files hold, and how each file is made.', related: ['export-one', 'export-unavailable'],
    body: () => (
      <>
        <p class="h-lead">Choose <b>.fit</b> for a full copy of an activity. The other two are for apps that cannot read it.</p>
        <Table head={['Format', 'What it holds', 'What it is for']} rows={[
          ['.fit', 'The file has the fullest record, with every second of the activity.', 'Garmin Connect, Strava and most training apps import it.'],
          ['.tcx', 'The recording is kept in an older form.', 'Older apps that do not read .fit files can use it.'],
          ['.gpx', 'The file has the route, with heart rate, cadence and power where they were recorded.', 'Mapping apps read it.'],
        ]} />
        <Sec>How the file is made</Sec>
        <Table head={['What exists for the activity', 'What you get']} rows={[
          ['The original file, in the format you picked', 'You get that file, unchanged.'],
          [`A ride recorded by ${APP_SHORT_NAME}’s ride player on this device`, 'You get the same file as at the end of the ride.'],
          ['A recording, but not in the format you picked', 'A file is written from the second-by-second recording.'],
          ['Only a summary, such as an activity entered by hand', 'You get a short text file with the summary, which says that no recording exists. It is never presented as a recording.'],
        ]} />
        <p>In an export of many activities, List of everything says how each file was made.</p>
      </>
    ),
  }),
  page('export', OUT, {
    id: 'export-unavailable', title: 'Why a format is not available', summary: 'Some files cannot hold what a workout or an activity contains.', related: ['export-workout-formats', 'export-activity-formats'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} does not offer a file that would leave out part of your workout without telling you. A format that cannot carry what you chose is turned off, and the line beneath it says why.</p>
        <Table head={['What you chose', 'What is not available, and why']} rows={[
          ['A ride with heart-rate targets', 'The .zwo, .mrc and .erg formats hold power only. Use .fit.'],
          ['A ride with an effort that has no set power, such as a sprint or a test’s free effort', 'The .mrc and .erg formats need a power for every step. Use .fit or .zwo.'],
          ['An .erg file, when your FTP is not known', 'The file holds watts, and watts are worked out from your FTP. Set your FTP, or use another format.'],
          ['A strength or mobility session', 'Workout formats cannot hold exercises. The session comes as a readable list.'],
          ['An indoor activity as .gpx', 'The .gpx format needs a route, and an indoor activity has none. Use .fit.'],
          ['The ramp test or the STC test', 'These cannot be downloaded at all. They go on until you stop, which no file can describe. Ride them in the ride player.'],
        ]} />
        <Sec>In an export of many files</Sec>
        <p>The Export page lists everything that your chosen format cannot carry, before it starts. You choose whether to leave those items out or to take them in a format that can hold them. Read me first, in the folder, repeats what was left out and why, so you have a record of it.</p>
      </>
    ),
  }),
  page('export', IN, {
    id: 'export-add-files', title: 'Bring in activities from files', summary: 'Add one file, a folder, or everything your device’s maker holds for you.', related: ['export-add-results', 'activities-sources'],
    body: () => (
      <>
        <p class="h-lead"><b>Add files</b>, at the top of Activities, brings in activities from any device or app. You do not need to connect anything. The same button is in Settings, History.</p>
        <Table head={['What you can choose', 'What comes in']} rows={[
          ['One or many .fit, .tcx or .gpx files', 'Each activity comes in. A .fit file can also be zipped or compressed.'],
          ['A folder', 'Every activity in the folder comes in.'],
          ['The whole-account export from your device’s maker', 'Choose the .zip file as you received it. Every activity in it comes in, and so does your daily wellness.'],
        ]} />
        <p>A whole-account export is a copy of everything that a maker, such as Garmin, holds for you. You ask for it in your account settings with that maker.</p>
        <Sec>Daily wellness</Sec>
        <p>The daily wellness in an export can include sleep, HRV, resting and sleeping heart rate, breathing rate, steps, blood oxygen and weight. It fills in days that lack a reading. It never replaces a reading that is already here.</p>
        <p>Bringing in many years can take a while. You can close the window and keep using the app while it works.</p>
        <Note title="Where the activities are kept">The files you bring in stay in {APP_SHORT_NAME}. If you have connected Intervals.icu and want them there too, turn on <b>Also add files I bring in to my Intervals.icu</b>.</Note>
      </>
    ),
  }),
  page('export', IN, {
    id: 'export-add-results', title: 'After you bring files in', summary: 'What the summary says, how a copy is recognized, and how to undo it.', related: ['export-add-files', 'export-ftp-history'],
    body: () => (
      <>
        <p class="h-lead">When the files have been read, a summary says what was added, what was already here, and what could not be read, with the reason for each.</p>
        <Sec>Activities that are already here</Sec>
        <p>{MATCHED} {MATCH_CAN_BE_WRONG} The file is then kept with the activity you already have. If an activity you brought in later arrives through a connected platform too, the two become one.</p>
        <Sec>If the files say what FTP your device had</Sec>
        <p>Many files record the FTP that was set on the device. When it changed, or differs from your FTP history, the summary lists what the files say, such as “230 W from May 2024, then 244 W from June 2026”, and which figures scored the new rides. To use your device’s figure for a period, press the button beside it in <b>Your FTP history</b>, in Settings.</p>
        <Sec>If a file does not say</Sec>
        <p>A ride from before your FTP history begins is never scored with today’s FTP. The window asks once, for all such rides. Use what your other files say, or type what your FTP was. Until then, those rides have no intensity and no load from power.</p>
        <Sec>If it stops early</Sec>
        <p>{APP_SHORT_NAME} has to stay open while files come in. If it closes, or you press <b>Stop here</b>, what has come in stays and is scored. Choose the same files again for the rest.</p>
        <Sec>Undoing it</Sec>
        <p>Settings, History lists each time you brought files in, under <b>Brought in from files</b>. <b>Undo</b> takes out the activities and wellness that were added that time, and nothing that was here before. You can bring the files in again.</p>
      </>
    ),
  }),
  page('export', IN, {
    id: 'export-garmin', title: 'Bring in everything from Garmin', summary: 'What a Garmin personal key fetches, how often, and where the key is kept.', related: ['garmin-key', 'fix-garmin-key'],
    body: () => (
      <>
        <p class="h-lead">Garmin gives every account holder a free personal key for their own data. With it, the {APP_SHORT_NAME} apps for Mac, iPhone and iPad bring in your activities and wellness straight from Garmin. A browser cannot do this, because Garmin does not answer one.</p>
        <p>Make the key in Garmin Connect, under Settings, Personal API Key, and paste it in Settings, Connections, Garmin. Garmin shows it only once. <b>Show</b> and <b>Copy</b> on that page bring it back. The key only reads your data. It cannot send a workout to a device.</p>
        <Table head={['Button', 'What it does']} rows={[
          ['Bring my activities and wellness from Garmin', 'The app fetches the original file of each activity that is not here yet, and then your daily wellness. The first time covers everything Garmin holds, so it can take a while.'],
          ['Fetch from Garmin now', 'The app asks for anything new at once. The app also asks a little after it opens, and every few hours while it is open.'],
          ['Stop bringing from Garmin', 'The app no longer asks Garmin for anything. What was brought in stays.'],
          ['Run the check', 'You see what the key can read. Copy the results gives you a summary without the key.'],
        ]} />
        <p>An activity that is already here is not added again, but it gains its original file. When a daily reading also arrives another way, Garmin’s own copy is used unless you choose otherwise in Settings, Connections, Sources. Garmin may update its own figures from the last week, because steps, for example, grow through the day. An activity brought in this way says “From Garmin” among its numbers. If Garmin refuses the key, the page says so.</p>
        <Note title="Where the key is kept">The apps keep it in your device’s own password store, and in no backup. A browser keeps it with the app’s data and does not encrypt it, and a backup file made there with Back up everything contains it in plain text. It goes only to Garmin.</Note>
      </>
    ),
  }),
  page('export', IN, {
    id: 'export-history', title: 'Keep your whole history safe', summary: 'How your original files are kept, and what a browser may clear.', related: ['backup', 'export-garmin'],
    body: () => (
      <>
        <p class="h-lead">Your history is on your own device, and not with us. If you use your Antogo folder, your cloud storage holds a copy too. {APP_SHORT_NAME} keeps the original file of each activity where it can, so that your record does not depend on another service.</p>
        <Sec>If you use Intervals.icu</Sec>
        <p>Garmin has changed what Intervals.icu may pass on to other apps, so Garmin activities may arrive from there without their detail. {APP_SHORT_NAME} prepares for this by itself. After each Sync, it goes back to the start of your record in Intervals.icu, brings in every activity and day of wellness, and keeps each original file. It does this one file at a time. Settings, History shows how far it has got.</p>
        <p>If an activity ever arrives without its detail, its page shows it from the file kept here. If no file was kept, the page says so and explains how to get the original from Garmin Connect.</p>
        <p>You can also ask Garmin for a copy of everything, in Garmin’s account settings, under data management.</p>
        <Sec>If you use {APP_SHORT_NAME} in a browser</Sec>
        <p>A browser may clear what a website has stored when the device runs short of room. Some also clear it when the site has not been used for weeks. {APP_SHORT_NAME} asks the browser to keep your data for good, and Settings, History says whether it agreed. Browsers agree most readily once you have installed the app or added it to your home screen.</p>
        <Note kind="tip" title="On every device">Make a copy from time to time with <b>Back up everything</b>, in Settings, Backup and restore.</Note>
      </>
    ),
  }),
  page('export', SCORED, {
    id: 'export-own-numbers', title: 'How Antogo works out your numbers', summary: 'Every figure comes from the recording itself, however the activity arrived.', related: ['effective-power', 'export-differences'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} works out the numbers of every activity from its own recording, second by second. A ride from the ride player, a bike computer or a file is therefore measured in the same way.</p>
        <Table head={['What is worked out', 'The figures']} rows={[
          ['Antogo’s metrics', 'Effective Power, Effective Intensity and Effective Load are worked out. They follow the burden that the ride placed on your own body.'],
          ['Conventional metrics', 'Weighted power, Intensity and Training load are worked out too, for comparison with other apps.'],
          ['Power', 'Average power, steadiness, work done and work above FTP come with the time in each power zone.'],
          ['Heart rate', 'The average and the highest come with watts per heartbeat and heart-rate drift.'],
          ['The ride', 'Cadence, time coasting and top speed are worked out.'],
          ['Energy', 'Energy burned is your device’s own figure, or comes from the work you did when it gave none. Carbohydrate is worked out from the work you did and how hard it was.'],
          ['Your bests', 'The best efforts of each ride are kept for your power curve and your records.'],
        ]} />
        <p>Each ride is measured against your FTP on the day you rode it. What a recording cannot give, such as the weather, the effort you rated and the name of the device, is kept as it arrived.</p>
        <Note title="Where a number came from">Under Numbers on an activity’s page, About this recording says where its figures came from. If an activity has no recording at all, {APP_SHORT_NAME} uses the figures that came with it.</Note>
      </>
    ),
  }),
  page('export', SCORED, {
    id: 'export-differences', title: 'Why a number differs from another app', summary: 'Small differences are normal, and a few come from a choice Antogo makes.', related: ['export-own-numbers', 'export-which-ftp'],
    body: () => (
      <>
        <p class="h-lead">Two apps can read the same recording with care and give slightly different figures. Your numbers may also shift a little when {APP_SHORT_NAME} first keeps an activity’s original file and works them out from it.</p>
        <p>These are the choices that make {APP_SHORT_NAME}’s figures its own.</p>
        <Table head={['Figure', 'What Antogo does']} rows={[
          ['Time in power zones', 'Each second counts in the zone of the power recorded in that second. Intervals.icu averages power over five seconds first. On a ride with coasting and surges, that moves a little time out of your lowest and highest zones and into the middle ones. A steady ride is the same in both.'],
          ['Heart-rate drift', 'The first ten minutes are left out as a warm-up. The power for each heartbeat in the first half of the steady riding is then compared with the second half. There is no figure for less than half an hour of steady riding.'],
          ['Pauses', 'When the recording says that your device’s timer was stopped, that is a pause. A slow stretch is not mistaken for one. A .tcx or .gpx file does not record this, so a gap of more than five seconds between points is a pause, left out of averages, time in zones, moving time and load. Lap times in a .tcx file give the moving time if they leave out pauses, and where points are few, moving time leaves out only gaps of over a minute.'],
          ['Power that dropped out', 'If your power meter gave no reading for more than a fifth of a ride, the ride’s load comes from heart rate. The page says how much of the ride has power.'],
          ['Effective Power', 'Effective Power follows the effort your body felt, so on a ride with many surges it is lower than the figure in many other apps.'],
        ]} />
        <p>To compare {APP_SHORT_NAME} with another app, use Weighted power, Intensity and Training load. Check first that both apps have the same FTP for that day, because a different FTP is the most common cause of a large difference.</p>
      </>
    ),
  }),
  page('export', SCORED, {
    id: 'export-which-ftp', title: 'Which FTP a ride is measured against', summary: 'Each ride uses your FTP on the day you rode, from one of two sources.', related: ['export-ftp-history', 'ftp-steady-state'],
    body: () => (
      <>
        <p class="h-lead">A ride’s load, its intensity and its time in power zones are measured against your FTP on the day you rode. FTP is the highest power you can hold in a steady state. As it changes, an older ride keeps being judged by the rider you were then.</p>
        <Flow label="Which FTP is used for a ride" steps={[
          { kind: 'ask', title: 'Settings, Thresholds and zones: Score my rides with', paths: [
            { answer: `${APP_SHORT_NAME}’s FTP history`, steps: [{ kind: 'end', title: 'The entry in force on that day', text: 'A ride older than your first entry uses the FTP in its own file. If the file has none, it has no intensity until you add an entry for its time.' }] },
            { answer: 'The FTP my device had set that day', steps: [{ kind: 'end', title: 'The FTP in the ride’s own file', text: 'A ride whose file has none uses your FTP history.' }] },
          ] },
        ]} />
        <p>{APP_SHORT_NAME}’s FTP history is used unless you change this. Choose your device’s figure only if you kept the FTP on your device up to date.</p>
        <Sec>Checking a ride</Sec>
        <p>Each ride’s page lists <b>FTP used for this ride</b> among its numbers. To see where the figure came from, open <b>FTP used for this ride</b> under <b>Correct this activity</b>, further down the same page. You can also change it there, for that ride alone.</p>
        <p>When you change the setting, only the rides it affects are worked out again.</p>
      </>
    ),
  }),
  page('export', SCORED, {
    id: 'export-ftp-history', title: 'Keep your FTP history right', summary: 'A dated list of your FTP, which you can add to and correct.', related: ['export-which-ftp', 'ftp-verified'],
    body: () => (
      <>
        <p class="h-lead">Your FTP history is a dated list: “from this day, my FTP was this”. It is in Settings, Thresholds and zones, under the FTP box. You can add, change or remove any entry, in the past too.</p>
        <Table head={['How an entry arrives', 'The day it starts from']} rows={[
          ['You take the result of a test', 'The new entry starts on the day of the test.'],
          ['You change your FTP in Settings', 'The new entry starts that day.'],
          ['You accept a higher FTP that your rides have shown', 'The new entry starts that day, and says that your rides raised it.'],
          ['You accept an FTP that has changed in Intervals.icu, if you use it', 'The new entry starts on the day you accept it.'],
          ['You type it yourself', 'You choose the day the entry starts.'],
        ]} />
        <p>If you had activities before this list existed, it was filled in once from the FTP kept with them. Look through it and correct it.</p>
        <Sec>What your device had set</Sec>
        <p>Beside the list, {APP_SHORT_NAME} shows any stretch where your activities’ files say your device had a different FTP, such as “244 W from 3 June to 6 November”. This is a suggestion. If the device was right, <b>Use the device’s for this period</b> corrects the whole stretch at once.</p>
        <Sec>What a change does</Sec>
        <p>Only the rides it affects are worked out again, and the page says how many. Fitness, form and your plan follow. The latest entry is your FTP now, so changing it changes the FTP in Settings.</p>
        <p>Threshold heart rate has lists of the same kind, for riding and for activities on foot. An activity older than the first entry uses the first. The lists reach your other devices, and a backup holds them.</p>
      </>
    ),
  }),
  page('export', FIX, {
    id: 'export-correct', title: 'Correct an activity', summary: 'Put right a wrong FTP, a faulty sensor, a wrong start time or a wrong match.', related: ['export-trim', 'export-ftp-history'],
    body: () => (
      <>
        <p class="h-lead"><b>Correct this activity</b>, on every activity’s page, holds everything you can change. The recording itself is never altered. Each correction to it is listed at the top of the page with its own <b>Undo</b>.</p>
        <Table head={['Correction', 'When to use it']} rows={[
          ['FTP used for this ride, or Threshold heart rate used', 'The figure for the day was wrong. Type the right one for this activity only, or from this activity onward, which adds an entry to your history.'],
          ['Leave out the power, or the heart rate', 'A sensor gave wrong readings. The activity is scored from the other one. The numbers left out are hidden, and the activity is kept out of the records that need them.'],
          ['When it started', 'A file named no time zone, so the activity is on the wrong day or hour. It moves on the Calendar and in the week’s totals.'],
          ['Trim the start or the end', 'The device was left running, for example in the car.'],
          ['Name, What it was, effort', 'The name or the kind is wrong, or you want to say how hard it felt.'],
          ['Training load, Planned session', 'The activity should not count, or it is matched to the wrong session.'],
        ]} />
        <p>A correction stays with the activity through a Sync, a restore and a move to another device. The corrected numbers stay in {APP_SHORT_NAME}: if you use Intervals.icu, its pages still show the activity as recorded. Only a new name or kind is sent there.</p>
        <Sec>Why you cannot type over a load</Sec>
        <p>Power, intensity, load, time in zones, work and drift follow from the recording. If a load looks wrong, correct what it is measured against, such as the FTP, or leave the activity out of training load.</p>
      </>
    ),
  }),
  page('export', FIX, {
    id: 'export-trim', title: 'Trim the start or end of a recording', summary: 'Remove a car journey, or a device that was left running.', related: ['export-correct', 'export-add-files'],
    body: () => (
      <>
        <p class="h-lead">If your device was left running after a ride, or started too early, you can keep only the part that was the ride. The original recording is not changed.</p>
        <Steps>
          <Step title="Open the activity, and then Correct this activity">Choose <b>Trim the start or the end</b>. You see a chart of the whole recording.</Step>
          <Step title="Mark the part to keep">Drag the two ends of the chart, or type the times. Times are counted from the start of the recording, with stops included.</Step>
          <Step title="Press Trim to this part">Everything is worked out again from the part you kept: the time, distance, climbing, laps, map, power curve and load.</Step>
        </Steps>
        <Table head={['If you want to', 'What to do']} rows={[
          ['Bring back the whole recording', 'Press Restore the whole recording.'],
          ['Take the trimmed ride to another app', 'Press Download on the activity’s page, and choose the trimmed activity.'],
          ['Take the recording as it was', 'Press Download, and choose the original file.'],
        ]} />
        <Note title="If the page says it cannot trim">Trimming needs the activity’s original file on this device. Bring the file in with <b>Add files</b> on Activities. It joins the activity you already have and does not make a second one. You can then trim it.</Note>
      </>
    ),
  }),
  page('export', COPIES, {
    id: 'export-mac', title: 'Install and update the Mac app', summary: 'The app for the Mac opens without a connection and updates itself.', related: ['export-devices', 'export-garmin'],
    body: () => (
      <>
        <p class="h-lead">{APP_SHORT_NAME} for the Mac has the same pages as the browser version, inside an app. It needs no connection to start. The download is in Settings, at the foot, in the browser version.</p>
        <Steps>
          <Step title="Open the downloaded file">Drag {APP_SHORT_NAME} into Applications.</Step>
          <Step title="Open it with a double-click">The app is signed by its maker and checked by Apple.</Step>
          <Step title="Bring your data across">The app starts with data of its own. Press Back up everything in the browser, and then Restore from a backup in the app.</Step>
        </Steps>
        <Sec>What it can do that a browser cannot</Sec>
        <p>With your personal key, it brings your activities and wellness straight from Garmin. It also has its own list of Bluetooth devices for the ride player. The Mac asks you once whether {APP_SHORT_NAME} may use Bluetooth.</p>
        <Sec>Updating</Sec>
        <p>The app tells you when a newer version is ready. Press <b>Download</b>, and then <b>Restart to update</b>. The app checks that the new version is signed by the same maker, closes, and opens again a few seconds later. Your data stays, and nothing in your Downloads folder is replaced or removed.</p>
        <p>If the app cannot replace itself, for example because it was never moved into Applications, it says why and offers <b>Quit and open the installer</b>. Drag {APP_SHORT_NAME} into Applications and choose Replace. An early copy of the app may ask for this once.</p>
        <Note title="If it asks for your Garmin key again">A copy from before the app was signed kept the key in a way that the signed app cannot read. Paste the key once more, or make a new one in Garmin Connect.</Note>
      </>
    ),
  }),
  page('export', COPIES, {
    id: 'export-devices', title: 'The iPhone and iPad app, and moving your data', summary: 'How new versions arrive, and how to take everything to another device.', related: ['devices', 'new-device'],
    body: () => (
      <>
        <p class="h-lead">The app for iPhone and iPad has the same pages as the other versions, and uses the device’s own Bluetooth for your trainer and sensors. While it is being tested, new versions arrive through Apple’s TestFlight app, which tells you when one is ready. Later they will come from the App Store.</p>
        <p>With your personal key, it can also bring your activities and wellness straight from Garmin.</p>
        <Sec>Each copy has its own data</Sec>
        <p>The browser version, the Mac app, and the iPhone and iPad app each keep their own. They can stay in step by themselves through your Antogo folder, which you choose under Settings, Connections, Keep your devices in step. You can also move your data with a backup file.</p>
        <Steps>
          <Step title="On the device that is up to date, press Back up everything">It is in Settings, Backup and restore. On a Mac, save the file to iCloud Drive. On an iPhone or iPad, choose Save to Files and then iCloud Drive, or use AirDrop to send it to the other device.</Step>
          <Step title="On the other device, press Restore from a backup">Choose the file. On a new installation, <b>Choose a backup file</b> on the first screen does the same.</Step>
        </Steps>
        <p>The restore replaces that device’s data with the backup’s. If the device is already in step with your others, the two are combined and nothing newer is replaced.</p>
        <Note title="Your Garmin key">Enter it once on each device. The Mac, iPhone and iPad apps never put it in a backup. If you no longer have it anywhere, make a new one in Garmin Connect.</Note>
      </>
    ),
  }),
  page('export', COPIES, {
    id: 'export-or-backup', title: 'Whether to export or to back up', summary: 'An export is for other apps, and a backup is for Antogo itself.', related: ['backup', 'export-many'],
    body: () => (
      <>
        <p class="h-lead">Export takes your rides and workouts to other apps. <b>Back up everything</b> keeps {APP_SHORT_NAME} itself safe, or moves it to another device.</p>
        <Table head={['', 'Export', 'Back up everything']} rows={[
          ['What it is for', 'You can use your activities and workouts somewhere else.', `You can put ${APP_SHORT_NAME} back as it was, on this device or another.`],
          ['What it holds', 'The folder has the activities and workouts you ticked, as files, with a note and a list.', 'The file has your plans, calendar, workouts, settings, what the app has learned about you, and your whole history.'],
          ['Where to find it', 'Look in Settings, or at the top of Activities.', 'Look in Settings, Backup and restore.'],
          ['What reads it', 'Other training apps, bike computers and spreadsheets can read the files.', `Only ${APP_SHORT_NAME} can restore it.`],
        ]} />
        <Sec>Looking inside a backup</Sec>
        <p>A backup is a .zip file. If you open it, the original file of each activity is inside, exactly as it was recorded, where this device has kept one. A workout read from Apple Health has a file that Antogo made from it. Your recordings are therefore never locked inside {APP_SHORT_NAME}, even in a backup.</p>
        <p>Backups made in earlier versions were a single .json file. They still restore.</p>
        <Note kind="warn" title="A backup can hold your keys">A file made with <b>Back up everything</b> includes the keys for the services you have connected, in plain text, so keep it where you keep passwords. One made with <b>Back up without keys</b> does not. An export never contains a key.</Note>
      </>
    ),
  }),
];
