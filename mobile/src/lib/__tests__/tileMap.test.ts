import {
  MAX_ZOOM,
  MIN_ZOOM,
  TILE,
  dragged,
  pinchedZoom,
  project,
  spread,
  tilesAround,
  unproject,
} from '../tileMap';

/**
 * The place picker's map is this arithmetic and a handful of images. If it
 * drifts, the pin rests on one street and the entry is filed on another — so
 * the round trip, the drag direction and the tile cover are held here.
 */

const bengaluru = { latitude: 12.9716, longitude: 77.5946 };

describe('a coordinate and its pixel', () => {
  it('puts the middle of the world in the middle of its one tile', () => {
    expect(project({ latitude: 0, longitude: 0 }, 0)).toEqual({ x: TILE / 2, y: TILE / 2 });
  });

  it('comes back to the same coordinate at every zoom', () => {
    for (const zoom of [MIN_ZOOM, 10, MAX_ZOOM]) {
      const { x, y } = project(bengaluru, zoom);
      const back = unproject(x, y, zoom);
      expect(back.latitude).toBeCloseTo(bengaluru.latitude, 6);
      expect(back.longitude).toBeCloseTo(bengaluru.longitude, 6);
    }
  });
});

describe('dragging the map under the pin', () => {
  it('moves the centre the opposite way to the finger', () => {
    const right = dragged(bengaluru, 15, 100, 0);
    expect(right.longitude).toBeLessThan(bengaluru.longitude);
    expect(right.latitude).toBeCloseTo(bengaluru.latitude, 6);

    const down = dragged(bengaluru, 15, 0, 100);
    expect(down.latitude).toBeGreaterThan(bengaluru.latitude);
  });

  it('carries on round the world rather than off its edge', () => {
    const across = dragged({ latitude: 0, longitude: 179.9 }, 3, -400, 0);
    expect(across.longitude).toBeGreaterThanOrEqual(-180);
    expect(across.longitude).toBeLessThan(0);
  });
});

describe('the tiles a map box needs', () => {
  it('covers the whole box and nothing past the poles', () => {
    const width = 340;
    const height = 300;
    const tiles = tilesAround(bengaluru, 16, width, height);
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.min(...tiles.map((t) => t.top))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + TILE))).toBeGreaterThanOrEqual(width);
    expect(Math.max(...tiles.map((t) => t.top + TILE))).toBeGreaterThanOrEqual(height);

    const world = tilesAround({ latitude: 0, longitude: 0 }, MIN_ZOOM, 2000, 2000);
    const rows = world.map((t) => Number(t.key.split('/')[2]));
    expect(Math.min(...rows)).toBe(0);
    expect(Math.max(...rows)).toBe(2 ** MIN_ZOOM - 1);
  });

  it('asks for a column past the date line by its real number, under a key of its own', () => {
    const tiles = tilesAround({ latitude: 0, longitude: -179 }, MIN_ZOOM, 600, 200);
    const west = tiles.find((t) => t.key.startsWith(`${MIN_ZOOM}/-1/`))!;
    expect(west.url).toMatch(new RegExp(`/${MIN_ZOOM}/3/\\d+\\.png$`));
    expect(new Set(tiles.map((t) => t.key)).size).toBe(tiles.length);
  });

  it('draws nothing before the box has a size', () => {
    expect(tilesAround(bengaluru, 15, 0, 300)).toEqual([]);
  });
});

describe('a pinch', () => {
  it('lands on whole steps, inside the zooms there are tiles for', () => {
    expect(pinchedZoom(14, 2)).toBe(15);
    expect(pinchedZoom(14, 0.5)).toBe(13);
    expect(pinchedZoom(14, 1.2)).toBe(14);
    expect(pinchedZoom(MAX_ZOOM, 4)).toBe(MAX_ZOOM);
    expect(pinchedZoom(MIN_ZOOM, 0.25)).toBe(MIN_ZOOM);
  });

  it('measures two fingers apart, and one finger as no pinch', () => {
    expect(spread([{ pageX: 0, pageY: 0 }, { pageX: 3, pageY: 4 }])).toBe(5);
    expect(spread([{ pageX: 0, pageY: 0 }])).toBe(0);
  });
});
