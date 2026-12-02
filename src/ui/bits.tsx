/** Small pieces every screen uses. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { hub } from '../hub';

/** The Antogo logo, from the approved artwork: the reverse version on dark grounds, the standard one on white. */
export function Logo({ height, onDark }: { height: number; onDark?: boolean }) {
  const dark = onDark ?? hub.settings.theme !== 'day';
  return <img class="logo" src={dark ? './logo-dark.svg' : './logo-light.svg'} alt="Antogo" style={{ height: `${height}px`, width: `${Math.round(height * 4.37)}px` }} />;
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ComponentChildren }) {
  return (
    <div class="header">
      {onBack ? <button class="back" onClick={onBack} aria-label="Back">‹ Back</button> : <span class="back" />}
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
  const [text, setText] = useState(String(value));
  const [bad, setBad] = useState(false);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setText(String(value)); }, [value]);
  const read = (t: string) => { const v = Number(t.replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max ? v : undefined; };
  return (
    <label class="field"><span>{label}</span>
      <div class="with-unit">
        <input type="text" inputMode="decimal" autocomplete="off" enterkeyhint="done" class={bad ? 'bad' : ''} value={text}
          onFocus={(e) => { editing.current = true; (e.target as HTMLInputElement).select(); }}
          onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); const v = read(t); setBad(v == null); if (v != null) set(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          onBlur={() => { editing.current = false; setBad(false); setText(String(read(text) ?? value)); }} />
        <i>{unit}</i>
      </div>
      {bad ? <small class="bad">Enter a number from {min} to {max}.</small> : help ? <small>{help}</small> : null}
    </label>
  );
}
