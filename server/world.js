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

function heightAt(x, y, coarse, fine) {
  const c = (SIZE - 1) / 2;
  const d = Math.hypot(x - c, y - c) / c; // 0 at centre, about 1 at the edge
  return 0.6 * coarse(x, y) + 0.4 * fine(x, y) - d * d * 0.95 + 0.38;
}

function terrainAt(x, y, coarse, fine, kind) {
  const h = heightAt(x, y, coarse, fine);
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

// Rivers, the way mapgen4 makes them: start high in the hills and always step to the lowest neighbour
// until the sea. Worked out in the Atlas quarter and turned into the other three, so every House gets the same rivers.
// They don't change the ground they run through; they water it (fields beside a river grow more).
export function generateRivers(seed = 12900, tiles = generateIsland(seed)) {
  const coarse = noiseField(seed, 12);
  const fine = noiseField(seed + 1, 4);
  const half = SIZE / 2;
  const h = (x, y) => heightAt(x, y, coarse, fine);
  const t = (x, y) => tiles[y * SIZE + x].terrain;
  const r = rng(seed + 77);
  // Springs: high ground in the Atlas quarter, a few tiles apart, not on the peaks themselves.
  const springs = [];
  for (let y = 2; y < half - 1; y++) for (let x = 2; x < half - 1; x++) {
    const v = h(x, y);
    if (v > 0.6 && v < 0.74 && r() < 0.5 && springs.every(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) > 9)) springs.push([x, y]);
  }
  const paths = [];
  for (const [sx, sy] of springs.slice(0, 3)) {
    const path = [[sx, sy]], seen = new Set([`${sx},${sy}`]);
    let [x, y] = [sx, sy];
    for (let step = 0; step < 60; step++) {
      let best = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || seen.has(`${nx},${ny}`)) continue;
        const v = h(nx, ny);
        if (!best || v < best[2]) best = [nx, ny, v];
      }
      if (!best) break;
      [x, y] = best; seen.add(`${x},${y}`); path.push([x, y]);
      if (t(x, y) === 'water') break;
      // A river that would cross into another House's land stops in a lake-less marsh: keep it home.
      if (x >= half || y >= half) { path.pop(); break; }
    }
    if (path.length >= 5 && t(...path[path.length - 1]) === 'water') paths.push(path);
  }
  // Turn the Atlas rivers into the other quarters (the inverse of toAtlasQuarter).
  const m = SIZE - 1;
  const turns = [(x, y) => [x, y], (x, y) => [m - y, x], (x, y) => [m - x, m - y], (x, y) => [y, m - x]];
  return turns.flatMap((f) => paths.map((p) => p.map(([x, y]) => f(x, y))));
}

// Land tiles a river runs through or beside.
export function riversideSet(rivers) {
  const set = new Set();
  for (const p of rivers) for (const [x, y] of p) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) set.add(`${x + dx},${y + dy}`);
  return set;
}

export function tileAt(tiles, x, y) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
  return tiles[y * SIZE + x];
}
