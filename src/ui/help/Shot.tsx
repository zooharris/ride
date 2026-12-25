import { useEffect, useState } from 'preact/hooks';
import { appKind, thisDevice } from '../../shell';
import { platform } from '../../player/platform';
import { onThemeChange, resolvedTheme } from '../theme';
import { useDialog } from '../useDialog';

/**
 * A picture of the real app in Help (25 Nov 2026), in the version the rider has in front of them: the iPhone's
 * picture on an iPhone, the iPad's on an iPad, a computer's in the Mac app and in a browser on a computer. The
 * pictures are made from the app's own pages by `npm run help:shots` and kept in public/help; a test checks that
 * every picture Help asks for is there in all three versions. Each is made light and dark (22 Dec 2026), and the one
 * shown is the look the rider is in.
 */
export type ShotVersion = 'computer' | 'iphone' | 'ipad';
export const SHOT_VERSIONS: ShotVersion[] = ['computer', 'iphone', 'ipad'];
export type ShotLook = 'light' | 'dark';
export const SHOT_LOOKS: ShotLook[] = ['light', 'dark'];

/** Every picture Help uses, by name. */
export const SHOTS = ['welcome', 'setup-you', 'today', 'plan-new', 'plan', 'calendar', 'library', 'workout', 'send', 'player-devices', 'device-boxes', 'choose-device', 'riding', 'ride-summary', 'activities', 'activity', 'progress', 'insights', 'lab', 'settings', 'settings-intervals', 'settings-devices', 'restore', 'other-devices', 'garmin-key', 'check', 'map', 'numbers', 'export', 'coach', 'coach-key', 'sources', 'cockpit'] as const;
export type ShotName = typeof SHOTS[number];

export function shotVersion(): ShotVersion {
  if (appKind() === 'ios') return thisDevice() === 'this iPad' ? 'ipad' : 'iphone';
  if (appKind() === 'mac') return 'computer';
  const p = platform();
  return p === 'iphone' || p === 'android' ? 'iphone' : p === 'ipad' ? 'ipad' : 'computer';
}
/** The look the rider is in, followed as it changes: Settings, or the device's own light and dark. */
export function useLook(): ShotLook {
  const [look, setLook] = useState<ShotLook>(resolvedTheme);
  useEffect(() => { setLook(resolvedTheme()); return onThemeChange(setLook); }, []);
  return look;
}
/** A picture's file: public/help/<name>-<version>-<look>.webp. */
export const shotFile = (name: ShotName, v: ShotVersion, look: ShotLook) => `${name}-${v}-${look}.webp`;
export const shotSrc = (name: ShotName, look: ShotLook) => `${import.meta.env.BASE_URL}help/${shotFile(name, shotVersion(), look)}`;
const ON: Record<ShotVersion, string> = { computer: 'on a computer', iphone: 'on an iPhone', ipad: 'on an iPad' };

export function Shot({ name, alt, caption }: { name: ShotName; alt: string; caption?: string }) {
  const v = shotVersion(), look = useLook();
  const [big, setBig] = useState(false);
  const box = useDialog(() => setBig(false), big);
  const src = shotSrc(name, look);
  const label = `${alt}, ${ON[v]}`;
  return (
    <figure class={`help-shot v-${v}`}>
      <button type="button" class="help-shot-open" aria-label={`${label}. Show larger`} onClick={() => setBig(true)}>
        <img src={src} alt={label} loading="lazy" decoding="async" />
      </button>
      {caption && <figcaption>{caption}</figcaption>}
      {big && (
        <div class="help-shot-big" ref={box} role="dialog" aria-modal="true" aria-label={label} onClick={() => setBig(false)}>
          <img src={src} alt={label} />
          <button type="button" class="btn sm" onClick={() => setBig(false)}>Close</button>
        </div>
      )}
    </figure>
  );
}
