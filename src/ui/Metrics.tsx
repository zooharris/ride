import { useEffect, useState } from 'preact/hooks';
import { chooseMetrics, effectiveReady, metricsChoice } from '../data/metrics';
import { db, getSetting, setSetting } from '../data/db';
import { needsEffective, type MetricFamily } from '../engine/metrics';
import { watchChangeOver, type ChangeOverState } from '../sync/ownService';
import { notify, subscribe } from './store';
import { WhatsNewSheet } from './help/whatsNew';
import { useDialog } from './useDialog';

/**
 * Which metrics lead (Build 1, Stage 1, 22 Dec 2026): the setting, the sheet shown once after the update, and Today's
 * notice while past rides are worked out. As in the approved pictures of 21 Dec.
 */

/** Where "Learn more" goes: the numbers in Help, until the Effective Power lesson is there (Stage 5). */
export const LEARN_METRICS = '#/help/what-antogo-measures';

const CHOICES: Array<{ id: MetricFamily; name: string; says: string }> = [
  { id: 'effective', name: "Antogo's metrics", says: 'Effective Power, Effective Intensity and Effective Load lead throughout the app, and the conventional figures stay on every activity.' },
  { id: 'conventional', name: 'Conventional metrics', says: "Weighted power, Intensity and Training load lead throughout the app, and Antogo's metrics stay on every activity." },
];

/** Settings › Metrics. It takes effect at once, everywhere; no Save, and nothing is worked out again. */
export function MetricsSetting() {
  const [choice, setChoice] = useState<MetricFamily>('effective');
  // Read again whenever anything changes: the rider may have chosen on another device.
  useEffect(() => { const read = () => void metricsChoice().then(setChoice).catch(() => undefined); read(); return subscribe(read); }, []);
  const choose = async (f: MetricFamily) => { if (f === choice) return; setChoice(f); await chooseMetrics(f); notify(); };
  const onKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next = CHOICES[(CHOICES.findIndex((c) => c.id === choice) + 1) % CHOICES.length].id;
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-family="${next}"]`)?.focus();
    void choose(next);
  };
  return (
    <section class="section" id="metrics">
      <h2>Metrics</h2>
      <div class="panel stack" style="gap:12px">
        <p class="muted small" style="margin:0">Choose which figures Antogo shows first for your rides, weeks and plans. <a href={LEARN_METRICS}>Learn more</a></p>
        <div class="goal-kinds metrics-choice" role="radiogroup" aria-label="Metrics" onKeyDown={onKey}>
          {CHOICES.map((c) => <button key={c.id} type="button" role="radio" data-family={c.id} aria-checked={choice === c.id} tabIndex={choice === c.id ? 0 : -1} class={`goal-kind${choice === c.id ? ' on' : ''}`} onClick={() => void choose(c.id)}><b>{c.name}</b><span>{c.says}</span></button>)}
        </div>
      </div>
    </section>
  );
}

const SEEN = 'numbersChangedSeen';
/**
 * Whether the sheet has something to say here: rides from before still wait for their Effective figures (after the
 * update, or once a backup from before it is restored, on an empty device too), and the conventional metrics were not
 * chosen. Once due it stays due until it is closed, however soon the rides are done. Nothing is marked where it is not
 * due, so a device with no rider yet still shows it when a history from before arrives; a new rider's rides come with
 * their figures and never bring it up.
 */
export async function numbersChangedDue(): Promise<boolean> {
  const seen = await getSetting<boolean | 'due'>(SEEN, false);
  if (seen === true || !(await db.profile.get('me')) || (await metricsChoice()) !== 'effective') return false;
  if (seen === 'due') return true;
  if ((await effectiveReady()) || !(await db.rides.filter(needsEffective).first())) return false;
  await setSetting(SEEN, 'due');
  return true;
}

/**
 * Shown once on each device, after the update that brought Antogo's metrics. A new rider never sees it. What's new comes
 * after it is closed, so two sheets are never open at once.
 */
export function UpdateSheets() {
  const [open, setOpen] = useState<boolean | null>(null);
  const close = () => { setOpen(false); void setSetting(SEEN, true); };
  const box = useDialog(close, !!open);
  useEffect(() => { void numbersChangedDue().catch(() => false).then(setOpen); }, []);
  if (open === null) return null;
  if (!open) return <WhatsNewSheet />;
  return (
    <div class="bt-back">
      <div class="bt-sheet panel numbers-changed" ref={box} role="dialog" aria-modal="true" aria-label="Your numbers have changed" style="max-width:560px">
        <h2 style="margin:0 0 10px">Your numbers have changed</h2>
        <p>Antogo now measures your rides with Effective Power, which follows your body’s response to effort more closely than the figures it used before. Effective Intensity and Effective Load are worked out from it.</p>
        <p>On an uneven ride, the new figures are usually lower than the ones you are used to. You are no less fit. The figure called Fitness will read lower, because your rides are now measured differently.</p>
        <p>The conventional figures, Weighted power, Intensity and Training load, are still on every activity. If you prefer them to lead, choose them in Settings, under Metrics. With them leading, planned rides with hard efforts read higher than before, because Antogo now works out a planned ride second by second.</p>
        <p>Antogo is working out the new figures for your past rides. You can use the app as usual while it does.</p>
        <div class="row wrap" style="margin-top:16px;justify-content:flex-end;gap:8px"><a class="btn quiet" href={LEARN_METRICS} onClick={close}>Learn more</a><button class="btn primary" onClick={close}>Continue</button></div>
      </div>
    </div>
  );
}

/** On Today, while past rides are worked out the first time. */
export function WorkingOut() {
  const [s, setS] = useState<ChangeOverState | null>(null);
  useEffect(() => watchChangeOver(setS), []);
  const past = s?.running ? s.past : undefined;
  if (!past) return null;
  const words = `${past.done.toLocaleString()} of ${past.total.toLocaleString()}`;
  return (
    <div class="stack" style="gap:10px;margin-bottom:16px">
      <div class="panel ride-notice" role="status">
        <div style="min-width:0;flex:1 1 260px">
          <b>Working out Effective figures for your past rides: {words}</b>
          <div class="muted small">You can use Antogo as usual while this finishes. Until then, your past rides show their earlier figures.</div>
          <div class="ws-track" style="margin:10px 0 0" role="img" aria-label={`${words} ${past.total === 1 ? 'ride' : 'rides'}`}><div class="ws-fill" style={`width:${(past.done / past.total) * 100}%`} /></div>
        </div>
      </div>
    </div>
  );
}
