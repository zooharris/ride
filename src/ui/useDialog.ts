import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';

/**
 * What every sheet, dialog and menu of the app does for a rider on a keyboard or a screen reader (25 Dec 2026):
 * Escape closes the one on top and nothing under it, and closing it, in any way, puts focus back on what opened it.
 * A dialog also takes focus as it opens and keeps Tab inside itself until it is closed. A menu leaves focus on its
 * button, whose next Tab stop is the menu.
 */
interface Open { opener: HTMLElement | null; under?: Open }
const stack: Open[] = [];

const STOPS = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';
const stopsIn = (box: HTMLElement): HTMLElement[] => Array.from(box.querySelectorAll<HTMLElement>(STOPS)).filter((e) => e.getClientRects().length > 0);

export function useDialog<T extends HTMLElement = HTMLDivElement>(close: () => void, open = true, kind: 'dialog' | 'menu' = 'dialog'): RefObject<T> {
  const box = useRef<T>(null);
  const closing = useRef(close);
  closing.current = close;
  // Before it is painted, so an Escape straight after opening it is never missed.
  useLayoutEffect(() => {
    if (!open) return;
    const at = document.activeElement as HTMLElement | null;
    // One opened from another (Replace, from a session's sheet) goes back to what opened the first.
    const under = stack[stack.length - 1];
    const mine: Open = { opener: at === document.body ? null : at, under };
    stack.push(mine);
    const el = box.current;
    if (kind === 'dialog' && el && !el.contains(at)) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || stack[stack.length - 1] !== mine) return;
      if (e.key === 'Escape') { e.preventDefault(); closing.current(); return; }
      const now = box.current;
      if (e.key !== 'Tab' || kind !== 'dialog' || !now) return;
      const stops = stopsIn(now), first = stops[0], last = stops[stops.length - 1], on = document.activeElement;
      if (!first) { e.preventDefault(); return; }
      if (!now.contains(on) || (e.shiftKey && (on === first || on === now))) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (!e.shiftKey && on === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      stack.splice(stack.indexOf(mine), 1);
      // Focus the rider has already put somewhere else is left there.
      const on = document.activeElement;
      if (on && on !== document.body && !el?.contains(on)) return;
      let to: Open | undefined = mine;
      while (to && !to.opener?.isConnected) to = to.under;
      to?.opener?.focus({ preventScroll: true });
    };
  }, [open, kind]);
  return box;
}
