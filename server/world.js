// The shared island: one big map split into four House regions.
// Generated from a fixed seed, so every server start builds the same island.

export const SIZE = 64;

export const HOUSES = [
  { id: 'atlas', name: 'House of Atlas', color: '#c9a227', lore: 'The eldest House. Patient builders who say the first stones were laid by giants.' },
  { id: 'gadeirus', name: 'House of Gadeirus', color: '#3f7f9c', lore: 'Sea-folk of the outer shore. They read the tides and keep the oldest star charts.' },
  { id: 'mneseus', name: 'House of Mneseus', color: '#8f4a3a', lore: 'Fire-keepers of the red hills. First to see the Dragon, first to the catapults.' },
  { id: 'azaes', name: 'House of Azaes', color: '#5f7d3a', lore: 'Growers of the green valleys. They feed the island and remember every flood in song.' },
];

// What each terrain gives a villager working it, per hour.
export const TERRAIN = {
  water: { label: 'Sea', yields: null, walkable: false },
  sand: { label: 'Beach', yields: null, walkable: true },
  grass: { label: 'Meadow', yields: null, walkable: true },
  farm: { label: 'Fields', yields: 'food', walkable: true },
  forest: { label: 'Forest', yields: 'timber', walkable: true },
  quarry: { label: 'Quarry', yields: 'stone', walkable: true },
  ore: { label: 'Orichalcum seam', yields: 'ore', walkable: true },
  peak: { label: 'High ground', yields: null, walkable: true },
};

// Small seeded random generator (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise on a coarse grid, blended between cells.
function noiseField(seed, cell) {
  const r = rng(seed);
  const n = Math.ceil(SIZE / cell) + 2;
  const grid = Array.from({ length: n * n }, () => r());
  const at = (gx, gy) => grid[gy * n + gx];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = smooth((x % cell) / cell), fy = smooth((y % cell) / cell);
    const top = at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx;
    const bottom = at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

// Which House region a tile belongs to: four quarters around the centre.
export function regionOf(x, y) {
  const left = x < SIZE / 2, upper = y < SIZE / 2;
  if (upper && left) return 'atlas';
  if (upper && !left) return 'gadeirus';
  if (!upper && !left) return 'mneseus';
  return 'azaes';
}

// Rotate any tile into the Atlas quarter. The island has four-fold rotational
// symmetry, so every House gets the same land, resources and coastline.
function toAtlasQuarter(x, y) {
  const m = SIZE - 1;
  switch (regionOf(x, y)) {
    case 'atlas': return [x, y];
    case 'gadeirus': return [y, m - x];
    case 'mneseus': return [m - x, m - y];
    default: return [m - y, x];
  }
}

function terrainAt(x, y, coarse, fine, kind) {
  const c = (SIZE - 1) / 2;
  const d = Math.hypot(x - c, y - c) / c; // 0 at centre, about 1 at the edge
  const h = 0.6 * coarse(x, y) + 0.4 * fine(x, y) - d * d * 0.95 + 0.38;
  if (h < 0.2) return 'water';
  if (h < 0.26) return 'sand';
  if (h > 0.74) return 'peak';
  const k = kind(x, y);
  if (h > 0.6) return k > 0.84 ? 'ore' : 'quarry';
  if (k < 0.34) return 'forest';
  if (k < 0.56) return 'farm';
  if (k > 0.84) return 'quarry';
  return 'grass';
}

export function generateIsland(seed = 12900) {
  const coarse = noiseField(seed, 12);
  const fine = noiseField(seed + 1, 4);
  const kind = noiseField(seed + 2, 5);
  const tiles = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [ax, ay] = toAtlasQuarter(x, y);
      tiles.push({ x, y, terrain: terrainAt(ax, ay, coarse, fine, kind), region: regionOf(x, y) });
    }
  }
  return tiles;
}

export function tileAt(tiles, x, y) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
  return tiles[y * SIZE + x];
}
