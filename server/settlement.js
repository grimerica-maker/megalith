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
  if (b.limit && cells.filter((c) => c.kind === kind).length >= b.limit) return `You can only have ${b.limit} ${b.label.toLowerCase()}.`;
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
  return { height, thick, side };
}

// Where the Sea wall button puts its next block: up the edge column until it stands as high as the wave to come,
// then (for waves of 4 or more) a second column behind it, then higher again.
export function seaWallSpot(cells, side = 'left', want = 0) {
  const g = grid(cells);
  const edge = seaColumn(side, 0), back = seaColumn(side, 1);
  const h0 = stackHeight(g, edge), h1 = stackHeight(g, back);
  if (h0 < Math.max(1, want) && h0 < PLOT_H) return { bx: edge, by: h0 };
  if (want >= 4 && h1 < want && h1 < PLOT_H) return { bx: back, by: h1 };
  if (h0 < PLOT_H) return { bx: edge, by: h0 };
  if (h1 < PLOT_H) return { bx: back, by: h1 };
  return null;
}
