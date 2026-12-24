/** Small pieces every screen uses. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Family } from '../engine/fields';
import { hub } from '../hub';
import { NOT_KNOWN } from '../cycling/engine/known';

/** The Antogo logo, from the approved artwork: the reverse version on dark grounds, the standard one on white. */
export function Logo({ height, onDark }: { height: number; onDark?: boolean }) {
  const dark = onDark ?? hub.settings.theme !== 'day';
  return <img class="logo" src={dark ? './logo-dark.svg' : './logo-light.svg'} alt="Antogo" style={{ height: `${height}px`, width: `${Math.round(height * 4.37)}px` }} />;
}

/** The one way back on every page (Todd, 5 Dec): a large chevron, easy to hit while riding. */
export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return <button class="list-back" onClick={onClick} aria-label={label}><i class="chev left" /></button>;
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ComponentChildren }) {
  return (
    <div class="header">
      {onBack ? <BackButton onClick={onBack} /> : null}
      <h1>{title}</h1>
      <span class="header-right">{right}</span>
    </div>
  );
}

export const dateText = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const timeText = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * A number the rider types. What they are typing is held here, untouched, until they leave the box: the screens redraw
 * several times a second for live readings, and a box tied straight to the stored value would be put back mid-keystroke.
 * A valid number is kept as it is typed; anything else returns to the stored value when the box is left.
 */
export function NumberField({ label, value, unit, set, min, max, help }: { label: string; value: number; unit: string; set: (v: number) => void; min: number; max: number; help?: string }) {
  // A number not known (0) is an empty box that says so, never a figure to be left as it is (24 Dec).
  const words = (v: number) => (v > 0 ? String(v) : '');
  const [text, setText] = useState(words(value));
  const [bad, setBad] = useState(false);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setText(words(value)); }, [value]);
  const read = (t: string) => { const v = Number(t.replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max ? v : undefined; };
  return (
    <label class="field"><span>{label}</span>
      <div class="with-unit">
        <input type="text" inputMode="decimal" autocomplete="off" enterkeyhint="done" class={bad ? 'bad' : ''} value={text} placeholder={value > 0 ? '' : NOT_KNOWN}
          onFocus={(e) => { editing.current = true; (e.target as HTMLInputElement).select(); }}
          onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); const v = read(t); setBad(v == null && !(t.trim() === '' && !(value > 0))); if (v != null) set(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          onBlur={() => { editing.current = false; setBad(false); setText(words(read(text) ?? value)); }} />
        <i>{unit}</i>
      </div>
      {bad ? <small class="bad">Enter a number from {min} to {max}.</small> : help ? <small>{help}</small> : null}
    </label>
  );
}

/** One small picture for each group of fields: the same picture marks the group in the chooser and the field on the page. */
const GROUP_ICON: Record<Family, { d: string; solid?: boolean }> = {
  'Power': { d: 'M13 2L5 14h6l-1 8 8-12h-6z', solid: true },
  'Heart rate': { d: 'M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z', solid: true },
  'Speed': { d: 'M4 17a8 8 0 1 1 16 0M12 17l4-6' },
  'Cadence': { d: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14M12 12l5 5' },
  'Distance and time': { d: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8v4l3 2' },
  'Climbing': { d: 'M3 19l6-11 4 6 3-4 5 9z' },
  'Laps': { d: 'M6 21V4M6 5h11l-2 3.5 2 3.5H6' },
  'Workout': { d: 'M4 20V13M9 20V6M14 20V6M19 20v-7' },
  'Route': { d: 'M6 20V11a4 4 0 0 1 4-4h8M15 3l4 4-4 4' },
  'Weather': { d: 'M7 17a4.5 4.5 0 1 1 1-8.9A6 6 0 0 1 19.5 10 3.6 3.6 0 0 1 18 17z' },
  'Radar': { d: 'M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M5.5 13a9.5 9.5 0 0 1 13 0M2.5 9.5a14 14 0 0 1 19 0' },
  'Other': { d: 'M5 12h.01M12 12h.01M19 12h.01' },
};
export function GroupIcon({ family, size = 22 }: { family: Family; size?: number }) {
  const g = GROUP_ICON[family];
  return <svg class={`gicon g-${family.split(' ')[0].toLowerCase()}`} width={size} height={size} viewBox="0 0 24 24" fill={g.solid ? 'currentColor' : 'none'} stroke={g.solid ? 'none' : 'currentColor'} stroke-width={family === 'Other' ? 3.5 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={g.d} /></svg>;
}

/** Calls back when a finger rests on something for about half a second without moving off: the app's "press and hold". */
/** How long a finger must rest on a field before its chooser opens: long enough that a brush or a bump never opens it. */
export const HOLD_MS = 700;
/** A finger this far from where it landed (pixels) is a swipe, not a hold. */
export const HOLD_STILL_PX = 6;
/** After the pages move, no hold starts or fires for this long (milliseconds). */
export const HOLD_QUIET_MS = 500;
let quietUntil = 0;
const pending = new Set<() => void>();
// Fingers on the glass, counted for the whole screen, so a hold fires only while a finger is still down, even if the
// field it began on was drawn afresh in between (a redraw gives the field new handlers, and the old ones never hear
// the finger lift).
const fingersDown = new Set<number>();
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => fingersDown.add(e.pointerId), true);
  const up = (e: PointerEvent) => { fingersDown.delete(e.pointerId); if (!fingersDown.size) for (const stop of [...pending]) stop(); };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
}
/** Called whenever the pages slide or a swipe begins: every hold in progress is dropped, and none starts for a moment.
 *  (Once the pages slide, iOS stops telling a field the finger has moved, so a field cannot tell by itself.) */
export function cancelHolds(): void {
  quietUntil = Date.now() + HOLD_QUIET_MS;
  for (const stop of [...pending]) stop();
}
export function holdHandlers(onHold: () => void, ms = HOLD_MS) {
  let timer: number | undefined, x = 0, y = 0;
  const stop = () => { if (timer != null) { window.clearTimeout(timer); timer = undefined; } pending.delete(stop); };
  return {
    onPointerDown: (e: PointerEvent) => {
      stop(); x = e.clientX; y = e.clientY;
      if (Date.now() < quietUntil) return;
      pending.add(stop);
      timer = window.setTimeout(() => { timer = undefined; pending.delete(stop); if (Date.now() >= quietUntil && fingersDown.size) onHold(); }, ms);
    },
    onPointerMove: (e: PointerEvent) => { if (timer != null && Math.hypot(e.clientX - x, e.clientY - y) > HOLD_STILL_PX) stop(); },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e: Event) => e.preventDefault(),
  };
}
