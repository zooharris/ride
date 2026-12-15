/**
 * The pieces the swipe-down menu and the Devices screen are built from (brief of 14 Dec, 10:50 pm; sheet AC, option A):
 *  - tabs that are words, not buttons: the chosen one is white with a white mark on top and is joined to a lighter
 *    panel holding everything it governs (a folder tab);
 *  - one button height everywhere, buttons in a row of equal width; yellow means only "on or chosen", red fill only "stop";
 *  - on/off settings are switches (yellow when on); rows that take you elsewhere are a plain line with an arrow.
 */
import type { ComponentChildren } from 'preact';
import { TapButton } from './RideMenus';

/** Tabs joined to their panel. `mark` adds something after a tab's word (the camera's recording dot). */
export function Tabs<T extends string>({ tabs, names, on, pick, mark, children, scroll }: { tabs: T[]; names: Record<T, string>; on: T; pick: (t: T) => void; mark?: Partial<Record<T, ComponentChildren>>; children: ComponentChildren; /** The panel scrolls when it must (Devices). */ scroll?: boolean }) {
  const i = tabs.indexOf(on), pos = i <= 0 ? 'pf' : i === tabs.length - 1 ? 'pl' : 'pm';
  return (
    <div class={`tz-tb${scroll ? ' scroll' : ''}`}>
      <div class="tz-tabs" role="tablist">
        {tabs.map((t) => <TapButton cls={t === on ? 'cur' : ''} label={undefined} onTap={() => pick(t)} role="tab" selected={t === on}>{names[t]}{mark?.[t] ?? null}</TapButton>)}
      </div>
      <div class={`tz-panel ${pos}`} role="tabpanel">{children}</div>
    </div>
  );
}

/** A row of equal buttons (or switches): one to five across. Light modes use `cols` 3, a fixed grid. */
export const Row = ({ n, cols, children }: { n: number; cols?: number; children: ComponentChildren }) => <div class={`tz-g g${cols ?? Math.min(5, Math.max(1, n))}`}>{children}</div>;
/** A button: yellow when on or chosen, red when it stops something. */
export const Btn = ({ on, stop, onTap, label, children }: { on?: boolean; stop?: boolean; onTap: () => void; label?: string; children: ComponentChildren }) => (
  <TapButton cls={`tz-b${on ? ' on' : ''}${stop ? ' stop' : ''}`} label={label} pressed={on} onTap={onTap}>{children}</TapButton>
);
/** An on/off setting: its name at the left and a switch at the right, yellow when on. */
export const Switch = ({ name, on, flip }: { name: string; on: boolean; flip: () => void }) => (
  <TapButton cls="tz-b st" checked={on} onTap={flip}><span>{name}</span><i class={`sw2${on ? ' on' : ''}`} aria-hidden="true" /></TapButton>
);
/** A row that takes you elsewhere: the words at the left, an arrow at the right, above a thin rule. */
export const Go = ({ name, onTap }: { name: string; onTap: () => void }) => (
  <TapButton cls="tz-lk" onTap={onTap}><span>{name}</span><i aria-hidden="true">›</i></TapButton>
);
/** A small caption (LOOK, LIGHT SETS…), with a word at its right when there is one. */
export const Cap = ({ text, right }: { text: string; right?: ComponentChildren }) => <div class="tz-cap"><span>{text}</span>{right ? <span class="tz-cap-r">{right}</span> : null}</div>;
/** The camera's recording mark: a red dot with a white ring. Always beside a word ("Camera", "Recording"). */
export const RecDot = () => <i class="tz-dot" aria-hidden="true" />;
