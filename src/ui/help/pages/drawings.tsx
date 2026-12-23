import { Diagram, INK, NARROW, pathOf, plot, Tag, XTicks, YTicks } from '../lessons/Diagram';

/** The diagrams in Help's pages, drawn with the lessons' building block (lessons/Diagram.tsx). */

/** A made-up example, said to be one: a step up in effort, and a heart rate that approaches its new level with a 40-second delay constant. */
export function HeartRateFollows() {
  const START = 2, END = 7, from = 118, to = 146, zone: [number, number] = [140, 152];
  const hr = Array.from({ length: END * 12 + 1 }, (_, i): [number, number] => { const m = i / 12; return [m, m <= START ? from : to - (to - from) * Math.exp(-((m - START) * 60) / 40)]; });
  // When it enters the zone: 40 s × ln(28 / 6), a little over a minute after the step.
  const into = START + (40 * Math.log((to - from) / (to - zone[0]))) / 60;
  return (
    <Diagram title="Heart rate after a step up in effort" about="Two lanes over seven minutes. Above, the effort rises at once when a new step starts. Below, heart rate climbs for about a minute before it is inside the step's zone."
      says="A made-up example. At two minutes the effort rises at once. Heart rate starts at 118 beats a minute, enters the zone of 140 to 152 about a minute later and settles near 146."
      height={(n) => (n ? 292 : 280)}
      draw={(W, H, n) => {
        const left = 40, right = W - 10, a = plot({ left, right, top: 26, bottom: 82, x: [0, END], y: [0, 1] }), b = plot({ left, right, top: 118, bottom: H - 44, x: [0, END], y: [110, 158] });
        return (
          <>
            <Tag x={left} y={14} lines={['Your effort']} />
            <path d={pathOf(a, [[0, 0.3], [START, 0.3], [START, 0.85], [END, 0.85]])} fill="none" stroke={INK.main} stroke-width="2.4" stroke-linejoin="round" />
            <line x1={a.x(START)} x2={a.x(START)} y1={26} y2={b.y0} stroke={INK.soft} stroke-dasharray="3 4" />
            <Tag x={a.x(START) + 8} y={76} bold={false} lines={['The new step starts']} />
            <Tag x={left} y={108} lines={['Your heart rate']} />
            <rect x={b.x(START)} y={b.y(zone[1])} width={b.x1 - b.x(START)} height={b.y(zone[0]) - b.y(zone[1])} fill={INK.main} fill-opacity=".14" />
            <YTicks p={b} at={[120, 140]} />
            <path d={pathOf(b, hr)} fill="none" stroke={INK.second} stroke-width="2.4" stroke-linejoin="round" />
            <Tag x={b.x1 - 2} y={b.y(zone[1]) - 6} anchor="end" bold={false} lines={['The step’s zone']} />
            <circle cx={b.x(into)} cy={b.y(zone[0])} r="4.5" fill={INK.second} />
            <Tag x={b.x(into) + 10} y={b.y(zone[0]) + 22} bold={false} lines={W < NARROW ? ['Inside the zone after', 'about a minute'] : ['Inside the zone after about a minute']} />
            <XTicks p={b} at={n ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7]} name="Minutes" />
          </>
        );
      }}>
      A made-up example. The rider changes effort correctly at two minutes and holds it, and heart rate needs about a minute to reach the zone. Riders differ, and larger changes take longer.
    </Diagram>
  );
}
