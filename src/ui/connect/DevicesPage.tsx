import { BIKE_COMPUTER_NAME } from '../../appName';
import { PageHead } from '../PageHead';
import { Card, Crumbs, HUB, Step, Ticks } from './parts';
import { useHubState } from './state';
import { WhereWorkoutsGo } from './IntervalsPage';
import { INTERVALS_IS } from '../intervalsWords';

/**
 * Settings › Connections › Bike computer or watch (11 Dec 2026): how Antogo's workouts reach the rider's own devices
 * today. As a file, from any workout or many at once; and, with Intervals.icu connected, delivered for the rider.
 */
export function DevicesPage() {
  const s = useHubState();
  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Bike computer or watch" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Bike computer or watch' }]} />
      <p class="cx-lead">Take any workout to your bike computer, watch or indoor app as a file. Antogo can also send a workout to your Intervals.icu account, if you have connected it.</p>
      <div class="cx-two">
        <Card title="What goes out"><Ticks items={['Any workout from your calendar or the Library, with its steps and targets', 'Many at once, from Export', 'Your finished rides and activities too, as files other apps take']} /></Card>
        <Card title="Which file"><Ticks items={['.fit for Garmin, Wahoo, Hammerhead and most bike computers and watches', '.zwo for Zwift and other indoor apps', 'Your targets in power or heart rate, as you set in Settings']} /></Card>
      </div>
      <section class="cx-card" style="padding-bottom:6px">
        <h2>As a file</h2>
        <Step n={1} title="Open the workout" done={false}><p>On the Calendar or in the Library, open the workout you want to ride.</p><div><a class="btn sm" href="#/library">Open the Library</a></div></Step>
        <Step n={2} title="Download it" done={false}><p>Press Download and choose .fit or .zwo. Many at once: Export.</p><div><a class="btn sm" href="#/export">Open Export</a></div></Step>
        <Step n={3} title="Put it on your device" done={false} last><p>Copy the file to your bike computer or watch the way its maker describes (often through its own app), or open it in your indoor app.</p></Step>
      </section>
      {s?.cockpit && <Card title={BIKE_COMPUTER_NAME}><p><b>Connected through your Antogo folder.</b> Use Send to {BIKE_COMPUTER_NAME} on a workout: it arrives there directly, no file needed.</p></Card>}
      {s?.intervals ? <WhereWorkoutsGo /> : (
        <Card title="Through your Intervals.icu account"><p>{INTERVALS_IS} It has its own connections to a number of platforms. If you send a workout to your Intervals.icu account, you may be able to set Intervals.icu to pass it on to a platform you have connected there. See Intervals.icu's own documentation for how. <a href={`${HUB}/intervals`}>Connect Intervals.icu</a></p></Card>
      )}
    </div>
  );
}
