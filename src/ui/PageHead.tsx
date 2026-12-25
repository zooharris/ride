import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Mark } from './Brand';
import { Icon } from './icons';
import { BackLink, backLabel } from './BackLink';
import { canGoBack } from './router';

/**
 * On a phone the bar at the top has a "?" of its own, since Help is not among the buttons at the bottom; the page's was a
 * second one just beneath it. One is shown there now (25 Dec 2026): the bar's, which opens Help at the page's own section.
 * On a wider screen there is no bar, and the page's own is the one.
 */
let shown: { help?: string } = {};
const told = new Set<(h?: string) => void>();
/** The page now showing, until it goes. A page that goes after the next one has come leaves that one's in place. */
function showsHelp(help?: string): () => void {
  const mine = shown = { help };
  told.forEach((t) => t(help));
  return () => { if (shown !== mine) return; shown = {}; told.forEach((t) => t()); };
}
export function BarHelp() {
  const [help, setHelp] = useState(shown.help);
  useEffect(() => { setHelp(shown.help); told.add(setHelp); return () => { told.delete(setHelp); }; }, []);
  return <a href={help ? `#/help?s=${help}` : '#/help'} class="help-link" aria-label="Help"><Icon.help size={20} /></a>;
}

/**
 * The one header every screen uses: a small line above the title (the date,
 * a count, or the way back), the title, and the screen's actions on the right.
 * On a laptop it stays pinned while the page scrolls. `help` names the Help
 * section for the screen; a small "?" then opens Help at it.
 */
export function PageHead({ title, eyebrow, back, help, children }: {
  title: ComponentChildren;
  eyebrow?: ComponentChildren;
  /** The way back: `href` is where it goes when nothing is behind this page (a fresh tab); otherwise it returns to the page before. `onClick` (the builders' Cancel) decides for itself. */
  back?: { label: string; href?: string; onClick?: () => void };
  help?: string;
  children?: ComponentChildren;
}) {
  // Things pinned below the header (the ride page's map and readout) need its real height, which varies by page.
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => showsHelp(help), [help]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--sticky-top', window.matchMedia('(min-width: 700px)').matches ? `${Math.round(el.getBoundingClientRect().height)}px` : '0px');
    const ro = new ResizeObserver(set);
    ro.observe(el);
    addEventListener('resize', set);
    return () => { ro.disconnect(); removeEventListener('resize', set); };
  }, []);
  // The title sits straight on the page until the page scrolls under it; only then does it become a bar.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mark = () => el.classList.toggle('stuck', window.scrollY > 6);
    mark();
    addEventListener('scroll', mark, { passive: true });
    return () => removeEventListener('scroll', mark);
  }, []);
  // Every page has a Back, in the same place, whenever there is a page behind it (1 Dec 2026: only pages opened
  // from another carried one, small and grey, and a rider sent somewhere unexpected had to find the way round again).
  // It returns to the page left, as it was left: its open chart, period, filters and scroll.
  const way = back ?? (canGoBack() ? { label: 'Back', href: '#/today' } : undefined);
  return (
    <header class="page-head" ref={ref}>
      <div class="ph-title">
        {way
          ? (way.href ? <BackLink class="ph-back" fallback={way.href} label={backLabel(way.label)} /> : <button class="ph-back" onClick={way.onClick}>‹ {backLabel(way.label)}</button>)
          : eyebrow != null && <p class="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {way && eyebrow != null && <p class="eyebrow" style="margin-top:4px">{eyebrow}</p>}
      </div>
      {(children || help) && <div class={`ph-actions${children ? '' : ' only-help'}`}>{children}{help && <a class="icon-btn ph-help" href={`#/help?s=${help}`} aria-label="Help for this screen" title="Help for this screen"><Icon.help size={18} /></a>}</div>}
    </header>
  );
}

/** A designed empty state: the mark, one bold line, one explaining line, and at most one action. */
export function Empty({ title, children, action }: { title: string; children?: ComponentChildren; action?: ComponentChildren }) {
  return (
    <div class="empty">
      <span class="empty-mark"><Mark size={26} title="" mono /></span>
      <b>{title}</b>
      {children && <p class="small muted">{children}</p>}
      {action && <div style="margin-top:6px">{action}</div>}
    </div>
  );
}

/** A shimmering placeholder block while data loads. */
export function Skeleton({ h = 16, w = '100%', r }: { h?: number; w?: string | number; r?: number }) {
  return <div class="skeleton" style={`height:${h}px;width:${typeof w === 'number' ? `${w}px` : w}${r != null ? `;border-radius:${r}px` : ''}`} />;
}
