/**
 * The Lab's "FTP over time" (Build 1, Stage 3; picture H4): every FTP the rider has had, each marked by where it came
 * from, with a verified one's range; and beside each STC test its STC and recovery, as figures. The STC is never drawn
 * as a line. Shown to a rider with an STC test.
 */
import { useState } from 'preact/hooks';
import { getThresholdCtx } from '../../engine/thresholdCtx';
import { sorted } from '../../engine/thresholdHistory';
import { ftpStatus } from '../../engine/thresholdStatus';
import { kj, lastVerified, stcSorted, type StcEntry } from '../../engine/stc';
import { holdExample } from '../StcResult';
import { ChartShell, Kv, Legend, Scope, type Series } from './Scope';
import { C } from './look';
import type { LabChart } from './types';
import type { LabData } from './useLab';
import { dayN, dayTicks, longDay, Mini, short, shortIn } from './util';

type From = 'verified' | 'rides' | 'test' | 'other';
interface Point { d: string; w: number; from: From; words: string; stc?: StcEntry }

function points(): { ftp: Point[]; tests: StcEntry[] } {
  const c = getThresholdCtx(), tests = stcSorted(c?.stc).filter((e) => e.source === 'stc' && !e.practice);
  const ftp = sorted(c?.ftp).map((e): Point => ({
    d: e.from, w: e.value, from: ftpStatus(e, short).verified ? 'verified' : e.source === 'stc' ? 'other' : e.source === 'rides' ? 'rides' : e.source === 'test' ? 'test' : 'other',
    words: ftpStatus(e, short).words, stc: tests.find((t) => t.from === e.from && t.ftp === e.value),
  }));
  // A test whose FTP has since been changed on the same day is still a test.
  for (const t of tests) if (!ftp.some((p) => p.stc === t)) ftp.push({ d: t.from, w: t.ftp, from: 'verified', words: `verified · ${short(t.tested)}`, stc: t });
  return { ftp: ftp.sort((a, b) => a.d.localeCompare(b.d)), tests };
}
const back = (e: StcEntry) => (e.back != null ? `${Math.round(e.back * 100)}%` : 'not measured');

function FtpPage({ L }: { L: LabData }) {
  const [at, setAt] = useState<number | null>(null);
  const { ftp, tests } = points(), v = lastVerified(getThresholdCtx()?.stc);
  const x = (d: string) => dayN(L.from, d), n = Math.max(1, dayN(L.from, L.to));
  const inside = ftp.filter((p) => p.d >= L.from && p.d <= L.to);
  // The FTP already in force as the period begins is drawn at its edge.
  const before = ftp.filter((p) => p.d < L.from).pop();
  const shown: Array<Point & { x: number }> = [...(before ? [{ ...before, x: 0 }] : []), ...inside.map((p) => ({ ...p, x: x(p.d) }))];
  const pick = (at != null ? shown.find((p) => p.x === at) : undefined) ?? shown[shown.length - 1];
  const of = (...f: From[]) => shown.filter((p) => f.includes(p.from)).map((p): [number, number] => [p.x, p.w]);
  const lows = shown.flatMap((p) => (p.stc ? [p.stc.ftpLo, p.w] : [p.w])), highs = shown.flatMap((p) => (p.stc ? [p.stc.ftpHi, p.w] : [p.w]));
  const series: Series[] = [
    ...shown.filter((p) => p.stc).map((p, i): Series => ({ name: `Range ${i + 1}`, kind: 'line', pts: [[p.x, p.stc!.ftpLo], [p.x, p.stc!.ftpHi]], color: C.ink2, width: 2, opacity: 0.45 })),
    { name: 'Verified FTP', kind: 'dots', pts: of('verified'), color: C.gold, width: 5 },
    { name: 'Raised by your rides', kind: 'dots', pts: of('rides'), color: C.gold, width: 5, hollow: true },
    { name: 'From a ramp test or 20-minute test', kind: 'dots', pts: of('test'), color: C.white, width: 5, hollow: true },
    { name: 'Any other', kind: 'dots', pts: of('other'), color: C.ink3, width: 4 },
  ];
  const last = tests.slice(-4).reverse();
  return (
    <ChartShell
      context={<>FTP · {shortIn(L.from, L.t)} to {shortIn(L.to, L.t)}</>}
      lead={v ? <>Your FTP was verified at <b>{v.ftp} W</b> ({v.ftpLo} to {v.ftpHi}) by your STC test of {short(v.tested)}. Your STC was <b>{kj(v.value)} kJ</b> ({kj(v.lo)} to {kj(v.hi)}): {holdExample(v.ftp, v.value)}.</> : <>Every FTP you have had, and where it came from.</>}
      readout={pick ? <>
        <div class="lc-when">{longDay(pick.d)} · {pick.words}</div>
        <div class="lc-big">{pick.w} <small>W FTP</small></div>
        {pick.stc && <Kv rows={[
          { name: 'FTP range', value: `${pick.stc.ftpLo} to ${pick.stc.ftpHi} W`, color: C.gold, kind: 'dot' },
          { name: 'STC', value: `${kj(pick.stc.value)} kJ (${kj(pick.stc.lo)} to ${kj(pick.stc.hi)})` },
          { name: 'Back after 3 minutes easy', value: back(pick.stc) },
        ]} />}
      </> : <p>No FTP in this period.</p>}
      legend={<Legend items={[{ name: 'Verified FTP', color: C.gold, kind: 'dot' }, ...(of('rides').length ? [{ name: 'Raised by your rides', color: C.gold, kind: 'ring' as const }] : []), { name: 'From a ramp or 20-minute test', color: C.white, kind: 'ring' }, { name: 'Entered by you, or another source', color: C.ink3, kind: 'dot' }, { name: 'Range of a verified FTP', color: C.ink2 }]} />}
      how={<>Each mark is your FTP from that day: verified by an STC test, raised by your rides, from a ramp or 20-minute test, or any other (entered by you, from your activities, a device or Intervals.icu). The bar through a verified one is its range. Choose a mark to see the STC and recovery the same test measured.</>}
      plain={<>A higher FTP lets you ride harder for longer. Your STC is how much work you can do above it before you have to ease off, and recovery is how much of that comes back in 3 easy minutes. Rides can raise a verified FTP, never lower it.</>}
      tiles={last.map((t) => ({ name: `STC test · ${short(t.tested)}`, value: `${kj(t.value)} kJ`, note: t.back != null ? `${back(t)} back after 3 minutes easy` : 'recovery not measured', color: C.vo2 }))}
      table={{ name: `FTP ${L.from} to ${L.to}`, head: ['From', 'FTP (W)', 'How', 'FTP range (W)', 'STC (kJ)', 'Back after 3 minutes'], rows: [...ftp].reverse().map((p) => [p.d, p.w, p.words, p.stc ? `${p.stc.ftpLo} to ${p.stc.ftpHi}` : '', p.stc ? kj(p.stc.value) : '', p.stc ? back(p.stc) : '']) }}
      question={{ id: 'fitter', ask: 'Am I getting fitter?' }}
    >
      <Scope title="FTP, by where it came from" label="Your FTP at each change, marked by where it came from" height={240} x0={0} x1={n} xTicks={dayTicks(L.from, L.to)} yUnit="W" series={series}
        rules={tests.filter((t) => t.from >= L.from && t.from <= L.to).map((t) => ({ x: x(t.from), title: `STC test, ${short(t.tested)}`, color: C.white, dash: '1 4' }))}
        yMin={lows.length ? Math.min(...lows) - 8 : undefined} yMax={highs.length ? Math.max(...highs) + 8 : undefined} snap={[...new Set(shown.map((p) => p.x))]} at={at} onAt={setAt} />
    </ChartShell>
  );
}

export const ftpChart: LabChart = {
  id: 'ftp', name: 'FTP over time', about: 'Your FTP at each change, and the STC and recovery each test measured.', question: 'fitter', words: 'stc supra-threshold capacity verified ramp test recovery threshold',
  hidden: () => !lastVerified(getThresholdCtx()?.stc),
  ready: () => (lastVerified(getThresholdCtx()?.stc) ? { state: 'ok' } : { state: 'none', why: 'Needs an STC test' }),
  tile: () => {
    const { ftp } = points(), v = lastVerified(getThresholdCtx()?.stc), least = Math.min(...ftp.map((p) => p.w));
    return { mini: <Mini label="Your FTP at each change" bars={{ vals: ftp.map((p) => p.w - least * 0.9), colors: ftp.map((p) => (p.from === 'verified' || p.from === 'rides' ? C.gold : C.grey2)) }} />, figure: v ? `${v.ftp} W` : undefined, label: v ? `verified ${short(v.tested)} · STC ${kj(v.value)} kJ` : undefined };
  },
  Page: FtpPage,
};
