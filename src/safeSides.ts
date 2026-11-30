/**
 * The room kept clear at each side of a phone held sideways (29 Nov 2026).
 *
 * The page keeps clear of the notch by the figure the device reports for each side. In the iPhone app, and as a
 * home-screen web app, the page runs edge to edge and that figure is exactly what is needed. In a Safari tab on an
 * iPhone held sideways it is not: Safari already moves the page clear of the notch itself and still reports the
 * figure, so the page allowed for the notch a second time and an empty band a notch wide stood beside the menu
 * (Todd's screenshot of 29 Nov: page starting 62 points in, menu another 60 beyond).
 *
 * The first cure measured the window after the turn and corrected. It worked, but late: the page drew with the band
 * and then stretched, a second step anyone could see. So the answer is now settled before the turn. Whether this is
 * a Safari tab is known when the page loads, and what Safari does there does not change from one turn to the next:
 * the moment the turn is announced, before the new width is even reported, the notch side's allowance is dropped.
 * The measurement still runs once the turn is over, as a check only. If it finds the page running edge to edge after
 * all (an older iPhone's Safari), the allowance is put back and that is remembered, so the phone is never guessed
 * wrong twice.
 */
export interface SideFacts {
  /** What the device reports for each side, in CSS pixels. */
  envL: number; envR: number;
  /** The window's width, and the screen's longer side, in CSS pixels. */
  inner: number; long: number;
  /** How the screen is turned: 90 puts the top of the phone (the notch) on the left, 270 on the right. */
  angle: number;
}

const turned = (angle: number) => ((angle % 360) + 360) % 360;

/** By measurement: the side room the page should still keep, or null to use what the device reports unchanged. */
export function sideRoom(f: SideFacts): { l: number; r: number } | null {
  if (f.envL + f.envR <= 0) return null;                       // upright, or a screen with no notch: nothing to correct
  const taken = Math.round(f.long - f.inner);
  if (!(taken >= 20)) return null;                              // the page runs edge to edge: the reported figures are right
  const a = turned(f.angle);
  if (a !== 90 && a !== 270) return null;                       // not known which side the notch is on: leave it alone
  const less = (v: number) => Math.max(0, Math.round(v - taken));
  return a === 90 ? { l: less(f.envL), r: f.envR } : { l: f.envL, r: less(f.envR) };
}

/**
 * Before any measurement: which side's allowance to drop the moment the phone is turned. Only in a Safari tab on an
 * iPhone, and not on a phone already found to run the page edge to edge there.
 */
export function sideAhead(o: { tab: boolean; angle: number; known?: 'clear' | 'edge' }): 'l' | 'r' | null {
  if (!o.tab || o.known === 'edge') return null;
  const a = turned(o.angle);
  return a === 90 ? 'l' : a === 270 ? 'r' : null;
}

/** After the turn: what the measurement says about a Safari tab on this phone, or nothing while it cannot tell. */
export function sideFound(f: SideFacts): 'clear' | 'edge' | undefined {
  const a = turned(f.angle);
  if (a !== 90 && a !== 270) return undefined;
  if (f.inner <= Math.min(screenShort(f), f.long - 1) && f.inner < f.long * 0.7) return undefined;   // the window has not turned yet
  return f.long - f.inner >= 20 ? 'clear' : 'edge';
}
const screenShort = (f: SideFacts) => f.long * 0.6;

const angleNow = () => (typeof screen.orientation?.angle === 'number' ? screen.orientation.angle : Number((window as unknown as { orientation?: number }).orientation ?? 0));

/** The facts as this browser gives them. */
export function sideFacts(): SideFacts {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe), envL = parseFloat(cs.paddingLeft) || 0, envR = parseFloat(cs.paddingRight) || 0;
  probe.remove();
  return { envL, envR, inner: window.innerWidth, long: Math.max(screen.width, screen.height), angle: angleNow() };
}

const KNOWN = 'antogo-safari-sides';
const known = (): 'clear' | 'edge' | undefined => { try { const v = localStorage.getItem(KNOWN); return v === 'clear' || v === 'edge' ? v : undefined; } catch { return undefined; } };

/** A Safari tab on an iPhone: not the iPhone app, and not the page opened from the home screen. */
export function inSafariTab(): boolean {
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.Capacitor?.isNativePlatform?.()) return false;
  if ((navigator as unknown as { standalone?: boolean }).standalone || window.matchMedia?.('(display-mode: standalone)').matches) return false;
  return /iPhone|iPod/.test(navigator.userAgent);
}

/** One line for Settings, so a screenshot of it says exactly what a device reports. */
export function sideReport(): string {
  const f = sideFacts(), cs = getComputedStyle(document.documentElement);
  return `window ${window.innerWidth} by ${window.innerHeight}, screen ${screen.width} by ${screen.height}, turned ${f.angle}°, ${inSafariTab() ? `a Safari tab (${known() ?? 'not yet checked'})` : 'not a Safari tab'}, side room reported ${Math.round(f.envL)} and ${Math.round(f.envR)}, kept ${cs.getPropertyValue('--safe-l').trim() || '0'} and ${cs.getPropertyValue('--safe-r').trim() || '0'}`;
}

/** Keeps --safe-l and --safe-r right as the phone is turned and the window changes. */
export function watchSides(): void {
  const s = document.documentElement.style, tab = inSafariTab();
  const put = (l: string | null, r: string | null) => { if (l == null) s.removeProperty('--safe-l'); else s.setProperty('--safe-l', l); if (r == null) s.removeProperty('--safe-r'); else s.setProperty('--safe-r', r); };
  // The moment the turn is announced: settled from what is already known, with nothing measured.
  const ahead = () => {
    const side = sideAhead({ tab, angle: angleNow(), known: known() });
    if (side) put(side === 'l' ? '0px' : null, side === 'r' ? '0px' : null);
    else if (tab && known() !== 'edge') put(null, null);
    else measured();
  };
  // By measurement: everywhere but a Safari tab, and a Safari tab found to run edge to edge.
  const measured = () => { const r = sideRoom(sideFacts()); if (r) put(`${r.l}px`, `${r.r}px`); else put(null, null); };
  // Once the turn is over: the check. It changes something only where the answer settled ahead was wrong.
  let timer = 0;
  const check = () => {
    if (!tab) { measured(); return; }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const found = sideFound(sideFacts());
      if (found && found !== known()) { try { localStorage.setItem(KNOWN, found); } catch { /* private browsing: decided afresh each time */ } ahead(); }
    }, 600);
  };
  ahead();
  check();
  window.addEventListener('orientationchange', () => { ahead(); check(); });
  screen.orientation?.addEventListener?.('change', () => { ahead(); check(); });
  window.matchMedia?.('(orientation: landscape)').addEventListener?.('change', () => { ahead(); check(); });
  window.addEventListener('resize', check);
}
