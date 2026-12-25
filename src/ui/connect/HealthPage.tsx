import { useEffect, useState } from 'preact/hooks';
import { db } from '../../data/db';
import { KIND_NAME, sourceRows, type ReadingKind } from '../../data/sources';
import { companyName } from '../../coach/gate';
import { HEALTH_WORDS, readHealth, removeHealthReadings, turnReadOff, turnReadOn } from '../../health';
import { thisDevice } from '../../shell';
import { today } from '../../engine/load';
import { fmtDate } from '../derived';
import { ask } from '../ask';
import { PageHead } from '../PageHead';
import { notify } from '../store';
import { toast } from '../Toast';
import { ago } from '../stepWords';
import { Card, Crumbs, HUB, Pill, Switch, Tile, Ticks } from './parts';
import { useHubState, type HubState } from './state';
import { CoachQuestionSheet } from './CoachQuestion';

/**
 * Settings › Connections › Apple Health (11 Dec 2026). On the iPhone and iPad (board 6): the switch, off for everyone,
 * what happens when it is turned on, what Antogo asks to read and why; then what has arrived, Fetch now, and how to
 * turn it off and take away what was read. On a Mac or in a browser (board 3): it is turned on from the iPhone or iPad;
 * what has arrived here, who wrote it and when; the coach's answer; nothing to switch on here.
 */
export function HealthPage() {
  const s = useHubState();
  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Apple Health" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Apple Health' }]} />
      {!s ? <p class="faint small">Reading…</p> : s.healthHere ? <OnPhone s={s} /> : <Elsewhere s={s} />}
    </div>
  );
}

interface Arrival { kind: ReadingKind; writer: string; last: string }
/** What has arrived from Apple Health, by kind: the latest writer and when; and the workouts read this month. */
function useArrivals(): { rows: Arrival[]; workouts: { month: number; writer?: string; last?: string } } | null {
  const [a, setA] = useState<ReturnType<typeof useArrivals>>(null);
  useEffect(() => {
    void (async () => {
      const rows: Arrival[] = [];
      for (const r of await sourceRows()) {
        const h = r.available.filter((x) => x.id.startsWith('health:')).sort((x, y) => y.last.localeCompare(x.last))[0];
        if (h && r.kind !== 'rides') rows.push({ kind: r.kind, writer: h.id.slice('health:'.length), last: h.last });
      }
      const rides = (await db.rides.filter((r) => !!r.health).toArray()).sort((x, y) => y.date.localeCompare(x.date));
      const month = today().slice(0, 7);
      setA({ rows, workouts: { month: rides.filter((r) => r.date.startsWith(month)).length, writer: rides[0]?.health, last: rides[0]?.date } });
    })();
  }, []);
  return a;
}
const when = (day: string, kind: ReadingKind) => {
  const t = today();
  if (day === t) return kind === 'sleep' || kind === 'hrv' || kind === 'respiration' || kind === 'spO2' ? 'Last night' : 'Today';
  const n = Math.round((Date.parse(`${t}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 864e5);
  return n === 1 ? 'Yesterday' : n < 14 ? `${n} days ago` : fmtDate(day, { month: 'short', day: 'numeric', year: 'numeric' });
};

function ArrivedCard({ title, last }: { title: string; last?: string }) {
  const a = useArrivals();
  const nothing = a && !a.rows.length && !a.workouts.last;
  return (
    <Card title={title}>
      <p class="faint" style="margin:0">{nothing ? 'Nothing has arrived from Apple Health yet.' : <>Each reading shows which app or device wrote it into Apple Health.{last ? ` Last read ${ago(last)}.` : ''}</>}</p>
      {a && !nothing && (
        <div class="cx-readings">
          {a.rows.map((r) => <div key={r.kind} class="cx-reading"><b>{KIND_NAME[r.kind]}</b><span>{r.writer === 'Health app' ? 'Health app, typed in' : r.writer}</span><small>{when(r.last, r.kind)}</small></div>)}
          {a.workouts.last && <div class="cx-reading"><b>Rides and workouts</b><span>{a.workouts.writer}</span><small>{a.workouts.month ? `${a.workouts.month} this month` : `Last on ${fmtDate(a.workouts.last, { month: 'short', day: 'numeric' })}`}</small></div>}
        </div>
      )}
      <div><a href={`${HUB}/sources`} class="small" style="font-weight:600">Choose which source Antogo uses for each reading</a></div>
    </Card>
  );
}

function CoachCard({ s }: { s: HubState }) {
  const [asking, setAsking] = useState(false);
  if (!s.coachKey) return <Card title="Your coach"><p>No coach key is saved. If you add one, Antogo asks you once before any Apple Health reading is shared with it.</p></Card>;
  const a = s.answer && s.answer.provider === s.provider ? s.answer : null;
  return (
    <Card title="Your coach">
      <p>Apple Health readings are <b>{a?.answer === 'yes' ? 'shared with your coach' : 'not shared with your coach'}</b> ({s.providerName}).{a ? ` You said ${a.answer} on ${fmtDate(a.at.slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' })}.` : ''}</p>
      <div><button class="btn sm" onClick={() => setAsking(true)}>{a ? 'Change' : 'Answer now'}</button></div>
      {asking && <CoachQuestionSheet provider={s.provider} onDone={() => { setAsking(false); notify(); }} />}
    </Card>
  );
}

const GOOD_TO_KNOW = ['Ideal for an Apple Watch. Garmin, Oura and Whoop save only part of what they record into Apple Health; for those, connect the maker directly as well.', 'Apple Watch measures HRV differently from other brands, so Antogo keeps a separate baseline for each source.'];

function Elsewhere({ s }: { s: HubState }) {
  const folder = s.via === 'folder' && !!s.folder.joined;
  return (
    <>
      <p class="cx-lead">Apple Health lives on an iPhone or iPad. It is turned on there, and its readings arrive on {thisDevice()} through your Antogo folder. {s.healthArrived ? <Pill kind="on">On, from your iPhone</Pill> : <Pill>Off</Pill>}</p>
      <div class="cx-promise"><Tile name="phone" /><span><b>To turn it on, off, or change what is read:</b> open Antogo on your iPhone or iPad, then Settings › Connections › Apple Health. {thisDevice().replace(/^t/, 'T')} has no Health app, so there is nothing to switch on here.</span></div>
      {!folder && <div class="cx-note" role="note"><span class="cx-ib" aria-hidden="true">i</span><span><b>Your Antogo folder brings the readings here.</b> Choose the same folder on {thisDevice()} and on your iPhone or iPad, and what Apple Health gives Antogo there arrives here too. <a href={`${HUB}/folder`}>Keep your devices in step</a></span></div>}
      <ArrivedCard title="What has arrived from your iPhone or iPad" />
      <div class="cx-two"><CoachCard s={s} /><Card title="Good to know"><Ticks items={GOOD_TO_KNOW} /></Card></div>
      {s.healthArrived && <RemoveRow s={s} />}
    </>
  );
}

export const REMOVE_QUESTION = 'Remove what was read, and stop reading?\n\nReading from Apple Health is turned off. The readings and workouts Antogo read from it, and any heart rate or calories it added to your other activities from there, are removed from this device now, and from your other devices the next time Antogo opens on each. In your Antogo folder, the files made from those workouts are emptied, and each device writes its own file again without the readings when it next opens; a device you no longer open leaves its file as it is.\n\nThe Health app is not changed, and readings from your other sources stay. A session on your calendar that one of those workouts completed stays marked as done. What your coach has already written stays, and so does any backup file you made: restoring it brings back what it holds. You can turn reading on again at any time.';
/** Taking away what was read, wherever Apple Health readings are, whether or not reading is on (24 Dec 2026). */
function RemoveRow({ s }: { s: HubState }) {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!await ask(REMOVE_QUESTION, { ok: 'Remove and stop reading', cancel: 'Cancel' })) return;
    setBusy(true);
    try {
      const r = await removeHealthReadings();
      notify();
      toast({ ok: true, text: `Removed ${r.days} ${r.days === 1 ? 'day' : 'days'} of readings and ${r.activities} ${r.activities === 1 ? 'workout' : 'workouts'} read from Apple Health. Reading is off.` });
    } finally { setBusy(false); }
  };
  return <div class="cx-off"><span>{s.healthRead ? <><b>Turning it off</b> stops reading. What was read stays in Antogo, on all your devices, until you remove it here.</> : <><b>What was read from Apple Health</b> stays in Antogo, on all your devices, until you remove it here.</>}</span><button class="btn sm danger" disabled={busy} onClick={() => void remove()}>Remove what was read</button></div>;
}

function OnPhone({ s }: { s: HubState }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const prog = s.healthProgress;
  const flip = async (on: boolean) => {
    setBusy(true); setSaid(null);
    try {
      if (on) { const r = await turnReadOn(); if (!r.on && r.said) setSaid(r.said); }
      else await turnReadOff();
      notify();
    } finally { setBusy(false); }
  };
  const fetchNow = async () => {
    setBusy(true);
    try {
      const r = await readHealth();
      notify();
      toast(r.locked ? { ok: false, text: HEALTH_WORDS.locked } : r.error ? { ok: false, text: r.error } : { ok: true, text: r.days || r.added || r.matched ? `Read from Apple Health: ${r.days} ${r.days === 1 ? 'day' : 'days'} of readings${r.added ? `, ${r.added} new ${r.added === 1 ? 'workout' : 'workouts'}` : ''}.` : 'Nothing new in Apple Health since the last read.' });
    } finally { setBusy(false); }
  };
  return (
    <>
      <p class="cx-lead">Let Antogo read what your Apple Watch and other apps have saved in the Health app.</p>
      <div class="cx-switch-row">
        <span><b>Read from Apple Health</b><small>{s.healthRead ? (prog?.last ? `On. Last read ${ago(prog.last)}.` : 'On.') : 'Off. Nothing is read until you turn this on.'}</small>{said && <small style="color:var(--warn)">{said}</small>}</span>
        <Switch on={s.healthRead} label="Read from Apple Health" disabled={busy} onChange={(v) => void flip(v)} />
      </div>
      {s.healthRead ? (
        <>
          {prog?.locked && <div class="cx-note" role="status"><span class="cx-ib" aria-hidden="true">i</span><span>{HEALTH_WORDS.locked}</span></div>}
          <div class="row wrap" style="gap:10px;align-items:center"><button class="btn primary" disabled={busy} onClick={() => void fetchNow()}>{busy ? 'Reading…' : 'Fetch now'}</button><span class="faint small">Antogo also reads what is new each time it opens.</span></div>
          <ArrivedCard title="What has arrived" last={prog?.last} />
          <div class="cx-note" role="note"><span class="cx-ib" aria-hidden="true">i</span><span>{HEALTH_WORDS.missing}</span></div>
          <div class="cx-two"><CoachCard s={s} /><Card title="Good to know"><Ticks items={GOOD_TO_KNOW} /></Card></div>
          <RemoveRow s={s} />
        </>
      ) : (
        <>
          {s.healthArrived && <RemoveRow s={s} />}
          <Card title="What happens when you turn it on">
            <ol class="cx-ol">
              <li><span>1</span><span><b>Apple asks you</b> which readings Antogo may read. You choose each one.</span></li>
              <li><span>2</span><span><b>Antogo reads them</b> each time it opens, and shows which app or device wrote each one.</span></li>
              <li><span>3</span><span><b>They are kept in Antogo on {thisDevice()}.</b> If you use your Antogo folder, the readings and workouts are also written there, so your other devices receive them, your Mac included. They are in every backup file you make too. Antogo does not encrypt either copy.</span></li>
            </ol>
          </Card>
          <Card title="What Antogo asks to read, and why">
            <div>
              <div class="cx-perm"><b>Workouts and routes</b><span>Your rides, runs, walks and strength sessions, with heart rate, and power, cadence and speed where a ride has them</span></div>
              <div class="cx-perm"><b>Sleep</b><span>How long you slept, for your readiness each morning</span></div>
              <div class="cx-perm"><b>Resting heart rate and HRV</b><span>Signs of how recovered you are</span></div>
              <div class="cx-perm"><b>Breathing rate and blood oxygen</b><span>Early signs of strain or illness</span></div>
              <div class="cx-perm"><b>Weight</b><span>For power to weight</span></div>
            </div>
          </Card>
          <div class="cx-note" role="note"><span class="cx-ib" aria-hidden="true">i</span><span>Ideal for an Apple Watch. Garmin, Oura and Whoop save only part of what they record into Apple Health. For those, connect the maker directly as well.{s.coachKey ? ` Before anything from Apple Health is sent to your coach (${companyName(s.provider)}), Antogo asks you once.` : ''}</span></div>
        </>
      )}
    </>
  );
}
