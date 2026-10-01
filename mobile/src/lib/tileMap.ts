/**
 * A map as square images, and the arithmetic that lays them out.
 *
 * The place picker draws its map from OpenStreetMap's tiles rather than a
 * native map view. `react-native-maps` and `expo-maps` both put Google's SDK in
 * the APK with a key compiled into it, need a fresh build before anything
 * shows, and draw nothing on the web — the same reasons `StaticMap` is an
 * image. A slippy map is only this: Web Mercator, 256-pixel squares, and an
 * offset. So it is written here, where it can be tested without a phone.
 */

import type { Coords } from '../places';

/** One tile's edge, in points. Every slippy-map server cuts at this size. */
export const TILE = 256;
/** The whole world in one tile and a half — further out repeats it. */
export const MIN_ZOOM = 2;
/** OpenStreetMap's deepest level: a building and its door. */
export const MAX_ZOOM = 19;
/** Close enough to put a pin on a building rather than a district. */
export const STREET_ZOOM = 17;
/** Below this a pin is a guess at a city, not a place anyone stands in. */
export const PICK_ZOOM = 12;

/** Mercator stops here; past it the square map would stretch to infinity. */
const LAT_LIMIT = 85.05112878;

export const tileUrl = (z: number, x: number, y: number) =>
  `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export const clampZoom = (zoom: number) => clamp(Math.round(zoom), MIN_ZOOM, MAX_ZOOM);

/** Longitude folded back into −180…180, so a map dragged round the world keeps working. */
const wrapLongitude = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** A coordinate as world pixels at a zoom: the top-left of the map is 0,0. */
export function project(at: Coords, zoom: number): { x: number; y: number } {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((clamp(at.latitude, -LAT_LIMIT, LAT_LIMIT) * Math.PI) / 180);
  return {
    x: ((at.longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

/** World pixels back to a coordinate — `project`, undone. */
export function unproject(x: number, y: number, zoom: number): Coords {
  const size = TILE * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return {
    latitude: clamp((180 / Math.PI) * Math.atan(Math.sinh(n)), -LAT_LIMIT, LAT_LIMIT),
    longitude: wrapLongitude((x / size) * 360 - 180),
  };
}

/**
 * Where the centre lands once the map's face has been dragged by dx, dy.
 *
 * A finger pulling the map right moves what is under the pin left, so the
 * centre goes the opposite way to the drag.
 */
export function dragged(center: Coords, zoom: number, dx: number, dy: number): Coords {
  const at = project(center, zoom);
  return unproject(at.x - dx, at.y - dy, zoom);
}

export type Tile = {
  /** Unique even where a zoomed-out map shows the same tile twice side by side. */
  key: string;
  url: string;
  /** From the map box's top-left, in points. */
  left: number;
  top: number;
};

/** Every tile a box of this size needs to cover itself, centred on `center`. */
export function tilesAround(center: Coords, zoom: number, width: number, height: number): Tile[] {
  if (width <= 0 || height <= 0) return [];
  const count = 2 ** zoom;
  const at = project(center, zoom);
  const left = at.x - width / 2;
  const top = at.y - height / 2;
  const out: Tile[] = [];
  const firstRow = Math.max(0, Math.floor(top / TILE));
  const lastRow = Math.min(count - 1, Math.floor((top + height) / TILE));
  for (let x = Math.floor(left / TILE); x <= Math.floor((left + width) / TILE); x += 1) {
    for (let y = firstRow; y <= lastRow; y += 1) {
      out.push({
        key: `${zoom}/${x}/${y}`,
        // Columns past either edge are the same world again.
        url: tileUrl(zoom, ((x % count) + count) % count, y),
        left: x * TILE - left,
        top: y * TILE - top,
      });
    }
  }
  return out;
}

/** The distance between two fingers, for a pinch. */
export function spread(touches: ArrayLike<{ pageX: number; pageY: number }>): number {
  if (touches.length < 2) return 0;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

/** The whole-step zoom a pinch of this scale lands on. */
export const pinchedZoom = (zoom: number, scale: number) =>
  scale > 0 ? clampZoom(zoom + Math.log2(scale)) : zoom;
