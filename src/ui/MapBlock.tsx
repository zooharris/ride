/**
 * The live map: where the rider is, which way they are heading, and the road already ridden coloured by effort.
 * It follows the rider and is not dragged about (a swipe across it turns the page, as anywhere else); two buttons zoom.
 */
import L from 'leaflet';
import { useEffect, useRef } from 'preact/hooks';
import type { Live } from '../engine/recorder';
import { ZONE_COLOURS } from '../engine/zones';
import type { Settings } from '../settings';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '© OpenStreetMap contributors';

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

export function MapBlock({ live, settings, track, slow }: { live: Live; settings: Settings; track: Array<[number, number, number]>; /** Battery saver: the map is moved every few seconds, not every fix. */ slow?: boolean }) {
  const moved = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const lines = useRef<L.LayerGroup>();
  const me = useRef<L.Marker>();
  const drawn = useRef(-1);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, attributionControl: true, dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.5 });
    m.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    m.setView([live.lat ?? 0, live.lon ?? 0], live.lat != null ? 16 : 2);
    lines.current = L.layerGroup().addTo(m);
    map.current = m;
    // The map is told its size once it has one, and again whenever the page is laid out afresh.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = undefined; me.current = undefined; drawn.current = -1; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || live.lat == null || live.lon == null) return;
    const at: L.LatLngExpression = [live.lat, live.lon];
    if (slow && me.current && Date.now() - moved.current < 5000) return;
    moved.current = Date.now();
    if (!me.current) {
      me.current = L.marker(at, { interactive: false, icon: L.divIcon({ className: 'me', html: '<div class="me-ring"></div><div class="me-arrow"></div>', iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(m);
      m.setView(at, Math.max(m.getZoom(), 16), { animate: false });
    } else me.current.setLatLng(at);
    const arrow = me.current.getElement()?.querySelector<HTMLElement>('.me-arrow');
    if (arrow) { arrow.style.transform = `rotate(${live.heading ?? 0}deg)`; arrow.style.opacity = live.heading == null ? '0' : '1'; }
    m.panTo(at, { animate: true, duration: 0.25 });
  }, [live.lat, live.lon, live.heading]);

  useEffect(() => {
    const g = lines.current;
    if (!g || drawn.current === track.length) return;
    drawn.current = track.length;
    g.clearLayers();
    const cols = settings.theme === 'day' ? ZONE_COLOURS.light : ZONE_COLOURS.dark;
    for (const r of runs(track)) {
      if (r.points.length < 2) continue;
      L.polyline(r.points, { color: '#04101f', weight: 9, opacity: 0.55, interactive: false }).addTo(g);
      L.polyline(r.points, { color: r.zone ? cols[r.zone - 1] : '#19C6E8', weight: 5, interactive: false }).addTo(g);
    }
  }, [track.length, settings.theme]);

  const zoom = (by: number) => map.current?.setZoom(map.current.getZoom() + by);
  return (
    <div class="tile map">
      <div class="map-box" ref={box} />
      {live.lat == null ? <div class="map-wait">Finding where you are…</div> : null}
      <div class="map-zoom">
        <button aria-label="Zoom in" onClick={() => zoom(1)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoom(-1)}>−</button>
      </div>
    </div>
  );
}
