import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/**
 * A Settings section folded to its title and one line of current state; tap to
 * open. The content stays mounted while folded, so anything running inside
 * (a history load, a sync) carries on and nothing typed is lost.
 */
export function Fold({ title, summary, children, later, startOpen }: { title: string; summary?: ComponentChildren; children: ComponentChildren; later?: ComponentChildren; /** Open from the start: a link came here for this section. */ startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  // `later` is made only once the fold has been opened (13 Nov 2026): what it reads from a service is read then, not on every visit.
  const [seen, setSeen] = useState(!!startOpen);
  return (
    <section class="section">
      <h2>
        <button class="fold-head" onClick={() => { setOpen(!open); setSeen(true); }} aria-expanded={open}>
          <span class="chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
          <span>{title}</span>
          {!open && summary != null && <span class="fold-sum muted small">{summary}</span>}
        </button>
      </h2>
      <div style={open ? '' : 'display:none'}>{children}{seen && later}</div>
    </section>
  );
}
