import { useState } from 'preact/hooks';
import { BIKE_COMPUTER_NAME } from '../../appName';
import { thisDevice } from '../../shell';
import { AddFilesButton } from '../AddFiles';
import { PageHead } from '../PageHead';
import { toast } from '../Toast';
import { notify } from '../store';
import { devicesWords } from '../../data/deviceWords';
import { ago } from '../stepWords';
import { turnSaveOff, turnSaveOn } from '../../health';
import { Crumbs, Glyph, HUB, Pill, Promise_, ROUTES_WORDS, Row, Section, Switch, Tile } from './parts';
import { onAuto, useHubState, type HubState } from './state';
import { INTERVALS_IS, INTERVALS_STANDING } from '../intervalsWords';
import { READING_KINDS } from '../../data/sources';
import { garminKeyWords, keyWords } from '../dataWords';

/**
 * Settings › Connections (11 Dec 2026, boards 1 and 5): one page for everything Antogo can connect to, in the order the
 * rider thinks of it. It opens with Antogo working by itself and the rider's data staying theirs, then four numbered
 * sections: bringing training in, sending it out, keeping devices in step, the coach. Each row says what it does, how
 * it stands, and offers one action; its "i" explains it in place. Only what applies here and works is shown.
 */
export function Hub() {
  const s = useHubState();
  return (
    <div class="cx cx-hub">
      <PageHead back={{ label: 'Settings', href: '#/settings' }} title="Connections" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections' }]} />
      <p class="cx-lead">Antogo works by itself. Everything on this page is optional, and you can add or remove a connection at any time.</p>
      <Promise_ />
      {s ? <HubBody s={s} /> : <p class="faint small">Reading how your connections stand…</p>}
    </div>
  );
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : 'This device');
const state = (on: boolean, yes: string, no: string, kind: 'on' | 'acc' | 'warn' = 'on') => <Pill kind={on ? kind : 'off'}><span class="cx-pt">{on ? yes : no}</span></Pill>;
const go = (href: string, label: string, primary = false) => <a class={`btn sm${primary ? ' primary' : ''}`} href={href}>{label}</a>;

function HubBody({ s }: { s: HubState }) {
  const auto = onAuto(s.sources);
  const total = READING_KINDS.length;
  const folderOn = s.via === 'folder' && !!s.folder.joined;
  const healthState = s.healthHere ? state(s.healthRead, 'On', 'Off') : state(s.healthArrived, 'On, from your iPhone', 'Off');
  return (
    <>
      <Section n={1} id="cx-in" title="Bring your training in" caption="Four ways. Use one, several, or none.">
        {/* Listed everywhere (11 Dec 2026, Todd): in a browser, where Garmin gives no answer, the row says where it is used, as Apple Health's does on a Mac. */}
        {(
          <Row icon="maker" name="Garmin" href={`${HUB}/garmin`}
            what={<><span class="long">Rides, sleep and recovery, fetched straight from Garmin with your own key. The most complete copy.</span><span class="short">Straight from Garmin, with your key</span></>}
            explain={s.garminHere ? 'Garmin lets every account holder make a personal key for their own data. With it, Antogo fetches your rides and your sleep and recovery readings straight from Garmin: the most complete copy there is. ' + garminKeyWords(thisDevice()) : 'Garmin lets every account holder make a personal key for their own data. With it, Antogo fetches your rides and your sleep and recovery readings straight from Garmin: the most complete copy there is. Garmin does not answer a web browser, so the key is used in the Antogo app for the Mac, iPhone or iPad. What the app fetches there reaches this browser through your Antogo folder.'}
            state={s.garminHere ? state(s.garminKey && s.garminOn, 'Connected', s.garminKey ? 'Key saved, not fetching' : 'Not connected') : state(false, '', 'Used in the Mac, iPhone and iPad apps')}
            action={go(`${HUB}/garmin`, !s.garminHere ? 'How it works' : s.garminKey ? 'Manage' : 'Connect')} />
        )}
        <Row icon="heart" name="Apple Health" href={`${HUB}/apple-health`}
          what={<><span class="long">What your Apple Watch and other apps have saved {s.healthHere ? `on ${thisDevice()}` : 'on your iPhone'}.</span><span class="short">From your Apple Watch and other apps</span></>}
          explain="The Health app on your iPhone collects what your Apple Watch and your other apps record: sleep, heart rate, workouts and more. Antogo can read the readings you allow. It is ideal for an Apple Watch; other brands save only part of what they record there."
          state={healthState} action={go(`${HUB}/apple-health`, s.healthHere && !s.healthRead ? 'Set up' : 'Manage')} />
        <Row icon="link" name="Intervals.icu" href={`${HUB}/intervals`}
          what={<><span class="long">If you use Intervals.icu, Antogo receives whatever your devices send there.</span><span class="short">Whatever your devices send there</span></>}
          explain={`Intervals.icu is a training service many riders already use. It is ${INTERVALS_STANDING}. Connected to your account there, Antogo receives the rides and readings your bike computer or watch sends it, and can place workouts on your Intervals.icu calendar. It is one choice among several.`}
          state={state(s.intervals, 'Connected', 'Not connected')} action={go(`${HUB}/intervals`, s.intervals ? 'Manage' : 'Connect')} last={false} />
        <Row icon="file" name="Files" last
          what={<><span class="long">Add any ride file by hand, or drop it in your Antogo folder. Always available.</span><span class="short">Add any ride file by hand</span></>}
          explain="Any .fit, .tcx or .gpx file from any device or app, or your device maker's whole-account export. It needs nobody's permission and always works. A ride already here is never added twice."
          action={<AddFilesButton label="Add files" />} />
      </Section>

      <a class="cx-link-card" href={`${HUB}/sources`}>
        <Tile name="sources" />
        <span class="cx-t"><b>Sources<span class="long">: which one Antogo trusts for each reading</span></b>
          <span><span class="long">The same ride or night can arrive by two routes. Antogo keeps one. </span>{auto === total ? `All ${total} readings are on Automatic.` : `${auto} of ${total} readings on Automatic; ${total - auto} chosen by you.`}</span></span>
        <Glyph name="chev" />
      </a>

      <Section n={2} id="cx-out" title="Send your training out" caption="Where Antogo can deliver workouts and finished sessions.">
        {s.cockpit && (
          <Row icon="cockpit" name={BIKE_COMPUTER_NAME} href={`${HUB}/folder`}
            what={<><span class="long">Workouts go straight to Cockpit on your iPhone. Rides you record there come back.</span><span class="short">Workouts, directly</span></>}
            explain={`${BIKE_COMPUTER_NAME} is Antogo's bike computer for the iPhone. It uses your Antogo folder too, so today's planned ride and any workout you send it arrive directly, and the rides you record on it come back here. ${ROUTES_WORDS}`}
            state={state(true, s.cockpitAt ? `Connected · seen ${ago(s.cockpitAt)}` : 'Connected', '')} action={go(`${HUB}/folder`, 'Manage')} />
        )}
        <Row icon="watch" name="Bike computer or watch" href={`${HUB}/devices`}
          what={<><span class="long">Download any workout as a file: .fit (Garmin, Wahoo) or .zwo.{s.intervals ? ' Or send a workout to your Intervals.icu account.' : ''}</span><span class="short">As a .fit or .zwo file{s.intervals ? ', or to Intervals.icu' : ''}</span></>}
          explain={`Any workout can be downloaded as a file your bike computer, watch or indoor app takes. Antogo can also send a workout to your Intervals.icu account, if you have connected it. ${INTERVALS_IS} It has its own connections to a number of platforms. If you send a workout to your Intervals.icu account, you may be able to set Intervals.icu to pass it on to a platform you have connected there. See Intervals.icu's own documentation for how.`}
          action={go(`${HUB}/devices`, 'How to')} />
        <SaveRow s={s} />
      </Section>

      <Section n={3} id="cx-step" title="Keep your devices in step" caption="Your devices exchange data through your Antogo folder. Whatever one device brings in, the others receive.">
        <Row icon="folder" name="Your Antogo folder" href={`${HUB}/folder`} last
          what={folderOn ? <>{s.folder.label ? `${s.folder.label}. ` : ''}{cap(devicesWords(s.folder.devices ?? []))}.{s.folder.last ? ` Last combined ${ago(s.folder.last)}.` : ''}</> : <><span class="long">Choose the same folder on each of your devices, and they keep each other up to date.</span><span class="short">Not connected</span></>}
          explain="Your Antogo folder is in cloud storage you already have, such as iCloud Drive or Dropbox. Choose the same folder on each device, and your plan, calendar, settings, rides and readings reach all of them. Nothing goes through Antogo, the company."
          state={state(folderOn && !s.folder.fault, 'Connected', s.via === 'note' && s.intervals ? 'Through Intervals.icu' : 'Not connected', 'on')} action={go(`${HUB}/folder`, folderOn ? 'Manage' : 'Set up')} />
      </Section>

      <Section n={4} id="cx-coach" title="Your coach" caption="Optional. Bring a key from the AI provider you choose. Everything else in Antogo works in full without one.">
        <Row icon="coach" name={s.coachKey ? s.providerName : 'An AI coach'} href={`${HUB}/coach`} last
          what={s.coachKey ? <>Advises from your training.{(s.healthArrived || s.healthRead) ? <> Apple Health readings: {s.answer?.answer === 'yes' && s.answer.provider === s.provider ? 'shared with your coach.' : 'not shared.'}</> : null}</> : <><span class="long">Not set up. Antogo works in full without one.</span><span class="short">Not set up</span></>}
          explain={"With a key from Anthropic, OpenAI or Google, a coach reads your training and advises you each day. Your data goes from your device straight to that provider, under your own account. " + keyWords('the provider')}
          state={state(s.coachKey, 'Key saved', 'No key')} action={go(`${HUB}/coach`, s.coachKey ? 'Manage' : 'Set up')} />
      </Section>
      <p class="cx-legend faint small"><span class="cx-dot on" /> connected or on <span class="cx-dot" /> not connected or off</p>
    </>
  );
}

/** "Save to Apple Health": a switch where Apple Health is, its home said where it is not. */
function SaveRow({ s }: { s: HubState }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const change = async (on: boolean) => {
    setBusy(true); setSaid(null);
    try {
      if (on) { const r = await turnSaveOn(); if (!r.on && r.said) setSaid(r.said); else toast({ ok: true, text: 'Sessions you ride in Antogo will be saved to Apple Health when you save them.' }); }
      else await turnSaveOff();
      notify();
    } finally { setBusy(false); }
  };
  return (
    <Row icon="heart" name="Save to Apple Health" last
      what={<><span class="long">Sessions you ride in Antogo's player are saved as workouts in the Health app.</span><span class="short">Sessions you ride in Antogo</span>{said && <span class="cx-said">{said}</span>}</>}
      explain="Each session you ride in Antogo's player is saved once, when you save it, as a cycling workout with its time, pauses, distance, energy, heart rate, power, cadence and speed. Nothing that came from Garmin, a file, Intervals.icu or Apple Health itself is written, and other apps see it as Antogo's, so nothing is counted twice."
      state={s.healthHere ? undefined : <Pill kind="off"><span class="cx-pt">Turned on in the iPhone or iPad app</span></Pill>}
      action={s.healthHere ? <Switch on={s.healthSave} label="Save to Apple Health" disabled={busy} onChange={(v) => void change(v)} /> : undefined} />
  );
}
