import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { addDays, today } from '../engine/load';
import { mayOf, type Availability, type AwayRange, type MaySchedule } from '../engine/planner';
import { DEFAULT_PREFS } from '../engine/shop';
import { PRIORITIES } from '../engine/eventPriority';
import { priorityMeans } from '../engine/priorityWords';
import { eventDateProblem, usualKm, type EventType, type Goal } from '../engine/goals';
import type { Equipment, Profile, SessionKind } from '../engine/types';
import { toast } from './Toast';
import { NumberBox } from './NumberBox';
import { dayOrder, fmtDate } from './derived';
import { miles, pounds } from '../engine/units';
import { canRideRamp, knownFtp, targetsNow } from '../engine/known';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EVENT_TYPES: Array<[EventType, string]> = [
  ['century', 'Century or long ride'], ['gran-fondo', 'Gran fondo or hard sportive'], ['climbing', 'Climbing event'],
  ['time-trial', 'Time trial'], ['group-ride', 'Fast group ride or race'], ['multi-day', 'Multi-day tour'], ['other', 'Something else'],
];
export const GOAL_KIND_LABEL: Record<Goal['kind'], string> = { event: 'An event on a date', ftp: 'Raise FTP', vo2max: 'Raise VO2max', endurance: 'Ride longer comfortably', weight: 'Lose weight', general: 'General fitness' };

const GOAL_KIND_ABOUT: Record<Goal['kind'], string> = {
  event: 'Be ready for a ride on a date you name.', ftp: 'Lift the highest power you can hold in a steady state.', vo2max: 'Be able to use more oxygen at full effort, for hard efforts of several minutes.',
  endurance: 'Ride for longer without fading.', weight: 'Steady riding that supports losing weight.', general: 'Stay fit and well, with no finish line.',
};
const GOAL_KINDS: Array<Goal['kind']> = ['event', 'ftp', 'vo2max', 'endurance', 'weight', 'general'];
const freshGoal = (k: Goal['kind'], profile: Profile, weeks: number): Goal =>
  k === 'event' ? { kind: 'event', date: addDays(today(), 84), name: '', eventType: 'century', distanceKm: usualKm('century'), priority: 'A' }
    : k === 'ftp' ? { kind: 'ftp', weeks, targetWatts: knownFtp(profile) ? Math.round(profile.ftp * 1.06) : 0 }
    : k === 'endurance' ? { kind: 'endurance', weeks, targetHours: 4 }
    : { kind: k, weeks } as Goal;

/** The event changed to another kind: a distance that was only the usual one for the old kind becomes the usual one for the new. */
export function withType(goal: Goal & { kind: 'event' }, eventType: EventType): Goal {
  return { ...goal, eventType, distanceKm: goal.distanceKm == null || goal.distanceKm === usualKm(goal.eventType) ? usualKm(eventType) : goal.distanceKm };
}

/** Trainer and indoor days say the same thing (24 Dec 2026): a day ridden indoors needs the trainer, and without one no day is ridden indoors. */
export function withTrainer(av: Availability, trainer: boolean): Availability {
  if (trainer === av.equipment.includes('trainer')) return av;
  return trainer ? { ...av, equipment: [...av.equipment, 'trainer'] }
    : { ...av, equipment: av.equipment.filter((q) => q !== 'trainer'), outdoor: av.outdoor.map((out, i) => out || !av.noBike?.[i]) };
}

/** Whether the rider has said, or their FTP shows, that they could ride indoors to a target. */
const ridesIndoors = (p: Profile): boolean => p.hasPower ?? !!knownFtp(p);
export const indoorDays = (av: Availability): number[] => [0, 1, 2, 3, 4, 5, 6].filter((d) => av.hours[d] > 0 && !av.outdoor[d] && !av.noBike?.[d]);
/** A week saved before the trainer and the indoor days were kept in step: its indoor days get the trainer they need, or, for a rider with nothing to ride indoors with, become outdoor days. */
export function inStep(av: Availability, p: Profile): Availability {
  if (av.equipment.includes('trainer') || !indoorDays(av).length) return av;
  return ridesIndoors(p) ? withTrainer(av, true) : { ...av, outdoor: av.outdoor.map((out, i) => out || !av.noBike?.[i]) };
}

/** The form's starting week: indoors on weekdays for a rider with a trainer or a power meter, with the trainer ticked; outdoors every day otherwise. */
export function startingWeek(profile: Profile, hours: number[]): Availability {
  const indoors = ridesIndoors(profile);
  return { hours, outdoor: [0, 1, 2, 3, 4, 5, 6].map((d) => !indoors || d === 0 || d === 6), noBike: [false, false, false, false, false, false, false], equipment: indoors ? ['bodyweight', 'trainer'] : ['bodyweight'], pins: [] };
}

/** The weight of a day in a typical week: longer weekend days, short weekday ones. Friday is off until the rider says they can ride on it. */
export const DAY_SHAPE = [3, 0.5, 1, 0.5, 1, 0, 3];
/** A week's hours laid on the days the rider can ride, in quarter hours that add up to the hours given: longer on a weekend day, as in a typical week. */
export function hoursOn(days: number[], hours: number): number[] {
  const on = [...new Set(days)].filter((d) => d >= 0 && d <= 6), weight = (d: number) => DAY_SHAPE[d] || 0.5, all = on.reduce((t, d) => t + weight(d), 0);
  const quarters = Math.round(hours * 4), week = [0, 0, 0, 0, 0, 0, 0];
  if (!on.length) return week;
  for (const d of on) week[d] = Math.floor((quarters * weight(d)) / all);
  // What rounding down left over goes to the days it took most from.
  const short = [...on].sort((a, b) => ((quarters * weight(b)) / all - week[b]) - ((quarters * weight(a)) / all - week[a]) || a - b);
  for (let i = 0, left = quarters - week.reduce((t, x) => t + x, 0); left > 0; i++, left--) week[short[i % short.length]]++;
  return week.map((q) => q / 4);
}
/**
 * The week a new plan's form starts from, on the days the rider chose under "Days you can ride" in Settings (26 Dec 2026;
 * the owner). A day that rides were planned for and that is not among them gets no time; one that is among them and had no
 * time gets its usual share of the rider's hours. The rest of the week, a day kept for strength or a walk with it, stays
 * as it was. With no days chosen nothing changes. Only a new plan's form asks: never a plan that exists, nor its edit page.
 */
export function onRideDays(av: Availability, days: number[], hours: number): Availability {
  if (!days.length) return av;
  const notRiding = (d: number) => !!av.noBike?.[d] || (av.pins ?? []).some((p) => p.dow === d && p.kind !== 'ride'), share = hoursOn(days, hours);
  const week = av.hours.map((h, d) => (notRiding(d) ? h : !days.includes(d) ? 0 : h > 0 ? h : share[d]));
  return week.every((h, d) => h === av.hours[d]) ? av : { ...av, hours: week };
}

/** Whether a plan's length in weeks is one no plan has: its box says 4 to 24 (24 Dec 2026: 500 weeks was built). An event's date is checked by eventDateProblem. */
export const weeksWrong = (goal: Goal): boolean => goal.kind !== 'event' && !(goal.weeks >= 4 && goal.weeks <= 24);

/** One box of the goal's details: its name above, the box (with its unit beside it), and a line of help beneath. */
function GoalBox({ label, unit, hint, children }: { label: string; unit?: string; hint?: ComponentChildren; children: ComponentChildren }) {
  return <div class="goal-box"><label>{label}</label><div class={`goal-in${unit ? ' has-unit' : ''}`}>{children}{unit && <span class="goal-unit">{unit}</span>}</div>{hint && <small>{hint}</small>}</div>;
}

/**
 * What the plan is for. A new plan chooses its goal from six tiles. An existing plan shows its goal as a heading with
 * "Change goal" beside it (28 Nov 2026): pressing it opens the same six tiles, and saving rebuilds only the sessions
 * still to come. An existing plan's length is set by an end date instead of a number of weeks.
 */
export function GoalFields({ goal, setGoal, profile, equipment, fixedKind = false, endDate, setEndDate, was, starts }: { /** The plan's first day. */ starts?: string; goal: Goal; setGoal: (g: Goal) => void; profile: Profile; equipment?: Equipment[]; fixedKind?: boolean; endDate?: string; setEndDate?: (d: string) => void; was?: Goal['kind'] }) {
  const imperial = miles(profile);
  const [choosing, setChoosing] = useState(!fixedKind);
  // Weight follows the rider's weight setting, not the distance one (28 Nov 2026): miles with kilograms is a real choice.
  const lb = pounds(profile) ? 2.20462 : 1, wUnit = pounds(profile) ? 'lb' : 'kg';
  const weeks = goal.kind === 'event' ? 12 : goal.weeks;
  const changed = fixedKind && was != null && was !== goal.kind;
  return (
    <div class="goal">
      {fixedKind && <div class="goal-now">
        <div><span class="goal-eyebrow">This plan’s goal</span><b>{GOAL_KIND_LABEL[goal.kind]}</b><span class="goal-about">{GOAL_KIND_ABOUT[goal.kind]}</span></div>
        <button type="button" class="btn sm" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>{choosing ? 'Keep this goal' : 'Change goal'}</button>
      </div>}
      {choosing && <div class="goal-kinds" role="radiogroup" aria-label="What you are training for">
        {GOAL_KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={goal.kind === k} class={`goal-kind${goal.kind === k ? ' on' : ''}`} onClick={() => { if (goal.kind !== k) setGoal(freshGoal(k, profile, weeks)); }}>
          <b>{GOAL_KIND_LABEL[k]}</b><span>{GOAL_KIND_ABOUT[k]}</span></button>)}
      </div>}
      {changed && <p class="goal-note">Changing the goal rebuilds the sessions still to come for the new goal. Sessions you have done stay, and so does anything you added or changed by hand. Use Preview below to see every change before it is made.</p>}
      <div class="goal-grid">
        {goal.kind === 'event' && <>
          <GoalBox label="Event name"><input value={goal.name} placeholder="Seagull Century" onInput={(e) => setGoal({ ...goal, name: (e.target as HTMLInputElement).value })} /></GoalBox>
          <GoalBox label="Date" hint={eventDateProblem(goal.date, today(), starts)}><input type="date" min={addDays(today(), 1)} value={goal.date} onInput={(e) => setGoal({ ...goal, date: (e.target as HTMLInputElement).value })} /></GoalBox>
          <GoalBox label="Kind of event"><select value={goal.eventType} onChange={(e) => setGoal(withType(goal, (e.target as HTMLSelectElement).value as EventType))}>{EVENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></GoalBox>
          <GoalBox label="Distance" unit={imperial ? 'miles' : 'km'} hint={goal.distanceKm == null ? `With no distance here, the plan uses ${Math.round(imperial ? usualKm(goal.eventType) / 1.609 : usualKm(goal.eventType))}.` : undefined}><input type="number" value={goal.distanceKm != null ? Math.round(imperial ? goal.distanceKm / 1.609 : goal.distanceKm) : ''} onInput={(e) => { const v = Number((e.target as HTMLInputElement).value); setGoal({ ...goal, distanceKm: v > 0 ? (imperial ? v * 1.609 : v) : undefined }); }} /></GoalBox>
          <GoalBox label="Climbing" unit={imperial ? 'feet' : 'meters'} hint="Optional."><input type="number" value={goal.climbingM != null ? Math.round(imperial ? goal.climbingM * 3.281 : goal.climbingM) : ''} onInput={(e) => { const v = Number((e.target as HTMLInputElement).value); setGoal({ ...goal, climbingM: v > 0 ? (imperial ? v / 3.281 : v) : undefined }); }} /></GoalBox>
          <GoalBox label="Priority" hint={PRIORITIES.map((p) => <span key={p} style="display:block">{priorityMeans({ ...goal, priority: p })}</span>)}><div class="seg">{(['A', 'B', 'C'] as const).map((p) => <button key={p} type="button" class={goal.priority === p ? 'on' : ''} onClick={() => setGoal({ ...goal, priority: p })}>{p}</button>)}</div></GoalBox>
        </>}
        {goal.kind !== 'event' && setEndDate && <GoalBox label="Ends on"><input type="date" min={addDays(today(), 7)} value={endDate} onInput={(e) => setEndDate((e.target as HTMLInputElement).value || endDate!)} /></GoalBox>}
        {goal.kind !== 'event' && !setEndDate && <GoalBox label="Length" unit="weeks" hint="From 4 to 24."><input type="number" min="4" max="24" value={goal.weeks} onInput={(e) => setGoal({ ...goal, weeks: Number((e.target as HTMLInputElement).value) || 8 })} /></GoalBox>}
        {goal.kind === 'ftp' && <GoalBox label="Target FTP" unit="W" hint={knownFtp(profile) ? `Your FTP is ${knownFtp(profile)} W now.` : canRideRamp(profile, equipment) ? 'Your FTP is not known yet. The plan starts with the Ramp Test, which finds it.' : 'Your FTP is not known yet. Finding it takes a trainer or a power meter.'}><input type="number" value={goal.targetWatts || ''} onInput={(e) => setGoal({ ...goal, targetWatts: Number((e.target as HTMLInputElement).value) || 0 })} /></GoalBox>}
        {goal.kind === 'weight' && <GoalBox label="Target weight" unit={wUnit} hint={<>Optional.{profile.weightKg > 0 ? ` You are ${(profile.weightKg * lb).toFixed(1)} ${wUnit} now.` : ''} With a target, Antogo can say whether you are on course.</>}>
          <NumberBox decimals ariaLabel={`Target weight, ${wUnit}`} value={goal.targetKg ? Math.round(goal.targetKg * lb * 10) / 10 : undefined} onValue={(v) => setGoal({ ...goal, targetKg: v && v > 0 ? v / lb : undefined })} /></GoalBox>}
        {goal.kind === 'endurance' && <GoalBox label="Ride this long comfortably" unit="hours"><NumberBox decimals value={goal.targetHours} onValue={(v) => setGoal({ ...goal, targetHours: v || 3 })} /></GoalBox>}
      </div>
    </div>
  );
}

/** What a rider lifts with. "Bodyweight only" is true only while none of these is chosen (25 Dec 2026). */
const WEIGHTS: Equipment[] = ['dumbbells', 'kettlebell', 'bench', 'band', 'barbell', 'pullup-bar', 'dip-bars'];
/** Whether a piece of equipment shows as chosen. Sessions without equipment suit everyone, so bodyweight stays in the rider's list; it is "only" that when nothing else is. */
export const chosen = (have: Equipment[], q: Equipment): boolean => (q === 'bodyweight' ? !have.some((e) => WEIGHTS.includes(e)) : have.includes(q));
/** The list after a press: "Bodyweight only" clears what the rider lifts with. */
export const toggled = (have: Equipment[], q: Equipment): Equipment[] => {
  const next = q === 'bodyweight' ? have.filter((e) => !WEIGHTS.includes(e)) : have.includes(q) ? have.filter((e) => e !== q) : [...have, q];
  return next.includes('bodyweight') ? next : ['bodyweight', ...next];
};

const PREF_LABEL = { prefer: 'Prefer', fine: 'Fine', needed: 'Only if needed' } as const;
const NEVER_LABEL = { ride: 'Ride', strength: 'Strength', walk: 'Walk', run: 'Run', mobility: 'Mobility' } as const;

/** The rider's week: hours, where they can ride, standing commitments, equipment, recovery rhythm. */
export function WeekFields({ av, setAv, masters, setMasters, profile }: { av: Availability; setAv: (a: Availability) => void; masters: boolean; setMasters: (m: boolean) => void; profile: Profile }) {
  // A day holds from 0 to 12 hours of training, as its box says.
  const setHours = (i: number, v: number) => setAv({ ...av, hours: av.hours.map((h, k) => (k === i ? Math.min(12, Math.max(0, v)) : h)) });
  const toggleEquipment = (q: Equipment) => setAv(q === 'trainer' ? withTrainer(av, !av.equipment.includes('trainer')) : { ...av, equipment: toggled(av.equipment, q) });
  // A day's "Always" and "Never" for the same kind cannot both stand: choosing one clears the other.
  const setPin = (dow: number, kind: SessionKind | 'rest' | '') => setAv({ ...av, pins: [...(av.pins ?? []).filter((p) => p.dow !== dow), ...(kind ? [{ dow, kind }] : [])], never: (av.never ?? []).filter((x) => !(x.dow === dow && x.kind === kind)) });
  const may = mayOf(av);
  const setMay = (k: keyof MaySchedule) => setAv({ ...av, may: { ...may, [k]: !may[k] } });
  const isNever = (dow: number, kind: SessionKind) => (av.never ?? []).some((x) => x.dow === dow && x.kind === kind);
  const toggleNever = (dow: number, kind: SessionKind) => setAv({
    ...av,
    never: isNever(dow, kind) ? (av.never ?? []).filter((x) => !(x.dow === dow && x.kind === kind)) : [...(av.never ?? []), { dow, kind }],
    pins: (av.pins ?? []).filter((p) => !(p.dow === dow && p.kind === kind)),
  });
  const neverKinds = (['ride', 'strength', 'walk', 'run', 'mobility'] as const).filter((k) => k === 'ride' || may[k]);
  const MAY_LABEL: Record<keyof MaySchedule, string> = { strength: 'Strength', walk: 'Walks', run: 'Runs', mobility: 'Mobility' };
  return (
    <>
        <div class="field" style="margin-bottom:12px"><label>The app may schedule</label>
          <div class="chips" role="group" aria-label="What the app may schedule">
            <span class="chip on" aria-disabled="true" title="Rides are the plan; they are always scheduled">Rides</span>
            {(['strength', 'walk', 'run', 'mobility'] as const).map((k) => <button key={k} class={`chip${may[k] ? ' on' : ''}`} aria-pressed={may[k]} onClick={() => setMay(k)}>{MAY_LABEL[k]}</button>)}
          </div>
          <span class="faint small">Turn off anything you never want planned. Per day, "Always" places a kind every week and "Never" keeps it off that day.</span>
          {(['walk', 'run', 'mobility'] as const).some((k) => may[k]) && (
            <div class="pref-rows">
              {(['walk', 'run', 'mobility'] as const).filter((k) => may[k]).map((k) => (
                <div class="pref-row" key={k}>
                  <span class="small"><b>{MAY_LABEL[k]}</b></span>
                  <div class="seg" role="group" aria-label={`${MAY_LABEL[k]}: how much`}>
                    {(['prefer', 'fine', 'needed'] as const).map((p) => <button key={p} class={(av.prefs?.[k] ?? 'fine') === p ? 'on' : ''} aria-pressed={(av.prefs?.[k] ?? 'fine') === p} onClick={() => setAv({ ...av, prefs: { ...DEFAULT_PREFS, ...av.prefs, [k]: p } })}>{PREF_LABEL[p]}</button>)}
                  </div>
                </div>
              ))}
              <span class="faint small">Prefer: a walk or run takes a short day an easy ride would otherwise fill, and mobility gets more time on rest days. Only if needed: just the days the bike can’t be used (for mobility, only after the long ride and strength).</span>
            </div>
          )}
        </div>
        <div class="week-table">
          <div class="week-head"><span>Day</span><span>Hours</span><span title="Outdoors: the ride can be shaped for the road or trail. Indoors: trainer-shaped. No bike: no ride that day; strength, a walk or mobility can still go there.">Where you can ride</span><span title="A standing commitment the plan must keep. Everything else is the app's choice.">Commitment</span></div>
          {dayOrder().map((i) => {
            const d = DAYS[i];
            const where: 'out' | 'in' | 'none' = av.noBike?.[i] ? 'none' : av.outdoor[i] ? 'out' : 'in';
            const setWhere = (w: 'out' | 'in' | 'none') => setAv({ ...(w === 'in' ? withTrainer(av, true) : av), outdoor: [0, 1, 2, 3, 4, 5, 6].map((k) => (k === i ? w === 'out' : !!av.outdoor[k])), noBike: [0, 1, 2, 3, 4, 5, 6].map((k) => (k === i ? w === 'none' : !!av.noBike?.[k])) });
            const pin = (av.pins ?? []).find((p) => p.dow === i)?.kind ?? '';
            return (
              <div class="week-row" key={d}>
                <span class="small"><b>{d}</b></span>
                <input type="number" min="0" max="12" step="0.25" value={av.hours[i] || ''} placeholder="0" inputMode="decimal" onInput={(e) => setHours(i, Number((e.target as HTMLInputElement).value) || 0)} style="padding:8px 6px;text-align:center" aria-label={`Hours on ${d}`} />
                <div class="seg">
                  <button class={where === 'out' ? 'on' : ''} onClick={() => setWhere('out')} title="Rides on this day are chosen for the road, and shown in their road version">Outdoors</button>
                  <button class={where === 'in' ? 'on' : ''} onClick={() => setWhere('in')} title="Rides on this day are chosen for the trainer, and shown in their trainer version">Indoors</button>
                  <button class={where === 'none' ? 'on' : ''} onClick={() => setWhere('none')} title="No ride this day; strength, a walk or mobility can still be placed">No bike</button>
                </div>
                <select value={pin} onChange={(e) => setPin(i, (e.target as HTMLSelectElement).value as SessionKind | 'rest' | '')} style="min-height:36px;padding:4px 8px" aria-label={`Commitment on ${d}`}>
                  <option value="">App decides</option><option value="ride">Always a ride</option><option value="strength">Always strength</option><option value="walk">Always a walk</option><option value="run">Always a run</option><option value="mobility">Always mobility</option><option value="rest">Always rest</option>
                </select>
                {pin !== 'rest' && (
                  <div class="week-never" role="group" aria-label={`Never on ${d}`}>
                    <span class="faint small">Never:</span>
                    {neverKinds.map((k) => <button key={k} class={`chip sm${isNever(i, k) ? ' on never' : ''}`} aria-pressed={isNever(i, k)} onClick={() => toggleNever(i, k)}>{NEVER_LABEL[k]}</button>)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div class="field" style="margin-top:14px"><label>What you have</label>
          <div class="chips">
            {([['dumbbells', 'Dumbbells'], ['kettlebell', 'Kettlebell'], ['bench', 'Bench'], ['band', 'Bands'], ['barbell', 'Barbell'], ['pullup-bar', 'Pull-up bar'], ['dip-bars', 'Dip bars'], ['bodyweight', 'Bodyweight only'], ['trainer', 'Indoor trainer'], ['treadmill', 'Treadmill'], ['outdoor-walk', 'Somewhere to walk']] as Array<[Equipment, string]>).map(([q, l]) => (
              <button key={q} class={`chip${chosen(av.equipment, q) ? ' on' : ''}`} aria-pressed={chosen(av.equipment, q)} onClick={() => toggleEquipment(q)}>{l}</button>
            ))}
          </div>
          <span class="faint small">{indoorDays(av).length ? `Rides on ${dayOrder().filter((d) => indoorDays(av).includes(d)).map((d) => DAYS[d]).join(', ')} are planned for the indoor trainer, and the others for outdoors.` : 'Every ride is planned for outdoors.'}</span>
        </div>
        <div class="row wrap" style="margin-top:14px;gap:18px">
          <div class="field"><label>Recovery rhythm</label>
            <div class="seg"><button class={masters ? 'on' : ''} onClick={() => setMasters(true)}>Masters (more recovery)</button><button class={!masters ? 'on' : ''} onClick={() => setMasters(false)}>Standard</button></div></div>
          <span class="faint small" style="align-self:flex-end;padding-bottom:10px">{targetsNow(profile)}</span>
        </div>
    </>
  );
}

/** Days away: travel, a busy week. Nothing is planned on them; a week mostly away is kept light. */
export function AwayFields({ away, setAway }: { away: AwayRange[]; setAway: (a: AwayRange[]) => void }) {
  const set = (i: number, r: Partial<AwayRange>) => setAway(away.map((x, k) => (k === i ? { ...x, ...r } : x)));
  return (
    <div class="stack" style="gap:8px">
      {away.length === 0 && <p class="faint small" style="margin:0">No time away planned.</p>}
      {away.map((r, i) => (
        <div class="row wrap" key={i} style="gap:8px;align-items:flex-end">
          <div class="field"><label>From</label><input type="date" value={r.from} onInput={(e) => { const v = (e.target as HTMLInputElement).value; set(i, { from: v, to: r.to < v ? v : r.to }); }} /></div>
          <div class="field"><label>To</label><input type="date" value={r.to} min={r.from} onInput={(e) => set(i, { to: (e.target as HTMLInputElement).value })} /></div>
          <div class="field" style="flex:1;min-width:160px"><label>Note (optional)</label><input value={r.note ?? ''} placeholder="Work trip" onInput={(e) => set(i, { note: (e.target as HTMLInputElement).value || undefined })} /></div>
          <button class="btn sm quiet" onClick={() => { const before = away; setAway(away.filter((_, k) => k !== i)); toast({ ok: true, text: `Time away from ${fmtDate(r.from, { month: 'short', day: 'numeric' })} removed.`, action: { label: 'Undo', run: () => setAway(before) } }); }} aria-label={`Remove time away from ${fmtDate(r.from)}`}>Remove</button>
        </div>
      ))}
      <button class="btn sm" style="align-self:flex-start" onClick={() => { const from = addDays(today(), 7); setAway([...away, { from, to: addDays(from, 4) }]); }}>Add time away</button>
    </div>
  );
}
