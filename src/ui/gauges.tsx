/**
 * The instrument looks: zone dial, speedometer, compass, analogue clock and tilt gauge. Each is drawn in one of three
 * (The blur and shadow are given the whole face to work in: a hand or a level line has no width of its own to blur.)
 * finishes: flat (plain lines), glow (the live part lit) or depth (a bevelled rim, a needle that casts a shadow, glass).
 * The numbers stay flat in every finish, so they read the same in hard sun.
 */
import { useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Finish } from '../settings';

let serial = 0;
/** A dial with no reading: quieter than one with, never faint (its strength is each look's own, styles.css). */
const UNLIT = 'var(--unlit)';
const C = 85, SWEEP = 270, START = 135;
const at = (r: number, share: number): [number, number] => { const a = ((START + SWEEP * share) * Math.PI) / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The round face every gauge sits in. `lit` is drawn blurred beneath the gauge in the glow and depth finishes. */
function Face({ finish, lit, children }: { finish: Finish; lit?: (filter: string) => ComponentChildren; children: (shadow: string | undefined) => ComponentChildren }) {
  const id = useRef(`gf${++serial}`).current;
  const depth = finish === 'depth';
  return (
    <svg class={`gauge-svg ${finish}`} viewBox="0 0 170 170" aria-hidden="true">
      <defs>
        <filter id={`${id}b`} filterUnits="userSpaceOnUse" x="-20" y="-20" width="210" height="210"><feGaussianBlur stdDeviation="5" /></filter>
        <filter id={`${id}s`} filterUnits="userSpaceOnUse" x="-20" y="-20" width="210" height="210"><feDropShadow dx="2" dy="3" stdDeviation="2" flood-color="#000" flood-opacity=".65" /></filter>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="rim-a" /><stop offset=".5" class="rim-b" /><stop offset="1" class="rim-a" /></linearGradient>
        <radialGradient id={`${id}f`} cx=".5" cy=".38" r=".7"><stop offset="0" class="face-a" /><stop offset="1" class="face-b" /></radialGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      </defs>
      {depth ? [<circle cx={C} cy={C} r="83" fill={`url(#${id}r)`} />, <circle cx={C} cy={C} r="77" fill={`url(#${id}f)`} stroke="#000" stroke-opacity=".5" stroke-width="2" />] : null}
      {finish !== 'flat' && lit ? lit(`url(#${id}b)`) : null}
      {children(depth ? `url(#${id}s)` : undefined)}
      {depth ? <path d="M22 70 A65 65 0 0 1 148 70 A90 60 0 0 0 22 70Z" fill={`url(#${id}h)`} /> : null}
    </svg>
  );
}

const arc = (r: number, from: number, to: number, stroke: string, width: number, extra: Record<string, string | number> = {}) =>
  <circle cx={C} cy={C} r={r} fill="none" stroke={stroke} stroke-width={width} pathLength={360} stroke-dasharray={`${Math.max(0.5, SWEEP * (to - from) - 1.2)} 360`} stroke-dashoffset={-SWEEP * from} transform={`rotate(${START} ${C} ${C})`} {...extra} />;
const Label = ({ y, children }: { y: number; children: ComponentChildren }) => <text x={C} y={y} text-anchor="middle" class="g-label">{children}</text>;

/** Which zone the rider is in: one segment per zone, the current one raised and lit, the zone's number in the middle. */
export function ZoneDial({ finish, colours, zone, label }: { finish: Finish; colours: string[]; zone?: number; label: string }) {
  const n = colours.length, z = zone != null && zone >= 1 && zone <= n ? zone : undefined;
  const [x0, y0] = at(34, z ? (z - 0.5) / n : 0), [x1, y1] = at(50, z ? (z - 0.5) / n : 0);
  return (
    <Face finish={finish} lit={(f) => (z ? arc(62, (z - 1) / n, z / n, colours[z - 1], 20, { filter: f, opacity: 0.9 }) : null)}>
      {(shadow) => [
        colours.map((c, i) => arc(62, i / n, (i + 1) / n, c, z === i + 1 ? 16 : 10, z && z !== i + 1 ? { opacity: 0.75 } : {})),
        z ? <line x1={x0} y1={y0} x2={x1} y2={y1} class="g-needle" stroke-width="4" stroke-linecap="round" filter={shadow} /> : null,
        <text x={C} y="100" text-anchor="middle" class="g-num" font-size="54" fill={z ? colours[z - 1] : undefined} opacity={z ? 1 : UNLIT}>{z ?? '–'}</text>,
        <Label y={119}>{label}</Label>,
      ]}
    </Face>
  );
}

const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200];
/** A needle round a numbered rim, with the reading beneath it. */
export function Speedo({ finish, min, max, value, text, unit, colour }: { finish: Finish; min: number; max: number; value?: number; text: string; unit: string; colour: string }) {
  const step = NICE.find((s) => (max - min) / s <= 6) ?? 500;
  const marks: Array<{ v: number; big: boolean }> = [];
  for (let v = Math.ceil(min / (step / 2)) * (step / 2); v <= max + 1e-6; v += step / 2) marks.push({ v, big: Math.abs(v / step - Math.round(v / step)) < 1e-6 });
  const share = value == null ? undefined : clamp((value - min) / (max - min));
  const tip = share == null ? undefined : at(40, share);
  return (
    <Face finish={finish} lit={(f) => (share != null && share > 0.01 ? arc(66, 0, share, colour, 6, { filter: f }) : null)}>
      {(shadow) => [
        marks.map(({ v, big }) => { const s = (v - min) / (max - min); const [a, b] = at(60, s), [c, d] = at(big ? 71 : 67, s); return <line x1={a} y1={b} x2={c} y2={d} class="g-tick" stroke-width={big ? 2 : 1} />; }),
        marks.filter((m) => m.big).map(({ v }) => { const [x, y] = at(47, (v - min) / (max - min)); return <text x={x} y={y + 4} text-anchor="middle" class="g-rim">{v}</text>; }),
        share != null && share > 0.01 ? arc(66, 0, share, colour, 5) : null,
        tip ? [<line x1={C} y1={C} x2={tip[0]} y2={tip[1]} class="g-hand" stroke-width="4" stroke-linecap="round" filter={shadow} />, <circle cx={C} cy={C} r="6" class="g-hub" />] : null,
        <text x={C} y="130" text-anchor="middle" class="g-num" font-size="27" opacity={value == null ? UNLIT : 1}>{text}</text>,
        <Label y={144}>{unit}</Label>,
      ]}
    </Face>
  );
}

/** A rose that turns so the way the rider is heading is always at the top. */
export function Compass({ finish, heading, text }: { finish: Finish; heading?: number; text: string }) {
  const turn = -(heading ?? 0);
  return (
    <Face finish={finish} lit={(f) => <path d="M85 12 L92 28 L78 28Z" class="g-point" filter={f} />}>
      {(shadow) => [
        // With no heading its letters are dimmed less than the rest: they lie on the lightest part of the glass.
        <g transform={`rotate(${turn} ${C} ${C})`} opacity={heading == null ? 'max(var(--unlit), .88)' : 1}>
          {Array.from({ length: 24 }, (_, i) => <line x1={C} y1={C - (i % 3 ? 64 : 60)} x2={C} y2={C - 69} class="g-tick" stroke-width="1.5" transform={`rotate(${i * 15} ${C} ${C})`} />)}
          {['N', 'E', 'S', 'W'].map((l, i) => <text x={C} y={C - 46} text-anchor="middle" class={`g-rose${l === 'N' && heading != null ? ' north' : ''}`} transform={`rotate(${i * 90} ${C} ${C}) rotate(${-i * 90 - turn} ${C} ${C - 51})`}>{l}</text>)}
        </g>,
        <path d="M85 12 L92 28 L78 28Z" class="g-point" filter={shadow} />,
        <text x={C} y="97" text-anchor="middle" class="g-num" font-size="34" opacity={heading == null ? UNLIT : 1}>{text}</text>,
        <Label y={113}>Heading</Label>,
      ]}
    </Face>
  );
}

/** A clock face, for time of day. */
export function Clock({ finish, minutes }: { finish: Finish; minutes: number }) {
  const hour = ((minutes / 60) % 12) * 30, min = (minutes % 60) * 6;
  const hand = (deg: number, len: number, cls: string, w: number, filter?: string) => <line x1={C} y1={C} x2={C} y2={C - len} class={cls} stroke-width={w} stroke-linecap="round" transform={`rotate(${deg} ${C} ${C})`} filter={filter} />;
  return (
    <Face finish={finish} lit={(f) => hand(min, 52, 'g-minute', 5, f)}>
      {(shadow) => [
        Array.from({ length: 12 }, (_, i) => <line x1={C} y1={C - (i % 3 ? 58 : 54)} x2={C} y2={C - 66} class="g-tick" stroke-width={i % 3 ? 1.5 : 3} transform={`rotate(${i * 30} ${C} ${C})`} />),
        hand(hour, 34, 'g-needle', 5, shadow), hand(min, 52, 'g-minute', 3.5, shadow), <circle cx={C} cy={C} r="4" class="g-hubw" />,
      ]}
    </Face>
  );
}

/** The road as a line that tips as it steepens, with the gradient beneath. */
export function Tilt({ finish, grade, text, colour }: { finish: Finish; grade?: number; text: string; colour: string }) {
  // Drawn steeper than life (three times), so a 5% road is plainly a slope; the number is the truth.
  const a = (-Math.atan(((grade ?? 0) / 100) * 3) * 180) / Math.PI;
  const line = (w: number, filter?: string) => <line x1={C - 58} y1="78" x2={C + 58} y2="78" stroke={colour} stroke-width={w} stroke-linecap="round" transform={`rotate(${a} ${C} 78)`} filter={filter} />;
  return (
    <Face finish={finish} lit={(f) => line(7, f)}>
      {(shadow) => [
        <line x1="27" y1="78" x2="143" y2="78" class="g-tick" stroke-width="1.5" stroke-dasharray="3 4" />,
        line(5, shadow),
        <text x={C} y="128" text-anchor="middle" class="g-num" font-size="28" fill={colour} opacity={grade == null ? UNLIT : 1}>{text}{grade == null ? '' : '%'}</text>,
        <Label y={143}>Gradient</Label>,
      ]}
    </Face>
  );
}
