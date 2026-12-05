/**
 * The map: Antogo's own drawing of the roads (src/map/style.ts), where the rider is and which way they are heading,
 * the road already ridden coloured by effort, and the route being followed with its next turn. During a ride it
 * follows the rider and is not dragged about (a swipe across it turns the page, as anywhere else); buttons zoom and
 * choose between "the way I am heading is up" and "north is up". As a preview it shows a whole route and can be moved.
 */
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Live } from '../engine/recorder';
import type { Ahead, Cue, Route } from '../engine/route';
import { zoneColoursFor } from '../engine/zones';
import { hub } from '../hub';
import { ROUTE_INK, mapStyle } from '../map/style';
import type { Settings } from '../settings';

/** Runs of the track that share a zone, so each is one line in that zone's colour. */
export function runs(track: Array<[number, number, number]>): Array<{ zone: number; points: Array<[number, number]> }> {
  const out: Array<{ zone: number; points: Array<[number, number]> }> = [];
  for (const [lat, lon, zone] of track) {
    const last = out[out.length - 1];
    if (last && last.zone === zone) last.points.push([lat, lon]);
    else {
      const start: Array<[number, number]> = last ? [last.points[last.points.length - 1]] : [];
      out.push({ zone, points: [...start, [lat, lon]] });
    }
  }
  return out;
}

const ARROW: Record<Cue['kind'], string> = { left: 'M15 19V11a3 3 0 0 0-3-3H5M9 4L5 8l4 4', right: 'M9 19V11a3 3 0 0 1 3-3h7M15 4l4 4-4 4', 'sharp-left': 'M16 19V7L6 15M6 9v6h6', 'sharp-right': 'M8 19V7l10 8M18 9v6h-6', 'slight-left': 'M14 19v-7L7 5M7 11V5h6', 'slight-right': 'M10 19v-7l7-7M17 11V5h-6', 'u-turn': 'M7 19V9a5 5 0 0 1 10 0v6M13 12l4 4 4-4', straight: 'M12 19V5M7 10l5-5 5 5', note: 'M12 8v5M12 16h.01' };
export function TurnArrow({ kind, size = 28 }: { kind: Cue['kind']; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d={ARROW[kind]} /></svg>;
}
export const turnWord = (k: Cue['kind']) => ({ left: 'Turn left', right: 'Turn right', 'sharp-left': 'Sharp left', 'sharp-right': 'Sharp right', 'slight-left': 'Bear left', 'slight-right': 'Bear right', 'u-turn': 'Turn around', straight: 'Straight on', note: 'Note' })[k];
export const farText = (m: number, imperial: boolean) => (imperial ? (m < 300 ? `${Math.round((m * 3.28084) / 50) * 50} ft` : `${(m / 1609.344).toFixed(m < 16000 ? 1 : 0)} mi`) : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

/** How long an explored map waits, untouched, before it follows the rider again. */
export const EXPLORE_MS = 20000;

const line = (points: Array<[number, number]>, props: Record<string, unknown> = {}) => ({ type: 'Feature' as const, properties: props, geometry: { type: 'LineString' as const, coordinates: points.map(([lat, lon]) => [lon, lat]) } });
const none = { type: 'FeatureCollection' as const, features: [] };

export function MapBlock({ live, settings, track, slow, route, ahead, preview }: { live: Live; settings: Settings; track: Array<[number, number, number]>; /** Battery saver: the map is moved every few seconds, not every fix. */ slow?: boolean; route?: Route; ahead?: Ahead; /** Show the whole route, free to move, with no rider. */ preview?: boolean }) {
  const moved = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map>();
  const me = useRef<maplibregl.Marker>();
  const ready = useRef(false);
  const [failed, setFailed] = useState(false);
  // While riding the map follows the rider. "Explore" frees it to be dragged and zoomed; it returns to following on its
  // own after EXPLORE_MS without a touch, or at once with "Follow".
  const [exploring, setExploring] = useState(false);
  const lastTouch = useRef(0);
  const [, redraw] = useState(0);
  const headingUp = settings.mapUp !== 'north' && !preview;

  useEffect(() => {
    if (!box.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: box.current, style: mapStyle(settings.theme), center: [live.lon ?? route?.lon[0] ?? 0, live.lat ?? route?.lat[0] ?? 0], zoom: live.lat != null || route ? 15.5 : 1.5, interactive: !!preview, attributionControl: false, pitchWithRotate: false, dragRotate: false, fadeDuration: 0 });
    } catch { setFailed(true); return; }
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    // 'style.load' arrives as soon as the drawing rules are in, with or without a signal, so the route and the road ridden show even where the map itself cannot be fetched.
    m.on('style.load', () => { ready.current = true; redraw((n) => n + 1); });
    map.current = m;
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = undefined; me.current = undefined; ready.current = false; };
  }, []);

  // A change of theme redraws the map in that theme's colours; the lines are laid on again once it has.
  const themed = useRef(settings.theme);
  useEffect(() => {
    const m = map.current;
    if (!m || themed.current === settings.theme) return;
    themed.current = settings.theme; ready.current = false;
    m.setStyle(mapStyle(settings.theme));
  }, [settings.theme]);

  // The route, the road ridden, and where the route's next turn is.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    const cols = zoneColoursFor(settings.theme);
    const put = (id: string, data: unknown, layers: () => maplibregl.LayerSpecification[]) => {
      const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data as never);
      else { m.addSource(id, { type: 'geojson', data: data as never }); for (const l of layers()) m.addLayer(l); }
    };
    const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
    put('route', route ? line(route.lat.map((la, i) => [la, route.lon[i]])) : none, () => [
      { id: 'route-edge', type: 'line', source: 'route', layout: round, paint: { 'line-color': ROUTE_INK[settings.theme].edge, 'line-width': 10, 'line-opacity': 0.9 } },
      { id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': ROUTE_INK[settings.theme].route, 'line-width': 5.5 } },
    ]);
    put('ridden', { type: 'FeatureCollection', features: runs(track).filter((r) => r.points.length > 1).map((r) => line(r.points, { colour: r.zone ? cols[r.zone - 1] : ROUTE_INK[settings.theme].ridden })) }, () => [
      { id: 'ridden-edge', type: 'line', source: 'ridden', layout: round, paint: { 'line-color': ROUTE_INK[settings.theme].edge, 'line-width': 9, 'line-opacity': 0.55 } },
      { id: 'ridden', type: 'line', source: 'ridden', layout: round, paint: { 'line-color': ['get', 'colour'], 'line-width': 5 } },
    ]);
  }, [track.length, route?.id, settings.theme, ready.current]);

  // The way to the start of the route, or back to it: a dashed line from the rider, as the crow flies, with a flag.
  const toward = !preview && route && hub.pointer && (hub.routePhase() === 'toStart' || hub.routePhase() === 'off') && live.lat != null && live.lon != null ? hub.pointer : undefined;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    const id = 'toward', data = toward ? { type: 'FeatureCollection', features: [line([[live.lat!, live.lon!], [toward.lat, toward.lon]]), { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [toward.lon, toward.lat] } }] } : { type: 'FeatureCollection', features: [] };
    const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data as never);
    else {
      m.addSource(id, { type: 'geojson', data: data as never });
      m.addLayer({ id: 'toward-line', type: 'line', source: id, filter: ['==', '$type', 'LineString'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#2EE6A6', 'line-width': 4, 'line-dasharray': [1, 2] } });
      m.addLayer({ id: 'toward-flag', type: 'circle', source: id, filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 9, 'circle-color': '#2EE6A6', 'circle-stroke-color': '#04101f', 'circle-stroke-width': 3 } });
    }
  }, [toward?.lat, toward?.lon, Math.round((live.lat ?? 0) * 1e4), Math.round((live.lon ?? 0) * 1e4), ready.current]);

  // A preview shows the whole route.
  useEffect(() => {
    const m = map.current;
    if (!m || !preview || (!route && track.length < 2)) return;
    const b = new maplibregl.LngLatBounds();
    // A route shows whole; with no route, the road ridden does (a finished ride).
    if (route) for (let i = 0; i < route.lat.length; i += Math.max(1, Math.floor(route.lat.length / 400))) b.extend([route.lon[i], route.lat[i]]);
    else for (let i = 0; i < track.length; i += Math.max(1, Math.floor(track.length / 400))) b.extend([track[i][1], track[i][0]]);
    m.fitBounds(b, { padding: 36, animate: false });
  }, [route?.id, preview, ready.current, track.length]);

  // Exploring: the map takes the finger (and a swipe on it no longer turns the page) until it is left alone a while.
  useEffect(() => {
    const m = map.current;
    if (!m || preview) return;
    if (!exploring) { m.dragPan.disable(); m.touchZoomRotate.disable(); m.scrollZoom.disable(); return; }
    m.dragPan.enable(); m.touchZoomRotate.enable(); m.touchZoomRotate.disableRotation(); m.scrollZoom.enable();
    lastTouch.current = Date.now();
    const poke = () => { lastTouch.current = Date.now(); };
    m.on('movestart', poke); m.on('touchstart', poke);
    const t = window.setInterval(() => { if (Date.now() - lastTouch.current > EXPLORE_MS) setExploring(false); }, 1000);
    return () => { m.off('movestart', poke); m.off('touchstart', poke); window.clearInterval(t); };
  }, [exploring]);

  // Following the rider.
  useEffect(() => {
    const m = map.current;
    if (!m || preview || exploring || live.lat == null || live.lon == null) return;
    if (slow && me.current && Date.now() - moved.current < 5000) return;
    moved.current = Date.now();
    const at: [number, number] = [live.lon, live.lat];
    if (!me.current) {
      const el = document.createElement('div');
      el.className = 'me';
      el.innerHTML = '<div class="me-ring"></div><div class="me-arrow"></div>';
      me.current = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(m);
      m.jumpTo({ center: at, zoom: Math.max(m.getZoom(), 15.5), bearing: headingUp ? live.heading ?? 0 : 0 });
    } else me.current.setLngLat(at);
    const turnTo = headingUp ? live.heading ?? m.getBearing() : 0;
    const arrow = me.current.getElement().querySelector<HTMLElement>('.me-arrow');
    if (arrow) { arrow.style.transform = `rotate(${(live.heading ?? 0) - turnTo}deg)`; arrow.style.opacity = live.heading == null ? '0' : '1'; }
    // With the heading at the top, the rider sits below the middle so that more of the road ahead shows.
    m.easeTo({ center: at, bearing: turnTo, duration: slow ? 0 : 600, offset: headingUp ? [0, m.getContainer().clientHeight * 0.18] : [0, 0], easing: (t) => t });
  }, [live.lat, live.lon, live.heading, headingUp, exploring]);

  const zoom = (by: number) => map.current?.easeTo({ zoom: map.current.getZoom() + by, duration: 200 });
  const imperial = settings.units === 'imperial';
  return (
    <div class={`tile map${exploring ? ' exploring' : ''}`}>
      <div class="map-box" ref={box} onTouchStart={exploring ? (e) => e.stopPropagation() : undefined} onTouchMove={exploring ? (e) => e.stopPropagation() : undefined} onTouchEnd={exploring ? (e) => e.stopPropagation() : undefined} />
      {failed ? <div class="map-wait">The map could not be drawn on this device.</div> : !preview && live.lat == null ? <div class="map-wait">Finding where you are…</div> : null}
      {!preview && route && hub.routePhase() === 'toStart' && hub.pointer ? <div class="map-turn start"><b>To the start</b><span>{farText(hub.pointer.dist, imperial)}</span></div>
        : !preview && route && hub.routePhase() === 'off' ? <div class="map-turn off"><b>Off the route</b><span>{farText(ahead?.off ?? hub.pointer?.dist ?? 0, imperial)} away</span></div>
        : !preview && ahead?.cue && ahead.cueIn != null ? <div class={`map-turn${ahead.cueIn < 150 ? ' near' : ''}`}><TurnArrow kind={ahead.cue.kind} /><b>{farText(ahead.cueIn, imperial)}</b><span>{ahead.cue.text ?? turnWord(ahead.cue.kind)}</span></div> : null}
      <div class="map-zoom">
        <button aria-label="Zoom in" onClick={() => zoom(1)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoom(-1)}>−</button>
        {preview ? null : <button class={`map-explore${exploring ? ' on' : ''}`} onClick={() => setExploring(!exploring)}>{exploring ? 'Follow' : 'Explore'}</button>}
        {preview ? null : <button aria-label={headingUp ? 'Heading is up. Tap for north up' : 'North is up. Tap for heading up'} class="map-up" onClick={() => hub.update({ mapUp: headingUp ? 'north' : 'heading' })}>{headingUp ? '▲' : 'N'}</button>}
      </div>
    </div>
  );
}
