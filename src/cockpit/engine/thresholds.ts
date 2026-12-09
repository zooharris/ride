/**
 * The few numbers of Antogo Cockpit's table of thresholds (src/engine/thresholds.ts on the bike computer's line) that its
 * map style reads. The style in ../map/style.ts is a byte-for-byte copy of Cockpit's and imports this file by the same
 * relative path, so only the map's own numbers are carried here, with Cockpit's values. scripts/drift.mjs checks every
 * value against Cockpit's own table and fails when one differs (9 Dec 2026). Do not tune them here: a change to how the
 * map looks is made in Cockpit and copied across.
 */
export const THRESHOLDS = {
  /** The map's one rule for line thickness (brief of 7 Dec, 1.4): the route, the road ridden and their edges are full
   *  thickness at mapLineFullZoom and above, and thin steadily to mapLineThinFactor of it at mapLineThinZoom and below. */
  mapLineFullZoom: 15, mapLineThinZoom: 12, mapLineThinFactor: 0.5,
  /** A route's small picture in the lists (the thumbnail) draws its streets at this share of their usual strength, so the
   *  line is the subject (brief of 7 Dec, 1.5; since 9 Dec the thumbnail alone is quiet). */
  mapThumbRoadFade: 0.55,
  /** Street names by road (brief of 9 Dec, 2.4), on every map that names streets: main roads (primary, trunk, motorway)
   *  are named from this zoom, middle roads (secondary, tertiary) from the next, and every other street from the last. */
  mapNameMainZoom: 11, mapNameMiddleZoom: 12.5, mapNameSmallZoom: 14,
  /** 3D buildings (brief 1.7): drawn at this many times their real height so houses read, and a building with no height
   *  in the tiles is taken as this tall (metres). Antogo never tilts its maps; carried so the shared style compiles. */
  mapBuildingHeightScale: 1.7, mapBuildingDefaultM: 6,
  /** How solid the 3D map's standing buildings are (1 is fully opaque). */
  mapBuildingOpacity: 0.96,
} as const;
