/**
 * Thresholds and zones, the parts an STC test fills (Build 1, Stage 3; pictures 4 and 4b): FTP with its status, STC and
 * Recovery at the top of the summary; which FTP sets the zones; how long each power can be held; the power zones from
 * both FTPs; and the STC's own history. A rider without an STC test has the first three rows and is asked to take it.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Profile } from '../engine/types';
import type { FtpStatus, StatusRow } from '../engine/thresholdStatus';
import { holdSeconds, holdTable, holdWords, kj, lastVerified, stcOn, type StcEntry, type StcHistory } from '../engine/stc';
import { stcNewest } from '../engine/stcCheck';
import type { ThresholdEntry } from '../engine/thresholdHistory';
import { knownFtp } from '../engine/known';
import { today } from '../engine/load';
import { ladderPcts, ladderTops, ridePowerZones } from '../engine/zones';
import { ZONE_VAR } from './Profile';
import { Explain, Info } from './connect/parts';
import { ask } from './ask';
import { fmtDate } from './derived';
import { latestRampFtp, removeStc, takeRampFtp, takeVerified } from './stcService';
import { zonesFollowFtp } from './testService';
import { toast } from './Toast';

export const FTP_INFO = 'FTP is the highest power you can hold in a steady state. Just below it, your breathing and your legs settle and you can keep going. Just above it, they don’t, and the effort has a time limit. Most apps estimate FTP as a fixed share of one short test. A verified FTP is one Antogo has measured from your ramp test and your STC test together, with no fixed share applied. Sports scientists call this measured figure Critical Power, or CP. Antogo uses it as your FTP.';
export const STC_INFO = 'STC is the amount of work you can do above your FTP before you have to ease off. It is measured in kilojoules, the same unit your bike computer uses for work. Ride a little above FTP and it lasts several minutes. Ride far above FTP and it is gone in a minute or two. Either way the total is about the same. Two riders with the same FTP can have very different STC, which is why the same hard workout can feel easy to one and impossible to the other. Antogo calculates your STC from your ramp test and your STC test.';
export const RECOVERY_INFO = 'When you ease off below your FTP, your STC comes back. It returns quickly at first and then more slowly. This figure is how much of yours came back in 3 minutes of easy riding during your STC test. The closer you ride to your FTP, the more slowly it comes back. A higher figure means you are ready for the next hard effort sooner.';

const ZONES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];
const long = (d: string) => fmtDate(d, { month: 'long', day: 'numeric', ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
const short = (d: string) => fmtDate(d, { month: 'short', day: 'numeric' });

/** An FTP's status, the mark beside it wherever it is set or listed. */
export const StatusTag = ({ s }: { s: FtpStatus }) => <span class={`tag ftp-mark${s.verified ? ' verified' : ''}`}>{s.words}</span>;

/** One row of the summary with an "i" on its name. */
function Row({ name, title, info, lesson, value, tag, range, from, none, onGo, children }: { name: string; title: string; info: ComponentChildren; /** The lesson in Help that teaches it. */ lesson: string; value?: string; tag?: ComponentChildren; range?: string; from?: string; none?: ComponentChildren; onGo?: () => void; children?: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="th-row th-stc" role="row">
      <span class="th-name" role="cell">{onGo ? <button class="th-go" onClick={onGo}>{name}</button> : name} <Info label={title} open={open} onToggle={() => setOpen(!open)} /></span>
      <span class={`th-val th-end${value ? ' num' : ` none th-ask${onGo ? '' : ' th-ask-line'}`}`} role="cell">{value ? <>{value}{tag}{range && <span class="th-range">{range}</span>}</> : none}</span>
      <span class="th-from" role="cell">{from ?? ''}</span>
      {children && <span class="th-more">{children}</span>}
      {open && <div class="th-pop"><Explain title={`What is ${title}?`}>{info} <a href={`#/help/${lesson}`}>Learn more</a></Explain></div>}
    </div>
  );
}

/** FTP, STC and Recovery. `ftp` is the summary's own row for FTP; `now` the FTP history's entry in force. */
export function StcRows({ profile, ftp, now, history, onGo }: { profile: Profile; ftp: StatusRow; now?: ThresholdEntry; history: StcHistory | undefined; onGo: () => void }) {
  const [busy, setBusy] = useState(false);
  const v = lastVerified(history), stc = stcOn(history, today());
  const rec = stc?.back != null ? stc : stcNewest(history).find((e) => e.back != null);
  const verified = ftp.status?.verified;
  const back = async (e: StcEntry) => { setBusy(true); toast(await takeVerified(e)); setBusy(false); };
  const invite = 'Take the STC test to measure this';
  const from = (e: StcEntry) => `${e.practice ? 'From a practice ride' : 'STC test'} · ${long(e.tested)}`;
  const src = (e: StcEntry) => (e.source === 'rides' ? `Raised by your ride of ${long(e.from)}` : from(e));
  return (
    <>
      <Row name="FTP" title="FTP" info={FTP_INFO} lesson="ftp-steady-state" onGo={onGo} value={ftp.value} none="Not known yet" tag={ftp.value && ftp.status && <StatusTag s={ftp.status} />} range={ftp.range}
        from={verified && v ? `STC test · ${long(v.tested)}` : ftp.value ? [ftp.setOn ? `Set ${long(ftp.setOn)}` : '', now?.source === 'test' ? now.note ?? '' : ''].filter(Boolean).join(' · ') : ftp.from}>
        {v && !verified && knownFtp(profile) !== v.ftp && <>Verified on {long(v.tested)}: <b class="num">{v.ftp} W</b>{now?.source === 'rides' ? '. Take the STC test again to verify the new figure.' : <button class="btn sm" disabled={busy} onClick={() => void back(v)}>Use {v.ftp} W again</button>}</>}
      </Row>
      <Row name="Supra-Threshold Capacity (STC)" title="STC" info={STC_INFO} lesson="stc" value={stc && `${kj(stc.value)} kJ`} none={invite} range={stc && `range ${kj(stc.lo)} to ${kj(stc.hi)}`} from={stc && src(stc)} />
      <Row name="Recovery" title="recovery" info={RECOVERY_INFO} lesson="stc-recovery" value={rec && `${Math.round(rec.back! * 100)}% back`} none={stc ? 'Not measured yet: the next STC test can' : invite} range={rec && 'after 3 minutes easy'} from={rec && from(rec)} />
      {!stc && <div class="th-invite"><span class="small muted">One session on the trainer: two efforts at a set wattage, 3 minutes easy between. It verifies your FTP and measures your STC and recovery.</span><a class="btn primary sm" href="#/workout/lib-stc">STC test</a></div>}
    </>
  );
}

/** The FTP the hold times are worked out with: the one the STC was measured with, or that one as the rides have raised it. */
const holdFtp = (p: Profile, v: StcEntry, now?: ThresholdEntry): number => (now?.source === 'rides' && now.from >= v.tested ? p.ftp : v.ftp);

export interface ZonesFrom { verified: StcEntry; stc: StcEntry; ramp?: number; now?: ThresholdEntry; hold: number }
/** What the tables below the summary need, for a rider with an STC test. */
export function useZonesFrom(profile: Profile | null | undefined, history: StcHistory | undefined | null, now: ThresholdEntry | undefined): ZonesFrom | undefined {
  const [ramp, setRamp] = useState<number | undefined>(undefined);
  useEffect(() => { let alive = true; if (history) void latestRampFtp(history).then((x) => { if (alive) setRamp(x); }); return () => { alive = false; }; }, [history, now?.value]);
  const verified = lastVerified(history), stc = stcOn(history, today());
  if (!profile || !verified || !stc || !knownFtp(profile)) return undefined;
  return { verified, stc, ramp, now, hold: holdFtp(profile, verified, now) };
}

/** The one choice, and how long each power can be held. */
export function ZonesFromAndHold({ profile, z, onChanged }: { profile: Profile; z: ZonesFrom; onChanged: () => void }) {
  const [open, setOpen] = useState<'from' | 'hold' | null>(null);
  const [busy, setBusy] = useState(false);
  const onV = z.now?.source === 'stc' && profile.ftp === z.verified.ftp, onR = !onV && z.now?.source === 'test' && profile.ftp === z.ramp;
  const pick = async (which: 'v' | 'r') => {
    if (which === 'v' ? onV : onR) return;
    const w = which === 'v' ? z.verified.ftp : z.ramp!;
    if (!await ask(`Set your zones from your ${which === 'v' ? 'verified' : 'ramp-test'} FTP, ${w} W?\n\nIt becomes your FTP: your power zones, every ride’s targets, and the load of rides from today on follow it.${zonesFollowFtp(profile) ? '' : ' Your zones are set in watts, so the zones themselves stay as they are.'}`, { ok: 'Set zones' })) return;
    setBusy(true);
    toast(await (which === 'v' ? takeVerified(z.verified) : takeRampFtp(w)));
    onChanged();
    setBusy(false);
  };
  const flip = (k: 'from' | 'hold') => setOpen(open === k ? null : k);
  const table = holdTable(z.hold, z.stc.value), one = table[1];
  return (
    <>
      {z.ramp && <div class="field stc-from">
        <label>Set my zones from <Info label="Set my zones from" open={open === 'from'} onToggle={() => flip('from')} /></label>
        {open === 'from' && <Explain title="Set my zones from">Every power zone is a percentage of one FTP. Your verified FTP is measured, so Antogo recommends it. You can keep the FTP from your ramp test instead.</Explain>}
        <div class="seg" role="group" aria-label="Set my zones from">
          <button class={onV ? 'on' : ''} aria-pressed={onV} disabled={busy} onClick={() => void pick('v')}>Verified FTP ({z.verified.ftp} W)</button>
          <button class={onR ? 'on' : ''} aria-pressed={onR} disabled={busy} onClick={() => void pick('r')}>Ramp-test FTP ({z.ramp} W)</button>
        </div>
      </div>}
      <div class="stc-hold">
        <div class="stc-hold-h"><h3>How long can I hold…? <Info label="How long can I hold" open={open === 'hold'} onToggle={() => flip('hold')} /></h3><span class="small muted">From your FTP and STC, starting fresh.</span></div>
        {open === 'hold' && one && <Explain title="How long can I hold…?">Your STC divided by how far the power is above your FTP. At {one.watts} W you are {one.watts - z.hold} W above {z.hold} W, so your STC lasts about {holdWords(one.seconds)}. Starting tired, the times are shorter.</Explain>}
        <table>
          <thead><tr><th>Power</th><th>Time, starting fresh</th></tr></thead>
          <tbody>{table.map((x) => <tr key={x.watts}><td class="num">{x.watts} W</td><td class="num">{holdWords(x.seconds)}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

/** The power zones from the ramp test's FTP beside those in use, with how long a power in each can be held. */
export function ZonesCompared({ profile, z, onEdit }: { profile: Profile; z: ZonesFrom; onEdit: () => void }) {
  const [view, setView] = useState<'pct' | 'abs'>('abs');
  const zones = ridePowerZones(profile), pcts = ladderPcts(zones);
  // Beside the ramp test's: the verified FTP's, or the FTP in use when it is neither of them.
  const either = profile.ftp === z.verified.ftp || profile.ftp === z.ramp, other = either ? z.verified.ftp : profile.ftp;
  const tops = (ftp: number) => ladderTops(ridePowerZones({ ...profile, ftp }), ftp);
  const band = (t: number[], i: number) => (i === 0 ? `up to ${t[0]} W` : i < 6 ? `${t[i - 1] + 1}–${t[i]} W` : `${t[5] + 1}+ W`);
  const share = (i: number) => (i === 0 ? `up to ${pcts[0]}%` : i < 6 ? `${pcts[i - 1] + 1}–${pcts[i]}%` : `${pcts[5] + 1}%+`);
  const r = z.ramp ? tops(z.ramp) : undefined, t = tops(other), table = holdTable(z.hold, z.stc.value);
  const time = (w: number) => { const s = holdSeconds(w, z.hold, z.stc.value); return s ? holdWords(s) : ''; };
  /** A power inside the zone from the table above, where one falls in it, and the zone's top. */
  const hold = (i: number): string[] => {
    if (i === 6) return time(t[5]) ? [`under ${time(t[5])}`] : [];
    const lo = i ? t[i - 1] + 1 : 0, at = i >= 4 ? table.find((x) => x.watts >= lo && x.watts < t[i])?.watts : undefined;
    return [at, t[i]].filter((w): w is number => !!w && !!time(w)).map((w) => `${w} W · ${time(w)}`);
  };
  const inUse = profile.ftp === z.ramp && z.now?.source === 'test' ? 'r' : 'o';
  return (
    <div style="margin-top:14px">
      <div class="row between wrap" style="align-items:center;gap:10px;margin-bottom:6px">
        <b class="small">Power zones</b>
        <div class="seg"><button class={view === 'pct' ? 'on' : ''} aria-pressed={view === 'pct'} onClick={() => setView('pct')}>% of FTP</button><button class={view === 'abs' ? 'on' : ''} aria-pressed={view === 'abs'} onClick={() => setView('abs')}>Watts</button></div>
      </div>
      <table class="steps zone-ed zone-two">
        <tbody>
          <tr><td /><td class="faint small">Zone</td>{view === 'pct' ? <td class="r faint small">% of FTP</td> : <>{r && <td class="r faint small">From ramp-test FTP</td>}<td class="r faint small">{either ? 'From verified FTP' : 'From your FTP'}</td><td class="faint small zt-hold">Can hold for about</td></>}</tr>
          {ZONES.map((name, i) => (
            <tr key={name}>
              <td><span class="z" style={`background:${ZONE_VAR[i]}`} /></td>
              <td>Z{i + 1} {name}</td>
              {view === 'pct' ? <td class="r num">{share(i)}</td> : <>
                {r && <td class={`r num${inUse === 'r' ? '' : ' muted'}`}>{inUse === 'r' ? <b>{band(r, i)}</b> : band(r, i)}</td>}
                <td class={`r num${inUse === 'r' ? ' muted' : ''}`}>{inUse === 'r' ? band(t, i) : <b>{band(t, i)}</b>}{hold(i).map((x) => <span class="zt-hold-in" key={x}>{x}</span>)}</td>
                <td class="small num zt-hold">{hold(i).map((x) => <div key={x}>{x}</div>)}</td>
              </>}
            </tr>
          ))}
        </tbody>
      </table>
      <div class="row wrap between" style="margin-top:8px;gap:6px 12px;align-items:center">
        <span class="faint small">In use: from your {inUse === 'r' ? 'ramp-test FTP' : profile.ftp === z.verified.ftp ? 'verified FTP' : 'FTP'} ({profile.ftp} W). Times above FTP start fresh.</span>
        <button class="btn quiet sm" onClick={onEdit}>Change my zones</button>
      </div>
    </div>
  );
}

/** The STC's history, under FTP's: each test's figure, with its recovery, and any raise. */
export function StcHistoryPanel({ history, onChanged }: { history: StcHistory; onChanged: () => void }) {
  const list = stcNewest(history);
  if (!list.length) return null;
  const remove = async (e: StcEntry) => {
    if (!await ask(`Remove the STC of ${kj(e.value)} kJ from ${short(e.from)}?\n\n${list.length === 1 ? 'You then have no STC until you take the test again, and rides no longer show Peak STC use.' : 'The one before it is then used.'} Your FTP stays as it is.`, { ok: 'Remove' })) return;
    await removeStc(e.from);
    toast({ ok: true, text: 'Removed.' });
    onChanged();
  };
  return (
    <details class="th-history th-stc-history">
      <summary><b class="small">Your STC history</b> <span class="faint small">{list.length} {list.length === 1 ? 'entry' : 'entries'} · {kj(list[0].value)} kJ since {fmtDate(list[0].from, { day: 'numeric', month: 'short', year: 'numeric' })}</span></summary>
      <p class="muted small" style="margin:8px 0 10px">Each ride's Peak STC use is worked out with the entry in force on its day. Kept on your own devices.</p>
      <div class="th-list stack" style="gap:4px">{list.map((e) => (
        <div class="th-row row wrap small" key={e.from} style="gap:4px 10px;align-items:center;justify-content:space-between">
          <span><b class="num">{kj(e.value)} kJ</b> from {fmtDate(e.from, { day: 'numeric', month: 'short', year: 'numeric' })} <span class="faint">· {e.source === 'rides' ? 'raised by your rides' : `${e.practice ? 'from a practice ride' : 'STC test'}, range ${kj(e.lo)} to ${kj(e.hi)}`}{e.back != null && e.source === 'stc' ? ` · ${Math.round(e.back * 100)}% back after 3 minutes` : ''}</span></span>
          <button class="btn quiet sm" aria-label={`Remove the STC from ${short(e.from)}`} onClick={() => void remove(e)}>Remove</button>
        </div>
      ))}</div>
    </details>
  );
}
