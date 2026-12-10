import { useEffect, useState } from 'preact/hooks';
import { mapLook, type MapTheme } from '../map/look';
import { onThemeChange, resolvedTheme } from './theme';

/** The map's look for Antogo's look now (Day by day, Night by night), kept current as the look changes. */
export function useMapLook(): MapTheme {
  const [look, setLook] = useState<MapTheme>(() => mapLook(resolvedTheme()));
  useEffect(() => { setLook(mapLook(resolvedTheme())); return onThemeChange((t) => setLook(mapLook(t))); }, []);
  return look;
}
