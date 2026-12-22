import type { ComponentChildren } from 'preact';
import { useWidth } from '../../useWidth';

/**
 * The building block of the lessons' diagrams (Build 1, Stage 5a, 22 Dec 2026). Every diagram is drawn in code at the
 * width it has, so its words stay the same size on an iPhone and on a wide window, in the page's own colours for light
 * and dark. All words are real text. A diagram stands in a panel with its title above and its caption below.
 *
 * The colours are the app's zone colours and inks, not the season's accent: they are the same all year, so a line keeps
 * its colour and is never close to its neighbour's. A line is also told apart by its dash and by its name beside it.
 */
export const INK = { main: 'var(--z2)', second: 'var(--z5)', plain: 'var(--ink-2)', trace: 'var(--ink-3)', text: 'var(--ink)', soft: 'var(--ink-2)', faint: 'var(--ink-3)', line: 'var(--line)', card: 'var(--bg-2)' } as const;
/** Narrower than this, a diagram uses its iPhone layout. */
export const NARROW = 480;
export const WORDS = 13;
export const AXIS = 12;

interface DiagramProps {
  title: string; unit?: string;
  /** One line that says what is drawn, for the lesson's plain-text copy. */
  about: string;
  /** What a screen reader says in place of the drawing, with its figures. */
  says: string;
  height: (narrow: boolean, width: number) => number;
  draw: (width: number, height: number, narrow: boolean) => ComponentChildren;
  /** Names for colours that are not named on the drawing itself. */
  keys?: Array<{ name: string; color: string; faded?: boolean }>;
  /** The caption. */
  children: ComponentChildren;
}
export function Diagram({ title, unit, says, height, draw, keys, children }: DiagramProps) {
  const [box, W] = useWidth<HTMLDivElement>(640);
  const narrow = W < NARROW, H = height(narrow, W);
  return (
    <figure class="h-dia">
      <div class="panel">
        <div class="h-dia-h"><b>{title}</b>{unit && <> <span>({unit})</span></>}</div>
        {keys && <div class="h-dia-k">{keys.map((k) => <span key={k.name}><i style={`background:${k.color}${k.faded ? ';opacity:.45' : ''}`} />{k.name}</span>)}</div>}
        <div ref={box}><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={says}>{draw(W, H, narrow)}</svg></div>
      </div>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

/** Where a chart's values fall on the drawing. */
export interface Plot { x: (v: number) => number; y: (v: number) => number; x0: number; x1: number; y0: number; y1: number }
export function plot(o: { left: number; right: number; top: number; bottom: number; x: [number, number]; y: [number, number] }): Plot {
  return {
    x: (v) => o.left + ((v - o.x[0]) / (o.x[1] - o.x[0])) * (o.right - o.left),
    y: (v) => o.bottom - ((v - o.y[0]) / (o.y[1] - o.y[0])) * (o.bottom - o.top),
    x0: o.left, x1: o.right, y0: o.bottom, y1: o.top,
  };
}
export const pathOf = (p: Plot, pts: Array<[number, number]>): string => pts.map(([a, b], i) => `${i ? 'L' : 'M'}${p.x(a).toFixed(1)} ${p.y(b).toFixed(1)}`).join('');

export function YTicks({ p, at, say = String }: { p: Plot; at: number[]; say?: (v: number) => string }) {
  return <>{at.map((v) => <g key={v}><line x1={p.x0} x2={p.x1} y1={p.y(v)} y2={p.y(v)} stroke={INK.line} stroke-dasharray="2 4" /><text x={p.x0 - 7} y={p.y(v) + 4} fill={INK.faint} font-size={AXIS} text-anchor="end">{say(v)}</text></g>)}</>;
}
export function XTicks({ p, at, say = String, name }: { p: Plot; at: number[]; say?: (v: number) => string; name?: string }) {
  return (
    <>
      {at.map((v) => <text key={v} x={p.x(v)} y={p.y0 + 17} fill={INK.faint} font-size={AXIS} text-anchor="middle">{say(v)}</text>)}
      {name && <text x={(p.x0 + p.x1) / 2} y={p.y0 + 36} fill={INK.soft} font-size={AXIS} text-anchor="middle">{name}</text>}
    </>
  );
}
/** Words on the drawing: the first line in bold when `bold`, with the card's colour around them so a line behind never cuts them. */
export function Tag({ x, y, lines, anchor = 'start', bold = true, size = WORDS, plain }: { /** On a tinted ground, where the card's colour around the words would show. */ plain?: boolean; x: number; y: number; lines: string[]; anchor?: 'start' | 'middle' | 'end'; bold?: boolean; size?: number }) {
  return (
    <text x={x} y={y} text-anchor={anchor} font-size={size} class={plain ? undefined : 'h-dia-t'}>
      {lines.map((l, i) => <tspan key={i} x={x} dy={i ? size + 3 : 0} fill={i || !bold ? INK.soft : INK.text} font-weight={i || !bold ? 400 : 600}>{l}</tspan>)}
    </text>
  );
}
/** A text broken into lines that fit a width, for the type size given. */
export function wrap(text: string, width: number, size: number): string[] {
  const most = Math.max(6, Math.floor(width / (size * 0.53))), out: string[] = [];
  for (const w of text.split(' ')) { const last = out[out.length - 1]; if (last != null && `${last} ${w}`.length <= most) out[out.length - 1] = `${last} ${w}`; else out.push(w); }
  return out;
}
/** Figures drawn as level lines across a trace, each named with its value at the right, kept apart where the values are close. */
export function Levels({ p, items }: { p: Plot; items: Array<{ name: string; v: number; color: string; dash?: string }> }) {
  const GAP = 36, sorted = [...items].sort((a, b) => b.v - a.v), at = sorted.map((l) => p.y(l.v));
  for (let k = 0; k < 20; k++) for (let i = 1; i < at.length; i++) { const over = GAP - (at[i] - at[i - 1]); if (over > 0) { at[i] += over / 2; at[i - 1] -= over / 2; } }
  return (
    <>
      {sorted.map((l, i) => (
        <g key={l.name}>
          <line x1={p.x0} x2={p.x1} y1={p.y(l.v)} y2={p.y(l.v)} stroke={INK.card} stroke-width="5" stroke-opacity=".55" />
          <line x1={p.x0} x2={p.x1} y1={p.y(l.v)} y2={p.y(l.v)} stroke={l.color} stroke-width="2.2" stroke-dasharray={l.dash} />
          <path d={`M${p.x1 + 1} ${p.y(l.v)} L${p.x1 + 9} ${at[i]}`} fill="none" stroke={l.color} stroke-width="1.4" />
          <Tag x={p.x1 + 12} y={at[i]} lines={[l.name, `${l.v} W`]} />
        </g>
      ))}
    </>
  );
}
