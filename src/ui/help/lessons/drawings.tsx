import { holdWords } from '../../../engine/stc';
import { AXIS, Diagram, INK, Levels, NARROW, pathOf, plot, Tag, WORDS, wrap, XTicks, YTicks } from './Diagram';
import { DELAY_RIDE, DELAYED, figuresOf, holdOf, MISSES, MISSES_FROM, recoveryAt, recoveryAtPower, REST_POWERS, RIDER, SPRINTS, STC_RIDE, STC_RIDE_EFFORTS, SURGING, TESTS } from './figures';

/** The lessons' diagrams (Build 1, Stage 5a), each made from the block in Diagram.tsx and the figures in figures.ts. */

const minutes = (s: number) => s / 60;
/** A trace of one-second watts, thinned to what a screen can show, as minutes and watts. */
const trace = (w: number[], every = 3): Array<[number, number]> => w.filter((_, i) => i % every === 0 || i === w.length - 1).map((v, i) => [minutes(Math.min(i * every, w.length - 1)), v]);
const kj = (j: number) => `${(j / 1000).toFixed(1)} kJ`;
const pc = (v: number) => `${Math.round(v * 100)}%`;
/** A trace as steps, for power that is held and then changed at once. */
const steps = (w: number[]): Array<[number, number]> => w.flatMap((v, i): Array<[number, number]> => (i === 0 ? [[0, v]] : v !== w[i - 1] ? [[minutes(i), w[i - 1]], [minutes(i), v]] : i === w.length - 1 ? [[minutes(i + 1), v]] : []));

// ---------- 1. What Antogo measures ----------

const FOUR: Array<{ name: string; what: string; sees: string }> = [
  { name: 'Verified FTP', what: 'The highest power you can hold in a steady state', sees: 'Your training zones and the power ranges of your workouts' },
  { name: 'STC', what: 'The work you can do above FTP before you have to ease off', sees: 'How long you can hold a hard effort, and which workouts ask too much' },
  { name: 'Recovery', what: 'How much of your STC returns in 3 minutes of easy riding', sees: 'Whether the rests in a workout are long enough for you to repeat its efforts' },
  { name: 'Effective Power', what: 'How demanding a ride was as a whole, as one figure in watts', sees: 'The intensity and load of each ride, and from them your fitness and fatigue' },
];
export function FourMeasures() {
  const size = (n: boolean) => (n ? 12.5 : 14);
  const at = (W: number) => { const n = W < NARROW, gap = n ? 26 : 60, left = Math.round((W - gap) * 0.47); return { gap, left, right: W - gap - left, pad: n ? 10 : 14 }; };
  const rows = (W: number) => { const n = W < NARROW, a = at(W), fs = size(n); return FOUR.map((r) => { const what = wrap(r.what, a.left - 2 * a.pad, fs), sees = wrap(r.sees, a.right - 2 * a.pad, fs); return { ...r, what, sees, h: Math.max(what.length + 1.2, sees.length) * (fs + 4) + 2 * a.pad }; }); };
  const HEAD = 24, GROUP = 26, GAP = 10;
  return (
    <Diagram title="Four measurements and what each makes possible" about="Overview: the four things Antogo knows about a rider in one column, each joined by an arrow to what the rider sees in the app. The first three come from two test rides, the fourth from every ride with a power meter."
      says={FOUR.map((r) => `${r.name}: ${r.what}. In the app: ${r.sees}.`).join(' ')}
      height={(_, W) => HEAD + 2 * GROUP + rows(W).reduce((a, r) => a + r.h + GAP, 0)}
      draw={(W, _, n) => {
        const a = at(W), fs = size(n), x2 = a.left + a.gap;
        let y = HEAD;
        return (
          <>
            <Tag x={2} y={14} lines={['What Antogo knows']} size={fs} /><Tag x={x2} y={14} lines={['What you see in the app']} size={W < 280 ? 10 : fs} />
            {rows(W).map((r, i) => {
              const group = i === 0 ? 'Measured in two test rides' : i === 3 ? 'Worked out from every ride with power' : '';
              if (group) y += GROUP;
              const top = y, mid = top + r.h / 2, color = i < 3 ? INK.main : INK.second;
              y += r.h + GAP;
              return (
                <g key={r.name}>
                  {group && <text x={0} y={top - 9} fill={INK.faint} font-size={AXIS}>{group}</text>}
                  <rect x={1} y={top} width={a.left - 2} height={r.h} rx={10} fill={color} fill-opacity=".1" stroke={color} stroke-width="1.4" />
                  <Tag x={a.pad} y={top + a.pad + fs - 1} plain lines={[r.name, ...r.what]} size={fs} />
                  <path d={`M${a.left + 4} ${mid} H${x2 - 7} m-5 -5 l5 5 l-5 5`} fill="none" stroke={INK.soft} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                  <rect x={x2} y={top} width={a.right - 1} height={r.h} rx={10} fill="none" stroke={INK.line} stroke-width="1.4" />
                  <Tag x={x2 + a.pad} y={mid - ((r.sees.length - 1) * (fs + 3)) / 2 + fs * 0.35} lines={r.sees} bold={false} size={fs} />
                </g>
              );
            })}
          </>
        );
      }}>
      The first three measurements come from two test rides on separate days. The fourth is worked out from every ride recorded with a power meter.
    </Diagram>
  );
}

// ---------- 2. FTP ----------

export function HowLong() {
  const marks = [270, 280, 300, 330];
  return (
    <Diagram title="How long each power can be held" unit="minutes" about="Curve of the time a rider can hold each power above FTP, falling steeply as power rises. FTP is marked by a vertical line at 258 W, and the area below it is labeled as the steady state."
      says={`Time each power can be held by a rider with an FTP of ${RIDER.ftp} watts. ${marks.map((w) => `${w} watts: ${holdWords(holdOf(w))}`).join('. ')}. Below FTP the rider is in a steady state.`}
      height={(n) => (n ? 300 : 330)}
      draw={(W, H, n) => {
        const p = plot({ left: 30, right: W - 12, top: 14, bottom: H - 44, x: [200, 400], y: [0, 30] });
        const curve: Array<[number, number]> = [];
        for (let m = 30; m >= holdOf(400) / 60; m -= 0.1) curve.push([RIDER.ftp + RIDER.stc / (m * 60), m]);
        curve.push([400, holdOf(400) / 60]);
        return (
          <>
            <rect x={p.x0} y={p.y1} width={p.x(RIDER.ftp) - p.x0} height={p.y0 - p.y1} fill={INK.main} fill-opacity=".12" />
            <YTicks p={p} at={[0, 10, 20, 30]} /><XTicks p={p} at={n ? [200, 250, 300, 350, 400] : [200, 225, 250, 275, 300, 325, 350, 375, 400]} name="Power (W)" />
            <Tag x={(p.x0 + p.x(RIDER.ftp)) / 2} y={p.y(16)} anchor="middle" plain lines={n ? ['Below FTP:', 'a steady', 'state'] : ['Below FTP:', 'a steady state']} />
            <line x1={p.x(RIDER.ftp)} x2={p.x(RIDER.ftp)} y1={p.y1} y2={p.y0} stroke={INK.text} stroke-width="1.6" stroke-dasharray="5 4" />
            <path d={pathOf(p, curve)} fill="none" stroke={INK.second} stroke-width="2.6" stroke-linejoin="round" />
            {marks.map((w) => { const m = holdOf(w) / 60; return <g key={w}><circle cx={p.x(w)} cy={p.y(m)} r="4.5" fill={INK.second} stroke={INK.card} stroke-width="2" /><Tag x={p.x(w) + 9} y={p.y(m) - 5} lines={[`${w} W: ${holdWords(holdOf(w))}`]} /></g>; })}
            <Tag x={p.x(RIDER.ftp) - 7} y={p.y1 + 16} anchor="end" plain lines={[`FTP, ${RIDER.ftp} W`]} />
          </>
        );
      }}>
      Illustration: a rider with an FTP of 258 W and 14.3 kilojoules of work available above it. Times are in minutes and seconds.
    </Diagram>
  );
}

const NEAR = [{ w: 248, name: '248 W', note: '10 W below FTP' }, { w: 268, name: '268 W', note: '10 W above' }, { w: 288, name: '288 W', note: '30 W above' }];
export function JustBelowJustAbove() {
  return (
    <Diagram title="Work still available above FTP" unit="% of the whole" about="Three lines over 30 minutes for the same rider. At 10 W below FTP the capacity stays at 100%. At 10 W above FTP it falls steadily and is all used after 23:50. At 30 W above it is all used after 7:55."
      says={`Work still available above FTP over 30 minutes. At 248 watts, 10 below FTP, it stays at 100 percent. At 268 watts it falls to nothing after ${holdWords(holdOf(268))}. At 288 watts it falls to nothing after ${holdWords(holdOf(288))}.`}
      height={(n) => (n ? 270 : 300)}
      draw={(W, H, n) => {
        const p = plot({ left: 44, right: W - 14, top: 34, bottom: H - 44, x: [0, 30], y: [0, 100] });
        return (
          <>
            <YTicks p={p} at={[0, 50, 100]} say={(v) => `${v}%`} /><XTicks p={p} at={[0, 5, 10, 15, 20, 25, 30]} name="Minutes at the same power" />
            <path d={pathOf(p, [[0, 100], [30, 100]])} fill="none" stroke={INK.main} stroke-width="2.8" />
            {NEAR.slice(1).map((l, i) => { const end = holdOf(l.w) / 60; return <g key={l.w}><path d={pathOf(p, [[0, 100], [end, 0]])} fill="none" stroke={INK.second} stroke-width="2.6" stroke-dasharray={i ? '7 4' : undefined} /><circle cx={p.x(end)} cy={p.y(0)} r="4.5" fill={INK.second} stroke={INK.card} stroke-width="2" /></g>; })}
            <Tag x={p.x1} y={p.y(100) - 11} anchor="end" lines={[`${NEAR[0].name}, ${NEAR[0].note}`]} />
            <Tag x={p.x(13.2)} y={p.y(56)} lines={[`${NEAR[1].name}, ${NEAR[1].note}`, `all used after ${holdWords(holdOf(268))}`]} />
            <Tag x={p.x(7.1)} y={p.y(n ? 32 : 24)} lines={n ? ['288 W,', '30 W above:', holdWords(holdOf(288))] : [`${NEAR[2].name}, ${NEAR[2].note}`, `all used after ${holdWords(holdOf(288))}`]} />
          </>
        );
      }}>
      Illustration, for the same rider. Just below FTP, none of the capacity for work above it is used. Just above FTP it falls continuously, as the changes in the muscles described here do, and the effort ends when none is left.
    </Diagram>
  );
}

// ---------- 3. Verified FTP ----------

const group = (i: number) => { const at = MISSES_FROM + i; return at >= 98 && at < 102 ? 0 : at >= 95 && at < 105 ? 1 : 2; };
const GROUPS = [{ name: 'Within 2%: about 4 riders in 10', color: INK.main }, { name: '2% to 5% away: about 4 in 10', color: INK.main, faded: true }, { name: 'More than 5% away: about 1 in 6', color: INK.second }];
export function Misses() {
  return (
    <Diagram title="FTP from the 20-minute rule, compared with measured steady-state power" about="Bar chart of the share of riders at each percentage of their measured steady-state power, from 88% to 108%. The tallest bars stand just below 100%, with a longer tail of riders on the low side."
      says="Where the 20-minute rule placed riders' FTP as a percentage of their measured steady-state power. About 4 riders in 10 were within 2 percent, about 4 in 10 were 2 to 5 percent away, and about 1 in 6 was more than 5 percent away, most of them too low."
      keys={GROUPS} height={(n) => (n ? 270 : 300)}
      draw={(W, H, n) => {
        const p = plot({ left: 38, right: W - 4, top: 22, bottom: H - 44, x: [MISSES_FROM, MISSES_FROM + MISSES.length], y: [0, 17] });
        const w = (p.x1 - p.x0) / MISSES.length;
        return (
          <>
            <YTicks p={p} at={[0, 5, 10, 15]} say={(v) => `${v}%`} />
            {MISSES.map((v, i) => <rect key={i} x={p.x(MISSES_FROM + i) + 1} y={p.y(v)} width={w - 2} height={p.y0 - p.y(v)} rx={Math.min(3, w / 4)} fill={GROUPS[group(i)].color} fill-opacity={group(i) === 1 ? 0.45 : 1} />)}
            <line x1={p.x(100)} x2={p.x(100)} y1={p.y1 - 6} y2={p.y0} stroke={INK.text} stroke-width="1.6" stroke-dasharray="5 4" />
            <Tag x={p.x(100) + 7} y={p.y1 + 4} lines={n ? ['100%: the two', 'agree'] : ['100%: the rule and the', 'measurement agree']} />
            <XTicks p={p} at={n ? [90, 95, 100, 105] : [90, 92, 94, 96, 98, 100, 102, 104, 106, 108]} say={(v) => `${v}%`} name={n ? 'FTP from the rule, % of measured' : 'FTP from the rule, as a percentage of the measured figure'} />
          </>
        );
      }}>
      From our study of more than a million rides. The height of each bar is the share of riders. The outermost bars also hold the riders beyond them.
    </Diagram>
  );
}

export function TwoDays() {
  const { ramp, effort, easy, first, second } = TESTS;
  const one = [...Array(ramp.warmS).fill(ramp.warm), ...ramp.watts] as number[];
  const two = [...Array.from({ length: 900 }, (_, t) => Math.round(ramp.ftp * (0.5 + 0.15 * (t / 900)))), ...Array(first).fill(effort), ...Array(180).fill(easy), ...Array(second).fill(effort), ...Array(600).fill(Math.round(ramp.ftp * 0.5))] as number[];
  const above = (w: number[], from: number, to: number): Array<[number, number]> => { const s: Array<[number, number]> = []; for (let i = from; i < to; i++) s.push([minutes(i), Math.max(RIDER.ftp, w[i])], [minutes(i + 1), Math.max(RIDER.ftp, w[i])]); return [[minutes(from), RIDER.ftp], ...s, [minutes(to), RIDER.ftp]]; };
  return (
    <Diagram title="The two test days" unit="power in watts" about="Two power traces with the verified FTP drawn across both. Day 1 is a ramp test that rises in one-minute steps until the rider stops. Day 2 is the STC test: a warm-up, a first effort at a set power, 3 minutes easy, and a second effort at the same power. The work above FTP is shaded, and is the same amount in the ramp and in the first effort."
      says={`Day 1, a ramp test in one-minute steps until the rider cannot continue. Day 2, the STC test: a warm-up, ${effort} watts held for ${holdWords(first)}, 3 minutes easy, and ${effort} watts again for ${holdWords(second)}. The work above an FTP of ${RIDER.ftp} watts is 14.3 kilojoules in the ramp and in the first effort.`}
      keys={[{ name: 'Work above FTP, the same in both', color: INK.second }, { name: 'Work above FTP in the second effort', color: INK.second, faded: true }]}
      height={(n) => (n ? 500 : 310)}
      draw={(W, H, n) => {
        const y: [number, number] = [0, 360], left = 34;
        const l1 = one.length / 60, l2 = two.length / 60, room = W - left - 10 - 26;
        const p1 = n ? plot({ left, right: left + (W - left - 10) * 0.62, top: 44, bottom: 205, x: [0, l1], y }) : plot({ left, right: left + (room * l1) / (l1 + l2), top: 50, bottom: H - 44, x: [0, l1], y });
        const p2 = n ? plot({ left, right: W - 10, top: 295, bottom: H - 44, x: [0, l2], y }) : plot({ left: p1.x1 + 26, right: W - 10, top: 50, bottom: H - 44, x: [0, l2], y });
        const a1 = 900, a2 = a1 + first + 180;
        const day = (p: typeof p1, w: number[], ticks: number[], name: string) => (
          <>
            <Tag x={p.x0} y={p.y1 - 26} lines={[name]} />
            <path d={`${pathOf(p, steps(w))}L${p.x1} ${p.y0}L${p.x0} ${p.y0}Z`} fill={INK.text} fill-opacity=".07" />
            <XTicks p={p} at={ticks} name="Minutes" />
          </>
        );
        const line = (p: typeof p1) => <line x1={p.x0} x2={p.x1} y1={p.y(RIDER.ftp)} y2={p.y(RIDER.ftp)} stroke={INK.main} stroke-width="2.2" />;
        return (
          <>
            <YTicks p={p1} at={[0, 100, 200, 300]} /><YTicks p={p2} at={[0, 100, 200, 300]} say={(v) => (n ? String(v) : '')} />
            {day(p1, one, [0, 5, 10, 15], 'Day 1: ramp test')}
            {day(p2, two, [0, 10, 20, 30, 40], 'A later day: STC test')}
            <path d={`${pathOf(p1, above(one, ramp.warmS, one.length))}Z`} fill={INK.second} />
            <path d={`${pathOf(p2, above(two, a1, a1 + first))}Z`} fill={INK.second} />
            <path d={`${pathOf(p2, above(two, a2, a2 + second))}Z`} fill={INK.second} fill-opacity=".45" />
            <path d={pathOf(p1, steps(one))} fill="none" stroke={INK.trace} stroke-width="1.5" />
            <path d={pathOf(p2, steps(two))} fill="none" stroke={INK.trace} stroke-width="1.5" />
            {line(p1)}{line(p2)}
            <Tag x={p1.x0 + 4} y={p1.y(RIDER.ftp) - 8} lines={[n ? `FTP, ${RIDER.ftp} W` : 'FTP']} size={AXIS} />
            <Tag x={p2.x0 + 4} y={p2.y(RIDER.ftp) - 8} lines={[`FTP, ${RIDER.ftp} W`]} size={AXIS} />
            <Tag x={p2.x(minutes(a1 + first / 2))} y={p2.y(effort) - 24} anchor="middle" lines={['First effort', holdWords(first)]} size={AXIS} />
            <Tag x={p2.x(minutes(a2 + second / 2))} y={p2.y(effort) - 24} anchor="middle" lines={['Second', holdWords(second)]} size={AXIS} />
            <Tag x={p2.x(minutes(a1 + first + 90))} y={p2.y(easy) + 17} anchor="middle" lines={['3 min', 'easy']} bold={false} size={AXIS} />
          </>
        );
      }}>
      Illustration. The first two shaded areas are equal, at 14.3 kilojoules each. The verified FTP is the one power at which they come out equal.
    </Diagram>
  );
}

// ---------- 4. STC ----------

export function WorkAbove() {
  return (
    <Diagram title="Power during a ride" unit="W" about="Power trace of 20 minutes of a ride with three efforts above FTP. The part of each effort above the FTP line is shaded and labeled with its work in kilojoules."
      says={`Power over 20 minutes with three efforts above an FTP of ${RIDER.ftp} watts. The work above FTP in them is ${STC_RIDE_EFFORTS.map((e) => kj(e.joules)).join(', ')}.`}
      keys={[{ name: 'Work above FTP', color: INK.second }]} height={(n) => (n ? 280 : 310)}
      draw={(W, H) => {
        const p = plot({ left: 34, right: W - 10, top: 22, bottom: H - 44, x: [0, 20], y: [0, 400] });
        const pts = trace(STC_RIDE), up = pts.map(([m, w]): [number, number] => [m, Math.max(w, RIDER.ftp)]);
        return (
          <>
            <YTicks p={p} at={[0, 100, 200, 300, 400]} /><XTicks p={p} at={[0, 5, 10, 15, 20]} name="Minutes" />
            <path d={`${pathOf(p, pts)}L${p.x1} ${p.y0}L${p.x0} ${p.y0}Z`} fill={INK.text} fill-opacity=".06" />
            <path d={`${pathOf(p, up)}L${p.x1} ${p.y(RIDER.ftp)}L${p.x0} ${p.y(RIDER.ftp)}Z`} fill={INK.second} fill-opacity=".8" />
            <path d={pathOf(p, pts)} fill="none" stroke={INK.trace} stroke-width="1.4" stroke-linejoin="round" />
            <line x1={p.x0} x2={p.x1} y1={p.y(RIDER.ftp)} y2={p.y(RIDER.ftp)} stroke={INK.main} stroke-width="2.2" />
            {STC_RIDE_EFFORTS.map((e) => <Tag key={e.from} x={p.x((e.from + e.to) / 120)} y={p.y(Math.max(...STC_RIDE.slice(e.from, e.to))) - 9} anchor="middle" lines={[kj(e.joules)]} />)}
            <Tag x={p.x(7.6)} y={p.y(RIDER.ftp) - 8} anchor="middle" lines={['FTP']} size={AXIS} />
          </>
        );
      }}>
      Illustration: 20 minutes of a ride. The shaded areas are the work done above FTP in each effort.
    </Diagram>
  );
}

export function FastAndSlow() {
  const two = [{ w: 330, color: INK.second }, { w: 280, color: INK.second }];
  return (
    <Diagram title="The same work above FTP, used quickly and slowly" unit="W" about="Two efforts drawn to the same scale. One is tall and short: 330 W for 3:20. The other is low and long: 280 W for 10:50. The shaded areas above FTP are equal, 14.3 kilojoules each."
      says={`Two efforts that each do 14.3 kilojoules of work above an FTP of ${RIDER.ftp} watts: 330 watts for ${holdWords(holdOf(330))}, and 280 watts for ${holdWords(holdOf(280))}.`}
      height={(n) => (n ? 290 : 310)}
      draw={(W, H, n) => {
        const p = plot({ left: 34, right: W - 10, top: 50, bottom: H - 26, x: [0, 17], y: [200, 340] });
        let from = 1;
        return (
          <>
            <YTicks p={p} at={[200, 250, 300]} />
            {two.map((e) => {
              const len = holdOf(e.w) / 60, a = p.x(from), b = p.x(from + len), mid = (a + b) / 2; from += len + 1;
              return (
                <g key={e.w}>
                  <rect x={a} y={p.y(RIDER.ftp)} width={b - a} height={p.y0 - p.y(RIDER.ftp)} fill={INK.text} fill-opacity=".07" />
                  <rect x={a} y={p.y(e.w)} width={b - a} height={p.y(RIDER.ftp) - p.y(e.w)} fill={INK.second} fill-opacity=".8" />
                  <Tag x={mid} y={p.y(e.w) - 26} anchor="middle" lines={[`${e.w} W for ${holdWords(holdOf(e.w))}`, '14.3 kJ above FTP']} size={n ? 12 : WORDS} />
                </g>
              );
            })}
            <line x1={p.x0} x2={p.x1} y1={p.y(RIDER.ftp)} y2={p.y(RIDER.ftp)} stroke={INK.main} stroke-width="2.2" />
            <Tag x={p.x1 - 2} y={p.y(RIDER.ftp) + 18} anchor="end" lines={['FTP, 258 W']} size={AXIS} />
            <text x={(p.x0 + p.x1) / 2} y={p.y0 + 19} fill={INK.soft} font-size={W < 280 ? 10 : AXIS} text-anchor="middle">Width shows time; the scale begins at 200 W</text>
          </>
        );
      }}>
      Illustration: the same rider makes two separate efforts, each until they have to ease off. The two shaded areas are equal.
    </Diagram>
  );
}

// ---------- 5. Recovery ----------

const curveOf = (back: number, part: 'all' | 'fast' = 'all'): Array<[number, number]> => Array.from({ length: 181 }, (_, i): [number, number] => [(i * 5) / 60, recoveryAt(i * 5, back)[part] * 100]);
export function TwoPhases() {
  const { back } = RIDER, share = recoveryAt(900, back).fast;
  return (
    <Diagram title="STC that is back after a hard effort" unit="% of what was used" about="Recovery curve over 15 minutes of easy riding, rising steeply at first and then slowly. The part restored by the fast phase is shaded in one color and levels off within about two minutes; the part restored by the slow phase is above it. The rider's figure from the test, 60% after 3 minutes, is marked."
      says={`Share of a used STC that is back over 15 minutes of easy riding: ${[60, 180, 360, 900].map((s) => `${pc(recoveryAt(s, back).all)} after ${s / 60} ${s === 60 ? 'minute' : 'minutes'}`).join(', ')}. The fast phase restores ${pc(share)}.`}
      keys={[{ name: `Fast phase, ${pc(share)} in all`, color: INK.main }, { name: `Slow phase, ${pc(1 - share)} in all`, color: INK.second, faded: true }]}
      height={(n) => (n ? 290 : 320)}
      draw={(W, H, n) => {
        const p = plot({ left: 44, right: W - 14, top: 14, bottom: H - 44, x: [0, 15], y: [0, 100] });
        const all = curveOf(back), fast = curveOf(back, 'fast');
        return (
          <>
            <path d={`${pathOf(p, all)}${pathOf(p, [...fast].reverse()).replace('M', 'L')}Z`} fill={INK.second} fill-opacity=".35" />
            <path d={`${pathOf(p, fast)}L${p.x1} ${p.y0}L${p.x0} ${p.y0}Z`} fill={INK.main} fill-opacity=".75" />
            <YTicks p={p} at={[0, 25, 50, 75, 100]} say={(v) => `${v}%`} /><XTicks p={p} at={[0, 3, 6, 9, 12, 15]} name="Minutes of easy riding" />
            <path d={pathOf(p, all)} fill="none" stroke={INK.text} stroke-width="2.4" stroke-linejoin="round" />
            <line x1={p.x(3)} x2={p.x(3)} y1={p.y(60)} y2={p.y0} stroke={INK.text} stroke-width="1.4" stroke-dasharray="4 4" />
            <circle cx={p.x(3)} cy={p.y(60)} r="5" fill={INK.text} stroke={INK.card} stroke-width="2" />
            <Tag x={p.x(3) + 12} y={p.y(60) + 16} lines={n ? ['60% after', '3 minutes'] : ['60% after 3 minutes:', 'the figure from the test']} />
          </>
        );
      }}>
      Illustration: a rider whose recovery figure is 60%, riding at the easy power used in the test, calculated with the published equations.
    </Diagram>
  );
}

export function TwoRiders() {
  const riders = [{ name: 'Rider A', back: 0.75, color: INK.main, dash: undefined }, { name: 'Rider B', back: 0.45, color: INK.second, dash: '7 4' }];
  return (
    <Diagram title="Two riders with different recovery" unit="% of the STC used" about="Two recovery curves over 15 minutes. Rider A has 75% back after 3 minutes and Rider B 45%. The gap between them is widest in the first few minutes and narrows as the rest goes on."
      says={riders.map((r) => `${r.name}: ${[60, 180, 360, 600].map((s) => `${pc(recoveryAt(s, r.back).all)} after ${s / 60} min`).join(', ')}.`).join(' ')}
      height={(n) => (n ? 280 : 310)}
      draw={(W, H, n) => {
        const p = plot({ left: 44, right: W - 14, top: 14, bottom: H - 44, x: [0, 15], y: [0, 100] });
        return (
          <>
            <YTicks p={p} at={[0, 25, 50, 75, 100]} say={(v) => `${v}%`} /><XTicks p={p} at={[0, 3, 6, 9, 12, 15]} name="Minutes of easy riding" />
            <line x1={p.x(3)} x2={p.x(3)} y1={p.y1} y2={p.y0} stroke={INK.soft} stroke-width="1.4" stroke-dasharray="4 4" />
            {riders.map((r) => <g key={r.name}><path d={pathOf(p, curveOf(r.back))} fill="none" stroke={r.color} stroke-width="2.6" stroke-dasharray={r.dash} stroke-linejoin="round" /><circle cx={p.x(3)} cy={p.y(r.back * 100)} r="5" fill={r.color} stroke={INK.card} stroke-width="2" /></g>)}
            <Tag x={p.x(3) - 9} y={p.y(75) - 9} anchor="end" lines={n ? ['A: 75%'] : ['Rider A: 75%']} />
            <Tag x={p.x(3) + 12} y={p.y(45) + 14} lines={['Rider B: 45%', 'after 3 minutes']} />
          </>
        );
      }}>
      Illustration: two riders who have each used all of their STC and then ride at the easy power used in the test. The dashed vertical line marks the 3 minutes of the test.
    </Diagram>
  );
}

export function ThreePowers() {
  const looks = [{ color: INK.main, dash: undefined }, { color: INK.second, dash: '7 4' }, { color: INK.plain, dash: '2 3' }];
  const lines = REST_POWERS.map((w, i) => ({ w, ...looks[i], pts: Array.from({ length: 181 }, (_, k): [number, number] => [(k * 5) / 60, recoveryAtPower(k * 5, w) * 100]) }));
  return (
    <Diagram title="Recovery at three powers below FTP" unit="% of the STC used" about={`Three recovery curves over 15 minutes for one rider with an FTP of ${RIDER.ftp} W. At ${REST_POWERS[0]} W the curve is highest; at ${REST_POWERS[1]} W it is a little lower; and at ${REST_POWERS[2]} W it rises quickly at first and then much more slowly than the others.`}
      says={lines.map((l) => `Riding at ${l.w} W: ${[60, 180, 600].map((s) => `${pc(recoveryAtPower(s, l.w))} after ${s / 60} min`).join(', ')}.`).join(' ')}
      keys={lines.map((l, i) => ({ name: `${l.w} W, ${['30%', '60%', '85%'][i]} of FTP`, color: l.color }))}
      height={(n) => (n ? 280 : 310)}
      draw={(W, H) => {
        const p = plot({ left: 44, right: W - 14, top: 14, bottom: H - 44, x: [0, 15], y: [0, 100] });
        return (
          <>
            <YTicks p={p} at={[0, 25, 50, 75, 100]} say={(v) => `${v}%`} /><XTicks p={p} at={[0, 3, 6, 9, 12, 15]} name="Minutes since the effort ended" />
            <line x1={p.x(3)} x2={p.x(3)} y1={p.y1} y2={p.y0} stroke={INK.soft} stroke-width="1.4" stroke-dasharray="4 4" />
            {lines.map((l) => <g key={l.w}><path d={pathOf(p, l.pts)} fill="none" stroke={l.color} stroke-width="2.6" stroke-dasharray={l.dash} stroke-linejoin="round" /><circle cx={p.x(3)} cy={p.y(recoveryAtPower(180, l.w) * 100)} r="5" fill={l.color} stroke={INK.card} stroke-width="2" /></g>)}
          </>
        );
      }}>
      Illustration: the same rider, with an FTP of {RIDER.ftp} watts, recovers from the same effort at three different powers, calculated with the published equations. The dashed vertical line marks 3 minutes.
    </Diagram>
  );
}

// ---------- 8. Effective Power ----------

const LINES = (f: ReturnType<typeof figuresOf>) => [
  { name: 'Weighted power', v: f.weighted, color: INK.second, dash: '7 4' },
  { name: 'Effective Power', v: f.effective, color: INK.main },
  { name: 'Average power', v: f.average, color: INK.plain, dash: '2 3' },
];
function PowerWithFigures({ watts, hi, mins, stepped }: { watts: number[]; hi: number; mins: number[]; stepped?: boolean }) {
  const f = figuresOf(watts);
  return (W: number, H: number, n: boolean) => {
    const p = plot({ left: 34, right: W - (n ? 112 : 128), top: 14, bottom: H - 44, x: [0, watts.length / 60], y: [0, hi] });
    const pts = stepped ? steps(watts) : trace(watts);
    return (
      <>
        <YTicks p={p} at={[0, 100, 200, 300, 400]} /><XTicks p={p} at={mins} name="Minutes" />
        <path d={`${pathOf(p, pts)}L${p.x1} ${p.y0}L${p.x0} ${p.y0}Z`} fill={INK.text} fill-opacity=".07" />
        <path d={pathOf(p, pts)} fill="none" stroke={INK.trace} stroke-width="1.3" stroke-linejoin="round" />
        <Levels p={p} items={LINES(f)} />
      </>
    );
  };
}
const saysOf = (f: ReturnType<typeof figuresOf>) => `Average power ${f.average} watts, Effective Power ${f.effective} watts, Weighted power ${f.weighted} watts.`;
export function ThreeFigures() {
  return (
    <Diagram title="Power" unit="W" about="Power trace of 20 minutes with six surges, with three level lines across it: average power, Effective Power a little above it, and Weighted power well above both."
      says={`Power over 20 minutes with six surges. ${saysOf(figuresOf(SURGING))}`} height={(n) => (n ? 280 : 310)}
      draw={PowerWithFigures({ watts: SURGING, hi: 460, mins: [0, 5, 10, 15, 20] })}>
      Illustration: 20 minutes of riding with six surges, and the figure each method gives for them.
    </Diagram>
  );
}
export function SprintRide() {
  return (
    <Diagram title="Power" unit="W" about="Power trace of a one-hour easy ride with twelve sprints of 30 seconds, with three level lines: average power 200 W, Effective Power just above it, and Weighted power about 40 W higher."
      says={`Power over one hour with twelve 30-second sprints. ${saysOf(figuresOf(SPRINTS))}`} height={(n) => (n ? 280 : 310)}
      draw={PowerWithFigures({ watts: SPRINTS, hi: 480, mins: [0, 20, 40, 60], stepped: true })}>
      Illustration: an hour at 172 W with twelve sprints of 30 seconds at 450 W. The average for the hour is 200 W.
    </Diagram>
  );
}
export function DelayedPower() {
  return (
    <Diagram title="Power, and the same power followed with a 60-second delay" unit="W" about="Ten minutes of power with a 30-second sprint at 450 W and a 4-minute effort at 280 W, and a smooth line following it with a delay. The smooth line rises only part of the way during the sprint, and almost all the way during the longer effort."
      says={`Ten minutes of riding at 150 watts. In a 30-second sprint at 450 watts the delayed power rises to ${Math.round(DELAYED[119])} watts. In a 4-minute effort at 280 watts it rises to ${Math.round(DELAYED[509])} watts.`}
      keys={[{ name: 'Power at the pedals', color: INK.trace, faded: true }, { name: 'Power with the 60-second delay', color: INK.main }]} height={(n) => (n ? 270 : 300)}
      draw={(W, H, n) => {
        const p = plot({ left: 34, right: W - 12, top: 22, bottom: H - 44, x: [0, 10], y: [0, 480] });
        return (
          <>
            <YTicks p={p} at={[0, 100, 200, 300, 400]} /><XTicks p={p} at={[0, 2, 4, 6, 8, 10]} name="Minutes" />
            <path d={`${pathOf(p, steps(DELAY_RIDE))}L${p.x1} ${p.y0}L${p.x0} ${p.y0}Z`} fill={INK.text} fill-opacity=".08" />
            <path d={pathOf(p, steps(DELAY_RIDE))} fill="none" stroke={INK.trace} stroke-width="1.4" />
            <path d={pathOf(p, trace(DELAYED))} fill="none" stroke={INK.main} stroke-width="2.8" stroke-linejoin="round" />
            <Tag x={p.x(2) + 8} y={p.y(430)} lines={['30 seconds at 450 W', `delayed: up to ${Math.round(DELAYED[119])} W`]} />
            <Tag x={p.x(n ? 4.6 : 6.5)} y={p.y(n ? 345 : 335)} anchor={n ? 'start' : 'middle'} lines={['4 minutes at 280 W', `delayed: up to ${Math.round(DELAYED[509])} W`]} />
          </>
        );
      }}>
      Illustration: a short sprint and a longer effort within ten minutes of riding.
    </Diagram>
  );
}
