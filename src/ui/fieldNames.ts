/**
 * The words above a box name it for a screen reader (25 Dec 2026). A field is drawn as its label, then its box or its row of
 * buttons, and the two were not tied together: a screen reader read "edit text, 255" and not "FTP (watts)". Each field
 * is tied as it is drawn. One that already has a name (its own aria-label, or a label that says which box it is for)
 * is left as it is.
 */
let n = 0;

function tie(label: HTMLLabelElement): void {
  if (label.htmlFor || label.dataset.tied || label.querySelector('input, select, textarea')) return;
  const field = label.parentElement!;
  const box = field.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, .seg, .chips, .goal-kinds, .effort-chips');
  if (!box) return;
  label.dataset.tied = '1';
  if (box.hasAttribute('aria-label') || box.hasAttribute('aria-labelledby') || (box as HTMLInputElement).labels?.length) return;
  if (!box.matches('input, select, textarea')) { if (box.hasAttribute('role')) return; box.setAttribute('role', 'group'); }
  label.id ||= `field-name-${++n}`;
  box.setAttribute('aria-labelledby', label.id);
}

export function nameFields(): void {
  const all = () => document.querySelectorAll<HTMLLabelElement>('.field > label:not([for]):not([data-tied]), .goal-box > label:not([for]):not([data-tied])').forEach(tie);
  let due = 0;
  new MutationObserver(() => { if (!due) due = requestAnimationFrame(() => { due = 0; all(); }); }).observe(document.body, { childList: true, subtree: true });
  all();
}
