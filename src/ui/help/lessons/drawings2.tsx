import { fitnessSeries } from '../../../engine/load';
import { FIXED } from '../../../engine/metrics';
import { DEMAND_BEYOND, DEMAND_HIGH, DEMAND_MODERATE, DEMAND_VERY_HIGH, demandWord, fastShare, stcDemand } from '../../../engine/stc';
import type { DayLoad, WorkoutBlock, WorkoutStep } from '../../../engine/types';
import { flattenStepsWithSets, stepIntensity } from '../../../engine/workout';
import { POWER_ZONES, powerZone, tableOf, type ZoneRow } from '../../../engine/zones';
import { ZONE_NAMES } from '../../glossary';
import { AXIS, Diagram, INK, pathOf, plot, Tag, WORDS, wrap, XTicks, YTicks } from './Diagram';
import { RIDER, TESTS } from './figures';

/** The diagrams of lessons 7 and 9 to 13 (Build 1, Stage 5b), made from the same block as those in drawings.tsx. */

const zoneColor = (n: number) => `var(--z${n})`;
const pc = (v: number) => `${Math.round(v * 100)}%`;
/** A number with a true minus sign. */
const signed = (v: number) => (v < 0 ? `−${-v}` : v > 0 ? `+${v}` : '0');

// ---------- 7. Zones ----------

/** The lesson's example: the rider's true FTP, and the lower figure they trained with. */
const SET_FTP = 245;
const LADDERS = [{ ftp: RIDER.ftp as number, name: 'True FTP' }, { ftp: SET_FTP, name: 'FTP set too low' }].map((l) => ({ ...l, rows: tableOf(POWER_ZONES, l.ftp) }));
const watts = (r: ZoneRow) => (r.high == null ? `${r.low} and up` : r.low ? `${r.low}–${r.high}` : `0–${r.high}`);
export function ZoneBar() {
  /** The names fit over their own segments only on a wide drawing; otherwise they are listed under the bars. */
  const over = (W: number) => W >= 660;
  const BAR = 34, ROW = 22, MOST = RIDER.ftp * 1.75;
  return (
    <Diagram title="The seven power zones at two values of FTP" unit="W" about={`Two horizontal bars on one watt scale, each divided into the seven power zones and marked at FTP. The first is for an FTP of ${RIDER.ftp} W and the second for ${SET_FTP} W. Every boundary in the second bar is lower than in the first.`}
      says={LADDERS.map((l) => `With an FTP of ${l.ftp} watts: ${l.rows.map((r, i) => `zone ${i + 1}, ${ZONE_NAMES[i]}, ${r.high == null ? `${r.low} watts and above` : `${r.low} to ${r.high} watts`}`).join('; ')}.`).join(' ')}
      height={(_, W) => (over(W) ? 246 : 194 + ROW * 7)}
      draw={(W) => {
        const wide = over(W), x = (w: number) => 1 + (w / MOST) * (W - 2);
        const tops = wide ? [58, 190] : [26, 118];
        const edges = (ftp: number) => [0, ...POWER_ZONES.slice(0, 6).map((z) => z.high * ftp), MOST];
        const listTop = 186, c1 = W * 0.71, c2 = W - 2;
        return (
          <>
            {LADDERS[0].rows.slice(0, 6).map((r, i) => <line key={i} x1={x(edges(LADDERS[0].ftp)[i + 1])} x2={x(edges(LADDERS[1].ftp)[i + 1])} y1={tops[0] + BAR + (wide ? 22 : 3)} y2={tops[1] - (wide ? 46 : 24)} stroke={INK.faint} stroke-width="1.2" stroke-dasharray="3 3" />)}
            {LADDERS.map((l, k) => {
              const e = edges(l.ftp), top = tops[k], at = x(l.ftp), head = top - (wide ? 32 : 10);
              return (
                <g key={l.ftp}>
                  <Tag x={3} y={head} lines={[l.name]} />
                  <Tag x={at} y={head} anchor="middle" lines={[`FTP, ${l.ftp} W`]} />
                  {l.rows.map((r, i) => {
                    const a = x(e[i]), b = x(e[i + 1]), mid = (a + b) / 2;
                    return (
                      <g key={i}>
                        <rect x={a + 0.75} y={top} width={b - a - 1.5} height={BAR} fill={zoneColor(i + 1)} fill-opacity=".3" />
                        <rect x={a + 0.75} y={top + BAR - 6} width={b - a - 1.5} height={6} fill={zoneColor(i + 1)} />
                        <Tag x={i === 3 ? (a + at) / 2 : mid} y={top + 19} anchor="middle" plain lines={[String(i + 1)]} />
                        {wide && <text x={mid} y={top - 8} fill={INK.text} font-size={AXIS} text-anchor="middle">{ZONE_NAMES[i]}</text>}
                        {wide && <text x={mid} y={top + BAR + 16} fill={INK.soft} font-size={AXIS} text-anchor="middle">{watts(r)}</text>}
                      </g>
                    );
                  })}
                  <line x1={at} x2={at} y1={top} y2={top + BAR} stroke={INK.text} stroke-width="2.2" />
                </g>
              );
            })}
            {!wide && (
                <>
                  <Tag x={3} y={listTop} lines={['Zone']} size={AXIS} /><Tag x={c1} y={listTop} anchor="end" lines={[`${RIDER.ftp} W`]} size={AXIS} /><Tag x={c2} y={listTop} anchor="end" lines={[`${SET_FTP} W`]} size={AXIS} />
                  {ZONE_NAMES.map((name, i) => {
                    const y = listTop + ROW * (i + 1);
                    return (
                      <g key={name}>
                        <rect x={1} y={y - 10} width={11} height={11} rx={3} fill={zoneColor(i + 1)} />
                        <Tag x={19} y={y} lines={[`${i + 1} ${name}`]} bold={false} />
                        <Tag x={c1} y={y} anchor="end" lines={[watts(LADDERS[0].rows[i])]} bold={false} /><Tag x={c2} y={y} anchor="end" lines={[watts(LADDERS[1].rows[i])]} bold={false} />
                      </g>
                    );
                  })}
                </>
              )}
          </>
        );
      }}>
      Illustration: a rider whose true FTP is {RIDER.ftp} watts, and the zones the same rider would be given by an FTP of {SET_FTP} watts. Both bars use the same scale in watts, and the upright line in each marks FTP. With the lower figure, every zone begins and ends at a lower power.
    </Diagram>
  );
}

// ---------- 9. Effective Intensity ----------

const { labels: LINES, endurance: ENDURANCE } = FIXED.effective.intensity;
const HARDNESS = ['easy', 'moderate', 'hard', 'very hard'], HARD_C = [2, 3, 4, 5].map(zoneColor);
const RIDES: Array<{ v: number; lines: [string, string] }> = [
  { v: 0.83, lines: ['Threshold', 'efforts'] },
  { v: 0.75, lines: ['Steady tempo', 'ride'] },
  { v: ENDURANCE, lines: ['Long endurance ride', 'outdoors'] },
];
export function IntensityScale() {
  const BAR = 30, FROM = 0.4, TO = 1.1, edges = [FROM, ...LINES, TO];
  const row = (n: boolean) => (n ? 42 : 28), topOf = (n: boolean) => (n ? 46 : 24);
  return (
    <Diagram title="The scale of Effective Intensity" about={`A horizontal scale from ${FROM.toFixed(2)} to ${TO.toFixed(2)}, divided at ${LINES.map((l) => l.toFixed(2)).join(', ')} into easy, moderate, hard and very hard. Three example rides are marked on it, and 1.00 is marked as an hour at your FTP.`}
      says={`Effective Intensity below ${LINES[0].toFixed(2)} is easy, from ${LINES[0].toFixed(2)} moderate, from ${LINES[1].toFixed(2)} hard, and from ${LINES[2].toFixed(2)} very hard. An hour at your FTP is 1.00. Examples: ${[...RIDES].reverse().map((r) => `${r.lines.join(' ').toLowerCase()}, ${r.v.toFixed(2)}`).join('; ')}.`}
      height={(n) => topOf(n) + BAR + 52 + 3 * row(n) + (n ? 14 : 0)}
      draw={(W, _, n) => {
        const TOP = topOf(n), p = plot({ left: 14, right: W - 14, top: TOP, bottom: TOP + BAR, x: [FROM, TO], y: [0, 1] }), under = TOP + BAR;
        return (
          <>
            {HARDNESS.map((name, i) => {
              const a = p.x(edges[i]), b = p.x(edges[i + 1]), mid = (a + b) / 2, up = n && i === 2;
              return (
                <g key={name}>
                  <rect x={a + 0.75} y={TOP} width={b - a - 1.5} height={BAR} fill={HARD_C[i]} fill-opacity=".3" />
                  <rect x={a + 0.75} y={TOP} width={b - a - 1.5} height={5} fill={HARD_C[i]} />
                  {/* On an iPhone "hard" stands a row higher, clear of the names beside it. */}
                  {up && <line x1={mid} x2={mid} y1={TOP - 24} y2={TOP - 2} stroke={INK.faint} stroke-width="1.2" />}
                  <Tag x={mid} y={TOP - (up ? 29 : 9)} anchor="middle" lines={[name]} size={n ? AXIS : WORDS} />
                </g>
              );
            })}
            {[FROM, ...LINES, 1].map((v) => <text key={v} x={p.x(v)} y={under + 17} fill={INK.faint} font-size={AXIS} text-anchor="middle">{v.toFixed(2)}</text>)}
            <line x1={p.x(1)} x2={p.x(1)} y1={TOP} y2={under} stroke={INK.text} stroke-width="2.2" />
            <line x1={p.x(1)} x2={p.x(1)} y1={under + 22} y2={under + 32} stroke={INK.text} stroke-width="1.4" />
            <Tag x={p.x(1)} y={under + 46} anchor="middle" lines={n ? ['An hour at', 'your FTP'] : ['An hour at your FTP']} />
            {RIDES.map((r, i) => {
              const x = p.x(r.v), y = under + 46 + (i + 1) * row(n);
              return (
                <g key={r.v}>
                  <line x1={x} x2={x} y1={TOP + 17} y2={y - 4} stroke={INK.soft} stroke-width="1.2" />
                  <circle cx={x} cy={TOP + 17} r="5" fill={INK.text} stroke={INK.card} stroke-width="2" />
                  <Tag x={x + 6} y={y} lines={n ? [r.lines[0], `${r.lines[1]}, ${r.v.toFixed(2)}`] : [`${r.lines.join(' ')}, ${r.v.toFixed(2)}`]} />
                </g>
              );
            })}
          </>
        );
      }}>
      Illustration: the labels Antogo gives the rides in its Library, with three made-up rides placed on the same scale. Each dot shows the figure for the whole ride, including its easy parts.
    </Diagram>
  );
}

// ---------- 10. Effective Load, fitness, fatigue and form ----------

/** Twelve weeks from a Monday: three that build and one that is easier, three times, each block a little above the last. */
const FIRST_DAY = '2026-01-05', WEEKS = 12;
const WEEK = [0, 58, 34, 62, 0, 84, 56], EASIER = [0, 36, 0, 44, 0, 48, 32];
const isEasier = (week: number) => week % 4 === 3;
const dayOf = (i: number) => new Date(Date.parse(`${FIRST_DAY}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
const DAILY: DayLoad[] = Array.from({ length: WEEKS * 7 }, (_, i) => {
  const week = Math.floor(i / 7), block = Math.floor(week / 4);
  return { date: dayOf(i), tss: Math.round(isEasier(week) ? EASIER[i % 7] * (1 + 0.1 * block) : WEEK[i % 7] * (1 + 0.13 * (week % 4) + 0.12 * block)) };
});
const SERIES = fitnessSeries(DAILY, DAILY[0].date, DAILY[DAILY.length - 1].date, { ctl: 34, atl: 34 });
const { much: MUCH, building: BUILDING, fresh: FRESH, top: FORM_TOP } = FIXED.effective.form;
export function FitnessAndForm() {
  const LOW = Math.min(MUCH - 9, ...SERIES.map((s) => s.tsb - 2)), HIGH = Math.max(...DAILY.map((d) => d.tss)) + 6;
  const bands = [
    { name: 'Fresh', from: FRESH, to: FORM_TOP, color: zoneColor(3) }, { name: 'Balanced', from: BUILDING, to: FRESH, color: zoneColor(1) },
    { name: 'Building', from: MUCH, to: BUILDING, color: zoneColor(4) }, { name: 'Too much', from: LOW, to: MUCH, color: zoneColor(6) },
  ];
  const last = SERIES[SERIES.length - 1], first = SERIES[0], ends = [4, 8, 12].map((w) => SERIES[w * 7 - 1].tsb), before = [3, 7, 11].map((w) => SERIES[w * 7 - 1].tsb);
  return (
    <Diagram title="Fitness, fatigue and form over twelve weeks" about="Two charts, one above the other. Above, bars for each day’s load with a line for fitness, which rises slowly, and a line for fatigue, which rises above it in the building weeks and falls in the easier ones. Below, form over the same weeks across four named bands. It falls in the building weeks and rises in each easier week."
      says={`Twelve weeks of training, three building weeks and one easier week at a time. Fitness goes from ${first.ctl} to ${last.ctl}. At the end of each run of building weeks form is ${before.map(signed).join(', ')}, and at the end of each easier week it is ${ends.map(signed).join(', ')}.`}
      keys={[{ name: 'Fitness', color: INK.main }, { name: 'Fatigue', color: INK.second }, { name: 'Load of each day', color: INK.trace, faded: true }]}
      height={(n) => (n ? 440 : 460)}
      draw={(W, H, n) => {
        const left = 32, right = W - 62, x: [number, number] = [0, WEEKS], split = n ? 206 : 222;
        const a = plot({ left, right, top: 38, bottom: split, x, y: [0, HIGH] }), b = plot({ left, right, top: split + 40, bottom: H - 44, x, y: [LOW, FORM_TOP] });
        const line = (key: 'ctl' | 'atl' | 'tsb') => SERIES.map((s, i): [number, number] => [(i + 0.5) / 7, s[key]]);
        const w = (right - left) / DAILY.length;
        return (
          <>
            {bands.map((z) => <rect key={z.name} x={left} y={b.y(z.to)} width={right - left} height={b.y(z.from) - b.y(z.to)} fill={z.color} fill-opacity=".2" />)}
            {[3, 7, 11].map((k) => (
              <g key={k}>
                {[a, b].map((p, i) => <rect key={i} x={p.x(k)} y={p.y1} width={p.x(k + 1) - p.x(k)} height={p.y0 - p.y1} fill={INK.text} fill-opacity=".09" />)}
                <Tag x={a.x(k + 0.5)} y={n ? 14 : 28} anchor="middle" lines={n ? ['easier', 'week'] : ['easier week']} bold={false} size={AXIS} />
              </g>
            ))}
            <YTicks p={a} at={[0, 50, 100]} />
            {DAILY.map((d, i) => d.tss > 0 && <rect key={d.date} x={left + i * w + w * 0.15} y={a.y(d.tss)} width={w * 0.7} height={a.y0 - a.y(d.tss)} fill={INK.trace} fill-opacity=".38" />)}
            <path d={pathOf(a, line('atl'))} fill="none" stroke={INK.second} stroke-width="1.6" stroke-linejoin="round" />
            <path d={pathOf(a, line('ctl'))} fill="none" stroke={INK.main} stroke-width="3" stroke-linejoin="round" />
            <Tag x={left} y={b.y1 - 12} lines={['Form: fitness minus fatigue']} />
            {[FORM_TOP, FRESH, BUILDING, MUCH].map((v) => <text key={v} x={left - 6} y={b.y(v) + 4} fill={INK.faint} font-size={AXIS} text-anchor="end">{signed(v)}</text>)}
            {bands.map((z) => <Tag key={z.name} x={right + 6} y={(b.y(z.from) + b.y(z.to)) / 2 + 4} lines={[z.name]} bold={false} size={AXIS} />)}
            <path d={pathOf(b, line('tsb'))} fill="none" stroke={INK.text} stroke-width="2.2" stroke-linejoin="round" />
            <XTicks p={{ ...b, x: (v) => b.x(v - 0.5) }} at={n ? [1, 4, 8, 12] : Array.from({ length: WEEKS }, (_, i) => i + 1)} name="Week" />
          </>
        );
      }}>
      A made-up example. The rider builds for three weeks and then rides less for one, three times. Fatigue rises above fitness in the building weeks, which takes form down, and falls quickly in each easier week, which brings form back up. Fitness rises slowly over the twelve weeks.
    </Diagram>
  );
}

// ---------- 12. Reading an activity ----------

const PARTS: Array<{ name: string; what: string }> = [
  { name: 'Totals', what: 'Time, distance, load, Effective Power, heart rate' },
  { name: 'Verdict against the plan', what: 'How the ride compares with the session you planned' },
  { name: 'The recording', what: 'Charts of power, heart rate, cadence and speed' },
  { name: 'Numbers, in groups', what: 'Every figure for the ride, with related figures together' },
  { name: 'Time in zones', what: 'How long you rode in each power and heart-rate zone' },
  { name: 'Correct this activity', what: 'Changes for a recording that is wrong' },
];
export function ActivityPage() {
  const TEXT = 48, GAP = 8, PAD = 12;
  const rows = (W: number) => PARTS.map((r) => { const what = wrap(r.what, W - TEXT - PAD, WORDS); return { ...r, what, h: 2 * PAD + (what.length + 1) * (WORDS + 3) - 2 }; });
  return (
    <Diagram title="The parts of an activity’s page, from top to bottom" about={`Six numbered boxes, one under another, in the order of the page: ${PARTS.map((r) => r.name).join('; ')}.`}
      says={PARTS.map((r, i) => `${i + 1}. ${r.name}: ${r.what}.`).join(' ')}
      height={(_, W) => rows(W).reduce((a, r) => a + r.h + GAP, 2 - GAP)}
      draw={(W) => {
        let y = 1;
        return rows(W).map((r, i) => {
          const top = y; y += r.h + GAP;
          return (
            <g key={r.name}>
              <rect x={1} y={top} width={W - 2} height={r.h} rx={10} fill={INK.main} fill-opacity=".07" stroke={INK.line} stroke-width="1.4" />
              <circle cx={25} cy={top + r.h / 2} r={12} fill="none" stroke={INK.main} stroke-width="1.6" />
              <Tag x={25} y={top + r.h / 2 + 4.5} anchor="middle" plain lines={[String(i + 1)]} />
              <Tag x={TEXT} y={top + PAD + WORDS - 2} plain lines={[r.name, ...r.what]} />
            </g>
          );
        });
      }}>
      Illustration: an outline of the page in reading order. A ride that was not in your plan has no verdict, and a part appears only when the recording holds what it needs.
    </Diagram>
  );
}

// ---------- 13. STC demand ----------

/** The lesson's own session: four efforts of 4 minutes at 110% of FTP, with 3 minutes of easy riding between them. */
const EFFORT: WorkoutStep = { kind: 'step', seconds: 240, intensity: 1.1 }, REST: WorkoutStep = { kind: 'step', seconds: 180, intensity: 0.5 };
const SESSION: WorkoutBlock[] = [{ kind: 'step', seconds: 720, intensity: 0.6 }, { kind: 'repeat', times: 3, steps: [EFFORT, REST] }, EFFORT, { kind: 'step', seconds: 300, intensity: 0.5 }];
const DEMAND = stcDemand(SESSION, RIDER.ftp, { joules: RIDER.stc, fast: fastShare(RIDER.back, TESTS.easy, RIDER.ftp) })!;
const TIMED = (() => { let at = 0; return flattenStepsWithSets(SESSION).map(({ step }) => { const from = at / 60; at += step.seconds; return { from, to: at / 60, share: stepIntensity(step), watts: Math.round(stepIntensity(step) * RIDER.ftp) }; }); })();
const HARD = TIMED.filter((s) => s.share > 1), LENGTH = TIMED[TIMED.length - 1].to;
/** The lines between the words; each word is read from the app for the share just under its line. */
const DEMAND_LINES = [DEMAND_MODERATE, DEMAND_HIGH, DEMAND_VERY_HIGH, DEMAND_BEYOND].map((v, i, all) => ({ v, word: demandWord((v + (all[i - 1] ?? 0)) / 2) }));
const ORDINAL = ['first', 'second', 'third', 'fourth'];
export function DemandOfARide() {
  return (
    <Diagram title="The STC demand of an interval session" about={`Two charts, one above the other. Above, the middle of each step’s power range as blocks: a warm-up, four efforts above the FTP line with easy riding between them, and a cool-down. Below, one bar for each effort shows the share of STC in use at its end: ${DEMAND.efforts.map(pc).join(', ')}. Lines at 25, 50, 75 and 100% divide the words Low, Moderate, High and Very high.`}
      says={`Four efforts of 4 minutes ridden at ${HARD[0].watts} watts, the middle of their range, with 3 minutes easy between them, for a rider with an FTP of ${RIDER.ftp} watts. Share of STC in use at the end of each effort: ${DEMAND.efforts.map(pc).join(', ')}. STC demand: ${DEMAND.word}.`}
      height={(n) => (n ? 430 : 450)}
      draw={(W, H, n) => {
        const left = 42, right = W - 8, x: [number, number] = [0, LENGTH], split = n ? 172 : 184;
        const a = plot({ left, right, top: 26, bottom: split, x, y: [0, 340] }), b = plot({ left, right, top: split + 44, bottom: H - 44, x, y: [0, 1.3] });
        const beyond = demandWord(DEMAND_BEYOND + 0.1);
        return (
          <>
            <Tag x={3} y={12} lines={[n ? 'Middle of each range (W)' : 'Middle of each power range, in watts']} />
            <YTicks p={a} at={[0, 100, 200, 300]} />
            {TIMED.map((s, i) => { const z = zoneColor(powerZone(s.share)); return <rect key={i} x={a.x(s.from) + 0.5} y={a.y(s.watts)} width={a.x(s.to) - a.x(s.from) - 1} height={a.y0 - a.y(s.watts)} fill={z} fill-opacity=".75" />; })}
            <line x1={left} x2={right} y1={a.y(RIDER.ftp)} y2={a.y(RIDER.ftp)} stroke={INK.text} stroke-width="1.6" stroke-dasharray="5 4" />
            <Tag x={left + 4} y={a.y(RIDER.ftp) - 7} lines={[n ? 'FTP' : `FTP, ${RIDER.ftp} W`]} size={AXIS} />
            <Tag x={3} y={b.y1 - 14} lines={[n ? 'Share of STC in use after each effort' : 'Share of STC in use at the end of each effort']} />
            {DEMAND_LINES.map((l) => (
              <g key={l.word}>
                <line x1={left} x2={right} y1={b.y(l.v)} y2={b.y(l.v)} stroke={l.v === DEMAND_BEYOND ? INK.soft : INK.faint} stroke-width={l.v === DEMAND_BEYOND ? 1.6 : 1} stroke-dasharray={l.v === DEMAND_BEYOND ? undefined : '3 4'} />
                <text x={left - 6} y={b.y(l.v) + 4} fill={INK.faint} font-size={AXIS} text-anchor="end">{pc(l.v)}</text>
                <Tag x={left + 2} y={b.y(l.v - 0.125) + 4} lines={[l.word]} bold={false} size={AXIS} />
              </g>
            ))}
            <Tag x={left + 2} y={b.y(DEMAND_BEYOND + 0.125) + 4} lines={[n ? beyond.split(' ')[0] : beyond]} bold={false} size={AXIS} />
            <line x1={left} x2={right} y1={b.y0} y2={b.y0} stroke={INK.line} />
            {HARD.map((s, i) => {
              const v = DEMAND.efforts[i], l = b.x(s.from), r = b.x(s.to);
              return <g key={i}><rect x={l} y={b.y(v)} width={r - l} height={b.y0 - b.y(v)} rx={3} fill={INK.second} /><Tag x={(l + r) / 2} y={b.y(v) - 6} anchor="middle" lines={[pc(v)]} size={AXIS} /></g>;
            })}
            <XTicks p={b} at={[0, 10, 20, 30, 40]} name="Minutes" />
          </>
        );
      }}>
      Illustration: a rider with an FTP of {RIDER.ftp} watts and an STC of {(RIDER.stc / 1000).toFixed(1)} kilojoules who gets {Math.round(RIDER.back * 100)}% of it back in 3 minutes of easy riding, and four efforts of 4 minutes at 110% of FTP. The 3 minutes of easy riding after each effort give back only part of what it used, so each bar is higher than the one before. For this rider the session is marked “{DEMAND.word}”{DEMAND.over ? `, because the ${ORDINAL[DEMAND.over - 1]} effort would need more than all of the STC` : ''}.
    </Diagram>
  );
}
