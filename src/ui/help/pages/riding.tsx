import { APP_SHORT_NAME } from '../../../appName';
import type { Article } from '../articles';
import { Flow } from '../Flow';
import { Facts, Note, Sec, Step, Steps, Table } from '../parts';
import { Shot } from '../Shot';
import { HeartRateFollows } from './drawings';

/**
 * The pages of "Ride indoors" (22 Dec 2026): what used to be one long account folded away at the foot of that page, now
 * one short page for each subject. Each has a heading that says what it answers, 150 to 400 words, and a picture, table
 * or diagram where it helps. Settings, keys and cases are tables; explanation is prose.
 */
const page = (group: string, p: Omit<Article, 'topic' | 'parent' | 'group'>): Article => ({ ...p, topic: 'riding', parent: 'riding', group });
const READY = 'Before you start', RIDE = 'During the ride', HR = 'By heart rate or breathing', AFTER = 'After the ride';

export const RIDING_PAGES: Article[] = [
  page(READY, {
    id: 'riding-boxes', title: 'Choose which device supplies each number', summary: 'The device boxes, and what Antogo uses until you choose.', related: ['trainer', 'fix-bluetooth'],
    body: () => (
      <>
        <p class="h-lead">The ride screen has one box for your smart trainer and one for each number a ride can record. You choose the device for each box separately.</p>
        <Shot name="device-boxes" alt="The device boxes" />
        <p>Select a box to see what can fill it. The list shows the device connected now with its live reading, the devices used here before, with the date of last use, and a button that finds another one nearby. <b>None for this ride</b> leaves the box empty. One device can fill several boxes: power pedals supply both power and cadence, and most trainers supply power and speed. The label at the top says <b>All set</b> when the ride can start.</p>
        <Sec>What is used until you choose</Sec>
        <Table head={['Number', 'Taken from, in this order']} rows={[
          ['Power', 'A power meter is used first, and then the trainer.'],
          ['Cadence', 'The power meter is used first, then a cadence sensor, and then the trainer.'],
          ['Speed', 'The trainer is used first, and then a speed sensor.'],
          ['Heart rate', 'A heart-rate sensor supplies it, or a watch that broadcasts heart rate.'],
          ['Breathing', 'A Tymewear VitalPro breathing sensor supplies it, if you have one.'],
        ]} />
        <Sec>The next time you ride</Sec>
        <p>{APP_SHORT_NAME} remembers each trainer and sensor, and the box you chose it for. In the apps for Mac, iPhone and iPad, they reconnect when you open the ride screen. Some browsers, including Chrome on a Mac, ask you to confirm each device again: select the box and pick the device from the list.</p>
        <Note title="KICKR ROLLR">This trainer has no power meter of its own and relies on the one on your bike. Link the two once in the Wahoo app, under Power Meter Connect, and then add the ROLLR here as your smart trainer. If they are not linked, {APP_SHORT_NAME} sees speed without power and tells you.</Note>
      </>
    ),
  }),
  page(READY, {
    id: 'riding-modes', title: 'ERG, Resistance and Free ride', summary: 'Three ways a smart trainer can behave, and when to use each.', related: ['trainer'],
    body: () => (
      <>
        <p class="h-lead">With a smart trainer connected, you decide how much of the work of reaching a target the trainer does for you. The choice is under <b>How the ride runs</b>, and you can change it during the ride.</p>
        <Table head={['Mode', 'What the trainer does', 'When it suits']} rows={[
          ['ERG', 'The trainer adjusts its resistance so that you produce the middle of the step’s range, whichever gear you are in and however fast you pedal.', 'Choose ERG for workouts in which holding the target matters most.'],
          ['Resistance', 'The trainer behaves like a road of fixed steepness, from level 0 to level 10. You reach the target with your gears and cadence.', 'Choose Resistance to practice pacing, or for short efforts in which you want to set the power yourself.'],
          ['Free ride', 'The trainer behaves like a flat road.', 'Choose Free ride to ride as you like, with the targets shown for guidance.'],
        ]} />
        <p>Without a trainer that {APP_SHORT_NAME} can control, such as rollers, a basic trainer or a power meter alone, you ride to the targets with your gears.</p>
        <Sec>Making the whole workout easier or harder</Sec>
        <p><b>Workout intensity</b> raises or lowers every power range by the same percentage, from 50% to 150%. At 95%, a step whose middle is 200 watts moves to a middle of 190. Use it when a workout is right in shape but too hard or too easy on the day.</p>
        <Sec>If your cadence drops in ERG</Sec>
        <p>In ERG, pedaling more slowly makes each pedal stroke heavier, because the trainer is still asking for the same watts. If your cadence stays under 50 rpm for three seconds, {APP_SHORT_NAME} eases the target to half so that you can keep turning the pedals. The target builds back once you are above 70 rpm. You can turn this off in Settings, Ride player.</p>
      </>
    ),
  }),
  page(READY, {
    id: 'riding-free', title: 'Ride without a workout', summary: 'A free ride records what you do, with no steps and no targets.', related: ['activities'],
    body: () => (
      <>
        <p class="h-lead">A free ride records what you do without giving you a workout to follow.</p>
        <Steps>
          <Step title="Open the Library and choose Rides">Select <b>Free ride on the trainer</b>.</Step>
          <Step title="Connect at least one device">A free ride needs one number to record: power, heart rate or speed.</Step>
          <Step title="Choose how the trainer behaves">You can change this at any time during the ride, with the buttons or the + and − keys.</Step>
        </Steps>
        <Table head={['Choice', 'What the trainer does']} rows={[
          ['Resistance', 'The trainer holds a level from 0 to 10, like a road of fixed steepness.'],
          ['Hold watts', 'The trainer holds the watts you choose, whatever gear you are in.'],
          ['Free ride', 'The trainer behaves like a flat road.'],
        ]} />
        <p>The ride is saved like any other. It appears on that day’s calendar as a ride of its own, and its load counts toward your fitness and fatigue.</p>
      </>
    ),
  }),
  page(READY, {
    id: 'riding-cannot-start', title: 'When a ride cannot start yet', summary: 'What the amber panel is asking for.', related: ['fix-bluetooth', 'fix-trainer-busy'],
    body: () => (
      <>
        <p class="h-lead">A ride can start once it has the numbers it needs. Until then, an amber panel stands where <b>Start ride</b> would be. It says what is missing and has a button to connect it.</p>
        <Table head={['What the panel asks for', 'Why, and what you can do']} rows={[
          ['A trainer or a source of power', 'The workout’s targets are in watts. Connect a trainer that measures power, or a power meter.'],
          ['A heart-rate sensor', 'You chose to ride by heart rate. Connect a sensor, or a watch that broadcasts heart rate.'],
          ['Power, for a workout written only for power', 'Some efforts are too short for heart rate to follow. Select Choose power, or pick one of the rides offered beneath.'],
        ]} />
        <Sec>Riding something similar by heart rate</Sec>
        <p>When a workout can only be ridden by power and you have no power to record, the panel offers <b>Ride one of these by heart rate instead</b>. These are Library rides close to yours in length and effort, each shown with its diagram. When the panel holds more than fits, it shows <b>More below</b>.</p>
        <Note kind="tip" title="Trying it without a trainer"><a href="#/help/riding-practice">Practice without a trainer</a> explains how to try the ride player with a simulated trainer.</Note>
      </>
    ),
  }),
  page(READY, {
    id: 'riding-practice', title: 'Practice without a trainer', summary: 'A simulated trainer lets you try the ride player, and nothing it does counts as training.', related: ['riding-screen', 'trainer'],
    body: () => (
      <>
        <p class="h-lead">You can see how the ride player works before you have a trainer, or away from your bike. A simulated trainer and a simulated rider take the place of the real ones.</p>
        <Steps>
          <Step title="Turn it on">Open Settings, Ride player, and turn on <b>Practice with a simulated trainer</b>.</Step>
          <Step title="Open a ride">Each device box then also offers a simulated device. Choose it as you would choose a real one.</Step>
          <Step title="Press Start ride">The simulated rider pedals for you, and the screen behaves as it does on a real ride.</Step>
        </Steps>
        <Sec>What happens to a practice ride</Sec>
        <p>If you save the ride, it is labeled <b>Practice ride</b>. You did not ride those watts, so they say nothing about you.</p>
        <Table head={['Part of Antogo', 'How a practice ride is treated']} rows={[
          ['Your load, fitness and fatigue', 'A practice ride adds nothing to them. You see a load while you practice, but it counts 0 once the ride is saved.'],
          ['Your records and power curve', 'A practice ride is left out of both.'],
          ['Your FTP and other thresholds', 'A practice test never changes them by itself. If you choose to use its result, Antogo first asks whether you are sure, and Settings then says that the number is from a practice ride.'],
        ]} />
        <p>Turn the setting off again when you have finished, so that the device boxes offer only your own devices.</p>
      </>
    ),
  }),
  page(RIDE, {
    id: 'riding-screen', title: 'Reading the ride screen', summary: 'What the big number, the target band, the dial and the chart tell you.', related: ['riding-modes', 'riding-pause'],
    body: () => (
      <>
        <p class="h-lead">The ride screen shows three things at a glance: what you are doing now, what the workout asks for, and what comes next.</p>
        <Shot name="riding" alt="The riding screen" />
        <Facts items={[
          { title: 'The big number', text: 'The number is your power, averaged over three seconds so that it can be read. Settings, Ride player offers 1, 3, 5 or 10 seconds.' },
          { title: 'The target band', text: 'The band is the range the step asks for. It is green while you are inside it. In ERG, the trainer holds the middle of it. An easy step has only an upper limit, and a sprint has no number.' },
          { title: 'The dial', text: 'The dial counts down the time left in the step. On a computer or an iPad, the next step is named beside it. On an iPhone, the next step is on the Workout page.' },
          { title: 'The chart', text: 'The chart shows the whole workout, with your power drawn over the targets and your heart rate beneath.' },
        ]} />
        <p>The ride begins after a three-second countdown. Three beeps sound before each change of step. One line under the dial says what this part of the workout is about. Many Library rides carry their own guidance for particular moments, which arrives in the app’s main color and then settles to the color of the other words. Where a step has none, the line gives a plain reminder, such as the cadence to hold. <b>Skip this step</b> moves on to the next one. The screen stays awake while you ride.</p>
        <p>With a breathing sensor connected, a Breathing tile takes the place of cadence, and cadence moves to the row of numbers beneath.</p>
        <Sec>Keys on a computer</Sec>
        <Table head={['Key', 'What it does']} rows={[
          ['Space', 'The ride pauses, or resumes.'],
          ['+ and −', 'The workout intensity, the resistance level or the watts change, depending on the mode.'],
          ['L', 'A lap is marked.'],
          ['F', 'The player fills the screen.'],
          ['E', 'The ride ends, once you confirm.'],
        ]} />
      </>
    ),
  }),
  page(RIDE, {
    id: 'riding-pause', title: 'Pausing, and automatic pause', summary: 'What stops the clock, and what starts it again.', related: ['riding-screen'],
    body: () => (
      <>
        <p class="h-lead"><b>Pause</b> stops the clock and releases the trainer. The ride can also pause by itself when you stop pedaling.</p>
        <Table head={['What happens', 'When']} rows={[
          ['The ride pauses by itself', 'You have not pedaled for ten seconds. A roller or flywheel that is still turning does not count as pedaling.'],
          ['The ride carries on', 'You have pedaled for three seconds at 30 rpm or more. Knocking a pedal does not restart the ride.'],
          ['The ride never pauses by itself', 'Only a heart-rate sensor is connected. Nothing then shows whether you are pedaling, so use the Pause button.'],
        ]} />
        <p>{APP_SHORT_NAME} knows that you have stopped from your trainer, your power meter, or a speed or cadence sensor. You can turn automatic pause off in Settings, Ride player.</p>
      </>
    ),
  }),
  page(HR, {
    id: 'riding-hr', title: 'Ride by heart rate with your gears', summary: 'You set the effort, and the screen says when to change it.', related: ['riding-hr-erg'],
    body: () => (
      <>
        <p class="h-lead">Choose <b>Heart rate</b> at the top of the workout and connect a heart-rate sensor, or a watch that broadcasts heart rate. Heart rate becomes the big number, measured against each step’s zone. You control the effort with your gears. The player opens on Power or Heart rate according to your default in Settings, whichever page you started the ride from.</p>
        <Sec>Heart rate follows your effort after a delay</Sec>
        <p>When a new step starts, change your effort immediately, and then hold it. Your heart rate takes a minute or two to respond to a change in effort, so it will be outside the new zone for a while even when you are riding correctly. If you push harder because the number is still low, you will usually go past the zone a minute later.</p>
        <HeartRateFollows />
        <Sec>What the screen tells you</Sec>
        <Table head={['You see', 'What it means']} rows={[
          ['In zone, Below the zone, Above the zone', 'The words say where your heart rate is now. Under the bar is the number of beats.'],
          ['Rising or falling', 'Your heart rate is already moving toward the zone. Hold your effort.'],
          ['Increase intensity, Reduce intensity', 'Your heart rate has stopped moving toward the zone and has been outside it for 20 seconds. Change your effort. A soft beep sounds, at most once a minute.'],
        ]} />
        <p>A recovery step never tells you to increase. If a trainer or power meter measures your power, it is shown for information and is not a target. The summary afterward shows your time in the target zone, and how your power changed across equal efforts in the same zone.</p>
      </>
    ),
  }),
  page(HR, {
    id: 'riding-hr-erg', title: 'Let the trainer hold your heart rate', summary: 'The trainer adjusts its watts to keep you in each zone.', related: ['riding-hr'],
    body: () => (
      <>
        <p class="h-lead">With a smart trainer that {APP_SHORT_NAME} can control, choose <b>Heart rate</b> and then <b>ERG</b>. The trainer changes its resistance a few watts at a time to bring your heart rate into each zone and hold it there. A line under the heart rate says what it is doing and why.</p>
        <p>This works on steady efforts. Steps under three minutes are too short for heart rate to respond, so the trainer holds them at the watts that usually put you in that zone. Your first ride starts gently and finds those watts. Later rides begin from them, on any of your devices.</p>
        <Sec>What the trainer does when your heart rate is not where it should be</Sec>
        <Table head={['If your heart rate', 'What the trainer does']} rows={[
          ['Stays low, even at a quarter more than the step’s first watts', 'Antogo asks before the trainer goes further. Allow harder lets it continue. Keep it here holds the watts for the rest of the step.'],
          ['Goes well above the zone', 'The trainer eases off at once.'],
          ['Drifts upward during a long ride', 'The trainer eases off gradually. Heart rate tends to rise over a long ride at the same power, so holding it in a zone means riding at fewer watts later on.'],
          ['Is not received for a minute', 'The trainer changes to a set resistance. You ride to the zones with your gears until the reading returns.'],
        ]} />
      </>
    ),
  }),
  page(HR, {
    id: 'riding-breathing', title: 'Ride by breathing', summary: 'Your breathing thresholds give each step its target.', related: ['riding-sensor'],
    body: () => (
      <>
        <p class="h-lead">With a breathing sensor connected and your breathing zones set in Settings, Thresholds and zones, <b>Breathing</b> appears beside Power and Heart rate at the top of a workout.</p>
        <p>Each step’s breathing target comes from its power target and your zone tables. Endurance ends at your first breathing threshold, and FTP sits at your second. Until your first threshold is known, the targets are marked provisional. A workout whose efforts are too short for breathing to follow says so and cannot be ridden this way.</p>
        <p>The big numbers are your ventilation, which is the air you breathe each minute averaged over 30 seconds, and your breathing rate. The step’s breathing zone is the bar beneath them. The chart draws your breathing over each step’s target, with your power in the strip below. If the trainer is not adjusting for you, you ride to the zones with your gears, and the screen says <b>Increase intensity</b> or <b>Reduce intensity</b>.</p>
        <Note>A ride by breathing is judged by the time you spent in each step’s breathing zone. Its watts are not used to judge your FTP, because the trainer moved them to hold your breathing.</Note>
      </>
    ),
  }),
  page(HR, {
    id: 'riding-breathing-erg', title: 'Let the trainer hold your breathing', summary: 'How the trainer adjusts, and what happens if breathing stops arriving.', related: ['riding-breathing', 'riding-sensor'],
    body: () => (
      <>
        <p class="h-lead">On a ride by breathing, choose <b>ERG</b> and the trainer changes its watts to keep your breathing in each step’s zone.</p>
        <p>It changes them by 2% of your FTP at a time, or 4% when you are well outside it, and never by less than 5 watts. It adjusts at most every 20 seconds and waits a minute after raising. Steps under two minutes are held at the watts that usually keep you in their zone.</p>
        <p>For the first few minutes the trainer holds steady while {APP_SHORT_NAME} reads how the sensor sits that day, because its readings shift a little from one day to the next. The + and − keys change the watts and hold them for the rest of the step. If your heart rate goes well above the step’s zone, the trainer eases off.</p>
        <Sec>If breathing stops arriving</Sec>
        <p>After half a minute the trainer holds its present watts. The screen offers <b>Carry on by power</b>, and <b>Carry on by heart rate</b> where the workout and a sensor allow it, while {APP_SHORT_NAME} keeps trying to wake the sensor.</p>
      </>
    ),
  }),
  page(HR, {
    id: 'riding-sensor', title: 'Use a breathing sensor', summary: 'Connecting one, what it measures, and what to do when it goes quiet.', related: ['riding-breathing', 'trainer'],
    body: () => (
      <>
        <p class="h-lead">A breathing sensor is optional, and every ride works without one. The Tymewear VitalPro is the one {APP_SHORT_NAME} supports today.</p>
        <Table head={['It measures', 'What that is']} rows={[
          ['Ventilation', 'Ventilation is how many liters of air you breathe each minute (L/min). It climbs with effort.'],
          ['Breathing rate', 'The rate is how many breaths you take each minute.'],
          ['Breath size', 'The size is how many liters of air are in each breath.'],
        ]} />
        <p>The sensor connects to one app at a time, so close the Tymewear app on your phone first. Then select the breathing box and choose the sensor. {APP_SHORT_NAME} starts a session on the sensor when the ride starts and stops it when the ride ends. Your breathing is saved in the ride and appears on the activity’s page on every device. Tymewear’s TymeHR heart-rate pod connects as an ordinary heart-rate sensor, in the Heart rate box.</p>
        <Sec>If no breathing arrives</Sec>
        <Steps>
          <Step title="Check the sensor">It should be snug, and the Tymewear app should be closed.</Step>
          <Step title="Press Wake the breathing sensor">During a ride {APP_SHORT_NAME} tries this by itself, and tells you only if it does not work.</Step>
          <Step title="If it is still quiet, press Copy details">This copies what the sensor has sent and how it answered, for you to paste into a message to us.</Step>
        </Steps>
        <p>The ride keeps recording throughout, and the activity’s page shows when breathing stopped. To have the player start on Breathing whenever a sensor is connected, choose <b>Breathing</b> under <b>In the ride player, start on</b> in Settings. This does not change what is sent to your devices.</p>
      </>
    ),
  }),
  page(AFTER, {
    id: 'riding-end', title: 'Ending and saving a ride', summary: 'What the summary shows, and when a ride completes its session.', related: ['activities', 'export'],
    body: () => (
      <>
        <p class="h-lead">When the last step is over, the dial says so and the ride keeps recording until you press <b>End ride</b>. You then see the summary, where you save the ride.</p>
        <Shot name="ride-summary" alt="After the ride" />
        <p>The summary shows the totals, your ride over its plan, each effort’s power, how much of its time you spent inside the range, your heart rate, and a sentence on how your heart rate changed across equal efforts. You can also say how hard the ride felt. <b>Save ride</b> stores it on this device, and it appears on Today and in Activities at once. If Intervals.icu is connected, the ride is sent there afterward. A ride that was not in your plan adds to your load for the week, and the plan takes it into account when it next checks itself.</p>
        <Sec>Whether the ride completes its session</Sec>
        <Table head={['The ride', 'What happens']} rows={[
          ['Was started from a session planned for today', 'That session is marked done.'],
          ['Was started from a session planned for another day', 'The ride is a new entry on today’s calendar. The planned session stays where it is, still to do.'],
          ['Was cut short, but lasted at least five minutes and a fifth of the workout', 'The session is marked done, and its page shows how much of the plan you rode.'],
          ['Was shorter than that', 'The ride is saved as a ride of its own, and the session stays to do. The summary says so before you save.'],
          ['Lasted under five minutes', 'The ride is kept but adds no load. Tick the box at the top of Activities to see it.'],
          ['Was ridden on the simulated trainer', 'The ride is saved as a Practice ride, and does not count as training.'],
        ]} />
        <Note title="To keep the file"><b>Download the ride file</b> gives you a copy. You can import it into another service, such as Garmin Connect, when your own device was not recording.</Note>
      </>
    ),
  }),
  page(AFTER, {
    id: 'riding-two-recordings', title: 'When your device records the ride too', summary: 'Which recording is kept, and how to choose the other.', related: ['riding-end', 'activities'],
    body: () => (
      <>
        <p class="h-lead">You can let your bike computer or watch record an indoor ride as well. {APP_SHORT_NAME} keeps one of the two recordings, so that the ride counts once.</p>
        <Flow label="Which recording is kept" steps={[
          { kind: 'ask', title: 'Did your device record at least half of the ride?', paths: [
            { answer: 'No', steps: [{ kind: 'end', title: `${APP_SHORT_NAME}’s recording is kept`, text: 'A partial recording never replaces it.' }] },
            { answer: 'Yes', steps: [{ kind: 'ask', title: `Does only ${APP_SHORT_NAME}’s recording have your breathing?`, paths: [
              { answer: 'No', steps: [{ kind: 'end', title: 'Your device’s is kept', text: 'It is the one in your device’s own app.' }] },
              { answer: 'Yes', steps: [{ kind: 'end', title: 'You choose', text: 'Both are shown, with a recommendation.' }] },
            ] }] },
          ] },
        ]} />
        <Sec>Choosing the other recording</Sec>
        <p>If your device’s recording is already in when you save, the summary offers <b>Save Antogo’s instead</b>. If it arrives later, the session moves to it, with a note and <b>Undo</b>. For 30 days its page also offers <b>Keep Antogo’s instead</b>, on the device you rode with, because that is where {APP_SHORT_NAME}’s file is. Your device’s recording then stays in place without adding training load.</p>
        <Sec>When only one has your breathing</Sec>
        <p><b>Two recordings of</b> the ride appears on Today and on both activities’ pages, with the length, power and heart rate of each. <b>Keep Antogo’s</b> keeps your breathing. <b>Keep your device’s</b> removes {APP_SHORT_NAME}’s copy and the breathing with it, and can be undone. Until you choose, the ride counts once, from {APP_SHORT_NAME}’s recording. After 30 days without a choice, your device’s recording is kept.</p>
      </>
    ),
  }),
  page(AFTER, {
    id: 'riding-interrupted', title: 'If the app closes or the connection drops', summary: 'What is saved, and how to get it back.', related: ['fix-bluetooth', 'riding-end'],
    body: () => (
      <>
        <p class="h-lead">The ride is saved on your device every few seconds while you ride, so what you had ridden before an interruption is kept.</p>
        <Table head={['If this happens', 'What to do']} rows={[
          ['The app or browser closes during a ride', 'Open it again. Today offers Save it for the part you rode.'],
          ['You open Antogo in a second window during a ride', 'Today says that the ride is being recorded in another window. Go back to that window to ride on or to end it.'],
          ['A sensor drops out', `You need to do nothing. ${APP_SHORT_NAME} reconnects the sensor by itself, trying every few seconds.`],
          ['The trainer drops out', 'You need to do nothing. When the trainer comes back, it is given the current target at once.'],
          ['There is no internet connection when you save', 'You need to do nothing. The ride is saved on your device. If it is due to go to Intervals.icu, it is sent the next time the app opens, or when you press Try now on Today.'],
        ]} />
      </>
    ),
  }),
];
