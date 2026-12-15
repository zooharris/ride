/**
 * The one pull-down away from the ride pages (board 265, 6 Dec): a swipe down from the middle of Home or Menu
 * opens the same panel as on a ride page, with Help in place of Lock. A screen whose content scrolls keeps its swipe
 * for scrolling, so the panel opens only where the screen does not scroll.
 */
import { useEffect, useState } from 'preact/hooks';
import { CameraSettings, TopMenu } from './RideMenus';
import { MIDDLE_BAND, SHEET_SWIPE } from './Ride';

export function PullDown({ eachLight, help }: { eachLight: () => void; help: () => void }) {
  const [open, setOpen] = useState(false);
  const [cam, setCam] = useState(false);
  useEffect(() => {
    let from: { x: number; y: number; ok: boolean } | undefined;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) { from = undefined; return; }
      const t = e.touches[0], h = window.innerHeight;
      const scr = document.querySelector('.screen');
      const scrolls = !!scr && scr.scrollHeight > scr.clientHeight + 1;
      const inside = e.target instanceof Element && e.target.closest('input, textarea, .rm-back, .sheet-back');
      from = { x: t.clientX, y: t.clientY, ok: !scrolls && !inside && t.clientY >= h * MIDDLE_BAND[0] && t.clientY <= h * MIDDLE_BAND[1] };
    };
    const end = (e: TouchEvent) => {
      const f = from; from = undefined;
      const t = e.changedTouches[0];
      if (!f || !f.ok || !t) return;
      const dx = t.clientX - f.x, dy = t.clientY - f.y;
      if (dy > SHEET_SWIPE.minPx && dy > Math.abs(dx) * SHEET_SWIPE.steepness) setOpen(true);
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchend', end); };
  }, []);
  if (cam) return <div class="overlay-screen"><CameraSettings back={() => { setCam(false); setOpen(true); }} /></div>;
  return open ? <TopMenu close={() => setOpen(false)} eachLight={() => { setOpen(false); eachLight(); }} camera={() => { setOpen(false); setCam(true); }} help={help} /> : null;
}
