import { recordingOfSession } from '../handLog';
import { drawn, loadFigure, shown } from '../../player/shown';
import { fullNameTip } from '../glossary';
import { RowLines } from '../RowLines';
import { loadWords, oneLoadName } from '../activityNumbers';
import { rideWatts, rideWattsWord } from '../../engine/metrics';
import { useEffect, useRef, useState } from 'preact/hooks';
import { readQuery, replaceQuery, useUrlSync } from '../router';
import { MonthGrid, monthOf, shiftMonth } from '../MonthGrid';
import { STATUS_WORD, StatusMark, StatusPill, statusOf } from '../StatusMark';
import { KIND_COLOR } from './Plan';
import { ZONE_VAR } from '../Profile';
import { MonthName } from '../monthName';
import type { AppData } from '../store';
import { alreadyText, findWorkout, scheduleWorkout, sessionHref } from '../store';
import { WorkoutProfile } from '../Profile';
import { addDays, today } from '../../engine/load';
import { clock, garminSendable, workoutStats } from '../../engine/workout';
import { fmtDate, plannedOn, shortDay, weekStart } from '../derived';
import type { PlannedWorkout, Ride, Workout } from '../../engine/types';
import { KIND_LABEL, KindDot } from './Plan';
import { eventName, eventNote, eventOn, getPlans, restBefore, type ActivePlan } from '../planService';
import { sentRowWord, WeekSendButton } from '../SendButton';
import { type PlanDays } from '../../library/sendWhere';
import { ChangeSheet, WorkoutPicker, moveSession, replaceSession } from '../ChangeSheet';
import { useDragMove } from '../useDragMove';
import { toast } from '../Toast';
import { PageHead } from '../PageHead';
import { WeekBar } from '../Glance';
import { weekSummary } from '../week';
import { Icon } from '../icons';
import { getSetting, setSetting } from '../../data/db';
import { ActivityPicture } from '../Thumbs';
import { WeekNote } from '../MonthGrid';
import { useDialog } from '../useDialog';

/** The name in a month cell: the part before any colon ("Mobility"), whole, on as many lines as it takes (24 Dec 2026: "Bluemont Junc…" had room under it). The full name is the cell's title. */
const shortName = (name: string): string => name.split(':')[0].trim();


/** The view last chosen, so that coming back to the Calendar does not first draw the other one. */
let lastView: 'list' | 'month' = 'month';

export function Calendar({ data, params }: { data: AppData; params?: URLSearchParams }) {
  const profile = data.profile!;
  const focus = params?.get('d') ?? undefined;
  // The calendar opens as the month (the rider's preference); a link to one day (`d`) opens the list at that day.
  // The view, the month and the week shown live in the address (`v`, `m`, `w`), so Back from a session returns
  // to the calendar as it was left (8 Nov 2026); a link to one day wins over them until the rider moves on.
  const q0 = readQuery();
  const isDay = (x?: string | null) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const [start, setStart] = useState(weekStart(isDay(focus) ? focus! : isDay(q0.get('w')) ? q0.get('w')! : today()));
  const [view, setView] = useState<'list' | 'month'>(focus || (q0.get('v') ?? lastView) === 'list' ? 'list' : 'month');
  const picked = useRef(false);
  // The view the rider last chose is the one the Calendar opens in, on this visit and the next (24 Dec 2026).
  useEffect(() => { if (!focus && !q0.get('v')) void getSetting<'list' | 'month'>('calendarView', 'month').then((v) => { if (!picked.current) { lastView = v; setView(v); } }); }, []);
  const [month, setMonth] = useState(/^\d{4}-\d{2}$/.test(q0.get('m') ?? '') ? q0.get('m')! : monthOf(today()));
  useUrlSync({ v: view === 'list' ? 'list' : undefined, m: month !== monthOf(today()) ? month : undefined, w: start !== weekStart(today()) ? start : undefined }, ['d']);
  // ...and scroll to that day, outlined for a moment. After a short delay, so it lands after the
  // shell's own scroll to the top of a new screen (which runs after this component's effects).
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!focus || view !== 'list') return;
    const go = setTimeout(() => {
      document.getElementById(`day-${focus}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      setFlash(focus);
    }, 80);
    const stop = setTimeout(() => setFlash(null), 2200);
    return () => { clearTimeout(go); clearTimeout(stop); };
    // Once per focused day: moving between weeks or views afterwards must not scroll or flash again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const pickView = (v: 'list' | 'month') => { picked.current = true; lastView = v; setView(v); void setSetting('calendarView', v); };
  const [picking, setPicking] = useState<{ date: string; replace?: PlannedWorkout } | null>(null);
  const [changing, setChanging] = useState<PlannedWorkout | null>(null);
  // A month cell with more than one session to change: choose which first.
  const [choosing, setChoosing] = useState<string | null>(null);
  const chooseBox = useDialog(() => setChoosing(null), !!choosing);
  // Recovery weeks of every plan, to shade them on the month view.
  const [recoveryWeeks, setRecoveryWeeks] = useState<Set<string>>(new Set());
  // The plans' outdoor weekdays, for the version each two-version ride goes in when sent (10 Nov 2026 evening).
  const [planDays, setPlanDays] = useState<Array<PlanDays & ActivePlan>>([]);
  useEffect(() => { getPlans().then((ps) => setPlanDays(ps)).catch(() => {}); }, [data.planned]);
  useEffect(() => { getPlans().then((ps) => setRecoveryWeeks(new Set(ps.flatMap((p) => (p.weeks ?? []).filter((w) => w.phase === 'recovery').map((w) => weekStart(w.start)))))); }, [data.planned.length]);
  const changeId = params?.get('change');
  useEffect(() => {
    if (!changeId) return;
    const p = data.planned.find((x) => x.id === changeId);
    if (p && p.status !== 'completed') setChanging(p);
    replaceQuery({}, ['change']);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeId]);
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));

  // Drag a session to another day with the mouse (laptop); the ⋯ sheet does the same anywhere.
  const dnd = useDragMove((id, date) => { const p = data.planned.find((x) => x.id === id); if (p) moveSession(data, p, date); });
  const movable = (p: PlannedWorkout) => p.status !== 'completed';
  async function add(date: string, w: Workout) {
    if (picking?.replace) { if (await replaceSession(data, picking.replace, w, profile.basis)) setPicking(null); return; }
    const r = await scheduleWorkout(w, date, profile.basis);
    if (r === 'already') { toast({ ok: false, text: alreadyText(w.name, date) }); return; }
    setPicking(null);
  }

  return (
    <div>
      <PageHead title="Calendar" help="calendar">
        <>
          <a class="btn sm" href="#/plan">Plan my training</a>
          <div class="seg"><button class={view === 'list' ? 'on' : ''} onClick={() => pickView('list')}>List</button><button class={view === 'month' ? 'on' : ''} onClick={() => pickView('month')}>Month</button></div>
          {view === 'list' && <div class="row" style="gap:0">
            <button class="icon-btn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}><span style="transform:scaleX(-1);display:inline-flex"><Icon.chevron /></span></button>
            <button class="btn sm quiet" onClick={() => setStart(weekStart(today()))}>This week</button>
            <button class="icon-btn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}><Icon.chevron /></button>
          </div>}
        </>
      </PageHead>

      {view === 'month' && (
        <MonthGrid month={month} onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} onToday={() => setMonth(monthOf(today()))}
          cellClass={(d) => `${recoveryWeeks.has(weekStart(d)) ? 'recovery' : ''} ${dnd.dropClass(d)}`}
          weekNote={(ws) => { const wk = weekSummary(ws, data.planned, data.rides, data.mine, profile); return wk.plannedTss || wk.doneTss ? <WeekNote done={wk.plannedTss ? wk.ofPlanTss : wk.doneTss} planned={wk.plannedTss} tag={recoveryWeeks.has(ws) ? 'recovery' : undefined} /> : null; }}
          render={(d) => {
            const plans = plannedOn(data.planned, d, (id) => findWorkout(data.mine, id)?.kind ?? 'ride');
            const rides = data.rides.filter((r) => r.date === d && !plans.some((p) => p.activityId === r.id));
            const changeable = plans.filter(movable);
            const event = eventOn(planDays, d);
            return (
              <>
                {event && <a class="month-item" href={`#/plan/${event.id}`} title={`${eventName(event)} · the event of your plan`} style="--c:var(--today)"><span class="mi-top"><span class="mi-name"><b><MonthName name={eventName(event)} /></b></span></span><span>Event</span></a>}
                {rides.length === 0 && restBefore(planDays, data.planned, d) && <span class="faint small">Rest</span>}
                {changeable.length > 0 && <button class="month-more" title="Move, replace or remove" aria-label={`Move, replace or remove ${fmtDate(d)}'s session${changeable.length > 1 ? 's' : ''}`} onClick={() => (changeable.length === 1 ? setChanging(changeable[0]) : setChoosing(d))}><Icon.more size={14} /></button>}
                {plans.map((p) => {
                  const w = findWorkout(data.mine, p.workoutId);
                  if (!w) return null;
                  const colour = w.kind === 'ride' ? ZONE_VAR[shown(w, profile, p).load == null ? 0 : workoutStats(drawn(w, profile, p).blocks).dominantZone - 1] : KIND_COLOR[w.kind];
                  const rec = p.status === 'completed' ? recordingOfSession(p, data.rides) : undefined;
                  // The picture: the route or effort shape of a done ride or walk, else a planned ride's diagram; other kinds show only their icon beside the name.
                  const pic = rec ? <ActivityPicture ride={rec} w={w} profile={profile} height={56} />
                    : w.kind === 'ride' ? <span class="mi-diag"><WorkoutProfile blocks={drawn(w, profile, p).blocks} height={30} ratio={6} /></span>
                    : null;
                  return (
                    <a class={`month-item ${p.status} k-${w.kind}${pic ? ' has-pic' : ''}${movable(p) ? ' movable' : ''}${dnd.dragging === p.id ? ' drag-src' : ''}`} key={p.id} {...(movable(p) ? dnd.source(p.id, d, w.name) : {})} href={sessionHref(p, w.id, 'calendar', d, data.rides)} title={`${w.name} · ${STATUS_WORD[statusOf(p.status)]}${p.plannedFor ? ` · planned for ${shortDay(p.plannedFor)}` : ''}`} style={`--c:${colour}`}>
                      <span class="mi-top"><StatusMark status={statusOf(p.status)} size={11} />{w.kind !== 'ride' && <KindDot kind={w.kind} />}<span class="mi-name"><MonthName name={shortName(w.name)} bar={w.kind !== 'ride'} /></span></span>
                      {pic && <span class="mi-pic">{pic}</span>}
                    </a>
                  );
                })}
                {rides.map((r) => <MonthDone key={r.id} r={r} data={data} title={`${r.name} · Done, unscheduled`} />)}
                {d >= today() && plans.length === 0 && rides.length === 0 && <button class="month-item" style="background:none;border:0;padding:0;cursor:pointer;color:var(--ink-3)" onClick={() => setPicking({ date: d })}>+</button>}
              </>
            );
          }} />
      )}

      {view === 'list' && <>

      {[0, 7].map((offset) => {
        const ws = addDays(start, offset);
        const wk = weekSummary(ws, data.planned, data.rides, data.mine, profile);
        const unsent = data.planned.filter((p) => p.date >= ws && p.date <= addDays(ws, 6) && p.date >= today() && p.status === 'planned' && garminSendable(findWorkout(data.mine, p.workoutId)))
          .map((p) => ({ p, w: findWorkout(data.mine, p.workoutId)! })).sort((a, b) => a.p.date.localeCompare(b.p.date));
        return (
          <section class="section" key={ws} style={offset ? '' : 'margin-top:0'}>
            <WeekBar week={wk}>
              {unsent.length > 0 && <WeekSendButton items={unsent} profile={profile} plans={planDays} />}
            </WeekBar>
            <div class="cal-week">
              {days.slice(offset, offset + 7).map((d) => {
                const plans = plannedOn(data.planned, d, (id) => findWorkout(data.mine, id)?.kind ?? 'ride');
                const rides = data.rides.filter((r) => r.date === d);
                const isToday = d === today();
                const event = eventOn(planDays, d);
                return (
                  <div class={`cal-day${isToday ? ' today' : ''}${flash === d ? ' focused' : ''} ${dnd.dropClass(d)}`} key={d} data-date={d}>
                    <div class="d" id={`day-${d}`}>{fmtDate(d, { weekday: 'short' })}<b>{Number(d.slice(8))}</b></div>
                    <div class="c">
                      {event && <a class="cal-item" href={`#/plan/${event.id}`} style="border-color:var(--today)"><div class="t"><b>{eventName(event)}</b><span>{eventNote(event)}</span></div></a>}
                      {rides.length === 0 && restBefore(planDays, data.planned, d) && <span class="faint small">Rest</span>}
                      {plans.map((p) => {
                        const w = findWorkout(data.mine, p.workoutId);
                        if (!w) return null;
                        const s = shown(w, profile, p);
                        const rec = p.status === 'completed' ? recordingOfSession(p, data.rides) : undefined;
                        // A done row shows what was recorded; a scheduled one what is planned.
                        const recorded = rec ? [`${clock(rec.seconds)} · ${loadWords(rec)}`, rideWatts(rec) ? `${rideWatts(rec)} W ${rideWattsWord(rec)}` : rec.averageHr ? `${rec.averageHr} bpm` : ''] : p.status === 'completed' ? ['logged by hand'] : [];
                        const plannedLine = w.kind === 'ride' ? [w.subtitle, [clock(s.seconds), loadFigure(s)].filter(Boolean).join(' · ')] : [`${KIND_LABEL[w.kind]}${w.minutes ? ` · ${w.minutes} min` : ''}`, w.estimatedTss ? `${oneLoadName()} ≈ ${w.estimatedTss}` : ''];
                        const st = statusOf(p.status);
                        const rowWord = sentRowWord(p, w, planDays);
                        return (
                          <div class={`cal-item ${p.status}${movable(p) ? ' movable' : ''}${dnd.dragging === p.id ? ' drag-src' : ''}`} key={p.id} {...(movable(p) ? dnd.source(p.id, d, w.name) : {})}>
                            <a href={sessionHref(p, w.id, 'calendar', d, data.rides)} draggable={false} class="row" style="flex:1;min-width:0;text-decoration:none">
                              <StatusMark status={st} />
                              {rec ? <ActivityPicture ride={rec} w={w} profile={profile} height={52} width={88}  /> : <PlanPicture w={drawn(w, profile, p)} />}
                              <div class="t"><b>{w.name}</b><RowLines title={fullNameTip('load')} groups={st === 'done' ? recorded : plannedLine} />{rowWord && <span class="t2 row-sent">{rowWord}</span>}{(p.note || p.userEdited || p.plannedFor) && <span class="t2">{[p.note, p.plannedFor ? `planned for ${shortDay(p.plannedFor)}` : p.userEdited ? (p.movedFrom && p.movedFrom !== p.date ? `moved by you from ${fmtDate(p.movedFrom, { month: 'short', day: 'numeric' })}` : 'changed by you') : ''].filter(Boolean).join(' · ')}</span>}</div>
                            </a>
                            <StatusPill status={st} word={rowWord} />
                            {p.status !== 'completed' && <button class="btn sm quiet" aria-label="Change" title="Move, replace or remove" onClick={() => setChanging(p)}>⋯</button>}
                            {rec && <a class="btn sm quiet" href={`#/workout/${w.id}?from=calendar&date=${d}`} title="The session as it was planned">Plan ›</a>}
                          </div>
                        );
                      })}
                      {rides.filter((r) => !plans.some((p) => p.activityId === r.id)).map((r) => (
                        <a class="cal-item completed" key={r.id} href={`#/rides/${r.id}`}>
                          <StatusMark status="done" />
                          <ActivityPicture ride={r} profile={profile} height={52} width={88} />
                          <div class="t"><b>{r.name}</b><RowLines title={fullNameTip('load')} groups={[`${clock(r.seconds)} · ${loadWords(r)}`, `${rideWatts(r) ? `${rideWatts(r)} W ${rideWattsWord(r)} · ` : r.averageHr ? `${r.averageHr} bpm · ` : ''}unscheduled`]} /></div>
                          <StatusPill status="done" />
                        </a>
                      ))}
                      {d >= today() && <button class="cal-add" onClick={() => setPicking({ date: d })} aria-label={`Add a session on ${fmtDate(d)}`}>+ Add</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      </>}

      {changing && <ChangeSheet data={data} planned={changing} onClose={() => setChanging(null)} />}

      {choosing && (
        <div class="modal-bg" onClick={() => setChoosing(null)}>
          <div class="modal" onClick={(e) => e.stopPropagation()} style="max-width:480px" ref={chooseBox} role="dialog" aria-label={`Sessions on ${fmtDate(choosing)}`}>
            <div class="row between" style="margin-bottom:12px"><h2>{fmtDate(choosing)}</h2><button class="btn sm quiet" onClick={() => setChoosing(null)}>Cancel</button></div>
            <p class="muted small" style="margin:0 0 10px">Which session do you want to move, replace or remove?</p>
            <div class="stack">
              {plannedOn(data.planned, choosing, (id) => findWorkout(data.mine, id)?.kind ?? 'ride').filter(movable).map((p) => {
                const w = findWorkout(data.mine, p.workoutId);
                if (!w) return null;
                return (
                  <button class="cal-item" key={p.id} style="cursor:pointer;text-align:left" onClick={() => { setChoosing(null); setChanging(p); }}>
                    <StatusMark status={statusOf(p.status)} />
                    {w.kind === 'ride' ? <WorkoutProfile blocks={drawn(w, profile, p).blocks} height={28} ratio={2.2} /> : <KindDot kind={w.kind} big />}
                    <div class="t"><b>{w.name}</b><span>{KIND_LABEL[w.kind]}</span></div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {picking && <WorkoutPicker data={data} replacing={picking.replace} title={picking.replace ? `Replace ${findWorkout(data.mine, picking.replace.workoutId)?.name ?? 'this session'}` : fmtDate(picking.date)} onPick={(w) => add(picking.date, w)} onClose={() => setPicking(null)} />}
      {dnd.ghost}
    </div>
  );
}

/** A done activity in a month cell: its name, then its picture (route, effort or exercises). */
export function MonthDone({ r, data, title }: { r: Ride; data: AppData; title: string }) {
  const p = data.planned.find((x) => x.activityId === r.id);
  const w = p ? findWorkout(data.mine, p.workoutId) : undefined;
  const kind = r.sport === 'other' ? 'ride' : r.sport;
  return (
    <a class={`month-item completed k-${r.sport} has-pic`} href={`#/rides/${r.id}`} title={title} style={`--c:${KIND_COLOR[kind]}`}>
      <span class="mi-top"><StatusMark status="done" size={11} />{kind !== 'ride' && <KindDot kind={kind} />}<span class="mi-name"><MonthName name={shortName(w?.name ?? r.name)} bar={kind !== 'ride'} /></span></span>
      <span class="mi-pic"><ActivityPicture ride={r} w={w} profile={data.profile!} height={56} /></span>
    </a>
  );
}

/** A planned session's picture in a list row, in the same 88-pixel slot as a done one: the ride's diagram, else the kind's tile. */
export function PlanPicture({ w }: { w: Workout }) {
  if (w.kind === 'ride') return <span class="act-pic plan"><WorkoutProfile blocks={w.blocks} height={34} ratio={2.6} /></span>;
  return <span class="act-pic" style="width:88px"><KindDot kind={w.kind} big /></span>;
}
