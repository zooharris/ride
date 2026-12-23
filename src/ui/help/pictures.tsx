/**
 * Help's pictures (23 Dec 2026), drawn in code at the width they have, in the colors of the look in use, so their words
 * stay the same size on every iPhone. All words are real text, and every picture has a caption beneath it that says
 * what it shows. Every figure in them is made up and labeled as an example; scripts/helpPictures.mjs checks that every
 * word fits, down to a screen 320 points wide.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PowerRun, addWhole, effectivePower, noPower } from '../../cycling/engine/ridePower';
import { toneOf, type Tone } from '../../engine/workoutRun';
import type { PictureName } from './text';

const INK = { text: 'var(--lk-num)', soft: 'var(--lk-unit)', line: 'var(--line)', card: 'var(--panel)', main: 'var(--accent)', second: 'var(--z5)' };
const SIZE = 13;

/** A text broken into lines that fit a width, by the average width of a letter at that size. */
function wrap(text: string, width: number, size = SIZE, bold = false): string[] {
  const most = Math.max(5, Math.floor(width / (size * (bold ? 0.6 : 0.55)))), out: string[] = [];
  for (const w of text.split(' ')) { const last = out[out.length - 1]; if (last != null && `${last} ${w}`.length <= most) out[out.length - 1] = `${last} ${w}`; else out.push(w); }
  return out;
}
function Words({ x, y, lines, anchor = 'start', bold, size = SIZE, color, halo }: { x: number; y: number; lines: string[]; anchor?: 'start' | 'middle' | 'end'; bold?: boolean; size?: number; color?: string; /** The card's color around the words, where a line may pass behind them. */ halo?: boolean }) {
  return <text x={x} y={y} text-anchor={anchor} font-size={size} font-weight={bold ? 800 : 500} fill={color ?? (bold ? INK.text : INK.soft)} class={halo ? 'hp-halo' : undefined}>{lines.map((l, i) => <tspan x={x} dy={i ? size + 4 : 0}>{l}</tspan>)}</text>;
}
/** An arrow from one point to another, with its head at the end. */
function Arrow({ x1, y1, x2, y2, both }: { x1: number; y1: number; x2: number; y2: number; both?: boolean }) {
  const a = Math.atan2(y2 - y1, x2 - x1), head = (x: number, y: number, t: number) => `M${x - 8 * Math.cos(t - 0.6)} ${y - 8 * Math.sin(t - 0.6)}L${x} ${y}L${x - 8 * Math.cos(t + 0.6)} ${y - 8 * Math.sin(t + 0.6)}`;
  return <path d={`M${x1} ${y1}L${x2} ${y2}${head(x2, y2, a)}${both ? head(x1, y1, a + Math.PI) : ''}`} fill="none" stroke={INK.main} stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />;
}

function Picture({ title, says, height, draw, children }: { title: string; /** What VoiceOver reads in place of the drawing. */ says: string; height: (width: number) => number; draw: (width: number, height: number) => ComponentChildren; /** The caption. */ children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(300);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const read = () => setW(Math.max(240, Math.floor(el.clientWidth))); read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = height(W);
  return (
    <figure class="hp">
      <div class="hp-card"><b class="hp-title">{title}</b><div ref={box}><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={says}>{draw(W, H)}</svg></div></div>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

// ── 1. The ride page and what lies around it ────────────────────────────────

const PHONE = { w: 132, h: 196 }, GAP = 46;
function Swipes() {
  const boxes = (W: number) => ({
    top: wrap('Brightness, look, sound, lock, lights and camera', W - 24),
    foot: wrap('End ride and More. In a workout, also Easier, Skip step and Harder', W - 24),
  });
  const tall = (lines: string[]) => 34 + lines.length * (SIZE + 4);
  return (
    <Picture title="Four swipes from a ride page"
      says="A ride page in the middle. Swiping down opens a menu above it with brightness, look, sound, lock, lights and camera. Swiping up opens a menu below it with End ride and More and, in a workout, Easier, Skip step and Harder. Swiping left shows the next page, and swiping right shows the page before."
      height={(W) => { const b = boxes(W); return tall(b.top) + tall(b.foot) + 2 * GAP + PHONE.h + 2; }}
      draw={(W, H) => {
        const b = boxes(W), t = tall(b.top), f = tall(b.foot), mid = W / 2, x = mid - PHONE.w / 2, y = t + GAP, side = x - 12;
        const menu = (top: number, h: number, name: string, lines: string[]) => <><rect x="1" y={top} width={W - 2} height={h} rx="14" fill={INK.main} fill-opacity=".14" stroke={INK.main} stroke-width="1.5" /><Words x={mid} y={top + 21} lines={[name]} anchor="middle" bold size={14} /><Words x={mid} y={top + 40} lines={lines} anchor="middle" /></>;
        const tile = (tx: number, ty: number, w: number, h: number, name: string, value: string, size: number) => <><rect x={tx} y={ty} width={w} height={h} rx="8" fill={INK.text} fill-opacity=".1" /><Words x={tx + w / 2} y={ty + 15} lines={[name]} anchor="middle" size={11.5} /><text x={tx + w / 2} y={ty + h - 8} text-anchor="middle" class="hp-num" font-size={size} fill={INK.text}>{value}</text></>;
        const pageBit = (left: boolean) => { const px = left ? 1 : W - side - 1, cx = px + side / 2, ay = y + 104; return <><path d={left ? `M${px} ${y + 24}h${side - 12}a12 12 0 0 1 12 12v44a12 12 0 0 1 -12 12h${12 - side}` : `M${px + side} ${y + 24}h${12 - side}a12 12 0 0 0 -12 12v44a12 12 0 0 0 12 12h${side - 12}`} fill={INK.text} fill-opacity=".08" stroke={INK.soft} stroke-width="1.5" /><Words x={cx} y={y + 54} lines={left ? ['Page', 'before'] : ['Next', 'page']} anchor="middle" bold /><Arrow x1={left ? cx - 20 : cx + 20} x2={left ? cx + 20 : cx - 20} y1={ay + 6} y2={ay + 6} /><Words x={cx} y={ay + 30} lines={left ? ['Swipe', 'right'] : ['Swipe', 'left']} anchor="middle" /></>; };
        return (
          <>
            {menu(1, t, 'Your phone and your bike', b.top)}
            <Arrow x1={mid - 44} x2={mid - 44} y1={t + 8} y2={y - 7} /><Words x={mid - 28} y={t + GAP / 2 + 5} lines={['Swipe down']} />
            <rect x={x} y={y} width={PHONE.w} height={PHONE.h} rx="18" fill={INK.card} stroke={INK.text} stroke-width="2.5" />
            <Words x={x + 12} y={y + 24} lines={['0:42:18']} bold /><Words x={x + PHONE.w - 12} y={y + 24} lines={['9:41']} anchor="end" bold />
            {tile(x + 9, y + 34, PHONE.w - 18, 62, 'Power', '214', 40)}
            {tile(x + 9, y + 102, (PHONE.w - 24) / 2, 48, 'Heart', '142', 24)}{tile(x + 15 + (PHONE.w - 24) / 2, y + 102, (PHONE.w - 24) / 2, 48, 'Cadence', '88', 24)}
            <rect x={x + 9} y={y + 160} width="38" height="24" rx="12" class="hp-lap" /><text x={x + 28} y={y + 176} text-anchor="middle" font-size="11.5" font-weight="900" class="hp-lapw">LAP</text>
            <rect x={x + PHONE.w - 61} y={y + 160} width="52" height="24" rx="12" class="hp-pause" /><text x={x + PHONE.w - 35} y={y + 176} text-anchor="middle" font-size="11.5" font-weight="900" class="hp-pausew">PAUSE</text>
            {[0, 1, 2].map((i) => <circle cx={x + 53 + i * 6.5} cy={y + 172} r={i === 1 ? 2.8 : 2} fill={i === 1 ? INK.main : INK.soft} />)}
            {pageBit(true)}{pageBit(false)}
            <Arrow x1={mid - 44} x2={mid - 44} y1={H - f - 9} y2={y + PHONE.h + 8} /><Words x={mid - 28} y={y + PHONE.h + GAP / 2 + 5} lines={['Swipe up']} />
            {menu(H - f - 1, f, 'Your ride', b.foot)}
          </>
        );
      }}>
      Swipe sideways to change pages. Swipe down or up, starting in the middle of the screen, to open a menu.
    </Picture>
  );
}

// ── 2. The workout tile, and what its colors mean ───────────────────────────

const EXAMPLE = { low: 230, high: 250, mid: 240, text: '230–250 W' }, NOW = 262, SO_FAR = 241;
/** The tile's own scale, as the workout page draws it (Workouts.tsx). */
const half = Math.max(EXAMPLE.high - EXAMPLE.low, EXAMPLE.mid * 0.125);
const share = (w: number) => (w - (EXAMPLE.mid - 2 * half)) / (4 * half);
const TONES: Array<[Tone, string]> = [['inside', 'Inside the target range'], ['close', 'Outside it by up to 3%'], ['drifting', 'Outside it by 3% to 6%'], ['off', 'Outside it by 6% to 10%'], ['wellOff', 'Outside it by more than 10%']];
function StepSoFar() {
  const TILE = 164, ROW = 26, KEYS = TILE + 3 * ROW + 20;
  return (
    <Picture title="Example: a step at 230–250 W"
      says={`The workout tile during a step with a target of 230 to 250 watts. Power now is ${NOW} watts, above the range. The step so far is ${SO_FAR} watts, inside the range, so the tile is green. ${TONES.map(([t, w]) => `${{ inside: 'Green', close: 'Light green', drifting: 'Amber', off: 'Orange', wellOff: 'Red' }[t]}: ${w.toLowerCase()}`).join('. ')}.`}
      height={() => KEYS + 24 + TONES.length * 28}
      draw={(W) => {
        const pad = 14, bar = W - 2 * pad, at = (w: number) => pad + share(w) * bar, by = 118, tone = toneOf(SO_FAR, EXAMPLE);
        const say = (row: number, x: number, text: string) => <><path d={`M${x} ${by + 34}V${TILE + 12 + row * ROW}h7`} fill="none" stroke={INK.text} stroke-width="1.6" /><Words x={x + 11} y={TILE + 17 + row * ROW} lines={[text]} bold halo /></>;
        return (
          <>
            <rect x="0" y="0" width={W} height={TILE - 8} rx="18" class={`hp-tone ${tone}`} />
            <g class="hp-on">
              <text x={pad} y="24" font-size="13" font-weight="800">POWER</text><text x={W - pad} y="24" text-anchor="end" font-size="13" font-weight="800">TARGET {EXAMPLE.text}</text>
              <text x={pad} y="98" class="hp-num" font-size="82">{NOW}</text>
              <text x={W - pad} y="52" text-anchor="end" font-size="12.5" font-weight="800">STEP SO FAR</text><text x={W - pad} y="82" text-anchor="end" class="hp-num" font-size="32">{SO_FAR} W</text><text x={W - pad} y="99" text-anchor="end" font-size="12.5" font-weight="700">effective</text>
              <rect x={pad} y={by} width={bar} height="22" rx="11" class="hp-bar" />
              <rect x={at(EXAMPLE.low)} y={by + 3} width={at(EXAMPLE.high) - at(EXAMPLE.low)} height="16" rx="5" class="hp-band" />
              <rect x={at(NOW) - 2} y={by - 4} width="4" height="30" rx="2" class="hp-now" />
              <rect x={at(SO_FAR) - 10} y={by - 6} width="20" height="34" rx="7" class="hp-mark" />
            </g>
            {say(0, at(NOW), 'Power now')}
            {say(1, at(SO_FAR), 'The step so far')}
            {say(2, at(EXAMPLE.low) + 5, 'The target range')}
            <Words x={0} y={KEYS + 6} lines={['What the tile tells you']} bold />
            {TONES.map(([t, words], i) => <g key={t}><rect x="2" y={KEYS + 18 + i * 28} width="30" height="20" rx="6" class={`hp-tone ${t}`} /><Words x={42} y={KEYS + 33 + i * 28} lines={[words]} /></g>)}
          </>
        );
      }}>
      In this example, power has jumped above the range for a moment, but the step as a whole is still inside it, so there is nothing to correct.
    </Picture>
  );
}

// ── 3. Effective Power beside the power of the moment ───────────────────────

/** Ten made-up minutes: easy riding, surges and moments without pedaling, second by second. */
const EXAMPLE_RIDE = ((): Array<{ watts: number; so: number }> => {
  const parts: Array<[number, number]> = [[60, 150], [25, 330], [35, 0], [70, 165], [20, 350], [50, 120], [90, 270], [30, 0], [60, 160], [30, 340], [40, 60], [90, 180]];
  const run = new PowerRun(), sums = noPower(), out: Array<{ watts: number; so: number }> = [];
  let t = 0;
  for (const [secs, w] of parts) for (let i = 0; i < secs; i++) {
    const watts = w ? Math.round(w + 14 * Math.sin(t / 3) + 9 * Math.sin(t / 1.7)) : 0;
    addWhole(sums, run.second(t++, watts)!);
    out.push({ watts, so: effectivePower(sums)! });
  }
  return out;
})();
function EffectivePower() {
  const last = EXAMPLE_RIDE[EXAMPLE_RIDE.length - 1].so;
  return (
    <Picture title="Example: ten minutes of uneven riding"
      says={`A chart of ten minutes. Power jumps between nothing and about 370 watts. Effective Power for the ride so far changes slowly and ends at ${Math.round(last)} watts.`}
      height={() => 262}
      draw={(W, H) => {
        const left = 32, right = W - 4, top = 52, foot = H - 40, x = (s: number) => left + (s / 600) * (right - left), y = (w: number) => foot - (w / 400) * (foot - top);
        const line = (of: (p: { watts: number; so: number }) => number) => EXAMPLE_RIDE.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(of(p)).toFixed(1)}`).join('');
        const key = (ky: number, color: string, width: number, words: string, faded?: boolean) => <><path d={`M2 ${ky - 4}h24`} stroke={color} stroke-width={width} stroke-opacity={faded ? 0.8 : 1} stroke-linecap="round" /><Words x={34} y={ky} lines={[words]} bold={!faded} /></>;
        return (
          <>
            {key(14, INK.second, 2, 'Your power at each moment', true)}{key(34, INK.main, 5, 'Effective Power so far')}
            {[0, 100, 200, 300, 400].map((w) => <g key={w}><path d={`M${left} ${y(w)}H${right}`} stroke={INK.line} stroke-dasharray={w ? '2 4' : undefined} /><Words x={left - 6} y={y(w) + 4} lines={[String(w)]} anchor="end" size={12} /></g>)}
            {[0, 5, 10].map((m) => <Words x={x(m * 60)} y={foot + 17} lines={[String(m)]} anchor={m === 10 ? 'end' : 'middle'} size={12} />)}
            <Words x={(left + right) / 2} y={foot + 34} lines={['Minutes']} anchor="middle" size={12} />
            <path d={line((p) => p.watts)} fill="none" stroke={INK.second} stroke-opacity=".8" stroke-width="1.4" stroke-linejoin="round" />
            <path d={line((p) => p.so)} fill="none" stroke={INK.card} stroke-width="8" stroke-opacity=".7" stroke-linejoin="round" />
            <path d={line((p) => p.so)} fill="none" stroke={INK.main} stroke-width="4" stroke-linejoin="round" stroke-linecap="round" />
            <Words x={right} y={y(last) + 24} lines={[`${Math.round(last)} W`]} anchor="end" bold size={15} halo />
          </>
        );
      }}>
      Power in watts, in a made-up example. Power jumps with every surge, and Effective Power moves slowly toward the one steady power that describes the whole ride.
    </Picture>
  );
}

// ── 4. The watch and the phone ──────────────────────────────────────────────

const PHONE_DOES = ['Records your ride and saves it', 'Reads your sensors and your position', 'Follows your route and your workout'];
const WATCH_DOES = ['Shows the ride on your wrist', 'Reads your heart rate', 'Has buttons for Lap, Pause and End'];
function WatchAndPhone() {
  const PIC = 78, side = (W: number) => W - PIC - 12, rows = (W: number, list: string[]) => list.map((t) => wrap(t, side(W) - 14));
  const tall = (W: number, list: string[]) => Math.max(112, 30 + rows(W, list).reduce((n, l) => n + l.length * 17 + 5, 0));
  const toWatch = (W: number) => wrap('To the watch: your numbers, the workout step and the next turn', W - 52), toPhone = (W: number) => wrap('To the phone: your heart rate, and the buttons you press', W - 52);
  /** The room between the two: each way's words, and space around them. */
  const between = (W: number) => 30 + (toWatch(W).length + toPhone(W).length) * 17 + 24;
  return (
    <Picture title="How the watch and the phone share the ride"
      says={`Your iPhone: ${PHONE_DOES.join('. ')}. Your Apple Watch: ${WATCH_DOES.join('. ')}. The phone sends the watch the ride's numbers, the workout step and the next turn. The watch sends the phone your heart rate and the buttons you press.`}
      height={(W) => tall(W, PHONE_DOES) + between(W) + tall(W, WATCH_DOES)}
      draw={(W) => {
        const a = tall(W, PHONE_DOES), b = a + between(W), c = tall(W, WATCH_DOES);
        const list = (top: number, name: string, does: string[]) => { let y = top + 38; return <><Words x={PIC + 12} y={top + 16} lines={[name]} bold size={15} />{rows(W, does).map((l) => { const at = y; y += l.length * 17 + 5; return <><circle cx={PIC + 15} cy={at - 4} r="2.5" fill={INK.main} /><Words x={PIC + 25} y={at} lines={l} /></>; })}</>; };
        return (
          <>
            <rect x="10" y={a / 2 - 52} width="58" height="104" rx="11" fill={INK.text} fill-opacity=".08" stroke={INK.text} stroke-width="2.5" />
            <text x="39" y={a / 2 + 2} text-anchor="middle" class="hp-num" font-size="28" fill={INK.text}>214</text><Words x={39} y={a / 2 + 18} lines={['watts']} anchor="middle" size={12} />
            {list(0, 'Your iPhone', PHONE_DOES)}
            <Arrow x1={20} x2={20} y1={a + 12} y2={b - 16} /><Words x={34} y={a + 28} lines={toWatch(W)} />
            <Arrow x1={W - 10} x2={W - 10} y1={b - 16} y2={a + 12} /><Words x={W - 24} y={b - 24 - (toPhone(W).length - 1) * 17} lines={toPhone(W)} anchor="end" />
            <path d={`M26 ${b + c / 2 - 34}l4 -18h18l4 18M26 ${b + c / 2 + 34}l4 18h18l4 -18`} fill={INK.text} fill-opacity=".08" stroke={INK.soft} stroke-width="1.8" stroke-linejoin="round" />
            <rect x="10" y={b + c / 2 - 34} width="58" height="68" rx="15" fill={INK.card} stroke={INK.text} stroke-width="2.5" /><rect x="68" y={b + c / 2 - 11} width="5" height="14" rx="2.5" fill={INK.text} />
            <text x="39" y={b + c / 2 + 4} text-anchor="middle" class="hp-num" font-size="26" fill={INK.text}>214</text><Words x={39} y={b + c / 2 + 20} lines={['watts']} anchor="middle" size={12} />
            {list(b, 'Your Apple Watch', WATCH_DOES)}
          </>
        );
      }}>
      The iPhone always records the ride, so it must come with you. The watch shows the ride and lets you control it.
    </Picture>
  );
}

const PICTURES: Record<PictureName, () => ComponentChildren> = { swipes: Swipes, stepSoFar: StepSoFar, effectivePower: EffectivePower, watch: WatchAndPhone };
export function HelpPicture({ name }: { name: PictureName }) { const P = PICTURES[name] as () => preact.JSX.Element; return <P />; }
