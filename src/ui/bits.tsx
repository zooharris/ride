/** Small pieces every screen uses. */
import type { ComponentChildren } from 'preact';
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
