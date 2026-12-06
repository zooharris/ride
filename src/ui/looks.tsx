/** The richer looks a field can take (ring, sliding tape, bars) and the ride-so-far chart. Pure drawing: they are given numbers and colours. */

/** Zone edges along a field's range as [from, to, colour], in shares of the range. */
export type Segments = Array<[number, number, string]>;

const SWEEP = 270;

/** A full ring of zones with a marker, glowing in the zone the rider is in. Without zones, a plain ring that fills. */
export function Ring({ segs, share, colour }: { segs?: Segments; share?: number; colour: string }) {
  const at = share == null ? undefined : Math.max(0.004, Math.min(0.996, share));
  const arc = (from: number, to: number, stroke: string, width: number, extra: Record<string, string | number> = {}) => {
    const start = from * SWEEP + 0.9, len = Math.max(0.5, (to - from) * SWEEP - 1.8);
    return <circle cx="100" cy="100" r="84" fill="none" stroke={stroke} stroke-width={width} pathLength={360} stroke-dasharray={`${len} 360`} stroke-dashoffset={-start} {...extra} />;
  };
  const current = segs && at != null ? segs.find(([a, b]) => at >= a && at <= b) : undefined;
  return (
    <svg class="ring-svg" viewBox="0 0 200 178" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs><filter id="ring-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" /></filter></defs>
      <g transform="rotate(135 100 100)">
        {current ? arc(current[0], current[1], current[2], 15, { filter: 'url(#ring-glow)', opacity: 0.85 }) : null}
        {segs
          ? segs.map((s) => arc(s[0], s[1], s[2], s === current ? 14 : 10))
          : [<circle cx="100" cy="100" r="84" fill="none" class="track" stroke-width="10" pathLength={360} stroke-dasharray={`${SWEEP} 360`} />,
            at != null && at > 0.01 ? <circle cx="100" cy="100" r="84" fill="none" stroke={colour} stroke-width="12" stroke-linecap="round" pathLength={360} stroke-dasharray={`${at * SWEEP} 360`} /> : null]}
      </g>
      {at != null && segs ? <line x1="170" y1="100" x2="198" y2="100" transform={`rotate(${135 + at * SWEEP} 100 100)`} class="marker" stroke-width="4.5" stroke-linecap="round" /> : null}
    </svg>
  );
}

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];

/** A ruler that slides behind a fixed pointer, with the zones as a band beneath it. */
export function Tape({ min: lo, max: hi, value, segs, colour, wide }: { min: number; max: number; value?: number; segs?: Segments; colour: string; wide: boolean }) {
  // A reading outside the scale widens the ruler to take it in, so the pointer always sits on a number.
  const min = value != null && value < lo ? value - (hi - lo) * 0.1 : lo, max = value != null && value > hi ? value + (hi - lo) * 0.1 : hi;
  const W = wide ? 360 : 200;
  const window = (max - min) * (wide ? 0.5 : 0.36);
  const centre = value ?? (min + max) / 2;
  const px = W / window;
  const x = (v: number) => W / 2 + (v - centre) * px;
  const major = STEPS.find((s) => s >= window / 4.5) ?? 1000;
  const minor = major / 5;
  const ticks: Array<{ v: number; big: boolean }> = [];
  for (let v = Math.ceil((centre - window / 2) / minor) * minor; v <= centre + window / 2; v += minor) {
    if (v >= min - 1e-6) ticks.push({ v, big: Math.abs(v / major - Math.round(v / major)) < 1e-6 });
  }
  return (
    <svg class="tape-svg" viewBox={`0 0 ${W} 62`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id={`tape-edge-${W}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--panel)' }} /><stop offset="0.14" style={{ stopColor: 'var(--panel)', stopOpacity: 0 }} />
          <stop offset="0.86" style={{ stopColor: 'var(--panel)', stopOpacity: 0 }} /><stop offset="1" style={{ stopColor: 'var(--panel)' }} />
        </linearGradient>
      </defs>
      {ticks.map((t) => <rect x={x(t.v) - 0.75} y={t.big ? 18 : 26} width={t.big ? 2 : 1.5} height={t.big ? 18 : 10} class={t.big ? 'tick big' : 'tick'} />)}
      {ticks.filter((t) => t.big && x(t.v) > 18 && x(t.v) < W - 18).map((t) => <text x={x(t.v)} y="14" text-anchor="middle" class="tape-label">{Math.round(t.v)}</text>)}
      {segs
        ? segs.map(([a, b, c]) => {
          const x0 = Math.max(0, x(lo + a * (hi - lo)) + 1), x1 = Math.min(W, x(lo + b * (hi - lo)) - 1);
          return x1 > x0 ? <rect x={x0} y="44" width={x1 - x0} height="9" fill={c} /> : null;
        })
        : <rect x={Math.max(0, x(min))} y="44" width={Math.max(0, Math.min(W, x(centre)) - Math.max(0, x(min)))} height="9" fill={colour} />}
      <rect width={W} height="62" fill={`url(#tape-edge-${W})`} />
      {value != null ? [<rect x={W / 2 - 1} y="14" width="2" height="44" class="pointer" />, <path d={`M${W / 2 - 6} 14 L${W / 2 + 6} 14 L${W / 2} 22Z`} class="pointer" />] : null}
    </svg>
  );
}

/** The last five minutes as bars, each in the colour of its own effort. */
export function Bars({ data, colourOf, top }: { data: number[]; colourOf: (v: number) => string; top: number }) {
  const per = 5, bars: Array<number | undefined> = [];
  // Always sixty bars, the newest at the right, so the picture does not stretch while the ride is young.
  for (let end = data.length; bars.length < 60; end -= per) {
    let sum = 0, n = 0;
    for (let i = Math.max(0, end - per); i < end; i++) if (!Number.isNaN(data[i])) { sum += data[i]; n++; }
    bars.unshift(end > 0 && n ? sum / n : undefined);
  }
  const peak = Math.max(top, ...bars.map((b) => b ?? 0));
  return (
    <div class="bars" aria-hidden="true">
      {bars.map((b) => <i style={b == null ? { height: '2px', opacity: 0.25 } : { height: `${Math.max(3, (b / peak) * 100)}%`, background: colourOf(b) }} />)}
    </div>
  );
}

export interface ChartData { alt: number[]; pw: number[] }

/** The ride so far: the road as height, with the rider's power drawn over it. It grows as the ride goes on. */
export function RideChart({ data, ftp, caption }: { data: ChartData; ftp: number; caption: string }) {
  const n = Math.max(data.alt.length, data.pw.length);
  const W = 340, H = 200;
  const fin = (v: number) => v != null && !Number.isNaN(v);
  const range = (a: number[], pad: number): [number, number] | undefined => {
    const v = a.filter(fin);
    if (v.length < 2) return undefined;
    const lo = Math.min(...v), hi = Math.max(...v);
    return [lo - pad, Math.max(hi + pad, lo + pad * 4)];
  };
  const ra = range(data.alt, 4);
  const pmax = Math.max(ftp * 1.25, ...data.pw.filter(fin));
  const X = (i: number) => (n > 1 ? (i / (n - 1)) * W : 0);
  const line = (a: number[], y: (v: number) => number) => { let d = '', pen = false; a.forEach((v, i) => { if (!fin(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${y(v).toFixed(1)} `; pen = true; }); return d; };
  const altY = (v: number) => H - 6 - ((v - ra![0]) / (ra![1] - ra![0])) * (H * 0.5);
  const pwY = (v: number) => H - 6 - (v / pmax) * (H - 16);
  const altLine = ra ? line(data.alt, altY) : '';
  const hasPower = data.pw.some(fin);
  return (
    <div class="tile chart-tile">
      <div class="tl"><span>The ride so far</span><span class="tu">{caption}</span></div>
      <div class="chart-box">
        {n < 3 ? <div class="map-wait">The chart draws itself as you ride</div> : (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Height of the road ridden, with your power drawn over it">
            <g class="grid"><path d={`M0 ${H * 0.25} H${W} M0 ${H * 0.5} H${W} M0 ${H * 0.75} H${W}`} vector-effect="non-scaling-stroke" /><path d={`M${W * 0.25} 0 V${H} M${W * 0.5} 0 V${H} M${W * 0.75} 0 V${H}`} vector-effect="non-scaling-stroke" /></g>
            {altLine.startsWith('M') ? <path d={`${altLine}L${X(data.alt.length - 1).toFixed(1)} ${H} L0 ${H}Z`} class="alt-fill" /> : null}
            {altLine ? <path d={altLine} class="alt-line" fill="none" vector-effect="non-scaling-stroke" /> : null}
            {hasPower ? <path d={`M0 ${pwY(ftp)} H${W}`} class="ftp-line" vector-effect="non-scaling-stroke" /> : null}
            {hasPower ? <path d={line(data.pw, pwY)} class="pw-line" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round" /> : null}
          </svg>
        )}
      </div>
      <div class="chart-key"><b class="k-pw">Your power</b><b class="k-alt">The road</b>{hasPower ? <span>dashed: FTP {Math.round(ftp)}</span> : null}</div>
    </div>
  );
}
