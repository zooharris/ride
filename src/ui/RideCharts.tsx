import type { StreamSet } from '../data/db';
import { clock } from '../engine/workout';
import { HR_ZONES, POWER_ZONES, zoneAt, type Zone } from '../engine/zones';
import { powerHistogram } from '../engine/progress';
import { BarChart } from './BarChart';
import { ZONE_VAR } from './Profile';
import { ZONE_NAMES } from './glossary';
import { lapSeconds, lapShare, withAverages, type LapStreams } from '../engine/laps';

/** Time in each zone as a row of labelled bars: zone, bar, share and time. */
/** `names` and `colours` (Step 5, 11 Nov 2026): a ladder of its own, such as the five breathing zones. */
export function ZoneBars({ title, seconds, names, colours }: { title: string; seconds: number[]; names?: readonly string[]; colours?: string[] }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const max = Math.max(1, ...seconds);
  return (
    <div class="zonebars">
      <div class="small" style="margin-bottom:6px"><b>{title}</b></div>
      {seconds.map((s, i) => (
        <div class="zb-row" key={i} title={`Zone ${i + 1}, ${(names ?? ZONE_NAMES)[Math.min(i, (names ?? ZONE_NAMES).length - 1)]}: ${clock(s)}, ${Math.round((s / total) * 100)}% of the time`}>
          <span class="zb-z">Z{i + 1}</span>
          <span class="zb-track"><span class="zb-fill" style={`width:${(s / max) * 100}%;background:${colours?.[i] ?? ZONE_VAR[Math.min(i, 6)]}`} /></span>
          <span class="zb-pct num">{Math.round((s / total) * 100)}%</span>
          <span class="zb-t faint">{s >= 60 ? clock(s) : s > 0 ? `${s}s` : '–'}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * An activity's laps. Each bar is the
 * lap's average power against your FTP (the tick on every track), coloured by
 * the power zone it falls in, so a lap's effort reads without the numbers.
 * Without power, the bar is heart rate against threshold heart rate. With no FTP or threshold heart rate to measure
 * against, there is no bar and no share; a lap with no reading shows a dash, never 0% (24 Dec 2026).
 */
export function LapsTable({ intervals, ftp, lthr, hrZones = HR_ZONES, powerZones = POWER_ZONES, heartRateOnly = false, distance, time, imperial = false, names, watts, heartrate, pauses }: { /** The recording, for the averages a lap came without. */ watts?: LapStreams['watts']; heartrate?: LapStreams['heartrate']; pauses?: LapStreams['pauses']; intervals: NonNullable<StreamSet['intervals']>; ftp: number; lthr: number; hrZones?: Zone[]; powerZones?: Zone[]; heartRateOnly?: boolean; distance?: number[]; time?: number[]; imperial?: boolean; names?: string[] }) {
  // Runs: each lap's pace from the distance stream. A lap's start and end are seconds into the
  // recording, found in the time stream (or sample indices when there is no time stream).
  const at = (sec: number) => { if (!time?.length) return Math.max(0, Math.min(sec, (distance?.length ?? 1) - 1)); let i = 0; while (i < time.length - 1 && time[i] < sec) i++; return i; };
  const lapPace = (r: { start: number; end: number }) => {
    if (!distance?.length) return undefined;
    const d = (distance[at(r.end)] ?? 0) - (distance[at(r.start)] ?? 0);
    if (d < 20) return undefined;
    const t = Math.round(lapSeconds(r, pauses) / (d / (imperial ? 1609.344 : 1000)));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  const rows = withAverages(intervals.filter((iv) => iv.end > iv.start), { time: time ?? [], watts, heartrate, pauses });
  if (!rows.length) return null;
  const byW = !heartRateOnly && rows.some((r) => r.avgWatts) && ftp > 0;
  const showPower = !heartRateOnly && rows.some((r) => r.avgWatts);
  const ref = byW ? ftp : rows.some((r) => r.avgHr) ? lthr : 0;
  const bars = ref > 0;
  // Names a data service gave the laps itself, not the workout's.
  const named = !names && rows.some((r) => /^(work|recovery)$/i.test(r.label || r.type || ''));
  const scaleTop = Math.max(1, ref * 1.25, ...rows.map((r) => (byW ? r.avgWatts ?? 0 : r.avgHr ?? 0)));
  const refPct = (ref / scaleTop) * 100;
  return (
    <>
      <table class="steps laps">
        <tr><td class="faint small"><span class="wide-only">#</span></td><td class="faint small">Lap</td><td class="r faint small">Time</td>{distance?.length ? <td class="r faint small">Pace (per {imperial ? 'mile' : 'km'})</td> : null}{showPower && <td class="r faint small"><span class="wide-only">Avg power</span><span class="narrow-only">Power</span></td>}<td class="r faint small"><span class="wide-only">Avg HR</span><span class="narrow-only">HR</span></td>{bars && <td class="faint small lap-barcol"><span class="wide-only">{byW ? `Power against FTP ${ftp} W` : `Heart rate against threshold ${lthr} bpm`}</span><span class="narrow-only r">{byW ? '% of FTP' : '% of threshold'}</span></td>}</tr>
        {rows.map((r, i) => {
          const v = byW ? r.avgWatts : r.avgHr;
          const share = lapShare(v, ref);
          const zone = share == null ? undefined : byW ? zoneAt(v!, ftp, powerZones) : zoneAt(v!, ref, hrZones);
          const pctOfRef = share == null ? undefined : Math.round(share * 100);
          return (
            <tr key={i}>
              <td class="faint"><span class="wide-only">{i + 1}</span>{zone != null && <span class="z lap-z" style={`background:${ZONE_VAR[zone - 1]}`} />}</td>
              <td>{names ? names[i] : r.label || (r.type ? r.type.charAt(0) + r.type.slice(1).toLowerCase() : `Lap ${i + 1}`)}</td>
              <td class="r num">{clock(Math.round(lapSeconds(r, pauses)))}</td>
              {distance?.length ? <td class="r num">{lapPace(r) ?? '–'}</td> : null}
              {showPower && <td class="r num">{r.avgWatts != null ? `${Math.round(r.avgWatts)} W` : '–'}</td>}
              <td class="r num">{r.avgHr ? `${Math.round(r.avgHr)} bpm` : '–'}</td>
              {bars && (zone == null ? <td class="lap-barcol"><div class="lap-cell"><span class="lap-bar" /><span class="lap-pct faint small">–</span></div></td> : <td class="lap-barcol" title={`${pctOfRef}% of ${byW ? 'FTP' : 'threshold heart rate'} · zone ${zone}`}>
                <div class="lap-cell">
                  <span class="lap-bar"><span class="zb-track"><span class="zb-fill" style={`width:${Math.min(100, (v! / scaleTop) * 100)}%;background:${ZONE_VAR[zone - 1]}`} /></span><span class="lap-ref" style={`left:${refPct}%`} /></span>
                  <span class="lap-pct faint small">{pctOfRef}%</span>
                </div>
              </td>)}
            </tr>
          );
        })}
      </table>
      {(bars || named) && <p class="faint small" style="margin-top:8px">{bars && <><span class="wide-only">Each bar is the lap's average {byW ? 'power' : 'heart rate'}, colored by its zone; the upright tick marks {byW ? 'your FTP' : 'your threshold heart rate'}, and the figure is the lap as a share of it.</span><span class="narrow-only">The square is the lap's zone, in the colors of Time in zone above; the figure is its average {byW ? `power as a share of your FTP (${ftp} W)` : `heart rate as a share of your threshold heart rate (${lthr} bpm)`}.</span></>}{named ? ' Labels such as "Work" and "Recovery" are Intervals.icu\'s guess from the recording.' : ''}</p>}
    </>
  );
}

/** How the ride's time was spread over power, in 25 W bands coloured by zone, with FTP marked. */
export function PowerDistribution({ streams, ftp, powerZones = POWER_ZONES }: { streams: StreamSet; ftp: number; powerZones?: Zone[] }) {
  if (!streams.watts?.length) return null;
  const bins = powerHistogram(streams.time, streams.watts, 25);
  // Trim the long thin tail of sprint bands that hold almost no time.
  const total = bins.reduce((a, b) => a + b.seconds, 0) || 1;
  let lastUseful = bins.length - 1;
  while (lastUseful > 0 && bins[lastUseful].seconds / total < 0.002) lastUseful--;
  const shown = bins.slice(0, lastUseful + 1);
  if (shown.length < 2) return null;
  return (
    <BarChart
      categories={shown.map((b) => `${b.from}`)}
      series={[{ name: 'time', color: 'var(--info)', values: shown.map((b) => Math.round((b.seconds / 60) * 10) / 10) }]}
      barColor={(i) => (!ftp ? 'var(--info)' : ZONE_VAR[zoneAt(shown[i].from + 12.5, ftp, powerZones) - 1])}
      xTick={(c, i) => (i % Math.ceil(shown.length / 8) === 0 ? `${c} W` : null)}
      yTitle="minutes"
      height={150}
      markers={ftp ? [{ at: ftp / 25, label: `FTP ${ftp}`, color: 'var(--ink-2)' }] : []}
      readout={(i) => `${shown[i].from}–${shown[i].from + 25} W · ${clock(shown[i].seconds)} · ${Math.round((shown[i].seconds / total) * 100)}% of your pedaling`}
    />
  );
}
