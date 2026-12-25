import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { COPIES_WORDS } from '../dataWords';

/**
 * The parts the connections pages are built from (11 Dec 2026, boards 1 to 9): a row with its icon, name, "i",
 * one plain line, its state in words and one action; numbered sections; the promise; a step of a setup; a switch.
 * Drawn in the app's own look (styles: the .cx- rules in global.css).
 */

/** How a route reaches Antogo Cockpit (23 Dec 2026): Antogo sends none; Cockpit reads the .gpx and .tcx files the rider puts in the folder. */
export const ROUTES_WORDS = 'Antogo does not send routes. To add one, put its .gpx or .tcx file in a folder named “routes” inside your Antogo folder.';

const PATHS: Record<string, ComponentChildren> = {
  maker: <><path d="M12 3v10m0 0l-4-4m4 4l4-4" /><rect x="4" y="15" width="16" height="6" rx="2" /></>,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />,
  link: <><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></>,
  file: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></>,
  watch: <><rect x="7" y="6" width="10" height="12" rx="3" /><path d="M9 6V3h6v3M9 18v3h6v-3M12 10v2.5l1.5 1" /></>,
  folder: <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
  coach: <><path d="M5 5h14v10H10l-5 4z" /><path d="M9 9h6M9 12h4" /></>,
  sources: <><path d="M4 7h10M4 12h16M4 17h7" /><circle cx="17" cy="7" r="2" /><circle cx="14" cy="17" r="2" /></>,
  cockpit: <><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M10 8h4M10 12h4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chev: <path d="M9 6l6 6-6 6" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></>,
};
export type CxIcon = keyof typeof PATHS;

export function Glyph({ name, size = 20, class: cls }: { name: CxIcon; size?: number; class?: string }) {
  return <svg class={cls} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="flex:none">{PATHS[name]}</svg>;
}
export const Tile = ({ name }: { name: CxIcon }) => <span class="cx-tile"><Glyph name={name} size={21} /></span>;

/** A state in words, with a dot: on (green), off (grey) or attention (the accent). */
export function Pill({ kind = 'off', children }: { kind?: 'on' | 'off' | 'acc' | 'warn'; children: ComponentChildren }) {
  return <span class={`cx-pill ${kind}`}><span class="cx-dot" aria-hidden="true" />{children}</span>;
}

/** The "i" beside a name: opens a short explanation in place, and closes it again. */
export function Info({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return <button type="button" class={`cx-i${open ? ' on' : ''}`} aria-label={`What is ${label.replace(/^Your /, 'your ')}?`} aria-expanded={open} onClick={onToggle} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); onToggle(); } }}>i</button>;
}
export function Explain({ title, children }: { title: string; children: ComponentChildren }) {
  return <div class="cx-pop" role="note"><b>{title}</b><span>{children}</span></div>;
}

/** One connection on the hub: icon, name with its "i", one line, its state, one action; the explanation opens below. */
export function Row({ icon, name, what, explain, state, action, href, last }: { icon: CxIcon; name: string; what: ComponentChildren; explain: ComponentChildren; state?: ComponentChildren; action?: ComponentChildren; href?: string; last?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div class={`cx-row${last ? ' last' : ''}`}>
      <div class="cx-row-main">
        <Tile name={icon} />
        <div class="cx-row-text">
          <div class="cx-row-name">{href ? <a href={href}>{name}</a> : <span>{name}</span>}<Info label={name} open={open} onToggle={() => setOpen(!open)} /></div>
          <span class="cx-row-what">{what}</span>
        </div>
        {(state || action) && <div class="cx-row-end">{state}{action}</div>}
      </div>
      {open && <Explain title={`What is ${name.replace(/^Your /, 'your ')}?`}>{explain}</Explain>}
    </div>
  );
}

/** A numbered section of the hub. */
export function Section({ n, title, caption, children, id }: { n?: number; title: string; caption: ComponentChildren; children: ComponentChildren; id?: string }) {
  return (
    <section class="cx-sec" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div class="cx-sec-head">{n != null && <span class="cx-num" aria-hidden="true">{n}</span>}<h2 id={id ? `${id}-h` : undefined}>{title}</h2></div>
      <p class="cx-cap">{caption}</p>
      {children}
    </section>
  );
}

/** "Your data stays yours." */
export function Promise_({ short }: { short?: boolean }) {
  return (
    <div class="cx-promise"><Glyph name="lock" size={18} class="cx-good" />
      <span><b>Your data stays yours.</b> {short ? 'Antogo, the company, never receives it.' : `It lives on your devices. ${COPIES_WORDS} Your device talks to each service directly. Antogo, the company, never receives it.`}</span>
    </div>
  );
}

/** A card with a title. */
export function Card({ title, children, class: cls }: { title: ComponentChildren; children: ComponentChildren; class?: string }) {
  return <section class={`cx-card${cls ? ` ${cls}` : ''}`}><h2>{title}</h2>{children}</section>;
}
/** A list with a tick before each line. */
export function Ticks({ items }: { items: ComponentChildren[] }) {
  return <ul class="cx-ticks">{items.map((t, i) => <li key={i}><Glyph name="check" size={17} class="cx-good" /><span>{t}</span></li>)}</ul>;
}

/** One numbered step of a setup: done (a tick) or to do (its number). */
export function Step({ n, title, done, children, last }: { n: number; title: string; done: boolean; children: ComponentChildren; last?: boolean }) {
  return (
    <div class={`cx-step${last ? ' last' : ''}`}>
      <span class={`cx-mark${done ? ' done' : ''}`} aria-label={done ? 'Done' : `Step ${n}`}>{done ? <Glyph name="check" size={15} /> : n}</span>
      <div class="cx-step-body"><span class="cx-step-title">{n}. {title}</span>{children}</div>
    </div>
  );
}

/** A switch that says what it does, for a rider and a screen reader alike. */
export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} class={`cx-switch${on ? ' on' : ''}`} disabled={disabled} onClick={() => onChange(!on)}>
      <span class="cx-knob" aria-hidden="true" />
    </button>
  );
}

/** The way back to the hub, and the page's own head, as the boards draw them. */
export function Crumbs({ parts }: { parts: Array<{ label: string; href?: string }> }) {
  return (
    <nav class="cx-crumbs" aria-label="Where you are">
      {parts.map((p, i) => <span key={i}>{i > 0 && <span class="cx-sep" aria-hidden="true">›</span>}{p.href && i < parts.length - 1 ? <a href={p.href}>{p.label}</a> : <span aria-current={i === parts.length - 1 ? 'page' : undefined}>{p.label}</span>}</span>)}
    </nav>
  );
}

export const HUB = '#/settings/connections';
