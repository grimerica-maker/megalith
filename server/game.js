// Game rules: moves, villagers, gathering and your settlement.
import { HOUSES, TERRAIN, SIZE, generateIsland, tileAt } from './world.js';
import * as town from './settlement.js';

export const MOVES_PER_DAY = 3;
export const RESET_HOUR = 6; // 6 AM Mountain time, the same moment for everyone
export const RESET_TZ = 'America/Edmonton';
export const START_VILLAGERS = 3;
export const YIELD_PER_VILLAGER_HOUR = 1;

export function cellsOf(db, playerId) {
  return db.prepare('SELECT bx, by, kind FROM plot_blocks WHERE player_id = ?').all(playerId);
}

export const island = generateIsland();

const HOUR = 3600 * 1000;

// The game day a moment belongs to. A new day starts at 6 AM Mountain time.
export function gameDay(now = Date.now()) {
  const shifted = new Date(now - RESET_HOUR * HOUR);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: RESET_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(shifted);
}

// Food cost of the next villager: each one costs more than the last (soft cap).
export function recruitCost(villagers) {
  return Math.round(10 * Math.pow(1.5, Math.max(0, villagers - START_VILLAGERS)));
}

export function movesLeft(p, now = Date.now()) {
  return p.moves_day === gameDay(now) ? MOVES_PER_DAY - p.moves_used : MOVES_PER_DAY;
}

class GameError extends Error {}
export { GameError };

function fail(msg) { throw new GameError(msg); }

function getPlayer(db, id) {
  return db.prepare('SELECT * FROM players WHERE id = ?').get(id);
}

function log(db, playerId, text, now) {
  db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, text);
}

// Spend one of today's moves, or refuse if none are left.
function spendMove(db, p, now) {
  const today = gameDay(now);
  const used = p.moves_day === today ? p.moves_used : 0;
  if (used >= MOVES_PER_DAY) fail('No moves left today. They come back at 6 AM Mountain time.');
  db.prepare('UPDATE players SET moves_day = ?, moves_used = ? WHERE id = ?').run(today, used + 1, p.id);
}

// Add up what a player's villagers gathered since we last checked.
// Work is worked out when needed instead of on a timer, so it costs nothing while idle.
export function settle(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p) return null;
  const order = db.prepare('SELECT * FROM orders WHERE player_id = ?').get(playerId);
  const hours = Math.max(0, (now - p.settled_at) / HOUR);
  if (order && hours > 0) {
    const tile = tileAt(island, order.x, order.y);
    const res = tile && TERRAIN[tile.terrain].yields;
    if (res) {
      const bonus = 1 + town.gatherBonus(cellsOf(db, playerId));
      const amount = order.villagers * YIELD_PER_VILLAGER_HOUR * hours * bonus;
      db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(amount, playerId);
    }
  }
  db.prepare('UPDATE players SET settled_at = ? WHERE id = ?').run(now, playerId);
  return getPlayer(db, playerId);
}

function findPlot(db, house) {
  const taken = new Set(
    db.prepare('SELECT plot_x, plot_y FROM players WHERE plot_x IS NOT NULL').all()
      .map((r) => `${r.plot_x},${r.plot_y}`),
  );
  // Prefer meadow and beach, closest to the House's own corner of the island.
  const candidates = island
    .filter((t) => t.region === house && (t.terrain === 'grass' || t.terrain === 'sand'))
    .filter((t) => !taken.has(`${t.x},${t.y}`));
  const c = SIZE / 2;
  candidates.sort((a, b) => Math.hypot(a.x - c, a.y - c) - Math.hypot(b.x - c, b.y - c));
  return candidates[0] || null;
}

export function joinHouse(db, playerId, name, house, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (p.house) fail('You have already joined a House.');
  if (!HOUSES.some((h) => h.id === house)) fail('Unknown House.');
  const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (clean.length < 2) fail('Pick a name of at least 2 characters.');
  const plot = findPlot(db, house);
  if (!plot) fail('That House has no free land left. Try another.');
  db.prepare('UPDATE players SET name = ?, house = ?, plot_x = ?, plot_y = ?, settled_at = ? WHERE id = ?')
    .run(clean, house, plot.x, plot.y, now, playerId);
  db.prepare('INSERT OR IGNORE INTO plot_blocks (player_id, bx, by, kind) VALUES (?, ?, ?, ?)')
    .run(playerId, town.BANNER_SPOT.bx, town.BANNER_SPOT.by, 'banner');
  log(db, playerId, `You joined the ${HOUSES.find((h) => h.id === house).name}. Your plot is ready.`, now);
  return getPlayer(db, playerId);
}

// Move: send villagers to work a tile in your House's region.
export function gather(db, playerId, x, y, villagers, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const tile = tileAt(island, x, y);
  if (!tile) fail('That spot is off the map.');
  const res = TERRAIN[tile.terrain].yields;
  if (!res) fail(`${TERRAIN[tile.terrain].label} has nothing to gather.`);
  if (tile.region !== p.house) fail('For now your villagers can only work your own House lands.');
  const n = Math.floor(Number(villagers));
  if (!(n >= 1 && n <= p.villagers)) fail(`Send between 1 and ${p.villagers} villagers.`);
  spendMove(db, p, now);
  db.prepare(`INSERT INTO orders (player_id, x, y, villagers) VALUES (?, ?, ?, ?)
              ON CONFLICT(player_id) DO UPDATE SET x = excluded.x, y = excluded.y, villagers = excluded.villagers`)
    .run(playerId, x, y, n);
  log(db, playerId, `${n} villagers set to work the ${TERRAIN[tile.terrain].label.toLowerCase()} at ${x},${y}.`, now);
  return getPlayer(db, playerId);
}

// Move: strengthen your shelter and sea wall against the coming disasters.
export function fortify(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (p.stone < 3) fail('Fortifying takes 3 stone.');
  spendMove(db, p, now);
  db.prepare('UPDATE players SET stone = stone - 3, fortify = fortify + 1 WHERE id = ?').run(playerId);
  log(db, playerId, 'You strengthened your sea wall.', now);
  return getPlayer(db, playerId);
}

// Free: recruit a villager with food. Each one costs more than the last.
export function recruit(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (p.villagers >= town.housing(cellsOf(db, playerId))) fail('No room. Build a home on your plot to house more villagers.');
  const cost = recruitCost(p.villagers);
  if (p.food < cost) fail(`The next villager needs ${cost} food. You have ${Math.floor(p.food)}.`);
  db.prepare('UPDATE players SET food = food - ?, villagers = villagers + 1 WHERE id = ?').run(cost, playerId);
  log(db, playerId, `A new villager joined you for ${cost} food.`, now);
  return getPlayer(db, playerId);
}

// Free: place or clear a building in your settlement. Buildings cost materials, not moves.
export function placeBlock(db, playerId, bx, by, kind, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  bx = Math.floor(Number(bx)); by = Math.floor(Number(by));
  const cells = cellsOf(db, playerId);
  if (kind === 'clear') {
    const err = town.clearError(cells, bx, by);
    if (err) fail(err);
    db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, bx, by);
    return getPlayer(db, playerId);
  }
  const err = town.placementError(cells, bx, by, kind);
  if (err) fail(err);
  const b = town.BUILDINGS[kind];
  for (const [res, amt] of Object.entries(b.cost)) {
    if (p[res] < amt) fail(`${b.label} needs ${amt} ${res === 'ore' ? 'orichalcum' : res}.`);
  }
  for (const [res, amt] of Object.entries(b.cost)) {
    db.prepare(`UPDATE players SET ${res} = ${res} - ? WHERE id = ?`).run(amt, playerId);
  }
  db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind) VALUES (?, ?, ?, ?)').run(playerId, bx, by, kind);
  return getPlayer(db, playerId);
}

// Everything the client needs about one player.
export function playerView(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  const order = db.prepare('SELECT x, y, villagers FROM orders WHERE player_id = ?').get(playerId) || null;
  const blocks = cellsOf(db, playerId);
  const since = p.last_seen || 0;
  const report = db.prepare('SELECT at, text FROM events WHERE player_id = ? AND at > ? ORDER BY at DESC LIMIT 20')
    .all(playerId, since);
  const round = (n) => Math.floor(n);
  return {
    id: p.id, name: p.name, house: p.house, plot: p.plot_x == null ? null : { x: p.plot_x, y: p.plot_y },
    resources: { food: round(p.food), stone: round(p.stone), timber: round(p.timber), ore: round(p.ore) },
    villagers: p.villagers, fortify: p.fortify,
    movesLeft: movesLeft(p, now), movesPerDay: MOVES_PER_DAY,
    nextRecruitCost: recruitCost(p.villagers),
    housing: town.housing(blocks), gatherBonus: town.gatherBonus(blocks), peaceful: !!p.peaceful,
    order, blocks, report,
  };
}

// The shared map plus where everyone's plots and work crews are.
export function worldView(db) {
  const plots = db.prepare(`SELECT id, name, house, plot_x AS x, plot_y AS y FROM players WHERE plot_x IS NOT NULL`).all();
  const crews = db.prepare(`SELECT o.x, o.y, SUM(o.villagers) AS villagers FROM orders o GROUP BY o.x, o.y`).all();
  return {
    size: SIZE,
    houses: HOUSES,
    terrain: TERRAIN,
    tiles: island.map((t) => t.terrain),
    plots, crews,
    buildings: town.BUILDINGS, plotW: town.PLOT_W, plotH: town.PLOT_H,
  };
}
