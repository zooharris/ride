import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import type { Sample } from './ActivityCharts';
import { FIRST_NAME_LAYER, LINE_PX, ROUTE_INK, lineWidth } from '../cockpit/map/style';
import { antogoStyle, canDrawMaps, mapEngine, type MapTheme } from '../map/look';
import { boundsOf, placeIn } from '../map/frame';
import { useMapLook } from './useMapLook';

/** How long the map may take to come before the page says it could not be reached (ms). The ride's line shows meanwhile. */
const MAP_WAIT_MS = 12000;
/** Room kept around the ride when the map opens (points); more at the foot, where the credit sits, so it never covers the line. */
const FIT_PAD = { top: 24, left: 24, right: 52, bottom: 40 };
/** How near the pointer must be to the ride's line to pick a point on it (points): moving, and tapping. */
const NEAR_MOVE = 14, NEAR_TAP = 28;

type Pt = { i: number; lat: number; lng: number };
const lineOf = (pts: Pt[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: pts.map((p) => [p.lng, p.lat]) } });

/**
 * The ride on its map (9 Dec 2026): Antogo Cockpit's vibrant map from OpenFreeMap's tiles, drawn by MapLibre: street
 * names, buildings and landmarks, main roads named from further out, Day by day and Night by night. The ride's line is
 * laid beneath the names, so a road's name is never covered by the line along it, and thins as the map zooms out (the
 * one line rule of Cockpit's maps). Green dot: start; red: finish. A marker follows the chart's pointer, and moving
 * along the line (or tapping it) moves the charts. The credit sits at the foot, always open.
 *
 * Where the map cannot be reached (no connection, or the service is down), or this device cannot draw maps, the ride's
 * line shows on a plain ground with one short sentence. `height` may be a CSS length, so a pinned map can fill its column.
 */
export function RouteMap({ samples, hover, onHover, height = 320 }: { samples: Sample[]; hover: number | null; onHover: (i: number | null) => void; height?: number | string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const hoverRef = useRef(onHover); hoverRef.current = onHover;
  const look = useMapLook();
  const lookRef = useRef(look);
  const pts = useMemo(() => samples.map((s, i) => ({ i, lat: s.lat, lng: s.lng })).filter((p): p is Pt => typeof p.lat === 'number' && typeof p.lng === 'number' && !(p.lat === 0 && p.lng === 0)), [samples]);
  // 'map': drawn; 'wait': coming; 'away': the map could not be reached (the line on a plain ground, drawn by the map
  // itself); 'none': this device cannot draw maps at all (the line drawn by the page).
  const [state, setState] = useState<'wait' | 'map' | 'away' | 'none'>(() => (canDrawMaps() ? 'wait' : 'none'));

  useEffect(() => {
    if (!el.current || pts.length < 2 || state === 'none') return;
    let gone = false, m: MlMap | undefined, ro: ResizeObserver | undefined, tiles = 0;
    const box = el.current;
    const t = window.setTimeout(() => { if (!gone && !tiles) setState('away'); }, MAP_WAIT_MS);
    void (async () => {
      let ml: typeof import('maplibre-gl');
      try { ml = await mapEngine(); } catch { if (!gone) setState('none'); return; }
      if (gone) return;
      const b = boundsOf(pts.map((p) => [p.lat, p.lng] as [number, number]));
      try {
        m = new ml.Map({
          container: box, style: antogoStyle(lookRef.current), bounds: [[b.w, b.s], [b.e, b.n]], fitBoundsOptions: { padding: FIT_PAD },
          attributionControl: false, scrollZoom: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, fadeDuration: 0, renderWorldCopies: false,
        });
      } catch { setState('none'); return; }
      const mm = m;
      map.current = mm;
      // The credit, always open (never folded into an (i)), at the foot where nothing on the map covers it.
      mm.addControl(new ml.AttributionControl({ compact: false }), 'bottom-left');
      mm.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      mm.touchZoomRotate.disableRotation();
      mm.keyboard.disableRotation();
      // The page's own lines go beneath the map's names (as on Cockpit's activity page), and are laid on again after a
      // change of look, which redraws the map from its new style.
      const lay = () => {
        const ink = ROUTE_INK[lookRef.current];
        const under = mm.getLayer(FIRST_NAME_LAYER) ? FIRST_NAME_LAYER : undefined;
        if (!mm.getSource('ride')) mm.addSource('ride', { type: 'geojson', data: lineOf(pts), tolerance: 0 });
        const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
        mm.addLayer({ id: 'ride-edge', type: 'line', source: 'ride', layout: round, paint: { 'line-color': ink.edge, 'line-width': lineWidth(LINE_PX.riddenEdge) } }, under);
        mm.addLayer({ id: 'ride', type: 'line', source: 'ride', layout: round, paint: { 'line-color': ink.route, 'line-width': lineWidth(LINE_PX.ridden) } }, under);
      };
      mm.on('style.load', lay);
      // Whether the map came: any tile from the map's source means it did; a failure with none means it could not be reached.
      mm.on('data', (e: { dataType?: string; sourceId?: string; tile?: unknown }) => { if (e.dataType === 'source' && e.sourceId === 'osm' && e.tile) { tiles++; if (!gone) setState('map'); } });
      mm.on('error', () => { if (!tiles && !gone) setState('away'); });
      const dot = (cls: string, title: string, at: Pt) => { const d = document.createElement('div'); d.className = `map-dot ${cls}`; d.title = title; return new ml.Marker({ element: d }).setLngLat([at.lng, at.lat]).addTo(mm); };
      dot('start', 'Start', pts[0]);
      dot('finish', 'Finish', pts[pts.length - 1]);
      const mk = document.createElement('div'); mk.className = 'map-mark'; mk.style.visibility = 'hidden';
      marker.current = new ml.Marker({ element: mk }).setLngLat([pts[0].lng, pts[0].lat]).addTo(mm);
      // The pointer over the map: the nearest point of the ride, within a few points of its line.
      const nearest = (x: number, y: number, within: number) => {
        let best = -1, bestD = within * within;
        for (const p of pts) { const q = mm.project([p.lng, p.lat]); const dx = q.x - x, dy = q.y - y, d = dx * dx + dy * dy; if (d < bestD) { bestD = d; best = p.i; } }
        return best;
      };
      if (!window.matchMedia('(pointer: coarse)').matches) {
        mm.on('mousemove', (e) => { const i = nearest(e.point.x, e.point.y, NEAR_MOVE); hoverRef.current(i >= 0 ? i : null); });
        mm.on('mouseout', () => hoverRef.current(null));
      }
      mm.on('click', (e) => { const i = nearest(e.point.x, e.point.y, NEAR_TAP); if (i >= 0) hoverRef.current(i); });
      // A pinned map changes size with the window.
      ro = new ResizeObserver(() => mm.resize());
      ro.observe(box);
    })();
    return () => { gone = true; window.clearTimeout(t); ro?.disconnect(); m?.remove(); map.current = null; marker.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts, state === 'none']);

  // A change of look redraws the map in the other look's colors; the ride's line is laid on again when it has.
  useEffect(() => {
    if (lookRef.current === look) return;
    lookRef.current = look;
    map.current?.setStyle(antogoStyle(look), { diff: false });
  }, [look]);

  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    const s = hover != null ? samples[hover] : null;
    if (s && typeof s.lat === 'number' && typeof s.lng === 'number') { mk.setLngLat([s.lng, s.lat]); mk.getElement().style.visibility = 'visible'; }
    else mk.getElement().style.visibility = 'hidden';
  }, [hover, samples, state]);

  if (pts.length < 2) return null;
  const h = typeof height === 'number' ? `${height}px` : height;
  return (
    <div class={`map route-map ${look}`} style={`height:${h}`} data-map-state={state}>
      {state === 'none' ? <PlainLine pts={pts} hover={hover} samples={samples} look={look} /> : <div ref={el} class="map-canvas" />}
      {(state === 'away' || state === 'none') && <p class="map-note">{state === 'away' ? 'The map could not be reached. Your ride is drawn on its own.' : 'This device cannot draw maps. Your ride is drawn on its own.'}</p>}
    </div>
  );
}

/** The ride's line alone, for a device that cannot draw maps: the same line, start, finish and pointer. */
function PlainLine({ pts, hover, samples, look }: { pts: Pt[]; hover: number | null; samples: Sample[]; look: MapTheme }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const e = box.current;
    if (!e) return;
    const ro = new ResizeObserver(() => { const r = e.getBoundingClientRect(); setSize([Math.round(r.width), Math.round(r.height)]); });
    ro.observe(e);
    return () => ro.disconnect();
  }, []);
  const route = pts.map((p) => [p.lat, p.lng] as [number, number]);
  const b = boundsOf(route);
  const [W, H] = size;
  const at = W && H ? placeIn({ lng: 0, lat: 0, zoom: 0, w: 0, h: 0 }, b, route, W, H) : undefined;
  const s = hover != null ? samples[hover] : null;
  const here = at && s && typeof s.lat === 'number' && typeof s.lng === 'number' ? placeIn({ lng: 0, lat: 0, zoom: 0, w: 0, h: 0 }, b, [...route, [s.lat, s.lng]], W, H).points[route.length] : undefined;
  const ink = ROUTE_INK[look];
  return (
    <div ref={box} class="map-canvas plain">
      {at && <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <polyline points={at.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke={ink.edge} stroke-width="7" stroke-linejoin="round" stroke-linecap="round" />
        <polyline points={at.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke={ink.route} stroke-width="4" stroke-linejoin="round" stroke-linecap="round" />
        <circle cx={at.points[0][0]} cy={at.points[0][1]} r="6" fill="var(--good)" stroke="#fff" stroke-width="2" />
        <circle cx={at.points[at.points.length - 1][0]} cy={at.points[at.points.length - 1][1]} r="6" fill="var(--bad)" stroke="#fff" stroke-width="2" />
        {here && <circle cx={here[0]} cy={here[1]} r="8" fill="#fff" stroke="#04101f" stroke-width="3" />}
      </svg>}
    </div>
  );
}

