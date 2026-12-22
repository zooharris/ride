import type { ComponentChildren } from 'preact';
import type { Article } from '../articles';
import { DelayedPower, FastAndSlow, FourMeasures, HowLong, JustBelowJustAbove, Misses, SprintRide, ThreeFigures, TwoDays, TwoPhases, ThreePowers, TwoRiders, WorkAbove } from './drawings';

/**
 * The lessons of "Understand your numbers" (Build 1, Stage 5a, 22 Dec 2026): longer pages that teach what Antogo
 * measures. Each has a summary a rider can stop at, sections, diagrams with captions, "What to do with this", and the
 * lessons and glossary entries that go with it. `lesson` is its number in the planned set of thirteen; 6, 7 and 9 to 13
 * come later. Plain-text copies are made from these pages by tools/lessonText.ts.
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
        <p>“Supra-threshold” means above the threshold. Your Supra-Threshold Capacity is the amount of work you can do above your FTP before you have to ease off. It is given in kilojoules, or thousands of joules. When Antogo knows both your FTP and your STC, it can calculate how long you should be able to hold any power above FTP, and it can recognize a workout that contains an effort you would not be able to finish as written.</p>
        <h2 class="h-sec">Recovery</h2>
        <p>When you ease off after a hard effort, your STC returns, quickly at first and then more slowly. Riders differ in how much returns in a given time. Antogo’s recovery figure is the share of your STC that was available again after exactly 3 minutes of easy riding in your test. It makes it possible to judge whether the rests in a workout are long enough for you to complete the efforts that follow them.</p>
        <h2 class="h-sec">Effective Power</h2>
        <p>The first three measurements describe you. The fourth describes a ride. Power on the road rises and falls continually, and the average does not fully reflect the demand of an uneven ride. Effective Power is a single figure, in watts, for the steady power that would have made about the same overall demand on your body. Antogo compares it with your FTP to give the ride’s Effective Intensity, and combines that with the ride’s duration to give its Effective Load. Your fitness, fatigue and form are calculated from the load of each day.</p>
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
        <p class="h-lead">The usual FTP tests measure one short, hard effort and take a fixed percentage of it. That percentage suits the average rider, but riders differ, and for some of them the result is several percent away from the power they can really sustain. Antogo’s STC test adds a second effort of a different length, which allows FTP to be measured without a fixed percentage. An FTP obtained in this way is marked as verified.</p>
        <h2 class="h-sec">How the usual tests work</h2>
        <p>Riding for an hour at the highest sustainable power is demanding, and few riders do it as a test. Two shorter tests are common. In the 20-minute test you ride as hard as you can for 20 minutes, and FTP is taken as 95% of your average power. In the ramp test the power rises every minute until you cannot continue, and FTP is taken as a fixed share, usually 75%, of the power in your hardest minute. Antogo’s ramp test starts from the same rule, and also takes account of your breathing and your recent hard rides when it has enough of that information.</p>
        <p>Both tests are practical and repeatable, and both are a good way to begin. They have one assumption in common, which is that the same percentage applies to everyone.</p>
        <h2 class="h-sec">Why one percentage cannot suit everyone</h2>
        <p>During a hard effort of 20 minutes or less, you are riding above FTP. The power you produce therefore has two parts: your steady-state power, and additional work above it that you can do only in a limited amount. Antogo calls this limited amount of work your Supra-Threshold Capacity, or STC. The percentage in the rule is there to remove the additional part, and it can do so correctly only if that part is the size the rule expects.</p>
        <p>Consider two riders who both average 300 watts for 20 minutes. The rule gives each of them an FTP of 285 watts. The first has a large STC of 21.6 kilojoules, which contributes 18 watts to a 20-minute effort, so this rider’s steady-state power is 282 watts. The second has a small STC of 8.4 kilojoules, which contributes 7 watts, so this rider’s steady-state power is 293 watts. The test cannot tell the two apart, and gives both the same zones.</p>
        <h2 class="h-sec">How far the rule can miss</h2>
        <p>In our study of more than a million rides from thousands of riders, we compared the FTP given by the 20-minute rule with each rider’s steady-state power, worked out from their best efforts of several different lengths. The rule was close on average: for the middle rider it gave 98% of the measured figure. For individual riders it was less reliable. About 6 riders in 10 received an FTP more than 2% away from their measured steady-state power, and about 1 in 6 received one more than 5% away. Most of the large differences were on the low side, and they were most common among riders with a small STC.</p>
        <Misses />
        <p>These figures describe the riders we studied and need to be read with some care. They come from the riders’ best efforts in everyday riding and not from formal tests, and the method may make the 20-minute rule appear slightly lower for everyone than it really is. The study did not examine the ramp test. The ramp test also relies on a fixed percentage of a short effort, so the same reasoning applies to it, but we do not have a figure for how far it misses.</p>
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
        <p class="h-lead">Supra-Threshold Capacity, or STC, is the amount of work you can do above your FTP before you have to ease off. It is close to a fixed amount of work, not a fixed length of time, so it can be used in a short, very hard effort or in a longer, more moderate one. Together with your FTP, it allows Antogo to calculate how long you can hold any power above FTP.</p>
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
        <p>The practical consequences are considerable. Suppose that two riders both have an FTP of 258 watts, and that one has an STC of 8.4 kilojoules and the other 22. At 300 watts the first can continue for 3 minutes and 20 seconds, and the second for about 8 minutes and 45 seconds. A workout made up of 5-minute efforts at 300 watts would be impossible for one of them and manageable for the other, although it asks both to ride at the same percentage of FTP.</p>
        <h2 class="h-sec">How Antogo uses your STC</h2>
        <p>Antogo uses your STC in two further places. On the page of a workout with efforts above FTP, STC demand describes how much of your STC the session would use at its hardest moment, from Low to Very high, and it says so when an effort is beyond your STC and could not be finished as written. After a ride, Peak STC use shows the largest share of your STC that was in use at any moment. A figure near 100% means that you came close to the point at which you would have had to ease off.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Use the table to choose a realistic power for a climb or a long interval whose approximate duration you know. Before a demanding workout, read its STC demand, and if it is beyond your STC, choose another session or lower the power of the efforts. If your STC is small compared with that of other riders at your FTP, expect to need lower power in efforts above FTP than a general percentage would suggest. If it is large, you may find that such efforts are easier than the workout intends.</p>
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
        <p>Earlier models of recovery assumed that STC returns in a single process. In 2022, Chorley and colleagues studied trained cyclists in the laboratory and found that two phases described the recovery better. Each phase can be characterized by a time constant, which is the time a process of this kind takes to complete about 63% of its course. The fast phase had a time constant of about 22 seconds, and the slow phase one of about 377 seconds, or a little over 6 minutes.</p>
        <p>The fast phase is thought to depend largely on the rebuilding of phosphocreatine, which begins as soon as the effort eases. The slow phase is thought to reflect the time needed for the muscles to clear the substances that have accumulated and to return to their normal condition. These explanations are consistent with what is known about the muscles, but the link between each phase and a particular process has not been established with certainty.</p>
        <TwoPhases />
        <p>The diagram shows a rider whose fast phase restores 36% of the STC that was used. After one minute of easy riding, about 43% is back, most of it from the fast phase. By 3 minutes the fast phase has finished and the total is 60%. From that point only the slow phase remains, so the total reaches 75% after 6 minutes and 94% after 15.</p>
        <p>The same pattern fits everyday riding. In our study of more than a million rides from thousands of riders, we followed each rider’s STC through their hard rides under both models. The single-process model implied, on about 1 hard ride in 6, that the rider had gone well beyond their whole STC on a ride they had in fact completed. The two-phase model did so on about 1 in 30.</p>
        <h2 class="h-sec">What your figure means</h2>
        <p>In the STC test you hold one power, above your FTP, until you cannot continue. You then ride easily for exactly 3 minutes and hold the same power again for as long as you can. Because the power is the same, the two times can be compared directly. If the first effort lasts 10 minutes and 50 seconds and the second 6 minutes and 30 seconds, then 60% of the STC used in the first effort was available for the second, and your recovery is shown as 60%.</p>
        <p>From this figure Antogo works out how much of your recovery belongs to the fast phase, using the time constants published by Chorley and colleagues. The time constants are therefore taken from research, and the share is your own. Until you have taken the test, Antogo uses a typical value from published research wherever it needs one.</p>
        <h2 class="h-sec">Why the power between efforts matters</h2>
        <p>STC returns because, below FTP, the aerobic system can supply more energy than the riding requires. The further below FTP you ride, the more it has available for recovery. In the models published by Skiba and colleagues, the rate of recovery therefore depends on the gap between the rider’s threshold and the power at which they are riding.</p>
        <p>Your figure is measured at one easy power, half of the FTP from your ramp test. For any other power, Antogo adjusts both time constants according to how far below FTP you are. At half the distance below FTP that you rode at in the test, recovery takes place at half the measured rate, and at FTP nothing returns. While you coast or stand still, it is faster than in the test. The research supports the principle, but the straight-line form of the adjustment is Antogo’s own choice.</p>
        <ThreePowers />
        <p>In the diagram, 60% of the STC is back after 3 minutes at 126 watts, the easy power of the test. At 190 watts the figure is 49%, and at 230 watts, which is close to this rider’s FTP, it is 35%.</p>
        <h2 class="h-sec">Why riders differ</h2>
        <p>In the laboratory study the fast phase accounted for about 48% of the recovery on average, but the differences between riders were large, with a standard deviation of about 18 percentage points. In practical terms, two trained riders with the same FTP and the same STC may need quite different rests between efforts.</p>
        <TwoRiders />
        <p>In the diagram, Rider A has recovered 75% after 3 minutes and Rider B 45%. After one minute the figures are 62% and 24%, so with short rests Rider A begins the next effort with more than twice as much of the STC that was used. After 10 minutes the difference has narrowed to 92% and 82%. A difference in recovery therefore matters most when the rests are short.</p>
        <h2 class="h-sec">The limits of the figure</h2>
        <p>The test measures recovery at one easy power, after one long effort. What Antogo shows for other powers, in Peak STC use and STC demand, is calculated from that measurement. The figure also depends on both efforts having been held until you could not continue. If you stop the first effort early the figure will be too high, and if you stop the second one early it will be too low.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Consider your recovery figure whenever you choose or design a workout with repeated efforts above FTP. If it is low, allow longer rests, or choose efforts at a lower power, so that each one can be completed. If it is high, short rests are less of an obstacle, and sessions with brief recoveries will be more manageable for you than for many riders with the same FTP.</p>
        <p>During the rests, ride very easily, particularly in the first minute or two, when STC returns fastest. On group rides and in races, remember that a second hard effort soon after the first begins with only part of your STC, and less if you rode close to FTP in between. For workouts in the Library, Antogo makes this calculation for you, and the STC demand on a workout’s page already includes your own recovery, at the power the workout sets for its rests.</p>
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
        <p>Effective Power gave the closest predictions, with a typical error of 6.3 beats per minute, compared with 6.6 for average power and 6.9 for Weighted power. It followed heart rate more closely than Weighted power did for about three riders in four. The differences are modest in size, and the strength of the result lies in how many riders it holds for. For about one rider in four, Weighted power was the closer of the two.</p>
        <p>The evidence has limits. Heart rate does not register everything that a hard sprint does to the muscles, so a low Effective Power does not mean that the sprints in a ride were easy. The study also found that no way of calculating training load was clearly better at predicting a rider’s later performance. Our claim is a narrower one: for most of the riders we studied, Effective Power gave a closer account of the body’s response to the ride they had just done.</p>
        <h2 class="h-sec">{DO_THIS}</h2>
        <p>Read Effective Power beside average power. When the two are close, either the ride was steady or its hard moments were too brief to change the overall demand very much. When Effective Power is clearly higher, the ride contained sustained changes of effort. Divided by your FTP, it gives Effective Intensity, where 1.00 means the whole ride was equivalent to riding at FTP. Effective Load combines that intensity with the duration, and an hour at FTP is 100.</p>
        <p>If you are used to conventional figures, expect the new ones to be lower on uneven rides. Compare a ride with others measured in the same way, and do not mix the two sets. Weighted power, Intensity and Training load remain on every activity recorded with power, and you can choose which set the app shows first in Settings, under Metrics.</p>
      </>
    ),
  },
];
