/**
 * Antogo's own map, drawn for riding: quiet ground, roads ranked by how they feel on a bike, and cycle paths picked out
 * in their own colour so they are found at a glance. The drawing rules are ours; the map data is OpenStreetMap's, served
 * as vector tiles by OpenFreeMap (free to use and to ship in an app; both are credited on the map).
 */
import type { StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'night' | 'day' | 'black';
interface Ink { ground: string; green: string; wood: string; water: string; waterLine: string; building: string; casing: string; minor: string; mid: string; major: string; motorway: string; path: string; cycle: string; rail: string; label: string; halo: string; place: string; boundary: string }
const INK: Record<MapTheme, Ink> = {
  night: { ground: '#081428', green: '#0c2233', wood: '#0b2a2c', water: '#0d2f5c', waterLine: '#16407a', building: '#0f2040', casing: '#040914', minor: '#22355a', mid: '#3a5488', major: '#5b79b4', motorway: '#7d6a4a', path: '#4a5f86', cycle: '#2EE6A6', rail: '#2a3a58', label: '#b9c8e6', halo: '#040914', place: '#e6eefc', boundary: '#31456e' },
  black: { ground: '#000000', green: '#06130f', wood: '#071a14', water: '#071d3a', waterLine: '#0f3466', building: '#0b0f18', casing: '#000000', minor: '#262c38', mid: '#454e60', major: '#737d92', motorway: '#8a744c', path: '#48505f', cycle: '#2EE6A6', rail: '#232936', label: '#c3cbd9', halo: '#000000', place: '#ffffff', boundary: '#2c3340' },
  day: { ground: '#f4f1ea', green: '#dcebd0', wood: '#c9e0be', water: '#a9d3f2', waterLine: '#8cc0e8', building: '#e4dfd3', casing: '#cfc8b8', minor: '#ffffff', mid: '#fff3c9', major: '#ffd98a', motorway: '#f6a65a', path: '#b6ac98', cycle: '#0f9d6b', rail: '#bcb5a6', label: '#4a4636', halo: '#f4f1ea', place: '#1c2433', boundary: '#b5a98f' },
};

const zoomed = (stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()] as unknown as number;
const road = (id: string, classes: string[], colour: string, widths: Array<[number, number]>, minzoom: number, extra: Record<string, unknown> = {}) => ({
  id, type: 'line' as const, source: 'osm', 'source-layer': 'transportation', minzoom,
  filter: ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']] as unknown as never,
  layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }, paint: { 'line-color': colour, 'line-width': zoomed(widths), ...extra },
});

export function mapStyle(theme: MapTheme): StyleSpecification {
  const k = INK[theme];
  const casing = (id: string, classes: string[], widths: Array<[number, number]>, minzoom: number) => road(`${id}-casing`, classes, k.casing, widths.map(([z, w]) => [z, w + 2]), minzoom);
  const text = (size: number, colour: string, bold = false) => ({ layout: { 'text-font': [bold ? 'Noto Sans Bold' : 'Noto Sans Regular'], 'text-size': size, 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']] as unknown as string }, paint: { 'text-color': colour, 'text-halo-color': k.halo, 'text-halo-width': 1.6 } });
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': k.ground } },
      { id: 'green', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'wetland']]], paint: { 'fill-color': k.green, 'fill-opacity': 0.7 } },
      { id: 'wood', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': k.wood } },
      { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'park', paint: { 'fill-color': k.wood, 'fill-opacity': 0.6 } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': k.water } },
      { id: 'waterway', type: 'line', source: 'osm', 'source-layer': 'waterway', minzoom: 11, paint: { 'line-color': k.waterLine, 'line-width': zoomed([[11, 0.6], [16, 2.5]]) } },
      { id: 'building', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': k.building } },
      { id: 'boundary', type: 'line', source: 'osm', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': k.boundary, 'line-width': 1, 'line-dasharray': [3, 3] } },
      { id: 'rail', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': k.rail, 'line-width': 1.2, 'line-dasharray': [4, 3] } },
      // Footpaths and tracks, dotted and quiet; then the roads, the lesser beneath the greater.
      road('path', ['path', 'track'], k.path, [[13, 0.8], [18, 2.5]], 13, { 'line-dasharray': [2, 2] }),
      casing('minor', ['minor', 'service'], [[12, 0.5], [14, 2], [18, 12]], 12),
      casing('mid', ['tertiary', 'secondary'], [[9, 0.6], [14, 4], [18, 16]], 9),
      casing('major', ['primary', 'trunk'], [[7, 0.8], [14, 5], [18, 20]], 7),
      casing('motorway', ['motorway'], [[5, 0.8], [14, 5], [18, 20]], 5),
      road('minor', ['minor', 'service'], k.minor, [[12, 0.5], [14, 2], [18, 12]], 12),
      road('mid', ['tertiary', 'secondary'], k.mid, [[9, 0.6], [14, 4], [18, 16]], 9),
      road('major', ['primary', 'trunk'], k.major, [[7, 0.8], [14, 5], [18, 20]], 7),
      road('motorway', ['motorway'], k.motorway, [[5, 0.8], [14, 5], [18, 20]], 5),
      // Cycle paths, in their own colour, above the roads so they are never lost beneath one.
      { id: 'cycle', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'cycleway']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.cycle, 'line-width': zoomed([[11, 1], [14, 2.2], [18, 6]]) } },
      { id: 'road-name', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 13, layout: { ...text(12, k.label).layout, 'symbol-placement': 'line', 'text-letter-spacing': 0.04 }, paint: text(12, k.label).paint },
      { id: 'village', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 10, filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'hamlet', 'neighbourhood']]], ...text(12.5, k.label) },
      { id: 'town', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'], ...text(14, k.place, true) },
      { id: 'city', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'], ...text(16, k.place, true) },
    ],
  };
}
