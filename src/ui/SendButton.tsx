import { useEffect, useState } from 'preact/hooks';
import type { Basis, PlannedWorkout, Profile, Workout } from '../engine/types';
import { basisFor, hasTwoVersions, onGarmin, planSays, rememberedNow, sendDefault, sendWords, type PlanDays, type SendBasis, type SendChoice, type Where } from '../library/sendWhere';
import { WHERE_NAME } from '../engine/ranges';
import { BREATH_SEND_NEEDS, canSendByBreath, worksByBreath } from '../library/breathSend';
import { BREATH_TABLE, type BreathPowerTable } from '../player/breathControl';
import { getSetting } from '../data/db';
import { sendPlanned } from './planService';
import { credentials } from '../sync/syncService';
import { notify } from './store';
import { toast } from './Toast';
import { canSend, NothingReceives, SEND_LABEL, SendWhereLine, sentWords, useDestinations } from './Destinations';
import { nameList } from '../sync/destinations';
import { useDialog } from './useDialog';

/**
 * How a session goes to the rider's devices is chosen when it is sent (10 Nov 2026 evening brief). One design everywhere: a
 * two-part button whose main part sends what its words say, in one tap, and a small arrow that offers the rest. For a
 * ride with two versions the arrow opens a small panel (targets, version, and its own Send); otherwise a short menu.
 * Nothing is chosen anywhere else, and nothing is sent unless the rider presses a Send.
 */

const BASIS_WORD: Record<SendBasis, string> = { power: 'power', hr: 'heart rate', breath: 'breathing' };
const SEG_WORD: Record<SendBasis, string> = { power: 'Power', hr: 'Heart rate', breath: 'Breathing' };

/**
 * Step 6 (11 Nov 2026): the watts the rider's breathing zones match, learned on the trainer, for "by breathing".
 * Read once per screen; a send works it out again itself, so nothing goes on a stale table.
 */
export function useBreathTable(): BreathPowerTable {
  const [t, setT] = useState<BreathPowerTable>({});
  useEffect(() => { void getSetting<BreathPowerTable>(BREATH_TABLE, {}).then((x) => setT(x ?? {})).catch(() => {}); }, []);
  return t;
}

/** The ways a ride can be sent for this rider: power and heart rate as the ride allows, and breathing when it works by breathing. */
export function sendWays(w: Workout, profile: Profile): SendBasis[] {
  if (w.kind !== 'ride') return [];
  return [...(['power', 'hr'] as Basis[]).filter((b) => w.bases.includes(b)), ...(worksByBreath(w, profile) ? ['breath' as const] : [])];
}

/** The choice a ride can actually take: breathing only where the learned watts cover it, else the rider's usual way. */
const fit = (w: Workout, b: SendBasis, ok: boolean, profile: Profile): SendBasis => (b === 'breath' ? (ok ? 'breath' : basisFor(w, profile.basis)) : basisFor(w, b));
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Where the version's starting choice comes from, in a line for the panel. */
function versionSource(entry: PlannedWorkout, w: Workout, plans: PlanDays[], where: Where): string {
  const word = WHERE_NAME[where], says = planSays(entry, plans);
  const what = where === 'outdoor' ? 'wider ranges, for a road' : 'narrower ranges, for a trainer';
  if (rememberedNow()[says ?? 'any']) return `${word} (${what}) is what you chose last time.`;
  if (says) return `${word} (${what}) is your plan's choice for a ${WEEKDAY[new Date(entry.date + 'T00:00:00').getDay()]}.`;
  return where === 'outdoor' ? `${word} (${what}) is where a send to your devices starts.` : `${word} (${what}): this ride is best indoors.`;
}

async function doSend(entry: PlannedWorkout, w: Workout, profile: Profile, choice: SendChoice): Promise<boolean> {
  const c = await credentials();
  if (!c) { toast({ ok: false, text: 'Sending a session straight to a bike computer or watch goes through Intervals.icu, which is not connected. You can connect it in Settings, or save the session as a file under Settings, Export to other apps.' }); return false; }
  const again = entry.status === 'sent';
  try {
    const r = await sendPlanned(c, entry, w, profile, choice);
    notify();
    const words = w.kind === 'ride' ? ` ${sendWords(r.sent)}` : '';
    toast({ ok: true, text: again ? `Sent again${words}: Intervals.icu replaces the copy it passed to your devices at its next upload.` : `Sent${words} to Intervals.icu. It passes it to the devices you've connected there; each picks it up at its next sync.${w.indoorWhy ? ` Only the trainer version was sent. ${w.indoorWhy}` : ''}` });
    return true;
  } catch (e) { toast({ ok: false, text: `Could not send: ${(e as Error).message}` }); return false; }
}

export function SendButton({ w, entry, profile, plans, large, primary }: { w: Workout; entry: PlannedWorkout; profile: Profile; plans: PlanDays[]; large?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const sent = entry.status === 'sent';
  const ride = w.kind === 'ride';
  const two = ride && hasTwoVersions(w);
  const table = useBreathTable();
  const ways = sendWays(w, profile);
  const breathOk = canSendByBreath(w, profile, table);
  const twoWay = ride && ways.length > 1;
  const now = sent ? onGarmin(entry, w, plans) : undefined;
  const def = sendDefault(entry, w, profile.basis, plans, !!profile.preferBreath && breathOk);
  const main = now ?? def;
  const [pick, setPick] = useState<SendChoice>(main);
  const pop = useDialog(() => setOpen(false), open, 'menu');
  const go = async (choice: SendChoice) => { setBusy(true); setOpen(false); await doSend(entry, w, profile, choice); setBusy(false); };
  const label = busy ? 'Sending…' : sent ? 'Send again' : ride && twoWay ? `${SEND_LABEL} ${sendWords(def)}` : SEND_LABEL;
  // Where it will go, read from the rider's Intervals.icu settings (13 Nov 2026); nothing set to receive it replaces the button.
  const dest = useDestinations();
  const nothing = !sent && dest.kind === 'ok' && !dest.d.receiving.length ? dest : undefined;
  if (!sent && !canSend(dest)) return null;
  const arrow = twoWay || two;
  const size = `${large ? '' : ' sm'}${primary ? ' primary' : ''}`;
  return (
    <span class="send-wrap">
      {sent && <span class="send-has">{sentWords(entry)}{ride ? ` ${sendWords(now!).replace(/^by/, 'By')}${now!.basis === 'breath' ? ' (as power)' : ''}.` : ''}</span>}
      {nothing ? <NothingReceives state={nothing} busy={busy} onAnyway={() => void go(main)} /> : <>
      <span class="split">
        <button class={`btn${size} split-main${arrow ? '' : ' alone'}`} disabled={busy} onClick={() => void go(main)}>{label}</button>
        {arrow && <button class={`btn${size} split-arrow${open ? ' open' : ''}`} disabled={busy} aria-label={two ? 'Choose how to send' : 'Choose power or heart rate'} aria-expanded={open} onClick={() => { setPick(main); setOpen(!open); }}>▾</button>}
      </span>
      <SendWhereLine state={dest} date={entry.date} />
      </>}
      {open && (
        <>
          <button class="send-pop-bg" aria-label="Close" onClick={() => setOpen(false)} />
          <div class="send-pop" ref={pop} role="dialog" aria-label="How to send">
            {!two ? ways.map((b) => (
              <button key={b} class={`send-item${b === main.basis ? ' on' : ''}`} disabled={b === 'breath' && !breathOk} onClick={() => void go({ basis: b })}>
                <span>{sent ? 'Send again' : 'Send'} by {BASIS_WORD[b]}</span>
                {b === main.basis ? <span class="send-note">{sent ? 'as sent now' : 'your default'}</span>
                  : b === 'breath' && !breathOk ? <span class="send-note">{BREATH_SEND_NEEDS}</span> : b === 'breath' ? <span class="send-note">as power, from the watts your breathing zones match</span> : null}
              </button>
            )) : (
              <div class="send-panel">
                {twoWay && <div class="send-row"><span class="small muted">Targets</span>
                  <div class="seg" role="group" aria-label="Targets">{ways.map((b) => <button key={b} class={pick.basis === b ? 'on' : ''} aria-pressed={pick.basis === b} disabled={b === 'breath' && !breathOk} title={b === 'breath' && !breathOk ? BREATH_SEND_NEEDS : undefined} onClick={() => setPick({ ...pick, basis: b })}>{SEG_WORD[b]}</button>)}</div></div>}
                {twoWay && ways.includes('breath') && !breathOk && <p class="faint small" style="margin:0">{BREATH_SEND_NEEDS}</p>}
                <div class="send-row"><span class="small muted">Version</span>
                  <div class="seg" role="group" aria-label="Version">{(['trainer', 'outdoor'] as Where[]).map((x) => <button key={x} class={pick.where === x ? 'on' : ''} aria-pressed={pick.where === x} onClick={() => setPick({ ...pick, where: x })}>{WHERE_NAME[x]}</button>)}</div></div>
                <p class="faint small" style="margin:0">{sent ? `Sent now: ${sendWords(now!)}.` : versionSource(entry, w, plans, def.where ?? 'trainer')}</p>
                <button class="btn sm" style="align-self:flex-end" onClick={() => void go({ basis: fit(w, pick.basis, breathOk, profile), where: pick.where })}>{sent ? 'Send again' : 'Send'}</button>
              </div>
            )}
          </div>
        </>
      )}
    </span>
  );
}

/** A session's row word on the calendar: a sent ride says how it went (10 Nov 2026 evening brief). */
export function sentRowWord(entry: PlannedWorkout, w: Workout | undefined, plans: PlanDays[]): string | undefined {
  if (entry.status !== 'sent' || !w || w.kind !== 'ride') return undefined;
  const g = onGarmin(entry, w, plans);
  return `Sent, ${g.basis === 'breath' ? 'by breathing' : g.basis === 'hr' ? 'by heart rate' : 'by power'}${entry.sentWhere ? `, ${WHERE_NAME[entry.sentWhere].toLowerCase()}` : ''}`;
}

/** Whether a session has anything to choose when sent: two kinds of target, or two versions. */
export const hasSendChoice = (w: Workout | undefined): boolean => !!w && w.kind === 'ride' && (w.bases.length > 1 || hasTwoVersions(w));

/**
 * The week's send (Calendar option 1 and 2, tidied 10 Nov 2026). One tap sends every unsent session with the defaults.
 * The arrow appears only when a ride has something to choose: with one such ride it offers that ride's own choices,
 * named; with several, all by one kind of target, or a sheet listing just those rides. Everything else goes as it is.
 */
export function WeekSendButton({ items, profile, plans }: { items: Array<{ p: PlannedWorkout; w: Workout }>; profile: Profile; plans: PlanDays[] }) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<Record<string, SendChoice> | null>(null);
  const [pick, setPick] = useState<SendChoice | null>(null);
  const pop = useDialog(() => setOpen(false), open, 'menu'), sheetBox = useDialog(() => setSheet(null), !!sheet);
  const [busy, setBusy] = useState(false);
  const n = items.length;
  const choosers = items.filter(({ w }) => hasSendChoice(w));
  const only = choosers.length === 1 ? choosers[0] : undefined;
  const anyTwoWay = choosers.some(({ w }) => w.bases.length > 1);
  const other: Basis = profile.basis === 'hr' ? 'power' : 'hr';
  // Step 6 (11 Nov 2026): "All by breathing" only when some ride this week can go that way; one that can't goes by the rider's default.
  const table = useBreathTable();
  const okFor = (w: Workout) => canSendByBreath(w, profile, table);
  const anyBreath = choosers.some(({ w }) => okFor(w));
  async function send(pickFor: (p: PlannedWorkout, w: Workout) => SendChoice | undefined) {
    setOpen(false); setSheet(null);
    const c = await credentials();
    if (!c) { toast({ ok: false, text: 'Sending a session straight to a bike computer or watch goes through Intervals.icu, which is not connected. You can connect it in Settings, or save the session as a file under Settings, Export to other apps.' }); return; }
    setBusy(true);
    let sent = 0;
    try {
      for (const { p, w } of items) { await sendPlanned(c, p, w, profile, pickFor(p, w)); sent++; }
      toast({ ok: true, text: `Sent ${sent} to Intervals.icu.${dest.kind === 'ok' && dest.d.receiving.length ? ` It passes them to your ${nameList(dest.d.receiving)}.` : ''}` });
    } catch (e) { toast({ ok: false, text: `Sent ${sent}, then: ${(e as Error).message}` }); }
    finally { setBusy(false); notify(); }
  }
  const allBy = (b: SendBasis) => (p: PlannedWorkout, w: Workout) => (w.kind === 'ride' ? { ...sendDefault(p, w, profile.basis, plans), basis: fit(w, b, okFor(w), profile) } : undefined);
  /** The whole week, with one ride as chosen and everything else on its defaults. */
  const withOnly = (c: SendChoice) => (p: PlannedWorkout) => (only && p.id === only.p.id ? c : undefined);
  const openSheet = () => { setOpen(false); setSheet(Object.fromEntries(choosers.map(({ p, w }) => [p.id, sendDefault(p, w, profile.basis, plans)]))); };
  const toggle = () => { if (only) setPick(sendDefault(only.p, only.w, profile.basis, plans)); setOpen(!open); };
  const label = busy ? 'Sending…' : `Send this week to my devices${choosers.length ? ` by ${BASIS_WORD[profile.basis]}` : ''}`;
  const dest = useDestinations();
  const nothing = dest.kind === 'ok' && !dest.d.receiving.length ? dest : undefined;
  const first = items.map((x) => x.p.date).sort()[0];
  if (!canSend(dest)) return null;
  const rest = n - choosers.length;
  return (
    <span class="send-wrap">
      {nothing ? <NothingReceives state={nothing} busy={busy} onAnyway={() => void send(() => undefined)} /> : <>
      <span class="split">
        <button class={`btn sm split-main${choosers.length ? '' : ' alone'}`} disabled={busy} onClick={() => void send(() => undefined)} title={`${n} session${n === 1 ? '' : 's'}`}>{label}</button>
        {choosers.length > 0 && <button class={`btn sm split-arrow${open ? ' open' : ''}`} disabled={busy} aria-label={only ? `Choose how to send ${only.w.name}` : 'Choose how to send the week'} aria-expanded={open} onClick={toggle}>▾</button>}
      </span>
      <SendWhereLine state={dest} date={first} />
      </>}
      {open && (
        <>
          <button class="send-pop-bg" aria-label="Close" onClick={() => setOpen(false)} />
          <div class="send-pop right" ref={pop} role="dialog" aria-label={only ? `How to send ${only.w.name}` : 'How to send the week'}>
            {only && !hasTwoVersions(only.w) ? sendWays(only.w, profile).map((b) => (
              <button key={b} class={`send-item${b === profile.basis ? ' on' : ''}`} disabled={b === 'breath' && !okFor(only.w)} title={b === 'breath' && !okFor(only.w) ? BREATH_SEND_NEEDS : undefined} onClick={() => void send(withOnly({ basis: b }))}>
                <span>{only.w.name} by {BASIS_WORD[b]}</span>{b === profile.basis && <span class="send-note">your default</span>}
              </button>
            )) : only && pick ? (
              <div class="send-panel">
                <b>{only.w.name}</b>
                {only.w.bases.length > 1 && <div class="send-row"><span class="small muted">Targets</span>
                  <div class="seg" role="group" aria-label="Targets">{sendWays(only.w, profile).map((b) => <button key={b} class={pick.basis === b ? 'on' : ''} aria-pressed={pick.basis === b} disabled={b === 'breath' && !okFor(only.w)} title={b === 'breath' && !okFor(only.w) ? BREATH_SEND_NEEDS : undefined} onClick={() => setPick({ ...pick, basis: b })}>{SEG_WORD[b]}</button>)}</div></div>}
                <div class="send-row"><span class="small muted">Version</span>
                  <div class="seg" role="group" aria-label="Version">{(['trainer', 'outdoor'] as Where[]).map((x) => <button key={x} class={pick.where === x ? 'on' : ''} aria-pressed={pick.where === x} onClick={() => setPick({ ...pick, where: x })}>{WHERE_NAME[x]}</button>)}</div></div>
                <p class="faint small" style="margin:0">{versionSource(only.p, only.w, plans, sendDefault(only.p, only.w, profile.basis, plans).where ?? 'trainer')}{rest > 0 ? ` The other ${rest} ${rest === 1 ? 'session goes' : 'sessions go'} as ${rest === 1 ? 'it is' : 'they are'}.` : ''}</p>
                <button class="btn sm" style="align-self:flex-end" onClick={() => void send(withOnly({ basis: fit(only.w, pick.basis, okFor(only.w), profile), where: pick.where }))}>Send {n}</button>
              </div>
            ) : (
              <>
                {anyTwoWay && <button class="send-item on" onClick={() => void send(allBy(profile.basis))}><span>All by {BASIS_WORD[profile.basis]}</span><span class="send-note">your default</span></button>}
                {anyTwoWay && <button class="send-item" onClick={() => void send(allBy(other))}><span>All by {BASIS_WORD[other]}</span></button>}
                {anyBreath && <button class="send-item" onClick={() => void send(allBy('breath'))}><span>All by breathing</span><span class="send-note">rides that can't go by breathing go by {BASIS_WORD[profile.basis]}</span></button>}
                <button class={`send-item${anyTwoWay ? ' sep' : ''}`} onClick={openSheet}><span>Choose for each ride…</span></button>
              </>
            )}
          </div>
        </>
      )}
      {sheet && (
        <div class="modal-bg" onClick={() => setSheet(null)}>
          <div class="modal" style="max-width:560px" ref={sheetBox} role="dialog" aria-label={`Send ${n} to your devices`} onClick={(e) => e.stopPropagation()}>
            <h2 style="margin:0">Send {n} {n === 1 ? 'session' : 'sessions'} to your devices</h2>
            <p class="muted small" style="margin:4px 0 12px">Each ride starts on your default. Change any you like.</p>
            <div class="send-sheet">
              {choosers.map(({ p, w }) => {
                const c = sheet[p.id];
                const set = (x: Partial<SendChoice>) => setSheet({ ...sheet, [p.id]: { ...c, ...x } });
                return (
                  <div class="send-sheet-row" key={p.id}>
                    <span class="faint small" style="width:34px">{WEEKDAY[new Date(p.date + 'T00:00:00').getDay()].slice(0, 3)}</span>
                    <b style="flex:1;min-width:0">{w.name}</b>
                    <span class="send-sheet-picks">
                      {w.bases.length > 1 ? <span class="seg" role="group" aria-label={`${w.name}: targets`}>{sendWays(w, profile).map((b) => <button key={b} class={c.basis === b ? 'on' : ''} aria-pressed={c.basis === b} disabled={b === 'breath' && !okFor(w)} title={b === 'breath' && !okFor(w) ? BREATH_SEND_NEEDS : undefined} onClick={() => set({ basis: b })}>{SEG_WORD[b]}</button>)}</span>
                        : <span class="faint small">{w.bases[0] === 'hr' ? 'heart rate only' : 'power only'}</span>}
                      {hasTwoVersions(w) && <span class="seg" role="group" aria-label={`${w.name}: version`}>{(['trainer', 'outdoor'] as Where[]).map((x) => <button key={x} class={c.where === x ? 'on' : ''} aria-pressed={c.where === x} onClick={() => set({ where: x })}>{WHERE_NAME[x]}</button>)}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
            {rest > 0 && <p class="faint small" style="margin:10px 0 0">Plus {rest} other {rest === 1 ? 'session, sent as it is' : 'sessions, sent as they are'}.</p>}
            <div class="row" style="justify-content:flex-end;gap:8px;margin-top:14px">
              <button class="btn" onClick={() => setSheet(null)}>Cancel</button>
              <button class="btn primary" onClick={() => void send((p) => sheet[p.id])}>Send {n}</button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
