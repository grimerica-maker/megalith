// Your settlement: a side-on grid you build up from the ground, SimCity-style.
// The same grid becomes the level other players raid with their catapults.

export const PLOT_W = 12; // columns
export const PLOT_H = 8;  // rows, 0 is the ground row
export const BASE_HOUSING = 4; // your hut houses this many villagers

// Every building: what it costs, what it does, and how it holds up in a raid.
// hp: how much punishment it takes. protected: can never be damaged.
export const BUILDINGS = {
  wall_timber: { label: 'Timber wall', icon: '▥', cost: { timber: 2 }, hp: 25, density: 0.8, flammable: true,
    job: 'Cheap cover. Burns.' },
  wall_stone: { label: 'Stone wall', icon: '▦', cost: { stone: 3 }, hp: 60, density: 2.5,
    job: 'Solid cover against raids.' },
  seawall: { label: 'Sea wall', icon: '▩', cost: { stone: 4 }, hp: 80, density: 3.2,
    job: 'Heavy stone facing the sea. Stops a wave no higher than it stands.' },
  home: { label: 'Home', icon: '⌂', cost: { timber: 4, stone: 2 }, hp: 30, density: 1, flammable: true,
    job: 'Houses 2 more villagers.' },
  granary: { label: 'Granary', icon: '❖', cost: { timber: 4, stone: 2 }, hp: 35, density: 1.2, flammable: true, limit: 6,
    job: 'Holds 100 more of every resource, and keeps 50 food safe from raiders.' },
  workshop: { label: 'Workshop', icon: '⚒', cost: { timber: 3, stone: 3 }, hp: 35, density: 1.2, flammable: true,
    job: 'Villagers gather 10% faster; 15% if next to a granary.' },
  tower: { label: 'Tower', icon: '♜', cost: { stone: 6, timber: 2 }, hp: 60, density: 2.5,
    job: 'Shoots at raiders\' catapults.' },
  temple: { label: 'Temple', icon: '⛬', cost: { stone: 8, ore: 2 }, hp: 70, density: 2.5, limit: 1,
    job: 'Buildings beside it are 25% sturdier.' },
  observatory: { label: 'Observatory', icon: '✶', cost: { stone: 6, ore: 2 }, hp: 60, density: 2.5, limit: 1,
    job: 'Reveals omens of the coming disasters.' },
  shelter: { label: 'Shelter', icon: '⛰', cost: { stone: 8, timber: 4 }, protected: true, limit: 1, ground: true,
    job: 'Protects your people at the flood. Cannot be raided.' },
  vault: { label: 'Seed vault', icon: '◈', cost: { stone: 6, ore: 1 }, protected: true, limit: 1, ground: true,
    job: 'Keeps seeds for next season. Cannot be raided.' },
  ruin: { label: 'Ruin', icon: '▤', cost: {}, hp: 15, density: 1.5, ruin: true, salvage: { stone: 3 },
    job: 'What the flood left standing. Clear it for 3 stone.' },
  banner: { label: 'House banner', icon: '⚑', cost: {}, hp: 10, density: 0.5, limit: 1, fixed: true,
    job: 'Topple a rival\'s banner in a raid to drive off their villagers.' },
};

export const BANNER_SPOT = { bx: PLOT_W - 2, by: 0 };

const key = (bx, by) => `${bx},${by}`;

export function grid(cells) {
  return new Map(cells.map((c) => [key(c.bx, c.by), c.kind]));
}

// Can this building go here? Returns an error message, or null if it can.
export function placementError(cells, bx, by, kind) {
  const b = BUILDINGS[kind];
  if (!b || b.fixed || b.ruin) return 'You can\'t build that.';
  if (!(bx >= 0 && by >= 0 && bx < PLOT_W && by < PLOT_H)) return 'That spot is outside your plot.';
  const g = grid(cells);
  if (g.has(key(bx, by))) return 'Something is already there. Clear it first.';
  if (b.ground && by !== 0) return `${b.label} has to sit on the ground.`;
  if (by > 0 && !g.has(key(bx, by - 1))) return 'Buildings need something under them.';
  if (b.limit && cells.filter((c) => c.kind === kind).length >= b.limit) return b.limit === 1 ? `You can only have one ${b.label.toLowerCase()}.` : `You can only have ${b.limit} ${b.label.toLowerCase().replace(/y$/, 'ie')}s.`;
  return null;
}

export function clearError(cells, bx, by) {
  const g = grid(cells);
  const kind = g.get(key(bx, by));
  if (!kind) return 'Nothing there.';
  if (BUILDINGS[kind]?.fixed) return 'Your banner stays.';
  if (g.has(key(bx, by + 1))) return 'Clear what\'s on top of it first.';
  return null;
}

export function housing(cells) {
  return BASE_HOUSING + 2 * cells.filter((c) => c.kind === 'home').length;
}

// How much faster villagers gather thanks to workshops.
export function gatherBonus(cells) {
  const g = grid(cells);
  let bonus = 0;
  for (const c of cells) {
    if (c.kind !== 'workshop') continue;
    const besideGranary = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => g.get(key(c.bx + dx, c.by + dy)) === 'granary');
    bonus += besideGranary ? 0.15 : 0.1;
  }
  return Math.min(bonus, 0.6);
}

// How much of each resource the stores can hold. Gathering stops filling a store once it is full.
export const STORE_BASE = 150;
export const STORE_PER_GRANARY = 100;
export function storeCap(cells) {
  return STORE_BASE + STORE_PER_GRANARY * cells.filter((c) => c.kind === 'granary').length;
}

export function protectedFood(cells) {
  return 50 * cells.filter((c) => c.kind === 'granary').length;
}

// A building's raid toughness, counting a temple next to it.
export function hpOf(cells, c) {
  const b = BUILDINGS[c.kind];
  if (!b.hp) return Infinity;
  const g = grid(cells);
  const byTemple = c.kind !== 'temple' && [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => g.get(key(c.bx + dx, c.by + dy)) === 'temple');
  return b.hp * (byTemple ? 1.25 : 1);
}

// ---------- earthquakes ----------
// What rides out a quake: a block stands firm when the row it is in is at least half as wide as the block is high
// off the ground (so anything on the ground or one up stands, three and four high need two side by side, five and
// six high need three), and what it stands on is firm too. A wall block braced with orichalcum is firm whatever
// its row. Everything else is loose and may topple. Returns the indexes of the firm cells.
export const BRACEABLE = new Set(['seawall', 'wall_stone']);
export function firmCells(cells) {
  const at = new Map(cells.map((c, i) => [key(c.bx, c.by), i]));
  const solid = (x, y) => { const i = at.get(key(x, y)); return i != null && !BUILDINGS[cells[i].kind].fixed; };
  const firm = new Set();
  for (const i of cells.map((_, k) => k).sort((a, b) => cells[a].by - cells[b].by)) {
    const c = cells[i];
    if (BUILDINGS[c.kind].fixed) continue;
    if (c.by > 0 && !firm.has(at.get(key(c.bx, c.by - 1)))) continue;
    let w = 1;
    for (let x = c.bx - 1; solid(x, c.by); x--) w++;
    for (let x = c.bx + 1; solid(x, c.by); x++) w++;
    if (w >= (c.by + 1) / 2 || (c.braced && BRACEABLE.has(c.kind))) firm.add(i);
  }
  return firm;
}
// The wall blocks a quake could bring down, lowest first: the ones worth bracing.
export function looseWalls(cells) {
  const firm = firmCells(cells);
  return cells.map((c, i) => ({ ...c, i })).filter((c) => BRACEABLE.has(c.kind) && !firm.has(c.i)).sort((a, b) => a.by - b.by || a.bx - b.bx);
}

// ---------- the sea wall ----------
// The column a settlement's sea wall stands in: the edge the sea comes from, then the next one in, and so on.
export const seaColumn = (side, i = 0) => (side === 'right' ? PLOT_W - 1 - i : i);
const stackHeight = (g, bx) => { let h = 0; while (h < PLOT_H && g.has(key(bx, h))) h++; return h; };
const WALLISH = new Set(['seawall', 'wall_stone']);

// How high and how thick the sea wall is: the height of the edge column, and how many columns in from the edge
// stand at least that high. Only walls count toward its height (a home on the edge is not a sea wall).
export function seaWallOf(cells, side = 'left') {
  const g = grid(cells);
  const wallHeight = (bx) => { let h = 0; while (h < PLOT_H && WALLISH.has(g.get(key(bx, h)))) h++; return h; };
  const height = wallHeight(seaColumn(side, 0));
  let thick = 0;
  while (height && thick < 3 && wallHeight(seaColumn(side, thick)) >= height) thick++;
  return { height, thick, side, cols: [0, 1, 2].map((i) => wallHeight(seaColumn(side, i))) };
}
// Is that sea wall enough for a wave that high? Tall enough, in as many columns as the wave needs.
export const wallHolds = (sw, wave) => wave <= 0 || sw.cols.slice(0, thickFor(wave)).every((h) => h >= wave);

// How thick a sea wall must be to stand against a wave that high: the weight of water grows fast with its depth.
// (Measured against the physics: 1 thick holds waves up to 3, 2 thick holds 4 and 5, a wave of 6 needs 3.)
export const thickFor = (height) => (height >= 6 ? 3 : height >= 4 ? 2 : 1);

// Where the Sea wall button puts its next block: up the edge column until it stands as high as the wave to come,
// then a second column behind it (and a third) for the waves that need a thicker wall. Once the next wave is
// covered it works toward the wall the Great Flood will need (goal), and only then goes higher.
export function seaWallSpot(cells, side = 'left', want = 0, goal = 0) {
  const g = grid(cells);
  const cols = [0, 1, 2].map((i) => seaColumn(side, i)), h = cols.map((bx) => stackHeight(g, bx));
  for (const wave of [Math.max(1, want), goal]) {
    const need = Math.min(PLOT_H, wave);
    for (let i = 0; i < thickFor(wave); i++) if (h[i] < need) return { bx: cols[i], by: h[i] };
  }
  for (let i = 0; i < 3; i++) if (h[i] < PLOT_H) return { bx: cols[i], by: h[i] };
  return null;
}
