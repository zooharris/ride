/**
 * The room kept clear at each side of a phone held sideways, measured rather than assumed (29 Nov 2026).
 *
 * The page keeps clear of the notch by the figure the device reports for each side. In the iPhone app, and as a
 * home-screen web app, the page runs edge to edge and that figure is exactly what is needed. In Safari on an iPhone
 * held sideways it is not: Safari already moves the page clear of the notch itself and still reports the figure, so
 * the page allowed for the notch a second time and an empty band a notch wide stood beside the menu (Todd's
 * screenshot of 29 Nov: page starting 62 points in, menu another 60 beyond). No check on the build machine can show
 * this, because only a real iPhone's Safari does it.
 *
 * So the window is measured: where it is narrower than the screen is long, the browser has taken that much away
 * itself, and that much is taken off what the page allows on the notch's side. Where the window is as wide as the
 * screen (the app, the home-screen web app), nothing changes.
 */
export interface SideFacts {
  /** What the device reports for each side, in CSS pixels. */
  envL: number; envR: number;
  /** The window's width, and the screen's longer side, in CSS pixels. */
  inner: number; long: number;
  /** How the screen is turned: 90 puts the top of the phone (the notch) on the left, 270 on the right. */
  angle: number;
}

/** The side room the page should still keep, or null to use what the device reports unchanged. */
export function sideRoom(f: SideFacts): { l: number; r: number } | null {
  if (f.envL + f.envR <= 0) return null;                       // upright, or a screen with no notch: nothing to correct
  const taken = Math.round(f.long - f.inner);
  if (!(taken >= 20)) return null;                              // the page runs edge to edge: the reported figures are right
  const a = ((f.angle % 360) + 360) % 360;
  if (a !== 90 && a !== 270) return null;                       // not known which side the notch is on: leave it alone
  const less = (v: number) => Math.max(0, Math.round(v - taken));
  return a === 90 ? { l: less(f.envL), r: f.envR } : { l: f.envL, r: less(f.envR) };
}

/** The facts as this browser gives them. */
export function sideFacts(): SideFacts {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe), envL = parseFloat(cs.paddingLeft) || 0, envR = parseFloat(cs.paddingRight) || 0;
  probe.remove();
  const angle = typeof screen.orientation?.angle === 'number' ? screen.orientation.angle : Number((window as unknown as { orientation?: number }).orientation ?? 0);
  return { envL, envR, inner: window.innerWidth, long: Math.max(screen.width, screen.height), angle };
}

/** One line for Settings, so a screenshot of it says exactly what a device reports. */
export function sideReport(): string {
  const f = sideFacts(), r = sideRoom(f);
  return `window ${window.innerWidth} by ${window.innerHeight}, screen ${screen.width} by ${screen.height}, turned ${f.angle}°, side room reported ${Math.round(f.envL)} and ${Math.round(f.envR)}, kept ${r ? `${r.l} and ${r.r}` : 'as reported'}`;
}

/** Keeps --safe-l and --safe-r right as the phone is turned and the window changes. */
export function watchSides(): void {
  const set = () => {
    const r = sideRoom(sideFacts()), s = document.documentElement.style;
    if (r) { s.setProperty('--safe-l', `${r.l}px`); s.setProperty('--safe-r', `${r.r}px`); }
    else { s.removeProperty('--safe-l'); s.removeProperty('--safe-r'); }
  };
  set();
  window.addEventListener('resize', set);
  window.addEventListener('orientationchange', () => { set(); setTimeout(set, 350); });
  screen.orientation?.addEventListener?.('change', () => { set(); setTimeout(set, 350); });
}
