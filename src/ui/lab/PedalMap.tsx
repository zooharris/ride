import { useMemo, useState } from 'preact/hooks';
import { CAD0, CAD_N, CAD_STEP, PW_N, PW_STEP, sumCp } from '../../engine/rideDetail';
import { useWidth } from '../useWidth';
import { C, ZC } from './look';
import { hm } from './util';

const RAMP = ['#2A1B5E', '#8C2A81', '#E0526A', '#FB9B6A', '#FDE7A9'];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A colour along the heat ramp, 0 (seldom) to 1 (often). */
export function heat(f: number): string {
  const x = Math.max(0, Math.min(1, f)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), t = x - i;
  const a = hex(RAMP[i]), b = hex(RAMP[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(',')})`;
}

export interface PedalRead { cadence: number; power: number; seconds: number }

/**
 * Where the pedalling time fell: cadence left to right, power bottom to top, brighter where more time was spent. Drawn
 * from every second of every ride read in the period. The cross-lines are the rider's own FTP and own average cadence;
 * the dashed curves join points of equal force on the pedals.
 */
export function PedalMap({ cps, ftp, zoneOf, onRead }: { cps: Array<Array<[number, number]> | undefined>; ftp: number; zoneOf: (frac: number) => number; onRead?: (r: PedalRead | null) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>(760);
  const grid = useMemo(() => sumCp(cps), [cps]);
  const [at, setAt] = useState<number | null>(null);
  const total = grid.reduce((a, b) => a + b, 0);
  // Crop to where the time is: every row and column holding at least a thousandth of it, with a margin.
  const rowSum = Array.from({ length: PW_N }, (_, r) => grid.slice(r * CAD_N, (r + 1) * CAD_N).reduce((a, b) => a + b, 0));
  const colSum = Array.from({ length: CAD_N }, (_, c) => { let s = 0; for (let r = 0; r < PW_N; r++) s += grid[r * CAD_N + c]; return s; });
  const edge = (l: number[], from: number, step: number) => { let k = from; while (k >= 0 && k < l.length && l[k] < total / 1000) k += step; return Math.max(0, Math.min(l.length - 1, k)); };
  const meanCad = total ? colSum.reduce((a, s, c) => a + s * (CAD0 + (c + 0.5) * CAD_STEP), 0) / total : 0;
  // Never narrower than 20 rpm either side of the rider's average, nor lower than 1.3 times FTP, so the picture keeps its shape.
  const mc = Math.round((meanCad - CAD0) / CAD_STEP);
  const r1 = Math.min(PW_N, Math.max(edge(rowSum, PW_N - 1, -1) + 2, Math.ceil(1.3 * ftp / PW_STEP)));
  const c0 = Math.max(0, Math.min(edge(colSum, 0, 1) - 1, mc - 8)), c1 = Math.min(CAD_N, Math.max(edge(colSum, CAD_N - 1, -1) + 2, mc + 8));
  const rows = Math.max(4, r1), cols = Math.max(4, c1 - c0);
  const top = 46, right = W >= 560 ? 70 : 0, padL = 46, padB = 28, H = Math.max(300, Math.min(440, Math.round(W * 0.56)));
  const pw = Math.max(10, W - padL - right - 8), ph = H - top - padB;
  const cw = pw / cols, rh = ph / rows;
  const X = (cad: number) => padL + (cad - (CAD0 + c0 * CAD_STEP)) / (cols * CAD_STEP) * pw;
  const Y = (p: number) => top + ph - p / (rows * PW_STEP) * ph;
  const max = Math.max(1, ...grid);
  const cMax = Math.max(1, ...colSum.slice(c0, c0 + cols)), rMax = Math.max(1, ...rowSum.slice(0, rows));
  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width * W, py = (e.clientY - box.top) / box.height * H;
    const c = Math.floor((px - padL) / cw), r = Math.floor((top + ph - py) / rh);
    if (c < 0 || c >= cols || r < 0 || r >= rows) { setAt(null); onRead?.(null); return; }
    const cell = r * CAD_N + c0 + c;
    setAt(cell);
    onRead?.({ cadence: CAD0 + (c0 + c) * CAD_STEP, power: r * PW_STEP, seconds: grid[cell] });
  };
  // Equal force on the pedals: power divided by cadence held constant, through three points on the rider's own cadence line.
  const force = ftp > 0 && meanCad > 0 ? [{ k: 0.5 * ftp / meanCad, name: 'Light on the pedals' }, { k: ftp / meanCad, name: 'Firm' }, { k: 1.5 * ftp / meanCad, name: 'Heavy on the pedals' }] : [];
  const cadLo = CAD0 + c0 * CAD_STEP, cadHi = cadLo + cols * CAD_STEP, pHi = rows * PW_STEP;
  return (
    <div ref={ref} class="sc">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Where your pedaling time fell: cadence against power" style="touch-action:pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType !== 'touch') { setAt(null); onRead?.(null); } }}>
        <rect x={padL} y={top} width={pw} height={ph} fill="var(--lc-card)" opacity="0.6" />
        {grid.map((s, cell) => { const r = Math.floor(cell / CAD_N), c = cell % CAD_N - c0; return s > 0 && r < rows && c >= 0 && c < cols ? <rect key={cell} x={padL + c * cw + 0.4} y={top + ph - (r + 1) * rh + 0.4} width={Math.max(0.8, cw - 0.8)} height={Math.max(0.8, rh - 0.8)} rx="1.5" fill={heat(Math.sqrt(s / max))} /> : null; })}
        {/* the marginals: where the time fell by cadence alone, and by power alone */}
        {colSum.slice(c0, c0 + cols).map((s, c) => s > 0 && <rect key={c} x={padL + c * cw + 0.6} width={Math.max(0.8, cw - 1.2)} y={top - 6 - s / cMax * 30} height={s / cMax * 30} rx="1" fill={C.purple} opacity="0.85" />)}
        {right > 0 && rowSum.slice(0, rows).map((s, r) => s > 0 && <rect key={r} x={padL + pw + 6} width={s / rMax * (right - 12)} y={top + ph - (r + 1) * rh + 0.6} height={Math.max(0.8, rh - 1.2)} rx="1" fill={ftp > 0 ? ZC[zoneOf((r + 0.5) * PW_STEP / ftp)] : C.grey} opacity="0.9" />)}
        {force.map((f) => { const pts: string[] = []; for (let cad = cadLo; cad <= cadHi; cad += 2.5) { const p = f.k * cad; if (p <= pHi) pts.push(`${X(cad).toFixed(1)},${Y(p).toFixed(1)}`); } const lastCad = Math.min(cadHi, pHi / f.k); return pts.length > 1 ? <g key={f.name}><polyline points={pts.join(' ')} fill="none" stroke={C.white} stroke-width="1" stroke-dasharray="4 5" opacity="0.55" />{Y(f.k * lastCad) > top + 26 && <text class="sc-lab" x={X(lastCad) - 4} y={Y(f.k * lastCad) + 13} text-anchor="end" style="opacity:.85">{f.name}</text>}</g> : null; })}
        {ftp > 0 && ftp < pHi && <g><line x1={padL} x2={padL + pw} y1={Y(ftp)} y2={Y(ftp)} stroke={C.white} stroke-width="1.2" /><text class="sc-lab" x={padL + 5} y={Y(ftp) - 4} style="fill:var(--ink);font-weight:600">FTP · {Math.round(ftp)} W</text></g>}
        {meanCad > 0 && <g><line x1={X(meanCad)} x2={X(meanCad)} y1={top} y2={top + ph} stroke={C.white} stroke-width="1.2" /><text class="sc-lab" x={X(meanCad) + 4} y={top + ph - 6} style="fill:var(--ink);font-weight:600">Your average · {Math.round(meanCad)} rpm</text></g>}
        {ftp > 0 && ftp < pHi && meanCad > 0 && <g class="sc-title">
          {/* On a narrow chart (an upright phone) the two long corner names met in the middle (30 Nov 2026): each is said shortly there. */}
          <text x={padL + 8} y={top + 14}>{pw < 360 ? 'Grinding' : 'Hard and slow: grinding'}</text><text x={padL + pw - 8} y={top + 14} text-anchor="end">Hard and fast</text>
          <text x={padL + 8} y={top + ph - 22}>Easy and slow</text><text x={padL + pw - 8} y={top + ph - 22} text-anchor="end">{pw < 360 ? 'Spinning' : 'Easy and fast: spinning'}</text></g>}
        {Array.from({ length: Math.floor((cadHi - cadLo) / 10) + 1 }, (_, i) => Math.ceil(cadLo / 10) * 10 + i * 10).filter((v) => v <= cadHi).map((v) => <text key={v} class="sc-num" x={X(v)} y={H - 8} text-anchor="middle">{v}{v === Math.ceil(cadLo / 10) * 10 ? ' rpm' : ''}</text>)}
        {Array.from({ length: Math.floor(pHi / 100) + 1 }, (_, i) => i * 100).map((v) => <text key={v} class="sc-num" x={padL - 6} y={Y(v) + 3.5} text-anchor="end">{v}{v === 0 ? ' W' : ''}</text>)}
        {at != null && (() => { const r = Math.floor(at / CAD_N), c = at % CAD_N - c0; return <rect x={padL + c * cw} y={top + ph - (r + 1) * rh} width={cw} height={rh} fill="none" stroke={C.white} stroke-width="1.5" />; })()}
      </svg>
      <div class="sc-legend"><span>Seldom</span><span style={`display:inline-block;width:120px;height:10px;border-radius:5px;background:linear-gradient(90deg, ${RAMP.join(',')})`} /><span>Often</span><span>· {hm(total / 3600)} of pedalling</span></div>
    </div>
  );
}
