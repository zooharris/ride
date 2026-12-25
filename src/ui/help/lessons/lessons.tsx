import type { ComponentChildren } from 'preact';
import type { Article } from '../articles';
import { FIXED } from '../../../engine/metrics';
import { EASY_TOP_PCT, STC_MOST } from '../figures';
import { ActivityPage, DemandOfARide, FitnessAndForm, IntensityScale, ZoneBar } from './drawings2';
import { DelayedPower, FastAndSlow, FourMeasures, HowLong, JustBelowJustAbove, Misses, SprintRide, ThreeFigures, TwoDays, TwoPhases, ThreePowers, TwoRiders, WorkAbove } from './drawings';

/**
 * The lessons of "Understand your numbers" (Build 1, Stage 5a, 22 Dec 2026): longer pages that teach what Antogo
 * measures. Each has a summary a rider can stop at, sections, diagrams with captions, "What to do with this", and the
 * lessons and glossary entries that go with it. `lesson` is its number in the set of thirteen (6, 7 and 9 to 13 were added on 23 Dec 2026). Plain-text copies are made from these pages by tools/lessonText.ts.
 *
 * Writing one: explain every term before it is used; whole paragraphs, no slogans and no figures of speech; say what is
 * measured, what is worked out, and what the limits are. Figures from the company's study describe the riders studied.
 */
export type Lesson = Article & { lesson: number };

const A = ({ to, children }: { to: string; children: ComponentChildren }) => <a href={`#/help/${to}`}>{children}</a>;
export const DO_THIS = 'What to do with this';

export const LESSONS: Lesson[] = [
  {
    id: 'what-antogo-measures', lesson: 1, topic: 'numbers', title: 'What Antogo measures, and why', summary: 'The four things Antogo knows about you as a rider, and what each one makes possible.',
    related: ['ftp-steady-state', 'stc', 'effective-power'], terms: ['Verified FTP', 'Effective Load', 'STC demand'],
    body: () => (
      <>
        <p class="h-lead">Antogo works from four measurements: the highest power you can hold in a steady state, the amount of work you can do above that power, how quickly that capacity returns after a hard effort, and how demanding each ride was as a whole. Each answers a different practical question, and together they determine your zones, your workout targets and the training figures you see in the app.</p>
        <h2 class="h-sec">Why power needs to be interpreted</h2>
        <p>A power meter reports how quickly you are doing work at the pedals, in watts. One watt is one joule of work each second, and the joule is the unit in which work and energy are measured. This is a direct description of what you are doing to the bicycle, but it does not say what the effort demands of your body. A power of 250 watts may be a comfortable pace for one rider and an effort that another can hold for only a few minutes. For the same rider, 250 watts for one minute and 250 watts for an hour are very different undertakings.</p>
        <p>To turn power into useful advice, an app has to know something about the rider. Many training apps know one thing, the rider’s functional threshold power, or FTP. It is an essential figure, but it describes a single point in a rider’s ability. Two riders with the same FTP can differ considerably in how long they can ride above it, and in how soon they are able to repeat a hard effort. Antogo therefore measures those abilities as well.</p>
        <FourMeasures />
        <h2 class="h-sec">Verified FTP</h2>
        <p>FTP is the highest power you can hold in a steady state. At or below it, your breathing and the chemistry of your muscles settle at levels that can be maintained. Above it they do not settle, and the effort can last only a limited time. Training zones and most workout targets are set as percentages of FTP, so an error in FTP is passed on to every one of them.</p>
        <p>An FTP is usually worked out by taking a fixed percentage of the result of one short test. Antogo describes an FTP as verified when it has been measured from two different tests, ridden on separate days, with no fixed percentage applied. This makes your zones and targets as accurate as your own test rides allow.</p>
        <h2 class="h-sec">Supra-Threshold Capacity (STC)</h2>
        <p>“Supra-threshold” means above the threshold. Your Supra-Threshold Capacity is the amount of work you can do above your FTP before you have to ease off. It is given in kilojoules, or thousands of joules. When Antogo knows both your FTP and your STC, it can calculate how long you should be able to hold any power above FTP, and it can recognize a workout that contains an effort you would not be able to finish as written. It also uses your STC when it builds your plan, so that the rides it offers are within your reach.</p>
        <h2 class="h-sec">Recovery</h2>
        <p>When you ease off after a hard effort, your STC returns, quickly at first and then more slowly. Riders differ in how much returns in a given time. Antogo’s recovery figure is the share of your STC that was available again after exactly 3 minutes of easy riding in your test. It makes it possible to judge whether the rests in a workout are long enough for you to complete the efforts that follow them.</p>
        <h2 class="h-sec">Effective Power</h2>
        <p>The first three measurements describe you. The fourth describes a ride. Power on the road rises and falls continually, and the average does not fully reflect the demand of an uneven ride. Effective Power is a single figure, in watts, for the steady power that would have made about the same overall demand on your body. It is a new approach, which Antogo chose because it describes what a ride demanded of you as an individual more accurately than the calculation most apps use, which is built around the average of a population of riders. Antogo compares it with your FTP to give the ride’s Effective Intensity, and combines that with the ride’s duration to give its Effective Load. Your fitness, fatigue and form are calculated from the load of each day.</p>
        <h2 class="h-sec">What is measured and what is calculated</h2>
        <p>Your power meter or trainer measures power, and the recording of it is the only direct measurement involved. FTP, STC and recovery are calculated from the power you produced in two test rides, so they depend on your having continued each effort until you could not hold it, and on the power readings being consistent between the two days. Effective Power is calculated from the recording of each ride. None of these figures observes what is taking place inside your muscles. They describe its result, which is what you were able to do, and Antogo shows a range beside your FTP and STC because no test determines them exactly.</p>
        <p>You do not need all four in order to use Antogo. With an FTP from a ramp test, or one you have typed in, your zones, your targets and Effective Power are all available. STC, recovery and the predictions that rest on them appear once you have taken the STC test.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Open Settings, then Thresholds and zones, to see which of these figures Antogo has for you and where each came from. If your FTP is marked as entered by you or as coming from a ramp test, it is a reasonable place to begin, and the STC test in the Library will verify it and measure your STC and recovery at the same time. The test needs a power reading, a trainer that Antogo can control, and a ramp test ridden in Antogo on an earlier day within the previous three weeks. The lessons that follow explain each measurement in turn, beginning with <A to="ftp-steady-state">FTP</A>.</p>
      </>
    ),
  },
  {
    id: 'ftp-steady-state', lesson: 2, topic: 'numbers', title: 'FTP: your steady-state power', summary: 'What changes in your body just below and just above FTP, and why a few watts matter.',
    related: ['ftp-verified', 'stc'], terms: ['FTP', 'Zones'],
    body: () => (
      <>
        <p class="h-lead">Functional threshold power, or FTP, is the highest power you can hold in a steady state. Below it, your body reaches a balance that it is able to maintain. Above it, that balance is never reached, and the time for which you can continue is limited. Your training zones and most of your workout targets are set from this figure, so it helps to understand what it represents.</p>
        <h2 class="h-sec">What a steady state is</h2>
        <p>When you ride at a constant, moderate power, your muscles need energy at a constant rate. Nearly all of it comes from aerobic metabolism, the process in which muscle cells use oxygen to release energy from carbohydrate and fat. In the first few minutes your breathing and heart rate rise, until the oxygen you take in meets what the effort requires, and then they level off. The amount of oxygen your body uses each minute is called oxygen uptake. In a steady state it remains almost constant.</p>
        <p>The amount of lactate in your blood remains steady too. Lactate is a substance the muscles produce when they break down carbohydrate rapidly, and it can itself be used by muscles as a source of energy. At a sustainable power it is removed as fast as it is produced, so its level may be higher than at rest, but it does not keep rising.</p>
        <h2 class="h-sec">What changes above FTP</h2>
        <p>Above a certain power, the aerobic system can no longer meet the whole demand at a steady level. Oxygen uptake does not level off but continues to drift upward toward its maximum. The rest of the energy has to come from two other processes. One uses phosphocreatine, a compound stored in the muscles that releases energy immediately but is present only in a small amount. The other is glycolysis, the rapid breakdown of carbohydrate without waiting for oxygen.</p>
        <p>As long as the power stays above this threshold, the phosphocreatine in the working muscles falls continuously. Hydrogen ions, which make the muscle more acidic, and inorganic phosphate, which is released as phosphocreatine is used, both accumulate. These changes are associated with fatigue, meaning the muscles’ declining ability to produce power. Blood lactate rises over the same period. It is a useful marker of what is happening, because it can be measured in a drop of blood, but it is not considered the cause of the fatigue. Since none of these quantities settles, the effort must eventually end or become easier.</p>
        <h2 class="h-sec">How long each power can be held</h2>
        <p>Sports scientists have found that the time a rider can hold a power above this threshold follows a simple relation. Each rider can do a roughly fixed amount of work above the threshold. The time available is that amount of work divided by the number of watts by which the rider exceeds the threshold.</p>
        <HowLong />
        <p>The rider in the diagram has an FTP of 258 watts and can do 14.3 kilojoules of work above it. At 330 watts, which is 72 watts above FTP, the effort lasts about 3 minutes and 20 seconds. At 280 watts it lasts nearly 11 minutes, and at 270 watts nearly 20. The time grows rapidly as the power approaches FTP, and at or below FTP the relation no longer sets a limit. Rides below FTP do end, of course, but for reasons that this relation does not describe.</p>
        <h2 class="h-sec">Why a few watts matter</h2>
        <p>Raising FTP is a central aim of endurance training, because a higher threshold allows a rider to produce more power while remaining in a steady state. A widely used way to raise it is to spend time close to it, for example in two efforts of 20 minutes just below FTP. Such a session depends on being on the correct side of the threshold.</p>
        <JustBelowJustAbove />
        <p>The diagram shows the same rider at three powers. At 248 watts, 10 watts below FTP, none of the capacity for work above FTP is being used. At 268 watts, only 20 watts more, it is used continuously and is gone in just under 24 minutes, so one effort of 20 minutes uses most of it, and a second would be possible only after a long rest. If this rider’s FTP were set 4% too low, at 248 watts, threshold workouts would be about 10 watts easier than intended, week after week. If it were set too high, the same workouts would become efforts above the threshold, which could not be completed as written or would take longer to recover from.</p>
        <h2 class="h-sec">What FTP approximates</h2>
        <p>The physiological boundary described here exists whether or not anyone measures it. FTP was introduced, when power meters became available to everyday riders, as a practical way to approximate it without a laboratory, and it is often described as the power a rider could hold for about an hour. When researchers measure the boundary itself, from several efforts of different lengths, they call the result Critical Power, or CP. In a 2019 review, Andrew Jones and colleagues described it as the maximal metabolic steady state, meaning the highest rate of energy use at which the body can still reach a balance.</p>
        <p>An FTP is therefore an approximation, and how close it comes depends on the test behind it. The boundary also changes with training. For these reasons FTP is best understood as a figure with a small margin around it, and not as a precise line at which everything changes from one watt to the next.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Look at the status beside your FTP in Settings, under Thresholds and zones, which says whether the figure was entered by you, came from a test, was raised by your rides or has been verified. Then compare it with your experience. If you regularly cannot complete threshold workouts when you are rested, your FTP may be set too high, and if they feel comfortable from beginning to end, it may be too low. In either case a new test is worth more than a guess. The next lesson, on <A to="ftp-verified">what “verified” means</A>, explains how the common tests arrive at an FTP and why Antogo offers a second one.</p>
      </>
    ),
  },
  {
    id: 'ftp-verified', lesson: 3, topic: 'numbers', title: 'Why a tested FTP can be wrong, and what “verified” means', summary: 'How common tests arrive at an FTP, how far they can miss, and how the STC test measures it instead.',
    related: ['ftp-steady-state', 'stc', 'stc-recovery'], terms: ['Verified FTP', 'FTP'],
    body: () => (
      <>
        <p class="h-lead">The FTP tests that most riders take measure one short, hard effort and take a fixed percentage of it. That percentage suits the average rider, but riders differ, and for many of them the result is several percent away from the power they can really sustain. Antogo’s STC test adds a second effort of a different length, which allows your FTP to be measured for you as an individual, without a fixed percentage. This is the more accurate method for most riders, and an FTP obtained in this way is marked as verified.</p>
        <h2 class="h-sec">How the common tests work</h2>
        <p>Riding for an hour at the highest sustainable power is demanding, and few riders do it as a test. Two shorter tests are common. In the 20-minute test you ride as hard as you can for 20 minutes, and FTP is taken as 95% of your average power. In the ramp test the power rises every minute until you cannot continue, and FTP is taken as a fixed share, usually 75%, of the power in your hardest minute. Antogo’s ramp test starts from the same rule, and also takes account of your breathing and your recent hard rides when it has enough of that information.</p>
        <p>Both tests are practical and repeatable, and both are a good way to begin. They have one assumption in common, which is that the same percentage applies to everyone.</p>
        <h2 class="h-sec">Why one percentage cannot suit everyone</h2>
        <p>During a hard effort of 20 minutes or less, you are riding above FTP. The power you produce therefore has two parts: your steady-state power, and additional work above it that you can do only in a limited amount. Antogo calls this limited amount of work your Supra-Threshold Capacity, or STC. The percentage in the rule is there to remove the additional part, and it can do so correctly only if that part is the size the rule expects.</p>
        <p>Consider two riders who both average 300 watts for 20 minutes. The rule gives each of them an FTP of 285 watts. The first has a large STC of 21.6 kilojoules, which contributes 18 watts to a 20-minute effort, so this rider’s steady-state power is 282 watts. The second has a small STC of 8.4 kilojoules, which contributes 7 watts, so this rider’s steady-state power is 293 watts. The test cannot tell the two apart, and gives both the same zones.</p>
        <h2 class="h-sec">How far the rule can miss</h2>
        <p>In our study of more than a million rides from thousands of riders, we compared the FTP given by the 20-minute rule with each rider’s steady-state power, worked out from their best efforts of several different lengths. The rule was close on average: for the middle rider it gave 98% of the measured figure. For individual riders it was less reliable. About 6 riders in 10 received an FTP more than 2% away from their measured steady-state power, and about 1 in 6 received one more than 5% away. Most of the large differences were on the low side, and they were most common among riders with a small STC. A method that measures each rider’s own FTP, as Antogo’s does, is the better method for most riders, because every zone and every workout target is set from that figure.</p>
        <Misses />
        <p>These figures describe the riders we studied. The study did not examine the ramp test, but the ramp test also relies on a fixed percentage of a short effort, so the same reasoning applies to it.</p>
        <h2 class="h-sec">How the STC test measures FTP</h2>
        <p>Two efforts of different lengths make it possible to separate the two parts. A ramp test ends in a short, very hard effort, in which work above FTP plays a large role. The STC test, ridden on a later day, adds a longer effort at a constant power. Your trainer holds a power 10% above your ramp-test FTP, and you ride until you can no longer hold it. After exactly 3 minutes of easy riding, the trainer returns to the same power, and you again ride until you cannot hold it.</p>
        <TwoDays />
        <p>Antogo then looks for the one power at which the work you did above it in the ramp test equals the work you did above it in the first effort of the STC test. That power is your verified FTP, and the amount of work is your STC. The second effort is used to measure recovery and does not affect the FTP.</p>
        <h2 class="h-sec">Why a range is shown</h2>
        <p>A verified FTP is a measurement, and every measurement has a margin. A result might read 258 watts, with a range of 248 to 266. The range allows for two sources of uncertainty. The first is the moment at which you stopped, since on another day you might have held on for a few seconds more or less, and Antogo allows for 10 seconds in either direction. The second is the power reading, which can differ slightly from one day to the next even on the same equipment, and Antogo allows for a difference of 1%. A difference that small can move the calculated FTP by several watts, because the calculation depends on comparing one day with the other.</p>
        <p>The range does not allow for everything. If you were tired on one of the two days, or stopped well before you had to, the result will be affected by more than the range suggests.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>If you train by power regularly, take the ramp test and then, on a later day within three weeks, the STC test. Ride both when you are rested. Use the same trainer and the same power meter for both, and calibrate them first, so that the two days can be compared fairly. In each effort, continue until you truly cannot hold the power.</p>
        <p>The status beside your FTP tells you how the figure was obtained, and only the STC test marks it as verified. Your later rides can show that your FTP has risen, in which case Antogo asks whether you would like to raise it. It never lowers a verified FTP because of your rides, since an easy ride is not evidence that you have become less fit. After about ten weeks Antogo suggests taking the test again.</p>
      </>
    ),
  },
  {
    id: 'stc', lesson: 4, topic: 'numbers', title: 'STC: the work you can do above FTP', summary: 'What Supra-Threshold Capacity is, and how it determines how long you can hold a hard effort.',
    related: ['stc-recovery', 'ftp-verified'], terms: ['Supra-Threshold Capacity', 'Peak STC use', 'STC demand'],
    body: () => (
      <>
        <p class="h-lead">Supra-Threshold Capacity, or STC, is the amount of work you can do above your FTP before you have to ease off. Exercise scientists commonly call this quantity W′ (said “W prime”). Antogo calls it Supra-Threshold Capacity because that name describes what it is. It is close to a fixed amount of work, not a fixed length of time, so it can be used in a short, very hard effort or in a longer, more moderate one. Together with your FTP, it allows Antogo to calculate how long you can hold any power above FTP.</p>
        <h2 class="h-sec">What it is in terms of energy</h2>
        <p>FTP is the highest power you can hold in a steady state, the condition in which your oxygen uptake, breathing and blood lactate remain at stable levels. When you ride above FTP, your aerobic system, which uses oxygen to release energy, is already working at the highest rate it can sustain. The additional energy comes mainly from two other sources: phosphocreatine, a compound in the muscles that releases energy immediately but is present in a small amount, and glycolysis, the rapid breakdown of carbohydrate without waiting for oxygen.</p>
        <p>Both have limits. Phosphocreatine falls as it is used. Hydrogen ions and inorganic phosphate, which are produced as these processes run, accumulate in the muscles and are associated with the loss of the ability to produce power. STC does not measure any one of these separately. It measures their combined result, which is the total amount of work you are able to do above FTP before you have to reduce your power.</p>
        <p>Work is measured in joules. One watt is one joule per second, so riding 40 watts above FTP for 60 seconds uses 2,400 joules, or 2.4 kilojoules, of STC. Only the part of your power that is above FTP counts, because the aerobic system can supply the rest continuously.</p>
        <WorkAbove />
        <h2 class="h-sec">A fixed amount of work, not a fixed time</h2>
        <p>Because STC is an amount of work, the time it lasts depends on how far above FTP you ride. The calculation is a division: your STC in joules, divided by the number of watts above FTP, gives the time in seconds. For a rider with an FTP of 258 watts and an STC of 14.3 kilojoules, riding at 330 watts means riding 72 watts above FTP, and 14,300 divided by 72 is about 199 seconds, or 3 minutes and 20 seconds. At 280 watts, 22 watts above FTP, the same amount of work lasts 10 minutes and 50 seconds.</p>
        <FastAndSlow />
        <p>This also explains why a small change in power can have a large effect on a long, hard effort. Reducing the power from 280 to 270 watts nearly doubles the time available to this rider, from 10 minutes and 50 seconds to 19 minutes and 50 seconds.</p>
        <h2 class="h-sec">Reading “How long can I hold…?”</h2>
        <p>After an STC test, the Thresholds and zones page in Settings shows a table called “How long can I hold…?”. It applies the same division to several powers above your FTP. The times assume that you begin the effort with all of your STC available, which means that you are rested or have been riding easily for some time. If you have recently made another hard effort, the time will be shorter.</p>
        <p>The times are calculations and not promises. Your STC has a range, which is wider in proportion than the range beside your FTP: a result of 14 kilojoules might be shown with a range of 11 to 19. The table also leaves out times longer than 30 minutes, because at those lengths the result says more about your general endurance than about your STC.</p>
        <h2 class="h-sec">Why riders with the same FTP differ</h2>
        <p>STC is not determined by FTP. In our study of more than a million rides from thousands of riders, the middle rider had an STC of about 14 kilojoules, while about 1 rider in 10 had less than about 8 and 1 in 10 had more than about 22. These figures were worked out from everyday riding, so they are less exact for any single rider than a test would be, but they show how wide the differences are.</p>
        <p>The practical consequences are considerable. Suppose that two riders both have an FTP of 258 watts, and that one has an STC of 8.4 kilojoules and the other 22. At 300 watts the first can continue for 3 minutes and 20 seconds, and the second for about 8 minutes and 45 seconds. A workout made up of 5-minute efforts at 300 watts would be impossible for one of them and manageable for the other, although it asks both to ride at the same percentage of FTP. Most training apps set efforts above FTP from FTP alone, and so cannot tell these two riders apart. Antogo measures your STC so that it can.</p>
        <h2 class="h-sec">How Antogo uses your STC</h2>
        <p>Antogo uses your STC in three further places. On the page of a workout with efforts above FTP, STC demand describes how much of your STC the session would use at its hardest moment, from Low to Very high, and it says so when an effort is beyond your STC and could not be finished as written. When Antogo chooses rides for your plan, it leaves out those that would use more than {STC_MOST} of your STC, as <A to="plan-stc-limit">Why your plan does not offer some rides</A> explains. After a ride, Peak STC use shows the largest share of your STC that was in use at any moment. A figure near 100% means that you came close to the point at which you would have had to ease off.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Use the table to choose a realistic power for a climb or a long interval whose approximate duration you know. Before a demanding workout, read its STC demand, and if it is beyond your STC, choose another ride with a lower demand. If your STC is small compared with that of other riders at your FTP, more of the Library’s hardest rides will be beyond it, and your plan will choose others that train the same ability. If it is large, you may find that such efforts are easier than the workout intends.</p>
        <p>If Peak STC use is regularly above 100%, your STC or your FTP is probably set too low, or your power meter is reading too high. Calibrate the power meter, and take the test again. How soon your STC is available for another effort is the subject of the next lesson, on <A to="stc-recovery">recovery</A>.</p>
      </>
    ),
  },
  {
    id: 'stc-recovery', lesson: 5, topic: 'numbers', title: 'Recovery: how STC comes back', summary: 'Why your capacity for hard efforts returns quickly at first and then slowly, and what your own figure means.',
    related: ['stc', 'ftp-verified'], terms: ['Recovery (of STC)', 'STC demand'],
    body: () => (
      <>
        <p class="h-lead">After an effort above FTP, the capacity you have used returns while you ride easily. It returns in two phases, a fast one that is largely complete within the first two minutes and a slow one that continues for many minutes. The balance between the two differs from rider to rider, so Antogo measures how much of your capacity is available again after 3 minutes and uses your figure to judge whether you can repeat a hard effort.</p>
        <h2 class="h-sec">What has to recover</h2>
        <p>Supra-Threshold Capacity, or STC, is the amount of work you can do above your FTP before you have to ease off. Using it changes conditions inside your muscles. The level of phosphocreatine, a compound that releases energy immediately, falls. Hydrogen ions and inorganic phosphate, which are associated with fatigue, accumulate. When your power drops below FTP, the aerobic system can again supply more energy than the effort requires, and these changes begin to reverse.</p>
        <p>Few rides contain only one hard effort. Interval sessions, group rides and hilly routes ask you to ride above FTP repeatedly, and what you can do in a later effort depends on how much of your STC has returned since the previous one.</p>
        <h2 class="h-sec">The fast phase and the slow phase</h2>
        <p>Earlier models of recovery assumed that STC returns in a single process. In 2022, Chorley and colleagues studied trained cyclists in the laboratory and found that two phases described the recovery better. The speed of a phase can be described by its time constant, which is the time it takes to complete about 63% of its course. At one easy power, the averages in that study were about 22 seconds for the fast phase and about 377 seconds, a little over 6 minutes, for the slow one.</p>
        <p>The fast phase is thought to depend largely on the rebuilding of phosphocreatine, which begins as soon as the effort eases. The slow phase is thought to reflect the time needed for the muscles to clear the substances that have accumulated and to return to their normal condition.</p>
        <TwoPhases />
        <p>The diagram shows a rider whose fast phase restores 42% of the STC that was used. After one minute of easy riding, about 46% is back, most of it from the fast phase. By 3 minutes the fast phase has finished and the total is 60%. From that point only the slow phase remains, so the total reaches 72% after 6 minutes and 91% after 15.</p>
        <p>The same pattern fits everyday riding. In our study of more than a million rides, we followed each rider’s STC through their hard rides under both models, with fixed times for each phase. The single-process model implied, on about 1 hard ride in 6, that the rider had gone well beyond their whole STC on a ride they had in fact completed. The two-phase model did so on about 1 in 30.</p>
        <h2 class="h-sec">What your figure means</h2>
        <p>In the STC test you hold one power, above your FTP, until you cannot continue. You then ride easily for exactly 3 minutes and hold the same power again for as long as you can. Because the power is the same, the two times can be compared directly. If the first effort lasts 10 minutes and 50 seconds and the second 6 minutes and 30 seconds, then 60% of the STC used in the first effort was available for the second, and your recovery is shown as 60%.</p>
        <p>Your figure determines how much of your STC belongs to the fast phase. Antogo finds the share with which the published equations give back exactly what you recorded, after 3 minutes at the easy power of your test. The speed of each phase is therefore taken from research, and the share is your own. If a test gives your STC but could not measure your recovery, Antogo uses 36%, the average in the research, until a later test measures yours.</p>
        <h2 class="h-sec">Why the power between efforts matters</h2>
        <p>In 2023, Chorley and colleagues published equations for how recovery depends on the power at which you recover. Both phases become slower as that power approaches FTP, and the slow phase is affected much more. At 30% of FTP the time constants are about 17 seconds and a little over 7 minutes. At 60% of FTP they are about 26 seconds and 10 and a half minutes, and at 85% they are about 37 seconds and 45 minutes. Very close to FTP, recovery almost stops. Antogo applies these equations to every second you ride below FTP, coasting and stops included.</p>
        <ThreePowers />
        <p>After 3 minutes, 62% of the STC is back at 77 watts, 57% at 155 watts and 46% at 219 watts. After 10 minutes the figures are 85%, 78% and 54%. The fast phase remains quick at all three powers, so most of the difference comes from the slow phase, which contributes little at 219 watts.</p>
        <h2 class="h-sec">Why riders differ</h2>
        <p>In the 2023 study the fast phase held 36% of the capacity on average, and about two riders in three fell between 25% and 47%. In practical terms, two trained riders with the same FTP and the same STC may need quite different rests between efforts.</p>
        <TwoRiders />
        <p>In the diagram, Rider A has recovered 75% after 3 minutes and Rider B 45%. After one minute the figures are 64% and 29%, so with short rests Rider A begins the next effort with more than twice as much of the STC that was used. After 10 minutes the difference has narrowed to 89% and 76%. A difference in recovery therefore matters most when the rests are short.</p>
        <h2 class="h-sec">The limits of the figure</h2>
        <p>The equations describe recovery after a single hard effort. The researchers also observed that recovery slowed further after several hard efforts in a row. The equations do not include this, so late in a demanding session you may recover less than Antogo calculates.</p>
        <p>Your figure also depends on both efforts having been held until you could not continue. If you stop the first effort early the figure will be too high, and if you stop the second one early it will be too low.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Consider your recovery figure whenever you choose or design a workout with repeated efforts above FTP. If it is low, allow longer rests, or choose efforts at a lower power, so that each one can be completed. If it is high, short rests are less of an obstacle, and sessions with brief recoveries will be more manageable for you than for many riders with the same FTP.</p>
        <p>During the rests, ride very easily, particularly in the first minute or two, when STC returns fastest. On group rides and in races, remember that a second hard effort soon after the first begins with only part of your STC, and less if you rode close to FTP in between. For workouts in the Library, Antogo makes this calculation for you, and the STC demand on a workout’s page already includes your own recovery, at the power the workout sets for its rests.</p>
      </>
    ),
  },
  {
    id: 'taking-the-tests', lesson: 6, topic: 'numbers', title: 'Taking the tests', summary: 'How to prepare for the ramp test and the STC test, what each asks of you, and what you receive at the end.',
    related: ['ftp-verified', 'stc', 'stc-recovery'], terms: ['Verified FTP', 'Supra-Threshold Capacity (STC)', 'Recovery (of STC)'],
    body: () => (
      <>
        <p class="h-lead">Two tests, ridden on two different days, give Antogo everything it needs to measure you as an individual. The ramp test comes first. The STC test follows on a later day, and together they produce your Verified FTP, your Supra-Threshold Capacity and your Recovery. Each test takes less than an hour, and both are in the Library under Tests.</p>
        <h2 class="h-sec">What you need</h2>
        <p>Both tests are ridden indoors on a smart trainer that Antogo can control, with a power reading from the trainer or from a power meter on the bike. The trainer sets the resistance for you, so you only have to keep pedaling. A heart-rate sensor is useful and is not required. A breathing sensor, if you have one, lets the ramp test find your breathing thresholds as well.</p>
        <p>Use the same trainer and the same power meter for both tests, and calibrate them before each one in the way their maker describes. The two results are compared with each other, so a difference in the power reading between the two days becomes an error in your figures. Ride both tests rested, at a similar time of day if you can, and with a fan and water within reach.</p>
        <h2 class="h-sec">The ramp test</h2>
        <p>After a warm-up, the power the trainer asks for rises by a fixed step every minute. The early minutes are easy. Each later minute is a little harder than the one before, and the test ends when you can no longer keep the pedals turning at the power asked. There is nothing to pace and nothing to decide during the test: you continue until you cannot.</p>
        <p>The result suggests an FTP, the highest power you can hold in a steady state, and gives an estimate of your VO2max, the most oxygen your body can use at full effort. This FTP is a good starting figure. It is not yet verified, because it is worked out with a percentage that suits the average rider, and you are not the average rider. You choose whether to take the suggested figure or keep the one you had.</p>
        <h2 class="h-sec">The STC test</h2>
        <p>The STC test can be ridden from the day after a ramp test, and within three weeks of it. It has two efforts at one set power, which is 10% above the FTP from your ramp test. Antogo gives you that power as a number of watts, and the trainer holds you to it.</p>
        <ol class="h-ol">
          <li><b>The first effort.</b> You ride at the set power for as long as you can. You are not told how long it should last, because the time you manage is the measurement.</li>
          <li><b>Three minutes of easy riding.</b> The trainer drops to half of your FTP for exactly three minutes. Keep pedaling gently.</li>
          <li><b>The second effort.</b> You ride at the same set power again, for as long as you can. It will be shorter than the first, and how much shorter shows how much of your capacity returned in three minutes.</li>
        </ol>
        <TwoDays />
        <p>An effort ends when you press Stop the test, or when your power falls well below the set power and stays there. A pause during an effort ends it, because resting in the middle would change what is being measured.</p>
        <h2 class="h-sec">What the result gives you</h2>
        <p>From the two tests together, Antogo works out the one FTP at which the work you did above it in the ramp test equals the work you did above it in the first effort. That figure is your Verified FTP, and that amount of work is your Supra-Threshold Capacity, or STC. The second effort gives your Recovery, the share of your STC that returned during the three easy minutes. The result page shows all three, each with a range, and you choose whether to use them or to keep the settings you had.</p>
        <p>This is the more accurate way to set an FTP for most riders, because nothing in it assumes that you resemble anyone else. Your zones, your workout targets and the load of every ride are then set from a figure that was measured for you.</p>
        <h2 class="h-sec">When a result is not given</h2>
        <p>The method works best when the first effort lasts between 4 and 20 minutes. If yours was shorter or longer than that, Antogo gives no figures and offers the test again at a slightly lower or higher power, so that the next attempt falls inside that span. If the second effort lasted under 30 seconds, or longer than the first, the test still gives your Verified FTP and STC and says that Recovery was not measured this time. Antogo also withholds a figure when a difference of ten seconds in an effort would have changed the answer too much to trust.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Ride a ramp test first, and take the STC test a day or more later while you are fresh. If you would like to see the ride player before you ride a test, turn on Practice with a simulated trainer in Settings, under Ride player. A practice ride never changes your FTP or any other figure by itself, because its numbers are a made-up rider’s. Antogo suggests taking the STC test again about ten weeks after it verified your FTP, because training changes all three figures. A new plan starts with a test when it needs a number that is not known yet: a ramp test if you ride with power and your FTP is not known, or a threshold heart-rate test if you ride by heart rate alone and your threshold is not known. If no recent hard ride shows that your number is still right, a new plan may include one test too. A plan never schedules the STC test, so choose the day for it yourself, when you are rested and can give a full effort.</p>
      </>
    ),
  },
  {
    id: 'zones', lesson: 7, topic: 'numbers', title: 'Zones, and where they come from', summary: 'What the seven power zones are, what riding in each one trains, and why they move when your FTP is verified.',
    related: ['ftp-steady-state', 'ftp-verified', 'taking-the-tests'], terms: ['Zones', 'FTP', 'Threshold heart rate', 'Breathing thresholds (VT1, VT2)'],
    body: () => (
      <>
        <p class="h-lead">A zone is a band of effort. Riding in different zones asks different things of your body and therefore trains different abilities, which is why each step of a workout asks for one kind of effort and gives you a range to ride in. Antogo sets your power zones as percentages of your FTP, the highest power you can hold in a steady state, so the zones are only as accurate as that one figure.</p>
        <h2 class="h-sec">Why training is divided into zones</h2>
        <p>Your body meets the demand of riding in different ways as the effort rises. At low power almost all of the energy comes from processes that use oxygen and can continue for hours. As the power rises toward FTP, those processes work closer to their limit and you use carbohydrate faster. Above FTP, the demand can no longer be met in a steady state, and the effort can last only a limited time. Training at each of these levels prompts a different adaptation, so a plan needs a way to say how hard each part of a ride should be. Zones are that way.</p>
        <h2 class="h-sec">The seven power zones</h2>
        <p>Antogo uses seven zones, numbered from the easiest to the hardest. Each is a range of power expressed as a percentage of your FTP.</p>
        <ol class="h-ol">
          <li><b>Recovery, below 55% of FTP.</b> Very easy riding that helps you recover between harder days and adds almost no fatigue.</li>
          <li><b>Endurance, 55 to 75%.</b> Riding you can continue for hours. It builds the ability to ride for a long time and makes up most of a sound plan.</li>
          <li><b>Tempo, 75 to 90%.</b> Brisk, steady riding that takes concentration to hold. It builds the ability to sustain a firm pace.</li>
          <li><b>Threshold, 90 to 105%.</b> Riding at and around your FTP. It raises the power you can hold in a steady state.</li>
          <li><b>VO2max, 105 to 120%.</b> Hard efforts of a few minutes that bring your oxygen uptake close to its maximum and raise that maximum.</li>
          <li><b>Anaerobic, 120 to 150%.</b> Very hard efforts of a minute or two that draw heavily on your Supra-Threshold Capacity.</li>
          <li><b>Sprint, above 150%.</b> Efforts from a few seconds to about half a minute, at or near the highest power you can produce.</li>
        </ol>
        <ZoneBar />
        <h2 class="h-sec">Why an error in FTP moves every zone</h2>
        <p>Because each zone is a percentage of FTP, an FTP that is a few percent too high or too low shifts all seven zones by the same proportion. A rider whose true FTP is 258 watts and who trains with a figure of 245 will ride every endurance session, every threshold interval and every hard effort about 5% too easy. The reverse error makes every session too hard, which is the more damaging of the two, because it adds fatigue to every day of the plan.</p>
        <p>This is the practical reason Antogo measures your FTP with two tests. When you take the STC test and choose to use its result, your zones are recalculated from your Verified FTP, and from that day your workout targets are set from a figure measured for you. Rides you did earlier keep the zones of their day, so your history is not rewritten. If you prefer, the page Thresholds and zones in Settings lets you keep your zones on the figure from your ramp test.</p>
        <h2 class="h-sec">Heart-rate and breathing zones</h2>
        <p>Power says what you are doing to the pedals. Heart rate and breathing say how your body is responding. Antogo keeps heart-rate zones as well, set from your threshold heart rate, which is your heart rate when you ride steadily at your FTP. They are used when you ride by heart rate, and for rides recorded without a power meter. Runs and walks have a zone table of their own, because heart rate behaves differently on foot.</p>
        <p>If you use a breathing sensor, Antogo also keeps five breathing zones. They are set from your two breathing thresholds, the two points in a ramp test at which your breathing begins to rise more steeply. The second zone ends at the first threshold and the third ends at the second. They allow a ride to be guided by your breathing, which responds to a change of effort faster than heart rate does.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Open Settings, then Thresholds and zones, to see your zones in watts and in beats per minute, and where your FTP came from. If it is not yet verified, treat your zones as a good first estimate and expect them to shift when you take the STC test. During a workout, ride inside the range the step asks for and do not aim for its top. The whole range trains the ability the step is meant for. Easy steps have only an upper limit, {EASY_TOP_PCT} of your FTP. On the road, where power rises and falls with the ground, judge an easy ride by where you spent most of your time, which the activity’s page shows as time in each zone.</p>
      </>
    ),
  },
  {
    id: 'effective-power', lesson: 8, topic: 'numbers', title: 'Effective Power', summary: 'One figure for how demanding a ride was, how it is worked out, and how it compares with Weighted power.',
    related: ['what-antogo-measures', 'ftp-steady-state'], terms: ['Effective Power', 'Weighted power', 'Effective Intensity', 'Effective Load'],
    body: () => (
      <>
        <p class="h-lead">Effective Power is a single figure, in watts, for how demanding a ride was. It is the steady power that would have made about the same overall demand on your body as the ride you did, with all its changes of pace. Antogo uses it to calculate the intensity and the training load of your rides.</p>
        <h2 class="h-sec">Why average power is not enough</h2>
        <p>If you ride at a constant power, the average describes the ride well. Most rides are not constant. Hills, corners, traffic and other riders make your power rise and fall, and the demand on your body increases more steeply than the power does. Riding at 300 watts instead of 200 asks more of you than riding at 200 instead of 100, although both are an increase of 100 watts. At higher power your muscles use carbohydrate faster, and above FTP, the highest power you can hold in a steady state, substances associated with fatigue accumulate.</p>
        <p>The easy parts of an uneven ride do not fully compensate for the hard parts. Two rides can therefore have the same average power, and the uneven one will usually have been more demanding. A figure intended to describe the whole ride has to be somewhat higher than the average.</p>
        <h2 class="h-sec">How Weighted power corrects for this</h2>
        <p>The most popular correction is the figure that Antogo calls Weighted power. It corresponds to the measurement popularized by TrainingPeaks under its trademarked name, Normalized Power®. Your power is first averaged over 30 seconds at a time. Each of these averages is then raised to the fourth power, meaning that it is multiplied by itself, and the result is then multiplied by itself. Finally the results are averaged across the ride and the fourth root is taken, which returns the figure to watts.</p>
        <p>The reasoning behind this method is sound. The body responds to a change of power with a delay, and the demand rises faster than the power itself. The open question is how much extra weight the hard parts should receive. With the fourth power, a minute at twice the typical power of a ride counts 16 times as much as a typical minute, so a small number of hard moments can raise the figure for the entire ride.</p>
        <ThreeFigures />
        <h2 class="h-sec">How Effective Power is worked out</h2>
        <p>Effective Power uses the same two ideas with different settings, and is calculated in three steps.</p>
        <ol class="h-ol">
          <li><b>The power is followed with a 60-second delay.</b> When you ride harder, your heart rate, breathing and oxygen uptake take a minute or two to rise in response. Antogo keeps a running figure that moves toward your current power in a similar way, quickly at first and then more gradually.</li>
          <li><b>Each value is squared.</b> Squaring a number means multiplying it by itself, which gives more weight to harder riding. A minute at twice the typical power counts 4 times as much as a typical minute.</li>
          <li><b>The squares are averaged, and the square root is taken.</b> This returns the result to watts, so that it can be compared directly with your FTP and your average power.</li>
        </ol>
        <DelayedPower />
        <p>The diagram shows the effect of the delay. A 30-second sprint at 450 watts is over before the running figure has risen even halfway from 150 watts to the power of the sprint. In a 4-minute effort at 280 watts, the running figure rises almost the whole way. Each effort contributes according to how long the body had to respond to it.</p>
        <h2 class="h-sec">An example with short sprints</h2>
        <p>The difference between the methods is greatest on rides with short, very hard efforts. Consider an hour of easy riding at 172 watts that includes twelve sprints of 30 seconds at 450 watts. The sprints take up 6 minutes of the hour, and the average power is 200 watts. Weighted power for this ride is 241 watts, which describes it as equal to an hour of steady riding at 241 watts. Effective Power is 202 watts, only slightly above the average.</p>
        <SprintRide />
        <h2 class="h-sec">What the evidence shows</h2>
        <p>To choose between methods, we compared them with a signal from the body itself. Heart rate is recorded on most rides, and it reflects how hard the heart is working to supply the muscles with oxygen. In our study of more than a million rides from thousands of riders, we used half of each rider’s rides to learn how average heart rate related to each power figure, and then used that relation to predict average heart rate on the other half.</p>
        <p>Effective Power gave the closest predictions, with a typical error of 6.3 beats per minute, compared with 6.6 for average power and 6.9 for Weighted power. It followed heart rate more closely than Weighted power did for about three riders in four. Effective Power is the more accurate figure for most riders.</p>
        <h2 class="h-sec">Why Antogo chose a new approach</h2>
        <p>Effective Power is a new approach. Antogo chose it because it describes what a ride demanded of you as an individual more faithfully than a calculation built around the average of a population of riders. Effective Intensity and Effective Load are calculated from Effective Power and from your own FTP, so they share that advantage. The more your riding or your physiology differs from the average, the greater the advantage becomes, because a calculation built on averages is least accurate for exactly those riders.</p>
        <p>One point helps in reading the figure. Heart rate does not register everything that a very short sprint does to the muscles, so a ride with many sprints can leave your legs tired even when its Effective Power is moderate.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Read Effective Power beside average power. When the two are close, either the ride was steady or its hard moments were too brief to change the overall demand very much. When Effective Power is clearly higher, the ride contained sustained changes of effort. Divided by your FTP, it gives Effective Intensity, where 1.00 means the whole ride was equivalent to riding at FTP. Effective Load combines that intensity with the duration, and an hour at FTP is 100.</p>
        <p>If you are used to conventional figures, expect the new ones to be lower on uneven rides. Compare a ride with others measured in the same way, and do not mix the two sets. Weighted power, Intensity and Training load remain on every activity recorded with power, and you can choose which set the app shows first in Settings, under Metrics.</p>
      </>
    ),
  },
  {
    id: 'effective-intensity', lesson: 9, topic: 'numbers', title: 'Effective Intensity: pacing a ride', summary: 'One number that says how hard a ride is for you, and how to use it while you are riding.',
    related: ['effective-power', 'ftp-steady-state', 'effective-load'], terms: ['Effective Intensity', 'Effective Power', 'FTP'],
    body: () => (
      <>
        <p class="h-lead">Effective Intensity says how hard a ride is for you, as a single number. It is the ride’s Effective Power divided by your FTP. A value of 1.00 means that the ride so far has been as demanding as riding steadily at your FTP for the same time. Because it is measured against your own FTP, the same number means the same thing for every rider, and it can be read during the ride as well as afterward.</p>
        <h2 class="h-sec">Why a ride needs one number</h2>
        <p>Power on the road changes from second to second. Looking at the power of the moment tells you what you are doing now, and it tells you very little about the ride as a whole. Effective Power answers that larger question: it is the steady power that would have placed the same metabolic burden on your body as everything you have ridden so far. Dividing it by your FTP removes the difference between riders. A reading of 200 watts is easy for one rider and hard for another, while an Effective Intensity of 0.80 is firm riding for both.</p>
        <p>Antogo calculates this figure for you as an individual. It rests on Effective Power, which follows what a ride demands of your body more faithfully than calculations built around the average of a population of riders, and on your own FTP. The more accurately your FTP is known, the more the figure can be trusted, which is one reason to verify it.</p>
        <h2 class="h-sec">What the values mean</h2>
        <p>The scale is easiest to learn from a few fixed points. An hour at 1.00 is the hardest hour you can ride in a steady state, by the definition of FTP. Shorter rides can go above 1.00, because you can ride above FTP for a limited time. Antogo labels the rides in its Library by the same scale: a ride below 0.70 is labeled easy, from 0.70 to 0.79 moderate, from 0.79 to 0.87 hard, and above that very hard. A long endurance ride outdoors usually falls well below 0.70, and that is where it should be.</p>
        <IntensityScale />
        <h2 class="h-sec">Reading it during a ride</h2>
        <p>Antogo’s ride player shows Effective Intensity for the ride so far while you ride indoors. The Antogo Cockpit bike computer app for iPhone shows it live on the road, for the whole ride and for the current lap. The figure settles as the ride goes on. In the first few minutes it moves quickly, because a short time of riding is all it has to describe. After the first ten minutes or so it changes slowly, and from then on it is a dependable guide to how the ride is going.</p>
        <h2 class="h-sec">Pacing with it</h2>
        <p>On an endurance ride, choose the value you intend to finish with and watch that the figure stays near it. If it is climbing through the first hour, you are riding harder than you planned, and easing off early costs far less than struggling later. On hilly ground, expect the figure to rise on each climb and fall on each descent. What matters is where it stands over the top of a climb compared with where you want to finish, so let it rise a little on the way up and do not chase it on the way down.</p>
        <p>When you build a plan for an event, the result says what intensity the event is expected to ask of you. Ride the first third of the event slightly below that value. Riders who start above their intended intensity usually slow in the final third by more than they gained at the start.</p>
        <p>In a workout with hard efforts, keep each effort inside its own power range and do not judge it by this figure. Effective Intensity describes the whole ride, so it rises only gradually during a single effort. Read it at the end, where it tells you how hard the session was as a whole.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Before a long ride, decide on the Effective Intensity you mean to finish with, and put the figure on your screen in the ride player or in Antogo Cockpit. Afterward, compare the figure on the activity’s page with the one you intended. Over a few weeks you will learn which values you can hold for two hours, for four, and for a full day, and those are the numbers to pace your events by. If the figure for your easy rides is regularly above 0.70, they are not easy, and the harder sessions in your plan will suffer for it.</p>
      </>
    ),
  },
  {
    id: 'effective-load', lesson: 10, topic: 'numbers', title: 'Effective Load, fitness, fatigue and form', summary: 'How the cost of each ride becomes a load, and how your loads become fitness, fatigue and form.',
    related: ['effective-power', 'effective-intensity', 'both-metrics'], terms: ['Effective Load', 'Fitness', 'Fatigue', 'Form'],
    body: () => {
      // The ranges under Antogo's metrics, which this lesson is about, whichever set the rider has chosen to lead.
      const { much, building, fresh, top } = FIXED.effective.form;
      return (
        <>
          <p class="h-lead">Effective Load is one number for how much a ride took out of you. It combines how hard the ride was with how long it lasted, and it is individual to you, because it is built from what the ride demanded of your body and from your own FTP. Added up day by day, your loads show how much training you are doing, how tired it has left you, and how fresh you are.</p>
          <h2 class="h-sec">From a ride to a load</h2>
          <p>A ride’s load depends on two things. The first is its Effective Intensity, the ride’s Effective Power divided by your FTP. The second is its length. One hour of riding at your FTP scores 100. Two hours at the same intensity score twice as much as one. Intensity counts for more than time: an hour at an Effective Intensity of 0.70 scores about 49, roughly half of an hour at 1.00, although the power is only 30% lower. This reflects experience. An easy hour can be repeated day after day, and an hour at FTP cannot.</p>
          <p>Effective Load is a new approach. Most apps calculate load from figures built around the average of a population of riders. Antogo calculates it from Effective Power and from an FTP measured for you, so it follows your own physiology. The more your riding or your body differs from the average, the more accurate Antogo’s figure is by comparison.</p>
          <h2 class="h-sec">From loads to fitness and fatigue</h2>
          <p>Training works by stress and recovery. A ride tires you, and in recovering from it your body becomes slightly more capable than before. Two running averages of your daily load follow these two effects. Fitness is the average of your daily load over about the last six weeks, in which recent days count more than older ones. It changes slowly and shows how much training your body has become used to. Fatigue is the same kind of average over about the last week. It changes quickly, rising after hard days and falling within a few days of rest.</p>
          <FitnessAndForm />
          <h2 class="h-sec">Form</h2>
          <p>Form is your fitness minus your fatigue, and it says how fresh you are. Fitness rises only while fatigue stands above it, so form is negative whenever your training is building. Antogo names the ranges of form, and its charts shade them. Under Antogo’s metrics the ranges are these.</p>
          <ol class="h-ol">
            <li><b>Building, between −{-much} and −{-building}.</b> You are training more than your body is used to, at a rate it can absorb. This is where fitness is gained.</li>
            <li><b>Too much, −{-much} or lower.</b> You are doing more than you can absorb, and an easier week is due.</li>
            <li><b>Balanced, from −{-building} to +{fresh}.</b> Your training is about what you are used to, as in a recovery week.</li>
            <li><b>Fresh, from +{fresh} to +{top}.</b> You are rested. This is where to be on the day of an event, although staying there for long means that fitness is falling.</li>
          </ol>
          <h2 class="h-sec">Indoor and outdoor rides</h2>
          <p>A steady ride on the trainer has almost the same Effective Load as the load most apps would give it, because steady riding is where the two calculations agree. A ride outdoors, with its surges and pauses, has a lower Effective Load than those apps would report. In our study of more than a million rides from thousands of riders, Effective Load for a typical rider came to about three quarters of the conventional figure. Your fitness number under Antogo’s metrics is therefore lower than the number another app shows for the same riding. The scale is different, and you are not less fit.</p>
          <p>Walks, runs, strength sessions and rides recorded without a power meter have a single load, worked out from heart rate or from their length. It is added to your Effective Load in your weekly totals, your fitness and your fatigue.</p>
          <h2 class="h-sec">{DO_THIS}</h2>
          <p>Read fitness over months and not over days: a line that rises gently through a block of training is the aim. Read fatigue and form over days. When form has been in the Too much range for several days, take the easier week your plan offers. Before an event, let form rise into the Fresh range in the final week by riding less, and accept that fitness will dip slightly as it does. Compare your figures only with your own earlier figures in Antogo, since another app’s numbers are on another scale.</p>
        </>
      );
    },
  },
  {
    id: 'both-metrics', lesson: 11, topic: 'numbers', title: 'Antogo’s metrics and conventional metrics', summary: 'Why Antogo has two sets of figures, how they correspond, and what the Metrics setting changes.',
    related: ['effective-power', 'effective-intensity', 'effective-load'], terms: ['Effective Power', 'Weighted power', 'Intensity', 'Training load'],
    body: () => (
      <>
        <p class="h-lead">Every ride recorded with power has two sets of figures in Antogo. Antogo’s metrics are Effective Power, Effective Intensity and Effective Load. The conventional metrics are Weighted power, Intensity and Training load, which Antogo works out in the way many popular apps and bike computers do. Antogo’s metrics lead, because they describe you as an individual. The conventional metrics remain on every ride so that you can compare with figures from elsewhere.</p>
        <h2 class="h-sec">How the two sets correspond</h2>
        <p>Each set has three figures, and they answer the same three questions. The first is the steady power a ride was worth, which is Effective Power in Antogo’s metrics and Weighted power in the conventional set. Weighted power corresponds to the calculation that many popular apps use, which the lesson on Effective Power describes. The second is that power divided by your FTP, which says how hard the ride was for you: Effective Intensity, or Intensity. The third combines how hard with how long, to give how much the ride took out of you: Effective Load, or Training load.</p>
        <ThreeFigures />
        <h2 class="h-sec">Why Antogo’s metrics lead</h2>
        <p>The conventional calculation was designed around the average of a population of riders, and it gives short surges a very large weight. Effective Power follows what a ride demanded of your own body, and in our study of more than a million rides from thousands of riders it was the more accurate figure for most riders. Effective Intensity and Effective Load are built on it and on your own FTP, so they carry the same advantage into your pacing, your weekly totals, your fitness and your plan. Antogo chose this approach because it is truer to the individual rider.</p>
        <h2 class="h-sec">Why your numbers differ from another app’s</h2>
        <p>On a steady ride the two sets are nearly equal. On a ride with many surges and pauses, Antogo’s figures are lower. If you also look at your rides in another app or on a bike computer, compare its figures with Antogo’s conventional metrics, which are calculated in the same way. Small differences can remain there too. Antogo leaves out the time you were stopped, and it measures every ride against the FTP you had on the day of the ride, where another app may use a different FTP or count stopped time.</p>
        <p>The Antogo Cockpit bike computer app for iPhone has a Metrics choice of its own and offers the figures of both sets as fields on its screens, so you can ride with Effective Power and Weighted power side by side if you wish. A ride recorded in Cockpit arrives in Antogo with both sets. A planned session that Antogo sends to another platform carries the conventional planned load, because that is the scale those platforms work in.</p>
        <h2 class="h-sec">The Metrics setting</h2>
        <p>Settings, under Metrics, lets you choose which set leads. With Antogo’s metrics chosen, Effective Power, Effective Intensity and Effective Load appear first on every screen, and Effective Load feeds your weekly totals, your fitness, fatigue and form, and the size of the weeks in your plan. With conventional metrics chosen, Weighted power, Intensity and Training load take those places. Changing the setting changes every figure at once. Nothing has to be worked out again, because every ride holds both sets, and you can change back at any time.</p>
        <p>A plan that is already on your calendar keeps its sessions when you change the setting. Its weekly figures are restated in the set you chose, and no session moves.</p>
        <h2 class="h-sec">What does not change</h2>
        <p>Your Verified FTP, your STC, your Recovery and your zones are the same under either setting. An activity without power, such as a walk, a run, a strength session or a ride scored from heart rate, has one load under either setting. A ride file you export carries the conventional figures in the places other apps read, with Antogo’s metrics added beside them, so anything you send elsewhere is understood there.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Keep Antogo’s metrics as the leading set unless you have a particular reason to follow the conventional ones, such as a coach who works in them. Whichever you choose, stay with it, and compare a ride only with other rides measured in the same set. When you compare Antogo with another app, use the conventional group on the activity’s page. When you judge your own training, use Antogo’s metrics, because they are the figures that were worked out for you.</p>
      </>
    ),
  },
  {
    id: 'reading-an-activity', lesson: 12, topic: 'numbers', title: 'Reading an activity', summary: 'What each part of an activity’s page tells you, in the order you meet it, and what to look for.',
    related: ['effective-power', 'effective-intensity', 'effective-load'], terms: ['Effective Power', 'Effective Load', 'Watts per heartbeat', 'Heart-rate drift', 'Peak STC use'],
    body: () => (
      <>
        <p class="h-lead">An activity’s page holds everything Antogo knows about one ride. It is arranged from the general to the particular: a line of totals, a verdict against the plan, the recording itself as charts, and then every figure in groups. Reading it in that order takes a minute or two and tells you what the ride was, how it compared with what you intended, and what it says about your fitness.</p>
        <h2 class="h-sec">The totals at the top</h2>
        <p>The first line gives the time you were moving, the distance, the ride’s load, its Effective Power and your average heart rate. Moving time leaves out the time you were stopped, and every other figure on the page is worked out from moving time as well. Effective Power is the power you would have had to hold steadily for the whole ride to place the same metabolic burden on your body. Effective Load combines how hard the ride was with how long it lasted. These two are the figures to compare from one ride to the next.</p>
        <h2 class="h-sec">The verdict against the plan</h2>
        <p>If the ride was a planned session, a line under the totals compares the two. “As planned” means that both the time and the load were within 10% of the plan. Otherwise the line says that the ride was close to the plan, or that it was shorter, longer, harder or easier than planned, and by how much. A ride that was not in your plan has no verdict. It counts toward your week all the same, and the plan takes it into account.</p>
        <ActivityPage />
        <h2 class="h-sec">The recording</h2>
        <p>The charts show the ride second by second: power, heart rate, cadence and speed, and breathing if you wore a breathing sensor. When the ride was a workout, the targets are drawn behind your power, so you can see at a glance where you were inside each range and where you were not. A finished step is on target when its average is inside its range. Moving a pointer or a finger across any chart reads every value at that moment, and the map, if the ride has one, shows where you were. The charts can be drawn by time or by distance.</p>
        <p>Look first at the shape. In a workout, the efforts should resemble one another, with the last as strong as the first. If the power of the later efforts falls while your heart rate stays as high, the session was at the limit of what you could do that day.</p>
        <h2 class="h-sec">The numbers, in groups</h2>
        <p>Below the charts, every figure is gathered into groups. The set of metrics you chose in Settings comes first, and the i beside a figure can be pressed for an explanation.</p>
        <ol class="h-ol">
          <li><b>Antogo’s metrics.</b> Effective Power, Effective Intensity and Effective Load, with the FTP that was used for this ride. A ride is always measured against the FTP you had on its day.</li>
          <li><b>Watts per heartbeat.</b> Effective Power divided by your average heart rate. On rides of the same kind, a figure that rises over the months means that your heart is doing less work for the same power.</li>
          <li><b>Steadiness.</b> Effective Power divided by average power. A figure of 1.00 means that the power was even from one minute to the next. Climbs, intervals and other changes that last for minutes raise it. Surges of a few seconds hardly do.</li>
          <li><b>Heart-rate drift.</b> How much your heart rate rose in the second half of a long, steady ride for the same power. Under 5% is a sign of good endurance fitness.</li>
          <li><b>Peak STC use.</b> The largest share of your Supra-Threshold Capacity that was in use at any moment. It appears once you have taken the STC test.</li>
          <li><b>Conventional metrics.</b> Weighted power, Intensity and Training load, for comparing with other apps.</li>
        </ol>
        <p>Further groups give the time in each power and heart-rate zone, the work done in kilojoules, the energy and carbohydrate used, the conditions, and the device that made the recording.</p>
        <h2 class="h-sec">Correcting an activity</h2>
        <p>A recording is sometimes wrong: a power meter that read high, a ride left running in the car, a session matched to the wrong day of the plan. Correct this activity lets you trim the ride, leave out its power or heart rate, change the FTP it is measured against, or leave it out of your training load. Antogo works the figures out again and marks the activity as corrected, and every correction can be undone. The recording itself is never changed.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>After each ride, read the top line and the verdict, and glance at the shape of the charts. Once a week, open one steady endurance ride and note its Watts per heartbeat and its heart-rate drift, since those two figures show your endurance improving long before a test does. After a hard session, look at Peak STC use: a figure near 100% means the session took everything you had above FTP, and a figure above 100% suggests that your STC has grown and that a new test is due.</p>
      </>
    ),
  },
  {
    id: 'stc-demand', lesson: 13, topic: 'numbers', title: 'STC demand: choosing a ride you can finish', summary: 'How Antogo tells you, before you start, whether the hard efforts in a ride are within your reach.',
    related: ['stc', 'stc-recovery', 'taking-the-tests'], terms: ['STC demand', 'Peak STC use', 'Supra-Threshold Capacity (STC)', 'Recovery (of STC)'],
    body: () => (
      <>
        <p class="h-lead">STC demand tells you, before you ride, how much of your Supra-Threshold Capacity a workout will ask for at its hardest moment. Your Supra-Threshold Capacity, or STC, is the amount of work you can do above your FTP before you have to ease off. Antogo gives the demand as a word on each Library ride’s page, so you can see whether its hard efforts are within your reach. Most training apps cannot tell you this, because they do not measure STC.</p>
        <h2 class="h-sec">Why the same workout suits one rider and not another</h2>
        <p>Workouts set their hard efforts as percentages of FTP. Two riders with the same FTP receive the same targets, and yet one may have twice the capacity above FTP that the other has. For the first rider, four efforts of four minutes at 110% of FTP are demanding and achievable. For the second, the same four efforts cannot be completed, however determined the rider is, because the work they require above FTP is more than that rider has. Without a measurement of STC, neither the rider nor the app can know this in advance. With it, Antogo can.</p>
        <h2 class="h-sec">How the demand is worked out</h2>
        <p>Antogo rides the workout through on your behalf, second by second, at the middle of each range. Every second above your FTP uses some of your STC, in proportion to how far above FTP you are. Every second below FTP gives some back, quickly at first and then more slowly, at the rate measured by your Recovery figure, and more slowly still when the riding between efforts is close to FTP. The demand is the largest share of your STC in use at any moment of the ride.</p>
        <DemandOfARide />
        <h2 class="h-sec">The five words</h2>
        <ol class="h-ol">
          <li><b>Low.</b> The ride uses less than 25% of your STC at its hardest moment.</li>
          <li><b>Moderate.</b> It uses from 25% to 50%.</li>
          <li><b>High.</b> It uses more than 50%, and up to 75%.</li>
          <li><b>Very high.</b> It uses more than 75%, and up to all of your STC. Expect the final efforts to take everything you have.</li>
          <li><b>Beyond your STC.</b> At least one effort asks for more work above FTP than you have available when it begins. Ridden as written, you would not be able to finish it.</li>
        </ol>
        <p>In the Library’s list, a ride is marked only when its demand is beyond your STC, so that the list stays easy to scan. The full word is on the ride’s page. Press the <b>i</b> beside it to see how much of your STC the efforts use.</p>
        <h2 class="h-sec">How your plan uses it</h2>
        <p>Once your STC is measured, Antogo does not offer you a ride that would use more than {STC_MOST} of it. The rule applies when a plan is built, when the plan is checked each day, in the list for replacing a session, and in the rides the coach recommends. With part of your STC left at the hardest moment, you can finish the last effort as well as the first. A gentler ride of the same kind takes the place of one that is left out. If every ride that does the day’s job is above the limit, Antogo chooses the one that uses the least.</p>
        <p>A ride that is already on your calendar is never taken off because of this rule, and neither is one you place yourself. If you edit a plan, it is built again with the rule, and you decide on each change before it is made. Every ride also remains in the Library for you to choose.</p>
        <h2 class="h-sec">After the ride: Peak STC use</h2>
        <p>The same calculation is made from the ride you actually rode. Peak STC use, on the activity’s page, is the largest share of your STC that was in use at any moment. Comparing it with the demand shown beforehand tells you whether you rode the session as written. A figure above 100% means that you did more above FTP than your tested STC allows. That usually shows that your STC has grown since the test, and occasionally that a power reading was too high.</p>
        <h2 class="h-sec">What the figure rests on</h2>
        <p>STC demand is calculated from three measurements of you: your Verified FTP, your STC and your Recovery. It is therefore available once you have taken the STC test. It describes the workout ridden at the middle of each range, so riding at the top of every range asks for more. This matters most at threshold. The middle of a threshold range is usually just below your FTP and uses no STC, while the top can be above your FTP and uses it for the whole length of the effort. Ride threshold efforts near the middle of their range. The way STC returns between efforts follows a published model of recovery, adjusted to the Recovery measured in your own test.</p>
        <p>Until you have taken the STC test, Antogo shows no demand. A figure worked out from an assumed capacity would describe an average rider and would not be a measurement of you. For the same reason, the word beside a workout can change after a new test: a larger STC, a higher FTP or a quicker Recovery each lower the demand of the same workout.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Before you choose a hard session, read its STC demand. A session marked High is a hard day, and it belongs on a day when you are rested. Your plan does not offer you rides above {STC_MOST} of your STC, so choose one marked Very high only when you want an especially hard day. If a ride is marked Beyond your STC, choose another ride of the same kind with a lower demand. If your Peak STC use regularly passes 100% on sessions you complete, take the ramp test and the STC test again, because your figures have improved.</p>
      </>
    ),
  },
];
