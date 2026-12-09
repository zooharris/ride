/**
 * The small picture of a route over the map, for the Routes list: the map's quiet thumbnail use (no names, faded
 * streets), with the route drawn by the same line rule as every other map (src/map/style.ts). Made once, off screen,
 * when the phone has a connection, and kept with the route; with none, the list shows the route's line alone and the
 * picture is made later.
 */
import maplibregl from 'maplibre-gl';
import type { Route } from '../engine/route';
import { LINE_PX, MAP_STYLE_VERSION, ROUTE_INK, lineWidth, mapStyle, type MapTheme } from '../map/style';
import { saveRoute } from '../store/db';

const W = 240, H = 160, WAIT_MS = 12000;

/** A picture of the route over the map as a JPEG data URL, or undefined when the map could not be fetched. */
export function routePicture(r: Route, theme: MapTheme): Promise<string | undefined> {
  return new Promise((done) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { done(undefined); return; }
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;left:-${W * 3}px;top:0;width:${W}px;height:${H}px;pointer-events:none;`;
    document.body.appendChild(box);
    let failed = false, over = false, m: maplibregl.Map | undefined;
    const finish = (url: string | undefined) => { if (over) return; over = true; try { m?.remove(); } catch { /* gone */ } box.remove(); done(url); };
    try {
      m = new maplibregl.Map({ container: box, style: mapStyle(theme, { thumb: true }), interactive: false, attributionControl: false, fadeDuration: 0, preserveDrawingBuffer: true, center: [r.lon[0], r.lat[0]], zoom: 11 } as maplibregl.MapOptions);
    } catch { finish(undefined); return; }
    m.on('error', () => { failed = true; });
    m.on('style.load', () => {
      const step = Math.max(1, Math.floor(r.lat.length / 300));
      const coords = r.lat.filter((_, i) => i % step === 0).map((la, j) => [r.lon[j * step], la]);
      m!.addSource('r', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } });
      m!.addLayer({ id: 'r-edge', type: 'line', source: 'r', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE_INK[theme].edge, 'line-width': lineWidth(LINE_PX.routeEdge) } });
      m!.addLayer({ id: 'r', type: 'line', source: 'r', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE_INK[theme].route, 'line-width': lineWidth(LINE_PX.route) } });
      const b = new maplibregl.LngLatBounds();
      for (const c of coords) b.extend(c as [number, number]);
      m!.fitBounds(b, { padding: 18, animate: false });
      m!.once('idle', () => {
        if (failed) { finish(undefined); return; }
        try { finish(m!.getCanvas().toDataURL('image/jpeg', 0.78)); } catch { finish(undefined); }
      });
    });
    window.setTimeout(() => finish(undefined), WAIT_MS);
  });
}

let working = false;
/** Make the missing pictures, one route at a time; each is saved as it is made. Calls `made` after each. */
export async function makeMissingPictures(routes: Route[], theme: MapTheme, made: () => void): Promise<void> {
  if (working) return;
  working = true;
  try {
    for (const r of routes) {
      if (r.thumb && r.thumbTheme === theme && r.thumbStyle === MAP_STYLE_VERSION) continue;
      const url = await routePicture(r, theme);
      if (!url) break; // no connection, or the map would not come: try again another time
      await saveRoute({ ...r, thumb: url, thumbTheme: theme, thumbStyle: MAP_STYLE_VERSION });
      made();
    }
  } finally { working = false; }
}
