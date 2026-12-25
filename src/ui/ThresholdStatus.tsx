/**
 * The rider's thresholds in one place (28 Nov 2026). In Settings: each threshold's value, the day it was set and
 * where it came from, above the three tabs. On Today: a card when a test or the rides give a breathing reading that
 * differs from what is set, with Use it or Keep; Keep is remembered on this device for that reading only.
 */
import { useEffect, useState } from 'preact/hooks';
import { db } from '../data/db';
import { readHistory } from '../data/thresholds';
import { FOOT_LTHR_HISTORY, FTP_HISTORY, LTHR_HISTORY } from '../engine/thresholdCtx';
import { breathHistory } from '../engine/breathHistory';
import { breathNotices, thresholdStatus, type BreathNotice, type RidesReading, type StatusRow, type StatusTest } from '../engine/thresholdStatus';
import type { ThresholdHistory } from '../engine/thresholdHistory';
import { today as todayIs } from '../engine/load';
import { loadTests } from './thresholdService';
import { applyNumbers, applyZones } from './testService';
import { fmtDate } from './derived';
import { toast } from './Toast';
import { APP_SHORT_NAME } from '../appName';
import type { AppData } from './store';
import type { BreathLog } from '../engine/breathLog';
import { ensureBreathLog } from '../data/thresholds';
import { entryOn } from '../engine/thresholdHistory';
import { lastVerified, type StcHistory } from '../engine/stc';
import { readStc } from '../data/thresholds';
import { StcRows, useZonesFrom, ZonesFromAndHold } from './StcThresholds';

interface Readings { tests: StatusTest[]; rides?: RidesReading }

function useReadings(data: AppData): Readings | undefined {
  const [r, setR] = useState<Readings | undefined>(undefined);
  const ftp = data.profile?.ftp ?? 0;
  useEffect(() => {
    let alive = true;
    const excluded = new Set(data.edits.filter((e) => e.excluded).map((e) => e.id));
    void Promise.all([loadTests(data), db.powerCurves.toArray()]).then(([tests, curves]) => {
      const h = ftp > 0 ? breathHistory(curves.filter((c) => !excluded.has(c.id)), ftp, todayIs()) : undefined;
      if (alive) setR({ tests, rides: h?.vt1 });
    });
    return () => { alive = false; };
  }, [data.rides, ftp, data.edits.length]);
  return r;
}

const TAB: Record<StatusRow['key'], 'power' | 'hr' | 'breath'> = { ftp: 'power', lthr: 'hr', footLthr: 'hr', vt1: 'breath', vt2: 'breath', breath: 'breath' };

export function ThresholdSummary({ data, stamp, onTab, onChanged }: { data: AppData; stamp?: string; /** A number was changed here: the page takes it up. */ onChanged?: () => void; onTab: (t: 'power' | 'hr' | 'breath') => void }) {
  const r = useReadings(data);
  const [h, setH] = useState<{ ftp?: ThresholdHistory; lthr?: ThresholdHistory; foot?: ThresholdHistory; stc?: StcHistory; breath?: BreathLog } | undefined>(undefined);
  useEffect(() => { void Promise.all([readHistory(FTP_HISTORY), readHistory(LTHR_HISTORY), readHistory(FOOT_LTHR_HISTORY), readStc(), ensureBreathLog()]).then(([ftp, lthr, foot, stc, breath]) => setH({ ftp, lthr, foot, stc, breath })); }, [stamp, data.rides]);
  const p = data.profile;
  const entry = entryOn(h?.ftp, todayIs()), now = p && entry?.value === Math.round(p.ftp) ? entry : undefined;
  const z = useZonesFrom(p, h?.stc, now);
  if (!p || !r || !h) return null;
  const rows = thresholdStatus(p, { ...h, ...r, today: todayIs(), app: APP_SHORT_NAME, verified: lastVerified(h.stc), day: (d) => fmtDate(d, { month: 'short', day: 'numeric' }) });
  const day = (d: string) => fmtDate(d, { month: 'long', day: 'numeric', ...(d.slice(0, 4) === todayIs().slice(0, 4) ? {} : { year: 'numeric' }) });
  return (
    <>
    <div class="th-sum" role="table" aria-label="Your thresholds">
      <StcRows profile={p} ftp={rows[0]} now={now} history={h.stc} onGo={() => onTab('power')} />
      {rows.slice(1).map((x) => (
        <button class="th-row" role="row" key={x.key} onClick={() => onTab(TAB[x.key])}>
          <span class="th-name" role="cell">{x.name}</span>
          <span class={`th-val num${x.value ? '' : ' none'}`} role="cell">{x.value ?? (x.key === 'lthr' ? 'Not known yet' : 'Not set yet')}</span>
          <span class="th-from" role="cell">{x.value ? [x.setOn ? `Set ${day(x.setOn)}` : '', x.from ?? ''].filter(Boolean).join(' · ') : x.from ?? ''}</span>
        </button>
      ))}
    </div>
    {z && <ZonesFromAndHold profile={p} z={z} onChanged={() => onChanged?.()} />}
    </>
  );
}

const SEEN = 'antogo.breathNoticeSeen';
function seen(): string[] { try { return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]; } catch { return []; } }
function markSeen(k: string) { try { localStorage.setItem(SEEN, JSON.stringify([...seen().filter((x) => x !== k), k].slice(-12))); } catch { /* private window: it shows again */ } }

const NAME = { vt1: 'first breathing threshold', vt2: 'second breathing threshold' } as const;

export function BreathNoticePanel({ data }: { data: AppData }) {
  const r = useReadings(data);
  const [gone, setGone] = useState<string[]>(seen());
  const [busy, setBusy] = useState(false);
  const p = data.profile;
  if (!p || !r) return null;
  const list = breathNotices(p, r.tests, r.rides, todayIs()).filter((n) => !gone.includes(n.key));
  if (!list.length) return null;
  const use = async (n: BreathNotice) => {
    setBusy(true);
    const res = n.which === 'vt2' ? await applyZones(undefined, undefined, { vt2Ve: n.reading }) : await applyNumbers({ vt1Ve: n.reading, breathSetOn: todayIs() }, 'your first breathing threshold', { breath: n.from });
    toast(res);
    setBusy(false);
  };
  const keep = (n: BreathNotice) => { markSeen(n.key); setGone([...gone, n.key]); };
  return (
    <section class="panel" style="margin-top:14px;padding:14px 16px">
      {list.map((n, i) => (
        <div key={n.key} style={i ? 'margin-top:14px;padding-top:14px;border-top:1px solid var(--line)' : ''}>
          <h3 style="margin:0 0 4px;font-size:16px">{n.from === 'test' ? `Your ${n.test} of ${fmtDate(n.date!, { month: 'long', day: 'numeric' })}` : 'Your rides with the breathing sensor'} put your {NAME[n.which]} at {n.reading} L/min</h3>
          <p class="small muted" style="margin:0">{n.set != null ? `It is set to ${n.set} L/min.` : 'It is not set yet.'}{n.watts ? ` That reading is at about ${Math.round(n.watts)} W.` : ''}{n.unsure ? ' The test marked it as less certain.' : ''} {n.which === 'vt1' ? 'The first threshold is the top of all-day endurance riding.' : 'The second threshold is the most you can hold for long; breathing zones that are shares of it move with it.'}</p>
          <div class="row wrap" style="gap:8px;margin-top:10px">
            <button class="btn primary" disabled={busy} onClick={() => void use(n)}>Use {n.reading} L/min</button>
            <button class="btn quiet" disabled={busy} onClick={() => keep(n)}>{n.set != null ? `Keep ${n.set} L/min` : 'Not now'}</button>
            <a class="btn quiet" href="#/settings?open=thresholds">See all thresholds</a>
          </div>
        </div>
      ))}
    </section>
  );
}
